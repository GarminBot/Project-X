-- Die Strava-Beschreibung nach dem Training (28.09.2026).
--
-- Gefragt: nach jedem Training soll in der Strava-Beschreibung stehen, dass
-- mit Sniixx trainiert wurde — so wie es Athlete Data getan hat — und der
-- Athlet soll sie anpassen koennen (im Chat und in der Aktivitaets-Ansicht).
-- Entschieden: nur eine Signatur ("Longrun Zone 1-2 · Trainingsplan von
-- Sniixx Coach / sniixx.com"), der Titel bleibt, fuer alle an mit Schalter.
--
--   activities.strava_beschreibung         was wir an DIESE Strava-Aktivitaet
--                                          geschrieben haben (Stand, genauer
--                                          Text, Zusatz des Athleten) — nur an
--                                          Zeilen mit source 'Strava'
--   athlete_profiles.strava_beschreibung_an  der Schalter auf /verbindungen,
--                                          Vorgabe an
--
-- Der Schalter steht im Profil und nicht in connections.meta wie der
-- Garmin-Uhrschalter: der Strava-Callback ersetzt meta bei jedem Verbinden,
-- und das Schreibrecht verlangt ein neues Verbinden — ein "aus" waere genau
-- dann verloren gegangen.
--
-- NUMMER UND `when`: 0111, `when` 1790589860793 — nach 0110 (…860793), der
-- juengsten angewendeten. Am 28.09. geprueft: kein Worktree unter
-- ~/dev/aicoach und keiner unter .claude/worktrees hat eine wartende
-- Migration nach 0110.
--
-- Von Hand geschrieben wie 0104-0110. Rein additiv (jsonb nullable, boolean
-- mit Vorgabe): also ZUERST gegen Produktion, dann Code.

ALTER TABLE "activities" ADD COLUMN IF NOT EXISTS "strava_beschreibung" jsonb;--> statement-breakpoint
ALTER TABLE "athlete_profiles" ADD COLUMN IF NOT EXISTS "strava_beschreibung_an" boolean DEFAULT true NOT NULL;
