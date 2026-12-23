# AI-Coach — Konzept

**Arbeitstitel:** AI-Coach (Name offen)
**Stand:** 20.07.2026
**Kurzfassung:** Ein persönlicher AI-Trainingsbegleiter für Lauf-Einsteiger und Wiedereinsteiger. Er verbindet Trainingsdaten (Garmin, Strava, weitere), Ernährung (Foto-Analyse) und Alltag (Kalender, Wetter) und verhält sich wie ein echter Coach: proaktiv, persönlich, motivierend — nicht wie ein Dashboard.

---

## 1. Vision & Zielgruppe

**Das Problem:** Es gibt genug Tracking-Apps. Was fehlt, ist jemand, der die Daten *anschaut*, sie *einordnet* und einen *anstupst* — wie ein Trainer, der sich meldet, bevor man selbst fragt.

**Zielgruppen:**

| Persona | Beschreibung | Was der Coach für sie tut |
|---|---|---|
| **Der Einsteiger** | Will mit Laufen anfangen, weiss nicht wie, hat keinen Trainer | Einfacher Startplan, kleine Schritte, viel Lob, keine Überforderung |
| **Der Unmotivierte** | Weiss, dass er sollte, braucht den Schubs | Proaktive Nachrichten, Streaks, sanfter Druck, Feiern von Erfolgen |
| **Der Ernährungs-Ignorant** | Trainiert oder will trainieren, isst aber schlecht | Foto-Analyse, konkrete einfache Tipps statt Kalorien-Buchhaltung |
| **Der Beratungsresistente** | Trainiert schon, hört auf niemanden, übertreibt oder stagniert | Datenbasierte Einordnung ("dein Puls sagt: Ruhetag"), Begleiter statt Besserwisser |

**Abgrenzung zu bestehenden Tools** (Athlytic/Athlete Data, TrainingPeaks, Runna, Humango u.a.): Die meisten sind entweder reine Daten-Dashboards oder starre Plan-Generatoren. Unser Unterschied: **Beziehung**. Der Coach kennt den Nutzer, meldet sich von selbst, verbindet Training + Ernährung + Alltag und redet wie ein Mensch.

---

## 2. Features

### 2.1 MVP (Phase 1)

1. **Onboarding-Gespräch** — Der Coach lernt den Nutzer kennen: Ziele, Fitnesslevel, Alltag, Vorlieben, Verletzungen. Daraus entsteht das **Athletenprofil** (Kern des "Vault").
2. **Strava-Anbindung** — Aktivitäten automatisch importieren (OAuth + Webhook).
3. **Garmin-Anbindung** — Aktivitäten + Gesundheitsdaten (Schlaf, Ruhepuls, HRV, Body Battery, Stress). *Achtung: Garmin-Developer-Programm braucht eine Bewerbung, siehe §6.*
4. **AI-Coach (Claude)** —
   - Analyse jedes Trainings in verständlicher Sprache ("Das war dein längster Lauf bisher — und dein Puls war tiefer als beim letzten Mal. Das ist Fortschritt.")
   - Trainingsplan, der sich **anpasst** (verpasstes Training ≠ Plan kaputt, sondern Plan wird umgebaut)
   - Tägliches Briefing: Wetter ("heute 31°C — trink vor dem Lauf 0.5l und verschieb auf den Abend"), Erholung, was heute ansteht
5. **Essens-Foto-Analyse** — Foto → geschätzte Nährwerte, Abgleich mit Trainingsbedarf, 1–2 konkrete Tipps ("Nach dem Longrun fehlen dir ~40g Kohlenhydrate — iss noch eine Banane dazu").
6. **Kalender-Anbindung** — Geschäftsreise am Wochenende erkannt → "Pack die Laufschuhe ein, der Longrun am Sonntag geht auch in Hamburg. Hier ist eine Strecke vom Hotel aus."

### 2.2 Beziehungs-Features (das, was einen Trainer ausmacht)

Diese Features sind **kein Nice-to-have**, sie sind das Produkt:

