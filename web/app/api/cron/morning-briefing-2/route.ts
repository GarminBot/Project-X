// Zweiter täglicher Anstoss für die Morgennachricht — identischer Ablauf.
//
// WARUM EINE ZWEITE ROUTE STATT EINES ZWEITEN EINTRAGS AUF DEMSELBEN PFAD:
// Auf Vercels Hobby-Tarif darf jeder Cron-Job nur EINMAL TÄGLICH laufen
// (belegt: vercel.com/docs/cron-jobs/usage-and-pricing — "Cron expressions
// that would run more frequently will fail during deployment"). Erlaubt sind
// aber bis zu 100 Cron-Jobs pro Projekt. Ob Vercel zwei Einträge mit demselben
// `path` als zwei Jobs akzeptiert, ist NICHT dokumentiert — und ein Irrtum an
// dieser Stelle bricht nicht den Cron, sondern das GESAMTE Deployment. Genau
// das ist in diesem Projekt schon einmal passiert und blieb tagelang
// unbemerkt. Ein eigener Pfad ist unzweifelhaft ein eigener Job.
//
// WARUM ÜBERHAUPT EIN ZWEITER: Der erste Tick liegt bei 08:00 Zürich und
// trifft nur Athleten, deren Morgenfenster genau dann offen ist. Wer später
// aufsteht oder dessen Uhr die Nacht erst spät final schreibt, braucht einen
// Tick kurz vor Fensterschluss — dort greift dann die Notbremse
// (lib/engines/wake.ts). Zusammen decken die beiden das Fenster auch dann ab,
// wenn GitHub Actions komplett ausfällt und der Athlet die App nicht öffnet.
export { GET } from "../morning-briefing/route";

// Next.js verlangt diese beiden als statisch lesbare Literale — ein
// Re-Export laesst den Build fehlschlagen ("needs to have a very specific
// format ... statically parsed at compile-time").
export const runtime = "nodejs";
export const maxDuration = 60;
