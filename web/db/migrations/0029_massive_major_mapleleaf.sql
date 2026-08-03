ALTER TABLE "health_metrics" ADD COLUMN "resting_hr_method" text;
--> statement-breakpoint
-- Backfill: alle bereits gespeicherten Garmin-Ruhepulse stammen aus unserer
-- Naeherung (Tagesminimum der Herzfrequenzkurve). Ohne diesen Schritt traegt
-- nach der Migration JEDE Zeile `null`, die neue Baseline-Pruefung greift also
-- erst, wenn der naechste Sync den heutigen Tag als `device` markiert — und
-- dann steht EIN device-Tag einer Baseline aus lauter null-Tagen gegenueber.
-- Der Ruhepuls faellt dann aus vier Rechnungen gleichzeitig aus
-- (Trainingsbereitschaft, Tagesform, Gesundheitsalarm, Ueberlastungspruefung).
--
-- Mit dem Backfill ist die Reihe ab dem ersten Moment in sich einheitlich.
-- Der heutige Tag bekommt beim naechsten Sync ohnehin `device` und darf die
-- Schaetzung ueberschreiben (Pruefung im UPDATE-Statement, lib/repo.ts).
--
-- Bewusst NUR Garmin: fuer Whoop und Apple Health ist nicht belegt, wie ihr
-- Ruhepuls zustande kommt. Sie bleiben bei `null` — eine eigene, in sich
-- konsistente Gruppe, was fuer eine Quelle, die immer dasselbe liefert, genau
-- richtig ist.
-- Die JEWEILS NEUESTE Garmin-Zeile bleibt bewusst ohne Angabe: dort steht
-- moeglicherweise schon Garmins eigener Wert (der Tages-Schnappschuss
-- schreibt ihn fuer den laufenden Tag), und "estimated" waere dann eine
-- falsche Behauptung. `null` heisst ehrlich "Ursprung unbekannt" — die
-- Trainingsbereitschaft vergleicht diesen Tag dann gar nicht und sagt das
-- auch (rhrMethodenbruch), statt zwei Groessen gegeneinander zu rechnen.
-- Beim naechsten Sync bekommt die Zeile ohnehin ihre echte Kennzeichnung.
UPDATE "health_metrics"
   SET "resting_hr_method" = 'estimated_min_hr'
 WHERE "source" = 'Garmin'
   AND "resting_hr" IS NOT NULL
   AND "resting_hr_method" IS NULL
   AND "date" < (
     SELECT MAX(h2."date") FROM "health_metrics" h2
      WHERE h2."user_id" = "health_metrics"."user_id"
        AND h2."source" = 'Garmin'
        AND h2."resting_hr" IS NOT NULL
   );
