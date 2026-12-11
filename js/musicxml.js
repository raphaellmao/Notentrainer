// MusicXML-Import: Noten aus Notenprogrammen (MuseScore, Finale, Sibelius, Noten-Apps) in die Liedschreibweise.
// Liest score-partwise: erste Stimme (Part); bei zwei Systemen (Klavier) oben = rechte Hand (Melodie), unten = linke
// Hand (Begleitung). Je System die erste Stimme; Zusammenklänge: rechts die oberste, links die unterste Note.
// Reine Rechnung ohne DOM (eigener kleiner XML-Leser – läuft im Browser und in Node).

import { midiNumber, noteFromMidi, asFlat, parseNote, helmholtzName, KEYS } from './notes.js';
import { parseMelody, songNotes, parseLyrics } from './score.js';
import { splitDuration } from './abc.js';

// --- kleiner XML-Leser (reicht für MusicXML: Elemente, Attribute, Text, Kommentare, CDATA) ---
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) =>
    e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTITIES[e] ?? m,
  );

export function parseXml(text) {
  const root = { name: '#root', attrs: {}, children: [], text: '' };
  const stack = [root];
  const re = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(text))) {
    const top = stack[stack.length - 1];
    if (m[1] !== undefined) top.text += m[1];
    else if (m[3]) {
      if (m[2]) {
        if (stack.length > 1) stack.pop();
        continue;
      }
      const attrs = {};
      for (const a of m[4].matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]] = decode(a[2] ?? a[3]);
      const node = { name: m[3], attrs, children: [], text: '' };
      top.children.push(node);
      if (!m[5]) stack.push(node);
    } else if (m[6] !== undefined) top.text += decode(m[6]);
  }
  return root;
}
const kids = (n, name) => (n?.children ?? []).filter((c) => !name || c.name === name);
const kid = (n, name) => (n?.children ?? []).find((c) => c.name === name);
const txt = (n, name) => (name ? kid(n, name) : n)?.text.trim() ?? '';
const num = (n, name) => {
  const v = Number(txt(n, name));
  return Number.isFinite(v) ? v : null;
};

// Quintenzirkel → Tonart wie in notes.js (Moll: gleiche Vorzeichen)
const KEY_BY_FIFTHS = Object.fromEntries(Object.entries(KEYS).map(([k, [type, count]]) => [type === 'b' ? -count : count, k]));

// Note aus <pitch> → Schreibweise der App (übliche Namen der schwarzen Tasten, sonst umgeschrieben)
function spellPitch(step, alter, octave, preferFlat) {
  const id = `${step}${{ 1: '#', '-1': 'b', 0: '' }[alter] ?? '?'}${octave}`;
  try {
    parseNote(id);
    return id;
  } catch {
    const midi = midiNumber(`${step}${octave}`) + alter;
    const sharp = noteFromMidi(midi);
    return preferFlat ? asFlat(sharp) : sharp;
  }
}

// Dauer (Viertel) → Liedschreibweise; längere bzw. krumme Werte mit Haltebogen geteilt
function tokens(note, beats, tieOn, warnings) {
  const { parts, exact } = splitDuration(beats);
  if (!exact || !parts.length) warnings.add('Ungewöhnliche Notenlängen (z. B. Triolen) wurden gerundet');
  const use = parts.length ? parts : ['s'];
  return use.map((v, k) => (note ? `${note}${v}${k < use.length - 1 || tieOn ? '-' : ''}` : `z${v}`));
}

// MusicXML-Text → { tunes: [{ song, warnings }], errors }
export function importMusicXml(text) {
  try {
    return { tunes: [convert(text)], errors: [] };
  } catch (err) {
    return { tunes: [], errors: [`MusicXML: ${err.message}`] };
  }
}

export const looksLikeMusicXml = (text) => /<score-(partwise|timewise)\b/.test(text);

