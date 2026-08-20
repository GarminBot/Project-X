# Nachpruefung 2026-08-19 — alle Befunde gegen den deployten Stand

Erzeugt aus dem Workflow-Lauf wf_4a263c44-a0c: 15 Pruefgruppen ueber die 21 offenen
F-Befunde des Audits und die 55 dringenden B-Befunde der Gesamtpruefung, danach vier
Skeptiker auf jede Behauptung "behoben" oder "war nie wahr".

| Status | Anzahl |
|---|---|
| gesamt | 101 |
| offen | 90 |
| teilweise | 7 |
| behoben | 0 |
| warNieWahr | 1 |
| messungVeraltet | 3 |
| neu | 25 |

**Null Befunde waren bereits behoben.** Beide Ausgangsdokumente beschrieben den
aktuellen Code — was seither behoben wurde (F-02, F-11, F-15, Cron-Takt), war von
der Nachpruefung ausdruecklich ausgenommen.

## Reihenfolge

Sortiert nach Dringlichkeit, dann nach Status.


---

### B-01 — Kein Passwort-Reset, keine E-Mail-Verifizierung — im ganzen Projekt existiert kein E-Mail-Versand

**Status:** OFFEN  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** Umbau: eine neue Abhaengigkeit (E-Mail-Dienst), eine neue Tabelle fuer einmalige Tokens, zwei neue Routen (reset-request, reset-confirm) plus UI auf /login. Halber bis ganzer Tag.

**Beleg:** app/api/auth/ enthaelt weiterhin exakt vier Routen (koerperdaten, login, logout, signup). Grep ueber package.json, lib/, app/, components/ nach nodemailer|resend|sendgrid|postmark|mailgun|smtp|@aws-sdk/client-ses|mailersend|brevo: NULL Treffer. app/api/auth/signup/route.ts:27-32 legt Konto, Profil und Sitzungs-Cookie in einem Zug an: `const passwordHash = await hashPassword(password); const [user] = await db.insert(users)...; await db.insert(athleteProfiles).values({ userId: user.id }); const token = await createSessionToken(...); await setSessionCookie(token);` — keine Bestaetigung, kein Token, keine Verifizierung. Einziger Loeschpfad bleibt lib/repo.ts:3259 deleteUserCompletely mit dem einzigen Aufrufer lib/adminActions.ts:116 hinter requireAdmin.

Vollstaendig bestaetigt am aktuellen Code, unveraendert seit dem Audit. Beleg ist reines Code-Lesen, also von der Deploy-Luecke nicht betroffen. Es gibt keinen E-Mail-Kanal, an den man einen Reset ueberhaupt haengen koennte — der Befund beschreibt keine fehlende Route, sondern eine fehlende Infrastruktur. Ein Tippfehler in der E-Mail oder ein vergessenes Passwort bedeutet Kontoverlust ohne jeden Weg zurueck; verschaerfend wirkt die 30-Tage-Sitzung (lib/auth.ts:10), die den Verlust erst spaeter sichtbar macht.

---

### B-02 — Registrierung und Login ohne Missbrauchsschutz; jedes neue Konto bekommt sofort 5 $ Modellbudget

**Status:** OFFEN  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** Zwei Riegel, beide in der DB statt im Prozessspeicher: Fehlversuchszaehler pro E-Mail+IP und Registrierungs-Drossel pro IP (eine Tabelle, eine Migration, je ~30 Zeilen). Einladungscode fuer die erste oeffentliche Phase: eine Spalte plus eine Pruefung in signup, unter einer Stunde.

**Beleg:** app/api/auth/login/route.ts (33 Zeilen gesamt): Zeile 20-23 `const user = await findUserByEmail(email); if (!user || !(await verifyPassword(...))) return ... 401` — kein Zaehler, keine Sperre, keine Verzoegerung. app/api/auth/signup/route.ts:23-25 prueft nur die doppelte E-Mail; Zeile 11 verlangt `password: z.string().min(8)` ohne weitere Anforderung. lib/budget.ts:17 `export const BUDGET_USD = Number(process.env.COACH_BUDGET_USD || "5")`, Zeile 19 TAGES_LIMIT_NACHRICHTEN = 20. proxy.ts:15 laesst "/api/auth/" als PUBLIC_PREFIX ungefiltert durch. Grep nach ratelimit|fehlversuch|lockout|login_attempt|throttl|einladungscode|invite ueber lib/, app/, proxy.ts, db/schema.ts: nur Garmin-Watch-Push-Treffer (lib/repo.ts:2143 ff., db/schema.ts:1580 watchPushAttempts), kein einziger Login-/Signup-Zaehler. lib/usage.ts exportiert nur leseKostenlage(userId) — es gibt keine globale Kostenobergrenze.

Code-Teil vollstaendig bestaetigt und seit dem Audit unveraendert. Die Gegenpruefung hat recht mit ihrer Korrektur: lib/auth.ts:23 nutzt bcrypt mit Kostenfaktor 12, ein schnelles Offline-Raten ist damit ausgeschlossen — das reale Risiko ist Credential-Stuffing plus die CPU-Last pro Versuch. Die schaerfere Haelfte ist die Kostenflanke, und die ist unbestritten: BUDGET_USD gilt pro Konto, ein Konto entsteht mit einem einzigen POST, und eine globale Obergrenze existiert nirgends. ACHTUNG zur Zahl im Befundtext: die "~30 $ heutigen Gesamtkosten" sind eine Produktionsmessung am ALTEN Codestand (vor dem Push um 04:23 UTC) — die Groessenordnung der Flanke muss nach ein paar Tagen am neuen Stand neu beziffert werden. Die Aussage "kein Schutz vorhanden" bleibt davon unberuehrt.

---

### B-03 — Keine Datenschutzerklaerung, keine Einwilligung; der Nutzer kann sein Konto weder loeschen noch exportieren

**Status:** OFFEN  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** Gestaffelt: (1) Datenschutzseite plus Checkbox in Schritt 1 — eine Seite, ein Feld im Zod-Schema, ~1 h; (2) Loesch-Knopf auf /profil — deleteUserCompletely existiert, nur eine Action ohne requireAdmin plus Bestaetigungsdialog, ~1 h; (3) JSON-Export derselben Tabellen, halber Tag.

**Beleg:** `find app components -iname '*datenschutz*' -o -iname '*privacy*' -o -iname '*impressum*' -o -iname '*agb*' -o -iname '*terms*'`: 0 Treffer. Grep ueber app/ und components/ nach datenschutz|nutzungsbedingungen|einwilligung|privacy polic|impressum: ein einziger Treffer, app/api/connections/polar/callback/route.ts (Code-Kommentar zu Polar-Scopes). app/api/auth/signup/route.ts:8-12 prueft per Zod nur name, email, password — kein Einwilligungsfeld; app/login/page.tsx enthaelt kein checkbox|einwillig|akzept|zustimm. Loeschen: lib/repo.ts:3259 deleteUserCompletely, einziger Aufrufer lib/adminActions.ts:116 hinter requireAdmin (10 requireAdmin-Aufrufe in der Datei). Auf /profil existiert nur app/profil/page.tsx:284 deleteMemoryEntryAction (einzelne Gedaechtnis-Eintraege) und Zeile 411 ResetCoachButton -> lib/actions.ts:709 resetCoachKnowledgeAction (Coach-Wissen, nicht das Konto). Kein Export-Endpunkt in app/api.

Vollstaendig bestaetigt am aktuellen Code, unveraendert seit dem Audit, reines Code-Lesen. Erhoben werden Gesundheitsdaten (Schlaf, HRV, Ruhepuls, Gewicht, Mahlzeiten), Kalendertitel und OAuth-Tokens zu Fremdkonten; verarbeitet wird bei Anthropic und OpenRouter/DeepInfra. Der Nutzer erfaehrt bei der Registrierung nichts davon und hat keinen Selbstbedienungsweg heraus. Fuer einen oeffentlichen Start in CH/EU ist das ein Startblocker unabhaengig von der Codequalitaet — und der billigste Teil davon ist schon fertig: deleteUserCompletely existiert und die Kaskade ist laut Projekthistorie nachweislich vollstaendig, es fehlt nur der Knopf ohne requireAdmin.

---

### B-11 — Der Hintergrund-Takt haengt allein an einem externen, nicht versionierten Cron-Dienst

**Status:** OFFEN  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** Watchdog klein (eine Pruefung auf lastBackgroundCheckAt-Alter plus eine Meldung); der Takt selbst zurueck ins Repo ist ein Umbau (bezahlter Vercel-Plan oder pg_cron in Supabase)

**Beleg:** web/vercel.json (8 Eintraege, JEDER 1x/Tag: "0 6 * * *", "0 9 * * *", "0 10 * * *", "30 5 * * *", "0 18 * * *", "30 3 * * *", "30 11 * * *", "30 19 * * *"); app/api/cron/activity-check/route.ts:15-16 "Ausgeloest von einem EXTERNEN Cron-Dienst alle 10 Minuten (DEPLOYMENT.md Abschnitt 13). Sie ist der einzige Zeitplan, den es braucht"; app/api/cron/activity-check/route.ts:89 als einziger Schreiber von lastBackgroundCheckAt (grep ueber lib+app bestaetigt)

Reines Code-Lesen, von der Deploy-Luecke nicht betroffen — Befund haelt unveraendert. Die heute ergaenzten plan-review-2/-3 aendern daran nichts: sie sind zwei ZUSAETZLICHE Tagesrouten, kein kuerzerer Takt. Der 10-Minuten-Tick, der runDueProactiveWork traegt (Morgengruss, Alarm, Post-Workout, Naehrstoff, geplante Erinnerungen, Plan-Batch-Abholung, Uhr-Aufholnetz), existiert nur ausserhalb des Repos. Eine Korrektur am Befundtext: .github/ hat sehr wohl existiert und wurde in fc6592d entfernt (git log --all -- .github) — die Aussage der Auftragsbeschreibung "weder auf der Platte noch in der Historie" trifft nur die Platte. Fuer den Status irrelevant. Live gegengeprueft (Produktion, read-only): athlete_profiles.last_background_check_at der vier Konten steht auf 04:10 / 04:20 / 04:31 / 04:40 UTC — der externe Pinger laeuft also derzeit im 10-Minuten-Takt. Das entschaerft den Befund nicht, es zeigt nur, dass der Ausfall noch nicht eingetreten ist; ein Watchdog fehlt weiterhin.

---

### B-12 — Cron-Schleife arbeitet Athleten sequenziell ab — pro Tick kommt real EIN Athlet dran

**Status:** OFFEN  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** Umbau: Athleten in Gruppen ueber Promise.allSettled, oder Fan-out (Tick liest faellige IDs, stoesst pro Athlet /api/internal/proactive an) — je eigene Invocation mit eigenem Budget

**Beleg:** app/api/cron/activity-check/route.ts:61-107 (`for (const userId of userIds)` mit `await budget.miss(...)`, kein Promise.allSettled), :65-68 `if (!budget.reichtNoch()) { deferred++; continue; }`, :47 `TIME_BUDGET_MS = 50_000`; app/api/cron/morning-briefing/route.ts:28 `TIME_BUDGET_MS = 45_000` gegen lib/cronBudget.ts:106 `BEDARF_MODELLNACHRICHT_MS = 32_000`; lib/cronBudget.ts:74-75 `gemessen ? Math.max(maxGemessen * ZUSCHLAG, MINDEST_RESERVE_MS) : startBedarfMs`

Code unveraendert, und die Gegenpruefung hat recht: BEDARF_SYNC_MS ist nur der Startwert (cronBudget.ts:74-75), danach zaehlt maxGemessen*1.4. Neu ist, dass ich das Ergebnis auf dem HEUTE deployten Stand messen konnte: die vier last_background_check_at-Werte stehen exakt 10 Minuten auseinander (04:10 / 04:20 / 04:31 / 04:40 UTC). Wuerden mehrere Athleten pro Tick durchlaufen, laegen ihre Zeitstempel innerhalb derselben Minute — es ist also genau EINER pro Tick, nicht die im Befund geschaetzten drei. Volle Runde bei 4 Athleten damit 40 Minuten; bei 10 Nutzern ~100 Minuten, was das 4-Stunden-Morgenfenster (lib/engines/settings.ts wakeFensterStunden/wakeMorgenEndeStunde) frueher reisst als im Befund angenommen. Der Morgenpfad ist zusaetzlich der engste: 45_000 Budget bei 32_000 Startbedarf laesst im ersten Durchgang nur einen Start zu, und nach einem 28-s-Durchgang ist reserve = 39_200 > Restzeit, also endet die Schleife dort.

---

### B-14 — Chat-Aufrufe laufen in die eigene Frist und enden fuer den Athleten in einer Entschuldigung

**Status:** OFFEN  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** klein bis mittel — die Frist selbst ist eine Zeile, der tragende Teil steckt in NEU-messenger-frist

**Beleg:** lib/llm/aufruf.ts:76 `OPENROUTER_FRIST_MS = 35000`, angewendet in lib/llm/chatAufruf.ts:347 `setTimeout(() => abbruch.abort(), fristMs(OPENROUTER_FRIST_MS))`; chatAufruf.ts:514 "KEIN Rueckfall auf Claude mehr (18.08.)" und :527 `throw new AnbieterNichtErreichbar(...)`; lib/llm/rueckfall.ts:175 "Das hat gerade zu lange gedauert. Schick die Frage nochmal"

Die Zahl im Beleg (23 von 83, AUDIT:86) ist veraltet — sie mass den alten Stand mit OPENROUTER_FRIST_MS=20000. Ich habe deshalb auf dem HEUTE deployten Stand neu gemessen (api_usage, label='chat', created_at >= 2026-08-19 04:23 UTC): 25 Aufrufe, davon 15 mit fallback_grund='timeout' — 60 %, also schlechter statt besser. Erfolgreiche Aufrufe brauchten 7.4 / 11.6 / 17.3 / 18.9 / 19.6 / 20.6 / 21.4 / 24.5 / 24.5 / 24.9 s, die abgebrochenen clustern bei 24.3-25.2 s. athlete_profiles.coach_last_turn eines Kontos traegt woertlich "Runde 1: deepseek/deepseek-v4-flash-0731 hat innerhalb der Frist nicht geantwortet. | Rueckfall: ... ist gerade nicht erreichbar" — der Athlet hat die Entschuldigung also real bekommen. Einschraenkung, ehrlich: die 25 Aufrufe stammen aus einem 20-Minuten-Fenster und von einem Konto, das ist eine Stichprobe, keine Woche. Die Ursache ist aber nicht stichprobenabhaengig, sondern Arithmetik — siehe NEU-messenger-frist. Der Kostenteil des Befunds ist dagegen erledigt: die Timeout-Zeilen kosten jetzt 0.0000 $.

**Neu zu messen:** Nach der Korrektur des Messenger-Zeitbudgets erneut: Anteil fallback_grund='timeout' an label='chat' ueber 7 Tage, getrennt nach Kanal (athlete_profiles.coach_last_turn->>'channel'), plus p50/p95 der duration_ms der ERFOLGREICHEN Aufrufe als Kalibriergrundlage.

---

### B-20 — renderGarminAktuell behauptet "Laut Garmin gerade" ohne jede Altersprüfung des Schnappschusses

**Status:** OFFEN  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** klein — eine Datumsprüfung am Anfang von renderGarminAktuell, ~15 Zeilen in einer Datei. Keine Migration, kein Aufrufer muss angefasst werden.

**Beleg:** lib/garminMetrics.ts:1362 `export function renderGarminAktuell(snap: GarminSnapshot | null): string {` — die Funktion liest bis Zeile 1408 ausschliesslich Messfelder. Grep nach `snap.date` in der ganzen Datei liefert GENAU EINEN Treffer: Zeile 1104, und der gehört zur Schwesterfunktion renderGarminSnapshot (`const wann = typeof snap.date === "string" && ... ? ` (${snap.date})` : ""`). Zeile 1406: `if (zaehler.length) teile.push(\`bisher heute (Zwischenstand) ${zaehler.join(", ")}\`)`. Zeile 1408: `return teile.length ? \`Laut Garmin gerade: ${teile.join(", ")}\` : ""`. Quelle lib/repo.ts:3494-3502 `getLatestGarminSnapshot`: `.orderBy(desc(garminMetrics.date)).limit(1)` ohne Untergrenze. Aufruf unbedingt in lib/coach.ts:964 `const garminJetzt = renderGarminAktuell(garmin ?? null);`

Befund und Gegenprüfung halten beide, Zeile für Zeile nachgelesen. Der Kontrast ist der eigentliche Beweis: die Nachbarfunktion 260 Zeilen darüber HAT die Datumsklammer samt Begründungskommentar — das Problem ist an einer Stelle gesehen und gelöst worden, an der anderen nicht. Ergänzend geprüft: `GarminSnapshot` führt `date: string` als erstes Feld (lib/garminMetrics.ts:75), und `upsertGarminSnapshot` (repo.ts:3479) legt genau dieses Objekt als payload ab — das Datum steht also zur Verfügung, der Fix ist ohne Schema-Änderung machbar. Kein Produktionsbezug im Beleg, vom 04:23-Deploy also unberührt.

---

### B-21 — Kein Sperrmechanismus vor dem Sync — parallele Läufe verbrauchen dasselbe WHOOP-Einweg-Refresh-Token

**Status:** OFFEN  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** mittel — bedingtes UPDATE auf connections (Spalte last_synced_at existiert, keine Migration), aber an drei Einsprungspunkten statt einem: syncAllProviders-Schleife, syncEinzeln und der WHOOP-Webhook.

**Beleg:** lib/sync.ts:532 `if (!opts.force && !isStale(conn.lastSyncedAt)) continue;` — reines Lesen; quittiert wird erst am Ende, lib/sync.ts:215 `await markConnectionSynced(userId, "whoop");`. Das Einweg-Token wird bei lib/sync.ts:163 `const refreshed = await refreshWhoopToken(decrypt(connection.refreshTokenEnc));` verbraucht (Warnung dazu in lib/whoop.ts:70-72). Gleichzeitige Auslöser bestätigt: app/page.tsx:68 (`after(() => syncAllProviders)`), lib/proactive.ts:224 (`await syncAllProviders(userId, { force: false })` bei lastBackgroundCheckAt > MAX_SYNC_GAP_MS), app/api/cron/activity-check/route.ts:72, lib/actions.ts:293.

Befund hält und ist SCHÄRFER als beschrieben. Zwei weitere Pfade rufen `syncWhoopForUser` DIREKT auf und umgehen `isStale` damit vollständig: app/api/webhooks/whoop/route.ts:78 und lib/actions.ts:178 (`syncEinzeln("whoop", syncWhoopForUser)`). Eine Reservierung, die nur in `syncAllProviders` sitzt, würde genau diese beiden nicht abdecken — sie gehört in die einzelnen Syncer oder um sie herum. Suunto hat dasselbe Muster (lib/sync.ts:409-419). Beleg ist reines Code-Lesen, vom Deploy-Versatz unberührt.

---

### B-22 — Kein einziger Anbieter-fetch hat ein Zeitlimit — ein hängender Anbieter reisst den Hintergrundlauf mit

**Status:** OFFEN  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** Zeilen, aber über sechs Dateien verteilt: AbortSignal.timeout an ~17 fetch-Aufrufe, bei Garmin zusätzlich in garminRawGet/garminRawGetAny. Optional ein Zeitbudget pro Anbieter in der Schleife (lib/sync.ts). Keine Migration.

**Beleg:** Messung am aktuellen Stand reproduziert (fetch-Vorkommen / Abort-Vorkommen / "timeout"): lib/strava.ts 3/0/0, lib/whoop.ts 3/0/0, lib/oura.ts 3/0/0, lib/polar.ts 4/0/0, lib/suunto.ts 2/0/0, lib/garminConnect.ts 2/0/0. `grep -rn "setGlobalDispatcher|undici" lib/ app/` über alle .ts/.tsx: 0 Treffer — es gilt Nodes Standard von 300 s. Sequenzielle Schleife lib/sync.ts:529-556; `fuelleSchwellenAuf` (:565) und `sendPostWorkoutFeedback` (:574) stehen NACH der Schleife.

Befund und Gegenprüfung halten vollständig; ich habe die Messung selbst nachgefahren, nicht übernommen. Der Kern ist, dass das try/catch pro Anbieter (lib/sync.ts:534-556) den Fall gerade NICHT abdeckt: ein harter Vercel-Abbruch umgeht jedes catch, die Sync-Spur bleibt dann leer und die Post-Workout-Rückmeldung fällt aus — also genau in dem Moment, in dem etwas klemmt. Die Messung ist eine Code-Messung (grep über Dateien), keine Produktionsmessung; sie ist vom 04:23-Deploy nicht betroffen.

---

### B-23 — Apple-Health-Ingest schreibt Messwerte ohne jede Plausibilitätsprüfung in dieselbe Tabelle, die das Coach-Werkzeug streng validiert

**Status:** OFFEN  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** klein — LIMITS aus lib/healthLogTool.ts nach lib/repo.ts ziehen und in upsertHealthMetrics für jede Quelle anwenden (eine Stelle, kein künftiger Schreibpfad kann sie vergessen), plus die verworfenen Werte in der Ingest-Antwort melden.

**Beleg:** app/api/connections/apple-health/ingest/route.ts:49-55 `numberParam` prüft nur `Number.isFinite(value)`; :95-98 übernimmt sleepHours/restingHr/hrv/bodyBattery unverändert; :134 `if (hatMesswert) await upsertHealthMetrics(userId, "Apple Health", [item]);`; derselbe ungeprüfte Weg im App-Payload-Pfad :388. lib/repo.ts:1446-1511 `upsertHealthMetrics` enthält NUR die Ruhepuls-Methodenlogik (:1481-1486), keine einzige Bereichsprüfung. Gegenstück: lib/healthLogTool.ts:58-66 `LIMITS` (sleepHours 0-24, restingHr 25-120, hrv 5-250, weightKg 25-300, stressScore 1-10), Ablehnung mit Rückfrage. lib/appleHealthPayload.ts:172-178 `inStunden` gibt bei leerer Einheit den Rohwert zurück (`return wert; // hr / h / hour / leer`).

Befund hält, und die Korrektur der Gegenprüfung ist zutreffend — ich habe sie nachgelesen: `upsertHealthMetrics` arbeitet mit `coalesce(neu, alt)` (repo.ts:1498-1508), ein späterer non-null-Wert überschreibt also sehr wohl; unmöglich ist nur das LÖSCHEN (`deleteManualHealthMetric`, repo.ts:1289-1297, trifft ausdrücklich nur MANUAL_SOURCE). Die zweite Relativierung stimmt ebenfalls: "Apple Health" steht in der Standard-Quellenreihenfolge weit hinten, bei einem Uhr-Nutzer gewinnt feldweise das Gerät. Voll durchschlagen tut der Ausreisser damit bei Athleten OHNE Uhr — genau der Zielgruppe dieses Wegs. Dringlichkeit bleibt hoch, weil der Fix billig ist und die Blast Radius (Tagesform, Überlastung, Alarm, Coach-Kontext) breit.

---

### B-29 — 3:1-Zyklus: Volumenstaffelung fehlt im Kontext, und in der Deloadwoche stehen zwei gegenteilige Volumenvorgaben im selben Block

**Status:** OFFEN  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** Umbau: Kontext-Zeile mit MESOCYCLE_PHASES-Staffelung ergaenzen (framework.ts), Prompt-Satz phasePlan.ts:225 umformulieren, Offset zwischen derivedMesocycleWeek und zyklusLage angleichen, 52-Wochen-Test. Vier Dateien, keine Migration.

**Beleg:** lib/framework.ts:523 `— Phase: ${phase.label}, ${phase.focus}` gegen lib/framework.ts:451 `DELOADWOCHE (Zyklus ${z.zyklus} ist zu Ende). Volumen um 30-35 % senken`; lib/plan.ts:181-186 resolveCurrentPhase liefert das Modell-Label; lib/phasePlan.ts:225 `NICHT anhand einer starren 4-Wochen-Rotation`.

REPRODUZIERT gegen den echten Code (buildFrameworkContext, Mitgliedschaftswoche 11, amateur, ohne planPhaseLabel): der Block enthaelt woertlich BEIDES — 'Phase: HIT-Block, 70–80 % Volumen, bis 5 HIT-Einheiten' und 'DELOADWOCHE (Zyklus 3 ist zu Ende). Volumen um 30-35 % senken'. Der Widerspruch steht am aktuellen HEAD unveraendert. ZWEI KORREKTUREN AN DER GEGENPRUEFUNG, die ich selbst nachgemessen habe: (1) Ihre Korrektur 1 traegt NICHT. Ich habe buildFrameworkContext fuer eine NORMALE Woche laufen lassen (Woche 5, kein Deload) — aus zyklusLage erscheint dort GAR NICHTS. wocheImZyklus wird in lib/zyklus.ts:73 gerechnet und ist per grep nirgends gerendert (nur zyklus.ts:53/73/82), z.zyklus steht ausschliesslich im Deload-Satz. Die Zyklusposition ist also NICHT 'fuer jeden Athleten im Kontext', sondern nur im Deload-Fenster. (2) Ihr Zusatzfund framework.ts:375 `?? mesocyclePhase(1, level)` ist ueberschaetzt: ich habe alle 13 buildAthleteContext-Aufrufer geprueft (coach route, briefing, chatbot, healthAlert, meal, nutrition, nutritionStore, plan.ts:884, planRoll, sync, measure x2) — jeder reicht currentPhase aus resolveCurrentPhase durch, und die Funktion gibt nie null zurueck. Der Zweig ist heute unerreichbar, also eine latente Falle, kein aktiver Fehler. Ihre Korrektur 2 haelt dagegen: betroffen sind nur Athleten ohne planPhaseLabel.

---

### B-30 — Volumensprung wird an drei von vier Stellen nach Gesamtminuten statt nach muskuloskelettaler Last gerechnet

**Status:** OFFEN  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** Zeilen: drei Stellen auf volumenSprungMskPct umstellen (beide Aufrufer haben type und avgHr bereits zur Hand), plus ein Test mit dem obigen Fall. Eine Datei plus engines/state.ts.

**Beleg:** lib/overload.ts:395-396 `diese += a.durationMin` / `vorige += a.durationMin` (flagWochenRueckblick), lib/overload.ts:446-447 `thisWeek += a.durationMin` (loadOverloadVerdict), lib/engines/state.ts:218 `reduce((s, a) => s + a.durationMin, 0)`; volumenSprungMskPct (lib/trainingLoad.ts:180) hat per grep genau einen Aufrufer: lib/coach.ts:2233.

Alle vier Stellen am HEAD bestaetigt, Gegenpruefung haelt (es sind drei abweichende Stellen, nicht zwei). NUMERISCH REPRODUZIERT mit dem echten volumenSprungMskPct: Vorwoche 300 Min Lauf, diese Woche 240 Min Lauf + 180 Min Rad -> roh +40 %, MSK +16 %. Die Schwelle ist VOLUME_JUMP_PCT = 10 (overload.ts:83) — der Rohweg flaggt, der MSK-Weg auch, aber mit halbem Abstand; bei etwas mehr Rad kippt es vollstaendig. Aufrufer bestaetigt: loadOverloadVerdict -> app/api/cron/plan-review/route.ts:88, weeklyVolumeJump -> lib/engines/state.ts:152 (Decision Engine, Gesundheitsalarm, /admin). ZUSATZ ZUM UMFELD: die Planpflege laeuft seit heute dreimal taeglich (vercel.json 03:30/11:30/19:30 UTC). Die Neuplanungs-Kosten bleiben durch die 20-Stunden-Sperre (lib/plan.ts:410 `hoursSinceLast >= 20`) auf einmal pro Tag gedeckelt — das falsche Urteil erreicht Decision Engine, Alarm und /admin aber jetzt bei jedem der drei Laeufe.

---

### B-31 — Das Gate der Morgennachricht hat zwei Eingaenge hart auf den harmlosen Wert verdrahtet

**Status:** OFFEN  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** Zeilen: zwei Werte in briefing.ts aus engineState ableiten statt zu setzen. Optional die Pausenschwelle als benannte Konstante.

**Beleg:** lib/briefing.ts:334 `returnToTraining: false,` und lib/briefing.ts:342 `phase: "aufbau",` — gegenueber lib/coach.ts:1634 `const returnToTraining = pauseTage != null && pauseTage >= RETURN_TO_TRAINING_TAGE` und lib/coach.ts:1649 `const zyklusphase: Zyklusphase = taperPhase !== "keiner" ? "taper" : "aufbau"`.

Am HEAD unveraendert. Wirkung am Code bestaetigt: lib/gating.ts:289 `if (e.returnToTraining)` ist einer von nur zwei Triggern, die ueberhaupt eine lockere Einheit anfassen duerfen, und lib/gating.ts:332 `if (e.phase === "taper" && tsb != null)` ist der einzige Zweig, in dem TSB primaer steuert — beide sind fuer die Morgennachricht per Konstruktion tot. Der Fix ist tatsaechlich billig: engineState traegt activities (lib/engines/state.ts:183) und races (:185) bereits, es sind zwei Zeilen. WICHTIG FUER DIE EINORDNUNG: briefing.ts wurde seit dem 18.08. dreimal angefasst (45ef583, 35f8956, 5d15ec5), aber `git log -p` ueber die beiden Gate-Eingaben zeigt keinen einzigen Treffer — die Stelle ist von den neunzehn Commits nicht beruehrt worden. Nebenbefund ebenfalls bestaetigt: lib/coach.ts:299 `RETURN_TO_TRAINING_TAGE = 14` gegen lib/plan.ts:381 `pauseTage >= 7`; die 7 beantwortet aber, wie der Befund selbst sagt, eine andere Frage (wann neu geplant wird) und ist dort auch so kommentiert.

---

### B-36 — RED-S-Screening (6.1/6.2) existiert nur als Prompt-Prosa — keine Mustererkennung, keine Progressionssperre

**Status:** OFFEN  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** Umbau: neues Modul analog lib/overload.ts mit 14-28-Tage-Zaehlern (Zufuhr unter Bedarf, Naechte unter Norm, Gewichtstrend, TSB bei nicht steigender Last), Urteil in den Kontext, plus die Progressionssperre als Prompt-Zustand. Keine Migration noetig, die Felder existieren.

**Beleg:** grep nach RED-S ueber lib/ (ohne frameworkDoc.ts) liefert ausschliesslich Prompt-Text (lib/coach.ts:439, :462), Werkzeug-Schlagworte (lib/coachTools.ts:126) und Kommentare — keine rechnende Funktion. lib/garminCatalog.ts:1109 haelt es selbst fest: 'Ein schnell fallendes Gewicht ist ein RED-S-Warnzeichen — eine automatische Pruefung darauf gibt es noch nicht.'

Gegenpruefung bestaetigt und nachgeprueft. Die drei Einzelbelege stimmen am HEAD: lib/nutrition.ts:88 `const meals = await getMealsForDay(userId, start, end)` ist ein reiner Tages-Check ohne jeden Mehrtages-Zaehler; lib/alerts.ts:114-117 nimmt `const heute = days[0]` gegen die Baseline, also ebenfalls einen Einzeltag; ein Modul analog zu overload.ts fehlt in der vollstaendigen lib/-Liste (109 Dateien geprueft, kein reds/energie-Modul). Die in 6.2 verlangte Progressionssperre ist ebenfalls nicht da: lib/phasePlan.ts:211 und :218 fordern unverandert '+10 % gegenueber der Vorwoche' bzw. 'steigert hoechstens um 10 %', ohne jeden Zustand, der das auf 0 setzt. Die Rohdaten liegen dagegen vor (weight_kg wird laut garminCatalog.ts:1081 aus Garmin befuellt, Gewichtstrend ueber 30 Tage in lib/garminWeekly.ts).

---

### B-39 — Der Planungshorizont ist hart auf 14 Tage verdrahtet — eine Repraesentation ueber Monate existiert nirgends

**Status:** OFFEN  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** Umbau: neue Ebene zwischen Wettkampf und Wochenplan (Tabelle season_blocks o.ae. mit Migration), einmalig rueckwaerts vom A-Renntag erzeugt, als Vorgabe in den Plan-Kontext. Der 14-Tage-Plan selbst bleibt unangetastet.

**Beleg:** web/lib/planRollTage.ts:17 `export const FENSTER_TAGE = 14;` (und :16 GENAUE_TAGE = 7); web/lib/phasePlan.ts:294 'Erstelle aus dem Athletenkontext einen datierten Plan fuer 14 Tage ab ${todayIso}'; web/lib/calendar/write.ts:29 SCHREIB_FENSTER_TAGE = 14; web/lib/plan.ts:666 `MacroWeekOutlook`. `grep -c pgTable db/schema.ts` = 21, `grep -in 'season|makro|saison'` findet als einziges Feld athlete_profiles.planMacroOutlook (db/schema.ts:185, drei bis vier Wochen).

Vollstaendig bestaetigt am aktuellen Code, und der Rollvorgang aendert daran nichts: bestimmeRollTage sucht Luecken nur bis `fensterEnde = shiftIsoDate(today, FENSTER_TAGE - 1)` (planRollTage.ts:101) — der Horizont waechst taeglich mit, aber er wird nicht laenger als 14 Tage. Zwischen diesem Fenster und einem A-Ziel in 135 Tagen liegt weiterhin nur der auf 3-4 Wochen begrenzte, gespeicherte Ausblick. Die Korrektur der Gegenpruefung (macroOutlook wird persistiert, plan.ts:1164-1169) trifft zu und aendert die Aussage nicht. Nur der Produktionsteil des Belegs ('max(date) bei den vier Athleten 12/12/13/29 Tage voraus') hat den alten, nicht-rollenden Stand gemessen — fuer die Aussage entbehrlich, weil die Obergrenze code-seitig ist.

---

### B-44 — Der Makro-Ausblick verfaellt rechnerisch auf null — und seit dem Deploy von heute kann er das tatsaechlich erreichen