- **Coach-Gedächtnis:** Der Coach erinnert sich an alles — "Wie war der Lauf mit deinem Bruder letzte Woche?" Technisch: Athletenprofil + Ereignis-Log pro Nutzer, das bei jeder Claude-Anfrage als Kontext mitgegeben wird.
- **Proaktivität:** Der Coach schreibt zuerst. Tägliches Morgen-Briefing, Nachricht nach jedem Training, Erinnerung am Vorabend, Nachfrage wenn 3 Tage Funkstille ("Alles okay bei dir? Kein Stress — sag mir einfach, ob wir den Plan anpassen sollen.").
- **Coach-Persönlichkeit:** Wählbarer Ton (motivierend-hart, freundlich-geduldig, sachlich-analytisch). Konsistente "Stimme" statt generischer AI-Antworten.
- **Check-ins:** Kurze wöchentliche Rückblicke ("Deine Woche in 3 Sätzen") und Monats-Meilensteine.
- **Ehrlichkeit:** Der Coach lobt nicht alles. Übertraining, schlechter Schlaf, zu wenig gegessen → er sagt es, freundlich aber klar.
- **Streaks & kleine Siege:** Nicht Gamification-Kitsch, sondern das, was ein Trainer macht: Fortschritt sichtbar machen ("vor 8 Wochen waren 3km hart — heute waren sie dein Warm-up").

### 2.3 Später (Phase 2+)

- Weitere Integrationen: Apple Health, Google Fit, Polar, Suunto, Whoop, Oura, Withings (Waage)
- Push-Benachrichtigungen (Web-Push, später native App)
- Sprachnachrichten vom/an den Coach
- Wettkampf-Modus (Zielrennen, Taper, Renntag-Briefing)
- Mobile App (React Native — nutzt dieselbe API)

---

## 3. Architektur

### 3.1 Überblick

```
┌──────────────┐     ┌───────────────────────────────────────────┐
│  Web-App     │     │                 Cloud                     │
│  (Next.js)   │◄───►│  API (Next.js Route Handlers / tRPC)      │
│  später auch │     │   ├── Auth (E-Mail + OAuth)               │
│  Mobile App  │     │   ├── Vault-Layer (Datenzugriff pro User) │
└──────────────┘     │   ├── Coach-Engine (Claude API)           │
                     │   └── Scheduler (Briefings, Erinnerungen) │
                     │                                           │
                     │  Integrations-Worker                      │
                     │   ├── Strava (OAuth + Webhooks)           │
                     │   ├── Garmin (Health/Activity API, Push)  │
                     │   ├── Kalender (Google/Outlook, CalDAV)   │
                     │   └── Wetter (Open-Meteo)                 │
                     │                                           │
                     │  Datenbank: Postgres                      │
                     │   └── pro Nutzer logisch getrennt (RLS)   │
                     │       + Verschlüsselung (siehe 3.2)       │
                     └───────────────────────────────────────────┘
```

### 3.2 Der "Vault" — was er wirklich ist

Marketing-Sicht: *"Jeder Kunde hat seinen eigenen verschlüsselten Daten-Tresor."*
Technische Umsetzung, pragmatisch und ehrlich:

1. **Logische Trennung:** Eine Postgres-DB, jede Zeile gehört einem `user_id`, erzwungen per **Row Level Security** — die DB selbst verhindert, dass Nutzer A je Daten von Nutzer B sieht. Das ist Industrie-Standard und auditierbar.
2. **Verschlüsselung at rest & in transit:** Standard (verschlüsselte Volumes, TLS).
3. **Feld-Verschlüsselung für Sensibles:** Gesundheitsdaten und freie Texte zusätzlich mit per-User-Schlüssel verschlüsselt (Envelope Encryption; Master-Key im Cloud-KMS). Damit ist auch ein DB-Dump ohne KMS-Zugriff wertlos.
4. **Datenhoheit:** Export-Knopf (alles als JSON/GPX) und Lösch-Knopf (echtes Löschen, inkl. Integrations-Tokens). Das ist DSGVO-Pflicht *und* Verkaufsargument.

**Bewusst NICHT im MVP:** echte Ende-zu-Ende-Verschlüsselung (Server kann nie lesen). Die ist mit einem AI-Coach unvereinbar — Claude muss die Daten lesen können, um zu coachen. Ehrlich kommunizieren: "Deine Daten sind verschlüsselt gespeichert und werden nur für dein Coaching verwendet, nie für Werbung oder Training fremder Modelle."

### 3.3 Coach-Engine (Claude)

