// Stufe „Zweiklänge“: Darstellung (Positionen von Hand), Vorrat, Auswahl, Antworten mit zwei Tasten

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderChord, chordLayout, CHORD } from '../js/staff.js';
import { pairNotes, pickPair, intervalName, buildPool, Trainer } from '../js/trainer.js';

const heads = (svg) => [...svg.matchAll(/class="note" data-note="([^"]+)" transform="translate\(([\d.]+) ([\d.]+)\)"/g)].map((m) => [m[1], Number(m[2]), Number(m[3])]);

test('Terz e¹ + g¹ (Violin): untereinander bei x 74, e¹ auf Linie 1 (y 68), g¹ auf Linie 2 (y 58)', () => {
  assert.deepEqual(heads(renderChord('treble', ['G4', 'E4'])), [['E4', 74, 68], ['G4', 74, 58]]);
});

test('Sekunde f¹ + g¹: obere Note rechts daneben (Köpfe stehen nicht ineinander)', () => {
  const h = heads(renderChord('treble', ['F4', 'G4']));
  assert.deepEqual(h.map((x) => x[0]), ['F4', 'G4']);
  assert.ok(Math.abs(h[1][1] - h[0][1] - CHORD.secondShift) < 0.01);
  assert.deepEqual([h[0][2], h[1][2]], [63, 58]); // Zwischenraum 1, Linie 2
});

test('Bass: Oktave G + g (G auf Linie 1, g im obersten Zwischenraum)', () => {
  assert.deepEqual(heads(renderChord('bass', ['G2', 'G3'])), [['G2', 74, 68], ['G3', 74, 33]]);
});

test('Hilfslinien beim Zweiklang: c¹ + d¹ (Sekunde) – eine Hilfslinie unter beiden Köpfen', () => {
  const L = chordLayout('treble', ['C4', 'D4']);
  assert.equal(L.ledgers.length, 1);
  assert.equal(L.ledgers[0].y, 78);
  // reicht nur unter c¹ (d¹ hängt unter Linie 1 und braucht keine) – c¹ steht links
  assert.ok(L.ledgers[0].x1 < L.heads[0].x && L.ledgers[0].x2 > L.heads[0].x);
});

test('Vorrat: Stammtöne von Stufe 1, Sekunde bis Oktave; Intervallnamen', () => {
  const pairs = pairNotes('treble'); // d¹ … g² = 11 Töne
  assert.ok(pairs.every((p) => p.notes.length === 2 && p.note === p.notes[1].note));
  const names = new Set(pairs.map((p) => intervalName(p.notes[0].note, p.notes[1].note)));
  assert.deepEqual([...names].sort(), ['Oktave', 'Quarte', 'Quinte', 'Sekunde', 'Septime', 'Sexte', 'Terz'].sort());
  // 11 Töne: je Abstand 1–7 sind es 11 − Abstand Paare → 10+9+8+7+6+5+4 = 49
  assert.equal(pairs.length, 49);
  assert.equal(buildPool('mixed', 'zweiklaenge').length, 98);
  assert.equal(intervalName('C4', 'E4'), 'Terz');
  assert.equal(intervalName('G2', 'G3'), 'Oktave');
});

test('Auswahl: nie derselbe Zweiklang zweimal, schwache Noten öfter', () => {
  const pool = pairNotes('treble');
  let prev = null;
  for (let i = 0; i < 200; i++) {
    const p = pickPair(pool, {}, prev);
    assert.notEqual(p.pair, prev?.pair);
    prev = p;
  }
  // e¹ sehr schwach → Zweiklänge mit e¹ kommen deutlich öfter
  const stats = {};
  for (const p of pool) for (const n of p.notes) stats[`treble:${n.note}`] ??= { attempts: 10, errors: 0, emaErr: 0, emaMs: 1000, totalMs: 10000 };
  stats['treble:E4'] = { attempts: 10, errors: 8, emaErr: 0.9, emaMs: 3000, totalMs: 30000 };
  let seed = 3;
  const rng = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  let withE = 0;
  for (let i = 0; i < 2000; i++) if (pickPair(pool, stats, null, rng).notes.some((n) => n.note === 'E4')) withE++;
  const share = pool.filter((p) => p.notes.some((n) => n.note === 'E4')).length / pool.length;
  assert.ok(withE / 2000 > share * 1.5, `${withE / 2000} vs ${share}`);
});

test('Antworten: beide Tasten → richtig; erst eine, dann falsche → Fehler', () => {
  const t = new Trainer({ storage: null, rng: () => 0.3 });
  t.configure('treble', 'zweiklaenge');
  const a = t.next();
  const [low, high] = a.notes.map((n) => n.note);
  assert.equal(t.answer(low, 500).partial, true);
  const r = t.answer(high, 500);
  assert.deepEqual([r.correct, r.partial ?? false, r.notes], [true, false, [low, high]]);
  t.next();
  const b = t.current;
  t.answer(b.notes[0].note, 400);
  const wrong = t.answer('C4', 400); // c¹ ist in Stufe 1 nie dabei
  assert.equal(wrong.correct, false);
  assert.deepEqual(t.answers.map((x) => x.correct), [true, false]);
});
