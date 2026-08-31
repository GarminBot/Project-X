# Auftrag: Login auf Supabase Auth umstellen

Stand der Erhebung: 31.08.2026. Alle Zahlen unten sind am Code bzw. an der
Produktions-Datenbank gemessen, nicht aus CLAUDE.md uebernommen.

---

## 1. Was heute wirklich steht

CLAUDE.md ist an dieser Stelle veraltet — die eigene Loesung ist deutlich
besser als ihr dortiger Ruf. Vorhanden und funktionierend:

| Baustein | Wo | Bewertung |
|---|---|---|
| bcrypt, Kostenfaktor 12 (~250 ms) | `lib/passwort.ts` | zeitgemaess |
| Fehlversuchs-Drossel pro Konto UND pro IP, in der Datenbank | `lib/rateLimit.ts` | gut geloest (atomares Upsert, kein Prozessspeicher) |
| Sitzungs-Widerruf ueber `users.token_version` | `lib/auth.ts` | vorhanden, wirkt |
| Passwort-Reset mit nur gehashtem Token, 1 h gueltig, einmalig | `lib/passwordReset.ts` | sauber |
| Einladungscodes, atomar eingeloest | `lib/invites.ts` | vorhanden |
| Konto loeschen nur mit Passwort + getippter E-Mail | `lib/actions.ts` | vorhanden |
| Gating aller Seiten | `proxy.ts` + 127 `requireExistingUser()`-Aufrufe | doppelt abgesichert |

**Der Punkt "kein Rate-Limit beim Passwort-Raten" aus CLAUDE.md Session 48 ist
also laengst erledigt.** Das gehoert in die Datei korrigiert.

Gemessene Ausgangslage:

- **4 Konten**, davon **1 Admin**, angelegt 31.07.–16.08.2026
- **alle 4 Passwoerter im Format `$2b$`** (bcrypt) — fuer den Import entscheidend
- **`users.id` ist eine UUID** mit `defaultRandom()` — ebenfalls entscheidend
- **19 Fremdschluessel** zeigen auf `users.id`
- **`auth`-Schema existiert bereits, `auth.users` ist leer** — Supabase Auth ist
  bereitgestellt und unbenutzt
- **0 offene Reset-Tokens** — die Umstellung verliert also nichts
- Der Auth-Endpunkt `https://<ref>.supabase.co/auth/v1` antwortet (401 ohne
  Schluessel = Dienst laeuft). Er ist von der Data API unabhaengig; der
  RLS-Riegel aus Session 50 beruehrt ihn nicht.

---

## 2. Was der Umzug tatsaechlich bringt — und was nicht

**Ehrlich zuerst: der Login selbst wird nicht "sicherer gerechnet".** bcrypt(12)
ist genau das, was Supabase intern auch nutzt, und die Drossel ist da. Der
Gewinn liegt woanders — bei den Dingen, die es heute **gar nicht gibt**:

| Luecke heute | Was Supabase Auth loest |
|---|---|
| **Jeder kann sich mit einer fremden E-Mail registrieren.** Es gibt keine Bestaetigung. | E-Mail-Bestaetigung vor der Freischaltung |
| **Passwort vergessen = der Betreiber muss den Link von Hand erzeugen** und ueber Telegram schicken. | Selbstbedienung per Mail |
| **Kein zweiter Faktor**, auch nicht fuer das Admin-Konto, das alle Engines steuert. | MFA/TOTP, pro Konto erzwingbar |
| **Das Cookie gilt 30 Tage.** Faellt es ab, hilft nur ein aktiver Widerruf — den niemand ausloest, weil niemand es merkt. | Access-Token ~1 h + Refresh-Rotation; ein gestohlenes Token ist nach einer Stunde wertlos |
| **Kein Ueberblick, welche Geraete angemeldet sind.** Nur "alle abmelden". | Sitzungen serverseitig, einzeln widerrufbar |
| **Kein Passwort-Qualitaetscheck** ausser "mind. 8 Zeichen". | Zeichenklassen-Regeln, optional Abgleich gegen bekannte Leaks |
| **Kein Google-/Apple-Login.** Jeder Tester braucht ein neues Passwort. | OAuth |

**Was der Umzug kostet:**

- Ein zweiter Dienst im kritischen Pfad. Relativiert sich: die Datenbank liegt
  ohnehin bei Supabase — faellt Supabase aus, laeuft die App sowieso nicht.
- `proxy.ts` bekommt die Token-Erneuerung. Ein Fehler dort sperrt **alle** aus.
  Deshalb steht das Gating in Phase 1 unter besonderer Pruefung.
- Fuer Mailversand braucht es einen eigenen SMTP-Dienst. Supabases eingebauter
  schickt **2 Mails pro Stunde und nur an Team-Mitglieder** — fuer Tester
  unbrauchbar (Quelle: Supabase-Doku "Custom SMTP").

---

## 3. Die Architektur-Entscheidung

### Der Kern: die 127 Aufrufer werden NICHT angefasst

`requireExistingUser()` gibt weiterhin `{ sub, email, name }` zurueck. Nur die
**Herkunft** dieser Angaben aendert sich — statt eigenem JWT jetzt der
verifizierte Supabase-Claim. Gemessen: nur **4 Stellen** erzeugen ueberhaupt
eine Sitzung (`login`, `signup`, `logout`, `actions.ts:1079`), und nur **4
Stellen** lesen `email`/`name` (Layout, `/profil`, `actions.ts`, `repo.ts`).

Die Umstellung beruehrt also eine schmale Schnittstelle, keine 127 Dateien.

### `public.users` bleibt bestehen

Bestehende UUIDs werden nach `auth.users` **uebernommen** — die Admin-API
erlaubt ausdruecklich, die `id` vorzugeben (Supabase-Doku, Auth0-Migration).
Damit bleiben alle 19 Fremdschluessel unangetastet, und keine einzige Zeile in
25 Tabellen muss umgeschrieben werden.

`public.users` bleibt die Anwendungs-Tabelle (`name`, Verknuepfungen). Die
Spalten `password_hash` und `token_version` verlieren ihre Funktion, bleiben
aber bis Phase 5 stehen — das ist der Rueckweg.

### Was NICHT Teil dieses Auftrags ist: RLS mit `authenticated`

