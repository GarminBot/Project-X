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

## Der Demo-Tag und die Zeitreise

Die Geschichte der Bilder spielt am **Dienstag, 15.09.2026** (`HEUTE` in
`seed-demo.mjs`): Morgenlauf erledigt, Lauftreff am Abend, Sitzung um 14 Uhr —
Morgennachricht, Chat und Bildbeschreibungen der Website erzählen genau diesen
Tag. Die App nimmt „heute" aber von der Uhr. Damit die Serie an JEDEM Tag
entstehen kann, laufen Saat, Tagesziel, App-Server und Browser mit derselben
verschobenen Uhr (`zeitreise.cjs`, seit dem 25.09.2026 — vorher ging es nur an
einem echten Dienstag). Der Versatz wird einmal gerechnet und allen gegeben:

```bash
export ZEITREISE_MS=$(node -e "console.log(Date.parse('2026-09-15T17:08:00Z') - Date.now())")   # 19:08 in Zürich
export ZR="--require $(pwd)/zeitreise.cjs"   # absoluter Pfad, der App-Server startet in web/
```

Die Datenbank reist nicht mit: Postgres rechnet `now()` mit der echten Uhr.
Die Ansichten der App vergleichen Daten mit Parametern aus JavaScript, und die
Saat schreibt ihre Zeitstempel aus JavaScript (`JETZT()`), nicht mit `now()`.
Wer die Saat erweitert, schreibt Zeitpunkte ebenso — sonst steht im Bild „in
10 Tagen" statt „vor 6 Minuten".

## Ablauf

```bash
cd site/werkzeug/bilder
NODE_OPTIONS="$ZR" node seed-demo.mjs   # Demo-Konto neu säen (wiederholbar, löscht und schreibt) — OHNE laufenden App-Server
cd ../../../web && NODE_OPTIONS="$ZR" node --import ./tests/register.mjs ../site/werkzeug/bilder/tageskey.mjs && cd ../site/werkzeug/bilder
                                 # Tagesziel mit gültigem Fingerabdruck, sonst „Tagesziel fehlt"
node serie.mjs                   # Auftragslisten erzeugen (serie.json, einrichten.json)
# App-Server mit derselben Uhr: in web/  NODE_OPTIONS="$ZR" npm run dev -- -p 3011
#   (vorher `rm -rf web/.next`, wenn dort zuletzt gebaut wurde — sonst 404 auf Unterseiten)
node demo-db.mjs einrichten-an && node shot.mjs einrichten.json; node demo-db.mjs einrichten-aus
NODE_OPTIONS="$ZR" node demo-db.mjs kalender   # Fehlspur des Demo-Kalenders löschen (Adresse ist erfunden)
node shot.mjs serie.json         # alle Ausschnitte, hell und dunkel, direkt als WebP (setzt die Browseruhr aus ZEITREISE_MS)
node bilder-manifest.mjs         # lib/bilder.ts aus den Dateien erzeugen
node og.mjs                      # Vorschaukarte og.png und die Icons
cd ../.. && npm test && npm run build
node werkzeug/bilder/statik.mjs & node werkzeug/bilder/pruefe.mjs   # Export prüfen: rollt nichts, kein Bild kaputt, keine Überschneidung
```

Ohne `ZEITREISE_MS` laufen alle Schritte mit der echten Uhr — dann muss
`HEUTE` in `seed-demo.mjs` das heutige Datum sein, und die Texte der Website
stimmen nur an einem Dienstag.

## Was die Bilder sein müssen

- Jede Fläche in beiden Themen, gleiche Masse (`tests/bilder.test.mjs`).
- Nichts auf Vorrat: jede Datei wird von einer Seite gebraucht.
- Die hellen Bilder aller Seiten zusammen unter 1.5 MB.
- Kein echtes Konto: keine Namen, keine echten Werte. Alles aus der Saat.
- Ein Ausschnitt trägt Innenabstand (`pad`) und beginnt an einem Anker
  (`selector` mit `hoch: "section"` oder `bereich: { von, bis }`), nie an
  festen Pixelkoordinaten — die verschieben sich mit jedem Textwechsel.
