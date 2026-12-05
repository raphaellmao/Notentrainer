// Stufe 4 (Lieder): Liederbuch gültig, Notensatz korrekt.
// Positionen werden gegen eine eigene, von Hand eingetragene Tabelle geprüft (nicht aus dem Code).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SONGS } from '../js/songs.js';
import { parseMelody, measureBeats, layoutScore, renderScoreLine } from '../js/score.js';
import { diatonicIndex } from '../js/notes.js';

// Violinschlüssel: Position jeder Note (Linien von unten e¹ g¹ h¹ d² f²)
const POSITION = {
  C4: 'Hilfslinie 1 unten', D4: 'unter Linie 1', E4: 'Linie 1', F4: 'Zwischenraum 1', G4: 'Linie 2',
  A4: 'Zwischenraum 2', B4: 'Linie 3', C5: 'Zwischenraum 3', D5: 'Linie 4', E5: 'Zwischenraum 4',
  F5: 'Linie 5', G5: 'über Linie 5', A5: 'Hilfslinie 1 oben', B5: 'über Hilfslinie 1 oben', C6: 'Hilfslinie 2 oben',
};
// Position → Schritte über der untersten Linie und Zahl der Hilfslinien
function expectedStep(desc) {
  let m;
  if ((m = /^Linie (\d)$/.exec(desc))) return { step: 2 * (m[1] - 1), ledgers: 0 };
  if ((m = /^Zwischenraum (\d)$/.exec(desc))) return { step: 2 * m[1] - 1, ledgers: 0 };
  if (desc === 'unter Linie 1') return { step: -1, ledgers: 0 };
  if (desc === 'über Linie 5') return { step: 9, ledgers: 0 };
  if ((m = /^Hilfslinie (\d) unten$/.exec(desc))) return { step: -2 * m[1], ledgers: +m[1] };
  if ((m = /^Hilfslinie (\d) oben$/.exec(desc))) return { step: 8 + 2 * m[1], ledgers: +m[1] };
  if ((m = /^über Hilfslinie (\d) oben$/.exec(desc))) return { step: 9 + 2 * m[1], ledgers: +m[1] };
  throw new Error(desc);
}

const NUM = '(-?[0-9.]+)';
function parseLine(svg) {
  const staff = [...svg.matchAll(new RegExp(`<line class="staff-line" x1="${NUM}" y1="${NUM}"`, 'g'))].map((m) => +m[2]).sort((a, b) => b - a);
  const notes = [...svg.matchAll(/<g class="note[^"]*" data-note="([^"]+)" data-index="([0-9]+)" data-value="([^"]+)"(?: data-beam="([^"]+)")? transform="translate[(]([-0-9.]+) ([-0-9.]+)[)]" fill="currentColor">((?:<g class="accidental".*?<\/g>)?.*?)<\/g>/g)].map((m) => ({
    note: m[1], index: +m[2], value: m[3], beam: m[4], x: +m[5], y: +m[6], body: m[7],
  }));
  // Balken: Viereck (4 Punkte), Ebene 0 = Hauptbalken, 1 = zweiter Balken (Sechzehntel)
  const beams = [...svg.matchAll(/<path class="beam[^"]*" data-beam="([^"]+)" data-level="([01])" d="M([^"]+)Z"\/>/g)].map((m) => ({
    id: m[1], level: +m[2], points: m[3].split('L').map((p) => p.split(' ').map(Number)),
  }));
  const ledgers = [...svg.matchAll(new RegExp(`<line class="ledger-line" data-index="([0-9]+)" x1="${NUM}" y1="${NUM}" x2="${NUM}"`, 'g'))].map((m) => ({ index: +m[1], x1: +m[2], y: +m[3], x2: +m[4] }));
  const bars = [...svg.matchAll(/<line class="bar-line( final)?"/g)].length;
  const finals = [...svg.matchAll(/<line class="bar-line final"/g)].length;
  const [, viewTop, width, height] = /viewBox="0 (-?[0-9.]+) ([0-9.]+) ([0-9.]+)"/.exec(svg).map(Number);
  return { staff, notes, ledgers, bars, finals, width, beams, viewTop, height };
}

