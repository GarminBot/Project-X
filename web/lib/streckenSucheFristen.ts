// Fristen der Streckensuche — an EINER Stelle, weil zwei Seiten sie brauchen:
// die Reservierung in der Datenbank (lib/repo.ts beansprucheStreckensuche)
// und die Vorpruefung, ob ueberhaupt angestossen wird (lib/streckenSuche.ts
// streckensucheAngebracht). Liefen sie auseinander, stiesse der Takt eine
// Suche an, die die Reservierung dann ablehnt — bei jedem Tick.

/** Wie lange ein "laeuft" gilt, bevor ein neuer Lauf uebernehmen darf. */
export const STRECKENSUCHE_HAENGT_NACH_MS = 15 * 60_000;
/** Nach einem technischen Fehler darf es nach so langer Zeit erneut versucht werden. */
export const STRECKENSUCHE_WIEDER_NACH_FEHLER_MS = 6 * 3_600_000;
