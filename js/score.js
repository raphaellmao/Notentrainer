// Notensatz für Lieder (Stufe 4): Notenwerte, Hälse, Fähnchen, Punkte, Taktstriche, Taktart.
// Liefert SVG-Text zeilenweise, damit sich alles in Node prüfen lässt.
//
// Liedschreibweise: Note + Wert, Takte durch „|“ getrennt, z. B. "C4q D4q E4h | G4w".
// Werte: w = Ganze, h = Halbe, q = Viertel, e = Achtel; ein Punkt dahinter verlängert um die Hälfte.
// Noten werden mit ihrer tatsächlichen Tonhöhe geschrieben ("Bb4q", "F#4h"); ob vor der Note ein
// Zeichen steht, ergibt sich aus Tonart und Takt (siehe accidentalsShown).

import { CLEFS, staffStep, ledgerSteps, parseNote, midiNumber, diatonicIndex, KEYS, keyAccidentals, keySignatureNotes, keySignatureType } from './notes.js';
import { GEOMETRY, SPACE, stepY, WHOLE_NOTE } from './staff.js';
import { CLEF_SHAPES, accidentalSvg } from './clefs.js';

// Tonarten stehen im Notenmodell (notes.js); hier weitergereicht für bestehende Importe
export { KEYS, keyAccidentals, keySignatureNotes, keySignatureType };

// Welches Zeichen steht vor jeder Note? Regeln wie im Notendruck: Die Tonart gilt immer; ein Zeichen
// im Takt gilt für diese Note bis zum Taktstrich; Abweichungen bekommen ♯, ♭ oder das Auflösungszeichen ♮.
export function accidentalsShown(measures, key = 'C') {
  const fromKey = keyAccidentals(key);
  for (const m of measures) {
    const inMeasure = new Map();
    for (const n of m) {
      if (n.rest) continue;
      if (n.tiedFrom) {
        n.showAcc = null; // angebundene Note wiederholt kein Vorzeichen
        continue;
      }
      const { letter, octave, accidental } = parseNote(n.note);
      const id = `${letter}${octave}`;
      const expected = inMeasure.has(id) ? inMeasure.get(id) : fromKey[letter] ?? '';
      n.showAcc = accidental === expected ? null : accidental || 'n';
      inMeasure.set(id, accidental);
    }
  }
  return measures;
}

export const BEATS = { w: 4, h: 2, q: 1, e: 0.5, s: 0.25 }; // in Vierteln (s = Sechzehntel)

export const SCORE = {
  clefArea: 40,
  timeSigWidth: 16,
  lineContent: 170, // Breite für Takte pro Zeile (danach Umbruch)
  right: 6,
  measurePad: 8, // Abstand vom Taktstrich zur ersten Note
  ledgerHalf: 8.5,
  stemLength: 35,
};