Die naheliegende Erweiterung waere, die App als `authenticated`-Rolle mit dem
Nutzer-JWT sprechen zu lassen und alle 25 Tabellen mit RLS-Policies zu
schuetzen. **Empfehlung: getrennt halten, spaeter entscheiden.** Gruende:

- Der Aufwand ist um ein Vielfaches groesser (jede Repo-Funktion, alle
  Cron-Pfade brauchen `service_role`, der Fan-out ebenfalls).
- Der Gewinn ist hier kleiner als anderswo: die App filtert bereits durchgehend
  nach `userId`, und der Datenbankzugang ist seit Session 50 verriegelt
  (`anon`/`authenticated` haben in `public` **keine** Rechte).
- RLS waere eine echte zweite Verteidigungslinie gegen einen vergessenen
  `userId`-Filter — aber das ist ein eigener Auftrag mit eigener Testmatrix.

Beides gleichzeitig zu bauen hiesse, zwei grosse Umbauten zu vermischen. Wenn
danach etwas klemmt, weiss niemand, welcher der beiden schuld ist.

---

## 4. Phasen

Nach jeder Phase: Zusammenfassung und STOPP. Kein Weiterlaufen ohne Freigabe.

### Phase 0 — Vorbereitung, ohne eine Zeile Anwendungscode

Nichts kann kaputtgehen; die App laeuft unveraendert weiter.

1. Supabase-Dashboard: Auth-Einstellungen sichten (Signaturschluessel auf
   asymmetrisch, damit `getClaims()` **lokal** verifiziert und nicht bei jeder
   Anfrage einen Netzaufruf macht), Passwort-Regeln, Rate-Limits.
