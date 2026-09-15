# Sniixx — die Website

Die Marketing-Website vor der App. Ein eigenes, **statisch exportiertes** Next.js-Projekt: kein Server, keine Datenbank, kein Cookie. Die App liegt unter `web/`, dieses Projekt unter `site/`. Der Plan mit allen Entscheidungen steht in [AUFTRAG-MARKETING-SEITE.md](../AUFTRAG-MARKETING-SEITE.md).

## Lokal

```bash
cd site
npm install
npm run dev        # http://localhost:3078
npm test           # Wächter: Zusagen, Zahlen aus dem Code, Design-Regeln, Links
npm run typecheck
npm run build      # schreibt out/
```

Die Texte liegen als Markdown unter `content/` (ein Abschnitt je Datei, editierbar direkt auf GitHub). Die drei Rechtstexte werden aus `../web/content/` **gelesen**, nicht kopiert — Website und App zeigen dieselbe Datei.

**Zahlen werden nicht getippt.** Preise, Probezeit, Bonus-Tage, die Anzahl Regeln und die Sportarten stehen in den Texten als Platzhalter (`{{preis_monat}}`, `{{probezeit_tage}}`, `{{regeln}}`, `{{sportarten}}` …) und kommen beim Bauen aus dem Code der App (`lib/zahlen.ts` liest `../web/lib/abo.ts`, `probezeit.ts`, `empfehlungen.ts`, `framework.ts` und die Referenzdokumente). Ein unbekannter Platzhalter bricht den Build, ein getippter Preis lässt `npm test` fallen. Die Liste der Platzhalter steht in `lib/zahlen.ts` (`PLATZHALTER`); dazu `{{app_url}}` für Links in die App.

**Bilder kommen aus dem Demo-Konto.** Jeder Screenshot unter `public/bilder/` liegt hell und dunkel vor (`<name>-hell.webp`, `<name>-dunkel.webp`); `lib/bilder.ts` ist das erzeugte Manifest mit den Massen, `components/Bild.tsx` wählt per `<picture>` die Quelle zum Systemthema. Grafiken sind HTML (`components/grafik/`), die Morgennachricht eine nachgestellte Messenger-Ansicht (`components/Telegram.tsx`, Texte in `lib/nachrichten.ts`). Neu schiessen: `werkzeug/bilder/README.md`. `npm test` hält Manifest und Dateien zusammen, prüft das Budget (alle hellen Bilder unter 1.5 MB) und dass keine Datei ungenutzt liegt.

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

Vorbereitet unter `wechsel/`: die Weiterleitungsregeln für alte App-Links (Mails, Telegram, Webhooks, COROS-Antrag), die erst wirken, wenn dieses Projekt `sniixx.com` trägt. Der Ablauf steht in [AUFTRAG-MARKETING-SEITE.md](../AUFTRAG-MARKETING-SEITE.md), Abschnitt 6.