// "C4q." → { note: 'C4', value: 'q', dotted: true, beats: 1.5 }; Pausen: "zq", "zh." …
export function parseToken(token) {
  const r = /^z([whqes])(\.?)$/.exec(token);
  if (r) return { rest: true, value: r[1], dotted: r[2] === '.', beats: BEATS[r[1]] * (r[2] ? 1.5 : 1) };
  const m = /^([A-G](?:#|b)?[0-9])([whqes])(\.?)(-?)$/.exec(token);
  if (!m) throw new Error(`Unbekannte Note im Lied: ${token}`);
  const [, note, value, dot, tie] = m;
  parseNote(note); // prüft, ob es die Note gibt (kein Eis, Ces …)
  // "-" am Ende: Haltebogen zur nächsten Note (die wird dann nicht neu angeschlagen)
  return { note, value, dotted: dot === '.', beats: BEATS[value] * (dot ? 1.5 : 1), tie: tie === '-' };
}

// Lied-Text → Takte mit Noten (jede Note mit fortlaufendem Index; Pausen ohne Index)
export function parseMelody(text) {
  let index = 0;
  let last = null;
  return text
    .split('|')
    .map((bar) => bar.trim())
    .filter(Boolean)
    .map((bar) => bar.split(/\s+/).map((t) => {
      const item = parseToken(t);
      if (item.rest) return item;
      // angebundene Note (gleiche Tonhöhe nach Haltebogen): gezeichnet, aber nicht gespielt
      const tied = last?.tie && last.note === item.note;
      last = item;
      return tied ? { ...item, tiedFrom: true } : { ...item, index: index++ };
    }));
}

// nur die zu spielenden (anzuschlagenden) Noten eines Lieds, in Reihenfolge
export const songNotes = (song) => parseMelody(song.melody).flat().filter((n) => !n.rest && !n.tiedFrom);

// Taktart → Länge eines Takts in Vierteln (6/8 = 3 Viertel)
export const measureBeats = ([top, bottom]) => (top * 4) / bottom;

// Auftakt: Ist der erste Takt kürzer als die Taktart, beginnt das Lied vor der ersten Eins.
// → Länge des Auftakts in Vierteln, 0 ohne Auftakt (ein Lied aus nur einem Takt hat keinen).
export function pickupBeats(song) {
  const measures = parseMelody(song.melody);
  if (measures.length < 2) return 0;
  const first = measures[0].reduce((s, n) => s + n.beats, 0);
  return first < measureBeats(song.time) - 1e-9 ? first : 0;
}

const advance = (n) => Math.max(19, 14 + 4 * n.beats); // horizontaler Platz einer Note
const ACC_WIDTH = 9; // zusätzlicher Platz für ein Zeichen vor der Note
const LYRIC_SIZE = 8; // Schriftgröße des Liedtexts (ein Linienabstand = 10)
const lyricWidth = (text) => (text ? text.length * LYRIC_SIZE * 0.52 + 4 : 0);
const widthOf = (n) => Math.max(advance(n), lyricWidth(n.lyric)) + (n.showAcc ? ACC_WIDTH : 0);

// Liedtext → eine Silbe je angeschlagener Note. Schreibweise wie in ABC („w:“):
// Silben mit Leerzeichen oder Bindestrich trennen ("Al-le mei-ne"), "_" = vorige Silbe wird
// weitergesungen (keine neue Silbe auf dieser Note), "*" = Note ohne Text.
export function parseLyrics(text = '') {
  const out = [];
  for (const word of text.trim().split(/[ \t\n]+/).filter(Boolean)) { // geschütztes Leerzeichen hält Wörter unter einer Note zusammen
    const parts = word.split('-');
    parts.forEach((p, i) => {
      if (p === '_' || p === '*') out.push('');
      else if (p !== '') out.push(i < parts.length - 1 ? `${p}-` : p);
    });
  }
  return out;
}
const keySigWidth = (key) => (KEYS[key ?? 'C'][1] ? KEYS[key ?? 'C'][1] * 9 + 5 : 0);

// Beide Hände: Ein Lied kann neben der Melodie (rechte Hand, Violinschlüssel) eine Begleitung
// für die linke Hand haben (song.left, Bassschlüssel, gleiche Takte). hands: 'right' | 'left' | 'both'.
const VOICES = [
  { clef: 'treble', hand: 'right', key: 'melody' },
  { clef: 'bass', hand: 'left', key: 'left' },
];
const voicesOf = (song) => VOICES.filter((v) => song[v.key]);
// ohne linke Hand gibt es nur die Melodie
export const handsFor = (song, hands = 'both') => (song.left ? hands : 'right');
const plays = (song, hands, voice) => {
  const h = handsFor(song, hands);
  return h === 'both' || h === voice.hand;
};

// Was ist nacheinander anzuschlagen? Gleichzeitige Noten beider Hände bilden ein Ereignis
// (Zusammenklang). at/beats in Vierteln ab Liedbeginn; Noten im Ereignis von tief nach hoch.
export function songEvents(song, hands = 'both') {
  const byTime = new Map();
  for (const v of voicesOf(song)) {
    if (!plays(song, hands, v)) continue;
    let t = 0;
    let last = null;
    for (const n of parseMelody(song[v.key]).flat()) {
      if (n.tiedFrom && last) last.beats += n.beats; // Haltebogen verlängert den Ton
      else if (!n.rest) {
        last = { clef: v.clef, hand: v.hand, note: n.note, noteIndex: n.index, beats: n.beats };
        const k = Math.round(t * 1000);
        if (!byTime.has(k)) byTime.set(k, { at: t, notes: [] });
        byTime.get(k).notes.push(last);
      }
      t += n.beats;
    }
  }
  return [...byTime.values()]
    .sort((a, b) => a.at - b.at)
    .map((e, index) => ({
      index,
      at: e.at,
      beats: Math.max(...e.notes.map((n) => n.beats)),
      notes: e.notes.sort((a, b) => midiNumber(a.note) - midiNumber(b.note)),
    }));
}

// Klaviatur für Noten: von C der tiefsten Oktave bis knapp über den höchsten Ton (bis E bzw. H),
// mindestens zwei Oktaven
export function keyboardFor(notes) {
  const midis = notes.map(midiNumber);
  const lowOct = Math.floor(Math.min(...midis) / 12) - 1;
  const top = Math.max(...midis, (lowOct + 3) * 12); // mindestens bis c zwei Oktaven höher
  const oct = Math.floor(top / 12) - 1;
  const pc = top % 12;
  const high = pc === 0 ? `C${oct}` : pc <= 4 ? `E${oct}` : `B${oct}`;
  return [`C${lowOct}`, high];
}

// Klaviatur für ein Lied: Melodie im Bereich c¹–c³ wie im Violinschlüssel, sonst (linke Hand oder
// großer Tonumfang, z. B. importierte Klavierstücke) passend zu allen Tönen des Lieds
export function songKeyboard(song) {
  const all = voicesOf(song).flatMap((v) => parseMelody(song[v.key]).flat().filter((n) => !n.rest).map((n) => n.note));
  const [lo, hi] = CLEFS.treble.keyboard.map(midiNumber);
  if (!song.left && all.every((n) => midiNumber(n) >= lo && midiNumber(n) <= hi)) return CLEFS.treble.keyboard;
  return keyboardFor(all);
}

// Mehr weiße Tasten passen auf dem Handy nicht sinnvoll nebeneinander – darüber zeigt die Klaviatur
// nur den Bereich der aktuellen Zeile
export const MAX_WHITE_KEYS = 22;
export const whiteKeyCount = ([low, high]) => diatonicIndex(high) - diatonicIndex(low) + 1;
// Reicht auch die Zeile zu weit: der Takt der aktuellen Note, und notfalls drei Oktaven um die aktuelle Note.
export function lineKeyboard(layout, lineIndex, currentIndex = null) {
  const playable = layout.lines[lineIndex].notes.filter((n) => !n.passive);
  if (!playable.length) return null;
  const fits = (range) => whiteKeyCount(range) <= MAX_WHITE_KEYS;
  const line = keyboardFor(playable.map((n) => n.note));
  if (fits(line)) return line;
  const cur = playable.find((n) => n.index === currentIndex) ?? playable[0];
  const bar = keyboardFor(playable.filter((n) => n.measure === cur.measure).map((n) => n.note));
  if (fits(bar)) return bar;
  const oct = parseNote(cur.note).octave;
  return [`C${oct - 1}`, `C${oct + 2}`];
}

// Abstand zwischen den Systemen des Klaviersystems (Verschiebung des Bass-Systems)
const GRAND = { brace: 7, gap: 78, gapLyrics: 88, lyricY: 95, clefTop: 10 };

// Zeilen aufteilen und Notenpositionen festlegen. Gleichzeitige Noten beider Hände stehen
// genau übereinander: Jeder Takt besteht aus Spalten (Einsatzzeiten), die Spalte ist so breit
// wie ihr breitestes Element.
export function layoutScore(song, hands = 'both') {
  const grand = !!song.left;
  const voices = voicesOf(song);
  const parsed = voices.map((v) => accidentalsShown(parseMelody(song[v.key]), song.key));
  if (grand && parsed[0].length !== parsed[1].length) throw new Error(`${song.title ?? 'Lied'}: rechte und linke Hand haben unterschiedlich viele Takte`);
  const lyrics = song.lyrics ? parseLyrics(song.lyrics) : null;
  if (lyrics) for (const n of parsed[0].flat()) if (n.index !== undefined) n.lyric = lyrics[n.index] ?? '';
  // Index = Nummer des Ereignisses, in dem die Note angeschlagen wird (für Markierung und Cursor)
  const eventOf = new Map();
  for (const e of songEvents(song, hands)) for (const n of e.notes) eventOf.set(`${n.hand}:${n.noteIndex}`, e.index);
  parsed.forEach((measures, vi) => {
    const passive = !plays(song, hands, voices[vi]);
    for (const n of measures.flat()) {
      n.staff = voices[vi].clef;
      if (n.rest) continue;
      n.noteIndex = n.index;
      n.index = n.index === undefined ? undefined : eventOf.get(`${voices[vi].hand}:${n.index}`);
      if (passive) n.passive = true;
    }
  });
  // Balken-Gruppen je Stimme und Takt (ein Auftakt zählt vom Taktende her)
  const pickup = pickupBeats(song);
  parsed.forEach((measures, vi) =>
    measures.forEach((m, mi) => {
      const offset = mi === 0 && pickup ? measureBeats(song.time) - pickup : 0;
      beamGroups(m, song.time, offset).forEach((g, gi) => g.forEach((n) => (n.beam = `${vi}-${mi}-${gi}`)));
    }),
  );

  const columns = parsed[0].map((_, mi) => {
    const cols = new Map();
    for (const measures of parsed) {
      let t = 0;
      for (const n of measures[mi]) {
        const k = Math.round(t * 1000);
        if (!cols.has(k)) cols.set(k, []);
        cols.get(k).push(n);
        t += n.beats;
      }
    }
    // Platz richtet sich nach der Zeit bis zum nächsten Einsatz: Eine lange Note der einen Hand
    // verteilt sich über die Spalten der anderen (bei einer Hand allein ist das genau die Notenlänge)
    const total = parsed[0][mi].reduce((s, n) => s + n.beats, 0);
    const sorted = [...cols.entries()].sort((a, b) => a[0] - b[0]);
    return sorted.map(([k, items], ci) => {
      const span = ((ci + 1 < sorted.length ? sorted[ci + 1][0] : Math.round(total * 1000)) - k) / 1000;
      const room = (n) => advance({ beats: Math.min(n.beats, span) });
      const acc = Math.max(0, ...items.map((n) => (n.showAcc ? ACC_WIDTH : 0)));
      const body = Math.max(...items.map((n) => (n.rest ? room(n) : Math.max(room(n), lyricWidth(n.lyric)))));
      return { items, acc, body, width: acc + body };
    });
  });
  const natural = columns.map((cs) => SCORE.measurePad + cs.reduce((s, c) => s + c.width, 0) + 3);
  const ks = keySigWidth(song.key);
  // Zeilen füllen. Ein Auftakt steht nie allein in einer Zeile – er gehört zum ersten vollen Takt.
  // Passen beide nur sehr eng zusammen, wird das ganze Notenbild etwas breiter statt die Noten zu quetschen.
  const hasPickup = pickupBeats(song) > 0;
  const MIN_SCALE = 0.8;
  const breakLines = (content) => {
    const out = [];
    let current = null;
    natural.forEach((w, i) => {
      const room = content - ks - (out.length === 0 && !current ? SCORE.timeSigWidth : 0);
      const keepPickup = i === 1 && hasPickup && current?.measures.length === 1;
      if (!current || (current.width + w > current.room && !keepPickup)) {
        current = { measures: [], width: 0, room };
        out.push(current);
      }
      current.measures.push(i);
      current.width += w;
    });
    return out;
  };
  let content = SCORE.lineContent;
  let lines = breakLines(content);
  // Zu eng (ein Auftakt mit seinem Takt, oder ein einzelner sehr voller Takt, z. B. 16 Sechzehntel in einem
  // importierten Klavierstück): das ganze Notenbild etwas breiter, damit nichts übereinander steht
  const tooTight = Math.max(0, ...lines.map((l) => l.width * MIN_SCALE - l.room));
  if (tooTight > 0) {
    content += Math.ceil(tooTight);
    lines = breakLines(content);
  }

  const width = SCORE.clefArea + content + SCORE.right + (grand ? GRAND.brace : 0);
  const dyBass = grand ? (lyrics ? GRAND.gapLyrics : GRAND.gap) : 0;
  const result = {
    width,
    time: song.time,
    key: song.key ?? 'C',
    lyrics: !!lyrics,
    grand,
    dyBass,
    lyricY: grand ? GRAND.lyricY : GEOMETRY.height + 6,
    // Platz für den Text unter dem System bzw. zwischen den Systemen
    height: grand ? dyBass + GEOMETRY.height : lyrics ? GEOMETRY.height + 10 : GEOMETRY.height,
    keySigWidth: ks,
    lines: lines.map((line, li) => {
      const start = SCORE.clefArea + ks + (li === 0 ? SCORE.timeSigWidth : 0);
      const last = li === lines.length - 1;
      const scale = last ? 1 : line.room / line.width; // volle Zeilen auf Breite ziehen
      let x = start;
      const notes = [];
      const rests = [];
      const bars = [];
      for (const mi of line.measures) {
        let nx = x + SCORE.measurePad * scale;
        for (const c of columns[mi]) {
          const cx = +(nx + (c.acc + c.body / 2 - 2) * scale).toFixed(2);
          for (const n of c.items) {
            if (n.rest) {
              rests.push({ ...n, measure: mi, x: cx });
              continue;
            }
            const step = staffStep(n.staff, n.note);
            notes.push({ ...n, measure: mi, step, x: cx, y: stepY(step), ledgerYs: ledgerSteps(step).map(stepY), stemUp: step < 4 });
          }
          nx += c.width * scale;
        }
        x += natural[mi] * scale;
        bars.push(x);
      }
      return { index: li, first: li === 0, last, notes, rests, bars, beams: beamLine(notes) };
    }),
  };
  if (grand) Object.assign(result, grandBounds(result));
  else Object.assign(result, singleBounds(result));
  return result;
}

// Einzelnes System: Reicht eine Note samt Hals über den Rand (viele Hilfslinien, z. B. c⁴), wird das Bild
// nach oben bzw. unten größer – für alle Zeilen gleich, damit nichts springt. Sonst bleibt es wie es war.
function singleBounds(layout) {
  const all = layout.lines.flatMap((l) => l.notes);
  const middle = stepY(4);
  const stemTop = (n) => (n.beamed ? n.stemEnd : n.y - 1 - Math.max(SCORE.stemLength, n.y - middle));
  const stemBottom = (n) => (n.beamed ? n.stemEnd : n.y + 1 + Math.max(SCORE.stemLength, middle - n.y));
  const tops = all.map((n) => Math.min(n.y - 7, n.value !== 'w' && n.stemUp ? stemTop(n) - 1 : Infinity));
  const bottoms = all.map((n) => Math.max(n.y + 7, n.value !== 'w' && !n.stemUp ? stemBottom(n) + 1 : -Infinity));
  const minTop = Math.min(...tops);
  const top = minTop < 0 ? Math.floor(minTop - 4) : 0; // etwas Luft über der höchsten Note
  const extraBottom = Math.max(0, Math.ceil(Math.max(...bottoms) - GEOMETRY.height));
  return { top, height: layout.height - top + extraBottom };
}

// Klaviersystem: Bild auf den tatsächlich benutzten Bereich zuschneiden (gleich für alle Zeilen,
// damit nichts springt) – oben Violinschlüssel bzw. höchste Note, unten tiefste Note der linken Hand
function grandBounds(layout) {
  const all = layout.lines.flatMap((l) => l.notes);
  const middle = stepY(4);
  const reach = (n) => Math.max(SCORE.stemLength, n.stemUp ? n.y - middle : middle - n.y) + 2;
  const stemTop = (n) => (n.beamed ? n.stemEnd - 1 : n.y - reach(n));
  const stemBottom = (n) => (n.beamed ? n.stemEnd + 1 : n.y + reach(n));
  const tops = all.filter((n) => n.staff === 'treble').map((n) => Math.min(n.y - 7, n.value !== 'w' && n.stemUp ? stemTop(n) : Infinity));
  const bottoms = all.filter((n) => n.staff === 'bass').map((n) => Math.max(n.y + 7, n.value !== 'w' && !n.stemUp ? stemBottom(n) : -Infinity));
  const top = Math.floor(Math.min(GRAND.clefTop, ...tops));
  const bottom = Math.ceil(layout.dyBass + Math.max(stepY(0) + 6, ...bottoms));
  return { top, height: bottom - top };
}


// --- Balken: Achtel und Sechzehntel eines Schlags werden verbunden ---
// Gruppen bilden sich je Schlag: im 2/4-, 3/4-, 4/4-Takt je Viertel, in 3/8, 6/8, 9/8, 12/8 je punktierte Viertel.
// Pausen unterbrechen eine Gruppe, eine einzelne Achtel behält ihr Fähnchen. Ein Auftakt zählt vom Taktende her.
export const BEAM = { thickness: 4.5, gap: 7.5, stub: 8, maxRise: 5 };
const beamUnit = ([top, bottom]) => (bottom === 8 && top % 3 === 0 ? 1.5 : 4 / bottom >= 1 ? 1 : 4 / bottom);
const beamable = (n) => !n.rest && (n.value === 'e' || n.value === 's');

// measure: Noten eines Takts; offset: Zeit vor der ersten Note (Auftakt); → Gruppen (Arrays von Noten, je ≥ 2)
export function beamGroups(measure, time, offset = 0) {
  const unit = beamUnit(time);
  const groups = [];
  let current = [];
  let currentBeat = null;
  let t = offset;
  const close = () => {
    if (current.length >= 2) groups.push(current);
    current = [];
    currentBeat = null;
  };
  for (const n of measure) {
    const beat = Math.floor(t / unit + 1e-9);
    const endsInBeat = Math.floor((t + n.beats) / unit - 1e-9) === beat;
    if (beamable(n) && endsInBeat) {
      if (currentBeat !== beat) close();
      current.push(n);
      currentBeat = beat;
    } else close();
    t += n.beats;
  }
  close();
  return groups;
}

// Halsrichtung einer Gruppe: nach der Note, die am weitesten von der Mittellinie entfernt ist
// (gleich weit oben und unten → Hals nach unten, wie bei einer Note auf der Mittellinie)
export function beamStemUp(steps) {
  const far = Math.max(...steps.map((s) => Math.abs(s - 4)));
  return !steps.some((s) => s >= 4 && s - 4 === far);
}

// Balken einer Zeile berechnen: setzt bei jeder Note der Gruppe stemUp, stemEnd (absolutes y) und beamed;
// liefert die Balken als Vierecke { id, staff, passive, points: [[x,y]…] }.
function beamLine(notes) {
  const byId = new Map();
  for (const n of notes) if (n.beam) (byId.get(n.beam) ?? byId.set(n.beam, []).get(n.beam)).push(n);
  const beams = [];
  const middle = stepY(4);
  for (const [id, group] of byId) {
    if (group.length < 2) continue;
    const up = beamStemUp(group.map((n) => n.step));
    const sx = (n) => n.x + (up ? STEM_X : -STEM_X);
    // wie ein einzelner Hals: beginnt 1 neben dem Kopf, mind. stemLength lang, bei Noten weit außen bis zur Mittellinie
    const want = (n) => (up ? Math.min(n.y - 1 - SCORE.stemLength, middle - 1) : Math.max(n.y + 1 + SCORE.stemLength, middle + 1));
    const a = group[0];
    const z = group[group.length - 1];
    // leichte Schräge in Richtung der Melodie, höchstens ein halber Linienabstand
    const rise = Math.max(-BEAM.maxRise, Math.min(BEAM.maxRise, (z.y - a.y) / 2));
    const k = rise / (sx(z) - sx(a));
    const base = (n) => want(n) - k * (sx(n) - sx(a));
    const b = up ? Math.min(...group.map(base)) : Math.max(...group.map(base)); // kein Hals kürzer als gewünscht
    const yAt = (x) => b + k * (x - sx(a));
    for (const n of group) {
      n.stemUp = up;
      n.beamed = true;
      n.stemEnd = +yAt(sx(n)).toFixed(2);
    }
    const t = up ? BEAM.thickness : -BEAM.thickness; // Balken wächst vom Halsende zum Kopf hin
    const quad = (x1, x2, level) => {
      const d = (up ? 1 : -1) * BEAM.gap * level;
      const p = (x, dy) => [+x.toFixed(2), +(yAt(x) + d + dy).toFixed(2)];
      return [p(x1, 0), p(x2, 0), p(x2, t), p(x1, t)];
    };
    const half = 0.6; // halbe Halsbreite: Balken deckt die Hälse ganz ab
    const passive = group.every((n) => n.passive);
    beams.push({ id, staff: a.staff, passive, level: 0, points: quad(sx(a) - half, sx(z) + half, 0) });
    // zweiter Balken für Sechzehntel: über zusammenhängende Sechzehntel, eine einzelne bekommt einen kurzen Stummel
    let i = 0;
    while (i < group.length) {
      if (group[i].value !== 's') { i++; continue; }
      let j = i;
      while (j + 1 < group.length && group[j + 1].value === 's') j++;
      if (j > i) beams.push({ id, staff: a.staff, passive, level: 1, points: quad(sx(group[i]) - half, sx(group[j]) + half, 1) });
      else {
        const x = sx(group[i]);
        const left = i > 0; // zeigt zur Nachbarnote innerhalb der Gruppe
        beams.push({ id, staff: a.staff, passive, level: 1, points: left ? quad(x - BEAM.stub, x + half, 1) : quad(x - half, x + BEAM.stub, 1) });
      }
      i = j + 1;
    }
  }
  return beams;
}

const beamSvg = (beams) =>
  beams.length
    ? `<g class="beams" fill="currentColor">` +
      beams.map((b) => `<path class="beam${b.passive ? ' passive' : ''}" data-beam="${b.id}" data-level="${b.level}" d="M${b.points.map((p) => p.join(' ')).join('L')}Z"/>`).join('') +
      '</g>'
    : '';

// --- Formen (um den Notenmittelpunkt) ---

function ellipsePath(rx, ry, deg) {
  const c = Math.cos((deg * Math.PI) / 180) * rx;
  const s = Math.sin((deg * Math.PI) / 180) * rx;
  const f = (v) => +v.toFixed(3);
  return `M${f(-c)} ${f(-s)}A${rx} ${ry} ${deg} 1 0 ${f(c)} ${f(s)}A${rx} ${ry} ${deg} 1 0 ${f(-c)} ${f(-s)}Z`;
}
const HEAD_FILLED = ellipsePath(6.2, 4.6, -20);
const HEAD_HOLLOW = HEAD_FILLED + ellipsePath(4.9, 2.1, -32);
export const STEM_X = 5.6;

function flag(stemUp, end) {
  // Fähnchen einer Achtel am Halsende (oben rechts bzw. unten rechts)
  const x = stemUp ? STEM_X : -STEM_X;
  const d = stemUp ? 1 : -1;
  const y = end;
  return `<path class="flag" d="M${x} ${y}C${x + 1} ${y + 7 * d} ${x + 9} ${y + 9 * d} ${x + 7} ${y + 21 * d}C${x + 8} ${y + 13 * d} ${x + 4} ${y + 10 * d} ${x} ${y + 9 * d}Z"/>`;
}

// Pausen (absolute Höhe im System): Ganze hängt an der 4. Linie, Halbe liegt auf der Mittellinie
function restShape(r) {
  const l4 = stepY(6);
  const mid = stepY(4);
  const shapes = {
    w: `<path d="M-5 ${l4}h10v5h-10Z"/>`,
    h: `<path d="M-5 ${mid - 5}h10v5h-10Z"/>`,
    q: `<path d="M-2 ${mid - 15}L3.6 ${mid - 8.5}C1 ${mid - 6} 0.5 ${mid - 4} 3.6 ${mid + 0.5}L3 ${mid + 1}C0 ${mid - 0.5} -3 ${mid + 0.5} -1 ${mid + 4.5}C-4.2 ${mid + 2} -5.6 ${mid - 1.5} -0.6 ${mid - 2}L-3.2 ${mid - 6.5}C-0.6 ${mid - 8.5} 0 ${mid - 11} -2 ${mid - 15}Z"/>`,
    e: `<circle cx="-2" cy="${mid - 5.5}" r="2"/><path d="M-2.6 ${mid - 3.7}C-0.6 ${mid - 3} 1.6 ${mid - 4} 3.2 ${mid - 7}L4 ${mid - 6.6}L0 ${mid + 7}H-1.4L2.4 ${mid - 4.2}C0.8 ${mid - 2.6} -1.2 ${mid - 2.2} -2.6 ${mid - 3.7}Z"/>`,
    s: `<circle cx="-1" cy="${mid - 5.5}" r="2"/><circle cx="-2.6" cy="${mid - 0.5}" r="2"/><path d="M-1.6 ${mid - 3.7}C0.4 ${mid - 3} 2.6 ${mid - 4} 4.2 ${mid - 7}L5 ${mid - 6.6}L-0.4 ${mid + 12}H-1.8L1.6 ${mid}C0 ${mid + 1.4} -1.6 ${mid + 1.6} -3.2 ${mid + 1.3}L-3 ${mid + 0.6}C-1.2 ${mid + 0.9} 0.6 ${mid} 2.2 ${mid - 2.6}L3.2 ${mid - 4.2}C1.8 ${mid - 2.6} -0.2 ${mid - 2.2} -1.6 ${mid - 3.7}Z"/>`,
  };
  const dot = r.dotted ? `<circle class="dot" cx="7" cy="${stepY(5)}" r="1.5"/>` : '';
  return shapes[r.value] + dot;
}

// Haltebögen zwischen angebundenen Noten derselben Zeile (unter den Köpfen bei Hals oben, sonst darüber)
function tieArcs(notes) {
  return notes
    .map((n, k) => {
      const prev = notes[k - 1];
      if (!n.tiedFrom || !prev) return '';
      const d = n.stemUp ? 1 : -1;
      const x1 = prev.x + 4;
      const x2 = n.x - 4;
      const y = n.y + 6 * d;
      return `<path class="tie" d="M${x1} ${y}Q${(x1 + x2) / 2} ${y + 7 * d} ${x2} ${y}Q${(x1 + x2) / 2} ${y + 5 * d} ${x1} ${y}Z" fill="currentColor"/>`;
    })
    .join('');
}

function noteShape(n) {
  const middle = stepY(4);
  const parts = [];
  if (n.showAcc) parts.push(accidentalSvg(n.showAcc, n.value === 'w' ? -15 : -13, 0));
  if (n.value === 'w') parts.push(`<path fill-rule="evenodd" d="${WHOLE_NOTE}"/>`);
  else parts.push(`<path class="head" fill-rule="evenodd" d="${n.value === 'h' ? HEAD_HOLLOW : HEAD_FILLED}"/>`);
  let stem = null;
  if (n.value !== 'w') {
    // Hals mind. 3,5 Linienabstände, bei Noten weit außerhalb bis zur Mittellinie
    const len = Math.max(SCORE.stemLength, n.stemUp ? n.y - middle : middle - n.y);
    stem = n.stemUp ? { x: STEM_X, y1: -1, y2: -1 - len } : { x: -STEM_X, y1: 1, y2: 1 + len };
    if (n.beamed) stem.y2 = +(n.stemEnd - n.y).toFixed(2); // Hals bis zum Balken
    parts.push(`<line class="stem" x1="${stem.x}" y1="${stem.y1}" x2="${stem.x}" y2="${stem.y2}" stroke="currentColor" stroke-width="1.2"/>`);
    if (!n.beamed && (n.value === 'e' || n.value === 's')) parts.push(flag(n.stemUp, stem.y2));
    if (!n.beamed && n.value === 's') parts.push(flag(n.stemUp, stem.y2 + (n.stemUp ? 7 : -7))); // Sechzehntel: zwei Fähnchen
  }
  if (n.dotted) {
    // Punkt rechts neben dem Kopf, bei Noten auf einer Linie im Zwischenraum darüber
    const dy = n.step % 2 === 0 ? -SPACE / 2 : 0;
    parts.push(`<circle class="dot" cx="${n.value === 'w' ? 12.5 : 10.5}" cy="${dy}" r="1.5"/>`);
  }
  return parts.join('');
}

// Eine Zeile als SVG. states: { [Notenindex]: 'right' | 'wrong' }, current: Index der aktuellen Note
export function renderScoreLine(layout, lineIndex, { states = {}, current = -1, label = 'Notenzeile' } = {}) {
  if (layout.grand) return renderGrandLine(layout, lineIndex, { states, current, label });
  const g = GEOMETRY;
  const line = layout.lines[lineIndex];
  const top = stepY(8);
  const bottom = stepY(0);
  const staffLines = [0, 2, 4, 6, 8].map((s) => `<line class="staff-line" x1="${g.lineLeft}" y1="${stepY(s)}" x2="${layout.width - 4}" y2="${stepY(s)}"/>`).join('');
  const tx = SCORE.clefArea + layout.keySigWidth + 7;
  const time = line.first
    ? `<g class="time" font-family="'Times New Roman', Georgia, serif" font-weight="700" font-size="21" text-anchor="middle" fill="currentColor">` +
      `<text x="${tx}" y="${stepY(6) + 7.3}">${layout.time[0]}</text><text x="${tx}" y="${stepY(2) + 7.3}">${layout.time[1]}</text></g>`
    : '';
  const keySig = keySignatureNotes('treble', layout.key)
    .map((note, i) => accidentalSvg(keySignatureType(layout.key), SCORE.clefArea + 3 + i * 9, stepY(staffStep('treble', note))).replace('class="accidental"', 'class="accidental key"'))
    .join('');
  const cur = line.notes.find((n) => n.index === current);
  const viewTop = layout.top ?? 0;
  const cursor = cur ? `<rect class="cursor" x="${cur.x - 10}" y="${viewTop + 3}" width="20" height="${layout.height - 6 - (layout.lyrics ? 10 : 0)}" rx="5"/>` : '';
  const ledgers = line.notes
    .flatMap((n) => n.ledgerYs.map((y) => `<line class="ledger-line" data-index="${n.index}" x1="${+(n.x - SCORE.ledgerHalf).toFixed(2)}" y1="${y}" x2="${+(n.x + SCORE.ledgerHalf).toFixed(2)}" y2="${y}"/>`))
    .join('');
  const notes = line.notes
    .map(
      (n) =>
        `<g class="note${n.tiedFrom ? ' tied' : ''}${states[n.index] ? ` ${states[n.index]}` : ''}" data-note="${n.note}" data-index="${n.index ?? ''}" data-value="${n.value}${n.dotted ? '.' : ''}"${n.beamed ? ` data-beam="${n.beam}"` : ''} ` +
        `transform="translate(${n.x} ${n.y})" fill="currentColor">${noteShape(n)}</g>`,
    )
    .join('');
  const bars = line.bars
    .map((x, i) => {
      const end = line.last && i === line.bars.length - 1;
      return end
        ? `<line class="bar-line" x1="${+(x - 5).toFixed(2)}" y1="${top}" x2="${+(x - 5).toFixed(2)}" y2="${bottom}" stroke-width="1.1"/>` +
            `<line class="bar-line final" x1="${+(x - 1.5).toFixed(2)}" y1="${top}" x2="${+(x - 1.5).toFixed(2)}" y2="${bottom}" stroke-width="3"/>`
        : `<line class="bar-line" x1="${+x.toFixed(2)}" y1="${top}" x2="${+x.toFixed(2)}" y2="${bottom}" stroke-width="1.1"/>`;
    })
    .join('');
  return (
    `<svg class="staff seq score" viewBox="0 ${viewTop} ${layout.width} ${layout.height}" style="--seq-ratio: ${layout.width / layout.height}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${label}">` +
    cursor +
    `<g class="staff-lines" stroke="currentColor" stroke-width="${g.lineWidth}">${staffLines}</g>` +
    `<g class="clef" data-clef="treble" transform="translate(${g.clefX} ${stepY(2)}) scale(${SPACE})" fill="currentColor">${CLEF_SHAPES.treble}</g>` +
    keySig +
    time +
    `<g class="ledger-lines" stroke="currentColor" stroke-width="${g.ledgerWidth}">${ledgers}</g>` +
    `<g class="bar-lines" stroke="currentColor">${bars}</g>` +
    tieArcs(line.notes) +
    line.rests.map((r) => `<g class="rest" data-value="${r.value}${r.dotted ? '.' : ''}" transform="translate(${r.x} 0)" fill="currentColor">${restShape(r)}</g>`).join('') +
    notes +
    beamSvg(line.beams ?? []) +
    (layout.lyrics
      ? `<g class="lyrics" font-size="${LYRIC_SIZE}" text-anchor="middle" fill="currentColor">` +
        line.notes
          .filter((n) => n.lyric)
          .map((n) => `<text class="lyric" data-index="${n.index}" x="${n.x}" y="${viewTop + layout.height - 4}">${escapeXml(n.lyric)}</text>`)
          .join('') +
        '</g>'
      : '') +
    `</svg>`
  );
}

// Ein System (Violin- oder Bassschlüssel) des Klaviersystems, um dy nach unten verschoben
function staffBlock(layout, line, clef, dy, states) {
  const g = GEOMETRY;
  const notes = line.notes.filter((n) => n.staff === clef);
  const rests = line.rests.filter((r) => r.staff === clef);
  const staffLines = [0, 2, 4, 6, 8].map((s) => `<line class="staff-line" x1="${g.lineLeft}" y1="${stepY(s)}" x2="${layout.width - GRAND.brace - 4}" y2="${stepY(s)}"/>`).join('');
  const tx = SCORE.clefArea + layout.keySigWidth + 7;
  const time = line.first
    ? `<g class="time" font-family="'Times New Roman', Georgia, serif" font-weight="700" font-size="21" text-anchor="middle" fill="currentColor">` +
      `<text x="${tx}" y="${stepY(6) + 7.3}">${layout.time[0]}</text><text x="${tx}" y="${stepY(2) + 7.3}">${layout.time[1]}</text></g>`
    : '';
  const keySig = keySignatureNotes(clef, layout.key)
    .map((note, i) => accidentalSvg(keySignatureType(layout.key), SCORE.clefArea + 3 + i * 9, stepY(staffStep(clef, note))).replace('class="accidental"', 'class="accidental key"'))
    .join('');
  const ledgers = notes
    .flatMap((n) => n.ledgerYs.map((y) => `<line class="ledger-line" data-index="${n.index ?? ''}" x1="${+(n.x - SCORE.ledgerHalf).toFixed(2)}" y1="${y}" x2="${+(n.x + SCORE.ledgerHalf).toFixed(2)}" y2="${y}"/>`))
    .join('');
  const noteEls = notes
    .map(
      (n) =>
        `<g class="note${n.tiedFrom ? ' tied' : ''}${n.passive ? ' passive' : ''}${states[n.index] && !n.passive ? ` ${states[n.index]}` : ''}" data-note="${n.note}" data-index="${n.index ?? ''}" data-staff="${clef}" data-value="${n.value}${n.dotted ? '.' : ''}"${n.beamed ? ` data-beam="${n.beam}"` : ''} ` +
        `transform="translate(${n.x} ${n.y})" fill="currentColor">${noteShape(n)}</g>`,
    )
    .join('');
  return (
    `<g class="staff-block" data-clef="${clef}" transform="translate(0 ${dy})">` +
    `<g class="staff-lines" stroke="currentColor" stroke-width="${g.lineWidth}">${staffLines}</g>` +
    `<g class="clef" data-clef="${clef}" transform="translate(${g.clefX} ${stepY(CLEFS[clef].anchorStep)}) scale(${SPACE})" fill="currentColor">${CLEF_SHAPES[clef]}</g>` +
    keySig +
    time +
    `<g class="ledger-lines" stroke="currentColor" stroke-width="${g.ledgerWidth}">${ledgers}</g>` +
    tieArcs(notes) +
    rests.map((r) => `<g class="rest" data-value="${r.value}${r.dotted ? '.' : ''}" transform="translate(${r.x} 0)" fill="currentColor">${restShape(r)}</g>`).join('') +
    noteEls +
    beamSvg((line.beams ?? []).filter((b) => b.staff === clef)) +
    '</g>'
  );
}

// Geschweifte Klammer links vom Klaviersystem (von y1 bis y2, rechte Kante bei x)
function brace(x, y1, y2) {
  const m = (y1 + y2) / 2;
  const h = y2 - y1;
  const w = 6;
  return (
    `<path class="brace" fill="currentColor" d="M${x} ${y1}` +
    `C${x - w} ${y1 + h * 0.08} ${x - 1} ${m - h * 0.12} ${x - w} ${m}` +
    `C${x - 1} ${m + h * 0.12} ${x - w} ${y2 - h * 0.08} ${x} ${y2}` +
    `C${x - w + 2} ${y2 - h * 0.1} ${x + 1.2} ${m + h * 0.12} ${x - w + 2.6} ${m}` +
    `C${x + 1.2} ${m - h * 0.12} ${x - w + 2} ${y1 + h * 0.1} ${x} ${y1}Z"/>`
  );
}

// Zeile im Klaviersystem: oben rechte Hand (Violinschlüssel), unten linke Hand (Bassschlüssel),
// Taktstriche durch beide Systeme, Liedtext zwischen den Systemen.
function renderGrandLine(layout, lineIndex, { states, current, label }) {
  const g = GEOMETRY;
  const line = layout.lines[lineIndex];
  const top = stepY(8);
  const bottom = layout.dyBass + stepY(0);
  const cur = line.notes.find((n) => n.index === current && !n.passive);
  const cursor = cur ? `<rect class="cursor" x="${cur.x - 10}" y="${layout.top + 2}" width="20" height="${layout.height - 4}" rx="5"/>` : '';
  const bars = line.bars
    .map((x, i) => {
      const end = line.last && i === line.bars.length - 1;
      return end
        ? `<line class="bar-line" x1="${+(x - 5).toFixed(2)}" y1="${top}" x2="${+(x - 5).toFixed(2)}" y2="${bottom}" stroke-width="1.1"/>` +
            `<line class="bar-line final" x1="${+(x - 1.5).toFixed(2)}" y1="${top}" x2="${+(x - 1.5).toFixed(2)}" y2="${bottom}" stroke-width="3"/>`
        : `<line class="bar-line" x1="${+x.toFixed(2)}" y1="${top}" x2="${+x.toFixed(2)}" y2="${bottom}" stroke-width="1.1"/>`;
    })
    .join('');
  const lyrics = layout.lyrics
    ? `<g class="lyrics" font-size="${LYRIC_SIZE}" text-anchor="middle" fill="currentColor">` +
      line.notes
        .filter((n) => n.lyric && n.staff === 'treble')
        .map((n) => `<text class="lyric" data-index="${n.index ?? ''}" x="${n.x}" y="${layout.lyricY}">${escapeXml(n.lyric)}</text>`)
        .join('') +
      '</g>'
    : '';
  return (
    `<svg class="staff seq score grand" viewBox="0 ${layout.top} ${layout.width} ${layout.height}" style="--seq-ratio: ${layout.width / layout.height}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${label}">` +
    brace(GRAND.brace - 0.5, top, bottom) +
    `<g transform="translate(${GRAND.brace} 0)">` +
    cursor +
    `<line class="system-line" x1="${g.lineLeft}" y1="${top}" x2="${g.lineLeft}" y2="${bottom}" stroke="currentColor" stroke-width="1.2"/>` +
    `<g class="bar-lines" stroke="currentColor">${bars}</g>` +
    staffBlock(layout, line, 'treble', 0, states) +
    staffBlock(layout, line, 'bass', layout.dyBass, states) +
    lyrics +
    '</g></svg>'
  );
}

const escapeXml = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
