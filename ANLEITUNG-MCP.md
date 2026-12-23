# Anleitung: Sniixx in KI-Apps (MCP) live schalten

**Stand:** 16.11.2026. Gebaut im Zweig `claude/mcp-product-development-xr344z`, Pull Request #22.

**Danach:** Jeder Athlet verbindet Sniixx in der App unter „KI-Apps“ mit Claude, ChatGPT, Claude Code oder Cursor und fragt dort nach Plan, Trainings und Erholung. Erlaubt er es, ändert die KI-App auch Einträge, etwa eine Einheit verschieben, einen Wettkampf eintragen oder ein Training auf die Uhr legen. Die Adresse ist für alle dieselbe: `https://app.sniixx.com/mcp`. Die Website erklärt es unter `sniixx.com/mcp`.

**So benutzt du die Anleitung:** Die Schritte der Reihe nach abarbeiten. Nach einem Schritt kannst du Claude schreiben: „prüf mal MCP-Schritt N“.

| Teil | Schritte | Dauer |
|---|---|---|
| 0. Vier Entscheide | – | erledigt am 17.11.2026 |
| 1. Datenbank | 1–2 | erledigt am 17.11.2026 (nachgesehen: die Tabellen stehen) |
| 2. Stripe und Vercel | 3–5 | Preise und Vercel erledigt am 17.11.2026; Schritt 4 (Kundenportal) nachsehen |
| 3. Mergen und nachsehen | 6–7 | 15 Minuten |
| 4. Selbst testen | 8–9 | 20 Minuten |
| 5. In die Verzeichnisse | 10–12 | ein Abend, dazu die Prüfzeit von Anthropic und OpenAI |

---

## Was es kostet

- **Anthropic und OpenAI:** nichts. Ein eigener Connector kostet nichts, und ein Eintrag im Verzeichnis auch nicht.
- **Modellkosten:** keine. Das Modell läuft bei Anthropic oder OpenAI auf Kosten des Athleten. Sniixx liefert nur Daten. Ein Aufruf sind ein paar Datenbankabfragen auf Vercel und Supabase.
- **Live-Werkzeuge** (Garmin, WHOOP, Oura, Polar, Suunto, Google Health, Kalender) rufen den Anbieter mit dem Zugang des Athleten auf, wie die Live-Werkzeuge des Coachs. Je Athlet gehen höchstens 300 Aufrufe in 10 Minuten (`MCP_REGEL` in `web/lib/rateLimit.ts`).
- **Stripe:** dieselben Gebühren wie beim Coach-Abo.

---

## Teil 0 — Vier Entscheide (entschieden am 17.11.2026)