**Status:** OFFEN  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** mittel: entweder buildMacroOutlook aus Datum und Struktur ableiten statt aus einer gespeicherten Momentaufnahme (dann kann er nicht altern), oder den Roll-Lauf Phase und Ausblick mitfuehren lassen — er hat den vollen Kontext bereits (planRoll.ts:140, compact:false). Ein bis zwei Dateien, keine Migration.

**Beleg:** web/lib/plan.ts:766-783 buildMacroOutlook: `const elapsed = anchor ? Math.max(0, Math.floor((today - anchor)/(7*24*3600_000))) : 0`, danach `.map(w => ({...w, weekOffset: w.weekOffset - elapsed})).filter(w => w.weekOffset > 0)`. Uebrig bleibt in jedem Fall nur `[{ weekOffset: 0, label: currentPhase.label, focus: currentPhase.focus }, ...upcoming]`. web/lib/plan.ts:286 `export const PLAN_MAX_AGE_DAYS = 21;`. web/lib/planRoll.ts: `grep -c 'recordRegenerationOutcome|planPhaseLabel|planMacroOutlook'` = 0; die Datei schreibt ausschliesslich `setPlannedWorkout` (planRoll.ts:207 und :295).

Unveraendert im Code, und die Dringlichkeit ist heute GESTIEGEN statt gesunken: PLAN_MAX_AGE_DAYS=21 stammt aus Commit 713240c vom 18.08., der bis heute 04:23 UTC nicht in Produktion war. Der Befund beschrieb also eine Lage, die erst jetzt echt ist. Bei drei gespeicherten Eintraegen (weekOffset 1,2,3) bleiben nach 7 Tagen zwei, nach 14 einer, ab 21 Tagen keiner — dann zeigt /plan unter 'Ausblick bis 4 Wochen' nur noch die eine Kachel aus currentPhase, und dieses Phasenlabel ist selbst bis zu 21 Tage alt. Der taegliche Rollvorgang heilt das nicht: er ruehrt planPhaseLabel und planMacroOutlook nachweislich nicht an (0 Treffer), sein Auftrag lautet ausdruecklich 'Der Plan oben steht bereits. Aendere daran NICHTS'. Der Produktionsbeleg im Befundtext ('Taper-Ende Linden' bei 0978a520) ist eine Momentaufnahme vom alten Stand und fuer die Aussage entbehrlich — die Rechnung steht im Code.

---

### B-48 — Login ohne jeden Brute-Force-Schutz — kein Zaehler, keine Sperre, keine Verzoegerung

**Status:** OFFEN  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** Migration noetig: Tabelle fuer Fehlversuche (E-Mail + IP, Zeitfenster), dazu je ~20 Zeilen in login- und signup-Route. Der Prozessspeicher taugt nicht, weil jede Vercel-Invocation einen eigenen hat.

**Beleg:** web/app/api/auth/login/route.ts:11-33 — der komplette POST-Handler ist: Zod-Parse, `const user = await findUserByEmail(email); if (!user || !(await verifyPassword(password, user.passwordHash))) { return Response.json({ error: "E-Mail oder Passwort ist falsch." }, { status: 401 }); }`. Keine Zaehlung, kein 429, kein Retry-After. Grep ueber app/, lib/, proxy.ts und db/ nach `rate.?limit|throttle|failedLogin|failed_login|lockout|brute.?force|login_attempt`: nach Abzug der Anbieter-Rate-Limits (Garmin/Strava/OpenRouter, z.B. lib/sync.ts:127) NULL Treffer fuer den eigenen Login. web/app/api/auth/signup/route.ts:14-48 ebenso ohne Sperre. web/proxy.ts:57-66 prueft ausschliesslich das Session-Cookie und drosselt nichts.

Rein durch Code-Lesen belegt, also von der Produktions-/Deploy-Luecke des 18.08. nicht betroffen. Der Befund und seine Gegenpruefung halten unveraendert stand: gegen eine bekannte E-Mail laesst sich unbegrenzt durchprobieren, und bcrypt mit Kostenfaktor 12 (lib/auth.ts:23) macht jeden Versuch zu ~250 ms Active CPU auf Rechnung des Betreibers. Verstaerkt wird das durch B-54 (409 im Signup verraet, welche Adresse ein Konto hat) — erst Adressen ernten, dann unbegrenzt raten.

---

### B-49 — Kein Passwortwechsel, kein Zuruecksetzen, kein Sitzungswiderruf — bei 30 Tagen Cookie-Laufzeit

**Status:** OFFEN  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** Gestaffelt: (1) Passwort aendern mit Alt-Passwort-Eingabe — eine Route plus Formular, ohne Migration; (2) `session_version` auf users, ins JWT und in verifySessionToken vergleichen — Migration plus drei beruehrte Stellen; (3) Zuruecksetzen per Mail braucht einen Mailversand, den es im Projekt heute nirgends gibt (Umbau).

**Beleg:** Grep ueber app/, lib/, components/, db/ nach `changePassword|passwortAendern|reset.?password|forgot|neues passwort|session_version|sessionVersion`: NULL Treffer. web/lib/auth.ts:10 `const SESSION_DURATION_SECONDS = 60 * 60 * 24 * 30; // 30 Tage`, verwendet in Zeile 35 (JWT-Ablauf) und 57 (Cookie-maxAge). web/lib/auth.ts:30-37 legt nur `sub`, `email`, `name` ins Token — keine Sitzungs-ID, keine Version. web/lib/auth.ts:39-47 `verifySessionToken` prueft nur die Signatur, nie die Datenbank. web/lib/auth.ts:114-126 `requireExistingUser` prueft ausschliesslich, ob die users-Zeile noch existiert.

Code-Beleg, keine Messung — vom Deploy-Rueckstand unberuehrt. Alle drei Teilaussagen bestaetigt. Wer sein Passwort vergisst, ist ausgesperrt; wer ein gestohlenes Cookie vermutet, kann nichts tun, weil es weder ein Aendern noch eine Invalidierung gibt. Ein Cookie ist damit 30 Tage lang Generalschluessel zu Schlaf, HRV, Ruhepuls, Gewicht, Wohnort und dem Chatverlauf ueber Verletzungen. Der Kommentar-Widerspruch besteht ebenfalls unveraendert: lib/auth.ts:87 sagt 'sieben Tagen Laufzeit', Zeile 10 sagt 30 Tage.

---

### B-50 — Athlet kann Daten weder exportieren noch selbst loeschen, keine Datenschutzerklaerung

**Status:** OFFEN  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** Selbst-Loeschung auf /profil: wenige Zeilen, die Funktion existiert bereits. Export: eine Route, die alle Tabellen zu JSON zieht (das Skript aus dem Supabase-Umzug ist die Vorlage). Datenschutzseite: eine statische Seite, aber inhaltlich Handarbeit (Anthropic/OpenRouter/DeepInfra sind Auftragsverarbeiter ausserhalb der Schweiz und muessen benannt werden).

**Beleg:** web/lib/repo.ts:3259 `export async function deleteUserCompletely(userId: string)` hat genau einen Aufrufer: web/lib/adminActions.ts:109/116, hinter `requireAdmin()`. web/app/admin/page.tsx:1430 `{gewaehlt.userId === admin.sub ? (` — der Admin kann sein eigenes Konto nicht loeschen. In web/app/profil/page.tsx gibt es kein Konto-Loeschen, nur `deleteMemoryEntryAction` fuer einzelne Gedaechtnis-Eintraege (Zeile 15, 284). `find app -iname "*datenschutz*" -o -iname "*privacy*" -o -iname "*impressum*" -o -iname "*agb*"`: 0 Treffer. Grep nach Export-Endpunkten in app/api: 0 Treffer.

Code- und Dateibefund, keine Messung. Vollstaendig bestaetigt, inklusive des Details, dass es nicht einmal fuer den Betreiber selbst einen Loeschweg gibt. Gespeichert werden Schlaf, HRV, Ruhepuls, Gewicht, Wohnort, Geburtsjahr, Geschlecht, Essensfotos und Verletzungsverlauf — DSGVO Art. 9. Auskunft (Art. 15), Loeschung (Art. 17) und Information (Art. 13) sind heute nur per Zuruf erfuellbar. Die technische Grundlage ist da: lib/repo.ts:3254-3260 haelt fest, dass alle users-Referenzen ON DELETE CASCADE sind, ein Selbst-Loeschen waere also ein Aufruf plus Bestaetigungsformular.

---

### B-51 — SSRF: CalDAV-Adresse ungeprueft vom Nutzer, und der ICS-Abruf folgt Weiterleitungen an der Pruefung vorbei

**Status:** OFFEN  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** Zeilen bis eine Datei: `istInternerHost` aus icsFeed.ts exportieren und in caldav.ts nutzen, in beiden fetch-Aufrufen `redirect: "manual"` mit eigener Sprungpruefung (max. 3). Zusaetzlich noetig, siehe NEU-caldav-href: dieselbe Pruefung auch auf die gespeicherte externalId anwenden.

**Beleg:** CalDAV: web/lib/calendarActions.ts:64/67/69 `const art = String(formData.get("art") ?? "icloud"); const eigeneUrl = String(formData.get("serverUrl") ?? "").trim(); const serverUrl = vorlage?.url ?? eigeneUrl;` — CALDAV_VORLAGEN (lib/calendar/caldav.ts:23-27) kennt nur icloud/fastmail/mailbox, jedes andere `art` erlaubt eine freie Adresse. web/lib/calendar/caldav.ts:44-54 ruft sie ab mit `redirect: "follow"`, ohne jede Hostpruefung. ICS: `istInternerHost` existiert (web/lib/calendar/icsFeed.ts:60-75, deckt 127/0/10/169.254/172.16-31/192.168/100.64 plus IPv6 ab) und wird in Zeile 39 genutzt — aber `fetchIcsFeed` (icsFeed.ts:77-83) setzt nur `headers` und `signal`, KEINE `redirect`-Option, laeuft also im Standard 'follow'; web/lib/calendar/sync.ts:127 `const ics = await fetchIcsFeed(kalender.externalId);` ruft die gespeicherte Adresse bei jedem Sync ohne erneute Validierung ab. Rueckkanal wie beschrieben: icsFeed.ts:91-95 unterscheidet 401/403, 404 und `Fehler ${res.status}` in eigenen Meldungen.

Reines Code-Lesen, keine Messung — unveraendert gueltig; die betroffenen Dateien wurden zuletzt am 13.08. (Commit 8f0a9fc) beruehrt, der SSRF-Teil nicht. Beide Haelften bestaetigt, die Gegenpruefung ebenfalls. Der Weiterleitungspfad ist der eigentliche Fund, weil dort ein bereits gebauter Schutz umgangen wird: ein oeffentlicher Host antwortet beim Anlegen sauber und beim naechsten Sync mit 302 auf 169.254.169.254. Zwei Praezisierungen aus meiner Pruefung: (a) node/undici entfernt den Authorization-Header bei Cross-Origin-Weiterleitung, die eigenen Zugangsdaten des Athleten lecken also nicht ohne Weiteres mit — der Scanner-Effekt bleibt; (b) die Kommentare in icsFeed.ts:51-58 nennen DNS-Rebinding ausdruecklich als bekannte Restluecke, die Weiterleitung wurde uebersehen.

---

### B-52 — Telegram-Webhook laesst jeden Aufruf durch, wenn TELEGRAM_WEBHOOK_SECRET fehlt

**Status:** OFFEN  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** Zeilen: `return true` durch `return false` ersetzen und den Zustand sichtbar machen (roter Hinweis auf /admin, wie es fuer andere Betriebszustaende dort schon geschieht), plus einmalig setWebhook mit secret_token neu aufrufen.

**Beleg:** web/app/api/telegram/webhook/route.ts:28-37: `function istEchterTelegramAufruf(req: Request): boolean { const erwartet = process.env.TELEGRAM_WEBHOOK_SECRET; if (!erwartet) { console.warn(...); return true; } return req.headers.get("x-telegram-bot-api-secret-token") === erwartet; }` — der Kommentar Zeile 24-26 begruendet es mit 'sonst waere Telegram ab dem naechsten Deploy sofort tot'. Gegenbeispiel im selben Repo: web/lib/whatsappWebhook.ts:23-30 lehnt ohne WHATSAPP_APP_SECRET ausdruecklich AB ('Bewusst ABLEHNEN statt durchlassen'). web/proxy.ts:16 fuehrt `/api/telegram/webhook` in PUBLIC_PREFIXES, die Route ist also ohne Cookie erreichbar. Die Variable steht NICHT in web/.env.local (0 Treffer) und ist in DEPLOYMENT.md:162 nur als manueller Einrichtungsschritt beschrieben.

Code-Beleg, keine Messung. Der Befund haelt unveraendert stand, und die Risikolage ist real statt hypothetisch: die Variable ist ein manueller Schritt, lokal ist sie nicht gesetzt, und ob sie in Vercel gesetzt ist, laesst sich von hier aus nicht feststellen — genau diese Unsichtbarkeit ist der Kern. Faellt sie weg, kann jeder mit der URL eine Nachricht im Namen eines verknuepften Athleten einschleusen; der Coach fuehrt daraufhin Schreibwerkzeuge aus (edit_planned_workouts, manage_memory, log_meal) und antwortet mit dem vollen Gesundheitskontext in den Telegram-Chat des Athleten, plus je ein bezahlter Modellaufruf. Der Warnhinweis geht nur nach console.warn — dieselbe Klasse Log, von der lib/proactive.ts:505 selbst sagt, dass sie niemand liest.

---

### B-58 — Kein einziger Alarm an den Betreiber — ein Ausfall wird nur bemerkt, wenn jemand /admin oeffnet oder sich ein Athlet beschwert

**Status:** OFFEN  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** eine neue Cron-Route plus ein Aufruf von zustellen(); die drei Lagen sind bereits berechnet, also ca. 60-80 Zeilen, keine Migration

**Beleg:** grep -rniE 'notifyAdmin|alertAdmin|ADMIN_TELEGRAM|adminAlarm|ADMIN_CHAT' ueber app/, lib/, components/: 0 funktionale Treffer (nur Prosa-Kommentare mit dem Wort 'Betreiber', z.B. lib/cronAuth.ts:7). lib/proactive.ts:505-506 steht unveraendert: '// sich beschwerte. Alles andere landete in console.error und damit in / // Vercel-Logs, die niemand liest.' Die im Vorschlag genannten Bausteine existieren alle: app/admin/page.tsx:134 briefingLage, :157 laufLage, :166 quellenLage, gespeist aus lib/repo.ts:2737 getBackendUeberblick.

Reines Code-Lesen, keine Produktionsmessung — von der Deploy-Luecke also nicht beruehrt. git diff 971997c..HEAD ueber app/api/cron, lib/proactive.ts, app/admin, lib/usage.ts, lib/repo.ts zeigt seit dem Audit NUR Aenderungen an den plan-review-Routen; an dieser Stelle hat sich nichts bewegt. Die Gegenpruefung im Bericht haelt: lib/deliver.ts stellt ausschliesslich an den jeweiligen Athleten zu (Telegram/WhatsApp/Web-Chat), einen Empfaenger 'Betreiber' gibt es nirgends. Hohe Dringlichkeit, weil dieser Befund alle anderen Betriebsbefunde verdeckt — solange nichts pusht, ist jeder stille Ausfall nur durch aktives Nachschauen zu finden.

---

### B-59 — Alle Cron-Endpunkte antworten HTTP 200 mit ok:true, auch wenn jeder Athlet gescheitert ist — die externe Ueberwachung ist per Konstruktion blind

**Status:** OFFEN  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** ein Einzeiler pro Handler (ok: errors.length === 0, optional Status 500) — vier Dateien, keine Migration

**Beleg:** Alle vier Handler unveraendert mit Literal: app/api/cron/activity-check/route.ts:110 'ok: true,' (errors[] daneben in Zeile 118), app/api/cron/morning-briefing/route.ts:69 'Response.json({ ok: true, checked: due.length, sent, waiting, missed, deferred, ..., errors })', app/api/cron/nutrition-check/route.ts:53, app/api/cron/plan-review/route.ts:177 (im Audit noch :147 — die Zeile ist durch die Roll-Logik gewandert, der Code ist derselbe). Kein Pfad setzt einen anderen Statuscode ausser 401 bei fehlender Autorisierung. DEPLOYMENT.md:23 nennt den externen Cron-Dienst weiterhin 'die einzige harte Taktgarantie', DEPLOYMENT.md:455 cron-job.org/UptimeRobot.

Reines Code-Lesen, nicht von der Deploy-Luecke betroffen. Der Befund hat sich seit dem Audit sogar ausgeweitet: web/vercel.json fuehrt jetzt acht Cron-Eintraege auf neun Routen (morning-briefing-2/-3, plan-review-2/-3, activity-check-daily sind reine Re-Exports derselben vier Handler, z.B. app/api/cron/plan-review-2/route.ts:29 'export { GET } from "../plan-review/route"'). Damit melden neun ueberwachbare Endpunkte dauerhaft gruen, waehrend errors[] voll sein kann. Ohne diesen Fix ist B-58 nur die halbe Miete: selbst ein aktiver Monitor sieht nichts.

---

### B-66 — Keine einzige Fehler- oder 404-Grenze in der App

**Status:** OFFEN  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** drei kleine neue Dateien (app/error.tsx, app/global-error.tsx, app/not-found.tsx), je ~30 Zeilen, keine Migration

**Beleg:** `find web/app -name error.tsx -o -name global-error.tsx -o -name not-found.tsx -o -name loading.tsx` liefert am aktuellen Stand 0 Treffer; zusaetzlich `grep -rn 'ErrorBoundary|componentDidCatch' app components lib` = 0 Treffer. app/layout.tsx:44 setzt `lang="de"`, die Fallback-Seite bleibt Next' englische.

Unveraendert. Nichts faengt einen Wurf ab — weder eine Route-Grenze noch eine eigene Boundary noch proxy.ts. Der Befund ist damit weiterhin exakt richtig, und er ist der Multiplikator fuer B-71 und NEU-oauth-kodierung: beide enden ohne error.tsx auf «Application error: a server-side exception has occurred». Verschaerfend, im Befund nicht genannt: app/layout.tsx ruft selbst getCurrentUser() und isAdmin() — ein Wurf DORT liegt oberhalb jeder error.tsx und braucht global-error.tsx, die ebenfalls fehlt.

---

### B-70 — /plan meldet direkt nach dem Anstoss rot «fehlgeschlagen», obwohl alles normal laeuft

**Status:** OFFEN  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** ohne Migration machbar: den Anstoss-Text als Marker erkennen und zusammen mit `planLastRegeneratedAt` unter 20 Min als blauen «laeuft»-Zustand rendern; sauberer waere ein eigenes «angestossen um»-Feld (kleine Migration)

**Beleg:** lib/plan.ts:1084-1091 schreibt beim ANSTOSSEN per `recordRegenerationOutcome` den Text «Neuplanung wurde angestossen, ist aber (noch) nicht zurückgekommen …» (Zeile 1087) in das FEHLER-Feld. app/plan/page.tsx:285-289 rendert genau dieses Feld rot mit dem Vorspann «⚠️ Letzter Aktualisierungsversuch … ist fehlgeschlagen». Der blaue Vorrangzweig (page.tsx:279-284) haengt an `batch` (page.tsx:68 `laufenderBatch`), und `plan_batch` wird erst in lib/planBatch.ts:89 `merkeZustand` gesetzt — also nach vollem Kontextaufbau UND dem Netzaufruf `starteBatch`.

Unveraendert, und die beiden Verschaerfungen der Gegenpruefung stimmen ebenfalls: (1) lib/actions.ts:479-483 ruft `deferPlanRegeneration` (laeuft in `after()`) und sofort `revalidatePath('/plan')` — der rote Banner erscheint also genau beim Nachladen, zu dem die Seite selbst auffordert (page.tsx:264-267). (2) lib/planBatch.ts:70 `if (!process.env.ANTHROPIC_API_KEY) return null` und :78 `if (!r.batch) return null` — bei einem Nicht-Anthropic-Modell fuer den Plan wird `plan_batch` NIE gesetzt, der rote Banner steht dann ueber die gesamte Direktgenerierung. Das Kernfeature weist sich damit selbst als defekt aus und raet dem Athleten, es lieber im Chat zu machen. Dringend korrekt.

---

### B-82 — Kein globales Kostenlimit, dazu voellig offene Registrierung

**Status:** OFFEN  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** eine Datei fuer das globale Monatsbudget (Summenabfrage ueber api_usage, Pruefung in darfChatten/darfProaktiv); die Registrierung zu schliessen ist eine Zeile (Einladungscode) bis eine Datei (Rate-Limit pro IP, braucht persistenten Zaehler = Migration).

**Beleg:** web/lib/budget.ts:17 `export const BUDGET_USD = Number(process.env.COACH_BUDGET_USD || "5");` — ausdruecklich pro Athlet (Kommentar :16 "Monatsbudget pro Athlet"), und `bewerte()` :102 rechnet `k.monatUsd / BUDGET_USD` je Athlet. `grep -rn "GLOBAL_BUDGET|globalesBudget|gesamtBudget|installationBudget" lib/ app/`: kein einziger Treffer (der eine GESAMT_BUDGET_MS in lib/foodDb.ts:44 ist ein Zeitbudget fuer USDA-Abrufe). app/api/auth/signup/route.ts:24 prueft ausschliesslich auf Doppelregistrierung, :30-32 legt Nutzer und Profil an und setzt sofort das Sitzungs-Cookie — kein Einladungscode, keine E-Mail-Bestaetigung, kein Rate-Limit, keine Allowlist.

Unveraendert, und die Stufen in budget.ts wurden am 18.08. sogar nach OBEN korrigiert (STUFE_KURZ von 0.6 auf 0.85, :30) — das ist fachlich richtig begruendet, vergroessert aber den Betrag, den ein einzelnes Konto ausschoepfen kann, bevor gebremst wird. Die Gegenpruefung hat recht mit ihrem Einwand, ich habe ihn nachgeprueft: lib/healthAlert.ts:59 bildet den Dedup-Schluessel als `tag-${tag}` und :85 reserviert ihn per claimNotification — der geschuetzte alert-Pfad ist auf hoechstens EINEN Modellaufruf je Athlet und Tag begrenzt, also nicht nach oben offen. Der Kern des Befunds bleibt davon unberuehrt: es gibt keine Stelle, an der der Betrieb sagen kann "fuer diesen Monat ist Schluss", und die Registrierung ist unbeschraenkt. Beleg ist reines Code-Lesen. Von allen sechs Befunden dieser Gruppe ist das der einzige mit unbegrenzter finanzieller Wirkung und der einzige, der ohne jede Nutzerzahl-Annahme schon heute ausloesbar ist.

---

### B-85 — Kein Passwort-Reset — im ganzen Projekt existiert kein E-Mail-Versand

**Status:** OFFEN  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** Umbau: Migration (Tabelle password_resets), Anbindung eines Transaktions-Mailversands, zwei neue Routen, eine Seite. Sinnvoll gemeinsam mit B-86 zu bauen — dieselbe Token-Tabelle, derselbe Versand.

**Beleg:** app/api/auth/ enthaelt unveraendert genau vier Routen (koerperdaten, login, logout, signup). db/schema.ts:14-20: `users` hat nur id, email, passwordHash, name, createdAt — keine Spalte fuer einen Reset-Token. Grep ueber app/, lib/, db/, package.json nach `nodemailer|resend|sendgrid|smtp|mailgun|postmark|sendEmail|sendMail`: 0 Treffer. Grep nach `password_reset|forgotPassword|reset-password`: 0 Treffer. Gegenprobe app/login/page.tsx: kein "Passwort vergessen"-Link (immerhin kein toter Link).

Reines Code-Lesen, keine Produktionsmessung — der Deploy-Rueckstand vom 18.08. beruehrt diesen Befund nicht. Keiner der 19 nachgezogenen Commits hat Auth-Routen oder das users-Schema angefasst. Der einzige Rueckweg in ein Konto bleibt ein SQL-Eingriff des Betreibers; zusammen mit B-88 (kein Selbst-Loeschen) und B-86 (keine bestaetigte Adresse) ist ein ausgesperrtes Konto samt Trainingshistorie, Gedaechtnis und Chatverlauf endgueltig verloren. Die Gegenpruefung im Befundtext haelt: eine Umsetzung braucht zwingend eine Migration, weil es keine Spalte gibt, an der ein Token haengen koennte.

---

### B-87 — Beim Anmelden gibt es kein Rate-Limit und keine Kontosperre

**Status:** OFFEN  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** Migration (Zaehler-Tabelle in Postgres, NICHT im Prozessspeicher — auf Vercel hat jede Invocation ihren eigenen) plus wenige Zeilen in login/route.ts und signup/route.ts.

**Beleg:** app/api/auth/login/route.ts (33 Zeilen, vollstaendig gelesen): Zod-Pruefung → `findUserByEmail` → `verifyPassword` → Cookie. Kein Zaehler, keine Verzoegerung, keine Sperre, kein IP-Bezug. Grep ueber app/, lib/, db/, proxy.ts nach `ratelimit|failedAttempt|lockout|login_attempt` (ohne die Geraete-Anbieter-Treffer): 0 Treffer. proxy.ts:14-16 fuehrt `/api/auth/` in PUBLIC_PREFIXES und leitet nur weiter — es drosselt nichts. Einzige Bremse bleibt bcrypt mit Kostenfaktor 12 (lib/auth.ts:23).

Reines Code-Lesen; die Gegenpruefung im Befundtext haelt vollstaendig und ich habe ihre beiden Entkraeftungsversuche selbst nachvollzogen (Proxy drosselt nicht, Schema hat keine Zaehler-Tabelle). Die Verschaerfung stimmt ebenfalls: app/api/auth/signup/route.ts hat denselben Mangel — beliebig viele Konten pro IP, und jedes neue Konto bekommt sofort ein LLM-Budget. Gewicht: hinter jedem Konto liegen Schlaf-, HRV- und Ruhepulsdaten sowie ein AES-verschluesseltes Garmin-Session-Token (lib/garminConnect.ts:10), mit dem man auf das echte Garmin-Konto zugreift.

---

### B-88 — Der Nutzer kann sein Konto weder selbst loeschen noch seine Daten exportieren

**Status:** OFFEN  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** Keine Migration noetig. Eine Server Action mit Tippbestaetigung der eigenen E-Mail auf /profil (das Muster steht fertig in lib/adminActions.ts:105-114) plus eine Export-Route, die dieselben Tabellen als JSON ausliefert — scripts/db-umzug.ts liest sie bereits alle.

**Beleg:** Grep nach `deleteUserCompletely` liefert projektweit genau drei Fundstellen: Definition lib/repo.ts:3259, Import und Aufruf in lib/adminActions.ts:109 und :116 — und `deleteAthleteAction` beginnt in Zeile 103 mit `const admin = await requireAdmin();`. Oberflaeche dazu ausschliesslich app/admin/page.tsx:1424 ("Gefahrenzone: Konto löschen"). Auf /profil gibt es nur `resetCoachKnowledge` (lib/repo.ts:3331-3364), und die laesst Verbindungen, Aktivitaeten und Gesundheitsdaten ausdruecklich stehen — geloescht werden nur coachMessages, memoryEntries, plannedWorkouts und Freitextfelder. Grep ueber app/, lib/, components/ nach `datenexport|dsgvo|exportUser|deleteAccount`: kein Endpunkt.

Reines Code-Lesen, von der Deploy-Luecke nicht betroffen. Die positive Haelfte des Befunds habe ich gegengeprueft und bestaetigt: die Kaskaden tragen wirklich — db/schema.ts hat 20 Fremdschluessel auf users.id, davon 18 `onDelete: cascade`; die zwei Ausnahmen sind `updatedBy`-Auditfelder (Zeile 1184 und 1848) mit `set null`, was korrekt ist, weil die globalen Einstellungen allen Athleten gehoeren. Es fehlt also wirklich nur der Knopf und ein JSON-Ausleser, nicht die Technik. Bei Gesundheitsdaten und einem oeffentlichen Angebot ist das kein Komfortthema (revDSG Art. 5 lit. c, DSGVO Art. 15/17/20).

---

### B-89 — Kein Impressum, keine Datenschutzerklaerung, keine Nutzungsbedingungen

**Status:** OFFEN  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** Drei statische Seiten unter app/ (rein inhaltliche Arbeit, kein Code), ein Footer-Link in app/layout.tsx:50-52. Keine Migration.

**Beleg:** `ls -d app/*/` (ohne api) liefert unveraendert elf Seitenverzeichnisse: admin, analytics, coach, ernaehrung, framework, kennenlernen, login, plan, profil, tools, verbindungen — keine Rechtsseite. Die einzige Abgrenzung im ganzen Produkt ist app/layout.tsx:51: "AI-Coach — keine medizinische Beratung, keine Diagnose." Ergaenzend geprueft und den Befund verschaerfend: Grep ueber app/ und components/ nach `mailto:|kontakt|support@` liefert 0 Treffer — es gibt in der gesamten Oberflaeche keine Kontaktmoeglichkeit, was ein Impressum ohnehin voraussetzt.

Reines Code-Lesen. Verarbeitet werden Schlafphasen, HRV, Ruhepuls, Gewicht, Mahlzeiten und Kalendertitel, und diese Daten gehen als Kontext an Anthropic bzw. ueber OpenRouter an DeepInfra (lib/llm/aufruf.ts) — genau ueber diese Weitergabe, ueber Speicherdauer und ueber den Verantwortlichen muss vorab informiert werden (revDSG Art. 19, DSGVO Art. 13). Die positive Haelfte des Befunds haelt ebenfalls: die inhaltliche medizinische Abgrenzung ist im Prompt sauber gebaut (lib/coach.ts verbietet Diagnosen und individuelle Kalorienvorgaben ausdruecklich). Es fehlt nur die formale Seite, die sie sichtbar macht.

---

### B-91 — Der Garmin-Login nimmt das echte Passwort entgegen, ohne ueber das Risiko aufzuklaeren

**Status:** OFFEN  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** Wenige Zeilen: ein Absatz ueber den Eingabefeldern in app/verbindungen/page.tsx:695-700, Vorlage steht in components/CalendarAccessPanel.tsx:366. Der billigste Fix der ganzen Gruppe.

**Beleg:** app/verbindungen/page.tsx:695-732: Formular `connectGarminAction` mit den Feldern garminEmail (:704) und garminPassword (:717, type=password) — kein begleitender Text. Der einzige erklaerende Satz ist der setupNote in :123-124 ("Login mit deinem normalen Garmin-Connect-Benutzernamen/Passwort (kein offizieller API-Zugang nötig)" plus 2FA-Hinweis), gerendert in :484-485. Weder "reverse engineered" noch "Sperrung durch Garmin" noch "nur das Session-Token wird gespeichert" kommen vor. Gegenprobe bestaetigt: die Zusicherung "Dein echtes Passwort wird nie gespeichert" existiert im Projekt — aber in components/CalendarAccessPanel.tsx:366 beim CalDAV-Formular, nicht bei Garmin.

Reines Code-Lesen. Ich habe zusaetzlich geprueft, ob der vorgeschlagene Text ueberhaupt wahr waere, und er ist es: lib/actions.ts:232-237 reicht das Passwort nur an `connectGarminForUser` durch, und lib/garminConnect.ts:10 haelt fest, dass nie das Passwort, sondern nur das von Garmin ausgestellte Session-Token verschluesselt gespeichert wird. Ausgerechnet dort, wo das Risiko hoeher ist (inoffizieller SSO-Nachbau in lib/garminAuth.ts, kein widerrufbares Token, Garmin sperrte im Test bereits nach zwei Fehlversuchen), fehlt die Zusicherung. Die interne Einschaetzung "akzeptabel fuer einen Freundes-Test, nicht unbegrenzt skalierbar" steht in CLAUDE.md und erreicht den Athleten nirgends.

---

### F-01 — watchEligible/watchSport gehen an ein Feld, das setPlannedWorkout nicht kennt — kein gerollter Tag wird uhr-tauglich

**Status:** OFFEN  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** 2 Zeilen an zwei Stellen (planRoll.ts:217-219 und 301-303) auf `watchPlan: { sport: w.watchSport, steps: [] }` umstellen; optional dazu setPlannedWorkout die beiden Namen aktiv abweisen lassen, damit derselbe Fehler nicht ein drittes Mal entsteht

**Beleg:** web/lib/planRoll.ts:217-219 `...(w.watchEligible === true && typeof w.watchSport === "string" ? { watchEligible: true, watchSport: w.watchSport } : {})` — identisch nochmals in web/lib/planRoll.ts:301-303. Der Parametertyp von setPlannedWorkout (web/lib/repo.ts:2057-2085) kennt NUR `watchPlan?: WatchPlan | null` (Zeile 2061); weder `watchEligible` noch `watchSport` kommen darin vor. Daraus abgeleitet wird web/lib/repo.ts:2129 `watchEligible: watchPlan != null` (UPDATE-Zweig) bzw. web/lib/repo.ts:2153-2155 (INSERT-Zweig). Richtig gemacht wird es in web/lib/planEditTool.ts:352 `watchPlan: eligible ? { sport: op.watchSport!, steps } : null`.

