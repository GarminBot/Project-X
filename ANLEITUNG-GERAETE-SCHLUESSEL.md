# Anleitung: Schlüssel und Einstellungen vor dem Chlauslauf (5.12.2026)

Stand 31.10.2026. Was nur du tun kannst — der Code dafür ist gebaut und getestet.
Jeder Schritt: **Warum**, **wo klicken**, **welcher Wert**, **wie wir prüfen**.
Nach jedem Schritt kannst du mir „prüf mal“ schreiben, dann messe ich nach.

Was „fertig“ heisst, gilt weiter wie in `web/lib/geraeteStand.ts`: ein Gerät steht
erst auf **verfügbar**, wenn ein echtes Konto damit Daten geliefert hat. Bis dahin
steht es überall auf **bald** — auch die neue Android-Brücke.

---

## Reihenfolge auf einen Blick

| # | Was | Warum | Dauer |
|---|---|---|---|
| A1 | Strava: Review beantragen (oder bewusst verzichten) | Ohne Review nimmt Strava nur noch ~4 neue Athleten | 20 Min + Wartezeit ohne Frist |
| A2 | Resend: Tarif prüfen, auf Pro | Gratis = 100 Mails am Tag, die 101. Registrierung scheitert | 5 Min |
| A3 | Supabase: Bestätigungslinks nicht drosseln | Nach dem Lauf bestätigen viele gleichzeitig ihre Adresse | 5 Min |
| A4 | Kostengrenze und OpenRouter | 100 $/Monat stoppt bei ~60 neuen Konten alles für alle | 10 Min |
| A5 | iPhone-App: neuer TestFlight-Build vor Weihnachten | Der jetzige läuft um den 30.12. ab | 15 Min + Apple-Prüfung |
| A6 | TestFlight-Texte | Fremde sehen drei verschiedene App-Namen | 5 Min |
| A7 | Google-Anmeldung einmal mit fremdem Konto durchspielen | Lief in Produktion noch nie bis zum Ende | 10 Min |
| B1–B6 | Android-Brücke in Betrieb nehmen | Samsung, Zepp, Xiaomi, Pixel Watch | 1 h + Google-Prüfung |
| C1 | WHOOP-Schlüssel (optional) | WHOOP direkt statt über Apple Health/Health Connect | 15 Min |

**Nicht nötig** (bewusst): Oura-Schlüssel (Vertrag verbietet KI, siehe C2), Polar,
Intervals.icu, Google Health (gesetzt), COROS über MCP (braucht keinen Schlüssel).

---

## A. Vor dem Chlauslauf — sonst bricht etwas

### A1 Strava: mehr Plätze

**Warum:** Stravas Standardstufe nimmt ohne Review **10 Athleten** für die ganze App
(API-Policy 3.3, seit 01.06.2026). Verbunden sind 6 (31.10.). Der 11. bekam bisher
„bitte später nochmal versuchen“ — seit heute sagt die App ehrlich „Strava ist gerade
voll, verbinde deine Uhr direkt“, und der Knopf verschwindet, sobald unsere Zählung
0 freie Plätze sieht. Mehr Plätze gibt es nur über Stravas Review.

**Die Abwägung, die nur du treffen kannst:** Strava-Policy 5.3 verbietet, Strava-Daten
in eine KI-Anwendung zu geben, ausdrücklich auch „ingestion into a context window“.
Genau das tut der Coach (am 17.09. bewusst als Risiko getragen). Der Review legt das
offen; Ablehnung oder Entzug des Zugangs sind realistisch. Ohne Review bleibt es bei 10.

