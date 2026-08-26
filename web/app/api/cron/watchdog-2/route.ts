// Zweiter täglicher Anlauf für den Watchdog — identischer Ablauf.
//
// ── WARUM EINE ZWEITE ROUTE STATT EINES ZWEITEN EINTRAGS AUF DEMSELBEN PFAD ──
// Auf Vercels Hobby-Tarif darf jeder Cron-Job nur EINMAL TÄGLICH laufen,
// erlaubt sind aber bis zu 100 Jobs pro Projekt. Ob Vercel zwei Einträge mit
// demselben `path` als zwei Jobs akzeptiert, ist NICHT dokumentiert — und ein
// Irrtum an dieser Stelle bricht nicht den Cron, sondern das GESAMTE
// Deployment. Genau das ist in diesem Projekt schon einmal passiert und blieb
// tagelang unbemerkt. Ein eigener Pfad ist unzweifelhaft ein eigener Job.
// Dasselbe Muster wie morning-briefing-2/-3 und plan-review-2/-3.
//
// ── WARUM ÜBERHAUPT EIN ZWEITER ─────────────────────────────────────────────
// Vercel sagt selbst, es könne einen zeitgerechten Aufruf nicht zusichern, und
// bei einem Job pro Tag ist jeder Aussetzer sofort eine Lücke von 48 Stunden.
// Gemessen: zwischen dem 19.08. und dem 26.08. hat der Watchdog dreimal einen
// Tageslauf verpasst — jedes Mal, während der 10-Minuten-Takt nachweislich
// gesund lief.
//
// Zwei Anläufe an weit auseinanderliegenden Stunden (01:00 und 12:00 UTC)
// machen aus "ein Aussetzer = Alarm" ein "vier Aussetzer in Folge = Alarm".
// Zusammen mit der korrigierten Schwelle (lib/heartbeat.ts
// WATCHDOG_GRENZE_MIN) heisst eine Meldung dann wirklich, dass etwas kaputt
// ist.
//
// Doppelte Arbeit ist unbedenklich: der Lauf schreibt nur seinen eigenen Puls
// und prüft den externen Tick; die Meldung selbst ist über
// sendeOpsAlarm tagesweise entdoppelt.
export { GET } from "../watchdog/route";

// Next.js verlangt diese beiden als statisch lesbare Literale — ein
// Re-Export laesst den Build fehlschlagen ("needs to have a very specific
// format ... statically parsed at compile-time").
export const runtime = "nodejs";
export const maxDuration = 60;