Reiner Code-Beleg, keine Produktionsmessung — vom Deploy-Rueckstand also nicht betroffen. Zwei Gegenproben mit `npx tsc --noEmit --strict` selbst gefahren: ein DIREKT geschriebenes `watchEligible` meldet TS2353 (Exit 2), dasselbe Feld ueber einen bedingten Spread laeuft sauber durch (Exit 0). Der Befund erklaert damit korrekt, warum der Guard aus Session 47 und der Typecheck das nicht fangen. Wirkung ist doppelt: (a) jeder rollend ANGEHAENGTE Tag bekommt watchEligible=false/watchStatus="none" und ist weder ueber /plan noch ueber push_workout_to_watch pushbar; (b) der AUSGEBAUTE Tag (heute+6) existiert nachweislich schon als Zeile (web/lib/planRollTage.ts:119 verlangt `belegt.has(kandidat)`), laeuft also in den UPDATE-Zweig und VERLIERT eine Uhr-Tauglichkeit, die er aus dem vollstaendigen Neuaufbau hatte. Zusaetzlich laesst ROLL_SCHEMA (planRoll.ts:65-66, 69) das Modell watchEligible/watchSport erzeugen und macht sie zum Pflichtfeld — bezahlte Ausgabe-Tokens, die verworfen werden. Da der rollende Lauf seit heute der taegliche Regelweg ist, betrifft das ab jetzt jeden Tag jedes Athleten.

---

### F-03 — plan-review-Cron läuft ohne Zeitbudget — der Roll-Zweig kann in den harten Vercel-Abbruch laufen

**Status:** OFFEN  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** klein: Schleifenkörper in route.ts (Zeilen 78–170) in mitSpur({quelle:"cron", userId, budgetMs: Restzeit}) fassen, und in planRoll.ts entweder `void budgetEndetUm` durch Weiterreichen ersetzen oder den Parameter aus der Signatur (Zeile 91) entfernen. Eine Datei plus eine Zeile.

**Beleg:** app/api/cron/plan-review/route.ts: kein mitSpur-Aufruf (grep "mitSpur(" findet genau 5 Stellen: coach/route.ts:73, plan-regenerate/route.ts:44, chatbot.ts:110, proactive.ts:162, sync.ts:873 — keine Cron-Route dabei). lib/planRoll.ts:337 unverändert `void budgetEndetUm;`. lib/llm/kontext.ts:267 `if (!s?.budgetEndetUm) return basis;`. Loop-Schranke app/api/cron/plan-review/route.ts:79 `if (Date.now() - startedAt > ROLL_BUDGET_MS) break;` mit ROLL_BUDGET_MS = 45_000 (Zeile 57) bei maxDuration = 60.

Reines Code-Lesen, von der Deploy-Lücke nicht betroffen — der Befund trägt unverändert. Kette nachvollzogen: rollePlanWeiter (route.ts:156) bekommt budgetEndetUm, verwirft es (planRoll.ts:337) und macht bis zu ZWEI frageModell-Aufrufe (planRoll.ts:167 Erstversuch, planRoll.ts:273 Wochen-Nachbesserung). Jeder geht über lib/llm/aufruf.ts:192 `fristMs(OPENROUTER_FRIST_MS)`; ohne Spur gibt fristMs die Basis zurück, also 35_000 ms pro Aufruf. Ein Athlet, der bei 44.9 s startet, kann damit rechnerisch bis 114.9 s laufen — Vercel schneidet bei 60 s hart ab, was jedes catch umgeht. Auch budgetPruefen zählt nichts (kontext.ts:139 `if (!s) return true`), CALL_BUDGET_HINTERGRUND ist im Cron also wirkungslos. WICHTIGE EINSCHRÄNKUNG des Befundtexts: der Neuaufbau-Zweig (route.ts:122) ist NICHT betroffen — regeneratePlanFromFullContext reicht budgetEndetUm bis lib/phasePlan.ts:347 durch, das daraus eine eigene Frist rechnet und bei zu wenig Restzeit gar nicht erst anfängt. Unbeschützt ist ausschliesslich der Roll-Zweig. DRINGLICHKEIT SEIT DEM AUDIT GESTIEGEN: der Cron läuft jetzt dreimal täglich (vercel.json: plan-review 03:30, -2 11:30, -3 19:30 UTC), und seit der Änderung vom 19.08. rollt in JEDEM Lauf jeder Athlet — der ungeschützte Zweig ist vom Randfall zum Normalfall geworden.

---

### F-17 — Schwellenpace 50.01 und 49.59 min/km stehen weiterhin in Produktion

**Status:** OFFEN  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** eine Zeile SQL (`update athlete_profiles set performance_settings = performance_settings - 'thresholdPaceMinPerKm' where ...`) plus rund drei Zeilen Leseschutz in lib/coach.ts:2013

**Beleg:** Produktions-Abfrage 19.08. (nur lesend): `0240b3d0: pace=50.01 lthr=- ftp=229` und `0978a520: pace=49.59 lthr=192 ftp=219`; die anderen zwei Konten bei 4.18 und 4.68. Unveraendert gegenueber der Messung vom 18.08. Der Leseschutz fehlt ebenfalls: lib/coach.ts:2013-2014 rendert `` `Schwellenpace ${profile.performanceSettings.thresholdPaceMinPerKm} min/km` `` ohne jede Pruefung.

Beide Teile des Vorschlags sind offen — weder das einmalige UPDATE auf null noch die Leseseiten-Sicherung in buildAthleteContext. Der Code-Teil des Befunds stimmt weiterhin: lib/thresholds.ts:172 `paceIstPlausibel` (Grenzen 2.5 bis 12 min/km) existiert und wird von lib/garminMetrics.ts:22 importiert. Aber die Werte in der Datenbank sind aelter als die Reparatur und werden von ihr nicht angefasst. 50 min/km sind 1.2 km/h; der Wert geht ueber lib/coach.ts:2013 in JEDEN Coach-Kontext und ueber lib/garminWorkouts.ts:406 in den Uhr-Prompt. Zwei von vier Konten, davon eines das Hauptkonto. Das ist nach wie vor der billigste Posten der ganzen Liste.

---

### NEU-anker-reset — planLastRegeneratedAt wird auch bei FEHLGESCHLAGENER und bei bloss ANGESTOSSENER Neuplanung gesetzt — das verjuengt einen veralteten Makro-Ausblick und stellt die Turnusuhr zurueck

**Status:** OFFEN  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** klein: Erfolgs- und Versuchszeitpunkt trennen (eigene Spalte planLastRegenerationAttemptAt fuer die Sichtbarkeit auf /plan, planLastRegeneratedAt nur noch bei Erfolg). Eine Migration, drei Aufrufstellen.

**Beleg:** web/lib/plan.ts:1156-1175 `recordRegenerationOutcome` setzt `planLastRegeneratedAt: new Date()` bedingungslos, waehrend planPhaseLabel/planMacroOutlook bewusst NUR bei Erfolg mitgehen (Kommentar Zeile 1166-1167). Aufgerufen im Fehlerfall bei plan.ts:968 und plan.ts:1387 und plan.ts:1455 — und bei plan.ts:1085 sogar rein prophylaktisch beim Anstossen, mit dem Text 'Neuplanung wurde angestossen, ist aber (noch) nicht zurueckgekommen'. Verbraucher des Ankers: plan.ts:770 (buildMacroOutlook) und plan.ts:459-462 (planRefreshNeed, `ageDays >= PLAN_MAX_AGE_DAYS`).

Beim Pruefen von B-44 gefunden, im Befundtext nicht enthalten. Zwei Folgen, beide still. (1) Der Ausblick: nach einem Fehlschlag steht der ALTE planMacroOutlook (offsets 1,2,3) unveraendert in der DB, aber elapsed springt auf 0 — ein drei Wochen alter Ausblick wird danach wieder als 'naechste Woche / in 2 / in 3 Wochen' gerendert. Das ist schlimmer als der Verfall aus B-44: statt zu verschwinden, behauptet er wieder Aktualitaet. (2) Die Turnusuhr: ein dauerhaft scheiternder Neuaufbau setzt bei jedem Versuch ageDays auf 0 zurueck, der Ausloeser 'Letzte Aktualisierung ist X Tage her' feuert also nie wieder. Seit der Plan taeglich rollt, greift auch PLAN_MIN_COVERAGE_DAYS nicht mehr als Netz — der Horizont bleibt ja voll. Ein Athlet kann damit unbegrenzt lange ohne erfolgreichen Neuaufbau laufen, ohne dass planRefreshNeed das je meldet.

---

### NEU-messenger-frist — Im Messenger-Pfad ist die echte Modellfrist ~25 s, nicht 35 s — und liegt damit mitten in der normalen Antwortdauer

**Status:** OFFEN  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** klein: maxDuration der beiden Messenger-Webhooks und MESSENGER_BUDGET_MS gemeinsam anheben (Fluid Compute erlaubt laut 5d15ec5 auch auf Hobby 300 s); alternativ die Budgetaufteilung so aendern, dass nicht gleichmaessig durch die offenen Aufrufe geteilt wird

**Beleg:** lib/llm/kontext.ts:227 `MESSENGER_BUDGET_MS = 60_000`, :235 `FRIST_RESERVE_MS = 8_000`, :35 `CALL_BUDGET = 2`, :273-274 `const offeneAufrufe = Math.max(1, s.budget - s.verbraucht + 1); return Math.min(basis, Math.max(FRIST_MINIMUM_MS, Math.floor(rest / offeneAufrufe)))`; gegenueber app/api/coach/route.ts:45 `maxDuration = 300` und :73 `mitSpur({ quelle: "web", budgetMs: maxDuration * 1000 })` bei app/api/telegram/webhook/route.ts:9 `maxDuration = 60`

Rechenweg fuer den ersten Aufruf eines Telegram-Zugs: rest = 60_000 - ~1_000 - 8_000 = ~51_000, geteilt durch 2 offene Aufrufe = ~25_500 ms. Das min() gegen OPENROUTER_FRIST_MS=35_000 waehlt also IMMER den kleineren, budgetabgeleiteten Wert — im Web dagegen ergibt dieselbe Rechnung 146_000 und damit die vollen 35 s. Genau dieses Muster steht in den Produktionsdaten von heute: alle langen Abbrueche liegen bei 24.3-25.2 s, kein einziger bei 35 s, und alle vier Konten hatten laut coach_last_turn zuletzt channel='messenger'. Erfolgreiche DeepSeek-Chat-Aufrufe brauchen heute 17.3-24.9 s — die Frist sitzt also am oberen Rand der normalen Verteilung, weshalb rund die Haelfte der Messenger-Zuege scheitert. Wichtig fuer die Priorisierung: der Vorschlag aus B-14 (OPENROUTER_FRIST_MS am p95 kalibrieren) wirkt hier NICHT, weil das min() die Konstante gar nicht erst waehlt. Die Ursache ist die Asymmetrie aus Commit 5d15ec5: die Web-Route wurde dort auf 300 s gehoben, die beiden Messenger-Webhooks (Telegram :9, WhatsApp :5) blieben bei 60 — obwohl der Kommentar an MESSENGER_BUDGET_MS ausdruecklich verlangt, dass die Zahl zu maxDuration passt.

---

### NEU-wettkampf-ausloeser-tot — Der Wettkampf-Ausloeser feuert ueberhaupt nie — getRaces liefert createdAt/updatedAt gar nicht erst

**Status:** OFFEN  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** klein: zwei Felder an den Race-Typ (lib/framework.ts) und in die getRaces-Abbildung (lib/repo.ts:1663) — plus ein Test, der planRefreshNeed mit echter getRaces-Form aufruft, sonst faellt genau das wieder durch

**Beleg:** lib/plan.ts:397 `const neuerTermin = relevant.find((r) => seitLetzterPlanung(r.updatedAt ?? r.createdAt));` — aber lib/repo.ts:1663-1678 baut in getRaces ein Objekt aus GENAU zehn Feldern: `{id, name, date, priority, sport, note, kind, endDate, vorbereitung, course}`. Kein createdAt, kein updatedAt. lib/framework.ts:36-56 (Typ `Race`) fuehrt beide Felder ebenfalls nicht. Einziger Aufrufer ist app/api/cron/plan-review/route.ts:97 mit `const races = await getRaces(userId)`.

Damit ist F-09 nicht die halbe, sondern die ganze Geschichte: lib/plan.ts:359 `const seitLetzterPlanung = (t) => Boolean(t) && (...)` liefert fuer `undefined` immer false. Ein NEUER A-Wettkampf loest also genauso wenig aus wie ein verschobener — die Behauptung des Audits "neuer Wettkampf → erkannt ✓" ist falsch. Drei unabhaengige Belege: (1) tsc-Sonde `"createdAt" extends keyof Race ? true : false` kompiliert nur mit `false`, also fehlt das Feld; (2) Laufzeit-Beweis mit dem exakten getRaces-Objekt → Ausloeser `false`, dasselbe Objekt mit Zeitstempeln → `true`; (3) Produktion 19.08.: 15 Wettkaempfe, 0 mit `created_at <> updated_at`. Warum es niemand gemerkt hat: die Parameter in lib/plan.ts:316 sind OPTIONAL (`createdAt?: Date | null`), also ist `Race[]` strukturell zuweisbar und der Typecheck schweigt; und kein einziger Test in tests/ importiert lib/plan.ts. Git belegt, dass es nie funktioniert hat — der Ausloeser kam mit cd90441 (18.08.), waehrend `git log -S createdAt -- lib/framework.ts` und `-S "createdAt: r.createdAt" -- lib/repo.ts` je 0 Commits liefern. Reihenfolge des Fixes ist wichtig: $onUpdate aus F-09 allein bewirkt NICHTS, solange das Feld die Funktion nicht erreicht.

---

### B-04 — Die Abschluss-Bedingung des Kennenlernens prueft zwei Felder, die technisch nie leer sein koennen

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** Migration noetig: eine Spalte sport_level_bestaetigt_am (timestamp, null = nie gefragt), die ausschliesslich update_athlete_settings setzt, plus zwei geaenderte Zeilen in lib/settingsTool.ts:392-393. Ohne Migration billiger machbar, indem die zwei Pruefungen auf ein bereits erfragtes Feld umgestellt werden (z.B. trainingAgeYears != null als Beleg dafuer, dass Frage 2 gestellt wurde).

**Beleg:** lib/settingsTool.ts:392-393: `if (!nach.sport) fehlt.push("Hauptsportart"); if (!nach.level) fehlt.push("Level");` — gegen db/schema.ts:90 `sport: text("sport").notNull().default("laufsport")` und db/schema.ts:95 `level: text("level").notNull().default("einsteiger")`. app/api/auth/signup/route.ts:29 fuegt `athleteProfiles` nur mit `{ userId: user.id }` ein, beide Defaults greifen also ab dem Insert. lib/repo.ts:175/177 reichen sie unveraendert durch (`sport: profile.sport as Sport`, `level: profile.level as Level`). Nur die Zeilen 394-395 (goal, weeklyGoalHours) koennen die Pruefung ueberhaupt ausloesen. Die vorgeschlagene Spalte sport_level_bestaetigt_am existiert nicht (Grep nach bestaetigt in db/schema.ts: nur Kommentare zu Uhr-Eintraegen).

Technisch bestaetigt und unveraendert: zwei von vier Pflichtpruefungen koennen per Konstruktion nie greifen, obwohl der Kommentar daneben (lib/settingsTool.ts:378-384) sie ausdruecklich als "Bedingung, keine Meinung" fuehrt. Die Gegenpruefung hat aber recht mit der Herabstufung der WIRKUNG, und ich bestaetige ihre zwei Argumente am Code: die wirksamen Pruefungen haengen an den Fragen 4 und 6 des Katalogs (lib/coach.ts, Fragen 4 Ziel / 6 Wochenstunden), waehrend Sportart und Erfahrung Fragen 1 und 2 sind — wer bis Frage 6 kommt, hat die ersten beiden praktisch immer gestellt; und lib/settingsTool.ts:400-410 haengt einen `offen`-Zweig an, der weitere Luecken benennt. Dazu kommt die ausfuehrliche LEVEL-REGEL im Onboarding-Prompt (lib/coach.ts, inkl. "AMATEUR IST DIE VORGABE" und dem dokumentierten realen Fehlfall). Der Defekt ist real — eine Sicherung, die nichts sichert — aber er ist die zweite Verteidigungslinie, nicht die erste. Deshalb offen mit Dringlichkeit mittel statt hoch.

---

### B-13 — Monatsbudget 5 $ gegen gemessene 7.65 $ — und die Drosselung erfaehrt der Athlet nie

**Status:** MESSUNG VERALTET  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** Sichtbarmachung klein (eine Nachricht pro Monat beim ersten Blockieren); die Grenze selbst ist eine Produktentscheidung

**Beleg:** lib/budget.ts:17 `BUDGET_USD = Number(process.env.COACH_BUDGET_USD || "5")`; :77 `const GESCHUETZT = new Set(["alert"])`; :156-165 darfProaktiv gibt bei `budget.erschoepft` nur `{erlaubt:false, nachricht}` zurueck; die Aufrufer brechen still ab: lib/briefing.ts:118-121 `return { ok: false, error: ... }`, lib/sync.ts:910-914 `console.warn(...); return;`, lib/nutrition.ts:103-104 `return { gesendet: false, ... }`

Der Code-Teil stimmt unveraendert und ist der harte Kern: es gibt keinen Pfad, der dem Athleten mitteilt, dass proaktive Nachrichten wegen Budget aussetzen — nur `alert` ist ausgenommen. Die ZAHL im Beleg (7.65 $/Athlet/Monat, AUDIT-2026-08-18.md:49) hat aber den bis heute 04:23 UTC deployten ALTEN Stand gemessen, und genau die teuersten Posten wurden am 18.08. angefasst (9ba233b rollende Plangenerierung, 713240c Turnus-Neuaufbau woechentlich->dreiwoechentlich, F-02/F-11/F-15). Eigene Messung gegen Produktion: laufender Monat 3.18 / 2.63 / 1.35 / 0.45 $ nach 19 Tagen — aber auch diese 19 Tage liefen fast vollstaendig auf dem alten Code, sind also ebenfalls kein Beleg fuer den neuen. Ein Teil ist nachweislich behoben: Timeout-Zeilen kosten seit dem Wegfall des Haiku-Rueckfalls 0.0000 $ (api_usage, 15 Zeilen heute), der im Audit mit 6.20 $/Monat gefuehrte Posten F-20 ist damit strukturell weg.

**Neu zu messen:** api_usage ab 2026-08-19 04:23 UTC, mindestens 7 volle Tage, gruppiert nach user_id UND label. Entscheidend: der Posten 'plan' (war 46 % aller Ausgaben, 0.1205 $ pro Lauf bei 0 Cache-Read) und die Anzahl Plan-Laeufe pro Athlet und Woche — bei PLAN_MAX_AGE_DAYS=21 plus rollender Generierung muessten volle Neuaufbauten selten sein. Erst mit dieser Zahl laesst sich sagen, ob BUDGET_USD=5 noch zu niedrig ist.

---

### B-15 — Telegram-Webhook verarbeitet vollstaendig vor dem 200, update_id wird nicht zur Entdopplung genutzt

**Status:** TEILWEISE  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** klein: Deadline aus der Route durchreichen statt in askCoach neu zu starten, plus AbortSignal.timeout auf die zwei Telegram-fetch-Aufrufe; update_id-Reservierung optional obendrauf (Muster existiert in lib/repo.ts claimNotification)

**Beleg:** app/api/telegram/webhook/route.ts:48 `await handleTelegramUpdate(update)` vor :65 `return new Response("ok")`, bei :9 `maxDuration = 60`; lib/telegram.ts:104 `update_id: number` — grep findet ausserhalb der Typdeklaration nur scripts/telegram-bot.ts:47-49 (Polling-Skript); Gegenbeweis fuer den regulaeren Zug: lib/chatbot.ts:110 `mitSpur({ quelle: "messenger", userId, budgetMs: MESSENGER_BUDGET_MS }, ...)` und lib/llm/kontext.ts:269 `if (rest < FRIST_MINIMUM_MS) throw new ZeitbudgetErschoepft(rest)`

Beide Tatsachenbehauptungen des Befunds stimmen am aktuellen Code. Die Gegenpruefung hat aber recht, dass der Ausloeser fuer einen normalen Chat-Zug abgesichert ist: das Zeitbudget bricht vor dem harten Vercel-Abbruch selbst ab, und route.ts:47-63 faengt jeden Fehler und antwortet immer 200 — ein gefangener Fehler kann Telegram also nicht zur Wiederholung bringen. Die Restluecke ist real und praeziser als im Befund: das Budget startet ERST in askCoach (lib/llm/kontext.ts:90 `budgetEndetUm: Date.now() + opts.budgetMs`), nicht beim Eintreffen der Anfrage, und MESSENGER_BUDGET_MS (60_000) ist exakt so gross wie maxDuration (60) — es gibt also null Kopfraum fuer alles, was davor laeuft. Genau dort liegt unbegrenzte Netzarbeit: lib/telegram.ts:92-93 (getFile plus eigener Datei-Download) hat weder signal noch Timeout. Ein haengender Foto-Download ueber 8 s (FRIST_RESERVE_MS) schiebt das Budgetende hinter den harten Kill; dann geht kein 200 raus und Telegram wiederholt, ohne dass update_id das abfangen wuerde. Realer, aber enger Randfall — 'dringend' ist dafuer zu hoch.

---

### B-24 — Beim Trennen einer Garmin-Verbindung bleiben garmin_metrics und die daraus übernommenen Schwellenwerte dauerhaft stehen

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** klein — beim Provider garmin zusätzlich garmin_metrics für diesen Athleten löschen und in performanceSettings die unter __garmin vermerkten Felder zurücksetzen. Die Unterscheidung eigen/übernommen ist bereits implementiert und genau dafür gedacht.

**Beleg:** lib/verbindungTrennen.ts:67-72: `await deleteConnection(userId, provider);` dann nur `deleteActivitiesBySource` und `deleteHealthMetricsBySource` über SOURCE_BY_PROVIDER. `grep -rn "delete(garminMetrics)"` über lib/ und app/: 0 Treffer. `grep -rn "__garmin"` liefert genau zwei Treffer, beide in lib/garminMetrics.ts (:1329 Lesen, :1351 Schreiben) — kein Rücksetzen irgendwo. Gelesen wird die Tabelle weiterhin von neun Stellen: lib/briefing.ts:169, lib/chatbot.ts:158, lib/meal.ts:93, lib/nutrition.ts:114, lib/nutritionStore.ts:233, lib/plan.ts:866, lib/planRoll.ts:107, lib/sync.ts:942, app/admin/page.tsx:375.

Vollständig bestätigt, inklusive der Leser-Liste (ich zähle sogar neun statt der genannten acht). Zusammen mit B-20 ist die Wirkung doppelt: nach dem Trennen friert der Schnappschuss ein UND wird weiterhin als Gegenwart ausgegeben. Der Widerspruch zur eigenen Zusage im Dateikopf ("Datenhoheit, KONZEPT.md §3.2", lib/verbindungTrennen.ts:23-25) steht wörtlich in derselben Datei. Reines Code-Lesen, kein Produktionsbezug.

---

### B-35 — Der rueckwaerts geplante CTL-Zielpfad (R-04/R-05) ist toter Code

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** Umbau: Ziel-CTL-Tabelle je Sportart/Distanz neu anlegen, ctlZielpfad an die Wettkampf-Aufloesung in coach.ts:1636 ff. haengen, Kontext-Zeile, plus neuer Ausloeser in planRefreshNeed. Keine Migration.

**Beleg:** lib/zyklus.ts:247 `export function ctlZielpfad(` — grep ueber das Repo ohne node_modules findet ausser der Definition nur Selbstbezuege innerhalb derselben Funktion (zyklus.ts:272, 279, 280 fuer CTL_RAMP_MAX/CTL_RAMP_NACHHALTIG). Kein einziger externer Aufrufer.

Gegenpruefung bestaetigt und selbst nachgeprueft. Zusaetzlich verifiziert, was der Befund behauptet: planRefreshNeed (lib/plan.ts:296) hat zehn Ausloeser (Zeilen 332, 345, 368, 382, 388, 400, 411, 455, 459, 462) — keiner davon prueft ein CTL-Delta gegen eine Zieltrajektorie, und die Funktion bekommt weder Ziel-CTL noch Trajektorie als Parameter. Aufgerufen wird sie nur von app/api/cron/plan-review/route.ts:97 und app/plan/page.tsx:90. Schritt 1 aus 10.3 (Ziel-CTL aus Sportart, Distanz, Zielzeit) existiert nirgends — grep nach zielCtl/CtlZielpfad liefert nichts.

---

### B-37 — Trittfrequenz wird geschrieben und nie gelesen; die 80/20-Auswertung existiert nur fuer die letzte Einheit, nicht ueber Wochen

**Status:** TEILWEISE  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** Zweigeteilt: die 80/20-Wochensumme ist klein (reine Arithmetik ueber vorhandene zonenMinuten, eine Kontext-Zeile). Die Kadenz ist mittel: vierter Typ in WatchStepTarget, Durchreichen in lib/watchStepSchema.ts und lib/garminWorkouts.ts, plus Auswertung gegen das Zielband in der Post-Workout-Analyse.

**Beleg:** Kadenz: lib/garminActivityDetail.ts:267 `if (kadenz != null && kadenz > 0) detail.trittfrequenz = Math.round(kadenz)` und die Typdeklaration db/schema.ts:1062 `trittfrequenz?: number;` sind die EINZIGEN Fundstellen; db/schema.ts:450 `WatchStepTarget = { type: "heart_rate" | "power" | "pace" ... }` kennt kein cadence, obwohl node_modules/garmin-connect-sdk/dist/index.d.ts:2368 `type: 'cadence';` fuehrt. 80/20: lib/garminActivityDetail.ts:536-537 rechnet den lockeren Anteil und lib/coach.ts:606 zonenZeile rendert ihn.

Die Kadenz-Haelfte ist vollstaendig bestaetigt: geschrieben, nie gelesen, und auf der Uhr nicht als Ziel setzbar, obwohl das SDK es traegt. Die 80/20-Haelfte des Befunds ist ZU SCHARF formuliert — 'die Auswertung fehlt' stimmt nicht: renderZonenZeile (lib/garminActivityDetail.ts:525-545) rechnet `const anteil = Math.round((locker / gesamt) * 100)` und gibt '... Min, X% locker' aus, und coach.ts:606 stellt das in den Kontext. Was tatsaechlich fehlt, ist ausschliesslich die Aggregation ueber Wochen — und genau das sagt der eigene Code auch praezise, lib/garminCatalog.ts:298: 'Im Kontext steht nur die letzte Einheit mit dem Anteil im lockeren Bereich. Eine 80/20-Auswertung ueber Wochen ist ... noch nirgends gerendert.' Der Befund zitiert diese Zeile, verkuerzt sie aber zu 'die Auswertung fehlt'.

---

### B-40 — Ein A-Wettkampf steuert 94 % der Zeit ueberhaupt nichts — computeTaper kennt nur ein 21-Tage-Fenster

**Status:** TEILWEISE  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** mittel: computeTaper unangetastet lassen und eine `saisonLage(race, today, level)` danebenstellen (>16 Wochen allgemein, 16-8 spezifisch, 8-3 Wettkampfvorbereitung, dann Taper), Ergebnis als eine Zeile in buildFrameworkContext. Faellt weitgehend mit B-39 zusammen.

**Beleg:** BESTAETIGT: web/lib/framework.ts:289-332 — fuer Prioritaet A gilt `taperDays = level === 'einsteiger' ? 7 : 14`, der frueheste Zweig ist `daysUntilRace > taperDays && <= taperDays + 7` (pre-taper-overload, :307), alles darueber faellt auf framework.ts:332 `return { phase: 'keiner', note: 'Kein A-Wettkampf im Taper-Fenster.' }`. Eine `saisonLage` existiert nicht (grep: null Treffer). WIDERLEGT: web/lib/plan.ts:863 laedt `getRaces(userId)` fuer die Plan-Erstellung, und web/lib/phasePlan.ts:225 weist das Modell an, currentPhase 'anhand von Trainingslast/Form (TSB), den letzten Bloecken, Zielen und Wettkampf-Naehe' zu bestimmen.

Die Gegenpruefung hat recht, nicht der Befund. Der Code-Teil stimmt exakt: computeTaper deckt hoechstens 21 Tage ab. Nicht belegbar ist die Wirkungsaussage 'der Plan saehe identisch aus': die Wettkaempfe gehen als eigener Kontextblock in jede Plan-Erstellung, das Modell wird ausdruecklich auf Wettkampf-Naehe verpflichtet, und lib/mx.ts vorbereitungsLage rechnet ebenfalls rueckwaerts vom Renntag (allerdings nur bis 49 Tage und nur bei gesetztem Vorbereitungstyp). Der Restbefund bleibt real und ist genau der aus B-39: es gibt keine GERECHNETE Saisonphase, nur eine per Prompt erbetene — und genau diese Bauart hat in diesem Projekt schon versagt (Form -58, Longrun trotzdem empfohlen). Herabstufung auf Verbesserung ist gerechtfertigt.

---

### B-42 — Der rueckwaerts geplante CTL-Zielpfad (R-04/R-05) ist gebaut, aber toter Code

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** mittel: zuerst den fehlenden Eingabewert schaffen (Ziel-CTL aus Sportart + Distanz + Zielzeit, ausdruecklich als Erfahrungswert gekennzeichnet), dann an zwei Stellen anschliessen — eine Zeile im Kontext und ein Ausloeser in planRefreshNeed. Die Funktion selbst bleibt unveraendert.

**Beleg:** `grep -rn 'ctlZielpfad' lib/ app/ tests/` liefert genau EINEN Treffer: die Definition in web/lib/zyklus.ts:247. `grep -rn 'R-04|R-05'` ueber alle .ts/.tsx: null Treffer. `grep -in 'ctl' db/schema.ts`: null Treffer, es gibt also kein Feld fuer den zweiten Parameter `ctlZiel`. In tests/ kommt zyklus.ts nur in tests/_scratch_b29.test.mjs vor, und dort nur mit zyklusLage/derivedMesocycleWeek/testLage — ctlZielpfad wird von keinem Test aufgerufen.

Unveraendert und vollstaendig bestaetigt; die Gegenpruefung haelt ebenfalls stand. Die Funktion ist inhaltlich fertig (sie behandelt den Unrealistisch-Fall bei proWoche > CTL_RAMP_MAX korrekt, zyklus.ts:272-282), hat aber weder Aufrufer noch Eingabewert. Damit existiert im ganzen System keine Groesse, an der sich 'liege ich im Plan?' messen liesse. Anmerkung: dieser Punkt taucht im Bericht zweimal auf und darf nicht doppelt gewichtet werden.

---

### B-45 — Der volle Neuaufbau ist auf einen pro Cron-Lauf gedeckelt, und der Cron lief einmal taeglich

**Status:** TEILWEISE  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** klein: MAX_REGENERATIONS_PER_RUN gegen eine Zeitbudget-Pruefung tauschen (eine Datei, Muster liegt daneben), plus zwei Zeilen in DEPLOYMENT.md Abschnitt 13.

**Beleg:** web/vercel.json fuehrt jetzt DREI Eintraege: plan-review (30 3 * * *), plan-review-2 (30 11 * * *), plan-review-3 (30 19 * * *); app/api/cron/plan-review-2/route.ts und -3 sind reine `export { GET } from '../plan-review/route'`. Der veraltete Kommentar ist ersetzt (plan-review/route.ts:45-51 nennt jetzt die drei Pfade und haelt fest, dass es nie ein .github/ gab). UNVERAENDERT: app/api/cron/plan-review/route.ts:52 `const MAX_REGENERATIONS_PER_RUN = 1;`. DEPLOYMENT.md:290 und :458 nennen als externen Cron weiterhin ausschliesslich `/api/cron/activity-check`.

Zwei der drei Vorschlaege sind heute umgesetzt (Commit 181eaba): der irrefuehrende Kommentar ist korrigiert, und der Durchsatz hat sich von einem auf drei Neuaufbauten pro Tag verdreifacht. Der dritte Vorschlag steht noch: der Deckel haengt weiterhin an einer festen 1 statt am Zeitbudget, obwohl ROLL_BUDGET_MS (Zeile 56) das Muster daneben bereits richtig macht. Damit waechst der maximale Rueckstand weiter linear mit der Nutzerzahl, nur mit Faktor 1/3 — bei zwanzig Nutzern rund sieben Tage statt zwanzig. Ausserdem ist plan-review nach wie vor nicht in der externen Cron-Anleitung, haengt also allein an Vercels Hobby-Tages-Cron, waehrend DEPLOYMENT.md:23 den externen Dienst als 'die einzige harte Taktgarantie' bezeichnet.

---

### B-60 — Kosten sind nur pro einzelnem Athleten sichtbar; weder Gesamtsumme noch globale Obergrenze

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** eine Aggregat-Abfrage plus eine Zeile auf /admin (~40 Zeilen); ein zweiter Index auf createdAt braucht eine Migration; ein globales COACH_BUDGET_GESAMT_USD waere ein zusaetzlicher Schritt in bewerte()

**Beleg:** Jede Leseabfrage auf api_usage ist userId-gefiltert: lib/usage.ts:90 und :99 (leseKostenlage), lib/usage.ts:143 'where(and(eq(apiUsage.userId, userId), gte(apiUsage.createdAt, seit)))' (leseNutzungsReport). groupBy kommt in lib/usage.ts und lib/repo.ts null Mal vor. app/admin/page.tsx:359 'const nutzung = gewaehlt ? await leseNutzungsReport(gewaehlt.userId) : null'. Die Uebersichtstabelle app/admin/page.tsx:504-509 hat genau vier Spalten (Athlet/Morgennachricht/Hintergrund/Quellen), keine Kostenspalte. lib/budget.ts:17 'BUDGET_USD = Number(process.env.COACH_BUDGET_USD || "5")' gilt pro Athlet und Monat; grep nach BUDGET_GESAMT/GESAMT_USD/globalBudget: 0 Treffer. Index db/schema.ts:1798 'api_usage_user_created_idx'.on(t.userId, t.createdAt) — traegt eine globale Monatssumme nicht.

Reines Code-Lesen, unveraendert gueltig. Auch der Nebenbeleg stimmt: der Index deckt nur den userId-Pfad ab, eine Summe ueber alle Nutzer braeuchte einen zweiten auf createdAt. Dringlichkeit bewusst mittel statt hoch: bei den heute vier Konten ist die Handarbeit zumutbar und der Betreiber ist selbst eines davon — der Befund wird erst mit Nutzerwachstum scharf, dann aber sofort (200 Konten unter je 5 $ ergeben 1000 $, ohne dass irgendwo eine Zahl rot wird).