**Wo:**
1. [strava.com/settings/api](https://www.strava.com/settings/api) → dort steht **Athlete Capacity** (wie viele Athleten die App haben darf) und wie viele schon verbunden sind. Strava zählt auch Konten, die bei uns nie sauber getrennt wurden — deshalb kann dort mehr stehen als unsere 6.
2. Steht bei der Kapazität **10**: nichts zu tun. Steht eine andere Zahl (z. B. nach einem Review): in Vercel `STRAVA_KAPAZITAET` auf genau diese Zahl setzen (Settings → Environment Variables, Production, wie in A4) und neu deployen. Daran rechnet `/verbindungen` aus, ob der Knopf noch erscheint.
3. Review: auf derselben Seite der Link zum Developer Program / „request a capacity increase“. Verlangt: Screenshots, wo Strava-Daten erscheinen, und der „Connect with Strava“-Knopf (liegt auf `/verbindungen`). Strava sagt **keine Frist** zu.

**Was nicht anfassen:** die Callback-Domain und den Client-Secret.
**Prüfen:** „prüf mal Strava“ — ich zähle die Verbindungen in der Produktion (nur lesend).

#### A1.1 Abgelehnt am 10.12.2026 — was seither behoben ist und was nicht

Strava hat den Antrag ohne Begründung abgelehnt und nennt vier häufige Gründe: keine
Ergänzung für Strava-Nutzer, ineffiziente API-Nutzung, Sicherheit/Datenschutz, Verstoss
gegen Agreement oder Policy. Am Wortlaut der Policy (Fassung 01.06.2026) nachgeprüft:

**Behoben im Code (10.12.2026):**
- Wer Sniixx bei Strava den Zugriff entzieht, verliert jetzt auch bei uns alle Strava-Daten,
  und Sniixx bestätigt es ihm schriftlich (Policy 2.5, 7.4). Vorher blieben die Einheiten stehen.
- Bei Strava gelöschte Aktivitäten verschwinden bei uns sofort, spätestens nach 48 Stunden (6.3).
  Vorher blieben sie für immer.
- Strava wird nur noch über den Webhook und höchstens alle sechs Stunden abgefragt, statt alle
  zehn Minuten je Athlet. Das ist der Punkt „API usage is not optimized“.
- Vor dem „Connect with Strava“-Knopf steht jetzt, welche Daten kommen, wie man widerruft und
  löscht und dass das Löschen bestätigt wird (2.1, 7.2). Die Datenschutzerklärung hat einen
  Abschnitt „Daten von Strava“ (7.3).
- Ein gefälschtes Webhook-Ereignis kann nichts mehr löschen. Strava signiert seine Ereignisse
  nicht; vorher genügte die Athleten-ID, um eine Strava-Verbindung zu entfernen.

**Nicht behoben, weil der Coach Strava weiter sieht (dein Entscheid „Behalten“, 10.12.2026):**
- **5.3:** keine Strava-Daten in einer KI-Anwendung, auch keine daraus abgeleiteten Werte,
  ausdrücklich auch nicht im Kontextfenster eines Modells.
- **5.10:** keine Weitergabe an KI-Anbieter (bei uns OpenRouter und die Rechenanbieter
  dahinter), auch nicht mit Zustimmung des Athleten.
- **6.2 / 5.7:** Strava-Daten höchstens sieben Tage zwischenspeichern, Strecken nicht dauerhaft.
  Wir speichern unbefristet.
- **5.4:** Strava-Daten nicht mit anderen Kundendaten zusammenführen. Wir führen sie mit Garmin
  und Apple zusammen.

Das ist sehr wahrscheinlich der eigentliche Grund der Absage, und kein Text im Antrag ändert
ihn. Die Datenschutzerklärung und die Offenlegung vor dem Verbinden sagen ehrlich, dass
Ausschnitte an ein Sprachmodell gehen. Das müssen sie auch, und Strava sieht es dort.

**Zweite Absage am 23.12.2026**, derselbe Standardtext, 10 von 10 Plätzen belegt. Im Strava-Forum
berichtet eine Trainings-App ohne KI-Planung, mit 7-Tage-Löschung und Webhooks, von vier gleichen
Absagen ([Thread](https://communityhub.strava.com/developers-api-7/four-athlete-capacity-requests-four-template-declines-training-app-for-trail-ultra-runners-what-am-i-missing-13845));
eine 2026 bewilligte Coaching-App fand sich dort nicht. Antworten von Strava selbst gibt es in den
gelesenen Threads keine. Auch „abschotten“ (unten) ist darum kein verlässlicher Weg zu mehr Plätzen.

**Bevor du neu einreichst, entscheide eine Frage:** Soll der Coach Strava weiter sehen?
- **Ja (Stand heute):** Neu einreichen lohnt sich kaum. Strava schreibt selbst, eine neue
  Einreichung bekomme nicht unbedingt eine andere Antwort, und jeder Antrag zeigt Strava die
  KI-Nutzung noch einmal. Dann besser bei 10 Plätzen bleiben und Athleten ihre Uhr direkt
  verbinden lassen (Garmin, COROS, Wahoo, Polar, Suunto, Apple Health, Health Connect).
- **Nein:** Strava abschotten. Der Coach, der Plan und die Analyse sehen Strava nicht mehr,
  Strava-Einheiten werden höchstens sieben Tage gehalten und nicht zusammengeführt. Es bleiben
  die Zeile in der Strava-Beschreibung und eine Liste der eigenen letzten Tage mit
  „View on Strava“. Sag dafür „Strava abschotten“. Erst danach
  hat ein Antrag eine echte Chance, sicher ist sie nicht.

**Wenn du einreichst — die Liste für das Formular** (developers.strava.com/docs/rate-limits →
„Developer Program form“):
1. Auf [strava.com/settings/api](https://www.strava.com/settings/api) prüfen: App-Name ohne
   „Strava“, Symbol ohne Strava-Logo, Website `https://sniixx.com`, Callback-Domain `app.sniixx.com`.
   Dein Strava-Abo muss aktiv sein (Policy 3.3, Standardstufe).
2. Screenshots von **jeder** Stelle, an der Strava-Daten erscheinen: Dashboard (Liste der
   Einheiten), Detail einer Strava-Einheit mit „View on Strava“, `/analytics`, `/plan`
   (Rückblick), der Coach-Chat mit einer Rückmeldung nach dem Training, das Bild nach der
   Einheit in Telegram, die Zeile in einer Strava-Beschreibung auf strava.com.
3. Screenshot von `/verbindungen` mit aufgeklapptem Strava-Eintrag: die Offenlegung und darunter
   der „Connect with Strava“-Knopf; dazu die verbundene Karte mit „Powered by Strava“.
4. Die Beschreibung ehrlich: Sniixx ist ein KI-Trainingscoach, der Strava liest und in die
   Beschreibung schreibt. Nichts weglassen, was Strava in den Screenshots ohnehin sieht. Ein
   Antrag, der die KI verschweigt, riskiert den Entzug des Zugangs, nicht nur eine Absage.
5. Zahlen nennen: verbundene Athleten (ich zähle sie: „prüf mal Strava“) und Abrufe pro Tag.
   Strava erhöht nur, wenn eine App ans Limit kommt.

### A2 Resend: Tarif

**Warum:** Jede Registrierung schickt eine Bestätigungsmail über Resend. Im Gratistarif
sind es **100 Mails am Tag** (3'000 im Monat); die 101. Registrierung endet mit
„Die Bestätigungsmail liess sich nicht verschicken“. Dazu kommen am Ende der Probezeit
(für neue Konten 14 Tage, Entscheid vom 04.11.) die Probezeit-Mails der ganzen
Flyer-Kohorte am selben Tag.

**Wo:** [resend.com/settings/billing](https://resend.com/settings/billing) → **Pro** (20 $/Monat, 50'000 Mails, kein Tageslimit). Kündbar nach dem Ansturm.
**Prüfen:** dort steht danach „Pro“. Mir reicht ein Satz „Resend ist Pro“.

### A3 Supabase: Bestätigungslinks nicht drosseln

**Warum:** Supabase zählt Anfragen **je IP-Adresse** — und sieht bei Sniixx nur Vercels
Adressen, also alle Athleten zusammen. Eng wird es bei den Bestätigungslinks aus der
Registrierungsmail: Vorgabe 30 je 5 Minuten für alle zusammen. Die App sagt bei einer
Drosselung inzwischen „tipp den Link in zwei Minuten nochmal an“ (der Link bleibt gültig),
besser ist aber, die Grenze nicht zu erreichen.

Die Namen der Felder führen in die Irre (laut [Supabase-Doku](https://supabase.com/docs/guides/auth/rate-limits)):
„token refreshes“ zählt den ganzen Token-Endpunkt, also auch die **Anmeldung mit Passwort
und mit Google**. „sign-ups and sign-ins“ zählt dagegen nur Registrierung und Code-Anmeldung
**direkt bei Supabase** — unsere Registrierung läuft über die Admin-Schnittstelle und
kommt dort nicht vor.

**Wo:** [supabase.com/dashboard](https://supabase.com/dashboard) → Projekt → **Authentication → Rate Limits**. Änderbar (weiss) sind drei Felder:
1. „Rate limit for **token verifications**“: 30 → **150**. Das sind die Bestätigungslinks.
2. „Rate limit for **token refreshes**“: **150 lassen**. Das reicht für Anmeldungen und Sitzungen von weit über hundert aktiven Konten. Höher hiesse auch: wer direkt bei Supabase Passwörter durchprobiert, darf schneller raten.
3. „Rate limit for **sign-ups and sign-ins**“: **30 lassen**. Niedrig hält es fremde Skripte klein, die Supabase direkt ansprechen.
4. Die grauen Felder (E-Mails 2 je Stunde, SMS, anonym, Web3, Mindestabstand) bleiben. Sniixx verschickt alle Mails selbst über Resend, Supabase verschickt keine. → **Save changes**.
5. **Authentication → Sign In / Providers → Email** → „**Email OTP Length**“: 6 → **10** (falls das Feld da ist) → speichern. Den Code tippt bei Sniixx niemand ein, die Links tragen eine lange Kennung. Zehn Stellen kann aber niemand erraten, auch nicht mit der höheren Grenze aus Schritt 1.

**Was nicht anfassen:**
- „**Email OTP Expiration**“ bleibt **3600** (eine Stunde). Supabase rät von mehr ab, und die Mail sagt seit dem 31.10. „Der Link gilt eine Stunde.“ Wer später klickt, registriert sich mit derselben Adresse nochmal und bekommt einen neuen Link — die Anmeldeseite sagt das.
- „**Allow new users to sign up**“ bleibt an (am 31.10. nachgesehen: an, Google an). Ohne den Schalter könnte sich niemand neu mit Google registrieren.

**Prüfen:** ein Screenshot der Seite nach dem Speichern genügt.

### A4 Kostengrenze und OpenRouter

**Warum:** `COACH_GESAMT_BUDGET_USD` (Vorgabe **100 $**) stoppt beim Erreichen **jeden**
Modellaufruf für **alle**, auch für Zahlende, bis zum Monatsende. Gemessen: ein neues Konto
kostet 0.1–0.9 $ in der ersten Woche, 0.6–2.5 $ im ersten Monat; Bestand ~15 $. Bei 60–80
Flyer-Konten im Dezember reicht 100 $ nicht sicher.

**Wo:**
1. [vercel.com](https://vercel.com) → Projekt **project-x** → **Settings → Environment Variables** → `COACH_GESAMT_BUDGET_USD` → Wert **300** (Production) → Speichern → **Deployments → … → Redeploy**.
2. [openrouter.ai/settings/keys](https://openrouter.ai/settings/keys) → den Produktions-Schlüssel → **Credit limit** mindestens **300 $** (oder leer).
3. [openrouter.ai/settings/credits](https://openrouter.ai/settings/credits) → Guthaben prüfen, **Auto Top-Up** einschalten (z. B. bei 20 $ auf 50 $).

**Prüfen:** /admin zeigt die Gesamtgrenze; der Wächter meldet sich per Telegram ab 80 %.

### A5 iPhone-App: neuer TestFlight-Build vor Weihnachten

**Warum:** TestFlight-Builds laufen 90 Tage nach dem Upload ab. Der laufende Build (#5)
ist vom **01.10.** → Ablauf um den **30.12.**, also drei Wochen nach dem Chlauslauf. Der
automatische Neubau (1. jedes zweiten Monats) läuft nur mit dem Repo-Secret `EXPO_TOKEN` —
und der nächste reguläre Termin (01.01.) wäre zu spät.

**Wo:**
1. [expo.dev → Organisation sniixx-intelligence → Settings → Access tokens](https://expo.dev/accounts/sniixx-intelligence/settings/access-tokens) → **Create token** → Name „GitHub Rebuild“ → Token kopieren (wird nur einmal gezeigt).
2. [GitHub → GarminBot/Project-X → Settings → Secrets and variables → Actions](https://github.com/GarminBot/Project-X/settings/secrets/actions) → **New repository secret** → Name `EXPO_TOKEN`, Wert = der Token.
3. Anfang Dezember (vor dem 5.12.): [Actions → „Sync-App neu bauen (TestFlight 90 Tage)“](https://github.com/GarminBot/Project-X/actions/workflows/sync-app-rebuild.yml) → **Run workflow**. Apple prüft den Build für externe Tester (meist 1–2 Tage). Der Lauf baut nur die iPhone-App; die Android-App (Teil B) baut er nicht mit.

**Was nicht anfassen:** die Versionsnummer in `ios-sync/app.config.ts` — ich erhöhe sie, wenn nötig.
**Prüfen:** /admin zeigt beim TestFlight-Ablauf ein neues Datum, sobald ein iPhone den neuen Build meldet.

### A6 TestFlight-Texte

**Warum:** Die Einladungsseite zeigt „Sniixx Intelligence Sync beta“ und „AI-Coach Sync liest … an Sniixx-Intelligence“ — drei Namen für eine App, bei Fremden, die Gesundheitsdaten freigeben sollen.

**Wo:** [App Store Connect → Sniixx Sync → TestFlight → Test Information](https://appstoreconnect.apple.com/apps/6809604535/testflight/ios) → **Beta App Description**:
```
Sniixx Sync liest deine Daten aus Apple Health (Training, Schlaf, Puls, Körperwerte) und schickt sie an dein Sniixx-Konto, wo dein Coach sie auswertet – auch mit einem KI-Sprachmodell. Auf dem iPhone wird nichts davon gespeichert.
```
Den App-Namen selbst änderst du unter **App Information → Name** auf `Sniixx Sync` (wirkt mit dem nächsten Build).

### A7 Google-Anmeldung einmal mit fremdem Konto

**Warum:** In der Produktion ist eine Registrierung über Google noch nie bis zum fertigen Konto gelaufen (der einzige Versuch vom 26.09. brach ab). Am Chlauslauf tippen Fremde „Mit Google fortfahren“.

**Wie:** auf einem Handy im privaten Tab sniixx.com → „Kostenlos testen“ → „Mit Google fortfahren“ → mit einem Google-Konto, das noch nie bei Sniixx war (z. B. ein Familienkonto) → bis `/einrichten`. Kommt „Signups not allowed“ oder ein Fehler, schick mir einen Screenshot. Das Konto danach auf `/profil` löschen.

---

## B. Android-Brücke (Samsung Galaxy Watch, Zepp/Amazfit, Xiaomi, Pixel Watch)

**Was gebaut ist:** dieselbe Sync-App läuft jetzt auch auf Android und liest Health Connect
(`ios-sync/`, Commits vom 31.10.). Der Server nimmt die Daten unter eigenem Namen an
(„Health Connect“). Auf `/verbindungen` steht die Karte für Athleten unter **Bald**; du als
Betreiber siehst dort den Kopplungsweg zum Testen.

**Was Health Connect liefert (Recherche 31.10.):** Samsung: Trainings, Puls, Schlaf mit
Phasen, SpO2, Gewicht, Körperfett, Schritte — **aber keine HRV und keinen Ruhepuls**.
Pixel Watch/Fitbit: alles inkl. HRV und Ruhepuls. Zepp, Xiaomi: Schritte, Puls, Schlaf (nicht
offiziell belegt). Huawei: **gar nicht** (keine Health-Connect-Anbindung).

**Kein API-Schlüssel nötig.** Nötig sind ein Play-Konto (für die Verteilung) und ein echtes
Android-Handy (zum Prüfen).

### B1 Google-Play-Konto

**Wo:** [play.google.com/console/signup](https://play.google.com/console/signup), mit dem Google-Konto, dem die App gehören soll (2-Schritt-Bestätigung an):
1. „Für wen ist das Konto?“ → **für dich selbst** (persönliches Konto). Eine Organisation bräuchte eine D-U-N-S-Nummer für „Sniixx Intelligence“ (gratis, bis 30 Tage; für eine Einzelfirma ohne Handelsregister-Eintrag unsicher).
2. Entwicklername, öffentlich im Store: **Sniixx**. Öffentliche Kontaktadresse: **info@sniixx.com**, Website **https://sniixx.com**. Die Telefonnummer sieht nur Google.
3. 25 US$ einmalig (Kreditkarte), dann Identität mit Ausweis bestätigen — Name und Adresse wie im Ausweis. Dauert Stunden bis wenige Tage.

**Handy-Prüfung (nur einmal):** Neue persönliche Konten müssen einmal zeigen, dass sie ein **echtes Android-Handy ab Android 10** haben — bevor die App für andere erscheint, nicht schon beim Anlegen. Ein geliehenes Handy reicht: „Google Play Console“ aus dem Play Store installieren, mit deinem Google-Konto anmelden, „Bestätigen“ tippen, wieder abmelden. Google sagt ausdrücklich, dass das Gerät danach nicht mehr gebraucht wird. Ein Emulator zählt nicht.

**Gut zu wissen:**
- Neue persönliche Konten kommen erst nach einem geschlossenen Test mit **12 Testern über 14 Tage** in die normale Play-Store-Veröffentlichung. Bis zum 5.12. ist das nicht zu schaffen — deshalb B3. Die ersten Android-Nutzer vom Chlauslauf können diese Tester sein.
- Google verlangt ein Organisationskonto für „Gesundheits-Apps wie medizinische Apps und Forschungs-Apps“. Ein Trainings-Coach ist keins von beiden; lehnt Google trotzdem ab, braucht es die D-U-N-S-Nummer und ein neues Konto.

### B2 Erster Android-Build

**Wo:** am Laptop im Ordner `ios-sync`:
```bash
npm run build:android:apk
```
Beim ersten Mal fragt EAS „Generate a new Android Keystore?“ → **Yes** (EAS bewahrt ihn auf). Das zählt gegen die 15 Gratis-Android-Builds im Monat (getrennt von iOS). Nach 15–30 Minuten gibt es einen Link zur APK.

**Ich kann den Build auch anstossen**, wenn du mir das OK gibst — er läuft unter deinem Expo-Konto.

### B3 Verteilen

Zwei Wege, du kannst beide parallel haben:

**(a) Sofort: APK-Link.** Den Link aus B2 in Vercel als `SYNC_APP_ANDROID_URL` eintragen (Settings → Environment Variables, Production) und neu deployen. Die Karte auf `/verbindungen` zeigt dann „App installieren“. Der Athlet muss „Installation aus unbekannten Quellen“ erlauben; Updates kommen nicht automatisch. Health Connect funktioniert mit so installierten Apps (belegt an Gadgetbridge).

**(b) Sauber, mit 2–3 Wochen Vorlauf: geschlossener Test über Google Play.** Play Console → App anlegen „Sniixx Sync“, Paketname `com.sniixx.sync` → **Testing → Closed testing** → Tester über eine **Google Group** („jeder darf beitreten“) → den Opt-in-Link nimmst du dann für `SYNC_APP_ANDROID_URL`. Voraussetzung: die Gesundheits-Deklaration (B4) ist bewilligt **und** verteilt (laut Bibliothek bis 7 Tage plus 5–7 Arbeitstage). Die Flyer-Nutzer zählen dabei gleich als Tester für die spätere Veröffentlichung.

### B4 Health-Apps-Deklaration (Play Console → App content → Health apps)

Je Datentyp eine konkrete Begründung — „needed for app functionality“ lehnt Google ab. Zum Kopieren:

| Berechtigung | Begründung (englisch) |
|---|---|
| Exercise | Sniixx Coach adapts the user's personal training plan to the workouts actually completed. Exercise sessions are read to compare planned and completed sessions and to compute training load. |
| Heart rate | Average and maximum heart rate and the heart-rate curve of each workout set intensity, heart-rate zones and training load, which the coach uses to adjust the next sessions. |
| Distance | Distance of each workout is used for pace, weekly volume and training load in the training plan. |
| Active calories burned | Active calories of workouts and of the day are used to estimate daily energy needs for the user's nutrition targets. |
| Elevation gained | Elevation of runs and rides is part of the training load and of trail and race preparation. |
| Power | Average power of rides and runs sets power zones and training load for power-based plans. |
| Resting heart rate | Morning recovery indicator; a deviation from the personal baseline makes the coach lower the intensity of the day's session. |
| Heart rate variability | Morning recovery indicator; a drop below the personal baseline makes the coach lower the intensity of the day's session. |
| Weight | Energy needs and nutrition targets (carbohydrates and protein per kg body weight) depend on body weight. |
| Body fat | Lean body mass refines the estimate of daily energy needs (Cunningham equation). |
| VO2 max | Aerobic fitness estimate used to set training zones and race-time predictions. |
| Oxygen saturation | Night-time values as a warning sign for illness or altitude in the daily readiness check. |
| Respiratory rate | Night-time respiratory rate as a warning sign for illness in the daily readiness check. |
| Sleep | Sleep duration and stages feed the daily readiness check; after a short or poor night the coach reduces the day's intensity. |
| Steps | Daily step count sets the everyday activity level in the daily energy estimate. |
| Read in background | The coach's morning message evaluates last night's sleep and recovery; background reads (at most every 15 minutes) let the data arrive before the user opens the app. |

Datenschutz-URL: `https://sniixx.com/datenschutz` — **dieselbe** wie im Store-Eintrag (Pflicht). Dazu das **Data safety**-Formular: Gesundheits- und Fitnessdaten werden erhoben, verschlüsselt übertragen, nicht verkauft, nicht für Werbung, auf Wunsch löschbar.

### B5 Datenschutzerklärung ergänzen

Sie nennt bisher Apple Health und die iOS-App, **nicht Android und Health Connect**. Google prüft, dass der Text im Freigabe-Dialog und im Store derselbe ist. Ich schreibe dir den Abschnitt (gleiche Form wie „Apple Health“), sobald du sagst, ob B3 (a), (b) oder beides — Rechtstexte ändere ich nur mit deinem OK.

### B6 Mit einem echten Handy prüfen

1. Android-Handy mit Health Connect (ab Android 14 eingebaut, sonst „Health Connect“ aus dem Play Store), in der Uhr-App (Samsung Health, Zepp, Mi Fitness) die Verbindung zu Health Connect einschalten.
2. Sniixx Sync installieren (B3), auf dem Handy `app.sniixx.com/verbindungen` → Health Connect → Einrichten → „Auf diesem Handy koppeln“ → in der App **Alle freigeben**.
3. Mir „prüf mal Android“ schreiben: ich sehe in der Produktion nach, ob Trainings, Schlaf und Schritte unter „Health Connect“ angekommen sind. Erst dann stelle ich `geraeteStand.ts` auf **verfügbar** — mit Datum als Beleg.

Tipp für die Athleten (steht auch in der App): bei Samsung die Sync-App unter Einstellungen → Apps → Akku auf **„Nicht eingeschränkt“**, sonst legt Samsung sie nach drei Tagen schlafen.

**Ohne eigenes Android-Handy (Stand 31.10.):** Expos Emulator in der Cloud ist für das Konto `sniixx-intelligence` noch nicht freigeschaltet (Warteliste, `simulator:availability` am 31.10.). Ein Emulator auf dem eigenen PC bräuchte Android Studio (mehrere GB) und die Windows-Funktion „Windows-Hypervisor-Plattform“ samt Neustart. Ob Samsung Health wirklich liefert, zeigt er ohnehin nicht. Für den Beleg braucht es ein echtes Handy, am besten ein geliehenes Samsung für einen Nachmittag, oder den ersten Android-Athleten.

---

## C. Geräte mit eigenem Schlüssel

### C1 WHOOP (optional)

**Code:** gebaut (`web/lib/whoop.ts`), nie mit echtem Konto gelaufen. WHOOP-Daten kommen heute schon über Apple Health (iPhone) bzw. Health Connect (Android) — ohne HRV.

**Vertrag (Terms vom 06.10.2026):** 4.2.3 verbietet, WHOOP-Daten für die Entwicklung oder das Training einer KI zu nutzen; 4.2.2 verbietet dauerhafte Kopien — beides „soweit der Nutzer nichts anderes ausdrücklich erlaubt“. Vor dem Einschalten braucht es deshalb einen ausdrücklichen Einwilligungssatz beim Verbinden (schreibe ich, wenn du WHOOP willst).

**Wo:** [developer-dashboard.whoop.com](https://developer-dashboard.whoop.com) — Anmeldung braucht ein WHOOP-Konto **mit Gerät** (ein Tester kann die App anlegen und dir die Werte geben) → Team anlegen → App:
- Redirect URI: `https://app.sniixx.com/api/connections/whoop/callback`
- Scopes: `offline read:recovery read:cycles read:sleep read:workout read:profile read:body_measurement`
- Webhook: `https://app.sniixx.com/api/webhooks/whoop`, Modellversion **v2**
- Kontakt `info@sniixx.com`, Datenschutz `https://sniixx.com/datenschutz`

Dann in Vercel `WHOOP_CLIENT_ID` und `WHOOP_CLIENT_SECRET` (Production + Preview), neu deployen. **Grenze:** 10 Mitglieder; die nächste Stufe (100) beantragst du im Dashboard erst, wenn mindestens 5 verbunden sind — WHOOP prüft ohne Frist.

### C2 Oura — nicht einschalten

Ouras Vertrag (08.06.2026) verbietet in 4(d), Daten der REST-API an ein KI-Modell zu geben — **auch mit Einwilligung** (4(c)). Für Sniixx ist der direkte Weg damit vertragswidrig. Oura-Daten kommen trotzdem: über Apple Health (iPhone) und Health Connect (Android), das ist die Datenablage des Athleten, nicht Ouras API. Auf der Website steht Oura weiter unter „Bald“ — willst du es dort streichen, sag es mir.

### C3 COROS über MCP — kein Schlüssel, eigener Bau

Seit 02.09.2026 bietet COROS einen MCP-Zugang **ohne Partnerantrag**, ausdrücklich auch für KI-Coaching-Apps (Trainings, Schlaf, HRV, Ruhepuls, VO2max; seit 21.09. auch Pläne auf die Uhr). Der bestehende COROS-Code zielt auf die Partner-API und nützt dafür nicht; es braucht einen eigenen Adapter. Das ist eine eigene Arbeitssitzung — ich schlage sie dir separat vor.

### C4 Withings — später

Selbstbedient (10 Nutzer, dann ein Review-Formular), aber kein Code. Achtung: Wer sein Withings-Konto nach dem 12.10.2026 angelegt hat, braucht **Withings+**, um Daten mit Apps zu teilen — auch über Apple Health und Health Connect.

### C5 Anträge mit Vorlauf (unverändert offen)

- **Wahoo:** Produktions-App auf [developers.wahooligan.com](https://developers.wahooligan.com) (die Sandbox ist auf 250 Aufrufe am Tag für alle gedrosselt — für einen Ansturm zu wenig).
- **Suunto:** Partnerformular [suunto.com/welcome-partners](https://us.suunto.com/pages/welcome-partners), nur für Organisationen.
- **COROS Partner-API:** seit 07.09. beantragt.
- **Garmin offiziell (Starter):** [Formular](https://www.garmin.com/en-US/forms/StarterGarminConnectDeveloperAccess/) — angenommen im Dezember 2026, Anbindung gebaut am 22.12.2026. Was einzutragen ist: DEPLOYMENT.md, Abschnitt 8. Der Passwort-Login läuft weiter, bis Fynn ihn abschalten lässt.

---

## Was ich heute im Code geändert habe (damit du weisst, was schon wirkt)

- Strava: klare Meldung bei voller App, kein Knopf mehr bei 0 Plätzen, Trennen und Konto-Löschen geben den Platz bei Strava frei.
- Registrierung: 20 je Stunde und IP (statt 5), dazu 5 je Adresse; Anmeldung 60 je IP (statt 20).
- Garmin verbinden: 3 Versuche je 30 Minuten und Konto — schützt das Garmin-Konto vor Sperren.
- Supabase-Drosselung erscheint nicht mehr als „Passwort falsch“; „Link gilt nicht mehr“ rät zuerst zum Anmelden.
- Planlauf: rollt jetzt rund hundert Konten statt zwanzig; neue Konten werden nicht mehr vergessen.
- Konten ohne Messenger bekommen den versprochenen Morgengruss im Web-Chat.
- Keine E-Mail-Adressen mehr in den Vercel-Logs.
- Android-Brücke (Server und App), siehe B.
