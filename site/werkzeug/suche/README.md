# Nachmessen, wie Google die Website sieht

Drei Node-Skripte ohne Abhängigkeiten. Sie lesen nur (GET), ändern nichts und gehören nicht zur Website: `werkzeug/` wird weder gebaut noch gelintet.

Entstanden am 12.11.2026, als die Frage war, warum sniixx.com bei Google nicht gefunden wird. Die Antwort und was nur der Inhaber tun kann, steht in [ANLEITUNG-SEO.md](../../../ANLEITUNG-SEO.md).

## Die ganze Seite abgehen (statt Screaming Frog)

```bash
node crawl.mjs https://sniixx.com crawl.json
```

```bash
node bericht.mjs crawl.json
```

`crawl.mjs` beginnt bei Startseite und Sitemap, folgt jedem internen Link und prüft jede Datei und jeden externen Link. `bericht.mjs` druckt daraus:

- je Seite Status, Titel und Beschreibung mit Länge, H1, canonical, robots, Wörter, strukturierte Daten;
- Befunde: Seiten ohne 200, doppelte oder fehlende Titel, Seiten ohne Eintrag in der Sitemap, tote Links, Bilder ohne Alt-Text, grosse Dateien, Cache-Kopfzeilen;
- Proben: unbekannte Adresse (muss 404 mit noindex sein), Schreibweisen mit `/` und `.html` am Ende (müssen weiterleiten).

Externe Links auf `doi.org` melden 302: das ist die Weiterleitung zum Verlag, kein Fehler. `claude.ai` und `unsplash.com` weisen Skripte ab (403, 307).

Was dauerhaft gelten soll, steht als Test in `site/tests/` (`export`, `strukturdaten`, `links`). Der Crawl ist für den Blick auf die Live-Seite danach.

## Wonach gesucht wird (statt Answer the Public)

```bash
node vorschlaege.mjs vorschlaege.json "trainingsplan halbmarathon" "garmin trainingsplan"
```

```bash
node vorschlaege.mjs --zeigen vorschlaege.json 40
```

Holt je Begriff die Vorschläge der Google-Suche für die Schweiz (Fragewörter, Präpositionen, Vergleiche, Alphabet), rund 48 Anfragen je Begriff. Answer the Public baut aus derselben Quelle und hat am 12.11.2026 die Abfrage ohne Konto als Bot abgelehnt.

## Was es hier nicht gibt

- **PageSpeed Insights:** <https://pagespeed.web.dev> im Browser. Die Schnittstelle ohne Schlüssel hat ein Tageskontingent für alle anonymen Nutzer zusammen und war am 12.11. erschöpft.
- **Rich-Results-Test:** <https://search.google.com/test/rich-results> im Browser, mit Adresse oder mit eingefügtem Code. Geht ohne Anmeldung.
- **Search Console, Keyword Planner:** brauchen die Google-Anmeldung des Inhabers.
- **Google Trends:** <https://trends.google.com/trends/explore?geo=CH> im Browser.