- **Modell:** Claude (Sonnet für Alltags-Interaktionen, Opus/Fable für Wochenanalysen & Planerstellung — Kosten/Nutzen).
- **Kontext pro Anfrage:** Athletenprofil + letzte Trainings (aggregiert) + aktueller Plan + relevante Ereignisse + Wetter/Kalender des Tages. Kein RAG nötig im MVP — die Datenmenge pro Nutzer ist klein genug für direkten Kontext.
- **Foto-Analyse:** Claude Vision (Bild + Athletenkontext → Nährwertschätzung + Empfehlung).
- **Scheduler:** Cron-Jobs pro Nutzer (Morgen-Briefing, Vorabend-Erinnerung, Inaktivitäts-Check). Jeder Job = eine Claude-Anfrage mit aktuellem Kontext → Nachricht in den Chat (später Push).

### 3.4 Tech-Stack (Vorschlag)

| Schicht | Wahl | Warum |
|---|---|---|
| Frontend + API | **Next.js 15 (App Router, TypeScript)** | Eine Codebasis für UI + API, riesiges Ökosystem, später einfach zu Vercel/Fly/Hetzner deploybar |
| Styling | **Tailwind CSS** | Schnell, konsistent |
| DB | **Postgres** (Prototyp: SQLite) | RLS für Vault-Trennung, robust |
| ORM | **Drizzle** | Typsicher, leichtgewichtig |
| Auth | **Auth.js** oder **Lucia** | E-Mail-Login + OAuth-Anbindungen |
| AI | **Anthropic SDK** (`@anthropic-ai/sdk`) | Claude für Coaching + Vision |
| Wetter | **Open-Meteo** | Kostenlos, kein API-Key |
| Hosting später | EU-Region (Hetzner/Fly.io/Vercel eu) | DSGVO/nDSG |

---

## 4. Datenmodell (Kern, vereinfacht)

- `users` — Konto, Einstellungen, Coach-Persönlichkeit
- `athlete_profiles` — Ziele, Level, Verletzungen, Vorlieben, freie Notizen des Coaches ("Gedächtnis")
- `connections` — verbundene Dienste (Strava, Garmin, Kalender) + Tokens (verschlüsselt)
- `activities` — importierte Trainings (normalisiert über alle Quellen)
- `health_metrics` — Schlaf, Ruhepuls, HRV, Gewicht … (Tages-Granularität)
- `training_plans` / `planned_workouts` — der lebende Plan
- `meals` — Foto-Analysen mit Nährwertschätzung
- `coach_messages` — der Chat-/Nachrichtenverlauf
- `events_log` — alles Erwähnenswerte chronologisch (Futter fürs Coach-Gedächtnis)

---

## 5. Roadmap

| Phase | Inhalt | Ziel |
|---|---|---|
| **0 — Prototyp** (jetzt) | Web-App mit Mock-Daten: Dashboard, Coach-Chat (echtes Claude, wenn API-Key da), Trainingsplan, Essens-Foto-Flow, Verbindungs-Seite | Produkt anfassbar machen, UX testen |
| **1 — MVP** | Echte Strava-Anbindung, echtes Athletenprofil + Onboarding, Postgres + Auth, tägliche Briefings, Deployment | Mit dir selbst als Nutzer #1 leben |
| **2 — Beta** | Garmin (nach Freischaltung), Kalender, Foto-Analyse produktiv, Web-Push, 10–50 Testnutzer | Feedback, Retention messen |
| **3 — Launch** | Bezahlmodell (Abo ~10–20 CHF/Monat), Landing Page, Onboarding poliert | Erste zahlende Kunden |

---

## 6. Risiken & rechtliche Punkte (früh klären!)

