// Datenbank-Schema (Drizzle ORM / Postgres). Ersetzt die frühere Mock-Datei
// lib/mockdata.ts — jede Zeile gehört einem userId, das ist die "Vault"-
// Trennung auf DB-Ebene (siehe KONZEPT.md §3.2). Datum-Felder sind bewusst
// als ISO-Text ("YYYY-MM-DD") gespeichert, weil lib/framework.ts und
// lib/readiness.ts genau mit diesem Format rechnen.

import {
  boolean,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  customType,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
// Nur der TYP, kein Laufzeit-Import: lib/gpx.ts laeuft absichtlich auch im
// Browser und darf deshalb nie Drizzle mitziehen. In diese Richtung (Schema
// holt den Typ) bleibt gpx.ts abhaengigkeitsfrei; umgekehrt waere es das nicht.
import type { Streckenprofil } from "@/lib/gpx";
import type { Route } from "@/lib/route";
import type { GedaechtnisArt, GedaechtnisUrheber } from "@/lib/engines/gedaechtnisStruktur";

/**
 * Wer der Athlet ist — aber NICHT, wie er sich ausweist.
 *
 * Die Zugangsdaten liegen seit der Umstellung auf Supabase Auth in auth.users:
 * Passwort-Hash, Sitzungen, zweiter Faktor, Widerruf. Die `id` hier ist
 * dieselbe UUID wie dort, beide Seiten fuehren also denselben Schluessel.
 *
 * Die Spalten `password_hash` und `token_version` sind seit Migration 0089
 * (05.09.2026) gedroppt — lokal und produktiv, nachdem der Live-Stand den Code
 * ohne diese Spalten bediente. Reihenfolge war Pflicht: `db.select()` ohne
 * Spaltenliste selektiert jede Schema-Spalte, ein Drop VOR dem Deploy haette
 * jede Seite mit einem 42703 abgeschossen. tests/altePasswortspalten.test.mjs
 * haelt fest, dass sie nicht zurueckkommen.
 */
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const athleteProfiles = pgTable("athlete_profiles", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  goal: text("goal").notNull().default(""),
  experience: text("experience").notNull().default(""),
  constraints: text("constraints").notNull().default(""),
  preferences: text("preferences").notNull().default(""),
  city: text("city").notNull().default("Zürich"),
  // IANA-Zeitzone des Athleten (z.B. "Europe/Zurich"). Bestimmt, welche
  // Uhrzeit der Coach "jetzt" sieht und wann die Morgennachricht faellig ist.
  // Aenderbar auf /profil oder per update_athlete_settings im Chat ("bin
  // diese Woche in New York"). Automatisch aus dem letzten Training ableiten
  // geht nicht sauber: Garmin liefert keine Zone, WHOOP nur einen Offset
  // ("+02:00"), und ein Offset ist keine Zone (Sommerzeit).
  timezone: text("timezone").notNull().default("Europe/Zurich"),
  /**
   * WANN der Athlet eingewilligt hat, Zyklusdaten zu teilen — oder null.
   *
   * ── WARUM EIN ZEITSTEMPEL UND KEIN BOOLEAN ────────────────────────────────
   *
   * Art. 7(1) DSGVO: der Verantwortliche muss NACHWEISEN koennen, dass eine
   * Einwilligung vorlag. Ein `true` belegt nur den Zustand jetzt, ein
   * Zeitstempel auch den Zeitpunkt. Kostet dieselbe eine Spalte.
   *
   * ── WAS DARAN HAENGT ─────────────────────────────────────────────────────
   *
   * 1. Ohne diesen Wert nimmt der Ingest-Endpunkt KEINE Zyklusdaten an —
   *    nicht "er speichert sie und zeigt sie nicht", sondern er verwirft sie.
   * 2. Ohne ihn rendert der Athletenkontext nichts davon.
   * 3. MIT ihm laufen ALLE Modellaufrufe dieses Athleten auf EINEM festen
   *    Anbieter (allow_fallbacks: false). Sonst gingen besondere Kategorien
   *    an einen im Voraus nicht bestimmbaren Satz von Drittland-Anbietern —
   *    in dieser Installation belegt: drei verschiedene in EINEM Lauf.
   *
   * Punkt 3 kostet Zuverlaessigkeit (gemessen 3/5 statt 5/5 erfolgreiche
   * Aufrufe, wenn der erste Anbieter gerade drosselt) und gilt deshalb
   * bewusst nur fuer Athleten, die tatsaechlich eingewilligt haben.
   *
   * Der Widerruf setzt das Feld auf null UND loescht health_metrics.
   * menstrual_flow — eine Einwilligung zurueckzuziehen muss die Daten
   * entfernen, nicht nur die Anzeige.
   */
  cycleConsentAt: timestamp("cycle_consent_at", { withTimezone: true }),
  // ── Einwilligung und AGB mit Nachweis (24.09.2026, Migration 0110) ─────────
  //
  // Die Datenschutzerklaerung behauptete bis dahin eine Einwilligung "mit dem
  // Verbinden eines Geraets", die die App nirgends einholte. Jetzt EIN Schritt
  // (/einwilligung, lib/einwilligung.ts) vor der Einrichtung, fuer neue und
  // bestehende Konten: Gesundheitsdaten (Art. 9 DSGVO) samt Auswertung durch
  // KI-Anbieter, AGB und Mindestalter 16. Die Fassung haelt fest, WELCHE Texte
  // galten — der Zeitpunkt allein belegt nur, DASS zugestimmt wurde.
  einwilligungAm: timestamp("einwilligung_am", { withTimezone: true }),
  einwilligungFassung: text("einwilligung_fassung"),
  // Beim Abschluss eines Abos: AGB bestaetigt und ausdruecklich verlangt, dass
  // die Leistung vor Ablauf der Widerrufsfrist beginnt (Kunden in der EU).
  // Vorher wurde das Haekchen geprueft, aber nicht gespeichert.
  kasseBestaetigtAm: timestamp("kasse_bestaetigt_am", { withTimezone: true }),
  kasseFassung: text("kasse_fassung"),
  // ── Koerperdaten fuer den Grundumsatz (Abschnitt 6.5, R-36) ───────────────
  //
  // Mifflin-St Jeor braucht Gewicht, GROESSE, ALTER und GESCHLECHT. Das
  // Gewicht liefern die Geraete (health_metrics.weight_kg), die anderen drei
  // gab es bisher NIRGENDS — und ohne sie ist jede Kalorienangabe geraten.
  // Genau das war der vom Athleten gemeldete Fehler: 3650 statt ~2850 kcal.
  //
  // Alle drei bleiben optional. Fehlt eines, rechnet lib/tdee.ts nicht
  // heimlich mit einem Platzhalter, sondern meldet ehrlich, dass der
  // Grundumsatz nicht bestimmbar ist — ein erfundener Wert waere schlechter
  // als gar keiner (dieselbe Regel wie bei der fehlenden Zielzeit in 13.5).
  birthYear: integer("birth_year"),
  /**
   * Volles Geburtsdatum, seit die Registrierung danach fragt. Fuer den
   * Kalorienbedarf reicht das Jahr — gespeichert wird trotzdem, was der Athlet
   * tatsaechlich eingegeben hat, statt es beim Schreiben zu verkuerzen.
   *
   * birthYear bleibt die Rechengroesse und wird beim Setzen mitgefuehrt: alle
   * bestehenden Leser (lib/tdee.ts, settingsTool) haengen daran, und ein
   * zweiter Wahrheitsort waere genau die Drift, die dieses Projekt schon
   * mehrfach getroffen hat. Wer das Datum setzt, setzt das Jahr mit.
   */
  birthDate: date("birth_date"),
  heightCm: integer("height_cm"),
  /**
   * "m" | "w". Geht ausschliesslich in die Mifflin-Konstante ein (+5 bzw.
   * −161 kcal) — sonst nirgends. Fehlt der Wert, rechnet lib/tdee.ts mit dem
   * Mittelwert beider Formeln und weitet die ausgegebene Spanne entsprechend,
   * statt ein Geschlecht anzunehmen.
   */
  sex: text("sex"),
  /**
   * Jahre systematischen Trainings (§2 der Plan-Anforderungen).
   *
   * NICHT dasselbe wie `level`: Level beschreibt die aktuelle Leistungsklasse,
   * das Trainingsalter die Zeit unter Belastung. Es bestimmt laut Dokument die
   * Adaptationsgeschwindigkeit, die Verletzungsrisiko-Toleranz und ob
   * Blockperiodisierung ueberhaupt angebracht ist — "ein 8-Jahre-Athlet wird
   * wie ein Einsteiger behandelt oder umgekehrt" ist die genannte Folge, wenn
   * es fehlt.
   *
   * Bewusst ganzzahlig und grob: niemand kann das auf den Monat beziffern, und
   * eine Nachkommastelle wuerde eine Genauigkeit vortaeuschen, die die Angabe
   * nicht hat. null = nie gefragt; der Coach fragt dann im Kennenlernen danach.
   */
  trainingAgeYears: integer("training_age_years"),
  // Wochenbudget in STUNDEN. null = bewusst offen gelassen — dann bestimmt
  // der Coach das Volumen selbst aus Ziel, Level und Verlauf.
  weeklyGoalHours: real("weekly_goal_hours"),
  sport: text("sport").notNull().default("laufsport"),
  // Hybrid-Training: weitere Sportarten NEBEN der Hauptsportart (z.B. Laufen
  // + Rad). Die Hauptsportart bestimmt weiterhin Framework-Cocktail und
  // Fallback-Plan; die KI-Planung mischt die Einheiten über alle Sportarten.
  secondarySports: jsonb("secondary_sports").$type<string[]>(),
  level: text("level").notNull().default("einsteiger"),
  onboardingCompleted: boolean("onboarding_completed").notNull().default(false),
  // Anweisungen an den Coach — wie eine Projekt-Anweisung bei Claude:
  // Methodik, feste Termine, Kommunikationsstil.
  //
  // Die bisherige Trainingshistorie stand frueher daneben in einer eigenen
  // Spalte (training_history_notes). Sie wurde in Session 4 durch
  // memory_entries abgeloest, blieb aber als Altlast stehen und war seither
  // bei jedem Konto leer.
  methodologyPreference: text("methodology_preference").notNull().default(""),
  coachIntroCompleted: boolean("coach_intro_completed").notNull().default(false),

  // ── Wie der Coach redet (lib/coachStil.ts, AUFTRAG-CHARAKTERE.md) ─────────
  //
  // Der Athlet waehlt einen Charakter. Der bestimmt den TON — nicht, was der
  // Coach entscheidet: zwei Athleten mit identischen Daten bekommen dieselbe
  // Trainingsentscheidung, unabhaengig vom gewaehlten Tonfall.
  //
  // Steht hier bewusst neben methodologyPreference: das ist dieselbe fachliche
  // Familie ("Anweisungen an den Coach ... Kommunikationsstil"). Bei einem
  // Widerspruch gewinnt der Freitext des Athleten — die konkrete Anweisung
  // sticht die allgemeine Voreinstellung.
  //
  // Die erlaubten Werte und die Aufloesung stehen in lib/coachStil.ts; die
  // Defaults hier sind deshalb eine zweite Wahrheit und werden von
  // tests/coachStil.test.mjs gegen jene Datei geprueft. Als Literal und nicht
  // als Import, weil db/schema.ts bewusst nichts aus lib/ zieht.
  //
  // NOT NULL MIT DEFAULT ist Pflicht, nicht Geschmack: getAthleteProfile legt
  // ein fehlendes Profil per `insert(...).values({ userId })` selbst an. Ohne
  // DB-Default wirft dieser Insert — und er laeuft auf praktisch jeder
  // angemeldeten Seite.
  coachStyle: text("coach_style").notNull().default("partner"),
  replyLength: text("reply_length").notNull().default("mittel"),
  // Wann der Coach Essen und Trinken VON SICH AUS anspricht (01.11.2026,
  // Auswahl auf /coach): "aus" | "morgens" | "zaehlt". Werte und Aufloesung in
  // lib/essensvorschlag.ts; der Default ist das Verhalten vom 30.10., damit
  // kein bestehendes Konto etwas merkt (tests/essenHinweise.test.mjs).
  essenHinweise: text("essen_hinweise").notNull().default("zaehlt"),
  /** Was er in keinem Text des Coachs lesen will: Trinkmengen, Emojis (R-136, lib/textVorlieben.ts). */
  textVorlieben: jsonb("text_vorlieben").$type<TextVorliebe[]>(),
  // Wirkt noch nirgends: die Verdrahtung ist Phase 5 und bewusst die letzte,
  // weil sie als einzige der drei Achsen die Trainingswissenschaft beruehrt.
  // Sie verschiebt dann nur die Position INNERHALB der Baender, die das
  // Referenzdokument ohnehin vorgibt — Gates und Grenzwerte bleiben.
  trainingApproach: text("training_approach").notNull().default("balanced"),

  // Proaktives Morgen-Briefing (KONZEPT.md §2.2 "Proaktivität") — geschickt
  // per Telegram/WhatsApp durch app/api/cron/morning-briefing, ohne dass der
  // Nutzer die Website öffnen muss. morningBriefingLastSentDate verhindert
  // Doppelversand, falls der Cron öfter läuft als einmal pro Tag.
  //
  // DEFAULT AN (war bis 2026-07-27 aus): Proaktivität ist laut KONZEPT das
  // Kernversprechen — ein Coach, der erst schreibt, wenn man ihn fragt, ist
  // keiner. Mit dem alten Default hätte von zehn Testern KEINER je eine
  // Morgennachricht bekommen, ohne die Einstellung auf /profil selbst zu
  // finden. Abschalten geht dort weiterhin mit einem Klick.
  morningBriefingEnabled: boolean("morning_briefing_enabled").notNull().default(true),
  morningBriefingTime: text("morning_briefing_time").notNull().default("07:00"),
  /** Spaetester Zeitpunkt (HH:MM, seine Zone): dann geht der Bericht auch ohne die Nacht (R-143). null = Vorgabe. */
  morningBriefingLatest: text("morning_briefing_latest"),
  morningBriefingLastSentDate: text("morning_briefing_last_sent_date"),
  // Zeitstempel des letzten AUTOMATISCHEN Hintergrund-Durchlaufs
  // (app/api/cron/activity-check). Bewusst getrennt von
  // connections.lastSyncedAt, das auch ein Dashboard-Aufruf setzt: nur so
  // lässt sich auf /verbindungen ehrlich anzeigen, ob die automatische
  // Prüfung wirklich läuft — der Nutzer hatte gemeldet, Nachrichten kämen nur,
  // wenn er die Seite selbst öffnet, und genau das war nicht überprüfbar.
  lastBackgroundCheckAt: timestamp("last_background_check_at", { withTimezone: true }),
  // Kurzprotokoll des letzten Chat-Durchlaufs. Rein diagnostisch, wird nie
  // angezeigt — aber ohne das war jede Fehlersuche Raten: von aussen war nur
  // sichtbar, DASS keine Antwort kam, nie warum (keine Vercel-Logs
  // einsehbar). Hier steht jetzt, welche Werkzeuge liefen, wie viele Runden
  // es gab und vor allem der EXAKTE Fehlertext, falls einer auftrat.
  coachLastTurn: jsonb("coach_last_turn").$type<CoachTurnLog>(),
  // Dasselbe Prinzip für die UNGEFRAGTEN Nachrichten: was hat der letzte
  // Hintergrund-Lauf für diesen Athleten getan, und wenn nichts — warum nicht.
  //
  // Ohne das war ein Ausfall nur an einem Widerspruch erkennbar (Datum auf
  // heute gesetzt, aber keine Zeile in sent_notifications) und fiel erst auf,
  // als der Athlet sich beschwerte, dass seit Tagen keine Morgennachricht kam.
  proactiveLastRun: jsonb("proactive_last_run").$type<ProactiveRunLog>(),
  // Laufende Reservierung der heutigen Morgennachricht, MIT Frist.
  //
  // Vorher war die Reservierung das Datumsfeld selbst: gesetzt = verbraucht.
  // Wird die Function danach hart abgeschossen (Vercel-Zeitdeckel), läuft
  // KEIN catch und kein finally — der Tag blieb dauerhaft verbrannt, ohne
  // Nachricht und ohne Fehlereintrag. Genau dieser Zustand war am 07.08. bei
  // zwei von drei Konten in der Datenbank zu sehen.
  //
  // Mit einem Zeitstempel statt eines Flags gibt eine abgebrochene Reservierung
  // sich nach CLAIM_TIMEOUT_MS von selbst wieder frei — dasselbe Muster, das
  // activities.coach_note_claimed_at für die Post-Workout-Nachricht schon nutzt.
  morningBriefingClaimedAt: timestamp("morning_briefing_claimed_at", { withTimezone: true }),
  /**
   * Laeuft gerade eine Plan-Neuerstellung fuer diesen Athleten?
   *
   * WARUM IN DER DATENBANK UND NICHT IM PROZESS. Genau diese Sperre gab es
   * schon — als Map in lib/plan.ts, mit der Begruendung, die Neuplanung
   * laufe ueber eine eigene interne Route und es gebe deshalb genau eine
   * Invocation pro Anstoss. An den Abrechnungsdaten stimmt das nicht: am
   * 19.08. um 12:11 stehen ZWEI Plan-Zeilen mit identischer Eingangsgroesse
   * (91'597 Tokens) und identischen Kosten (0.2138 $) eine Sekunde
   * auseinander. Ueber 30 Tage sind es 11 Mehrfachlaeufe.
   *
   * Geld ist dabei der kleinere Teil (rund 1 $ in 30 Tagen). Der Grund fuer
   * die Sperre ist, dass replacePlannedWorkouts den GESAMTEN Zeitraum ab
   * heute ersetzt: zwei gleichzeitige Laeufe schreiben denselben Plan, und
   * welcher gewinnt, entscheidet die Reihenfolge.
   *
   * Verfaellt nach CLAIM_TIMEOUT_MS von selbst — ein harter Vercel-Abbruch
   * umgeht jedes finally, und ein Athlet mit dauerhaft gesperrtem Plan waere
   * schlimmer als ein doppelter Lauf.
   */
  planRegenClaimedAt: timestamp("plan_regen_claimed_at", { withTimezone: true }),
  // Für /analytics (Trainingslast-Engine, lib/trainingLoad.ts): FTP, LTHR pro
  // Sportart, Schwellenpace, optionale eigene Zonen-Obergrenzen (überstimmen
  // die %LTHR-abgeleiteten Zonen, wenn gesetzt). Als JSONB statt einzelner
  // Spalten, da die Feldliste sich mit weiteren Sportarten noch ändern wird
  // (analog zu connections.meta).
  performanceSettings: jsonb("performance_settings").$type<PerformanceSettings>(),
  // Macht jeden Plan-Regenerierungsversuch (aus /profil ODER aus dem Chat-
  // Tool, siehe lib/plan.ts regeneratePlanFromFullContext) sichtbar auf
  // /plan, statt dass ein Fehlschlag nur sichtbar ist, wenn das Modell ihn
  // im Chat zufällig konkret weitergibt. Wird bei JEDEM Versuch gesetzt
  // (Erfolg löscht den Fehler, Misserfolg trägt ihn ein).
  planLastRegeneratedAt: timestamp("plan_last_regenerated_at", { withTimezone: true }),
  /**
   * Wann zuletzt eine Neuplanung VERSUCHT wurde — Erfolg, Fehlschlag oder
   * blosser Anstoss.
   *
   * Getrennt von plan_last_regenerated_at, weil beide etwas anderes
   * beantworten. Bis hierher setzte JEDER Versuch den Erfolgs-Zeitstempel,
   * auch ein gescheiterter: damit stellte ein Fehlschlag die Turnusuhr zurueck
   * und verjuengte einen Makro-Ausblick, den niemand aktualisiert hatte. Ein
   * dauerhaft scheiternder Neuaufbau wurde so NIE als veraltet erkannt.
   *
   * Und die Umkehrung braucht diese Spalte genauso: laesst man den Anker bei
   * Fehlschlag einfach stehen, bleibt der Athlet "faellig" — und weil
   * getUserIdsForPlanReview nach dem Anker sortiert, belegte ein einziges
   * dauerhaft scheiterndes Konto den einen Neuaufbau-Platz bei JEDEM Lauf und
   * haette alle uebrigen ausgehungert. Die Reihenfolge und die Wiederhol-Sperre
   * haengen deshalb am VERSUCH, das Alter des Plans am ERFOLG.
   */
  planLastAttemptAt: timestamp("plan_last_attempt_at", { withTimezone: true }),
  /**
   * Welchen Stand die letzte Umplanung EINER Woche gelesen hat (lib/umplanungAblauf.ts, Migration 0135).
   *
   * Eine eigene Spalte, weil sie nur diese Woche ansieht: rueckte sie plan_last_regenerated_at vor, galte
   * ein wartender Neuaufbau («neues Rennen», «im Gespraech angepasst») als erledigt, den niemand gemacht
   * hat, und der Makro-Ausblick zaehlte ab der falschen Woche. Wann zuletzt ueberhaupt geplant wurde, sagt
   * zuletztGeplantAm (lib/planFenster.ts). null = noch nie.
   */
  planUmgeplantAm: timestamp("plan_umgeplant_am", { withTimezone: true }),
  /**
   * Wann sich zuletzt eine Grundeinstellung geaendert hat, die den GANZEN Plan
   * entwertet: Sportart, Level, Zweitsportarten, Wochenbudget, Saisonziel.
   *
   * ERGAENZT am 18.08.2026 fuer die rollende Planung. Sie rollt Tag fuer Tag
   * weiter und wuerde einen Sportartwechsel nie bemerken — der Athlet stiege
   * auf Rad um, und der Plan schoebe weiter Laufeinheiten nach. Gesetzt wird
   * der Wert nur bei genau diesen Feldern, nicht bei jedem Profil-Speichern:
   * ein geaenderter Wohnort ist kein Grund fuer einen Neuaufbau.
   */
  settingsChangedAt: timestamp("settings_changed_at", { withTimezone: true }),
  planLastRegenerationError: text("plan_last_regeneration_error"),
  // Die aktuelle Trainingsphase/der Block wird vom Coach selbst als Teil der
  // Plan-Erstellung bestimmt (lib/phasePlan.ts generatePlanFromKnowledge),
  // NICHT mehr aus der starren 4-Wochen-Rotation (mesocyclePhase) gelesen —
  // die passte nie zum tatsächlich generierten Plan: sie sass auf einer
  // Spalte, die nirgends fortgeschrieben wurde und für immer auf 1 stand. null, solange noch nie ein
  // individueller Plan erstellt wurde (siehe lib/plan.ts getActivePlan) —
  // dann gilt weiterhin die statische Rotation als ehrlicher Fallback.
  planPhaseLabel: text("plan_phase_label"),
  planPhaseFocus: text("plan_phase_focus"),
  /**
   * Der Montag der Woche, die das Phasen-Label meint: die erste ganze Woche des Fensters, das
   * der letzte gelungene Neuaufbau geplant hat — null, wenn das Fenster mitten in der Woche
   * begann (dann ist unklar, welche Woche gemeint ist). Daran pruefen /plan, das Edit-Werkzeug
   * und das Netz eine "Entlastungswoche" wie der Neuaufbau (lib/wochenumfang.ts, Migration
   * 0124, 17.11.2026). Geschrieben nur zusammen mit dem Label.
   */
  planPhaseWoche: text("plan_phase_woche"),
  planMacroOutlook: jsonb("plan_macro_outlook").$type<{ weekOffset: number; label: string; focus: string }[]>(),
  // Essens-Foto-Analyse (lib/meal.ts): Referenzmass für die Portionsgrössen-
  // Schätzung auf Fotos. Beim ALLERERSTEN Essensfoto (null) fragt der Coach
  // per Telegram danach und bittet um die ganze Hand im Bild — ab dann reicht
  // nur noch der Zeigefinger im Bild, die Länge ist ja bekannt.
  indexFingerCm: real("index_finger_cm"),
  // Dedup für die proaktive Nährstoff-Check-Nachricht (app/api/cron/nutrition-check),
  // gleiches Muster wie morningBriefingLastSentDate.
  nutritionCheckLastSentDate: text("nutrition_check_last_sent_date"),
  // ── Ernährungsziele (lib/nutritionStore.ts) ────────────────────────────
  // Tagesziele für den Ernährungsspeicher auf /ernaehrung. Vom Coach aus
  // Sportart/Ziel/Trainingslast abgeleitet (kein erfundener Formel-Standard,
  // siehe lib/nutrition.ts) und dort jederzeit überschreibbar.
  nutritionTargets: jsonb("nutrition_targets").$type<NutritionTargets>(),
  // Beobachtung des Schlafwerts, um "fertig aufgezeichnet" von "schreibt noch"
  // zu unterscheiden (siehe lib/engines/wake.ts). Ohne das ging um 05:04 Uhr
  // eine Alarm-Nachricht über "nur 3 Stunden Schlaf" raus, während der Athlet
  // noch schlief — die endgültige Zahl war 4.6 Stunden.
  wakeState: jsonb("wake_state").$type<WakeState>(),
  // Rollen: "user" | "admin". Admins sehen unter /admin, was die Engines
  // entscheiden, und können deren Regeln anpassen.
  role: text("role").notNull().default("user"),
  // Keine budgetbedingte Einschraenkung fuer dieses Konto.
  //
  // Heute wirkungslos, und das ist Absicht: bewerte() in lib/budget.ts setzt
  // Tageslimit, Kurzfassen und Sonnet-Sperre fest auf false, und die
  // Notbremse greift erst beim Zehnfachen des Budgets (50 $ je Athlet und
  // Monat) — gemessen am 03.09.2026 lag das teuerste Konto bei 0.196 $. Das
  // Flag ist die Zusage fuer den Fall, dass jemand die Stufen wieder
  // einschaltet oder die Notbremse senkt.
  // OHNE WIRKUNG seit dem 07.09.2026: die Notbremsen gelten fuer alle Konten
  // (lib/budget.ts), und die Freischaltung vom Abo-Modell hat ihre eigenen
  // Spalten (probezeit_frei_*). Die Spalte faellt in einem eigenen Schritt —
  // Regel: erst der Code, der sie nicht mehr kennt, dann der Drop.
  ohneBudgetlimit: boolean("ohne_budgetlimit").notNull().default(false),
  // Wunsch-Reihenfolge der Datenquellen ("Garmin" vor "Polar" vor "Strava"…).
  // null = die Werkseinstellung aus lib/sourcePriority.ts, also für alle
  // bestehenden Konten unverändertes Verhalten.
  //
  // Als jsonb-Array und NICHT als Spalte pro Quelle: eine Gesamtordnung lässt
  // sich nur an EINER Stelle widerspruchsfrei ablegen. In connections.meta
  // (also verteilt über N Zeilen) wäre jede Änderung ein Mehrfach-Update mit
  // der Gefahr zweier Quellen auf demselben Rang; in engine_settings wäre sie
  // global für alle Athleten statt persönlich.
  //
  // Die Liste bestimmt, welche Quelle Dashboard und /analytics zeigen, welche
  // Zeile bei einer doppelt gelieferten Einheit die Basis bildet und in
  // welcher Reihenfolge bei Gesundheitsdaten pro FELD zurückgefallen wird
  // (siehe lib/repo.ts getHealthMetrics).
  sourcePriority: jsonb("source_priority").$type<string[]>(),
  // R-35: dauerhaftes Wochenskelett (Wochentag -> Slot -> Rolle).
  //
  // null = nie gesetzt. Bewusst ein Profilfeld und keine eigene Tabelle: die
  // von R-35 geforderte Pruefung "bei JEDER Wochengenerierung zuerst schauen,
  // ob ein Skelett existiert" kostet damit null zusaetzliche Abfragen —
  // getAthleteProfile laeuft auf jedem planungsrelevanten Pfad ohnehin. Und
  // ein Profilfeld ueberlebt replacePlannedWorkouts per Konstruktion, was
  // genau die geforderte Dauerhaftigkeit ist.
  trainingSkeleton: jsonb("training_skeleton").$type<TrainingSkeleton>(),
  // ── KI-Zweitmeinung zur Belastung (lib/zweitmeinung.ts) ─────────────────
  //
  // Einmal taeglich analysiert ein guenstiges Modell die ROHE 60-Tage-Serie
  // (Schlaf, Ruhepuls, HRV, Stress, RPE, Einheiten) und sucht Muster, die die
  // Schwellenregeln in lib/overload.ts nicht kodieren — schleichende Trends,
  // ungewoehnliche Signal-Kombinationen. Sie ERSETZT die gerechneten Urteile
  // ausdruecklich nicht (Reproduzierbarkeit, Tests, Sicherheitsgrenzen — die
  // Engines waren nie eine Kostenfrage), sie steht daneben: der Coach sieht
  // beides, und fuer harte Einheiten gilt die strengere Einschaetzung.
  //
  // Als Profilfeld statt eigener Tabelle, wie trainingSkeleton: gebraucht wird
  // immer nur der NEUESTE Stand, und buildAthleteContext hat das Profil
  // ohnehin — die Zweitmeinung kostet damit keine zusaetzliche Abfrage.
  kiZweitmeinung: jsonb("ki_zweitmeinung").$type<KiZweitmeinung>(),
  // Hier standen einmal drei Spalten fuer einen verdichteten Chatverlauf
  // (chat_summary, _upto, _at). Aeltere Wortwechsel wurden zu einer
  // Kurzfassung paraphrasiert, statt im Original mitzugehen — eine
  // Sparmassnahme aus der Zeit, als jeder Aufruf bei Anthropic lag. Sie
  // kostete einen zweiten Modellaufruf mitten im Nachrichtenpfad und warf
  // dabei rund 50 von 51 Teilen des Gespraechs weg. Jetzt geht der volle
  // 4-Tage-Verlauf direkt mit (begrenzeVerlauf in lib/conversation.ts), und
  // die Spalten sind weg.
  /**
   * Laufender Batch-Job der Plan-Erstellung (lib/planBatch.ts).
   *
   * { batchId, gestartetUm, todayIso, fenster } oder null. Bewusst ein eigenes Feld
   * und NICHT plan_last_regeneration_error: dort steht der Text, den der
   * Athlet auf /plan liest — ein technischer Batch-Zustand gehoert nicht in
   * eine Anzeige. `fenster` (seit dem 12.11.2026, lib/planFenster.ts): das
   * Fenster, fuer das der Batch gebeten wurde; aeltere Zeilen haben es nicht
   * (planBatch.ts fensterAus). Nur ein Typ, keine Migration — die Spalte ist jsonb.
   */
  planBatch: jsonb("plan_batch").$type<{
    batchId: string;
    gestartetUm: number;
    todayIso: string;
    fenster?: { von: string; genauBis: string; bis: string };
  } | null>(),
  /**
   * Wettkaempfe, die im Kalender gefunden, aber noch nicht als Wettkampf
   * hinterlegt wurden (lib/engines/wettkampf.ts).
   *
   * WARUM HIER UND NICHT IN calendar_events: der Kalender-Sync speichert
   * bewusst nur 21 Tage — ein Jahr privaten Kalenderverlaufs waere Haftung
   * ohne Gegenwert (siehe den Kommentar an KALENDER_FENSTER_TAGE). Fuer die
   * Wettkampf-Suche wird trotzdem weiter vorausgeschaut, aber von diesem
   * langen Fenster wird NUR der Treffer behalten: ein Handvoll Zeilen mit
   * Titel und Datum statt jedes Arzttermins des naechsten halben Jahres.
   *
   * Wird bei jedem Kalender-Sync vollstaendig ersetzt — kein Verlauf, keine
   * Leichen, und ein geloeschter Termin verschwindet von selbst.
   */
  raceCandidates: jsonb("race_candidates").$type<
    { name: string; datum: string; endDatum: string; signal: string; sport: string | null; sicherheit: string }[] | null
  >(),
  /**
   * Uhr-Eintraege, deren Loeschung bei Garmin NICHT bestaetigt wurde, obwohl
   * die zugehoerige Planzeile bereits weg ist.
   *
   * WARUM ES DAS BRAUCHT: eine volle Neuplanung raeumt die alten Uhr-Eintraege
   * (removeStaleWatchEntries) und loescht danach die Zeilen. Das Raeumen ist
   * best effort — bei abgelaufener Sitzung, Rate-Limit oder Netzfehler
   * passierte nichts, die Zeilen verschwanden trotzdem, und damit der einzige
   * Griff auf das Garmin-Workout. Es stand danach FUER IMMER auf der Uhr, und
   * der neue Plan legte sein Training daneben: genau der gemeldete Fall
   * "Trainings sind doppelt zu sehen".
   *
   * Jetzt landen unbestaetigte Loeschungen hier und werden vom proaktiven Lauf
   * nachgeholt, bis sie weg sind. Die Liste ist klein und leert sich von
   * selbst — sie ist eine Warteschlange, kein Verlauf.
   */
  watchOrphans: jsonb("watch_orphans").$type<{ workoutId: string | null; scheduleId: string | null }[] | null>(),
  // ── EINRICHTUNG (AUFTRAG-ONBOARDING.md) ──────────────────────────────────
  //
  // Kennung des letzten abgeschlossenen Schritts auf /einrichten (die Liste
  // steht in lib/einrichten.ts). null = noch nicht begonnen. Macht den Ablauf
  // wiederaufnehmbar: wer den Tab schliesst, landet beim naechsten Schritt.
  setupSchritt: text("setup_schritt"),
  // Wann die Einrichtung abgeschlossen wurde. Zwei Leser: der Anker der
  // Probezeit (Abschnitt 5 des Auftrags) und die Grenze in lib/sync.ts, ab
  // der Rueckmeldungen nach dem Training ueberhaupt entstehen — was VORHER
  // synchronisiert wurde, lag schon da, waehrend der Athlet die Fragen
  // beantwortete (live belegt: vier Nachrichten zu drei Duplikaten, mitten
  // in der Einrichtung). Bestandskonten bekommen per Migration ihr
  // Anmeldedatum, damit dort nichts ausgeschlossen wird.
  setupCompletedAt: timestamp("setup_completed_at", { withTimezone: true }),
  // ── RF-12: Koerperkompositions-Anzeige (lib/koerperkomposition.ts) ───────
  //
  // Beginn der laufenden REDs-Verdachts-Episode, gefuehrt vom proaktiven Lauf
  // (merkeRedsBeobachtung in lib/repo.ts). Bleibt nach dem Abklingen des
  // Signals stehen — "bis zur aerztlichen Klaerung" ueberlebt das Signal (E4
  // im Athletinnen-Auftrag). Fuer alle Athleten gefuehrt, wirkt aber nur bei
  // Athletinnen auf die Anzeige.
  redsVerdachtSeit: timestamp("reds_verdacht_seit", { withTimezone: true }),
  // Von der Athletin gemeldete aerztliche Klaerung (update_athlete_settings).
  // Liegt sie NACH reds_verdacht_seit, ist die Anzeige wieder sichtbar.
  koerperkompositionGeklaertAm: timestamp("koerperkomposition_geklaert_am", { withTimezone: true }),
  /**
   * Freischaltung vom Abo-Modell (Entscheid des Betreibers, 07.09.2026;
   * lib/probezeit.ts): dauerhaft fuer Betreiber- und Familienkonten, befristet
   * fuer einen Tester. Setzt NUR der Betreiber ueber /admin — die App nie.
   * Eine Freischaltung wirkt fuer die Gates wie ein aktives Abo.
   */
  probezeitFreiDauerhaft: boolean("probezeit_frei_dauerhaft").notNull().default(false),
  probezeitFreiBis: timestamp("probezeit_frei_bis", { withTimezone: true }),
  // ── EMPFEHLUNGSPROGRAMM: die zwei Seiten einer Werbung ──────────────────
  //
  // GEWORBENER: zusaetzliche Probetage. BEWUSST NICHT probezeit_frei_bis —
  // eine Freischaltung heisst "vom Abo-Modell ausgenommen", ein Bonus heisst
  // "die Probezeit dauert laenger". Der Unterschied ist im Text sichtbar
  // ("Freigeschaltet bis X" gegen "Tag 45 von 60"), und probezeitLage addiert
  // den Bonus auf PROBEZEIT_TAGE statt eine zweite Weiche zu oeffnen.
  //
  // Der Bonus kostet KEINEN Umsatz: der Geworbene haette in dieser Zeit
  // ohnehin nichts bezahlt. Nur Modellkosten (~1.20 $/Monat, gemessen).
  probezeitBonusTage: integer("probezeit_bonus_tage").notNull().default(0),
  // WERBER: die verdiente Belohnung in Rappen, solange sie nicht ausgeschuettet
  // werden kann. Wer noch kein Abo hat, sammelt hier — beim Abschluss wird
  // verrechnet. WHOOP macht es genauso ("credits will not be applied until the
  // trial member becomes a paying member"), und es schliesst die Luecke, dass
  // sich jemand mit Empfehlungen dauerhaft gratis haelt, ohne je zu zahlen.
  empfehlungsGuthabenRappen: integer("empfehlungs_guthaben_rappen").notNull().default(0),
  // ── ABO (Bezahlschranke; lib/abo.ts, lib/stripeWebhook.ts) ──────────────
  //
  // Der Abo-Zustand ist eine KOPIE dessen, was Stripe weiss — geschrieben
  // ausschliesslich vom Stripe-Webhook und vom Abgleich beim Oeffnen von /abo,
  // nie von einem Formular und nie vom Coach. Die Wahrheit liegt bei Stripe;
  // hier steht, was die Gates OHNE einen Stripe-Aufruf brauchen: Status, Ende
  // der bezahlten Periode, Plan. abo_bis ist die Absicherung gegen ausbleibende
  // Webhooks (Stripe wiederholt drei Tage, dann nicht mehr): danach laeuft der
  // Zugang von selbst aus, statt ewig weiterzugelten (lib/abo.ts, aboAktiv).
  // stripe_customer_id ist der Rueckweg vom Ereignis zum Konto, wenn die
  // Subscription kein userId-Metadatum traegt; je Athlet genau ein Kunde.
  stripeCustomerId: text("stripe_customer_id"),
  aboStatus: text("abo_status"),
  aboBis: timestamp("abo_bis", { withTimezone: true }),
  aboPlan: text("abo_plan"),
  aboKuendigt: boolean("abo_kuendigt").notNull().default(false),
  aboSubscriptionId: text("abo_subscription_id"),
  // Zeitpunkt des Stripe-Ereignisses, aus dem der Zustand stammt — ein
  // aelteres Ereignis, das spaeter ankommt, darf einen neueren Stand nicht
  // ueberschreiben (Stripe garantiert keine Reihenfolge).
  aboAktualisiertAm: timestamp("abo_aktualisiert_am", { withTimezone: true }),
  // Die Pause des Abos (lib/aboPause.ts, 03.11.2026): von wann bis wann der
  // Coach ruht. Ebenfalls eine KOPIE — die Wahrheit steht als Metadatum an
  // der Subscription (pause_ab, pause_bis), geschrieben vom selben Webhook.
  // Bleiben nach dem Ende stehen: an abo_pause_bis erkennt die Planpflege,
  // dass nach der Pause neu geplant werden muss.
  aboPauseAb: timestamp("abo_pause_ab", { withTimezone: true }),
  aboPauseBis: timestamp("abo_pause_bis", { withTimezone: true }),
  // ── FUNDAMENTPHASE (lib/fundament.ts, 11.11.2026) ────────────────────────
  //
  // Die Vorsichtsphase eines Einsteigers oder eines Wiedereinsteigers nach langer
  // Pause — mit Anfang, Kriterien und Ende (Fynns Trainingsdokument 11.4, R-86).
  // Bis dahin war "Wiedereinstieg" ein Wort im Gedaechtnis und "Einsteiger" ein
  // Level, das nie wieder geprueft wurde; ein Athlet blieb so rund sechs Monate in
  // der Vorsichtslogik. Hier steht der Stand strukturiert, geschrieben NUR ueber
  // updateAthleteProfile (Einrichtung, Werkzeug, Planpflege). NULL = nie eine
  // gespeichert; ein Einsteiger ohne Eintrag hat seine Phase ab der Einrichtung
  // (lib/fundament.ts fundamentEintragAus).
  fundament: jsonb("fundament").$type<FundamentEintrag>(),
  // ── GEMELDETE BESCHWERDEN (lib/beschwerden.ts, 15.11.2026) ───────────────
  //
  // Schmerz, Verletzung oder ein Warnzeichen, das der Athlet dem Coach meldet —
  // als Struktur mit Stufe und betroffenen Sportarten, nicht als Notiz im
  // Gedaechtnis. Daran haengt die Sperre der Planzeilen in jedem Schreibweg.
  // Geschrieben NUR ueber aendereBeschwerden (lib/repo.ts). NULL = nie eine gemeldet.
  beschwerden: jsonb("beschwerden").$type<Beschwerde[]>(),
  // ── DER LETZTE SPORTARTWECHSEL (lib/sportwechsel.ts, 16.11.2026) ─────────
  //
  // Wann sich die Sportarten zuletzt geaendert haben, was dabei wegfiel und was
  // dazukam. Fynns Delta vom 14.11.2026: ein Wechsel ist nie still — Kontingent und
  // Struktur werden neu abgeleitet, und was die abgelegte Sportart noch nennt
  // (Rahmenbedingungen, Gedaechtnis, Wettkampfkalender, Serien), steht als "von vor
  // dem Wechsel" im Kontext, statt weiter zu steuern. Eine eigene Spalte und nicht im
  // Wochenskelett: viele Athleten haben keins, und dessen Rueckfragen beantwortet die
  // naechste Vereinbarung am Skelett. Geschrieben NUR in updateAthleteProfile, nach der
  // Einrichtung. NULL = seit der Einrichtung kein Wechsel.
  letzterSportwechsel: jsonb("letzter_sportwechsel").$type<SportwechselEreignis>(),
  // ── DIE GELERNTE ERHOLUNGSFAEHIGKEIT (lib/erholungsfaehigkeit.ts, 17.11.2026) ──
  //
  // Wie schnell HRV und Ruhepuls nach harten Tagen zur eigenen Basis zurueckkehren
  // (Fynns Delta vom 14.11.2026, Steuergroessen). Geschrieben NUR von der Planpflege
  // (pflegeErholung), hoechstens einmal am Tag; gelesen ueber erholungWirksam, das einen
  // Stand ueber 14 Tage alt nicht mehr gelten laesst. NULL = nie gerechnet.
  erholung: jsonb("erholung").$type<ErholungEintrag>(),
  // ── DIE LAUFENDE MASSNAHME AUS DER LASTPRUEFUNG (lib/massnahmeHorizont.ts, R-128, 25.12.2026) ──
  //
  // Hat die Pruefung einmal Umfang herausgenommen, gilt das sieben Tage und wiederholt sich in
  // dieser Zeit nicht. Geschrieben NUR von lib/lastpruefungAblauf.ts; gelesen vom Coach (Kontext),
  // vom Netz im Neuaufbau und vom Ablauf selbst. NULL = noch nie.
  lastMassnahme: jsonb("last_massnahme").$type<LastMassnahme>(),
  // ── DER LANGZEITWERT FUER RUHEPULS UND HRV (lib/langzeitBasis.ts, R-129, 25.12.2026) ──
  //
  // Der Schnitt der letzten vier Wochen gegen den besten des letzten halben Jahres, dazu die eine
  // Nachricht, die deswegen hinausging. Geschrieben NUR von der Planpflege (lib/langzeitPflege.ts),
  // am Mittag; gelesen vom Coach (Kontext) und von der Analyse-Seite. NULL = nie gerechnet.
  langzeitBasis: jsonb("langzeit_basis").$type<LangzeitEintrag>(),
  // ── DIE AUFNAHME NEUER ATHLETEN (lib/aufnahme.ts, lib/kalibrierung.ts, 26.12.2026) ──
  //
  // Nur, was sonst nirgends hingehoert: die Rolle der Zweitsportart, Trainer ja oder nein, die
  // Beschwerden der letzten sechs Monate als ja/nein (der Text steht im Gedaechtnis), der erfragte
  // Umfang, die Nachfragen und was in der Kalibrierphase geschah. `ab` ist die Marke «neues Konto»:
  // NULL oder ohne `ab` heisst, das Konto war vor dem Einschalten eingerichtet. Dann gilt kein Tor,
  // keine Einschraenkung, keine Frage. Geschrieben ueber lib/repo.ts aendereAufnahme.
  aufnahme: jsonb("aufnahme").$type<AufnahmeEintrag>(),
  // ── VERFUEGBARKEIT JE FAHRTAG (lib/verfuegbarkeit.ts, 17.11.2026) ─────────
  //
  // Ob an einem Datum die Hauptsportart moeglich ist (MX: Strecke, Wetter, Motorrad,
  // Transport) — Fynns Delta: «Die Athletenangabe wird als Verfuegbarkeit im Kalender
  // gespeichert, nicht nur im Chat». Geschrieben von der Antwort auf die Rueckfrage zwei
  // Tage vorher und vom Werkzeug fuer die Einstellungen; vergangene Daten fallen beim
  // Schreiben weg. NULL = nichts angegeben.
  verfuegbarkeit: jsonb("verfuegbarkeit").$type<VerfuegbarkeitEintrag[]>(),
  // ── WOCHEN-ERNAEHRUNGSPLAN (lib/essplan.ts, 23.09.2026) ─────────────────
  //
  // An welchem Wochentag der Plan kommt: "Mo" … "So", "aus" = ausdruecklich
  // nein, NULL = nie gefragt. Drei Zustaende in EINER Spalte, weil sie genau
  // eine Frage beantworten ("will er ihn, und wann?") — ein boolean daneben
  // waere eine zweite Wahrheit, die bei jedem Umschalten mitlaufen muesste.
  // NULL ist dabei eine eigene Antwort: nur wer nie gefragt wurde, bekommt
  // das einmalige Angebot (lib/essplanRunde.ts).
  essplanVersandtag: text("essplan_versandtag"),
  // Was er isst und was nicht: Ernaehrungsform, Allergien, Abneigungen,
  // Budget, Kochzeit. JSONB wie performanceSettings — gelesen wird immer das
  // Ganze, und die Feldliste waechst eher, als dass sie schrumpft.
  ernaehrungVorlieben: jsonb("ernaehrung_vorlieben").$type<ErnaehrungVorlieben>(),
  // Was der letzte Plan-Lauf getan hat (erstellt / fehler mit Grund) und wann
  // das Angebot rausging. Sichtbar auf /ernaehrung und im Coach-Kontext:
  // ein gescheiterter Plan darf nicht still ausfallen.
  essplanSpur: jsonb("essplan_spur").$type<EssplanSpur>(),
  // Schreibt Sniixx nach dem Training eine Zeile in die Beschreibung der
  // Strava-Aktivitaet (lib/stravaBeschreibung.ts)? Der Schalter auf
  // /verbindungen, Vorgabe AN (entschieden am 28.09.2026). Hier und nicht in
  // connections.meta wie der Garmin-Uhrschalter: der Strava-Callback ersetzt
  // meta bei jedem Verbinden, und das Schreibrecht verlangt ein neues
  // Verbinden — ein "aus" waere genau dann verloren gegangen.
  stravaBeschreibungAn: boolean("strava_beschreibung_an").notNull().default(true),
});

/** Ernaehrungs-Angaben fuer den Wochenplan — die erlaubten Werte stehen in lib/essplan.ts. */
export type ErnaehrungVorlieben = {
  /** "alles" | "pescetarisch" | "vegetarisch" | "vegan". Fehlt = nie angegeben. */
  form?: string;
  /** Kennungen aus ALLERGIEN (lib/essplan.ts). */
  allergien?: string[];
  /** Weitere Unvertraeglichkeiten im Klartext. */
  allergienText?: string;
  /** Was er gar nicht mag, im Klartext. */
  abneigungen?: string;
  /** "knapp" | "mittel" | "grosszuegig" */
  budget?: string;
  /** "15" | "30" | "60" — Minuten Kochzeit pro Tag, grob. */
  kochzeit?: string;
  /**
   * "vorkochen" (Meal Prep: hoechstens einmal am Tag kochen, mittags
   * Vorgekochtes) | "frisch" (jeden Tag frisch kochen). Fehlt = vorkochen,
   * die Vorgabe seit dem 09.12.2026 (KOCHWEISEN in lib/essplan.ts).
   */
  kochweise?: string;
  /**
   * Fuer wie viele Personen eingekauft wird (1-6, fehlt = 1). Der Plan bleibt
   * auf den Athleten abgestimmt; Einkaufsliste und Mengen gelten fuer alle
   * (28.09.2026, wie in der Vorlage "Mengen auf 3 Personen hochgerechnet").
   */
  personen?: number;
};

export type EssplanSpur = {
  /** Zeitpunkt des letzten Laufs (ISO). */
  at?: string;
  /** "laeuft" = angestossen, noch nicht fertig (ein Plan dauert 1-3 Minuten). */
  status?: "erstellt" | "fehler" | "laeuft";
  /** Erster Tag des Zeitraums, um den es ging (ISO). */
  start?: string;
  /** Warum es nicht geklappt hat — im Klartext, wie er auf /ernaehrung steht. */
  grund?: string;
  /** Wie viele Versuche fuer diesen Starttag gescheitert sind (hoechstens zwei je Tag). */
  versuche?: number;
  /** Wann das einmalige Angebot rausging (ISO-Tag). */
  angebotAm?: string;
  /**
   * Die einmalige Frage vor dem naechsten Plan (09.12.2026, lib/essplanFrage.ts):
   * wann sie rausging (ISO-Tag) und fuer welchen Starttag sie fragte.
   */
  frageAm?: string;
  frageStart?: string;
  /**
   * Was beim naechsten Plan anders sein soll («Gaeste am Samstag»), vom Coach
   * mit manage_meal_plan (wunsch) gemerkt. Der naechste Plan liest ihn als
   * <wunsch> und leert ihn (null). `am` = ISO-Tag, an dem er gesagt wurde.
   */
  wunsch?: { text: string; am: string } | null;
};

export type EssplanMahlzeit = {
  art: "fruehstueck" | "mittag" | "abend" | "snack";
  gericht: string;
  /** Ungefaehre Portion in Alltagsmengen ("80 g Haferflocken, 200 g Skyr"). */
  portion: string;
  /** Geschaetztes Protein dieser Mahlzeit. */
  proteinG: number | null;
  /** Wann sie hingehoert, falls es darauf ankommt ("nach dem Training"). */
  zeitpunkt: string | null;
  /**
   * Die Mengen fuer ALLE, wenn mehr als eine Person mitisst ("240 g
   * Haferflocken, 900 ml Milch" bei dreien) — `portion` bleibt die des
   * Athleten. Fehlt bei Plaenen fuer eine Person und bei allen vor dem
   * 28.09.2026.
   */
  fuerAlle?: string | null;
  /**
   * "kochen" (heute am Herd oder im Ofen) | "vorgekocht" (an einem frueheren
   * Tag gekocht) | "ohne_kochen" (zusammenstellen, belegen, mischen). Fehlt
   * bei allen Plaenen vor dem 09.12.2026 und bei einem Tausch ohne Angabe.
   */
  zubereitung?: "kochen" | "vorgekocht" | "ohne_kochen";
};

export type EssplanTag = {
  datum: string;
  /** Ein Satz: worauf es an diesem Tag ankommt. */
  fokus: string;
  mahlzeiten: EssplanMahlzeit[];
  /**
   * Was an diesem Tag zusaetzlich fuer spaetere Mahlzeiten gekocht wird, mit
   * Menge und fuer welche ("Linsencurry, 3 Portionen: heute Abend, Di- und
   * Mi-Mittag"). Fehlt an Tagen ohne Vorkochen und vor dem 09.12.2026.
   */
  vorkochen?: string;
};

export type EssplanInhalt = {
  tage: EssplanTag[];
  einkaufsliste: { kategorie: string; artikel: { name: string; menge: string }[] }[];
  tipps: string[];
};

/**
 * Was GERECHNET wurde, bevor das Modell plante (lib/essplanGrundlage.ts).
 *
 * Mit dem Plan gespeichert, damit die Seite sagen kann, woher Proteinziel,
 * Energie und Trinkmenge kommen — und damit sie spaeter nicht aus einem
 * inzwischen geaenderten Trainingsplan neu gerechnet und anders angezeigt
 * werden als geplant.
 */
export type EssplanGrundlage = {
  proteinZielG: number | null;
  /** "aus deinen Ernährungszielen" / "1.8 g je kg Körpergewicht" */
  proteinHerkunft: string;
  tage: {
    datum: string;
    /** "Ruhetag", "Longrun 90 Min." — was an diesem Tag geplant war. */
    training: string;
    kcal: number | null;
    trinkenMinMl: number | null;
    trinkenMaxMl: number | null;
  }[];
  /** Angaben, die fuer eine Rechnung fehlten ("Gewicht"). */
  fehlend: string[];
  /**
   * Fuer wie viele Personen Einkaufsliste und Mengen gerechnet sind — so, wie
   * es beim Planen galt, nicht die heutige Einstellung. Fehlt = 1 (alle Plaene
   * vor dem 28.09.2026).
   */
  personen?: number;
  /**
   * Woher die Messwerte stammen, aus denen er entstand: Gewicht, Naechte und
   * Einheiten (Typ Quellen in lib/garminNennung.ts). Seite und PDF nennen Garmin
   * daraus. Fehlt bei Plaenen vor dem 23.12.2026.
   */
  quellen?: { garmin: string[]; andere: boolean };
};

export type WakeState = {
  date: string;
  sleepHours: number | null;
  sleepStatus?: string | null;
  /** Wann dieser Wert zuletzt beobachtet wurde (ISO). */
  seenAt: string;
  /**
   * Der Schlafwert, MIT DEM die Morgennachricht tatsaechlich rausging.
   *
   * Getrennt von `sleepHours`: das ist der laufend fortgeschriebene aktuelle
   * Wert, dieser hier friert den Stand zum Sendezeitpunkt ein. Ohne die
   * Trennung liesse sich gar nicht feststellen, DASS sich etwas geaendert hat —
   * beide Zahlen waeren immer gleich.
   *
   * Liegt bewusst hier statt in `sent_notifications`: die Tabelle hat keine
   * Nutzlast-Spalte, und dieses Feld ist ohnehin der Tageszustand des
   * Aufwachens. Kein Schema-Wechsel noetig (jsonb).
   */
  gemeldetStunden?: number | null;
  /** Wann diese Meldung rausging (ISO) — nur fuer die Diagnose. */
  gemeldetAm?: string | null;
  /** true = der Bericht ging ohne die Nacht raus; kommt sie noch, wird sie einmal nachgereicht (lib/nachtNachreichen.ts). */
  ohneNacht?: boolean;
  /** true = die Korrektur fuer diesen Tag ist bereits raus. */
  korrekturGesendet?: boolean;
};

// Tagesziele für den Ernährungsspeicher. Bewusst als JSONB (wie
// performanceSettings), da hier absehbar weitere Felder dazukommen
// (Ballaststoffe, Mikronährstoffe) ohne je eine Migration zu brauchen.
/**
 * Diagnose-Protokoll eines HINTERGRUND-Laufs (athleteProfiles.proactiveLastRun).
 *
 * Spiegelt ProactiveOutcome aus lib/proactive.ts — bewusst mit denselben
 * Zeichenketten, damit die Anzeige auf /admin nichts uebersetzen muss und ein
 * neuer Zustand nicht an zwei Stellen gepflegt werden will.
 *
 * `briefingGrund` ist das wichtigste Feld: dort steht im Klartext, WARUM heute
 * (noch) keine Morgennachricht kam — "Noch kein Schlafwert", "Morgenfenster
 * ist zu", "Daten nicht ladbar: ...". Genau diese Antwort fehlte, als der
 * Athlet meldete, er bekomme seit Tagen keine.
 */
export type ProactiveRunLog = {
  at: string;
  /**
   * Token-Verbrauch der proaktiven Modellaufrufe dieses Laufs, je Pfad.
   * Fuer den Chat steht das laengst in coach_last_turn; fuer Morgengruss,
   * Alarm, Naehrstoff-Hinweis und Post-Workout gab es NICHTS — die Aussage
   * "diese Pfade lesen nie aus dem Cache" war gerechnet, nicht gemessen.
   */
  tokens?: Record<string, { ein: number; cacheGelesen: number; cacheGeschrieben: number; aus: number }>;
  synced: boolean;
  /**
   * "wartet" = kommt heute noch. "verpasst" = Morgenfenster ist zu, heute
   * kommt garantiert nichts mehr — die beiden dürfen nicht denselben Namen
   * tragen, sonst sucht man auf /admin an der falschen Stelle.
   */
  briefing: "gesendet" | "wartet" | "verpasst" | "schon-gesendet" | "aus" | "ausgesetzt" | "fehler";
  briefingGrund: string;
  alarm: "gesendet" | "kein-alarm" | "wartet" | "schon-gesendet" | "uebersprungen";
  ernaehrung: "gesendet" | "nicht-faellig" | "schon-gesendet" | "fehler";
  ernaehrungGrund?: string;
  /** KI-Zweitmeinung zur Belastung — was der Lauf damit getan hat und warum. */
  zweitmeinung?: string;
  /** Screening-Angebot (RF-09 LEAF-Q, RF-10 Eisen): was dieser Lauf getan hat. */
  screening?: string;
  /** Geburtstagsgruss (lib/geburtstagsgruss.ts) — nur am Geburtstag gesetzt, "status (grund)". */
  geburtstag?: string;
  /** Sync-Anstoss (lib/syncAnstoss.ts) — nur gesetzt, wenn die Nacht nur ueber die Sync-App kommt und fehlt. */
  syncAnstoss?: string;
};

/**
 * KI-Zweitmeinung zur Belastung (athleteProfiles.kiZweitmeinung).
 *
 * `risiko` benutzt DIESELBEN Stufen wie OverloadVerdict.level — Anzeige und
 * Vergleich brauchen so keine Uebersetzung. `einverstanden` sagt, ob die
 * Analyse das gerechnete Urteil teilt; bei false steht die Abweichung
 * ausdruecklich im Kontext, und fuer harte Einheiten gilt die strengere der
 * beiden Einschaetzungen (das gerechnete Gate bleibt in jedem Fall
 * verbindlich — lib/gating.ts kennt diese Meinung gar nicht).
 */
export type KiZweitmeinung = {
  /** Ortsdatum des Athleten, fuer das die Analyse gilt (Tages-Dedup). */
  date: string;
  einverstanden: boolean;
  risiko: "ok" | "beobachten" | "reduzieren";
  /** Hoechstens 4 — mehr ist Zahlensalat, nicht Analyse. */
  befunde: { titel: string; begruendung: string }[];
  /** 1-2 Saetze fuer Kontext und Morgengruss. */
  kurztext: string;
  modell: string;
  erstelltAm: string;
};

// Diagnose-Protokoll eines Chat-Durchlaufs (athleteProfiles.coachLastTurn).
export type CoachTurnLog = {
  at: string;
  channel: "web" | "messenger";
  rounds: number;
  tools: string[];
  closingUsed: boolean;
  replyChars: number;
  error: string | null;
  // "max_tokens" heisst: die Antwort wurde mitten im Schreiben abgeschnitten
  // — bei einem Werkzeug-Aufruf ist der halbfertige Aufruf dann unbrauchbar
  // und es passiert gar nichts. Genau das war der Grund, warum eine ganze
  // Trainingswoche umzubauen scheiterte, während ein einzelnes Löschen ging.
  stopReason?: string | null;
  // Es wurde eine Plan-Absicht erkannt (lib/engines/planAbsicht.ts), das Modell
  // hat aber kein Werkzeug aufgerufen — also wurde einmal ausdruecklich
  // nachgefasst. Steht das haeufig hier, greift das Sicherheitsnetz oft und
  // das Chat-Modell ruft Werkzeuge zu selten von sich aus auf.
  nachgefasst?: boolean;
  /**
   * Warum nachgefasst wurde: "plan", "plan-behauptet", "essen-erzaehlt",
   * "essen-behauptet", "skelett", "gedaechtnis", "nachricht", "rpe",
   * "abgelehnt", "festgehalten" oder mehrere davon mit "+" (lib/engines/nachfassen.ts). Am
   * 29.10.2026 liess sich der Grund nur aus dem Code nachrechnen.
   */
  nachfassGrund?: string;
  /** Die Nachfass-Runde fand nichts zu tun, und die Antwort davor ging hinaus. */
  nachfassUnveraendert?: boolean;
  /**
   * Wie oft das Modell in diesem Zug das Werkzeug-Suchwerkzeug benutzt hat.
   *
   * ALTLAST seit dem 26.08.: das Nachladen ist entfernt, es gehen wieder alle
   * Werkzeuge mit, und ein Suchwerkzeug wird gar nicht mehr mitgeschickt. Der
   * Zaehler steht ab jetzt dauerhaft auf 0. Er bleibt im Typ, weil aeltere
   * Zeilen ihn noch tragen — neu geschrieben wird er nicht mehr.
   */
  suchen?: number;
  /**
   * Musste die Werkzeug-Runde nach einer Zeitueberschreitung wiederholt
   * werden? Steht das haeufig hier, ist der Anbieter am Limit — dann ist
   * nicht die Frist zu kurz, sondern der Kontext zu gross (die Abbruchquote
   * haengt bei DeepSeek/DeepInfra fast linear an der Eingabegroesse).
   */
  werkzeugWiederholung?: boolean;
  // Wie viele Modell-Anfragen diese EINE Athletennachricht tatsaechlich
  // ausgeloest hat, samt Token-Bilanz. Ohne das war von aussen nur die Zahl
  // der Schleifen-Runden sichtbar — der Athlet sah in der Abrechnung des Anbieters
  // aber drei Aufrufe, wo das Protokoll zwei Runden meldete, und die Differenz
  // liess sich nicht zuordnen. cacheRead/cacheWrite belegen ausserdem, ob das
  // Prompt-Caching in Produktion wirklich greift (Cache-Lesen kostet 10%).
  calls?: number;
  inputTokens?: number;
  cacheRead?: number;
  cacheWrite?: number;
  outputTokens?: number;
  /**
   * Was der Coach in diesem Zug gesehen hat — als STRUKTUR, nicht als Inhalt.
   *
   * Bis Phase 7 protokollierte dieses Feld Runden, Werkzeuge, Tokens und
   * Fehler, aber nicht den Kontext. Bei "der Bot hat X behauptet" liess sich
   * damit nicht unterscheiden, ob X im Kontext stand oder erfunden war — die
   * Frage, um die sich mehrere Fehlersuchen gedreht haben.
   *
   * WARUM NUR DIE STRUKTUR. Gemessen an echten Konten ist der volle Kontext
   * 17'700 bis 19'400 Zeichen, die Struktur rund 850 — Faktor 20. Wichtiger
   * als die Groesse: der Kontext enthaelt Gesundheitsdaten. Abschnittsnamen
   * und Laengen beantworten die eigentliche Frage ("war der Trainingsplan
   * drin, und wie lang?") ohne sie zu speichern.
   *
   * Aufbewahrung: es steht immer nur der LETZTE Zug hier, wie beim Rest
   * dieses Feldes. Es entsteht keine Historie.
   */
  kontext?: {
    /** Gesamtlaenge des Athletenkontexts in Zeichen. */
    zeichen: number;
    /** Ein Eintrag je "## Abschnitt", in der Reihenfolge des Kontexts. */
    abschnitte: { name: string; zeichen: number }[];
    /** Zahl der Plan-Tage, die im Kontext standen. */
    planTage?: number;
    /**
     * Stand die heutige Einheit als aufgezeichnet drin?
     *
     * Genau diese Zeile war der Kern einer Beschwerde: der Coach sagte
     * dreimal, die Einheit sei "noch nicht vorgeladen", waehrend sie mit
     * Dauer und Puls im Kontext stand.
     */
    heuteAufgezeichnet?: boolean;
  };
};

export type NutritionTargets = {
  // BASISWERTE für einen ruhigen Tag ohne nennenswertes Training. Der
  // tatsächliche Tagesbedarf steht in `day` und wird daraus abgeleitet.
  calories?: number;
  carbs?: number;
  protein?: number;
  fat?: number;
  // Kurze Begründung des Coaches, warum diese Zielwerte — wird auf
  // /ernaehrung angezeigt, damit die Zahlen nicht wie vom Himmel fallen.
  rationale?: string;
  // Das Protein hat der Coach im Chat ausdrücklich gesetzt (Werkzeug "set"), es ist
  // nicht erzeugt: dann hebt die Masters-Regel (R-83 Punkt 4, mastersProteinZiel in
  // lib/nutritionRules.ts) es nicht an. Eine Neuberechnung ("derive") nimmt es weg.
  proteinGesetzt?: boolean;
  // Bedarf für EINEN konkreten Tag. Nutzer-Feedback dazu war deutlich: "wenn
  // ich jetzt mehr gelaufen bin sollte ich mehr essen etc. also das ist von
  // tag zu tag unterschiedlich und sollte auch so berechnet werden."
  day?: NutritionDayTarget;
};

export type NutritionDayTarget = {
  date: string; // ISO YYYY-MM-DD (Europe/Zurich)
  calories: number;
  carbs: number;
  protein: number;
  fat: number;
  // Was an diesem Tag schon absolviert wurde und was noch aussteht — die
  // Grundlage der Berechnung, im Klartext, damit die Zahl nachvollziehbar ist.
  trainingSummary: string;
  rationale: string;
  // Fingerabdruck des Tagestrainings: ändert er sich (Einheit absolviert,
  // Plan angepasst), wird der Tagesbedarf neu berechnet statt stehen zu
  // bleiben.
  trainingKey: string;
};

// Watch-Push (lib/garminWorkouts.ts): die strukturierte Grundlage für ein auf
// die Garmin-Uhr gepushtes Workout — getrennt vom freien Prosa-Text in
// planned_workouts.detail. Bildet echte Garmin-Workouts nach (Warmup, ggf.
// wiederholter Hauptsatz, Cooldown/Recovery — siehe garmin-connect-sdks
// WorkoutStepInput), NICHT ein einzelner Block über die Gesamtdauer. Einheit
// je nach Zieltyp: bpm (heart_rate), Watt (power), Min/km (pace).
export type WatchStepTarget = { type: "heart_rate" | "power" | "pace"; min: number; max: number };
export type WatchSingleStep = {
  kind: "single";
  stepType: "warmup" | "interval" | "recovery" | "cooldown" | "rest";
  // Kurzname/Anweisung des Schritts, auf der Uhr sichtbar — bei Kraft-
  // Einheiten praktisch Pflicht ("Plank", "Liegestütze"), bei Laufschritten
  // optional nützlich ("Steigerung locker beginnen"). Nativ vom SDK
  // unterstützt (WorkoutExecutableStepInput.description).
  description?: string;
  // GENAU EINES von beiden muss gesetzt sein — garmin-connect-sdks
  // validateStep() wirft sonst ("must include durationSeconds or
  // distanceMeters" bzw. "must not include both"). Das JSON-Schema
  // (lib/watchStepSchema.ts) erzwingt das strukturell über getrennte
  // Zeit-/Distanz-Varianten; hier bleiben beide optional, weil der Typ auch
  // ältere DB-Zeilen abdeckt.
  durationMinutes?: number;
  distanceMeters?: number;
  /**
   * Der Schritt endet erst auf Tastendruck (Lap, am Schluss Stopp): das Rennen mit Zielpace, die Stationen am
   * HYROX (lib/renntag.ts). Eine Dauer oder Distanz daneben ist nur der Ersatz fuer Geraete, die das nicht
   * koennen; bildeAb (lib/uhr/abbildung.ts) nimmt eines von beiden weg.
   */
  offen?: true;
  target?: WatchStepTarget;
  /**
   * Kraft: Wiederholungen je Satz. Garmin beendet den Schritt dann nach
   * Wiederholungen statt nach Zeit (lib/uhr/garminKraft.ts); durationMinutes
   * bleibt als realistische Satzdauer fuer die Geraete, die keine
   * Wiederholungen kennen (.fit, Intervals.icu, Wahoo, COROS).
   */
  reps?: number;
  /** Kraft: Gewicht in kg, wenn genannt — steht auf der Uhr neben der Uebung. */
  gewichtKg?: number;
  /**
   * Kraft/Core/HIIT/Yoga: der reine Uebungsname ("Kniebeuge"), ohne Zahlen.
   * Fuer die Leseansicht auf /plan (lib/uhr/aufbau.ts) und den Garmin-Katalog;
   * `description` bleibt die Beschriftung auf der Uhr.
   */
  uebung?: string;
  /** Kraft/Core/HIIT/Yoga: kurzer Ausfuehrungshinweis ohne die Zahlen ("Knie über den Zehen"). */
  hinweis?: string;
  /**
   * Nur im Koppeltraining (lib/uhr/koppel.ts): die Sportart dieses Schritts,
   * wenn sie von WatchPlan.sport abweicht. Fehlt sie, gilt die der Einheit —
   * so bleibt jede Einheit mit einer Sportart, wie sie war.
   */
  sport?: WatchSport;
};
// Nur EINE Verschachtelungsebene — deckungsgleich mit garmin-connect-sdks
// WorkoutRepeatStepInput, das selbst auch nur WorkoutExecutableStepInput
// verschachtelt, keine weiteren Repeat-Blöcke.
export type WatchRepeatStep = {
  kind: "repeat";
  iterations: number;
  // Optionaler Blockname auf der Uhr (z.B. "Zirkel A", "Hauptsatz") —
  // nativ vom SDK unterstützt (WorkoutRepeatStepInput.description).
  description?: string;
  steps: WatchSingleStep[];
};
export type WatchStep = WatchSingleStep | WatchRepeatStep;

// Alle Trainingsarten, die als strukturiertes Workout auf die Uhr können —
// bewusst HIER (im persistierten Datenmodell) als einzige Quelle definiert,
// statt die Union in Tool-/Schema-Dateien mehrfach zu kopieren. Nur
// running/cycling/swimming kennt garmin-connect-sdk typisiert; alle anderen
// gehen über ein rohes Garmin-Payload, dessen sportTypeId zur Laufzeit aus
// Garmins EIGENER Sportarten-Liste aufgelöst wird (lib/garminSportTypes.ts)
// statt geraten zu werden.
// ── Tagesabschnitt (Abschnitt 8.4: zwei Einheiten am selben Tag) ───────────
//
// EINE Quelle fuer Werte UND Reihenfolge. Beides muss zusammen an einer Stelle
// stehen: die 8.4-Regel "die Prioritaets-Einheit findet zuerst am Tag statt"
// ist nur pruefbar, wenn "zuerst" ueberall dasselbe heisst.
export const WORKOUT_SLOTS = ["am", "ganztags", "pm"] as const;
export type WorkoutSlot = (typeof WORKOUT_SLOTS)[number];

export function istWorkoutSlot(v: unknown): v is WorkoutSlot {
  return typeof v === "string" && (WORKOUT_SLOTS as readonly string[]).includes(v);
}

/**
 * Sortierschluessel innerhalb eines Tages: morgens vor ganztags vor abends.
 *
 * Ein unbekannter Wert (Altbestand, manuelle DB-Korrektur) landet in der
 * Mitte statt zu werfen — dieselbe Vorsicht wie bei getCocktail, wo ein
 * ungeprueftes Nachschlagen einmal JEDE Seite mit einem 500 abstuerzen liess.
 */
export function slotReihenfolge(slot: string | null | undefined): number {
  const i = (WORKOUT_SLOTS as readonly string[]).indexOf(slot ?? "ganztags");
  return i < 0 ? 1 : i;
}

/** Kurzlabel fuer Anzeige und Kontext. Leer bei "ganztags" — dort gibt es nichts zu sagen. */
export function slotLabel(slot: string | null | undefined): string {
  return slot === "am" ? "morgens" : slot === "pm" ? "abends" : "";
}

// ── R-35: das dauerhafte Trainingsskelett ───────────────────────────────────
//
// Wochentag-Kuerzel exakt so, wie weekdayShortZurich (lib/time.ts) sie liefert —
// sonst trifft ein Skelett-Eintrag den Tag nie.
export const WOCHENTAGE = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"] as const;
export type Wochentag = (typeof WOCHENTAGE)[number];

/**
 * WAS der Tag strukturell traegt — NICHT die Intensitaetsklasse.
 *
 * Der entscheidende Punkt von R-35, und der Grund, warum hier nicht einfach
 * ein SessionTyp steht: die Regel sagt woertlich "Session-TYP-Zuweisung
 * (Abschnitt 1/4) DARIN EINSETZEN". Das Skelett ist der Behaelter, der
 * Session-Typ der Inhalt, den die Periodisierung woechentlich hineinlegt.
 *
 * Wuerde man den Typ speichern, widerspraeche das Skelett dem 3:1-Modell in
 * drei von vier Wochen: die Zyklustabelle (Abschnitt 1) erlaubt in Woche 1 bis
 * zu 5 HIT-Einheiten, in den Wochen 2-4 aber GENAU EINE. Ein gespeichertes
 * "Di: hit, Do: hit" muesste also meistens gebrochen werden — genau die
 * Erosion, gegen die R-35 geschrieben wurde.
 *
 * Preis dieser Entscheidung, offen benannt: sagt der Athlet "Di hart, Do
 * Schwelle", werden beide zu "schluessel". Welche der beiden diese Woche wie
 * hart ist, entscheidet dann Abschnitt 1 — nicht eine drei Monate alte
 * Bemerkung.
 */
export const SKELETT_ROLLEN = ["schluessel", "grundlage", "athletik", "ruhe", "fix"] as const;
export type SkelettRolle = (typeof SKELETT_ROLLEN)[number];

export type SkelettEintrag = {
  tag: Wochentag;
  /** Nur bei ZWEI Einheiten am selben Tag (8.4). Fehlt = die Einheit des Tages. */
  slot?: "am" | "pm";
  rolle: SkelettRolle;
  /** Bei Hybrid-Athleten: welche Sportart in diesem Slot. Eine SPORTS-id. */
  sport?: string;
  /** "Vereinstraining, 19:30" — landet im detail der erzeugten Einheit. */
  hinweis?: string;
  /**
   * R-61 (16.5.2): Ankereinheit — wird bei knapper Woche NIE gestrichen.
   * Hoechstens zwei je Skelett; nur fuer Trainings-Rollen (nicht ruhe/fix,
   * ein fremder Termin ist ohnehin unverschiebbar). Nur `true` wird gespeichert.
   */
  anker?: true;
  /**
   * Nur bei rolle "fix": der Athlet geht nach Lust hin ("Matchli (freiwillig)").
   * Ob der Termin in einer Woche im Plan steht, entscheidet die Planung — die
   * Normalisierung erzwingt ihn nicht (lib/planNormalize.ts fehlendeFixTermine),
   * sein Fehlen ist kein Fehler (lib/planSanity.ts), und als harter Tag zaehlt
   * er nur, wenn er im Plan steht (lib/planPruefKontext.ts). Verschoben wird er
   * trotzdem nie. Nur `true` wird gespeichert.
   */
  freiwillig?: true;
};

/** R-61: ein Eintrag der Streichreihenfolge zeigt auf einen Skelett-Eintrag. */
export type StreichEintrag = { tag: Wochentag; slot?: "am" | "pm" };

/**
 * Was an einem Wochentag NICHT stattfinden darf ("freitags nie Schwelle").
 *
 * R-35 (Fassung v5) nennt Ausschlussregeln ausdruecklich als eine Form der
 * wiederkehrenden Vereinbarung. Bewusst NICHT als weitere Rolle: eine Rolle
 * sagt, WAS an dem Tag passiert, und rolleZuSessionTyp muss daraus einen
 * Session-Typ machen koennen. "keine harte Einheit" ist aber keine Einheit,
 * sondern eine Schranke — der Tag bleibt sonst frei gestaltbar.
 *
 * "doppel" und "vormittag" kamen am 26.10.2026 dazu. Noe sagte "Di-Do keine
 * Doppeleinheiten" und "morgens Di-Fr kein Training" — beides gab es nur als
 * Satz im Gedaechtnis, und die Neuplanung legte am Dienstag trotzdem Kraft
 * morgens plus Ride nachmittags. Ein Satz in einem Kontext von 107'000 Tokens
 * ist keine Zusage (siehe lib/skeleton.ts oben); eine Schranke hier wird
 * gerendert, am Kontextende wiederholt und nach der Planung geprueft.
 */
// Seit dem 31.10.2026 auch Abmachungen, die vorher nur im Gedaechtnis standen
// und von der Planung ueberplant wurden (Analyse aller Chats): Alain "dienstags
// hoechstens 55-60 Min" (eine Woche spaeter wieder 80), Noe "nur Mo und Fr
// Ruhetag" (der Coach machte auch So frei), Sabrina "Ruhetag nur Di, Samstag
// 60 Min", Erich "harte Laeufe nicht morgens im Dunkeln".
export const AUSSCHLUSS_ARTEN = ["intensitaet", "doppel", "vormittag", "ruhetag", "intensitaetVormittag", "laenger", "kuerzer"] as const;
export type AusschlussArt = (typeof AUSSCHLUSS_ARTEN)[number];

export type SkelettAusschluss = {
  tag: Wochentag;
  /**
   * "intensitaet" = keine harte Einheit (hit/schwelle/wettkampf) an diesem Tag.
   * "doppel"      = hoechstens EINE Einheit, keine Doppeleinheit. Eine
   *                 gekoppelte Einheit ("Kraft, danach Ride") in EINER Zeile
   *                 ist eine Einheit.
   * "vormittag"   = nichts vor 12 Uhr: kein slot "am", keine Startzeit davor.
   * "ruhetag"     = an diesem Tag KEIN Ruhetag — seine Ruhetage sind andere.
   * "intensitaetVormittag" = keine harte Einheit vor 12 Uhr; lockere und Kraft
   *                 duerfen morgens bleiben.
   * "laenger"     = die Trainingszeit des Tages hoechstens `minuten`.
   * "kuerzer"     = die Trainingszeit des Tages mindestens `minuten`, wenn an
   *                 dem Tag trainiert wird.
   */
  was: AusschlussArt;
  /** Nur bei "laenger" und "kuerzer": die Grenze in Minuten, fuer alle Einheiten des Tages zusammen. */
  minuten?: number;
};

/**
 * Ein fester Termin des Skeletts faellt an EINEM Datum aus ("der Trainer hat
 * das Training morgen abgesagt"). Keine neue Rolle und keine Aenderung des
 * Skeletts — die Vereinbarung gilt weiter, nur dieser Tag nicht.
 *
 * Warum es das braucht (24.09.2026): der Coach setzte den Donnerstag auf
 * Ruhetag, weil der Trainer abgesagt hatte. Die naechste Neuplanung haengte
 * das Fussballtraining aus dem Skelett wieder an — es gab keinen Ort, an dem
 * "faellt aus" stand. Im JSONB des Skeletts, also ohne Migration.
 */
export type SkelettAusfall = {
  /** ISO-Datum des Ausfalls. */
  datum: string;
  tag: Wochentag;
  /** Nur bei zwei Eintraegen am Tag; fehlt = alle festen Termine des Tages. */
  slot?: "am" | "pm";
  /** "vom Trainer abgesagt" — fuer Kontext und Anzeige. */
  grund?: string;
};

/**
 * Eine vereinbarte WOCHENZAHL ("zwei Qualitaetsreize pro Woche", "mindestens
 * zwei Krafteinheiten", "diese Woche keine Kraft"). Die Skelett-Arten kennen
 * Wochentage, keine Wochen — eine Zahl pro Kalenderwoche war nur als Satz im
 * Gedaechtnis ausdrueckbar, und ein Satz im Gedaechtnis ist eine Bitte (siehe
 * lib/wochenvertrag.ts). Im JSONB des Skeletts, also ohne Migration.
 *
 * Ohne Regel gelten die Standardwerte je Sportart, Level und Zyklus; eine Regel
 * ersetzt sie. "bis" befristet sie (bis und mit diesem Tag) — "diese Woche keine
 * Kraft" vergisst sich damit von selbst.
 *
 * "vo2max" ist der Entwicklungsblock fuer Masters (R-83 Punkt 1, lib/masters.ts):
 * je Woche min..max VO2max-Formate mit Dosis, IMMER mit "bis" (3-6 Wochen).
 */
export type SkelettWochenregel = {
  /**
   * "sport": eine Abmachung ueber eine Sportart je Woche ("Rad 1x pro Woche, wenn es
   * drin liegt", Fynn 05.11.2026) — dann traegt `sport` die SPORTS-Kennung. Gezaehlt
   * im Wochenvertrag (lib/wochenvertrag.ts) wie Kraft und Qualitaet.
   *
   * "block": die Blockphase von Rad/MTB (lib/grundmodell.ts, 17.11.2026) — kein Zaehler,
   * sondern ein Zeitraum (ab, bis, grund; 4-12 Wochen), in dem das Blockmodell gilt.
   */
  typ: "kraft" | "qualitaet" | "vo2max" | "sport" | "block";
  /** Nur bei typ "sport": welche Sportart — die SPORTS-Kennung ("radsport") oder sein Wort ("Rudern", lib/freieSportart.ts). */
  sport?: string;
  /**
   * Nur bei typ "sport": "wenn es drin liegt" (Entscheid vom 17.11.2026). Eingeplant an einem
   * freien Tag (ein Ruhetag bleibt, der Wochenumfang reicht) oder an Stelle einer kurzen
   * lockeren Einheit, gleich lang; fehlt sie ohne Platz, ist das kein Befund — nur wenn Platz
   * gewesen waere (lib/wochenvertrag.ts sportPlatz).
   */
  weich?: true;
  min?: number;
  max?: number;
  /**
   * Gilt ab diesem Tag (ISO) — "ab naechster Woche zwei harte Einheiten". Ohne Angabe
   * sofort. Eine Woche zaehlt, sobald ein Tag von ihr im Zeitraum liegt.
   */
  ab?: string;
  /** Gilt bis und mit diesem Tag (ISO). Ohne Angabe dauerhaft. */
  bis?: string;
  grund?: string;
};

/**
 * Die Fundamentphase (lib/fundament.ts) — ein Eintrag, der aktuelle oder der
 * zuletzt beendete. Eine neue Phase ersetzt ihn.
 */
export type FundamentEintrag = {
  /** "einsteiger": echter Neuling. "wiedereinstieg": nach einer Pause ab 12 Wochen. */
  art: "einsteiger" | "wiedereinstieg";
  /** Erster Tag der Phase (YYYY-MM-DD, Zone des Athleten). */
  beginn: string;
  /** Woher der Beginn kommt. */
  quelle: "einrichtung" | "athlet" | "daten" | "betreiber";
  /** Wiedereinstieg: die Pause in Wochen, gesagt oder gemessen. */
  pauseWochen?: number | null;
  /** Begruendete Verlaengerungen — nie still: je Tag, bis wann und warum. */
  verlaengerungen?: { am: string; bis: string; grund: string }[];
  /** Seit wann ein Entscheid faellig ist, und warum ("sechs-monate", "zwoelf-monate", "nicht-messbar"). */
  entscheid?: { seit: string; grund: string } | null;
  /** Das Ende. Danach gilt die regulaere Steuerung. */
  ende?: { am: string; grund: "kriterien" | "entscheid" | "ohne-antwort" | "athlet" | "betreiber" | "level" } | null;
  /**
   * Bis zu diesem Tag ist keine Luecke in den Aufzeichnungen eine Pause: er hat gesagt, er habe
   * trainiert, nur nicht aufgezeichnet. Gilt fuer die Fundamentphase und den kurzen Wiedereinstieg
   * (lib/wiedereinstieg.ts). Eine Luecke danach zaehlt wieder.
   */
  ohnePauseBis?: string | null;
};

/**
 * Wie weit eine gemeldete Beschwerde das Training einschraenkt (lib/beschwerden.ts):
 *   "pause"      — keine Belastung in den betroffenen Sportarten, auch nicht locker,
 *   "locker"     — die Sportart ist wieder erlaubt, aber nur Grundlage: keine
 *                  Intensitaet, kein Test (der Wiedereinstieg nach einer Pause),
 *   "beobachten" — nichts gesperrt, der Coach fragt nach.
 */
export type BeschwerdeStufe = "pause" | "locker" | "beobachten";

/** Eine Meldung im Verlauf einer Beschwerde — was der Athlet an diesem Tag gesagt hat. */
export type BeschwerdeMeldung = {
  /** Tag der Meldung (YYYY-MM-DD, Zone des Athleten). */
  am: string;
  /** Die Stufe, die NACH dieser Meldung galt ("frei" = abgeschlossen). */
  stufe: BeschwerdeStufe | "frei";
  /** Schmerz bei Belastung, 0–10. */
  schmerzBelastung?: number;
  /**
   * Hat der Athlet die Zahl selbst genannt? (R-146, lib/wertBeleg.ts) Fehlt es, ist die Herkunft
   * unbekannt: bis zum 23.12.2026 trug der Coach auch geschaetzte Werte ein. Dann zitiert er sie
   * nie als Angabe des Athleten.
   */
  urheber?: "athlet";
  /** Am Morgen nach der Belastung gegenueber dem Vortag. */
  morgenDanach?: "besser" | "gleich" | "schlechter";
  /** Ist der Alltag (Gehen, Treppen) schmerzfrei? */
  alltagSchmerzfrei?: boolean;
  /** Ist ein einfacher Belastungstest (z. B. zehnmal einbeinig huepfen) schmerzfrei? */
  belastungstestSchmerzfrei?: boolean;
  notiz?: string;
};

/**
 * Eine gemeldete Beschwerde: Schmerz oder Verletzung ohne aerztliche Diagnose, oder
 * ein Warnzeichen (Atemnot, Brustschmerz, Herzstolpern, Schwindel).
 *
 * WARUM ES DIESE STRUKTUR BRAUCHT (15.11.2026): bis dahin stand eine Verletzung nur
 * als Notiz im Gedaechtnis. Der Coach sagte einem Athleten mit einer Wadenverletzung
 * "Laufen bleibt gestrichen, eher ein bis zwei Wochen", und im Plan standen fuenf
 * Tage spaeter VO2max-Intervalle, zwei Laeufe und ein Long Run — die Notiz aendert
 * keinen Plan und stoesst keine Neuplanung an. Was hier steht, sperrt Planzeilen im
 * Code (lib/beschwerden.ts wendeSperreAn), in jedem Schreibweg.
 */
export type Beschwerde = {
  /** Kurze Kennung, mit der der Coach den Eintrag nachfuehrt. */
  id: string;
  art: "schmerz" | "warnzeichen";
  /** Wo oder was, in den Worten des Athleten ("linke Wade"). Keine Diagnose. */
  ort: string;
  /** Betroffene Sportart-Familien (lib/sportFamilie.ts). Bei "warnzeichen" leer: es gilt fuer alle. */
  sportarten: string[];
  stufe: BeschwerdeStufe;
  /** Erster Tag der Beschwerde (YYYY-MM-DD). */
  seit: string;
  /** Seit wann die jetzige Stufe gilt (YYYY-MM-DD). */
  stufeSeit: string;
  /** Die Meldungen, aelteste zuerst. */
  verlauf: BeschwerdeMeldung[];
  /** Letzte Aenderung (Zeitstempel ISO) — daran erkennt die Planpflege, dass der Plan folgen muss. */
  geaendertAm: string;
  /** Abgeschlossen an diesem Tag (YYYY-MM-DD). Der Eintrag bleibt als Verlauf stehen. */
  ende?: string;
  endeGrund?: string;
  /** Nach dem Abschluss: ein Test in den betroffenen Sportarten fruehestens ab diesem Tag. */
  testAb?: string;
  /** An diesem Tag ging die Empfehlung zur Abklaerung hinaus (einmal je Beschwerde). */
  abklaerungEmpfohlenAm?: string;
  /** Wie oft die Stelle bis zu diesem Eintrag zurueckkam (lib/beschwerdeRueckkehr.ts rechnet es aus dem Verlauf). */
  rueckfaelle?: number;
  /** Seit diesem Tag wartet die Intensitaet auf eine Abklaerung (zweiter Rueckfall innert 8 Wochen). */
  abklaerungOffenSeit?: string;
  /** An diesem Tag hat der Athlet die Abklaerung durch eine Fachperson bestaetigt, mit dem Ergebnis in seinen Worten. */
  abgeklaertAm?: string;
  abgeklaertText?: string;
  /** Der laengste Lauf in den Wochen vor der Verletzung, in Minuten — bis dorthin fuehrt der Wiederaufbau. */
  laengsteVorherMin?: number;
};

/** Worueber eine feste Regel spricht (lib/festeRegeln.ts). */
export type RegelEinheit = "kraft" | "beinkraft" | "hart" | "lang" | "lauf" | "rad" | "schwimmen" | "mx" | "fussball" | "training";
/** Wo die Einheit gegenueber dem Bezug nie steht. */
export type RegelLage = "selberTag" | "tagDavor" | "tagDanach";

/** Wonach eine Einheit gesteuert wird (lib/fuehrendeVorgabe.ts). */
export type VorgabeGroesse = "puls" | "tempo" | "watt" | "gefuehl";

/** Ein Zeitfenster in seiner Woche: an diesen Tagen (sonst an allen), von wann bis wann ("HH:MM", Ortszeit). */
export type RegelFenster = { tage?: Wochentag[]; abUhr?: string; bisUhr?: string };

type SkelettRegelBasis = {
  /** Kennung aus dem Inhalt ("kraft-selberTag-mx") — daran hebt der Coach sie auf. */
  id: string;
  /** Kommt sie aus dem Plan seines Trainers? */
  von?: "trainer";
  /** Seit diesem Tag will er es anders als sein Trainer: die Regel gilt nicht mehr, steht aber als Abweichung da. */
  ausgesetzt?: string;
  /** Was der Athlet gesagt hat. */
  wortlaut?: string;
  /** Wann er es gesagt hat (YYYY-MM-DD). */
  am?: string;
  ab?: string;
  bis?: string;
};
/**
 * Eine feste Regel des Athleten, die der CODE bei jeder Planaenderung prueft (22.12.2026,
 * lib/festeRegeln.ts): eine Beziehung zwischen zwei Einheiten, Woerter, die in keiner Einheit
 * vorkommen, die eine Groesse, nach der er eine Art von Einheit steuert (24.12.2026), wie viele
 * Tage in Folge er etwas macht, dass nichts ohne Rueckfrage gekuerzt wird (R-127), oder wann er
 * das Geraet dafuer hat (R-131): `wann` leer heisst gar nicht, `mit` und `ausser` nennen Geraete.
 * `von`: die Regel kommt aus dem Plan seines Trainers.
 */
export type SkelettRegel =
  | (SkelettRegelBasis & { art: "paar"; einheit: RegelEinheit; bezug: RegelEinheit; lage: RegelLage })
  | (SkelettRegelBasis & { art: "ohne"; begriffe: string[]; in?: RegelEinheit })
  | (SkelettRegelBasis & { art: "vorgabe"; einheit: RegelEinheit; nur?: "locker" | "hart"; fuehrt: VorgabeGroesse })
  | (SkelettRegelBasis & { art: "folge"; einheit: RegelEinheit; hoechstens: number; danach?: "ruhe" | "locker" })
  | (SkelettRegelBasis & { art: "rueckfrage" })
  | (SkelettRegelBasis & { art: "fenster"; einheit: RegelEinheit; mit?: string[]; ausser?: string[]; wann: RegelFenster[]; ort?: string });

/** Wer eine Woche des Makroplans vorgibt. Fehlt es, haben Athlet und Coach sie im Gespraech abgemacht. */
export type MakroUrheber = "trainer" | "athlet";

/**
 * Eine Woche des abgemachten Makroplans (lib/makroplan.ts): "KW 1: 8 h, 2 Fahrtage, Grundlage".
 * Bis zum 22.12.2026 stand so ein Plan nur als Chatnachricht da und fiel nach vier Tagen aus
 * dem Blick des Modells. Seit R-127 traegt sie auch den Plan eines Trainers.
 */
export type SkelettMakroWoche = {
  /** Montag der Woche (YYYY-MM-DD). */
  montag: string;
  /** Trainingsstunden der Woche. */
  stunden?: number;
  /** Fahrtage (Motocross) der Woche. */
  fahrtage?: number;
  /** Die wichtigste Einheit der Woche, auf Wunsch mit Dauer und Wochentag. */
  anker?: { art: RegelEinheit; minuten?: number; tag?: Wochentag };
  /** Wie viele Einheiten je Art die Woche traegt. Motocross steht in `fahrtage`. */
  anzahl?: Partial<Record<RegelEinheit, number>>;
  von?: MakroUrheber;
  /** "Grundlage", "Belastung", "Entlastung", "Taper" … in den Worten der Abmachung. */
  schwerpunkt?: string;
  notiz?: string;
};

/** Woran eine Woche vom Makroplan abweicht: eine seiner Zahlen, der Anker oder eine Folge-Regel (ihre Kennung). */
export type MakroWas = "stunden" | "fahrtage" | "anker" | RegelEinheit | `folge-${RegelEinheit}`;
/** Eine Abweichung, die der Athlet ausdruecklich so wollte. Der Plan bleibt daneben stehen. */
export type MakroAbweichung = { montag: string; was: MakroWas; soll: number; ist: number; am: string; wortlaut?: string };

export type TrainingSkeleton = {
  eintraege: SkelettEintrag[];
  /** Feste Regeln des Athleten, siehe SkelettRegel. Optional lesen. */
  festeRegeln?: SkelettRegel[];
  /** Der abgemachte oder vorgegebene Makroplan, Woche fuer Woche. Optional lesen. */
  makroplan?: { am: string; wochen: SkelettMakroWoche[]; abweichungen?: MakroAbweichung[] };
  /** Einmalige Ausfaelle fester Termine (siehe SkelettAusfall). Optional lesen. */
  ausfaelle?: SkelettAusfall[];
  /** Ausschlussregeln. Fehlt bei allen Bestandsdaten — immer optional lesen. */
  ausschluesse?: SkelettAusschluss[];
  /**
   * R-61 (16.5.2): in welcher Reihenfolge Einheiten bei knapper Woche fallen
   * ("zuerst Fr pm, dann Mo, dann Fr am"). Eine VEREINBARUNG, keine
   * Tagesentscheidung. Anker und fixe Termine stehen nie darin.
   */
  streichreihenfolge?: StreichEintrag[];
  /** Vereinbarte Wochenzahlen (Kraft, Qualitaetsreize) — siehe SkelettWochenregel. Optional lesen. */
  wochenregeln?: SkelettWochenregel[];
  /** ISO-Zeitstempel. Belegt "gilt seit" und treibt planRefreshNeed. */
  gesetztAm: string;
  quelle: "chat" | "profil";
  /** Wortlaut der Vereinbarung, fuer die Anzeige auf /profil. */
  wortlaut?: string;
  /**
   * Was der letzte Sportartwechsel im Skelett entfernt oder offen gelassen hat
   * (Fynns Delta vom 14.11.2026: feste Termine der beendeten Sportart "zur Bestaetigung vorlegen statt
   * still weiterfuehren"). Geschrieben nur von updateAthleteProfile (lib/repo.ts,
   * skelettNachSportwechsel), gelesen ueber offeneSportBezuege (lib/skeleton.ts).
   * Jede neue Vereinbarung am Skelett (mergeSkelett) beantwortet ihn und laesst ihn
   * fallen; ein einmaliger Ausfall nicht.
   */
  sportwechsel?: SkelettSportwechsel;
};

export type SkelettSportwechsel = {
  /** ISO-Zeitstempel des Wechsels. */
  am: string;
  /** Feste Termine, die eine abgelegte Sportart nur ueber ihr Wort nennen ("Matchli") — sie bleiben, bis der Athlet etwas sagt. */
  offen: { tag: Wochentag; slot?: "am" | "pm"; sport: string; name: string }[];
  /** Feste Termine der abgelegten Sportart, die der Wechsel entfernt hat ("Di MX Technik"). */
  entfernt: string[];
  /**
   * Wochenzahlen von vor dem Wechsel, die er bestaetigen soll ("hoechstens eine harte
   * Einheit" galt neben dem Fussball): sie gelten weiter, bis er etwas sagt. Fehlt = keine.
   */
  regeln?: ("qualitaet" | "vo2max")[];
  /**
   * Das Skelett VOR der Folge von Wechseln (seit dem 30.11.2026, lib/skeleton.ts
   * skelettNachSportwechselFolge): kommt eine kurz abgelegte Sportart zurueck, kehrt zurueck,
   * was der Wechsel entfernt hat — Termine, Sportart der Eintraege, Wochenzahlen. Ohne den
   * Stand loeschte ein Ab- und wieder Ankreuzen auf /profil «Rad 1x pro Woche» fuer immer.
   * Ohne eigenen `sportwechsel.vorher` (keine Verschachtelung).
   */
  vorher?: TrainingSkeleton;
  /** Die Sportarten zum Stand `vorher` (Hauptsportart zuerst). */
  basis?: string[];
  /**
   * Fingerabdruck des Skeletts, wie der Wechsel es geschrieben hat (lib/skeleton.ts
   * skelettFingerabdruck, ohne Ausfaelle und ohne diesen Vermerk). Stimmt er nicht mehr, hat
   * jemand das Skelett inzwischen geaendert, und `vorher` gilt nicht mehr.
   */
  stand?: string;
};

/** Die gelernte Erholungsfaehigkeit (athlete_profiles.erholung, lib/erholungsfaehigkeit.ts). */
export type ErholungEintrag = {
  stufe: "niedrig" | "normal" | "hoch";
  /** Harte Tage mit Messung am Morgen danach. */
  faelle: number;
  /** Median der Tage, bis HRV und Ruhepuls wieder im eigenen Band liegen (0–3). */
  tageBisZurueck: number;
  /** Median des HRV-Abfalls am Morgen danach, in Prozent der Basis. */
  hrvAbfallProzent: number | null;
  /** Zuerich-Datum der Rechnung. */
  am: string;
};

/** Was die Lastpruefung herausgenommen hat (athlete_profiles.last_massnahme, lib/massnahmeHorizont.ts). */
export type LastMassnahme = {
  /** Hat sie am Plan etwas geaendert? Nur dann sagt das Dashboard «weniger Umfang bis …». */
  geaendert: boolean;
  /** Zuerich-Datum, an dem die Pruefung angeschlagen hat. */
  am: string;
  /** Der letzte Tag, an dem sie gilt. */
  bis: string;
  /** Der Grund als Satz fuer den Athleten, mit der Zahl, die auch in der App steht. */
  grund: string;
  /** Was am Plan geaendert wurde, in Worten — auch, dass nichts zu aendern war. */
  was: string;
};

/** Eine Vorliebe fuer die Texte des Coachs (athlete_profiles.text_vorlieben, lib/textVorlieben.ts). */
export type TextVorliebe = "trinkmengen" | "emojis";

/** Ein Vier-Wochen-Schnitt gegen den besten des letzten halben Jahres (lib/langzeitBasis.ts). */
export type LangzeitWert = { jetzt: number; basis: number };

/** Der Langzeitwert (athlete_profiles.langzeit_basis, lib/langzeitBasis.ts). */
export type LangzeitEintrag = {
  /** Zuerich-Datum der Rechnung. */
  am: string;
  /** null, wo die Tage mit einem Wert nicht reichen. */
  ruhepuls: LangzeitWert | null;
  hrv: LangzeitWert | null;
  /** Der laufende Anlass: wann er darauf angesprochen wurde und mit welchen Zahlen. */
  gemeldet: { am: string; ruhepuls: LangzeitWert | null; hrv: LangzeitWert | null } | null;
};

/** Die Aufnahme (athlete_profiles.aufnahme, lib/aufnahme.ts). Jeder Teil fehlt, solange er nicht beantwortet ist. */
export type AufnahmeEintrag = {
  /** ISO-Zeitpunkt des ersten Abschlusses mit den Pflichtfeldern. Fehlt er, ist es ein Bestandskonto. */
  ab?: string;
  /** Je Zweitsportart: will er dort besser werden, oder ist sie ein Ausgleich? */
  rollen?: Record<string, "ernsthaft" | "ausgleich">;
  /** Beschwerden oder laengere Krankheit in den letzten sechs Monaten. Nie der Text dazu. */
  beschwerden?: { antwort: "nein" | "ja"; springen?: boolean; am: string };
  trainer?: { ja: boolean; am: string };
  /** Minuten je Woche und Sportart in den letzten vier Wochen, wie er sie schaetzt. */
  umfang?: { minuten: Record<string, number>; am: string };
  /** Wann er Laenge, Essen und Trinkmengen bestaetigt hat (die Werte stehen in ihren Spalten). */
  vorliebenAm?: string;
  /** Was der Coach schon nachgefragt hat: je Feld wann zuletzt und wie oft. */
  fragen?: { feld: string; am: string; mal: number }[];
  /** Die Kalibrierphase (lib/kalibrierung.ts): gesetzte Tests und die Zusammenfassung am Ende. */
  kalibrierung?: { tests?: { sport: "lauf" | "rad"; datum: string; am: string }[]; zusammenfassungAm?: string };
};

/** Ein Tag, an dem die Hauptsportart moeglich ist oder nicht (athlete_profiles.verfuegbarkeit). */
export type VerfuegbarkeitEintrag = {
  datum: string;
  /** Kennung der Sportart, heute "mx". */
  sport: string;
  moeglich: boolean;
  grund: string | null;
  /** ISO-Zeitstempel der Angabe. */
  am: string;
  quelle: "frage" | "chat";
};

/**
 * Die Bestwerte einer Radeinheit ueber feste Dauern (activities.leistungskurve, lib/leistungskurve.ts).
 * Leere `bestwerte` heisst: geholt, aber kein brauchbarer Watt-Verlauf — die Pflege fragt nicht nochmal.
 */
export type Leistungskurve = {
  /** Beste Durchschnittsleistung in Watt je Dauer in Sekunden ("300", "1200", "3600"). */
  bestwerte: Record<string, number>;
  quelle: "garmin" | "strava" | "apple";
};

/** Der Kern eines Sportartwechsels: wann, was wegfiel, was dazukam. */
export type SportwechselKern = {
  /** ISO-Zeitstempel des Wechsels. */
  am: string;
  /** Sportarten, die wegfielen (Kennung aus SPORTS und Name). */
  abgelegt: { id: string; name: string }[];
  /** Sportarten, die dazukamen. */
  neu: { id: string; name: string }[];
};

/**
 * Der letzte Wechsel der Sportarten nach der Einrichtung (athlete_profiles.letzter_sportwechsel).
 *
 * Seit dem 30.11.2026 die NETTO-Aenderung einer Folge (lib/sportwechsel.ts sportwechselBuendeln):
 * Wechsel kurz nacheinander zaehlen zusammen, gemessen an den Sportarten vor dem ersten. Wer auf
 * /profil Radsport ab- und wieder ankreuzt, hat keinen Wechsel — vorher stand danach 28 Tage lang
 * «Neu dazu: Radsport» im Auftrag jedes Neuaufbaus.
 */
export type SportwechselEreignis = SportwechselKern & {
  /** Die Sportarten vor dem ersten Wechsel der Folge. Fehlt bei Bestandsdaten: dann beginnt der naechste Wechsel eine neue Folge. */
  basis?: string[];
  /** Der Wechsel, der vor der Folge galt — er gilt wieder, wenn die Folge netto nichts aendert. */
  davor?: SportwechselKern | null;
  /**
   * Nur solange ein Schreiben der Sportarten das Wochenskelett ganz geleert hat: sein Stand vor
   * der Folge, mit den Sportarten davor und dem Zeitpunkt des Schritts (lib/skeleton.ts
   * skelettNachSportwechselFolge). Sonst traegt ihn der Vermerk im Skelett. Eigener Zeitpunkt,
   * weil auch ein reiner Tausch von Haupt- und Zweitsportart das Skelett leeren kann (die
   * Blockphase gilt nur mit Rad/MTB als Hauptsportart) — dann gibt es keinen Wechsel, und der
   * Kern bleibt leer (`sportwechselLaeuft` uebergeht ein Ereignis ohne Kern).
   */
  skelettFolge?: { vorher: TrainingSkeleton; basis: string[]; am: string } | null;
};

/** Ein Segment eines Rennresultats (16.5.1): Zeit, Perzentil im Feld (Top-x %, kleiner = besser), Penalty. */
export type RennSegment = {
  name: string;
  sek: number;
  /** Top-x % des Feldes aus der Ergebnisliste. Fehlt = kein Feldvergleich. */
  perzentil?: number;
  /** Kassierte Penalty in Sekunden an dieser Station. */
  penaltySek?: number;
  /** Die daraus abgeleitete Technikregel ("Knie beruehrt den Boden, jedes Mal"). */
  technikregel?: string;
};

/** R-60/R-65: was am Wettkampf an Renn-Daten haengt. Jeder Teil einzeln setzbar. */
export type WettkampfDaten = {
  resultat?: { gesamtSek?: number; segmente: RennSegment[]; erfasstAm: string };
  /** 16.5.1 Punkt 3: Zielzeit = Summe der Komponenten-Ziele, je mit Massnahme; als Spanne (Ziel + Stretch). */
  zeitbudget?: {
    zielSek: number;
    stretchSek?: number;
    /** deltaSek > 0 = so viele Sekunden schneller als im Resultat. */
    komponenten: { name: string; deltaSek: number; massnahme: string }[];
    erfasstAm: string;
  };
  /** 16.5.5 / R-64: die vorab fixierten Entscheidungen. */
  taktik?: { punkte: { art: "pacing" | "satzplan" | "technik" | "transition" | "sonstiges"; text: string }[]; fixiertAm: string };
  /** R-155: was der Athlet fuer den Renntag selbst abgemacht hat (lib/renntag.ts). Fehlt etwas, gilt der Normalfall. */
  renntag?: {
    /** Was auf die Uhr kommt. Ohne Angabe nur das Einlaufen. */
    uhr?: "einlaufen" | "zielpace" | "ganz" | "nichts";
    /** Zielpace in Sekunden je Kilometer, `vonSek` ist das schnellere Ende. */
    zielPace?: { vonSek: number; bisSek: number };
    /** "HH:MM". Am Rennen gab es sonst keine Uhrzeit: races.date ist nur ein Tag. */
    startzeit?: string;
    gesetztAm: string;
  };
};

/**
 * Wie die letzte Streckensuche ausging (lib/streckenSuche.ts).
 *
 * "laeuft" ist zugleich die Reservierung: ein bedingtes UPDATE setzt es, und
 * nur wer es setzen konnte, sucht. Ohne sie suchte ein Kalender-Wettkampf bei
 * jedem Abgleich neu, und zwei gleichzeitige Anstoesse zahlten doppelt.
 */
export type StreckenSuchStand = {
  am: string;
  ergebnis: "laeuft" | "gespeichert" | "nur_eckdaten" | "unpassend" | "ungeprueft" | "nichts" | "fehler";
  /** Klartext: was gefunden wurde und warum es (nicht) passt. */
  hinweis: string | null;
};

/**
 * Eckdaten einer Wettkampfstrecke (AUFTRAG-STRECKE-UND-HOEHENMETER.md,
 * Phase 2): was der Veranstalter angibt oder der Athlet genannt hat — auch
 * dann, wenn es keine Streckendatei gibt. Alles optional, weil die Zeile
 * auch nur den Suchvermerk tragen kann.
 */
export type WettkampfEckdaten = {
  distanzKm?: number | null;
  hmAuf?: number | null;
  hmAb?: number | null;
  hoechsterPunktM?: number | null;
  /** "veranstalter" = von dessen Seite, belegt; "athlet" = im Gespraech genannt. */
  herkunft?: "veranstalter" | "athlet";
  /** Die Seite, auf der die Zahlen stehen. */
  url?: string | null;
  /** Wann die Zahlen gesetzt wurden (ISO). */
  stand?: string;
  suche?: StreckenSuchStand;
};

export const WATCH_SPORTS = [
  "running",
  "cycling",
  "swimming",
  "walking",
  "hiking",
  "strength",
  "cardio",
  "hiit",
  "yoga",
  "pilates",
  "rowing",
  "elliptical",
  "other",
] as const;
export type WatchSport = (typeof WATCH_SPORTS)[number];

export type WatchPlan = {
  sport: WatchSport;
  steps: WatchStep[];
  /**
   * Tag (YYYY-MM-DD), an dem der Bulk-Push diese Struktur wegen eines
   * Befunds (lib/uhrStrukturTreue.ts, lib/uhr/strukturPruefung.ts) neu gebaut hat. Der Bulk baut hoechstens
   * EINMAL neu — sonst kostete eine Struktur, die beide Modelle nicht besser
   * hinbekommen, bei jedem Lauf zwei Modellaufrufe. Der bewusste Einzel-Push
   * baut immer neu.
   */
  nachgebaut?: string;
  /**
   * Ein Satz fuer den Athleten, worum es in der Einheit geht — aus derselben
   * Erzeugung wie die Schritte (lib/watchStepGen.ts). Steht auf /plan ueber
   * dem Aufbau, statt des ganzen Coach-Textes (lib/uhr/aufbau.ts).
   */
  kurz?: string;
  /**
   * Gesetzt, wenn auf der Uhr der ehrliche Ersatz steht: EIN Block ueber die
   * geplante Dauer, weil keine fehlerfreie Schrittfolge zustande kam
   * (lib/uhr/strukturPruefung.ts vereinfachterPlan). Der Wert ist der Grund,
   * fuer den Hinweis auf /plan. Seit dem 07.11.2026 — vorher ging die
   * fehlerhafte Struktur trotzdem auf die Uhr.
   */
  vereinfacht?: string;
  /**
   * Wer die Schritte gebaut hat (R-135): der Code aus dem Plantext (lib/uhr/bauplan.ts), oder ein Modell,
   * wenn der Text dafuer nicht reicht. Gezaehlt auf /admin/technik. Fehlt bei Strukturen von vor dem 25.12.2026.
   */
  quelle?: "code" | "modell";
  /** Die Schritte sind nur der Rahmen (Motocross, Renntag): was darin zu tun ist, steht im Text der Einheit. */
  nurRahmen?: true;
  /** Der Plan ist fuer einen Renntag gebaut (lib/renntag.ts): nur Einlaufen, nur das Rennen, oder alles. */
  renntag?: "einlaufen" | "zielpace" | "ganz";
  /** Name auf der Uhr, wenn er nicht der Titel der Einheit ist: dort steht nur das Einlaufen, im Plan das Rennen. */
  titel?: string;
};

export type ZoneCeilings = { z1Max?: number; z2Max?: number; z3Max?: number; z4Max?: number };
/**
 * Ein Geraet und was es zeigt (lib/messbar.ts, R-125, seit dem 23.12.2026). `versatzProzent`:
 * so viel weniger (−) oder mehr (+) zeigt es als der Leistungsmesser, an dem die Schwelle bestimmt ist.
 */
export type Geraet = {
  sport: "rad" | "lauf";
  name?: string;
  ort?: "drinnen" | "draussen";
  misst?: ("watt" | "tempo" | "puls_brustgurt" | "puls_handgelenk" | "kadenz" | "nichts")[];
  versatzProzent?: number;
  seit: string;
};
export type Pulsmessung = { womit: "brustgurt" | "handgelenk"; seit?: string };
/** Ein neuer Schwellenwert, der auf eine Rueckfrage wartet (lib/schwellenPruefung.ts, seit dem 23.12.2026). */
export type SchwelleOffen = {
  wert: number;
  /** Der Wert, der bis zur Klaerung gilt. Aendert er sich, ist die Frage erledigt. */
  vorwert: number | null;
  /** Wann die Frage entstand (ISO-Zeit): bestaetigen kann er erst mit einer Nachricht danach. */
  seit: string;
  quelle: "test" | "garmin" | "apple";
  protokoll?: string;
  grund: string;
};
export type PerformanceSettings = {
  ftpWatts?: number;
  lthrRide?: number;
  lthrRun?: number;
  strydCpWatts?: number;
  thresholdPaceMinPerKm?: number;
  customZones?: { ride?: ZoneCeilings; run?: ZoneCeilings };
  // Uhr-Workouts (lib/garminWorkouts.ts) bevorzugen Watt-Ziele (FTP fürs Rad,
  // Stryd CP fürs Laufen) vor Puls/Pace, wenn die passende Schwelle bekannt
  // ist und die Uhr/der Sensor das unterstützt. Vom Nutzer UND vom Coach
  // (update_performance_settings-Tool) änderbar.
  preferPowerTargets?: boolean;
  /** 16.5.4: Hyrox-Division — bestimmt die Renngewichte (lib/hyrox.ts). Ohne Wert gilt Open. */
  hyroxDivision?: "open" | "pro";
  // Welche Werte zuletzt AUS GARMIN uebernommen wurden (lib/garminMetrics.ts
  // uebernehmeSchwellenwerte). Nur so laesst sich "der Athlet hat das selbst
  // eingetragen" von "wir haben es aus Garmin geholt" unterscheiden — sonst
  // muesste man entweder jeden belegten Wert fuer immer einfrieren (dann
  // veraltet Garmins laufend angepasste FTP) oder jeden ueberschreiben (dann
  // ist der selbst getippte Wert weg). Faellt das Feld weg, gilt jeder Wert
  // als manuell: der sichere Fehler.
  __garmin?: Record<string, number>;
  /**
   * Dasselbe fuer Apple Health (lib/healthkit/stammdaten.ts): welche FTP wir
   * zuletzt aus HKQuantityTypeIdentifierCyclingFunctionalThresholdPower
   * geschrieben haben. Nur dieser Wert darf von Apple nachgezogen werden.
   */
  __apple?: Record<string, number>;
  /**
   * Werte, die der Athlet trotz eines Hinweises «Schwellen pruefen» bestaetigt hat
   * (lib/schwellenWiderspruch.ts, seit dem 17.11.2026): Feld -> Wert bei der Bestaetigung.
   * Solange der Wert gleich bleibt, kommt der Hinweis nicht wieder.
   */
  __bestaetigt?: Record<string, number>;
  /**
   * Mit welchem Protokoll FTP und Schwellenpace zuletzt getestet wurden (lib/thresholds.ts
   * TEST_PROTOKOLLE), samt dem Wert, den der Test ergab: schreibt ein anderer Weg die Schwelle
   * neu (Formular, Garmin, Apple), gilt das Protokoll nicht mehr (protokollDerSchwelle), ohne
   * dass jeder Weg es loeschen muss. Fynns Delta vom 14.11.2026: pro Athlet dasselbe Protokoll.
   */
  ftpProtokoll?: { protokoll: string; wert: number };
  /** `faktor` seit dem 23.12.2026: womit gerechnet wurde. Ohne ihn galt beim 20-min-Lauftest noch 0.98. */
  paceProtokoll?: { protokoll: string; wert: number; faktor?: number };
  /** Neue Werte, die auf eine Rueckfrage warten, je Feld (lib/schwellenPruefung.ts). */
  __offen?: Record<string, SchwelleOffen>;
  /**
   * Werte, die der Coach dem Athleten gegenueber selbst falsch genannt hat (lib/schwellenZweifel.ts,
   * R-133 e): Feld -> der Wert, um den es ging, und der Tag. Mit einem neuen Wert oder seiner
   * Bestaetigung (`__bestaetigt`) ist der Zweifel erledigt, ohne dass ihn jemand loescht.
   */
  __zweifel?: Record<string, { wert: number; am: string }>;
  /** Was seine Geraete zeigen, samt Versatz (lib/messbar.ts). Gesetzt vom Coach auf seine Aussage. */
  geraete?: Geraet[];
  /**
   * Womit er den Puls misst, je Sportart (lib/pulsPruefung.ts, R-130). Gesetzt vom Coach auf seine
   * Aussage. Ein eigenes Feld, weil `geraete.misst` alles nennt, was ein Geraet zeigt: «Laufen mit
   * Brustgurt» hiesse dort, dass er kein Tempo sieht. `seit` nur bei einem neuen Gurt.
   */
  pulsmessung?: { lauf?: Pulsmessung; rad?: Pulsmessung };
  /**
   * Die Tests mit Protokoll, aelteste zuerst, hoechstens zwoelf (lib/fortschrittspfad.ts): daran misst
   * der Fortschrittspfad eines Ziels ohne Wettkampfdatum, ob der Athlet im Pfad liegt. Geschrieben
   * nur vom Werkzeug fuer die Schwellen, wenn ein Wert aus einem Test mit Protokoll kommt.
   */
  testVerlauf?: { datum: string; feld: "ftpWatts" | "thresholdPaceMinPerKm"; wert: number; protokoll: string; faktor?: number }[];
};

// provider: "strava" | "garmin" | "whoop" | "oura" | "apple_health" | "telegram" | "whatsapp"
export const connections = pgTable(
  "connections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    accessTokenEnc: text("access_token_enc"),
    refreshTokenEnc: text("refresh_token_enc"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    externalId: text("external_id"),
    meta: jsonb("meta").$type<Record<string, unknown>>(),
    connectedAt: timestamp("connected_at", { withTimezone: true }).notNull().defaultNow(),
    // Für Auto-Sync beim Öffnen des Dashboards (app/page.tsx): verhindert,
    // dass jeder Seitenaufruf einen neuen API-Call an Strava/Whoop/Oura
    // auslöst — nur wenn älter als ein paar Minuten, siehe lib/sync.ts.
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
  },
  (t) => [
    unique("connections_user_provider_unique").on(t.userId, t.provider),
    // Webhooks (Strava owner_id, WHOOP user_id) suchen die Verbindung ueber
    // den Anbieter-Schluessel, nicht ueber den Athleten — getUserIdByExternalId.
    index("connections_provider_external_idx").on(t.provider, t.externalId),
  ],
);

// ── Kalender ────────────────────────────────────────────────────────────────
//
// WARUM EINE EIGENE TABELLE: "connections" ist UNIQUE(userId, provider) — es
// gibt also genau EINE Google-Verbindung pro Athlet. Ein Google-Konto hat aber
// mehrere Kalender (privat, Arbeit, Familie, Feiertage), und der Athlet soll
// pro Kalender entscheiden koennen, ob der Coach ihn sehen darf. Das laesst
// sich in der Verbindungszeile nicht abbilden.
//
// Eine Zeile = ein Kalender bei einem Anbieter. Die Zugangsdaten bleiben in
// "connections", hier steht nur, WAS es gibt und was davon freigegeben ist.
export const calendars = pgTable(
  "calendars",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** "google_calendar" | "microsoft_calendar" | "apple_calendar" | "caldav" | "ics_feed" */
    provider: text("provider").notNull(),
    /**
     * ZUSAETZLICH an die Verbindung gebunden, nicht nur an den Provider-Namen:
     * wird Google getrennt, raeumt Postgres die Kalender und deren Termine per
     * Cascade mit ab. Kein Aufrufer muss daran denken — und genau daran ist in
     * diesem Projekt schon einmal etwas haengengeblieben (eine geloeschte
     * Aktivitaet, die beim naechsten Sync zurueckkam).
     */
    connectionId: uuid("connection_id")
      .notNull()
      .references(() => connections.id, { onDelete: "cascade" }),
    /** Die Kennung beim Anbieter (Google-Kalender-ID, Graph-ID, CalDAV-URL, Feed-URL). */
    externalId: text("external_id").notNull(),
    name: text("name").notNull(),
    /** Zeitzone des Kalenders laut Anbieter — fuer die Ganztags-Umrechnung. */
    timezone: text("timezone"),
    /** Laesst der Anbieter hier ueberhaupt schreiben (Rolle owner/writer)? */
    writable: boolean("writable").notNull().default(false),
    /**
     * DARF DER COACH DIESEN KALENDER LESEN — bewusst standardmaessig NEIN.
     *
     * Der Kalender ist die sensibelste Quelle in diesem Projekt: Arzttermine,
     * Bewerbungsgespraeche, Firmeninterna. Bisher ging es um Schlaf und
     * Laufkilometer. Ein Standard auf "ja" wuerde beim Verbinden sofort JEDEN
     * Termin in den KI-Kontext spuelen, bevor der Athlet auch nur hinschauen
     * konnte.
     *
     * WICHTIG UND IN DER OBERFLAECHE ZU NENNEN: Google und Microsoft erteilen
     * das Zugriffsrecht im Zustimmungsbildschirm fuer ALLE Kalender auf
     * einmal. Diese Einstellung ist also eine Filterung IN UNSEREM CODE, keine
     * Beschraenkung beim Anbieter. Deshalb muss sie an genau EINER Stelle
     * durchgesetzt werden (lib/repo.ts) — ein vergessener Lesepfad hebt sie auf.
     */
    readEnabled: boolean("read_enabled").notNull().default(false),
    /**
     * ZWEITE, GETRENNTE Freigabe: duerfen Titel und Ort mitgeschickt werden?
     * Ebenfalls standardmaessig NEIN, und zwar aus zwei Gruenden, die beide
     * schwerer wiegen als der Komfort:
     *
     * 1. Der Betreff einer Einladung wird von DRITTEN geschrieben. Das waere
     *    die erste fremdverfasste Textquelle in diesem Projekt — bisher stammt
     *    jeder Text vom Athleten selbst. Er landete in einem Kontext mit
     *    dreizehn Werkzeugen, davon sieben schreibenden. Eine Laengengrenze
     *    hilft nicht: eine Anweisung passt in achtzig Zeichen.
     * 2. Vertraulichkeit gegenueber Dritten. "Kuendigungsgespraech Meier" oder
     *    "Onkologie Kontrolle" ginge in jeden Modellaufruf, auch in die
     *    Morgennachricht, die der Athlet gar nicht angestossen hat. Das kann
     *    er fuer die genannten Personen nicht allein abnicken.
     *
     * Fuer den eigentlichen Zweck — freie Fenster finden, mehrtaegige
     * Abwesenheit erkennen — reicht die reine Struktur ohnehin.
     */
    includeTitles: boolean("include_titles").notNull().default(false),
    /**
     * Schreibt der Coach die Trainings hierhin? Hoechstens EIN Kalender pro
     * Athlet — sonst stuende dieselbe Einheit mehrfach im Kalender.
     * Erzwungen in der Anwendung, nicht per Constraint: ein partieller Unique
     * ueber (userId) WHERE write_target waere zwar moeglich, macht aber das
     * Umschalten zu einer Zwei-Schritt-Operation mit Zwischenzustand.
     */
    writeTarget: boolean("write_target").notNull().default(false),
    /**
     * IST DAS EIN WETTKAMPFKALENDER? Direkt vom Nutzer eingefordert: er hat ein
     * eigenes .ics-Abo fuer seine Fussballmatches ("FC Taegerig"), und dessen
     * Termine sollen "direkt in die Planung mit einfliessen".
     *
     * WARUM DAS EINE EIGENE EINSTELLUNG BRAUCHT und die Stichwort-Erkennung
     * (lib/engines/wettkampf.ts) nicht reicht: die Termine eines Vereinsabos
     * heissen "FC Taegerig - FC Wohlen". Da steht weder "Match" noch "Rennen"
     * noch eine Distanz drin — die Erkennung kann dort per Konstruktion nichts
     * finden, egal wie gut sie ist. Sagt der Athlet dagegen einmal "dieser
     * Kalender enthaelt meine Wettkaempfe", ist JEDER Termin darin einer, und
     * es braucht ueberhaupt keine Erkennung mehr.
     */
    raceSource: boolean("race_source").notNull().default(false),
    /**
     * A/B/C-Vorgabe fuer die Termine DIESES Kalenders (10.2: A = volles Taper,
     * B = leichtes, C = aus dem Training heraus). Bewusst pro Kalender statt
     * pro Termin: ein Vereinsabo enthaelt Woche fuer Woche dieselbe Art von
     * Spiel. Der Athlet kann einen einzelnen Termin danach jederzeit
     * hochstufen — eine geaenderte Prioritaet wird beim naechsten Abruf NICHT
     * ueberschrieben (siehe uebernehmeKalenderWettkaempfe).
     */
    racePriority: text("race_priority").notNull().default("C"),
    /**
     * Sportart der Termine DIESES Kalenders. NULL = die Hauptsportart des
     * Athleten (bisheriges Verhalten).
     *
     * WARUM NOETIG (gemessen, 14.08.2026): der Import schrieb hart
     * `profil.sport`, deshalb trugen 14 Fussballmatches aus einem Vereinsabo
     * die Sportart "laufsport". Ein Vereinsabo enthaelt Woche fuer Woche
     * dieselbe Sportart — sie gehoert an den Kalender, nicht an den Termin.
     *
     * Zugelassen ist nur, was der Athlet auch im Wettkampf-Formular waehlen
     * kann: seine Haupt- und Zweitsportarten. Sonst liesse sich ueber den
     * Kalender eine Sportart setzen, die er ueber sein eigenes Formular nicht
     * setzen koennte.
     */
    raceSport: text("race_sport"),
    /**
     * Fortschrittsmarke des Anbieters fuer den inkrementellen Abruf
     * (Google syncToken, Microsoft deltaLink, CalDAV sync-token/CTag).
     * Ohne sie muesste jeder Lauf das ganze Fenster neu holen.
     */
    syncToken: text("sync_token"),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    /** Letzter Fehler im Klartext — sonst ist ein stiller Ausfall unsichtbar. */
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("calendars_user_provider_external_unique").on(t.userId, t.provider, t.externalId)],
);

// Zwischengespeicherte Termine der FREIGEGEBENEN Kalender.
//
// WARUM ZWISCHENSPEICHERN statt bei Bedarf abzurufen: der Coach-Kontext wird
// bei jeder Nachricht gebaut, die proaktiven Laeufe haben ein 60-Sekunden-
// Budget, und ein Live-Abruf ueber mehrere Kalender passt dort nicht
// zuverlaessig hinein. Dieselbe Begruendung wie bei activities.garminDetail.
//
// WAS BEWUSST NICHT GESPEICHERT WIRD: Beschreibung, Notizen, Teilnehmer,
// Anhaenge, Konferenzlinks. Fuer den einzigen Zweck — erkennen, dass der
// Athlet unterwegs oder ganztaegig belegt ist — reichen Titel, Zeitraum, Ort
// und Verfuegbarkeitsstatus. Alles darueber hinaus waere Preisgabe ohne
// Gegenwert, und es ginge an ein Sprachmodell.
export const calendarEvents = pgTable(
  "calendar_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    calendarId: uuid("calendar_id")
      .notNull()
      .references(() => calendars.id, { onDelete: "cascade" }),
    /** Termin-Kennung beim Anbieter — macht den Abgleich idempotent. */
    externalId: text("external_id").notNull(),
    /**
     * Datum und Uhrzeit BEWUSST als Text in Ortszeit, nicht als Zeitstempel.
     *
     * Grund ist der teuerste Off-by-one dieses Themas: bei ganztaegigen
     * Terminen ist das Ende laut RFC 5545 EXKLUSIV — ein Termin am 10.08. hat
     * DTEND 11.08. Wer das als Zeitstempel ablegt, rechnet jede Abwesenheit
     * einen Tag zu lang, und beim Zurueckrechnen in eine Zeitzone kippt der
     * Tag zusaetzlich. Hier wird EINMAL beim Einlesen begradigt und danach nie
     * wieder gerechnet — dieselbe Entscheidung wie bei activities.date.
     */
    startDate: text("start_date").notNull(),
    /** "HH:MM" — null bei ganztaegig. */
    startTime: text("start_time"),
    /** INKLUSIV: der letzte Tag, an dem der Termin tatsaechlich liegt. */
    endDate: text("end_date").notNull(),
    endTime: text("end_time"),
    /** Ganztaegig ist das staerkste Reise-/Ferien-Signal. */
    allDay: boolean("all_day").notNull().default(false),
    /**
     * Belegt der Termin die Zeit? Zusammengefasst aus Googles `transparency`
     * bzw. Microsofts `showAs` — busy, oof und tentative gelten als belegt,
     * free nicht. Ein als "frei" markierter Ganztagestermin ist meist ein
     * Geburtstag oder Feiertag und keine Abwesenheit.
     */
    busy: boolean("busy").notNull().default(true),
    /**
     * Nur befuellt, wenn calendars.includeTitles gesetzt ist UND der Athlet
     * selbst Organisator/Ersteller ist — sonst null. Begruendung dort.
     * Gleiches gilt fuer den Ort: auch er wird vom Einladenden geschrieben.
     */
    title: text("title"),
    location: text("location"),
    /**
     * Von UNS geschrieben (ein gespiegeltes Training)? Dann darf er NICHT als
     * fremder Termin gelesen werden — sonst haelt der Coach seinen eigenen
     * Eintrag fuer eine Verpflichtung und plant darum herum.
     */
    ownedByUs: boolean("owned_by_us").notNull().default(false),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("calendar_events_calendar_external_unique").on(t.calendarId, t.externalId),
    // Gelesen wird je Athlet ueber ein Datumsfenster (Kontext, Tagesachse,
    // Reise-Erkennung: start_date <= bis AND end_date >= von); der Unique-Index
    // oben hilft dabei nicht, er beginnt mit dem Kalender.
    index("calendar_events_user_range_idx").on(t.userId, t.startDate, t.endDate),
  ],
);

export const activities = pgTable(
  "activities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: text("date").notNull(), // ISO YYYY-MM-DD
    /**
     * Wann die Einheit begonnen hat — als ORTSZEIT des Athleten.
     *
     * ── WARUM TEXT UND NICHT timestamptz ───────────────────────────────────
     *
     * Was hier steht, ist eine Wanduhrzeit ohne Zone: Garmin liefert
     * "2026-08-30T08:28:54.0", Strava "…Z" — und beide MEINEN die Ortszeit am
     * Trainingsort. Als timestamptz wuerde Postgres den einen Wert als
     * Serverzeit und den anderen als UTC deuten und beide umrechnen. Genau
     * dieselbe Einheit laege danach je nach Quelle Stunden auseinander.
     *
     * Als Text bleibt die Wanduhrzeit erhalten, und der einzige Leser
     * (planStunde in lib/plan.ts) liest die Stunde aus der ZEICHENKETTE statt
     * ueber new Date().getHours() — damit haengt die Zuordnung nicht mehr an
     * der Zeitzone des Servers.
     *
     * ── WER SIE FUELLEN DARF ───────────────────────────────────────────────
     *
     * NUR Quellen, die eine Ortszeit liefern: Garmin (startTimeLocal) und
     * Strava (start_date_local). WHOOP, Polar und Apple Health liefern
     * ABSOLUTE Zeitstempel — die gehoeren hier nur hinein, wenn sie vorher in
     * die Zone des Athleten umgerechnet wurden. Bis dahin bleibt das Feld dort
     * bewusst leer: ein falscher Wert waere schlimmer als keiner, denn er
     * kippt die AM/PM-Zuordnung lautlos.
     *
     * Manuell erfasste Einheiten haben keine — der Tag faellt dann wie bisher
     * auf "Zuordnung unsicher" zurueck, statt zu raten.
     */
    startedAt: text("started_at"),
    title: text("title").notNull(),
    type: text("type").notNull(), // "Lauf" | "Rad" | "Kraft" | ...
    distanceKm: real("distance_km").notNull().default(0),
    durationMin: integer("duration_min").notNull().default(0),
    /**
     * Gesamtzeit in Minuten, wo die Quelle sie neben der Bewegungszeit liefert. Bis zum
     * 23.12.2026 fuellte sie nur Strava (elapsed_time); seither schreibt sie niemand
     * (lib/stravaGrenze.ts), die Rechnung bleibt fuer eine Quelle, die sie kennt. Nur fuer den Wochenumfang
     * (lib/wochenumfang.ts umfangsMinuten): Stopps zaehlen bis zu einem Viertel der
     * Bewegungszeit mit, sonst sank der Plan eines Stadtfahrers Woche fuer Woche, weil die
     * Planzeile die ganze Dauer meint (Migration 0124, 17.11.2026). null = unbekannt.
     */
    gesamtMin: integer("gesamt_min"),
    avgHr: integer("avg_hr"),
    avgPaceMinPerKm: real("avg_pace_min_per_km"),
    source: text("source").notNull(), // "Strava" | "Garmin" | "Manuell"
    externalId: text("external_id"), // für idempotenten Sync (z.B. Strava activity id)
    coachNote: text("coach_note"),
    // Reservierung gegen doppelte Post-Workout-Nachrichten: mehrere Auslöser
    // (Dashboard-Aufruf, Aktivitäts-Cron, manueller Sync-Button) können
    // gleichzeitig laufen und lasen bisher alle dieselben unkommentierten
    // Zeilen, bevor eine davon coach_note geschrieben hatte — live belegt
    // durch SECHS Nachrichten innerhalb von 9 Sekunden für dieselbe Einheit.
    // Wer hier zuerst atomar schreibt, gewinnt; ein abgestürzter Lauf gibt die
    // Reservierung nach CLAIM_TIMEOUT_MS wieder frei (siehe lib/repo.ts).
    coachNoteClaimedAt: timestamp("coach_note_claimed_at", { withTimezone: true }),
    // Subjektives Belastungsempfinden 1-10 (Session-RPE). Laut Abschnitt 5.3
    // des Referenzdokuments die einzige validierte Belastungsmetrik, die ohne
    // Wearable funktioniert — und für Einsteiger DIE primäre Steuergrösse.
    // Bisher gab es dafür schlicht kein Feld, obwohl das Framework durchgehend
    // damit argumentiert (RPE-Trend als drittes Injury-Risk-Kriterium, 5.4).
    // Kommt vom Athleten selbst, über den Coach (log_training).
    rpe: integer("rpe"),
    /**
     * Woher das RPE stammt (R-146, Migration 0130, lib/rpePruefung.ts RpeQuelle): 'chat', 'knopf',
     * 'uhr', 'app' oder 'bestaetigt'. Null = unbekannt (alles von vor dem 23.12.2026). Nur ein Wert,
     * den der Athlet selbst genannt hat, darf der Coach als seine Angabe zitieren.
     */
    rpeSource: text("rpe_source"),
    // Wie es sich angefühlt hat, in seinen eigenen Worten — oft aussagekräftiger
    // als jede Zahl ("Beine schwer ab km 15").
    feeling: text("feeling"),
    /**
     * Welche Messwerte der Athlet von Hand korrigiert hat.
     *
     * ── WARUM DAS NÖTIG IST ────────────────────────────────────────────────
     * `upsertActivities` schreibt distanceKm und durationMin bei JEDEM Sync
     * blind neu (kein COALESCE — der Gerätewert gilt dort als Wahrheit). Ohne
     * dieses Feld wäre eine Korrektur wie "Strava sagt 12 km, es waren aber 14"
     * beim nächsten Abruf wieder weg, und der Coach hätte etwas bestätigt, das
     * Minuten später nicht mehr stimmt.
     *
     * Ein Array von Spaltennamen statt eines Booleans: der Athlet korrigiert in
     * aller Regel EINEN Wert, und der Rest soll weiter vom Gerät kommen —
     * verschiebt sich später die Distanz, ist die Pause trotzdem noch aktuell.
     *
     * Nur von log_training 'update' gesetzt. Leer/null = alles kommt vom Gerät.
     */
    manualFields: jsonb("manual_fields").$type<string[] | null>(),
    // ── Leistung (Watt) ─────────────────────────────────────────────────────
    //
    // Diese Werte lagen in JEDER Strava-Antwort, die wir ohnehin abrufen, und
    // in Garmins Detailabruf, den wir ohnehin machen — gelesen wurden sie nie,
    // weil unsere Typdeklaration sie schlicht nicht aufführte. Die Lücke war
    // also unsere, nicht die der Quelle.
    //
    // Eigene Spalten statt eines jsonb (anders als garminDetail): es sind vier
    // Skalare, die JEDE Quelle liefern kann und über die man aggregieren will
    // (Bestwert über Wochen, Schnitt pro Block). Im jsonb wären sie nur pro
    // Zeile lesbar — und für Strava gäbe es dort ohnehin keinen Platz.
    //
    // SPORTNEUTRAL: hier liegen Radwatt UND Laufwatt (Stryd/Garmin Running
    // Power, bei einem echten Konto 300-370 W je Lauf). Die Spalte sagt nicht,
    // wogegen ein Wert zu messen ist — das entscheidet die Sportart der Zeile
    // (Rad: ftpWatts, Laufen: strydCpWatts), an EINER Stelle in
    // lib/sportreihe.ts. Wer hier ohne Sportart-Filter aggregiert, mischt
    // 310-W-Laeufe in die Rad-Reihe (07.09.2026, /analytics).
    avgWatts: integer("avg_watts"),
    maxWatts: integer("max_watts"),
    /**
     * Normalized/weighted Power — der Wert, der bei wechselnder Leistung
     * (Intervalle, Wind, Anstiege) die tatsächliche Belastung beschreibt.
     * Für Trainingslast relevanter als der reine Durchschnitt.
     */
    normalizedWatts: integer("normalized_watts"),
    /**
     * GEMESSEN oder GESCHÄTZT — das entscheidende Feld, nicht ein Detail.
     *
     * Strava liefert `average_watts` auch für Räder OHNE Leistungsmesser: dann
     * ist der Wert aus Geschwindigkeit, Steigung und angenommenem Gewicht
     * gerechnet und kann deutlich danebenliegen. `device_watts: true` heisst
     * "echter Messwert". Ohne diese Unterscheidung würde eine Schätzung im
     * Coach-Kontext wie eine Messung aussehen — genau die Sorte stiller
     * Unwahrheit, an der dieses Projekt schon zweimal hängengeblieben ist
     * (Ruhepuls-Näherung, vorläufiger Schlafwert).
     *
     * null = die Quelle sagt nichts dazu (z.B. Garmin: dort gibt es Watt nur
     * mit echtem Messer, ein Schätzwert existiert gar nicht).
     */
    deviceWatts: boolean("device_watts"),
    /**
     * Gemessene Kalorien der Einheit (Gesamt, wie das Geraet sie meldet).
     *
     * EINE Spalte fuer alle Quellen, aus demselben Grund wie die Watt-Spalten:
     * der einzige Leser ist berechneTdee (ueber lib/redsZufuhr.ts und
     * lib/nutritionStore.ts), und der ist quellen-agnostisch — "gemessen
     * schlaegt geschaetzt" gilt fuer Polar genauso wie fuer Garmin. Ohne Wert
     * rechnet der Bedarf mit der MET-Schaetzung, die an 25 echten Einheiten im
     * Mittel 34 % daneben lag. Von Strava holen wir ihn nicht (lib/stravaGrenze.ts).
     * Garmins Wert steht zusaetzlich im jsonb (garminDetail.kalorien) und wird
     * beim Detailabruf hierher gespiegelt; der Altbestand kam per Migration
     * 0091.
     *
     * NICHT verwechseln mit `kilojoules` (mechanische Arbeit bei
     * Radfahrten mit Leistungsmesser) — das ist eine andere Groesse.
     */
    calories: integer("calories"),
    /**
     * Hoehenmeter der Einheit, bergauf — EINE Spalte fuer alle Quellen
     * (AUFTRAG-STRECKE-UND-HOEHENMETER.md, Phase 1).
     *
     * Derselbe Weg wie `calories`: Strava liefert den Wert in der Liste, die
     * wir ohnehin abrufen (`total_elevation_gain`) — er wurde bis zum
     * 23.09.2026 weggeworfen, ein Athlet mit reinem Strava-Konto hatte damit
     * NULL Hoehenmeter, obwohl er auf ein Trailrennen hin trainierte. Garmin,
     * Apple Health und COROS tragen ihn im Detail (garminDetail.hoehenmeter)
     * und werden beim Detailabruf hierher gespiegelt; der Altbestand kam per
     * Migration 0106.
     *
     * BEWUSST NICHT ins garmin_detail fuer Strava: die Zusammenfuehrung
     * (mergeDuplicateActivities) uebernimmt das Detail der Zweitquelle nur,
     * wenn die Basis keins hat. Ein Strava-Teilobjekt `{hoehenmeter}` haette
     * bei einem Athleten mit Strava vorn in der Quellen-Reihenfolge Garmins
     * volles Detail (Zonen, Runden, Trainingseffekt) verdraengt.
     */
    elevationGainM: integer("elevation_gain_m"),
    /**
     * Hoehenmeter bergab. Heute nur von Garmin (Detail-Uebersicht) und COROS
     * (FIT-Session); Strava und Apple Health liefern keinen Abstieg. Bei einer
     * Runde ist er praktisch gleich dem Aufstieg, bei einer Strecke von A nach
     * B nicht — deshalb eigene Spalte statt Annahme. Gebraucht wird er fuer
     * die Bergab-Last (Phase 4 des Auftrags).
     */
    elevationLossM: integer("elevation_loss_m"),
    // ── Garmins Detailansicht dieser einen Einheit (Typ GarminActivityDetail) ──
    // Maximalpuls, Kalorien, Höhenmeter, Trittfrequenz, Trainingseffekt,
    // Zonen-Minuten, Runden, Wetter, Kraftsätze, Leistungszonen — heute alles
    // ungelesen bzw. nur live im Gespräch abrufbar (siehe lib/garminCatalog.ts,
    // Gruppe "Einheit im Detail").
    //
    // WARUM EINE jsonb-SPALTE UND NICHT ZWÖLF EINZELNE: die Werte stammen aus
    // SECHS verschiedenen Garmin-Endpunkten, sind je nach Sportart teils gar
    // nicht vorhanden (Kraftsätze nur bei Kraft, Leistungszonen nur mit
    // Wattmesser), und drei davon sind selbst Listen (Runden, Zonen, Sätze) —
    // als Spalten wären das Untertabellen. Garmin erweitert seine Antworten
    // ausserdem laufend; jede neue Kennzahl bräuchte sonst eine Migration.
    // Gleiche Begründung wie bei health_metrics.sleep_detail und
    // garmin_metrics.payload.
    //
    // WARUM DAS HIER LANDET UND NICHT LIVE GEHOLT WIRD: diese Werte ändern
    // sich nach dem Training nie wieder. Genau einmal beim ersten Erfassen
    // holen und speichern schont Garmins INOFFIZIELLE Schnittstelle (deren
    // Anti-Bot-System in diesem Projekt schon nach zwei schnellen Versuchen
    // zugeschlagen hat) und macht Auswertungen über Wochen überhaupt erst
    // möglich — live abgerufen wäre jeder Wert nach dem Gespräch wieder weg.
    garminDetail: jsonb("garmin_detail").$type<GarminActivityDetail>(),
    // Wann der Detailabruf zuletzt VERSUCHT wurde — bewusst getrennt von
    // garminDetail, denn beide Nullzustände bedeuten Verschiedenes:
    //   Zeitstempel null            → noch nie versucht, also holen.
    //   Zeitstempel gesetzt, Detail null → versucht und fehlgeschlagen (oder
    //     Garmin hat nichts geliefert), also NICHT bei jedem Sync erneut
    //     versuchen. Ohne dieses Feld liefe eine dauerhaft fehlschlagende
    //     Einheit in jeden Durchlauf und würde das Rate-Limit für alle
    //     anderen mit aufbrauchen.
    garminDetailAt: timestamp("garmin_detail_at", { withTimezone: true }),
    /**
     * MX-spezifische Messwerte dieser Einheit (R-55/R-56, 16.4.6/16.4.8):
     * Griffkraft je Hand, RPE-Subscores, gefahrener Baustein.
     *
     * Kommt vom Athleten ueber log_training, nie von einem Geraet — deshalb
     * eine eigene Spalte statt garmin_detail. Typ: MxMessung.
     */
    mxMessung: jsonb("mx_messung").$type<MxMessung>(),
    // Seit dem 23.12.2026 schreibt und liest das niemand mehr (lib/stravaGrenze.ts).
    // Die Spalten fallen mit einer spaeteren Migration: erst der Code, dann der Drop.
    stravaSegments: jsonb("strava_segments").$type<StravaSegmentErgebnis[]>(),
    stravaSegmentsAt: timestamp("strava_segments_at", { withTimezone: true }),
    /**
     * Verlauf INNERHALB der Einheit (Puls, Distanz, Leistung, Trittfrequenz, Hoehe
     * je Zeitscheibe): aus HealthKit, Health Connect oder der Datei der Uhr
     * (Garmin, COROS).
     *
     * Haengt an der Aktivitaet und NICHT in healthkit_samples, weil er dort
     * dem Rohwert-Verfall unterlaege (ROH_FRIST_HOCHFREQUENZ_TAGE, heute 7):
     * die Ausfuehrungs-Engine (lib/execution.ts — VI, Drift, EF) ist der
     * einzige Leser, der Sekundenaufloesung braucht, und sie liest innerhalb
     * eines Workouts. Also lebt der Verlauf so lange wie die Einheit selbst.
     */
    workoutSeries: jsonb("workout_series").$type<WorkoutVerlauf>(),
    /**
     * Die Bestwerte einer Radeinheit ueber feste Dauern (15 s, 1, 5, 20, 60 Min) und der
     * Abfall nach 2 Stunden — fuer das Limiter-Profil (lib/limiter.ts, Fynns Delta vom
     * 14.11.2026). Eine eigene Spalte, nicht im garmin_detail: auch Strava liefert sie,
     * und ein Strava-Teilobjekt im Detail verdraengte beim Zusammenfuehren Garmins volles
     * Detail. Nur mit echtem Leistungsmesser. NULL = nicht gerechnet.
     */
    leistungskurve: jsonb("leistungskurve").$type<Leistungskurve>(),
    /**
     * Die aufgezeichnete Strecke als kodierte Polyline (lib/route.ts).
     *
     * WARUM NICHT ALS PUNKTLISTE: eine Stunde mit 1 Hz sind 3'600 Punkte, als
     * JSON rund 140 KB je Einheit. Kodiert sind es 5-8 Byte je Punkt, nach der
     * Ausduennung auf 10-m-Raster rund 10 KB fuer einen 12-km-Lauf. Bei 500
     * Einheiten ist das der Unterschied zwischen 5 MB und 70 MB — und die
     * ganze Datenbank ist heute 53 MB gross.
     *
     * NULL heisst "nicht abgerufen ODER keine Spur aufgezeichnet" — beides ist
     * fuer die Anzeige derselbe Fall (es gibt nichts zu zeichnen). Ob ein
     * Abruf stattgefunden hat, steht in garminDetailAt.
     */
    route: jsonb("route").$type<Route>(),
    /**
     * Was Sniixx in die Beschreibung DIESER Strava-Aktivitaet geschrieben hat
     * (lib/stravaBeschreibung.ts) — nur an Zeilen mit source 'Strava', denn
     * nur die gibt es bei Strava.
     *
     * Der genaue Text steht hier, weil wir unseren Block beim Aendern oder
     * Entfernen nur daran wiedererkennen: die Beschreibung gehoert dem
     * Athleten, und was er oder eine andere App dazugeschrieben hat, fassen
     * wir nie an. NULL = nie bearbeitet.
     */
    stravaBeschreibung: jsonb("strava_beschreibung").$type<StravaBeschreibungStand>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  // NULL externalId (manuell erfasste Aktivitäten) kollidiert nie — Postgres
  // behandelt jedes NULL in einer Unique-Constraint als eigenständig.
  (t) => [
    unique("activities_user_external_unique").on(t.userId, t.externalId),
    // Praktisch jede Abfrage geht ueber (Athlet, Datum absteigend): getActivities,
    // Soll-Ist, Trainingslast, Tagesachse. Bis zum 15.09.2026 gab es dafuer
    // keinen Index — bei ~850 Zeilen ein Seq Scan je Seitenaufruf, und die
    // Tabelle ist die zweitschnellst wachsende.
    index("activities_user_date_idx").on(t.userId, t.date),
  ],
);

/**
 * Zeitreihen einer Einheit, wie die Sync-App sie aus HealthKit schneidet oder
 * lib/corosFit.ts sie aus der Datei der Uhr liest. `reihen` ist nach Kennung
 * geordnet ("heartRate", "distance" in Metern je Scheibe, "power", "cadence",
 * "altitude" in Metern ueber Meer); jede Reihe hat einen Eintrag je Zeitscheibe im
 * Abstand `schrittSek` ab `startAt`, null = keine Messung in dieser Scheibe.
 */
export type WorkoutVerlauf = {
  schrittSek: number;
  startAt: string;
  reihen: Record<string, (number | null)[]>;
  /**
   * Was die Uhr sonst noch laufend misst (Bodenkontakt, Schrittlaenge, Atmung ...,
   * Kennungen in lib/fitWerte.ts), in einem groeberen Raster. Getrennt, damit die
   * Leser von `reihen` nichts davon merken.
   */
  zusatz?: { schrittSek: number; reihen: Record<string, (number | null)[]> };
};

/**
 * Stand der Strava-Beschreibung einer Aktivitaet (activities.strava_beschreibung).
 *
 *   laeuft       ein Lauf schreibt gerade (reserviert; nach 10 Minuten wieder frei)
 *   geschrieben  unser Block steht auf Strava — genau `text`
 *   entfernt     der Athlet hat ihn entfernen lassen; der automatische Lauf
 *                schreibt hier nie wieder
 *   fehler       Strava hat abgelehnt; nach drei Versuchen aufgegeben
 *   weg          die Aktivitaet gibt es bei Strava nicht mehr (404)
 */
export type StravaBeschreibungStand = {
  stand: "laeuft" | "geschrieben" | "entfernt" | "fehler" | "weg";
  /** Genau der Block, der auf Strava steht — nur daran erkennen wir ihn wieder. */
  text?: string | null;
  /** Vom Athleten ergaenzter Text (Chat oder Aktivitaets-Ansicht), steht ueber der Signatur. */
  zusatz?: string | null;
  /** ISO-Zeitstempel des letzten Schritts. */
  am: string;
  versuche?: number;
  fehler?: string | null;
};

export type StravaSegmentErgebnis = {
  name: string;
  /** Reine Zeit auf dem Segment, in Sekunden. */
  sekunden: number;
  distanzM: number;
  /** Durchschnittliche Steigung in Prozent — trennt Anstieg von Flachstueck. */
  steigungProzent?: number;
  hoehenmeter?: number;
  puls?: number;
  watt?: number;
  /**
   * Rang unter den EIGENEN Versuchen auf diesem Segment zum Zeitpunkt des
   * Uploads: 1 = persoenliche Bestzeit, 2 = zweitbeste, usw.
   *
   * WICHTIG und bewusst so benannt: das ist eine Momentaufnahme, kein
   * Live-Rang. Strava rechnet ihn beim Hochladen und schreibt ihn fest — ein
   * spaeterer, schnellerer Versuch aendert diesen Wert nicht mehr rueckwirkend.
   * Der Coach darf ihn also als "war damals die Bestzeit" lesen, nicht als
   * "ist heute noch die Bestzeit".
   */
  prRang?: number;
  /** Wie oft der Athlet dieses Segment insgesamt schon gelaufen/gefahren ist. */
  versuche?: number;
};

// ── Detailansicht einer einzelnen Garmin-Einheit (activities.garminDetail) ──
//
// ALLE Felder sind optional, und das ist kein Nachlässigkeit, sondern die
// Lehre aus der Schlaf-/HRV-Saga: ein strenges Schema liess damals auch die
// Tage scheitern, an denen echte Daten vorlagen. Was Garmin liefert, hängt am
// Gerät (Trittfrequenz braucht einen Sensor), an der Sportart (Kraftsätze nur
// bei Kraft) und am Alter der Einheit. Fehlt ein Wert, fehlt genau dieser
// Wert — nie der ganze Datensatz.

/**
 * Minuten in einer Zone. zone ist Garmins eigene Nummerierung (1-5).
 *
 * DIE GRENZEN GEHOEREN DAZU, und zwar mit ihrer Einheit. Ohne sie sagt eine
 * Zonennummer nur, wie das GERAET des Athleten eingeteilt ist — nicht, wo
 * seine physiologische Schwelle liegt. Genau diese Gleichsetzung stand
 * frueher als Begruendung im Code (die Zonen machten angeblich die
 * 80/20-Regel pruefbar) und traegt nicht: unser eigenes Zonenmodell rechnet
 * in Prozent der LTHR (components/analytics/TodaysZones.tsx), Garmins
 * Geraeteeinteilung kann auf etwas ganz anderem beruhen, und gespeichert war
 * von ihr gar nichts.
 *
 * Die Einheit ist Pflicht, sobald Grenzen dabei sind: dieselbe Struktur
 * traegt PULS- und LEISTUNGSzonen (leseZonen bedient beide). Ein Feld namens
 * "vonBpm" enthielte bei Leistungszonen Watt — dieselbe Fehlerklasse wie
 * "Verhaeltnis 29.00" aus acwrPercent oder "1 h Erholung" aus Minuten.
 */
export type GarminZonenMinuten = {
  zone: number;
  minuten: number;
  /** Untergrenze der Zone. Fehlt bei Altbestand. */
  von?: number;
  /** Obergrenze — aus der Untergrenze der naechsten Zone abgeleitet. */
  bis?: number;
  einheit?: "bpm" | "watt";
};

/** Eine Runde/ein Split einer Einheit — die Grundlage des Intervall-Soll-Ist. */
export type GarminRunde = {
  distanzM?: number;
  sekunden?: number;
  paceMinProKm?: number;
  puls?: number;
  /** Ø-Leistung der Runde. Gezeigt nur beim Rad: Laufwatt ist keine Radleistung. */
  watt?: number;
  /** Ø Schritte, Umdrehungen oder Armzuege je Minute, wie `trittfrequenz` der ganzen Einheit. */
  frequenz?: number;
  /** Was die Runde im Training auf der Uhr war. Fehlt, wenn die Uhr keine Arten unterschied. */
  art?: "aufwaermen" | "belastung" | "pause" | "cooldown";
};

/**
 * Was die Uhr je Runde sonst noch misst, in derselben Reihenfolge wie `runden`.
 *
 * Ein eigenes Feld, weil es nur jemand liest, der danach fragt: getActivities
 * laesst es weg (lib/repo.ts), getActivityById bringt es mit.
 */
export type GarminRundeMehr = {
  maxPuls?: number;
  normWatt?: number;
  maxWatt?: number;
  bestesTempoMinProKm?: number;
  hmAuf?: number;
  hmAb?: number;
  schrittlaengeM?: number;
  bodenkontaktMs?: number;
  bodenkontaktLinksPct?: number;
  vertikaleBewegungCm?: number;
  vertikalesVerhaeltnisPct?: number;
  atmung?: number;
  balanceLinksPct?: number;
  bahnen?: number;
  zuegeJeBahn?: number;
  swolf?: number;
};

/** Die Zeit einer Einheit nach dem, was der Athlet tat: Belastung und Pause, Laufen und Gehen, Abfahrt und Lift. */
export type GarminPhase = {
  art: string;
  anzahl?: number;
  sekunden?: number;
  distanzM?: number;
  puls?: number;
  hmAuf?: number;
  hmAb?: number;
};

/**
 * Wetter zum Zeitpunkt der Einheit. Erklärt einen hohen Puls bei normalem
 * Tempo — bei Hitze ist ein Aufschlag normal und kein Überlastungszeichen.
 * wind als Text, weil Garmin Geschwindigkeit und Himmelsrichtung getrennt
 * liefert und der Coach ohnehin nur die lesbare Fassung braucht ("18 km/h NW").
 */
export type GarminWetter = {
  tempC?: number;
  gefuehltC?: number;
  wind?: string;
  feuchte?: number;
};

/** Ein Satz einer Krafteinheit. dauerSek für Halteübungen (Plank). */
export type GarminKraftSatz = {
  uebung?: string;
  wiederholungen?: number;
  gewichtKg?: number;
  dauerSek?: number;
  /** Pause bis zum naechsten Satz. */
  pauseSek?: number;
};

export type GarminActivityDetail = {
  maxHr?: number;
  kalorien?: number;
  hoehenmeter?: number;
  /**
   * Das Geraet, das die Einheit aufgezeichnet hat ("Forerunner 965"). Steht als
   * Quelle neben den Werten (lib/garminNennung.ts). Fehlt bei von Hand erfassten.
   */
  geraet?: string;
  /**
   * Nur die Eckwerte aus der Meldung zur Einheit, die Aufzeichnung (Runden, Zonen,
   * Strecke) fehlt noch oder kommt nie. Wer an `garminDetail != null` abliest, ob
   * eine Einheit ausgewertet ist, fragt hatAufzeichnung (lib/einheitDetail.ts).
   */
  nurZusammenfassung?: true;
  /** Hoehenmeter bergab — Garmin (elevationLoss) und COROS (totalDescent), sonst fehlt er. */
  hoehenmeterAb?: number;
  trittfrequenz?: number;
  /** Garmins Trainingseffekt 0-5: aerob = Grundlagenwirkung. */
  trainingseffektAerob?: number;
  /** Trainingseffekt anaerob 0-5 — trennt einen Intervall- vom Dauerlauf. */
  trainingseffektAnaerob?: number;
  /**
   * Genaue Startuhrzeit als ISO-Zeitstempel. activities.date hat nur
   * Tagesauflösung; erst damit weiss der Coach, ob eine Einheit heute schon
   * war oder noch bevorsteht (siehe die Vorher/Nachher-Regel im System-Prompt).
   */
  startZeit?: string;
  /** Zeit je Herzfrequenzzone — macht die 80/20-Regel überhaupt prüfbar. */
  zonenMinuten?: GarminZonenMinuten[];
  runden?: GarminRunde[];
  /** Nur beim Lesen, statt `runden`: getActivities traegt die ganze Liste nur bei den neuesten Einheiten (lib/repo.ts). */
  letzteRunde?: GarminRunde | null;
  /** Ebenso nur beim Lesen: je Runde Puls, Sekunden, Pace, Frequenz und Watt, fuer lib/pulsPruefung.ts. */
  pulsRunden?: (number | null)[][] | null;
  wetter?: GarminWetter;
  kraftSaetze?: GarminKraftSatz[];
  /** Zeit je Leistungszone (Watt) — nur bei bekannter FTP und Wattmesser. */
  leistungsZonenMinuten?: GarminZonenMinuten[];
  /**
   * Wer dieses Detail geschrieben hat, wenn NICHT Garmin: "Apple Health".
   *
   * Der Typ heisst nach seiner ersten Quelle, ist aber die eine Detailansicht
   * fuer alle — dieselbe Entscheidung wie bei health_metrics.sleep_detail, das
   * Garmin, WHOOP, Polar und Apple mit denselben Feldnamen fuellen. Die
   * Sync-App liefert je Workout Max-Puls, Hoehenmeter und Kalorien, dazu den
   * Verlauf (activities.workout_series), aus dem Runden, Zonen-Minuten und
   * Trittfrequenz gerechnet werden (lib/healthkit/workoutDetail.ts). Alle
   * Leser (Post-Workout-Bericht, Execution-Engine, /analytics) greifen damit
   * ohne Sonderfall — ein eigenes apple_detail waere eine zweite Detailansicht
   * mit denselben Feldern, die niemand parallel pflegt.
   */
  quelle?: string;
  // ── Alles Weitere, was die Uhr misst (24.12.2026, Fynn: "der coach soll alles sehen") ──
  // Gelesen in lib/fitWerte.ts, gezeigt in lib/einheitWerte.ts. Die Laufdynamik
  // kommt auch aus Apple Health (Watch ab Series 6 / watchOS 9).
  /** Bodenkontakt in ms. */
  bodenkontaktMs?: number;
  /** Anteil des linken Fusses am Bodenkontakt, rechts ist der Rest. */
  bodenkontaktLinksPct?: number;
  /** Vertikale Bewegung in cm. */
  vertikaleBewegungCm?: number;
  /** Vertikale Bewegung im Verhaeltnis zur Schrittlaenge. */
  vertikalesVerhaeltnisPct?: number;
  /** Schrittlaenge in m. */
  schrittlaengeM?: number;
  /** Hoechste Frequenz, wie `trittfrequenz`. */
  frequenzMax?: number;
  schritte?: number;
  /** Schnellstes Tempo in min/km. */
  bestesTempoMinProKm?: number;
  /** Zeit in Bewegung, und die ganze Zeit samt Stopps. */
  bewegtSek?: number;
  gesamtSek?: number;
  minHr?: number;
  hoeheMinM?: number;
  hoeheMaxM?: number;
  /** Atemzuege je Minute. */
  atmungAvg?: number;
  atmungMin?: number;
  atmungMax?: number;
  /** Trainingslast der Einheit, wie die Uhr sie rechnet. NICHT unsere (lib/trainingLoad.ts). */
  trainingslastUhr?: number;
  /** VO2max, die die Uhr aus dieser Einheit schaetzt. */
  vo2max?: number;
  phasen?: GarminPhase[];
  /**
   * Angeschlossene Sensoren: ein Pulsgurt misst anders als das Handgelenk (lib/pulsPruefung.ts).
   * Leer heisst: es war keiner verbunden. Fehlt das Feld, sagt die Aufzeichnung nichts dazu.
   */
  sensoren?: string[] | null;
  // Rad und Leistung. TSS und IF nach der Schwelle auf der UHR, nicht nach unserer.
  arbeitKj?: number;
  tssUhr?: number;
  intensitaetUhr?: number;
  /** Anteil des linken Beins an der Leistung, rechts ist der Rest. */
  balanceLinksPct?: number;
  drehmomentLinksPct?: number;
  drehmomentRechtsPct?: number;
  trittruheLinksPct?: number;
  trittruheRechtsPct?: number;
  /** Zeit im Stehen auf dem Rad. */
  stehendSek?: number;
  stehendAnzahl?: number;
  grit?: number;
  flow?: number;
  spruenge?: number;
  // Schwimmen und Rudern
  zuege?: number;
  beckenM?: number;
  bahnen?: number;
  zuegeJeBahn?: number;
  swolf?: number;
  schwimmstil?: string;
  // Ruhige Einheiten (Yoga, Atmung)
  stressAvg?: number;
  spo2Avg?: number;
  hrvMs?: number;
  /** Koerperkerntemperatur, nur mit eigenem Sensor. */
  kerntemperaturC?: number;
  /** Je Runde, was nur auf Nachfrage gebraucht wird (siehe GarminRundeMehr). */
  rundenMehr?: GarminRundeMehr[];
  /**
   * Apples GESCHAETZTE Anstrengung 1-10 (HKQuantityTypeIdentifierEstimated-
   * WorkoutEffortScore, iOS 18). Bewusst NICHT in activities.rpe: das Feld ist
   * die Selbstauskunft des Athleten (5.3). Die vom Athleten in Fitness
   * EINGEGEBENE Anstrengung (WorkoutEffortScore) landet dagegen in rpe —
   * dieselbe Regel wie bei Garmins directWorkoutRpe.
   */
  anstrengungGeschaetzt?: number;
  /**
   * Zähler für Abrufversuche, bei denen KEINE einzige Garmin-Abfrage
   * durchkam (Netz, Token, Ausfall) — also kein inhaltliches Feld.
   *
   * Er steht hier und nicht in einer eigenen Spalte, weil er genau einen
   * Zweck hat: einen einzelnen Netzwerkaussetzer von einer dauerhaft
   * unlesbaren Einheit unterscheiden. Solange er unter MAX_DETAIL_VERSUCHE
   * liegt, bleibt garmin_detail_at leer und die Einheit kommt wieder dran;
   * danach wird sie abgeschlossen (siehe lib/garminActivityDetail.ts).
   */
  versuche?: number;
};

// source: "Garmin" | "Whoop" | "Oura" | "Apple Health" | "Manuell" — mehrere
// Quellen können nebeneinander bestehen (z.B. Garmin + Whoop gleichzeitig
// verbunden); Dashboard/Coach wählen die primäre Quelle aus, siehe
// lib/repo.ts getHealthMetrics().
export const healthMetrics = pgTable(
  "health_metrics",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: text("date").notNull(),
    source: text("source").notNull().default("Manuell"),
    sleepHours: real("sleep_hours"),
    // Garmins eigene Einschaetzung, ob die Nacht fertig ausgewertet ist:
    // "AUTO_TENTATIVE" heisst, der Wert wird noch korrigiert. Live belegt:
    // 4.1 h tentativ wurden spaeter zu 10.3 h. Ohne dieses Feld urteilte der
    // Coach dauerhaft ueber den vorlaeufigen Wert.
    sleepStatus: text("sleep_status"),
  // Schlafphasen und Score aus Garmins dailySleepDTO (siehe lib/garminSleep.ts).
  // Als jsonb statt fuenf Spalten: Garmin liefert im selben Datensatz noch
  // mehr (Atmung, SpO2, Stress, unruhige Momente), und das soll sich ohne
  // Migration erweitern lassen. Typ: SchlafDetail.
  sleepDetail: jsonb("sleep_detail").$type<Record<string, unknown>>(),
    // Wann die Nacht ENDETE (Garmin sleepEndTimestampGMT, WHOOP sleep.end).
    // Das ist das ehrliche "seit wann ist er wach"-Signal: jetzt minus dieses
    // Feld = Minuten wach. Ohne diesen Zeitstempel konnte die Morgennachricht
    // nur raten (Wert-Stabilität zwischen zwei Sync-Läufen), nie messen.
    sleepEndAt: timestamp("sleep_end_at", { withTimezone: true }),
    restingHr: integer("resting_hr"),
    // WIE dieser Ruhepuls zustande kam. Der Wert allein ist mehrdeutig, und
    // genau daran ist die Trainingsbereitschaft auf /analytics zerbrochen:
    //
    //   "device"            = Garmins (oder eines anderen Geraets) EIGENER,
    //                         gerechneter Ruhepuls.
    //   "estimated_min_hr"  = unsere Naeherung, das Tagesminimum der
    //                         Herzfrequenzkurve (lib/garminConnect.ts). Sie
    //                         liegt systematisch 4-6 bpm zu tief.
    //   null                = Altbestand oder eine Quelle, die keine Methode
    //                         meldet (WHOOP, Apple Health, manuell).
    //
    // Belegt an Produktionsdaten (02.08.2026): fuer denselben Tag stand in
    // garmin_metrics 47 und hier 41 — zwei Definitionen in EINER Zeitreihe.
    // Die Z-Wert-Formel verglich damit Garmins Wert von heute gegen eine
    // Baseline aus unseren Schaetzungen und ergab dauerhaft den maximalen
    // Ausschlag (Score 8/100 "REST" bei vier Naechten mit 9-10 h Schlaf).
    //
    // Mit dieser Spalte gilt: eine Schaetzung ueberschreibt NIE einen
    // Geraetewert (siehe upsertHealthMetrics), und jede Baseline-Rechnung
    // vergleicht nur Tage DERSELBEN Methode miteinander.
    restingHrMethod: text("resting_hr_method"),
    hrv: real("hrv"),
    bodyBattery: integer("body_battery"),
    // Körpergewicht in kg. Bis 2026-07-27 gab es dafür KEIN Feld — die
    // Gewichts-Karte auf /analytics forderte den Athleten trotzdem auf, dem
    // Coach sein Gewicht zu sagen, und der hätte es nirgends ablegen können.
    // Ein Versprechen, das der Code nicht einlöst. Ausserdem hängt daran die
    // Ernährungsberechnung: ohne Gewicht ist jede g/kg-Empfehlung geraten
    // (siehe die bewusste Entscheidung in lib/nutrition.ts, keine Formel zu
    // erfinden).
    weightKg: real("weight_kg"),
    // SUBJEKTIVER Stress-Score 1-10, "analog Session-RPE" (Abschnitt 5.2).
    //
    // BEWUSST NICHT Garmins Stress-Wert: der ist 0-100 und aus der HRV
    // gerechnet, also weder dieselbe Skala noch dieselbe Grösse. Das
    // Referenzdokument fuehrt ihn ausdruecklich als VIERTES, eigenstaendiges
    // Signal — gerade WEIL "mentaler Stress nicht immer sofort auf HRV
    // durchschlaegt". Ihn aus der HRV abzuleiten wuerde genau die
    // Unabhaengigkeit zerstoeren, die ihn wertvoll macht.
    //
    // Kommt vom Athleten selbst (log_health_metric) und wirkt an zwei
    // Stellen: als 5.2-Signal in lib/overload.ts und als GRADUIERTER
    // Modifikator nach 16.3 in lib/gating.ts (1-3 keine Wirkung, 4-6 leichte
    // Volumenkuerzung bei Schwelle/HIT, 7-8 deutlich, 9-10 HIT streichen —
    // Z1/Z2 bleibt in JEDER Stufe unangetastet).
    stressScore: integer("stress_score"),
    /**
     * Die vier subjektiven Kurz-Items des Morgenberichts (R-59 / Abschnitt
     * 5.8) — ohne Stress, siehe unten. Je 1-5, zusammen in einer Abfrage
     * erhoben ("je ~5 Sekunden").
     *
     * WARUM DER STRESS NICHT HIER STEHT
     * Er hat mit stressScore (eine Zeile hoeher) bereits eine Spalte, an der
     * die Stress-Matrix aus 15.3 haengt. Ihn hier ein zweites Mal abzulegen
     * ergaebe zwei Stress-Wahrheiten, die auseinanderlaufen koennen — das
     * Item wird deshalb beim Erfassen auf die 1-10-Skala abgebildet und in
     * stressScore geschrieben (lib/morgenCheck.ts, stressAusItem).
     *
     * WARUM JSONB UND NICHT VIER SPALTEN
     * Die Items entstehen und vergehen gemeinsam: eine Abfrage, ein
     * Zeitpunkt, eine Antwort. Getrennte Spalten waeren vier Wege, drei
     * davon leer zu lassen. Aggregiert wird ueber ganze Zeilen
     * (getHealthMetrics laedt sie ohnehin), nicht ueber eine einzelne Spalte
     * — der Grund, der bei den Watt-Spalten fuer eigene Spalten sprach,
     * greift hier also nicht.
     *
     * Typ: MorgenCheck.
     */
    morgenCheck: jsonb("morgen_check").$type<MorgenCheck>(),
    // Schritte des Tages. Bisher kamen sie nur aus dem Garmin-Schnappschuss
    // (garmin_metrics.payload.schritte) — fuer reine Apple-Health-Athleten
    // fehlte damit die Alltagsaktivitaet, und der Tagesenergiebedarf
    // (lib/tdee.ts, PAL-Stufe) rechnete mit dem mittleren Richtwert.
    steps: integer("steps"),
    // VO2max-SCHAETZUNG des Geraets (Apple: "Cardio Fitness", ml/kg/min).
    // Garmins Wert liegt weiterhin in garmin_metrics — diese Spalte fuellt
    // ausschliesslich der Apple-Health-Ingest, damit auch Athleten ohne
    // Garmin eine VO2max im Coach-Kontext haben.
    vo2max: real("vo2max"),
    // ── Tageszaehler und Koerperwerte aus Apple Health (Migration 0094) ──────
    //
    // Die Sync-App holt seit Phase 1 rund 190 Typen; bis zum 08.09.2026
    // erreichten 15 davon eine Spalte, der Rest lag nur im Tresor und war
    // ausschliesslich ueber das Werkzeug get_health_samples erreichbar — also
    // nur, wenn das Modell daran dachte zu fragen. Fuer alles, was der Coach
    // TAEGLICH sehen soll, ist die Spalte der zuverlaessige Weg; Ausgang war
    // "der Bot kann meine Schritte nicht sehen", nur fuer weitere Werte.
    //
    // Aktive Kalorien des Tages (Apples "Bewegen"-Ring, HKQuantityTypeIdentifier-
    // ActiveEnergyBurned, Summe je schreibender App, groesste gewinnt — wie
    // steps). Fuer abgeschlossene Tage ersetzt der gemessene Wert die
    // PAL-Schaetzung des Alltags im Tagesbedarf (lib/tdee.ts).
    activeKcal: integer("active_kcal"),
    // Apples "Trainieren"-Minuten (AppleExerciseTime) — das Pendant zu Garmins
    // Intensitaetsminuten. Waechst ueber den Tag: nur im fluechtigen Kontext.
    exerciseMin: integer("exercise_min"),
    // Koerperfettanteil in % (Analysewaage ueber Apple Health; sonst aus
    // LeanBodyMass und Gewicht gerechnet). Unterliegt RF-12 wie das Gewicht.
    bodyFatPct: real("body_fat_pct"),
    /**
     * Weitere Tageswerte ohne eigene Spalte — als jsonb wie sleep_detail, aus
     * demselben Grund: Blutdruck, Koerpertemperatur, Blutzucker, Taille,
     * Gehpuls, Pulserholung, Achtsamkeit, Stehstunden, Tageslicht, Symptome
     * und Herz-Ereignisse kommen je nach Geraet und Athlet mal vor, mal nie;
     * fuenfzehn Spalten, die bei fast jedem leer sind, sind die Tabelle, die
     * niemand pflegt. Gerendert wird nur, was da ist (lib/coach.ts). Typ:
     * TagesDetail.
     */
    tagesDetail: jsonb("tages_detail").$type<TagesDetail>(),
    /**
     * Menstruationsfluss des Tages — BESONDERE KATEGORIE nach Art. 9 DSGVO.
     *
     * Werte: "keine" | "leicht" | "mittel" | "stark" | "unbekannt". Bewusst
     * kategorial statt numerisch, weil die Quelle es so liefert (Health
     * Connect / HealthKit fuehren menstrual flow als Enum) — eine Zahl
     * daraus zu machen waere erfundene Praezision.
     *
     * ── WARUM HIER UND NICHT IN EINER EIGENEN TABELLE ──────────────────────
     *
     * Dieselbe Koernung: eine Zeile pro (Athlet, Tag, Quelle). Und der
     * Widerruf ist damit EIN UPDATE auf diese Spalte statt eines zweiten
     * Loeschpfads, den jemand vergessen kann. Bei Art.-9-Daten ist "es gibt
     * genau eine Stelle, an der sie stehen" der wichtigere Wert als ein
     * saubereres Datenmodell.
     *
     * ── WOFUER SIE UEBERHAUPT ERHOBEN WIRD ─────────────────────────────────
     *
     * AUSSCHLIESSLICH als Signal fuer das RED-S-Screening (Abschnitt 6.1/6.2
     * des Referenzdokuments). Dieses zitiert den IOC-Konsens (Mountjoy et al.)
     * und LEAF-Q, und beide stellen die Menstruationsfunktion ins Zentrum —
     * eine ausbleibende oder unregelmaessige Periode ist DAS kanonische
     * Zeichen niedriger Energieverfuegbarkeit.
     *
     * Ausdruecklich NICHT fuer zyklusbasierte Periodisierung. Dazu steht im
     * Referenzdokument nichts, und die Studienlage ist umstritten — eine
     * Trainingsregel daraus abzuleiten waere Modellwissen. Genau das ist in
     * diesem Projekt die Grenze (siehe CLAUDE.md: "Trainingslogik ist NICHT
     * Modellwissen, sondern hergeleitet aus TRAININGSWISSENSCHAFT.md").
     *
     * Ohne athlete_profiles.cycleConsentAt wird nichts gespeichert und nichts
     * gerendert.
     */
    menstrualFlow: text("menstrual_flow"),
    /**
     * Die App, die den Wert URSPRUENGLICH geschrieben hat — nur bei Quelle
     * "Apple Health" gesetzt (z.B. "Apple Watch", "Oura", "Cronometer").
     *
     * `source` bleibt "Apple Health", weil daran Quellen-Prioritaet und
     * Zusammenfuehrung haengen (lib/healthMerge.ts). Aber "laut Apple Health"
     * sagt dem Athleten nichts: Apple Health misst nichts, es sammelt. Was er
     * lesen will, ist "laut Apple Watch". Deshalb ein eigenes Feld statt
     * eines neuen source-Werts — ein neuer source-Wert muesste in JEDER
     * Prioritaetsliste stehen, und das ist genau die Liste, die dieses Projekt
     * schon einmal vierfach von Hand gepflegt hat.
     */
    origin: text("origin"),
  },
  (t) => [unique("health_metrics_user_date_source_unique").on(t.userId, t.date, t.source)],
);

/**
 * Spalten mit Daten der BESONDEREN KATEGORIE nach Art. 9 DSGVO.
 *
 * ── WARUM EINE LISTE UND NICHT EIN AUFZAEHLEN AN DER LOESCHSTELLE ──────────
 *
 * Ein Widerruf muss die Daten ENTFERNEN, nicht nur die Anzeige abschalten.
 * Solange es genau ein Feld gab, war das eine Zeile in setzeZyklusEinwilligung
 * — und genau so entsteht die Luecke: das zweite Feld kommt dazu, und niemand
 * denkt an die Loeschung. Dieses Projekt hat diese Fehlerklasse mehrfach
 * bezahlt (zuletzt: eine neue Quelle muss in VIER handgepflegten Listen
 * stehen).
 *
 * Deshalb steht die Liste hier, neben den Spalten selbst, und wird von zwei
 * Stellen gelesen: dem Loeschpfad (lib/repo.ts setzeZyklusEinwilligung) und
 * einem Waechter-Test, der nach dem Widerruf JEDES Feld dieser Liste auf null
 * prueft. Wer eine Spalte ergaenzt, ohne sie hier einzutragen, faellt im Test
 * auf.
 *
 * NICHT hier stehen die Profil-Felder (cycleConsentAt selbst und spaeter
 * Verhuetung/Menopause) — die haengen an athlete_profiles und werden im
 * selben Zug behandelt, aber ueber eine eigene Liste, weil sie eine andere
 * Tabelle betreffen.
 */
/**
 * Die Tageswerte ohne eigene Spalte (health_metrics.tages_detail). Jedes Feld
 * optional — gesetzt nur, wenn an dem Tag gemessen wurde. Geschrieben von
 * lib/healthkit/abbildung.ts, gelesen von lib/coach.ts (Kontext) und
 * lib/alerts.ts (Fieber, Herz-Ereignisse).
 */
/**
 * Die subjektiven Kurz-Items des Morgenberichts (R-59, Abschnitt 5.8).
 *
 * ACHTUNG, DIE SKALEN LAUFEN GEGENLAEUFIG: bei Muedigkeit und Muskelkater
 * ist 5 der SCHLECHTE Wert, bei Motivation ist 5 der GUTE. Wer das
 * verwechselt, dreht das Signal um, ohne dass irgendwo ein Fehler auftritt.
 * Deshalb rechnet niemand direkt mit den Zahlen — lib/morgenCheck.ts
 * uebersetzt sie in "auffaellig ja/nein".
 *
 * Begruendung fuer die Items (Saw et al. 2016, BJSM): subjektive
 * Selbstauskuenfte bilden Trainingsveraenderungen teils konsistenter ab als
 * gaengige objektive Marker.
 */
/**
 * Was an einer MX-Einheit ueber die Standardfelder hinaus erfasst wird
 * (R-55 / R-56, Abschnitte 16.4.6 und 16.4.8).
 *
 * WARUM FLACH UND NICHT VERSCHACHTELT
 * Die Werte fallen ueber den Tag verteilt an: Griffkraft vor der ersten Moto,
 * danach der Wert nach zehn Minuten, am Abend vielleicht der Mental-RPE.
 * Gespeichert wird deshalb MERGEND — und Postgres' jsonb-Konkatenation (||)
 * merged nur die OBERSTE Ebene. Eine Form wie grip.links.pre haette beim
 * Nachreichen von grip.links.plus10 den ganzen grip-Teilbaum ersetzt, also
 * die Messung von vor der Moto geloescht. Genau das hat der Test gefangen,
 * bevor es ausgeliefert wurde.
 *
 * WARUM EINE EIGENE SPALTE UND NICHT garmin_detail
 * Dort liegt, was das GERAET liefert. Griffkraft und die RPE-Subscores kommen
 * vom Athleten und seinem Coach — sie in dasselbe Feld zu legen hiesse, zwei
 * Herkuenfte zu vermischen, und der naechste Sync koennte sie ueberschreiben.
 *
 * WARUM JSONB
 * Fast jeder Athlet wird hier nie etwas haben: es braucht ein
 * Hand-Dynamometer. Elf Spalten, die bei allen ausser einem leer sind, sind
 * die Tabelle, die niemand pflegt — dieselbe Begruendung wie bei tages_detail.
 */
export type MxMessung = {
  /** Griffkraft in kg, je Hand und Zeitpunkt (16.4.6). */
  gripLinksPre?: number;
  gripLinksPost?: number;
  gripLinksPlus10?: number;
  gripRechtsPre?: number;
  gripRechtsPost?: number;
  gripRechtsPlus10?: number;
  /** Arm-Pump 0-10, optionale Ergaenzung aus 16.4.6. */
  armPumpRpe?: number;
  /**
   * RPE-Subscores nach 16.4.8 — bewusst GETRENNT von activities.rpe.
   *
   * Das Dokument nennt sie "eine eigene Erweiterung, klar getrennt von der
   * validierten sRPE-Methode (R-49)". Die Trainingslast rechnet weiterhin
   * ausschliesslich mit activities.rpe; diese Werte sind Beschreibung, nicht
   * Steuergroesse.
   */
  cardioRpe?: number;
  armRpe?: number;
  mentalRpe?: number;
  /** Welcher Baustein gefahren wurde: MX01 bis MX12 (16.4.7). */
  baustein?: string;
};

export type MorgenCheck = {
  /** Muedigkeit, 1 = ausgeruht bis 5 = erschoepft. */
  muedigkeit?: number;
  /** Muskelkater, 1 = keiner bis 5 = stark. */
  muskelkater?: number;
  /** Motivation, 1 = keine Lust bis 5 = brennt. */
  motivation?: number;
  /**
   * Angaben dieses Morgens (auch der Stress), die nicht zum Rest passen und auf seine Bestaetigung
   * warten (R-130, lib/morgenPruefung.ts): sie stehen da, zaehlen aber nicht.
   */
  offen?: ("muedigkeit" | "muskelkater" | "stress" | "motivation")[];
  /** Die Zahl, die er auf die Rueckfrage bestaetigt hat, auf der Skala 1-5. */
  bestaetigt?: Partial<Record<"muedigkeit" | "muskelkater" | "stress" | "motivation", number>>;
  /**
   * Countermovement Jump, MITTELWERT aus drei Spruengen in cm — opt-in.
   *
   * Der Mittelwert, nicht der Bestwert: Claudino et al. 2017 (Meta-Analyse,
   * 151 Artikel) zeigt ihn als das sensitivere Mass fuer neuromuskulaeren
   * Zustand. Bewusst OHNE Schwelle: das Referenzdokument sagt ausdruecklich
   * "keine universelle X-Prozent-Grenze ohne eigene Validierung", deshalb
   * wird der Wert nur gegen die eigene Baseline gestellt und berichtet, nie
   * gegen eine erfundene Grenze geprueft.
   */
  cmjCm?: number;
};

export type TagesDetail = {
  /** Koerpertemperatur (Thermometer), °C. */
  koerpertempC?: number;
  /** Blutdruck, mmHg — aus der Korrelation oder den zwei Einzelwerten. */
  blutdruck?: { sys: number; dia: number };
  blutzuckerMgDl?: number;
  tailleCm?: number;
  /** Apples Durchschnittspuls beim Gehen (bpm) — ein Fitness- und Infektsignal. */
  gehpuls?: number;
  /** Pulserholung eine Minute nach Belastungsende (bpm). */
  pulsErholung1Min?: number;
  gehgeschwindigkeitMs?: number;
  sechsMinGehtestM?: number;
  gehstabilitaetPct?: number;
  vorhofflimmernPct?: number;
  perfusionsindexPct?: number;
  achtsamkeitMin?: number;
  stehstunden?: number;
  tageslichtMin?: number;
  inhalator?: number;
  alkoholPromille?: number;
  stuerze?: number;
  /** Apples Symptom-Protokoll: Kurzname -> Stufe (0 nicht vorhanden … 4 stark). */
  symptome?: Record<string, number>;
  /**
   * Die Entwarnung: er hat gesagt, dass er an diesem Tag wieder gesund ist
   * (log_health_metric, nur in der manuellen Zeile). Bis dahin bleibt ein
   * Infektzeichen offen (lib/krankheit.ts).
   */
  symptomfrei?: true;
  /**
   * Wann er sich gesund gemeldet hat (Zeitstempel ISO), auf dem Tag, an dem er es SAGTE. Die
   * Entwarnung kann einen frueheren Tag nennen ("seit Montag beschwerdefrei"); die Freigabe
   * nach 48 h rechnet mit dem Tag der Aussage.
   */
  gesundGemeldetAm?: string;
  /** Er hat gesagt, dass seine Brust-, Atem- oder Herzbeschwerden aerztlich abgeklaert sind. */
  arztAbgeklaert?: true;
  /** Herz- und Gesundheits-Ereignisse der Watch, als Klartext mit Uhrzeit. */
  ereignisse?: string[];
  /** Nur in der manuellen Zeile: er sagt, die Nacht auf diesen Tag sei nicht (ganz) aufgezeichnet. */
  nachtMeldung?: NachtMeldung;
};

/**
 * «Uhr nicht getragen» oder «das ist noch nicht die ganze Nacht» (lib/nachtMeldung.ts, R-143). Die
 * Nacht gilt als fehlend, bis ein anderer Schlafwert oder ein anderes Nachtende da ist als bei der
 * Meldung (nachtMeldungGilt, lib/nachtLage.ts).
 */
export type NachtMeldung = {
  art: "ohne_uhr" | "unvollstaendig";
  /** Wann er es gesagt hat (ISO). */
  am: string;
  /** Schlafwert und Nachtende des Geraets zu diesem Zeitpunkt. */
  schlafH: number | null;
  endeAm: string | null;
};

/**
 * Die Naehrwerte einer Tagesbilanz jenseits von kcal/KH/Protein/Fett
 * (meals.naehrstoffe): Wasser, Koffein, Natrium, Ballaststoffe, Zucker,
 * Fettsaeuren, Mineralstoffe, Vitamine — alles, was die Ernaehrungs-App nach
 * Apple Health schreibt. Schluessel sind Kurznamen mit Einheit (wasserMl,
 * koffeinMg, natriumMg, ballaststoffeG …), siehe lib/healthkit/abbildung.ts
 * NAEHRSTOFF_SCHLUESSEL. Gerendert auf /ernaehrung; im Coach-Kontext nur die
 * vier, an denen eine Regel haengt (14.2/14.3: Wasser, Natrium, Koffein) plus
 * Ballaststoffe.
 */
export type Naehrstoffe = Record<string, number>;

export const ART9_HEALTH_FELDER = ["menstrualFlow"] as const;
export type Art9HealthFeld = (typeof ART9_HEALTH_FELDER)[number];


// Die Stellschrauben der Engines — genau die Zahlen, die entscheiden, WANN
// das Modell überhaupt gerufen wird. Eine einzige Zeile für die ganze
// Installation (id = "global"), von Admins unter /admin bearbeitbar.
//
// Bewusst in der Datenbank statt im Code: der Betreiber soll die Engines
// nachschärfen können, ohne ein Deployment. Fehlt die Zeile, gelten die
// Vorgaben aus dem Code — die App funktioniert also auch ohne sie.
export const engineSettings = pgTable("engine_settings", {
  id: text("id").primaryKey(),
  settings: jsonb("settings").$type<EngineSettings>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  /**
   * Wer zuletzt geaendert hat. Bleibt bei einer Kontoloeschung als NULL stehen:
   * die Einstellungen gelten fuer ALLE Athleten und gehoeren keinem einzelnen —
   * mit cascade waere die ganze Zeile weg und jeder faellt auf die Code-Vorgabe
   * zurueck, nur weil der Betreiber sein Konto geloescht hat.
   */
  updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
});

export type EngineSettings = {
  // ── Decision Engine: wann ist ein Training eine Erklärung wert? ──────────
  bemerkenswertDauerFaktor?: number;
  bemerkenswertDistanzFaktor?: number;
  tsbStarkErmuedet?: number;
  langePauseTage?: number;
  /** 5.12: ab wann eine Einheit "lang" ist — steuert, ob sie eine Nachricht auslöst. */
  langeEinheitMin?: number;
  // ── Alarmschwellen (lib/alerts.ts) ───────────────────────────────────────
  rhrHinweisDelta?: number;
  rhrAlarmDelta?: number;
  rhrAbsolutAlarm?: number;
  hrvHinweisSd?: number;
  hrvAlarmSd?: number;
  schlafHinweisH?: number;
  schlafAlarmH?: number;
  // ── Aufwach-Erkennung (lib/engines/wake.ts) ──────────────────────────────
  wakeGeduldStunden?: number;
  wakeStabilMinuten?: number;
  ernaehrungKalorienAnteil?: number;
  ernaehrungKohlenhydratAnteil?: number;
  /** 0 = nach jeder Einheit eine Rückmeldung, 1 = nur bei Auffälligkeit (5.12). */
  postWorkoutNurBeiAuffaelligkeit?: number;
  wakeFruehestensStunde?: number;
  // "Seit wann wach": Minuten seit dem Nachtende laut Gerät, absolute
  // Nachtgrenze und Mindest-Schlafdauer für die Frühstarter-Ausnahme.
  wakeWachMinuten?: number;
  wakeNachtSchutzStunde?: number;
  wakeMinSchlafFruehstart?: number;
  // Obergrenze des Morgenfensters (Stunden ab frühestmöglichem Sendezeitpunkt).
  // Ohne sie war die Zeitprüfung nur eine Untergrenze — belegt durch eine
  // "Morgennachricht" um 22:07 Uhr in Produktion.
  wakeFensterStunden?: number;
  // Bis zu dieser Ortszeit bleibt eine Morgennachricht IMMER moeglich, auch
  // wenn die Schlafdaten erst spaet final wurden. Ohne das kam bei spaet
  // finalisierten Naechten gar nichts mehr (belegt am 08.08. bei 2 von 3).
  wakeMorgenEndeStunde?: number;
  // Wie kurz vor Fensterende ohne vollstaendige Schlafdaten gesendet wird.
  wakeLetzteChanceMinuten?: number;
  /** Bahnen im Hintergrund-Takt. 0 = aus der DB-Verbindung ableiten (lib/fanout.ts). */
  fanoutMax?: number;
};

// Jede ungefragt verschickte Nachricht wird hier EINMAL beansprucht.
//
// WARUM EINE TABELLE UND KEIN SET IM SPEICHER: Die proaktiven Kanäle werden
// inzwischen aus mehreren Richtungen angestossen (stündlicher Cron, täglicher
// Vercel-Cron, Nachhol-Lauf beim Öffnen der App, Strava-Webhook). Das sind
// getrennte Serverless-Invocations mit eigenem Speicher — ein Set im Prozess
// sieht die jeweils andere NICHT. Live belegt: zwei Alarm-Nachrichten über
// denselben Schlafwert, abgeschickt in DERSELBEN Sekunde (05:04:15).
//
// Der Unique-Key macht die Reservierung atomar: INSERT ... ON CONFLICT DO
// NOTHING RETURNING liefert nur dem ersten Aufrufer eine Zeile zurück.
/**
 * Grabsteine für gelöschte, SYNCHRONISIERTE Aktivitäten.
 *
 * DAS PROBLEM: `log_training 'delete'` entfernte die Zeile, und der nächste
 * Sync legte sie ueber `onConflictDoUpdate` sofort wieder an. Das Werkzeug
 * meldete also Erfolg, und ein paar Minuten spaeter war die Einheit zurueck —
 * in der Trainingslast, im Kontext, auf /analytics. Der Coach hat deswegen in
 * Produktion schon einmal faelschlich "das kann ich nicht" geantwortet.
 *
 * WARUM EINE EIGENE TABELLE statt einer `deletedAt`-Spalte auf `activities`:
 * ein Soft-Delete muesste in JEDER Leseabfrage gefiltert werden — davon gibt es
 * neun. Eine vergessene waere ein stiller Rueckfall, sichtbar erst, wenn die
 * geloeschte Einheit irgendwo wieder auftaucht. Der Grabstein wirkt dagegen an
 * der EINEN Stelle, an der die Wiederauferstehung entsteht: upsertActivities.
 * Die Lesepfade bleiben unveraendert.
 *
 * Nur fuer Zeilen MIT externalId. Eine von Hand erfasste Einheit hat keine
 * Quelle, die sie zurueckbringen koennte — die wird schlicht geloescht.
 *
 * Der Schluessel spiegelt bewusst den Unique-Key von `activities`
 * (userId + externalId), damit Grabstein und Konflikt-Ziel dieselbe Zeile
 * meinen.
 */
export const deletedActivities = pgTable(
  "deleted_activities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    externalId: text("external_id").notNull(),
    /** Nur zur Nachvollziehbarkeit — der Schluessel ist userId + externalId. */
    source: text("source"),
    deletedAt: timestamp("deleted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("deleted_activities_user_external_unique").on(t.userId, t.externalId)],
);

export const sentNotifications = pgTable(
  "sent_notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // "morning" | "alert" | "nutrition" | "post-workout"
    kind: text("kind").notNull(),
    // Wodurch die Nachricht eindeutig wird: meist das Datum, bei Alarmen
    // zusätzlich die betroffenen Messwerte.
    dedupKey: text("dedup_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    // Gesetzt, sobald die Nachricht WIRKLICH raus ist.
    //
    // Ohne dieses Feld war die Zeile beides zugleich: Reservierung UND
    // Versandbeleg. Zwei Folgen, beide belegt: (1) wird die Function nach der
    // Reservierung hart abgeschossen (Vercel-Zeitdeckel — umgeht jedes catch
    // und finally), bleibt die Zeile für immer stehen und der Tag ist ohne
    // Nachricht verbraucht; (2) auf /admin ist "reserviert" von "zugestellt"
    // nicht zu unterscheiden, ein blockierter Bot sieht also aus wie Erfolg.
    // Dasselbe Muster wie athlete_profiles.morning_briefing_claimed_at und
    // activities.coach_note_claimed_at, die beide schon eine Frist haben.
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
  },
  (t) => [
    unique("sent_notifications_user_kind_key_unique").on(t.userId, t.kind, t.dedupKey),
    // Das Versandprotokoll auf /admin und die Zuverlaessigkeits-Abfragen
    // ("wann kam die letzte Morgennachricht?") lesen je Athlet nach Zeit.
    index("sent_notifications_user_created_idx").on(t.userId, t.createdAt),
  ],
);

/**
 * Nachrichten, die der Coach fuer einen SPAETEREN Zeitpunkt eingeplant hat.
 *
 * WARUM ALS TABELLE UND NICHT ALS CRON-EINTRAG: der Zeitpunkt gehoert dem
 * Athleten, nicht dem Deployment. "Erinnere mich Freitag um 17 Uhr an die
 * Dehnuebungen" ist eine Zeile pro Athlet, kein Zeitplan im Repo — und Vercels
 * Hobby-Tarif erlaubt ohnehin nur einen Cron-Lauf pro Tag und Job (siehe
 * Session 18: eine haeufigere Expression bricht das ganze Deployment).
 *
 * Zugestellt wird im bestehenden proaktiven Lauf (lib/proactive.ts), der ueber
 * den externen Cron UND ueber jeden App-Kontakt ausgeloest wird. Damit erbt
 * diese Funktion ohne Zusatzcode den Takt, die Zustellwege und die
 * Budget-Pruefung.
 *
 * DER TEXT STEHT FEST, wenn der Coach ihn schreibt — er wird beim Senden NICHT
 * neu erzeugt. Das ist Absicht: eine Erinnerung ist kein Bericht, und ein
 * Modellaufruf pro faelliger Nachricht waere ein Kostenposten, der mit der
 * Anzahl geplanter Nachrichten waechst. Was sich aendern KANN (der Plan), soll
 * der Coach deshalb nicht in den Text schreiben, sondern nachfragen.
 */
/**
 * Eigene Zeitangaben des Athleten — der Tag, wie er ihn dem Coach erzaehlt.
 *
 * "Ich arbeite heute bis 17 Uhr", "um 18:30 habe ich einen Termin", "jeden
 * Werktag bis 17 Uhr": bis hierher konnte der Coach das nur zur Kenntnis
 * nehmen. Es landete hoechstens als Gedaechtnis-Notiz, also als Prosa, die
 * beim Planen nicht als belegte Zeit auftauchte — und auf der Tagesachse gar
 * nicht. Jetzt hat es eine Zeile, wie alles andere, das der Coach anfasst
 * ("Datenbank ist der zentrale Ort").
 *
 * EIGENE TABELLE, nicht calendar_events: dort steht, was ein ANBIETER
 * geliefert hat, und der Abruf ist dort die Wahrheit (replaceCalendarEvents
 * ersetzt den Bestand). Ein Eintrag des Athleten haette dort keinen Abruf,
 * der ihn bestaetigt, und waere beim naechsten Sync entweder weg oder ein
 * Fremdkoerper. Hier ist die Tabelle selbst die Wahrheit.
 *
 * DREI ZEILENARTEN, an zwei Spalten erkennbar:
 *   - einmalig:   date gesetzt, weekdays null, regelId null
 *   - Regel:      date null, weekdays gesetzt (ISO-Wochentage, 1 = Mo … 7 = So)
 *   - Ausnahme:   date gesetzt UND regelId gesetzt — an diesem Tag gilt die
 *                 Regel nicht (entfaellt) oder mit anderen Zeiten/Titel.
 * Die Aufloesung fuer einen Tag steht in lib/tagesbloecke.ts (rein, testbar).
 *
 * Eine Regel hat bewusst KEINE Gueltigkeitsspanne: "jeden Werktag bis 17 Uhr"
 * gilt, bis der Athlet etwas anderes sagt — dann wird sie geaendert oder
 * geloescht. Eine einzelne Abweichung ("heute bis 19 Uhr") ist eine Ausnahme,
 * kein Ende der Regel.
 *
 * Uhrzeiten als "HH:MM" in der ORTSZEIT des Athleten, ohne Zone — dieselbe
 * Schreibweise wie planned_workouts.start_time und calendar_events.
 */
export const tagesbloecke = pgTable(
  "tagesbloecke",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Einmaliger Block oder Ausnahme: der Kalendertag (YYYY-MM-DD). Regel: null. */
    date: text("date"),
    /** Regel: die Wochentage, an denen sie gilt (1 = Montag … 7 = Sonntag). Sonst null. */
    weekdays: jsonb("weekdays").$type<number[]>(),
    /**
     * Ausnahme: die Regel, von der dieser Tag abweicht. Faellt die Regel,
     * fallen ihre Ausnahmen mit — eine Ausnahme ohne Regel waere ein Block,
     * der aus dem Nichts gilt.
     */
    regelId: uuid("regel_id").references((): AnyPgColumn => tagesbloecke.id, { onDelete: "cascade" }),
    /** Ausnahme: an diesem Tag entfaellt die Regel ganz. */
    entfaellt: boolean("entfaellt").notNull().default(false),
    /** "HH:MM" Ortszeit. null nur bei allDay. */
    startTime: text("start_time"),
    endTime: text("end_time"),
    allDay: boolean("all_day").notNull().default(false),
    /** Was der Athlet gesagt hat: "Arbeit", "Zahnarzt", "Familie". */
    title: text("title").notNull(),
    /** Woher: "chat" (ueber den Coach) oder "dashboard". Nur Anzeige. */
    quelle: text("quelle").notNull().default("chat"),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("tagesbloecke_user_date_idx").on(t.userId, t.date),
    index("tagesbloecke_user_idx").on(t.userId),
  ],
);

export type Tagesblock = typeof tagesbloecke.$inferSelect;

/** Eine wiederkehrende geplante Nachricht (scheduled_messages.wiederholung). */
export type Wiederholung = {
  /** An diesen Wochentagen, jeweils zur Ortszeit des ersten Termins. */
  tage: Wochentag[];
  /** Kennung der Kette: alle Termine derselben Erinnerung tragen sie. */
  kette: string;
  /** Mit 'storno' beendet — dann wird kein Folgetermin mehr angelegt. */
  beendet?: boolean;
};

export const scheduledMessages = pgTable(
  "scheduled_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Wann sie raus soll — absolut, aus der Ortszeit des Athleten gerechnet. */
    sendAt: timestamp("send_at", { withTimezone: true }).notNull(),
    /** Der fertige Text. Geht unveraendert an Telegram/WhatsApp bzw. in den Chat. */
    text: text("text").notNull(),
    /** Wofuer — nur fuer Anzeige und Diagnose ("Erinnerung", "Nachfrage"). */
    anlass: text("anlass"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /**
     * Reservierung und Versandbeleg GETRENNT, dieselbe Lehre wie bei
     * sent_notifications: ein harter Function-Abbruch nach der Reservierung
     * darf die Nachricht nicht dauerhaft verschlucken. Eine unbestaetigte
     * Reservierung verfaellt nach kurzer Zeit von selbst.
     */
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    /** Vom Athleten oder Coach zurueckgenommen — bleibt als Spur stehen. */
    canceledAt: timestamp("canceled_at", { withTimezone: true }),
    /**
     * Wiederkehrend (seit 31.10.2026, lib/wiederholung.ts): an welchen
     * Wochentagen, und welche Kette. Offen ist immer nur der NAECHSTE Termin;
     * den uebernaechsten legt der Code an, sobald dieser zugestellt oder vom
     * System uebernommen ist. `beendet` setzt nur 'storno'. NULL = einmalig.
     */
    wiederholung: jsonb("wiederholung").$type<Wiederholung | null>(),
  },
  (t) => [
    index("scheduled_messages_faellig_idx").on(t.userId, t.sendAt),
    // Der Cron fragt bei JEDEM Tick ueber alle Athleten: "wer hat etwas
    // Faelliges?" (send_at <= now, weder gesendet noch zurueckgenommen). Ein
    // Teilindex ueber genau diese Zeilen bleibt winzig, egal wie viele
    // zugestellte Erinnerungen sich ansammeln.
    index("scheduled_messages_offen_idx")
      .on(t.sendAt)
      .where(sql`${t.sentAt} is null and ${t.canceledAt} is null`),
  ],
);

// priority: "A" | "B" | "C"
export const races = pgTable(
  "races",
  {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  date: text("date").notNull(),
  priority: text("priority").notNull(),
  sport: text("sport").notNull(),
  note: text("note"),
  /**
   * Wann dieser Wettkampf angelegt bzw. zuletzt geaendert wurde.
   *
   * ERGAENZT am 18.08.2026 fuer die rollende Planung. Ohne einen Zeitstempel
   * laesst sich "seit der letzten Neuplanung ist ein A-Wettkampf dazugekommen"
   * nicht feststellen — und genau das ist einer der Faelle, in denen ein
   * weitergerollter Plan nicht nur ALT, sondern inhaltlich FALSCH wird: der
   * Taper haengt daran. Das Wochenskelett hat aus demselben Grund ein
   * `gesetztAm`, und nur deswegen funktioniert dessen Ausloeser.
   */
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  /**
   * Aus einem als Wettkampfquelle eingestuften Kalender uebernommen (null =
   * von Hand oder ueber den Chat angelegt). Ohne diese Herkunft koennte der
   * Abgleich einen aus dem Kalender GELOESCHTEN Termin nicht wieder entfernen,
   * ohne dabei die manuell gepflegten Wettkaempfe zu gefaehrden.
   *
   * SET NULL statt CASCADE: trennt der Athlet den Kalender, sollen seine
   * Wettkaempfe bleiben — sie sind dann eben von Hand gepflegt. Ein Loeschen
   * waere eine stille Datenvernichtung als Nebenwirkung einer Trennung.
   */
  sourceCalendarId: uuid("source_calendar_id").references(() => calendars.id, { onDelete: "set null" }),
  /** Kennung des Termins beim Anbieter — der stabile Schluessel fuer den Abgleich. */
  sourceEventId: text("source_event_id"),
  /**
   * "wettkampf" (Vorgabe) oder "trainingslager" (Abschnitt 18).
   *
   * Ein Trainingslager ist kein Wettkampf, aber derselbe Art von Marker: ein
   * benannter Zeitraum im Kalender, der die Planung umstellt. Deshalb hier und
   * nicht in einer eigenen Tabelle — Formular, Werkzeug (manage_races) und
   * Kontext-Rendering funktionieren unveraendert weiter, und es kann keine
   * zweite Terminliste entstehen, die auseinanderlaeuft.
   *
   * Wirkung laut 18.1/18.2: Volumen temporaer +30-50 %, AM/PM haeufiger
   * vertretbar, Gating ENGER statt weiter (ein Lager ist der Kontext mit dem
   * hoechsten NFOR-Risiko), danach eine Abklingwoche statt sofortiger
   * Rueckkehr zum alten Volumen.
   *
   * Seit dem 11.11.2026 auch "rennserie" (R-85, 16.4.11): eine MX-Rennserie als Marker vom
   * ersten (date) bis zum letzten Rennen (end_date), Prioritaet "C", Sportart "mx". Die
   * Rennen selbst bleiben eigene Zeilen. getRaces liefert den Marker nur mit
   * `mitRennserien` — rund 40 Stellen werten "kind !== trainingslager" als Rennen;
   * gerechnet wird mit getRennserien (lib/repo.ts).
   */
  kind: text("kind").notNull().default("wettkampf"),
  /** Trainingslager: letzter Tag. Rennserie: Datum des letzten Rennens. Beim Wettkampf null (eintaegig). */
  endDate: text("end_date"),
  /**
   * Abschnitt 16.3: Hoehen- oder Hitzeblock in der Vorbereitung auf DIESEN
   * Wettkampf. "hoehe" | "hitze_kurz" | "hitze_lang", null = keiner.
   *
   * BEWUSST NUR DER TYP, kein Phasenzaehler: die Zeitschiene rechnet
   * lib/mx.ts (vorbereitungsLage) rueckwaerts aus dem Abstand zum
   * Wettkampfdatum. Ein gespeicherter Phasenzaehler koennte steckenbleiben —
   * genau der Fehler, den mesocycle_week jahrelang hatte (blieb fuer immer
   * auf 1, weil ihn niemand fortschrieb).
   */
  vorbereitung: text("vorbereitung"),
  /**
   * Abgeleitetes Streckenprofil aus einer hochgeladenen GPX-Datei (Abschnitt
   * 13.5 Fueling entlang der Strecke, 7.3 Pacing je Abschnitt). Typ:
   * Streckenprofil aus lib/gpx.ts.
   *
   * BEWUSST NICHT die Rohdatei: eine Marathon-GPX hat schnell 40'000
   * Trackpoints und 3-4 MB. Gespeichert wird, was die beiden Abschnitte
   * tatsaechlich brauchen — Distanz, Hoehenmeter und die Einteilung in
   * Anstiege/flache Stuecke/Abfahrten. Das sind ein paar Kilobyte und
   * ueberlebt jede Neuberechnung der Empfehlungen. Dazu seit 23.12.2026 die
   * ausgeduennte Linie fuer die Uhr (`spur`, bis 40 KB): getRaces laesst sie
   * weg, neue Leser sollen es auch.
   *
   * null heisst: keine Strecke hinterlegt. Dann bleibt es beim rein
   * zeitbasierten Verpflegungsschema aus 13.4 — 13.5 ist ausdruecklich eine
   * Verfeinerung, kein Ersatz.
   */
    course: jsonb("course").$type<Streckenprofil | null>(),
  /**
   * Der Wettkampf wurde abgesagt — Zeitpunkt der Absage, null = findet statt.
   *
   * ZEITSTEMPEL STATT SCHALTER, weil die Frage "seit wann weiss die Planung
   * davon?" beantwortbar bleiben muss: ein Taper, der noch auf ein bereits
   * abgesagtes Spiel hinlief, ist an diesem Datum erkennbar.
   *
   * NICHT GELOESCHT, und das ist der Kern: (a) der Athlet will SEHEN, dass
   * der Termin abgesagt wurde, nicht dass er spurlos verschwindet; (b) steht
   * er weiterhin im Wettkampfkalender, legte ihn der naechste Abgleich sofort
   * wieder an — eine Absage waere damit nach Minuten weg; (c) ein abgesagtes
   * Rennen bleibt Teil der Saisonhistorie.
   *
   * DIE WIRKUNG SITZT IN getRaces (lib/repo.ts): abgesagte Wettkaempfe werden
   * dort standardmaessig NICHT geliefert. 21 Stellen lesen Wettkaempfe, und
   * ein Feld, das jede davon einzeln pruefen muesste, waere genau die Sorte
   * Regel, die irgendwo vergessen wird. So ist der vergessene Fall der
   * harmlose: die Stelle sieht den Termin gar nicht, statt ihn faelschlich
   * als anstehend zu behandeln. Sehen will ihn nur, wer ausdruecklich danach
   * fragt (die Anzeige auf /plan).
   */
  cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  /** Grund der Absage, wie der Athlet ihn genannt hat ("Platz gesperrt"). */
  cancelNote: text("cancel_note"),
  /**
   * Eckdaten der Strecke und der Stand der Streckensuche (Typ
   * WettkampfEckdaten, Migration 0107).
   *
   * EIGENE SPALTE, nicht in `course` und nicht in `wettkampf_daten`:
   * `course` ist das aus einer Datei gerechnete Profil — Eckdaten gibt es auch
   * ohne Datei, und ein Profil ohne Segmente liesse racePlan eine flache
   * Strecke pacen. Und `rennBlock` in lib/coach.ts behandelt jede Zeile mit
   * wettkampf_daten als "Rennen mit Diagnostik". Entscheid vom 23.09.2026:
   * Eckdaten als eigenes Feld statt Freitext in der Notiz.
   */
  eckdaten: jsonb("eckdaten").$type<WettkampfEckdaten | null>(),
  /**
   * R-60 / R-65 (16.5.1, 16.6): Rennresultat mit Segmenten und Perzentilen,
   * das daraus hergeleitete Zeitbudget und die vorab fixierte Renntaktik.
   * Typ WettkampfDaten. null = nichts erfasst.
   *
   * jsonb statt Spalten, weil die Segmente je Sportart anders heissen (8
   * Laeufe + 8 Stationen + Roxzone bei Hyrox, Swim/T1/Bike/T2/Run beim
   * Triathlon, Rundenzeiten bei MX). Migration 0101.
   */
  wettkampfDaten: jsonb("wettkampf_daten").$type<WettkampfDaten | null>(),
  },
  // Ein Kalender-Termin darf hoechstens EINEN Wettkampf erzeugen — sonst
  // legte jeder Abgleich denselben Match erneut an. Manuell gepflegte
  // Wettkaempfe haben hier ueberall NULL, und Postgres behandelt NULLs als
  // verschieden: die Einschraenkung beruehrt sie also gar nicht.
  (t) => [
    unique("races_source_event_unique").on(t.userId, t.sourceCalendarId, t.sourceEventId),
    // getRaces liest je Athlet nach Datum (Taper, Saisonstrahl, Kontext) — der
    // Unique-Index oben beginnt mit user_id, sortiert aber nach Kalender.
    index("races_user_date_idx").on(t.userId, t.date),
  ],
);

// Es gab hier einmal eine Spalte `status` ("heute" | "geplant"). Sie wurde
// bei jedem Schreiben gesetzt und beim Lesen nie benutzt: die Aufloesung
// (lib/plan.ts ladePlanSicht) leitet den Wert ohnehin aus dem Datum ab, denn
// eine gespeicherte Angabe ist am Tag darauf falsch. Was tatsaechlich
// passiert ist, steht in outcome (s.u.) bzw. wird zur Lesezeit aus den
// Aktivitaeten abgeleitet (lib/plan.ts comparePlanToActual).
//
// Wenn hier für die nächsten 7 Tage Zeilen existieren, zeigen Dashboard/Plan
// diese statt des generierten Standardplans (siehe lib/plan.ts getActivePlan)
// — der Weg, wie ein hochgeladener Phasenplan (lib/phasePlan.ts) den Coach
// tatsächlich steuert, nicht nur begleitend im Chat erwähnt wird. note trägt
// die Quelle (z.B. Dateiname), damit die UI anzeigen kann, woher der Plan
// stammt.
export const plannedWorkouts = pgTable("planned_workouts", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  date: text("date").notNull(),
  day: text("day").notNull(),
  /**
   * Tagesabschnitt (Abschnitt 8.4) — "ganztags" (Vorgabe), "am" oder "pm".
   *
   * Bis hierher galt implizit EINE Einheit pro Tag. Ein Unique-Key gab es nie
   * (weder im Schema noch in der Datenbank), mehrere Zeilen pro Datum waren
   * technisch also schon immer moeglich — der Code hat sie nur nie erzeugt und
   * an sieben Stellen stillschweigend die erste genommen
   * (`plan.find(p => p.date === …)`).
   *
   * Der Slot macht die zweite Einheit IDENTIFIZIERBAR. Das ist der Kern:
   * ohne ihn liessen sich zwei Zeilen desselben Tags weder gezielt aendern
   * noch getrennt auf die Uhr pushen noch idempotent in den Kalender
   * schreiben (die Termin-Kennung leitet sich aus userId + Datum ab).
   *
   * "ganztags" ist bewusst der Default und kein NULL: eine Einheit ohne
   * AM/PM-Aufteilung ist eine Aussage ("den ganzen Tag verfuegbar"), kein
   * fehlender Wert. Bestandszeilen bekommen ihn per Migration, und fuer einen
   * Athleten mit einer Einheit pro Tag aendert sich dadurch nichts.
   *
   * REIHENFOLGE (8.4): am < ganztags < pm. Ein Tag hat hoechstens einen
   * "ganztags"-Eintrag ODER ein am/pm-Paar — gemischt waere die Reihenfolge
   * nicht mehr eindeutig, und genau daran haengt die 8.4-Regel "die
   * Prioritaets-Einheit zuerst".
   */
  slot: text("slot").notNull().default("ganztags"),
  title: text("title").notNull(),
  detail: text("detail").notNull().default(""),
  note: text("note"),
  /**
   * Woher stammt diese Zeile?
   *
   * "coach"    — vom Coach geplant, vom Athleten vereinbart oder aus einem
   *              hochgeladenen Dokument. Eine Entscheidung. Wird nie
   *              automatisch verworfen.
   * "standard" — aus dem deterministischen Rhythmus gesaet (lib/planner.ts
   *              generateWeekPlan), weil noch nichts Besseres da war.
   *
   * WARUM ES DIESE SPALTE BRAUCHT. Bis Phase 1 wurde der Standardplan bei
   * JEDEM Seitenaufruf und JEDEM Kontextaufbau neu gerechnet und nie
   * gespeichert. Der Coach nannte damit Einheiten, zu denen es keine Zeile
   * gab — und `edit_planned_workouts` konnte sie nicht anfassen, weil es
   * nichts zum Anfassen gab. Jetzt wird gesaet; die Herkunft unterscheidet
   * die Saat von einer echten Abmachung.
   *
   * Daran haengen zwei Dinge:
   *   - isCustom (lib/plan.ts) heisst jetzt "mindestens eine Zeile im Fenster
   *     ist KEINE Saat" statt "es gibt ueberhaupt Zeilen".
   *   - Aendert sich Sportart, Level oder Wochenskelett, werden Saat-Zeilen
   *     verworfen und neu gesaet. Eine "coach"-Zeile ueberlebt das.
   *
   * Default "coach": Bestandszeilen stammen alle aus der KI-Planung oder vom
   * Athleten. Der sichere Fehler waere, eine Abmachung faelschlich als Saat
   * zu behandeln — deshalb ist "standard" der Wert, der ausdruecklich gesetzt
   * werden muss.
   */
  herkunft: text("herkunft").notNull().default("coach"),
  // Ausdrückliche Rückmeldung des Athleten zu einem VERGANGENEN Tag, gesetzt
  // über mark_workout_outcome (lib/planEditTool.ts). Überstimmt die
  // Ableitung aus den Aktivitäten: die matcht nur über das Datum, also gilt
  // 20 Minuten Ausrollen dort als "geplanter 25-km-Longrun gemacht". Genau
  // das konnte bisher niemand korrigieren.
  // null = keine Rückmeldung, dann wird wie bisher abgeleitet.
  outcome: text("outcome"), // "erledigt" | "ausgefallen" | "teilweise"
  // Warum ausgefallen (krank, keine Zeit, bewusst gestrichen) bzw. was
  // anders war. Bewusst NICHT das bestehende note-Feld, das trägt die
  // Herkunft des Plans (z.B. Dateiname).
  outcomeNote: text("outcome_note"),
  // Welcher Session-TYP ist das (Abschnitt 16.1)? Die Gate-Matrix richtet die
  // Staerke einer Reduktion ausdruecklich nach dem Typ statt pauschal: eine
  // lockere Z1/Z2-Einheit wird praktisch nie wegen Form/Stress/HRV gestrichen,
  // eine Schwelleneinheit moderat, HIT am empfindlichsten.
  //
  // Ohne diese Spalte muss der Typ aus dem Titel geraten werden
  // (sessionTypAusText in lib/gating.ts) — das funktioniert fuer "6x800m" und
  // "Ruhetag", aber nicht zuverlaessig fuer alles dazwischen. Der Coach setzt
  // ihn deshalb bei der Planung selbst mit.
  // "z1z2" | "schwelle" | "hit" | "kraft" | "wettkampf" | "ruhe" | "fix"
  sessionTyp: text("session_typ"),
  /**
   * Geplante Dauer in Minuten — STRUKTURIERT, nicht im Fliesstext.
   *
   * Sie stand bisher nur im `detail` ("35 Min Zone 1-2") und wurde bei Bedarf
   * per Regex zurueckgeparst (dauerAusText). Damit liess sich nichts rechnen:
   * es gab keine Pruefung, ob die Wochensumme zum vereinbarten Wochenbudget
   * passt — der Nutzer meldete genau das ("zeit steht im training und wird
   * nicht beruecksichtigt").
   *
   * null bedeutet "keine Dauer" (Ruhetag) oder Altbestand vor dieser Spalte;
   * dauerAusText bleibt als Rueckfall fuer beides.
   */
  durationMin: integer("duration_min"),
  // ── ECHTE ARBEITSZEIT EINER HARTEN EINHEIT (11.11.2026) ──────────────────
  //
  // Minuten im Zielband, Pausen, Ein- und Auslaufen NICHT mitgezaehlt: 3x13x30/15
  // sind 19.5, 5x6 Min an der Schwelle 30. Pflicht fuer "hit" und "schwelle" in
  // allen drei Schreibwegen (Neuaufbau, Nachtlauf, Edit-Werkzeug). Daran haengt,
  // ob die Einheit als Reiz der Woche zaehlt (lib/reiz.ts, Mindestdosis 15/12
  // Min, Fynns Trainingsdokument 4.2 Punkt 4): eine einzelne 30/15-Serie "faerbt"
  // eine Einheit, fuellt sie aber nicht. NULL = nicht angegeben (Zeilen von vor
  // dem 11.11.2026) — zaehlt wie bisher, laeuft mit dem Planfenster aus.
  arbeitMin: integer("arbeit_min"),
  /**
   * Startzeit in Ortszeit, "HH:MM". null heisst "keine feste Uhrzeit".
   *
   * DER ANLASS (belegt, 01.09.2026): Fynns Zeile "Fussballtraining (fix)"
   * trug im Freitext "Fester Vereinstermin 19:30-21:00 Uhr" und im slot
   * "ganztags". Die Tagesachse setzte sie deshalb auf die Slot-Mitte, also
   * 13 Uhr — ein Abendtermin stand mittags. In Produktion tragen 51 von 23
   * sichtbaren Planzeilen eine Uhrzeit im Freitext; das ist kein Randfall,
   * sondern der Normalfall bei fixen Terminen.
   *
   * WARUM EINE SPALTE UND NICHT NUR DAS PARSEN: was der Coach ausdruecklich
   * setzt, muss den Freitext schlagen koennen. Das Lesen aus dem Text bleibt
   * daneben bestehen (lib/startzeit.ts) — es rettet den Altbestand, ohne dass
   * irgendjemand neu planen muss.
   *
   * SLOT BLEIBT. Er traegt die 8.4-Reihenfolge (am < ganztags < pm) und die
   * Identitaet der zweiten Tageseinheit. Die Startzeit ist die feinere
   * Angabe, nicht ihr Ersatz.
   */
  startTime: text("start_time"),
  // ── IM GESPRAECH VEREINBART — ueberlebt eine Neuplanung ──────────────────
  //
  // DER ANLASS (belegt, 11.08.2026): der Athlet vereinbarte um 19:04 im Chat,
  // am naechsten Tag statt des Laufs eine Radtour zu machen. Um 20:46 trug er
  // vier Fussballmatches ein, was eine volle Neuplanung ausloeste — und
  // replacePlannedWorkouts loescht ab HEUTE alles, also auch den morgigen Tag.
  // Am naechsten Morgen stand wieder der Lauf im Plan, ohne jeden Hinweis,
  // dass etwas ueberschrieben wurde.
  //
  // Gesetzt wird die Spalte ausschliesslich von setPlannedWorkout, und das
  // ruft nur lib/planEditTool.ts auf — also genau dann, wenn der Athlet und
  // der Coach sich im Gespraech auf diesen Tag geeinigt haben. Eine
  // Neuplanung darf so einen Tag danach weder loeschen noch ueberschreiben;
  // sie erfaehrt stattdessen davon und plant drumherum (lib/phasePlan.ts).
  //
  // Die Pins sammeln sich NICHT an: ein Tag verliert seine Bedeutung, sobald
  // er vergangen ist, und "Zurueck zum Standard-Plan" raeumt alles ab.
  pinned: boolean("pinned").notNull().default(false),
  // Watch-Push (lib/garminWorkouts.ts): watchEligible entscheidet der Coach
  // selbst pro Tageseinheit bei der Plan-Erstellung (lib/phasePlan.ts) — NIE
  // pauschal alles, z.B. ein fest verankertes Vereinstraining ("Fussball-
  // training (fix)") ist nie watch-eligible, eine vom Coach selbst designte
  // strukturierte Einheit i.d.R. schon. watchPlan enthält die für den
  // Watch-Push nötige Struktur (Sportart + Dauer + optionales Ziel), getrennt
  // vom freien Prosa-Text in detail. watchStatus verfolgt den tatsächlichen
  // Sync-Zustand — "auf der Uhr" darf in der UI NUR bei "pushed" stehen,
  // nicht schon, weil ein Plan überhaupt individuell ist.
  watchEligible: boolean("watch_eligible").notNull().default(false),
  watchPlan: jsonb("watch_plan").$type<WatchPlan>(),
  watchStatus: text("watch_status").notNull().default("none"), // "none" | "pending_approval" | "pushed" | "push_failed"
  garminWorkoutId: text("garmin_workout_id"),
  garminScheduleId: text("garmin_schedule_id"),
  watchPushError: text("watch_push_error"),
  /**
   * Wie oft der Push fuer diese Zeile schon gescheitert ist.
   *
   * Damit wird ein fehlgeschlagener Push WIEDERHOLT, statt fuer immer liegen
   * zu bleiben: bisher fasste das Aufhol-Netz nur "pending_approval" an, und
   * eine Zeile, die einmal auf "push_failed" landete (abgelaufene Sitzung im
   * falschen Moment), erreichte die Uhr nie wieder — der zweite gemeldete
   * Fall, "Aenderungen wurden gar nicht uebernommen".
   *
   * Der Zaehler ist die Bremse: nach WATCH_PUSH_MAX_VERSUCHE ist Schluss.
   * Sonst haemmerte ein dauerhaft kaputtes Token alle paar Minuten gegen
   * Garmins INOFFIZIELLE Schnittstelle, deren Anti-Bot-System hier schon
   * einmal nach zwei Versuchen zugeschlagen hat.
   */
  watchPushAttempts: integer("watch_push_attempts").notNull().default(0),
  /**
   * Reservierung fuer den Uhr-Push — verhindert, dass zwei gleichzeitige
   * Laeufe dieselbe Einheit zweimal anlegen.
   *
   * WARUM ES SIE BRAUCHT: der Push liest den Status, ruft Garmin, und
   * schreibt den Status erst DANACH. In diesem Fenster (mehrere Sekunden,
   * weil Struktur-Erzeugung und zwei Garmin-Requests dazwischenliegen) sehen
   * parallele Anstoesse die Zeile weiterhin als "noch nicht gepusht". Und
   * Anstoesse gibt es reichlich: der 10-Minuten-Cron, jeder App-Besuch, jede
   * Planaenderung im Chat. Jeder Lauf legte sein eigenes Workout an — so
   * standen am selben Tag vier Trainings auf der Uhr.
   *
   * Dasselbe Muster wie activities.coachNoteClaimedAt und
   * athleteProfiles.morningBriefingClaimedAt: eine Reservierung, die nach
   * WATCH_PUSH_CLAIM_TTL_MS von selbst verfaellt. Das ist noetig, weil ein
   * harter Vercel-Kill jedes try/catch und jedes finally umgeht — ohne
   * Verfall bliebe die Einheit fuer immer gesperrt.
   */
  watchPushClaimedAt: timestamp("watch_push_claimed_at", { withTimezone: true }),
},
(t) => [
  // Bisher gab es auf dieser Tabelle GAR KEINEN Index ausser dem Primary Key
  // auf id — jede Abfrage nach (Athlet, Datum) war ein Seq Scan. Das fiel bei
  // einer Zeile pro Tag nicht auf; mit AM/PM verdoppelt sich die Zeilenzahl,
  // und es kommen Abfragen pro Slot dazu.
  //
  // Bewusst NICHT unique auf (userId, date, slot): replacePlannedWorkouts
  // arbeitet per Delete-then-Insert OHNE Transaktion. Ein Unique-Verstoss
  // mitten drin (z.B. weil das Modell denselben Tag zweimal liefert) liesse
  // den Plan ab heute LEER zurueck — schlimmer als die Duplikate, die er
  // verhindern soll. Gegen Duplikate schuetzt stattdessen `entdoppelt` in
  // lib/plan.ts, also die Stelle, an der sie entstehen.
  index("planned_workouts_user_date_idx").on(t.userId, t.date),
]);

/**
 * Was ein Ziel braucht, um seinen Eintrag spaeter wiederzufinden.
 *
 * Bewusst jsonb statt zweier Spalten `externeId`/`externeIdZwei`: wie viele
 * Kennungen ein Ziel braucht, ist eine Eigenschaft DES ZIELS. Garmin fuehrt
 * zwei (Workout und Termin), Wahoo zwei (plan und workout), Intervals.icu
 * eine. Eine Spalte namens "externeIdZwei" waere fuer jeden Leser bedeutungslos
 * — welcher Adapter welche Kennung meint, gehoert in den Adapter.
 */
export type UhrZielKennungen = Record<string, string>;

/**
 * Ein Eintrag je (geplanter Einheit, Ziel) — die Grundlage dafuer, dass eine
 * Einheit auf MEHR ALS EINEM Geraet liegen kann.
 *
 * WARUM EINE TABELLE UND NICHT WEITERE SPALTEN: `planned_workouts` traegt seit
 * Juli `garmin_workout_id` und `garmin_schedule_id` — zwei Spalten fuer EIN
 * Ziel. Ein zweites Ziel haette zwei weitere gebraucht, ein drittes wieder
 * zwei; und `watch_status` kann per Konstruktion nur den Zustand EINES Ziels
 * halten. Genau daran haengt die Aussage "auf der Uhr": mit zwei Zielen ist sie
 * ohne Angabe, welches, nicht mehr wahr.
 *
 * GARMIN BLEIBT VORERST AUF SEINEN SPALTEN. Der Pfad laeuft bei echten
 * Athleten, ist mit 22 Charakterisierungstests festgenagelt
 * (tests/uhrPushGarmin.test.mjs) und darf sich im Verhalten nicht aendern.
 * Das ist KEINE zweite Wahrheit: der Zustand jedes Ziels liegt an genau EINER
 * Stelle — Garmins in den Spalten, der aller anderen hier. Wer "auf welchen
 * Geraeten liegt diese Einheit" beantworten will, fuehrt beide zusammen
 * (lib/uhr/zielZustand.ts); umziehen laesst sich Garmin spaeter in einem
 * eigenen Schritt.
 *
 * DIE WAISE IST DIESELBE ZEILE, nicht eine zweite Liste. `planned_workout_id`
 * ist bewusst ON DELETE SET NULL statt CASCADE: raeumt eine Neuplanung die
 * Zeile weg, bleibt die KENNUNG stehen — sonst wuerfe man weg, womit man den
 * Eintrag beim Anbieter noch loeschen koennte, und auf der Uhr bliebe eine
 * Leiche, die niemand mehr findet. Genau diese Fehlerklasse hat am 12.08.2026
 * vier Trainings an einem Freitag in Garmin stehen lassen. Eine Zeile mit
 * `planned_workout_id IS NULL` und einer Kennung IST der Auftrag zum
 * Abraeumen; sie verschwindet, wenn der Anbieter die Loeschung bestaetigt hat.
 * Deshalb braucht es hier auch keinen Deckel wie bei `watch_orphans` (50).
 *
 * Das Unique laeuft ueber (planned_workout_id, ziel). NULL zaehlt in Postgres
 * als verschieden — mehrere Waisen desselben Ziels stehen sich also nicht im
 * Weg, waehrend eine lebende Einheit je Ziel garantiert nur einmal vorkommt.
 */
export const watchZiele = pgTable(
  "watch_ziele",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    plannedWorkoutId: uuid("planned_workout_id").references(() => plannedWorkouts.id, { onDelete: "set null" }),
    /** "intervals" | "wahoo" | "apple" — die ZielKennung aus lib/uhr/faehigkeiten.ts. */
    ziel: text("ziel").notNull(),
    kennungen: jsonb("kennungen").$type<UhrZielKennungen>(),
    /** "offen" (bereit, noch nicht draussen) | "gesetzt" | "fehler" */
    status: text("status").notNull().default("offen"),
    fehler: text("fehler"),
    /**
     * Wie oft der Versuch schon gescheitert ist. Ohne Obergrenze wuerde eine
     * dauerhaft kaputte Verbindung alle zehn Minuten einen neuen Anlauf gegen
     * den Anbieter fahren — dieselbe Ueberlegung wie
     * planned_workouts.watch_push_attempts.
     */
    versuche: integer("versuche").notNull().default(0),
    /** Reservierung mit Verfall, damit ein harter Function-Abbruch nicht sperrt. */
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    /**
     * Der Tag der Einheit, kopiert. Ueberlebt als einziges die Loeschung der
     * Planzeile — ohne ihn wuesste eine Waise nicht mehr, ob sie ueberhaupt
     * noch in der Zukunft liegt und damit ueberhaupt abgeraeumt werden muss.
     */
    datum: text("datum"),
    aktualisiertAm: timestamp("aktualisiert_am", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("watch_ziele_workout_ziel_unique").on(t.plannedWorkoutId, t.ziel),
    index("watch_ziele_user_ziel_idx").on(t.userId, t.ziel),
  ],
);

// Strukturiertes Gedächtnis (nach Vorbild von Claude.ai-Memory) statt eines
// einzelnen wachsenden Freitext-Felds — einzelne, für sich stehende
// Einträge, die auf /profil einsehbar und einzeln löschbar sind. source
// dokumentiert die Herkunft ("manual", "pdf:<dateiname>", "chat").
// Ohne Index auf user_id war JEDE Abfrage dieser Tabelle ein voller
// Tabellenscan — und es sind die drei am schnellsten wachsenden im
// Projekt (ein Chat-Verlauf hatte nach vier Tagen schon 83 Zeilen). Der
// Zugriff ist immer derselbe: alles eines Athleten, neueste zuerst.
export const memoryEntries = pgTable("memory_entries", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  content: text("content").notNull(),
  source: text("source").notNull().default("manual"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  // ── WAS FUER EIN EINTRAG (lib/engines/gedaechtnisStruktur.ts, R-131, 25.12.2026) ──
  // Alles leer heisst: von frueher. Dann leitet das Modul Art und Urheber aus Quelle und
  // Wortlaut ab und schreibt nichts zurueck: Abgeleitetes ist keine Angabe.
  art: text("art").$type<GedaechtnisArt>(),
  urheber: text("urheber").$type<GedaechtnisUrheber>(),
  /** Wovon er handelt («Doppeltage»). Zu einem Thema gilt nur ein Stand. */
  thema: text("thema"),
  /** Der letzte Tag, an dem er gilt (YYYY-MM-DD). */
  gueltigBis: text("gueltig_bis"),
  /** Seit wann ein neuerer an seiner Stelle gilt (YYYY-MM-DD), und welcher. */
  ersetztAm: text("ersetzt_am"),
  ersetztDurch: uuid("ersetzt_durch").references((): AnyPgColumn => memoryEntries.id, { onDelete: "set null" }),
}, (t) => [
  index("memory_entries_user_created_idx").on(t.userId, t.createdAt),
  index("memory_entries_ersetzt_durch_idx").on(t.ersetztDurch).where(sql`${t.ersetztDurch} is not null`),
]);

/**
 * Messreihen, die health_metrics nicht kennt (Magermasse, Bauchumfang): eine Zahl je Groesse und
 * Tag. Bis Dezember 2026 standen sie als Text im Gedaechtnis und gingen in jede Nachricht mit
 * (lib/messreihen.ts, R-131).
 */
export const messwerte = pgTable(
  "messwerte",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** YYYY-MM-DD, wie in health_metrics. */
    datum: text("datum").notNull(),
    groesse: text("groesse").notNull(),
    wert: doublePrecision("wert").notNull(),
    einheit: text("einheit").notNull().default(""),
    quelle: text("quelle").notNull().default("gespraech"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("messwerte_user_groesse_datum").on(t.userId, t.groesse, t.datum)],
);

// role: "user" | "assistant"
export const coachMessages = pgTable("coach_messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  role: text("role").notNull(),
  content: text("content").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("coach_messages_user_created_idx").on(t.userId, t.createdAt)]);

/**
 * Quellen, deren Eintrag die TAGESSUMME ist statt einer einzelnen Mahlzeit.
 *
 * Cronometer liefert über Apple Health eine Tagesbilanz. Für einen Tag mit so
 * einem Eintrag gilt AUSSCHLIESSLICH er — die per Foto oder Chat geschätzten
 * Einzeleinträge desselben Tages kämen sonst zusätzlich dazu und die Bilanz
 * zeigte fast das Doppelte.
 *
 * Bewusst hier und nicht in lib/nutritionStore.ts: der Coach-Kontext
 * (lib/coach.ts) braucht dieselbe Regel, und nutritionStore importiert bereits
 * aus coach.ts — ein Import in die Gegenrichtung wäre ein Zyklus. Vorher hatte
 * nur der Speicher die Regel: /ernaehrung zeigte 2'800 kcal, der Coach sagte im
 * selben Moment 4'100.
 */
// MyFitnessPal und Yazio kommen ueber die Sync-App denselben Weg wie
// Cronometer (Tagessumme aus HealthKit, lib/healthkit/abbildung.ts) und
// gelten deshalb ebenso als Tagesbilanz.
export const EXTERNE_TAGESBILANZ_QUELLEN: ReadonlySet<string> = new Set(["Cronometer", "MyFitnessPal", "Yazio"]);

export const meals = pgTable("meals", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  // Woher der Eintrag stammt: "Foto" (Bild-Analyse), "Chat" (im Gespraech
  // erwaehnt) oder "Cronometer" (Tagessumme aus Apple Health, siehe
  // app/api/connections/apple-health/ingest).
  //
  // WICHTIG fuer die Tagesbilanz: ein Cronometer-Eintrag ist die SUMME des
  // ganzen Tages, kein einzelnes Essen. Er ERSETZT deshalb die Einzeleintraege
  // dieses Tages, statt zu ihnen addiert zu werden — sonst zaehlte alles
  // doppelt, wenn jemand fotografiert UND in Cronometer loggt
  // (siehe lib/nutritionStore.ts).
  source: text("source").notNull().default("Foto"),
  dish: text("dish").notNull(),
  calories: integer("calories").notNull(),
  protein: integer("protein").notNull(),
  carbs: integer("carbs").notNull(),
  fat: integer("fat").notNull(),
  verdict: text("verdict").notNull(),
  tip: text("tip").notNull(),
  // Nur bei Tagesbilanzen aus Apple Health gesetzt (Typ Naehrstoffe). Foto-
  // und Chat-Eintraege schaetzen nur die vier Grosswerte.
  naehrstoffe: jsonb("naehrstoffe").$type<Naehrstoffe>(),
}, (t) => [index("meals_user_created_idx").on(t.userId, t.createdAt)]);

/**
 * Der Wochen-Ernaehrungsplan (lib/essplan.ts) — je Athlet und Starttag EINE
 * Zeile.
 *
 * Eine eigene Tabelle statt eines Profilfelds: die Seite, der Coach und der
 * Versand lesen denselben gespeicherten Plan, und ein Plan, der sieben Tage
 * gilt, ist ein Datensatz mit Anfang und Ende — nicht ein Zustand des
 * Profils. Aeltere Plaene bleiben stehen (ein paar Zeilen im Jahr); welcher
 * gilt, entscheidet der juengste Starttag, der heute einschliesst.
 *
 * Neu erstellt fuer DENSELBEN Starttag ersetzt die Zeile (Unique), statt eine
 * zweite daneben zu legen.
 */
export const ernaehrungsplaene = pgTable(
  "ernaehrungsplaene",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Erster der sieben Tage (ISO, Ortszeit des Athleten). */
    startDatum: text("start_datum").notNull(),
    inhalt: jsonb("inhalt").$type<EssplanInhalt>().notNull(),
    grundlage: jsonb("grundlage").$type<EssplanGrundlage>().notNull(),
    /** "automatisch" | "seite" | "coach" — wer ihn angestossen hat. */
    quelle: text("quelle").notNull(),
    /** Wunsch, mit dem er entstand ("mehr Meal Prep") — leer beim automatischen Lauf. */
    anweisung: text("anweisung"),
    erstelltAm: timestamp("erstellt_am", { withTimezone: true }).notNull().defaultNow(),
    /** Gesetzt, wenn der Coach danach eine Mahlzeit getauscht hat. */
    geaendertAm: timestamp("geaendert_am", { withTimezone: true }),
  },
  (t) => [unique("ernaehrungsplaene_einmal").on(t.userId, t.startDatum)],
);

// ── Uebungsvideos, gemeinsam gewaehlt (24.09.2026, lib/uebungVideoWahl.ts) ────
//
// Zeigt ein Video bei einer Uebung etwas anderes (gemeldet: Rugby statt Nordic
// Hamstring Curl), sperrt der Athlet es und waehlt ein neues — und das gilt
// danach fuer ALLE bei dieser Uebung. Die Liste in lib/uebungVideos.ts ist nur
// der Ausgangspunkt.
//
// ZWEI TABELLEN, GETRENNT NACH PERSONENBEZUG. Die Pruefer-Runde vom 24.09.
// fand in der ersten Fassung (eine Tabelle mit user_id SET NULL, Sperre nur
// ueber die persoenlichen Urteile): loescht der Athlet, der das Rugby-Video
// gesperrt hat, sein Konto, gehen seine Urteile per Kaskade mit — und das
// Video kam fuer alle zurueck. Deshalb steht die Sperre jetzt am Video selbst,
// ohne Person, und ueberlebt jede Kontoloeschung. Was eine Person getan hat,
// steht getrennt und geht mit ihrem Konto.

/**
 * Die Videos einer Uebung, die die Athleten gewaehlt oder gesperrt haben — OHNE
 * Personenbezug (kein user_id, gehoert keinem Athleten, kein Konto-Export).
 * Ein Video aus der Liste steht hier erst, wenn es jemand sperrt.
 */
export const uebungVideos = pgTable(
  "uebung_videos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** "kniebeuge", "nordic_hamstring" oder "frei:plyometrie stufe" (lib/uebungVideos.ts uebungsSchluessel). */
    schluessel: text("schluessel").notNull(),
    /** YouTube-Video-ID, 11 Zeichen. */
    videoId: text("video_id").notNull(),
    /** Titel und Kanal laut oEmbed (bei einem gesperrten Listen-Video: aus der Liste). */
    titel: text("titel").notNull(),
    kanal: text("kanal").notNull().default(""),
    /** Zuletzt von einem Athleten gewaehlt — die juengste Wahl gewinnt. null: nur gesperrt, nie gewaehlt. */
    gewaehltAm: timestamp("gewaehlt_am", { withTimezone: true }),
    /** Gesperrt ("passt nicht" oder ersetzt): diese Uebung zeigt es niemandem mehr. */
    gesperrtAm: timestamp("gesperrt_am", { withTimezone: true }),
    /** "andere_uebung" | "schlecht_erklaert" | "anderes" | "ersetzt" */
    sperrGrund: text("sperr_grund"),
    erstelltAm: timestamp("erstellt_am", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("uebung_videos_einmal").on(t.schluessel, t.videoId)],
);

/**
 * Was ein Athlet mit einem Video getan hat: "gesehen" (abgespielt — zaehlt fuer
 * "geprueft"), "abgelehnt" (gesperrt; nur wer es war, kann es zuruecknehmen)
 * oder "gewaehlt". Je Athlet, Uebung, Video und Urteil hoechstens eine Zeile,
 * damit ein Athlet nur einmal zaehlt. Geht mit dem Konto — die Sperre in
 * uebung_videos bleibt.
 */
export const uebungVideoUrteile = pgTable(
  "uebung_video_urteile",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    schluessel: text("schluessel").notNull(),
    videoId: text("video_id").notNull(),
    /** "gesehen" | "abgelehnt" | "gewaehlt" */
    urteil: text("urteil").notNull(),
    /** Beim Ablehnen: "andere_uebung" | "schlecht_erklaert" | "ersetzt" | "anderes". */
    grund: text("grund"),
    erstelltAm: timestamp("erstellt_am", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("uebung_video_urteile_einmal").on(t.userId, t.schluessel, t.videoId, t.urteil),
    index("uebung_video_urteile_schluessel_idx").on(t.schluessel),
  ],
);

// Verknüpft Telegram/WhatsApp-Chats mit einem Account: Nutzer generiert im
// Dashboard einen kurzlebigen Code, bestätigt ihn im jeweiligen Chat.
export const linkCodes = pgTable("link_codes", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  channel: text("channel").notNull(), // "telegram" | "whatsapp"
  code: text("code").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Garmins EIGENE Trainingsanalyse pro Tag — VO2max, Trainingsstatus, Training
// Readiness, Wettkampfprognosen, Laktatschwelle, FTP, Endurance/Hill Score,
// Schritte, Intensitaetsminuten, Atmung, SpO2, Bestleistungen.
//
// Warum eine eigene Tabelle und nicht health_metrics: das sind keine
// Rohmesswerte einer beliebigen Quelle, sondern von Garmin BERECHNETE
// Kennzahlen, die es bei Whoop/Oura/Apple so nicht gibt. Als jsonb abgelegt
// (Typ GarminSnapshot in lib/garminMetrics.ts), weil Garmin die Felder
// jederzeit erweitern kann und eine Spalte pro Kennzahl bei jeder Aenderung
// eine Migration braeuchte.
export const garminMetrics = pgTable(
  "garmin_metrics",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: text("date").notNull(), // "YYYY-MM-DD"
    payload: jsonb("payload").notNull().$type<Record<string, unknown>>(),
    fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("garmin_metrics_user_date_unique").on(t.userId, t.date)],
);

// --- Kostenprotokoll pro API-Aufruf ----------------------------------------
//
// WARUM DAS FEHLTE: bis hierher war die einzige Kostenquelle das Anthropic-
// Dashboard — organisationsweit, ohne Aufteilung nach Athlet und ohne
// Verbindung zu dem, was die App gerade getan hat. Eine Kostenexplosion war
// erst als Monatssumme sichtbar (Session 19: ein Retry-Sturm blieb tagelang
// unbemerkt), und eine Drosselung pro Athlet ist ohne diese Zeilen gar nicht
// baubar.
//
// Eine Zeile pro tatsaechlich abgeschicktem Request — nicht pro Nachricht:
// eine Werkzeug-Runde erzeugt zwei Zeilen, und genau das soll sichtbar sein.
export const apiUsage = pgTable(
  "api_usage",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    model: text("model").notNull(),
    /** Wofuer: "chat" | "morning" | "post-workout" | "nutrition" | "alert" | "plan" | "meal" | ... */
    label: text("label").notNull(),
    inputTokens: integer("input_tokens").notNull().default(0),
    cacheReadTokens: integer("cache_read_tokens").notNull().default(0),
    cacheWriteTokens: integer("cache_write_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    /**
     * Kosten in US-Dollar, zum ZEITPUNKT DES AUFRUFS gerechnet.
     *
     * Bewusst gespeichert statt spaeter neu berechnet: laeuft der
     * Einfuehrungspreis von Sonnet 5 aus, wuerde eine Neuberechnung
     * rueckwirkend alle Altzeilen teurer machen und die Historie verfaelschen.
     */
    costUsd: real("cost_usd").notNull().default(0),
    /** Ueber die Batch API gelaufen (halber Preis)? */
    batch: boolean("batch").notNull().default(false),
    /**
     * Wer den Aufruf tatsaechlich bedient hat: "anthropic" fuer den
     * Direktzugang, sonst der Anbieter-Slug aus OpenRouters Antwort
     * ("deepinfra", "fireworks", …).
     *
     * NICHT redundant zum Modell: dasselbe Modell kostet bei OpenRouter je
     * nach Anbieter zwischen $0.08 und $0.28 pro Mio. Eingabe. Ohne diese
     * Spalte laesst sich eine Kostenzeile nicht erklaeren, und ein
     * Preisvergleich zwischen zwei Modellen waere unsauber, weil man den
     * Anbieter nicht mitvergleicht.
     */
    provider: text("provider"),
    /**
     * Dauer des Aufrufs in Millisekunden.
     *
     * Fehlte bisher komplett — die Latenz war nirgends erfasst, obwohl sie fuer
     * den Telegram-Chat die spuerbarste Groesse ist. Gemessen wurde beim
     * Anbieter-Test eine Spanne von 3.4 bis 48 Sekunden beim selben Modell;
     * ohne diese Spalte bleibt so ein Ausreisser unsichtbar.
     */
    durationMs: integer("duration_ms"),
    /**
     * Denk-Tokens, falls der Anbieter sie getrennt ausweist. Sie stecken
     * BEREITS in output_tokens — hier nur, um den Denk-Anteil sichtbar zu
     * machen, ohne ihn doppelt zu verrechnen.
     */
    reasoningTokens: integer("reasoning_tokens"),
    /**
     * Auf welches Modell urspruenglich geroutet wurde, falls gewechselt wurde.
     * NULL heisst: kein Rueckfall, das gewaehlte Modell hat geantwortet.
     */
    fallbackFrom: text("fallback_from"),
    /** Warum gewechselt wurde: sperre | provider_fehler | timeout. */
    fallbackGrund: text("fallback_grund"),
  },
  // Jede Abfrage geht ueber (Athlet, Zeitraum) — Tages- und Monatssummen,
  // Budget-Pruefung vor jedem Aufruf. Ohne Index waere das ein Seq Scan auf
  // einer Tabelle, die als einzige mit jedem einzelnen Aufruf waechst.
  (t) => [
    index("api_usage_user_created_idx").on(t.userId, t.createdAt),
    // Die GESAMTgrenze (lib/budget.ts gesamtlage) summiert ueber alle Athleten
    // nach Zeitraum — vor jedem Modellaufruf. Ohne eigenen Index laeuft das am
    // (user_id, created_at)-Index vorbei ueber die ganze Tabelle.
    index("api_usage_created_idx").on(t.createdAt),
  ],
);

/**
 * Modellwahl pro Athlet — Schritt 4 der Anbieter-Umstellung.
 *
 * AUFLOESUNGSREIHENFOLGE (lib/llm/modellWahl.ts): Athleten-Wert -> globale
 * Vorgabe -> die im Code hinterlegte Wahl aus lib/modelRouting.ts. Jedes Feld
 * loest EINZELN auf: wer nur das Chat-Modell setzt, behaelt fuer alles andere
 * die Vorgabe.
 *
 * WARUM EIGENE TABELLE statt Spalten auf athlete_profiles: das Profil ist die
 * fachliche Beschreibung des Athleten (Sport, Ziel, Schwellen) und wird auf
 * praktisch jeder Seite geladen. Die Modellwahl ist Betriebskonfiguration,
 * gehoert dem Betreiber und nicht dem Athleten, und wird nur beim Modellaufruf
 * gebraucht. Getrennt zu halten heisst auch: ein `select()` ohne Spaltenliste
 * auf athlete_profiles bleibt so gross wie bisher.
 *
 * KEINE Row Level Security. Dieses Projekt spricht die Datenbank
 * ausschliesslich serverseitig ueber EINE Verbindung an (db/index.ts); es gibt
 * keinen anon- oder authenticated-Zugang, gegen den eine Policy greifen
 * koennte. Die Rechte setzt requireAdmin() in lib/auth.ts durch — RLS wuerde
 * hier Sicherheit vortaeuschen, die aus einer anderen Architektur stammt.
 */
export const userModelSettings = pgTable("user_model_settings", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  /** null = globale Vorgabe. Gilt fuer normale Chat-Nachrichten. */
  chatModel: text("chat_model"),
  /** Plan-Neuerstellung. */
  planModel: text("plan_model"),
  /**
   * Bild-Pfade (Essensfoto, Foto im Chat).
   *
   * Hier duerfen NUR Modelle stehen, die Bilder verstehen — durchgesetzt in
   * lib/llm/modelle.ts `modellErlaubt` und noch einmal beim Speichern. DeepSeek
   * V4 faellt damit aus, belegt ueber OpenRouters input_modalities.
   */
  bildModel: text("bild_model"),
  /** Morgengruss, Gesundheitsalarm, Post-Workout, Naehrstoff-Hinweis. */
  proaktivModel: text("proaktiv_model"),
  /**
   * Interne Ableitungen ohne Nutzertext (Uhr-Schrittfolge, Naehrwertziele,
   * Dokument-Auswertung). Bisher hart auf dem guenstigen Modell — jetzt
   * waehlbar, weil diese Pfade seit der Schema-Umstellung auch fremde
   * Anbieter ausfuehren koennen.
   */
  internModel: text("intern_model"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  /**
   * Wer die Modellwahl zuletzt geaendert hat — eine Fussnote fuer /admin, nicht
   * die Einstellung selbst. Bleibt bei einer Kontoloeschung als NULL stehen,
   * damit die gewaehlten Modelle des Athleten nicht mitverschwinden, nur weil
   * der Betreiber, der sie gesetzt hat, sein eigenes Konto loescht.
   */
  updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
});

export type UserModelSettings = typeof userModelSettings.$inferSelect;

// ── MISSBRAUCHSSCHUTZ FUER ANMELDUNG UND REGISTRIERUNG ──────────────────────
//
// Beides war vollstaendig ungeschuetzt: kein Fehlversuchszaehler, keine Sperre,
// keine Verzoegerung. Passwoerter liessen sich beliebig schnell raten, und
// hinter einem Konto liegen Schlaf-, Puls- und Gewichtsdaten sowie
// OAuth-Tokens zu Garmin und Strava. Die einzige Bremse war bcrypt(12), also
// ~250 ms Rechenzeit — auf Kosten des Betreibers, nicht des Angreifers.
//
// IN DER DATENBANK, NICHT IM PROZESSSPEICHER. Auf Vercel hat jede Invocation
// ihren eigenen Speicher; ein Zaehler dort waere praktisch wirkungslos.
// Dieselbe Lektion wie bei der Entdopplung der ungefragten Nachrichten.
export const rateLimits = pgTable(
  "rate_limits",
  {
    /** "login" oder "signup" — welcher Vorgang gezaehlt wird. */
    bucket: text("bucket").notNull(),
    /** E-Mail-Adresse bzw. IP, je nach Vorgang. */
    schluessel: text("schluessel").notNull(),
    fensterStart: timestamp("fenster_start", { withTimezone: true }).notNull().defaultNow(),
    treffer: integer("treffer").notNull().default(0),
    gesperrtBis: timestamp("gesperrt_bis", { withTimezone: true }),
  },
  (t) => [unique("rate_limits_bucket_schluessel").on(t.bucket, t.schluessel)],
);

// ── EINLADUNGSCODES ─────────────────────────────────────────────────────────
//
// Ohne sie ist die Registrierung offen, und JEDES neue Konto bekommt sofort
// ein eigenes Modellbudget. Das ist die groesste offene Kostenflanke: die
// Ausgaben wachsen linear mit jedem Fremden, der sich anmeldet, und es gibt
// keine Obergrenze, die das auffaengt.
//
// Ein Code ist EINMAL benutzbar. Beim Loeschen eines Kontos bleibt der Code
// als verbraucht stehen (usedBy wird null, usedAt nicht) — er soll nicht durch
// eine Kontoloeschung wieder frei werden.
export const inviteCodes = pgTable("invite_codes", {
  code: text("code").primaryKey(),
  /** Wofuer der Code gedacht war — nur zur Orientierung auf /admin. */
  notiz: text("notiz"),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  /**
   * Wer den Code eingeloest hat. Bleibt bei einer Kontoloeschung als NULL
   * stehen, waehrend usedAt gesetzt bleibt: der Code ist verbraucht und soll
   * nicht dadurch wieder frei werden, dass jemand sein Konto loescht.
   */
  usedBy: uuid("used_by").references(() => users.id, { onDelete: "set null" }),
  usedAt: timestamp("used_at", { withTimezone: true }),
  /**
   * "admin" = vom Betreiber ausgegeben, "empfehlung" = von einem Athleten
   * angefordert. Nur ein Empfehlungs-Code loest eine Belohnung aus.
   *
   * Seit dem 09.09.2026 ist die Registrierung OFFEN — ein Code ist kein
   * Eintritt mehr, sondern ein Bonus. Die Einmaligkeit bleibt trotzdem: sie
   * ist der Grund, warum bei uns Massen-Fake-Konten und Ketten strukturell
   * unmoeglich sind, und der Betreiber sieht jede Einloesung einzeln.
   */
  art: text("art").notNull().default("admin"),
});

// ── EMPFEHLUNGEN ────────────────────────────────────────────────────────────
//
// Wer wen geworben hat, und was daraus wurde. Die Buchfuehrung liegt hier,
// nicht bei Stripe: Stripe kennt nur die Gutschrift, nicht ihren Grund.
//
// ── DIE INVARIANTE, DIE DIESE TABELLE DURCHSETZT ───────────────────────────
//
// Pro echter Zahlung darf hoechstens der Wert dieser Zahlung ausgeschuettet
// werden. Deshalb sind die zwei Belohnungen NICHT dasselbe, auch wenn beide
// "ein Monat gratis" heissen:
//   - Der Geworbene bekommt Probetage VOR seiner ersten Zahlung — das kostet
//     keinen Umsatz, nur Modellkosten (~1.20 $/Monat, gemessen).
//   - Der Werber bekommt Geld erst NACH der Zahlung des Geworbenen — gedeckt
//     durch genau diese Zahlung.
// Ohne diese Asymmetrie waere Selbst-Empfehlung ein Geschaeft: einen
// Monatspreis einzahlen, zwei herausholen. Mit ihr ist es ein Nullsummenspiel.
//
// ── WARUM EIN STATUS UND KEIN BOOLEAN ──────────────────────────────────────
//
// "faellig" und "ausgeschuettet" sind zwei verschiedene Dinge, genau wie bei
// sent_notifications die Reservierung und der Versandbeleg. Wird die Function
// zwischen beiden hart abgeschossen (Vercel-Zeitdeckel umgeht jedes catch und
// finally), muss erkennbar bleiben, dass die Gutschrift noch aussteht.
export const empfehlungen = pgTable(
  "empfehlungen",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /**
     * Wer geworben hat. Bleibt bei einer Kontoloeschung als NULL stehen: die
     * Zeile ist Buchfuehrung ueber eine Geldbewegung, nicht ueber eine Person.
     * Was uebrig bleibt (Code, Status, Betrag, Zeitstempel), hat dann keinen
     * Personenbezug mehr — dasselbe Muster wie ein verbrauchter Einladungscode.
     */
    werberId: uuid("werber_id").references(() => users.id, { onDelete: "set null" }),
    /**
     * Wer geworben wurde. Ebenfalls NULL nach einer Kontoloeschung — und darauf
     * verlaesst sich schuetteFaelligeAus: eine faellige Belohnung wird dann mit
     * "Konto geloescht." abgelehnt, statt an ein Konto zu gehen, das es nicht
     * mehr gibt. Mit cascade waere dieser Zweig unerreichbar.
     */
    geworbenerId: uuid("geworbener_id").references(() => users.id, { onDelete: "set null" }),
    /** Der eingeloeste Code — der Rueckweg zu invite_codes. */
    code: text("code").notNull(),
    /**
     * offen          — der Geworbene hat sich registriert, aber noch nicht bezahlt
     * faellig        — er hat bezahlt; die Haltefrist laeuft
     * ausgeschuettet — der Werber hat seine Belohnung
     * abgelehnt      — kein Anspruch (der Grund steht im Feld darunter)
     * zurueckgeholt  — Rueckerstattung oder Rueckbuchung nach der Ausschuettung
     */
    status: text("status").notNull().default("offen"),
    /** Die erste ECHTE Zahlung des Geworbenen (amount_paid > 0, billing_reason subscription_create). */
    ersteZahlungAm: timestamp("erste_zahlung_am", { withTimezone: true }),
    /** Ab wann ausgeschuettet werden darf (erste Zahlung + Haltefrist). */
    faelligAm: timestamp("faellig_am", { withTimezone: true }),
    ausgeschuettetAm: timestamp("ausgeschuettet_am", { withTimezone: true }),
    /** Was der Werber bekommen hat bzw. bekommen soll. */
    betragRappen: integer("betrag_rappen").notNull().default(0),
    /** Die Stripe-Guthabenbuchung — der Beleg, dass es wirklich passiert ist. */
    stripeReferenz: text("stripe_referenz"),
    /** Warum abgelehnt oder zurueckgeholt — im Klartext, fuer /admin. */
    grund: text("grund"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Jedes Konto kann nur EINMAL geworben worden sein. Das ist die Sperre
    // gegen "alte Empfehlung nachtraeglich eintragen".
    unique("empfehlungen_geworbener").on(t.geworbenerId),
    index("empfehlungen_werber").on(t.werberId),
    index("empfehlungen_status").on(t.status),
  ],
);

// ── PASSWORT ZURUECKSETZEN ──────────────────────────────────────────────────
//
// Bis hierher gab es KEINEN Weg zurueck: kein Reset, kein Passwortwechsel,
// keine E-Mail-Bestaetigung. Wer sein Passwort vergisst oder sich bei der
// Adresse vertippt, verliert das Konto endgueltig — samt Trainingshistorie,
// Gedaechtnis und verbundenen Geraeten.
//
// GESPEICHERT WIRD NUR DER HASH, nie das Token selbst. Wer die Datenbank liest,
// bekommt damit keinen einzigen gueltigen Link in die Hand — dasselbe Prinzip
// wie beim Apple-Health-Zugriffstoken.
//
// Die ZUSTELLUNG ist bewusst noch nicht Teil davon: ohne eigene Domain gibt es
// keinen Mailversand. Der Link entsteht heute auf /admin und wird von Hand
// weitergegeben; kommt spaeter ein Mailversand dazu, aendert sich nur der Weg,
// nicht dieser Mechanismus.
export const passwordResetTokens = pgTable("password_reset_tokens", {
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ── PULS: LEBT DER HINTERGRUND-TAKT? ────────────────────────────────────────
//
// Der eigentliche 10-Minuten-Takt kommt von einem EXTERNEN Cron-Dienst, der
// nirgends im Repo steht (Vercel Hobby erlaubt nur einen Lauf pro Tag und Job).
// Faellt er aus, merkt es heute niemand — und der wahrscheinlichste Ausfall ist
// ein dauerhafter: Gratis-Cron-Dienste deaktivieren einen Job nach wiederholten
// Fehlschlaegen von selbst.
//
// Warum eine eigene Tabelle statt MAX(athlete_profiles.last_background_check_at):
// diese Spalte wird erst INNERHALB der Athletenschleife geschrieben, nur fuer
// Athleten mit Geraeteverbindung, und nur wenn das Zeitbudget sie nicht
// zurueckgestellt hat. Sie vermengt also "der Tick kam an" mit "mindestens ein
// Athlet wurde bearbeitet" — genau die Unterscheidung, auf die es hier ankommt.
//
// Warum nicht engine_settings: das ist die auf /admin einstellbare
// Schwellenmenge mit eigener Validierung. Laufzeitzustand gehoert nicht dorthin.
export const systemPulse = pgTable("system_pulse", {
  // "tick-extern" | "tick-vercel" | "watchdog"
  id: text("id").primaryKey(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  // Auf der watchdog-Zeile das letzte Urteil: "ok" | "alarm".
  note: text("note"),
});

/**
 * Bereits verarbeitete Messenger-Updates.
 *
 * ── WOFUER ────────────────────────────────────────────────────────────────
 * Telegram wiederholt ein Update, wenn es keine schnelle 200 bekommt. Seit
 * die Verarbeitung in after() laeuft, ist dieses Fenster klein — aber nicht
 * null: ein Cold Start oder ein Netzabbruch nach dem Handler-Start reicht.
 *
 * Tritt es ein, wird DIESELBE Nachricht ein zweites Mal voll verarbeitet:
 * ein zweiter bezahlter Modellaufruf, eine zweite Antwort im Chat, und
 * schreibende Werkzeuge feuern doppelt — log_meal traegt die Mahlzeit
 * zweimal ein, edit_planned_workouts schreibt den Tag zweimal. Das ist
 * nicht von selbst reparabel, und `update_id` lag die ganze Zeit im
 * Payload, ohne je gelesen zu werden.
 *
 * ── WARUM EINE TABELLE UND KEIN Set IM SPEICHER ───────────────────────────
 * Jede Vercel-Invocation hat ihren eigenen Prozessspeicher. Ein Set darin
 * sieht die Wiederholung nicht, weil die in einer anderen Invocation
 * ankommt. Dieselbe Begruendung wie bei sent_notifications.
 *
 * Alte Zeilen raeumt raeumeVerarbeiteteUpdates() im Aktivitaets-Cron ab.
 */
export const verarbeiteteUpdates = pgTable(
  "verarbeitete_updates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** "telegram" — heute nur dort; WhatsApp hat kein vergleichbares Feld. */
    quelle: text("quelle").notNull(),
    /** Telegrams update_id, als Text (die Zahl kann gross werden). */
    updateId: text("update_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // DER eigentliche Mechanismus: das Einfuegen ist die Reservierung.
    // Kommt keine Zeile zurueck, hat ein anderer Lauf das Update schon.
    unique("verarbeitete_updates_quelle_id").on(t.quelle, t.updateId),
  ],
);

/**
 * Recherche-Speicher: was einmal nachgeschlagen wurde, bleibt.
 *
 * ── WARUM ──────────────────────────────────────────────────────────────────
 * Phase 3 des Recherche-Auftrags. Zwei Zwecke, und der zweite wiegt schwerer:
 *   1. Dieselbe Frage kostet einmal statt jedes Mal.
 *   2. ZWEI ATHLETEN BEKOMMEN DIESELBE ANTWORT. Ohne Speicher fragt jeder
 *      neu, und das Modell formuliert jedes Mal anders — genau die Sorte
 *      "der Bot sagt heute etwas anderes als gestern", gegen die dieses
 *      Projekt seine Engines gebaut hat.
 *
 * EHRLICH ZUM NUTZEN HEUTE: an den echten Daten gemessen (333 Athleten-
 * Nachrichten im August, vier Athleten) gab es EINE Frage, die eine Recherche
 * ausgeloest haette. Der Speicher spart bei diesem Volumen Rappen. Er wird
 * interessant, wenn mehr Tester dazukommen — dann greift vor allem Zusage 2.
 *
 * ── GLOBAL, OHNE user_id ───────────────────────────────────────────────────
 * Die Antwort ist per Konstruktion athletenunabhaengig: der Rechercheaufruf
 * bekommt KEINEN Athletenkontext, nur Frage und Suchbegriff. Eine Zeile pro
 * Athlet waere dieselbe Antwort mehrfach bezahlt — und Zusage 2 waere gar
 * nicht erfuellbar.
 *
 * Daraus folgt zweierlei:
 *   - Die Tabelle gehoert NICHT in EXPORT_TABELLEN (lib/kontoExport.ts). Der
 *     Test dort prueft beide Richtungen; ohne user_id waere ein Eintrag falsch.
 *   - Personenbezogenes darf gar nicht erst hinein. Das stellt der
 *     Aufnahmefilter in lib/rechercheCache.ts sicher, nicht diese Tabelle.
 *
 * ── WARUM FRAGE UND SUCHBEGRIFF IM KLARTEXT ────────────────────────────────
 * Der Schluessel ist ein Hash — aber bei einem Treffer wird zusaetzlich
 * byteweise gegengeprueft. Ein reiner Hash-Vergleich liesse eine Kollision
 * unbemerkt durch, und der Schaden waere eine gut belegte Antwort auf die
 * FALSCHE Gesundheitsfrage. Praktisch unwahrscheinlich, im Schadensfall aber
 * genau die Sorte Fehler, die niemand bemerkt.
 *
 * ── KEINE ABLAUFSPALTE ─────────────────────────────────────────────────────
 * Die Geltungsdauer haengt an `art` und steht als Konstante im Code
 * (Studienlage lange, Termine kurz). Als Spalte muesste eine Fristaenderung
 * den Bestand nachziehen; als Konstante wirkt sie sofort auf alles.
 */
export const rechercheCache = pgTable(
  "recherche_cache",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** sha256 ueber regelVersion, art, norm(suchbegriff) und norm(frage). */
    schluessel: text("schluessel").notNull(),
    /** Normalisiert gespeichert — Grundlage der Gegenprobe bei einem Treffer. */
    frage: text("frage").notNull(),
    suchbegriff: text("suchbegriff").notNull(),
    /** "wissenschaft" | "sache" — das GERECHNETE Ergebnis, nicht der Vorschlag des Modells. */
    art: text("art").notNull(),
    /**
     * Version von Anweisungen, Schema und Deckelungsregeln der Recherche.
     * Steckt im Hash, damit ein Deploy den Bestand von selbst entwertet statt
     * wochenlang nach der alten Regel zu antworten. Als Spalte zusaetzlich,
     * damit sich alte Zeilen gezielt loeschen lassen.
     */
    regelVersion: integer("regel_version").notNull(),
    /**
     * Das fertige Rechercheergebnis NACH allen Regeln — nie die rohe
     * Modellantwort. Bewusst als Record und nicht als importierter Typ: der
     * fachliche Typ lebt in lib/recherche.ts, und ein Import von dort zoege
     * das halbe LLM-Modul ins Schema.
     */
    ergebnis: jsonb("ergebnis").notNull().$type<Record<string, unknown>>(),
    /** Wie oft wiederverwendet. Ohne diese Zahl ist auf /admin nicht zu sehen, ob sich der Speicher lohnt. */
    treffer: integer("treffer").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastHitAt: timestamp("last_hit_at", { withTimezone: true }),
  },
  (t) => [
    unique("recherche_cache_schluessel_unique").on(t.schluessel),
    // Fuer das Aufraeumen alter Zeilen.
    index("recherche_cache_created_idx").on(t.createdAt),
  ],
);

// ── HEALTHKIT-TRESOR (Sync-App, AUFTRAG-IOS-SYNC-APP.md Phase 1) ─────────────
//
// Die iOS-Sync-App schickt ALLES, was sie aus HealthKit lesen kann, hierher.
// Drei Tabellen, drei Rollen:
//
//   healthkit_samples    der Tresor — jedes Sample als Zeile, Schluessel ist
//                        Apples eigene UUID (Idempotenz ueber Uploads hinweg,
//                        Loeschungen per HKDeletedObject). Hochfrequenz-Typen
//                        verfallen nach ROH_FRIST_HOCHFREQUENZ_TAGE
//                        (lib/healthkit/typen.ts), der Rest bleibt.
//   healthkit_series     die Verdichtung — je Athlet, Typ und Stunde
//                        min/avg/max/Summe/Anzahl. Entsteht BEIM EMPFANG,
//                        nicht erst beim Loeschen: so kann der Verfall keine
//                        Luecke reissen, die eine Engine spaeter vermisst.
//   healthkit_sync_state je Athlet und Typ "zuletzt gesehen". Die einzige
//                        Diagnose fuer eine VERWEIGERTE Leseberechtigung —
//                        Apple verbirgt die vor der App, ein nie gesehener
//                        Typ ist deshalb von aussen nicht von "keine Daten"
//                        zu unterscheiden.
//
// Was NICHT hier landet: der Verlauf innerhalb eines Workouts (activities.
// workoutSeries, unterliegt keinem Verfall) und die abgebildeten Tageswerte
// (health_metrics, activities, meals — dieselben Projektionen wie beim
// Kurzbefehl-Ingest, siehe lib/healthkit/abbildung.ts).

export const healthkitSamples = pgTable(
  "healthkit_samples",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Apples HKObject.uuid — stabil ueber Uploads, Grundlage fuer Upsert und Loeschung. */
    hkUuid: text("hk_uuid").notNull(),
    /** quantity | category | workout | correlation | characteristic */
    family: text("family").notNull(),
    /** Voller HealthKit-Identifier, z.B. HKQuantityTypeIdentifierStepCount. */
    type: text("type").notNull(),
    startAt: timestamp("start_at", { withTimezone: true }).notNull(),
    endAt: timestamp("end_at", { withTimezone: true }).notNull(),
    /**
     * Zeitzonen-Versatz des Geraets in Minuten beim Upload (D8). Die
     * Zeitpunkte selbst sind UTC; ohne den Versatz waere "welcher Tag" eine
     * Rateaufgabe — ein Nachtende um 23:30 UTC ist lokal der Folgetag.
     */
    tzOffsetMin: integer("tz_offset_min"),
    value: doublePrecision("value"),
    unit: text("unit"),
    /** Bei Category-Samples der Rohwert (z.B. sleepAnalysis 3 = asleepCore). */
    categoryValue: integer("category_value"),
    /** Bundle-ID der SCHREIBENDEN App (com.garmin.connect.mobile, com.apple.health…). */
    sourceBundle: text("source_bundle"),
    sourceName: text("source_name"),
    device: text("device"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    /**
     * Gesetzt, wenn die Zeile bewusst NICHT abgebildet wird — z.B.
     * "garmin-direkt": der Anbieter ist direkt verbunden, der Wert kaeme
     * doppelt (D3). Gespeichert wird trotzdem: es ist die einzige Diagnose,
     * wenn der direkte Sync einmal ausfaellt.
     */
    skipReason: text("skip_reason"),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("healthkit_samples_user_uuid_unique").on(t.userId, t.hkUuid),
    index("healthkit_samples_user_type_end_idx").on(t.userId, t.type, t.endAt),
    // Fuer den Verfall: er laeuft ueber alle Athleten nach Typ und Alter.
    index("healthkit_samples_type_end_idx").on(t.type, t.endAt),
  ],
);

export const healthkitSeries = pgTable(
  "healthkit_series",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    /** Beginn der Stunde in der Zeitzone des Geraets, als UTC-Zeitpunkt. */
    hourStart: timestamp("hour_start", { withTimezone: true }).notNull(),
    min: doublePrecision("min"),
    max: doublePrecision("max"),
    avg: doublePrecision("avg"),
    sum: doublePrecision("sum"),
    count: integer("count").notNull().default(0),
    unit: text("unit"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("healthkit_series_user_type_hour_unique").on(t.userId, t.type, t.hourStart),
    index("healthkit_series_user_type_idx").on(t.userId, t.type),
  ],
);

export const healthkitSyncState = pgTable(
  "healthkit_sync_state",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    /** Juengster endAt, den wir fuer diesen Typ je gesehen haben. */
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    /** Wann der letzte Batch mit diesem Typ ankam (auch ohne neue Werte). */
    lastRunAt: timestamp("last_run_at", { withTimezone: true }),
    lastTrigger: text("last_trigger"),
    count: integer("count").notNull().default(0),
  },
  (t) => [unique("healthkit_sync_state_user_type_unique").on(t.userId, t.type)],
);

// ── TRAININGSPARTNER (AUFTRAG-TRAININGSPARTNER.md) ──────────────────────────
//
// Drei Tabellen, keine Gesundheitsdaten. Die Freundschaft, wann jemand kann,
// und die Verabredung. Ausgetauscht werden ausschliesslich TERMINDATEN (Datum,
// Uhrzeit, Dauer, Typ, Status) — keine Messwerte, keine Plaene, keine Zonen.
//
// Die Verabredung wird NICHT als fix-Eintrag ins Wochenskelett beider Athleten
// kopiert (das waere eine Kopie in zwei Konten, die bei jeder Absage
// auseinanderlaeuft). Sie bleibt hier und wird pro Tag AUFGELOEST — Weg A wie
// bei Wettkaempfen: ladePlanSicht (lib/plan.ts) legt sie als Overlay ueber
// den Plan, fehlenderFixTermin (lib/planNormalize.ts) erzwingt sie beim
// Planen. Die reine Aufloesung steht in lib/partnerTermine.ts.

/**
 * Die Freundschaft — EINE Zeile fuer beide.
 *
 * `aId` < `bId` (sortiertes Paar, von lib/partnerRepo.ts erzwungen), damit
 * das Unique die Doppelfreundschaft in beiden Richtungen faengt.
 *
 * `beendetAm` traegt E6: entfernt A den Freund, bleibt die Zeile mit
 * beendetAm/beendetVon stehen, damit B sie als "nicht mehr verfuegbar" sieht,
 * bis er sie selbst wegklickt (dann wird sie geloescht). Eine Kontoloeschung
 * kaskadiert dagegen — dann ist die Zeile schlicht weg; fuer die eigene
 * Planung bedeutet beides dasselbe.
 *
 * KEINE user_id-Spalte, sondern zwei Rollen: der Export laeuft deshalb
 * rollenbasiert (lib/kontoExport.ts) — in jeder Zeile steht eine zweite Person.
 */
export const trainingspartner = pgTable(
  "trainingspartner",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    aId: uuid("a_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    bId: uuid("b_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Wer den Link verschickt hat — a oder b. */
    eingeladenVon: uuid("eingeladen_von")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    seit: timestamp("seit", { withTimezone: true }).notNull().defaultNow(),
    /** E6: gesetzt, sobald einer die Freundschaft entfernt hat. */
    beendetAm: timestamp("beendet_am", { withTimezone: true }),
    beendetVon: uuid("beendet_von").references(() => users.id, { onDelete: "cascade" }),
  },
  (t) => [
    unique("trainingspartner_paar").on(t.aId, t.bId),
    index("trainingspartner_a_idx").on(t.aId),
    index("trainingspartner_b_idx").on(t.bId),
  ],
);

export type Trainingspartnerschaft = typeof trainingspartner.$inferSelect;

/**
 * Wann jemand zusammen trainieren KOENNTE — bewusst angegeben (E4), unabhaengig
 * von Kalender und Tagesbloecken.
 *
 * DAS IST DIE DATENSCHUTZGRENZE: verglichen wird ausschliesslich an Tagen, die
 * BEIDE angeboten haben. Was jemand nicht anbietet, wird ueber ihn auch nicht
 * ausgewertet.
 *
 * `partnerschaftId` null = gilt fuer alle Freunde; gesetzt = nur fuer diese
 * eine Freundschaft (und ersetzt dann die allgemeinen Angaben). Wochentage als
 * ISO 1-7 wie tagesbloecke, NIE als JavaScript-Zaehlung (0 = So).
 */
export const partnerVerfuegbarkeit = pgTable(
  "partner_verfuegbarkeit",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    partnerschaftId: uuid("partnerschaft_id").references(() => trainingspartner.id, { onDelete: "cascade" }),
    /** ISO-Wochentage, 1 = Montag … 7 = Sonntag. */
    weekdays: jsonb("weekdays").$type<number[]>().notNull(),
    /** "HH:MM" Ortszeit; beide null = den ganzen Tag. */
    startTime: text("start_time"),
    endTime: text("end_time"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("partner_verfuegbarkeit_user_idx").on(t.userId)],
);

export type PartnerVerfuegbarkeitZeile = typeof partnerVerfuegbarkeit.$inferSelect;

/**
 * Die Verabredung — gemeinsam fuer beide, deshalb KEINE userId.
 *
 * Nach dem Muster von tagesbloecke, drei Zeilenarten:
 *   Regel      weekdays gesetzt, kein datum       "jeden Mittwoch"
 *   einmalig   datum gesetzt, keine regelId       "diesen Samstag"
 *   Ausnahme   datum UND regelId                  dieser eine Tag: abgesagt,
 *                                                 kleiner, andere Zeit
 *
 * `status` steht NUR auf Ausnahme-Zeilen (und auf einmaligen Terminen):
 * "gehalten" | "kleiner" | "abgesagt". Kein Freitext, kein Grund — dafuer gibt
 * es WhatsApp, wo die beiden ohnehin schreiben (Abschnitt 8 des Auftrags).
 *
 * `typ`: "locker" | "hart" | "lang" | "kraft" — die Struktur, die beide
 * teilen. Die Intensitaet bleibt die eigene (Abschnitt 1: gleicher Termin,
 * gleiche Struktur, eigene Intensitaet).
 */
export const partnerVerabredungen = pgTable(
  "partner_verabredungen",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    partnerschaftId: uuid("partnerschaft_id")
      .notNull()
      .references(() => trainingspartner.id, { onDelete: "cascade" }),
    datum: text("datum"),
    weekdays: jsonb("weekdays").$type<number[]>(),
    regelId: uuid("regel_id").references((): AnyPgColumn => partnerVerabredungen.id, { onDelete: "cascade" }),
    startTime: text("start_time"),
    dauerMin: integer("dauer_min"),
    typ: text("typ").notNull().default("locker"),
    status: text("status"),
    statusVon: uuid("status_von").references(() => users.id, { onDelete: "cascade" }),
    erstelltVon: uuid("erstellt_von")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("partner_verabredungen_partnerschaft_idx").on(t.partnerschaftId)],
);

export type PartnerVerabredungZeile = typeof partnerVerabredungen.$inferSelect;

// ── RUNCLUBS ────────────────────────────────────────────────────────────────
//
// Ein Runclub gehoert dem BETREIBER, nicht einem Athleten: er wird auf
// /admin/runclubs angelegt (Name, Bilder, die kommenden Laeufe), und jeder
// Athlet kann sich OHNE Link anschliessen (/runclubs). Deshalb tragen die
// Club-Tabellen keinen users-Verweis — nur Mitgliedschaft, Teilnahme und
// Absage gehoeren dem Athleten.
//
// EIN RUNCLUB IST KEIN FREUND (Rueckmeldung des Betreibers, 21.09.2026). Er ist
// eine INFORMATION fuer Laeufer und Coach: die Mitgliedschaft zeigt die Laeufe
// (auf /runclubs, im Plan als Info, im Coach-Kontext) — in den Plan als fester
// Termin kommt ein Lauf erst, wenn der Athlet sich dafuer EINTRAEGT oder ihn
// mit dem Coach abmacht. Nichts landet automatisch dort.
//
// Die Laeufe folgen demselben Drei-Zeilen-Muster wie tagesbloecke und die
// Verabredungen (Regel / einmalig / Ausnahme), und sie erreichen den Plan auf
// demselben Weg wie eine Verabredung: als Overlay (ladePlanSicht) und als
// fixer Termin beim Planen (fehlenderFixTermin). Nichts wird kopiert.

export const runclubs = pgTable("runclubs", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  beschreibung: text("beschreibung").notNull().default(""),
  ort: text("ort").notNull().default(""),
  treffpunkt: text("treffpunkt").notNull().default(""),
  /** Website — nur Anzeige. */
  link: text("link"),
  /** Instagram-Handle oder -Adresse — nur Anzeige (seit 0105). */
  instagram: text("instagram").notNull().default(""),
  /** E-Mail oder WhatsApp-Gruppe, wie der Club es angibt — nur Anzeige. */
  kontakt: text("kontakt").notNull().default(""),
  ansprechperson: text("ansprechperson").notNull().default(""),
  /** Fuer wen: Niveau, Tempogruppen ("Gruppen 5:00 / 5:45 / 6:30, alle willkommen"). */
  niveau: text("niveau").notNull().default(""),
  /** "gratis", "5 CHF pro Lauf", "Vereinsbeitrag 120 CHF/Jahr" — Freitext. */
  kosten: text("kosten").notNull().default(""),
  sport: text("sport").notNull().default("laufsport"),
  /** Ein deaktivierter Club bleibt fuer Mitglieder sichtbar, nimmt aber niemanden mehr auf. */
  aktiv: boolean("aktiv").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type Runclub = typeof runclubs.$inferSelect;

/**
 * Bilddaten direkt in Postgres (bytea) statt in einem Objektspeicher.
 *
 * Bewusst: es gibt im Projekt keinen zweiten Speicher, die Sicherung
 * (db:sicherung) nimmt die Bilder mit, und ein Bucket muesste in Produktion
 * von Hand angelegt und mit Regeln versehen werden. Die Bilder werden im
 * Browser auf hoechstens 1600 px verkleinert (components/admin/RunclubBilder.tsx),
 * bevor sie hochgeladen werden — ein Bild liegt damit bei 100-400 KB, und ein
 * Club hat eine Handvoll davon.
 */
const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "bytea";
  },
});

export const runclubBilder = pgTable(
  "runclub_bilder",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runclubId: uuid("runclub_id")
      .notNull()
      .references(() => runclubs.id, { onDelete: "cascade" }),
    mime: text("mime").notNull(),
    daten: bytea("daten").notNull(),
    breite: integer("breite"),
    hoehe: integer("hoehe"),
    sortierung: integer("sortierung").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("runclub_bilder_club_idx").on(t.runclubId)],
);

/**
 * Die Laeufe eines Clubs — Regel ("jeden Dienstag 18:30"), einmalig
 * ("Samstag Longrun am See") oder Ausnahme (dieser Dienstag faellt aus /
 * andere Zeit). Aufgeloest in lib/partnerTermine.ts.
 */
export const runclubLaeufe = pgTable(
  "runclub_laeufe",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runclubId: uuid("runclub_id")
      .notNull()
      .references(() => runclubs.id, { onDelete: "cascade" }),
    titel: text("titel").notNull(),
    beschreibung: text("beschreibung").notNull().default(""),
    datum: text("datum"),
    weekdays: jsonb("weekdays").$type<number[]>(),
    regelId: uuid("regel_id").references((): AnyPgColumn => runclubLaeufe.id, { onDelete: "cascade" }),
    entfaellt: boolean("entfaellt").notNull().default(false),
    startTime: text("start_time"),
    dauerMin: integer("dauer_min"),
    /** "locker" | "hart" | "lang" | "kraft" — dieselbe Einteilung wie die Verabredung. */
    typ: text("typ").notNull().default("locker"),
    treffpunkt: text("treffpunkt"),
    distanzKm: real("distanz_km"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("runclub_laeufe_club_idx").on(t.runclubId)],
);

export type RunclubLauf = typeof runclubLaeufe.$inferSelect;

export const runclubMitglieder = pgTable(
  "runclub_mitglieder",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    runclubId: uuid("runclub_id")
      .notNull()
      .references(() => runclubs.id, { onDelete: "cascade" }),
    seit: timestamp("seit", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("runclub_mitglieder_einmal").on(t.userId, t.runclubId)],
);

/**
 * "Fuer diesen Lauf trage ich mich ein" — nur was hier steht, erreicht den Plan.
 *
 * `datum` = "" heisst: die ganze Regel ("jede Woche dabei") bzw. der
 * Einzellauf. Ein Datum heisst: nur dieser eine Tag einer Regel. Ein leerer
 * Text statt NULL, damit das Unique ueber alle drei Spalten greift.
 *
 * Der Beitritt traegt NICHTS hier ein (seit 0105): ein Club ist Information,
 * der Athlet entscheidet je Lauf — oder macht ihn mit dem Coach ab, der ihn
 * dann als feste Einheit in den Plan schreibt.
 */
export const runclubTeilnahmen = pgTable(
  "runclub_teilnahmen",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    laufId: uuid("lauf_id")
      .notNull()
      .references(() => runclubLaeufe.id, { onDelete: "cascade" }),
    /** "" = ganze Regel / Einzellauf; "YYYY-MM-DD" = ein Tag einer Regel. */
    datum: text("datum").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("runclub_teilnahmen_einmal").on(t.userId, t.laufId, t.datum)],
);

/** "An diesem einen Tag nicht dabei" — die Ausnahme des Athleten zu einer Regel. */
export const runclubAbsagen = pgTable(
  "runclub_absagen",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    laufId: uuid("lauf_id")
      .notNull()
      .references(() => runclubLaeufe.id, { onDelete: "cascade" }),
    datum: text("datum").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("runclub_absagen_einmal").on(t.userId, t.laufId, t.datum)],
);

// ── MARKETING-ZENTRALE (AUFTRAG-MARKETING-AGENTUR.md) ───────────────────────
//
// Neun Tabellen fuer das Team aus KI-Rollen unter /admin/marketing. Zwei
// Regeln tragen alles:
//
//   1. Die Zahlen rechnet der Code (lib/marketing/kennzahlen.ts), nicht das
//      Modell. Diese Tabellen sind die Rohdaten dafuer: woher ein Konto kam,
//      was es bezahlt hat, was die Werbung gekostet hat.
//   2. Was ein Agent TUT, ist eine Zeile in marketing_aktionen mit einer Stufe,
//      die der Code festlegt (lib/marketing/aktionen.ts). Ausgefuehrt wird nur,
//      was diese Stufe erlaubt — eine Anweisung im Prompt ist keine Grenze.

/**
 * Woher ein Konto kam — genau eine Zeile je Konto, geschrieben bei der
 * Registrierung (E-Mail und Google) aus dem Herkunfts-Cookie, das proxy.ts aus
 * den Kampagnen-Parametern setzt (lib/marketing/herkunft.ts).
 *
 * Geloescht mit dem Konto: die Klick-IDs sind Personenbezug. Was die Bilanz
 * ueberdauern muss (Kanal, Kampagne), kopiert marketing_zahlungen beim
 * Schreiben.
 */
export const marketingHerkunft = pgTable(
  "marketing_herkunft",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Der zugeordnete Kanal (kanalAus) — "google-ads", "instagram", "empfehlung", "unbekannt" … */
    kanal: text("kanal").notNull(),
    /** utm_campaign bzw. die Kampagnen-ID der Plattform — nur bei Werbung gesetzt. */
    kampagne: text("kampagne"),
    /** Erster und letzter Kontakt mit Kampagnen-Parametern (lib/marketing/herkunft.ts, Kontakt). */
    erster: jsonb("erster"),
    letzter: jsonb("letzter"),
    /** Antwort auf „Wie hast du von Sniixx erfahren?“ — freiwillig. */
    selbstauskunft: text("selbstauskunft"),
    selbstauskunftText: text("selbstauskunft_text"),
    /** Mit einem Empfehlungscode registriert. */
    empfohlen: boolean("empfohlen").notNull().default(false),
    /**
     * Der Aktionscode (lib/aktionscodes.ts), mit dem das Konto registriert wurde —
     * auch wenn ein Cookie eine andere Herkunft mitbrachte und die Kampagne des
     * Flyers deshalb fehlt (Migration 0126). /admin zaehlt darueber.
     */
    aktionscode: text("aktionscode"),
    /**
     * Darf die Anmeldung an Google/Meta zurueckgemeldet werden? Nur gefragt,
     * wenn eine Klick-ID da ist; nie vorausgewaehlt. Ohne Ja geht nichts raus.
     */
    werbeEinwilligung: boolean("werbe_einwilligung").notNull().default(false),
    einwilligungAm: timestamp("einwilligung_am", { withTimezone: true }),
    /**
     * Die Browser-Kennung (User-Agent) der Registrierung — NUR mit Einwilligung
     * gespeichert: Meta verlangt sie fuer jedes Website-Ereignis der
     * Conversions API. Ohne Haekchen bleibt sie leer.
     */
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("marketing_herkunft_kanal").on(t.kanal)],
);

/**
 * Jede Zahlung (und Erstattung) aus Stripe, mit dem Kanal des Kontos KOPIERT.
 *
 * Die Kopie ist Absicht: loescht jemand sein Konto, verschwindet die Herkunft
 * (Personenbezug), die Bilanz des Marketings aber muss bleiben. Nach einer
 * Loeschung steht hier nur noch: Kanal, Betrag, Tag — ohne Person.
 */
export const marketingZahlungen = pgTable(
  "marketing_zahlungen",
  {
    /** Stripe-Rechnung (in_…) oder Erstattung ("erstattung:ch_…") — macht jeden Eintrag einmalig. */
    id: text("id").primaryKey(),
    /**
     * Wer bezahlt hat. Bleibt bei einer Kontoloeschung als NULL stehen: die
     * Zeile ist Buchfuehrung ueber eine Geldbewegung (wie empfehlungen.werber_id),
     * danach ohne Person — nur Kanal, Betrag, Tag. Bewusst NICHT user_id: diese
     * Spalte kaskadiert im ganzen Schema (tests/kaskade.test.mjs). Im Export
     * ueber KontoExport.zahlungen.
     */
    zahlerId: uuid("zahler_id").references(() => users.id, { onDelete: "set null" }),
    kanal: text("kanal").notNull(),
    kampagne: text("kampagne"),
    /** Registrierung des Kontos — der Anker der Kohorte. */
    registriertAm: timestamp("registriert_am", { withTimezone: true }),
    /** erst | verlaengerung | erstattung */
    art: text("art").notNull(),
    /** monat | jahr */
    plan: text("plan"),
    /** In Rappen; eine Erstattung ist negativ. */
    betragRappen: integer("betrag_rappen").notNull(),
    waehrung: text("waehrung").notNull().default("chf"),
    bezahltAm: timestamp("bezahlt_am", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("marketing_zahlungen_bezahlt").on(t.bezahltAm), index("marketing_zahlungen_kanal").on(t.kanal)],
);

/** Werbekosten je Tag, Plattform und Kampagne — aus den Plattform-APIs oder von Hand (plattform "manuell"). */
export const marketingKosten = pgTable(
  "marketing_kosten",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    datum: date("datum").notNull(),
    /** google | meta | tiktok | manuell */
    plattform: text("plattform").notNull(),
    /** "" fuer Kosten ohne Kampagne (z. B. eine Zahlung an einen Partner). */
    kampagneId: text("kampagne_id").notNull().default(""),
    kampagneName: text("kampagne_name"),
    kostenRappen: integer("kosten_rappen").notNull().default(0),
    impressionen: integer("impressionen").notNull().default(0),
    klicks: integer("klicks").notNull().default(0),
    /** Was die PLATTFORM als Conversion zaehlt — nur zum Vergleich, nie die Wahrheit. */
    conversions: doublePrecision("conversions").notNull().default(0),
    notiz: text("notiz"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("marketing_kosten_tag").on(t.datum, t.plattform, t.kampagneId)],
);

/** Ein Lauf einer Rolle — Takt, Chat oder Auftrag. Die Spur, was sie gelesen und getan hat. */
export const marketingLaeufe = pgTable(
  "marketing_laeufe",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    rolle: text("rolle").notNull(),
    /** takt | chat | auftrag | manuell | abo (Claude-Code-Routine, lib/marketing/arbeiter.ts) */
    anlass: text("anlass").notNull(),
    /** laeuft | fertig | fehler | uebersprungen */
    status: text("status").notNull().default("laeuft"),
    zusammenfassung: text("zusammenfassung"),
    fehler: text("fehler"),
    /** Je Werkzeugaufruf: Name, kurze Eingabe, kurzes Ergebnis. */
    schritte: jsonb("schritte").notNull().default([]),
    kostenUsd: doublePrecision("kosten_usd").notNull().default(0),
    startAm: timestamp("start_am", { withTimezone: true }).notNull().defaultNow(),
    endeAm: timestamp("ende_am", { withTimezone: true }),
  },
  (t) => [
    index("marketing_laeufe_rolle").on(t.rolle, t.startAm),
    index("marketing_laeufe_start").on(t.startAm),
    // Hoechstens ein laufender Abo-Lauf je Rolle (Migration 0113, lib/marketing/arbeiter.ts).
    uniqueIndex("marketing_laeufe_abo_einer").on(t.rolle).where(sql`${t.anlass} = 'abo' and ${t.status} = 'laeuft'`),
  ],
);

/**
 * Was eine Rolle tun will oder getan hat. Der einzige Weg nach aussen:
 * Werbekonten, Instagram, Website — alles geht durch eine Zeile hier.
 */
export const marketingAktionen = pgTable(
  "marketing_aktionen",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    rolle: text("rolle").notNull(),
    laufId: uuid("lauf_id").references(() => marketingLaeufe.id, { onDelete: "set null" }),
    /** Ein Eintrag aus dem Katalog (lib/marketing/aktionen.ts) — sonst gibt es die Aktion nicht. */
    typ: text("typ").notNull(),
    nutzlast: jsonb("nutzlast").notNull(),
    /** Eine Zeile fuer Menschen: was passiert, wenn du Ja sagst. */
    titel: text("titel").notNull(),
    begruendung: text("begruendung").notNull(),
    erwartung: text("erwartung"),
    /** Welche Autonomie-Stufe die Aktion braucht — vom Code bestimmt, nie vom Agenten. */
    stufe: integer("stufe").notNull(),
    /**
     * pruefung    — wartet auf Marke & Recht
     * wartet      — wartet auf dein Ja
     * freigegeben — darf ausgefuehrt werden (von dir oder im Rahmen der Stufe)
     * abgelehnt | verfallen (48 h ohne Antwort) | blockiert (Pruefung oder Leitplanke)
     * ausgefuehrt | fehlgeschlagen | rueckgaengig
     */
    status: text("status").notNull(),
    /** Befund von Marke & Recht (Code + zweite Meinung). */
    pruefung: jsonb("pruefung"),
    /** "du" | "rolle:<id>" | "code" */
    entschiedenVon: text("entschieden_von"),
    entschiedenAm: timestamp("entschieden_am", { withTimezone: true }),
    /** Dein „ändern: …“ — die Rolle nimmt es im naechsten Lauf auf. */
    aenderungswunsch: text("aenderungswunsch"),
    faelligBis: timestamp("faellig_bis", { withTimezone: true }),
    /** Frueheste Ausfuehrung (geplante Beitraege). */
    ausfuehrenAb: timestamp("ausfuehren_ab", { withTimezone: true }),
    ausgefuehrtAm: timestamp("ausgefuehrt_am", { withTimezone: true }),
    ergebnis: jsonb("ergebnis"),
    /** Was es braucht, um die Aktion rueckgaengig zu machen — fehlt es, geht es nicht. */
    rueckgaengig: jsonb("rueckgaengig"),
    /** Die Telegram-Nachricht mit den Knoepfen, damit sie nach der Entscheidung aktualisiert wird. */
    telegram: jsonb("telegram"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("marketing_aktionen_status").on(t.status), index("marketing_aktionen_rolle").on(t.rolle, t.createdAt)],
);

/** Inhalte: Beitraege, Artikel, Anzeigen — vom Entwurf bis zur gemessenen Leistung. */
export const marketingInhalte = pgTable(
  "marketing_inhalte",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    rolle: text("rolle").notNull(),
    /** instagram-beitrag | artikel | google-anzeige | meta-anzeige | reel-drehbuch | nachricht-entwurf */
    art: text("art").notNull(),
    kanal: text("kanal").notNull(),
    titel: text("titel").notNull(),
    text: text("text").notNull(),
    /** Struktur je Art: Folien, Ueberschriften, Suchbegriffe, Slug … */
    daten: jsonb("daten").notNull().default({}),
    /** entwurf | freigegeben | geplant | veroeffentlicht | abgelehnt | archiviert */
    status: text("status").notNull().default("entwurf"),
    geplantFuer: timestamp("geplant_fuer", { withTimezone: true }),
    veroeffentlichtAm: timestamp("veroeffentlicht_am", { withTimezone: true }),
    externeId: text("externe_id"),
    externeUrl: text("externe_url"),
    /** Zuletzt gemessene Leistung (Reichweite, Klicks …) mit Zeitpunkt. */
    leistung: jsonb("leistung"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("marketing_inhalte_status").on(t.status, t.geplantFuer)],
);

/** Das gemeinsame Wissen der Firma: Marke, belegte Aussagen, Zielgruppen, Konkurrenz, deine Vorgaben, Erkenntnisse. */
export const marketingWissen = pgTable(
  "marketing_wissen",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** marke | aussage | zielgruppe | konkurrenz | vorgabe | erkenntnis | experiment | bericht */
    art: text("art").notNull(),
    titel: text("titel").notNull(),
    text: text("text").notNull(),
    /** Beleg: Website-Abschnitt, Code-Konstante, Messung … */
    quelle: text("quelle"),
    daten: jsonb("daten"),
    /** du | saat | <rolle> */
    von: text("von").notNull(),
    aktiv: boolean("aktiv").notNull().default(true),
    gueltigBis: date("gueltig_bis"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("marketing_wissen_art").on(t.art, t.aktiv)],
);

/**
 * Rueckmeldungen an Google/Meta: „diese Anmeldung kam ueber deine Anzeige“.
 * Nur mit Einwilligung, je Ereignis genau einmal (der Schluessel), und mit dem
 * Konto geloescht — nach einer Loeschung geht nichts mehr hinaus.
 */
export const marketingRueckmeldungen = pgTable(
  "marketing_rueckmeldungen",
  {
    /** "<plattform>:<ereignis>:<userId>" */
    schluessel: text("schluessel").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** google | meta */
    plattform: text("plattform").notNull(),
    /** registrierung | einrichtung | abo */
    ereignis: text("ereignis").notNull(),
    wertRappen: integer("wert_rappen"),
    ereignisAm: timestamp("ereignis_am", { withTimezone: true }).notNull(),
    /** wartet | gesendet | fehler | uebersprungen */
    status: text("status").notNull().default("wartet"),
    versuche: integer("versuche").notNull().default(0),
    antwort: text("antwort"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    gesendetAm: timestamp("gesendet_am", { withTimezone: true }),
  },
  (t) => [index("marketing_rueckmeldungen_status").on(t.status)],
);

/** „Frag den CMO“ — der Verlauf zwischen dir und dem CMO. */
export const marketingNachrichten = pgTable(
  "marketing_nachrichten",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** du | cmo */
    von: text("von").notNull(),
    text: text("text").notNull(),
    laufId: uuid("lauf_id").references(() => marketingLaeufe.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("marketing_nachrichten_zeit").on(t.createdAt)],
);

/**
 * Folien, die eine Claude-Code-Routine selbst gestaltet und hochgeladen hat
 * (lib/marketing/arbeiter.ts). Instagram und Meta holen sie ueber die
 * signierte Bild-Route ab (Vorlage "eigen").
 *
 * In der Datenbank statt in einem Bucket — dieselbe Begruendung wie bei
 * runclub_bilder oben: kein zweiter Speicher, die Sicherung nimmt sie mit.
 * Die Route wandelt jedes Bild beim Hochladen neu nach PNG (ohne Metadaten)
 * und nimmt nur die genauen Masse der Formate (1080×1350, 1080×1080) —
 * eine Folie liegt damit bei 0.2-2 MB, und ein Lauf darf hoechstens 20.
 * Kein Personenbezug: die Bilder gehoeren dem Marketing, nicht einem Konto.
 */
export const marketingBilder = pgTable(
  "marketing_bilder",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    laufId: uuid("lauf_id").references(() => marketingLaeufe.id, { onDelete: "set null" }),
    rolle: text("rolle").notNull(),
    /** hoch (1080×1350, Instagram) | quadrat (1080×1080, Meta-Anzeige) */
    format: text("format").notNull(),
    png: bytea("png").notNull(),
    bytes: integer("bytes").notNull(),
    sha256: text("sha256").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("marketing_bilder_zeit").on(t.createdAt), index("marketing_bilder_lauf").on(t.laufId)],
);

/**
 * Bewertungen von 1 bis 5 (18.10.2026, Wunsch des Inhabers): nach zwei Wochen
 * einmal gefragt, per Telegram/WhatsApp mit Schnellauswahl, eine getippte Zahl
 * zaehlt genauso (lib/bewertung.ts liest sie). Dazu freiwillig ein kurzer Text
 * und die Zustimmung, ob und wie sie auf sniixx.com erscheinen darf.
 *
 * EINE Zeile je Konto (eindeutiger Index): die Zeile entsteht beim Fragen und
 * ist damit zugleich die Reservierung — zwei gleichzeitige Laeufe fragen nie
 * doppelt (lib/bewertungAblauf.ts).
 *
 * Der Inhaber gibt jede einzelne Stimme frei, bevor sie auf der Website
 * erscheint (`freigabe`), per Knopf im Marketing-Bot. Der Schnitt auf der
 * Website zaehlt ALLE Bewertungen, nicht nur die freigegebenen (Entscheid
 * 18.10.2026): wer nur gute zeigt und daraus den Schnitt rechnet, taeuscht.
 *
 * Die Grenzen (Wert 1–5, Zustimmung, Freigabe) stehen als CHECK in der
 * Migration 0114, nicht hier — der Snapshot liegt hinter dem Schema.
 */
export const bewertungen = pgTable(
  "bewertungen",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Wann gefragt wurde — die Zeile entsteht beim Fragen. */
    angefragtAm: timestamp("angefragt_am", { withTimezone: true }).notNull().defaultNow(),
    /** telegram | whatsapp | web — wohin die Frage ging (nur zur Diagnose). */
    anfrageKanal: text("anfrage_kanal"),
    /** 1–5, null = noch nicht beantwortet. */
    wert: integer("wert"),
    bewertetAm: timestamp("bewertet_am", { withTimezone: true }),
    /** Der freiwillige Satz dazu, Wort fuer Wort (hoechstens 600 Zeichen). */
    text: text("text"),
    textAm: timestamp("text_am", { withTimezone: true }),
    /** vorname | anonym | nein — darf sie einzeln auf sniixx.com erscheinen? */
    zustimmung: text("zustimmung"),
    zustimmungAm: timestamp("zustimmung_am", { withTimezone: true }),
    /** frei | nicht — die Entscheidung des Inhabers ueber die einzelne Stimme. */
    freigabe: text("freigabe"),
    freigabeAm: timestamp("freigabe_am", { withTimezone: true }),
    /** Wann der Inhaber im Marketing-Bot davon erfuhr — gesetzt per bedingtem UPDATE, also genau einmal. */
    gemeldetAm: timestamp("gemeldet_am", { withTimezone: true }),
    /** Die Nachricht an den Inhaber: { chatId, messageId, bot } — nur der Absender kann sie umschreiben. */
    telegram: jsonb("telegram"),
  },
  (t) => [uniqueIndex("bewertungen_konto").on(t.userId), index("bewertungen_offen").on(t.gemeldetAm)],
);

/**
 * Instagram-Beitraege, in denen jemand Sniixx markiert hat (20.10.2026,
 * Migration 0115). Gefunden stuendlich ueber GET /<ig>/tags, gemeldet einmal
 * im Marketing-Bot, entschieden mit EINEM Knopf: „Zeigen“ heisst, die Person
 * ist einverstanden (Entscheid des Inhabers). Regeln in lib/instagram.ts,
 * Ablauf in lib/instagramFreigabe.ts, die Website in lib/instagramWebsite.ts.
 *
 * Keine user_id — die Personen sind keine Konten von Sniixx. Was nicht
 * gezeigt wird oder wieder weg ist, verliert Name, Link und Beschriftung
 * (lib/instagramRepo.ts); nur media_id bleibt, damit nicht neu gefragt wird.
 */
export const instagramBeitraege = pgTable(
  "instagram_beitraege",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Die Kennung des Beitrags bei Instagram — eindeutig, also nie zweimal gemeldet. */
    mediaId: text("media_id").notNull().unique(),
    /** Instagram-Name ohne @ — null, sobald der Beitrag nicht (mehr) gezeigt wird. */
    nutzer: text("nutzer"),
    /** https://www.instagram.com/p/…/ — null wie nutzer. */
    permalink: text("permalink"),
    /** bild | video | album */
    art: text("art").notNull(),
    /** Der Anfang der Beschreibung, nur fuer die Nachricht an den Inhaber — nie auf der Website. */
    beschriftung: text("beschriftung"),
    /** Wann die Person ihn gepostet hat (laut Instagram). */
    veroeffentlichtAm: timestamp("veroeffentlicht_am", { withTimezone: true }),
    gefundenAm: timestamp("gefunden_am", { withTimezone: true }).notNull().defaultNow(),
    /** Die letzte Suche, die ihn enthielt. */
    zuletztGesehenAm: timestamp("zuletzt_gesehen_am", { withTimezone: true }),
    /** Seit welcher VOLLSTAENDIGEN Suche er fehlt — weg erst nach zweien (lib/instagram.ts istVerschwunden). */
    vermisstSeit: timestamp("vermisst_seit", { withTimezone: true }),
    /** neu | gemeldet | frei | nicht | entfernt */
    status: text("status").notNull().default("neu"),
    gemeldetAm: timestamp("gemeldet_am", { withTimezone: true }),
    entschiedenAm: timestamp("entschieden_am", { withTimezone: true }),
    entferntAm: timestamp("entfernt_am", { withTimezone: true }),
    /** inhaber (Knopf) | instagram (Markierung entfernt, Beitrag geloescht oder privat) */
    entferntGrund: text("entfernt_grund"),
    /** Die Nachricht an den Inhaber: { chatId, messageId, bot, foto } — nur der Absender kann sie umschreiben. */
    telegram: jsonb("telegram"),
    /** Was davon im Repo der Website liegt: { bild, breite, hoehe, commit } — bis die Dateien wieder weg sind. */
    website: jsonb("website"),
  },
  (t) => [index("instagram_beitraege_status").on(t.status)],
);

/**
 * Eigene Buchungen fuer /admin/marketing/finanzen — was keine Schnittstelle
 * kennt: Fixkosten (Vercel, Supabase, Domain, Apple, Claude-Abo …) und
 * einmalige Kosten oder Einnahmen ausserhalb von Stripe.
 *
 * Was die App selbst weiss, steht NICHT hier: Abo-Zahlungen (marketing_zahlungen),
 * Modell-, Agenten- und WhatsApp-Kosten (api_usage), Werbung (marketing_kosten).
 * Wer eines davon zusaetzlich hier eintraegt, zaehlt es doppelt — die Seite
 * sagt das beim Formular.
 *
 * Keine Spalte zeigt auf users: die Zeile ist Buchfuehrung des Betriebs und
 * ueberlebt jede Kontoloeschung (kein Personenbezug, also auch nicht im
 * Konto-Export).
 */
export const finanzBuchungen = pgTable(
  "finanz_buchungen",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** einnahme | ausgabe */
    richtung: text("richtung").notNull(),
    /** "Vercel Pro", "Domain sniixx.com" … — höchstens 120 Zeichen. */
    name: text("name").notNull(),
    /** Schluessel aus FINANZ_KATEGORIEN (lib/finanzen.ts) — die Liste lebt im Code. */
    kategorie: text("kategorie").notNull(),
    /** In der kleinsten Einheit der Waehrung (Rappen bzw. Cent), immer > 0 — die Richtung sagt das Vorzeichen. */
    betragRappen: integer("betrag_rappen").notNull(),
    /** chf | usd | eur — umgerechnet mit dem Kurs aus den Marketing-Einstellungen. */
    waehrung: text("waehrung").notNull().default("chf"),
    /** einmalig | monatlich | jaehrlich */
    rhythmus: text("rhythmus").notNull().default("einmalig"),
    /** Der Tag der (ersten) Buchung. */
    datum: date("datum").notNull(),
    /** Letzter Tag, an dem eine wiederkehrende Buchung noch faellt — NULL heisst: laeuft. */
    bis: date("bis"),
    notiz: text("notiz"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("finanz_buchungen_datum").on(t.datum)],
);

// ── MCP: Sniixx in Claude, ChatGPT und anderen KI-Apps (16.11.2026, Migration 0121) ──
//
// Ein eigener OAuth-2.1-Server in der App (lib/mcp/oauth.ts, lib/mcp/oauthRepo.ts)
// statt des OAuth-Servers von Supabase: der ist noch eine Beta, liesse sich
// lokal nicht pruefen, und die Zustimmung haette ohnehin bei uns gestanden.
// Zugangsmittel liegen nur als SHA-256 hier — wer die Datenbank liest, kann
// damit nichts anfangen. Fehlen die Tabellen (Migration nicht angewendet),
// faellt nur der MCP aus: die Seiten, die ihn zeigen, fangen das ab.

/** Eine KI-App, die sich ueber die Registrierung (RFC 7591) einen client_id geholt hat. */
export const mcpClients = pgTable("mcp_clients", {
  clientId: text("client_id").primaryKey(),
  /** dcr — ueber die Registrierung. (Client-ID-Metadaten-Dokumente folgen spaeter.) */
  art: text("art").notNull().default("dcr"),
  /** Wie die App sich nennt ("Claude", "ChatGPT") — steht auf der Zustimmungsseite, gekuerzt auf 200 Zeichen. */
  name: text("name").notNull(),
  /** Die erlaubten Rueckwege, genau so registriert (Pruefung in lib/mcp/oauth.ts). */
  redirectUris: jsonb("redirect_uris").$type<string[]>().notNull(),
  /** none (oeffentlicher Client, z.B. Claude) | client_secret_post | client_secret_basic */
  authMethode: text("auth_methode").notNull().default("none"),
  /** SHA-256 des Client-Geheimnisses — nur bei vertraulichen Clients. */
  secretHash: text("secret_hash"),
  clientUri: text("client_uri"),
  softwareId: text("software_id"),
  softwareVersion: text("software_version"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  zuletztGenutztAm: timestamp("zuletzt_genutzt_am", { withTimezone: true }),
});

/** Ein Autorisierungscode: 10 Minuten gueltig, genau einmal einloesbar (bedingtes UPDATE). */
export const mcpCodes = pgTable(
  "mcp_codes",
  {
    codeHash: text("code_hash").primaryKey(),
    clientId: text("client_id")
      .notNull()
      .references(() => mcpClients.clientId, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    redirectUri: text("redirect_uri").notNull(),
    /** PKCE S256 — base64url(SHA-256(code_verifier)). */
    codeChallenge: text("code_challenge").notNull(),
    scope: text("scope").notNull(),
    /** Die Adresse des MCP-Servers, fuer den der Code gilt (RFC 8707). */
    resource: text("resource").notNull(),
    gueltigBis: timestamp("gueltig_bis", { withTimezone: true }).notNull(),
    eingeloestAm: timestamp("eingeloest_am", { withTimezone: true }),
    /** Die Verbindung, die beim Einloesen entstand — wird der Code ein zweites Mal vorgelegt, faellt sie (RFC 6749, 4.1.2). */
    verbindungId: uuid("verbindung_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("mcp_codes_user").on(t.userId), index("mcp_codes_gueltig").on(t.gueltigBis)],
);

/** Eine erteilte Zustimmung: dieses Konto, diese App, diese Rechte — auf /ki sichtbar und trennbar. */
export const mcpVerbindungen = pgTable(
  "mcp_verbindungen",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    clientId: text("client_id")
      .notNull()
      .references(() => mcpClients.clientId, { onDelete: "cascade" }),
    /** Der Name zum Zeitpunkt der Zustimmung — so steht er auf /ki, auch wenn sich die App neu registriert. */
    clientName: text("client_name").notNull(),
    /** mcp:read und/oder mcp:write, durch Leerzeichen getrennt. */
    scope: text("scope").notNull(),
    resource: text("resource").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    zuletztGenutztAm: timestamp("zuletzt_genutzt_am", { withTimezone: true }),
    /** Wie viele Werkzeug-Aufrufe ueber diese Verbindung liefen. */
    aufrufe: integer("aufrufe").notNull().default(0),
    widerrufenAm: timestamp("widerrufen_am", { withTimezone: true }),
    /** athlet | widerruf (RFC 7009) | wiederverwendung (ein ersetztes Token kam zurueck) | code-doppelt */
    widerrufGrund: text("widerruf_grund"),
  },
  (t) => [index("mcp_verbindungen_user").on(t.userId), index("mcp_verbindungen_client").on(t.clientId)],
);

/** Zugangs- (1 h) und Erneuerungs-Tokens (90 Tage, rotiert) — nur der SHA-256. */
export const mcpTokens = pgTable(
  "mcp_tokens",
  {
    tokenHash: text("token_hash").primaryKey(),
    verbindungId: uuid("verbindung_id")
      .notNull()
      .references(() => mcpVerbindungen.id, { onDelete: "cascade" }),
    /** access | refresh */
    art: text("art").notNull(),
    gueltigBis: timestamp("gueltig_bis", { withTimezone: true }).notNull(),
    /** Nur Erneuerungs-Tokens: wann es gegen ein neues getauscht wurde. Danach ist es verbraucht. */
    ersetztAm: timestamp("ersetzt_am", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("mcp_tokens_verbindung").on(t.verbindungId), index("mcp_tokens_gueltig").on(t.gueltigBis)],
);

/**
 * Das MCP-Abo und die MCP-Probezeit je Konto (lib/mcp/zugang.ts).
 *
 * Bewusst NICHT in athlete_profiles: das Coach-Abo steht dort, und rund 30
 * Stellen lesen es als "der Coach darf arbeiten". Ein MCP-Abo darf den Coach
 * nie freischalten — eigene Zeilen machen die Verwechslung unmoeglich. Der
 * Abo-Zustand ist eine KOPIE dessen, was Stripe weiss, geschrieben nur vom
 * Webhook (lib/stripeWebhook.ts), wie beim Coach-Abo.
 */
export const mcpKonten = pgTable(
  "mcp_konten",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Beginn der MCP-Probezeit — gesetzt bei der ersten Zustimmung, nie zurueckgesetzt. */
    probeAb: timestamp("probe_ab", { withTimezone: true }),
    aboStatus: text("abo_status"),
    aboBis: timestamp("abo_bis", { withTimezone: true }),
    /** monat | jahr — welcher der zwei MCP-Preise. */
    aboPlan: text("abo_plan"),
    aboKuendigt: boolean("abo_kuendigt").notNull().default(false),
    aboSubscriptionId: text("abo_subscription_id"),
    aboAktualisiertAm: timestamp("abo_aktualisiert_am", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("mcp_konten_subscription").on(t.aboSubscriptionId).where(sql`${t.aboSubscriptionId} IS NOT NULL`)],
);

/**
 * Der Eingang fuer Garmins Pushes (lib/garminPush.ts, offizielle Anbindung).
 *
 * Garmin schickt jede Einheit und jede Nacht von selbst und erwartet sofort ein
 * 200. Was hier liegt, ist also schon quittiert und kommt NICHT noch einmal —
 * deshalb zuerst ablegen, dann antworten, dann verarbeiten. Verarbeitete Zeilen
 * werden geloescht.
 */
export const garminPushEingang = pgTable(
  "garmin_push_eingang",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Garmins Name der Art: activities, sleeps, activityFiles … */
    art: text("art").notNull(),
    /** Die Eintraege dieses Athleten aus einem Push, wie Garmin sie schickte. */
    inhalt: jsonb("inhalt").$type<Record<string, unknown>[]>().notNull(),
    /** Nur activityFiles: Garmins Kennung der Datei. */
    kennung: text("kennung"),
    /** Nur activityFiles: die geladene Aufzeichnung. Garmin gibt sie genau einmal heraus. */
    datei: bytea("datei"),
    empfangenAm: timestamp("empfangen_am", { withTimezone: true }).notNull().defaultNow(),
    versuche: integer("versuche").notNull().default(0),
    naechsterVersuchAm: timestamp("naechster_versuch_am", { withTimezone: true }).notNull().defaultNow(),
    /** Ein Lauf arbeitet gerade daran; verfaellt von selbst. */
    beanspruchtAm: timestamp("beansprucht_am", { withTimezone: true }),
    fehler: text("fehler"),
  },
  (t) => [
    index("garmin_push_eingang_offen").on(t.userId, t.naechsterVersuchAm),
    index("garmin_push_eingang_alter").on(t.empfangenAm),
  ],
);

/**
 * Das Aenderungsprotokoll des Plans (23.12.2026): was sich an einer geplanten Einheit geaendert
 * hat, von wem und warum. Geschrieben ausschliesslich von lib/planProtokoll.ts. Der Grund steht
 * als Satz da, wie man ihn dem Athleten sagt; `konflikt` nennt, was dabei in Kauf genommen wurde.
 */
export const planAenderungen = pgTable(
  "plan_aenderungen",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /** athlet, trainer, krankheit, beschwerde, coach, lastpruefung, planer, einstellung (lib/aenderungsQuelle.ts). */
    quelle: text("quelle").notNull(),
    /** Stufe der Rangfolge, 1 (Sicherheit) bis 5 (Optimierung). */
    stufe: integer("stufe").notNull(),
    grund: text("grund").notNull(),
    konflikt: text("konflikt"),
    /** neu, dazu, geaendert, verschoben, entfernt (lib/planProtokoll.ts AenderungsArt). */
    art: text("art").notNull(),
    datum: text("datum").notNull(),
    slot: text("slot").notNull(),
    vorher: jsonb("vorher").$type<import("@/lib/planProtokoll").ProtokollInhalt | null>(),
    nachher: jsonb("nachher").$type<import("@/lib/planProtokoll").ProtokollInhalt | null>(),
    /** Leer, solange der Athlet von einer Aenderung ohne ihn noch nichts weiss (lib/planMeldung.ts). */
    gemeldetAm: timestamp("gemeldet_am", { withTimezone: true }),
  },
  (t) => [
    index("plan_aenderungen_datum").on(t.userId, t.datum),
    index("plan_aenderungen_offen").on(t.userId).where(sql`${t.gemeldetAm} is null`),
  ],
);
