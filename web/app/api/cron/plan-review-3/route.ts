// Dritter täglicher Anstoss für die Planpflege — identischer Ablauf.
//
// Begründung für den eigenen Pfad und für den zusätzlichen Lauf: siehe
// plan-review-2. Der dritte liegt am Abend und ist die letzte Chance des
// Tages: hat weder der Lauf am frühen Morgen noch der am Mittag gerollt (Cron
// ausgefallen, Zeitbudget gerissen, Modellaufruf fehlgeschlagen), holt dieser
// es nach, solange in Zürich noch derselbe Kalendertag läuft — daran hängt die
// Tagesreservierung.
export { GET } from "../plan-review/route";

// Next.js verlangt diese beiden als statisch lesbare Literale — ein
// Re-Export laesst den Build fehlschlagen ("needs to have a very specific
// format ... statically parsed at compile-time").
export const runtime = "nodejs";
export const maxDuration = 60;
