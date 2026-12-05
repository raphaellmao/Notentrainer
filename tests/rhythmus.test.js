// Rhythmus: Zeitplan und Bewertung

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { schedule, judge, tolerance, missedAfter, metronomeBeat, summarizeRhythm } from '../js/rhythm.js';
import { SONGS } from '../js/songs.js';

test('Zeitplan: „Alle meine Entchen“ bei Tempo 100 (Viertel = 600 ms)', () => {
  const s = schedule(SONGS.find((x) => x.id === 'entchen'));
  assert.equal(s.quarterMs, 600);
  // c d e f (Viertel) | g g (Halbe) | a a a a | g (Ganze)
  assert.deepEqual(s.notes.slice(0, 11).map((n) => n.at), [0, 600, 1200, 1800, 2400, 3600, 4800, 5400, 6000, 6600, 7200]);
  assert.equal(s.notes[10].durMs, 2400);
  assert.equal(s.totalMs, 10 * 2400);
  assert.equal(s.perBar, 4);
});

test('Zeitplan: Pausen, Punktierungen, Achtel und Haltebögen', () => {
  const s = schedule({ melody: 'C4q. D4e zq E4q | F4h- F4q G4q', time: [4, 4], tempo: 120 }); // Viertel = 500 ms
  assert.deepEqual(s.notes.map((n) => [n.note, n.at, n.durMs]), [
    ['C4', 0, 750],
    ['D4', 750, 250],
    ['E4', 1500, 500],
    ['F4', 2000, 1500], // Halbe + Viertel durch Haltebogen
    ['G4', 3500, 500],
  ]);
});

test('Langsameres Tempo dehnt alles gleichmäßig', () => {
  const song = SONGS.find((x) => x.id === 'jakob');
  const normal = schedule(song);
  const slow = schedule(song, 0.5);
  slow.notes.forEach((n, i) => assert.equal(n.at, normal.notes[i].at * 2));
});

test('Metronom: Schlag je Taktart', () => {
  assert.deepEqual(metronomeBeat([4, 4]), { beatQuarters: 1, perBar: 4 });
  assert.deepEqual(metronomeBeat([3, 4]), { beatQuarters: 1, perBar: 3 });
  assert.deepEqual(metronomeBeat([6, 8]), { beatQuarters: 1.5, perBar: 2 });
  assert.deepEqual(metronomeBeat([2, 2]), { beatQuarters: 2, perBar: 2 });
  assert.deepEqual(metronomeBeat([3, 8]), { beatQuarters: 0.5, perBar: 3 });
});

test('Bewertung: im Takt, zu früh, zu spät – Spielraum hängt vom Tempo ab', () => {
  assert.equal(tolerance(600), 120);
  assert.equal(tolerance(300), 90, 'mindestens 90 ms');
  assert.equal(tolerance(1500), 180, 'höchstens 180 ms');
  assert.equal(judge(0, 600), 'ok');
  assert.equal(judge(-110, 600), 'ok');
  assert.equal(judge(-130, 600), 'early');
  assert.equal(judge(200, 600), 'late');
});

test('Verpasst: nach dem Spielraum, bei langen Noten bis zur Hälfte ihrer Dauer', () => {
  assert.equal(missedAfter({ at: 1000, durMs: 200 }, 600), 1120, 'kurze Note: Spielraum');
  assert.equal(missedAfter({ at: 1000, durMs: 300 }, 600), 1150, 'halbe Notenlänge ist größer als der Spielraum');
  assert.equal(missedAfter({ at: 1000, durMs: 2400 }, 600), 2200);
});

test('Zusammenfassung', () => {
  const r = summarizeRhythm([
    { timing: 'ok', delta: 20 },
    { timing: 'early', delta: -200 },
    { timing: 'late', delta: 300 },
    { timing: 'missed', delta: null },
  ]);
  assert.deepEqual(r, { total: 4, ok: 1, early: 1, late: 1, missed: 1, avgAbsMs: 173 });
});

