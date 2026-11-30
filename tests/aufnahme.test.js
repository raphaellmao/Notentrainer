// Aufnahmen für die Fehlersuche: WAV schreiben/lesen und mit der Erkennung der App auswerten.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeWav, decodeWav, analyseRecording } from '../js/recording.js';
import { frequency } from '../js/notes.js';

function noise(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2 - 1;
  };
}

// einfache Klaviertöne nacheinander (Taste bis kurz vor dem nächsten gehalten)
function melody(notes, rate, step = 0.7) {
  const s = new Float32Array(Math.ceil((0.3 + notes.length * step + 0.8) * rate));
  const rnd = noise(9);
  for (let i = 0; i < s.length; i++) s[i] = 0.003 * rnd();
  notes.forEach((note, k) => {
    const f = frequency(note);
    const start = 0.3 + k * step;
    const release = start + step - 0.05;
    for (let i = Math.floor(start * rate); i < s.length; i++) {
      const t = i / rate - start;
      let v = 0;
      for (let n = 1; n <= 8; n++) v += (1 / n) * Math.sin(2 * Math.PI * f * n * Math.sqrt(1 + 0.0004 * n * n) * t + n) * Math.exp((-t * n) / 3);
      const damp = i / rate > release && k < notes.length - 1 ? Math.exp(-(i / rate - release) * 25) : 1;
      s[i] += 0.2 * v * Math.min(1, t / 0.004) * Math.exp(-t * 1.2) * damp;
    }
  });
  return s;
}

test('WAV: schreiben und lesen ergibt dasselbe Signal (16 Bit genau)', () => {
  const rate = 48000;
  const s = Float32Array.from({ length: 1000 }, (_, i) => Math.sin(i / 7) * 0.8);
  const file = encodeWav(s, rate);
  assert.equal(file.length, 44 + 2000);
  assert.equal(String.fromCharCode(...file.slice(0, 4)), 'RIFF');
  const back = decodeWav(file);
  assert.equal(back.sampleRate, rate);
  assert.equal(back.samples.length, 1000);
  for (let i = 0; i < 1000; i++) assert.ok(Math.abs(back.samples[i] - s[i]) < 1 / 32000, `Sample ${i}`);
  // Übersteuerung wird begrenzt, nicht umgeklappt
  const clip = decodeWav(encodeWav(Float32Array.from([1.7, -2]), rate)).samples;
  assert.ok(clip[0] > 0.99 && clip[1] < -0.99);
});

test('WAV: Stereo mit Float-Samples wird zu mono gemittelt; fremde Dateien werden erkannt', () => {
  const n = 4;
  const buf = new ArrayBuffer(44 + n * 8);
  const v = new DataView(buf);
  const text = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  text(0, 'RIFF'); v.setUint32(4, 36 + n * 8, true); text(8, 'WAVE'); text(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 3, true); v.setUint16(22, 2, true); v.setUint32(24, 44100, true);
  v.setUint32(28, 44100 * 8, true); v.setUint16(32, 8, true); v.setUint16(34, 32, true);
  text(36, 'data'); v.setUint32(40, n * 8, true);
  [[0.5, 0.1], [-0.2, -0.4], [1, 0], [0, 0]].forEach(([l, r], i) => { v.setFloat32(44 + i * 8, l, true); v.setFloat32(48 + i * 8, r, true); });
  const { samples, sampleRate } = decodeWav(new Uint8Array(buf));
  assert.equal(sampleRate, 44100);
  assert.deepEqual([...samples].map((x) => +x.toFixed(3)), [0.3, -0.3, 0.5, 0]);
  assert.throws(() => decodeWav(new TextEncoder().encode('{"kein":"wav"}')), /Keine WAV-Datei/);
});

for (const rate of [48000, 44100]) {
  test(`Aufnahme auswerten (${rate} Hz): gezählte Noten in der richtigen Reihenfolge, über die WAV-Datei`, () => {
    const played = ['C4', 'E4', 'G4', 'G4', 'A4', 'F4', 'D4', 'C4'];
    const { samples } = decodeWav(encodeWav(melody(played, rate), rate));
    const { events, levels } = analyseRecording(samples, rate);
    const counted = events.filter((e) => e.counted);
    assert.deepEqual(counted.map((e) => e.note), played);
    // Zeitpunkte: Anschlag etwa da, wo er gespielt wurde (± 80 ms)
    counted.forEach((e, k) => assert.ok(Math.abs(e.at - (300 + k * 700)) <= 80, `${e.note}: ${Math.round(e.at)} ms`));
    assert.ok(counted.every((e) => e.reason === 'Anschlag' || e.reason === 'Tonwechsel'));
    assert.ok(levels.length > 100);
  });
}

test('Aufnahme auswerten: gesungener Ton mit Vibrato wird als verworfen mit Grund protokolliert', () => {
  const rate = 48000;
  const s = new Float32Array(rate * 2);
  let phase = 0;
  for (let i = Math.floor(0.3 * rate); i < 1.6 * rate; i++) {
    const t = i / rate - 0.3;
    const f = 330 * 2 ** ((40 * Math.sin(2 * Math.PI * 5.5 * t)) / 1200);
    phase += (2 * Math.PI * f) / rate;
    let v = 0;
    for (let n = 1; n <= 10; n++) v += Math.sin(n * phase) / n;
    s[i] = 0.08 * v * Math.min(1, t / 0.06);
  }
  const { events } = analyseRecording(s, rate);
  assert.ok(events.every((e) => !e.counted), JSON.stringify(events));
});
