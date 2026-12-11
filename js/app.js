// App: verbindet Notendarstellung, Klaviatur, Übungslogik und Klang mit der Oberfläche.

import { CLEFS, germanName, helmholtzName, frequency, noteFromMidi, parseNote, midiNumber, keyOf, asFlat, sameKey, keyName } from './notes.js';
import { Microphone } from './mic.js';
import { SONGS } from './songs.js';
import { layoutScore, renderScoreLine, parseMelody, songNotes, songEvents, songKeyboard, handsFor, measureBeats, pickupBeats, lineKeyboard, whiteKeyCount, MAX_WHITE_KEYS } from './score.js';
import { importAbc } from './abc.js';
import { abcFromLink, abcTitle } from './share.js';
import { importMusicXml, looksLikeMusicXml } from './musicxml.js';
import { isZip, musicXmlFromMxl } from './unzip.js';
import { schedule, judge, missedAfter, summarizeRhythm, TIMING_TEXT, SYNC, estimateOffset, cleanOffsets, systematicShift, TEMPI, tempoAdvice, tempoLabel } from './rhythm.js';
import { TuningSession, MIN_SAMPLES, nearestNote } from './tuning.js';
import { renderStaff, renderSequence, renderChord } from './staff.js';
import { keyboardLayout, keyAtClientPoint, renderKeyboard } from './keyboard.js';
import { Trainer, noteOverview, accidentalOverview, intervalName } from './trainer.js';
import { createBackup, backupFileName, parseBackup, restoreBackup, undoRestore, hasSafetyCopy } from './backup.js';
import { loadHistory, saveHistory, recordNote, recordRound, lastDays, weekSummary, renderHistoryChart } from './history.js';
import { encodeWav, analyseRecording } from './recording.js';
import { Piano } from './audio.js';
import { loadProgress, saveProgress, recordRun, barStatuses, progressSummary, nextSection, sectionOf, progressId, resetProgress } from './songprogress.js';

const SETTINGS_KEY = 'notentrainer.einstellungen.v1';
const DELAY_RIGHT = 600; // ms bis zur nächsten Note nach richtiger Antwort
const DELAY_WRONG = 1500; // … nach falscher Antwort
const SEQ_DELAY_RIGHT = 300; // in Notenfolgen: nach richtiger Note gleich zur nächsten
// Am Klavier (Mikrofon an): kürzere Pausen, damit man im Fluss weiterspielen kann – und Warte-Modus:
// eine falsche Note hält die Aufgabe an, bis die richtige kommt (keine Lösung, kein Weiterspringen)
const MIC_DELAY_RIGHT = 400;
const MIC_SEQ_DELAY_RIGHT = 150;
const MISS_LOCK = 250; // so lange nach einer falschen Note keine weitere Eingabe (Nachklang)
const HINT_AFTER = 2; // ab dem zweiten Fehlversuch zeigt die Klaviatur die richtige Taste
const MISS_SHOW = 1200; // so lange steht „Nochmal – gespielt: …“, danach wieder die Hör-Anzeige

const storage = (() => {
  try {
    return window.localStorage;
  } catch {
    return null; // z. B. Cookies/Speicher im Browser gesperrt
  }
})();

// Importierte Lieder (ABC) – im Browser gespeichert; ungültige Einträge werden übergangen
// Versionsnummer zum Ablesen in der App (gleich wie VERSION in sw.js – ein Test achtet darauf)
const APP_VERSION = '1.29.0';

const USER_SONGS_KEY = 'notentrainer.lieder.v1';
let userSongs = loadUserSongs();
function loadUserSongs() {
  try {
    const list = JSON.parse(storage?.getItem(USER_SONGS_KEY) || '[]');
    return Array.isArray(list)
      ? list.filter((s) => {
          try {
            return s && s.id && s.title && s.melody && parseMelody(s.melody).length > 0;
          } catch {
            return false;
          }
        })
      : [];
  } catch {
    return [];
  }
}
function saveUserSongs() {
  try {
    storage?.setItem(USER_SONGS_KEY, JSON.stringify(userSongs));
    return true;
  } catch {
    return false;
  }
}
const allSongs = () => [...SONGS, ...userSongs];

// Muss vor loadSettings() stehen: Stand es dahinter, scheiterte das Laden still (const noch nicht
// angelegt) und die App startete bis Version 1.9.0 immer mit den Standard-Einstellungen.
const LEVELS = ['aufbau', 1, 2, 'vorzeichen', 'tonarten', 'folgen', 'zweiklaenge', 'lieder'];
const settings = loadSettings();
const practice = loadHistory(storage); // Übungsverlauf je Tag
function logNote(correct, ms) {
  recordNote(practice, correct, ms);
  saveHistory(storage, practice);
}
const trainer = new Trainer({ storage });
const piano = new Piano();

const $ = (sel) => document.querySelector(sel);
const ui = {
  staff: $('#staff'),
  feedback: $('#feedback'),
  keyboard: $('#keyboard'),
  count: $('#count'),
  total: $('#total'),
  progress: $('#progress'),
  sound: $('#sound'),
  sumScore: $('#sum-score'),
  sumRate: $('#sum-rate'),
  sumTime: $('#sum-time'),
  sumWrong: $('#sum-wrong'),
  sumWrongTitle: $('#sum-wrong-title'),
  sumAllRight: $('#sum-all-right'),
  sumUnlocked: $('#sum-unlocked'),
  again: $('#again'),
  sumLines: $('#sum-lines'),
  overviewBtn: $('#overview-btn'),
  overviewList: $('#overview-list'),
  overviewBack: $('#overview-back'),
  toast: $('#toast'),
  micBtn: $('#mic-btn'),
  sumRhythm: $('#sum-rhythm'),
  sumRhythmBox: $('#sum-rhythm-box'),
  sumRhythmHint: $('#sum-rhythm-hint'),
  sumTempo: $('#sum-tempo'),
  sumProgress: $('#sum-progress'),
  beatDots: $('#beat-dots'),
  sectionBtn: $('#section-btn'),
  sectionPanel: $('#section-panel'),
  secFrom: $('#sec-from'),
  secTo: $('#sec-to'),
  rhythmBtn: $('#rhythm-btn'),
  rhythmTempo: $('#rhythm-tempo'),
  songListen: $('#song-listen'),
  hands: $('#hands'),
  songbar: $('#songbar'),
  songTitle: $('#song-title'),
  songLine: $('#song-line'),
  songList: $('#song-list'),
  otherSong: $('#other-song'),
};

const parseLevel = (value) => (['aufbau', 'vorzeichen', 'tonarten', 'folgen', 'zweiklaenge', 'lieder'].includes(value) ? value : Number(value));
const STATUS_TEXT = { sitzt: 'sitzt', wackelt: 'wackelt', ueben: 'üben', neu: 'noch nicht geübt' };
const seconds = (ms) => (ms / 1000).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

let layout = null; // aktuelles Klaviatur-Layout (in Pixeln)
let marks = {}; // gefärbte Tasten
let shownAt = 0; // Zeitpunkt, an dem die aktuelle Note erschienen ist
let locked = true; // während der Rückmeldung keine weiteren Eingaben
let timer = 0;
let toastTimer = 0;
let viewBeforeOverview = 'play';

function loadSettings() {
  const fallback = { mode: 'treble', level: 1, sound: true, refA: 440, song: null, rhythmTempo: 0.8, rhythmOffset: { touch: 0, mic: 0 }, hands: 'both' };
  try {
    const saved = JSON.parse(storage?.getItem(SETTINGS_KEY) || '{}');
    return {
      mode: ['treble', 'bass', 'mixed'].includes(saved.mode) ? saved.mode : fallback.mode,
      level: LEVELS.includes(saved.level) ? saved.level : fallback.level,
      sound: typeof saved.sound === 'boolean' ? saved.sound : fallback.sound,
      // gemessene Stimmung des Klaviers; nur plausible Werte (etwa ±1 Halbton um 440 Hz)
      refA: Number.isFinite(saved.refA) && saved.refA > 410 && saved.refA < 470 ? saved.refA : fallback.refA,
      song: allSongs().some((x) => x.id === saved.song) ? saved.song : fallback.song,
      rhythmTempo: TEMPI.includes(saved.rhythmTempo) ? saved.rhythmTempo : fallback.rhythmTempo,
      // Takt-Abgleich: gemessene Verzögerung beim Tippen bzw. über das Mikrofon (ms)
      rhythmOffset: cleanOffsets(saved.rhythmOffset),
      // Lieder mit Begleitung: welche Hand spielt
      hands: ['both', 'right', 'left'].includes(saved.hands) ? saved.hands : fallback.hands,
    };
  } catch {
    return fallback;
  }
}

function saveSettings() {
  try {
    storage?.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ohne Speicher gelten die Einstellungen nur bis zum Schließen
  }
}

function syncControls() {
  for (const b of document.querySelectorAll('[data-mode]')) b.setAttribute('aria-checked', String(b.dataset.mode === settings.mode));
  $('#level').value = String(settings.level);
  // Lieder stehen im Violinschlüssel – die Schlüsselwahl gilt dort nicht
  document.querySelector('.mode').classList.toggle('inactive', settings.level === 'lieder');
  ui.sound.setAttribute('aria-pressed', String(settings.sound));
  ui.sound.setAttribute('aria-label', settings.sound ? 'Ton ist an – ausschalten' : 'Ton ist aus – einschalten');
}

// Während die Übersicht offen ist, merkt sich die App nur, wohin es danach zurückgeht.
const OVERLAYS = ['overview', 'tune', 'sync', 'mictest'];
function setView(view) {
  if (OVERLAYS.includes(document.body.dataset.view)) viewBeforeOverview = view;
  else document.body.dataset.view = view;
}

function showToast(text) {
  ui.toast.textContent = text;
  ui.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ui.toast.classList.remove('show'), 3000);
}

const noteList = (items) =>
  items.map((it) => (settings.mode === 'mixed' ? `${helmholtzName(it.note)} (${it.clef === 'treble' ? 'Violin' : 'Bass'})` : helmholtzName(it.note))).join(', ');

const percent = (rate) => `${Math.round(rate * 100)} %`;
const dayText = (n) => (n === 1 ? 'an 1 Tag' : `an ${n} Tagen`);

// Übungsverlauf: letzte 7 Tage, Vergleich mit der Woche davor, Säulen der letzten 14 Tage
function renderHistory() {
  const box = $('#history');
  const s = weekSummary(practice);
  if (!s.total.notes) {
    box.innerHTML = '<h3>Übungsverlauf</h3><p class="note-small">Noch kein Verlauf – er beginnt mit der nächsten Übung.</p>';
    return;
  }
  const w = s.week;
  const line = w.notes
    ? `Letzte 7 Tage: <b>${w.notes.toLocaleString('de-DE')} Noten</b> · ${percent(w.rate)} richtig · ${dayText(w.active)}${w.minutes ? ` · etwa ${w.minutes} Min.` : ''}`
    : 'In den letzten 7 Tagen nicht geübt.';
  const p = s.previous;
  let compare = '';
  if (w.notes && p.notes) {
    const diff = Math.round((w.rate - p.rate) * 100);
    compare = `Woche davor: ${percent(p.rate)} richtig (${p.notes.toLocaleString('de-DE')} Noten)` + (diff ? ` – jetzt ${diff > 0 ? `${diff} Punkte besser` : `${-diff} Punkte schwächer`}` : ' – gleich gut');
  }
  const since = new Date(`${s.first}T12:00`).toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric', year: 'numeric' });
  box.innerHTML =
    '<h3>Übungsverlauf</h3>' +
    `<p class="history-sum">${line}</p>` +
    (compare ? `<p class="history-cmp">${compare}</p>` : '') +
    renderHistoryChart(lastDays(practice, 14)) +
    `<p class="note-small">Säule = gespielte Noten am Tag, grün = davon richtig. Insgesamt seit ${since}: ${s.total.notes.toLocaleString('de-DE')} Noten, ${percent(s.total.rate)} richtig.</p>`;
}