import { estimateOffset, cleanOffsets, systematicShift, SYNC } from '../js/rhythm.js';

test('Takt-Abgleich: gleichmäßig 120 ms zu spät → Verzögerung 120 ms, gleichmäßig', () => {
  const clicks = Array.from({ length: 12 }, (_, k) => 1000 + k * 600);
  const jitter = [5, -8, 12, -3, 0, 7, -10, 4, -6, 9, -2, 3];
  const r = estimateOffset(clicks.map((c, k) => c + 120 + jitter[k]), clicks, 600);
  assert.equal(r.count, 12);
  assert.ok(Math.abs(r.offset - 121) <= 2, String(r.offset));
  assert.ok(r.steady && r.spread < 10);
});

test('Takt-Abgleich: Ausreißer, Doppeltipper und Tipps beim Einzählen verfälschen nichts', () => {
  const clicks = Array.from({ length: 12 }, (_, k) => 3000 + k * 600);
  const taps = clicks.map((c) => c - 40);
  taps.push(1000, 1600, 2200); // beim Einzählen (keine gemessenen Klicks) – zu weit weg
  taps.push(clicks[3] + 200); // Doppeltipper: zählt nicht, der nähere gewinnt
  taps[5] = clicks[5] + 250; // ein Ausreißer
  const r = estimateOffset(taps, clicks, 600);
  assert.equal(r.offset, -40);
  assert.equal(r.count, 12);
});

test('Takt-Abgleich: zu wenige Tipps → kein Ergebnis; Unregelmäßigkeit wird erkannt; Grenze ±300 ms', () => {
  const clicks = Array.from({ length: 12 }, (_, k) => k * 600);
  assert.equal(estimateOffset(clicks.slice(0, SYNC.min - 1).map((c) => c + 50), clicks, 600), null);
  const wild = estimateOffset(clicks.map((c, k) => c + (k % 2 ? 160 : -120)), clicks, 600);
  assert.equal(wild.steady, false);
  const slow = Array.from({ length: 12 }, (_, k) => k * 1000); // langsamer Klick, damit 330 ms noch eindeutig sind
  const far = estimateOffset(slow.map((c) => c + 330), slow, 1000);
  assert.equal(far.offset, 300);
});

test('Takt-Abgleich: gespeicherte Werte werden geprüft', () => {
  assert.deepEqual(cleanOffsets({ touch: 80.4, mic: -999 }), { touch: 80, mic: 0 });
  assert.deepEqual(cleanOffsets(null), { touch: 0, mic: 0 });
  assert.deepEqual(cleanOffsets({ touch: 'x', mic: 150 }), { touch: 0, mic: 150 });
});

test('Hinweis auf Verzögerung nur bei gleichmäßiger Verschiebung', () => {
  const late = Array.from({ length: 10 }, (_, k) => ({ timing: 'late', delta: 150 + (k % 3) * 10 }));
  assert.equal(systematicShift(late, 600), 160);
  const mixed = Array.from({ length: 10 }, (_, k) => ({ timing: 'ok', delta: k % 2 ? 120 : -110 }));
  assert.equal(systematicShift(mixed, 600), 0);
  const fine = Array.from({ length: 10 }, () => ({ timing: 'ok', delta: 30 }));
  assert.equal(systematicShift(fine, 600), 0);
  assert.equal(systematicShift(late.slice(0, 4), 600), 0);
});

import { TEMPI, tempoAdvice, tempoLabel } from '../js/rhythm.js';

test('Tempo-Stufen: 50 bis 120 %, die alten Stufen (60/80/100 %) sind dabei', () => {
  for (const f of [0.6, 0.8, 1]) assert.ok(TEMPI.includes(f));
  assert.equal(TEMPI[0], 0.5);
  assert.equal(TEMPI.at(-1), 1.2);
  assert.equal(tempoLabel(0.8), '80 %');
  assert.equal(tempoLabel(1.1), '110 %');
});