function convert(text) {
  const doc = parseXml(text);
  const score = kid(doc, 'score-partwise');
  if (!score) throw new Error(kid(doc, 'score-timewise') ? 'Format „score-timewise“ wird nicht unterstützt – bitte als normales MusicXML exportieren' : 'keine Noten gefunden');
  const warnings = new Set();
  const title = txt(kid(score, 'work'), 'work-title') || txt(score, 'movement-title') || 'Unbenanntes Lied';
  const composer = txt(kids(kid(score, 'identification'), 'creator').find((c) => c.attrs.type === 'composer'));
  const parts = kids(score, 'part');
  if (!parts.length) throw new Error('keine Stimme gefunden');
  if (parts.length > 1) warnings.add(`Nur die erste von ${parts.length} Stimmen übernommen`);
  const measuresXml = kids(parts[0], 'measure');

  // Kopf aus dem ersten Takt (bzw. dem ersten, der es angibt)
  let divisions = 1;
  let fifths = null;
  let time = null;
  let tempo = null;
  let staves = 1;
  const voiceOf = {}; // System → gewählte Stimme
  const bars = []; // je Takt: { lengthDiv, divisions, staff: { 1: [...], 2: [...] }, startRepeat, endRepeat, ending }
  let timeChanged = false;

  for (const mx of measuresXml) {
    const bar = { staff: { 1: [], 2: [] }, startRepeat: false, endRepeat: false, ending: null, divisions };
    let pos = 0;
    let maxPos = 0;
    let lastStart = { 1: 0, 2: 0 };
    for (const el of mx.children) {
      if (el.name === 'attributes') {
        const d = num(el, 'divisions');
        if (d) divisions = bar.divisions = d;
        const k = kid(el, 'key');
        if (k && fifths === null) fifths = num(k, 'fifths') ?? 0;
        else if (k && num(k, 'fifths') !== fifths) warnings.add('Tonartwechsel im Lied: die erste Tonart gilt');
        const t = kid(el, 'time');
        if (t) {
          const tt = [num(t, 'beats'), num(t, 'beat-type')];
          if (!time) time = tt;
          else if (tt[0] !== time[0] || tt[1] !== time[1]) timeChanged = true;
        }
        const s = num(el, 'staves');
        if (s) staves = s;
      } else if (el.name === 'direction' || el.name === 'sound') {
        const snd = el.name === 'sound' ? el : kid(el, 'sound');
        if (tempo === null && snd?.attrs.tempo) tempo = Math.round(Number(snd.attrs.tempo));
        const met = kid(kid(el, 'direction-type'), 'metronome');
        if (tempo === null && met && txt(met, 'beat-unit') === 'quarter') tempo = num(met, 'per-minute');
      } else if (el.name === 'backup') pos -= num(el, 'duration') ?? 0;
      else if (el.name === 'forward') {
        pos += num(el, 'duration') ?? 0;
        maxPos = Math.max(maxPos, pos);
      }
      else if (el.name === 'barline') {
        const rep = kid(el, 'repeat');
        if (rep?.attrs.direction === 'forward') bar.startRepeat = true;
        if (rep?.attrs.direction === 'backward') bar.endRepeat = true;
        const end = kid(el, 'ending');
        if (end && (end.attrs.type === 'start' || end.attrs.type === 'discontinue' || end.attrs.type === 'stop')) {
          const n = Number(String(end.attrs.number ?? '').split(/[ ,]/)[0]);
          if (n) bar.ending = n;
        }
      } else if (el.name === 'note') {
        if (kid(el, 'grace') || kid(el, 'cue')) {
          warnings.add('Vorschlagsnoten werden ausgelassen');
          continue;
        }
        const dur = num(el, 'duration') ?? 0;
        const chord = !!kid(el, 'chord');
        const staff = Math.min(2, num(el, 'staff') ?? 1);
        const voice = txt(el, 'voice') || '1';
        const start = chord ? lastStart[staff] : pos;
        if (!chord) {
          lastStart[staff] = pos;
          pos += dur;
          maxPos = Math.max(maxPos, pos);
        }
        if (voiceOf[staff] === undefined && !kid(el, 'rest')) voiceOf[staff] = voice;
        if (voiceOf[staff] !== undefined && voice !== voiceOf[staff]) {
          if (!kid(el, 'rest')) warnings.add('Nebenstimmen in einem System ausgelassen (je System die erste Stimme)');
          continue;
        }
        const pitch = kid(el, 'pitch');
        const ties = kids(el, 'tie').map((t) => t.attrs.type);
        const n = {
          start,
          dur,
          midi: pitch ? midiNumber(`${txt(pitch, 'step')}${num(pitch, 'octave')}`) + (num(pitch, 'alter') ?? 0) : null,
          pitch: pitch ? { step: txt(pitch, 'step'), alter: Math.round(num(pitch, 'alter') ?? 0), octave: num(pitch, 'octave') } : null,
          tieStart: ties.includes('start'),
          lyric: (() => {
            const l = kids(el, 'lyric').find((x) => !x.attrs.number || x.attrs.number === '1');
            return l ? { text: txt(l, 'text'), syllabic: txt(l, 'syllabic') || 'single' } : null;
          })(),
        };
        const list = bar.staff[staff];
        if (chord) {
          // Zusammenklang: rechts die oberste, links die unterste Note behalten
          const prev = list[list.length - 1];
          if (prev && prev.start === start && n.midi !== null && (prev.midi === null || (staff === 1 ? n.midi > prev.midi : n.midi < prev.midi))) {
            list[list.length - 1] = { ...n, lyric: prev.lyric ?? n.lyric };
          }
          warnings.add('Akkorde: rechts zählt die oberste, links die unterste Note');
        } else list.push(n);
      }
    }
    bar.lengthDiv = maxPos;
    bars.push(bar);
  }
  if (!time) {
    time = [4, 4];
    warnings.add('Keine Taktart angegeben – 4/4 angenommen');
  }
  if (timeChanged) warnings.add('Taktwechsel im Lied: Takte behalten ihre Länge, angezeigt wird die erste Taktart');
  const key = KEY_BY_FIFTHS[fifths ?? 0] ?? 'C';
  const preferFlat = KEYS[key][0] === 'b';

  // Wiederholungen ausschreiben: |: … :| zweimal, beim zweiten Mal ohne das 1. Ende
  const expanded = [];
  let repStart = 0;
  bars.forEach((b, idx) => {
    if (b.startRepeat) repStart = idx;
    expanded.push(b);
    if (b.endRepeat) {
      for (let k = repStart; k <= idx; k++) if (bars[k].ending !== 1) expanded.push(bars[k]);
      repStart = idx + 1;
    }
  });
  if (expanded.length > bars.length) warnings.add('Wiederholungen ausgeschrieben');

  // Takte eines Systems in die Liedschreibweise (Lücken werden zu Pausen)
  const voiceText = (staff) => {
    const lyrics = [];
    const out = expanded.map((b) => {
      const div = b.divisions;
      const length = b.lengthDiv;
      const notes = [...b.staff[staff]].sort((a, c) => a.start - c.start);
      const toks = [];
      let at = 0;
      for (const n of notes) {
        if (n.start > at) toks.push(...tokens(null, (n.start - at) / div, false, warnings));
        if (n.start < at) continue; // überlappt (andere Stimme) – auslassen
        const note = n.pitch ? spellPitch(n.pitch.step, n.pitch.alter, n.pitch.octave, preferFlat) : null;
        toks.push(...tokens(note, n.dur / div, n.tieStart, warnings));
        if (staff === 1 && note) lyrics.push(n);
        at = n.start + n.dur;
      }
      if (length > at) toks.push(...tokens(null, (length - at) / div, false, warnings));
      return toks.join(' ');
    });
    return { text: out.join(' | '), lyrics };
  };
  const right = voiceText(1);
  if (!/[A-G]/.test(right.text)) throw new Error('das obere System enthält keine Noten');
  const song = {
    id: `imp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    title,
    origin: `Importiert${composer ? ` · ${composer}` : ''}`,
    time,
    key,
    tempo: Math.min(200, Math.max(40, tempo ?? 100)),
    melody: right.text,
    imported: true,
  };
  if (staves >= 2) {
    const left = voiceText(2);
    if (/[A-G]/.test(left.text)) song.left = left.text;
  }

  // Tonumfang der rechten Hand: Lage bleibt; außerhalb g–c⁴ geht es nicht (wie beim ABC-Import)
  const midis = songNotes({ melody: song.melody }).map((n) => midiNumber(n.note));
  const lo = Math.min(...midis);
  const hi = Math.max(...midis);
  if (lo < 55 || hi > 96) throw new Error(`Tonumfang der rechten Hand zu groß (${helmholtzName(noteFromMidi(lo))} bis ${helmholtzName(noteFromMidi(hi))}) – möglich ist g bis c⁴`);
  if (lo < 60 || hi > 84) warnings.add(`Großer Tonumfang (${helmholtzName(noteFromMidi(lo))} bis ${helmholtzName(noteFromMidi(hi))}) – die Klaviatur zeigt je Zeile ihren Bereich`);
  parseMelody(song.melody); // prüft das Ergebnis
  if (song.left) parseMelody(song.left);

  // Liedtext (1. Strophe), nur wenn er zu den angeschlagenen Noten passt
  const played = right.lyrics.filter((n, i, arr) => !(i > 0 && arr[i - 1].tieStart && arr[i - 1].midi === n.midi));
  if (played.some((n) => n.lyric?.text)) {
    const words = played.map((n) => (!n.lyric || !n.lyric.text ? '*' : n.lyric.syllabic === 'begin' || n.lyric.syllabic === 'middle' ? `${n.lyric.text.replace(/\s+/g, ' ')}-` : n.lyric.text.replace(/\s+/g, ' ')));
    const lyrics = words.join(' ').replace(/- /g, '-').replace(/-\*/g, '- *');
    if (parseLyrics(lyrics).length === songNotes(song).length) song.lyrics = lyrics;
    else warnings.add('Liedtext weggelassen (passt nicht genau zu den Noten)');
  }
  return { song, warnings: [...warnings] };
}
