// Import-Link für ein Lied erzeugen: node tools/import-link.mjs lied.abc [--base https://…/Notentrainer/]
// Prüft das Lied vorher wie die App (ABC-Import) und gibt den Link aus. Das Lied steckt hinter „#lied=“ –
// dieser Teil wird nie an die Webseite geschickt.

import { readFileSync } from 'node:fs';
import { songLink, abcFromLink } from '../js/share.js';
import { importAbc } from '../js/abc.js';
import { songNotes } from '../js/score.js';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const bi = args.indexOf('--base');
const base = bi >= 0 ? args[bi + 1] : 'https://raphaellmao.github.io/Notentrainer/';
if (!file) {
  console.error('Aufruf: node tools/import-link.mjs lied.abc [--base https://…/Notentrainer/]');
  process.exit(1);
}

const abc = readFileSync(file, 'utf8');
const { tunes, errors } = importAbc(abc);
if (errors.length || !tunes.length) {
  console.error('Das Lied lässt sich nicht importieren:', errors.join(' / ') || 'keine Noten');
  process.exit(1);
}
const link = songLink(abc, base);
// Gegenprobe: Link zurücklesen ergibt dasselbe Lied
const again = importAbc(abcFromLink(link)).tunes[0].song;
if (again.melody !== tunes[0].song.melody) {
  console.error('Gegenprobe fehlgeschlagen – Link nicht verwenden.');
  process.exit(1);
}
const { song, warnings } = tunes[0];
console.error(`${song.title}: ${songNotes(song).length} Noten, Link ${link.length} Zeichen`);
for (const w of warnings) console.error(`  Hinweis: ${w}`);
console.log(link);
