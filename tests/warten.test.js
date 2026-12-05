// Warte-Modus (am Klavier): falsche Taste → Aufgabe bleibt, bis die richtige kommt; zählt einmal als Fehler

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Trainer, itemKey } from '../js/trainer.js';

const fresh = () => {
  const t = new Trainer({ storage: null, rng: () => 0.5 });
  t.configure('treble', 1);
  return t;
};

test('Einzelnote: zwei Fehlversuche, dann richtig → Aufgabe bleibt, zählt einmal als Fehler', () => {
  const t = fresh();
  const item = t.next();
  const other = item.note === 'C5' ? 'D5' : 'C5';
  const key = itemKey(item);
  const m1 = t.miss(other, 800);
  assert.deepEqual([m1.miss, m1.tries], [true, 1]);
  assert.equal(t.current, item, 'Aufgabe bleibt stehen');
  assert.equal(t.progress.answered, 0, 'noch keine Antwort gezählt');
  assert.deepEqual([t.stats[key].attempts, t.stats[key].errors], [1, 1], 'Statistik: ein Fehler');
  assert.equal(t.miss(other, 500).tries, 2);
  assert.deepEqual([t.stats[key].attempts, t.stats[key].errors], [1, 1], 'zweiter Fehlversuch zählt nicht nochmal');
  // die richtige Taste ist kein Fehlversuch
  assert.equal(t.miss(item.note, 300), null);
  const r = t.answer(item.note, 300);
  assert.deepEqual([r.correct, r.afterMiss], [true, true]);
  assert.deepEqual([t.stats[key].attempts, t.stats[key].errors], [1, 1], 'Statistik unverändert');
  assert.equal(t.answers.length, 1);
  assert.equal(t.answers[0].correct, false, 'in der Runde ein Fehler');
  assert.equal(t.summary().wrong.length, 1);
});

test('Nach der Aufgabe beginnt die nächste ohne Fehlversuch', () => {
  const t = fresh();
  const a = t.next();
  t.miss(a.note === 'C5' ? 'D5' : 'C5', 500);
  t.answer(a.note, 500);
  const b = t.next();
  const r = t.answer(b.note, 400);
  assert.deepEqual([r.correct, r.afterMiss], [true, false]);
  assert.equal(t.answers[1].correct, true);
});

test('Ohne Fehlversuch alles wie bisher (falsch bleibt falsch, richtig bleibt richtig)', () => {
  const t = fresh();
  const a = t.next();
  const r = t.answer(a.note === 'C5' ? 'D5' : 'C5', 500);
  assert.deepEqual([r.correct, r.afterMiss], [false, false]);
  const b = t.next();
  assert.equal(t.answer(b.note, 500).correct, true);
  assert.deepEqual(t.answers.map((x) => x.correct), [false, true]);
});

test('Lied mit Zusammenklang: falsche Taste → Teiltreffer bleiben, Akkord zählt einmal als Fehler', () => {
  const t = new Trainer({ storage: null });
  t.startSong([{ clef: 'treble', note: 'C4', notes: [{ clef: 'bass', note: 'C3' }, { clef: 'treble', note: 'C4' }] }, 'D4']);
  assert.equal(t.answer('C3', 300).partial, true);
  const m = t.miss('E4', 300);
  assert.equal(m.miss, true);
  assert.equal(t.miss('C3', 300).ignored, true, 'schon gedrückte Taste ist kein Fehler');
  assert.equal(t.stats['treble:C4'].errors, 1, 'Fehler bei der noch fehlenden Note');
  const r = t.answer('C4', 300);
  assert.deepEqual([r.correct, r.partial ?? false, r.afterMiss], [true, false, true]);
  assert.equal(t.answers[0].correct, false);
  t.advance();
  assert.equal(t.answer('D4', 300).afterMiss, false, 'nächste Note ohne Altlast');
});
