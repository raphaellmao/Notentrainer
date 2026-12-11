# Notentrainer

Noten lesen lernen fürs Klavier: Die App zeigt eine Note im Notensystem, du tippst die passende Taste.
Reines HTML/CSS/JavaScript, keine Frameworks, kein Build-Schritt. Läuft als PWA auch offline.

## Bedienung

- **Schlüssel:** Violin, Bass oder Gemischt (die Klaviatur wechselt dann mit dem Schlüssel).
- **Stufe 1:** nur Noten ohne Hilfslinien (Violin d¹–g², Bass F–h).
  **Stufe 2:** mit Hilfslinien (Violin c¹–c³, Bass C–c¹).
- **Klaviatur:** immer zwei Oktaven, Violin c¹–c³, Bass C–c¹. Der graue Punkt markiert das mittlere C (c¹).
  Schwarze Tasten zählen als falsch, denn es kommen nur Stammtöne vor.
- **Stufe 3 (Notenfolgen):** fünf Noten nebeneinander wie eine kleine Melodie (Schritte bis zur Quinte), der Reihe nach spielen; Notenvorrat wie Stufe 2.
- **Runde:** 20 Noten (in Stufe 3: 4 Folgen), danach Trefferquote, Durchschnittszeit und die falschen Noten.
- **Adaptiv:** Pro Note werden Versuche, Fehler und Antwortzeit im Browser gespeichert (localStorage).
  Noten, die oft falsch oder langsam kommen, erscheinen häufiger. Dieselbe Note kommt nie zweimal hintereinander.

- **Stufe 4 (Lieder):** ganze Lieder mit Rhythmus (Ganze, Halbe, Viertel, Achtel, Punktierungen), Zeile für Zeile spielen,
  mit „Anhören“. Liederbuch in `js/songs.js` – nur gemeinfreie Melodien, Notensatz in `js/score.js`. 12 Lieder: Alle meine
  Entchen, Hot Cross Buns, Mary Had a Little Lamb, Morgen kommt der Weihnachtsmann, Hänschen klein, Au clair de la lune (G-Dur),
  Bruder Jakob (F-Dur), Row, Row, Row Your Boat (6/8), Yankee Doodle (G-Dur), Jingle Bells, Ode an die Freude, Menuett in G-Dur
  (Petzold, nur Oberstimme); mit Auftakt: Happy Birthday (F-Dur), We Wish You a Merry Christmas (G-Dur), Für Elise (Anfang, 3/8).
- **Sichtbarer Takt (Im Takt):** Schlag-Punkte über der rechten oberen Ecke des Notenblatts (ein Punkt je Schlag, die Eins
  größer; schon beim Einzählen; Taktwechsel werden berücksichtigt, `beatAt`) und eine Linie in den Noten, die zur Zeit einer
  Note genau auf ihr steht und dazwischen gleichmäßig weiterläuft (`drawPlayhead`). Wichtig am Klavier: Mit Mikrofon spielt
  das iPhone das Metronom nur leise über den Hörer.
- **Anhören mit mitlaufendem Cursor:** „▶ Anhören“ spielt den geübten Abschnitt (sonst das ganze Lied) im gewählten Tempo
  (50–120 %, dieselbe Auswahl wie „Im Takt“) mit allen Händen; Cursor und Tasten der geübten Hände laufen mit
  (`playbackPlan` aus `schedule`, gleiche Zeitbasis wie „Im Takt“). Danach steht die Anzeige wieder an der eigenen Stelle;
  während des Vorspielens zählen Eingaben nicht, das Mikrofon pausiert.
- **Liedfortschritt:** Nach jedem Durchgang (ganzes Lied oder Abschnitt) merkt sich die App je Takt, ob er fehlerfrei war
  (`js/songprogress.js`, `notentrainer.liedstand.v1`, getrennt nach Lied und Händewahl, Teil der Sicherung). Ein Takt „sitzt“
  nach zweimal hintereinander fehlerfrei. Auswertung: Streifen mit einem Feld je Takt (antippen = dort üben, Viererblock) und
  „Als Nächstes: Takt x–y üben“ (erster Viererblock, der noch nicht sitzt); Liederliste: Stand und schmaler Streifen.
  Takte ohne eigene Note im gespielten Bereich zählen als fehlerfrei. Neu anfangen: „Fortschritt zurücksetzen“ in der
  Auswertung und im Feld „Takte“ (dort zusätzlich das Lied von vorn) – mit Rückfrage, nur für dieses Lied und diese Händewahl.
