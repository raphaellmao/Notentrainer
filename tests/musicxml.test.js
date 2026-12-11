// MusicXML-Import: Klavierstück mit zwei Systemen, Akkorden, zweiter Stimme, Haltebogen, Auftakt, Tonart,
// Wiederholung und Liedtext – Erwartungen von Hand

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importMusicXml, parseXml, looksLikeMusicXml } from '../js/musicxml.js';
import { parseMelody, songNotes, layoutScore, parseLyrics } from '../js/score.js';

const note = (step, octave, dur, type, { alter, staff = 1, voice = staff === 1 ? 1 : 5, chord, tie, lyric, syl, dot } = {}) =>
  `<note>${chord ? '<chord/>' : ''}<pitch><step>${step}</step>${alter !== undefined ? `<alter>${alter}</alter>` : ''}<octave>${octave}</octave></pitch>` +
  `<duration>${dur}</duration>${tie ? `<tie type="${tie}"/>` : ''}<voice>${voice}</voice><type>${type}</type>${dot ? '<dot/>' : ''}<staff>${staff}</staff>` +
  `${lyric ? `<lyric number="1"><syllabic>${syl ?? 'single'}</syllabic><text>${lyric}</text></lyric>` : ''}</note>`;
const rest = (dur, staff = 1, voice = staff === 1 ? 1 : 5) => `<note><rest/><duration>${dur}</duration><voice>${voice}</voice><staff>${staff}</staff></note>`;
const backup = (d) => `<backup><duration>${d}</duration></backup>`;

// G-Dur, 3/4, Auftakt (eine Viertel), divisions = 2 (Achtel = 1)
const XML = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="4.0">
  <work><work-title>Probestück &amp; Test</work-title></work>
  <identification><creator type="composer">Jemand Müller</creator></identification>
  <part-list><score-part id="P1"><part-name>Klavier</part-name></score-part></part-list>
  <part id="P1">
    <measure number="0" implicit="yes">
      <attributes><divisions>2</divisions><key><fifths>1</fifths><mode>major</mode></key><time><beats>3</beats><beat-type>4</beat-type></time><staves>2</staves>
        <clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>
      <direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>90</per-minute></metronome></direction-type><sound tempo="90"/></direction>
      ${note('D', 4, 2, 'quarter', { lyric: 'Hal', syl: 'begin' })}
      ${backup(2)}${rest(2, 2)}
    </measure>
    <measure number="1">
      ${note('G', 4, 2, 'quarter', { lyric: 'lo', syl: 'end' })}
      ${note('B', 4, 2, 'quarter', { chord: true })}
      ${note('F', 4, 1, 'eighth', { alter: 1, lyric: 'du' })}${note('E', 4, 1, 'eighth', { lyric: 'da' })}
      ${note('D', 4, 2, 'quarter', { tie: 'start', lyric: 'drü' })}
      ${backup(6)}
      ${note('A', 3, 6, 'half', { voice: 2, dot: true })}
      ${backup(6)}
      ${note('G', 2, 6, 'half', { staff: 2, dot: true })}${note('D', 3, 6, 'half', { staff: 2, chord: true, dot: true })}
    </measure>
    <measure number="2">
      <barline location="left"><repeat direction="forward"/></barline>
      ${note('D', 4, 2, 'quarter', { tie: 'stop' })}
      ${note('C', 5, 4, 'half', { lyric: 'ben' })}
      ${backup(6)}
      ${note('B', 2, 2, 'quarter', { staff: 2 })}${rest(4, 2)}
      <barline location="right"><repeat direction="backward"/></barline>
    </measure>
    <measure number="3">
      ${note('B', 4, 4, 'half', { lyric: 'Schluss' })}
      ${backup(4)}${note('G', 2, 4, 'half', { staff: 2 })}
    </measure>
  </part>