2. SMTP einrichten (siehe Frage 2 unten).
3. Neue Umgebungsvariablen anlegen — lokal **und** in Vercel:
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`,
   `SUPABASE_SERVICE_ROLE_KEY` (nur serverseitig, nie `NEXT_PUBLIC_`).
4. **Den Importweg an einem Wegwerf-Konto beweisen, bevor ein echtes angefasst
   wird:** Konto mit vorgegebener `id` + `password_hash` (`$2b$`) anlegen,
   danach mit dem urspruenglichen Passwort anmelden. Klappt das nicht, faellt
   Phase 3 anders aus — besser jetzt wissen als beim Cut-over.

**Fertig, wenn:** ein Wegwerf-Konto mit importiertem bcrypt-Hash und
vorgegebener UUID sich nachweislich anmelden kann.

### Phase 1 — Adapterschicht

- `@supabase/supabase-js` + `@supabase/ssr` (Versionen gepinnt, Lockfile mit).
- `lib/supabase/{server,browser,admin}.ts` — der Admin-Client mit
  `service_role` ausschliesslich serverseitig, mit Kommentar warum.
- `lib/auth.ts`: `getCurrentUser()` liest Supabase-Claims. Signatur von
  `requireUser` / `requireExistingUser` / `requireAdmin` / `istAdmin`
  **unveraendert**.
- `proxy.ts`: Token-Erneuerung + Gating. Die 12 oeffentlichen Praefixe bleiben
  exakt wie sie sind (Cron, Webhooks, Apple-Health-Ingest, interne Routen) —
  genau die waren in diesem Projekt schon einmal monatelang still tot, weil der
  Proxy sie umgeleitet hat.
- **Wichtig:** `getClaims()` verwenden, nie `getSession()` im Serverpfad. Die
  Supabase-Doku ist hier ausdruecklich: `getSession()` revalidiert das Token
  nicht.

**Fertig, wenn:** alle 127 Aufrufer unveraendert sind und ein Konto sich mit
einer Supabase-Sitzung durch alle Seiten bewegt.

### Phase 2 — Login, Registrierung, Reset umstellen

- `login` → `signInWithPassword`. **Die eigene Drossel bleibt davor** — sie ist
  feiner (pro Konto UND pro IP) als das, was der Anbieter pauschal macht.
- `signup` → Einladungscode-Pruefung bleibt **vor** dem Anlegen, danach
  `signUp`. `public.users` + `athlete_profiles` legt weiterhin **der Code** an,
  kein Datenbank-Trigger: der Einladungscode und das Profil haengen ohnehin
  dort, und ein Trigger waere eine zweite Wahrheit.
- `logout` → `signOut`.
- Passwort-Reset → `resetPasswordForEmail` + `updateUser`. Der bestehende
  Admin-Weg (Link von Hand) bleibt als Rueckfall, solange kein Mailversand
  steht.
- "Alle Geraete abmelden" → `signOut` mit Bereich "others".

**Fertig, wenn:** Registrierung, Anmeldung, Abmeldung, Reset und
Geraete-Abmeldung mit einem frischen Testkonto durchlaufen.

### Phase 3 — Cut-over der 4 Bestandskonten

- Skript mit Trockenlauf: fuer jedes Konto
  `auth.admin.createUser({ id, email, password_hash, email_confirm: true })`.
- Danach gegenpruefen: 4 Zeilen in `auth.users`, dieselben UUIDs wie in
  `public.users`, keine verwaisten Fremdschluessel.
- **Alle bestehenden Sitzungen fliegen** — jeder meldet sich einmal neu an, mit
  seinem **bisherigen** Passwort. Bei 4 Konten vertretbar.

**Fertig, wenn:** alle 4 Konten sich mit ihrem alten Passwort anmelden koennen
und ihre Daten unveraendert sehen.

### Phase 4 — die neuen Merkmale einschalten

Einzeln, jedes fuer sich abnehmbar. Reihenfolge ist nicht beliebig: was ohne
Mailversand funktioniert, kommt zuerst.

**4a — MFA/TOTP** (braucht keinen Mailversand)
- Einrichtung auf `/profil`: QR-Code, Bestaetigung, Wiederherstellungs-Hinweis
- Optional fuer alle, **fuer das Admin-Konto erzwungen**: `/admin` verlangt
  `aal2`. Wer die Engines steuert, kommt nicht mit einem Passwort allein hinein.
- **Die Aussperr-Falle mitdenken:** wer sein Geraet verliert, kommt ohne
  Rueckweg nicht mehr an sein Konto. Deshalb baue ich vorher einen
  Admin-Notausgang (MFA-Faktor eines Kontos zuruecksetzen) — und fuer das
  Admin-Konto selbst einen dokumentierten SQL-Weg, weil es dort per Definition
  niemanden ueber ihm gibt.

**4b — Passwort-Regeln**
- Zeichenklassen und Mindestlaenge. Der Abgleich gegen bekannte Leaks ist bei
  Supabase moeglicherweise an einen kostenpflichtigen Plan gebunden — ich
  pruefe das nach und melde es, statt es einzuplanen.

**4c — Google-Login**
- Kostenlos, sofort machbar, Rueckruf-Adresse ist die bestehende
  `vercel.app`-Adresse.
- **Die Einladungsschranke muss auch hier greifen.** Ein OAuth-Login legt einen
  Eintrag in `auth.users` an, ohne durch unsere Signup-Route zu laufen — ohne
  Gegenmassnahme koennte sich jeder mit einem Google-Konto registrieren, und
  die Zeilen in `public.users`/`athlete_profiles` fehlten obendrein. Loesung:
  der Rueckruf prueft, ob es das Konto bei uns schon gibt; wenn nicht, fuehrt
  er auf eine Seite "Einladungscode eingeben", und erst danach entstehen die
  beiden Zeilen. Kein Datenbank-Trigger — der wuerde den Code umgehen.

**4d — Apple-Login: bewusst zurueckgestellt, nicht gestrichen**
- Braucht ein Apple-Developer-Konto (kostenpflichtig) samt App ID, Services ID
  und Signaturschluessel.
- Ausschlaggebender Grund fuer das Zurueckstellen ist aber nicht der Preis:
  **Apple verlangt alle 6 Monate einen neu erzeugten Client-Secret**
  (Supabase-Doku). Ein Zugang, der halbjaehrlich still ablaeuft, ist in diesem
  Projekt eine bekannte Fehlerklasse — dieselbe wie die abgelaufenen
  Webhook-Erneuerungen, gegen die schon der Kalender-Abruf bewusst ohne
  Webhooks gebaut wurde. Wenn Apple kommt, dann mit einer Erinnerung und einer
  sichtbaren Anzeige des Ablaufdatums.

**4e — E-Mail-Bestaetigung: gebaut, aber erst mit Domain scharf**
- Siehe Abschnitt 6, Punkt 2. Der Code entsteht in dieser Runde, der Schalter
  bleibt aus.

### Phase 5 — Aufraeumen, fruehestens nach einigen stabilen Tagen

**Richtung beachten (Projektregel):** Spalte ENTFERNEN heisst erst Code
deployen, der sie nicht mehr kennt, dann droppen.

- `users.password_hash`, `users.token_version`, Tabelle
  `password_reset_tokens`
- `bcryptjs`, `jose` aus `package.json`
- `scripts/phase6.mjs` erzeugt Session-Cookies selbst → anpassen
- **`SESSION_SECRET` bleibt gesetzt!** Aus ihm wird das Telegram-Webhook-
  Geheimnis abgeleitet (`lib/telegramWebhook.ts`). Wer es hier mitloescht,
  legt Telegram still lahm — genau die Fehlerklasse, die dieses Projekt schon
  mehrfach getroffen hat.
- Guard-Test: kein Code erzeugt mehr ein eigenes Session-JWT.
- CLAUDE.md korrigieren (der veraltete Rate-Limit-Punkt aus Session 48).

---

## 5. Rueckweg

Bis einschliesslich Phase 4 ist der Rueckweg vollstaendig: `password_hash` und
`token_version` stehen noch, `SESSION_SECRET` ist gesetzt, die alten Routen
sind ein `git revert` entfernt. Erst Phase 5 macht die Umstellung endgueltig —
deshalb steht sie bewusst allein am Ende und mit zeitlichem Abstand.

---

## 6. Entscheidungen (Fynn, 31.08.2026)

**1. Tiefe: nur Login/Sitzung.** RLS ist ausdruecklich als eigener Auftrag
vorgemerkt, nicht verworfen. Wird nach ein paar stabilen Tagen aufgesetzt.

**2. Mailversand: Domain kommt spaeter — deshalb gebaut, aber gestaffelt
scharf.**

Hier kollidieren zwei deiner Antworten, und das muss beim Namen genannt
werden: du willst **E-Mail-Bestaetigung als Pflicht**, hast aber **noch keinen
Mailversand**. Beides gleichzeitig heisst: **niemand kann sich mehr
registrieren** — auch du nicht, weil die Bestaetigungsmail nicht ankommt. Das
waere kein Randfall, sondern der Normalfall.

Aufgeloest wird das so, ohne dass etwas doppelt gebaut wird:

| Was | Wann |
|---|---|
| Der komplette Weg (Bestaetigungsseite, Rueckruf-Route, Vorlagen) | **jetzt**, in dieser Runde |
| Der Schalter "E-Mail bestaetigen" | **aus**, bis SMTP steht |
| Passwort-Reset per Mail | vorbereitet; bis dahin bleibt der heutige Weg ueber `/admin` |
| Supabase-eigener SMTP (2 Mails/h, nur an dich) | fuer die Abnahme in Phase 4e — genug, um den Weg **einmal** echt zu beweisen, zu wenig fuer Tester |

Sobald die Domain da ist: SMTP-Daten im Dashboard eintragen, Schalter an.
**Kein Code, kein Deploy.** Genau deshalb wird jetzt gebaut statt gewartet.

**3. Merkmale:** alle vier gewuenscht. Umsetzung siehe Phase 4 — MFA (Admin
erzwungen, fuer alle optional) und Google sofort, E-Mail-Bestaetigung
gestaffelt, Apple zurueckgestellt (Begruendung dort: der halbjaehrlich
ablaufende Client-Secret, nicht der Preis).

**4. Bestandspasswoerter: mitnehmen.** Alle vier Hashes sind `$2b$`, der
Importweg wird in Phase 0 an einem Wegwerf-Konto bewiesen, bevor ein echtes
angefasst wird.

---

## 6b. Phase 0 — Messergebnisse (31.08.2026)

Alles unten ist **gemessen**, gegen das echte Projekt, mit Wegwerf-Konten
(eigene UUIDs, `@example.com`, danach restlos geloescht — `auth.users` ist
wieder leer). Die Skripte liegen in `web/scripts/phase0-*.mjs`.

### Was bewiesen ist

| Prüfung | Ergebnis |
|---|---|
| Beide Schluessel im **neuen** Format (`sb_publishable_`/`sb_secret_`) | ja |
| Signaturschluessel | **ES256, asymmetrisch** — `getClaims()` verifiziert lokal, kein Netzaufruf pro Anfrage |
| Import mit **vorgegebener UUID** | UUID bleibt erhalten, wird nicht ersetzt |
| Import mit **bcrypt `$2b$`** | Hash unveraendert uebernommen, nicht neu gehasht |
| **`auth.identities`** | wird automatisch mit angelegt (der gefuerchtete Stolperstein existiert nicht) |
| Anmeldung mit dem **urspruenglichen** Passwort | funktioniert |
| Falsches Passwort | abgelehnt (400) — der Hash wird wirklich geprueft |
| Access-Token-Laufzeit | **1 Stunde** (heute: 30 Tage) |
| Loeschen ueber die Admin-API | restlos, keine Reste in users/identities/sessions |

**Damit ist Phase 3 (Cut-over der 4 Konten) belegbar durchfuehrbar** — niemand
braucht ein neues Passwort, und keine der 19 Fremdschluessel-Beziehungen wird
angefasst.

### Drei Einstellungen, die geschaerft gehoeren

Alle drei sind **Dashboard-Einstellungen**, kein Code:

1. **Passwortregel steht im Auslieferungszustand.** Gemessen ueber den echten
   Passwortwechsel-Pfad: `abc123` (6 Zeichen) kommt durch, ebenso `12345678`
   und `passwort`. Erst 5 Zeichen werden abgelehnt (`weak_password`).
   Unsere heutige Registrierung verlangt **8**. Ohne Nachziehen waere die
   Umstellung hier ein **Rueckschritt**. Dass `passwort` durchkommt, zeigt
   ausserdem, dass der Leak-Abgleich nicht aktiv ist.
   → *Authentication → Sign In / Providers → Email*: Mindestlaenge auf 8,
   Zeichenklassen setzen, Leak-Schutz pruefen.

2. **Refresh-Token-Rotation ist nicht scharf.** Ein einmal eingeloestes
   Refresh-Token funktionierte **auch 20 Sekunden spaeter noch** (Status 200),
   und die Sitzung wurde dabei nicht widerrufen. Das ist mehr als das
   uebliche kurze Reuse-Fenster fuer parallele Tabs. Solange das so bleibt,
   liegt der Sicherheitsgewinn allein in der kurzen Access-Token-Laufzeit.
   → *Authentication → Sessions*: „Detect and revoke potentially compromised
   refresh tokens" einschalten, Reuse-Interval pruefen.

3. **E-Mail-Bestaetigung ist AN — und ohne SMTP sperrt sie alle aus.**
   Empirisch bestaetigt: ein unbestaetigtes Konto wird beim Anmelden mit
   `400 email_not_confirmed` abgewiesen; nach nachtraeglicher Bestaetigung
   klappt es sofort. Der Konflikt aus Abschnitt 6 ist damit kein theoretischer.
   → Bleibt so lange **aus**, bis der Mailversand steht (Phase 4e).

### Nebenbefund: das Mail-Kontingent ist noch enger als gedacht

Schon der **erste** Registrierungsversuch lief in
`429 over_email_send_rate_limit`. Die dokumentierten „2 Mails pro Stunde" sind
in der Praxis sofort erschoepft. Für die Abnahme in Phase 4e reicht das gerade,
für Tester nicht.

### Zwei eigene Fehlmessungen, offen benannt

Der Test zur Passwortregel hat **zweimal etwas anderes gemessen, als er
behauptete** — beide Male mit einem Ergebnis, das nach Entwarnung aussah:

- Mit `@example.invalid` lehnte Supabase schon die **Adressform** ab
  (`email_address_invalid`), also lief die Passwortpruefung nie an.
- Mit `@example.com` blockte das **Mail-Kontingent** (`429`), ebenfalls vor der
  Passwortpruefung.

Erst der dritte Anlauf ueber den Passwortwechsel (der keine Mail ausloest) hat
die Frage wirklich beantwortet. Genau die Fehlerklasse, die dieses Projekt
schon mehrfach getroffen hat: nicht „es gibt keine Diagnose", sondern **die
Diagnose misst das Falsche**.

---

## 6c. Adversarische Durchsicht — was den Plan verändert hat (31.08.2026)

Zehn Agenten haben die Supabase-Doku gelesen und drei Skeptiker den Plan
angegriffen. **Alle drei kamen zu "hält nicht stand"** — nicht wegen der
Auth-Umstellung selbst, sondern wegen dessen, was daneben liegt.

### KRITISCH 1 — Es ist kein Auth-Wechsel, es ist ein Credential-Store-Wechsel

Vier Pfade arbeiten heute auf `public.users.password_hash` bzw.
`token_version`. Stellt man nur den Login um, laufen sie auseinander:

| Pfad | Was passiert, wenn er stehenbleibt |
|---|---|
| Passwort ändern | schreibt `public.users`, geprüft wird `auth.users` — **das alte Passwort gilt weiter, das neue nie** |
| Reset einlösen | sperrt genau den nicht aus, um den es geht |
| „Alle Geräte abmelden" | erhöht `token_version`, die Supabase-Sitzungen bleiben — **ein Knopf, der bestätigt und nichts tut** |
| Konto löschen | verlangt das Passwort aus `public.users` — nach einem Wechsel ein anderes als das Login-Passwort |

**Konsequenz für Phase 2: diese vier gehören in denselben Schritt wie der
Login. Nicht danach.** Meine ursprüngliche Formulierung („der bestehende
Admin-Reset-Weg bleibt als Rückfall") war genau die Formulierung, die diesen
Fehler durchgehen lässt.

### KRITISCH 2 — Die Fehlversuchs-Drossel hat kein Gegenstück

In Supabases Rate-Limit-Tabellen gibt es **keine Zeile für Anmeldeversuche**.
Heute: 5 pro 15 Minuten und Konto. Danach ohne eigene Drossel: **keine Decke
pro Konto.** Dazu kommt, dass auf Vercel alle Athleten dieselbe Egress-IP
teilen — ein IP-Limit träfe alle gemeinsam.

**Konsequenz: `LOGIN_REGEL` bleibt vor dem Supabase-Aufruf stehen.** Das stand
schon im Plan, ist aber jetzt keine Kür mehr, sondern die einzige Decke.

### KRITISCH 3 — Die Kontolöschung hinterlässt zwingend eine Leiche

`deleteUserCompletely` löscht nur `public.users`. Die `auth.users`-Zeile bliebe
stehen: **die Person könnte sich weiterhin anmelden.** Umgekehrt (Löschen über
die Admin-API) blieben Gesundheitsdaten, Chatverläufe und verschlüsselte
Geräte-Tokens eines gelöschten Kontos liegen.

Verschärfend, im Repo nachgezählt: **40 Aufrufstellen nutzen `requireUser()`,
nur 30 `requireExistingUser()`** — und `getClaims()` prüft ausschliesslich das
Token, nie ob das Konto noch existiert.

### HOCH 4 — Der geheime Schlüssel ist ein zweiter Vollzugang

Er öffnet nicht nur die Daten (wie `DATABASE_URL`), sondern die **Auth-Admin-
API**: Konten anlegen, löschen, fremde Passwörter setzen — eine lautlose
Übernahme jedes Kontos, ohne die Datenbank zu berühren. Die RLS-Riegel-
Migration hat `service_role` ausdrücklich ausgenommen, mit der Begründung „sein
Schlüssel ist geheim". Diese Begründung war korrekt, **solange es keinen gab**.

Dazu: vor dieser Umstellung gab es im ganzen Projekt **kein einziges
`NEXT_PUBLIC_`**. Die Fehlerklasse „geheimer Wert landet im Browser-Bundle" ist
neu. → In Phase 1 bewacht (`tests/supabaseAuth.test.mjs`).

### HOCH 5 — Die Cookie-Voreinstellung wäre ein Rückschritt

Am Quellcode nachgelesen: `DEFAULT_COOKIE_OPTIONS` ist **`httpOnly: false`** und
**`maxAge: 400 Tage`**. Heute steht `httpOnly: true` und 30 Tage. Ohne
Überschreibung könnte jede XSS-Lücke die Sitzung auslesen — und Supabase-
Refresh-Tokens laufen laut Doku **nie** ab (die Begrenzung ist Pro-Plan).

**Entscheidung, getroffen und in `lib/supabase/cookies.ts` begründet:
`httpOnly: true`, 30 Tage.** Der Preis ist, dass kein Browser-Client die
Sitzung lesen kann — für diese serverseitig gerenderte App vertretbar; MFA und
OAuth laufen dann über Server Actions.

### MITTEL 6-8

- **`user_metadata` ist vom Athleten selbst beschreibbar** und taugt nie als
  Grundlage einer Berechtigung. Erlaubt ist genau eine Verwendung: der
  Anzeigename im Menü. → bewacht.
- **„Allow new users to sign up" muss AUS**, und zwar **bevor** der
  Publishable Key erstmals im Browser landet — sonst ist `POST /auth/v1/signup`
  öffentlich erreichbar und die Einladungsschranke liegt nicht mehr davor.
  *Ungeprüft: ob der Schalter auch `admin.createUser` blockiert. Gehört
  getestet, bevor Phase 2 darauf baut.*
- **Passwortwechsel ohne altes Passwort**: Supabase erlaubt ihn innerhalb von
  24 h nach dem Login. Heute verlangen wir immer das alte. Schwächer — gehört
  in Phase 2 mit einer eigenen Prüfung abgefangen.

### Was NICHT verfügbar ist (Free-Plan, belegt)

- **Leaked Password Protection** — „available on the Pro Plan and above"
- **Session-Timebox / Inaktivitäts-Timeout** — Pro-Plan
- **Phone-MFA** — kostenpflichtiges Add-on. TOTP dagegen ist verfügbar.

---

## 6d. Phase 1 — abgeschlossen (31.08.2026)

**Gebaut:** `lib/supabase/{cookies,server,admin}.ts`, `lib/auth.ts` und
`proxy.ts` umgestellt, `tests/supabaseAuth.test.mjs` (24 Wächter),
`@supabase/ssr@0.12.5` + `@supabase/supabase-js@2.112.4` **gepinnt**.

**Der tragende Entwurfsentscheid: Parallelbetrieb statt hartem Schnitt.**
`getCurrentUser()` liest zuerst die Supabase-Sitzung, dann das alte Cookie als
Rückfall; der Proxy akzeptiert beide. Damit ändert Phase 1 für niemanden
etwas — und der Rückweg ist ein `git revert`, kein Datenbank-Eingriff.

**Bewiesen gegen den laufenden Server** (`scripts/phase1-beweis.mjs`):

| Fall | Ergebnis |
|---|---|
| Ohne Cookie | Umleitung auf `/login` — das Gating hält |
| **Mit dem ALTEN Cookie** | Seite kommt (200) — **niemand fliegt hinaus** |
| Mit einer Supabase-Sitzung | Seite kommt (200), Name aus `user_metadata` im Menü |
| Verfälschtes Token | abgewiesen — die Signatur wird wirklich geprüft |
| `/login`, `/api/cron/…`, `/api/internal/…` | unverändert erreichbar |

Dazu: 2195 Tests grün, Typecheck und Build sauber, `auth.users` wieder leer.

**Dritte Fehlmessung dieser Session, offen benannt:** der Beweis meldete
zunächst fünf Fehlschläge. Vier davon waren **falsche Erwartungen meinerseits**
— `/plan` leitete auf `/coach` um (das Kennenlern-Gate, das Testkonto hatte
`coach_intro_completed = false`), und `/api/internal/proactive` antwortete 405
statt 401, weil es nur POST annimmt. Beide „Fehlschläge" bewiesen in Wahrheit
das Gegenteil: die Anmeldung hatte funktioniert, sonst wäre die Umleitung nach
`/login` gegangen.

---

## 6e. Phase 2 — abgeschlossen (31.08.2026)

### Der Entwurfsentscheid, der Phase 3 überflüssig macht

Statt eines Stichtags-Cut-overs wandert **jeder Athlet bei seiner nächsten
Anmeldung von selbst hinüber** (`meldeAnMitUebernahme`): mit seiner
bestehenden UUID und seinem bestehenden bcrypt-Hash. Er merkt nichts, braucht
kein neues Passwort, und es gibt keinen Zeitpunkt, an dem etwas für **alle**
schiefgehen kann. Fällt die Übernahme für einen aus, bleibt genau der auf dem
alten Weg und kommt trotzdem hinein.

Damit schrumpft Phase 3 von „Cut-over aller Konten" auf „nachsehen, wer sich
lange nicht angemeldet hat".

### Alle Zugangs-Pfade laufen jetzt über eine Stelle

`lib/supabase/konto.ts` hält beide Seiten synchron — Anmelden, Registrieren,
Abmelden, Passwortwechsel, Reset, Geräte abmelden, Konto löschen.
`public.users.password_hash` wird **weiterhin mitgeschrieben**, nicht aus
Bequemlichkeit, sondern als Rückweg: solange dort ein gültiger Hash steht, ist
ein `git revert` folgenlos.

### Der Widerruf ohne Pro-Plan — gemessen, nicht gehofft

Du hast bestätigt, dass die Refresh-Token-Rotation Pro verlangt. Deshalb
gemessen, was **ohne** sie widerruft (`scripts/phase2-widerruf.mjs`):

| Vorgang | Wirkung auf andere Geräte |
|---|---|
| Passwortwechsel über die eigene Sitzung | **abgemeldet** |
| Passwortwechsel über die Admin-API (Reset) | **abgemeldet** |
| `logout?scope=others` | andere weg, eigenes bleibt |
| `auth.sessions` per Datenbank leeren | alles weg (Notnagel) |

**Damit ist `users.token_version` vollständig ersetzt.** Was bleibt: findet
*nie* ein Passwortwechsel statt, ist ein abgeflossenes Refresh-Token
unbegrenzt gültig — das alte JWT lief nach 30 Tagen von selbst ab. Das Cookie
trägt weiterhin 30 Tage, was den Normalfall (verlorenes Gerät, fremder
Browser) abdeckt, aber keinen Angreifer, der den Wert kopiert hat. Ehrlich
benannt statt weggerechnet.

### Bewiesen gegen den laufenden Server (`scripts/phase2-beweis.mjs`)

| Prüfung | Ergebnis |
|---|---|
| Registrierung | Konto in beiden, **dieselbe UUID**, Athletenprofil angelegt |
| Bestandskonto meldet sich an | wandert von selbst hinüber, UUID unverändert, Seite lädt |
| Passwortwechsel | neues Passwort gilt, **altes nicht mehr**, `public.users` mitgeschrieben, anderes Gerät abgemeldet |
| Geräte abmelden | Widerrufs-Zähler steigt, alter Weg bleibt gedeckt |
| Konto löschen | **beide Seiten leer**, Anmeldung nicht mehr möglich |
| Aufräumen | keine Reste auf beiden Seiten |

Dazu 2232 Tests grün (31 Wächter), Typecheck und Build sauber.
Die temporäre Prüf-Route wurde restlos entfernt.

### Ein Randfall, den erst das Durchsehen fand

`wechsleEigenesPasswort` ruft `updateUser` — das braucht eine **Supabase**-
Sitzung. Ein Athlet, der noch auf dem alten Cookie unterwegs ist, hat keine:
sein Passwortwechsel wäre mit einem irreführenden „bitte später erneut
versuchen" gescheitert. Genau die Athleten, die noch nicht migriert sind.
Behoben durch einen Ausweich auf den Admin-Weg, der ohne Sitzung funktioniert.

### Vier Fehlmessungen in dieser Phase, offen benannt

Der Beweis meldete nacheinander: fehlenden Einladungscode (im Dev-Server, der
eine eigene Umgebung liest), einen SSL-Fehler (`process.env` war im Skript
nicht gesetzt, also verband sich Drizzle woandershin), ein „Seite lädt nicht"
(mein Cookie-Filter warf das gechunkte Supabase-Cookie weg) und ein
gescheiterter Passwortwechsel (die Prüf-Route bekam die Sitzungs-Cookies nicht
mit). **Keiner davon war ein Fehler im Anwendungscode.** Dieselbe Klasse wie in
Phase 0 — die Diagnose misst das Falsche.

---

## 6f. Phase 4a — zweiter Faktor (31.08.2026)

**TOTP ist bei Supabase kostenlos und in jedem Projekt vorhanden** (belegt:
„free to use and is enabled on all Supabase projects by default"). Phone-MFA
wäre ein 75-$-Add-on und ist bewusst nicht vorgesehen.

### Es gibt keine Wiederherstellungs-Codes — und das bestimmt den Entwurf

Supabase liefert bewusst keine: *„Recovery codes are not supported but users
can enroll multiple factors."* Der vorgesehene Ersatz ist ein **zweiter Faktor
auf einem anderen Gerät**. Daraus folgen zwei Auswege, beide gebaut:

1. **`entferneFaktorAlsAdmin`** — der Betreiber kann den Faktor eines
   ausgesperrten Athleten löschen. Läuft über den geheimen Schlüssel, den nur
   er hat; ein ausgesperrter Athlet ist damit nie ein Deadlock.
2. **Für den Betreiber selbst**: derselbe Aufruf per Skript. In der Oberfläche
   ginge es nicht — dort wäre er ja gerade ausgesperrt.

Die Karte auf `/profil` weist ausserdem darauf hin, sobald nur *ein* Faktor
eingerichtet ist.

### Zwei Entwurfsentscheide

**Das Gate ist die billige Prüfung.** `mfaLage()` ruft zusätzlich
`listFactors()`, und das geht ans Netz. Auf jedem Seitenaufruf wäre das eine
Steuer, die niemand als Fehler erkennt — deshalb prüft `fehltDerCode()` nur
die Stufe, die laut Doku „microseconds" kostet und aus der Sitzung kommt.

**Eine fehlende Stufe führt zur Umleitung, nicht zu einem Fehlercode.** Die
Supabase-Doku warnt ausdrücklich davor: eine niedrigere Stufe hat meist
harmlose Gründe (Tab beim MFA-Schritt geschlossen, Tab lange offen gelassen,
Gerät verloren und ratlos).

### Bewiesen mit einem selbst gerechneten TOTP-Code

`scripts/phase4-mfa.mjs` rechnet TOTP nach RFC 6238 selbst (rund 20 Zeilen mit
`node:crypto`). Ohne das liesse sich der Ablauf nur bis zum QR-Code testen und
nicht bis zu der Frage, auf die es ankommt:

| Prüfung | Ergebnis |
|---|---|
| Einrichtung mit selbst gerechnetem Code | bestätigt, Stufe steigt auf `aal2` |
| Anmeldung danach mit Passwort allein | nur `aal1` — der zweite Schritt fehlt |
| Die App mit dieser halben Sitzung | **leitet zur Code-Eingabe**, zeigt keine Seite |
| Falscher Code | abgelehnt (422) |
| Richtiger Code | hebt auf `aal2`, die Seite kommt |
| Notausgang des Betreibers | Faktor weg, Athlet kommt wieder mit dem Passwort hinein |

Dazu am laufenden Server: `/admin` ohne Faktor → **307 auf
`/profil?mfa=pflicht`** (kein 404, keine Sackgasse), `/plan` weiterhin 200.
2269 Tests grün (39 Wächter), Typecheck sauber.

### Zwei Funde, die ohne den Typcheck durchgegangen wären

- **`listFactors().totp` führt nur BESTÄTIGTE Faktoren** (`Factor<K,
  'verified'>[]` im SDK-Typ). Unbestätigte stehen ausschliesslich in `.all` —
  mein Aufräum-Code hätte einen abgebrochenen Einrichtungsversuch nie
  gefunden, und der nächste Anlauf wäre an „friendly name already exists"
  gescheitert.
- Ein 404 auf **alle** API-Routen entpuppte sich als der in eurer CLAUDE.md
  dokumentierte `.next`-Cache-Fehler, ausgelöst durch die neu angelegte Route.
  Nach `rm -rf .next` sofort in Ordnung.

### Noch offen in Phase 4

- **4c Google-Login** — braucht einen OAuth-Client in der Google Cloud Console
  (deine Vorleistung, ~10 Minuten). Die Einladungsschranke muss dabei auch für
  OAuth greifen, sonst käme jeder mit einem Google-Konto vorbei.
- **4e E-Mail-Bestätigung** — bleibt aus, bis der Mailversand steht.
- **4b Passwortregeln** — von dir gesetzt (Mindestlänge 8). Der Leak-Abgleich
  ist Pro-Plan und damit nicht verfügbar.

---

## 6g. Phase 4c — Google-Login (31.08.2026)

### Das eigentliche Problem war nicht der Login, sondern die Schranke

Bei der Anmeldung mit Passwort steht der Einladungscode vor dem Anlegen, in
unserer eigenen Route. **Bei OAuth legt Supabase den `auth.users`-Eintrag an,
sobald Google zurückmeldet — an unserem Code vorbei.** Ohne Gegenmassnahme
könnte sich jeder mit einem Google-Konto registrieren, und die
Einladungscodes wären wertlos.

Gelöst über eine Weiche im Rückruf: die **Sitzung** entsteht dort, das **Konto**
erst danach und nur gegen einen gültigen Code. Bis dahin ist die Sitzung
wertlos — es gibt keine Zeile in `public.users`, also lässt `requireExistingUser`
niemanden durch.

### Was mit abgebrochenen Versuchen passiert

Wer sich per Google anmeldet und keinen Code hat, hinterlässt einen Eintrag in
`auth.users` ohne Gegenstück. **Bewusst kein Fehler:** er kann nichts, und beim
nächsten Anlauf mit Code wird derselbe Eintrag weiterverwendet. Sofort zu
löschen wäre die schlechtere Wahl — der zweite Anlauf begänne mit einer neuen
UUID.

### Bewiesen, ohne echten Google-Zugang

Der Google-Flow selbst lässt sich hier nicht durchspielen. Aber der **Zustand
danach** ist identisch, egal ob die Sitzung von Google oder aus einem
Admin-Aufruf stammt: gültige Supabase-Sitzung, keine Zeile in `public.users`.
Genau den stellt `scripts/phase4-oauth.mjs` her:

| Prüfung | Ergebnis |
|---|---|
| Mit Sitzung, ohne Konto auf eine normale Seite | abgewiesen, **zur Schranke geführt** (nicht abgemeldet) |
| `/willkommen` | zeigt die Code-Abfrage, nennt die angemeldete Adresse |
| Ohne gültigen Code | **kein Konto entsteht** |
| Erfundener Code / gültiger Code / derselbe zweimal | abgelehnt / angenommen / verbraucht |
| `/api/auth/google` ohne eingerichteten Anbieter | sauberer Hinweis statt Fehlerseite |

**Eine Verbesserung, die erst der verschärfte Test brachte:** anfangs wurde ein
OAuth-Neuling, der auf einen anderen Link klickte, *abgemeldet* — er hätte den
ganzen Weg über Google erneut gehen müssen. Jetzt führt der Weg zur Schranke.

### Zwei Randfälle im Entwurf

- Das OAuth-Konto bekommt `passwordHash: "oauth:google"` — bewusst **kein
  gültiger bcrypt-Hash**, damit es auf dem alten Weg gegen nichts passt.
- `/willkommen` ruft **nicht** `requireExistingUser` — das wäre dort eine
  Endlosschleife, weil es ja noch kein Konto gibt.

### Was du tun musst, damit der Knopf erscheint

1. **Google Cloud Console** → OAuth-Client (Web) anlegen, kostenlos.
   Autorisierte Weiterleitungs-URI: `https://<projekt-ref>.supabase.co/auth/v1/callback`