- **Warte-Modus am Klavier:** Ist das Mikrofon an, bleibt die App bei einer falschen Note stehen („Nochmal – gespielt: …“,
  Taste kurz rot), bis die richtige kommt; ab dem zweiten Fehlversuch zeigt die Klaviatur die richtige Taste grün. Die Note
  zählt einmal als Fehler (Statistik und Verlauf beim ersten Fehlversuch, `trainer.miss`; die spätere richtige Antwort
  liefert `afterMiss` und zählt in der Runde als Fehler). Pausen nach richtigen Noten sind mit Mikrofon kürzer (150 ms in
  Folgen/Liedern, 400 ms bei Einzelnoten). „Im Takt“ und Tippen ohne Mikrofon bleiben wie bisher.
- **Abschnitt üben:** Knopf „Takte“ in der Liedleiste → „Takt [von] bis [bis] · Üben“: nur diese Takte, auch im Takt
  (ab dem ersten Takt des Abschnitts, nach den echten Taktanfängen). Auswertung: „sitzt!“ bzw. „hat noch gehakt“, „Nochmal“,
  „Weiter: nächster gleich langer Abschnitt“, „Ganzes Lied“. Intern ist ein Abschnitt `focus = { from, to }` (Takte ab 0);
  „Zeile üben“ ist der Sonderfall mit `line`. Ein Auftakt heißt in der Auswahl „Auftakt“, der erste volle Takt 1.
  Die Auswahl liegt über den Noten (im Querformat als Feld in der Mitte), damit das Notenbild nicht schrumpft.
- **MusicXML-Import:** „Datei wählen“ nimmt auch `.musicxml`, `.xml` und gepacktes `.mxl` (ZIP, entpackt mit
  `DecompressionStream`, `js/unzip.js`); eingefügter MusicXML-Text wird erkannt. `js/musicxml.js` hat einen eigenen kleinen
  XML-Leser (läuft auch in Node) und übernimmt den ersten Part: bei zwei Systemen oben = rechte Hand, unten = linke Hand,
  je System die erste Stimme, Akkorde rechts oberste / links unterste Note; Auftakt, Haltebögen (auch über Taktstriche),
  Pausen, Wiederholungen (ausgeschrieben), Tonart, Taktart, Tempo, Liedtext (1. Strophe, nur wenn er genau passt).
  Vorschlagsnoten fallen weg, Triolen werden gerundet (mit Hinweis). Tonumfang der rechten Hand wie beim ABC-Import
  (g–c⁴). Die Dateiauswahl hat absichtlich keinen Typfilter (iOS kennt .mxl nicht und würde die Datei ausgrauen).
- **Import-Link:** Ein Lied kann als Link verschickt werden: `…/Notentrainer/#lied=<Länge>.<Daten>` (ABC-Text als
  UTF-8/Base64url, `js/share.js`). Der Teil hinter `#` geht nie an die Webseite. Beim Öffnen fragt die App nach
  („Ins Liederbuch übernehmen“) und nimmt den Link aus der Adresse; dasselbe Lied wird nicht doppelt angelegt. Den Link kann
  man auch ins Import-Feld einfügen – wichtig für die installierte iPhone-App, die einen eigenen Speicher hat (ein angetippter
  Link öffnet Safari). Die Längenangabe macht Zeilenumbrüche aus Mails und Text hinter dem Link unschädlich.
  Link erzeugen: `node tools/import-link.mjs lied.abc` (prüft das Lied und macht die Gegenprobe).
- **Großer Tonumfang (importierte Klavierstücke):** ABC-Importe dürfen von g bis c⁴ reichen und bleiben dann in ihrer
  Lage (sonst wie bisher in c¹–c³ verschoben). Die Klaviatur passt sich an (`songKeyboard`/`keyboardFor`); hat sie mehr als
  22 weiße Tasten, zeigt sie nur den Bereich der aktuellen Zeile, notfalls des Takts oder drei Oktaven um die Note
  (`lineKeyboard`). Das Notenbild wird so hoch, wie Noten samt Hälsen und Balken reichen (`singleBounds`), und breiter,
  wenn ein einzelner Takt zu voll ist (z. B. 16 Sechzehntel). Taktwechsel (kürzere Takte mitten im Stück) bleiben erhalten;
  Metronom-Betonung und „Zeile üben“ richten sich nach den echten Taktanfängen (`barStartsMs`).
  Mikrofon: Töne bis c⁴ – über f² wird bei voller Abtastrate nachgemessen, ab cis³ zusätzlich gesucht (bei halber
  Abtastrate erschienen sie Oktaven zu tief). Schnelle Läufe (unter ~0,3 s je Note) erkennt das Mikrofon in keiner Lage sicher.
