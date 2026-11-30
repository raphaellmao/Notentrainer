// Stufe „Tonarten“: Vorzeichen am Zeilenanfang, Note ohne eigenes Zeichen, Notenvorrat je Tonart
// Erwartete Positionen von Hand: y = 68 − 5 · Schritt (Schritt 0 = unterste Linie, 8 = oberste Linie)

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderStaff, KEYED } from '../js/staff.js';
import { keyName, midiNumber, parseNote, CLEFS } from '../js/notes.js';
import { keyNotes, KEY_LEVEL_KEYS, buildPool, pickKeyItem, pickNext, itemKey, summarize } from '../js/trainer.js';

// [Zeichen, x, y] aller Tonart-Vorzeichen im SVG
const keySig = (svg) =>
  [...svg.matchAll(/class="accidental key" data-acc="([#b])" transform="translate\(([\d.]+) ([\d.]+)\)/g)].map((m) => [m[1], Number(m[2]), Number(m[3])]);
// eigene Zeichen direkt vor der Note
const ownAcc = (svg) => [...svg.matchAll(/class="accidental" data-acc="([#bn])"/g)].map((m) => m[1]);
const notePos = (svg) => {
  const m = /class="note" data-note="([^"]+)" transform="translate\(([\d.]+) ([\d.]+)\)/.exec(svg);
  return { note: m[1], x: Number(m[2]), y: Number(m[3]) };
};

test('Tonartnamen deutsch', () => {
  assert.deepEqual(['C', 'G', 'D', 'A', 'F', 'Bb', 'Eb', 'F#'].map(keyName), ['C-Dur', 'G-Dur', 'D-Dur', 'A-Dur', 'F-Dur', 'B-Dur', 'Es-Dur', 'Fis-Dur']);
});

test('Violinschlüssel: Kreuze auf f² (oberste Linie), c² (3. Zwischenraum), g² (über dem System)', () => {
  assert.deepEqual(keySig(renderStaff('treble', 'C5', { key: 'G' })), [['#', 43, 28]]);
  assert.deepEqual(keySig(renderStaff('treble', 'C5', { key: 'D' })), [['#', 43, 28], ['#', 52, 43]]);
  assert.deepEqual(keySig(renderStaff('treble', 'C5', { key: 'A' })), [['#', 43, 28], ['#', 52, 43], ['#', 61, 23]]);
});

test('Violinschlüssel: b auf h¹ (Mittellinie), e² (4. Zwischenraum), a¹ (2. Zwischenraum)', () => {
  assert.deepEqual(keySig(renderStaff('treble', 'C5', { key: 'F' })), [['b', 43, 48]]);
  assert.deepEqual(keySig(renderStaff('treble', 'C5', { key: 'Bb' })), [['b', 43, 48], ['b', 52, 33]]);
  assert.deepEqual(keySig(renderStaff('treble', 'C5', { key: 'Eb' })), [['b', 43, 48], ['b', 52, 33], ['b', 61, 53]]);
});

test('Bassschlüssel: Kreuze auf f (4. Linie), c (2. Zwischenraum), g (4. Zwischenraum)', () => {
  assert.deepEqual(keySig(renderStaff('bass', 'C3', { key: 'A' })), [['#', 43, 38], ['#', 52, 53], ['#', 61, 33]]);
});

test('Bassschlüssel: b auf H (2. Linie), Es (3. Zwischenraum), As (1. Zwischenraum)', () => {
  assert.deepEqual(keySig(renderStaff('bass', 'C3', { key: 'Eb' })), [['b', 43, 58], ['b', 52, 43], ['b', 61, 63]]);
});

test('Note in der Tonart: steht auf ihrer Linie, ohne eigenes Zeichen', () => {
  // fis¹ in G-Dur: erster Zwischenraum (Schritt 1 → y 63), kein Kreuz vor der Note
  const svg = renderStaff('treble', 'F#4', { key: 'G' });
  assert.deepEqual(notePos(svg), { note: 'F#4', x: KEYED.noteX, y: 63 });
  assert.deepEqual(ownAcc(svg), []);
  // ohne Tonart trägt dieselbe Note ihr Kreuz
  assert.deepEqual(ownAcc(renderStaff('treble', 'F#4')), ['#']);
  // b in Es-Dur im Bass (b auf der 2. Linie: Schritt 2 → y 58)
  const bass = renderStaff('bass', 'Bb2', { key: 'Eb' });
  assert.deepEqual(notePos(bass), { note: 'Bb2', x: KEYED.noteX, y: 58 });
  assert.deepEqual(ownAcc(bass), []);
  // eine Abweichung von der Tonart bekommt ihr Zeichen (f¹ in G-Dur: Auflösungszeichen)
  assert.deepEqual(ownAcc(renderStaff('treble', 'F4', { key: 'G' })), ['n']);
});

