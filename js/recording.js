// Aufnahmen für die Fehlersuche: Mikrofon-Signal als WAV-Datei (16 Bit, mono) speichern und wieder
// lesen, und eine Aufnahme mit genau der Erkennung der App auswerten. Reine Rechnung ohne DOM –
// dieselben Funktionen laufen im Handy und am Rechner (tools/aufnahme-pruefen.mjs).

import { analyseFrame, NoteListener } from './pitch.js';
import { noteFromMidi } from './notes.js';

// Float-Samples (−1…1) → WAV-Datei (PCM 16 Bit, mono)
export function encodeWav(samples, sampleRate) {
  const bytes = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(bytes);
  const text = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  v.setUint32(4, 36 + samples.length * 2, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  text(36, 'data');
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const x = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, Math.round(x < 0 ? x * 0x8000 : x * 0x7fff), true);
  }
  return new Uint8Array(bytes);
}

// WAV-Datei (PCM 16 Bit oder Float 32 Bit, mono oder Stereo → Mittel) → { samples, sampleRate }
export function decodeWav(data) {
  const u8 = data instanceof Uint8Array ? data : new Uint8Array(data);
  const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const tag = (o) => String.fromCharCode(u8[o], u8[o + 1], u8[o + 2], u8[o + 3]);
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('Keine WAV-Datei');
  let fmt = null;
  let pos = 12;
  while (pos + 8 <= u8.length) {
    const id = tag(pos);
    const size = v.getUint32(pos + 4, true);
    const body = pos + 8;
    if (id === 'fmt ') fmt = { format: v.getUint16(body, true), channels: v.getUint16(body + 2, true), sampleRate: v.getUint32(body + 4, true), bits: v.getUint16(body + 14, true) };
    if (id === 'data') {
      if (!fmt) throw new Error('WAV ohne Formatangabe');
      const { format, channels, sampleRate, bits } = fmt;
      const step = (bits / 8) * channels;
      const n = Math.floor(Math.min(size, u8.length - body) / step);
      const samples = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        let sum = 0;
        for (let c = 0; c < channels; c++) {
          const o = body + i * step + c * (bits / 8);
          if (format === 1 && bits === 16) {
            const x = v.getInt16(o, true);
            sum += x < 0 ? x / 0x8000 : x / 0x7fff; // wie beim Schreiben
          }
          else if (format === 3 && bits === 32) sum += v.getFloat32(o, true);
          else throw new Error(`WAV-Format nicht unterstützt (${format}/${bits} Bit)`);
        }
        samples[i] = sum / channels;
      }
      return { samples, sampleRate };
    }
    pos = body + size + (size % 2);
  }
  throw new Error('WAV ohne Daten');
}

// Aufnahme auswerten wie in der App (Messfenster 4096 Samples, etwa alle 33 ms):
// alle gezählten und verworfenen Noten mit Grund, dazu die Lautstärke im Verlauf
export function analyseRecording(samples, sampleRate, { refA = 440 } = {}) {
  const FRAME = 4096;
  const hop = Math.round(sampleRate * 0.033);
  const listener = new NoteListener();
  listener.maxEvents = Infinity; // alles behalten (in der App nur die letzten 30)
  const levels = [];
  for (let end = FRAME; end <= samples.length; end += hop) {
    const frame = analyseFrame(samples.subarray(end - FRAME, end), sampleRate, refA);
    const t = (end / sampleRate) * 1000;
    listener.feed(frame.rms, frame.midi, t, frame.hf, frame);
    levels.push({ t, rms: frame.rms, midi: frame.midi });
  }
  const events = (listener.events ?? []).map((e) => ({ ...e, note: noteFromMidi(e.midi) }));
  return { events, levels, noiseFloor: listener.floor };
}