2. **Supabase-Dashboard** → Authentication → Providers → Google: Client-ID und
   Secret eintragen, aktivieren.
3. **Vercel** → `NEXT_PUBLIC_GOOGLE_LOGIN=1` setzen.

Ohne Schritt 3 bleibt der Knopf unsichtbar, und ein direkter Aufruf von
`/api/auth/google` führt zu einem Hinweis statt in eine Sackgasse.

---

## 6h. Phase 5 — der alte Weg ist weg (31.08.2026)

**Ausgangslage, gemessen statt angenommen:** alle vier Produktionskonten waren
bereits übertragen (`scripts/cutover.mjs`) — Hashes byte-identisch, Identitäten
vorhanden, kein Konto ohne Gegenstück in `auth.users`. Erst danach durfte der
alte Weg fallen; andersherum hätte der Drop drei Menschen ausgesperrt.

**Entfernt:** das selbst signierte Sitzungs-JWT samt Cookie, der Übernahme-Weg
beim Login (`meldeAnMitUebernahme`), der Widerrufs-Zähler `token_version`, die
bcrypt-Prüfung, `lib/passwort.ts`, sowie `bcryptjs`, `jose` und
`@types/bcryptjs` aus `package.json`. Der Proxy kennt nur noch die
Supabase-Sitzung, `lib/auth.ts` nur noch `getClaims()`.