---

### B-68 — Bei fehlendem API-Schluessel fordert der Coach den ATHLETEN auf, web/.env.local zu bearbeiten

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** zwei Texte trennen, Persistierung im Produktionszweig weglassen, plus Log-Warnung — ~20 Zeilen in drei Dateien

**Beleg:** lib/coach.ts:2204 `export const mockCoachReply = '(Demo-Modus — kein API-Key gesetzt.) Hey! Trag deinen ANTHROPIC_API_KEY in web/.env.local ein …'`. Ausgeliefert an app/api/coach/route.ts:265-270 und lib/chatbot.ts:206-209 — beide rufen davor `addCoachMessage(..., 'assistant', mockCoachReply)`, der Text landet also dauerhaft im Verlauf. Kein NODE_ENV-Zweig irgendwo (grep ueber das Repo: nur diese eine Konstante plus lib/meal.ts:72 mit demselben Muster).

Unveraendert. Die Betreiber-Anweisung im Endnutzer-Kanal steht so noch da, inklusive Dateipfad und Variablenname, und wird persistiert — sie bleibt also auch nach der Behebung fuer immer im Verlauf des Athleten stehen. Praktisch feuert der Zweig heute nie, weil ANTHROPIC_API_KEY in Produktion gesetzt ist; erreichbar wird er ueber NEU-demomodus-openrouter (Athlet auf einem OpenRouter-Modell, Anthropic-Schluessel nicht gesetzt). Nicht dringend, aber billig und peinlich, wenn er einmal greift. Dritte Fundstelle, die der Befund nicht nennt: lib/meal.ts:72 gibt denselben Betreiber-Hinweis im Ernaehrungs-Ergebnis aus.

---

### B-69 — «Garmin verbunden — erster Sync ist gelaufen» ist nachweislich falsch

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** eine Zeile Text ehrlich machen (oder zusaetzlich dispatchProactiveCheck in connectGarminAction) — unter 10 Zeilen

**Beleg:** app/verbindungen/page.tsx:369 zeigt den Satz bei `connected === "garmin"`. lib/actions.ts:228-248 (connectGarminAction) ruft ausschliesslich `connectGarminForUser` und danach `redirect(ziel.fertig)` — kein Sync, kein afterSync, kein dispatchProactiveCheck. lib/garminConnect.ts:120-131 speichert nur `new DbTokenStorage(userId, email).save(result.tokens)`.

Die Tatsachenbehauptung stimmt unveraendert. Die Gegenpruefung stimmt ebenfalls und ist am Code belegt: app/page.tsx:65-71 startet `syncAllProviders(user.sub)` in `after()` bei jedem Dashboard-Aufruf, :77 `dispatchProactiveCheck` — der erste Dashboard-Aufruf ist leer, der zweite hat die Daten. Damit ist der Schaden ein kurzzeitig falscher Eindruck, kein dauerhafter Ausfall. Die Eskalation 'laeuft in Garmins Anti-Bot-Sperre' traegt nicht: 'Jetzt synchronisieren' stellt die gespeicherte Sitzung wieder her und macht keinen Login. Falsche Zusage ja, dringend nein.

---

### B-71 — Alle acht OAuth-Rueckwege enden bei State-Fehler auf einer nackten Textseite; fuenf lassen den Token-Tausch ungeschuetzt

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** pro Datei ~6 Zeilen: State-Fehler auf `Response.redirect(await rueckwegUrl({ error: … }))` umstellen und den Token-Tausch in try/catch legen — acht Dateien, keine neue Logik

**Beleg:** `new Response("Ungültiger OAuth-State — bitte erneut versuchen.", { status: 400 })` in strava:26, whoop:26, oura:26, polar:26, garmin:31, google-calendar:24, microsoft-calendar:31, suunto:48 — acht von acht. Ungeschuetzter Token-Tausch (kein try/catch): strava/callback:29 `await exchangeStravaCode(code)`, whoop:29, oura:29, polar:29, garmin:34. Richtig gemacht: suunto:51-60 und google-calendar:28-49 fangen ab und leiten per `rueckwegUrl({ error: … })` zurueck.

Beide Haelften unveraendert. Beim State-Fehler landet der Athlet auf einer weissen Seite mit einem Satz — keine Navigation, kein Weg zurueck ausser Adresszeile; der Fall ist realistisch (zweiter Tab, verworfenes Cookie, langsame Zustimmung). Beim geworfenen Token-Tausch greift mangels error.tsx (B-66) die englische Standardseite, und zwar NACHDEM der Athlet beim Anbieter bereits zugestimmt hat. Das Muster fuer die Behebung liegt im selben Verzeichnis bereits vor (suunto:53-60), es ist nirgends uebertragen worden.

---

### B-74 — Bleibt eine automatische Nachricht aus, hat der Athlet in der App keinen Anhaltspunkt

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** eine Statuszeile auf /profil aus vorhandenen Daten, ~40 Zeilen, keine Migration

**Beleg:** `grep -rn 'proactiveLastRun|proactive_last_run' app/ components/` liefert 0 Treffer (auch nicht in .ts). app/profil/page.tsx:461-527 (Abschnitt «Proaktives Morgen-Briefing», Ueberschrift Zeile 463) besteht ausschliesslich aus Schalter, Uhrzeit, Erklaertext und Speichern-Knopf — kein einziger Zustandswert. Fehlschlaege nur im Log: lib/deliver.ts:137, lib/briefing.ts:383/465.

Unveraendert. Die Daten liegen vor (athlete_profiles.proactive_last_run, sent_notifications) und werden ausschliesslich auf /admin gerendert. Blockiert der Athlet den Bot oder laeuft seine Garmin-Sitzung ab, merkt er nur, dass nichts kommt. Der Zusatzbefund der Gegenpruefung stimmt ebenfalls und ist inzwischen ein eigener Defekt — siehe NEU-briefing-nur-mit-messenger.

---

### B-77 — Zeitreserve aus dem MAXIMUM aller Durchgaenge, ohne Deckel gegen das Gesamtbudget

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** Zeilen: in cronBudget.ts:75 ein `Math.min(..., gesamtMs * 0.5)` ergaenzen; das Trennen von teuren und billigen Durchgaengen waere eine Datei.

**Beleg:** web/lib/cronBudget.ts:75 `gemessen ? Math.max(maxGemessen * ZUSCHLAG, MINDEST_RESERVE_MS) : startBedarfMs` und :78 `reichtNoch: () => Date.now() - start <= gesamtMs - reserve()`; ZUSCHLAG = 1.4 (:47), MINDEST_RESERVE_MS = 4_000 (:49), `maxGemessen = Math.max(maxGemessen, Date.now() - t0)` im finally (:88, zaehlt auch fehlgeschlagene Durchgaenge). Budgets unveraendert: activity-check/route.ts:47 TIME_BUDGET_MS = 50_000, morning-briefing/route.ts:28 und nutrition-check/route.ts:20 je 45_000.

Kein Zeichen von Aenderung — Datei traegt keinen Commit vom 18./19.08. Die Rechnung des Befunds haelt exakt: 8 s je Athlet -> Reserve 11.2 s -> Starts bei 0/8/16/24/32 s (32 <= 38.8) = 5 Athleten. Ein Durchgang von 39 s -> Reserve 54.6 s > gesamtMs 50 s -> die rechte Seite von :78 wird negativ, `reichtNoch` ist fuer den Rest des Laufs DAUERHAFT false. Im morning-briefing ist es schaerfer: Budget 45 s, ein 30-s-Durchgang ergibt schon 42 s Reserve, danach kommt in diesem Tick niemand mehr dran. Der Beleg ist reines Code-Lesen plus Arithmetik, keine Produktionsmessung — von der verspaeteten Auslieferung also nicht betroffen. Einschraenkung: die konkreten Startwerte (BEDARF_SYNC_MS 25_000, BEDARF_MODELLNACHRICHT_MS 32_000, :105/:106) stammen aus Beobachtungen vor dem Modellwechsel auf DeepSeek Flash und sind nur fuer den ERSTEN Durchgang massgeblich — der Defekt haengt nicht an ihnen. Entwarnung fuer heute: getUserIdsForBackgroundWork (lib/repo.ts:2618) und getProfilesDueForMorningBriefing sortieren aeltester zuerst, vertagte Athleten fallen also nicht aus, sondern rotieren; bei vier Konten ist die Wirkung null.

---

### B-78 — Alle vier Hintergrund-Routen arbeiten die Nutzer streng sequenziell in EINER Invocation ab

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** Umbau: Scheiben-Parameter in den Routen, Fan-out per fetch (Muster existiert bereits in lib/plan.ts dispatchInternal), plus eine Obergrenze fuer gleichzeitige Invocations — sonst schlaegt es auf Garmin und die Datenbank durch.

**Beleg:** web/app/api/cron/activity-check/route.ts:61 `for (const userId of userIds) {` mit `await budget.miss(...)` im Rumpf; identisches Muster in morning-briefing/route.ts:51 `for (const profile of due)`, nutrition-check/route.ts:35 und plan-review/route.ts:72. `grep -rn "scheibe|shard|slice=|Promise.all" app/api/cron/ lib/proactive.ts` liefert genau einen Treffer, und der ist unbeteiligt (lib/proactive.ts:284, zwei parallele Leseabfragen fuer EINEN Athleten).

Unveraendert. Kein Fan-out, keine Scheiben, kein Anstoss weiterer Invocations. Die drei neuen Routen dieser Woche (activity-check-daily, plan-review-2, plan-review-3) sind reine `export { GET } from ...`-Weiterleitungen auf dieselbe sequenzielle Schleife und erhoehen die Anzahl der TICKS, nicht den Durchsatz je Tick. Der Beleg ist reines Code-Lesen. Die im Befund genannten Durchgangsdauern stammen dagegen aus Kommentaren mit Produktionsbeobachtungen von vor dem 18.08. — die Groessenordnung des Engpasses haengt daran, die Existenz nicht.

---

### B-79 — Plan-Lebenszyklus haengt an EINEM Cron-Lauf pro Tag mit hoechstens EINEM Neuaufbau

**Status:** TEILWEISE  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** eine Datei: plan-review in den externen 10-Minuten-Cron aufnehmen (DEPLOYMENT.md plus die Route) oder MAX_REGENERATIONS_PER_RUN an die Athletenzahl koppeln; das eigene Feld planLastReviewedAt waere zusaetzlich eine Migration.

**Beleg:** BEHOBEN: web/vercel.json enthaelt jetzt drei Eintraege — `/api/cron/plan-review` (30 3 * * *), `-2` (30 11 * * *), `-3` (30 19 * * *), Commit 181eaba vom 19.08.; der irrefuehrende Kommentar ist ebenfalls korrigiert (plan-review/route.ts:43-51 sagt jetzt woertlich "dreimal taeglich ... einen GitHub-Actions-Zeitplan, den es in diesem Repo nachweislich nie gab"). OFFEN: app/api/cron/plan-review/route.ts:52 `const MAX_REGENERATIONS_PER_RUN = 1;` unveraendert, :57 `ROLL_BUDGET_MS = 45_000` mit `break` auf :79; lib/repo.ts:2667 sortiert weiterhin `planLastRegeneratedAt asc nulls first`, und `grep -n "updateAthleteProfile|planLast" lib/planRoll.ts` liefert 0 Treffer — das blosse Rollen schreibt den Sortierschluessel nach wie vor nicht fort. DEPLOYMENT.md:290 und :458 nennen als externen 10-Minuten-Cron weiterhin ausschliesslich `/api/cron/activity-check`.

Der Frequenz-Teil des Befunds ist erledigt: der Neuaufbau-Durchsatz hat sich von 1 auf 3 pro Tag verdreifacht, und das Rollen bekommt zwei Nachholchancen (die Tagesreservierung claimNotification "plan-roll" auf :152 verhindert dabei doppeltes Rollen). Zwei Teile stehen unveraendert: (1) MAX_REGENERATIONS_PER_RUN = 1 ist weiterhin installationsweit, nicht pro Athlet — bei 30 Athleten kommt jeder alle 10 statt alle 30 Tage dran, die Kurve bleibt linear falsch; (2) die Rotation haengt weiter am falschen Feld, ein eigenes planLastReviewedAt gibt es nicht. Fuer den Neuaufbau ist das unkritisch (recordRegenerationOutcome schreibt planLastRegeneratedAt fort, der Athlet rutscht ans Ende), fuer das Rollen bleibt die Reihenfolge ueber Tage stabil — die drei Laeufe entschaerfen das nur, weil bereits gerollte Athleten uebersprungen werden. Genau daran haengt aber der neue Befund NEU-planreview-prep. Beleg ist Code plus vercel.json, keine Produktionsmessung.

---

### B-80 — Stravas Rate-Limit gilt pro Anwendung — ein 429 wird im Aktivitaets-Abruf gar nicht erkannt

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** eine Datei fuer den billigsten wirksamen Teil (Polling-Intervall fuer Strava verlaengern, weil lib/stravaWebhook.ts neue Einheiten ohnehin sofort meldet); ein installationsweiter Zaehler aus X-RateLimit-Usage waere eine Datei plus eine Zeile in engine_settings.

**Beleg:** web/lib/strava.ts:135 `if (!res.ok) throw new Error(\`Strava-Aktivitäten-Abruf fehlgeschlagen: ${res.status}\`);` — unveraendert, ohne Backoff. `grep -rn "X-RateLimit|Retry-After|429" lib/ app/` findet in lib/strava.ts NULL Treffer; der einzige Strava-Ort mit 429 bleibt lib/stravaSegments.ts:69, und dort nur zum Schleifenabbruch. SEITENGROESSE 100 (:115), MAX_SEITEN 20 (:118). lib/sync.ts:107 `const afterUnix = Math.floor(Date.now() / 1000) - STRAVA_SYNC_LOOKBACK_DAYS * 86_400;` — unbedingt 90 Tage, ohne erstSync-Unterscheidung (die es an anderen Stellen sehr wohl gibt, sync.ts:195 und :428). Drosselung weiterhin nur pro Verbindung: lib/sync.ts:81 `MIN_AUTO_SYNC_INTERVAL_MS = 4 * 60 * 1000`. Kein installationsweiter Zaehler (grep GLOBAL_BUDGET/TokenBucket/globalRate: 0 Treffer).

Vollstaendig unveraendert, einschliesslich der Verschaerfung, die die Gegenpruefung ergaenzt hatte (sync.ts:107 zieht bei JEDEM Sync 90 Tage, nicht nur beim ersten — bei einem vielfahrenden Athleten dauerhaft zwei Seitenabrufe alle vier Minuten). Der selbsterhaltende Ausfall ist strukturell zwingend: ohne 429-Erkennung wird jeder Fehlschlag beim naechsten Tick unveraendert wiederholt. Die Zahl '30-50 Athleten' ist eine Hochrechnung aus Code-Konstanten, keine Messung — die Konstanten sind unveraendert, die Rechnung traegt also weiterhin. Heute mit vier Athleten rund 15 Anfragen je 15 Minuten gegen ein Kontingent von 200: keine akute Gefahr.

---

### B-81 — Garmin: ~100 Anfragen je Athlet und Stunde gegen eine inoffizielle Schnittstelle, ohne installationsweite Drosselung

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** Migration noetig: Token-Bucket-Zaehler in der Datenbank plus Pruefung in lib/sync.ts und lib/garminMetrics.ts; die Kopplung der Snapshot-Frequenz an die Zahl verbundener Konten waere zusaetzlich eine Zeile.

**Beleg:** web/lib/garminMetrics.ts:1116 `const SNAPSHOT_MAX_ALTER_MS = 20 * 60 * 1000;` mit dem Kommentar :1111 "ein Durchlauf sind 17 Anfragen an Garmins inoffizielle API"; :270 `const WOCHENBLOCK_MIN_ABSTAND_MS = 12 * 60 * 60 * 1000;`; lib/garminConnect.ts:58 `const HEALTH_DAILY_LOOKBACK_DAYS = 7;`. Einzige Drosselung weiterhin pro Verbindung (lib/sync.ts:81, 4 Minuten). Ein GarminRateLimitError bricht nur den LAUFENDEN Athleten ab (lib/garminMetrics.ts:586/:927, lib/garminActivityDetail.ts:233/:501) — es gibt keine Stelle, die den Zustand persistiert und die uebrigen Athleten desselben oder des naechsten Ticks aussetzen laesst.

Alle vier zitierten Konstanten stehen unveraendert an den genannten Zeilen, und die Suche nach einem uebergreifenden Budget (GLOBAL_BUDGET, TokenBucket, globalRate, installationsweit) liefert in lib/ und app/ null einschlaegige Treffer. Reines Code-Lesen, keine Produktionsmessung. Die im Befund genannte Selbst-Maskierung stimmt und ist der eigentliche Punkt: solange B-78 den Durchsatz deckelt, kommt bei vielen Athleten ohnehin nicht jeder oft dran — wird B-78 behoben, schlaegt dieses Risiko unmittelbar voll durch. Deshalb gehoert der Riegel VOR die Durchsatz-Erhoehung, nicht danach.

---

### B-86 — Die E-Mail-Adresse wird nie bestaetigt

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** Eine Spalte (Migration, gemeinsam mit B-85), ein Banner-Zustand im Layout, eine Bestaetigungsroute. Zugang bewusst nicht blockieren.

**Beleg:** app/api/auth/signup/route.ts:25-31: `db.insert(users)` → `db.insert(athleteProfiles)` → `createSessionToken` → `setSessionCookie` — kein Zwischenschritt, keine Bestaetigung. db/schema.ts:14-20 hat keine Spalte `emailVerified`/`verifiedAt`. Die Adresse wird ausschliesslich als Login-Kennung genutzt (lib/auth.ts:126 `findUserByEmail`), nie kontaktiert (siehe B-85: 0 Treffer fuer Mailversand).

Reines Code-Lesen, von der Deploy-Luecke nicht betroffen. Der Befund ist korrekt, seine Dringlichkeit haengt aber an B-85: heute ist die Folge nur der Tippfehler, der zusammen mit dem fehlenden Reset ein Konto beim ersten vergessenen Passwort toetet. Die zweite genannte Folge (Benachrichtigungen an Unbeteiligte) kann heute noch gar nicht eintreten, weil es keinen Mailversand gibt — sie entsteht erst in dem Moment, in dem B-85 umgesetzt wird. Genau deshalb gehoeren beide in denselben Schritt.

---

### B-90 — Es gibt keine Fehlerseite und keine 404-Seite

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** Drei kleine Dateien (app/error.tsx, app/not-found.tsx, app/global-error.tsx), unter einer Stunde. Keine Migration, kein Eingriff in bestehende Logik — der billigste Punkt dieser Gruppe nach B-91.

**Beleg:** `find app -name error.tsx -o -name not-found.tsx -o -name global-error.tsx -o -name loading.tsx`: kein einziger Treffer im gesamten Projekt (selbst nachgemessen). VERSCHAERFEND und im Befundtext nicht erwaehnt: lib/auth.ts:105-106 ruft in `requireAdmin` bewusst `notFound()` auf ("Bewusst 404 statt 403") — dieser Pfad ist also nicht hypothetisch, sondern wird vom Code aktiv ausgeloest, und ein Nicht-Admin, der /admin aufruft, landet garantiert auf Next.js' englischer Standard-404 statt auf einer Seite der App.

Reines Code-Lesen, von der Deploy-Luecke nicht betroffen. Die Gegenpruefung haelt, und der Fall ist beobachtet statt hypothetisch: CLAUDE.md dokumentiert zweimal genau dieses Bild in Produktion (Sessions 3 und 18, jeweils eine nicht angewendete Migration). Zusammen mit dem Fehlen jeder Kontaktmoeglichkeit (siehe B-89) hat ein fremder Nutzer bei einem Ausfall weder Erklaerung noch Weg zurueck noch jemanden, den er fragen kann.

---

### E-01 — OpenRouter ist in Produktion scharf, lokal aus — zwei verschiedene Systeme

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** eine Zeile (`ENABLE_OPENROUTER=1` in web/.env.local) — oder bewusst getrennt lassen und die Differenz dokumentieren; das ist die Entscheidung, nicht der Aufwand

**Beleg:** web/.env.local enthaelt `OPENROUTER_API_KEY`, aber `grep -c ENABLE_OPENROUTER .env.local` = 0. lib/llm/modelle.ts:197 `export const openrouterAktiv = (): boolean => process.env.ENABLE_OPENROUTER === "1";` und :221 `if (!openrouterAktiv()) return { ok: false, grund: "OpenRouter ist nicht scharfgeschaltet (ENABLE_OPENROUTER)" };`. Produktion 19.08. neu gemessen: api_usage der letzten 3 Tage `deepseek/deepseek-v4-flash-0731: n=113, zuletzt 2026-08-19T04:33` — also nach dem Deploy um 04:23; user_model_settings zeigt fuer alle drei Konten chat/proaktiv auf Flash.

Die Entscheidung ist nicht getroffen, und die Divergenz besteht heute unveraendert — deshalb offen und nicht messung-veraltet: ich habe die Produktionsseite gegen den NEUEN Codestand nachgemessen (113 Aufrufe, juengster nach dem Deploy), sie ist also nicht dem alten Stand zuzuschreiben. Praktische Folge unveraendert: lokal blockt modellErlaubt jedes OpenRouter-Modell hart, alles laeuft auf Anthropic. Genau die neuesten und am wenigsten erprobten Pfade — Schema ueber OpenRouter, `strict: true`, Anbieter-Rueckfall — sind lokal nicht ausfuehrbar, waehrend der Anthropic-Schema-Zweig, den man lokal testet, in Produktion nur noch der Rueckfall ist. Nebenbefund aus derselben Abfrage: `claude-haiku-4-5: n=68` in denselben 3 Tagen, das ist der Rueckfallpfad und keine Konfiguration — wer die Kosten beurteilt, sollte wissen, dass gut ein Drittel der Aufrufe nicht auf dem gewaehlten Modell landet.

---

### F-04 — strict: true mit optionalem watchSport — Schema verletzt weiterhin die OpenAI-Strict-Semantik

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** Schema-Aenderung: watchSport in `required` und die Abwesenheit ueber einen Enum-Leerwert ausdruecken, in zwei Dateien (planRoll.ts, phasePlan.ts). Dazu die Lesestellen, die heute `typeof w.watchSport === "string"` pruefen (planRoll.ts:217, :301), auf den Leerwert erweitern.