test('Liederbuch: jedes Lied gültig – Taktlängen, nur Stammtöne, alle Noten auf der Klaviatur (c¹–c³)', () => {
  assert.ok(SONGS.length >= 6);
  assert.equal(new Set(SONGS.map((s) => s.id)).size, SONGS.length, 'eindeutige IDs');
  for (const song of SONGS) {
    const measures = parseMelody(song.melody);
    const full = measureBeats(song.time);
    measures.forEach((m, i) => {
      const beats = m.reduce((s, n) => s + n.beats, 0);
      const allowed = [full];
      if (song.pickup && i === 0) allowed.splice(0, 1, song.pickup); // Auftakt: genau so lang wie angegeben
      if (song.pickup && i === measures.length - 1) allowed.push(full - song.pickup); // Schlusstakt ergänzt den Auftakt
      assert.ok(allowed.includes(beats), `${song.title}, Takt ${i + 1}: ${beats} statt ${allowed.join(' oder ')} Viertel`);
      for (const n of m.filter((x) => !x.rest)) assert.ok(diatonicIndex(n.note) >= diatonicIndex('C4') && diatonicIndex(n.note) <= diatonicIndex('C6'), `${song.title}: ${n.note} außerhalb`);
    });
  }
});

test('Liederbuch: bekannte Melodieanfänge stimmen', () => {
  const start = (id, n) => parseMelody(SONGS.find((s) => s.id === id).melody).flat().slice(0, n).map((x) => x.note).join(' ');
  assert.equal(start('entchen', 6), 'C4 D4 E4 F4 G4 G4'); // c d e f g g
  assert.equal(start('weihnachtsmann', 7), 'C4 C4 G4 G4 A4 A4 G4'); // c c g g a a g
  assert.equal(start('haenschen', 6), 'G4 E4 E4 F4 D4 D4'); // g e e f d d
  assert.equal(start('jakob', 8), 'F4 G4 A4 F4 F4 G4 A4 F4'); // f g a f f g a f (F-Dur)
  assert.equal(start('freude', 8), 'E5 E5 F5 G5 G5 F5 E5 D5'); // e e f g g f e d
  assert.equal(start('jinglebells', 7), 'E4 E4 E4 E4 E4 E4 E4');
  assert.equal(start('hotcrossbuns', 6), 'E4 D4 C4 E4 D4 C4'); // e d c, e d c
  assert.equal(start('mary', 7), 'E4 D4 C4 D4 E4 E4 E4'); // e d c d e e e
  assert.equal(start('auclair', 11), 'G4 G4 G4 A4 B4 A4 G4 B4 A4 A4 G4'); // g g g a h a, g h a a g (G-Dur)
  assert.equal(start('rowboat', 5), 'C4 C4 C4 D4 E4'); // c c c d e
  assert.equal(start('yankeedoodle', 8), 'G4 G4 A4 B4 G4 B4 A4 D4'); // g g a h g h a d (G-Dur)
  assert.equal(start('menuett', 8), 'D5 G4 A4 B4 C5 D5 G4 G4'); // d² g¹ a¹ h¹ c² d² g¹ g¹
  assert.equal(start('birthday', 6), 'C4 C4 D4 C4 F4 E4'); // c c d c f e (F-Dur)
  assert.equal(start('merrychristmas', 6), 'D4 G4 G4 A4 G4 F#4'); // d g g a g fis (G-Dur)
  assert.equal(start('elise', 9), 'E5 D#5 E5 D#5 E5 B4 D5 C5 A4'); // e dis e dis e h d c a
});

// Melodie allein (Lieder mit linker Hand stehen sonst im Klaviersystem – eigene Tests in haende.test.js)
const melodyOnly = (song) => ({ ...song, left: undefined });