**Ausdrücklich NICHT entfernt: `SESSION_SECRET`.** Aus ihr wird das
Telegram-Webhook-Geheimnis abgeleitet (`lib/telegramWebhook.ts`). Wer sie mit
dem alten Anmeldeweg zusammen aufräumt, legt Telegram still lahm — und das
fällt erst auf, wenn tagelang keine Nachricht mehr ankommt. Ein Wächter hält
das fest.

### Zwei echte Funde, die erst beim Aufräumen sichtbar wurden

**1. Der Drop hätte die Seite abgeschossen — dieselbe Klasse wie Session 3 und 18.**
Die nach-deploy-SQL stand bereit, aber `db/schema.ts` führte `password_hash`
und `token_version` weiterhin. `db.select()` ohne Spaltenliste selektiert JEDE
Schema-Spalte, und `getAthleteProfile` läuft auf praktisch jeder Seite — der
Drop hätte also jede authentifizierte Ansicht mit einem `42703` beendet.
Aufgefallen ist es nicht beim Lesen, sondern weil ein Test einen Nutzer ohne
`passwordHash` anlegen wollte und an `NOT NULL` scheiterte.

Daraus folgt die Drei-Schritt-Kette, die CLAUDE.md für genau diesen Fall
vorschreibt (NOT NULL ohne Default):

