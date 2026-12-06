// Liedfortschritt: je Lied (und Händewahl) und Takt, ob er zuletzt fehlerfrei gespielt wurde.
// Reine Rechnung ohne DOM; Speicher wird hereingereicht (localStorage oder Ersatz).
//
// Je Takt: { runs, streak, last } – runs: wie oft gespielt, streak: so oft zuletzt hintereinander fehlerfrei,
// last: 'ok' | 'err'. Ein Takt „sitzt“, wenn er zweimal hintereinander fehlerfrei war.

export const PROGRESS_KEY = 'notentrainer.liedstand.v1';
export const SOLID_STREAK = 2;
export const SECTION_LENGTH = 4; // Takte je Abschnitt beim „Weiter üben“

export const progressId = (songId, hands = 'right') => `${songId}:${hands}`;

export function loadProgress(storage) {
  try {
    const data = JSON.parse(storage?.getItem(PROGRESS_KEY) || '{}');
    return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  } catch {
    return {};
  }
}

export function saveProgress(storage, data) {
  try {
    storage?.setItem(PROGRESS_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

// Ergebnis eines Durchgangs eintragen. results: Map oder Objekt { Taktnummer (ab 0): true (fehlerfrei) | false }
export function recordRun(data, id, results, now = Date.now()) {
  const entry = data[id] ?? { bars: {} };
  for (const [bar, clean] of results instanceof Map ? results : Object.entries(results)) {
    const b = entry.bars[bar] ?? { runs: 0, streak: 0, last: null };
    b.runs += 1;
    b.streak = clean ? b.streak + 1 : 0;
    b.last = clean ? 'ok' : 'err';
    entry.bars[bar] = b;
  }
  entry.updated = now;
  data[id] = entry;
  return entry;
}

// Neu anfangen: Stand eines Lieds (für diese Händewahl) löschen → true, wenn es etwas zu löschen gab
export function resetProgress(data, id) {
  if (!data[id]) return false;
  delete data[id];
  return true;
}

// Stand eines Takts: 'neu' | 'uebt' (zuletzt Fehler) | 'fast' (einmal fehlerfrei) | 'sitzt'
export function barStatus(b) {
  if (!b || !b.runs) return 'neu';
  if (b.last === 'err') return 'uebt';
  return b.streak >= SOLID_STREAK ? 'sitzt' : 'fast';
}

export const barStatuses = (entry, barCount) => Array.from({ length: barCount }, (_, i) => barStatus(entry?.bars?.[i]));

export function progressSummary(entry, barCount) {
  const s = barStatuses(entry, barCount);
  return { solid: s.filter((x) => x === 'sitzt').length, played: s.filter((x) => x !== 'neu').length, total: barCount };
}

// Nächster Abschnitt zum Üben: ab dem ersten Takt, der noch nicht sitzt – auf Viererblöcke ausgerichtet
// (Takt 1–4, 5–8 …), damit die Abschnitte gleich bleiben. null, wenn alles sitzt.
export function nextSection(entry, barCount, length = SECTION_LENGTH) {
  const s = barStatuses(entry, barCount);
  const first = s.findIndex((x) => x !== 'sitzt');
  if (first < 0) return null;
  const from = Math.floor(first / length) * length;
  return { from, to: Math.min(barCount - 1, from + length - 1) };
}

// Viererblock, in dem ein Takt liegt (für das Antippen im Streifen)
export const sectionOf = (bar, barCount, length = SECTION_LENGTH) => {
  const from = Math.floor(bar / length) * length;
  return { from, to: Math.min(barCount - 1, from + length - 1) };
};