- **Balken:** Achtel und Sechzehntel eines Schlags hängen an einem Balken wie im Notendruck (`beamGroups` in `js/score.js`):
  im 2/4-, 3/4-, 4/4-Takt je Viertel, in 3/8, 6/8 … je punktierte Viertel; Pausen trennen, ein Auftakt zählt vom Taktende,
  eine einzelne Achtel behält ihr Fähnchen. Halsrichtung nach der Note, die am weitesten von der Mittellinie weg ist
  (`beamStemUp`), Schräge höchstens ein halber Linienabstand, kein Hals kürzer als sonst; Sechzehntel bekommen einen zweiten
  Balken bzw. einen kurzen Stummel. Der Test prüft, dass jeder Hals genau an der Balkenkante endet.
- **Auftakt:** Ist der erste Takt kürzer als die Taktart, ist er ein Auftakt (`pickupBeats` in `js/score.js`; im Liederbuch
  zusätzlich `pickup` als Prüfwert). Im Takt zählt der erste Takt wie ein voller: Einzählen „1 2 3 | 1 2 Los!“, der Auftakt
  kommt auf die 3 (`schedule` verschiebt um `leadMs`, Takt m beginnt immer bei m · Taktlänge – darauf baut „Zeile üben“).
  Der Auftakt steht nie allein in einer Zeile; wird es zu eng, wird das Notenbild etwas breiter. Gilt auch für ABC-Importe.
- **Im Takt spielen (Lieder):** Metronom zählt einen Takt ein, dann läuft das Lied im gewählten Tempo (50–120 % des
  Originaltempos). Die Auswertung nennt das Tempo (♩ = …) und empfiehlt wie beim Üben mit Metronom die nächste Stufe:
  schneller bei mindestens 85 % im Takt und 90 % richtig, langsamer bei weniger als der Hälfte im Takt oder vielen
  Fehlern – ein Tipp übernimmt das Tempo und startet sofort.
  Jede Note wird nach Taste und Zeitpunkt bewertet (im Takt / zu früh / zu spät / verpasst), mit Mikrofon zählt der
  Zeitpunkt des Anschlags (`js/rhythm.js`). Das Metronom klickt mit kurzem Rauschen statt mit einem Ton, damit es
  beim Spielen mit Mikrofon keine Klaviertöne überdeckt.
- **Takt-Abgleich:** Handy, Bluetooth-Kopfhörer und Mikrofon verzögern etwas. Unter „Takt-Abgleich“ (Liederliste bzw.
  Auswertung) tippt man 12-mal mit dem Klick – oder spielt mit Mikrofon am Klavier –, die App speichert die typische
  Abweichung getrennt für Tippen und Mikrofon und zieht sie bei der Wertung ab. Liegt nach einer Runde fast alles
  gleich weit daneben, schlägt die Auswertung den Abgleich vor.
- **Beide Hände:** Lieder können eine Begleitung für die linke Hand haben (`left` in `js/songs.js`, eigene einfache
  Bearbeitung; alle Lieder außer Ode an die Freude und Menuett). Sie stehen dann im Klaviersystem (Violin- und Bassschlüssel
  mit Klammer, gleichzeitige Noten genau übereinander) und die Klaviatur reicht über beide Hände. In der Liedleiste
  wählt man „2 Hände“, „rechts“ oder „links“; die nicht gespielte Hand bleibt blass sichtbar. Zusammenklänge brauchen
  alle Tasten (Reihenfolge egal, mehrere Finger gleichzeitig gehen). Mit Mikrofon zählt bei Zusammenklängen schon ein
  erkannter Ton (auch in anderer Oktave – Zusammenklänge täuschen die Oktave). Passt das Gehörte zu keiner Note des
  Klangs, wertet die App es nicht als Fehler; dann die oberste Note einzeln nachspielen. In der Simulation wurden z. B.
  c + c¹, f + a¹ und g + d¹ erkannt, e + g¹ nicht. Zum Üben am Klavier die Hände am besten erst einzeln.
- **Zeile üben:** Nach einem Lied mit Fehlern bietet die Auswertung die Zeilen mit Fehlern an („Zeile 2 (2 Fehler)“).
  Dann wird nur diese Zeile gespielt – auch „Im Takt“ (ab ihrem ersten Takt) und mit beiden Händen; „Nochmal“ übt
  sie erneut, danach geht es zur nächsten Zeile oder zum ganzen Lied.