1. **Strava API & AI (geprüft am 21.07.2026, gegen `strava.com/legal/api` + `developers.strava.com/guidelines`):**
   - **Datenisolation (§2.3, hart vorgeschrieben):** Strava-Daten eines Nutzers dürfen nur diesem Nutzer angezeigt werden — erfüllen wir automatisch durch die userId-isolierte Architektur.
   - **KI/LLM-Nutzung — ÜBERHOLT (Nachtrag 24.09.2026):** Der Satz „in beiden Dokumenten nicht geregelt" stimmte nur für das API Agreement. Die separate **API Policy (seit 01.06.2026, strava.com/legal/api_policy)** verbietet in 5.3 ausdrücklich den Einsatz von Strava-Daten in KI-Anwendungen, inklusive „ingestion into a context window". Das Risiko war am 17.09.2026 bewusst getragen worden (AUFTRAG-STRECKEN-UND-ROUTEN.md, H.1); **seit dem 23.12.2026 geht nichts von Strava mehr an den Coach** (REGELN.md, „Strava ist hart getrennt“). Für den Start wichtig: Die Stufe „Standard" erlaubt ohne Review höchstens **10 registrierte Strava-Nutzer** (Policy 3.3) und verlangt ein aktives Strava-Abo (RELEASE-CHECKLISTE.md, Abschnitt 5).
   - **Branding:** Offizieller "Connect with Strava"-Button + "Powered by Strava"-Logo sind Pflicht bei Verwendung von Strava-Marken; dazu ein Link „View on Strava" zurück zu Strava-Daten (Orange #FC5200, fett oder unterstrichen). Stand 23.12.2026: „View on Strava" bei jeder Strava-Einheit auf /analytics und in der Strava-Karte (`lib/stravaMarke.ts`), „Powered by Strava" als Text auf jeder Breite; die offiziellen Grafiken für Button und Logo fehlen noch (Markenpaket von Strava, RELEASE-CHECKLISTE.md 5).
   - **Löschen — ÜBERHOLT (Nachtrag 10.12.2026):** Die API Policy verlangt es doch: Entzug der Freigabe heisst alle Strava-Daten löschen und schriftlich bestätigen (2.5, 7.4), bei Strava Gelöschtes innert 48 Stunden entfernen (6.3). Seit dem 10.12. so gebaut (`lib/stravaLoeschung.ts`, REGELN.md „Stravas Policy“).
   - **Review zweimal abgelehnt (10.12. und 23.12.2026):** danach getrennt (Entscheid Fynn, 23.12.2026): nur noch Anzeige für den Athleten und eine Zeile in der Beschreibung, keine KI (5.3/5.10), nicht zusammengeführt (5.4), nach sieben Tagen gelöscht (6.2). Neuer Antrag: ANLEITUNG-GERAETE-SCHLUESSEL.md, A1.1.
   - **Schreiben (seit 28.09.2026):** Nach dem Training steht in der Strava-Beschreibung „<Einheit> · Trainingsplan von Sniixx Coach / sniixx.com" (`lib/stravaBeschreibung.ts`), dafür fragen wir `activity:write` an. Weder API Agreement noch API Policy regeln das Bearbeiten von Aktivitäten (am 28.09. im Wortlaut nachgelesen; das Agreement erlaubt in 7.1 das Hochladen). Der Text entsteht ohne Modell aus dem Plan-Titel. Aber er ist öffentlich unter jeder Aktivität: das Sichtbarste, was die App bei Strava tut — und die Abwägung aus 5.3 („der Schaden hängt an der Auffälligkeit", AUFTRAG-STRECKEN-UND-ROUTEN.md H.1) hat Fynn am 28.09. in Kenntnis davon getroffen.
2. **Garmin Developer Program:** Zugriff auf Health/Activity API erfordert Bewerbung (kostenlos, aber Prüfung, Firmenangaben nötig). Früh beantragen — Vorlauf einplanen.
3. **Gesundheitsdaten = besondere Kategorie (DSGVO Art. 9 / CH nDSG):** Ausdrückliche Einwilligung, Datenschutzerklärung, Auftragsverarbeitungsvertrag mit Anthropic & Hosting, EU/CH-Hosting. Kein Blocker, aber Pflicht vor echten Nutzern.
4. **Kein Medizinprodukt werden:** Formulierungen vermeiden, die Diagnose/Therapie versprechen. Der Coach gibt Trainings- und Ernährungs-*Empfehlungen*, keine medizinischen Ratschläge. Disclaimer + im System-Prompt verankern ("bei Schmerzen/Symptomen → Arzt").
5. **AI-Kosten:** Grob: ~5–15 Claude-Anfragen/Nutzer/Tag (Briefing, Analysen, Chat) → mit Sonnet + Prompt-Caching realistisch < 1–3 CHF/Nutzer/Monat. Muss ins Abo eingepreist werden.

---

## 7. Offene Fragen

- Name & Branding
- Preis (einmalig testen? Abo? Freemium mit 14 Tagen Coach-Testphase?)
- Nur Laufen oder von Anfang an auch Rad/Kraft/allgemeine Fitness? (Empfehlung: **Laufen zuerst**, sauber, dann erweitern)
- Sprache: DE zuerst, EN später? (Claude kann beides sofort — UI-Frage)
