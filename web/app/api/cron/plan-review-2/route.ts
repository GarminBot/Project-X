// Zweiter täglicher Anstoss für die Planpflege — identischer Ablauf.
//
// WARUM EINE ZWEITE ROUTE STATT EINES ZWEITEN EINTRAGS AUF DEMSELBEN PFAD:
// Auf Vercels Hobby-Tarif darf jeder Cron-Job nur EINMAL TÄGLICH laufen; ob
// zwei Einträge mit demselben `path` als zwei Jobs zählen, ist nicht
// dokumentiert, und ein Irrtum bricht das GESAMTE Deployment statt nur den
// Cron. Dieselbe Begründung wie bei morning-briefing-2 — dort steht sie
// ausführlich.
//
// WARUM ÜBERHAUPT EIN ZWEITER: Bis hierher hing der komplette
// Plan-Lebenszyklus an EINEM Lauf pro Tag. Das hatte zwei Folgen, die beide in
// Produktion messbar waren:
//
// 1. Fällt dieser eine Lauf aus, rollt an dem Tag NIEMAND — und die
//    Tagesreservierung (claimNotification "plan-roll") ist für heute weg. Der
//    Horizont schrumpft dann um einen Tag, und das holt nichts mehr auf.
// 2. MAX_REGENERATIONS_PER_RUN ist 1, und zwar installationsweit. Ein
//    Rückstand an vollständigen Neuaufbauten wird also mit einem Athleten pro
//    TAG abgetragen. Bei vier Athleten dauert ein Rückstand vier Tage, bei
//    zehn zehn.
//
// Drei Läufe im Abstand von acht Stunden lösen beides: das Rollen bekommt zwei
// Nachholchancen, und der Neuaufbau-Durchsatz verdreifacht sich. Doppelt
// gerollt wird dabei nicht — das verhindert dieselbe atomare Tagesreservierung,
// die es vorher schon gab.
export { GET } from "../plan-review/route";

// Next.js verlangt diese beiden als statisch lesbare Literale — ein
// Re-Export laesst den Build fehlschlagen ("needs to have a very specific
// format ... statically parsed at compile-time").
export const runtime = "nodejs";
export const maxDuration = 60;
