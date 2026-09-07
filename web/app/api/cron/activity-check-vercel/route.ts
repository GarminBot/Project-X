// Sync-Anstoss über Vercels eigenen Scheduler — das Netz unter dem externen Takt.
//
// Der eigentliche Aktivitäts-Sync läuft alle 10 Minuten über einen externen
// Cron-Dienst (DEPLOYMENT.md Abschnitt 13). Diese Route ist das Netz darunter,
// falls dieser Dienst ausfällt oder noch nicht eingerichtet ist: alle 30
// Minuten (web/vercel.json). Bis zum Pro-Tarif hiess sie "activity-check-daily"
// und lief einmal täglich, weil Vercels Hobby-Tarif nur EINEN Lauf pro Tag und
// Cron-Job zuliess — häufiger brach beim Deploy das gesamte Projekt.
//
// Warum ein EIGENER Pfad statt eines zweiten Eintrags auf
// /api/cron/activity-check: activity-check unterscheidet am Pfad, wer
// angeklopft hat. Nur der externe Dienst ist der Takt, den der Wächter
// (watchdog) überwacht; Vercels Aufrufe zählen getrennt ("tick-vercel") und
// laufen bewusst sequenziell. Stünde Vercel auf demselben Pfad, sähe ein
// Ausfall des externen Dienstes aus wie Normalbetrieb.
export { GET } from "../activity-check/route";

// Next.js verlangt diese beiden als statisch lesbare Literale — ein
// Re-Export laesst den Build fehlschlagen ("needs to have a very specific
// format ... statically parsed at compile-time").
export const runtime = "nodejs";
export const maxDuration = 60;