</score-partwise>`;

test('XML-Leser: Elemente, Attribute, Text, Entities, DOCTYPE und Kommentare', () => {
  const doc = parseXml('<?xml version="1.0"?><!-- k --><a x="1" y=\'zwei\'><b>Text &amp; mehr &#228;</b><c/><![CDATA[<roh>]]></a>');
  const a = doc.children[0];
  assert.equal(a.name, 'a');
  assert.deepEqual(a.attrs, { x: '1', y: 'zwei' });
  assert.equal(a.children[0].text, 'Text & mehr ä');
  assert.equal(a.children[1].name, 'c');
  assert.equal(a.text, '<roh>');
  assert.ok(looksLikeMusicXml(XML) && !looksLikeMusicXml('X:1\nK:C\nCDE|'));
});

test('Kopf: Titel, Komponist, Tonart, Taktart, Tempo', () => {
  const { tunes, errors } = importMusicXml(XML);
  assert.deepEqual(errors, []);
  const { song } = tunes[0];
  assert.equal(song.title, 'Probestück & Test');
  assert.equal(song.origin, 'Importiert · Jemand Müller');
  assert.equal(song.key, 'G');
  assert.deepEqual(song.time, [3, 4]);
  assert.equal(song.tempo, 90);
  assert.equal(song.imported, true);
});

test('Rechte Hand: Auftakt, oberste Akkordnote, zweite Stimme weg, Haltebogen über den Taktstrich, Wiederholung', () => {
  const { song, warnings } = importMusicXml(XML).tunes[0];
  // Auftakt d¹ | (g¹+h¹ → h¹) fis¹ e¹ d¹- | d¹ c² (wiederholt) | h¹
  assert.equal(song.melody, 'D4q | B4q F#4e E4e D4q- | D4q C5h | D4q C5h | B4h');
  assert.ok(warnings.some((w) => /Nebenstimmen/.test(w)));
  assert.ok(warnings.some((w) => /Wiederholungen ausgeschrieben/.test(w)));
  const bars = parseMelody(song.melody).map((m) => m.reduce((s, n) => s + n.beats, 0));
  assert.deepEqual(bars, [1, 3, 3, 3, 2]);
  // der Haltebogen: d¹ in Takt 3 wird nicht neu angeschlagen
  assert.deepEqual(songNotes(song).map((n) => n.note), ['D4', 'B4', 'F#4', 'E4', 'D4', 'C5', 'D4', 'C5', 'B4']);
});

test('Linke Hand: unterste Akkordnote, Pausen, gleiche Taktzahl – passt ins Klaviersystem', () => {
  const { song } = importMusicXml(XML).tunes[0];
  assert.equal(song.left, 'zq | G2h. | B2q zh | B2q zh | G2h');
  assert.equal(parseMelody(song.left).length, parseMelody(song.melody).length);
  const layout = layoutScore(song);
  assert.ok(layout.grand);
});

test('Liedtext: eine Silbe je angeschlagener Note, Silbentrennung aus <syllabic>', () => {
  const { song } = importMusicXml(XML).tunes[0];
  // Hal-lo du da drü- (Haltebogen) ben … Wiederholung ohne Text → leer
  const syl = parseLyrics(song.lyrics);
  assert.equal(syl.length, songNotes(song).length);
  assert.deepEqual(syl.slice(0, 6), ['Hal-', 'lo', 'du', 'da', 'drü', 'ben']);
});

test('Fehler und Grenzen: kein MusicXML, timewise, Tonumfang', () => {
  assert.match(importMusicXml('<foo/>').errors[0], /keine Noten/);
  assert.match(importMusicXml('<score-timewise/>').errors[0], /timewise/);
  const high = XML.replace(/<step>C<\/step><octave>5<\/octave>/, '<step>C</step><octave>8</octave>');
  assert.match(importMusicXml(high).errors[0], /Tonumfang/);
  const one = importMusicXml(XML.replace(/<staves>2<\/staves>/, '').replace(/<staff>2<\/staff>/g, '<staff>1</staff>'));
  assert.equal(one.errors.length, 0);
});

import { deflateRawSync, crc32 } from 'node:zlib';
import { musicXmlFromMxl, isZip } from '../js/unzip.js';

// kleine ZIP-Datei bauen (wie MuseScore: container.xml + Noten, gepackt)
function zip(files) {
  const local = [];
  const central = [];
  let offset = 0;
  for (const [name, content, store] of files) {
    const data = Buffer.from(content, 'utf8');
    const packed = store ? data : deflateRawSync(data);
    const n = Buffer.from(name, 'utf8');
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(store ? 0 : 8, 8);
    h.writeUInt32LE(crc32(data), 14); h.writeUInt32LE(packed.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    local.push(h, n, packed);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(store ? 0 : 8, 10);
    c.writeUInt32LE(crc32(data), 16); c.writeUInt32LE(packed.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(offset, 42);
    central.push(c, n);
    offset += 30 + n.length + packed.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...local, cd, end]));
}

test('.mxl: gepackte Datei – container.xml nennt die Noten, entpackt wie die .musicxml', async () => {
  const container = '<?xml version="1.0"?><container><rootfiles><rootfile full-path="score.xml" media-type="application/vnd.recordare.musicxml+xml"/></rootfiles></container>';
  const bytes = zip([['mimetype', 'application/vnd.recordare.musicxml', true], ['META-INF/container.xml', container], ['score.xml', XML]]);
  assert.ok(isZip(bytes));
  const text = await musicXmlFromMxl(bytes);
  assert.equal(text, XML);
  assert.equal(importMusicXml(text).tunes[0].song.melody, 'D4q | B4q F#4e E4e D4q- | D4q C5h | D4q C5h | B4h');
  // ohne container.xml: erste .xml-Datei
  assert.equal(await musicXmlFromMxl(zip([['lied.musicxml', XML]])), XML);
  await assert.rejects(musicXmlFromMxl(zip([['bild.png', 'x']])), /keine Noten/);
  await assert.rejects(musicXmlFromMxl(new Uint8Array([1, 2, 3])), /keine gültige ZIP/);
});
