# Tops – Dart-Zähler

Web-App fürs iPhone, die Steeldart-Punkte per Handykamera erkennt und mitzählt.
„Tops“ heißt im Darts die Doppel 20.

- **Startmenü** mit Kacheln: Spiel, Gegen Computer, Turnier, Training. „Nochmal wie zuletzt“ startet das letzte Spiel mit einem Tipp.
- **Spielarten**: 501 und 301 (Double, Single oder Master Out), Cricket, Cut-Throat Cricket, Killer, Shanghai
- **Teams 2 gegen 2** (501, 301, Cricket, Cut-Throat) und **Sets und Legs**
- 1 bis 6 Spieler, Checkout-Vorschläge, Average, Verlauf der Aufnahmen
- **Computer-Gegner** in fünf Stärken (Anfänger Ø 27 bis Profi Ø 93)
- **Turnier** für 3 bis 16 Teilnehmer: K.-o. mit Turnierbaum, Gruppenphase mit anschließender K.-o.-Runde oder Liga (jeder gegen jeden), auf Wunsch mit Spiel um Platz 3
- **Training**: Around the Clock und Checkout-Training, mit Bestwert
- **Spielerprofile und Statistik**: Average und Verlauf, 180er, höchstes Finish, Checkout-Quote, Cricket-MPR, direkter Vergleich, letzte Spiele
- **Datensicherung** als Datei, zum Aufbewahren oder für ein anderes Handy
- Kamera-Erkennung mit Einrichtungs-Assistent in vier Schritten
- Spielbildschirm ohne Scrollen: Anzeige oben, Tastatur unten. Dart antippen zum Korrigieren, Rückgängig oben rechts
- **Ansage wie im Fernsehen** auf Deutsch oder Englisch, Stimme, Tempo und Tonhöhe wählbar
- **Töne und Animationen**: Einschlag bei jedem Dart, Fanfare und Schriftzug bei 180, Bust und Game Shot, Konfetti beim Sieg
- **Offline-Modus**: Nach dem ersten Öffnen läuft die App auch ohne Internet. Neue Versionen kündigt sie selbst an.
- Bildschirm bleibt an, alles bleibt nach Neuladen erhalten

## Auf das iPhone bringen

Die Kamera funktioniert in Safari nur, wenn die App über eine **https-Adresse** geöffnet wird.
Alle Dateien liegen direkt im Hauptordner, es gibt keine Unterordner.
Kostenlos geht das zum Beispiel so:

**GitHub Pages**
1. Neues Repository auf github.com anlegen und den Inhalt dieses Ordners hochladen.
2. *Settings › Pages › Deploy from a branch*, Branch `main`, Ordner `/ (root)`, speichern.
3. Nach etwa einer Minute ist die App unter `https://<name>.github.io/<repository>/` erreichbar.

**Netlify Drop**
1. Auf einem Computer `app.netlify.com/drop` öffnen.
2. Diesen Ordner in das Fenster ziehen, die angezeigte Adresse auf dem iPhone öffnen.

Danach in Safari: **Teilen › Zum Home-Bildschirm**. Die App startet dann wie eine normale App im Vollbild,
mit eigenem Symbol und dunklem Startbildschirm.

Wer die App schon vor Version 5 auf dem Home-Bildschirm hatte, behält dort das alte Symbol und den alten Namen.
Die App selbst ist trotzdem neu. Für das neue Symbol: zuerst unter *Einstellungen › Sicherung speichern*,
dann das alte Symbol löschen, neu über Safari hinzufügen und die Sicherung laden. Ohne Sicherung
gehen beim Löschen des Symbols Spieler und Statistik verloren.

## Bedienung

Unten gibt es drei Bereiche: **Start**, **Statistik** und **Einstellungen**.

**Spieler** legst du einmal an (beim Einrichten auf „Neuer Spieler“ oder in den Einstellungen).
Danach tippst du beim Einrichten nur noch auf die Namen. Die Pfeile ändern die Reihenfolge,
„Mischen“ lost sie aus. „Computer“ fügt einen Computer-Gegner hinzu, die Stärke stellst du darunter ein.

**Spielarten**
- *501 / 301*: Von 501 bzw. 301 auf genau 0. Checkout-Regel pro Spiel.
- *Cricket*: 15 bis 20 und Bull schließen. Auf eigenen geschlossenen Zahlen gibt es Punkte,
  solange ein Gegner sie noch offen hat. Die Tastatur zeigt nur 15 bis 20, alles andere ist ein Fehlwurf (0).
- *Cut-Throat*: Wie Cricket, aber die Punkte bekommen die Gegner. Wenig Punkte gewinnen.
- *Killer*: Jeder bekommt eine Zahl. Wer sein Doppel trifft, wird Killer und kann mit den Doppeln
  der anderen deren Leben nehmen (3 Leben). Wer als Killer sein eigenes Doppel trifft, verliert selbst ein Leben.
- *Shanghai*: 7 Runden, in Runde 1 zählt nur die 1, in Runde 2 nur die 2 usw. Single, Double und
  Triple der Rundenzahl in einer Aufnahme heißt Shanghai und gewinnt sofort.
