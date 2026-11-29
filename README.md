# TrueCarry – Phase 1 (MVP)

Performance-Training, Bag-Gapping und digitaler Caddie für Golfer. Installierbare, offline-fähige Web-App (PWA) für Smartphone, Tablet und Desktop – ohne Build-Schritt und ohne Abhängigkeiten.

## Starten

```powershell
npm start
```

Dann <http://localhost:5173> öffnen. Auf dem Handy: im selben WLAN die IP des Rechners aufrufen und „Zum Home-Bildschirm“ wählen.

## Was drin ist

| Bereich | Funktionen |
|---|---|
| **Home** (Clubhouse) | Form-Quote der letzten 7 Tage, Tages-Drill aus dem Schwächen-Radar, Bag-Status, letzte Einheiten, Schnellstart |
| **Shot-Tracer** | Vorschau auf Phase 2: TV-Tracer-Linie mit Apex und Landepunkt für 7 Flugkurven, Kamera-Ausrichtungshilfe (ohne Aufzeichnung) |
| **Training** | 6 Kern-Drills (Wedge-Kalibrierung, Fairway-Finder, Iron-Dispersion, Putting-Gates, Lag-Putting, Druck-Finisher), Filter nach Zeitbudget und Bereich, 1-Tap-Logging auf der Zielgrafik oder per Steuerkreuz, Auswertung mit Treffbild und Fehlschlag-Tendenz |
| **Mein Bag** | Bis zu 14 Schläger, Gapping-Balken und -Kurve, automatischer Lücken-Check, editierbare Wedge-Matrix (9 Uhr / 10:30 / Voll), CSV-Import von Launch-Monitoren (Spalten, m/yd, km/h/mph und Trennzeichen werden automatisch erkannt) |
| **Caddie** | Plays-Like-Distanz aus Wind (8 Richtungen), Höhenunterschied, Platzhöhe und Temperatur → Schläger und Schwunglänge aus dem eigenen Bag, Zielkorrektur bei Seitenwind |

Zwei Licht-Modi: **Daylight Fairway** und **Indoor Simulator** (folgt der Systemeinstellung, umschaltbar).

## Struktur

```
index.html, css/styles.css, manifest.webmanifest, sw.js (Offline-Cache), server.js (Dev-Server)
js/app.js        Shell, Router, Licht-Modi
js/store.js      Lokaler Zustand (localStorage)
js/data.js       Standard-Bag, Drill-Bibliothek
js/calc.js       Gapping, Plays-Like, Schlägerempfehlung
js/csv.js        Launch-Monitor-Import
js/analytics.js  Form-Quote, Schwächen-Radar
js/target.js     Zielgrafiken + Treffer-Klassifikation
js/views/*.js    Die fünf Hauptbereiche
```

## Caddie-Faustregeln

Gegenwind +0,65 % je km/h · Rückenwind −0,35 % je km/h · 1 m Höhenunterschied ≈ 1 m · −0,65 % je 100 m Platzhöhe über der Messhöhe der Bag-Daten · +0,12 % je °C unter 20 °C · Seitenwind-Drift ≈ 0,35 m je km/h und 100 m.

## Nächste Phasen

- **Phase 2:** Kamera-Shot-Tracker (On-Device CV), Replay, Clip-Archiv
- **Phase 3:** Smartwatch-Companion (1-Blick-Caddie, 1-Tap-Logging, Kamera-Fernauslöser)
- Sync zwischen Geräten, OCR-Scan von Launch-Monitor-Screens, Pro-Abo