1. `db/migrations/0081_passwort_hash_nullable.sql` — `DROP NOT NULL`.
   Gefahrlos und sofort anwendbar, weil der noch laufende Code die Spalte
   ohnehin füllt. **Lokal UND produktiv angewendet (82/82), vor dem Push.**
2. Dieser Commit: die Spalten fallen aus dem Schema, die Platzhalter
   (`"supabase"`, `"oauth:google"`) aus den beiden INSERT-Pfaden.
3. Nach bewiesenem Deploy: `db/nach-deploy/zugangsdaten-bei-supabase.sql`.

**2. Ein `catch` verschluckte den Prerender-Bailout — der Build brach ab.**
`getCurrentUser` fängt jeden Fehler und meldet "keine Sitzung". Das ist für ein
abgelaufenes Token richtig, für den framework-eigenen Bailout von `cookies()`
aber falsch: die Seite gilt dann als statisch, `requireUser` wirft "Nicht
angemeldet.", und `next build` bricht bei `/admin` ab. Die Next-Doku nennt
`unstable_rethrow` ausdrücklich für diesen Fall ("at the top of the catch
block") und listet `cookies()` neben `redirect()` und `notFound()`. Behoben in
`lib/auth.ts` und beiden MFA-Funktionen; `/admin` rendert jetzt korrekt als
dynamisch (ƒ).

Beides ist als Wächter festgehalten, beide mit **bewiesener Gegenprobe**: den
Fix kurz zurückgedreht, der Test wurde rot, danach wieder grün.

### Die Wächter halten jetzt den neuen Zustand fest

Acht Prüfungen bewachten die Parallel-Phase (`user.quelle`, `hasValidSession`,
`meldeAnMitUebernahme`, `token_version`). Sie einfach zu löschen hätte die
Regeln mitgenommen, die dahinter standen — deshalb sind sie umgeschrieben:

- **niemand signiert mehr eigene Sitzungs-Token** (`SignJWT`/`jwtVerify` in
  keiner Quelldatei)
- **der Proxy kennt nur noch die Supabase-Sitzung** (kein Rückfall auf das
  alte Cookie)
- **das Schema führt die Zugangsdaten nicht mehr** — der Wächter, der Fund 1
  künftig abfängt
- **kein Code schreibt Zugangsdaten in unsere Tabelle**
- **`bcryptjs`/`jose` sind nicht mehr eingebunden**
- **`SESSION_SECRET` bleibt** (Telegram)
- **der Drop wartet ausserhalb von `db/migrations/`** — eine Migrationsdatei
  liefe beim nächsten `db:migrate` von selbst, auch als Nebenwirkung einer ganz
  anderen Änderung
- **kein `catch` verschluckt die Bailout-Ausnahme** — der Wächter zu Fund 2

`tests/sitzungWiderruf.test.mjs` bleibt bestehen, weil die Hälfte seiner
Aussagen weiter gilt (`requireExistingUser` statt `requireUser` in der
Kontoverwaltung und auf allen OAuth-Routen, 401 statt Umleitung auf den beiden
Geld-Routen). Der `token_version`-Teil ist ersetzt durch: der Widerruf läuft
über `signOut({ scope: "others" })` und die Admin-API, und es gibt keinen
zweiten, eigenen Mechanismus daneben.

**Nachweis:** 2367 Prüfungen grün, Typecheck sauber, Lint 0 Fehler (39
vorbestehende Warnungen), Build erfolgreich mit `/admin` als dynamischer Route.

### Was jetzt noch offen ist

- **Nach dem Deploy** (Live-Stand auf `/admin` gegen den Commit prüfen, nicht
  abwarten): `db/nach-deploy/zugangsdaten-bei-supabase.sql` ausführen.
- **E-Mail-Bestätigung**: gebaut, aber ausgeschaltet — sie braucht den
  Mailversand über die eigene Domain.
- **Apple-Login**: zurückgestellt.

---

## 7. Was du selbst tun musst

Nichts davon kann ich von hier aus erledigen:

- **Vor Phase 0:** die drei Schluessel aus dem Supabase-Dashboard
  (Project Settings → API) — Projekt-URL, Publishable Key, Service-Role-Key.
  Der Service-Role-Key gehoert **nur** nach Vercel und in `.env.local`, nie in
  eine `NEXT_PUBLIC_`-Variable.
- **Vor Phase 4c:** ein Google-OAuth-Client (kostenlos, ~10 Minuten in der
  Google Cloud Console).
- **Sobald die Domain steht:** SMTP-Zugangsdaten im Supabase-Dashboard.
- **Nach Phase 3:** dich und die drei anderen einmal neu anmelden — mit dem
  bisherigen Passwort.