Gebaut war mit Vorschlägen, weil die Antworten beim Neustart der Sitzung verloren gingen. Am 17.11.2026 hast du sie bestätigt („entscheide passen so“), zusammen mit der Verhaltensänderung für Konten ohne Coach-Abo (PR #22) und der Lesart der AGB (Schritt 6). Jeder Entscheid steht genau an einer Stelle.

| Frage | Entscheid | Wo |
|---|---|---|
| Preis des eigenen Abos | 9 CHF im Monat, 69 CHF im Jahr (athletedata: 9 $ und 69 $) | `MCP_PREISE` in `web/lib/mcp/zugang.ts`, dazu die Preise in Stripe (Schritt 3) |
| Probezeit | 7 Tage ohne Karte, ab der ersten Zustimmung, einmal je Konto | `MCP_PROBE_TAGE` in `web/lib/mcp/zugang.ts` |
| Im Coach inbegriffen | ja: Coach-Abo, laufende Coach-Probezeit, Freischaltung; nicht in der Pause | `coachSchliesstEin` in `web/lib/mcp/zugang.ts` |
| Strava | Daten von Strava gehen nicht an KI-Apps, so wenig wie an den Coach | `OHNE_STRAVA` in `web/lib/repo.ts`, dazu `istStravaZeile` in `web/lib/mcp/lesen.ts` |

**Entschieden am 16.11.2026** („mit dem mcp soll lediglich die verbindung gehen, sonst nichts, also kein analyse etc. pp“): Das Abo für KI-Apps schaltet in der App nichts frei. Ohne Coach zeigt die App den Stand bis zum Ende des Syncs, neue Daten gehen nur an die KI-App. Das gilt für alle ohne Coach, auch ohne jedes Abo (`sichtBis` in `web/lib/probezeit.ts`, `web/lib/sichtgrenze.ts`).

AGB (Abschnitt „Sniixx in KI-Apps“), Datenschutzerklärung, `/ki` und die Website lesen Preis und Probezeit aus dem Code oder werden von Tests daran gehalten. Wer einen Entscheid ändert, lässt `npm test` in `web/` und `site/` laufen. Die Tests zeigen, welcher Text mitmuss.

**Strava ist kein Geschmacksentscheid.** Stravas API-Regeln untersagen die Weitergabe an KI-Werkzeuge Dritter (Policy 5.3, siehe ANLEITUNG-GERAETE-SCHLUESSEL.md, A1). athletedata lässt Strava aus demselben Grund weg.

---

## Teil 1 — Datenbank

Neue Tabellen kommen ZUERST in die Produktion, dann der Code (Regel „Migrationen: die Richtung entscheidet“ in CLAUDE.md). Die Migration `0123_mcp` legt fünf neue Tabellen an und ändert keine bestehende. Fehlt sie, fällt nur der MCP aus: `/ki` sagt „wird gerade eingerichtet“, der Rest der App merkt nichts.

### Schritt 1: Prüfen, was in der Produktion fehlt (5 Minuten)

**Andere Arbeitszweige:** Der Migrator wendet nur an, was jünger ist als die zuletzt angewendete Migration (Regel „Parallele Worktrees“ in CLAUDE.md). `0123_mcp` hat `when` 1794870734697. Davor stehen aus `main` `0124_umfang_gesamtzeit_phasenwoche` (1794860000000: die Nummer nach 0123, das `when` bewusst davor, und laut seiner Datei zuerst in die Produktion), `0122_letzter_sportwechsel` (1794848740277, am 16.11. in der Produktion angewendet) und `0121_beschwerden`. Bis zum 16.11. hiess sie `0122_mcp` mit einem früheren `when`, das der Migrator nach dem Sportwechsel still übersprungen hätte. Auf deinem Rechner und in den Zweigen der Cloud-Sessions nachsehen (`git ls-remote origin 'refs/heads/*'`, je Zweig das Journal), ob ein anderer Zweig eine wartende Migration mit kleinerem `when` hat:

```
cd ~/dev/aicoach && grep -H '"when": 1794' */web/db/migrations/meta/_journal.json
```

Steht dort eine Migration, die noch nicht in der Produktion ist und ein kleineres `when` als 1794870734697 hat, kommt sie zuerst. Sonst überspringt der Migrator sie danach lautlos.

**Stand der Produktion, nur lesend** (nie `SET` auf dieser Verbindung):

```sql
BEGIN READ ONLY;
SELECT count(*), max(created_at) FROM drizzle.__drizzle_migrations;
SELECT to_regclass('public.mcp_clients');
COMMIT;
```

Erwartet: `max(created_at)` ist 1794860000000 (`0124_umfang_gesamtzeit_phasenwoche`), also kleiner als 1794870734697, und `to_regclass` ist leer.

Steht dort noch 1794848740277, fehlt `0124` in der Produktion. Schritt 2 wendet dann beide an, erst `0123`, dann `0124`, solange er aus dem heutigen Stand dieses Zweigs läuft, denn dessen Journal kennt beide. Nie aus einem älteren Stand ohne `0124` im Journal: dann steht `0123` mit dem späteren `when` in der Produktion, und der Migrator überspringt `0124` danach lautlos. In der lokalen Datenbank dieses Zweigs ist genau das am 17.11. passiert.

### Schritt 2: Migration anwenden (5 Minuten)

```
cd web && npm run db:migrate -- .env.production.local
```

Dann nachsehen, wieder nur lesend:

```sql
BEGIN READ ONLY;
SELECT relname, relrowsecurity FROM pg_class WHERE relname LIKE 'mcp\_%' AND relkind = 'r' ORDER BY 1;
SELECT count(*), max(created_at) FROM drizzle.__drizzle_migrations;
COMMIT;
```

Erwartet: fünf Zeilen (`mcp_clients`, `mcp_codes`, `mcp_konten`, `mcp_tokens`, `mcp_verbindungen`), alle mit `t` (Row-Level-Security an). `max(created_at)` ist 1794870734697, und die Anzahl entspricht den Einträgen in `web/db/migrations/meta/_journal.json`. Ist es eine weniger, wurde eine übersprungen.

---

## Teil 2 — Stripe und Vercel

### Schritt 3: Produkt und Preise in Stripe (10 Minuten)

Im Stripe-Dashboard, **Live-Modus**:

1. Produktkatalog → Produkt hinzufügen. Name: **Sniixx in KI-Apps** (so steht es auf der Rechnung). Beschreibung: „Sniixx in Claude, ChatGPT und anderen KI-Apps“.
2. Preis 1: **9.00 CHF**, wiederkehrend, monatlich.
3. Preis 2: **69.00 CHF**, wiederkehrend, jährlich.
4. Steuer wie beim Coach-Abo (Sniixx Intelligence ist zurzeit nicht mehrwertsteuerpflichtig).
5. Die beiden Preis-IDs (`price_…`) kopieren.

**Ein eigenes Produkt, nicht zwei Preise am Coach-Produkt.** Der Code erkennt ein Abo für KI-Apps an diesen zwei Preis-IDs oder am Merkmal `produkt: mcp`, das der Checkout setzt. Es landet nur in `mcp_konten` und schaltet nie den Coach frei.

### Schritt 4: Kundenportal (5 Minuten)

Stripe → Einstellungen → Billing → Kundenportal:

- **Kündigen** bleibt erlaubt wie heute. Das Abo für KI-Apps kündigt man dort wie das Coach-Abo.
- **Abo wechseln:** Ist dort eine Liste von Produkten eingestellt, kommt **Sniixx in KI-Apps nicht dazu**. Stehen beide Produkte darin, kann ein Athlet sein Coach-Abo im Portal auf 9 CHF „wechseln“. Danach gälte es als Abo für KI-Apps, und der Coach liefe nur noch bis zum Ende der bezahlten Zeit.

### Schritt 5: Vercel (5 Minuten)

Im Projekt der **App** (nicht der Website), Umgebung Production:

- `STRIPE_PRICE_MCP_MONAT` = die Preis-ID für 9 CHF
- `STRIPE_PRICE_MCP_JAHR` = die Preis-ID für 69 CHF

Setzen, BEVOR du mergst: Vercel liest neue Werte erst mit der nächsten Bereitstellung. Fehlen sie, zeigt `/ki` „Das Abo für KI-Apps ist noch nicht eingerichtet. Deine Probezeit läuft trotzdem.“ Probezeit und Coach-Inbegriff funktionieren auch ohne sie. `/admin/technik` führt die beiden unter „Umgebung“.

Die Website braucht nichts Neues. `NEXT_PUBLIC_APP_URL` ist im Projekt `marketing_sniixx` gesetzt, damit zeigt `sniixx.com/mcp` auf `app.sniixx.com`.

---

## Teil 3 — Mergen und nachsehen

### Schritt 6: Pull Request #22 mergen (5 Minuten)

Erst nach Schritt 2. Die Website baut sich aus `site/` mit (neue Seite `sniixx.com/mcp`, Link in der Fusszeile, neue Fassung von AGB und Datenschutzerklärung).

**AGB:** Der neue Abschnitt „Sniixx in KI-Apps“ betrifft nur, wer die neue Funktion nutzt. Bestehende Pflichten ändern sich nicht. Deshalb ist es keine „wesentliche Änderung“, die 30 Tage vorher per Mail angekündigt werden muss (entschieden am 17.11.2026). AGB und Datenschutzerklärung tragen neu den Stand 16. November 2026.

### Schritt 7: Live-Stand prüfen (10 Minuten)

1. `/admin/technik` → Hintergrund-Läufe → **Live-Stand**: dort steht der Merge-Commit. Erst dann ist der neue Code wirklich in Betrieb.
2. Im Terminal:
   ```
   curl -s https://app.sniixx.com/.well-known/oauth-protected-resource/mcp
   ```
   Erwartet: JSON mit `"resource":"https://app.sniixx.com/mcp"`.
   ```
   curl -si -X POST https://app.sniixx.com/mcp
   ```
   Erwartet: `401` mit `WWW-Authenticate: Bearer resource_metadata="https://app.sniixx.com/.well-known/oauth-protected-resource/mcp"`. Diese Antwort startet bei Claude die Anmeldung.
3. Bei Vercel: keine neue Fehlergruppe an `/mcp`, `/api/mcp/oauth/…` und `/ki` (Claude kann das über das Vercel-MCP nachsehen).

---

## Teil 4 — Selbst testen

### Schritt 8: In Claude (15 Minuten)

1. Auf claude.ai: **Customize** › **Connectors** › **Add** › **Add custom connector**. Name „Sniixx“, Adresse `https://app.sniixx.com/mcp`, die erkannten Einstellungen lassen. Im Gratis-Plan von Claude geht ein eigener Connector.
2. **Connect** → Anmeldung bei Sniixx → Zustimmungsseite. Dort stehen der Name der App, die Seite, auf die es zurückgeht (`claude.ai`), und das Häkchen „Einträge ändern“. **Erlauben.**
3. Neuer Chat: „Was steht diese Woche in meinem Sniixx-Plan?“ Claude ruft das Werkzeug „Trainingsplan“ auf. Dann: „Wie hat sich meine Belastung in den letzten sechs Wochen entwickelt?“
4. Schreibprobe: „Verschieb meine Einheit von morgen auf übermorgen.“ Claude fragt vor der Änderung nach, denn alle schreibenden Werkzeuge sind als verändernd markiert (ausser du hast das Werkzeug in Claude auf „immer erlauben“ gestellt). Danach in der App auf `/plan` nachsehen und die Einheit zurückschieben.
5. In der App unter **KI-Apps**: die Verbindung steht mit „zuletzt …, N Abrufe“. **Trennen** → der nächste Aufruf in Claude verlangt eine neue Anmeldung.

### Schritt 8a: Der Weg eines neuen Kunden (10 Minuten, optional)

Wer über «Connect» in einer KI-App oder über «Kostenlos testen» auf `sniixx.com/mcp` ein Konto anlegt, braucht nur das Konto, die Einwilligung und seine Uhr. Danach steht er auf «KI-Apps» mit «So geht es los», auf jedem Gerät, auch wenn er den Bestätigungslink auf dem Handy öffnet. Die Einrichtung des Coachs bietet die Seite an, sie ist kein Schritt. Erst mit ihr beginnen die 14 Tage des Coachs.

1. In der App abmelden oder ein privates Fenster öffnen. Sonst nimmt die Zustimmungsseite deine bestehende Anmeldung und verbindet dein eigenes Konto.
2. Auf `sniixx.com/mcp` «Kostenlos testen», mit einer zweiten Adresse registrieren, die du lesen kannst.
3. Den Bestätigungslink auf dem Handy öffnen: Einwilligung, danach «KI-Apps». Keine Einrichtung.
4. Dort weder Strava (belegt einen der 10 Plätze) noch deine echte Uhr verbinden.
5. Am Ende das Testkonto unter «Profil» löschen.

### Schritt 9: Mit dem MCP Inspector (5 Minuten, optional)

Anthropics Portal fragt, ob jedes Werkzeug getestet ist, über den Inspector oder als eigener Connector in Claude. Schritt 8 genügt dafür. Wer alle Werkzeuge einzeln sehen will:

```
npx @modelcontextprotocol/inspector
```

Transport „Streamable HTTP“, Adresse `https://app.sniixx.com/mcp`, **Connect** → Anmeldung → **List Tools**.

Claude Code: `claude mcp add --transport http sniixx https://app.sniixx.com/mcp`, dann `/mcp` eingeben und anmelden.

---

## Teil 5 — In die Verzeichnisse

### Schritt 10: Claude-Verzeichnis (30 Minuten, dazu die Prüfzeit)

**Wer:** jeder bezahlte Claude-Plan. **Wo:** [claude.ai/directory/manage](https://claude.ai/directory/manage) → **Submit new** → **MCP connector**. Anthropic führt durch zehn Schritte. Vorher die [Prüfliste](https://claude.com/docs/connectors/building/review-criteria) lesen.

**Nach dem Einreichen:** Anthropic prüft automatisch und listet den Connector zuerst als **Community**. Was besonders nützlich ist, prüft danach ein Mensch für das Label **Verified**. Braucht der Connector eine Anmeldung, fragt der Prüfer dann per Mail nach einem Testkonto (Schritt 12). Den Stand siehst du im Portal. Bei Problemen: `mcp-review@anthropic.com`.

Was in die zehn Schritte gehört:

1. **Connection:** `https://app.sniixx.com/mcp`, eine Adresse für alle.
2. **Tools:** kommen von selbst. Jedes Werkzeug trägt `title`, `readOnlyHint` und `destructiveHint` (ein Test in `web/tests/mcpOauth.test.mjs` hält das fest).
3. **Listing:**
   - Name: `Sniixx`
   - Kurzbeschreibung (höchstens 200 Zeichen), Vorschlag:
     > Your Sniixx training plan, workouts, sleep and HRV in Claude. Ask about your training and adjust your plan. The app and its data are in German.
   - Beschreibung (höchstens 2000 Zeichen), Vorschlag:
     > Sniixx is a training app for endurance and fitness sports from Switzerland: running, cycling, mountain biking, triathlon, Hyrox, fitness, football, motocross and cross-country skiing. It merges data from Garmin, Apple Health, Polar, Wahoo and other sources and keeps a training plan.
     >
     > With this connector, Claude can read your Sniixx account: profile and performance values, training plan, workouts (one entry per real session, even if two devices recorded it), sleep, HRV, resting heart rate and weight, training load, races, nutrition log and what the Sniixx coach remembers.
     >
     > If you allow it when connecting, Claude can also move or change planned workouts, log a workout, a meal or a health metric, manage races, update performance values and send a planned workout to your Garmin watch. Every plan change runs through the same checks as in the app.
     >
     > Data that comes only from Strava is not shared. Requires a Sniixx account. Included in the Sniixx coach subscription; otherwise 7 days free, then CHF 9 per month or CHF 69 per year. The app and its answers are in German.
   - Kategorien: eine bis fünf, die nächste zu Gesundheit und Fitness.
   - Dokumentation: `https://sniixx.com/mcp`
   - Datenschutz: `https://sniixx.com/datenschutz`
   - Support: `info@sniixx.com`
   - Icon: `web/public/marke/sniixx-512.png`
   - Adresse der Seite (Slug): `sniixx`. **Sie bleibt für immer.**
4. **Use cases:** Fragen zu Plan, Trainings und Erholung; Plan ändern; Trainings, Mahlzeiten und Messwerte erfassen. Voraussetzung: ein Sniixx-Konto mit Einwilligung (die Einrichtung des Coachs braucht es nicht), nach 7 Tagen ein Abo (oder der Coach). Liest und schreibt.
5. **Company:** Sniixx Intelligence (Einzelfirma, Inhaber Fynn Zumstein), `https://sniixx.com`, Kontakt `info@sniixx.com`.
6. **Authentication:** Anmeldung nötig, OAuth. **Keine Client-ID und kein Geheimnis eintragen:** Claude registriert sich selbst (Dynamic Client Registration).
7. **Data handling:** die Schnittstelle ist unsere eigene. Personal health data: **ja**. Sponsored content: nein.
8. **Test & launch:** bestätigen, sobald Schritt 8 durch ist. Keine Zugangsdaten ins Portal.
9. **Compliance:** sieben Bestätigungen, alle erfüllt. Kein Geld, keine erzeugten Bilder, keine Anweisungen ans Modell in den Beschreibungen (ein Wächter sperrt Coach-Interna), kein Mitschneiden von Gesprächen (geloggt werden nur eine gekürzte Konto-Kennung, die App, das Werkzeug und die Dauer, keine Inhalte), öffentliche Doku unter `sniixx.com/mcp`.
10. **Review and submit.**

**Ein Prüfpunkt kann haken:** Anthropic verlangt, dass der Server die eigene Schnittstelle aufruft oder eine, die er rechtmässig weiterreicht. „Garmin live“ (`get_live_garmin_data`) läuft über den inoffiziellen Garmin-Login. Wendet Anthropic das ein, fällt das Werkzeug aus dem MCP heraus: ein Eintrag in `web/lib/mcp/werkzeuge.ts`. Die Garmin-Daten aus dem Sync bleiben in den anderen Werkzeugen.

### Schritt 11: ChatGPT (heute ohne Verzeichnis)

**Heute schon:** Jeder Athlet kann Sniixx im Entwicklermodus von ChatGPT verbinden (chatgpt.com im Browser → Einstellungen → Apps → Erweitert → Entwicklermodus). Welche Pläne das können und ob ChatGPT dabei schreiben darf, legt OpenAI fest. `/ki` sagt das so.

**Für das Verzeichnis von ChatGPT** verlangt OpenAI ([Richtlinien](https://developers.openai.com/apps-sdk/app-submission-guidelines)):

- eine bestätigte Identität auf der OpenAI-Plattform, als Person oder Firma, passend zu Name, Website, Datenschutz und AGB;
- ein Projekt ohne EU-Datenresidenz;
- einen Beleg unter `/.well-known/openai-apps-challenge` auf `app.sniixx.com`. Den Text gibt OpenAI vor, die Route baue ich, sobald du ihn hast;
- ein Demo-Konto mit Benutzername, Passwort und Beispieldaten, ohne Registrierung während der Prüfung (Schritt 12).

**Die Hürde:** OpenAI sperrt „Protected health information (PHI)“ und besonders schützenswerte Daten, ausser sie sind für die Funktion der App „strictly necessary“ und der Nutzer hat wirksam eingewilligt. PHI im engen Sinn (HIPAA) betrifft Spitäler und Versicherer in den USA, nicht Sniixx. Gesundheitsdaten nach DSG und DSGVO sind es aber, und ohne sie hat Sniixx keine Funktion. Die Einwilligung holt Sniixx zweimal ein: auf `/einwilligung` und auf der Zustimmungsseite. Ob OpenAI das reicht, zeigt erst die Prüfung. **Empfehlung:** zuerst das Claude-Verzeichnis. ChatGPT vorerst über den Entwicklermodus.

### Schritt 12: Testkonto für die Prüfer (wenn verlangt)

Anthropic fragt nur bei der Prüfung für „Verified“ per Mail, OpenAI immer.

- Ein eigenes Konto, nie deines und nie das eines Athleten: zum Beispiel `pruefung@sniixx.com`, mit Einwilligung und abgeschlossener Einrichtung.
- **Beispieldaten fehlen noch:** Ein Konto ohne verbundene Uhr hat keine Trainings. Ein Saat-Skript für ein solches Konto in der Produktion (wie die Demo der Bildserie, `site/werkzeug/bilder/`) ist nicht gebaut. Ich baue es, wenn eine Prüfung danach fragt.
- Damit Coach und KI-Apps offen bleiben: in der Datenbank `probezeit_frei_dauerhaft = true` für dieses Konto (in einer Transaktion, nie ein Session-`SET`). Es zählt dann wie ein Familienkonto nicht in Finanzen und Kennzahlen.
- Zugangsdaten nur auf dem Weg, den der Prüfer nennt, nie ins Portal.

---

## Was nicht gebaut ist

1. **CIMD** (Client ID Metadata Documents): neuere Apps melden sich lieber so an. Sniixx bietet es bewusst nicht an. Claude fällt dann auf die Registrierung zurück, die läuft. Ein halb gebautes CIMD hätte die Anmeldung gebrochen.
2. **Eigene Adresse `mcp.sniixx.com`** (wie `mcp.athletedata.health/mcp`): Heute gilt `app.sniixx.com/mcp`. Bestehende Verbindungen merken sich die Adresse, ein Wechsel braucht deshalb einen Übergang, bei dem die alte Adresse weiter antwortet.
3. **Doppeltes Abo:** Wer ein Abo für KI-Apps hat und dann den Coach abschliesst, zahlt beides, bis er das kleine Abo im Kundenportal kündigt. `/ki` und `/abo` weisen darauf hin. Eine automatische Kündigung gibt es nicht.
4. **Beschwerden** (`manage_injury`, neu in `main` seit dem 15.11.) sind nicht im MCP. Die KI-App sieht sie nicht und trägt keine ein.
5. **MCP Apps** (eigene Oberflächen in Claude, zum Beispiel ein Wochenplan als Karte) sind nicht gebaut.

## Wo was steht

- `web/lib/mcp/zugang.ts`: Preise, Probezeit, wer Zugang hat
- `web/lib/mcp/lesen.ts`: was die KI-App liest (ohne Strava)
- `web/lib/mcp/werkzeuge.ts`: die Werkzeuge und ihre Beschreibungen
- `web/lib/mcp/oauth.ts`, `oauthRepo.ts`, `oauthEndpunkte.ts`, `autorisieren.ts`, `zustimmung.ts`: die Anmeldung (OAuth 2.1)
- `web/lib/mcp/protokoll.ts`, `endpunkt.ts`, `web/app/mcp/route.ts`: das Protokoll
- `web/app/ki/page.tsx`, `web/app/ki/verbinden/page.tsx`: die Seiten in der App
- `site/app/mcp/page.tsx`, `site/content/mcp.md`: die Seite auf der Website
- Tests: `web/tests/mcpOauth.test.mjs`, `web/tests/mcpAbo.test.mjs`