- *Teams*: Genau 4 Spieler, die ersten zwei gegen die letzten zwei, abwechselnd am Board.
- *Sets*: Bei „Sets zum Sieg“ größer als 1 gewinnt ein Set, wer zuerst die eingestellten Legs holt.

## Ansage und Effekte

Unter **Einstellungen › Ansage und Effekte**:

- **Sprache**: Deutsch oder Englisch im Stil der TV-Caller („One hundred and eighty!“, „Game shot, and the leg!“).
- **Stimme**: „Automatisch“ nimmt die beste installierte Stimme. Schönere Stimmen gibt es kostenlos auf dem iPhone
  unter *Einstellungen › Bedienungshilfen › Gesprochene Inhalte › Stimmen* (zum Beispiel „Anna (Premium)“,
  für Englisch „Daniel“). Danach die App einmal neu öffnen.
- **Tempo und Tonhöhe** mit „Probe hören“.
- **Jeden Dart ansagen** (bei Kamera und Computer), **Restpunkte ansagen**, **Checkout-Weg ansagen**
  („du brauchst 32 – Doppel 16“).
- **Töne** und **Animationen** lassen sich getrennt ausschalten. Ist das iPhone auf lautlos, bleiben die Töne stumm.
  Ist auf dem Gerät „Bewegung reduzieren“ eingestellt, gibt es keine Konfetti und keine bewegten Zahlen.

## TV-Ansicht

Im Spiel schaltet das Bildschirm-Symbol oben die TV-Ansicht ein: alle Spieler groß untereinander,
darunter die aktuelle Aufnahme mit Checkout-Weg. Gedacht für den Fernseher oder zum Ablesen vom Abwurf.

- Auf den Fernseher: Kontrollzentrum › Bildschirmsynchronisierung › Apple TV oder AirPlay-Fernseher wählen.
  Ohne AirPlay geht es mit einem Adapter (USB-C bzw. Lightning auf HDMI).
- Am besten das Handy quer halten, dann nutzt das Bild die Breite des Fernsehers.
- Mit Kamera-Erkennung lässt sich die Tastatur über das Tastatur-Symbol ausblenden.
  Hat die Kamera einen Dart verpasst, auf das leere Feld tippen und den Dart eingeben.
- Die Einstellung bleibt gespeichert, bis man sie wieder ausschaltet.

## Offline

Beim ersten Öffnen legt die App alle Dateien auf dem Handy ab (Service Worker). Danach startet sie auch
im Keller ohne Netz. Gibt es eine neue Version, erscheint „Neue Version verfügbar“; ein Tipp auf
„Neu laden“ holt sie, laufende Spiele und alle Daten bleiben erhalten.

Für Entwickler: Bei jeder neuen Version in `sw.js` die `VERSION` erhöhen und überall `?v=…` anpassen
(in `index.html` und in allen `import`-Zeilen) sowie `APP_VERSION` in `core.js`.

## Turnier

1. **Turnier** wählen, Format, Spielart und Länge einstellen, Teilnehmer hinzufügen (auch Computer).
2. **Paarungen auslosen** an: zufällige Auslosung. Aus: Die Reihenfolge der Liste ist die Setzliste.
3. **Turnier starten**. Oben steht immer das nächste Spiel. Ein Spiel antippen startet es.
   Spiele Computer gegen Computer werden sofort simuliert.
4. Nach dem Spiel geht es mit **Zum Turnier** zurück.

- *K.-o.*: Wer verliert, ist raus. Bei ungerader Zahl gibt es Freilose.
- *Gruppen + K.-o.*: Ab 6 Teilnehmern. 2 Gruppen (ab 11 Teilnehmern 4), jeder gegen jeden.
  Die ersten zwei jeder Gruppe kommen über Kreuz in die K.-o.-Runde (Gruppe A Erster gegen Gruppe B Zweiter).
- *Liga*: Jeder spielt einmal gegen jeden, die Tabelle entscheidet.
- Tabelle: Siege, dann Leg-Differenz, dann gewonnene Legs, dann der direkte Vergleich.

## Statistik und Sicherung

Jedes beendete Spiel wird gespeichert (bis zu 1000 Spiele). Unter **Statistik** wählst du oben
den Spieler. Die Grafik zeigt den Average der letzten 20 Spiele 501/301; antippen zeigt Datum und Wert.

Alles bleibt nur auf dem Handy. Unter **Einstellungen › Sicherung speichern** entsteht eine Datei
(zum Beispiel in „Dateien“ oder per AirDrop). Mit **Sicherung laden** holst du sie zurück, auch auf ein neues Handy.

## Kamera einrichten

Kamera-Symbol oben rechts tippen, Kamerazugriff erlauben. Der Assistent führt in vier Schritten:

1. **Handy montieren** (Stativ oder Halterung), schräg seitlich, unter oder über dem Board,
   etwa 40–70 cm entfernt. Das ganze Board muss im Bild sein. Bildschirmdrehung sperren.
