# Dart-Zähler

Web-App fürs iPhone, die Steeldart-Punkte per Handykamera erkennt und mitzählt.

- 501 und 301 mit Double Out, Single Out oder Master Out (pro Spiel wählbar)
- Cricket (15–20 und Bull)
- 1 bis 6 Spieler, Legs („First to …“), Checkout-Vorschläge, Durchschnitt, Verlauf
- Kamera-Erkennung: Dart wird nach jedem Wurf erkannt, Darts ziehen wechselt automatisch zum nächsten Spieler
- Tastatur zum Korrigieren (Dart antippen, neuen Wert eingeben) und Rückgängig
- Ansage per Sprachausgabe, Bildschirm bleibt an, Spielstand bleibt nach Neuladen erhalten

## Auf das iPhone bringen

Die Kamera funktioniert in Safari nur, wenn die App über eine **https-Adresse** geöffnet wird.
Der Ordner enthält alles, was dafür nötig ist (`index.html`, `style.css`, `js/`, Icons, Manifest).
Kostenlos geht das zum Beispiel so:

**GitHub Pages**
1. Neues Repository auf github.com anlegen und den Inhalt dieses Ordners hochladen.
2. *Settings › Pages › Deploy from a branch*, Branch `main`, Ordner `/ (root)`, speichern.
3. Nach etwa einer Minute ist die App unter `https://<name>.github.io/<repository>/` erreichbar.

**Netlify Drop**
1. Auf einem Computer `app.netlify.com/drop` öffnen.
2. Diesen Ordner in das Fenster ziehen, die angezeigte Adresse auf dem iPhone öffnen.

Danach in Safari: **Teilen › Zum Home-Bildschirm**. Die App startet dann wie eine normale App im Vollbild.

## Kamera einrichten

1. **Handy fest montieren** (Stativ oder Halterung), schräg seitlich, unter oder über dem Board,
   etwa 40–70 cm entfernt. Das ganze Board muss im Bild sein. Bildschirmdrehung sperren.
2. Kamera-Symbol oben rechts tippen, Kamerazugriff erlauben.
3. **Vier Punkte ziehen**: auf den äußeren Rand des Doppelrings, jeweils in der Mitte von 20, 6, 3 und 11.
   Eine Lupe hilft beim genauen Setzen. Das eingeblendete Gitter muss danach auf den Drähten liegen.
4. **Spitze kalibrieren**: Board leer machen, „Spitze kalibrieren“ tippen und einen Dart von Hand
   genau ins Bullseye stecken. Die App misst daraus, wie lang die Spitze deiner Darts sichtbar ist.
5. Im **Testmodus** ein paar Darts werfen und prüfen, ob die Felder stimmen.

Während des Spiels:
- Nach jedem Dart erscheint der Wert automatisch (grüner Punkt = von der Kamera erkannt).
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
- `js/app.js`: Bedienung, Spielablauf, Kamera-Steuerung
- `js/game.js`: Spielregeln (X01, Cricket), Checkout-Vorschläge
- `js/vision.js`: Kamera-Erkennung
- `js/board.js`: Board-Geometrie, Wertung, Board-Grafik
