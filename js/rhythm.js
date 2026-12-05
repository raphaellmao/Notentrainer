// Rhythmus: „Im Takt spielen“ – Zeitplan eines Lieds und Bewertung der Zeitpunkte.
// Reine Rechnung ohne DOM. Alle Zeiten in Millisekunden ab dem ersten Schlag nach dem Einzählen.

import { parseMelody, songEvents, pickupBeats, measureBeats } from './score.js';

// Schlag des Metronoms je Taktart: bei 6/8, 9/8, 12/8 die punktierte Viertel, sonst der Nenner
export function metronomeBeat([top, bottom]) {
  const compound = bottom === 8 && top % 3 === 0 && top > 3;
  const beatQuarters = compound ? 1.5 : 4 / bottom;
  return { beatQuarters, perBar: compound ? top / 3 : top };
}

// Wann ist jedes Ereignis (Note bzw. Zusammenklang beider Hände) fällig? factor: Tempo-Faktor
// (0,6 = langsamer), hands: 'right' | 'left' | 'both' (nur bei Liedern mit linker Hand)
// Zeit 0 ist immer eine Eins: Bei einem Auftakt zählt der erste Takt wie ein voller Takt, der Auftakt
// steht an seinem Ende (3/4 mit einer Viertel Auftakt: „1, 2“ – Auftakt auf „3“). Takt m beginnt so
// immer bei m · Taktlänge.
export function schedule(song, factor = 1, hands = 'both') {
  const quarterMs = 60000 / (song.tempo * factor);
  const pickup = pickupBeats(song);
  const lead = pickup ? measureBeats(song.time) - pickup : 0; // leerer Anfang des ersten Takts (Viertel)
  const notes = songEvents(song, hands).map((e) => ({
    index: e.index,
    note: e.notes[0].note,
    notes: e.notes.map((n) => n.note),
    at: (e.at + lead) * quarterMs,
    durMs: e.beats * quarterMs, // inkl. Haltebogen
  }));
  const measures = parseMelody(song.melody);
  const totalMs = (measures.flat().reduce((s, n) => s + n.beats, 0) + lead) * quarterMs;
  // Anfang jedes Takts (ms). Meist m · Taktlänge – ein kürzerer Takt mitten im Stück (Taktwechsel, z. B. 2/4
  // in einem importierten 4/4-Stück) verschiebt die folgenden. Der Auftakt-Takt beginnt bei 0.
  const barStartsMs = [];
  let t = 0;
  measures.forEach((m, i) => {
    barStartsMs.push(t * quarterMs);
    t += i === 0 && pickup ? measureBeats(song.time) : m.reduce((s, n) => s + n.beats, 0);
  });
  const { beatQuarters, perBar } = metronomeBeat(song.time);
  return { quarterMs, beatMs: beatQuarters * quarterMs, perBar, notes, totalMs, leadMs: lead * quarterMs, barStartsMs };
}

// Spielraum für „im Takt“: ein Fünftel einer Viertel, mindestens 90, höchstens 180 ms
export const tolerance = (quarterMs) => Math.min(180, Math.max(90, quarterMs * 0.2));

// delta = gespielter Zeitpunkt − fälliger Zeitpunkt
export function judge(delta, quarterMs) {
  const tol = tolerance(quarterMs);
  if (Math.abs(delta) <= tol) return 'ok';
  return delta < 0 ? 'early' : 'late';
}

// Ab wann gilt eine Note als verpasst? (Spielraum, bei langen Noten bis zur Hälfte ihrer Dauer)
export const missedAfter = (note, quarterMs) => note.at + Math.max(tolerance(quarterMs), note.durMs * 0.5);

