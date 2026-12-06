// Liedfortschritt je Takt: sitzt nach zweimal fehlerfrei, Fehler setzt zurück, nächster Abschnitt

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recordRun, barStatus, barStatuses, progressSummary, nextSection, sectionOf, loadProgress, saveProgress, progressId, PROGRESS_KEY } from '../js/songprogress.js';

const memory = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};

test('Takt: neu → fast (einmal fehlerfrei) → sitzt (zweimal) → Fehler → übt', () => {
  const data = {};
  const id = progressId('entchen', 'right');
  assert.equal(barStatus(undefined), 'neu');
  recordRun(data, id, { 0: true, 1: false });
  assert.deepEqual(barStatuses(data[id], 3), ['fast', 'uebt', 'neu']);
  recordRun(data, id, { 0: true, 1: true });
  assert.deepEqual(barStatuses(data[id], 3), ['sitzt', 'fast', 'neu']);
  recordRun(data, id, { 0: false });
  assert.deepEqual(barStatuses(data[id], 3), ['uebt', 'fast', 'neu']);
  assert.equal(data[id].bars[0].runs, 3);
});

test('Zusammenfassung und nächster Abschnitt (Viererblöcke)', () => {
  const data = {};
  const id = 'lied:right';
  const all = (clean) => Object.fromEntries(Array.from({ length: 10 }, (_, i) => [i, clean]));
  assert.deepEqual(nextSection(data[id], 10), { from: 0, to: 3 }, 'nichts gespielt → vorne anfangen');
  recordRun(data, id, all(true));
  recordRun(data, id, all(true));
  assert.equal(nextSection(data[id], 10), null, 'alles sitzt');
  recordRun(data, id, { 5: false });
  assert.deepEqual(nextSection(data[id], 10), { from: 4, to: 7 });
  recordRun(data, id, { 9: false });
  assert.deepEqual(progressSummary(data[id], 10), { solid: 8, played: 10, total: 10 });
  assert.deepEqual(sectionOf(9, 10), { from: 8, to: 9 }, 'letzter Block kürzer');
  assert.deepEqual(sectionOf(5, 10), { from: 4, to: 7 });
});

test('Getrennt nach Händen; Speichern und Laden; kaputter Speicher stört nicht', () => {
  const st = memory();
  const data = loadProgress(st);
  recordRun(data, progressId('jakob', 'both'), { 0: true });
  recordRun(data, progressId('jakob', 'right'), { 0: false });
  assert.ok(saveProgress(st, data));
  const back = loadProgress(st);
  assert.equal(barStatus(back['jakob:both'].bars[0]), 'fast');
  assert.equal(barStatus(back['jakob:right'].bars[0]), 'uebt');
  st.setItem(PROGRESS_KEY, '{kaputt');
  assert.deepEqual(loadProgress(st), {});
  st.setItem(PROGRESS_KEY, '[1,2]');
  assert.deepEqual(loadProgress(st), {});
});

import { resetProgress } from '../js/songprogress.js';

test('Neu anfangen: Stand eines Lieds löschen, andere Lieder und Hände bleiben', () => {
  const data = {};
  recordRun(data, 'entchen:right', { 0: true, 1: true });
  recordRun(data, 'entchen:both', { 0: true });
  recordRun(data, 'jakob:right', { 0: false });
  assert.equal(resetProgress(data, 'entchen:right'), true);
  assert.deepEqual(barStatuses(data['entchen:right'], 2), ['neu', 'neu']);
  assert.ok(data['entchen:both'] && data['jakob:right'], 'andere bleiben');
  assert.equal(resetProgress(data, 'entchen:right'), false, 'zweimal: nichts mehr zu löschen');
});