2. **Vier Punkte setzen**: auf den äußeren Rand des Doppelrings, jeweils in der Mitte von 20, 6, 3 und 11.
   Eine Lupe hilft beim genauen Setzen. Das eingeblendete Gitter muss danach auf den Drähten liegen.
3. **Spitze kalibrieren**: Board leer machen, „Spitze kalibrieren“ tippen und einen Dart von Hand
   genau ins Bullseye stecken. Die App misst daraus, wie lang die Spitze deiner Darts sichtbar ist.
4. **Testen**: ein paar Darts werfen und prüfen, ob die Felder stimmen. Hier wird nichts gezählt.

Unter **Feineinstellungen** gibt es Empfindlichkeit, Spitzenlänge, Schatten und das Zurücksetzen.

Während des Spiels:
- Nach jedem Dart erscheint der Wert automatisch (grüner Punkt = von der Kamera erkannt).
- Läuft jemand am Board vorbei oder wackelt das Handy beim Antippen, geht die Aufnahme einfach weiter.
  Weitergeschaltet wird erst, wenn wirklich Darts gezogen wurden.
- Fällt ein Dart heraus, meldet die App das. Dann den Dart oben antippen und 0 eingeben.
- Steckt ein Dart fast ganz hinter einem anderen, kann die Kamera ihn übersehen. Dann einfach eintippen.
- Nach drei Darts die Darts ziehen. Sobald die Hand weg ist, ist der nächste Spieler dran.
- Falsch erkannt? Den Dart antippen und den richtigen Wert eintippen. Nicht erkannt (abgeprallt,
  neben dem Board)? Beim Ziehen zählen fehlende Darts automatisch als 0, oder per Tastatur eingeben.

Tipps für eine gute Erkennung:
- Gleichmäßiges Licht von vorn, zum Beispiel ein LED-Ring ums Board. Harte Schatten stören.
- Je größer das Board im Bild, desto genauer. Am besten schräg von der Seite oder von unten.
- Erkennt die App Darts doppelt oder „sieht“ Bewegungen, die keine sind: Empfindlichkeit senken.
  Verpasst sie Darts: Empfindlichkeit erhöhen.

## Wie die Erkennung funktioniert

Die App lernt ein Bild des Boards und vergleicht danach jedes Kamerabild damit. Sobald nach einer
Bewegung wieder Ruhe herrscht, wird die Veränderung ausgewertet:

- Kleine Veränderung = neuer Dart. Aus den vier Kalibrierpunkten berechnet die App eine Entzerrung
  (Homographie) vom Kamerabild auf das Board und schätzt daraus auch, wo die Kamera steht.
  Ein Dart ragt im entzerrten Bild immer von seiner Spitze weg von der Kamera. So findet die App
  das richtige Ende, trennt Schatten ab und rechnet von der Vorderkante des Barrels mit der
  kalibrierten Spitzenlänge auf den Einstichpunkt zurück.
- Große Veränderung (Hand, Person) = Darts werden gezogen, die Aufnahme ist beendet.

Alles läuft lokal auf dem iPhone; es werden keine Bilder hochgeladen.

Mit einer einzelnen Kamera liegt die Genauigkeit im Test bei etwa 3 mm (Median). Darts direkt an einem
Draht können deshalb gelegentlich im Nachbarfeld landen. Ein kurzer Blick auf die Anzeige und
notfalls ein Tipp zum Korrigieren gehören dazu.

## Dateien

- `index.html`, `style.css`: Oberfläche
- `app.js`: Start der App, Navigation, Startmenü, Spiel einrichten
- `core.js`: gemeinsamer Zustand, Speichern, Dialoge, Symbole, Sprachausgabe und Stimmenwahl
- `caller.js`: Ansagetexte auf Deutsch und Englisch
- `fx.js`: Töne (Web Audio) und Effekte (Schriftzüge, Konfetti)
- `sw.js`: Offline-Modus (Service Worker)
- `play.js`: Spielbildschirm, Tastatur, Computer-Züge, Ergebnis
- `tourui.js`: Turnier-Ansicht (Turnierbaum, Gruppen, Tabelle)
- `statsui.js`: Statistik-Ansicht und Einstellungen
- `cam.js`: Kamera und Einrichtungs-Assistent
- `game.js`: Spielregeln aller Spielarten, Checkout-Vorschläge
- `bot.js`: Computer-Gegner
- `tour.js`: Turnierlogik (K.-o., Gruppen, Liga)
- `stats.js`: Spielerprofile, Auswertung, Sicherung
- `vision.js`: Kamera-Erkennung
- `board.js`: Board-Geometrie, Wertung, Board-Grafik
- `logo.js`: Logo (SVG)
- `icon-180.png`, `icon-512.png`: App-Symbol; `splash-*.png`: Startbildschirme für die iPhone-Größen
- `barlow-*.woff2`: Schrift Barlow, liegt bei der App, damit nichts von fremden Servern geladen wird
  (Copyright The Barlow Project Authors, SIL Open Font License 1.1, github.com/jpt/barlow)