for (const song of SONGS.map(melodyOnly)) {
  test(`Notensatz „${song.title}“: Position, Hilfslinien, Hälse, Punkte, Köpfe, Taktstriche`, () => {
    const layout = layoutScore(song);
    const measures = parseMelody(song.melody);
    const total = measures.flat().filter((n) => !n.rest).length; // Pausen sind keine Noten
    let seen = 0;
    let barsSeen = 0;
    layout.lines.forEach((line, li) => {
      const s = parseLine(renderScoreLine(layout, li));
      assert.equal(s.staff.length, 5);
      const [L1] = s.staff;
      const d = s.staff[0] - s.staff[1];
      const middle = s.staff[2];
      s.notes.forEach((n, k) => {
        const where = `${song.title} Note ${n.index + 1} (${n.note}${n.value})`;
        const exp = expectedStep(POSITION[n.note.replace(/[#b]/, '')]); // b¹ steht wie h¹, fis¹ wie f¹
        assert.ok(Math.abs(n.y - (L1 - (exp.step * d) / 2)) < 1e-6, `${where}: Höhe`);
        const ledgers = s.ledgers.filter((l) => l.index === n.index);
        assert.equal(ledgers.length, exp.ledgers, `${where}: Hilfslinien`);
        for (const l of ledgers) assert.ok(Math.abs((l.x1 + l.x2) / 2 - n.x) < 1e-6, `${where}: Hilfslinie mittig`);
        // Kopf: Ganze/Halbe hohl, Viertel/Achtel gefüllt
        const hollow = /fill-rule="evenodd" d="[^"]*Z[^"]*M/.test(n.body);
        assert.equal(hollow, /^[wh]/.test(n.value), `${where}: Kopf ${hollow ? 'hohl' : 'gefüllt'}`);
        // Hals: keiner bei Ganzen; unter der Mittellinie nach oben, ab der Mittellinie nach unten; reicht bis zur Mittellinie
        const stem = /<line class="stem" x1="([-0-9.]+)" y1="([-0-9.]+)" x2="[-0-9.]+" y2="([-0-9.]+)"/.exec(n.body);
        if (n.value.startsWith('w')) assert.equal(stem, null, `${where}: Ganze ohne Hals`);
        else {
          const up = +stem[3] < +stem[2];
          if (!n.beam) assert.equal(up, exp.step < 4, `${where}: Hals ${up ? 'oben' : 'unten'}`); // Balkennoten: Richtung der Gruppe (unten geprüft)
          assert.equal(+stem[1] > 0, up, `${where}: Hals rechts bei oben, links bei unten`);
          const endY = n.y + +stem[3];
          assert.ok(up ? endY <= middle + 1e-6 : endY >= middle - 1e-6, `${where}: Hals reicht bis zur Mittellinie`);
          assert.ok(Math.abs(+stem[3] - +stem[2]) >= 3.5 * d - 1e-6, `${where}: Hals mind. 3,5 Abstände lang`);
        }
        // Fähnchen: eins bei Achteln, zwei bei Sechzehnteln, sonst keins
        // Fähnchen: eins bei Achteln, zwei bei Sechzehnteln, keins am Balken oder bei längeren Noten
        const flags = n.beam ? 0 : n.value.startsWith('e') ? 1 : n.value.startsWith('s') ? 2 : 0;
        assert.equal((n.body.match(/class="flag"/g) ?? []).length, flags, `${where}: Fähnchen`);
        if (n.beam) assert.ok(/^[es]/.test(n.value), `${where}: nur Achtel und Sechzehntel am Balken`);
        const dot = /<circle class="dot" cx="[-0-9.]+" cy="([-0-9.]+)"/.exec(n.body);
        assert.equal(!!dot, n.value.endsWith('.'), `${where}: Punkt`);
        if (dot) assert.ok(Math.abs(((L1 - (n.y + +dot[1])) / (d / 2)) % 2) === 1, `${where}: Punkt im Zwischenraum`);
        if (k > 0) assert.ok(n.x - s.notes[k - 1].x >= 15, `${where}: genug Abstand zur vorigen Note`);
        assert.ok(n.x > 40 && n.x < s.width - 6, `${where}: innerhalb der Zeile`);
      });
      // Balken: Gruppe hat eine Halsrichtung (nach der Note, die am weitesten von der Mittellinie weg ist),
      // jeder Hals endet genau an der Balkenkante, Schräge höchstens ein halber Linienabstand
      const groups = new Map();
      for (const n of s.notes.filter((x) => x.beam)) (groups.get(n.beam) ?? groups.set(n.beam, []).get(n.beam)).push(n);
      for (const [id, g] of groups) {
        const where = `${song.title} Balken ${id}`;
        assert.ok(g.length >= 2, `${where}: mindestens zwei Noten`);
        const steps = g.map((n) => expectedStep(POSITION[n.note.replace(/[#b]/, '')]).step);
        const far = Math.max(...steps.map((st) => Math.abs(st - 4)));
        const expectUp = !steps.some((st) => st >= 4 && st - 4 === far);
        const main = s.beams.find((b) => b.id === id && b.level === 0);
        assert.ok(main, `${where}: Hauptbalken gezeichnet`);
        const [p1, p2] = main.points; // Außenkante von links nach rechts
        const edge = (x) => p1[1] + ((p2[1] - p1[1]) * (x - p1[0])) / (p2[0] - p1[0]);
        const stemX = (n) => n.x + (expectUp ? 5.6 : -5.6);
        const rise = edge(stemX(g.at(-1))) - edge(stemX(g[0])); // zwischen erstem und letztem Hals
        assert.ok(Math.abs(rise) <= 5 + 0.01, `${where}: Schräge ${rise}`);
        for (const n of g) {
          const st = /<line class="stem" x1="([-0-9.]+)" y1="([-0-9.]+)" x2="[-0-9.]+" y2="([-0-9.]+)"/.exec(n.body);
          const up = +st[3] < +st[2];
          assert.equal(up, expectUp, `${where}: Hals von ${n.note} ${up ? 'oben' : 'unten'}`);
          const sx = n.x + +st[1];
          assert.ok(sx >= p1[0] && sx <= p2[0], `${where}: Balken reicht über den Hals von ${n.note}`);
          assert.ok(Math.abs(n.y + +st[3] - edge(sx)) < 0.05, `${where}: Hals von ${n.note} endet am Balken`);
        }
        // Sechzehntel: zweiter Balken bei jeder Sechzehntel
        for (const n of g.filter((x) => x.value.startsWith('s'))) {
          const sx = n.x + (expectUp ? 5.6 : -5.6);
          assert.ok(s.beams.some((b) => b.id === id && b.level === 1 && b.points[0][0] <= sx + 0.7 && b.points[1][0] >= sx - 0.7), `${where}: zweiter Balken bei ${n.note}`);
        }
      }
      // nichts ragt aus dem Bild: Köpfe, Hälse und Balken liegen zwischen Ober- und Unterkante
      for (const n of s.notes) {
        const st = /<line class="stem" x1="[-0-9.]+" y1="[-0-9.]+" x2="[-0-9.]+" y2="([-0-9.]+)"/.exec(n.body);
        const ys = [n.y - 5, n.y + 5, ...(st ? [n.y + +st[1]] : [])];
        assert.ok(Math.min(...ys) >= s.viewTop && Math.max(...ys) <= s.viewTop + s.height, `${song.title} ${n.note}: ragt aus dem Bild`);
      }
      for (const b of s.beams) for (const [, y] of b.points) assert.ok(y >= s.viewTop && y <= s.viewTop + s.height, `${song.title}: Balken ${b.id} ragt aus dem Bild`);
      // Hilfslinien benachbarter Noten berühren sich nicht
      for (const a of s.ledgers) for (const b of s.ledgers) if (b.index === a.index + 1) assert.ok(a.x2 < b.x1, `${song.title}: Hilfslinien überlappen`);
      seen += s.notes.length;
      barsSeen += s.bars - s.finals; // Doppelstrich am Ende zählt als ein Taktstrich
      assert.equal(s.finals, line.last ? 1 : 0, 'Schlussstrich nur am Ende');
    });
    assert.equal(seen, total, 'alle Noten gezeichnet');
    assert.equal(barsSeen, measures.length, 'ein Taktstrich pro Takt');
  });
}

test('Notensatz: Taktart nur in der ersten Zeile', () => {
  const layout = layoutScore(SONGS[0]);
  assert.match(renderScoreLine(layout, 0), /<g class="time"/);
  assert.doesNotMatch(renderScoreLine(layout, 1), /<g class="time"/);
});

import { Trainer } from '../js/trainer.js';

test('Stufe 4: ein Lied wird Note für Note gespielt, die Runde ist so lang wie das Lied', () => {
  const song = SONGS.find((s) => s.id === 'entchen');
  const notes = parseMelody(song.melody).flat().map((n) => n.note);
  const trainer = new Trainer();
  trainer.configure('mixed', 'lieder');
  assert.equal(trainer.isSequence, true);
  trainer.startSong(notes);
  let res;
  notes.forEach((note, i) => {
    assert.equal(trainer.current.note, note);
    assert.equal(trainer.current.clef, 'treble');
    res = trainer.answer(i === 4 ? 'A4' : note, 700);
    assert.equal(res.done, i === notes.length - 1);
    trainer.advance();
  });
  const sum = trainer.summary();
  assert.equal(sum.total, notes.length);
  assert.equal(sum.correct, notes.length - 1);
  // danach wieder normale Runden mit 20 Noten
  trainer.configure('treble', 1);
  assert.equal(trainer.progress.total, 20);
});

// --- Tonarten und Vorzeichen-Regeln ---

import { keySignatureNotes, accidentalsShown, keyAccidentals } from '../js/score.js';

test('Tonarten: Vorzeichen stehen an der üblichen Stelle (von Hand eingetragen)', () => {
  // Violinschlüssel: Fis auf Linie 5, Cis im 3. Zwischenraum; B auf Linie 3, Es im 4. Zwischenraum
  assert.deepEqual(keySignatureNotes('treble', 'G'), ['F5']);
  assert.deepEqual(keySignatureNotes('treble', 'D'), ['F5', 'C5']);
  assert.deepEqual(keySignatureNotes('treble', 'F'), ['B4']);
  assert.deepEqual(keySignatureNotes('treble', 'Bb'), ['B4', 'E5']);
  // Bassschlüssel: Fis auf Linie 4, Cis im 2. Zwischenraum; B auf Linie 2, Es im 3. Zwischenraum
  assert.deepEqual(keySignatureNotes('bass', 'G'), ['F3']);
  assert.deepEqual(keySignatureNotes('bass', 'D'), ['F3', 'C3']);
  assert.deepEqual(keySignatureNotes('bass', 'F'), ['B2']);
  assert.deepEqual(keySignatureNotes('bass', 'Bb'), ['B2', 'E3']);
  assert.deepEqual(keySignatureNotes('treble', 'C'), []);
  assert.deepEqual(keyAccidentals('D'), { F: '#', C: '#' });
  assert.deepEqual(keyAccidentals('Eb'), { B: 'b', E: 'b', A: 'b' });
});

test('Tonarten: Zeichen der Tonart werden auf Linie bzw. Zwischenraum gezeichnet', () => {
  const svg = renderScoreLine(layoutScore({ melody: 'G4w', time: [4, 4], key: 'D' }), 0);
  const signs = [...svg.matchAll(/<g class="accidental key" data-acc="([#b])" transform="translate[(]([-0-9.]+) ([-0-9.]+)[)]/g)];
  const L1 = parseLine(svg).staff[0];
  assert.equal(signs.length, 2);
  assert.ok(signs.every((m) => m[1] === '#'));
  assert.equal(+signs[0][3], L1 - 8 * 5, 'Fis auf Linie 5');
  assert.equal(+signs[1][3], L1 - 5 * 5, 'Cis im 3. Zwischenraum');
  assert.ok(+signs[1][2] > +signs[0][2], 'nebeneinander von links nach rechts');
});

test('Vorzeichen-Regeln: Tonart gilt, Zeichen gilt bis zum Taktstrich, Abweichung bekommt ♮', () => {
  const shown = (melody, key) => accidentalsShown(parseMelody(melody), key).map((m) => m.map((n) => n.showAcc ?? '-').join(' '));
  // G-Dur: fis ohne Zeichen; f (ohne Kreuz) braucht ♮; danach fis wieder mit #; neuer Takt: Tonart gilt wieder
  assert.deepEqual(shown('F#4q F#4q F4q F#4q | F#4q G4q A4q B4q', 'G'), ['- - n #', '- - - -']);
  // C-Dur: Kreuz gilt im Takt weiter, nur für diese Oktave
  assert.deepEqual(shown('F#4q F#4q F#5q F4q | F4q F#4q F4q F4q', 'C'), ['# - # n', '- # n -']);
  // F-Dur: B ohne Zeichen, H braucht ♮
  assert.deepEqual(shown('Bb4q B4q Bb4q A4q', 'F'), ['- n b -']);
});

test('Bruder Jakob in F-Dur: ein b am Zeilenanfang, die B-Noten ohne eigenes Zeichen', () => {
  const song = melodyOnly(SONGS.find((s) => s.id === 'jakob'));
  const layout = layoutScore(song);
  const all = layout.lines.map((_, i) => renderScoreLine(layout, i)).join('');
  assert.equal([...all.matchAll(/class="accidental key" data-acc="b"/g)].length, layout.lines.length, 'ein b je Zeile');
  assert.doesNotMatch(all, /<g class="accidental" /, 'keine Zeichen an den Noten');
  assert.ok(parseMelody(song.melody).flat().some((n) => n.note === 'Bb4'), 'enthält B');
});

// --- Pausen und Sechzehntel ---

test('Pausen: Ganze hängt an der 4. Linie, Halbe liegt auf der Mittellinie, zählen nicht als Note', () => {
  const song = { melody: 'C5q zq D5h | zw | E5h zh | F5s F5s G5e. A5q zq. B5s', time: [4, 4] };
  const measures = parseMelody(song.melody);
  measures.forEach((m) => assert.equal(m.reduce((s, n) => s + n.beats, 0), 4, 'Takt mit Pausen vollständig'));
  const layout = layoutScore(song);
  const svg = layout.lines.map((_, i) => renderScoreLine(layout, i)).join('');
  const L1 = parseLine(renderScoreLine(layout, 0)).staff[0];
  const line4 = L1 - 6 * 5;
  const middle = L1 - 4 * 5;
  const rest = (v) => new RegExp(`<g class="rest" data-value="${v.replace('.', '[.]')}" transform="translate[(][-0-9.]+ 0[)]" fill="currentColor"><path d="M-5 ([-0-9.]+)h10v5h-10Z"`).exec(svg);
  assert.equal(+rest('w')[1], line4, 'ganze Pause hängt an der 4. Linie');
  assert.equal(+rest('h')[1] + 5, middle, 'halbe Pause liegt auf der Mittellinie');
  assert.equal([...svg.matchAll(/class="rest"/g)].length, 4);
  assert.equal(parseMelody(song.melody).flat().filter((n) => !n.rest).map((n) => n.index).join(','), '0,1,2,3,4,5,6,7');
  // Sechzehntel mit zwei Fähnchen, punktierte Achtel mit Punkt
  const notes = layout.lines.flatMap((_, i) => parseLine(renderScoreLine(layout, i)).notes);
  // einzelne Sechzehntel (h², nach der Pause) mit zwei Fähnchen; die beiden f² stehen am Balken
  const b5 = notes.findLast((n) => n.value === 's');
  assert.equal(b5.note, 'B5');
  assert.equal([...b5.body.matchAll(/class="flag"/g)].length, 2, 'Sechzehntel: zwei Fähnchen');
  assert.ok(notes.filter((n) => n.note === 'F5').every((n) => n.beam && !/class="flag"/.test(n.body)), 'f² f² am Balken');
  assert.match(notes.find((n) => n.value === 'e.').body, /class="dot"/);
});

test('Tonarten bis 7 Vorzeichen', () => {
  assert.deepEqual(keySignatureNotes('treble', 'C#'), ['F5', 'C5', 'G5', 'D5', 'A4', 'E5', 'B4']);
  assert.deepEqual(keySignatureNotes('treble', 'Cb'), ['B4', 'E5', 'A4', 'D5', 'G4', 'C5', 'F4']);
  assert.deepEqual(Object.keys(keyAccidentals('B')), ['F', 'C', 'G', 'D', 'A']);
});

import { parseLyrics, songNotes } from '../js/score.js';

test('Liedtext: Silben werden wie in ABC getrennt', () => {
  assert.deepEqual(parseLyrics('Al-le mei-ne Ent-chen'), ['Al-', 'le', 'mei-', 'ne', 'Ent-', 'chen']);
  assert.deepEqual(parseLyrics('bin-den _ wie-der'), ['bin-', 'den', '', 'wie-', 'der']);
  assert.deepEqual(parseLyrics('a * b'), ['a', '', 'b']);
  assert.deepEqual(parseLyrics('  '), []);
});

test('Liedtext: im Liederbuch genau eine Silbe je angeschlagener Note', () => {
  const withText = SONGS.filter((s) => s.lyrics);
  assert.ok(withText.length >= 5);
  for (const song of withText) assert.equal(parseLyrics(song.lyrics).length, songNotes(song).length, song.id);
});

test('Liedtext: steht unter der richtigen Note, mittig, und das Bild wird höher', () => {
  const song = melodyOnly(SONGS.find((s) => s.id === 'entchen'));
  const layout = layoutScore(song);
  assert.equal(layout.lyrics, true);
  assert.ok(layout.height > layoutScore({ ...song, lyrics: undefined }).height);
  const svg = renderScoreLine(layout, 0);
  assert.match(svg, new RegExp(`viewBox="0 0 ${layout.width} ${layout.height}"`));
  const texts = [...svg.matchAll(/<text class="lyric" data-index="(\d+)" x="([\d.]+)" y="([\d.]+)">([^<]*)<\/text>/g)];
  assert.ok(texts.length > 4);
  for (const [, idx, x, y] of texts) {
    const n = layout.lines[0].notes.find((m) => m.index === Number(idx));
    assert.equal(Number(x), n.x);
    assert.ok(Number(y) > 96, 'unter dem System und unter Hilfslinien');
  }
  assert.deepEqual(texts.slice(0, 4).map((t) => t[4]), ['Al-', 'le', 'mei-', 'ne']);
});

test('Liedtext: lange Silben schieben die Noten auseinander, nichts überlappt', () => {
  for (const song of SONGS.filter((s) => s.lyrics)) {
    const layout = layoutScore(song);
    for (const line of layout.lines) {
      const withText = line.notes.filter((n) => n.lyric);
      for (let i = 1; i < withText.length; i++) {
        const a = withText[i - 1], b = withText[i];
        const half = (t) => (t.length * 8 * 0.52) / 2;
        assert.ok(a.x + half(a.lyric) < b.x - half(b.lyric) + 0.5, `${song.id}: „${a.lyric}“/„${b.lyric}“`);
      }
    }
  }
});

test('Liedtext: Sonderzeichen werden für SVG maskiert', () => {
  const svg = renderScoreLine(layoutScore({ time: [4, 4], melody: 'C4w', lyrics: 'a<b' }), 0);
  assert.match(svg, />a&lt;b</);
});

import { pickupBeats } from '../js/score.js';

test('Auftakt: steht nie allein in der ersten Zeile, sondern mit dem ersten vollen Takt', () => {
  for (const song of SONGS.filter((s) => pickupBeats(s))) {
    for (const hands of ['both', 'right']) {
      const layout = layoutScore(song, hands);
      const first = layout.lines[0].notes.map((n) => n.measure);
      assert.ok(first.includes(0) && first.includes(1), `${song.title} (${hands}): erste Zeile hat Takte ${[...new Set(first)].join(', ')}`);
    }
  }
});

import { beamGroups, beamStemUp } from '../js/score.js';

test('Balken: Gruppen je Schlag – von Hand an bekannten Stellen', () => {
  const groups = (melody, time, offset = 0) => beamGroups(parseMelody(melody)[0], time, offset).map((g) => g.map((n) => n.note).join(' '));
  // 4/4: je Viertel ein Paar (Bruder Jakob, Takt 5)
  assert.deepEqual(groups('C5e D5e C5e Bb4e A4q F4q', [4, 4]), ['C5 D5', 'C5 Bb4']);
  // 3/4: Menuett Takt 1 – Viertel, dann zwei Paare
  assert.deepEqual(groups('D5q G4e A4e B4e C5e', [3, 4]), ['G4 A4', 'B4 C5']);
  // 6/8: je punktierte Viertel drei Achtel (Row Your Boat, Takt 5)
  assert.deepEqual(groups('C5e C5e C5e G4e G4e G4e', [6, 8]), ['C5 C5 C5', 'G4 G4 G4']);
  // 6/8: Viertel + Achtel – die Achtel bleibt allein mit Fähnchen
  assert.deepEqual(groups('C4q D4e E4q.', [6, 8]), []);
  // 3/8: der ganze Takt ist eine Gruppe; Pausen trennen (Für Elise Takt 1 und 2)
  assert.deepEqual(groups('E5s D#5s E5s B4s D5s C5s', [3, 8]), ['E5 D#5 E5 B4 D5 C5']);
  assert.deepEqual(groups('A4e zs C4s E4s A4s', [3, 8]), ['C4 E4 A4']);
  // Auftakt zählt vom Taktende: punktierte Achtel + Sechzehntel auf „3“ (Happy Birthday)
  assert.deepEqual(groups('C4e. C4s', [3, 4], 2), ['C4 C4']);
  // Jingle Bells: punktierte Viertel + Achtel – keine Gruppe; zwei Achtel auf „4“ – eine Gruppe
  assert.deepEqual(groups('E4q G4q C4q. D4e', [4, 4]), []);
  assert.deepEqual(groups('F4q E4q E4q E4e E4e', [4, 4]), ['E4 E4']);
});

test('Balken: Halsrichtung nach der Note, die am weitesten von der Mittellinie entfernt ist', () => {
  assert.equal(beamStemUp([1, 3]), true); // beide unter der Mitte
  assert.equal(beamStemUp([5, 7]), false); // beide über der Mitte
  assert.equal(beamStemUp([2, 7]), false); // 7 ist weiter weg (3) als 2 (2)
  assert.equal(beamStemUp([0, 6]), true); // 0 ist weiter weg (4) als 6 (2)
  assert.equal(beamStemUp([2, 6]), false); // gleich weit → nach unten
  assert.equal(beamStemUp([4, 4]), false); // Mittellinie → nach unten
});

test('Balken: Happy Birthday – Auftakt mit Balken und kurzem zweiten Balken nach links an der Sechzehntel', () => {
  const song = { ...SONGS.find((x) => x.id === 'birthday'), left: undefined };
  const s = parseLine(renderScoreLine(layoutScore(song), 0));
  const [a, b] = s.notes;
  assert.equal(a.beam, b.beam);
  const second = s.beams.filter((x) => x.id === a.beam && x.level === 1);
  assert.equal(second.length, 1);
  const sx = b.x + 5.6; // c¹: Hals nach oben, rechts
  assert.ok(Math.abs(second[0].points[1][0] - (sx + 0.6)) < 0.01 && Math.abs(second[0].points[0][0] - (sx - 8)) < 0.01, 'Stummel zeigt nach links');
});