**Beleg:** web/lib/planRoll.ts:66 `watchSport: { type: "string", enum: [...WATCH_SPORTS] }` und :69 `required: ["date", "title", "detail", "durationMin", "watchEligible", "sessionTyp"]` — watchSport fehlt. Identisch in web/lib/phasePlan.ts:91/:105. Gesendet mit web/lib/llm/aufruf.ts:230 `json_schema: { name: a.schemaName ?? "antwort", strict: true, schema: a.schema }`. Kein Post-Processing: `a.schema` geht unveraendert durch (grep ueber lib/llm/*.ts findet ausser dem Modell-Registry-Kommentar kein einziges `required`).

Code-Lesen, keine Produktionsmessung — der Befund traegt unveraendert. ZWEI Praezisierungen, die ihn schaerfen statt entschaerfen: (1) Der einzige Pfad, der ein Schema ueber OpenRouter mit strict:true sendet, ist plan-roll mit ROLL_SCHEMA (planRoll.ts:178 und :286 ueber frageModell). Dessen Modell ist PRO, und PROs Anbieterliste (modelle.ts:154) ist ["fireworks","together","phala","cloudflare"] — DeepInfra steht dort GAR NICHT drin. Die Entlastung des Befundtextes ("DeepInfra toleriert es offenbar, dagegen wurde getestet") deckt diesen Pfad also nicht ab; getestet ist kein einziger der vier tatsaechlich moeglichen Anbieter. (2) PLAN_SCHEMA kann den strict-Pfad derzeit gar nicht erreichen: "plan" routet ueber modelRouting.ts:392 immer auf SONNET/HAIKU, weil `opts.wahl?.plan` durch F-12 konstant undefined ist. Die Exposition ist damit exakt ein Pfad — und der ist erst seit heute 04:23 UTC ueberhaupt deployt, hatte also noch nie Gelegenheit, den 400er zu zeigen.

---

### F-07 — Schema-Uebersetzung existiert zweimal — und die Kopien sind bereits an drei Stellen auseinander

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** Umbau: die Request-Formung fuer den OpenRouter-Zweig (provider-Block, reasoning, usage, response_format, Frist, Antwortauswertung) in eine gemeinsame Funktion ziehen, die beide benutzen. Die Aufruf-Funktionen selbst bewusst getrennt lassen — strukturiert.ts streamt und kann Bilder.

**Beleg:** web/lib/llm/aufruf.ts:230 `json_schema: { name: a.schemaName ?? "antwort", strict: true, schema: a.schema }` gegen web/lib/llm/strukturiert.ts:282 `json_schema: { name: "antwort", strict: true, schema: a.schema }`; dazu die Anthropic-Form doppelt in aufruf.ts:296 und strukturiert.ts:149 (byte-gleich).

Unveraendert, und der Befund untertreibt: er nennt EINE Abweichung (schemaName gegen fest verdrahtetes "antwort"). Tatsaechlich sind es drei, zwei davon funktional. (a) Zeitbudget: aufruf.ts:192 `setTimeout(() => abbruch.abort(), fristMs(OPENROUTER_FRIST_MS))` gegen strukturiert.ts:254 `setTimeout(() => eigener.abort(), OPENROUTER_FRIST_MS)` — die zweite Kopie kennt das geteilte Zeitbudget nicht (siehe NEU-strukturiert-frist). (b) Antwortauswertung: aufruf.ts:246 sendet `usage: { include: true }` und liest :259 `String(j.provider ?? ...)`; strukturiert.ts sendet das nicht und raet den Anbieter :309 (siehe NEU-strukturiert-antwort). Das ist genau die im Befund vorhergesagte Drift, nur schon eingetreten — und sie steht in einer Datei, deren Kopfkommentar (aufruf.ts:1) "die eine Stelle, an der ein Modellaufruf tatsaechlich stattfindet" verspricht.

---

### F-09 — races.updatedAt wird in keinem Schreibpfad fortgeschrieben

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** klein, aber erst nach NEU-wettkampf-ausloeser-tot sinnvoll; dazu eine Entscheidung: gezieltes Setzen in den echten Aenderungspfaden (1691, 1904) statt pauschalem $onUpdate, damit die Kalender-Pfade nicht mitfeuern

**Beleg:** db/schema.ts:1383 `updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),` — weiterhin ohne `.$onUpdate(...)`. `grep -rn updatedAt lib/ app/` trifft ausserhalb von lib/plan.ts:316/397 nur lib/engines/settings.ts und lib/llm/modellWahl.ts, also andere Tabellen; lib/repo.ts nennt den Namen kein einziges Mal, obwohl dort sieben update-Pfade auf racesTable liegen (1691, 1815, 1854, 1889, 1904, 3018, 3038). Produktion 19.08.: 15 Wettkaempfe, davon 0 mit `created_at <> updated_at`.

Der Befund ist am Code und an den Daten bestaetigt — mit einer Korrektur, die seine Reihenfolge umdreht: die Diagnose "neuer Wettkampf → erkannt, verschobener → nicht" trifft nicht zu, weil der Ausloeser gar keinen der beiden Faelle sieht (siehe NEU-wettkampf-ausloeser-tot). F-09 ist damit die ZWEITE Haelfte des Problems, nicht die erste: selbst mit korrekt fortgeschriebenem updatedAt bliebe der Ausloeser stumm, solange getRaces das Feld nicht durchreicht. Die im Befund benannte Entscheidung bleibt offen und ist real: die Kalender-Uebernahme schreibt in lib/repo.ts:1815, 1854, 1889, 3018 und 3038 ebenfalls auf races — ein verschobenes Spiel SOLL ausloesen, ein blosses Nachtragen der Herkunft (sourceCalendarId/sourceEventId) nicht. Ein pauschales $onUpdate macht aus jedem Kalender-Abgleich einen Neuaufbau-Ausloeser.

---

### F-19 — Drei Werkzeug-Runden gegen ein Call-Budget von zwei

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** klein: beide Zahlen aus einer Konstante ableiten oder CALL_BUDGET auf Runden+Abschluss+Rückfall heben. Eine Konstante, zwei Fundstellen.

**Beleg:** app/api/coach/route.ts:405 `const MAX_TOOL_ITERATIONS = Number(process.env.COACH_TOOL_RUNDEN || "3") + (imKennenlernen ? 1 : 0);` und lib/chatbot.ts:308 identisch. Dagegen lib/llm/kontext.ts:35 `export const CALL_BUDGET = 2;` und kontext.ts:86 `budget: opts.budget ?? (opts.quelle === "web" || opts.quelle === "messenger" ? CALL_BUDGET : CALL_BUDGET_HINTERGRUND)`. Dev-Wurf unverändert in kontext.ts:141-144: `if (s.verbraucht >= s.budget) { s.ueberzogen++; if (process.env.NODE_ENV === "development") throw new BudgetUeberschritten(...) }`.

Reines Code-Lesen, keine Produktionsmessung im Beleg — trägt unverändert. Beide Zahlen stehen weiterhin nebeneinander und widersprechen sich. Real sind es sogar mehr als drei Runden: coach/route.ts:477 iteriert über `MAX_TOOL_ITERATIONS + extraRunden`, extraRunden wird in Zeile 545 auf 1 gesetzt (Kürzungs-Wiederholung); dazu der Abschluss-Aufruf (route.ts:642) und der Rückfall-Aufruf (route.ts:606). Beide Wirkungen bestehen: lokal wirft jedes zweischrittige Gespräch mit BudgetUeberschritten, in Produktion zählt `ueberzogen` planmässig hoch und ist als Messlatte entwertet. EINE TEILAUSSAGE IST INZWISCHEN ÜBERHOLT: der Befund schliesst, die geteilte Frist liege 'regelmässig unter den 35 s'. Seit Commit 5d15ec5 steht app/api/coach/route.ts:45 auf maxDuration = 300, also budgetMs = 300_000; fristMs rechnet (300_000 - 8_000)/2 = 146_000 und die Deckelung auf OPENROUTER_FRIST_MS greift — der Web-Chat bekommt jetzt die vollen 35 s. Nur der Messenger-Pfad ist noch betroffen: MESSENGER_BUDGET_MS = 60_000 (kontext.ts:227) ergibt (60_000-8_000)/2 = 26_000 ms für den ersten Aufruf.

---

### F-20 — 28 % der Chat-Aufrufe fallen in einen Timeout zurück, und der Rückfall kostet das Sechsfache

**Status:** MESSUNG VERALTET  ·  **Dringlichkeit:** mittel

**Beleg:** Die gemessene Mechanik existiert im Chat nicht mehr: lib/llm/chatAufruf.ts:514-527 `// KEIN Rueckfall auf Claude mehr (18.08.). ... throw new AnbieterNichtErreichbar(a.model, grund, { cause: err });`. Gehört zu Commit 5d15ec5 vom 18.08. — einer der neunzehn nie gepushten Commits, deployt erst am 19.08. um 04:23 UTC. Derselbe Commit hob lib/llm/aufruf.ts:76 OPENROUTER_FRIST_MS von 20_000 auf 35_000 und app/api/coach/route.ts:45 maxDuration von 60 auf 300. Beide Chat-Pfade laufen ausschliesslich über chatAufruf (coach/route.ts:482/606/642, chatbot.ts:357/461/509), nicht über das noch rückfallfähige frageModell.

Die Zahlen (n=60 / n=46 / n=23 Rückfälle, 0.6197 $) stammen aus der Produktionsabrechnung der drei Tage vor dem Audit — also aus dem alten Codestand mit 20-s-Frist, 60-s-Function und aktivem Chat-Rückfall auf Haiku. Alle drei Ursachen sind seit dem Deploy weg. Der Kostentreiber, den der Befund benennt ('23 Rückfälle kosten fast das Sechsfache aller 60 erfolgreichen Flash-Aufrufe'), kann im Chat gar nicht mehr entstehen: ein Timeout wirft jetzt, schreibt eine api_usage-Zeile mit NULL Tokens und fallback_grund='timeout' (chatAufruf.ts:501-512) und der Athlet liest einen ehrlichen Satz (lib/llm/rueckfall.ts:172-179). Auch die Timeout-RATE ist nicht mehr aussagekräftig, weil die Frist im Web von effektiv 20 s auf 35 s gestiegen ist. Der Befund als Kostenaussage ist hinfällig; übrig bleibt eine offene Messfrage — und ein Teil der Mechanik lebt im Roll-Pfad weiter, siehe NEU-roll-rueckfall.

**Neu zu messen:** Nach mindestens drei vollen Tagen auf dem neuen Stand gegen api_usage neu auswerten: (1) Anteil der Zeilen mit label='chat' und fallback_grund='timeout' an allen Chat-Zeilen — diese Zeilen haben jetzt 0 Tokens und cost_usd 0, sind also nur noch ein Zuverlässigkeits-, kein Kostenmass. (2) duration_ms-Verteilung der ERFOLGREICHEN Chat-Aufrufe je model, um zu prüfen, ob 35 s der richtige Wert ist (p95 statt runder Zahl). (3) Web und Messenger getrennt rechnen: Web hat 300 s Budget und volle 35 s Frist, Messenger nur 60 s Budget und effektiv rund 26 s — die beiden gehören nicht in einen Topf. (4) Neu zu beantworten: wie oft Athleten jetzt den Fehlertext statt einer Antwort sehen; das ersetzt den stillen Rückfall und ist der Preis der Änderung. Voraussetzung für (1) und (2) bleibt F-23, sonst ist keine Aufschlüsselung nach Anbieter möglich.

---

### F-21 — "Woche nachgebessert" wird auch gemeldet, wenn die Nachbesserung scheiterte

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** wenige Zeilen: ein eigenes Flag (z.B. `nachgebessert`), das erst nach dem erfolgreichen setPlannedWorkout des zweiten Durchgangs gesetzt wird, und die Meldung in planRoll.ts:338 daran haengen statt an befundText; im Fehlerfall stattdessen den Befund ehrlich als 'Woche driftet, Nachbesserung fehlgeschlagen' melden

**Beleg:** web/lib/planRoll.ts:247 `let befundText = "";` → planRoll.ts:271 `befundText = kritisch.map((b) => `- ${b.text}`).join("\n");` steht VOR dem zweiten Modellaufruf (planRoll.ts:273 `const zweite = await frageModell({...})`), vor dem `JSON.parse` (planRoll.ts:289) und vor der Schreibschleife (planRoll.ts:290-306). Das umschliessende `catch` (planRoll.ts:308-312) macht ausschliesslich `console.error(...)`. Gemeldet wird danach unbedingt in planRoll.ts:338 `if (befundText) hinweise.push("Woche nachgebessert: " + ...)`. Der Cron reicht das ungeprueft weiter: web/app/api/cron/plan-review/route.ts:161 `for (const h of roll.hinweise) skipped.push(...)`.

Reines Code-Lesen, keine Messung — vom Deploy-Rueckstand nicht betroffen, und die Zeilennummern des Befunds stimmen bis auf eine Verschiebung um vier Zeilen (271/273/338 statt 271/273/338 — passt exakt). Drei Wege fuehren zur falschen Erfolgsmeldung: der zweite Modellaufruf wirft, das JSON ist unlesbar, oder das Modell liefert nur Tage, die planRoll.ts:292 `if (!erlaubt.has(d)) continue;` still verwirft. In allen drei Faellen wurde NICHTS nachgebessert und der Bericht behauptet das Gegenteil — ausgerechnet in dem Kanal, der ueber das Geschehene Auskunft geben soll. TEILKORREKTUR am Befundtext: der Zusatz 'liefert der zweite Vorschlag weniger Tage, behauptet der Bericht mehr, als geschrieben wurde' traegt so nicht. `angehaengt`/`ausgebaut` (planRoll.ts:223) listen die im ERSTEN Durchgang geschriebenen Tage, und die stehen weiterhin in der Datenbank — der zweite Durchgang ueberschreibt sie nur (Upsert). Falsch ist allein das Wort 'nachgebessert'; die Tagesliste selbst stimmt.

---

### F-22 — Zwei geaenderte Vorgaben wirken nicht, weil gespeicherte Werte sie ueberstimmen

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** ein Klick auf /admin ('Alle zurueck auf die Code-Vorgabe'); die Sichtbarkeit abweichender Werte waere ein eigener kleiner Umbau

**Beleg:** web/lib/engines/settings.ts:207-212 »const werte = { ...STANDARD_ENGINE_SETTINGS }; for (const [key, value] of Object.entries(gespeichert)) { if (typeof value === "number" …) (werte)[key] = value; }«; Code-Vorgaben :34/36/37/79 (memoryBasisAnzahl 10, memoryMaxZeichen 400, memoryBudgetZeichen 2000, werkzeugeNachladen 0); Produktion (heute read-only gelesen, engine_settings id='global', updated_at 2026-08-08T20:47Z): werkzeugeNachladen 1, memoryBasisAnzahl 6, memoryMaxZeichen 200, memoryBudgetZeichen 600

Der Kern haelt und ist heute frisch belegt: die gespeicherte Zeile ist seit dem 08.08. unberuehrt und ueberstimmt weiterhin alle vier neuen Vorgaben — und das wird erst jetzt relevant, weil die neuen Vorgaben ueberhaupt erst seit 04:23 UTC in Produktion sind. Die WIRKUNG hat der Befund aber zu breit beschrieben, das gehoert korrigiert: in Produktion laeuft der Chat auf DeepSeek Flash (60 von 74 Aufrufen seit dem Umstellen der globalen Wahl am 17.08. 19:01; alle drei Athleten-Eintraege in user_model_settings stehen auf Flash), und dort sind BEIDE Effekte bereits durch andere Sperren neutralisiert. modelRouting.ts:540 setzt »werkzeugeNachladen: istFremdesModell(model) ? false : …« — bei Flash also hart false, unabhaengig von der gespeicherten 1. Und kontextVollFuer(Flash) ist true (modelle.ts:291-303, Preis 0.08 < 0.35), womit coach.ts:1290 auf memoryVollOpts umschaltet: 25 Eintraege / 900 Zeichen / 6'000 Zeichen Budget statt der gespeicherten 6/200/600. Die Behauptung 'das Gedaechtnis bleibt bei 600 Zeichen' trifft also nur die 14 Chat-Aufrufe, die seit dem 17.08. auf Haiku gelandet sind (~19 %, vermutlich der Timeout-Rueckfall aus F-20) — dort beissen die gespeicherten Werte tatsaechlich. Der Vorschlag bleibt richtig, ist aber billiger als beschrieben: resetEngineSettingsAction (lib/adminActions.ts:122) schreibt STANDARD_ENGINE_SETTINGS in einem Klick.

---

### F-23 — Anbieternamen kommen unnormalisiert in die Abrechnung

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** sehr klein: beim Schreiben in usage.ts kleinschreiben und Leerzeichen normalisieren (eine Zeile, wirkt für beide Aufrufpfade). Bestandsdaten optional per einmaligem UPDATE angleichen.

**Beleg:** lib/llm/aufruf.ts:259 `provider: String(j.provider ?? anbieterListeFuer(a.model)[0] ?? "openrouter"),` und wortgleich lib/llm/chatAufruf.ts:425. Geschrieben wird der Wert ungeprüft in lib/usage.ts:55 `provider: e.provider ?? null,`. Gegenprobe: `grep -rn "toLowerCase()" lib/llm/ lib/usage.ts` liefert null Treffer — es gibt nirgends eine Normalisierung.

Der Kern des Befunds ist eine Code-Eigenschaft und am aktuellen Stand direkt ablesbar: der Wert kommt roh aus OpenRouters JSON-Antwort und wandert unverändert in die Spalte. Die zitierten Zählungen (DeepInfra n=46 / deepinfra n=9 / Sail Research n=5) sind zwar eine Messung vom alten Stand, aber nur Illustration — der Schreibpfad hat sich seit dem Audit nicht geändert, dieselben Schreibweisen entstehen weiterhin. Der zweite Teil des Belegs trägt ebenfalls: lib/llm/aufruf.ts:210 `allow_fallbacks: true` ist unverändert aktiv, es wird also weiter auf Ausweichanbieter geroutet, deren Namen in beliebiger Schreibweise ankommen. Die praktische Folge ist heute grösser als beim Audit: die Auswertung, die F-20 zum Neu-Messen braucht (Timeout-Rate je Anbieter), ist ohne Normalisierung nicht sauber gruppierbar — und es gibt bislang gar keine Ansicht dafür: app/admin/page.tsx:1196 zeigt `r.entscheidung.provider` aus dem Routing ("openrouter"/"anthropic"), nicht den tatsächlich bedienenden Anbieter aus api_usage.

---

### NEU-briefing-nur-mit-messenger — Ohne Telegram/WhatsApp laesst sich das Morgen-Briefing gar nicht einschalten — obwohl die Zustellung laengst ueber den Web-Chat geht

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** vier `disabled`-Attribute entfernen und den Hinweistext auf «ohne Messenger steht die Nachricht nur im Chat» umschreiben — unter 20 Zeilen

**Beleg:** app/profil/page.tsx:488, 499, 510, 520 setzen `disabled={!hasMessenger}` auf Checkbox, Zeitfeld, Speichern- und Loeschen-Knopf; `hasMessenger` = Zeile 65 (nur telegram/whatsapp). Dem gegenueber lib/deliver.ts:75 `const webAktiv = !messengerOk && athletAktiv;`, :77 `moeglich: messengerOk || webAktiv` und :126 `return { ok: true, fehler: null, kanal: "web" }`.

Die Oberflaeche ist strenger als der Code dahinter. Seit lib/deliver.ts auch rein ueber den Web-Chat zustellt (Kanal 'web', sobald der Athlet in den letzten Tagen selbst geschrieben hat), ist die Sperre auf /profil sachlich falsch: ein Athlet ohne Messenger koennte die Nachricht bekommen, darf sie aber nicht aktivieren. Der Erklaertext daneben (:471-479) behauptet zusaetzlich, man brauche Telegram oder WhatsApp dafuer. Fiel bei der Gegenpruefung zu B-74 auf, steht im Befund selbst nicht.

---

### NEU-caldav-href — CalDAV: die vom fremden Server gelieferte Kalender-Adresse wird gespeichert und bei jedem Sync mit den Zugangsdaten abgerufen

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** Zeilen: in caldavKalenderListe jeden aufgeloesten href gegen istInternerHost pruefen und nicht-uebernehmen, und dieselbe Pruefung zusaetzlich in sync.ts vor dem Abruf der gespeicherten externalId — Letzteres deckt Bestandszeilen ab, die schon in der Datenbank stehen.

**Beleg:** web/lib/calendar/caldav.ts:158 `externalId: absolut(home, href)` — `href` stammt unveraendert aus der PROPFIND-Antwort des Servers (Zeile 142), `absolut` (Zeile 83-89) loest es nur relativ auf und prueft nichts. Diese externalId wird ueber lib/calendarActions.ts:80 `upsertCalendars(...)` persistiert und in web/lib/calendar/sync.ts:135-136 bei jedem Sync als Ziel benutzt: `return caldavTermine(z, kalender.externalId, vonIso, bisIso);` — mit `dav()` und damit erneut `redirect: "follow"` und Basic-Auth.

Nicht im Audit enthalten, macht aber die naheliegende Behebung von B-51 unvollstaendig. Wer nur `serverUrl` beim Verbinden gegen istInternerHost prueft, hat den Weg nicht geschlossen: der Athlet gibt einen oeffentlichen, aber vom Angreifer kontrollierten CalDAV-Server an (oder ein kompromittierter Anbieter reicht), dieser meldet als Kalender-href eine absolute interne Adresse zurueck, und die landet dauerhaft in der Datenbank. Ab dann laeuft der Abruf bei JEDEM Sync serverseitig gegen das interne Netz, ohne dass der Athlet noch beteiligt waere. Anders als beim Erst-Verbinden geht dieser Aufruf ausserdem Same-Origin-artig los, der Authorization-Header wird also nicht durch die Redirect-Regel entfernt.

---

### NEU-ics-groesse — Groessendeckel greift erst NACH dem vollstaendigen Download — CalDAV hat gar keinen

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** Zeilen: Content-Length vorab pruefen und den Rumpf ueber den Reader mit laufendem Zaehler lesen statt res.text(); fuer caldav.ts denselben Deckel ueberhaupt erst einfuehren.

**Beleg:** web/lib/calendar/icsFeed.ts:97-98: `const text = await res.text(); if (text.length > MAX_BYTES) throw new IcsFeedError("Der Kalender ist zu gross (über 2 MB).");` — die 2-MB-Grenze (Zeile 20) wird erst geprueft, wenn der Rumpf bereits vollstaendig im Speicher liegt; weder Content-Length noch ein Stream-Abbruch davor. web/lib/calendar/caldav.ts:68: `return { status: res.status, text: await res.text(), headers: res.headers };` — dort gibt es ueberhaupt keinen Deckel, und diese Funktion laeuft fuer alle vier PROPFIND/REPORT-Aufrufe.

Nicht im Audit enthalten, beim Lesen von B-51 gefunden. Die Ziel-Adresse kommt in beiden Faellen vom Nutzer (icsFeed ueber das Feed-Feld, caldav ueber serverUrl bzw. die vom fremden Server gelieferte externalId). Ein boesartiger oder bloss kaputter Host kann damit den Serverspeicher fuellen, bis die Vercel-Invocation stirbt — die einzige Bremse ist der 20-Sekunden-Timeout (icsFeed.ts:82, caldav.ts:53), und in 20 Sekunden passen bei guter Anbindung hunderte MB. Betrifft jeden Sync erneut, also wiederholt und ohne Zutun des Athleten. Zusammen mit B-51 sind das dieselben zwei fetch-Aufrufe, die ohnehin angefasst werden muessen.

---

### NEU-oauth-kodierung — OAuth-Fehlertexte sind inkonsistent kodiert: im Chat Prozent-Kauderwelsch, auf /verbindungen ein 500er

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** Kodierung vereinheitlichen (Erzeuger nie vorkodieren, Anzeige nie dekodieren) plus die Uebersetzungsfunktion aus B-67 — ~50 Zeilen ueber 6 Dateien

**Beleg:** app/verbindungen/page.tsx:364 rendert `{decodeURIComponent(error)}`, app/coach/page.tsx:75 dagegen `verbindungsFehler={error}` roh. Die Erzeuger sind uneinheitlich: vorkodiert in google-calendar/callback:48, microsoft-calendar/callback:48, polar/callback:62, suunto/callback:59 (`rueckwegUrl({ error: encodeURIComponent(text) })`), NICHT vorkodiert in lib/actions.ts:170 (`?error=${encodeURIComponent(syncError)}`), :243, :273, :426.

Selbst nachgestellt und beide Symptome bewiesen: (1) `rueckwegUrl` ruft `url.searchParams.set(...)` und kodiert ein zweites Mal — Next liefert dem Chat dann `Polar%20verlangt%20100%25%20Einwilligung`, und CoachChat.tsx:240 zeigt genau das an. (2) Umgekehrt: ein einfach kodierter Text mit rohem Prozentzeichen (lib/actions.ts:170 reicht die Sync-Fehlermeldung des Anbieters durch) kommt bei Next als `Fehler 100% ungueltig` an, und `decodeURIComponent` wirft darauf URIError — die Server-Komponente stirbt, und ohne B-66 sieht der Athlet die englische Standardseite. Ein Doppel-Dekodieren an einer Stelle und gar keines an der anderen ist die Ursache; sie gehoert zusammen mit B-67 an EINER Stelle geloest (eine Funktion, die den Slug uebersetzt und den Rest neutralisiert, statt Kodierung hin und her).

---

### NEU-pace-schreibwege-ungeprueft — Zwei weitere Schreibpfade auf thresholdPaceMinPerKm ohne Plausibilitaetspruefung

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** klein: paceIstPlausibel an beiden Stellen aufrufen (lib/performanceTool.ts:96, lib/actions.ts:763) und im Werkzeug-Ergebnis melden, wenn ein Wert verworfen wurde

**Beleg:** lib/performanceTool.ts:96-98 `if (input.thresholdPaceMinPerKm != null) { patch.thresholdPaceMinPerKm = input.thresholdPaceMinPerKm; ... }` — roh uebernommen, und das Schema in :24 hat weder minimum noch maximum. lib/actions.ts:763 `thresholdPaceMinPerKm: numOrUndefined(formData, "thresholdPaceMinPerKm")`, wobei numOrUndefined (lib/actions.ts:748-753) nur `Number.isFinite(n)` prueft. Geschuetzt sind dagegen lib/garminMetrics.ts:767 und lib/thresholds.ts:180, beide ueber paceIstPlausibel.

Das Audit haelt unter "Geprueft und sauber" fest: "Beide Schreibwege teilen jetzt wirklich dieselbe Pruefung; das war der Zweck des Commits und er ist erfuellt." Es sind aber vier Schreibwege, nicht zwei — die beiden ungeprueften sind ausgerechnet die, an denen ein Mensch bzw. das Modell einen Wert setzt: das Formular auf /analytics und das Coach-Werkzeug update_performance_settings. Ein vertippter Wert (50 statt 5.0) oder eine Modell-Halluzination landet dort ungebremst in derselben Spalte, die gerade wegen genau dieses Werts repariert wurde. Das ist auch das staerkste Argument fuer die in F-17 vorgeschlagene Leseseiten-Sicherung: sie deckt alle vier Pfade auf einmal ab, statt dass man den naechsten neuen Schreibweg wieder einzeln nachziehen muss.

---

### NEU-planreview-prep — Die billige Tagesreservierung des Roll-Laufs sitzt HINTER sechs teuren Abfragen — die zwei neuen Planpflege-Laeufe verbrennen damit ihr Budget an Athleten, die nichts mehr zu tun haben

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** Zeilen: eine Fallunterscheidung am Schleifenanfang in app/api/cron/plan-review/route.ts, kein Schema, kein neues Modul.

**Beleg:** web/app/api/cron/plan-review/route.ts:82-97 laeuft fuer JEDEN Athleten der Liste: getAthleteProfile (:82), getActivePlan (:83), loadOverloadVerdict (:88 — laedt intern getActivities(userId, 200) UND getHealthMetrics(userId, 60), lib/overload.ts:427-430), getActivities(userId, 60) (:92), getPlanAdherence (:93), getRaces (:96). Erst :152 `if (!(await claimNotification(userId, "plan-roll", todayIsoZurich())))` stellt fest, dass heute schon gerollt wurde, und ueberspringt. Die Schranke darueber ist ROLL_BUDGET_MS = 45_000 (:57) mit `break` auf :79.

Erst durch den heutigen Commit 181eaba (drei Laeufe statt einem) relevant geworden und deshalb im Befundtext nicht enthalten. Die Reihenfolge in getUserIdsForPlanReview ist ueber den Tag stabil (lib/repo.ts:2667, planLastRegeneratedAt, das der Roll-Lauf nicht fortschreibt — siehe B-79). Lauf 2 und 3 arbeiten also dieselbe Liste von vorn ab und zahlen fuer jeden bereits gerollten Athleten den vollen Vorlauf, bevor sie ihn verwerfen. Bei vier Konten irrelevant; bei 50 frisst der Vorlauf (je Athlet zwei Aktivitaets-Abfragen ueber 200 bzw. 60 Zeilen plus 60 Tage Gesundheitsdaten, auf einer Tabelle die laut B-83 keinen Index auf (user_id, date) hat) genau das 45-Sekunden-Budget, das die zwei zusaetzlichen Laeufe fuer die hintere Haelfte der Liste gewinnen sollten. Der Zweck der Aenderung wird damit ab einer mittleren Athletenzahl aufgehoben. Sicher behebbar, ohne Verhalten zu aendern: ist der Neuaufbau-Platz des Laufs bereits vergeben (regenerated.length >= MAX_REGENERATIONS_PER_RUN), kann nur noch gerollt werden — dann gehoert claimNotification VOR den Vorlauf gezogen, nicht dahinter. Ist der Platz noch frei, bleibt die heutige Reihenfolge noetig, weil planRefreshNeed fuer die Neuaufbau-Entscheidung gebraucht wird (entscheideLaufAktion, lib/planRollTage.ts:65).

---

### NEU-planroll-zeitbudget — rollePlanWeiter verwirft das uebergebene Zeitbudget (void budgetEndetUm) — ein Rollvorgang kann von Vercel hart abgeschnitten werden, ohne jede Spur

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** klein: budgetEndetUm in rollePlanWeiter tatsaechlich auswerten (Muster aus lib/phasePlan.ts:347-352 uebernehmen) ODER den Aufruf in mitSpur mit budgetMs kapseln; zusaetzlich plan-review auf starteZeitbudget aus lib/cronBudget.ts umstellen — wenige Zeilen, keine Migration

**Beleg:** lib/planRoll.ts:337 'void budgetEndetUm;' — der Parameter aus lib/planRoll.ts:91 wird ausdruecklich verworfen und nirgends sonst gelesen. Der Aufrufer uebergibt ihn trotzdem: app/api/cron/plan-review/route.ts:156 'const roll = await rollePlanWeiter(userId, startedAt + maxDuration * 1000)'. Innen liegen bis zu zwei Modellaufrufe (lib/planRoll.ts:167 und :273), und weil rollePlanWeiter nicht in mitSpur laeuft (die einzigen mitSpur-Aufrufer sind lib/chatbot.ts:110, lib/proactive.ts:162, lib/sync.ts:873, app/api/coach/route.ts:73, app/api/internal/plan-regenerate/route.ts:44), liefert lib/llm/kontext.ts:266-268 fuer beide die volle Konstante OPENROUTER_FRIST_MS = 35000 (lib/llm/aufruf.ts:76). Die Schranke des Aufrufers ist genau das Anti-Muster, gegen das lib/cronBudget.ts geschrieben wurde: app/api/cron/plan-review/route.ts:79 'if (Date.now() - startedAt > ROLL_BUDGET_MS) break;' bei ROLL_BUDGET_MS = 45_000 und maxDuration = 60 laesst einen Start bei 44.999 s zu. Gegenbeispiel im selben Projekt, das es richtig macht: lib/phasePlan.ts:347-352 leitet die Frist aus budgetEndetUm ab und bricht unter MIN_FRIST_MS = 15_000 vorher ab.

Neu und im Audit nicht enthalten — lib/planRoll.ts entstand erst am 18.08. (commit 6150726), mit dem 'void' von Anfang an. Ein harter Vercel-Abbruch umgeht catch und finally: die Reservierung aus app/api/cron/plan-review/route.ts:151 (claimNotification 'plan-roll') bleibt unbestaetigt liegen, releaseNotification laeuft nicht, es entsteht KEIN errors-Eintrag und gar keine HTTP-Antwort — der Betreiber sieht also nichts, waehrend der Tagesrollvorgang des Athleten ausfaellt und der erste Modellaufruf bereits bezahlt ist. Selbstheilung gibt es, aber langsam: CLAIM_TIMEOUT_MS = 10 Minuten (lib/repo.ts:703) macht die Reservierung wieder uebernehmbar, der naechste Lauf kommt jedoch erst 8 Stunden spaeter — und beim 19:30-UTC-Lauf gar nicht mehr am selben Kalendertag, an dem die Reservierung haengt. Genau der Ausfall, den die drei Tageslaeufe verhindern sollten. Deshalb mittel, nicht hoch.

---

### NEU-roll-rueckfall — Der teure Timeout-Rückfall aus F-20 lebt im plan-roll-Pfad weiter — jetzt dreimal täglich für jeden Athleten

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** klein, hängt an F-03: sobald der Schleifenkörper in mitSpur läuft, greift fristMs und der Rückfall wird seltener. Zusätzlich zu entscheiden, ob ein Roll-Timeout überhaupt auf Haiku ausweichen soll — ein Rollvorgang ist anders als der Morgengruss wiederholbar (nächster Lauf in acht Stunden), ein Verzicht wäre also vertretbar und ein geänderter Aufruf-Parameter.

**Beleg:** lib/planRoll.ts:167 und :273 rufen `frageModell` (lib/llm/aufruf.ts), nicht chatAufruf. Dort ist der Rückfall unverändert aktiv: aufruf.ts:359 `console.warn(... Rueckfall auf ${HAIKU} ...)` und aufruf.ts:368 `r = await ueberAnthropic(a, rueckfall ? HAIKU : a.model);`. Der Kontext dieses Aufrufs ist der volle: lib/planRoll.ts:140 `compact: false`. Ausgelöst in app/api/cron/plan-review/route.ts:156 für jeden Athleten jedes Laufs, und vercel.json enthält seit dem 19.08. drei Läufe täglich (plan-review, -2, -3).

Beim Nachprüfen von F-20 und F-03 gefunden; im Audit steht es so nicht. F-20 behandelt den Rückfall als Chat-Problem und ist dort behoben — die proaktiven Pfade behalten ihn bewusst (Kommentar chatAufruf.ts:525-527), und der Rollvorgang ist einer davon. Drei Umstände treffen zusammen: (a) der Kontext ist der volle Neuaufbau-Kontext, laut Audit-Messung rund 47'000-51'000 Input-Tokens (Rahmen 39'271 plus Athletenkontext 8'183-12'084); (b) ohne Spur im Cron bekommt jeder der beiden Aufrufe die vollen 35 s Frist, ein Timeout ist also erst nach 35 s festgestellt (siehe F-03); (c) ein Timeout landet dann auf Haiku, dessen Eingabepreis rund eine Grössenordnung über DeepSeek Flash liegt — genau die Faktor-Rechnung aus F-20, nur mit deutlich grösserem Input. Da der Roll seit dem 19.08. für JEDEN Athleten in JEDEM der drei Läufe stattfindet, ist das der Ort, an dem die F-20-Mechanik jetzt tatsächlich Geld kostet. Ob und wie oft es eintritt, ist ungemessen: vor dem 19.08. gab es in Produktion keine Roll-Läufe.

**Neu zu messen:** Nach einigen Tagen: Zeilen mit label='plan-roll' in api_usage nach model gruppieren. Erscheint dort claude-haiku-4-5 mit fallback_from='deepseek/...' und fallback_grund='timeout', ist der Fall eingetreten; cost_usd dieser Zeilen gegen die erfolgreichen plan-roll-Zeilen halten.

---

### NEU-settings-einfrieren — Jedes Speichern auf /admin friert ALLE Engine-Werte ein — eine Code-Vorgabe kann danach nie wieder greifen

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** wenige Zeilen in settings.ts und adminActions.ts; keine Migration noetig, die Zeile darf bleiben

**Beleg:** web/lib/engines/settings.ts:217-219 »export async function speichereEngineSettings(patch, updatedBy) { const aktuell = await ladeEngineSettings(); const neu: EngineSettings = { ...aktuell, ...patch };«

Das ist die Ursache hinter F-22 und der Grund, warum der Befund nach einer einmaligen Korrektur wiederkommt. ladeEngineSettings liefert Required<EngineSettings>, also den vollstaendig mit Code-Vorgaben aufgefuellten Satz. Wer auf /admin auch nur EIN Feld aendert, schreibt damit ALLE Schluessel in die Zeile — genau deshalb stehen in der Produktionszeile 27 Schluessel, obwohl dort mit Sicherheit nie 27 Felder von Hand gesetzt wurden. Ab diesem Moment ist jede kuenftige Aenderung einer Code-Vorgabe fuer JEDEN Schluessel wirkungslos, nicht nur fuer die vier aus F-22. Verstaerkend: saveEngineSettingsAction (lib/adminActions.ts:64-66) ueberspringt zwar leere Formularfelder (»if (!roh) continue«), was fuer sich genommen richtig ist — der Merge in speichereEngineSettings macht diese Zurueckhaltung aber wieder zunichte. Und resetEngineSettingsAction (adminActions.ts:122) schreibt die Vorgaben ebenfalls als volle Zeile, statt die Zeile zu loeschen; danach ist der Zustand zwar korrekt, die Zeile aber sofort wieder gegen kuenftige Code-Aenderungen versiegelt. Sauber waere: nur Schluessel speichern, die vom Formular tatsaechlich gesendet wurden UND von der Code-Vorgabe abweichen, und beim Zuruecksetzen die Zeile loeschen.

---

### NEU-sport-level-still — Eine ungueltige Sportart oder Level-Angabe des Modells wird lautlos verworfen — kein Fehler, keine Erwaehnung in der Rueckmeldung

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** Zeilen: zwei else-Zweige in lib/settingsTool.ts:294-303, die den ungueltigen Wert wie heightCm/sex mit einem `return`-Fehlertext beantworten (bzw. mindestens in changed vermerken). Unter 15 Minuten, keine Migration.

**Beleg:** lib/settingsTool.ts:294-303: `if (input.sport && SPORT_IDS.includes(input.sport as Sport)) { patch.sport = ...; changed.push(...) }` und identisch `if (input.level && LEVEL_IDS.includes(input.level as Level)) { ... }`. Faellt der Wert durch die includes-Pruefung, passiert NICHTS: kein patch, kein changed-Eintrag, kein return mit Fehlertext. Zum Vergleich dieselbe Datei, Zeile 331-333 (heightCm), 338-341 (sex) und 346-349 (trainingAgeYears): dort wird bei unplausiblem Wert ausdruecklich mit `return "... nicht plausibel — nichts geaendert."` abgebrochen. Die Rueckmeldung ans Modell entsteht in Zeile 556 aus `changed.join(", ")` — ein verworfener Wert taucht darin nicht auf.

Direkte Verschaerfung von B-04 und beim Nachlesen der dortigen Codestelle gefunden. Das Schema deklariert zwar enum: SPORT_IDS/LEVEL_IDS (lib/settingsTool.ts:58-59), Anthropic validiert Werkzeug-Eingaben aber nicht serverseitig gegen das Schema, und der Chat laeuft laut Projektstand auf DeepSeek Flash ueber OpenRouter — die Projekthistorie dokumentiert genau diese Fehlerklasse bereits (ein Werkzeug-Aufruf mit falschem Feldnamen). Der Onboarding-Prompt selbst warnt woertlich davor, dass "fortgeschritten" keine gueltige Stufe ist — also genau der Wert, den das Modell erfahrungsgemaess produziert. Faellt er durch, bleibt der Athlet auf "einsteiger", das Modell erhaelt eine Erfolgsmeldung ohne Level-Zeile, die Abschluss-Pruefung (B-04) kann es strukturell nicht bemerken, und der Fehler ist danach unsichtbar, weil im Profil ein plausibler Wert steht. Level und Sportart steuern Cocktail, Zonen und Fallback-Plan.

---

### NEU-strukturiert-frist — strukturierterAufruf ignoriert das geteilte Zeitbudget — erreichbar aus dem Chat ueber manage_nutrition_targets

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** Eine Zeile: fristMs(OPENROUTER_FRIST_MS) statt der rohen Konstante in strukturiert.ts:254 — mit dem Hinweis, dass fristMs bei erschoepftem Budget ZeitbudgetErschoepft wirft, der Aufrufer das also fangen koennen muss (aufruf.ts:357 macht das bereits).

**Beleg:** web/lib/llm/strukturiert.ts:254 `const timer = setTimeout(() => eigener.abort(), OPENROUTER_FRIST_MS);` — roher Konstantenwert (35 s). Der Zwilling nutzt web/lib/llm/aufruf.ts:192 `setTimeout(() => abbruch.abort(), fristMs(OPENROUTER_FRIST_MS))`, und fristMs (web/lib/llm/kontext.ts:265-275) verteilt die Restzeit der Invocation anteilig auf die noch offenen Aufrufe.

Der Call-Zaehler wird sehr wohl beachtet (strukturiert.ts:137 budgetPruefen), nur die ZEIT nicht. Erreichbar ist das nicht nur theoretisch: budgetEndetUm wird in den beiden Chat-Pfaden gesetzt (app/api/coach/route.ts:73, lib/chatbot.ts:110 ueber mitSpur mit budgetMs), und das Coach-Werkzeug manage_nutrition_targets (lib/nutritionTool.ts:75/:86/:95) laeuft in genau diesem Kontext und ruft deriveNutritionTargets/refreshDailyNutritionTarget, die ueber strukturierterAufruf gehen (nutritionStore.ts:406, :489) — in Produktion auf einem OpenRouter-Modell, weil intern=deepseek-v4-flash. Ein Werkzeugaufruf darf dort also volle 35 s ziehen, obwohl vom 60-s-Budget nach Kontextaufbau und Werkzeug-Runde deutlich weniger uebrig ist. Genau die Fehlerklasse (harter Invocation-Abbruch, der jedes try/catch umgeht), gegen die fristMs gebaut wurde. Der Plan-Pfad ist NICHT betroffen: phasePlan.ts uebergibt ein eigenes signal, und strukturiert.ts:259 gibt dem Vorrang.

---

### NEU-uhr-nach-trennen — Nach dem Trennen von Garmin zeigt /plan weiterhin "⌚ Auf der Uhr" und bietet Push-Knöpfe an, die nur noch scheitern können

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** klein — beim Provider garmin in trenneVerbindung die Uhr-Felder der Planzeilen zurücksetzen (watchStatus auf "none", beide IDs auf null) und watchOrphans leeren. Ehrlich dazuzusagen ist, dass die Workouts auf der Uhr selbst bestehen bleiben; ohne Sitzung sind sie nicht mehr erreichbar, das gehört dem Athleten als Hinweis gesagt statt verschwiegen.

**Beleg:** lib/verbindungTrennen.ts:67-72 fasst `planned_workouts` überhaupt nicht an — `watchStatus`, `garminWorkoutId` und `garminScheduleId` bleiben stehen. app/plan/page.tsx:707-722 rendert daraufhin unverändert: `if (!w.watchEligible) return null;` … `{w.watchStatus === "pushed" ? (<span …>⌚ Auf der Uhr</span> … <form action={pushWorkoutToWatchAction.bind(null, w.id)}>`. Ebenso bleibt `athlete_profiles.watchOrphans` bestehen (gesetzt lib/garminWorkouts.ts:633, geleert nur :673); `raeumeWatchWaisen` (lib/garminWorkouts.ts:646-652) bricht ohne Sitzung mit `return 0` ab, ohne die Liste je zu räumen.

Beim Prüfen von B-24 in derselben Funktion gefunden, im Befundtext nicht enthalten. Es ist dieselbe Klasse wie B-24 (Trennen räumt nicht auf), aber mit einer aktiven Falschaussage in der Oberfläche statt nur veralteten Zahlen: der Athlet drückt "Trennen" und sieht danach eine grüne Bestätigung, seine Trainings lägen auf der Uhr. Drückt er "Von der Uhr entfernen", schlägt es dauerhaft fehl, weil es keine Sitzung mehr gibt. Die Waisen-Warteschlange wird dazu bei jedem proaktiven Lauf für immer erfolglos angefasst (eine Profilabfrage, folgenlos aber unaufräumbar).

---

### NEU-web-wartezeit — Web-Chat kann seit der Anhebung auf 300 s bis zu fuenf Minuten ohne Rueckmeldung haengen — der Client hat kein Zeitlimit

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** klein: AbortSignal.timeout auf den Client-fetch plus sichtbarer Wiederholen-Knopf; das Lebenszeichen vor den ersten Modellaufruf ziehen

**Beleg:** app/api/coach/route.ts:45 `export const maxDuration = 300` (vorher 60, geaendert in Commit 5d15ec5 vom 18.08.); components/CoachChat.tsx:181 `const res = await fetch("/api/coach", {` — kein signal, kein AbortSignal.timeout im ganzen Modul (grep auf abort/signal/timeout ergibt nur diese eine fetch-Zeile)

Vor dem 18.08. war die schlimmstmoegliche Wartezeit im Web durch maxDuration=60 gedeckelt; jetzt sind es 300 s, und der Athlet sieht die ganze Zeit nur die pulsierende Blase. Das ist die Verschaerfung einer bereits als [VERBESSERUNG] gefuehrten Beobachtung (B-17) durch neuen Code, deshalb hier eigens vermerkt. Zwei Aufrufe zu je 35 s Frist plus Kontextaufbau erklaeren die Wartezeit im Normalfall; die 300 s werden erst bei einem haengenden Stream erreicht, und genau dann gibt es weder ein Client-Timeout noch einen Wiederholen-Knopf. Bricht der Stream ohne Bytes ab, bleibt laut B-17 eine leere Antwortblase stehen — mit 300 s ist das Fenster dafuer fuenfmal so gross wie vorher.

---

### NEU-wechselgrund — Der Roll-Lauf uebergibt pruefePlan kein wechselGrund — in Taper-, Lager- und Wiedereinstiegswochen loest er jeden Tag einen zweiten, teuren Modellaufruf gegen die eigene Absicht aus

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** 1-2 Zeilen: denselben wechselGrund-Ausdruck wie in app/plan/page.tsx:143 aus ext.currentPhase.label bilden und an pruefePlan uebergeben; zusaetzlich normalisiereSkelett vorschalten wie auf /plan

**Beleg:** web/lib/planRoll.ts:263 `{ skelett: profile.trainingSkeleton ?? null, vorwoche }` — kein `wechselGrund`. Der zweite Aufrufer derselben Funktion setzt ihn: web/app/plan/page.tsx:143-145 `wechselGrund: (refresh.needed ? refresh.reason : null) ?? (/deload|taper|test|lager|regeneration/i.test(phase.label) ? phase.label : null)`. Ausgewertet wird er in web/lib/planSanity.ts:405 `if (ctx.wechselGrund) return [];` (erste Zeile von pruefeKontinuitaet). Ohne ihn feuert planSanity.ts:425-433 `if (faktor > 1.4 || faktor < 0.6)` mit `art: "kontinuitaet", stufe: "warnung"` — und genau diese Kombination steht im kritisch-Filter des Roll-Laufs (planRoll.ts:267-269).

Beim Nachlesen von F-21 aufgefallen, im Audit nicht enthalten. Die Folgen sind dreifach und alle unerwuenscht: (1) ein voller zweiter Modellaufruf (planRoll.ts:273, maxTokens 4000, voller Athletenkontext) an JEDEM Tag einer Woche, die per Definition abweichen soll; (2) der Nachbesserungs-Prompt (planRoll.ts:282-283) weist das Modell dann woertlich an 'Wochenvolumen hoechstens 10 % ueber der Vorwoche ... die vom Zyklus vorgesehene harte Einheit muss vorkommen' — das arbeitet einem Taper (-40 bis -60 %, Faktor unter 0.6) und einem Trainingslager (+30 bis +50 %, Faktor ueber 1.4) direkt entgegen; (3) zusammen mit F-21 meldet der Cron dann taeglich 'Woche nachgebessert'. Die Daten liegen im Roll-Lauf bereits vor: `ext.currentPhase` wird in planRoll.ts:139 schon an buildAthleteContext gegeben (Typ PlanPhase mit .label, web/lib/plan.ts:49), und der Cron hat `need` aus planRefreshNeed unmittelbar davor berechnet (route.ts:135). Nebenbefund derselben Stelle, bewusst klein gehalten: planRoll.ts:263 und :328 uebergeben das ROHE `profile.trainingSkeleton` (jsonb, nur ueber `$type<TrainingSkeleton>()` typisiert, db/schema.ts:246), waehrend /plan `normalisiereSkelett(...)` vorschaltet — ein kaputter Datensatz wuerde hier zwar vom umschliessenden try/catch aufgefangen, aber die gesamte Wochenpruefung fiele damit still aus.

---

### NEU-zyklus-zaehler — Zwei divergierende Zyklus-Wochenzaehler fuer denselben Athleten — das Dashboard zeigt in der Deloadwoche 'Zyklus-Woche 1/4'

**Status:** OFFEN  ·  **Dringlichkeit:** mittel  ·  **Aufwand:** Zeilen, aber mit Bedacht: die beiden Zaehler auf eine Definition ziehen. Der Offset in derivedMesocycleWeek ist absichtlich (Einsteiger sollen nicht in der Blockwoche starten, siehe zyklus.ts:285-299), er muesste also in zyklusLage nachgezogen werden, nicht umgekehrt — sonst faellt die Deloadwoche auf einen anderen Kalendertermin, und das verschiebt bei Bestandskonten den Zyklus.

**Beleg:** lib/zyklus.ts:306 `return (((safe + FIRST_CYCLE_WEEK_OFFSET) % 4) + 1)` (Offset 1) gegen lib/zyklus.ts:73 `const wocheImZyklus = (wochenSeitStart % 4) + 1;` (kein Offset). Gerendert wird der erste ueber app/page.tsx:337 und app/plan/page.tsx:306 `· Zyklus-Woche ${currentCycleWeek(profile)}/4`.

Beim Nachrechnen von B-29 gefunden und gegen den echten Code gemessen (amateur): Mitgliedschaftswoche 0 -> Dashboard 'Zyklus-Woche 2/4', zyklusLage 'Zyklus 1, Woche 1'; Woche 3 -> Dashboard 1/4, zyklusLage Woche 4; Woche 11 -> Dashboard 'Zyklus-Woche 1/4', zyklusLage 'Zyklus 3, Woche 4, Deload=true'. Der Athlet liest also im Produkt eine Wochennummer, die um eins gegen die Nummer verschoben ist, an der die Deloadwoche haengt — und ausgerechnet in der Deloadwoche steht dort '1/4', also die Nummer der HIT-Blockwoche. B-29 nennt den Offset zwar als Ursache, beschreibt aber nur die Kontext-Ebene; dass dieselbe Divergenz auf zwei Seiten sichtbar ist, steht dort nicht. Betroffen ist dieselbe Gruppe wie bei B-29: nur Athleten ohne planPhaseLabel (beide Seiten rendern die Zeile nur dann).

---

### B-41 — nextRace nimmt den zeitlich naechsten Termin, nicht den wichtigsten — das Saisonziel verschwindet hinter jedem C-Rennen

**Status:** TEILWEISE  ·  **Dringlichkeit:** niedrig  ·  **Aufwand:** klein: zwei getrennte Groessen statt einer (`naechsterTermin` fuer Taper und Fueling, `saisonziel` = naechster A-Wettkampf fuer Phase und Streckenprofil). Beruehrt drei Aufrufstellen, keine bestehende Logik.

**Beleg:** WIDERLEGT fuer den Chat: web/lib/coach.ts:1512-1515 `const aTermine = kuenftig.filter((r) => r.priority === 'A' && !naechste.includes(r)); const kompakt = [...naechste, ...aTermine].sort(...)` — mit dem Kommentar 'A-Termine gewinnen unabhaengig vom Abstand: das Saisonziel steuert den ganzen Jahresaufbau und darf nicht hinter naeheren C-Terminen verschwinden'. OFFEN bleibt: web/lib/framework.ts:335-338 `nextRace` sortiert nur nach Datum, web/lib/coach.ts:1636-1638 `naechsterWettkampf` identisch, und daran haengen coach.ts:1639 (taperPhase) sowie coach.ts:1665 `const kurs = naechsterWettkampf?.course` (Streckenprofil).

Die Gegenpruefung hat recht: die zentrale Wirkungsaussage ('nie sein Saisonziel im Kontext') ist am Code falsch und war es schon, als der Befund geschrieben wurde — die Trennung existiert seit dem 12.08. Der Restbefund ist enger, aber real und unveraendert: der Framework-Block und die Streckenprofil-Auswahl haengen weiterhin am naechsten Termin. Ein FALSCHER Taper entsteht dabei nicht (computeTaper gibt fuer Prio C sofort 'keiner' zurueck, framework.ts:294), der Schaden ist ein VERPASSTER A-Taper, und nur wenn ein C-Termin innerhalb des 14-Tage-Fensters des A-Rennens liegt. Uneingeschraenkt richtig bleibt das GPX-Argument: ein importiertes Streckenprofil fuer das A-Rennen bleibt unsichtbar, solange irgendein C-Termin naeher liegt.

---

### B-43 — Das Bompa-Phasenmodell (10.1) existiert nur als Prosa; der Mesozyklus ist am ANMELDEDATUM verankert statt am Zieltermin

**Status:** OFFEN  ·  **Dringlichkeit:** niedrig  ·  **Aufwand:** mittel: Phasenzuordnung aus dem Abstand zum A-Rennen ableiten statt aus memberSince, mit der heutigen Rotation als ehrlichem Rueckfall ohne A-Rennen. Geht sinnvoll nur zusammen mit B-39/B-40.

**Beleg:** `grep -rln 'Bompa|Vorbereitungsperiode|Wettkampfperiode|Uebergangsperiode' lib/ app/ tests/`: null Treffer. web/lib/zyklus.ts:69 `export function zyklusLage(memberSince: Date, heute: string, level: Level = 'amateur')` — `const wochenSeitStart = wochenSeit(memberSince, heute)`, daraus Zyklus, Woche im Zyklus, Deload und Testwoche. web/lib/zyklus.ts:301 `derivedMesocycleWeek(memberSince, today)` ebenso. Kein Bezug auf ein Renndatum an beiden Stellen.

Beide Einzelbelege stimmen unveraendert; die Einstufung 'fehlt ganz' im Sinne von 'wirkt nicht' ist zu stark, hier hat die Gegenpruefung recht. Die 4-Wochen-Rotation steuert nur die HAERTE der Woche und den deterministischen Fallback-Planer (planner.ts); WELCHE Phase gilt, entscheidet die KI-Planung, deren Ergebnis als planPhaseLabel/planMacroOutlook persistiert wird und ueber resolveCurrentPhase gewinnt. Ein Athlet mit A-Rennen laeuft also nicht 48-mal dieselbe Schleife. Was fehlt, ist die gerechnete Absicherung dahinter — dieselbe Luecke wie B-39/B-40, deshalb nicht zusaetzlich gewichten. Das erprobte Gegenmuster steht im Repo: lib/mx.ts:218 vorbereitungsLage rechnet rueckwaerts vom Renndatum, allerdings nur bis 49 Tage und nur bei gesetztem Vorbereitungstyp.

---

### B-67 — Athlet liest woertlich «strava_denied» nach einem Verbindungs-Abbruch

**Status:** OFFEN  ·  **Dringlichkeit:** niedrig  ·  **Aufwand:** eine Zuordnungsfunktion in lib/oauthReturn.ts plus zwei Aufrufstellen, ~40 Zeilen

**Beleg:** app/api/connections/strava/callback/route.ts:18 `rueckwegUrl({ error: "strava_denied" })`, identisch whoop:18, oura:18, polar:18, suunto:18, google-calendar:17, garmin/callback:21 (dort direkt `?error=garmin_denied`). Angezeigt roh: app/verbindungen/page.tsx:364 `{decodeURIComponent(error)}`, components/CoachChat.tsx:240 «Das Verbinden hat nicht geklappt: {verbindungsFehler}». lib/oauthReturn.ts vollstaendig gelesen — keine Zuordnung Slug→Satz vorhanden.

Unveraendert, und die Gegenpruefung hat recht: es geht kein Datum verloren, der Athlet kann jederzeit erneut klicken. Reiner Vertrauensschaden, kein Datenfehler — Herabstufung auf verbesserung ist berechtigt. ABER: die Behebung gehoert in dieselbe Zeile wie NEU-oauth-kodierung (eine Uebersetzungsfunktion, die Slugs abbildet UND unbekannte Werte neutralisiert, loest beide Punkte auf einmal). Getrennt zu beheben waere doppelte Arbeit an derselben Stelle.

---

### F-05 — nutritionStore uebergibt kein tiefe — Naehrwertziele laufen dauerhaft auf der Sparfassung

**Status:** OFFEN  ·  **Dringlichkeit:** niedrig  ·  **Aufwand:** routeFuerAthlet vor das Promise.all ziehen (2x) und `tiefe` als Parameter durch buildContext reichen — rund 6 Zeilen, keine Migration.

**Beleg:** web/lib/nutritionStore.ts:358 `compact: true,` — als einziger der neun buildAthleteContext-Aufrufer ohne `tiefe`. Vorgabe ist web/lib/coach.ts:1258 `tiefe = "knapp"`. Alle acht anderen (briefing.ts:397, chatbot.ts:248, healthAlert.ts:137, meal.ts:165, nutrition.ts:198, sync.ts:977, app/api/coach/route.ts:325, measure/route.ts:68) reichen `tiefe: routing.kontextVoll ? "voll" : "knapp"` durch.

Code-Lesen, unveraendert. Die Wirkung ist heute nicht theoretisch: die Aufgabe ist "profile_update" (nutritionStore.ts:402 und :485), FELD_AUFGABEN bildet sie auf das Feld "intern" ab (modellWahl.ts:70), und laut E-01 steht intern in Produktion auf deepseek-v4-flash — fuer das gibt kontextVollFuer true zurueck (tests/kontexttiefe.test.mjs:12). Die volle Tiefe waere also bezahlt und verfuegbar, und die Kalorienziele sind genau der Fall, in dem 200 statt 3 Trainings etwas bringen. Die im Befund vermutete Reihenfolge-Huerde besteht wirklich: buildContext laeuft an beiden Stellen im Promise.all (:394, :479) VOR routeFuerAthlet (:402, :485) — sie ist aber trivial aufloesbar, weil routeFuerAthlet nichts aus dem Kontext braucht.

---

### F-06 — kontextVollFuer prueft maxOutput, der Kommentar daneben meint das Kontextfenster

**Status:** OFFEN  ·  **Dringlichkeit:** niedrig  ·  **Aufwand:** Entweder ein Feld maxInput in MODELLE ergaenzen und danach pruefen (4 Eintraege + eine Zeile), oder — billiger und ehrlich — den Kommentar auf das kuerzen, was der Code tut.

**Beleg:** web/lib/llm/modelle.ts:302 `return m.maxOutput >= 32_000;` direkt unter dem Kommentar :299-301 "Ein guenstiges Modell mit kleinem Fenster ... der volle Kontext plus 4 Tage Verlauf liegt bei rund 30'000 Tokens". Die Felddoku widerspricht: modelle.ts:74-83 `Hoechstzahl AUSGABE-Tokens, die dieses Modell akzeptiert`. Ein Feld `maxInput` existiert nicht (grep ueber modelle.ts: kein Treffer).

Code-Lesen, unveraendert und weiterhin folgenlos: die vier gefuehrten Modelle liegen bei 64k/128k/393k/384k Ausgabe-Tokens, alle ueber der Schwelle. Der Schutz schuetzt aber nachweislich nicht, was er behauptet — ein kuenftiges guenstiges Modell mit grosser Ausgabe und kleinem Fenster kaeme durch. Die Tests decken nur das Ergebnis ab (tests/kontexttiefe.test.mjs:12-27), nicht die Semantik, koennen den Widerspruch also nicht melden.

---

### F-08 — Zwei zerschossene Kommentare in frisch geschriebenem Code

**Status:** OFFEN  ·  **Dringlichkeit:** niedrig  ·  **Aufwand:** drei Zeilen in zwei Dateien; der Satz in modelRouting.ts:363 sollte zusammen mit F-12 umgeschrieben statt nur ergaenzt werden

**Beleg:** web/lib/modelRouting.ts:91 »der Output faellt von 3^7453 auf ~650«; web/lib/modelRouting.ts:363 »// Athleten-Feld heisst weiterhin  — wer dort etwas eingetragen hat,«; web/lib/engines/settings.ts:127/129/132 »Gilt nur fuer teure Modelle — ein guenstiges bekommt das ganze Gedaechtnis« direkt neben »Länge je Erinnerung« / »Längere Einträge werden gekürzt«

Unveraendert, beide Stellen auf Byte-Ebene geprueft (od -c). Zeile 91 traegt ein LITERALES ASCII-Caret (3^7453), keinen Kodierungsschaden — die Lesart des Audits (3'453) ist plausibel: die echten Plan-Ausgaben in api_usage liegen bei 2'843-4'026 Output-Tokens. Zeile 363 zeigt »weiterhin« + zwei Leerzeichen + Em-Dash, der Bezeichner fehlt vollstaendig. Beide stammen aus Commit 6150726 (18.08.) und sind seit dem Push um 04:23 UTC live. Der Kodierungs-Grep aus CLAUDE.md laeuft ueber das ganze Repo sauber (0 Treffer) — es ist reine Tippfehler-Klasse, keine Kodierungspanne. WICHTIG fuer die Korrektur: der fehlende Bezeichner ist 'plan', und der damit eingeleitete Satz ist inhaltlich FALSCH — MODELL_FELDER (lib/llm/modellWahl.ts:41) fuehrt nur chat/bild/proaktiv/intern, saeubere() filtert 'plan' also immer heraus (das ist F-12). Das Wort nachzutragen wuerde eine falsche Aussage vervollstaendigen; der Satz gehoert ersetzt, nicht ergaenzt. Die Stilinkonsistenz in settings.ts steht ebenfalls unveraendert und ist auf /admin sichtbar.

---

### F-10 — Migration 0064 loest einmalig einen Neuaufbau aus

**Status:** WAR NIE WAHR  ·  **Dringlichkeit:** niedrig  ·  **Aufwand:** null — nichts zu tun; nur beim Beheben des toten Lesepfads daran denken, dass der Bestand dann einmalig feuert

**Beleg:** lib/repo.ts:1662-1679 — getRaces mappt in ein explizites Objektliteral, das mit `course: r.course ?? undefined,` endet; createdAt/updatedAt fehlen. lib/plan.ts:316 — `races?: { date: string; priority: string; kind?: string | null; createdAt?: Date | null; updatedAt?: Date | null }[]` deklariert beide Felder OPTIONAL, deshalb compiliert die Uebergabe eines Race[] (lib/framework.ts:36-54, hat KEINES der beiden Felder) fehlerfrei. lib/plan.ts:359 `const seitLetzterPlanung = (t) => Boolean(t) && ...` -> undefined ergibt false. lib/plan.ts:397 `relevant.find((r) => seitLetzterPlanung(r.updatedAt ?? r.createdAt))`.

Die Behauptung haelt stand, ich konnte sie nicht widerlegen. Die Kette ist an drei unabhaengigen Stellen unterbrochen und ich habe alle drei gelesen. Zusaetzlich geprueft, was der Befund NICHT abdeckt: es gibt nur zwei Aufrufer von planRefreshNeed, und der zweite (app/plan/page.tsx:90) uebergibt gar keine Wettkaempfe, faellt also ohnehin auf `(races ?? [])` zurueck. getRaces ist der einzige Voll-Loader (lib/repo.ts:1662), die beiden anderen Selects auf racesTable (1759/1772) gehen nicht in den Cron. Der Titel spricht von der Migration als Ganzes, deshalb auch die zweite Spalte geprueft: settings_changed_at ist vollstaendig verdrahtet (geschrieben lib/repo.ts:312, gelesen lib/repo.ts:190, ausgewertet lib/plan.ts:387) — aber die Migration legt sie OHNE Default an (0064_military_anita_blake.sql:1), Bestandszeilen sind also NULL, und Boolean(null) ist false. Keine der beiden Spalten kann rueckwirkend feuern. Wichtig fuer die Kostenhistorie: ein zusaetzlicher Planlauf darf NICHT auf diese Migration geschoben werden. Der vorausschauende Hinweis des Befunds bleibt richtig — sobald die Lesepfad-Luecke behoben ist, feuert der Bestand einmalig; wer das vermeiden will, setzt created_at der Altzeilen auf ein Datum vor der letzten Neuplanung. Der Status ist NICHT von der Deploy-Verzoegerung betroffen: die Entkraeftung stuetzt sich auf reines Code-Lesen, nicht auf eine Messung gegen Produktion.

---

### F-12 — Tote Lesezugriffe auf wahl.plan — vier statt zwei, plus der falsche Kommentar

**Status:** OFFEN  ·  **Dringlichkeit:** niedrig  ·  **Aufwand:** Klein: zwei Argumente in modelRouting.ts:373/:392 entfernen, `plan:` aus den beiden saeubere-Aufrufen (modellWahl.ts:152, :269) streichen, den Kommentar bei modelRouting.ts:362-366 richtigstellen (er ist zusaetzlich der F-08-Kodierungsschaden). FELD_AUFGABEN/FELD_TEXTE-Eintraege optional mit.

**Beleg:** web/lib/llm/modellWahl.ts:41 `export const MODELL_FELDER: ModellFeld[] = ["chat", "bild", "proaktiv", "intern"];` und :121 `for (const feld of MODELL_FELDER)` in saeubere — "plan" wird also immer herausgefiltert. Trotzdem gelesen an modelRouting.ts:373 und :392 (`opts.wahl?.plan`, konstant undefined) sowie modellWahl.ts:152 und :269 (je `plan: row.planModel` in saeubere hinein). Der Kommentar modelRouting.ts:363 steht unveraendert da: `// Athleten-Feld heisst weiterhin  — wer dort etwas eingetragen hat,`.

Unveraendert. Der Befund nennt drei tote Stellen, es sind vier: modellWahl.ts:269 in alleAthletenWahlen reicht `plan: row.planModel` ebenfalls an saeubere weiter, das es wegwirft. Zusaetzlich tot, im Befund nicht genannt: FELD_AUFGABEN.plan (modellWahl.ts:67) und FELD_TEXTE.plan (:78-81, Text "Vollstaendige Plan-Neuerstellung. Groesster Einzelposten der Rechnung.") — beide werden auf /admin nur ueber MODELL_FELDER erreicht (app/admin/page.tsx:1238, :1307, :1343) und damit nie gerendert. Die in E-01 geaeusserte Sorge "wer die Zeile auf /admin sieht, haelt sie fuer wirksam" ist damit fuer die Athleten-Wahl gegenstandslos: das Feld erscheint dort gar nicht mehr. Verhalten stimmt also, die Beschreibung nicht — und mit modellWahl.ts:217 gibt es sogar eine aktive Nebenwirkung, siehe NEU-planmodel-wipe.

---

### F-13 — Die Messroute misst den Neuaufbau, nicht das Rollen

**Status:** OFFEN  ·  **Dringlichkeit:** niedrig  ·  **Aufwand:** Punkt 3 ist ein Wort; Punkt 2 zwei Zeilen Absicherung; Punkt 1 waere eine zweite Messung (planSystemRahmen ist exportiert, also ohne Umbau moeglich)

**Beleg:** web/app/api/internal/measure/route.ts:125 »const planReq = bauePlanRequest(planKontext, new Date().toISOString().slice(0, 10));«, :128-129 »planSystem[0].length« / »planSystem[1].length«, :166-167 »Ohne diese Zahlen laesst sich nicht beurteilen, was eine rollende Tagesplanung sparen wuerde«; Gegenstueck web/lib/planRoll.ts:174 »system: [{ type: "text", text: planSystemRahmen(), cache_control: … }]«

Alle drei Punkte unveraendert; Beleg ist reines Code-Lesen, von der Produktions-Zeitachse also nicht betroffen. Punkt 1 bestaetigt: die Route baut ausschliesslich bauePlanRequest; der Rollvorgang setzt seinen Request in planRoll.ts:174 und :278 selbst zusammen (ein einzelner Block plus eigene frage ab Zeile 158) und ist ueber /api/internal/measure nicht messbar. Punkt 3 bestaetigt und billig zu beheben: todayIsoZurich existiert (lib/time.ts:66) und die Datei importiert bereits aus demselben Modul (Zeile 29, todayRangeZurich) — zwischen 00:00 und 02:00 Zuercher Zeit misst die Route heute den Prompt von gestern. Punkt 2 ist als Formulierung richtig (ungeprueftes Indizieren plus die Zusicherung `as { text: string }[]`), kann aber derzeit NICHT ausloesen: bauePlanRequest gibt in phasePlan.ts:271-300 ein Array-Literal mit genau zwei Eintraegen zurueck, planSystem[0] und [1] sind also immer definiert. Das ist Vorsorge gegen eine spaetere Aenderung, kein aktiver Fehler — so gehoert es auch beschrieben.

---

### F-14 — Die Budget-Leiter steht nicht mehr in ihrer eigenen Reihenfolge

**Status:** OFFEN  ·  **Dringlichkeit:** niedrig  ·  **Aufwand:** zwei Zeilen tauschen, einen Satz umformulieren

**Beleg:** web/lib/budget.ts:30-32 »export const STUFE_KURZ = 0.85; export const STUFE_KEIN_SONNET = 0.8; export const STUFE_VOLL = 1.0;« gegen web/lib/budget.ts:110-112 »kurzfassen: anteil >= STUFE_KURZ, sonnetGesperrt: anteil >= STUFE_KEIN_SONNET, erschoepft: anteil >= STUFE_VOLL«; Kommentar :28-29 »0.85 laesst den Normalbetrieb in Ruhe und behaelt die letzten 15 % als Puffer vor der harten Grenze«

Unveraendert und vollstaendig bestaetigt. Die Auswertung an Zeile 110-112 belegt die tatsaechliche Wirkungsreihenfolge 0.8 (kein Sonnet) -> 0.85 (zusaetzlich gekuerzt) -> 1.0 (Schluss), waehrend die Deklaration 0.85 -> 0.8 -> 1.0 steht. Der begruendende Satz ist dadurch irrefuehrend: die erste Einschraenkung greift bei 80 %, nicht bei 85 %, die 'letzten 15 %' sind also nicht der Puffer vor der ersten Massnahme. Es gibt sonst keine Leser dieser Konstanten (Grep ueber das ganze Repo: nur budget.ts selbst), das Verhalten ist also nachweislich korrekt — es ist ausschliesslich Lesbarkeit.

---

### F-16 — Cache-Frist des Rollvorgangs steht auf 1 h, gebraucht werden Sekunden

**Status:** MESSUNG VERALTET  ·  **Dringlichkeit:** niedrig  ·  **Aufwand:** `ttl: "1h"` an beiden Stellen weglassen — zwei Zeichenketten, sonst nichts

**Beleg:** web/lib/planRoll.ts:174 `system: [{ type: "text", text: planSystemRahmen(), cache_control: { type: "ephemeral", ttl: "1h" } }]` und wortgleich web/lib/planRoll.ts:278. Normalpfad harmlos: web/lib/llm/aufruf.ts:92 `const alsText = (s) => typeof s === "string" ? s : s.map((b) => b.text).join("\n\n")` verwirft cache_control, und der OpenRouter-Body (aufruf.ts:219) schickt nur diesen String. Rueckfallpfad betroffen: aufruf.ts:290-291 reicht Bloecke unveraendert an Anthropic durch (`typeof a.system !== "string" ? a.system : ...`), und aufruf.ts:368 `ueberAnthropic(a, rueckfall ? HAIKU : a.model)` faellt tatsaechlich auf Haiku zurueck.

Der CODE-Teil des Befunds stimmt unveraendert — beide ttl-Angaben stehen noch da, und die Aufrufe eines Athleten liegen Sekunden auseinander (Erstversuch planRoll.ts:167, Nachbesserung planRoll.ts:273 im selben Durchgang), 5 Minuten reichen also. Die WIRKUNGSAUSSAGE haengt aber vollstaendig an einer veralteten Produktionsmessung: der Befund begruendet die Relevanz mit '28 % Timeout-Rate im Chat (F-20)'. Diese Rate wurde laut Commit 5d15ec5 (18.08., 11:52) bei `OPENROUTER_FRIST_MS = 20000` gemessen; derselbe Commit hebt sie auf 35000 und macht sie zusaetzlich dynamisch (aufruf.ts:76 plus `fristMs()`) — und war bis heute 04:23 UTC nicht deployt. Zweitens: der rollende Lauf selbst (Commits ab 6150726, 18.08.) lief vor heute NIE in Produktion, es gibt also fuer label='plan-roll' ueberhaupt keine Rueckfall-Daten. Die Kostenzahl '0.06 statt 0.04 $ je betroffenem Lauf' ist damit unbelegt. Nebenbei geprueft und ENTWARNUNG: die Kostenerfassung ist trotzdem korrekt, weil web/lib/pricing.ts:242-244 die Aufschluesselung aus `usage.cache_creation` bevorzugt (leseVerbrauch, pricing.ts:195-203) und den `cacheTtl`-Rueckfall nur ohne diese Aufschluesselung nutzt — der Budget-Waechter zaehlt also nicht falsch.

**Neu zu messen:** Nach ein paar Tagen mit dem jetzt deployten Stand: in api_usage die Zeilen mit label='plan-roll' auswerten — wie oft ist fallback_from gesetzt und mit welchem fallback_grund ('timeout' vs 'provider_fehler')? Erst diese Quote sagt, ob der Rueckfallpfad ueberhaupt vorkommt. Zusatzfrage aus derselben Abfrage: liegt die Rate bei ~0, ist F-16 rein kosmetisch; liegt sie spuerbar ueber 0, ist der eigentliche Befund nicht die ttl, sondern warum der Pro-Aufruf scheitert.

---

### F-18 — Der Neuaufbau liest den Cache nicht, den der Rollvorgang schreibt

**Status:** TEILWEISE  ·  **Dringlichkeit:** niedrig  ·  **Aufwand:** nichts zu tun; erst wieder pruefen, wenn plan-roll auf Sonnet festgelegt wird

**Beleg:** web/lib/phasePlan.ts:274-296 »text: planSystemRahmen(),« gefolgt von »// KEIN cache_control mehr — dieselbe Begruendung wie in lib/briefing.ts«, zweiter Block :297-303 ebenfalls ohne; web/lib/modelRouting.ts:372 »opts.fremdErlaubt && openrouterAktiv() ? PRO : sonnetErlaubt ? SONNET : HAIKU«; web/lib/llm/aufruf.ts:92 »const alsText = (s) => typeof s === "string" ? s : s.map((b) => b.text).join("\n\n")«

Der Code-Teil stimmt unveraendert: beide System-Bloecke von bauePlanRequest tragen kein cache_control, und alle 'plan'-Zeilen in api_usage zeigen cache_read_tokens = 0 UND cache_write_tokens = 0 (zuletzt 19.08. 04:10, 94'944 Input-Tokens, 0.1147 $). Die Nutzenrechnung des Befunds traegt aber nicht, und zwar aus zwei unabhaengigen Gruenden, die ich gegen Produktion geprueft habe. Erstens: das Etikett 'plan-roll' existiert in api_usage ueberhaupt nicht (count(*) ueber den gesamten Bestand = 0) — der Rollvorgang hat noch nie gelaufen, weil sein Code erst seit 04:23 UTC deployt ist; der erste Lauf kommt mit plan-review-2 um 11:30 UTC (vercel.json). Der Cache, den der Neuaufbau lesen soll, wurde also noch nie geschrieben. Zweitens, und dauerhaft: in Produktion ist ENABLE_OPENROUTER gesetzt — belegt dadurch, dass der Chat auf deepseek/deepseek-v4-flash-0731 laeuft und modelle.ts:221 fremde Modelle ohne die Flag ablehnt. Damit routet modelRouting.ts:372 'plan-roll' auf PRO (deepseek/deepseek-v4-pro-0813) ueber OpenRouter, wo alsText() das cache_control verwirft, waehrend der Neuaufbau mit PLAN_MODELL = SONNET (phasePlan.ts:55) bei Anthropic laeuft. Rollen und Neuaufbau teilen weder Modell noch Anbieter noch Cache — genau die Bedingung, unter der der Befund laut eigenem Text 'entfaellt'. Er ist damit heute gegenstandslos und waere nur wieder relevant, wenn das Rollen bewusst auf Sonnet festgenagelt wird (E-01).

---

### NEU-admin-zeitzone — Die Uebersicht 'Laeuft es?' vergleicht das Briefing-Datum gegen die Zuercher Zeit, geschrieben wird es in der Zeitzone des Athleten

**Status:** OFFEN  ·  **Dringlichkeit:** niedrig  ·  **Aufwand:** wenige Zeilen: das Ortsdatum je Athlet in getBackendUeberblick mitfuehren (athleteProfiles.timezone ist dort bereits joinbar) und briefingLage damit vergleichen statt mit einem globalen heuteIso

**Beleg:** app/admin/page.tsx:360 'const heuteIso = todayIsoZurich();', benutzt in :512 'briefingLage(a, heuteIso)'; die Funktion vergleicht app/admin/page.tsx:135 'if (a.briefingDatum === heute)'. Geschrieben wird das Feld aber mit dem ORTS-Datum des Athleten: lib/proactive.ts:207 'todayIso = todayIsoIn(zone)' (zone aus lib/proactive.ts:206 zeitzoneOderZurich(profile.timezone)), weitergereicht an lib/briefing.ts:98 und dort ueber :489 confirmMorningBriefingSent(userId, todayIso) persistiert. Dieselbe Vermischung in app/api/cron/morning-briefing/route.ts:41-42 (getProfilesDueForMorningBriefing(todayIsoZurich()), Filter in lib/repo.ts auf morningBriefingLastSentDate !== todayIso).

Neu, im Audit nicht enthalten, und bewusst niedrig eingestuft. In der Cron-Route ist es harmlos: der Filter ist nur eine Vorauswahl, runDueProactiveWork entscheidet danach mit dem Ortsdatum erneut und meldet 'schon-gesendet' — es kostet einen leeren Durchgang, keine ausgefallene Nachricht. Schaedlich ist nur die Anzeige: fuer einen Athleten ausserhalb Europe/Zurich kann die Zeile in dem Fenster, in dem beide Kalendertage auseinanderliegen, faelschlich 'offen'/'verpasst' zeigen, obwohl die Nachricht raus ist — der Betreiber sucht dann einen Fehler, den es nicht gibt, ausgerechnet auf der einzigen Diagnoseflaeche. Heutige Reichweite: praktisch null, weil db/schema.ts:36 timezone auf 'Europe/Zurich' vorbelegt ist und die Zeitzone pro Athlet erst seit Session 38 ueberhaupt setzbar ist. Relevant, sobald ein Tester verreist oder ausserhalb der Schweiz sitzt.

---

### NEU-demomodus-openrouter — Der Chat prueft nur ANTHROPIC_API_KEY, obwohl das Routing OpenRouter-Modelle liefern kann

**Status:** OFFEN  ·  **Dringlichkeit:** niedrig  ·  **Aufwand:** zwei Zeilen: `!schluesselVorhanden(routing.model)` statt der festen Env-Pruefung

**Beleg:** app/api/coach/route.ts:265 `if (!process.env.ANTHROPIC_API_KEY)` — und zwar NACH der Modellwahl in :260 `routeFuerAthlet(..., { fremdErlaubt: true, ... })`. Identisch lib/chatbot.ts:206. Der passende Helfer existiert seit dem Mehr-Anbieter-Umbau: lib/llm/aufruf.ts:176 `schluesselVorhanden(model)` und wird in lib/briefing.ts:127 sowie lib/healthAlert.ts:84 auch benutzt — in den beiden Chat-Pfaden nicht.

Genau die Fehlerklasse, gegen die `schluesselVorhanden` gebaut wurde (siehe der Kommentar lib/llm/aufruf.ts:165-174), nur in den zwei Pfaden nicht nachgezogen. Ist ein Athlet auf ein OpenRouter-Modell geroutet und liegt nur OPENROUTER_API_KEY vor, faellt der Chat in den Demo-Modus und persistiert den Betreiber-Text aus B-68 im Verlauf, obwohl der noetige Schluessel da ist. Heute nicht ausgeloest, weil ANTHROPIC_API_KEY in Produktion gesetzt ist — deshalb niedrig, aber es ist die einzige Bedingung, unter der B-68 ueberhaupt sichtbar wird.

---

### NEU-kaskaden-behauptung — Der Kommentar an deleteUserCompletely behauptet eine Pruefung, die inzwischen um neun Tabellen veraltet ist

**Status:** OFFEN  ·  **Dringlichkeit:** niedrig  ·  **Aufwand:** Zeilen: Kommentar korrigieren, plus ein kleiner Test in tests/, der ueber db/schema.ts zaehlt und fehlschlaegt, sobald eine neue users-Referenz weder cascade noch bewusst set null ist.

**Beleg:** lib/repo.ts:3252-3256: "Alle 11 users-Referenzen im Schema sind cascade — geprüft, nicht angenommen." Tatsaechlich zaehlt db/schema.ts heute 20 Referenzen auf users.id (18 mit `onDelete: "cascade"`, 2 mit `set null` — die Auditfelder `updatedBy` in Zeile 1184 und 1848). Kein Test im Projekt prueft das nach: `grep -rl "deleteUserCompletely|cascade" tests/` liefert 0 Treffer, obwohl tests/guard.test.mjs zeigt, dass genau solche Struktur-Waechter hier ueblich sind.

Der Zustand ist HEUTE korrekt — ich habe alle 20 Referenzen einzeln nachgezaehlt, die beiden Nicht-Kaskaden sind sachlich richtig so. Das Problem ist die Absicherung: `deleteUserCompletely` loescht ausschliesslich die users-Zeile und verlaesst sich vollstaendig auf die Kaskaden. Eine kuenftige Tabelle mit Gesundheits- oder Chatdaten, die ohne `onDelete: cascade` angelegt wird, hinterlaesst nach einer Kontoloeschung stumm Waisen — sichtbar wuerde das erst bei einer Auskunftsanfrage. Das ist genau die Annahme, auf der sowohl die heutige Admin-Loeschung als auch die in B-88 geforderte Selbstbedienung ruht, und der Kommentar suggeriert eine Pruefung, die seit neun Tabellen niemand wiederholt hat.

---

### NEU-planmodel-wipe — Jedes Speichern auf /admin setzt plan_model auf NULL — entgegen der eigenen Zusage

**Status:** OFFEN  ·  **Dringlichkeit:** niedrig  ·  **Aufwand:** Eine Zeile: `planModel` aus dem werte-Objekt in speichereAthletenWahl entfernen, damit das onConflictDoUpdate die Spalte nicht anfasst. Alternativ die Zusage im Kommentar streichen und die Spalte per Migration droppen.

**Beleg:** web/lib/llm/modellWahl.ts:217 `planModel: wahl.plan ?? null,` in speichereAthletenWahl. Einziger Aufrufer ist web/lib/adminActions.ts:298; der baut `wahl` davor bei :291 mit `for (const feld of MODELL_FELDER)` — und MODELL_FELDER enthaelt "plan" nicht mehr. `wahl.plan` ist dort also immer undefined, `?? null` macht daraus NULL.

Direkte Folge derselben Aenderung wie F-12, aber ein eigener Defekt: der Kommentar an MODELL_FELDER (modellWahl.ts:37-39) begruendet ausdruecklich, warum die Spalte bleibt — "sie zu droppen waere eine Migration ohne Gegenwert, und der Wert ist eine nuetzliche Spur, falls jemand die Entscheidung spaeter nachvollziehen will". Genau diese Spur loescht der naechste Klick auf "Fuer diesen Athleten speichern", stillschweigend und ohne dass der Admin ein plan-Feld zu sehen bekaeme. Ob aktuell Werte in user_model_settings.plan_model stehen, kann ich von hier aus nicht pruefen (kein DB-Zugriff in dieser Aufgabe) — die Code-Aussage steht unabhaengig davon.

---

### NEU-reset-kommentar — Verrutschter JSDoc-Block ueber der destruktivsten Funktion in adminActions.ts

**Status:** OFFEN  ·  **Dringlichkeit:** niedrig  ·  **Aufwand:** eine Zeile verschieben

**Beleg:** web/lib/adminActions.ts:89-91 »/** Setzt alle Schwellen auf die Vorgaben aus dem Code zurück. */« direkt gefolgt von »/**  * Löscht ein Konto KOMPLETT und unwiderruflich …«; die beschriebene Funktion resetEngineSettingsAction steht erst bei :122

Dieselbe Klasse wie F-08 und in einer der zu pruefenden Dateien, deshalb hier mit aufgenommen. Funktional harmlos — TypeScript nimmt den jeweils letzten vorangehenden Block, deleteAthleteAction traegt also ihre eigene Dokumentation. Unschoen ist die Stelle trotzdem: der verwaiste Einzeiler steht als Erstes ueber der Funktion, die ein Konto unwiderruflich loescht, und wer beim Ueberfliegen nur die erste Zeile liest, liest dort 'setzt Schwellen zurueck'. Anders als F-08 stammt das NICHT aus den 15 gepruefen Commits, sondern aus f34ab09 vom 01.08.2026 (per git log -L nachgesehen) — es ist Altbestand, kein Regressionsschaden.

---

### NEU-strukturiert-antwort — strukturiert.ts liest die OpenRouter-Antwort nur halb: Anbieter geraten, gemeldete Kosten nicht angefordert

**Status:** OFFEN  ·  **Dringlichkeit:** niedrig  ·  **Aufwand:** Klein: `usage: { include: true }` in den Body, `j.provider` bzw. das provider-Feld aus dem SSE lesen und statt des geratenen Werts verwenden. Faellt bei einer gemeinsamen Funktion nach F-07 von selbst weg.

**Beleg:** web/lib/llm/strukturiert.ts:309 `const anbieter = anbieterListeFuer(a.model)[0] ?? "openrouter";` — der tatsaechliche Anbieter aus der Antwort (`j.provider`) wird nie gelesen; der Wert wandert so in protokolliereNutzung (:312) und spurLoggen (:314). Der Zwilling macht es richtig: web/lib/llm/aufruf.ts:259 `provider: String(j.provider ?? anbieterListeFuer(a.model)[0] ?? "openrouter")`. Zusaetzlich fehlt im Request-Body von strukturiert.ts (:260-288) das `usage: { include: true }`, das aufruf.ts:246 setzt.

Beide Kopien senden `allow_fallbacks: true` (strukturiert.ts:277). Damit ist der erste Eintrag der Liste ausdruecklich NICHT der garantierte Anbieter — genau deshalb liest aufruf.ts ihn aus der Antwort. api_usage.provider ist fuer jeden Schema-Aufruf ueber OpenRouter (ernaehrungsziele, Uhr-Schrittfolge) also eine Annahme, keine Messung; das beruehrt dieselbe Datenqualitaet wie F-23. Das fehlende `usage: { include: true }` hat die gleiche Richtung: lib/pricing.ts:190 uebernimmt `gemeldeteKosten` nur, wenn `u.cost` da ist, und der Kommentar :58 nennt das ausdruecklich als bevorzugte Quelle — ohne die Zeile rechnet kosten() diese Aufrufe aus unserer Tabelle, die den DeepInfra-Preis fuehrt, waehrend laut modelle.ts:135-136 die Ausweichanbieter "mehr kosten". Wieviel `usage.cost` im Streaming-Zweig auch ohne die Zeile liefert (dort steht stream_options.include_usage, :280), kann ich ohne echten Aufruf nicht belegen — die Anbieter-Raterei dagegen folgt rein aus dem Code.

---

### NEU-testwoche-tot — testwoche wird durch zwei Signaturen gereicht, nirgends gelesen — und der uebergebene Wert ist fuer Elite falsch gerechnet

**Status:** OFFEN  ·  **Dringlichkeit:** niedrig  ·  **Aufwand:** Zeilen: entweder profile.level an coach.ts:1836 ergaenzen oder den toten Parameter aus beiden Signaturen entfernen. Zweiteres ist ehrlicher, solange ihn niemand braucht.

**Beleg:** lib/skeleton.ts:226 `ctx: { blockwoche: boolean; taper: boolean; testwoche: boolean }` und lib/skeleton.ts:322 fuehren testwoche, der switch in lib/skeleton.ts:228-244 liest ausschliesslich ctx.taper und ctx.blockwoche. Erzeugt wird der Wert in lib/coach.ts:1836 `testwoche: zyklusLage(profile.memberSince, today).testwoche` — OHNE dritten Parameter, also mit dem Default aus lib/zyklus.ts:69 `level: Level = "amateur"`.

Beim Pruefen von B-29 aufgefallen. Zwei Dinge greifen ineinander: (a) der Parameter ist tot — rolleZuSessionTyp entscheidet nur ueber taper und blockwoche, testwoche wird nie ausgewertet; (b) der Wert, der hineingereicht wird, ist fuer Elite-Athleten falsch: ZYKLEN_BIS_DELOAD.elite = 2 ergibt eine Periode von 8 Wochen (zyklus.ts:25-29, :77), der Default 'amateur' rechnet mit 12. Dieselbe Datei ruft zyklusLage 300 Zeilen weiter unten (coach.ts:2139) korrekt MIT profile.level auf — im selben Kontextaufbau stehen also zwei verschiedene Deload-Perioden zur Verfuegung. Heute unsichtbar, weil der Parameter nirgends gelesen wird; wer ihn benutzt, bekommt fuer Elite lautlos die falsche Woche. Kein Fehler mit heutiger Wirkung, aber eine Falle genau der Art, die in diesem Projekt schon mehrfach zugeschlagen hat.

---

## Synthese

# Konsolidierte Befundliste — Stand 19.08.2026, nach Deploy 04:23 UTC

Grundlage: 90 Einzelbefunde aus AUDIT (F-*) und PRUEFUNG (B-*), plus 17 NEU-* aus der Nachpruefung. Nach Entdopplung bleiben **61 Eintraege**. Stichprobenartig selbst am Code nachgelesen: `lib/planRoll.ts:217/301/337`, `lib/repo.ts:2057-2085/1662-1679/291`, `app/api/cron/plan-review/route.ts:52/57/79/152`, `vercel.json`, `lib/llm/kontext.ts:35/227/235`, `app/api/telegram/webhook/route.ts:28-37`, `app/plan/page.tsx:279-292`, `lib/plan.ts:1085-1091`, `lib/coach.ts:2013`, `find app -name error.tsx` → 0 Treffer.

---

## A) BEHOBEN (nichts mehr zu tun)

| ids | Befund | Beleg am aktuellen Stand |
|---|---|---|
| F-02 | `updateAthleteProfile` verglich Schluessel statt Werte | `lib/repo.ts:291` `PLAN_RELEVANT.filter((f) => f in patch && patch[f] !== undefined)` |
| F-11 | Cron rollt nicht, wenn Neuaufbau faellig aber Platz vergeben | `lib/planRollTage.ts:59` `entscheideLaufAktion`, genutzt in `app/api/cron/plan-review/route.ts:112` |
| F-15 | vermeintlicher Bug im Roll-Code | war nie ein Bug — der Code war schlicht nicht deployt |
| B-45 / B-79 *(Teil 1)* | Planpflege lief 1×/Tag, Kommentar nannte falsche Ausloeser | `vercel.json`: `plan-review` 03:30, `-2` 11:30, `-3` 19:30 UTC; Kommentar in `route.ts:43-51` korrigiert |

---

## B) WAR NIE WAHR (Beleg traegt nicht)

| ids | Warum |
|---|---|
| **F-10** | Migration 0064 kann keinen Neuaufbau ausloesen: `getRaces` (`lib/repo.ts:1662-1679`) liefert `createdAt`/`updatedAt` gar nicht, `lib/plan.ts:359` `Boolean(undefined)` = false. Gilt fuer BEIDE Spalten (`settings_changed_at` ist ohne Default angelegt → Bestand NULL). **Ein zusaetzlicher Planlauf darf nicht auf diese Migration geschoben werden.** |
| **F-18** | Rollen (PRO/OpenRouter) und Neuaufbau (SONNET/Anthropic) teilen weder Modell noch Anbieter noch Cache. Der Befund entfaellt laut eigenem Text unter genau dieser Bedingung. Nur wieder pruefen, falls `plan-roll` auf Sonnet festgenagelt wird. |
| *Teilaussagen* | F-20 Kostenteil (Chat-Rueckfall entfernt, `chatAufruf.ts:514-527`); B-41 Kernaussage (A-Termine gewinnen seit 12.08., `lib/coach.ts:1512-1515`); B-40 „Plan saehe identisch aus"; B-43 „fehlt ganz"; B-37 „80/20-Auswertung fehlt" (sie existiert, `garminActivityDetail.ts:536`, es fehlt nur die Wochen-Aggregation); F-21 „Bericht behauptet mehr Tage als geschrieben". |

---

## C) BRAUCHT NEUE MESSUNG (Code-Teil kann stimmen, Zahl ist vom alten Stand)

| ids | Was genau neu zu messen ist |
|---|---|
| **F-20 / B-14** | `api_usage`, ≥3 volle Tage ab 19.08. 04:23 UTC: Anteil `fallback_grund='timeout'` an `label='chat'`, **getrennt nach Kanal** (`coach_last_turn->>'channel'`) — Web hat 300 s Budget, Messenger 60 s. Dazu p50/p95 `duration_ms` der ERFOLGREICHEN Aufrufe als Kalibriergrundlage. Timeout-Zeilen kosten jetzt 0 $, sind also nur noch Zuverlaessigkeits-, kein Kostenmass. Voraussetzung: **B-23** (Anbieternamen). |
| **B-13** | `api_usage` ≥7 Tage, gruppiert nach `user_id` UND `label`. Entscheidend: Posten `plan` und Anzahl Neuaufbauten pro Athlet/Woche (bei `PLAN_MAX_AGE_DAYS=21` + Rollen sollten sie selten sein). Erst danach ist beurteilbar, ob `BUDGET_USD=5` zu niedrig ist. |
| **F-16 / NEU-roll-rueckfall** | Zeilen mit `label='plan-roll'` nach `model` gruppieren: erscheint `claude-haiku-4-5` mit `fallback_grund='timeout'`? Vor dem 19.08. gab es in Produktion **keinen einzigen** Roll-Lauf, es existieren also gar keine Daten. Liegt die Quote bei ~0, ist F-16 (`ttl:"1h"`) rein kosmetisch. |
| **B-02 / B-82** | Die „~30 $ Gesamtkosten" und „7.65 $/Athlet" sind Zahlen vom alten Stand. Die Aussage „kein Schutz vorhanden" bleibt davon unberuehrt. |

---

## D) OFFEN — in Bearbeitungsreihenfolge

Kriterium: (a) kostet Geld oder Daten → (b) Athlet merkt es → (c) blockiert anderes → (d) Aufwand.

### Block 1 — heute Daten- oder Geldverlust, Aufwand klein

| # | ids | Befund | Fundstelle | Aufwand |
|---|---|---|---|---|
| **1** | **F-17** + **NEU-pace-schreibwege** | Schwellenpace 50.01 / 49.59 min/km stehen bei zwei von vier Prod-Konten und gehen in JEDEN Coach- und Uhr-Prompt. Dazu: von vier Schreibwegen sind nur zwei geprueft — Formular und Coach-Werkzeug uebernehmen roh | `lib/coach.ts:2013-2014` (ungeprueft gerendert), `lib/performanceTool.ts:96-98`, `lib/actions.ts:763`; Schutz existiert in `lib/thresholds.ts:172` | 1 SQL + ~3 Zeilen Leseschutz + 2× `paceIstPlausibel` |
| **2** | **F-01** | `watchEligible`/`watchSport` gehen an ein Feld, das `setPlannedWorkout` nicht kennt → **jeder gerollte Tag** ist unpushbar, und der ausgebaute Tag VERLIERT eine Uhr-Tauglichkeit. Bedingter Spread umgeht den Typecheck | `lib/planRoll.ts:217-219` und `:301-303` gegen `lib/repo.ts:2057-2085` (nur `watchPlan`); richtig in `lib/planEditTool.ts:352` | 2 Zeilen an 2 Stellen |
| **3** | **F-03** + **NEU-planroll-zeitbudget** | `rollePlanWeiter` verwirft das Zeitbudget; bis zu 2 Aufrufe à 35 s bei 45 s Schranke und `maxDuration=60`. Harter Vercel-Kill umgeht jedes catch: Reservierung bleibt haengen, kein `errors`-Eintrag, keine HTTP-Antwort, erster Aufruf ist bezahlt. **Seit heute jeder Athlet, 3×/Tag** | `lib/planRoll.ts:337` `void budgetEndetUm;`, `app/api/cron/plan-review/route.ts:79/156`; kein `mitSpur` in Cron-Routen | Schleifenkoerper in `mitSpur`, Muster aus `lib/phasePlan.ts:347-352` |
| **4** | **NEU-wettkampf-ausloeser-tot** + **F-09** | Ein neuer ODER verschobener Wettkampf loest **nie** eine Neuplanung aus — zwei unabhaengige Bruchstellen: `getRaces` liefert die Zeitstempel nicht, und `races.updatedAt` wird von keinem Schreibpfad fortgeschrieben | `lib/repo.ts:1663-1678` (10 Felder, keine Zeitstempel), `lib/framework.ts:36-56`, `db/schema.ts:1383`, Leser `lib/plan.ts:397` | Reihenfolge zwingend: erst Felder durchreichen, dann `$onUpdate` — und NUR in `repo.ts:1691/1904`, nicht in den Kalender-Pfaden |
| **5** | **NEU-anker-reset** + **B-44** | `recordRegenerationOutcome` setzt `planLastRegeneratedAt` auch bei Fehlschlag und beim blossen Anstossen. Folge: ein 3 Wochen alter Makro-Ausblick behauptet wieder Aktualitaet, UND die Turnusuhr wird zurueckgestellt → ein dauerhaft scheiternder Neuaufbau wird **nie** gemeldet. Ohne das verfaellt der Ausblick ab Tag 21 auf eine Kachel | `lib/plan.ts:1156-1175`, Aufrufe `:968/:1085/:1387/:1455`; Verbraucher `:770` und `:459-462`; `planRoll.ts` ruehrt Phase/Ausblick nicht an (0 Treffer) | Versuchs- und Erfolgszeitpunkt trennen (1 Migration, 3 Aufrufstellen) |
| **6** | **B-14** + **NEU-messenger-frist** *(F-20 Rest)* | Im Messenger betraegt die echte Modellfrist ~25 s (`(60_000−1_000−8_000)/2`), nicht 35 s — mitten in der normalen Antwortdauer (erfolgreiche Aufrufe 17.3–24.9 s). Neu gemessen: **15 von 25 Chat-Aufrufen Timeout**, Athlet liest die Entschuldigung. `OPENROUTER_FRIST_MS` zu erhoehen wirkt hier NICHT, das `min()` waehlt sie gar nicht | `lib/llm/kontext.ts:227/235/273-274` gegen `app/api/coach/route.ts:45` (300 s) vs. `telegram/webhook/route.ts:9` und `whatsapp/webhook/route.ts:5` (je 60 s) | `maxDuration` beider Webhooks + `MESSENGER_BUDGET_MS` gemeinsam anheben |
| **7** | **B-23** | Anbieternamen kommen roh aus OpenRouters Antwort in `api_usage` (`DeepInfra`/`deepinfra`/`Sail Research`) — **blockiert die Messungen aus Block C** | `lib/llm/aufruf.ts:259`, `lib/llm/chatAufruf.ts:425`, `lib/usage.ts:55`; 0 Treffer fuer `toLowerCase()` | 1 Zeile beim Schreiben |
| **8** | **B-70** | `/plan` zeigt direkt nach dem Anstoss rot „fehlgeschlagen" — der blaue Vorrang haengt an `plan_batch`, das erst nach vollem Kontextaufbau gesetzt wird und bei Nicht-Anthropic-Modell **nie** | `lib/plan.ts:1085-1091` schreibt den Anstoss-Text ins FEHLER-Feld, `app/plan/page.tsx:285-289` rendert ihn rot; `lib/planBatch.ts:70/78` | Marker + `<20 Min` als blauer Zustand, ohne Migration machbar |
| **9** | **B-21** | Kein Sperrmechanismus vor dem Sync — parallele Laeufe verbrauchen dasselbe **WHOOP-Einweg-Refresh-Token**. Drei Einsprungspunkte, nicht einer | `lib/sync.ts:532/163/215`; umgangen von `app/api/webhooks/whoop/route.ts:78` und `lib/actions.ts:178`. Suunto gleiches Muster (`sync.ts:409-419`) | Bedingtes UPDATE auf `connections`, keine Migration |

### Block 2 — Sicherheit und Recht (Startblocker fuer oeffentliche Nutzung)

| # | ids | Befund | Fundstelle |
|---|---|---|---|
| **10** | **B-02 / B-48 / B-87** | Login und Registrierung **ohne jeden** Zaehler, Sperre, Verzoegerung. Jedes neue Konto bekommt sofort 5 $ Modellbudget. Bremse ist nur bcrypt(12) = ~250 ms Rechenzeit auf Betreiberkosten | `app/api/auth/login/route.ts:20-23` (33 Zeilen gesamt), `signup/route.ts:23-25`, `proxy.ts:15`; 0 Treffer fuer Login-Zaehler |
| **11** | **B-82 / B-60** | Kein globales Kostenlimit — `BUDGET_USD` gilt **pro Athlet**; 200 Konten unter je 5 $ ergeben 1000 $, ohne dass irgendwo eine Zahl rot wird. Keine Gesamtsumme auf /admin, kein `groupBy` in `lib/usage.ts` | `lib/budget.ts:17/102`, `lib/usage.ts:90/99/143`, `app/admin/page.tsx:504-509` |
| **12** | **B-01 / B-85 / B-86** | Kein Passwort-Reset, keine E-Mail-Verifizierung — **im ganzen Projekt existiert kein Mailversand** (0 Treffer fuer nodemailer/resend/sendgrid/…). `users` hat keine Token-Spalte. Ein Tippfehler in der Adresse = Kontoverlust | `app/api/auth/` (4 Routen), `db/schema.ts:14-20`, `signup/route.ts:25-31` |
| **13** | **B-03 / B-50 / B-88 / B-89** | Keine Datenschutzerklaerung, kein Impressum, keine Einwilligung, **keine Kontaktmoeglichkeit** (0 Treffer fuer `mailto:`), kein Selbst-Loeschen, kein Export. Verarbeitet werden Gesundheitsdaten (DSGVO Art. 9) bei Anthropic/DeepInfra | `deleteUserCompletely` (`lib/repo.ts:3259`) existiert, einziger Aufrufer `lib/adminActions.ts:116` hinter `requireAdmin`; `find app -iname '*datenschutz*'` → 0 |
| **14** | **B-49** | Kein Passwortwechsel, kein Reset, **kein Sitzungswiderruf** bei 30 Tagen Cookie-Laufzeit. JWT traegt weder Sitzungs-ID noch Version, `verifySessionToken` fragt nie die DB. Kommentar `auth.ts:87` sagt „sieben Tage", Zeile 10 sagt 30 | `lib/auth.ts:10/30-47/114-126` |
| **15** | **B-51** + **NEU-caldav-href** + **NEU-ics-groesse** | SSRF: CalDAV-Adresse ungeprueft; `istInternerHost` existiert nur fuer ICS und wird durch `redirect:"follow"` umgangen; die vom **fremden Server** gelieferte Kalender-`href` wird gespeichert und bei jedem Sync mit Zugangsdaten abgerufen; Groessendeckel greift erst NACH vollem Download, CalDAV hat gar keinen | `lib/calendarActions.ts:64-69`, `lib/calendar/caldav.ts:44-54/68/158`, `lib/calendar/icsFeed.ts:60-83/97-98`, `lib/calendar/sync.ts:127/135-136` |
| **16** | **B-52** | Telegram-Webhook laesst **jeden** Aufruf durch, wenn `TELEGRAM_WEBHOOK_SECRET` fehlt (`return true`) — der Coach fuehrt daraufhin Schreibwerkzeuge aus und antwortet mit vollem Gesundheitskontext. Gegenbeispiel im selben Repo lehnt ab | `app/api/telegram/webhook/route.ts:28-37` gegen `lib/whatsappWebhook.ts:23-30`; Variable lokal nicht gesetzt |
| **17** | **B-91** | Garmin-Formular nimmt das echte Passwort ohne ein Wort ueber inoffizielle API, Sperr-Risiko oder „nur das Session-Token wird gespeichert" — die Zusicherung existiert, aber beim **CalDAV**-Formular | `app/verbindungen/page.tsx:695-732`; Vorlage `components/CalendarAccessPanel.tsx:366` |
| **18** | **B-66 / B-90** | Keine `error.tsx`, `not-found.tsx`, `global-error.tsx` — selbst nachgemessen: 0 Treffer. `requireAdmin` ruft aktiv `notFound()`, der Fall ist also garantiert. Multiplikator fuer B-71 und NEU-oauth-kodierung | `lib/auth.ts:105-106`; `app/layout.tsx:44` setzt `lang="de"` |
| **19** | **B-58** + **B-59** | Kein einziger Alarm an den Betreiber (0 funktionale Treffer), UND alle Cron-Endpunkte antworten `ok:true` mit HTTP 200, auch wenn jeder Athlet gescheitert ist — **neun** ueberwachbare Endpunkte melden dauerhaft gruen. B-59 ist Voraussetzung dafuer, dass B-58 ueberhaupt greifen kann | `lib/proactive.ts:505-506`; `activity-check:110`, `morning-briefing:69`, `nutrition-check:53`, `plan-review:177` |

### Block 3 — Betrieb und Skalierung (heute unsichtbar, ab ~10 Athleten scharf)

| # | ids | Befund | Fundstelle |
|---|---|---|---|
| **20** | **B-12 / B-78** | Alle vier Hintergrund-Routen arbeiten Athleten streng sequenziell in EINER Invocation ab. **Gemessen an den Prod-Zeitstempeln: genau EIN Athlet pro Tick** (04:10/04:20/04:31/04:40) → volle Runde bei 4 Konten = 40 Min, bei 10 ≈ 100 Min, reisst das 4-Stunden-Morgenfenster | `activity-check:61`, `morning-briefing:51`, `nutrition-check:35`, `plan-review:72`; kein Fan-out |
| **21** | **B-77** | Zeitreserve = `max(alle Durchgaenge) × 1.4` **ohne Deckel gegen das Gesamtbudget** — ein 39-s-Durchgang macht `reichtNoch` fuer den Rest des Laufs dauerhaft false; im Morgenpfad reicht schon ein 30-s-Durchgang | `lib/cronBudget.ts:75/78/88` bei Budgets 50_000 / 45_000 |
| **22** | **B-81** | ~100 Garmin-Anfragen je Athlet und Stunde gegen eine **inoffizielle** Schnittstelle, kein installationsweites Budget; ein `GarminRateLimitError` bricht nur den laufenden Athleten ab. **Gehoert VOR B-12/B-78** — heute nur durch den Durchsatz-Engpass maskiert | `lib/garminMetrics.ts:1116/270`, `lib/garminConnect.ts:58`, `lib/sync.ts:81` |
| **23** | **B-22** | **Kein einziger** Anbieter-fetch hat ein Zeitlimit (Strava/Whoop/Oura/Polar/Suunto/Garmin je 0 Abort-Treffer, kein globaler Dispatcher → Node-Standard 300 s). Ein haengender Anbieter reisst `fuelleSchwellenAuf` und die Post-Workout-Rueckmeldung mit — genau dann, wenn etwas klemmt | `lib/sync.ts:529-556/565/574` |
| **24** | **B-11** | Der 10-Minuten-Takt existiert **nur ausserhalb des Repos**; `vercel.json` fuehrt ausschliesslich Tageslaeufe. Kein Watchdog. (Aktuell laeuft der externe Pinger — belegt durch `last_background_check_at` im 10-Min-Raster.) *Korrektur zur Auftragsbeschreibung: `.github/` hat existiert und wurde in `fc6592d` entfernt — auf der Platte weg, in der Historie vorhanden.* | `app/api/cron/activity-check/route.ts:15-16/89` |
| **25** | **B-80** | Stravas Rate-Limit gilt **pro Anwendung**; ein 429 wird im Aktivitaets-Abruf gar nicht erkannt (0 Treffer fuer 429/Retry-After in `lib/strava.ts`), und `sync.ts:107` zieht bei JEDEM Sync 90 Tage. Ohne 429-Erkennung wiederholt sich jeder Fehlschlag selbsterhaltend | `lib/strava.ts:135/115/118`, `lib/sync.ts:81/107` |
| **26** | **NEU-planreview-prep** | Die billige Tagesreservierung sitzt HINTER sechs teuren Abfragen (u.a. `getActivities(…,200)` + `getHealthMetrics(…,60)`) → Lauf 2 und 3 zahlen fuer jeden bereits gerollten Athleten den vollen Vorlauf und heben den Zweck der drei Laeufe ab mittlerer Athletenzahl wieder auf | `app/api/cron/plan-review/route.ts:82-97` vs. `:152` |
| **27** | **B-45 / B-79** *(Rest)* | `MAX_REGENERATIONS_PER_RUN = 1` ist installationsweit, nicht pro Athlet; Rotation haengt an `planLastRegeneratedAt`, das der Roll-Lauf nicht fortschreibt; `plan-review` fehlt im externen Cron | `route.ts:52`, `lib/repo.ts:2667`, `DEPLOYMENT.md:290/458` |

### Block 4 — Trainingslogik falsch oder tot (Athlet merkt es, Aufwand mittel)

| # | ids | Befund | Fundstelle |
|---|---|---|---|
| **28** | **B-30** | Volumensprung an drei von vier Stellen nach **Gesamtminuten** statt muskuloskelettaler Last. Reproduziert: roh +40 % vs. MSK +16 % bei Schwelle 10 %. Erreicht Decision Engine, Gesundheitsalarm und /admin — seit heute 3× taeglich | `lib/overload.ts:395-396/446-447`, `lib/engines/state.ts:218`; `volumenSprungMskPct` hat genau 1 Aufrufer (`coach.ts:2233`) |
| **29** | **B-31** | Das Gate der Morgennachricht hat zwei Eingaenge hart auf den harmlosen Wert verdrahtet → Wiedereinstieg und Taper-Steuerung sind dort **per Konstruktion tot**. Daten liegen in `engineState` bereits vor | `lib/briefing.ts:334/342` gegen `lib/coach.ts:1634/1649`; Wirkung `lib/gating.ts:289/332` |
| **30** | **B-20** | `renderGarminAktuell` behauptet „Laut Garmin gerade" **ohne jede Altersprueufung** — die Schwesterfunktion 260 Zeilen darueber hat die Datumsklammer samt Begruendung | `lib/garminMetrics.ts:1362-1408` vs. `:1104`; `getLatestGarminSnapshot` ohne Untergrenze (`repo.ts:3494-3502`) |
| **31** | **B-24** + **NEU-uhr-nach-trennen** | Trennen von Garmin laesst `garmin_metrics`, die uebernommenen Schwellenwerte (`__garmin`) **und** die Uhr-Felder in `planned_workouts` stehen → `/plan` zeigt weiterhin „⌚ Auf der Uhr" und bietet Knoepfe an, die nur noch scheitern. Widerspricht der Zusage im Dateikopf | `lib/verbindungTrennen.ts:67-72` (0 Treffer `delete(garminMetrics)`), 9 Leser der Tabelle; `app/plan/page.tsx:707-722` |
| **32** | **B-36** | RED-S-Screening (6.1/6.2) existiert **nur als Prompt-Prosa** — keine Mustererkennung, keine Progressionssperre. `nutrition.ts:88` und `alerts.ts:114-117` sind reine Einzeltag-Pruefungen. Der eigene Code haelt es fest (`garminCatalog.ts:1109`). Rohdaten liegen vor | kein `reds`-Modul in 109 lib-Dateien; `phasePlan.ts:211/218` fordert unbedingt +10 % |
| **33** | **B-29** + **NEU-zyklus-zaehler** | In der Deloadwoche stehen **zwei gegenteilige Volumenvorgaben im selben Block** (reproduziert: „70–80 % Volumen, bis 5 HIT" neben „Volumen um 30-35 % senken"), und Dashboard/`/plan` zeigen dabei „Zyklus-Woche 1/4". Ursache: zwei Zaehler mit unterschiedlichem Offset. Betrifft nur Athleten ohne `planPhaseLabel` | `lib/framework.ts:523/451`, `lib/zyklus.ts:306` (Offset 1) vs. `:73` (kein Offset), `app/page.tsx:337`, `app/plan/page.tsx:306` |
| **34** | **B-39 / B-40 / B-43** | Es gibt **keine gerechnete Saisonebene**: Horizont hart 14 Tage, `computeTaper` deckt hoechstens 21 Tage ab, der Mesozyklus haengt am **Anmeldedatum** statt am Zieltermin. Zwischen 14-Tage-Fenster und einem A-Ziel in 135 Tagen liegt nur der auf 3-4 Wochen begrenzte Ausblick | `lib/planRollTage.ts:17`, `lib/phasePlan.ts:294`, `lib/framework.ts:289-332`, `lib/zyklus.ts:69/301`; erprobtes Gegenmuster `lib/mx.ts:218` |
| **35** | **B-35 / B-42** *(EIN Punkt, im Bericht doppelt)* | `ctlZielpfad` (`lib/zyklus.ts:247`) hat **null Aufrufer** und keinen Eingabewert (kein CTL-Feld im Schema, 0 Treffer fuer `R-04`/`R-05`). Damit existiert keine Groesse, an der „liege ich im Plan?" messbar waere | `planRefreshNeed` hat 10 Ausloeser, keiner prueft ein CTL-Delta |
| **36** | **B-37** | Trittfrequenz wird geschrieben und **nie gelesen**; `WatchStepTarget` kennt kein `cadence`, obwohl das SDK es fuehrt. 80/20 existiert, aber nur fuer die letzte Einheit — die Wochen-Aggregation fehlt | `lib/garminActivityDetail.ts:267`, `db/schema.ts:1062/450`, SDK `index.d.ts:2368` |
| **37** | **B-04** + **NEU-sport-level-still** | Die Abschluss-Bedingung des Kennenlernens prueft zwei Felder, die per Schema-Default **nie leer sein koennen** — UND ein ungueltiges `sport`/`level` des Modells wird lautlos verworfen, ohne Fehler und ohne Erwaehnung in der Rueckmeldung (waehrend `heightCm`/`sex` sauber abbrechen). Der Prompt warnt ausdruecklich vor „fortgeschritten" | `lib/settingsTool.ts:392-393` gegen `db/schema.ts:90/95`; `settingsTool.ts:294-303` vs. `:331-349` |

### Block 5 — Kleinkram, Diagnose, Kosmetik

| # | ids | Kurzfassung | Fundstelle |
|---|---|---|---|
| 38 | **F-21** | „Woche nachgebessert" wird auch gemeldet, wenn der zweite Aufruf wirft, das JSON unlesbar ist oder alle Tage verworfen werden | `lib/planRoll.ts:271` vor `:273/:289`, gemeldet `:338` |
| 39 | **NEU-wechselgrund** | Roll-Lauf uebergibt `pruefePlan` kein `wechselGrund` → in Taper-, Lager- und Wiedereinstiegswochen taeglich ein zweiter teurer Aufruf, dessen Prompt der eigenen Absicht widerspricht | `lib/planRoll.ts:263` gegen `app/plan/page.tsx:143-145`, `lib/planSanity.ts:405/425-433` |
| 40 | **F-19** | 3 (real mehr) Werkzeug-Runden gegen `CALL_BUDGET = 2` → lokal wirft jedes zweischrittige Gespraech, in Prod ist `ueberzogen` als Messlatte entwertet | `coach/route.ts:405/477/545`, `chatbot.ts:308`, `kontext.ts:35/141-144` |
| 41 | **NEU-strukturiert-frist** | `strukturierterAufruf` ignoriert das geteilte Zeitbudget (rohe Konstante) — erreichbar aus dem Chat ueber `manage_nutrition_targets` | `lib/llm/strukturiert.ts:254` vs. `aufruf.ts:192` |
| 42 | **B-15** | Telegram-Webhook verarbeitet vollstaendig vor dem 200; `MESSENGER_BUDGET_MS` == `maxDuration` (null Kopfraum), und `getFile`/Datei-Download haben weder signal noch Timeout. `update_id` ungenutzt | `telegram/webhook/route.ts:48/9`, `lib/telegram.ts:92-93/104` |
| 43 | **F-04** | `strict: true` mit optionalem `watchSport`. Praezisierung: der einzige betroffene Pfad ist `plan-roll` auf PRO, und **keiner** der vier moeglichen Anbieter ist getestet — DeepInfra steht dort gar nicht in der Liste | `planRoll.ts:66/69`, `phasePlan.ts:91/105`, `aufruf.ts:230`, `modelle.ts:154` |
| 44 | **F-22** + **NEU-settings-einfrieren** | Vier neue Code-Vorgaben sind wirkungslos, weil die Prod-Zeile sie ueberstimmt — und **jedes** Speichern auf /admin friert ALLE 27 Schluessel ein, `resetEngineSettings` ebenso. Wirkung heute begrenzt (Flash neutralisiert beide Effekte) | `lib/engines/settings.ts:207-212/217-219`, `lib/adminActions.ts:64-66/122` |
| 45 | **F-07** + **NEU-strukturiert-antwort** | Schema-Uebersetzung existiert zweimal und ist bereits an drei Stellen auseinander (Frist, `usage:{include:true}`, geratener Anbieter) — in der Datei, die „die eine Stelle" verspricht | `aufruf.ts:230/246/259/296` vs. `strukturiert.ts:282/309/149` |
| 46 | **F-12** + **NEU-planmodel-wipe** | Vier tote Lesezugriffe auf `wahl.plan`, falscher Kommentar — und **jedes Speichern setzt `plan_model` auf NULL**, entgegen der Zusage im Kommentar daneben | `modellWahl.ts:41/121/152/217/269`, `modelRouting.ts:363/373/392` |
| 47 | **B-67** + **NEU-oauth-kodierung** | Athlet liest woertlich `strava_denied`; Kodierung ist inkonsistent (Chat: Prozent-Kauderwelsch, `/verbindungen`: `decodeURIComponent` wirft URIError → 500). **Eine** Uebersetzungsfunktion loest beides | `*/callback/route.ts:17-18`, `app/verbindungen/page.tsx:364`, `app/coach/page.tsx:75`, `lib/actions.ts:170` |
| 48 | **B-71** | Acht von acht OAuth-Rueckwegen enden bei State-Fehler auf nackter Textseite; fuenf lassen den Token-Tausch ungeschuetzt. Muster liegt im selben Verzeichnis (`suunto:51-60`) | alle `*/callback/route.ts` |
| 49 | **B-74** + **NEU-briefing-nur-mit-messenger** | Bleibt eine automatische Nachricht aus, hat der Athlet in der App keinen Anhaltspunkt (0 Treffer `proactiveLastRun` in app/) — UND ohne Messenger laesst sich das Briefing gar nicht einschalten, obwohl `lib/deliver.ts` laengst ueber den Web-Chat zustellt | `app/profil/page.tsx:461-527/488-520` gegen `lib/deliver.ts:75-77/126` |
| 50 | **B-68** + **NEU-demomodus-openrouter** | Der Coach fordert den ATHLETEN auf, `web/.env.local` zu bearbeiten — und der Text wird persistiert. Erreichbar, weil beide Chat-Pfade nur `ANTHROPIC_API_KEY` pruefen statt `schluesselVorhanden(model)` | `lib/coach.ts:2204`, `lib/meal.ts:72`, `coach/route.ts:265`, `chatbot.ts:206` |
| 51 | **NEU-web-wartezeit** | Web-Chat kann seit `maxDuration=300` fuenf Minuten ohne Rueckmeldung haengen — der Client hat kein `signal`, keinen Wiederholen-Knopf | `coach/route.ts:45`, `components/CoachChat.tsx:181` |
| 52 | **B-69** | „Garmin verbunden — erster Sync ist gelaufen" ist falsch; `connectGarminAction` synct nicht | `app/verbindungen/page.tsx:369`, `lib/actions.ts:228-248` |
| 53 | **F-05** | `nutritionStore` uebergibt als einziger von neun Aufrufern kein `tiefe` → Naehrwertziele laufen dauerhaft auf der Sparfassung, obwohl volle Tiefe bezahlt waere | `lib/nutritionStore.ts:358/394/402` |
| 54 | **F-16** | `ttl:"1h"` im Roll-Rueckfallpfad, gebraucht werden Sekunden (Kostenrelevanz siehe Block C) | `lib/planRoll.ts:174/278` |
| 55 | **NEU-testwoche-tot** | `testwoche` wird durch zwei Signaturen gereicht und nirgends gelesen — **und** der uebergebene Wert ist fuer Elite falsch (Default „amateur", 12 statt 8 Wochen). Dieselbe Datei ruft `zyklusLage` 300 Zeilen spaeter korrekt auf | `lib/skeleton.ts:226/228-244/322`, `lib/coach.ts:1836` vs. `:2139` |
| 56 | **NEU-admin-zeitzone** | „Laeuft es?" vergleicht das Briefing-Datum gegen Zuercher Zeit, geschrieben wird in der Athleten-Zeitzone → ausgerechnet die Diagnoseflaeche kann faelschlich „verpasst" zeigen. Heute Reichweite ~0 | `app/admin/page.tsx:360/135` vs. `lib/proactive.ts:206-207` |
| 57 | **F-13** | Messroute misst den Neuaufbau, nicht das Rollen; `new Date().toISOString()` statt `todayIsoZurich` (zwischen 00:00 und 02:00 falscher Prompt) | `app/api/internal/measure/route.ts:125/128-129` |
| 58 | **F-06** | `kontextVollFuer` prueft `maxOutput`, der Kommentar meint das Kontextfenster; heute folgenlos, aber der Schutz schuetzt nicht, was er behauptet | `lib/llm/modelle.ts:299-302/74-83` |
| 59 | **F-08** + **NEU-reset-kommentar** | Zwei zerschossene Kommentare in frischem Code (`3^7453`, fehlender Bezeichner) plus ein verrutschter JSDoc-Block ueber der Konto-Loeschfunktion. **Wichtig:** der fehlende Bezeichner ist `plan`, der Satz ist inhaltlich falsch und gehoert ersetzt, nicht ergaenzt (siehe #46) | `lib/modelRouting.ts:91/363`, `lib/engines/settings.ts:127-132`, `lib/adminActions.ts:89-91` |
| 60 | **F-14** | Budget-Leiter steht nicht in ihrer eigenen Reihenfolge (0.85 / 0.8 / 1.0), Begruendungssatz irrefuehrend. Verhalten korrekt | `lib/budget.ts:30-32` vs. `:110-112` |
| 61 | **NEU-kaskaden-behauptung** | Kommentar behauptet „alle 11 users-Referenzen geprueft" — es sind heute 20 (18 cascade, 2 bewusst `set null`). Zustand korrekt, Absicherung fehlt: 0 Tests dafuer | `lib/repo.ts:3252-3256`, `db/schema.ts:1184/1848` |
| — | **E-01** | *Entscheidung, kein Fehler:* OpenRouter ist in Produktion scharf, lokal aus → die neuesten Pfade (Schema ueber OpenRouter, `strict:true`, Anbieter-Rueckfall) sind lokal nicht ausfuehrbar. Nebenbefund: `claude-haiku-4-5` n=68 in 3 Tagen ist der Rueckfallpfad, nicht Konfiguration | `lib/llm/modelle.ts:197/221`, `web/.env.local` (0 Treffer `ENABLE_OPENROUTER`) |

---

## E) DIE NEU-* EINTRAEGE (standen in keinem der beiden Dokumente)

17 Stueck. Vier davon sind in der Reihenfolge oben **vor** den meisten Audit-Befunden gelandet:

| id | Warum es neu ist | Rang |
|---|---|---|
| **NEU-wettkampf-ausloeser-tot** | Das Audit sagt „neuer Wettkampf → erkannt ✓". Das ist falsch: `getRaces` liefert die Zeitstempel gar nicht, der Ausloeser sieht **keinen** der beiden Faelle. Dreht die Reihenfolge von F-09 um | **4** |
| **NEU-anker-reset** | Erklaert, warum B-44 nach einmaliger Korrektur wiederkommt — und deckt einen zweiten, schwereren Fall auf: ein dauerhaft scheiternder Neuaufbau wird nie gemeldet | **5** |
| **NEU-messenger-frist** | Der Vorschlag aus B-14 (`OPENROUTER_FRIST_MS` kalibrieren) wirkt nicht — das `min()` waehlt die Konstante gar nicht erst. Arithmetisch belegt, deckt sich mit dem 24.3–25.2-s-Cluster in den Prod-Daten | **6** |
| **NEU-planroll-zeitbudget** | Deckungsgleich mit F-03, aber praeziser (die Route ist erst seit 18.08. da, das `void` von Anfang an) — hier zusammengefuehrt | **3** |
| NEU-caldav-href | Macht die naheliegende Behebung von B-51 unvollstaendig: die gespeicherte `externalId` wird bei jedem Sync erneut abgerufen, ohne dass der Athlet beteiligt ist | 15 |
| NEU-ics-groesse | Groessendeckel greift erst nach vollem Download; CalDAV hat gar keinen | 15 |
| NEU-uhr-nach-trennen | Aktive Falschaussage in der Oberflaeche nach dem Trennen, nicht nur veraltete Zahlen wie B-24 | 31 |
| NEU-zyklus-zaehler | B-29 beschreibt nur die Kontext-Ebene; dieselbe Divergenz ist auf zwei Seiten sichtbar | 33 |
| NEU-sport-level-still | Verschaerft B-04: die zweite Verteidigungslinie kann den Fehler strukturell nicht bemerken | 37 |
| NEU-wechselgrund | Taeglich ein zweiter teurer Aufruf, dessen Prompt Taper und Lager aktiv entgegenarbeitet | 39 |
| NEU-planreview-prep | Erst durch den heutigen Commit 181eaba relevant geworden | 26 |
| NEU-settings-einfrieren | Ursache hinter F-22 — ohne sie kommt der Befund nach jeder Korrektur zurueck | 44 |
| NEU-planmodel-wipe | Jedes Speichern loescht genau die Spur, die der Kommentar daneben ausdruecklich erhalten will | 46 |
| NEU-strukturiert-frist / -antwort | Belegen, dass die in F-07 vorhergesagte Drift bereits eingetreten ist | 41 / 45 |
| NEU-briefing-nur-mit-messenger | Die Oberflaeche ist strenger als der Code dahinter | 49 |
| NEU-demomodus-openrouter | Die einzige Bedingung, unter der B-68 ueberhaupt sichtbar wird | 50 |
| NEU-web-wartezeit | Verschaerfung einer als „Verbesserung" gefuehrten Beobachtung durch neuen Code (60 s → 300 s) | 51 |
| NEU-roll-rueckfall | Die F-20-Mechanik lebt im plan-roll-Pfad weiter — mit vollem Kontext und seit heute 3×/Tag | Block C |
| NEU-testwoche-tot / NEU-admin-zeitzone / NEU-reset-kommentar / NEU-kaskaden-behauptung | Latente Fallen ohne heutige Wirkung | 55–61 |

---

## F) Zwei Korrekturen an der Auftragsbeschreibung

1. **`.github/` hat existiert** und wurde in Commit `fc6592d` entfernt — „weder auf der Platte noch in der Historie" trifft nur die Platte zu. Fuer die Bewertung von B-11 aendert das nichts: der 10-Minuten-Takt ist heute nachweislich extern.
2. **`vercel.json` enthaelt acht Cron-Eintraege**, nicht nur die drei plan-review-Laeufe: `morning-briefing` liegt ebenfalls dreifach (06:00 / 09:00 / 10:00 UTC), dazu `activity-check-daily` (05:30) und `nutrition-check` (18:00). Alle einmal taeglich.

---

## G) Waehrend der Abarbeitung neu gefunden (2026-08-19)

### NEU-ctl-fenster — Vier Aufrufer von computeLoadSeries, vier verschiedene Fenster: der Coach und /analytics zeigen fuer denselben Athleten verschiedene Fitness

**Status:** OFFEN, nicht behoben  ·  **Dringlichkeit:** hoch  ·  **Aufwand:** klein im Code, aber es ist eine Verhaltensaenderung an einer trainingssteuernden Groesse und braucht eine Entscheidung.

**Wie es aufgefallen ist:** beim Verbreitern der Formreihe fuer B-36. Der eigene Regressionstest schlug fehl — und hatte recht.

**Der Mechanismus.** `computeLoadSeries(karte, startIso, endIso, warmupDays = 56)` beginnt die Akkumulation bei `startIso - warmupDays` (trainingLoad.ts:262-263) und filtert erst am Ende die Ausgabe. CTL und ATL starten bei null. Ein anderes Ausgabefenster heisst damit auch ein anderer Startpunkt der Rechnung — und weil CTL eine Zeitkonstante von 42 Tagen hat, ist der Wert davon abhaengig, wie lange vorher angelaufen wurde.

**Die vier Aufrufer:**

| Stelle | Ausgabefenster | Anlauf beginnt | Karte gefuellt ab |
|---|---|---|---|
| lib/coach.ts:1613 | 28 Tage (vorher 8) | heute-63 | alle geladenen Aktivitaeten |
| lib/overload.ts:434 | 8 Tage | heute-63 | alle |
| app/analytics/page.tsx:157 | 90 Tage | heute-146 | heute-120 |
| lib/engines/state.ts:134 | 120 Tage | heute-176 | heute-120 |

**Gemessen an den echten Produktionskonten** (19.08.2026, read-only, mit Duplikat-Zusammenfuehrung wie in coach.ts):

| Konto | Coach (heute-63) | /analytics (heute-146) | Differenz TSB |
|---|---|---|---|
| auktion | -29.0 | -29.0 | 0 |
| erich | **-46.3** | **-36.0** | **10.3** |
| fynn | -30.2 | -27.8 | 2.4 |
| noe | -77.1 | -70.7 | 6.4 |

Bei einem gleichmaessig trainierenden Athleten mit langer Historie (synthetisch) betraegt die Spanne 11 Punkte: CTL 47.2 gegen 58.3.

**Warum das zaehlt:** das Tages-Gate staffelt bei 0 / -20 / -30 (lib/gating.ts, Abschnitt 16.1). Zehn Punkte sind dort eine ganze Stufe. Der Athlet sieht auf /analytics eine andere Form als die, mit der der Coach seine Tagesempfehlung begruendet — dieselbe Klasse wie der "Readiness 7"-Vorfall (zwei Definitionen einer Groesse in einer Reihe).

**Zusaetzlich, und unabhaengig davon:** alle vier Konten haben erst 2-3 Monate Historie. CTL ist damit bei jedem strukturell zu niedrig (bei 60 Tagen rund 76 % des eingeschwungenen Werts) und TSB entsprechend zu negativ. Das erklaert, warum alle vier dauerhaft unter -27 liegen. Ob TSB vor genuegend Historie ueberhaupt angezeigt werden sollte, ist eine eigene Frage.

**Warum nicht sofort behoben:** die naheliegende Vereinheitlichung (laengster Anlauf gewinnt, weil am naechsten am wahren Wert) macht den Coach WENIGER konservativ — weniger negatives TSB heisst weniger Downgrades. Das ist eine Verhaltensaenderung an einer trainingssteuernden Groesse und gehoert entschieden, nicht nebenbei gemacht. Das Argument dafuer: die Schwellen -20/-30 stammen aus dem Referenzdokument, nicht aus unserer Implementierung — ist unsere CTL zu niedrig, feuert das Gate haeufiger als das Dokument vorsieht, und die Korrektur bringt uns naeher an die Vorgabe statt davon weg.

**Zwischenzeitlich abgesichert:** lib/coach.ts uebergibt seit dem Verbreitern der Reihe einen expliziten `warmupDays`-Wert, damit der Anlaufpunkt festgenagelt ist und sich kein Wert als Nebenwirkung aendert. Ein Test haelt das fest (tests/tsbReihe.test.mjs).

---

## Block 5 abgearbeitet (2026-08-20)

Alle 24 Befunde (38-61) sind erledigt. Vorab wurden sie mit sechs parallelen
Agenten gegen den echten Code gegengeprueft — mit dem Auftrag, sie zu
WIDERLEGEN. Ergebnis: 13 bestaetigt, 9 nur teilweise (Substanz stimmt,
Zeilennummern und teils die Zahlen nicht), 1 schon behoben. Bei acht Befunden
lagen die genannten Zeilen daneben, teils um 150 Zeilen, teils auf fremdem
Code — die Fundstellen wurden deshalb vor jedem Eingriff neu gesucht.

**Drei Befunde, die es in der Liste gar nicht gab**, kamen bei der Pruefung
dazu und sind mit erledigt: die Plausibilitaetsgrenzen der Engine-Schwellen
griffen nur beim Speichern statt beim Lesen; ein aus dem Code entfernter
Schluessel ueberlebte in der gespeicherten Zeile jede Aenderung; und die vier
Gedaechtnis-Regler auf /admin wirkten in fuenf von sieben Kontext-Pfaden gar
nicht.

**Vier Korrekturen an der Befundbeschreibung**, belegt statt uebernommen:

- #44 sprach von "vier wirkungslosen Code-Vorgaben, ohne dass es jemand
  sieht". Die Zahl stimmt, der Zusatz nicht: /admin zeigt bei Abweichung
  " · Vorgabe: X". Unsichtbar wird es erst NACH einem Zuruecksetzen — dann
  ist aktuell === standard fuer jedes Feld, der Hinweis verschwindet, und die
  Zeile ist trotzdem vollstaendig eingefroren.
- #54 behauptete "ttl in Sekunden statt 1h". Anthropic akzeptiert bei
  cache_control ausschliesslich "5m" und "1h", nie Sekunden. Die Substanz
  (1h bezahlt fuer einen Eintrag, der nie gelesen wird) ist dagegen mit
  Produktionszahlen belegt.
- #43 warf vor, keiner der vier Anbieter sei getestet. Widerlegt: together
  und cloudflare liefen produktiv mit genau diesem strict-Schema durch.
  Geblieben ist das Restrisiko fuer fireworks und phala.
- #61 nannte 20 users-Referenzen (18 cascade, 2 set null). Es sind 23
  (19 cascade, 4 set null). Der Zustand war korrekt, die Zahl im Kommentar
  nicht — sie ist jetzt durch einen statischen Test ersetzt.

**Zwei Befunde bewusst NICHT so umgesetzt wie vorgeschlagen:**

- #55 schlug vor, `testwoche` entweder zu streichen ODER die Regel
  einzubauen. Gestrichen: den Testbefehl aus Abschnitt 3.2 in die
  Skelett-Auswertung zu holen waere eine fachliche Aenderung an der
  Trainingssteuerung und gehoert entschieden, nicht nebenbei gemacht.
- ZUSATZ-3 bot als billigere Variante an, die Vorgaben in
  lib/engines/memory.ts aus STANDARD_ENGINE_SETTINGS abzuleiten. Nicht
  genommen: dann waeren zwar die Code-Vorgaben konsistent, eine Aenderung auf
  /admin wirkte aber weiterhin nur in zwei von sieben Pfaden — die
  Oberflaeche wuerde weiter etwas versprechen, das sie nicht haelt.

**Zwei Produktions-Eingriffe** (beide read-modify-write mit optimistischer
Sperre, Trockenlauf zuerst): die 23 wirkungslosen Schluessel aus der
engine_settings-Zeile entfernt (identisch zu den Code-Werten, also ohne
Verhaltensaenderung), danach die Zeile geleert. Die vier verbliebenen Werte
waren belegbar keine Entscheidung fuer die heutigen Vorgaben — am 08.08.,
als die Zeile entstand, lauteten die Code-Vorgaben 6/180/450/1; zwei Werte
waren damit identisch, die anderen zwei eine Anhebung um 11 % bzw. 33 % ueber
die DAMALIGE Vorgabe. Commit 45ef583 hob sie am 18.08. auf 10/400/2000 — 200
und 600 standen seitdem weit UNTER dem Gewollten. Umkehrbar mit einem Klick
auf /admin.

**Migration 0069** (verarbeitete_updates) lokal UND produktiv angewendet, im
selben Schritt wie der Push.

Testzahl 696 -> 809.

---

## Bloecke 2 und 3 nachgeprueft (2026-08-20)

Rechtstexte (#13) und E-Mail-Versand (#12) sind auf Wunsch zurueckgestellt.
Alle uebrigen Punkte aus Block 2 und 3 wurden mit sechs Lesern plus je einem
Skeptiker gegen HEAD geprueft.

**Sechs Befunde waren laengst behoben** und brauchten keine Arbeit: #10
(Login-Drossel pro E-Mail und pro IP, atomar in der Datenbank, plus
standardmaessig aktive Einladungsschranke), #11 (GESAMT_BUDGET_USD, an der
einen Stelle durchgesetzt, durch die jede Modellwahl laeuft), #16
(Telegram-Geheimnis wird aus SESSION_SECRET abgeleitet, kann also nicht mehr
fehlen), #17, #18, #23 (anbieterFetch mit Frist fuer alle sechs Anbieter).

**Vier Fixes haben die Skeptiker ABGELEHNT**, und die Begruendungen tragen:

- #22: eine installationsweite Garmin-Sperre waere selbstvergiftend. Ein
  einziges Konto mit dauerhaft abweisender Garmin-Seite wuerde bei jedem
  Ablauf der Sperre erneut ausloesen und Garmin fuer ALLE Konten
  abschalten — und weil die Sperre auch den Ausloeser blockiert, koennte
  sich der Zustand nicht selbst aufloesen. Stattdessen die eine echte
  Luecke geschlossen.
- #25 Teil 2: das Strava-Fenster von 90 auf 14 Tage kuerzen spart nichts
  (Seitengroesse 100, Abbruch bei der ersten nicht vollen Seite — fuer jeden
  unter 100 Einheiten ist das EIN Request) und erzeugt dauerhaften
  Datenverlust nach einem Ausfall von mehr als 14 Tagen. Das 90-Tage-Fenster
  ist die Selbstheilung.
- #21: die naheliegende Deckel-Variante fuer die Zeitreserve ist am
  bestehenden Test belegt schlechter — sie endet bei 62 s im harten
  Vercel-Abbruch. Zu pessimistisch kostet einen Tick, zu optimistisch den
  Rest des Laufs ohne jede Spur.
- #26: der vorgeschlagene Fix feuert im Normalbetrieb nie. Bei vier Konten
  ist gar nichts zu tun vertretbar; die wirksame Variante (billige Ausloeser
  zuerst auswerten) faende die haeufigsten Faelle ohne die beiden grossen
  Abfragen, fasst aber die Reihenfolge der Begruendungstexte an, die auf
  /plan sichtbar sind.

**Der schwerste Fund kam vom Skeptiker, nicht vom Leser**: #14. "Alle Geraete
abmelden" war von genau der Partei aushebelbar, gegen die es gebaut ist —
requireUser prueft nur die Signatur, und neuesCookie gab dem Aufrufer
anschliessend ein frisches Cookie mit der NEUEN Version. Aus "Angreifer raus"
wurde "Angreifer drin, Besitzer raus". Behoben, samt den 16 OAuth-Routen und
den zwei Routen, die Geld kosten.

**Zwei Konfigurations-Empfehlungen, kein Code:**

- #24: beim externen Cron-Dienst E-Mail bei Fehlschlag und
  Job-Deaktivierung einschalten (DEPLOYMENT.md Abschnitt 13). Das ueberlebt
  sogar einen Vercel-Totalausfall. Falls die 24-Stunden-Latenz des Watchdogs
  spaeter stoert: zusaetzliche Routen als reine Re-Exporte, wie es
  morning-briefing-2/-3 bereits machen — dabei duerfen runtime und
  maxDuration NICHT re-exportiert werden, daran ist hier schon einmal ein
  Build gescheitert.
- #10: pruefen, dass COACH_INVITE_REQUIRED in Vercel nicht auf "0" steht.
  Der Zustand ist auf /admin ablesbar.

### Der CTL-Anlauf bleibt als EINZIGE Entscheidung offen

Der groessere Teil des Befunds war kein Trade-off, sondern ein Fehler, und ist
behoben: loadOverloadVerdict zaehlte jede Einheit doppelt (bei erich TSB
-41.5 statt -20.8, ein falscher Ueberlastungs-Alarm).

Was bleibt, ist der Anlauf selbst. Nach dem Duplikat-Fix an den echten Daten
gemessen (20.08.), Coach gegen /analytics:

| Konto | Coach (ab -63) | /analytics (ab -120) | Differenz |
|---|---|---|---|
| erich | -20.8 | -13.0 | 7.8 |
| noe | -44.1 | -37.6 | 6.5 |
| fynn | -8.3 | -6.6 | 1.7 |
| auktion | 3.9 | 21.5 | 17.6 |

Bei allen vier Konten liegt "-120" auf der Dezimale gleich mit der vollen
Historie — sie haben 93 bis 109 Tage Daten, es gibt also keinen Kaltstart
mehr zu beheben. Der Coach verwirft damit nicht die letzten Prozente
Konvergenz, sondern bei erich 46 Tage tatsaechliches Training.

**Keine einzige Gate-Entscheidung aendert sich** — geprueft an beiden harten
Schwellen (-30 im Aufbau, -5 im Taper) fuer alle vier Konten. Was sich
messbar aendert, ist allein der Trainability-Score, um hoechstens 1.2 von
100 Punkten.

Nicht neutral waere es in zwei Faellen, die heute keiner hat: im Taper (dort
wiegt ein TSB-Punkt 1.95 statt 0.15 Score-Punkte) und bei einem Athleten,
dessen wahres TSB zwischen -30 und -30 minus seiner Anlauf-Differenz liegt.
Umgekehrt macht der zu kurze Anlauf die Taper-Steuerung falsch: auktion laege
mit 3.9 scheinbar im Zielkorridor 0…+15 (die EINZIGE absolute TSB-Zahl im
Referenzdokument, §15.1), tatsaechlich ueberschreitet er ihn um 6.5.

Nebenbefund: das 200-Zeilen-Limit im Coach schneidet bei auktion vor dem
Anlauf ab (200 Zeilen reichen nur bis 20.06., also 61 Tage). Wer den Anlauf
verlaengert, muss das Limit mitdenken.

Nicht entschieden, weil lib/coach.ts es ausdruecklich offen gelassen hat:
"Das ist eine Trainingsvorgabe, keine Anzeigefrage — und sie gehoert nicht
als Nebenwirkung einer Fensteraenderung geaendert."

### Der CTL-Anlauf ist entschieden und umgesetzt (2026-08-20)

Auf Wunsch vereinheitlicht: alle vier Stellen rechnen mit der vollen
Historie. Gemessen an den echten Konten, Coach vorher -> nachher: erich
-20.8 -> -13.0, noe -44.1 -> -37.6, fynn -8.3 -> -6.6, auktion 2.4 -> 21.5.

**Die adversarische Gegenpruefung hat die erste Fassung gekippt**, und zwar
zu Recht. Zwei unabhaengige Skeptiker fanden denselben Fehler: lib/coach.ts
laedt selbst keine Aktivitaeten, es bekommt sie als Parameter — und die zehn
Aufrufer standen weiter auf 200 Zeilen. Die Zeilengrenze schneidet VOR dem
Anlauf, "voll" war dort also wirkungslos. Meine eigene Messung hatte das
verdeckt, weil sie mit 500 Zeilen rechnete statt mit dem, was der Coach
tatsaechlich laedt.

Mein Waechter-Test hatte an genau dieser Stelle einen blinden Fleck: er
uebersprang jede Datei ohne getActivities-Treffer, also ausgerechnet
lib/coach.ts (dessen einziges Vorkommen ein Kommentar ist). 868 Tests gruen
bei 19 Punkten Abweichung. Jetzt prueft er die Aufrufer, und daneben steht
ein Rechen-Test, der den Fall unabhaengig von jeder Regex gefangen haette.

**Eine Zusage wurde praezisiert statt wiederholt.** "Keine Gate-Entscheidung
aendert sich" traegt nicht — richtig ist "keine der beiden ABSOLUTSCHWELLEN
(-30, -5) wechselt". Ueber die STEIGUNG beruehrt die Aenderung sehr wohl
weitere Entscheidungspunkte: der kalte Anlauf erzeugte eine Aufwaertsdrift
von rund 0.19 TSB pro Tag, und mit ihr faellt bei auktion die Form-Richtung
von "stabil" auf "steigend". Das ist die richtige Richtung — Abschnitt 5.1
macht den Trend zur Leitgroesse, und die Drift taeuschte ausgerechnet dort
Erholung vor, wo keine lief.

Zwei Robustheitsluecken wurden dabei ueberhaupt erst scharf, weil jetzt ein
DATENWERT den Startpunkt bestimmt: ein kaputter Datumsschluessel konnte die
Reihe komplett loeschen (activities.date ist TEXT), und eine einzelne Zeile
mit einem Provider-Nullzeitstempel machte den Aufruf 150-mal langsamer.
Beides geschlossen.

Bewusst NICHT umgesetzt: der Vorschlag, die NFOR-Rueckrechnung mit einem
eigenen Anker-Deckel zu versehen. Der 365-Tage-Deckel rollt bereits mit dem
Anker mit und stellt die Vergleichbarkeit her, sobald ein Athlet ein Jahr
Historie hat; darunter bleibt eine Spreizung von rund 0.4 Punkten gegen eine
2-Punkte-Schwelle, und sie wirkt konservativ (aeltere Wochen loesen schwerer
aus).