function showOverview() {
  stopRhythm();
  if (!OVERLAYS.includes(document.body.dataset.view)) viewBeforeOverview = document.body.dataset.view;
  renderHistory();
  ui.overviewList.innerHTML = ['treble', 'bass']
    .map((clef) => {
      const items = noteOverview(clef, trainer.stats, trainer.unlocked[clef]);
      const count = (list, s) => list.filter((i) => i.status === s).length;
      const open = items.filter((i) => !i.locked).length;
      const cards = (list) =>
        list
          .map((i) => {
            const detail = i.attempts ? `${Math.round(i.rate * 100)} % · ${seconds(i.avgMs)} s` : i.locked ? 'Aufbau: noch gesperrt' : '–';
            return (
              `<figure class="ov ${i.status}${i.locked ? ' locked' : ''}" data-note="${i.note}">${renderStaff(clef, i.note, { label: `${helmholtzName(i.note)} im ${CLEFS[clef].name}` })}` +
              `<figcaption><b>${helmholtzName(i.note)}</b><span class="st">${STATUS_TEXT[i.status]}</span><span>${detail}</span></figcaption></figure>`
            );
          })
          .join('');
      // Noten mit Kreuz und b (Stufe „Vorzeichen“) – aufgeklappt, sobald welche geübt wurden
      const acc = accidentalOverview(clef, trainer.stats);
      const practiced = acc.filter((i) => i.attempts > 0).length;
      return (
        `<h3>${CLEFS[clef].name}</h3>` +
        `<p class="ov-sum">${count(items, 'sitzt')} sitzen · ${count(items, 'wackelt')} wackeln · ${count(items, 'ueben')} üben · Aufbau: ${open} von ${items.length} frei</p>` +
        `<div class="ov-grid">${cards(items)}</div>` +
        `<details class="ov-acc"${practiced ? ' open' : ''}><summary>Mit Vorzeichen (Kreuz und b) · ${practiced ? `${count(acc, 'sitzt')} sitzen · ${count(acc, 'wackelt')} wackeln · ${count(acc, 'ueben')} üben` : 'noch nicht geübt'}</summary>` +
        `<div class="ov-grid">${cards(acc)}</div></details>`
      );
    })
    .join('');
  $('#backup-undo').hidden = !(storage && hasSafetyCopy(storage));
  document.body.dataset.view = 'overview';
  document.querySelector('.overview').scrollTop = 0;
}

// --- Lernstand sichern und wiederherstellen ---

function backupMessage(text, error = false) {
  const el = $('#backup-msg');
  el.textContent = text;
  el.className = error ? 'import-error' : 'backup-ok';
}

async function saveBackup() {
  if (!storage) return backupMessage('Der Browser-Speicher ist nicht verfügbar.', true);
  const name = backupFileName();
  const text = createBackup(storage);
  const file = new File([text], name, { type: 'application/json' });
  try {
    // iPhone/Android: Teilen-Menü („In Dateien sichern“, Mail, Cloud …)
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Notentrainer – Lernstand' });
      return backupMessage(`Gesichert als „${name}“.`);
    }
  } catch (err) {
    if (err?.name === 'AbortError') return backupMessage('Sichern abgebrochen.');
  }
  // sonst als Download
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  backupMessage(`Gesichert als „${name}“ (im Download-Ordner).`);
}

async function loadBackup(file) {
  if (!storage) return backupMessage('Der Browser-Speicher ist nicht verfügbar.', true);
  let parsed;
  try {
    parsed = parseBackup(await file.text());
  } catch (err) {
    return backupMessage(err.message, true);
  }
  const { summary, savedAt } = parsed;
  const when = savedAt ? new Date(savedAt).toLocaleDateString('de-DE') : 'unbekanntem Datum';
  const ok = window.confirm(
    `Lernstand vom ${when} wiederherstellen?\n\n${summary.notes} Noten mit ${summary.attempts} Antworten, ${summary.songs} importierte Lieder, Verlauf von ${summary.days} Tagen.\n\n` +
      'Dein jetziger Stand wird dadurch ersetzt. Eine Sicherheitskopie bleibt – du kannst es danach rückgängig machen.',
  );
  if (!ok) return backupMessage('Wiederherstellen abgebrochen – nichts geändert.');
  restoreBackup(storage, parsed.data);
  location.reload();
}

function undoBackup() {
  if (!storage || !hasSafetyCopy(storage)) return;
  if (!window.confirm('Den Stand von vor dem letzten Wiederherstellen zurückholen?')) return;
  undoRestore(storage);
  location.reload();
}

function closeOverview() {
  document.body.dataset.view = viewBeforeOverview;
  if (viewBeforeOverview === 'play') {
    drawKeyboard();
    if (!locked) shownAt = performance.now(); // Zeit in der Übersicht zählt nicht
  }
}

function startRound() {
  stopRhythm();
  clearTimeout(timer);
  songOffset = 0;
  focus = null;
  trainer.configure(settings.mode, settings.level);
  ui.songbar.hidden = settings.level !== 'lieder';
  ui.otherSong.hidden = settings.level !== 'lieder';
  if (settings.level === 'lieder') {
    const song = allSongs().find((x) => x.id === settings.song);
    if (!song) return showSongs();
    return startSong(song);
  }
  setView('play');
  if (trainer.isSequence) nextSequence();
  else nextNote();
}

// --- Stufe 4: Lieder ---

let songLayout = null;
let currentSong = null;
let playbackUntil = 0; // während „Anhören“ zählt das Mikrofon nicht
let playback = null; // Vorspielen läuft: { bus, timer, micWasOn }
let micQueue = null; // im Mikrofon-Modus während der kurzen Sperre gehörte Note
// Abschnitt üben: { from, to } (Takte, ab 0, einschließlich) – bei „Zeile üben“ zusätzlich line; null = ganzes Lied
let focus = null;
let songOffset = 0; // Nummer des ersten Ereignisses der Runde (beim Zeile-Üben > 0)
const pos = () => songOffset + trainer.position; // Ereignis im Lied (für Markierung und Cursor)

// Stand im Lied für die Karte in der Liederliste (nur wenn schon gespielt)
function cardProgress(song) {
  const bars = barCountOf(song);
  const { solid, played } = progressSummary(songProgress[progressId(song.id, handsFor(song, settings.hands))], bars);
  if (!played) return '';
  return `<span class="song-progress">${solid} von ${bars} Takten sitzen</span>${progressStrip(song, settings.hands, false)}`;
}

function showSongs() {
  stopRhythm();
  stopPlayback();
  clearTimeout(timer);
  const card = (song) => {
    const notes = songNotes(song);
    const range = [...notes].sort((a, b) => frequency(a.note) - frequency(b.note));
    const del = song.imported ? `<button type="button" class="song-delete" data-delete="${song.id}" aria-label="${escapeHtml(song.title)} entfernen">Entfernen</button>` : '';
    return (
      `<div class="song-row"><button type="button" class="song-card" data-song="${song.id}"><b>${escapeHtml(song.title)}</b>` +
      `<span>${escapeHtml(song.origin)}</span><span>${notes.length} Noten · ${helmholtzName(range[0].note)} bis ${helmholtzName(range[range.length - 1].note)} · ${song.time.join('/')}-Takt${pickupBeats(song) ? ' mit Auftakt' : ''}</span>` +
      (song.left ? '<span class="song-hands">🎹 mit linker Hand (Klaviersystem)</span>' : '') +
      cardProgress(song) +
      `</button>${del}</div>`
    );
  };
  ui.songList.innerHTML =
    SONGS.map(card).join('') + (userSongs.length ? `<h3 class="songs-sub">Importiert</h3>${userSongs.map(card).join('')}` : '');
  ui.songbar.hidden = true;
  setView('songs');
}

// Ereignis des Lieds → Aufgabe: Einzelnote oder Zusammenklang (notes) beider Hände
const eventItem = (e) => ({
  clef: e.notes[0].clef,
  note: e.notes[0].note,
  notes: e.notes.length > 1 ? e.notes.map((n) => ({ clef: n.clef, note: n.note })) : undefined,
});

// Ereignisse (Nummern), deren Noten in den Takten from…to stehen
function eventsInBars(layout, from, to) {
  return new Set(layout.lines.flatMap((l) => l.notes).filter((n) => n.index !== undefined && !n.passive && n.measure >= from && n.measure <= to).map((n) => n.index));
}

// Takt-Nummer zum Anzeigen: wie im Notendruck – ein Auftakt ist „Auftakt“, der erste volle Takt ist 1
const barLabel = (song, mi) => (pickupBeats(song) ? (mi === 0 ? 'Auftakt' : String(mi)) : String(mi + 1));
const sectionLabel = (song, f) => (f.from === f.to ? `Takt ${barLabel(song, f.from)}` : `Takt ${barLabel(song, f.from)}–${barLabel(song, f.to)}`);

// part: null (ganzes Lied), Nummer einer Zeile („Zeile üben“) oder { from, to } (Abschnitt, Takte ab 0)
function startSong(song, part = null) {
  stopPlayback();
  micQueue = null;
  currentSong = song;
  const hands = handsFor(song, settings.hands);
  songLayout = layoutScore(song, hands);
  let events = songEvents(song, hands);
  focus = null;
  if (typeof part === 'number' && songLayout.lines[part]) {
    const bars = songLayout.lines[part].notes.map((n) => n.measure).concat(songLayout.lines[part].rests.map((r) => r.measure));
    focus = { from: Math.min(...bars), to: Math.max(...bars), line: part };
  } else if (part && typeof part === 'object') {
    const last = parseMelody(song.melody).length - 1;
    const from = Math.max(0, Math.min(last, part.from));
    focus = { from, to: Math.max(from, Math.min(last, part.to)), line: part.line };
  }
  if (focus) {
    const ids = eventsInBars(songLayout, focus.from, focus.to);
    const inside = events.filter((e) => ids.has(e.index));
    if (inside.length) events = inside;
    else {
      showToast('In diesem Abschnitt ist für die gewählte Hand nichts zu spielen – ganzes Lied.');
      focus = null;
    }
  }
  songOffset = events[0]?.index ?? 0;
  trainer.startSong(events.map(eventItem));
  seqStates = [];
  ui.hands.hidden = !song.left;
  ui.hands.value = settings.hands;
  ui.songTitle.textContent = !focus
    ? song.title
    : focus.line !== undefined
      ? `${song.title} · Zeile ${focus.line + 1} üben`
      : `${song.title} · ${sectionLabel(song, focus)}`;
  document.body.dataset.line = focus?.line !== undefined ? String(focus.line + 1) : '';
  document.body.dataset.section = focus ? `${focus.from + 1}-${focus.to + 1}` : '';
  closeSectionPanel();
  ui.songbar.hidden = false;
  setView('play');
  drawSequence(pos());
  ready();
}

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);

// --- Lieder importieren (ABC) ---

function runImport(text) {
  const out = $('#import-result');
  if (!text.trim()) {
    out.innerHTML = '<p class="import-error">Bitte zuerst ABC-Text einfügen oder eine Datei wählen.</p>';
    return;
  }
  // Ein Import-Link (z. B. in die installierte App eingefügt) enthält den ABC-Text
  try {
    const fromLink = abcFromLink(text);
    // sieht aus wie ein Link auf die App, ist aber keiner, den wir lesen können (z. B. nur teilweise kopiert)
    if (!fromLink && /notentrainer|lied=|%23lied/i.test(text) && !/^\s*[XK]:/m.test(text)) {
      throw new Error('Link nicht erkannt – bitte den ganzen Link kopieren (er ist sehr lang) und hier einfügen.');
    }
    text = fromLink ?? text;
  } catch (err) {
    out.innerHTML = `<p class="import-error">✗ ${escapeHtml(err.message)}</p>`;
    return;
  }
  // MusicXML (aus Notenprogrammen) oder ABC
  const { tunes, errors } = looksLikeMusicXml(text) ? importMusicXml(text) : importAbc(text);
  // dasselbe Lied (gleicher Titel, gleiche Noten) nicht doppelt anlegen
  const same = (a, b) => a.title === b.title && a.melody === b.melody;
  const fresh = tunes.filter((t) => !userSongs.some((s) => same(s, t.song)));
  for (const t of fresh) userSongs.push(t.song);
  const saved = fresh.length ? saveUserSongs() : true;
  const parts = tunes.map(({ song, warnings }) => {
    const existing = userSongs.find((s) => same(s, song)) ?? song;
    if (!fresh.some((t) => t.song === song)) {
      return `<div class="import-ok"><b>✓ ${escapeHtml(song.title)}</b> ist schon im Liederbuch.` +
        `<button type="button" class="link-btn" data-song="${existing.id}">Jetzt spielen</button></div>`;
    }
    const count = songNotes(song).length;
    return (
      `<div class="import-ok"><b>✓ ${escapeHtml(song.title)}</b> – ${count} Noten, ${song.time.join('/')}-Takt` +
      (warnings.length ? `<ul>${warnings.map((w) => `<li>${escapeHtml(w)}</li>`).join('')}</ul>` : '') +
      `<button type="button" class="link-btn" data-song="${song.id}">Jetzt spielen</button></div>`
    );
  });
  parts.push(...errors.map((e) => `<p class="import-error">✗ ${escapeHtml(e)}</p>`));
  if (!saved) parts.push('<p class="import-error">Speichern im Browser nicht möglich – das Lied ist nur bis zum Schließen da.</p>');
  out.innerHTML = parts.join('');
  showSongs();
  $('#import-panel').open = true;
}