test('Ohne Tonart bleibt die Einzelnote unverändert (120 breit, Note bei x 74)', () => {
  const svg = renderStaff('treble', 'G4');
  assert.match(svg, /^<svg class="staff" viewBox="0 0 120 96"/);
  assert.equal(notePos(svg).x, 74);
  assert.deepEqual(keySig(svg), []);
  assert.equal(renderStaff('treble', 'G4', { key: 'C' }), svg);
});

test('Tonart-Zeichen und Note überschneiden sich nicht', () => {
  // drittes Zeichen (x 61, halb 5,5 breit) endet vor dem Notenkopf (halb 8,2 breit)
  assert.ok(KEYED.keyX + 2 * KEYED.keyGap + 5.5 < KEYED.noteX - 8.2 - 8);
});

test('Notenvorrat G-Dur (Violin, Stufe 1): f¹ und f² werden zu fis, sonst Stammtöne', () => {
  const items = keyNotes('treble', 'G');
  assert.deepEqual(items.map((i) => i.note), ['D4', 'E4', 'F#4', 'G4', 'A4', 'B4', 'C5', 'D5', 'E5', 'F#5', 'G5']);
  assert.deepEqual(items.filter((i) => i.altered).map((i) => i.note), ['F#4', 'F#5']);
  assert.ok(items.every((i) => i.key === 'G' && i.clef === 'treble'));
});

test('Notenvorrat Es-Dur (Bass, Stufe 1): As, B und Es', () => {
  const items = keyNotes('bass', 'Eb');
  assert.deepEqual(items.filter((i) => i.altered).map((i) => i.note), ['Ab2', 'Bb2', 'Eb3', 'Ab3', 'Bb3']);
});

test('Stufe „Tonarten“: sechs Tonarten bis drei Vorzeichen, alle Noten passen zur Tonart und auf die Klaviatur', () => {
  assert.deepEqual(KEY_LEVEL_KEYS, ['G', 'D', 'A', 'F', 'Bb', 'Eb']);
  const pool = buildPool('mixed', 'tonarten');
  assert.equal(pool.length, 2 * 6 * 11);
  const SIG = { G: { F: '#' }, D: { F: '#', C: '#' }, A: { F: '#', C: '#', G: '#' }, F: { B: 'b' }, Bb: { B: 'b', E: 'b' }, Eb: { B: 'b', E: 'b', A: 'b' } };
  for (const it of pool) {
    const { letter, accidental } = parseNote(it.note);
    assert.equal(accidental, SIG[it.key][letter] ?? '', `${it.note} in ${it.key}`);
    assert.equal(it.altered, accidental !== '');
    const [low, high] = CLEFS[it.clef].keyboard.map(midiNumber);
    assert.ok(midiNumber(it.note) >= low && midiNumber(it.note) <= high, it.note);
  }
});

test('Auswahl: etwa 60 % Noten, die die Tonart verändert; nie dieselbe Linie zweimal hintereinander', () => {
  let seed = 7;
  const rng = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const pool = buildPool('treble', 'tonarten');
  let prev = null;
  let altered = 0;
  for (let i = 0; i < 2000; i++) {
    const it = pickKeyItem(pool, {}, prev, rng);
    if (prev) assert.notEqual(it.note.replace(/[#b]/, ''), prev.note.replace(/[#b]/, ''));
    if (it.altered) altered++;
    prev = it;
  }
  assert.ok(altered > 1100 && altered < 1300, String(altered));
});

test('Statistik je Tonart getrennt; andere Stufen unverändert', () => {
  assert.equal(itemKey({ clef: 'treble', note: 'F#4', key: 'G' }), 'treble:F#4@G');
  assert.equal(itemKey({ clef: 'treble', note: 'F#4' }), 'treble:F#4');
  const s = summarize([{ item: { clef: 'treble', note: 'F#4', key: 'G', altered: true }, correct: false, ms: 900 }]);
  assert.equal(s.wrong[0].key, 'G');
  // pickNext ohne Tonarten wie bisher: nur dieselbe Note ist gesperrt
  const pool = [{ clef: 'treble', note: 'F4' }, { clef: 'treble', note: 'F#4' }];
  assert.equal(pickNext(pool, {}, pool[0], () => 0).note, 'F#4');
});
