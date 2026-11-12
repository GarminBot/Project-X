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

## Search Console und Bing (im Browser-Bereich der Claude-App)

Beide brauchen die Anmeldung des Inhabers im Browser-Bereich. Seit dem 12.11.2026 ist er dort bei Google angemeldet; Bing läuft über dasselbe Google-Konto. Lesen ist frei. Alles, was im Konto etwas ändert (Indexierung beantragen, Sitemap einreichen oder entfernen), geht nur mit seinem Ja.

**Search Console**, Property `sc-domain:sniixx.com`. Die Tabellen stehen als `tr` im Dokument und lassen sich im Seitenkontext auslesen.

| Was | Adresse (hinter `https://search.google.com/search-console`) |
|---|---|
| Suchanfragen, drei Monate | `/performance/search-analytics?resource_id=sc-domain%3Asniixx.com&num_of_months=3&breakdown=query&metrics=CLICKS%2CIMPRESSIONS%2CCTR%2CPOSITION` |
| Seiten, Länder | dieselbe Adresse mit `breakdown=page` bzw. `breakdown=country` |
| Index-Bericht | `/index?resource_id=sc-domain%3Asniixx.com` |
| Indexierte Seiten | `/index/drilldown?resource_id=sc-domain%3Asniixx.com&pages=ALL_URLS` |
| Sitemaps | `/sitemaps?resource_id=sc-domain%3Asniixx.com` |

Indexierung beantragen, so lief es am 12.11.:

1. Fenster auf 1400 px Breite stellen und neu laden. Schmaler liegt das Feld «Jede URL unter sniixx.com prüfen» hinter dem Knopf «Suche».
2. Die Adresse in dieses Feld tippen und Enter. Eine `inspect`-Adresse mit der rohen URL gibt 404.
3. Rund 18 Sekunden warten, bis das Ergebnis steht, dann den Knopf «Indexierung beantragen» neu suchen (er wechselt je Prüfung).
4. Klicken und rund 50 Sekunden warten, bis der Dialog «Indexierung wurde beantragt» steht. Erst dann schliessen: Escape während «Es wird getestet» bricht den Antrag ab.

Elf Anträge gingen an einem Tag durch, der zwölfte meldete «Kontingent überschritten».

**Bing Webmaster Tools**, <https://www.bing.com/webmasters/home?siteUrl=https://sniixx.com/>. Die Oberfläche liest aus eigenen Adressen, die im angemeldeten Seitenkontext auch direkt antworten. Sie sind nicht dokumentiert und können sich ändern. Den Index-Stand aller Seiten der Sitemap liefert:

```js
const seite = encodeURIComponent("https://sniixx.com/");
const adressen = ["https://sniixx.com/", "https://sniixx.com/preise"]; // aus sitemap.xml
const aus = [];
for (const u of adressen) {
  const r = await fetch(`/webmasters/api/urlinspector/inspecturl?siteUrl=${seite}&urlToInspect=${encodeURIComponent(u)}&mode=Bingdex`, { credentials: "include" });
  const i = (await r.json()).IndexInfoResponse?.IndexInfo ?? {};
  aus.push({ u, status: i.BWTIndexStatus, gecrawlt: i.CrawledDate });
  await new Promise((f) => setTimeout(f, 700));
}
JSON.stringify(aus);
```

`BWTIndexStatus` ist `Indexed`, `DiscoveredButNotSelected` (bekannt, nicht abgeholt) oder `NotDiscovered`. Die bekannten Sitemaps stehen unter `/webmasters/api/sitemaps/list?siteurl=<seite>&pageSize=25&sortBy=UrlCount&sortingOrder=Desc&pageNum=1`.

Die Bing-Suche selbst (`site:sniixx.com`) lieferte im Browser-Bereich Zufallstreffer fremder Seiten und taugt nicht als Messung. Verbindlich ist die URL-Prüfung.

## Was es hier nicht gibt

- **PageSpeed Insights:** <https://pagespeed.web.dev> im Browser. Die Schnittstelle ohne Schlüssel hat ein Tageskontingent für alle anonymen Nutzer zusammen und war am 12.11. erschöpft.
- **Rich-Results-Test:** <https://search.google.com/test/rich-results> im Browser, mit Adresse oder mit eingefügtem Code. Geht ohne Anmeldung.
- **Keyword Planner:** steckt in Google Ads. Das Google-Konto des Inhabers hat kein Ads-Konto (nachgesehen am 12.11.2026); anlegen kann nur er.
- **Google Trends:** <https://trends.google.com/trends/explore?geo=CH> im Browser.