// --- Im Takt spielen (Stufe 4): Metronom, Einzählen, Bewertung der Zeitpunkte ---

let rhythm = null; // läuft gerade: { sched, startPerf, results, raf, timers }
let lastRhythm = null; // Ergebnis für die Auswertung

async function startRhythm() {
  if (!currentSong) return;
  stopPlayback();
  stopRhythm();
  clearTimeout(timer);
  piano.unlock();
  if (piano.ctx && piano.ctx.state !== 'running') await piano.ctx.resume().catch(() => {});
  const sched = schedule(currentSong, settings.rhythmTempo, handsFor(currentSong, settings.hands));
  if (focus) {
    // nur der geübte Abschnitt (Zeile oder Takte): ab seinem ersten Takt, ein Takt Einzählen wie sonst
    const first = focus.from;
    const last = focus.to;
    const from = sched.barStartsMs[first];
    const to = sched.barStartsMs[last + 1] ?? sched.totalMs;
    const ids = eventsInBars(layoutScore(currentSong, handsFor(currentSong, settings.hands)), first, last);
    sched.notes = sched.notes.filter((n) => ids.has(n.index)).map((n) => ({ ...n, at: n.at - from }));
    sched.barStartsMs = sched.barStartsMs.slice(first, last + 1).map((t) => t - from);
    sched.totalMs = to - from;
  }
  // bis zur ersten Note: Einzähltakt (+ bei einem Auftakt der Anfang des ersten Takts)
  const firstAt = sched.notes[0]?.at ?? 0;
  // Lied (bzw. Zeile) von vorn
  startSong(currentSong, focus);
  locked = false;
  const countInMs = sched.perBar * sched.beatMs;
  const leadMs = 250;
  const perfNow = performance.now();
  const latency = piano.latencyMs;
  const startPerf = perfNow + leadMs + countInMs + latency;
  rhythm = { sched, startPerf, results: [], raf: 0, timers: [] };
  document.body.dataset.rhythm = 'on';
  document.body.dataset.rhythmStart = String(startPerf); // auch für Tests auslesbar
  ui.rhythmBtn.innerHTML = '■ Stopp';

  // Metronom: ein Takt Einzählen, dann durch das ganze Lied (betont auf der Eins)
  if (piano.ctx && piano.ctx.state === 'running') {
    rhythm.bus = piano.ctx.createGain();
    rhythm.bus.connect(piano.out);
    const audioStart = piano.ctx.currentTime + (leadMs + countInMs) / 1000;
    for (let k = 0; k < sched.perBar; k++) piano.click(audioStart - ((sched.perBar - k) * sched.beatMs) / 1000, k === 0, rhythm.bus);
    // betont auf jeder Eins (auch nach einem Taktwechsel)
    const ones = sched.barStartsMs ?? [];
    const isOne = (ms) => ones.some((t) => Math.abs(t - ms) < 1) || (!ones.length && Math.round(ms / sched.beatMs) % sched.perBar === 0);
    for (let b = 0; b * sched.beatMs < sched.totalMs - 1; b++) piano.click(audioStart + (b * sched.beatMs) / 1000, isOne(b * sched.beatMs), rhythm.bus);
  } else showToast('Ohne Ton – zähle selbst mit');

  // Einzählen anzeigen – bei einem Auftakt weiterzählen bis kurz vor die erste Note („1 2 3 | 1 2 Los!“)
  ui.feedback.className = 'feedback';
  const countBeats = sched.perBar + Math.floor(firstAt / sched.beatMs + 1e-6);
  for (let k = 0; k < countBeats; k++) {
    rhythm.timers.push(
      setTimeout(() => {
        ui.feedback.innerHTML = `<span class="count-in">${(k % sched.perBar) + 1}</span>`;
      }, leadMs + latency + k * sched.beatMs),
    );
  }
  rhythm.timers.push(setTimeout(() => (ui.feedback.innerHTML = '<span class="count-in go">Los!</span>'), startPerf - perfNow + firstAt - 40));

  const tick = () => {
    if (!rhythm) return;
    rhythm.raf = requestAnimationFrame(tick);
    const now = performance.now() - rhythm.startPerf;
    rhythmVisual(now);
    const note = rhythm.sched.notes[trainer.position];
    if (note && now > missedAfter(note, rhythm.sched.quarterMs)) {
      // verpasst: Lied läuft weiter wie echte Musik
      rhythm.results.push({ timing: 'missed', delta: null, correct: false });
      rhythm.chordTiming = null;
      logNote(false, note.durMs);
      seqStates[pos()] = 'wrong';
      const res = trainer.skip();
      ui.feedback.className = 'feedback wrong';
      ui.feedback.innerHTML = `<span class="verdict">verpasst</span><span class="name">${germanName(res.item.note)}</span><span class="octave">${helmholtzName(res.item.note)}</span>`;
      advanceRhythm(res.done);
    }
  };
  rhythm.raf = requestAnimationFrame(tick);
}

function advanceRhythm(done) {
  const { answered, total } = trainer.progress;
  ui.progress.style.width = `${(answered / total) * 100}%`;
  if (done || !trainer.advance()) {
    drawSequence(songOffset + trainer.sequence.length - 1);
    finishRhythm();
    return;
  }
  ui.count.textContent = String(answered + 1);
  drawSequence(pos());
}

function answerInRhythm(tapped, at, source) {
  const note = rhythm.sched.notes[trainer.position];
  if (!note) return;
  // gemessene Verzögerung von Lautsprecher, Bildschirm bzw. Mikrofon herausrechnen (Takt-Abgleich)
  const delta = at - rhythm.startPerf - note.at - (settings.rhythmOffset[source] ?? 0);
  if (delta < -rhythm.sched.beatMs * 1.5) return; // noch beim Einzählen: ignorieren
  if (settings.sound && !mic.active) piano.play(frequency(tapped));
  const timing = judge(delta, rhythm.sched.quarterMs);
  const result = trainer.answer(tapped, 1000, { anyOf: source === 'mic' && !!trainer.current?.notes });
  if (result.ignored) return;
  marks = marksFor(result, tapped);
  drawKeyboard();
  if (result.partial) {
    // Zusammenklang: Zeitpunkt der ersten Taste zählt
    rhythm.chordTiming ??= { timing, delta };
    showFeedback(result, tapped);
    return;
  }
  const first = rhythm.chordTiming ?? { timing, delta };
  rhythm.chordTiming = null;
  logNote(result.correct, note.durMs);
  rhythm.results.push({ timing: first.timing, delta: first.delta, correct: result.correct, source });
  seqStates[pos()] = result.correct ? 'right' : 'wrong';
  const keysShown = marks;
  setTimeout(() => {
    if (marks === keysShown) {
      marks = {};
      drawKeyboard();
    }
  }, 250);
  const names = result.correct && result.notes?.length > 1 ? result.notes.map(germanName).join(' + ') : germanName(result.item.note);
  ui.feedback.className = `feedback ${result.correct ? 'right' : 'wrong'} timing-${first.timing}`;
  ui.feedback.innerHTML =
    `<span class="verdict">${result.correct ? 'Richtig' : 'Falsch'}</span>` +
    `<span class="name">${names}</span>` +
    `<span class="timing">${TIMING_TEXT[first.timing]}</span>`;
  advanceRhythm(result.done);
}

function finishRhythm() {
  if (!rhythm) return;
  lastRhythm = {
    ...summarizeRhythm(rhythm.results),
    shift: systematicShift(rhythm.results, rhythm.sched.quarterMs),
    correct: rhythm.results.filter((r) => r.correct).length,
    factor: settings.rhythmTempo,
    bpm: Math.round(60000 / rhythm.sched.quarterMs),
  };
  stopRhythm();
  locked = true;
  timer = setTimeout(showSummary, 900);
}

// Sichtbarer Takt (am Klavier mit Mikrofon spielt das iPhone das Metronom nur leise über den Hörer):
// Schlag-Punkte über der Ecke des Notenblatts – ein Punkt je Schlag, die Eins hervorgehoben, auch beim Einzählen –
// und eine Linie in den Noten, die zeigt, wo die Musik gerade ist. now: ms seit der ersten Eins (negativ beim Einzählen)
function beatAt(sched, now) {
  const countIn = sched.perBar * sched.beatMs;
  if (now < -countIn - 1 || now > sched.totalMs) return null;
  let barStart = -countIn;
  let barLen = countIn;
  if (now >= 0) {
    const starts = sched.barStartsMs?.length ? sched.barStartsMs : [0];
    let i = starts.length - 1;
    while (i > 0 && starts[i] > now) i--;
    barStart = starts[i];
    barLen = (starts[i + 1] ?? sched.totalMs) - barStart;
  }
  const beats = Math.max(1, Math.round(barLen / sched.beatMs));
  return { beats, beat: Math.min(beats - 1, Math.max(0, Math.floor((now - barStart) / sched.beatMs))), bar: barStart };
}

function rhythmVisual(now) {
  const dots = ui.beatDots;
  const b = beatAt(rhythm.sched, now);
  if (!b) {
    dots.hidden = true;
  } else {
    const key = `${b.bar}:${b.beat}:${b.beats}`;
    if (key !== rhythm.beatKey) {
      rhythm.beatKey = key;
      dots.innerHTML = Array.from({ length: b.beats }, (_, i) => `<i class="${i === b.beat ? 'on' : ''}${i === 0 ? ' one' : ''}"></i>`).join('');
      dots.dataset.beat = String(b.beat + 1);
    }
    const r = ui.staff.querySelector('svg')?.getBoundingClientRect();
    if (r) {
      dots.style.top = `${Math.max(2, r.top - 8)}px`;
      dots.style.left = `${r.right - 8}px`;
    }
    dots.hidden = !r;
  }
  drawPlayhead(now);
}

// Linie in der angezeigten Zeile: zwischen den Noten nach der Zeit verschoben, am Zeilenende bis zum letzten Taktstrich
function drawPlayhead(now) {
  const svg = ui.staff.querySelector('svg');
  if (!svg || !songLayout) return;
  const line = songLayout.lines[shownLine];
  const atOf = new Map(rhythm.sched.notes.map((n) => [n.index, n.at]));
  const seen = new Set();
  const points = line.notes
    .filter((n) => !n.passive && atOf.has(n.index) && !seen.has(n.index) && seen.add(n.index))
    .map((n) => ({ x: n.x, at: atOf.get(n.index) }))
    .sort((a, b) => a.at - b.at);
  let head = svg.querySelector('.playhead');
  if (!points.length || now < points[0].at - rhythm.sched.beatMs * 2) {
    head?.remove();
    return;
  }
  let x;
  const last = points[points.length - 1];
  if (now <= points[0].at) x = points[0].x;
  else if (now >= last.at) {
    const nextAt = rhythm.sched.notes.find((n) => n.at > last.at)?.at ?? rhythm.sched.totalMs;
    const endX = line.bars[line.bars.length - 1] ?? last.x;
    x = last.x + Math.min(1, (now - last.at) / Math.max(1, nextAt - last.at)) * (endX - last.x);
  } else {
    const k = points.findIndex((p) => p.at > now);
    const a = points[k - 1];
    const c = points[k];
    x = a.x + ((now - a.at) / (c.at - a.at)) * (c.x - a.x);
  }
  if (!head) {
    head = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    head.setAttribute('class', 'playhead');
    const vb = svg.viewBox.baseVal;
    head.setAttribute('y1', String(vb.y + 2));
    head.setAttribute('y2', String(vb.y + vb.height - 2));
    // im Klaviersystem liegen die Noten in einer verschobenen Gruppe (Platz für die Klammer)
    (svg.classList.contains('grand') ? svg.querySelector(':scope > g[transform^="translate("]') : svg).appendChild(head);
  }
  head.setAttribute('x1', x.toFixed(1));
  head.setAttribute('x2', x.toFixed(1));
}