test('Tempo-Empfehlung: schneller nur wenn fast alles im Takt und richtig, langsamer bei vielen Fehlern', () => {
  assert.deepEqual(tempoAdvice({ ok: 26, total: 27, correct: 27 }, 0.8), { factor: 0.9, faster: true });
  assert.deepEqual(tempoAdvice({ ok: 23, total: 27, correct: 26 }, 0.8), { factor: 0.9, faster: true }); // 85 % im Takt
  assert.equal(tempoAdvice({ ok: 22, total: 27, correct: 27 }, 0.8), null); // 81 % – noch üben
  assert.equal(tempoAdvice({ ok: 27, total: 27, correct: 24 }, 0.8), null); // im Takt, aber 3 falsch
  assert.deepEqual(tempoAdvice({ ok: 10, total: 27, correct: 25 }, 0.8), { factor: 0.7, faster: false });
  assert.deepEqual(tempoAdvice({ ok: 20, total: 27, correct: 15 }, 1), { factor: 0.9, faster: false });
  assert.equal(tempoAdvice({ ok: 27, total: 27, correct: 27 }, 1.2), null); // schneller geht nicht
  assert.equal(tempoAdvice({ ok: 2, total: 27, correct: 5 }, 0.5), null); // langsamer geht nicht
  assert.equal(tempoAdvice({ ok: 0, total: 0, correct: 0 }, 0.8), null);
  assert.equal(tempoAdvice({ ok: 27, total: 27, correct: 27 }, 0.75), null); // unbekannte Stufe
});

import { pickupBeats } from '../js/score.js';

test('Auftakt: wird am kurzen ersten Takt erkannt', () => {
  assert.equal(pickupBeats({ melody: 'G4q | C5h. | C5h', time: [3, 4] }), 1);
  assert.equal(pickupBeats({ melody: 'E5s D#5s | A4q.', time: [3, 8] }), 0.5);
  assert.equal(pickupBeats({ melody: 'C4q D4q E4q F4q | G4w', time: [4, 4] }), 0);
  assert.equal(pickupBeats({ melody: 'C4q D4q', time: [4, 4] }), 0, 'ein einzelner Takt ist kein Auftakt');
  for (const song of SONGS) assert.equal(pickupBeats(song), song.pickup ?? 0, song.title);
});

test('Auftakt im Takt: Happy Birthday (3/4, Viertel 600 ms) – Auftakt auf „3“, „birth“ auf der Eins von Takt 2', () => {
  const s = schedule(SONGS.find((x) => x.id === 'birthday'), 1, 'right');
  assert.equal(s.quarterMs, 600);
  assert.equal(s.leadMs, 1200); // erster Takt: „1, 2“ leer
  // Hap- (punktierte Achtel) py (Sechzehntel) | birth day to
  assert.deepEqual(s.notes.slice(0, 5).map((n) => n.at), [1200, 1650, 1800, 2400, 3000]);
  // Takt m beginnt bei m · 1800 ms: Takt 2 („you“, Halbe) bei 3600
  assert.equal(s.notes[5].at, 3600);
  // 8 volle Takte + Schlusstakt mit 2 Vierteln = 26 Viertel
  assert.equal(s.totalMs, 26 * 600);
  // ohne Auftakt bleibt alles wie bisher
  assert.equal(schedule(SONGS.find((x) => x.id === 'entchen')).leadMs, 0);
});

test('Auftakt im Takt: Für Elise (3/8) – Metronom auf Achteln, Auftakt (zwei Sechzehntel) auf der 3. Achtel', () => {
  const s = schedule(SONGS.find((x) => x.id === 'elise'), 1);
  assert.equal(s.quarterMs, 1000);
  assert.equal(s.beatMs, 500);
  assert.equal(s.perBar, 3);
  assert.deepEqual(s.notes.slice(0, 3).map((n) => n.at), [1000, 1250, 1500]); // dis auf der Eins von Takt 2 … e¹ bei 1500
});
