// Aufnahme aus dem Mikrofon-Test am Rechner prüfen: läuft mit genau der Erkennung der App über die
// WAV-Datei und zeigt, welche Noten gezählt wurden, welche nicht – und warum.
//
//   node tools/aufnahme-pruefen.mjs notentrainer-aufnahme-….wav [--refA 436.5] [--erwartet "C4 D4 E4"]
//
// --refA: Stimmung aus dem Einmessen (Standard 440). --erwartet: gespielte Noten zum Vergleich.

import { readFileSync } from 'node:fs';
import { decodeWav, analyseRecording } from '../js/recording.js';
import { helmholtzName, noteFromMidi, parseNote } from '../js/notes.js';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--') && !/^[\d.]+$/.test(a) && !args[args.indexOf(a) - 1]?.startsWith('--'));
if (!file) {
  console.log('Aufruf: node tools/aufnahme-pruefen.mjs aufnahme.wav [--refA 440] [--erwartet "C4 D4 E4"]');
  process.exit(1);
}
const opt = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const refA = Number(opt('--refA') ?? 440);
const expected = opt('--erwartet')?.trim().split(/\s+/) ?? null;
if (expected) expected.forEach(parseNote); // prüft die Schreibweise

const { samples, sampleRate } = decodeWav(readFileSync(file));
const seconds = samples.length / sampleRate;
const { events, levels, noiseFloor } = analyseRecording(samples, sampleRate, { refA });

const peak = Math.max(...levels.map((l) => l.rms));
const db = (x) => (x > 0 ? `${(20 * Math.log10(x)).toFixed(0)} dB` : '–∞ dB');
console.log(`${file}`);
console.log(`${seconds.toFixed(1)} s, ${sampleRate} Hz, Stimmung a¹ = ${refA} Hz`);
console.log(`Pegel: lautester Moment ${db(peak)}, Grundrauschen ${db(noiseFloor)} – Abstand ${(20 * Math.log10(peak / Math.max(noiseFloor, 1e-6))).toFixed(0)} dB`);
if (peak > 0.95) console.log('Achtung: Aufnahme übersteuert (zu laut / zu nah am Klavier).');
if (peak < 0.01) console.log('Achtung: sehr leise Aufnahme – Handy näher ans Klavier?');
console.log('');
console.log('Zeit     Note   Ergebnis');
for (const e of events) {
  const t = `${(e.at / 1000).toFixed(2)} s`.padEnd(8);
  console.log(`${t} ${helmholtzName(noteFromMidi(e.midi)).padEnd(6)} ${e.counted ? `gezählt (${e.reason})` : `NICHT gezählt: ${e.reason}`}`);
}
const counted = events.filter((e) => e.counted).map((e) => e.note);
console.log('');
console.log(`Gezählt: ${counted.length} Noten – ${counted.map((n) => helmholtzName(n)).join(' ') || '–'}`);
console.log(`Nicht gezählt: ${events.length - counted.length}`);

if (expected) {
  // Vergleich über die längste gemeinsame Folge: fehlende und zu viel gezählte Noten
  const L = Array.from({ length: counted.length + 1 }, () => new Array(expected.length + 1).fill(0));
  for (let i = 1; i <= counted.length; i++)
    for (let j = 1; j <= expected.length; j++) L[i][j] = counted[i - 1] === expected[j - 1] ? L[i - 1][j - 1] + 1 : Math.max(L[i - 1][j], L[i][j - 1]);
  const hit = L[counted.length][expected.length];
  console.log(`Erwartet ${expected.length}, davon erkannt ${hit} (${Math.round((hit / expected.length) * 100)} %), zu viel gezählt: ${counted.length - hit}`);
}