function stopRhythm() {
  if (!rhythm) return;
  ui.beatDots.hidden = true;
  ui.staff.querySelector('.playhead')?.remove();
  cancelAnimationFrame(rhythm.raf);
  rhythm.timers.forEach(clearTimeout);
  rhythm.bus?.disconnect(); // vorausgeplante Metronom-Klicks verstummen
  rhythm = null;
  delete document.body.dataset.rhythm;
  delete document.body.dataset.rhythmStart;
  ui.rhythmBtn.innerHTML = '♩ Im Takt<span class="long"> spielen</span>';
}

// Melodie vorspielen (Tempo aus dem Lied, Viertel = 60/Tempo Sekunden).
// iPhone: Solange das Mikrofon läuft, spielt iOS Töne nur leise über den Hörer oben am Telefon.
// Deshalb pausiert das Mikrofon beim Vorspielen und geht danach von selbst wieder an.
function stopPlayback({ resumeMic = true } = {}) {
  if (!playback) return;
  const { bus, timer, micWasOn, timers = [], wasLocked } = playback;
  playback = null;
  clearTimeout(timer);
  timers.forEach(clearTimeout);
  bus.disconnect(); // vorausgeplante Töne verstummen
  playbackUntil = 0;
  ui.songListen.innerHTML = '▶ Anhören';
  // Anzeige zurück auf die Stelle, an der man war (der Durchgang selbst läuft unverändert weiter)
  delete document.body.dataset.playing;
  if (document.body.dataset.view === 'play' && trainer.current) {
    marks = {};
    drawSequence(pos());
    drawKeyboard();
    locked = wasLocked;
  }
  if (micWasOn && resumeMic && !mic.active) startMic();
}

// Was beim Vorspielen erklingt und angezeigt wird: der geübte Abschnitt (oder das ganze Lied) im gewählten Tempo.
// sound: alle Hände (die Begleitung hilft beim Hören); show: die geübten Hände (Cursor und Tasten). Zeiten ab 0 ms.
function playbackPlan(song) {
  const factor = settings.rhythmTempo;
  const hands = handsFor(song, settings.hands);
  const all = schedule(song, factor, 'both');
  const own = schedule(song, factor, hands);
  const from = focus ? all.barStartsMs[focus.from] : 0;
  const to = focus ? (all.barStartsMs[focus.to + 1] ?? all.totalMs) : all.totalMs;
  const inside = (n) => n.at >= from - 1 && n.at < to - 1;
  // erst ab der ersten Note (kein langes Warten bei einem Auftakt oder einer Pause am Anfang)
  const start = Math.min(...[...all.notes, ...own.notes].filter(inside).map((n) => n.at), to);
  const shift = (n) => ({ ...n, at: n.at - start });
  return { sound: all.notes.filter(inside).map(shift), show: own.notes.filter(inside).map(shift), endMs: to - start };
}

async function playSong() {
  if (!currentSong) return;
  if (playback) return stopPlayback();
  const micWasOn = mic.active;
  if (micWasOn) stopMic();
  piano.unlock();
  if (piano.ctx && piano.ctx.state !== 'running') await piano.ctx.resume().catch(() => {});
  const fail = (text) => {
    if (micWasOn && !mic.active) startMic(); // Mikrofon nicht ausgeschaltet zurücklassen
    showToast(text);
  };
  if (!piano.ctx) return fail('Dieser Browser kann keine Töne abspielen.');
  if (piano.ctx.state !== 'running') return fail('Ton ist noch nicht freigegeben – bitte nochmal tippen.');
  if (rhythm) {
    stopRhythm();
    startSong(currentSong, focus);
  }
  // Vorspielen: der geübte Abschnitt im gewählten Tempo; Cursor und Tasten laufen mit
  const plan = playbackPlan(currentSong);
  const bus = piano.ctx.createGain();
  bus.connect(piano.out);
  const leadS = 0.15;
  const t0 = piano.ctx.currentTime + leadS;
  for (const e of plan.sound) for (const note of e.notes) piano.voice(frequency(note), t0 - piano.ctx.currentTime + e.at / 1000, bus);
  const timers = plan.show.map((e) =>
    setTimeout(() => {
      if (!playback) return;
      marks = Object.fromEntries(e.notes.map((n) => [keyOf(n), 'right']));
      drawSequence(e.index);
      drawKeyboard();
      document.body.dataset.playing = String(e.index);
    }, leadS * 1000 + e.at + piano.latencyMs),
  );
  const endMs = leadS * 1000 + plan.endMs;
  playbackUntil = performance.now() + endMs + 800;
  playback = { bus, micWasOn, timers, wasLocked: locked, timer: setTimeout(() => stopPlayback(), endMs + 400) };
  locked = true; // während des Vorspielens keine Antworten
  ui.songListen.innerHTML = '■ Stopp';
  if (micWasOn) showToast('Mikrofon pausiert beim Vorspielen – danach geht es wieder an.');
}

function nextNote() {
  const item = trainer.next();
  if (item.pair) {
    // Zweiklang: beide Tasten gleichzeitig
    ui.staff.innerHTML = renderChord(item.clef, item.notes.map((n) => n.note), { label: `Zweiklang im ${CLEFS[item.clef].name}` });
    return ready();
  }
  ui.staff.innerHTML = renderStaff(item.clef, item.note, {
    key: item.key,
    label: `Note im ${CLEFS[item.clef].name}${item.key ? `, Tonart ${keyName(item.key)}` : ''}`,
  });
  ready();
}

// --- Stufe 3: Notenfolgen ---

let seqStates = []; // je Note der Folge: 'right' | 'wrong' | undefined
let shownLine = 0; // angezeigte Notenzeile (Lieder)

function nextSequence() {
  songOffset = 0;
  trainer.nextSequence();
  seqStates = [];
  drawSequence(pos());
  ready();
}

function drawSequence(current) {
  const seq = trainer.sequence;
  if (settings.level === 'lieder' && songLayout) {
    // Zeile mit der aktuellen Note (am Ende die letzte Zeile)
    const target = Math.min(current, songOffset + seq.length - 1);
    const li = Math.max(0, songLayout.lines.findIndex((l) => l.notes.some((n) => n.index === target)));
    shownLine = li;
    ui.songLine.textContent = `Zeile ${li + 1}/${songLayout.lines.length}`;
    ui.staff.innerHTML = renderScoreLine(songLayout, li, { states: seqStates, current, label: `${currentSong.title}, Zeile ${li + 1}` });
    if (rhythm) drawPlayhead(performance.now() - rhythm.startPerf); // Linie sofort wieder da (kein Flackern)
    return;
  }
  ui.staff.innerHTML = renderSequence(seq[0].clef, seq.map((it) => it.note), {
    states: seqStates,
    current,
    label: `Notenfolge im ${CLEFS[seq[0].clef].name}`,
  });
}

// nach einer Antwort in der Folge: weiter zur nächsten Note, zur nächsten Folge oder zur Auswertung
function continueSequence(done) {
  if (done) return showSummary();
  if (trainer.advance()) {
    drawSequence(pos());
    ready();
    flushMicQueue();
  } else nextSequence();
}

// Mikrofon in Notenfolgen und Liedern: Eine Note, die in der kurzen Pause nach einer richtigen Antwort
// gespielt wurde, nicht verwerfen, sondern danach auswerten (die nächste Note steht ja schon da).
// Gerade bei gehaltenen Tasten gibt es sonst keinen zweiten Anschlag – der Ton wäre verloren.
function flushMicQueue() {
  const q = micQueue;
  micQueue = null;
  if (q && performance.now() - q.heard < 1500 && !locked && trainer.current) answer(noteFromMidi(q.midi), q.at, 'mic');
}

// Aufgabe steht: Tasten zurücksetzen, Zähler aktualisieren, Eingabe freigeben
function ready() {
  marks = {};
  drawKeyboard();
  showFeedback(null);
  const { answered, total } = trainer.progress;
  ui.count.textContent = String(answered + 1);
  ui.total.textContent = String(total);
  ui.progress.style.width = `${(answered / total) * 100}%`;
  shownAt = performance.now();
  locked = false;
}

function drawKeyboard() {
  const clef = trainer.current?.clef ?? (settings.mode === 'bass' ? 'bass' : 'treble');
  const { width, height } = ui.keyboard.getBoundingClientRect();
  if (!width || !height) return;
  // Lieder: eine feste Klaviatur fürs ganze Lied (mit Begleitung über beide Hände)
  let range = settings.level === 'lieder' && currentSong ? songKeyboard(currentSong) : CLEFS[clef].keyboard;
  // sehr großer Tonumfang (importierte Klavierstücke): nur der Bereich der aktuellen Zeile
  if (settings.level === 'lieder' && songLayout && whiteKeyCount(range) > MAX_WHITE_KEYS) range = lineKeyboard(songLayout, shownLine, pos()) ?? range;
  layout = keyboardLayout(range, width, height);
  ui.keyboard.innerHTML = renderKeyboard(layout, { marks });
}

function showFeedback(result, tapped) {
  if (!result) {
    ui.feedback.className = 'feedback';
    if (mic.active) {
      ui.feedback.innerHTML =
        '<span class="listen"><span class="listen-text">Spiel die Note am Klavier</span>' +
        '<span class="mic-level"><i></i></span><span class="heard"></span>' +
        '<button type="button" class="link-btn" data-action="mictest">Test</button></span>';
    } else {
      const hint = trainer.isSequence ? 'Spiel die Noten von links nach rechts.' : trainer.current?.pair ? 'Drück beide Tasten gleichzeitig.' : 'Tippe die passende Taste.';
      ui.feedback.innerHTML = trainer.progress.answered === 0 ? `<span class="hint">${hint}</span>` : '';
    }
    return;
  }
  const { correct, item } = result;
  if (result.partial) {
    // Zusammenklang: erst ein Teil gedrückt
    const rest = result.missing.length;
    ui.feedback.className = 'feedback right partial';
    ui.feedback.innerHTML = `<span class="verdict">Richtig</span><span class="name">${germanName(result.hit.note)}</span><span class="played">noch ${rest === 1 ? 'eine Taste' : `${rest} Tasten`}</span>`;
    return;
  }
  if (correct && result.notes?.length > 1) {
    ui.feedback.className = 'feedback right';
    // Zweiklang-Stufe: Intervall dazu nennen (Terz, Quinte …)
    const interval = item.pair ? ` (${intervalName(result.notes[0], result.notes[1])})` : '';
    ui.feedback.innerHTML =
      `<span class="verdict">Richtig</span><span class="name">${result.notes.map(germanName).join(' + ')}</span>` +
      `<span class="octave">${result.notes.map(helmholtzName).join(' + ')}${interval}</span>`;
    return;
  }
  let played = '';
  if (!correct) {
    // gleiche Taste, andere Oktave? (auch bei schwarzen Tasten, z. B. b¹ statt b²)
    const octaveOff = (midiNumber(tapped) - midiNumber(item.note)) % 12 === 0;
    // schwarze Taste so benennen, wie die Aufgabe geschrieben ist (b-Note → b-Name)
    const shown = parseNote(item.note).flat ? asFlat(tapped) : tapped;
    // Tonart vergessen? (Stammton statt des Tons, den die Tonart vorschreibt)
    const { letter, octave } = parseNote(item.note);
    const forgotKey = item.altered && sameKey(tapped, `${letter}${octave}`);
    const why = forgotKey ? ` – in ${keyName(item.key)} wird ${germanName(`${letter}${octave}`)} zu ${germanName(item.note)}` : octaveOff ? ' – falsche Oktave' : '';
    played = `<span class="played">${mic.active ? 'gespielt' : 'getippt'}: ${helmholtzName(shown)}${why}</span>`;
  }
  ui.feedback.className = `feedback ${correct ? 'right' : 'wrong'}`;
  ui.feedback.innerHTML =
    `<span class="verdict">${correct ? 'Richtig' : 'Falsch'}</span>` +
    `<span class="name">${germanName(item.note)}</span>` +
    `<span class="octave">${helmholtzName(item.note)}</span>${played}`;
}

