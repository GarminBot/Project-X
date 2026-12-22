# Vorlage: neue Startseite im Monster-Stil

Stand 22.12.2026. Fertig ist nur dieser Entwurf (Bilder und statisches HTML). An der Testwebsite selbst ist noch nichts gebaut, sniixx.com ist unverändert. Higgsfield: 0 von 200 Credits verbraucht.

## Was hier liegt

- `Monster-Startseite-Laptop.png`, `Monster-Startseite-Handy.png`: so soll es aussehen.
- `monster-erweitert.html`: der Entwurf als Seite, im Browser zu öffnen. Die Bilder kommen aus `site/public/`, der Ordner muss also im Projekt liegen bleiben.
- `monster.html`: die erste Fassung, aus der `bau.cjs` den Entwurf zusammensetzt.
- `bau.cjs`, `render.cjs`, `handytafel.cjs`: Entwurf neu bauen und als Bild speichern.

## Auftrag für Claude

Baue eine Testwebsite für Sniixx im Stil von Monster, die sniixx.com später ersetzen kann.

**Vorlage:** dieser Ordner. Diese eine Vorlage ausbauen, keine Varianten.

**Stil:** schwarz-weiss mit wenig Signalrot, rebellisch, futuristisch, professionell, originell. Zielgruppe 18 bis 30. Claim: «Run like a rebel. Train like a scientist.» Laufen zuerst. Keine Logos, Bilder oder Texte von Monster übernehmen. monsterenergy.com nicht per Skript abrufen, die Seite sperrt das.

**Fynn und Erich nie auf der Startseite:** kein Name, kein Foto, kein Team-Abschnitt.

**Bilder und Videos** mit Higgsfield, am 22.12.2026 höchstens 200 Credits. Zuerst Guthaben und Preise prüfen. Nur erfundene Erwachsene, keine fremden Logos.

**Technik:** `site/` ist ein statischer Export ohne React im Browser (kein `"use client"`, geprüft von `scripts/ohne-js.mjs` und `tests/export.test.mjs`). Animationen über CSS und `public/bewegung.js`, `prefers-reduced-motion` beachten. Bestehende Adressen, Inhalte, Preise, SEO-Daten und rechtliche Links behalten.

**Zweig:** auf einem eigenen Zweig bauen und nicht nach `main` mergen, denn `main` geht direkt live. Austauschen erst, wenn Fynn es sagt. Dieser Ordner gehört nicht nach `main`.