- **Liedtext:** Die Lieder im Liederbuch haben ihren Text unter den Noten (`lyrics` in `js/songs.js`, eine Silbe je
  angeschlagener Note, Schreibweise wie ABC: „Al-le mei-ne“, „_“ = Silbe wird weitergesungen). Beim ABC-Import wird die
  erste Strophe aus den „w:“-Zeilen übernommen, wenn die Silben genau auf die Noten aufgehen.
- **Einmessen:** Im Mikrofon-Modus misst „Einmessen“ die Stimmung des eigenen Klaviers (`js/tuning.js`) und rechnet sie
  bei der Erkennung heraus – auch bei einem stark verstimmten Klavier.
- **Vorzeichen:** Stufe „Vorzeichen“ mit Kreuz und b (deutsche Namen: Cis … Ais, Des Es Ges As B); Fis und Ges sind dieselbe
  Taste. Lieder können eine Tonart haben (`key` in `js/songs.js`), die Vorzeichen setzt der Notensatz nach den üblichen Regeln.
- **Zweiklänge:** Stufe „Zweiklänge“ – zwei Stammtöne von Stufe 1 gleichzeitig (Sekunde bis Oktave, `pairNotes`), beide
  Tasten drücken (zwei Finger; mit Mikrofon genügt ein erkannter Ton). Läuft über denselben Weg wie Zusammenklänge in
  Liedern (`answerChord`, Warte-Modus inklusive). Darstellung `renderChord`: bei einer Sekunde steht die obere Note rechts
  daneben, Hilfslinien reichen über beide Köpfe. Rückmeldung nennt das Intervall; Auswahl gewichtet nach beiden Noten
  (`pickPair`), nie derselbe Zweiklang zweimal.
- **Tonarten:** Stufe „Tonarten“ – Einzelnoten mit Tonart-Vorzeichen am Zeilenanfang (G-, D-, A-, F-, B-, Es-Dur), die Note
  selbst ohne Zeichen: f¹ in G-Dur wird als Fis gespielt. 60 % der Aufgaben sind Noten, die die Tonart verändert; die Statistik
  zählt je Tonart getrennt (`treble:F#4@G`). Wer den Stammton spielt, bekommt den Hinweis „in G-Dur wird F zu Fis“.
  Die Tonarten stehen jetzt im Notenmodell (`KEYS`, `keyAccidentals`, `keySignatureNotes`, `keyName` in `js/notes.js`).
- **Lieder importieren:** In der Liederliste „Lied importieren (ABC-Noten)“ – ABC-Text einfügen oder .abc-Datei wählen
  (`js/abc.js`). Unterstützt Tonarten inkl. Moll, Vorzeichen, Pausen, Haltebögen, Wiederholungen mit 1./2. Ende;
  Akkorde (oberste Note), Vorschläge und Triolen werden mit Hinweis vereinfacht. Importierte Lieder liegen im Browser.
- **Übungsverlauf:** Oben in der Übersicht: gespielte Noten und Trefferquote der letzten 7 Tage, Vergleich mit der
  Woche davor und Säulen für die letzten 14 Tage (`js/history.js`, je Tag in `notentrainer.verlauf.v1`, ein gutes Jahr
  lang). Übungszeit = Summe der Antwortzeiten, je Note höchstens 10 s. Bewusst ohne „Serie“ – ein freier Tag ist kein
  Rückschritt. Der Verlauf beginnt mit Version 1.12; ältere Übungen haben kein Datum. Er ist Teil der Sicherung.
- **Lernstand sichern:** In der Übersicht (Balken-Symbol) „Sichern“ und „Wiederherstellen“ – eine Datei mit Statistik,
  Aufbau, Einstellungen (inkl. Einmessung) und importierten Liedern (`js/backup.js`). Vor dem Wiederherstellen bleibt eine
  Sicherheitskopie, das letzte Wiederherstellen lässt sich rückgängig machen.
- **Nur Klavier:** Die Erkennung ignoriert Singen und Sprechen (weicher Einsatz bzw. schwankende Tonhöhe).

## Aufbau

| Datei | Aufgabe |
| --- | --- |
| `js/notes.js` | Notenmodell: Tonhöhen, deutsche Namen (H statt B), Schlüssel, Position im Notensystem |
| `js/staff.js`, `js/clefs.js` | **Notendarstellung:** Notensystem, Hilfslinien, ganze Note, Schlüssel als eigene SVG-Pfade |
| `js/keyboard.js` | **Klaviatur:** Tastenlayout, Treffer-Erkennung, SVG |
| `js/trainer.js` | **Übungslogik:** Notenvorrat, adaptive Auswahl, Statistik, Runden |
| `js/audio.js` | Klavierähnlicher Ton über die Web Audio API |
| `js/app.js` | Oberfläche: verbindet alles |
| `sw.js`, `manifest.json` | PWA: offline nutzbar, zum Startbildschirm hinzufügbar |