// --- Mikrofon: am echten Klavier antworten ---

const mic = new Microphone({
  onNote: (midi, at) => {
    if (document.body.dataset.view === 'sync') return syncTap(at, 'mic');
    if (document.body.dataset.view === 'mictest') return; // nur anzeigen, nicht werten
    if (!trainer.current || document.body.dataset.view !== 'play' || performance.now() < playbackUntil) return;
    if (locked) {
      // nur nach einer richtigen Note in einer Folge vormerken (nach einem Fehler wird gerade die Lösung gezeigt)
      if (trainer.isSequence && trainer.answers.at(-1)?.correct) micQueue = { midi, at, heard: performance.now() };
      return;
    }
    answer(noteFromMidi(midi), at, 'mic');
  },
  // Pegel + live gehörte Note anzeigen; nach 8 s Stille einen Hinweis geben
  onLevel: (level, heardMidi) => {
    if (document.body.dataset.view === 'mictest') micTestFrame(level, heardMidi);
    const now = performance.now();
    if (heardMidi !== null) {
      lastHeard = { midi: heardMidi, at: now };
      lastSoundAt = now;
    }
    const bar = ui.feedback.querySelector('.mic-level i');
    if (!bar) return;
    bar.style.width = `${Math.min(100, Math.sqrt(level) * 350)}%`;
    const heard = ui.feedback.querySelector('.heard');
    const showHeard = lastHeard && now - lastHeard.at < 500;
    heard.textContent = showHeard ? `höre: ${helmholtzName(noteFromMidi(lastHeard.midi))}` : '';
    ui.feedback.querySelector('.listen-text').textContent =
      now - lastSoundAt > 8000
        ? 'Ich höre nichts – Handy näher ans Klavier?'
        : (trainer.tries ?? 0) >= HINT_AFTER
          ? 'Spiel die grüne Taste' // Warte-Modus: nach zwei Fehlversuchen zeigt die Klaviatur die Lösung
          : trainer.current?.notes
            ? 'Zusammenklang – nicht erkannt? Oberste Note einzeln nachspielen'
            : 'Spiel die Note am Klavier';
  },
  onEnded: () => {
    stopMic();
    showToast('Mikrofon wurde beendet. Zum Weitermachen wieder antippen.');
  },
  onFrame: (frame, note) => tuneFrame(frame, note),
});
mic.refA = settings.refA;

let lastHeard = null;
let lastSoundAt = 0;

// --- Einmessen: Stimmung des Klaviers messen ---

let tuneSession = null;
let tuneResult = null;
const centsText = (c) => `${c > 0 ? '+' : c < 0 ? '−' : '±'}${Math.abs(c)} Cent`;

async function showTune() {
  if (!OVERLAYS.includes(document.body.dataset.view)) viewBeforeOverview = document.body.dataset.view;
  if (!mic.active) await startMic();
  if (!mic.active) return; // keine Erlaubnis – Hinweis kam schon als Meldung
  tuneSession = new TuningSession();
  tuneResult = null;
  mic.calibrating = true;
  document.body.dataset.view = 'tune';
  $('#tune-result').hidden = true;
  $('#tune-save').disabled = true;
  $('#tune-count').textContent = `0 von ${MIN_SAMPLES} Tönen gemessen`;
  $('#tune-current').textContent =
    settings.refA === 440 ? 'Bisher: Kammerton a¹ = 440 Hz (nicht eingemessen)' : `Bisher eingemessen: a¹ ≈ ${settings.refA.toFixed(1)} Hz`;
}

function tuneFrame(frame, note) {
  if (document.body.dataset.view !== 'tune' || !tuneSession) return;
  // Live-Stimmgerät
  if (frame.freq && frame.clarity >= 0.85 && frame.rms > 0.01) {
    // Taste aus der laufenden Schätzung, Abweichung gegenüber Kammerton 440 Hz (wie im Ergebnis)
    const n = nearestNote(frame.freq, tuneSession.refA ?? settings.refA);
    const cents = Math.round((69 + 12 * Math.log2(frame.freq / 440) - midiNumber(n.note)) * 100);
    $('#tuner-note').textContent = helmholtzName(n.note);
    $('#tuner-cents').textContent = centsText(cents);
    $('#tuner-needle').style.left = `${50 + Math.max(-50, Math.min(50, cents))}%`;
  }
  if (!tuneSession.feed(frame, note !== null)) return;
  const count = tuneSession.samples.length;
  $('#tune-count').textContent = `${Math.min(count, MIN_SAMPLES)} von ${MIN_SAMPLES} Tönen gemessen${count > MIN_SAMPLES ? ` (+${count - MIN_SAMPLES} weitere)` : ''}`;
  tuneResult = tuneSession.result;
  if (tuneResult) showTuneResult(tuneResult);
}

function showTuneResult(r) {
  const dir = r.cents < 0 ? 'zu tief' : 'zu hoch';
  const lines = [];
  if (r.rating === 'gut') lines.push(`<b>Gut gestimmt</b> – Abweichung etwa ${centsText(r.cents)}.`);
  else if (r.rating === 'leicht') lines.push(`<b>Leicht verstimmt:</b> etwa ${Math.abs(r.cents)} Cent ${dir}. Für die App kein Problem – das wird herausgerechnet.`);
  else
    lines.push(
      `<b>Deutlich verstimmt:</b> etwa ${Math.abs(r.cents)} Cent ${dir} (a¹ ≈ ${r.refA.toFixed(0)} Hz). Die App rechnet das heraus. ` +
        'Zum Zusammenspielen mit anderen Instrumenten oder Aufnahmen wäre Stimmen lassen sinnvoll.',
    );
  if (r.spread >= 15) lines.push(`Die Töne weichen unterschiedlich stark ab (etwa ±${r.spread} Cent). Erkennt die App einzelne Töne falsch, liegt es daran – dann hilft nur Stimmen.`);
  const whiteOk = r.whiteShare >= 0.8;
  if (!whiteOk) lines.push('<b>Bitte nur weiße Tasten spielen</b> – einige Töne passten nicht dazu. Einfach weiterspielen.');
  lines.push(`<span class="tune-notes">${r.notes.map((n) => `${helmholtzName(n.note)} ${centsText(n.cents)}`).join(' · ')}</span>`);
  $('#tune-result').innerHTML = lines.map((l) => `<p>${l}</p>`).join('');
  $('#tune-result').hidden = false;
  $('#tune-save').disabled = !whiteOk;
}

function closeTune() {
  mic.calibrating = false;
  tuneSession = null;
  document.body.dataset.view = viewBeforeOverview;
  if (viewBeforeOverview === 'play') {
    drawKeyboard();
    if (!locked) shownAt = performance.now();
    showFeedback(null);
  }
}

function saveTuning(refA) {
  settings.refA = refA;
  mic.refA = refA;
  saveSettings();
  closeTune();
  showToast(refA === 440 ? 'Zurückgesetzt auf a¹ = 440 Hz' : `Eingemessen: a¹ ≈ ${refA.toFixed(1)} Hz`);
}

// --- Mikrofon-Test: was hört das Mikrofon, was zählt, was nicht (und warum) ---
let micTestShown = 0; // Anzahl der bereits angezeigten Protokolleinträge
let recordingFile = null;

async function showMicTest() {
  stopRhythm();
  stopPlayback({ resumeMic: false });
  clearTimeout(timer);
  if (!OVERLAYS.includes(document.body.dataset.view)) viewBeforeOverview = document.body.dataset.view;
  if (!mic.active) await startMic();
  if (!mic.active) return; // keine Erlaubnis – Hinweis kam schon
  document.body.dataset.view = 'mictest';
  micTestShown = -1;
  recordingFile = null;
  $('#mt-rec').disabled = false;
  $('#mt-rec').textContent = '15 Sekunden aufnehmen';
  $('#mt-rec-result').innerHTML = '';
  renderMicLog();
}

function closeMicTest() {
  mic.recording?.finish();
  document.body.dataset.view = viewBeforeOverview;
  if (viewBeforeOverview === 'play') {
    drawKeyboard();
    if (!locked) shownAt = performance.now();
    showFeedback(null);
  }
}

function micTestFrame(level, heardMidi) {
  const floor = mic.listener?.floor ?? 0;
  const pct = (x) => `${Math.min(100, Math.sqrt(x) * 350)}%`;
  $('#mt-level').style.width = pct(level);
  $('#mt-floor').style.left = pct(floor * 2);
  $('#mt-note').textContent = heardMidi !== null ? helmholtzName(noteFromMidi(heardMidi)) : '–';
  $('#mt-info').textContent = level < Math.max(0.003, floor * 2) ? 'zu leise – näher ans Klavier?' : heardMidi !== null ? 'Ton erkannt' : 'Geräusch, kein klarer Ton';
  if ((mic.listener?.events?.length ?? 0) !== micTestShown) renderMicLog();
}

function renderMicLog() {
  const events = mic.listener?.events ?? [];
  micTestShown = events.length;
  $('#mt-log').innerHTML = events.length
    ? events
        .slice(-8)
        .reverse()
        .map((e) => `<li class="${e.counted ? 'ok' : 'no'}"><b>${helmholtzName(noteFromMidi(e.midi))}</b>${e.counted ? `gezählt <span>(${e.reason})</span>` : `nicht gezählt: <span>${e.reason}</span>`}</li>`)
        .join('')
    : '<li class="empty">Noch keine Note gehört – spiel eine Taste.</li>';
}

async function recordForDiagnosis() {
  const btn = $('#mt-rec');
  const out = $('#mt-rec-result');
  btn.disabled = true;
  out.innerHTML = '';
  const seconds = 15;
  let rec;
  try {
    rec = await mic.record(seconds, (p) => (btn.textContent = `Aufnahme läuft … noch ${Math.ceil(seconds * (1 - p))} s`));
  } catch {
    btn.disabled = false;
    btn.textContent = '15 Sekunden aufnehmen';
    out.innerHTML = '<p class="import-error">Aufnahme nicht möglich – ist das Mikrofon an?</p>';
    return;
  }
  btn.disabled = false;
  btn.textContent = 'Neu aufnehmen';
  const { samples, sampleRate } = rec;
  if (samples.length < sampleRate) {
    out.innerHTML = '<p class="import-error">Aufnahme zu kurz.</p>';
    return;
  }
  // gleich auswerten – mit derselben Erkennung und Stimmung wie beim Üben
  const { events } = analyseRecording(samples, sampleRate, { refA: settings.refA });
  const counted = events.filter((e) => e.counted);
  const missed = events.filter((e) => !e.counted);
  const stamp = new Date();
  const p2 = (n) => String(n).padStart(2, '0');
  const name = `notentrainer-aufnahme-${stamp.getFullYear()}-${p2(stamp.getMonth() + 1)}-${p2(stamp.getDate())}-${p2(stamp.getHours())}${p2(stamp.getMinutes())}.wav`;
  recordingFile = new File([encodeWav(samples, sampleRate)], name, { type: 'audio/wav' });
  out.innerHTML =
    `<p><b>${(samples.length / sampleRate).toFixed(0)} s aufgenommen.</b> Darin gezählt: ${counted.length} Noten` +
    (counted.length ? ` (${counted.map((e) => helmholtzName(e.note)).join(' ')})` : '') +
    (missed.length ? `, nicht gezählt: ${missed.length}` : '') +
    '.</p>' +
    '<button type="button" class="primary" id="mt-save">Als Datei sichern</button>';
  $('#mt-save').addEventListener('click', saveRecording);
}

