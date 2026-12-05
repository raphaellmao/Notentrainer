// Liederbuch für Stufe 4 – nur gemeinfreie Melodien (Volkslieder bzw. Komponisten lange
// verstorben), alle im Bereich der Violin-Klaviatur (c¹–c³). key: Tonart (Standard C-Dur);
// Noten mit ihrer tatsächlichen Tonhöhe schreiben (in F-Dur also "Bb4"), die Vorzeichen setzt der Notensatz.
// Wo die übliche Tonlage unter c¹ reichen würde, steht das Lied eine Oktave höher.
//
// Schreibweise: Note + Wert (w Ganze, h Halbe, q Viertel, e Achtel, Punkt = punktiert), Takte mit „|“.
// left: Begleitung für die linke Hand (Bassschlüssel, gleiche Takte) – eigene einfache Bearbeitung.
// lyrics: eine Silbe je angeschlagener Note, Silben mit „-“ getrennt, „_“ = Silbe wird weitergesungen.
// pickup: Auftakt in Vierteln – der erste Takt ist dann so kurz, der letzte meist um so viel kürzer
// (wird im Test geprüft; die App erkennt den Auftakt selbst am kurzen ersten Takt).

export const SONGS = [
  {
    id: 'entchen',
    title: 'Alle meine Entchen',
    origin: 'Volkslied',
    time: [4, 4],
    tempo: 100,
    lyrics: 'Al-le mei-ne Ent-chen schwim-men auf dem See, schwim-men auf dem See, Köpf-chen in das Was-ser, Schwänz-chen in die Höh.',
    left: 'C3w | E3w | F3w | E3w | F3w | E3w | A3w | G3w | G3w | C3w',
    melody:
      'C4q D4q E4q F4q | G4h G4h | A4q A4q A4q A4q | G4w | A4q A4q A4q A4q | G4w | ' +
      'F4q F4q F4q F4q | E4h E4h | D4q D4q D4q D4q | C4w',
  },
  {
    id: 'hotcrossbuns',
    title: 'Hot Cross Buns',
    origin: 'Englisches Kinderlied – nur drei Töne',
    time: [4, 4],
    tempo: 100,
    lyrics: 'Hot cross buns, hot cross buns, one a pen-ny, two a pen-ny, hot cross buns.',
    left: 'C3w | C3w | C3h G3h | C3w',
    melody: 'E4q D4q C4h | E4q D4q C4h | C4e C4e C4e C4e D4e D4e D4e D4e | E4q D4q C4h',
  },
  {
    id: 'mary',
    title: 'Mary Had a Little Lamb',
    origin: 'Kinderlied aus den USA (um 1830)',
    time: [4, 4],
    tempo: 100,
    lyrics: 'Ma-ry had a lit-tle lamb, lit-tle lamb, lit-tle lamb, Ma-ry had a lit-tle lamb, its fleece was white as snow.',
    left: 'C3w | C3w | G3w | C3w | C3w | C3w | G3w | C3w',
    melody:
      'E4q D4q C4q D4q | E4q E4q E4h | D4q D4q D4h | E4q G4q G4h | ' +
      'E4q D4q C4q D4q | E4q E4q E4q E4q | D4q D4q E4q D4q | C4w',
  },
  {
    id: 'weihnachtsmann',
    title: 'Morgen kommt der Weihnachtsmann',
    origin: 'Volkslied (Melodie: „Ah! vous dirai-je, maman“)',
    time: [4, 4],
    tempo: 100,
    left: 'C3w | F3h C3h | F3h C3h | G3h C3h | C3h G3h | C3h G3h | C3h G3h | C3h G3h | C3w | F3h C3h | F3h C3h | G3h C3h',
    melody:
      'C4q C4q G4q G4q | A4q A4q G4h | F4q F4q E4q E4q | D4q D4q C4h | ' +
      'G4q G4q F4q F4q | E4q E4q D4h | G4q G4q F4q F4q | E4q E4q D4h | ' +
      'C4q C4q G4q G4q | A4q A4q G4h | F4q F4q E4q E4q | D4q D4q C4h',
  },
  {
    id: 'haenschen',
    title: 'Hänschen klein',
    origin: 'Volkslied',
    time: [4, 4],
    tempo: 100,
    lyrics: 'Häns-chen klein ging al-lein in die wei-te Welt hin-ein. Stock und Hut steht ihm gut, ist gar wohl-ge-mut. A-ber Mut-ter wei-net sehr, hat ja nun kein Häns-chen mehr. Da be-sinnt sich das Kind, kehrt nach Haus ge-schwind.',
    left: 'C3w | G3w | C3w | E3w | C3w | G3w | C3h G3h | C3w | G3w | F3w | E3w | C3w | C3w | G3w | C3h G3h | C3w',
    melody:
      'G4q E4q E4h | F4q D4q D4h | C4q D4q E4q F4q | G4q G4q G4h | ' +
      'G4q E4q E4h | F4q D4q D4h | C4q E4q G4q G4q | C4w | ' +
      'D4q D4q D4q D4q | D4q E4q F4h | E4q E4q E4q E4q | E4q F4q G4h | ' +
      'G4q E4q E4h | F4q D4q D4h | C4q E4q G4q G4q | C4w',
  },
  {
    id: 'auclair',
    title: 'Au clair de la lune',
    origin: 'Französisches Volkslied, G-Dur mit einem ♯',
    time: [4, 4],
    key: 'G',
    tempo: 100,
    lyrics: "Au clair de la lu-ne, mon a-mi Pier-rot, prê-te-moi ta plu-me pour é-crire un mot. Ma chan-delle est mor-te, je n'ai plus de feu; ou-vre-moi ta por-te pour l'a-mour de Dieu.",
    left:
      'G3w | G3h D3h | G3h D3h | G3w | G3w | G3h D3h | G3h D3h | G3w | ' +
      'D3w | C3w | D3w | D3w | G3w | G3h D3h | G3h D3h | G3w',
    melody:
      'G4q G4q G4q A4q | B4h A4h | G4q B4q A4q A4q | G4w | ' +
      'G4q G4q G4q A4q | B4h A4h | G4q B4q A4q A4q | G4w | ' +
      'A4q A4q A4q A4q | E4h E4h | A4q G4q F#4q E4q | D4w | ' +
      'G4q G4q G4q A4q | B4h A4h | G4q B4q A4q A4q | G4w',
  },
  {
    id: 'jakob',
    title: 'Bruder Jakob',
    origin: 'Volkslied (Kanon), F-Dur mit einem b',
    time: [4, 4],
    key: 'F',
    tempo: 100,
    lyrics: 'Bru-der Ja-kob, Bru-der Ja-kob, schläfst du noch? Schläfst du noch? Hörst du nicht die Glo-cken? Hörst du nicht die Glo-cken? Ding, dang, dong! Ding, dang, dong!',
    left: 'F3h C3h | F3h C3h | F3h C3h | F3h C3h | F3h C3h | F3h C3h | F3h C3h | F3h C3h',
    melody:
      'F4q G4q A4q F4q | F4q G4q A4q F4q | A4q Bb4q C5h | A4q Bb4q C5h | ' +
      'C5e D5e C5e Bb4e A4q F4q | C5e D5e C5e Bb4e A4q F4q | F4q C4q F4h | F4q C4q F4h',
  },
  {
    id: 'rowboat',
    title: 'Row, Row, Row Your Boat',
    origin: 'Englischer Kanon (19. Jh.) – im 6/8-Takt',
    time: [6, 8],
    tempo: 120,
    lyrics: 'Row, row, row your boat, gent-ly down the stream, mer-ri-ly, mer-ri-ly, mer-ri-ly, mer-ri-ly, life is but a dream.',
    left: 'C3h. | C3h. | C3h. | C3h. | C3h. | C3h. | G3h. | C3h.',
    melody:
      'C4q. C4q. | C4q D4e E4q. | E4q D4e E4q F4e | G4h. | ' +
      'C5e C5e C5e G4e G4e G4e | E4e E4e E4e C4e C4e C4e | G4q F4e E4q D4e | C4h.',
  },
  {
    id: 'yankeedoodle',
    title: 'Yankee Doodle',
    origin: 'Amerikanisches Volkslied (18. Jh.), G-Dur mit einem ♯',
    time: [4, 4],
    key: 'G',
    tempo: 110,
    lyrics: 'Yan-kee Doo-dle went to town a-ri-ding on a po-ny, stuck a fea-ther in his cap and called it ma-ca-ro-ni.',
    left: 'G3w | G3h D3h | G3w | G3h D3h | G3w | C3h G3h | D3w | G3w',
    melody:
      'G4q G4q A4q B4q | G4q B4q A4q D4q | G4q G4q A4q B4q | G4h F#4h | ' +
      'G4q G4q A4q B4q | C5q B4q A4q G4q | F#4q D4q E4q F#4q | G4h G4h',
  },
  {
    id: 'birthday',
    title: 'Happy Birthday',
    origin: 'Mildred und Patty Hill (1893), F-Dur mit einem b – mit Auftakt',
    time: [3, 4],
    key: 'F',
    pickup: 1,
    tempo: 100,
    lyrics: 'Hap-py birth-day to you, hap-py birth-day to you, hap-py birth-day dear Ma-ry, hap-py birth-day to you.',
    left: 'zq | F3h. | C3h. | C3h. | F3h. | F3h. | C3q Bb3h | F3h C3q | F3h',
    melody:
      'C4e. C4s | D4q C4q F4q | E4h C4e. C4s | D4q C4q G4q | F4h C4e. C4s | ' +
      'C5q A4q F4q | E4q D4q Bb4e. Bb4s | A4q F4q G4q | F4h',
  },
  {
    id: 'jinglebells',
    title: 'Jingle Bells',
    origin: 'James Lord Pierpont (1857), Refrain',
    time: [4, 4],
    tempo: 110,
    lyrics: 'Jin-gle bells, jin-gle bells, jin-gle all the way! Oh what fun it is to ride in a one-horse o-pen sleigh, hey! Jin-gle bells, jin-gle bells, jin-gle all the way! Oh what fun it is to ride in a one-horse o-pen sleigh.',
    left: 'C3w | C3w | C3w | C3w | F3w | C3w | D3w | G3w | C3w | C3w | C3w | C3w | F3w | C3w | G3w | C3w',
    melody:
      'E4q E4q E4h | E4q E4q E4h | E4q G4q C4q. D4e | E4w | ' +
      'F4q F4q F4q. F4e | F4q E4q E4q E4e E4e | E4q D4q D4q E4q | D4h G4h | ' +
      'E4q E4q E4h | E4q E4q E4h | E4q G4q C4q. D4e | E4w | ' +
      'F4q F4q F4q F4q | F4q E4q E4q E4e E4e | G4q G4q F4q D4q | C4w',
  },
  {
    id: 'merrychristmas',
    title: 'We Wish You a Merry Christmas',
    origin: 'Englisches Weihnachtslied, G-Dur mit einem ♯ – mit Auftakt',
    time: [3, 4],
    key: 'G',
    pickup: 1,
    tempo: 120,
    lyrics: 'We wish you a mer-ry Christ-mas, we wish you a mer-ry Christ-mas, we wish you a mer-ry Christ-mas and a hap-py new year.',
    left: 'zq | G3h. | C3h. | A3h. | D3h. | B3h. | E3h. | C3q D3h | G3h',
    melody:
      'D4q | G4q G4e A4e G4e F#4e | E4q E4q E4q | A4q A4e B4e A4e G4e | F#4q D4q D4q | ' +
      'B4q B4e C5e B4e A4e | G4q E4q D4e D4e | E4q A4q F#4q | G4h',
  },
  {
    id: 'freude',
    title: 'Ode an die Freude',
    origin: 'Ludwig van Beethoven, 9. Sinfonie (1824), eine Oktave höher',
    time: [4, 4],
    tempo: 100,
    lyrics: 'Freu-de, schö-ner Göt-ter-fun-ken, Toch-ter aus E-ly-si-um, wir be-tre-ten feu-er-trun-ken, Himm-li-sche, dein Hei-lig-tum! Dei-ne Zau-ber bin-den _ wie-der, was die _ Mo-de streng ge-teilt; al-le Men-schen wer-den Brü-der, wo dein sanf-ter Flü-gel weilt.',
    melody:
      'E5q E5q F5q G5q | G5q F5q E5q D5q | C5q C5q D5q E5q | E5q. D5e D5h | ' +
      'E5q E5q F5q G5q | G5q F5q E5q D5q | C5q C5q D5q E5q | D5q. C5e C5h | ' +
      'D5q D5q E5q C5q | D5q E5e F5e E5q C5q | D5q E5e F5e E5q D5q | C5q D5q G4h | ' +
      'E5q E5q F5q G5q | G5q F5q E5q D5q | C5q C5q D5q E5q | D5q. C5e C5h',
  },
  {
    id: 'menuett',
    title: 'Menuett in G-Dur',
    origin: 'Christian Petzold, Notenbüchlein für Anna Magdalena Bach (1725), Oberstimme',
    time: [3, 4],
    key: 'G',
    tempo: 100,
    melody:
      'D5q G4e A4e B4e C5e | D5q G4q G4q | E5q C5e D5e E5e F#5e | G5q G4q G4q | ' +
      'C5q D5e C5e B4e A4e | B4q C5e B4e A4e G4e | F#4q G4e A4e B4e G4e | A4h. | ' +
      'D5q G4e A4e B4e C5e | D5q G4q G4q | E5q C5e D5e E5e F#5e | G5q G4q G4q | ' +
      'C5q D5e C5e B4e A4e | B4q C5e B4e A4e G4e | A4q B4e A4e G4e F#4e | G4h.',
  },
  {
    id: 'elise',
    title: 'Für Elise (Anfang)',
    origin: 'Ludwig van Beethoven (1810), Anfang der rechten Hand – 3/8-Takt mit Auftakt',
    time: [3, 8],
    pickup: 0.5,
    tempo: 60,
    melody:
      'E5s D#5s | E5s D#5s E5s B4s D5s C5s | A4e zs C4s E4s A4s | B4e zs E4s G#4s B4s | C5e zs E4s E5s D#5s | ' +
      'E5s D#5s E5s B4s D5s C5s | A4e zs C4s E4s A4s | B4e zs E4s C5s B4s | A4q',
  },
];
