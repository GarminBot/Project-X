# Sniixx — die Website

Die Marketing-Website vor der App. Ein eigenes, **statisch exportiertes** Next.js-Projekt: kein Server, keine Datenbank, kein Cookie. Die App liegt unter `web/`, dieses Projekt unter `site/`. Der Plan mit allen Entscheidungen steht in [AUFTRAG-MARKETING-SEITE.md](../AUFTRAG-MARKETING-SEITE.md).

## Lokal

```bash
cd site
npm install
npm run dev        # http://localhost:3078
npm test           # Wächter: Zusagen, Zahlen aus dem Code, Design-Regeln, Fotos, Bewegung, Links, Export
npm run typecheck
npm run build      # schreibt out/
```

Die Texte liegen als Markdown unter `content/` (ein Abschnitt je Datei, editierbar direkt auf GitHub). Die drei Rechtstexte werden aus `../web/content/` **gelesen**, nicht kopiert — Website und App zeigen dieselbe Datei.

**Zahlen werden nicht getippt.** Preise, Probezeit, Bonus-Tage, die Anzahl Regeln und die Sportarten stehen in den Texten als Platzhalter (`{{preis_monat}}`, `{{probezeit_tage}}`, `{{regeln}}`, `{{sportarten}}` …) und kommen beim Bauen aus dem Code der App (`lib/zahlen.ts` liest `../web/lib/abo.ts`, `probezeit.ts`, `empfehlungen.ts`, `sportProfil.ts` und die Referenzdokumente). Ein unbekannter Platzhalter bricht den Build, ein getippter Preis lässt `npm test` fallen. Die Liste der Platzhalter steht in `lib/zahlen.ts` (`PLATZHALTER`); dazu `{{app_url}}` für Links in die App.

**Bilder kommen aus dem Demo-Konto.** Jeder Screenshot unter `public/bilder/` liegt hell und dunkel vor (`<name>-hell.webp`, `<name>-dunkel.webp`); `lib/bilder.ts` ist das erzeugte Manifest mit den Massen, `components/Bild.tsx` zeigt seit dem Monster-Stil (22.12.2026) die dunkle Fassung. Grafiken sind HTML (`components/grafik/`), die Morgennachricht eine nachgestellte Messenger-Ansicht (`components/Telegram.tsx`, Texte in `lib/nachrichten.ts`). Neu schiessen: `werkzeug/bilder/README.md`. `npm test` hält Manifest und Dateien zusammen, prüft das Budget (alle hellen Bilder unter 1.5 MB) und dass keine Datei ungenutzt liegt.

**Fotos kommen von Unsplash** (seit dem 21.09.2026, Abschnitt 9 des Auftragsdokuments). Jedes Foto unter `public/fotos/` liegt in zwei bis drei Breiten als AVIF und WebP vor; `lib/fotos.ts` ist das erzeugte Manifest (Masse, Bildfokus, Bildtext, Fotograf), `components/Foto.tsx` setzt es als `<picture>`. Die Liste der Motive steht in `werkzeug/fotos/fotos.json`, das Werkzeug `werkzeug/fotos/verarbeite.cjs` laedt, schneidet und erzeugt Manifest und `public/fotos/QUELLEN.md`. **Ein eigenes Foto ersetzt ein Stockfoto unter demselben Namen** — Original in den Roh-Ordner, Eintrag anpassen, Werkzeug laufen lassen; die Seiten kennen nur den Namen. `npm test` hält Manifest und Dateien zusammen, prüft das Budget (grösste AVIF-Fassungen der Startseite zusammen unter 1.4 MB, Hero unter 300 KB) und dass jeder Urheber genannt ist.

**KI-Bilder** (seit dem 22.12.2026) liegen unter `public/ki/`: die zwei Bildpaare für den Schnitt (Hero und Schluss, je dunkel und hell in derselben Haltung), die Bilder des Tages samt einem kurzen Clip und die Uhr am Handgelenk, erzeugt mit Higgsfield. Die Liste steht in `werkzeug/ki/ki.json` (mit der Kennung des Auftrags), `werkzeug/ki/verarbeite.cjs` schreibt die Breiten und das Manifest `lib/kiBilder.ts`, `components/KiBild.tsx` setzt sie. Nur erfundene Erwachsene, keine fremden Logos; /ueber sagt, dass es die Menschen nicht gibt.

**Export ansehen:** `node werkzeug/bilder/statik.mjs` zeigt `out/` auf http://localhost:3079, mit 404-Seite und Videos wie auf Vercel.

**Die Menschen hinter Sniixx** (content/team.md) zeigen ihre eigenen Fotos (seit 18.10.2026): Originale unter `werkzeug/team/roh/`, Ausschnitte in `werkzeug/team/team.json`, `node werkzeug/team/verarbeite.cjs` schreibt `public/team/<name>-<quadrat|gross>-<breite>.(avif|webp)` und das Manifest `lib/teamFotos.ts`. Rund im Impressum, gross auf /ueber, nie auf der Startseite. `tests/team.test.mjs` hält Manifest und Dateien zusammen und prüft, dass kein Bild Metadaten (Aufnahmeort) trägt.

