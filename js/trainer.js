// Übungslogik: Notenvorrat, adaptive Auswahl, Statistik pro Note, Runden, Aufbau mit Leitnoten.
// Ohne DOM; Speicher (localStorage) und Zufall werden hereingereicht.

import { levelNotes, diatonicIndex, parseNote, sameKey, keyAccidentals } from './notes.js';

export const ROUND_LENGTH = 20;
export const STATS_KEY = 'notentrainer.statistik.v1';
export const AUFBAU_KEY = 'notentrainer.aufbau.v1';

const ALPHA = 0.35; // Gewicht der letzten Antwort in den gleitenden Mittelwerten
// Längere Antwortzeiten zählen als 10 s (Statistik und Rundenschnitt), damit eine
// Pause – App offen liegen gelassen – nicht alles verzerrt.
export const MAX_MS = 10000;
const NEW_WEIGHT = 3; // noch nie geübte Noten kommen bevorzugt dran

// Aufbau: Reihenfolge, in der die Noten dazukommen. Die ersten vier sind Leitnoten,
// an denen man sich orientiert; danach folgen jeweils ihre Nachbarn, Hilfslinien zuletzt.
export const AUFBAU_ORDER = {
  //        c¹    g¹    c²    g²  | f¹ a¹ | h¹ d² | d¹ e¹ | e² f² | a² h² | c³
  treble: ['C4', 'G4', 'C5', 'G5', 'F4', 'A4', 'B4', 'D5', 'D4', 'E4', 'E5', 'F5', 'A5', 'B5', 'C6'],
  //       c¹    f     c     F    | e g  | H d  | a h  | E G  | A D  | C
  bass: ['C4', 'F3', 'C3', 'F2', 'E3', 'G3', 'B2', 'D3', 'A3', 'B3', 'E2', 'G2', 'A2', 'D2', 'C2'],
};
export const AUFBAU_START = 4;
const AUFBAU_STEP = 2;

// Statistik je Note; in der Stufe „Tonarten“ zusätzlich je Tonart (Fis in G-Dur ist eine andere Aufgabe als Fis mit ♯ davor)
export const itemKey = (item) => `${item.clef}:${item.note}${item.key ? `@${item.key}` : ''}`;

// Stufe „Tonarten“: Dur-Tonarten bis drei Vorzeichen (in Klavierschulen die ersten)
export const KEY_LEVEL_KEYS = ['G', 'D', 'A', 'F', 'Bb', 'Eb'];
const ALTERED_SHARE = 0.6; // so oft kommt eine Note dran, für die die Tonart ein Zeichen vorschreibt

// Notenvorrat einer Tonart: Stammtöne von Stufe 1, so wie sie in der Tonart klingen (G-Dur: f¹ → fis¹).
// altered: Die Tonart verändert diese Note – genau das soll geübt werden.
export function keyNotes(clef, key) {
  const acc = keyAccidentals(key);
  return levelNotes(clef, 1).map((natural) => {
    const { letter, octave } = parseNote(natural);
    return acc[letter] ? { clef, key, note: `${letter}${acc[letter]}${octave}`, altered: true } : { clef, key, note: natural, altered: false };
  });
}

// Auswahl in der Stufe „Tonarten“: meist eine Note, die die Tonart verändert, sonst eine unveränderte
// Stufe „Zweiklänge“: zwei Stammtöne von Stufe 1 gleichzeitig, Sekunde bis Oktave. Eine Aufgabe ist ein
// Zusammenklang wie bei Liedern mit zwei Händen (notes: beide Tasten nötig); note = obere Note.
export const INTERVAL_NAMES = ['Prime', 'Sekunde', 'Terz', 'Quarte', 'Quinte', 'Sexte', 'Septime', 'Oktave'];
export const intervalName = (low, high) => INTERVAL_NAMES[Math.abs(diatonicIndex(high) - diatonicIndex(low))] ?? '';

export function pairNotes(clef) {
  const notes = levelNotes(clef, 1);
  const out = [];
  for (let i = 0; i < notes.length; i++) {
    for (let j = i + 1; j < notes.length && j - i <= 7; j++) {
      out.push({ clef, note: notes[j], notes: [{ clef, note: notes[i] }, { clef, note: notes[j] }], pair: `${notes[i]}+${notes[j]}` });
    }
  }
  return out;
}

