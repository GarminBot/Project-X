# Anleitung: Marketing-Zentrale einrichten

**Stand: 09.10.2026.** Was nur du tun kannst, damit das Team aus `/admin/marketing` arbeiten kann. Jeder Schritt hat: **Warum**, **Klickpfad mit Link**, **Wert zum Kopieren**, **Was du NICHT anfassen sollst** und **Wie du prüfst**. Sag nach jedem Schritt „prüf mal“, dann messe ich nach.

Die Reihenfolge ist absichtlich. Die Schritte 1–3 machen das Team **organisch** arbeitsfähig (SEO, Instagram, Empfehlungen), ohne einen Franken Werbung. Die Schritte 4–7 brauchst du erst für **bezahlte Werbung** (Phase 4). Lass dir dafür Zeit.

**Teil B (Schritte 8–12)** stellt die Rollen auf dein Claude-Abo um (Opus 5.5, als Routinen in Claude Code) — seit dem 11.10.2026 alle zehn, auch Marke & Recht, damit keine Rolle mehr über OpenRouter läuft. Unabhängig von den Schritten 4–7.

**Teil C (ganz unten)** holt Freigaben, Folien und Rückmeldungen aus dem Chat deines Coachs in einen eigenen Telegram-Bot. Unabhängig von allem anderen, rund 10 Minuten.

| Schritt | Was | Wofür | Dauer |
|---|---|---|---|
| 1 | GitHub-Schlüssel | Wissensartikel auf sniixx.com/wissen | 5 Min. |
| 2 | Google Search Console | Suchdaten für den SEO-Experten | 10 Min. |
| 3 | Google-Cloud-Zugang | Search Console (und später Ads) verbinden | 20 Min. |
| 4 | Probezeit scharf schalten | ohne Sperre zahlt niemand → ROAS wäre immer 0 | 5 Min. |
| 5 | Meta (Facebook/Instagram) | Instagram-Beiträge, später Meta-Werbung | 45 Min. |
| 6 | Google Ads | Suchanzeigen | 30 Min. |
| 7 | Werbung freigeben | das Startbudget von 100 CHF/Monat | 1 Min. |

Was davor schon erledigt ist (von mir): Migration `0112`, Deploy, der stündliche Takt `/api/cron/marketing`, die Messung der Herkunft bei jeder Registrierung.

---

## 1. GitHub-Schlüssel für die Wissensartikel

**Warum:** Die Website ist ein statischer Export aus dem Repo. Ein freigegebener Artikel wird deshalb als Datei nach `site/content/wissen/` geschrieben, und Vercel baut die Seite neu. Der Schlüssel darf **nur Dateiinhalte in diesem einen Repo** schreiben, nichts anderes.

1. Öffne https://github.com/settings/personal-access-tokens/new
2. **Token name:** `Sniixx Marketing Artikel`
3. **Expiration:** `Custom` → ein Jahr ab heute (ein Ablaufdatum ist Pflicht; ich erinnere dich vorher).
4. **Repository access:** `Only select repositories` → `GarminBot/Project-X`
5. **Permissions → Repository permissions → Contents:** `Read and write`. Alles andere bleibt auf `No access`.
6. **Generate token** → den Schlüssel kopieren (beginnt mit `github_pat_`).
7. In der App: https://app.sniixx.com/admin/marketing/einstellungen
   - unter **Konten**: „GitHub: Repo“ = `GarminBot/Project-X`, „Zweig“ = `main` → **Einstellungen speichern**
   - unter **Verbindungen → GitHub**: Schlüssel einfügen → **Speichern und prüfen**

**Nicht anfassen:** keine „Classic“-Tokens (die gelten für alle Repos), keine weiteren Rechte.
**Prüfen:** Die Seite zeigt „GitHub verbunden und geprüft“ und „verbunden seit …“. Die App hat den Schlüssel dabei schon gegen das Repo getestet.

---

## 2. Google Search Console für sniixx.com

**Warum:** Der SEO-Experte sieht dort, wofür sniixx.com gefunden wird und wo eine Seite knapp hinter Seite 1 steht. Ohne diese Daten schreibt er Artikel nur aus dem Referenzdokument heraus.

1. Öffne https://search.google.com/search-console/welcome (mit deinem Google-Konto).
2. Links **Domain** wählen → `sniixx.com` → **Weiter**.
3. Google zeigt einen TXT-Eintrag (`google-site-verification=…`). Den trägst du bei deinem Domain-Anbieter in die DNS-Einträge von `sniixx.com` ein (Typ `TXT`, Name `@`). Ist sniixx.com dort schon bestätigt, entfällt das.
4. Zurück in der Search Console → **Bestätigen**.
5. Links **Sitemaps** → `sitemap.xml` eintragen → **Senden**.

**Nicht anfassen:** die bestehenden DNS-Einträge (MX, DMARC, Vercel). Nur den TXT-Eintrag ergänzen.
**Prüfen:** Sag „prüf mal“. Ich frage `nslookup -type=TXT sniixx.com` ab und schaue, ob die Sitemap angenommen ist (dort steht „Erfolgreich“).

---

## 3. Google-Cloud-Zugang (Search Console jetzt, Google Ads später)