**Bewegung kommt aus CSS und einem Skript.** `public/bewegung.js` (unter 7 KB, ohne Framework) blendet `.hebe`-Elemente beim Erreichen ein, zählt Zahlen hoch und startet den Film; ohne Skript ist alles von Anfang an sichtbar. Parallaxe, die gezogene Linie und der Seitenwechsel sind reines CSS (`app/globals.css`). `scripts/ohne-js.mjs` nimmt dem Export weiterhin die gesamte Hydrierung von Next und lässt genau dieses eine Skript stehen. Im Entwicklungsserver setzt Fast Refresh die vergebenen Klassen nach einer Änderung zurück — dann neu laden; im Export gibt es das nicht.

**Was `/bewegung.js` tut** (im Skript stehen nur die Nummern, damit die Erklärung nicht an jeden Besucher geht):

1. `html.bewegt`: erst dann versteckt `globals.css` die `.hebe`-Elemente.
2. Zeigt `.hebe`-Elemente, wenn sie ins Bild kommen (IntersectionObserver); was beim Start schon im Bild steht, sofort.
3. Zählt `data-zaehler` hoch (nicht bei `prefers-reduced-motion`).
4. Hängt Kampagnen-Parameter, Flyer-Code (`einladung`) und den Host der verweisenden Seite an die Knöpfe in die App, für den Tab in sessionStorage. Liste wie `web/lib/marketing/herkunft.ts`.
5. Der Hinweis (`components/Hinweis.tsx`): dauerhaft gespeichert wird nur localStorage `sx_hinweis`. Nach «Nicht merken» geschieht nichts aus 4 und 8, auch bei späteren Besuchen.
6. Film (`components/Film.tsx`): Klick aufs Titelbild startet, Drehen wechselt das Format.
7. Gültiger Aktionscode in der Adresse (`einladung`, auf Folgeseiten `aktion`): das Band (`components/Aktionsband.tsx`), die Tage auf Knöpfen und `[data-angebot]`, als `aktion` an Links der Website, als `einladung` an die App, falls dort noch nicht. Nichts gespeichert; nach «Nicht merken» keine Links.
8. Besuche zählen (Vercel Web Analytics, ohne Cookie, seit 22.12.2026): lädt `/_vercel/insights/script.js`, ausser nach «Nicht merken». Hinaus gehen nur Pfad und `utm_…`, nie Klick-Kennungen (`gclid`, `fbclid` …) oder Codes. Das Skript steht nicht als Tag im HTML, weil nur hier die Antwort auf den Hinweis bekannt ist. Lokal gibt es die Adresse nicht (404 in der Konsole, harmlos). Zahlen: Vercel → Projekt `marketing_sniixx` → Analytics. Wächter: `tests/messung.test.mjs`.
9. Die stumme Schleife im Tag (`components/start/Tag.tsx`): zeigt den Knopf zum Anhalten und hält sie an.
10. Das Menü (`components/Kopf.tsx`, ein `<details>` über den ganzen Bildschirm): Escape schliesst es.

Die FAQ liegt unter `content/faq/`, eine Datei je Gruppe, jede Frage als `## Frage`. Ein `[start]` am Ende der Frage nimmt sie auf die Startseite (acht insgesamt). Der Abschnitt „Wer dahinter steht“ erscheint, sobald `content/ueber.md` ihn enthält.

## Vercel-Projekt anlegen (einmalig, Betreiber)

1. Vercel → Add New → Project → dasselbe GitHub-Repo wie die App importieren.
2. **Root Directory:** `site`. Framework: Next.js (wird erkannt).
3. **Settings → Build & Deployment → „Include source files outside of the Root Directory"** muss AN sein — sonst findet der Build `../web/content` nicht und bricht ab (mit Absicht laut, statt leere Rechtstexte zu liefern).
4. **Umgebungsvariablen** (Production und Preview):
   - `NEXT_PUBLIC_APP_URL` — wo die App läuft. Heute `https://sniixx.com`, nach dem Wechsel `https://app.sniixx.com`. Jeder Knopf ins Konto liest sie.
   - `NEXT_PUBLIC_SITE_URL` — die Adresse dieser Website, heute `https://neu.sniixx.com`, nach dem Wechsel `https://sniixx.com`. Für Sitemap und Vorschaukarten.
   - `NEXT_PUBLIC_SITE_INDEXIEREN` — erst nach dem Wechsel auf `1`. Solange sie fehlt, sagen robots.txt und der Robots-Meta-Eintrag „nicht indexieren".
5. **Domain:** `neu.sniixx.com` dem Projekt zuweisen (Vercel legt den DNS-Eintrag selbst an, die Zone liegt bei Vercel).
6. Deploy. Kontrolle: die Startseite antwortet, `/datenschutz`, `/impressum`, `/agb` zeigen die Texte der App, `/robots.txt` enthält `Disallow: /`.

## Der Wechsel auf die Hauptdomain (später, eigener Termin)

Die Regeln für alte App-Links (Mails, Telegram, Webhooks) stehen in `vercel.json`, jede mit `has` auf den Host `sniixx.com`. Sie wirken also erst, wenn dieses Projekt `sniixx.com` trägt. Zwei Wege reicht die Website durch statt weiterzuleiten: die Uploads der Sync-App und das Ein-Klick-Abbestellen. Der Ablauf Schritt für Schritt steht in [WECHSEL-CHECKLISTE.md](../WECHSEL-CHECKLISTE.md); `tests/wechsel.test.mjs` hält die Regeln vollständig.
