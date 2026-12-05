// Import-Link: Ein Lied (ABC-Text) steckt im Link hinter „#lied=“. Was hinter # steht, schickt der Browser
// nie an die Webseite – das Lied bleibt zwischen Absender und Empfänger. Kodierung: UTF-8 → Base64url.
// Format: #lied=<Länge>.<Daten> – die Länge sagt, wo die Daten enden. So schaden Zeilenumbrüche aus
// Mailprogrammen und Text direkt hinter dem Link (Gruß, Unterschrift) nicht.
// Reine Funktionen ohne DOM (Browser und Node).

export const LINK_PARAM = 'lied';
export const MAX_LINK_TEXT = 100_000; // Zeichen ABC-Text – mehr ist kein Lied, sondern Unfug

const toBase64Url = (bytes) => {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromBase64Url = (text) => {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

// ABC-Text kürzen: Kommentarzeilen und Leerzeilen weg (sie ändern nichts am Lied)
export const compactAbc = (abc) =>
  abc
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.trimEnd())
    .filter((l) => l.trim() && !/^%/.test(l.trim()))
    .join('\n');

// ABC-Text → Link (base: Adresse der App, z. B. https://raphaellmao.github.io/Notentrainer/)
export function songLink(abc, base) {
  const data = toBase64Url(new TextEncoder().encode(compactAbc(abc)));
  return `${base.replace(/#.*$/, '')}#${LINK_PARAM}=${data.length}.${data}`;
}

// Text mit einem Import-Link (ganze Adresse, nur der Teil hinter #, auch mit Zeilenumbrüchen aus Mails)
// → ABC-Text; null, wenn kein Link darin ist; Fehler, wenn der Link kaputt ist.
export function abcFromLink(text) {
  // Manche Apps kodieren beim Kopieren # = . als %23 %3D %2E – zurückverwandeln
  const t = String(text).replace(/%23/gi, '#').replace(/%3D/gi, '=').replace(/%2E/gi, '.');
  const m =
    new RegExp(`(?:#|\\b)${LINK_PARAM}=(\\d+)\\.([A-Za-z0-9_\\-\\s]+)`).exec(t) ??
    /^\s*(\d+)\.([A-Za-z0-9_-][A-Za-z0-9_\-\s]*)$/.exec(t); // nur der Datenteil „1838.WDox…“
  if (!m) {
    if (new RegExp(`${LINK_PARAM}=`).test(t)) throw new Error('Der Link ist beschädigt (vielleicht nicht vollständig kopiert).');
    return null;
  }
  const length = Number(m[1]);
  const data = m[2].replace(/\s+/g, '').slice(0, length);
  if (data.length < length) throw new Error('Der Link ist nicht vollständig – bitte den ganzen Link kopieren.');
  let abc;
  try {
    abc = new TextDecoder('utf-8', { fatal: true }).decode(fromBase64Url(data));
  } catch {
    throw new Error('Der Link ist beschädigt (vielleicht nicht vollständig kopiert).');
  }
  if (abc.length > MAX_LINK_TEXT) throw new Error('Der Link enthält zu viel Text für ein Lied.');
  if (!/^X:/m.test(abc) && !/^K:/m.test(abc)) throw new Error('Der Link enthält kein Lied (keine ABC-Noten).');
  return abc;
}

// Titel aus ABC-Text (für die Rückfrage vor dem Import)
export const abcTitle = (abc) => /^T:\s*(.+)$/m.exec(abc)?.[1].trim() || 'Lied';