async function saveRecording() {
  if (!recordingFile) return;
  const out = $('#mt-rec-result');
  const msg = (text) => {
    out.querySelector('.mt-saved')?.remove();
    out.insertAdjacentHTML('beforeend', `<p class="mt-saved backup-ok">${text}</p>`);
  };
  try {
    if (navigator.canShare?.({ files: [recordingFile] })) {
      await navigator.share({ files: [recordingFile], title: 'Notentrainer – Aufnahme' });
      return msg(`Gesichert als „${recordingFile.name}“.`);
    }
  } catch (err) {
    if (err?.name === 'AbortError') return msg('Sichern abgebrochen.');
  }
  const url = URL.createObjectURL(recordingFile);
  const a = document.createElement('a');
  a.href = url;
  a.download = recordingFile.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  msg(`Gesichert als „${recordingFile.name}“ (im Download-Ordner).`);
}

// --- Takt-Abgleich ---
let sync = null; // läuft bzw. lief: { beatMs, measured, taps: { touch, mic }, timers, bus, done }
let syncResult = null;
const msText = (ms) => (ms === 0 ? '0 ms' : `${ms > 0 ? '+' : '−'}${Math.abs(ms)} ms`);

function showSync() {
  stopRhythm();
  clearTimeout(timer);
  if (!OVERLAYS.includes(document.body.dataset.view)) viewBeforeOverview = document.body.dataset.view;
  document.body.dataset.view = 'sync';
  resetSync();
}

function resetSync() {
  stopSync();
  sync = null;
  syncResult = null;
  const pad = $('#sync-pad');
  pad.textContent = 'Start';
  pad.classList.remove('running');
  $('#sync-count').innerHTML = mic.active ? 'Mikrofon ist an – du kannst auch am Klavier spielen.' : '&nbsp;';
  $('#sync-result').hidden = true;
  $('#sync-save').disabled = true;
  const o = settings.rhythmOffset;
  $('#sync-current').textContent = `Bisher: Tippen ${msText(o.touch)} · Mikrofon ${msText(o.mic)}`;
}

async function startSync() {
  stopSync();
  piano.unlock();
  if (piano.ctx && piano.ctx.state !== 'running') await piano.ctx.resume().catch(() => {});
  if (!piano.ctx || piano.ctx.state !== 'running') {
    showToast('Ohne Ton geht der Abgleich nicht – bitte nochmal antippen.');
    return;
  }
  const beatMs = 60000 / SYNC.tempo;
  const total = SYNC.countIn + SYNC.beats;
  const leadMs = 400;
  const perfNow = performance.now();
  // Klicks so planen wie bei „Im Takt spielen“ (gemeldete Lautsprecher-Verzögerung schon eingerechnet)
  const first = perfNow + leadMs + piano.latencyMs;
  const clicks = Array.from({ length: total }, (_, k) => first + k * beatMs);
  sync = { beatMs, measured: clicks.slice(SYNC.countIn), taps: { touch: [], mic: [] }, timers: [], bus: piano.ctx.createGain(), done: false };
  document.body.dataset.syncStart = String(sync.measured[0]); // für Tests: erster gemessener Klick
  sync.bus.connect(piano.out);
  const audioStart = piano.ctx.currentTime + leadMs / 1000;
  for (let k = 0; k < total; k++) piano.click(audioStart + (k * beatMs) / 1000, k % 4 === 0, sync.bus);
  const pad = $('#sync-pad');
  pad.classList.add('running');
  pad.textContent = 'Hör zu …';
  $('#sync-count').textContent = 'Einzählen …';
  $('#sync-result').hidden = true;
  $('#sync-save').disabled = true;
  clicks.forEach((at, k) => {
    sync.timers.push(
      setTimeout(() => {
        pad.textContent = k < SYNC.countIn ? `${k + 1}` : 'Tippen!';
        $('#sync-count').textContent = k < SYNC.countIn ? 'Einzählen …' : `Klick ${k - SYNC.countIn + 1} von ${SYNC.beats}`;
        pad.classList.remove('beat');
        void pad.offsetWidth; // Animation neu starten
        pad.classList.add('beat');
      }, at - perfNow),
    );
  });
  sync.timers.push(setTimeout(finishSync, clicks[total - 1] - perfNow + beatMs * 0.6));
}

function syncTap(at, source) {
  if (!sync || sync.done) return;
  sync.taps[source].push(at);
  const pad = $('#sync-pad');
  pad.classList.add('hit');
  setTimeout(() => pad.classList.remove('hit'), 90);
}

function finishSync() {
  if (!sync) return;
  sync.done = true;
  const pad = $('#sync-pad');
  pad.classList.remove('running');
  pad.textContent = 'Nochmal';
  const results = { touch: estimateOffset(sync.taps.touch, sync.measured, sync.beatMs), mic: estimateOffset(sync.taps.mic, sync.measured, sync.beatMs) };
  const label = { touch: 'Tippen', mic: 'Klavier über Mikrofon' };
  const lines = [];
  syncResult = {};
  for (const source of ['touch', 'mic']) {
    const r = results[source];
    if (!r) continue;
    const when = r.offset === 0 ? 'genau mit dem Klick' : `etwa ${Math.abs(r.offset)} ms ${r.offset > 0 ? 'nach' : 'vor'} dem Klick`;
    if (r.steady) {
      syncResult[source] = r.offset;
      lines.push(`<b>${label[source]}:</b> ${when} (gleichmäßig, ${r.count} Treffer). Wird bei „Im Takt spielen“ herausgerechnet.`);
    } else {
      lines.push(`<b>${label[source]}:</b> ${when}, aber ungleichmäßig (etwa ±${r.spread} ms). Bitte nochmal – möglichst genau mit jedem Klick.`);
    }
  }
  if (!lines.length) lines.push('Zu wenige Tipps erkannt. Bitte nochmal und bei jedem Klick tippen (mindestens 6-mal).');
  $('#sync-count').textContent = 'Fertig';
  $('#sync-result').innerHTML = lines.map((l) => `<p>${l}</p>`).join('');
  $('#sync-result').hidden = false;
  $('#sync-save').disabled = Object.keys(syncResult).length === 0;
  document.body.dataset.syncDone = JSON.stringify(results); // für Tests
}

function stopSync() {
  if (!sync) return;
  sync.timers.forEach(clearTimeout);
  sync.bus?.disconnect();
  sync.done = true;
  delete document.body.dataset.syncStart;
}

function saveSync() {
  if (!syncResult) return;
  settings.rhythmOffset = { ...settings.rhythmOffset, ...syncResult };
  saveSettings();
  const o = settings.rhythmOffset;
  closeSync();
  showToast(`Takt-Abgleich gespeichert: Tippen ${msText(o.touch)} · Mikrofon ${msText(o.mic)}`);
}

function closeSync() {
  stopSync();
  sync = null;
  delete document.body.dataset.syncDone;
  document.body.dataset.view = viewBeforeOverview;
  if (viewBeforeOverview === 'play') {
    drawKeyboard();
    if (!locked) shownAt = performance.now();
    showFeedback(null);
  }
}

async function startMic() {
  ui.micBtn.disabled = true;
  try {
    await mic.start();
    lastSoundAt = performance.now();
    showToast(settings.refA === 440 ? 'Mikrofon an. Tipp: unter „Test“ das Klavier einmal einmessen' : 'Mikrofon an – spiel die Noten am Klavier');
  } catch (err) {
    mic.stop();
    const denied = err && (err.name === 'NotAllowedError' || err.name === 'SecurityError');
    showToast(denied ? 'Mikrofon nicht erlaubt. Bitte in den Einstellungen freigeben.' : 'Mikrofon ist hier nicht verfügbar.');
  } finally {
    ui.micBtn.disabled = false;
    syncMic();
  }
}

function stopMic() {
  mic.stop();
  syncMic();
}

function syncMic() {
  ui.micBtn.setAttribute('aria-pressed', String(mic.active));
  ui.micBtn.setAttribute('aria-label', mic.active ? 'Mikrofon ist an – ausschalten' : 'Mikrofon: am echten Klavier antworten');
  if (!locked && document.body.dataset.view === 'play') showFeedback(null);
}

// Mikrofon bei Zusammenklängen: Es hört nur einen Ton sicher. Erkennt es eine Note des Klangs
// (auch in anderer Oktave – in der Simulation hörte es bei f + a¹ ein F, bei c + e¹ ein C),
// zählt der Zusammenklang. Passt nichts (bei e + g¹ hörte es nichts oder Dis), wird es ignoriert
// statt als Fehler gewertet; dann reicht es, die Melodienote einzeln nachzuspielen.
function micChordNote(tapped) {
  const chord = trainer.current?.notes;
  if (!chord) return tapped;
  const exact = chord.find((n) => midiNumber(n.note) === midiNumber(tapped));
  const sameClass = chord.find((n) => (midiNumber(n.note) - midiNumber(tapped)) % 12 === 0);
  const hit = exact ?? sameClass;
  return hit ? keyOf(hit.note) : null;
}

// Tastenfarben nach einer Antwort (bei Zusammenklängen alle Tasten des Klangs)
function marksFor(result, tapped) {
  if (result.partial) return { ...marks, [tapped]: 'right' };
  const m = result.notes?.length > 1 && result.correct ? Object.fromEntries(result.notes.map((n) => [keyOf(n), 'right'])) : { [tapped]: result.correct ? 'right' : 'wrong' };
  if (!result.correct) for (const n of result.missing ?? [result.item]) m[keyOf(n.note)] = 'right'; // b-Noten liegen auf der Taste mit Kreuz-Namen
  return m;
}

function answer(tapped, at = performance.now(), source = 'touch') {
  const chordByMic = source === 'mic' && trainer.current?.notes;
  if (chordByMic) {
    tapped = micChordNote(tapped);
    if (!tapped) return; // Mischklang nicht sicher erkannt: nicht als Fehler werten
  }
  if (rhythm) return answerInRhythm(tapped, at, source);
  locked = true;
  // im Mikrofon-Modus kein eigener Ton – sonst hört sich die App selbst
  if (settings.sound && !mic.active) piano.play(frequency(tapped));
  // Warte-Modus am Klavier: falsche Note → stehen bleiben, bis die richtige kommt
  if (mic.active) {
    const m = trainer.miss(tapped, performance.now() - shownAt);
    if (m?.ignored) {
      locked = false;
      return;
    }
    if (m?.miss) return showMiss(m, tapped);
  }
  const result = trainer.answer(tapped, performance.now() - shownAt, { anyOf: !!chordByMic });
  if (result.ignored) {
    locked = false;
    return;
  }
  // nach Fehlversuchen ist der Fehler schon im Verlauf – nicht nochmal zählen
  if (!result.partial && !result.afterMiss) logNote(result.correct, performance.now() - shownAt);
  marks = marksFor(result, tapped);
  drawKeyboard();
  if (result.partial) {
    showFeedback(result, tapped);
    locked = false; // weitere Tasten des Zusammenklangs
    return;
  }
  showFeedback(result, tapped);
  const { answered, total } = trainer.progress;
  ui.progress.style.width = `${(answered / total) * 100}%`;
  if (result.unlocked.length) showToast(`Neu dazu: ${noteList(result.unlocked)}`);
  if (trainer.isSequence) {
    // nach Fehlversuchen bleibt die Note rot markiert (sie war ein Fehler), auch wenn es jetzt weitergeht
    seqStates[pos()] = result.correct && !result.afterMiss ? 'right' : 'wrong';
    drawSequence(pos());
    const lastOfSequence = trainer.position === trainer.sequence.length - 1;
    // im Fluss lesen: nach richtiger Note gleich weiter, am Ende der Folge kurz das Ergebnis zeigen
    const quick = mic.active ? MIC_SEQ_DELAY_RIGHT : SEQ_DELAY_RIGHT;
    const delay = !result.correct ? DELAY_WRONG : lastOfSequence ? DELAY_RIGHT + 300 : quick;
    timer = setTimeout(() => continueSequence(result.done), delay);
    return;
  }
  timer = setTimeout(result.done ? showSummary : nextNote, result.correct ? (mic.active ? MIC_DELAY_RIGHT : DELAY_RIGHT) : DELAY_WRONG);
}

