// Import-Link: Lied im Link hinter „#lied=“ – hin und zurück, kaputte und fremde Links

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { songLink, abcFromLink, abcTitle, compactAbc } from '../js/share.js';
import { importAbc } from '../js/abc.js';

const BASE = 'https://raphaellmao.github.io/Notentrainer/';
const ABC = `X:1
T:Test-Lied mit Umlauten äöü und 汉字
% Kommentar fällt weg
C:Jemand

M:4/4
L:1/8
K:G
GABc d2 d2 | e2 dc B4 |]`;

test('Link hin und zurück: gleiche Noten, Kommentare und Leerzeilen fallen weg', () => {
  const link = songLink(ABC, BASE);
  assert.ok(link.startsWith(`${BASE}#lied=`));
  assert.match(link, /^[^?]*#lied=\d+\.[A-Za-z0-9_-]+$/, 'Länge und Base64url hinter #, keine Abfrage (?) – nichts geht an die Webseite');
  assert.equal(Number(/#lied=(\d+)\./.exec(link)[1]), link.split('.').at(-1).length, 'Länge stimmt');
  const back = abcFromLink(link);
  assert.equal(back, compactAbc(ABC));
  assert.ok(!back.includes('Kommentar'));
  assert.equal(abcTitle(back), 'Test-Lied mit Umlauten äöü und 汉字');
  const a = importAbc(ABC).tunes[0].song;
  const b = importAbc(back).tunes[0].song;
  assert.equal(b.melody, a.melody);
  assert.equal(b.title, a.title);
});

test('Link wird auch erkannt, wenn er in einem Text steht oder ein Mailprogramm ihn umgebrochen hat', () => {
  const link = songLink(ABC, BASE);
  const wrapped = `Hier ist das Lied: ${link.slice(0, 60)}\n${link.slice(60, 120)}\n${link.slice(120)}\nViel Spaß beim Üben\nGruß`;
  assert.equal(abcFromLink(wrapped), compactAbc(ABC), 'Text direkt nach dem Link stört nicht');
  assert.equal(abcFromLink(`${link}Viel`), compactAbc(ABC), 'auch ohne Leerzeichen dahinter');
  assert.equal(abcFromLink('#lied=' + link.split('#lied=')[1]), compactAbc(ABC), 'nur der Teil hinter #');
  // beim Kopieren verändert: # = . als %23 %3D %2E, ohne https://, nur der Datenteil
  const data = link.split('#lied=')[1];
  assert.equal(abcFromLink(link.replace('#', '%23')), compactAbc(ABC), '%23 statt #');
  assert.equal(abcFromLink(link.replace('#lied=', '%23lied%3D').replace(/\.(?=[^.]*$)/, '%2E')), compactAbc(ABC), 'alles %-kodiert');
  assert.equal(abcFromLink(link.replace('https://', '')), compactAbc(ABC));
  assert.equal(abcFromLink(data), compactAbc(ABC), 'nur der Datenteil');
  assert.equal(abcFromLink(`  ${data}\n`), compactAbc(ABC));
  // eine alte Adresse mit # wird ersetzt
  assert.ok(songLink(ABC, `${BASE}#alt`).startsWith(`${BASE}#lied=`));
});

test('Kein Link → null; kaputter oder fremder Link → verständlicher Fehler', () => {
  assert.equal(abcFromLink('X:1\nT:Nur Text\nK:C\nCDEF|'), null);
  assert.equal(abcFromLink(BASE), null);
  const link = songLink(ABC, BASE);
  assert.throws(() => abcFromLink(link.slice(0, -7)), /nicht vollständig/); // abgeschnitten
  assert.throws(() => abcFromLink(`${BASE}#lied=abc%%%`), /beschädigt/); // ohne Längenangabe
  const notAbc = songLink('Hallo, das ist kein Lied', BASE).replace(/^.*#/, '#');
  assert.throws(() => abcFromLink(notAbc), /kein Lied/);
  const ffData = Buffer.from([0xff, 0xfe, 0xfd]).toString('base64url');
  const ff = `#lied=${ffData.length}.${ffData}`;
  assert.throws(() => abcFromLink(ff), /beschädigt/, 'kein gültiges UTF-8');
});

import { readFileSync } from 'node:fs';

test('Versionsnummer in der App gleich der des Service Workers', () => {
  const app = /const APP_VERSION = '([\d.]+)'/.exec(readFileSync(new URL('../js/app.js', import.meta.url), 'utf8'))[1];
  const sw = /const VERSION = '([\d.]+)'/.exec(readFileSync(new URL('../sw.js', import.meta.url), 'utf8'))[1];
  assert.equal(app, sw);
});