**Warum:** Die App braucht einen eigenen OAuth-Zugang, um Search Console und später Google Ads in deinem Namen zu lesen. Seit dem 09.09.2026 hängt die Ads-Zugriffsstufe am **Cloud-Projekt**. Deshalb gibt es ein eigenes Projekt „Sniixx Marketing“, getrennt vom Kalender-Projekt. Die Stufe „Explorer“ (2'880 Abfragen am Tag) gilt ohne Antrag und reicht weit.

1. Öffne https://console.cloud.google.com/projectcreate → **Projektname** `Sniixx Marketing` → **Erstellen**. Oben links prüfen, dass dieses Projekt gewählt ist.
2. https://console.cloud.google.com/apis/library → nacheinander suchen und **Aktivieren**:
   - `Google Search Console API`
   - `Google Ads API`
3. https://console.cloud.google.com/auth/branding (Google Auth Platform → Branding)
   - App-Name `Sniixx Marketing`, Support-E-Mail deine Adresse, Entwickler-Kontakt deine Adresse → speichern.
   - **Zielgruppe (Audience):** `Extern`. Unter **Testnutzer** deine Google-Adresse eintragen.
   - **Wichtig:** danach **„App veröffentlichen“ / „Publish app“** (Status „In Produktion“). Sonst läuft der Zugang nach 7 Tagen ab. Google zeigt dir beim Verbinden einmal „App nicht überprüft“. Das ist für deine eigene Nutzung in Ordnung: **Erweitert → Weiter zu Sniixx Marketing**.
4. https://console.cloud.google.com/auth/clients → **Client erstellen**
   - Anwendungstyp **Webanwendung**, Name `Sniixx App`
   - **Autorisierte Weiterleitungs-URIs** → genau diesen Wert:
     ```
     https://app.sniixx.com/api/admin/marketing/google
     ```
   - **Erstellen** → **Client-ID** und **Clientschlüssel** kopieren.
5. Vercel (App-Projekt) → **Settings → Environment Variables** → zwei Variablen, Umgebung **Production**:
   - `MARKETING_GOOGLE_CLIENT_ID` = die Client-ID (endet auf `.apps.googleusercontent.com`)
   - `MARKETING_GOOGLE_CLIENT_SECRET` = der Clientschlüssel
   - danach **Deployments → … → Redeploy**.
6. In der App: https://app.sniixx.com/admin/marketing/einstellungen → **Mit Google verbinden** → mit deinem Google-Konto anmelden → **alle Häkchen** setzen (Google Ads und Search Console).

**Nicht anfassen:** das Cloud-Projekt des Kalenders und von Google Health. Dort nichts umstellen.
**Prüfen:** Die Seite meldet „Google verbunden (Ads und Search Console)“. Fehlt ein Häkchen, steht dort, welches.

---

## 4. Probezeit scharf schalten

**Warum:** Solange die Probezeit nichts sperrt, wechselt niemand zum Abo, und jeder Werbefranken wäre verloren (ROAS per Definition 0). Ohne diesen Schritt lässt die App bezahlte Werbung zwar technisch zu, sie hätte aber nichts zu verdienen.

**Vorher entscheiden:** Die Probezeit von Konto `cd5e720e` (der Apple-Watch-Tester) endet am 10.10., eine Freischaltung hat es nicht. Mit dem Schalter pausiert sein Coach ab dem 11.10. Soll er weiter gratis laufen, gib ihm vorher auf https://app.sniixx.com/admin eine Freischaltung (z. B. 60 Tage). Die Konten `53710169` und `485e337f` folgen am 21.10.

1. Vercel (App-Projekt) → **Settings → Environment Variables** → `COACH_PROBEZEIT_AKTIV` = `1` (Production) → **Save**
2. **Deployments → … → Redeploy**

**Nicht anfassen:** die Stripe-Variablen. Sie sind gesetzt.
**Prüfen:** https://app.sniixx.com/admin/technik → **Umgebung** zeigt `COACH_PROBEZEIT_AKTIV` als gesetzt. Oder sag „prüf mal“: ich prüfe am Tag danach, ob bei einem abgelaufenen Konto der Sperrtext kommt.

---

## 5. Meta: Business-Portfolio, Werbekonto, Datensatz, Instagram, System-Benutzer

**Warum:** Ein Zugang für drei Dinge:
- Instagram-Beiträge veröffentlichen (Social-Media-Manager);
- Meta-Werbung (Meta-Experte, erst nach Schritt 7);
- die Rückmeldung „diese Anmeldung kam über deine Anzeige“ (Conversions API, nur mit dem Häkchen des Athleten).

Für dein **eigenes** Konto braucht es **kein App-Review**.

1. **Business-Portfolio:** https://business.facebook.com/ → **Erstellen**, Name `Sniixx`.
2. **Facebook-Seite:** Einstellungen → **Konten → Seiten → Hinzufügen → Neue Seite erstellen**, Name `Sniixx`. Meta-Anzeigen brauchen eine Seite.
3. **Instagram:** Das Instagram-Konto von Sniixx muss ein **Business-** oder **Creator-Konto** sein (in der Instagram-App: Einstellungen → Kontotyp und Tools → Zu professionellem Konto wechseln). Danach im Business-Portfolio: **Konten → Instagram-Konten → Hinzufügen**.
4. **Werbekonto:** **Konten → Werbekonten → Hinzufügen → Neues Werbekonto**
   - Zeitzone `Europe/Zurich`, **Währung `CHF`**. Die Währung lässt sich später nicht ändern, die App rechnet nur in CHF.
   - **Zahlungsmethode** gibst du selbst ein.
   - **Ausgabenlimit für das Konto:** Abrechnung → Zahlungseinstellungen → **Ausgabenlimit festlegen** → `100` CHF. Das ist die zweite Bremse neben der App: Fällt die App aus oder irrt sie, hält Meta selbst an.
5. **Datensatz (Pixel) ohne Pixel:** https://business.facebook.com/events_manager2 → **Datenquelle verbinden → Web** → Name `Sniixx` → **Conversions API** wählen, „manuell einrichten“. **Keinen Pixel-Code einbauen**: Die Website bleibt ohne Tracker, die App meldet serverseitig. Die **Datensatz-ID** kopieren.
6. **App für den Zugang:** https://developers.facebook.com/apps/creation/ → Anwendungsfall **„Andere“** → Typ **Business** → Name `Sniixx Marketing` → mit dem Portfolio `Sniixx` verknüpfen. Produkte hinzufügen: **Marketing API** und **Instagram** (API-Einrichtung mit Facebook-Login).
7. **System-Benutzer:** Business-Portfolio → Einstellungen → **Nutzer → Systemnutzer → Hinzufügen**, Name `sniixx-app`, Rolle **Admin**
   - **Assets zuweisen:** das Werbekonto (volle Kontrolle), die Seite (volle Kontrolle), das Instagram-Konto, den Datensatz.
   - **Token generieren** → App `Sniixx Marketing` → Ablauf **Nie** → Berechtigungen: `ads_management`, `ads_read`, `business_management`, `instagram_basic`, `instagram_content_publish`, `instagram_manage_insights`, `instagram_manage_comments`, `pages_show_list`, `pages_read_engagement` → Token kopieren. `instagram_manage_insights` braucht die Auswertung der Beiträge, `instagram_manage_comments` (seit 20.10.2026) die Suche nach Beiträgen, in denen dich jemand markiert — ohne sie bleibt die Reihe „Und auf Instagram“ auf sniixx.com leer.
8. In der App: https://app.sniixx.com/admin/marketing/einstellungen
   - **Konten:**
     - Meta-Werbekonto `act_…`: Werbekontoeinstellungen, die Nummer oben.
     - Datensatz-ID: aus Schritt 5.
     - Facebook-Seiten-ID: Seite → Info → Seitentransparenz.
     - Instagram-Konto-ID: Business-Portfolio → Instagram-Konten → ID.
     - Dann **Einstellungen speichern**.
   - **Verbindungen → Meta:** Token einfügen → **Speichern und prüfen**.

**Nicht anfassen:** den privaten Facebook-Account (kein Token von dir als Person, nur vom System-Benutzer); keine Pixel-Codes auf der Website.
**Prüfen:** Die Seite meldet „Meta verbunden und geprüft“ samt Name des System-Benutzers. Danach kann der Social-Media-Manager Beiträge direkt veröffentlichen, nach deinem Ja.

---

## 6. Google Ads (erst für bezahlte Werbung)

**Warum:** Suchanzeigen auf sehr spitze Begriffe („Hyrox Trainingsplan“). Die Abos melden sich mit dem Klick zurück, damit Google lernt, welche Klicks zahlende Kunden wurden.

1. https://ads.google.com/ → **Neues Konto**. Beim ersten Kampagnen-Assistenten ganz unten **„Zum Expertenmodus wechseln“** → **„Konto ohne Kampagne erstellen“**.
   - Land Schweiz, Zeitzone `(GMT+01:00) Zürich`, **Währung `CHF`**. Die Währung lässt sich nicht ändern.
   - Zahlungsmethode gibst du selbst ein.
2. **Kundennummer** (oben rechts, `123-456-7890`) kopieren.
3. **Conversions anlegen:** Ziele → Conversions → **+ Neue Conversion-Aktion** → **Importieren** → **„CRMs, Dateien oder andere Datenquellen“** → **„Conversions aus Klicks erfassen“** → dreimal:

   | Name | Kategorie | Wert | Zählung | Primär? |
   |---|---|---|---|---|
   | `Sniixx Registrierung` | Registrierung | keinen Wert | Eine | nein (sekundär) |
   | `Sniixx Einrichtung` | Lead | keinen Wert | Eine | **ja** |
   | `Sniixx Abo` | Kauf | „Unterschiedliche Werte“ | Eine | nein (sekundär) |

   Die **ID** jeder Aktion steht in der Adresse, wenn du sie öffnest (`ctId=…`).
4. In der App, **Konten**:
   - Kundennummer und die drei Conversion-IDs eintragen → **Einstellungen speichern**.
   - Google ist seit Schritt 3 schon verbunden; neu verbinden ist nur nötig, wenn dort das Ads-Häkchen fehlte.

**Ehrlich dazu:** Ein Ausgabenlimit für das ganze Konto gibt es bei Google nur mit monatlicher Rechnung, nicht mit Karte. Die Bremsen sind deshalb die App selbst:
- das Tagesbudget jeder Kampagne;
- der Monatsdeckel;
- die Notbremse bei 150 % des Tagesplans.

Die App legt jede Kampagne pausiert an und schaltet sie erst nach deinem Ja ein.

**Prüfen:** Sag „prüf mal“. Ich lasse den Google-Ads-Experten einmal laufen und schaue, ob er das Konto lesen kann.

---

## 7. Bezahlte Werbung freigeben

**Erst wenn** Schritt 4 (Probezeit) und Schritt 5 oder 6 erledigt sind.

1. https://app.sniixx.com/admin/marketing/einstellungen → **Bezahlte Werbung freigegeben** anhaken.
2. **Startbudget** steht auf `100` CHF/Monat, **Deckel** auf `500`. Beides kannst du hier ändern.
3. **Einstellungen speichern**.

Danach verteilt der CMO das Budget (Vorschlag an dich), und Google- und Meta-Experte schlagen die ersten Kampagnen vor. Alles kommt auf Stufe 1 als Freigabe an dein Telegram.

**Nicht anfassen:** die Autonomie-Stufen auf `/admin/marketing/team`. Lass sie die ersten Wochen auf 1. Das System sagt dir, wann eine Rolle 20 Vorschläge in Folge ohne Änderung durchgebracht hat.

---

## Später

- **Strava-Review** beantragen, bevor das Wachstum kommt: Ohne Review nimmt Strava 10 Athleten, heute sind es 6. Die App bremst Wachstum, sobald weniger als 3 Plätze frei sind. Nach der Review in Vercel `STRAVA_KAPAZITAET=0` setzen.
- **Modell-Gesamtbudget** (`COACH_GESAMT_BUDGET_USD`, heute 100 $) anheben, sobald die ersten Abos laufen. Die Marketing-Rollen ruhen ab 80 %, damit der Coach der Athleten Vorrang hat.
- **TikTok:** Ohne Audit sind über die API nur private Beiträge möglich. Der Social-Media-Manager bereitet Videos als Aufgabe für dich vor.

---

# Teil B: Rollen über dein Claude-Abo (Claude Code, Opus 5.5)

**Warum:** Alle zehn Rollen sollen mit Opus 5.5 arbeiten — über dein Max-Abo statt über OpenRouter (dein Wunsch vom 11.10.2026: keine Rolle mehr über OpenRouter). Das geht nur in dieser Richtung: Eine **Routine in Claude Code** (Anthropics eigene App, unter deinem Login) holt sich ihren Auftrag in der App ab, arbeitet und reicht Vorschläge ein. Die App ruft Claude dabei **nie** mit deinem Abo auf. Jeder Vorschlag wartet weiter auf dein Ja in Telegram.

**Marke & Recht** ist auch eine Routine, aber eine besondere: Sie schlägt nichts vor, sondern prüft stündlich von 07:45 bis 21:45, was der Code bei den anderen durchgelassen hat. Bis sie geurteilt hat, steht ein Vorschlag auf „wartet auf Marke & Recht“ (kein Telegram, auf der Seite Freigaben darfst du trotzdem schon entscheiden). Ihr Urteil geht immer an dich — es gibt nie etwas selbst frei, auch nicht auf Stufe 2 oder 3, weil alle Routinen denselben Schlüssel haben. Prüft sie drei Stunden **in ihrem Fenster** nicht (Routine aus, Kontingent leer), kommt der Vorschlag trotzdem zu dir, mit dem Vermerk „Marke & Recht hat nicht geprüft (Routine lief nicht)“. Ein Vorschlag von 22:30 kommt also frühestens am nächsten Morgen nach 10:45 so zu dir, nicht mitten in der Nacht.

**„Frag den CMO“** ruft mit Motor „Claude Code“ ebenfalls kein Modell mehr: Deine Frage wartet auf den nächsten Lauf der CMO-Routine, deren Zusammenfassung erscheint dann als Antwort auf der Seite. Sofort geht es mit **Routine öffnen → Run now**.

Die Routinen laufen in Anthropics Cloud — dein PC muss dafür **nicht** an sein. Sie zählen auf dein Abo-Kontingent (dieselben 5-Stunden- und Wochenlimits wie deine Arbeit in Claude Code).

| Schritt | Was | Dauer |
|---|---|---|
| 8 | Zwei leere Repos auf GitHub | 3 Min. |
| 9 | Claude-GitHub-App: Zugriff auf die zwei Repos | 2 Min. |
| 10 | Cloud-Umgebung „Sniixx Marketing“ anlegen | 5 Min. |
| 11 | Schlüssel erzeugen und als Network Secret eintragen | 3 Min. |
| — | **mir „Teil B fertig“ schreiben** → ich pushe den Werkzeugkasten in beide Repos | — |
| 12 | Motor umstellen, erste Routine (CMO) anlegen | 6 Min. |

Danach mache ich den Rest: die übrigen neun Routinen anlegen (Zeitplan unten unter „Was dann läuft“), je einen Probelauf, Protokolle prüfen.

**Connectors entfernst du:** Eine Routine, die ich über die Schnittstelle anlege, bekommt ALLE deine claude.ai-Connectors (Claude Docs, GarminConnect, Expo, Claude Code Remote) — auch mit leerer Liste, und entfernen lässt sich das nur in der Oberfläche (geprüft am 11.10.2026; die Doku nennt keinen anderen Weg). Ich lege sie deshalb **ausgeschaltet** an. Du: claude.ai/code/routines → Routine → Menü neben dem Namen → **Edit** → ganz unten **Connectors** alle entfernen → speichern → oben einschalten. Erst danach ist sie scharf.

**Geprüft an der Doku (11.10.2026, code.claude.com/docs/en/cloud-environments und /routines):** Umgebungen erreicht man nur über das Wolken-Symbol über dem Eingabefeld (claude.ai/code oder Code-Tab der Desktop-App) — es gibt keine eigene Seite und keine Adresse, also auch keine ID zum Kopieren. Network Secrets erscheinen erst im Dialog einer **bestehenden** Umgebung. Deshalb legt Fynn die erste Routine selbst an; ihre `environment_id` lese ich per RemoteTrigger ab.

## 8. Zwei leere Repos auf GitHub

**Warum zwei:** Jede Routine klont ein Repo und liest dessen Einstellungen. Der CMO braucht **Ultracode** (er plant mit mehreren Agenten), die anderen nicht — und diese Einstellung gilt pro Repo. Ins App-Repo gehört sie nicht: Dort würde sie jede deiner eigenen Claude-Code-Sessions mitstellen.

1. Öffne https://github.com/new (angemeldet als GarminBot — ein persönliches Konto, keine Organisation).
2. **Owner:** `GarminBot` (dort liegt auch Project-X). **Repository name:** `sniixx-marketing`
3. **Private** wählen.
4. **Nichts** ankreuzen (kein README, keine .gitignore, keine Lizenz) — das Repo muss leer sein.
5. **Create repository**.
6. Dasselbe noch einmal mit dem Namen `sniixx-marketing-cmo`.

**Nicht anfassen:** Project-X. **Prüfen:** Beide Repos zeigen „Quick setup“ (leer) und „Private“ neben dem Namen.

## 9. Claude-GitHub-App: Zugriff auf die zwei Repos

**Warum:** Die Routine muss ihr Repo klonen dürfen.

1. Öffne https://github.com/settings/installations
2. Bei **Claude** → **Configure**. Fehlt die App: https://github.com/apps/claude → **Install** → Konto `GarminBot`.
3. **Repository access:** Steht dort „Only select repositories“, füge `sniixx-marketing` und `sniixx-marketing-cmo` hinzu. Steht „All repositories“, ist nichts zu tun.
4. **Save**.

**Nicht anfassen:** die übrigen Rechte der App. **Prüfen:** Beide Repos stehen in der Liste.

## 10. Cloud-Umgebung „Sniixx Marketing“ anlegen

**Warum:** Die Umgebung bestimmt, wohin die Routine ins Netz darf und welche Werkzeuge vor dem Start installiert sind (Playwright, damit der Designer seine Folien rendern und ansehen kann).

1. Öffne https://claude.ai/code (oder den Code-Tab der Desktop-App).
2. In der Zeile über dem Eingabefeld das **Wolken-Symbol** mit dem Namen der aktuellen Umgebung (meist „Default“) → **Cloud** → **Add cloud environment**.
3. **Name:** `Sniixx Marketing`
4. **Network access:** **Custom**. In **Allowed domains** je eine Zeile:
   ```
   app.sniixx.com
   sniixx.com
   fonts.googleapis.com
   fonts.gstatic.com
   cdn.playwright.dev
   playwright.download.prss.microsoft.com
   playwright.azureedge.net
   ```
   Und **„Also include default list of common package managers“** anhaken — sonst kommen npm und die Ubuntu-Pakete für Playwright nicht durch, und das Setup scheitert.
5. **Environment variables:** keine.
6. **Setup script:** genau diese vier Zeilen:
   ```
   #!/bin/bash
   set -euo pipefail
   npm install -g playwright@1.62.1
   playwright install --with-deps chromium
   ```
7. **Create environment**.

**Nicht anfassen:** „Default“ und jede andere bestehende Umgebung. **Prüfen:** Im Wolken-Menü steht unter **Cloud** „Sniixx Marketing“.

## 11. Schlüssel erzeugen und als Network Secret eintragen

**Warum:** Mit dem Schlüssel weist sich die Routine bei der App aus. Als **Network Secret** hängt Anthropics Proxy ihn an jede Anfrage an `app.sniixx.com` an — Claude selbst sieht ihn nie. Ein Network Secret lässt sich erst bei einer bestehenden Umgebung eintragen, deshalb ein eigener Schritt nach Schritt 10.

1. Zweiter Tab: https://app.sniixx.com/admin/marketing/einstellungen → Karte **Claude Code (dein Abo)** → **Schlüssel erzeugen** → **Kopieren**. Er erscheint **nur jetzt** — lass den Tab offen, bis Punkt 4 erledigt ist.
2. Zurück in claude.ai/code → Wolken-Symbol → **Cloud** → mit der Maus über **Sniixx Marketing** → rechts das **Zahnrad**.
3. Im Dialog **Edit environment** → Abschnitt **Network secrets** → **Add secret**:
   - **Credential type:** `Bearer` (so lassen)
   - **Name:** `Sniixx App`
   - **Allowed websites:** `app.sniixx.com`
   - **Custom headers:** Name `Authorization` und Prefix `Bearer` stehen schon da; bei **Value** den Schlüssel einfügen.
4. **Connect** (speichert das Secret, ohne **Save changes**).

**Nicht anfassen:** Leg den Schlüssel nirgends sonst ab (keine Notiz, kein Chat). Geht er verloren: neuen erzeugen, altes Secret löschen, neu anlegen — ändern lässt sich ein Secret nicht. **Prüfen:** Das Secret steht mit `app.sniixx.com` in der Liste, ohne **Not sent**; die Karte in der App zeigt „vorhanden (sxm_…) · noch nie benutzt“.

Jetzt **„Teil B fertig“** an mich: Ich schreibe den Werkzeugkasten in beide Repos (`node marketing-arbeiter/veroeffentlichen.mjs …`) und melde mich.

## 12. Motor umstellen, erste Routine (CMO) anlegen

**Motor zuerst:** Steht eine Rolle noch auf „App (OpenRouter)“, weist die App ihre Routine mit 409 ab. Ab dem Speichern lässt der stündliche Takt diese Rollen aus und wartet auf die Routinen — **eine umgestellte Rolle ohne Routine läuft also gar nicht mehr.** Stell deshalb nur um, wofür die Routine steht oder gleich angelegt wird.

1. Öffne https://app.sniixx.com/admin/marketing/team
2. Bei **CMO**, **SEO-Experte**, **Social-Media-Manager** und **Designer**: **Motor** = **Claude Code (dein Abo)** → **Speichern** (je Rolle).
3. **Analyst**, **Google-Ads-Experte**, **Meta-Ads-Experte**, **Community & Partner** und **Lebenszyklus** genauso — aber erst, wenn ich ihre Routinen angelegt habe (oder im selben Zug).
4. **Marke & Recht** als Letzte, und nur, wenn ihre Routine steht: Ohne Routine wartet jeder Vorschlag bis zu drei Stunden im Fenster 07:45–21:45 und kommt dann **ungeprüft** zu dir (mit Vermerk). Stellst du sie später zurück auf „App“, holt der stündliche Takt die Prüfung für das, was noch wartet, in der App nach.

**Prüfen:** Bei jeder umgestellten Rolle steht statt „Jetzt laufen lassen“ der Knopf „Routine öffnen“ (Marke & Recht hat in der App keinen eigenen Lauf, nur diesen Knopf).

**Dann die erste Routine** (die Umgebung lässt sich nur in der Oberfläche wählen; an dieser Routine lese ich ihre ID ab):

1. https://claude.ai/code/routines → **New routine** (Desktop-App: Code-Tab → **Routines** → **New routine** → **Cloud**, nicht Local).
2. **Name:** `Sniixx CMO`
3. **Prompt:**
   ```
   Du bist die Rolle cmo der Marketing-Zentrale von Sniixx. Arbeite den Ablauf in CLAUDE.md genau so ab, mit der Rolle cmo. Rückfragen beantwortet niemand – entscheide selbst im Rahmen der Anleitung.
   ```
4. Modellwahl im Prompt-Feld: **Opus 5.5**.
5. **Repository:** nur `GarminBot/sniixx-marketing-cmo`.
6. Wolken-Symbol unter dem Prompt → **Sniixx Marketing**.
7. **Select a trigger** → **Schedule** → **Daily** → `07:30` (Ortszeit, die Seite rechnet um).
8. **Connectors:** alle entfernen (jeder eingeschlossene Connector dürfte im Lauf ohne Rückfrage schreiben).
9. **Create** → **Run now**, dann „Routine steht“ an mich.

**Prüfen:** Ich lese den Lauf mit `get_run_log`. Auf der Team-Seite erscheint er als „Claude Code (Abo)“, die Schlüssel-Karte zeigt „zuletzt benutzt …“.

## Was dann läuft

| Rolle (`start <rolle>`) | Zeitplan (Zürich) | Repo | Modell | Denkstufe |
|---|---|---|---|---|
| Analyst (`analyst`) | täglich 06:30 — vor dem CMO, damit er die Lage kennt | `sniixx-marketing` | Opus 5.5 | xhigh |
| Google-Ads-Experte (`google`) | täglich 06:45 (endet sofort, solange Google Ads nicht verbunden ist) | `sniixx-marketing` | Opus 5.5 | xhigh |
| Meta-Ads-Experte (`meta`) | täglich 07:05 (endet sofort, solange Meta nicht verbunden ist) | `sniixx-marketing` | Opus 5.5 | xhigh |
| CMO (`cmo`) | täglich 07:30 | `sniixx-marketing-cmo` | Opus 5.5 | xhigh + Ultracode |
| Social-Media-Manager (`social`) | Mo, Mi, Fr 08:30 | `sniixx-marketing` | Opus 5.5 | xhigh |
| SEO-Experte (`seo`) | Mo, Do 09:30 | `sniixx-marketing` | Opus 5.5 | xhigh |
| Designer (`designer`) | täglich 10:30 (endet sofort, wenn kein Auftrag offen ist) | `sniixx-marketing` | Opus 5.5 | xhigh |
| Community & Partner (`community`) | Di 11:30 | `sniixx-marketing` | Opus 5.5 | xhigh |
| Lebenszyklus (`lebenszyklus`) | Mi 11:30 | `sniixx-marketing` | Opus 5.5 | xhigh |
| Marke & Recht (`recht`) | **stündlich, mindestens 07:45–21:45** (16 Läufe; endet sofort, wenn nichts wartet) | `sniixx-marketing` | Opus 5.5 | xhigh |

Marke & Recht braucht einen eigenen Zeitplan: In der Oberfläche gibt es nur „Hourly“ rund um die Uhr; ich setze den Cron `45 5-20 * * *` (UTC) über die Schnittstelle — im Sommer 07:45–22:45, im Winter 06:45–21:45, das Fenster der App ist so in beiden Zeiten abgedeckt (kleinster Abstand laut Anthropic eine Stunde). Anthropic erlaubt 100 geplante Läufe pro Stunde je Konto — die rund 25 Läufe am Tag liegen weit darunter; sie zählen aber auf dein Abo-Kontingent.

**Ehrlich dazu:**
- **Selbst gestaltete Folien kommen in Telegram als Bilder** über der Freigabe-Nachricht. Lassen sie sich nicht zeigen, fehlt der Ja-Knopf — dann gibst du auf der Seite frei, wo die Bilder stehen. Den Text im Bild liest der Code nicht; dein Blick ist hier die Prüfung.
- Je Rolle höchstens 4 Läufe am Tag, Marke & Recht 16 (Läufe, die sofort mit „nichts zu prüfen“ enden, zählen nicht). Stürzt eine Routine ab, löst der nächste Start den verwaisten Lauf nach 30 Minuten ab.
- Wird das Kontingent knapp, zuerst Analyst, Community und Lebenszyklus seltener laufen lassen oder ihnen ein kleineres Modell geben — nicht Marke & Recht: Fällt sie aus, kommen die Vorschläge ungeprüft zu dir.
- `xhigh` ist die höchste Denkstufe, die eine Routine bekommen kann — `max` nimmt Claude Code nur interaktiv an.
- Routinen planen in UTC. Nach der Umstellung auf Winterzeit (25.10.) habe ich am 29.10. alle Zeiten um eine Stunde nachgezogen; Ende März, mit der Sommerzeit, ziehe ich sie zurück.
- Wie viel Kontingent ein Opus-Lauf frisst, steht nirgends. Ich messe es beim ersten Lauf. Wird es eng: CMO auf Montag, Mittwoch, Freitag.
- **Usage Credits** (claude.ai/settings/usage) nicht einschalten — die kosten echtes Geld zusätzlich zum Abo.
- Das läuft unter den Consumer Terms deines Abos, wie deine übrige Arbeit in Claude Code. Ganz sauber für geschäftliche Nutzung wäre der Team-Plan.
- **Instagram-Handwerk (seit 03.11.2026):** Social, Designer und Analyst arbeiten zusätzlich nach sechs Anleitungen aus einem öffentlichen Skill-Paket: Wochenplan, Karussell, Beschriftung, aus einem Artikel mehrere Beiträge, Video-Drehbuch und Auswertung. Wo die Anleitungen etwas anderes sagen als unsere Regeln, gelten unsere, zum Beispiel höchstens 5 Hashtags. Mehr lässt Instagram seit Dezember 2025 nicht mehr zu. Gibt es eine neue Fassung des Pakets, kopier sie nicht selbst hinein: sag es mir, ich lese sie zuerst und schreibe sie dann in beide Repos.

---

# Teil C: Eigener Telegram-Bot für das Marketing

**Warum:** Bisher kommen Freigaben, selbst gestaltete Folien, „ausgeführt/fehlgeschlagen“, der Wochenbericht und Notbremsen über den Bot deines Coachs — mitten in deinen Trainingschat. Mit einem eigenen Bot steht das Marketing in einem eigenen Chat. Ohne ihn läuft alles weiter wie bisher; nichts geht verloren, wenn du einen Schritt auslässt.

Du hast den Bot bei BotFather schon angelegt. Es bleiben vier Schritte.

### C1. Schlüssel erneuern, falls er je geteilt wurde (1 Min.)

**Warum:** Wer den Schlüssel kennt, kann im Namen des Bots schreiben und den Webhook umbiegen. Stand er je in einem Chat, einer Mail oder auf einem Bildschirmfoto, ist er verbraucht.

1. Telegram → **@BotFather** öffnen → `/revoke` senden.
2. Den Marketing-Bot wählen. BotFather schickt einen **neuen** Schlüssel (Form `1234567890:AA…`); der alte gilt ab sofort nicht mehr.
3. Den neuen Schlüssel nur in den Passwortmanager kopieren — nirgends sonst.

**Nicht anfassen:** den Bot des Coachs (Sniixx Coach). `/revoke` dort würde den Coach für alle Athleten stummschalten.

### C2. Im Marketing-Bot „Start“ drücken (1 Min.)

**Warum:** Telegram lässt einen Bot erst schreiben, wenn du ihm einmal geschrieben hast. Ohne das antwortet Telegram mit „bot can't initiate conversation“ — dann kommen die Freigaben ersatzweise über den Coach-Bot, mit der Zeile „Drück im Marketing-Bot einmal Start, dann kommen die Freigaben dort.“

1. In Telegram mit **demselben Konto**, das mit deinem Coach verknüpft ist, den Marketing-Bot öffnen (`t.me/<name des Bots>`).
2. Unten **Start** drücken. Eine Antwort kommt jetzt noch nicht — der Bot ist erst nach C4 mit der App verbunden. Gezählt hat der Druck trotzdem: ab jetzt darf er dir schreiben.

### C3. Den Schlüssel in Vercel eintragen (3 Min.)

**Warum:** Die App liest den Schlüssel aus Vercel und kennt ihn erst nach einem Redeploy.

1. Vercel → **App-Projekt** (nicht die Website) → **Settings** → **Environment Variables** → **Add New**.
2. **Key:** `MARKETING_TELEGRAM_BOT_TOKEN` · **Value:** der Schlüssel aus C1 · **Environments:** nur **Production**.
3. **Redeploy:** Projekt → **Deployments** → den Eintrag mit **Production** und **Current** → ⋯ → **Redeploy**. Warten, bis der neue Eintrag **Ready** zeigt.

**Nicht:** für **Preview** setzen. Eine Vorschau mit dem Schlüssel könnte den Webhook auf ihre eigene Adresse umbiegen, und der echte Bot wäre stumm.

**Nicht:** den Schlüssel des Coach-Bots (`TELEGRAM_BOT_TOKEN`) hineinkopieren. Die App erkennt das: die Karte zeigt in Rot „In MARKETING_TELEGRAM_BOT_TOKEN steht der Schlüssel des Coach-Bots …“, die Knöpfe fehlen, und alles läuft weiter über den Coach. Dann den richtigen Schlüssel eintragen und neu bereitstellen.

### C4. Verbinden und testen (2 Min.)

1. https://app.sniixx.com/admin/marketing/einstellungen → Karte **Marketing-Bot (Telegram)**. Dort steht jetzt „Schlüssel: gesetzt“ und der Name des Bots. Beim Webhook steht noch „nicht gesetzt“ — das ist richtig, verbunden ist erst nach dem nächsten Klick.
2. **Marketing-Bot verbinden** → oben erscheint „Marketing-Bot verbunden …“, in der Karte grün „Webhook: verbunden“.
3. **Testnachricht senden** → die Nachricht kommt im Marketing-Bot an. Steht stattdessen „Der Marketing-Bot darf dir noch nicht schreiben …“, fehlt Schritt C2.

**Prüfen:**
- Im Marketing-Bot `/start` schreiben → die Antwort beginnt mit „Hier kommen die Freigaben der Marketing-Zentrale.“
- Die nächste Freigabe kommt im Marketing-Bot, und ein Tipp auf **✓ Ja** oder **✗ Nein** schreibt die Nachricht dort um.
- Knöpfe unter **älteren** Freigaben im Coach-Chat funktionieren weiter — die bearbeitet der Coach-Bot, der sie geschickt hat.
- Sag „prüf mal“, dann sehe ich nach, mit welchem Bot die letzten Freigaben gesendet wurden.

**Später den Schlüssel wechseln:** `/revoke` bei BotFather → neuen Wert in Vercel → Redeploy → **Marketing-Bot verbinden** (das Geheimnis des Webhooks hängt am Schlüssel und wird dabei neu gesetzt). Dasselbe nach einem neuen `SESSION_SECRET`: die Karte zeigt dann Rot („nicht mit dem Geheimnis von heute verbunden“), bis du **Marketing-Bot verbinden** drückst — vorher kämen Tipps auf die Knöpfe nicht an.

### Einen Vorschlag in Telegram ändern lassen (seit 01.11.2026)

Gefällt dir ein Vorschlag nicht ganz, **antworte direkt auf seine Nachricht** und schreib, was anders sein soll. In Telegram wischst du die Nachricht dafür nach links oder drückst lange darauf → **Antworten**. Eine Antwort auf eines seiner Bilder zählt genauso.
- Das ist dasselbe wie **Ändern …** auf der Seite: Der Vorschlag geht mit deinem Text an die Rolle zurück, die Nachricht verliert ihre Knöpfe, und der Bot bestätigt es dir.
- Neu gemacht wird er bei ihrem **nächsten Lauf** (Zeiten in der Tabelle von Teil B), nicht sofort.
- Ein blosses „Ja“ oder „Nein“ als Antwort entscheidet nichts, dafür sind die Knöpfe da. „Ja, aber kürzer“ ist ein Änderungswunsch.
- Ist der Vorschlag schon entschieden oder verfallen, sagt dir der Bot das, und es ändert sich nichts.
