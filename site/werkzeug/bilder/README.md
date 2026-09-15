# Bilder der Website neu schiessen

Die Screenshots unter `site/public/bilder` stammen aus einem Demo-Konto mit
erfundenen Daten („Mara Wensch", `mwensch@test.local`), fotografiert in beiden
Themen. Sie sind nicht von Hand bearbeitet — wer sie erneuern will (die App
sieht anders aus, ein Bild fehlt), lässt die Serie laufen. Rund zehn Minuten.

## Voraussetzungen

1. Lokale Datenbank der App (`web/.env.local`, `DATABASE_URL` auf localhost)
   mit angewendeten Migrationen. Die Werkzeuge weigern sich gegen jede andere.
2. Das Demo-Konto existiert (`users`/`athlete_profiles` mit der id aus
   `pfade.mjs`; `web/.env.local` trägt `TEST_USER_ID` mit derselben id).
3. Die App läuft auf Port 3011 mit dem Sichtprüfungs-Bypass (der die
   Anmeldung für `TEST_USER_ID` überspringt): `.local/sichtpruefung/an.mjs`
   im Repo-Wurzelverzeichnis einbauen, `cd web && npm run dev -- -p 3011`,
   danach mit `aus.mjs` wieder entfernen. Der Bypass darf nie in einen
   Commit (der pre-commit-Hook weist ihn ab).
4. Einmalig in diesem Ordner: `npm install` (Playwright samt Chromium).

## Ablauf

```bash
cd site/werkzeug/bilder
node seed-demo.mjs               # Demo-Konto neu säen (wiederholbar, löscht und schreibt)
cd ../../../web && node --import ./tests/register.mjs ../site/werkzeug/bilder/tageskey.mjs && cd ../site/werkzeug/bilder
                                 # Tagesziel mit gültigem Fingerabdruck, sonst „Tagesziel fehlt"
node serie.mjs                   # Auftragslisten erzeugen (serie.json, einrichten.json)
node demo-db.mjs einrichten-an && node shot.mjs einrichten.json; node demo-db.mjs einrichten-aus
node demo-db.mjs kalender        # Fehlspur des Demo-Kalenders löschen (Adresse ist erfunden)
node shot.mjs serie.json         # alle Ausschnitte, hell und dunkel, direkt als WebP
node bilder-manifest.mjs         # lib/bilder.ts aus den Dateien erzeugen
node og.mjs                      # Vorschaukarte og.png und die Icons
cd ../.. && npm test && npm run build
node werkzeug/bilder/statik.mjs & node werkzeug/bilder/pruefe.mjs   # Export prüfen: rollt nichts, kein Bild kaputt, keine Überschneidung
```

`seed-demo.mjs` trägt das Datum HEUTE fest ein (die Bildserie zeigt „heute" —
Uhrzeit ist die des Rechners). Vor einem neuen Lauf das Datum anpassen.

## Was die Bilder sein müssen

- Jede Fläche in beiden Themen, gleiche Masse (`tests/bilder.test.mjs`).
- Nichts auf Vorrat: jede Datei wird von einer Seite gebraucht.
- Die hellen Bilder aller Seiten zusammen unter 1.5 MB.
- Kein echtes Konto: keine Namen, keine echten Werte. Alles aus der Saat.
- Ein Ausschnitt trägt Innenabstand (`pad`) und beginnt an einem Anker
  (`selector` mit `hoch: "section"` oder `bereich: { von, bis }`), nie an
  festen Pixelkoordinaten — die verschieben sich mit jedem Textwechsel.
