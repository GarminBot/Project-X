// Täglicher Sync-Anstoss über Vercels eigenen Scheduler.
//
// Der eigentliche Aktivitäts-Sync läuft alle 10 Minuten über einen externen
// Cron-Dienst (DEPLOYMENT.md Abschnitt 13). Diese Route ist das Netz darunter,
// falls dieser Dienst ausfällt oder noch nicht eingerichtet ist. Vercels Hobby-Tarif
// erlaubt nur EINEN Lauf pro Tag und Cron-Job, kann den 10-Minuten-Takt also
// nicht ersetzen. Was er kann: sicherstellen, dass die Daten VOR dem
// Morgenfenster wenigstens einmal frisch geholt wurden, ohne dass irgendein
// externer Dienst mitspielen muss.
//
// Liegt bewusst 30 Minuten vor dem ersten Morgengruss-Tick (05:30 vs. 06:00
// UTC) — mit Vercels ±59 Minuten Ungenauigkeit ist die Reihenfolge nicht
// garantiert, aber wahrscheinlich, und schadet in keiner Reihenfolge.
//
// Eigener Pfad statt eines zweiten Eintrags auf /api/cron/activity-check:
// siehe morning-briefing-2/route.ts — ein Irrtum bei doppelten Pfaden bricht
// das gesamte Deployment.
export { GET } from "../activity-check/route";

// Next.js verlangt diese beiden als statisch lesbare Literale — ein
// Re-Export laesst den Build fehlschlagen ("needs to have a very specific
// format ... statically parsed at compile-time").
export const runtime = "nodejs";
export const maxDuration = 60;