## Tests

```
npm test
```

`tests/zuordnung.test.js` prüft für alle Noten beider Schlüssel die Zuordnungen „Note → Position im Notensystem“
(inklusive Hilfslinien, gemessen am gezeichneten SVG) und „Note → Taste“. Die Erwartungswerte sind von Hand
eingetragen, nicht aus dem Code berechnet. `tests/uebung.test.js` prüft die Übungslogik.

Zum Vergleich mit einer gedruckten Notentabelle: `notentabelle.html` (in der App über die Übersicht erreichbar) zeigt jede Note so, wie die App sie zeichnet.

## Lokal starten

```
npm start
```

Danach http://localhost:8793/ öffnen.

## Veröffentlichen

Jeder Push auf `main` aktualisiert GitHub Pages automatisch.
Bei jeder Veröffentlichung `VERSION` in `sw.js` erhöhen. Dann lädt der Service Worker alle Dateien neu vor und
räumt alte Caches auf. Der Service Worker holt online ohnehin immer zuerst die neue Fassung („erst Netz, dann Cache“).

## Am echten Klavier antworten

Der Mikrofon-Knopf schaltet die Tonerkennung ein: Die App hört zu, du spielst die Note am Klavier.
`js/pitch.js` erkennt die Tonhöhe (YIN-Verfahren) und einzelne Anschläge, `js/mic.js` holt das Mikrofon-Signal.

Nach Rückmeldung vom echten Klavier (Version 1.13) verbessert und mit einer Simulation gemessen (Hall, automatische
Pegelanpassung des Handys, verstimmte Saitenchöre, lange gehaltene Tasten, leises Spiel; 243 Noten): vorher 86 %
erkannt bei 8 Fehlzählungen, jetzt 98 % bei keiner.
- Das Grundrauschen wird nur noch sehr langsam nach oben angepasst – vorher galt bei durchgehend klingenden Tönen nach
  wenigen Sekunden die Musik selbst als Rauschen, und die App wurde taub.
- Neue Anschläge werden zusätzlich an neuer Energie im Spektrum erkannt, auch wenn der alte Ton noch laut klingt
  (gehaltene Taste, dieselbe Taste noch einmal). Schweben verstimmter Saiten zählt nicht als Anschlag.
- Klavier-Filter: Bei unklarer Anstiegszeit (35–100 ms) entscheidet, ob der Ton abklingt (Klavier) oder steht (Gesang),
  statt den Ton zu verwerfen und für die Dauer des Klangs zu sperren.
- Noten, die in der kurzen Pause nach einer richtigen Antwort gespielt werden, werden danach ausgewertet statt verworfen.
- „Anhören“ pausiert das Mikrofon (iPhone spielt sonst nur leise über den Hörer) und schaltet es danach wieder ein;
  während des Vorspielens wird der Knopf zu „Stopp“.
Im Mikrofon-Modus spielt die App selbst keinen Ton, damit sie sich nicht selbst hört.
`tests/tonerkennung.test.js` prüft die Erkennung mit künstlichen Klaviertönen für alle Noten.

### Mikrofon-Test und Aufnahme für die Fehlersuche

Im Mikrofon-Hinweis unter den Noten führt „Test“ zum Mikrofon-Test: Pegel, gehörter Ton und ein Protokoll, welche
Noten gezählt wurden und welche nicht – mit Grund („klingt nicht ab (Stimme?)“, „kein neuer Anschlag (Ton klingt nur
nach)“, „Mischklang …“). Von dort geht es auch zum Einmessen.

„15 Sekunden aufnehmen“ speichert das rohe Mikrofon-Signal (`js/recording.js`, WAV 16 Bit mono), wertet es sofort mit
derselben Erkennung aus und bietet es zum Sichern an (Teilen-Menü bzw. Download). Am Rechner:

```
node tools/aufnahme-pruefen.mjs notentrainer-aufnahme-….wav --refA 440 --erwartet "C4 D4 E4 F4 G4"
```

zeigt Zeitpunkt, Note und Ergebnis jedes Anschlags, Pegel und Rauschabstand und – mit `--erwartet` – wie viele der
gespielten Noten erkannt wurden. So lässt sich die Erkennung an echten Aufnahmen prüfen statt nur an simulierten.
Schon beim Bau gefunden: Eine kurze Störung im Aufnahmestrom ließ dieselbe Note doppelt zählen; ein Spektrum-Sprung
zählt seitdem nur, wenn es dabei auch lauter wird.
