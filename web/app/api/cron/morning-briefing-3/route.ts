// Dritter täglicher Anstoss für die Morgennachricht — wegen der Zeitumstellung.
//
// Vercel-Cron-Ausdrücke stehen in UTC, die Morgengrenzen des Athleten in
// Ortszeit. Zwischen Sommer- und Winterzeit verschiebt sich also JEDER Tick um
// eine Stunde gegenüber dem Fenster. Zusammen mit Vercels dokumentierter
// Ungenauigkeit von ±59 Minuten heisst das für den Zeitraum, in dem die
// Notbremse greift (ab 11:00 Ortszeit, siehe lib/engines/wake.ts):
//
//   "0 9 * * *"  -> Sommer 11:00-11:59 Zürich (trifft), Winter 10:00-10:59 (zu früh)
//   "0 10 * * *" -> Sommer 12:00-12:59 (Fenster schon zu), Winter 11:00-11:59 (trifft)
//
// Ein einzelner Tick kann beide Jahreshälften also nicht abdecken. Zwei decken
// sie zusammen ab; der jeweils unpassende läuft ins geschlossene Fenster und
// kostet nur eine wirkungslose Invocation. Gefunden beim Nachrechnen der
// dokumentierten Cron-Ungenauigkeit gegen die Fenstergrenzen — im Winter wäre
// sonst kein Vercel-Tick in den Zeitraum gefallen, in dem die Notbremse greift.
export { GET } from "../morning-briefing/route";

// Next.js verlangt diese beiden als statisch lesbare Literale — ein
// Re-Export laesst den Build fehlschlagen.
export const runtime = "nodejs";
export const maxDuration = 60;