// Auswahl der Zweiklänge: Gewicht aus beiden Noten (schwache Noten kommen öfter), nie derselbe Zweiklang zweimal
export function pickPair(pool, stats, previous, rng = Math.random) {
  const candidates = pool.filter((it) => !previous || it.pair !== previous.pair);
  const seen = Object.values(stats).filter((s) => s && s.attempts);
  const avgMs = seen.length ? seen.reduce((sum, s) => sum + s.emaMs, 0) / seen.length : 0;
  const weights = candidates.map((it) => it.notes.reduce((w, n) => w + noteWeight(stats[itemKey(n)], avgMs), 0) / it.notes.length);
  let r = rng() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < candidates.length; i++) {
    r -= weights[i];
    if (r < 0) return candidates[i];
  }
  return candidates[candidates.length - 1];
}

export function pickKeyItem(pool, stats, previous, rng = Math.random) {
  const altered = pool.filter((it) => it.altered);
  const plain = pool.filter((it) => !it.altered);
  const from = rng() < ALTERED_SHARE ? altered : plain;
  return pickNext(from.length ? from : pool, stats, previous, rng);
}

// Stufe 3 („folgen“): Notenfolgen aus dem vollen Vorrat von Stufe 2
export const SEQUENCE_LENGTH = 5;
const MAX_STEP = 4; // größter Schritt innerhalb einer Folge: Quinte (4 Stammton-Schritte)

// mode: 'treble' | 'bass' | 'mixed', level: 1 | 2 | 'aufbau' | 'folgen'
// unlocked: im Aufbau freigeschaltete Anzahl je Schlüssel
export function buildPool(mode, level, unlocked = {}) {
  const clefs = mode === 'mixed' ? ['treble', 'bass'] : [mode];
  if (level === 'lieder') return []; // Stufe 4: Noten kommen aus dem Lied (startSong)
  const notes = (clef) => {
    if (level === 'aufbau') return AUFBAU_ORDER[clef].slice(0, unlocked[clef] ?? AUFBAU_START);
    if (level === 'vorzeichen') return accidentalNotes(clef);
    return levelNotes(clef, level === 'folgen' ? 2 : level);
  };
  if (level === 'tonarten') return clefs.flatMap((clef) => KEY_LEVEL_KEYS.flatMap((key) => keyNotes(clef, key)));
  if (level === 'zweiklaenge') return clefs.flatMap((clef) => pairNotes(clef));
  return clefs.flatMap((clef) => notes(clef).map((note) => ({ clef, note })));
}

// Stufe „Vorzeichen“: Stammtöne von Stufe 1 und ihre Kreuz- und b-Varianten (übliche Schreibweisen
// der schwarzen Tasten: Cis Dis Fis Gis Ais, Des Es Ges As B). Zwei Drittel der Noten tragen ein Zeichen.
export function accidentalNotes(clef) {
  return levelNotes(clef, 1).flatMap((natural) => {
    const { letter, octave } = parseNote(natural);
    const out = [natural];
    if ('CDFGA'.includes(letter)) out.push(`${letter}#${octave}`);
    if ('DEGAB'.includes(letter)) out.push(`${letter}b${octave}`);
    return out;
  });
}

// Eine Notenfolge wie eine kleine Melodie: alles in einem Schlüssel, kleine Schritte
// (höchstens eine Quinte), nie dieselbe Note zweimal hintereinander, schwache Noten bevorzugt.
export function pickSequence(pool, stats, previous, length = SEQUENCE_LENGTH, rng = Math.random) {
  const first = pickNext(pool, stats, previous, rng);
  const clefPool = pool.filter((it) => it.clef === first.clef);
  const seq = [first];
  while (seq.length < length) {
    const last = seq[seq.length - 1];
    const near = clefPool.filter((it) => Math.abs(diatonicIndex(it.note) - diatonicIndex(last.note)) <= MAX_STEP);
    seq.push(pickNext(near.length > 1 ? near : clefPool, stats, last, rng));
  }
  return seq;
}

// Wie gut sitzt eine Note? 'neu' | 'sitzt' | 'wackelt' | 'ueben'
export function mastery(stat) {
  if (!stat || !stat.attempts) return 'neu';
  if (stat.emaErr >= 0.45) return 'ueben';
  if (stat.attempts >= 3 && stat.emaErr < 0.2 && stat.emaMs <= 3000) return 'sitzt';
  return 'wackelt';
}

