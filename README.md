# TrueCarry

Performance-Training, Bag-Gapping und digitaler Caddie für Golfer. Installierbare, offline-fähige Web-App (PWA) für Smartphone, Tablet und Desktop – ohne Build-Schritt und ohne Abhängigkeiten.

**Live:** <https://kaddl1988.github.io/TrueCarry> (sobald GitHub Pages aktiviert ist)

## Auf dem Handy nutzen

Die Live-Adresse im Handy-Browser öffnen und **„Zum Home-Bildschirm“** wählen (iPhone: Teilen-Menü, Android: Browser-Menü). Danach läuft die App wie eine normale App, auch ohne Netz auf der Range.

> Über die lokale IP im WLAN (`http://192.168…`) funktionieren Installation und Offline-Modus nicht – Browser erlauben das nur über HTTPS.

## Lokal entwickeln

```powershell
npm start
```

Dann <http://localhost:5173> öffnen. Tests:

```powershell
npm test
```

Bei jedem Push laufen die Tests auf GitHub. Auf `main` wird die App danach automatisch auf GitHub Pages veröffentlicht (`.github/workflows/deploy.yml`).

## Funktionen

| Bereich | Funktionen |
|---|---|
| **Home** | Form-Quote und Leistungs-Index der letzten 7 Tage, Tages-Drill aus dem Schwächen-Radar, „Drill fortsetzen“, Backup-Erinnerung |
| **Shot-Tracer** | Kamera-Aufnahme mit Auslösung per Treffgeräusch, Video-Import, Demo-Schlag. Auto-Tracking des Balls (experimentell) und TV-Tracer-Linie mit verschiebbarem Apex/Landepunkt. Erkennt Gerade, Draw, Fade, Push, Pull, Hook, Slice; Zielkorridor-Check. Clip-Archiv (IndexedDB), Flugkurven je Schläger, Export als Video mit eingebrannter Linie |
| **Training** | 6 Kern-Drills, Tour-Routine (60 Min, automatischer Übergang), eigene Drills, 1-Tap-Logging per Zielgrafik, Steuerkreuz oder Tastatur, Auswertung mit Treffbild. Ein laufender Drill übersteht Neuladen und App-Wechsel. |
| **Mein Bag** | 14 Schläger, Gapping-Balken und -Kurve, Lücken-Check mit distanzabhängiger Toleranz, Wedge-Matrix, CSV-Import von Launch-Monitoren, Carry-Verlauf je Schläger |
| **Caddie** | Plays-Like aus Wind, Höhe, Platzhöhe und Temperatur; Wind-Faktor je Schläger; Wetter per Standort (Open-Meteo); Zielkorrektur bei Seitenwind |
| **Platz-GPS** | Plätze in der Nähe per GPS suchen (10/25/50 km, mit Ort, Webseite, Route), Distanz zum Grün vorne/Mitte/hinten, Hindernisse (bis hin / darüber), Lochskizze mit Antippen für Layup-Distanzen, Loch automatisch per GPS, Schlaglänge messen, Schlägerempfehlung direkt aus der Distanz. Platzdaten aus OpenStreetMap, einmal geladen offline nutzbar |
| **Trainer-Bericht** | Druckbare Seite bzw. PDF mit Bag, Lücken, Wedge-Matrix, Leistungs-Index und Einheiten |
| **Einstellungen** | Meter/Yards, Licht-Modus, Backup herunterladen/einspielen, dauerhafter Speicher, Zurücksetzen |

### Tastatur im Drill

`Leertaste` Treffer · `←` `→` links/rechts · `↑` lang · `↓` kurz · `⌫` rückgängig

## Daten & Datenschutz

- Alle Daten liegen nur im Browser des Geräts (localStorage). **Regelmäßig ein Backup herunterladen** (Einstellungen). Als installierte App bittet TrueCarry den Browser, die Daten dauerhaft zu behalten.
- Keine externen Schriften oder Tracker. Systemschriften statt Google Fonts.
- Externe Anfragen nur auf Knopfdruck: die Wetterabfrage (Standort auf ~1 km gerundet an [Open-Meteo](https://open-meteo.com)) sowie die Platzsuche und das Laden der Platzdaten (Standort auf ~1 km bzw. ~100 m gerundet an den OpenStreetMap-Dienst Overpass).
- Shot-Tracer-Videos bleiben auf dem Gerät (IndexedDB) und sind **nicht** im JSON-Backup enthalten – wichtige Clips exportieren.
- Platzdaten © [OpenStreetMap-Mitwirkende](https://www.openstreetmap.org/copyright), ODbL.

## Rechenmodelle

**Caddie:** Gegenwind +0,65 % je km/h, Rückenwind −0,35 % je km/h, multipliziert mit dem Wind-Faktor des Schlägers (0,8 + Loft/60 × 0,5; Teilschwünge × 0,85) · 1 m Höhenunterschied ≈ 1 m · −0,65 % je 100 m Platzhöhe über der Messhöhe · +0,12 % je °C unter 20 °C · Seitenwind-Drift ≈ 0,35 m je km/h und 100 m.

**Lücken-Check:** erlaubte Lücke = 9 % der Carry, mindestens 13 m; kritisch ab 135 % davon. Überlappung unter 3 % (mindestens 4 m).

**Leistungs-Index:** Trefferquote ÷ Richtwert des Drills × 100. Der Richtwert ist die erwartete Quote eines Spielers um Hcp 15 (z. B. Putting-Gates 70 %, Iron-Dispersion 35 %). 100 = im Soll.

## Struktur

```
index.html, css/styles.css, manifest.webmanifest, sw.js, server.js
js/app.js        Shell, Router, Licht-Modi
js/store.js      Lokaler Zustand, Backup-Export/-Import
js/units.js      Meter/Yards
js/settings.js   Einstellungen
js/data.js       Standard-Bag, Drill-Bibliothek, Routinen
js/drills.js     Eingebaute + eigene Drills
js/calc.js       Gapping, Plays-Like, Schlägerempfehlung
js/csv.js        Launch-Monitor-Import
js/analytics.js  Form-Quote, Leistungs-Index, Schwächen-Radar
js/target.js     Zielgrafiken + Treffer-Klassifikation
js/geo.js        GPS-Rechnung, OSM-Platzdaten (Overpass)
js/tracer/       Tracer-Geometrie & Kurven-Erkennung, Video/Tracking/Export, Clip-Archiv
js/views/*.js    Home, Shot-Tracer, Training, Bag, Caddie, Platz-GPS, Trainer-Bericht
tests/*.test.js  Unit-Tests (node --test)
```

## Grenzen des Shot-Tracers

Der Tracer läuft komplett im Browser. Das Auto-Tracking vergleicht aufeinanderfolgende Bilder und findet den Ball zuverlässig vor dunklem Hintergrund (Bäume, Abendhimmel, Halle). Vor hellem Himmel oder bei 30 fps verliert es den Ball oft nach dem Abflug – dann übernimmt TrueCarry die Startrichtung, und Apex/Landepunkt werden per Finger gesetzt. Für echtes Live-Tracking mit 120–240 fps braucht es eine native App (z. B. per Capacitor).

## Nächste Phasen

- **Phase 3:** Smartwatch-Companion (1-Blick-Caddie, 1-Tap-Logging, Kamera-Fernauslöser)
- Native Hülle für Hochgeschwindigkeits-Tracking, Sync zwischen Geräten, OCR-Scan von Launch-Monitor-Screens, Pro-Abo