// Ergebnis einer Runde: [{ timing: 'ok'|'early'|'late'|'missed', delta }]
export function summarizeRhythm(results) {
  const count = (k) => results.filter((r) => r.timing === k).length;
  const played = results.filter((r) => r.timing !== 'missed');
  const avgAbs = played.length ? played.reduce((s, r) => s + Math.abs(r.delta), 0) / played.length : 0;
  return { total: results.length, ok: count('ok'), early: count('early'), late: count('late'), missed: count('missed'), avgAbsMs: Math.round(avgAbs) };
}

export const TIMING_TEXT = { ok: 'im Takt', early: 'zu früh', late: 'zu spät', missed: 'verpasst' };

// Tempo in Stufen (Anteil am Originaltempo des Lieds)
export const TEMPI = [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.2];
export const tempoLabel = (factor) => `${Math.round(factor * 100)} %`;

// Nach einer Runde im Takt: Tempo-Empfehlung wie beim Üben mit Metronom – schneller, wenn fast alles
// im Takt und richtig war; langsamer, wenn weniger als die Hälfte im Takt war oder viele Töne falsch.
// { ok, total, correct }: Ergebnis der Runde; factor: gespieltes Tempo. → { factor, faster } oder null
export function tempoAdvice({ ok, total, correct }, factor) {
  const i = TEMPI.indexOf(factor);
  if (!total || i < 0) return null;
  const inTime = ok / total;
  const right = correct / total;
  if (inTime >= 0.85 && right >= 0.9 && i < TEMPI.length - 1) return { factor: TEMPI[i + 1], faster: true };
  if ((inTime < 0.5 || right < 0.6) && i > 0) return { factor: TEMPI[i - 1], faster: false };
  return null;
}

// --- Takt-Abgleich ---
// Lautsprecher (vor allem Bluetooth), Touchscreen und Mikrofon verzögern unterschiedlich stark. Der Nutzer
// tippt bzw. spielt zu gleichmäßigen Klicks; die typische Abweichung wird später von jeder Wertung abgezogen.
export const SYNC = { tempo: 100, countIn: 4, beats: 12, min: 6, maxOffset: 300 };

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

// taps, clicks: Zeitpunkte in ms; je Klick zählt der nächstgelegene Tipp (höchstens knapp eine halbe Schlaglänge entfernt)
export function estimateOffset(taps, clicks, beatMs) {
  const best = new Map();
  for (const t of taps) {
    let nearest = null;
    for (const c of clicks) if (nearest === null || Math.abs(t - c) < Math.abs(t - nearest)) nearest = c;
    if (nearest === null) continue;
    const d = t - nearest;
    if (Math.abs(d) > beatMs * 0.45) continue;
    if (!best.has(nearest) || Math.abs(d) < Math.abs(best.get(nearest))) best.set(nearest, d);
  }
  const deltas = [...best.values()];
  if (deltas.length < SYNC.min) return null;
  const mid = median(deltas);
  const spread = median(deltas.map((d) => Math.abs(d - mid)));
  const offset = Math.round(Math.max(-SYNC.maxOffset, Math.min(SYNC.maxOffset, mid)));
  return { offset, spread: Math.round(spread), count: deltas.length, steady: spread <= 45 };
}

// Gespeicherte Werte prüfen: { touch, mic } in ms, sonst 0
export function cleanOffsets(saved) {
  const ok = (v) => (Number.isFinite(v) && Math.abs(v) <= SYNC.maxOffset ? Math.round(v) : 0);
  return { touch: ok(saved?.touch), mic: ok(saved?.mic) };
}

// Hinweis nach einer Runde: lag fast alles gleich weit daneben, ist eher die Technik verzögert als der Spieler
export function systematicShift(results, quarterMs) {
  const played = results.filter((r) => r.timing !== 'missed' && Number.isFinite(r.delta)).map((r) => r.delta);
  if (played.length < 6) return 0;
  const mid = median(played);
  const sameSide = played.filter((d) => Math.sign(d) === Math.sign(mid)).length / played.length;
  return Math.abs(mid) >= Math.max(70, tolerance(quarterMs) * 0.6) && sameSide >= 0.8 ? Math.round(mid) : 0;
}