// Warte-Modus: falsche Taste kurz rot, „Nochmal“, die Aufgabe bleibt. Ab dem zweiten Fehlversuch zeigt die
// Klaviatur die richtige Taste (grün). Der Fehler zählt einmal (Statistik und Verlauf beim ersten Versuch).
function showMiss({ tries, item }, tapped) {
  if (tries === 1) logNote(false, performance.now() - shownAt);
  const targets = item.notes?.length > 1 ? (trainer.pending ?? item.notes) : [item];
  const hint = tries >= HINT_AFTER ? Object.fromEntries(targets.map((n) => [keyOf(n.note), 'right'])) : {};
  const kept = Object.fromEntries(Object.entries(marks).filter(([, v]) => v === 'right')); // Teiltreffer im Akkord bleiben grün
  marks = { ...kept, ...hint, [tapped]: 'wrong' };
  drawKeyboard();
  const shown = parseNote(item.note).flat ? asFlat(tapped) : tapped;
  ui.feedback.className = 'feedback wrong miss';
  ui.feedback.innerHTML =
    `<span class="verdict">Nochmal</span>` +
    `<span class="played">gespielt: ${helmholtzName(shown)}${tries >= HINT_AFTER ? ' – die grüne Taste ist richtig' : ''}</span>`;
  clearTimeout(timer);
  timer = setTimeout(() => {
    marks = { ...kept, ...hint }; // rote Taste wieder aus, Tipp bleibt
    drawKeyboard();
    locked = false;
  }, MISS_LOCK);
  // nach kurzer Zeit wieder die Hör-Anzeige (Pegel, „höre: …“, „Test“) – die Aufgabe wartet weiter
  clearTimeout(missFeedbackTimer);
  missFeedbackTimer = setTimeout(() => {
    if (ui.feedback.classList.contains('miss') && mic.active) showFeedback(null); // Text „Spiel die grüne Taste“ setzt onLevel
  }, MISS_SHOW);
}
let missFeedbackTimer = 0;

// Liedfortschritt: Ergebnis des Durchgangs je Takt merken (fehlerfrei oder nicht). Takte ohne eigene Note
// (Pausentakte, ausgelassene Stellen) im gespielten Bereich zählen als fehlerfrei, damit sie nicht ewig „neu“ sind.
let songProgress = loadProgress(storage);
const barCountOf = (song) => parseMelody(song.melody).length;
function recordSongProgress() {
  if (settings.level !== 'lieder' || !currentSong || !songLayout) return;
  const bars = barCountOf(currentSong);
  const from = focus ? focus.from : 0;
  const to = focus ? focus.to : bars - 1;
  const results = new Map();
  for (let bar = from; bar <= to; bar++) results.set(bar, true);
  for (const n of songLayout.lines.flatMap((l) => l.notes)) {
    if (n.index === undefined || n.passive || n.measure < from || n.measure > to) continue;
    if (seqStates[n.index] !== 'right') results.set(n.measure, false); // falsch, verpasst oder nicht gespielt
  }
  recordRun(songProgress, progressId(currentSong.id, handsFor(currentSong, settings.hands)), results);
  saveProgress(storage, songProgress);
}

// Streifen: ein Feld je Takt, gefärbt nach Stand. interactive: Felder sind Knöpfe (Takt antippen = dort üben)
const STATUS_TEXT_BAR = { sitzt: 'sitzt', fast: 'einmal fehlerfrei', uebt: 'hat zuletzt gehakt', neu: 'noch nicht gespielt' };
function progressStrip(song, hands, interactive) {
  const bars = barCountOf(song);
  const statuses = barStatuses(songProgress[progressId(song.id, handsFor(song, hands))], bars);
  const label = (i) => (pickupBeats(song) ? (i === 0 ? 'Auftakt' : String(i)) : String(i + 1));
  const cells = statuses
    .map((st, i) =>
      interactive
        ? `<button type="button" class="bar-cell ${st}" data-bar="${i}" title="Takt ${label(i)}: ${STATUS_TEXT_BAR[st]}" aria-label="Takt ${label(i)}: ${STATUS_TEXT_BAR[st]}">${(i + 1) % 4 === 1 ? label(i) : ''}</button>`
        : `<i class="bar-cell ${st}"></i>`,
    )
    .join('');
  return `<div class="bar-strip${interactive ? ' big' : ''}" data-song="${song.id}">${cells}</div>`;
}

function renderSongProgress() {
  const box = ui.sumProgress;
  if (settings.level !== 'lieder' || !currentSong) {
    box.hidden = true;
    return;
  }
  const bars = barCountOf(currentSong);
  const entry = songProgress[progressId(currentSong.id, handsFor(currentSong, settings.hands))];
  const { solid, total } = progressSummary(entry, bars);
  const next = nextSection(entry, bars);
  const name = (f) => (f.from === f.to ? `Takt ${f.from + 1}` : `Takt ${f.from + 1}–${f.to + 1}`);
  box.innerHTML =
    `<p><b>Fortschritt im Lied:</b> ${solid} von ${total} Takten sitzen</p>` +
    progressStrip(currentSong, settings.hands, true) +
    '<p class="bar-legend"><i class="bar-cell sitzt"></i> sitzt <i class="bar-cell fast"></i> einmal fehlerfrei <i class="bar-cell uebt"></i> gehakt <i class="bar-cell neu"></i> neu · Takt antippen = dort üben</p>' +
    (next
      ? `<button type="button" class="primary next-section" data-from="${next.from}" data-to="${next.to}">Als Nächstes: ${name(next)} üben</button>`
      : '<p class="all-solid"><b>Alle Takte sitzen.</b> Jetzt das ganze Lied – oder im Takt und schneller.</p>') +
    (progressSummary(entry, bars).played ? '<button type="button" class="link-btn reset-progress" data-action="reset-progress">Fortschritt zurücksetzen</button>' : '');
  box.hidden = false;
}

// Neu anfangen: Fortschritt des aktuellen Lieds (für die gewählten Hände) löschen – nach Rückfrage
function resetSongProgress() {
  if (!currentSong) return false;
  const id = progressId(currentSong.id, handsFor(currentSong, settings.hands));
  if (!songProgress[id]) {
    showToast('Für dieses Lied gibt es noch keinen Fortschritt.');
    return false;
  }
  if (!window.confirm(`Fortschritt für „${currentSong.title}“ zurücksetzen? Alle Takte stehen dann wieder auf „neu“.`)) return false;
  resetProgress(songProgress, id);
  saveProgress(storage, songProgress);
  showToast('Fortschritt zurückgesetzt – du fängst neu an.');
  return true;
}

function showSummary() {
  const s = trainer.summary();
  recordRound(practice);
  saveHistory(storage, practice);
  recordSongProgress();
  const rhythmRun = lastRhythm; // bei „Im Takt“ gibt das Tempo die Zeit vor – Antwortzeit ohne Aussage
  ui.sumRhythmBox.hidden = !lastRhythm;
  if (lastRhythm) {
    const r = lastRhythm;
    ui.sumRhythmHint.hidden = !r.shift;
    ui.sumRhythmHint.textContent = r.shift
      ? `Fast alles war etwa ${Math.abs(r.shift)} ms ${r.shift > 0 ? 'zu spät' : 'zu früh'} – oft liegt das an der Verzögerung von Handy, Kopfhörer oder Mikrofon. Ein Takt-Abgleich rechnet sie heraus.`
      : '';
    ui.sumRhythm.textContent =
      `Im Takt: ${r.ok} von ${r.total} · ${r.early} zu früh · ${r.late} zu spät · ${r.missed} verpasst` +
      (r.total - r.missed ? ` · Abweichung im Schnitt ${r.avgAbsMs} ms` : '') +
      ` · Tempo ${tempoLabel(r.factor)} (♩ = ${r.bpm})`;
    // Tempo steigern wie beim Üben mit Metronom
    const advice = tempoAdvice(r, r.factor);
    ui.sumTempo.hidden = !advice;
    ui.sumTempo.innerHTML = advice
      ? `<p>${advice.faster ? 'Sauber im Takt – bereit für mehr Tempo?' : 'Noch etwas langsamer üben, bis es sitzt.'}</p>` +
        `<button type="button" class="secondary" data-tempo="${advice.factor}">${advice.faster ? 'Schneller' : 'Langsamer'}: ${tempoLabel(advice.factor)} im Takt</button>`
      : '';
    lastRhythm = null;
  }
  ui.sumScore.textContent = `${s.correct}/${s.total}`;
  ui.sumRate.textContent = `richtig (${Math.round(s.rate * 100)} %)`;
  ui.sumTime.textContent = rhythmRun ? '–' : `${seconds(s.avgMs)} s`;
  ui.sumUnlocked.hidden = s.unlocked.length === 0;
  ui.sumUnlocked.textContent = `Neu freigeschaltet: ${noteList(s.unlocked)}`;
  ui.sumWrong.innerHTML = s.wrong
    .map(
      (w) =>
        `<figure>${renderStaff(w.clef, w.note, { key: w.key, label: `${helmholtzName(w.note)} im ${CLEFS[w.clef].name}${w.key ? `, ${keyName(w.key)}` : ''}` })}` +
        `<figcaption><b>${germanName(w.note)}</b> ${helmholtzName(w.note)}${w.key ? ` <span>${keyName(w.key)}</span>` : ''}${w.count > 1 ? ` <span>${w.count}×</span>` : ''}</figcaption></figure>`,
    )
    .join('');
  ui.sumWrongTitle.hidden = s.wrong.length === 0;
  ui.sumAllRight.hidden = s.wrong.length > 0;
  renderLineChoices();
  renderSongProgress();
  setView('summary');
}

// Lieder: Zeilen mit Fehlern gezielt üben (und beim Zeile-Üben: nochmal, nächste, ganzes Lied)
function lineErrors() {
  const errors = new Map();
  if (!songLayout) return errors;
  songLayout.lines.forEach((line, li) => {
    const wrong = new Set(line.notes.filter((n) => n.index !== undefined && seqStates[n.index] === 'wrong').map((n) => n.index)).size;
    if (wrong) errors.set(li, wrong);
  });
  return errors;
}

function renderLineChoices() {
  const box = ui.sumLines;
  if (settings.level !== 'lieder' || !songLayout) {
    box.hidden = true;
    return;
  }
  const errors = lineErrors();
  const button = (li, text) => `<button type="button" class="secondary line-btn" data-line="${li}">${text}</button>`;
  let html = '';
  if (focus && focus.line !== undefined) {
    const line = focus.line;
    const next = line + 1 < songLayout.lines.length ? line + 1 : null;
    html =
      `<p><b>${errors.size ? 'Diese Zeile hat noch gehakt.' : `Zeile ${line + 1} sitzt!`}</b> „Nochmal“ übt sie noch einmal.</p>` +
      (next !== null ? button(next, `Zeile ${next + 1} üben`) : '') +
      button('all', 'Ganzes Lied');
  } else if (focus) {
    // Abschnitt: nochmal, der nächste gleich lange Abschnitt, ganzes Lied
    const bars = parseMelody(currentSong.melody).length;
    const len = focus.to - focus.from + 1;
    const next = focus.to + 1 < bars ? { from: focus.to + 1, to: Math.min(bars - 1, focus.to + len) } : null;
    const wrong = new Set(seqStates.map((s, i) => (s === 'wrong' ? i : -1)).filter((i) => i >= 0)).size;
    html =
      `<p><b>${wrong ? `${sectionLabel(currentSong, focus)} hat noch gehakt.` : `${sectionLabel(currentSong, focus)} sitzt!`}</b> „Nochmal“ übt den Abschnitt noch einmal.</p>` +
      (next ? `<button type="button" class="secondary line-btn" data-from="${next.from}" data-to="${next.to}">Weiter: ${sectionLabel(currentSong, next)}</button>` : '') +
      button('all', 'Ganzes Lied');
  } else if (errors.size) {
    html =
      '<p><b>Zeilen mit Fehlern gezielt üben:</b></p>' +
      [...errors].map(([li, n]) => button(li, `Zeile ${li + 1} <span>(${n} ${n === 1 ? 'Fehler' : 'Fehler'})</span>`)).join('');
  }
  box.innerHTML = html;
  box.hidden = !html;
}