// Nächste Noten freischalten? Alle bisherigen mind. 3× geübt, keine auf „üben“, mind. 70 % sitzen.
export function readyToUnlock(clef, count, stats) {
  const states = AUFBAU_ORDER[clef].slice(0, count).map((note) => stats[itemKey({ clef, note })]);
  if (states.some((s) => !s || s.attempts < 3 || mastery(s) === 'ueben')) return false;
  return states.filter((s) => mastery(s) === 'sitzt').length >= Math.ceil(states.length * 0.7);
}

// Stand aller Noten eines Schlüssels für die Übersicht
export function noteOverview(clef, stats, unlockedCount = AUFBAU_START) {
  const open = new Set(AUFBAU_ORDER[clef].slice(0, unlockedCount));
  return levelNotes(clef, 2).map((note) => {
    const s = stats[itemKey({ clef, note })];
    const attempts = s?.attempts ?? 0;
    return {
      clef,
      note,
      status: mastery(s),
      attempts,
      rate: attempts ? (attempts - s.errors) / attempts : null,
      avgMs: attempts ? s.totalMs / attempts : null,
      locked: !open.has(note),
    };
  });
}

// Stand der Noten mit Kreuz bzw. b (Stufe „Vorzeichen“) für die Übersicht – ohne Sperre
export function accidentalOverview(clef, stats) {
  return accidentalNotes(clef)
    .filter((note) => /[#b]/.test(note))
    .map((note) => {
      const s = stats[itemKey({ clef, note })];
      const attempts = s?.attempts ?? 0;
      return {
        clef,
        note,
        status: mastery(s),
        attempts,
        rate: attempts ? (attempts - s.errors) / attempts : null,
        avgMs: attempts ? s.totalMs / attempts : null,
        locked: false,
      };
    });
}

// Gewicht einer Note für die Auswahl: oft falsch oder langsamer als der eigene
// Durchschnitt → häufiger. avgMs ist die mittlere Antwortzeit über den Vorrat.
export function noteWeight(stat, avgMs) {
  if (!stat || !stat.attempts) return NEW_WEIGHT;
  const slowness = avgMs > 0 ? stat.emaMs / avgMs - 1 : 0;
  return 1 + 5 * stat.emaErr + 2 * Math.min(1.5, Math.max(0, slowness));
}

// Nächste Note, gewichtet zufällig – nie dieselbe Note zweimal hintereinander (auch nicht dieselbe Linie
// in einer anderen Tonart: f¹ in G-Dur nach f¹ in C-Dur sähe gleich aus).
export function pickNext(pool, stats, previous, rng = Math.random) {
  const line = (it) => `${it.clef}:${parseNote(it.note).letter}${parseNote(it.note).octave}`;
  let candidates = previous ? pool.filter((it) => it.note !== previous.note && !(it.key && previous.key && line(it) === line(previous))) : pool;
  if (!candidates.length) candidates = pool;
  const seen = pool.map((it) => stats[itemKey(it)]).filter((s) => s && s.attempts);
  const avgMs = seen.length ? seen.reduce((sum, s) => sum + s.emaMs, 0) / seen.length : 0;
  const weights = candidates.map((it) => noteWeight(stats[itemKey(it)], avgMs));
  let r = rng() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < candidates.length; i++) {
    r -= weights[i];
    if (r < 0) return candidates[i];
  }
  return candidates[candidates.length - 1];
}

// Antwort in die Statistik der Note eintragen (Versuche, Fehler, Zeit + gleitende Mittel)
export function recordAnswer(stats, item, correct, ms) {
  const key = itemKey(item);
  const t = Math.min(Math.max(0, ms), MAX_MS);
  const s = stats[key] || { attempts: 0, errors: 0, totalMs: 0, emaErr: 0.5, emaMs: t };
  s.attempts += 1;
  if (!correct) s.errors += 1;
  s.totalMs += Math.round(t);
  s.emaErr += ALPHA * ((correct ? 0 : 1) - s.emaErr);
  s.emaMs += ALPHA * (t - s.emaMs);
  stats[key] = s;
  return s;
}

export function summarize(answers) {
  const total = answers.length;
  const correct = answers.filter((a) => a.correct).length;
  const avgMs = total ? answers.reduce((sum, a) => sum + Math.min(a.ms, MAX_MS), 0) / total : 0;
  const wrong = new Map();
  for (const a of answers) {
    if (a.correct) continue;
    const key = itemKey(a.item);
    const entry = wrong.get(key) || { ...a.item, count: 0 };
    entry.count += 1;
    wrong.set(key, entry);
  }
  const unlocked = answers.flatMap((a) => a.unlocked ?? []);
  return { total, correct, rate: total ? correct / total : 0, avgMs, wrong: [...wrong.values()], unlocked };
}

function load(storage, key) {
  try {
    const data = JSON.parse(storage?.getItem(key) || '{}');
    return data && typeof data === 'object' ? data : {};
  } catch {
    return {};
  }
}

function save(storage, key, value) {
  try {
    storage?.setItem(key, JSON.stringify(value));
  } catch {
    // Speicher voll oder gesperrt (privates Fenster) – Übung läuft trotzdem weiter
  }
}

export const loadStats = (storage) => load(storage, STATS_KEY);
export const saveStats = (storage, stats) => save(storage, STATS_KEY, stats);

export function loadUnlocked(storage) {
  const data = load(storage, AUFBAU_KEY);
  const clamp = (n) => (Number.isInteger(n) ? Math.min(AUFBAU_ORDER.treble.length, Math.max(AUFBAU_START, n)) : AUFBAU_START);
  return { treble: clamp(data.treble), bass: clamp(data.bass) };
}

export class Trainer {
  constructor({ storage = null, rng = Math.random, roundLength = ROUND_LENGTH } = {}) {
    this.storage = storage;
    this.rng = rng;
    this.roundLength = roundLength;
    this.baseRoundLength = roundLength;
    this.stats = loadStats(storage);
    this.unlocked = loadUnlocked(storage);
    this.mode = 'treble';
    this.level = 1;
    this.pool = [];
    this.previous = null;
    this.current = null;
    this.answers = [];
  }

  configure(mode, level) {
    this.mode = mode;
    this.level = level;
    this.roundLength = this.baseRoundLength;
    this.pool = buildPool(mode, level, this.unlocked);
    this.startRound();
  }

  startRound() {
    this.answers = [];
    this.current = null;
    this.sequence = null;
    this.position = 0;
  }

  get isSequence() {
    return this.level === 'folgen' || this.level === 'lieder';
  }

  // Stufe 4: ein ganzes Lied – die Runde ist so lang wie das Lied. items: Notennamen (Melodie im
  // Violinschlüssel) oder { clef, note, notes? } – notes: Zusammenklang beider Hände, alle Tasten nötig
  startSong(items) {
    this.answers = [];
    this.sequence = items.map((it) => (typeof it === 'string' ? { clef: 'treble', note: it } : it));
    this.roundLength = this.sequence.length;
    this.position = 0;
    this.pending = null;
    this.tries = 0;
    this.current = this.sequence[0];
    this.previous = this.sequence[this.sequence.length - 1];
    return this.sequence;
  }

  next() {
    const pick = this.level === 'tonarten' ? pickKeyItem : this.level === 'zweiklaenge' ? pickPair : pickNext;
    this.pending = null; // Zusammenklang: noch fehlende Tasten gelten nur für die aktuelle Aufgabe
    this.current = pick(this.pool, this.stats, this.previous, this.rng);
    this.previous = this.current;
    this.tries = 0;
    return this.current;
  }

  // Stufe 3: neue Folge (kürzer, falls die Runde sonst überläuft); current = erste Note
  nextSequence() {
    const length = Math.min(SEQUENCE_LENGTH, this.roundLength - this.answers.length);
    this.sequence = pickSequence(this.pool, this.stats, this.previous, length, this.rng);
    this.position = 0;
    this.current = this.sequence[0];
    this.previous = this.sequence[length - 1];
    this.tries = 0;
    return this.sequence;
  }

  // Stufe 3: zur nächsten Note der Folge; null, wenn die Folge zu Ende ist
  advance() {
    this.position += 1;
    this.pending = null;
    this.tries = 0;
    this.current = this.sequence?.[this.position] ?? null;
    return this.current;
  }

  // Im Takt: Note verpasst – zählt in der Runde als falsch, aber nicht in der Statistik der Note
  skip() {
    const item = this.current;
    this.pending = null;
    this.tries = 0;
    this.answers.push({ item, tapped: null, correct: false, ms: 0, missed: true, unlocked: [] });
    return { correct: false, item, unlocked: [], done: this.answers.length >= this.roundLength };
  }

  // Warte-Modus (am Klavier): falsche Taste, aber die Aufgabe bleibt stehen, bis die richtige kommt.
  // Die Note zählt einmal als Fehler (Statistik beim ersten Fehlversuch); die spätere richtige Antwort beendet
  // die Aufgabe als „falsch“ (für Runde und Auswertung), ohne die Statistik ein zweites Mal zu verändern.
  // → { miss: true, item, tries } oder null, wenn die Taste doch passt (dann normal answer() aufrufen)
  miss(tapped, ms) {
    const item = this.current;
    if (!item) return null;
    const targets = item.notes?.length > 1 ? (this.pending ?? item.notes) : [item];
    if (targets.some((n) => sameKey(tapped, n.note))) return null;
    if (item.notes?.length > 1 && item.notes.some((n) => sameKey(tapped, n.note))) return { ignored: true, item }; // schon gedrückt
    this.tries = (this.tries ?? 0) + 1;
    if (this.tries === 1) {
      recordAnswer(this.stats, targets[0], false, ms);
      saveStats(this.storage, this.stats);
    }
    return { miss: true, item, tries: this.tries };
  }

  // tapped: Note der angetippten Taste (schwarze Tasten zählen immer als falsch)
  // anyOf: bei Zusammenklängen genügt eine der Noten (Mikrofon hört nur einen Ton sicher)
  answer(tapped, ms, { anyOf = false } = {}) {
    const item = this.current;
    if (item.notes?.length > 1) return this.answerChord(tapped, ms, anyOf);
    const correct = sameKey(tapped, item.note); // Fis und Ges sind dieselbe Taste
    // nach Fehlversuchen im Warte-Modus: richtig gespielt, aber die Aufgabe zählt als Fehler (schon in der Statistik)
    const afterMiss = correct && this.tries > 0;
    if (!afterMiss) {
      recordAnswer(this.stats, item, correct, ms);
      saveStats(this.storage, this.stats);
    }
    this.tries = 0;
    const unlocked = this.level === 'aufbau' ? this.unlockIfReady(item.clef) : [];
    this.answers.push({ item, tapped, correct: correct && !afterMiss, ms, unlocked });
    return { correct, afterMiss, item, unlocked, done: this.answers.length >= this.roundLength };
  }

  // Zusammenklang: jede richtige Taste zählt einzeln, das Ereignis ist erst mit allen Tasten geschafft.
  // Eine falsche Taste beendet es als Fehler (gezählt bei der ersten noch fehlenden Note).
  answerChord(tapped, ms, anyOf) {
    const chord = this.current;
    const notes = chord.notes.map((n) => n.note);
    if (!this.pending) this.pending = chord.notes.map((n) => ({ clef: n.clef, note: n.note }));
    const done = () => this.answers.length >= this.roundLength;
    const hit = this.pending.find((n) => sameKey(tapped, n.note));
    if (hit) {
      recordAnswer(this.stats, hit, true, ms);
      saveStats(this.storage, this.stats);
      this.pending = anyOf ? [] : this.pending.filter((n) => n !== hit);
      if (this.pending.length) return { correct: true, partial: true, item: chord, notes, hit, missing: [...this.pending], unlocked: [], done: false };
      const afterMiss = this.tries > 0;
      this.tries = 0;
      this.answers.push({ item: chord, tapped, correct: !afterMiss, ms, unlocked: [] });
      return { correct: true, afterMiss, item: chord, notes, hit, missing: [], unlocked: [], done: done() };
    }
    // dieselbe Taste ein zweites Mal: nichts passiert
    if (notes.some((n) => sameKey(tapped, n))) return { ignored: true, correct: true, partial: true, item: chord, notes, missing: [...this.pending], unlocked: [], done: false };
    const miss = this.pending[0];
    const missing = [...this.pending];
    recordAnswer(this.stats, miss, false, ms);
    saveStats(this.storage, this.stats);
    this.answers.push({ item: miss, tapped, correct: false, ms, unlocked: [] });
    return { correct: false, item: miss, notes, missing, unlocked: [], done: done() };
  }

  // Im Aufbau die nächsten Noten freischalten, falls die bisherigen sitzen. Freigeschaltetes bleibt.
  unlockIfReady(clef) {
    const count = this.unlocked[clef];
    const order = AUFBAU_ORDER[clef];
    if (count >= order.length || !readyToUnlock(clef, count, this.stats)) return [];
    const next = Math.min(order.length, count + AUFBAU_STEP);
    this.unlocked[clef] = next;
    save(this.storage, AUFBAU_KEY, this.unlocked);
    this.pool = buildPool(this.mode, this.level, this.unlocked);
    return order.slice(count, next).map((note) => ({ clef, note }));
  }

  get progress() {
    return { answered: this.answers.length, total: this.roundLength };
  }

  summary() {
    return summarize(this.answers);
  }
}