// --- Eingaben ---

ui.keyboard.addEventListener('pointerdown', (event) => {
  // weitere Finger nur bei Zusammenklängen (zwei Tasten gleichzeitig), sonst zählt nur der erste
  if ((!event.isPrimary && !trainer.current?.notes) || event.button > 0) return;
  event.preventDefault();
  if (locked || !layout || !trainer.current) return;
  // Zeitpunkt des Antippens (für „Im Takt“) – timeStamp ist auf derselben Uhr wie performance.now()
  answer(keyAtClientPoint(layout, ui.keyboard.getBoundingClientRect(), event.clientX, event.clientY), event.timeStamp || performance.now());
});
ui.keyboard.addEventListener('contextmenu', (event) => event.preventDefault());

for (const button of document.querySelectorAll('[data-mode]')) {
  button.addEventListener('click', () => {
    if (settings.mode === button.dataset.mode) return;
    settings.mode = button.dataset.mode;
    saveSettings();
    syncControls();
    startRound();
  });
}

$('#level').addEventListener('change', (event) => {
  const level = parseLevel(event.target.value);
  if (settings.level === level) return;
  settings.level = level;
  saveSettings();
  syncControls();
  if (level === 'lieder') showSongs();
  else startRound();
});

ui.songList.addEventListener('click', (event) => {
  const del = event.target.closest('[data-delete]');
  if (del) {
    const song = userSongs.find((x) => x.id === del.dataset.delete);
    if (song && window.confirm(`„${song.title}“ aus dem Liederbuch entfernen?`)) {
      userSongs = userSongs.filter((x) => x !== song);
      saveUserSongs();
      if (settings.song === song.id) settings.song = null;
      saveSettings();
      showSongs();
    }
    return;
  }
  const card = event.target.closest('[data-song]');
  if (!card) return;
  settings.song = card.dataset.song;
  saveSettings();
  startRound();
});
$('#song-list-btn').addEventListener('click', showSongs);
$('#import-run').addEventListener('click', () => runImport($('#import-text').value));
$('#import-file').addEventListener('change', async (event) => {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  const bytes = new Uint8Array(await file.arrayBuffer());
  let text;
  try {
    if (isZip(bytes)) text = await musicXmlFromMxl(bytes); // .mxl (gepacktes MusicXML)
    else if (bytes[0] === 0xff && bytes[1] === 0xfe) text = new TextDecoder('utf-16le').decode(bytes); // manche Programme speichern UTF-16
    else if (bytes[0] === 0xfe && bytes[1] === 0xff) text = new TextDecoder('utf-16be').decode(bytes);
    else text = new TextDecoder('utf-8').decode(bytes);
  } catch (err) {
    $('#import-result').innerHTML = `<p class="import-error">✗ ${escapeHtml(file.name)}: ${escapeHtml(err.message)}</p>`;
    return;
  }
  // MusicXML ist sehr lang – nicht ins Textfeld schreiben, nur importieren
  $('#import-text').value = looksLikeMusicXml(text) ? '' : text;
  runImport(text);
});
$('#import-result').addEventListener('click', (event) => {
  const play = event.target.closest('[data-song]');
  if (!play) return;
  settings.song = play.dataset.song;
  saveSettings();
  startRound();
});
$('#song-listen').addEventListener('click', playSong);
ui.rhythmBtn.addEventListener('click', () => {
  if (rhythm) {
    stopRhythm();
    startSong(currentSong, focus);
  } else startRhythm();
});
ui.rhythmTempo.value = String(settings.rhythmTempo);
ui.rhythmTempo.addEventListener('change', () => {
  settings.rhythmTempo = Number(ui.rhythmTempo.value);
  saveSettings();
  if (rhythm) startRhythm();
});
ui.otherSong.addEventListener('click', showSongs);
// Empfehlung aus der Auswertung: neues Tempo übernehmen und gleich wieder im Takt spielen
ui.sumTempo.addEventListener('click', (event) => {
  const b = event.target.closest('[data-tempo]');
  if (!b || !currentSong) return;
  settings.rhythmTempo = Number(b.dataset.tempo);
  ui.rhythmTempo.value = String(settings.rhythmTempo);
  saveSettings();
  startSong(currentSong, focus);
  startRhythm();
});
ui.hands.addEventListener('change', () => {
  settings.hands = ui.hands.value;
  saveSettings();
  stopRhythm();
  clearTimeout(timer);
  if (currentSong) startSong(currentSong, focus);
  if (mic.active && settings.hands === 'both') showToast('Mit Mikrofon zählt bei Zusammenklängen schon ein erkannter Ton.');
});

ui.sound.addEventListener('click', () => {
  settings.sound = !settings.sound;
  saveSettings();
  syncControls();
});

ui.again.addEventListener('click', () => (focus && currentSong ? startSong(currentSong, focus) : startRound()));
ui.sumProgress.addEventListener('click', (event) => {
  if (!currentSong) return;
  if (event.target.closest('[data-action="reset-progress"]')) {
    if (resetSongProgress()) renderSongProgress();
    return;
  }
  const cell = event.target.closest('[data-bar]');
  if (cell) return startSong(currentSong, sectionOf(Number(cell.dataset.bar), barCountOf(currentSong)));
  const next = event.target.closest('[data-from]');
  if (next) startSong(currentSong, { from: Number(next.dataset.from), to: Number(next.dataset.to) });
});
ui.sumLines.addEventListener('click', (event) => {
  if (!currentSong) return;
  const sec = event.target.closest('[data-from]');
  if (sec) return startSong(currentSong, { from: Number(sec.dataset.from), to: Number(sec.dataset.to) });
  const b = event.target.closest('[data-line]');
  if (!b) return;
  const line = b.dataset.line === 'all' ? null : Number(b.dataset.line);
  startSong(currentSong, line);
});

// --- Abschnitt üben: Takte von … bis … wählen ---
function closeSectionPanel() {
  ui.sectionPanel.hidden = true;
  ui.sectionBtn.setAttribute('aria-expanded', 'false');
}
function openSectionPanel() {
  if (!currentSong || !songLayout) return;
  stopRhythm();
  const bars = parseMelody(currentSong.melody).length;
  const options = Array.from({ length: bars }, (_, mi) => `<option value="${mi}">${barLabel(currentSong, mi)}</option>`).join('');
  ui.secFrom.innerHTML = options;
  ui.secTo.innerHTML = options;
  // Vorschlag: der laufende Abschnitt, sonst ab dem Takt der aktuellen Note vier Takte
  const curBar = songLayout.lines.flatMap((l) => l.notes).find((n) => n.index === pos())?.measure ?? 0;
  const from = focus ? focus.from : curBar;
  const to = focus ? focus.to : Math.min(bars - 1, from + 3);
  ui.secFrom.value = String(from);
  ui.secTo.value = String(to);
  ui.sectionPanel.hidden = false;
  ui.sectionBtn.setAttribute('aria-expanded', 'true');
}
ui.sectionBtn.addEventListener('click', () => (ui.sectionPanel.hidden ? openSectionPanel() : closeSectionPanel()));
// „bis“ nie vor „von“
ui.secFrom.addEventListener('change', () => {
  if (Number(ui.secTo.value) < Number(ui.secFrom.value)) ui.secTo.value = ui.secFrom.value;
});
ui.secTo.addEventListener('change', () => {
  if (Number(ui.secTo.value) < Number(ui.secFrom.value)) ui.secFrom.value = ui.secTo.value;
});
$('#sec-go').addEventListener('click', () => {
  if (!currentSong) return;
  startSong(currentSong, { from: Number(ui.secFrom.value), to: Number(ui.secTo.value) });
});
$('#sec-all').addEventListener('click', () => currentSong && startSong(currentSong, null));
// neu anfangen: Fortschritt löschen und das ganze Lied von vorn
$('#sec-reset').addEventListener('click', () => {
  if (resetSongProgress()) startSong(currentSong, null);
});
ui.micBtn.addEventListener('click', () => (mic.active ? stopMic() : startMic()));
ui.overviewBtn.addEventListener('click', () => (document.body.dataset.view === 'overview' ? closeOverview() : showOverview()));
ui.overviewBack.addEventListener('click', closeOverview);
$('#backup-save').addEventListener('click', saveBackup);
$('#backup-file').addEventListener('change', (event) => {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (file) loadBackup(file);
});
$('#backup-undo').addEventListener('click', undoBackup);
// Einmessen: Knopf im Mikrofon-Hinweis (wird neu gezeichnet, daher über die Rückmeldung abgefangen)
ui.feedback.addEventListener('click', (event) => {
  if (event.target.closest('[data-action="tune"]')) showTune();
  if (event.target.closest('[data-action="mictest"]')) showMicTest();
});
$('.mictest [data-action="tune"]').addEventListener('click', () => {
  closeMicTest();
  showTune();
});
$('#mt-close').addEventListener('click', closeMicTest);
$('#mt-rec').addEventListener('click', recordForDiagnosis);
$('#tune-save').addEventListener('click', () => tuneResult && saveTuning(tuneResult.refA));
$('#tune-reset').addEventListener('click', () => saveTuning(440));
$('#tune-cancel').addEventListener('click', closeTune);
// Takt-Abgleich: Knöpfe in der Auswertung und in der Liederliste
document.addEventListener('click', (event) => {
  if (event.target.closest('[data-action="sync"]')) showSync();
});
// Tipps zählen schon beim Berühren (pointerdown, zeitgenau); gestartet wird per click, weil Handys
// den Ton erst nach dem Loslassen freigeben
$('#sync-pad').addEventListener('pointerdown', (event) => {
  if (sync && !sync.done) {
    event.preventDefault();
    syncTap(event.timeStamp || performance.now(), 'touch');
  }
});
$('#sync-pad').addEventListener('click', () => {
  if (!sync || sync.done) startSync();
});
$('#sync-save').addEventListener('click', saveSync);
$('#sync-reset').addEventListener('click', () => {
  settings.rhythmOffset = { touch: 0, mic: 0 };
  saveSettings();
  closeSync();
  showToast('Takt-Abgleich zurückgesetzt');
});
$('#sync-cancel').addEventListener('click', closeSync);

// Ton erst nach einer Nutzeraktion freischalten (Vorgabe der Handy-Browser)
for (const type of ['pointerup', 'touchend', 'click', 'keydown']) {
  document.addEventListener(type, () => settings.sound && !mic.active && piano.unlock(), { capture: true, passive: true });
}

// Zeit, in der die App im Hintergrund war, zählt nicht als Antwortzeit
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (!locked) shownAt = performance.now();
  if (mic.active) {
    mic.resume(); // Mikrofon läuft nach dem Hintergrund weiter (oder meldet sich über onEnded ab)
    lastSoundAt = performance.now();
  }
});

new ResizeObserver(() => drawKeyboard()).observe(ui.keyboard);

syncControls();
startRound();
$('#app-version').textContent = `Notentrainer, Version ${APP_VERSION}`;
openImportLink();

// App über einen Import-Link geöffnet (…/Notentrainer/#lied=…): nicht still importieren, sondern das
// Import-Feld füllen und nachfragen – der Link kommt von außen. Danach den Link aus der Adresse nehmen,
// damit ein Neuladen nicht noch einmal fragt.
function openImportLink() {
  let abc;
  try {
    abc = abcFromLink(location.hash);
  } catch (err) {
    abc = null;
    showToast(err.message);
  }
  if (location.hash.startsWith('#lied=')) history.replaceState(null, '', location.pathname + location.search);
  if (!abc) return;
  if (settings.level !== 'lieder') {
    settings.level = 'lieder';
    saveSettings();
    syncControls();
  }
  showSongs();
  $('#import-text').value = abc;
  $('#import-panel').open = true;
  $('#import-result').innerHTML =
    `<div class="import-ask"><p>Ein Lied per Link: <b>${escapeHtml(abcTitle(abc))}</b></p>` +
    `<button type="button" class="primary" data-action="import-link">Ins Liederbuch übernehmen</button></div>`;
  $('#import-panel').scrollIntoView({ block: 'start' });
}
$('#import-result').addEventListener('click', (event) => {
  if (event.target.closest('[data-action="import-link"]')) runImport($('#import-text').value);
});

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
