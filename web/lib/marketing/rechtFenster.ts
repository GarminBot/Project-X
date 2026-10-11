// Wann die Routine von Marke & Recht laeuft — und wann sie deshalb als
// ausgefallen gilt. Rein, ohne Datenbank: aktionenRepo.ts (Ausfall, Frist),
// der Takt, die Seiten und die Tests lesen dieselbe Regel.
//
// Die Routine laeuft stuendlich von 07:45 bis 21:45 (Zuerich, Entscheidung
// des Inhabers vom 11.10.2026). Was nach 21:45 eingereicht wird, sieht sie
// erst um 07:45. Wer den Ausfall rund um die Uhr misst, schickt deshalb jeden
// Abend-Vorschlag nachts ungeprueft an den Inhaber, mit dem falschen Vermerk
// „Routine lief nicht“ (Pruefung vom 11.10.2026). Gezaehlt wird darum nur
// die Zeit INNERHALB des Fensters: drei Stunden darin sind drei Laeufe, die
// nicht kamen.

/** So viele Stunden im Fenster der Routine wartet eine Aktion hoechstens auf Marke & Recht, dann geht sie ungeprueft an dich (Takt). */
export const RECHT_AUSFALL_STUNDEN = 3;

/** Das Fenster der Routine (Zuercher Ortszeit). */
export const RECHT_FENSTER = { von: { h: 7, m: 45 }, bis: { h: 21, m: 45 } } as const;
export const RECHT_FENSTER_TEXT = "07:45–21:45";

const ZONE = "Europe/Zurich";

/** Versatz von Zuerich zu UTC an diesem Zeitpunkt, in Millisekunden. */
function versatzMs(t: Date): number {
  const roh = new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, timeZoneName: "longOffset" }).formatToParts(t).find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  const m = roh.match(/GMT([+-])(\d{2}):(\d{2})/);
  if (!m) return 0;
  const ms = (Number(m[2]) * 60 + Number(m[3])) * 60_000;
  return m[1] === "-" ? -ms : ms;
}

/** Der Zuercher Kalendertag eines Zeitpunkts als [Jahr, Monat (1–12), Tag]. */
function tagZuerich(t: Date): [number, number, number] {
  const iso = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(t);
  const [j, mo, d] = iso.split("-").map(Number);
  return [j, mo, d];
}

/** Ein Zuercher Ortszeitpunkt als Date — richtig auch an den Tagen der Zeitumstellung (07:45 und 21:45 liegen nie in der Luecke). */
function ortszeit(j: number, mo: number, d: number, h: number, m: number): Date {
  const naiv = Date.UTC(j, mo - 1, d, h, m);
  const erst = versatzMs(new Date(naiv));
  const t = naiv - erst;
  const zweit = versatzMs(new Date(t));
  return new Date(zweit === erst ? t : naiv - zweit);
}

/**
 * Ab wann eine Aktion, die seit `seit` auf Marke & Recht wartet, als
 * ausgefallen gilt: sobald RECHT_AUSFALL_STUNDEN Stunden innerhalb des
 * Fensters vergangen sind. Ein Vorschlag von 14:10 also um 17:10, einer von
 * 22:30 erst am naechsten Tag um 10:45.
 */
export function rechtAusfallAb(seit: Date, stunden = RECHT_AUSFALL_STUNDEN): Date {
  let rest = stunden * 3_600_000;
  let [j, mo, d] = tagZuerich(seit);
  // Hoechstens ein paar Tage — ein Fenster hat jeden Tag 14 Stunden.
  for (let i = 0; i < 14; i++) {
    const auf = ortszeit(j, mo, d, RECHT_FENSTER.von.h, RECHT_FENSTER.von.m);
    const zu = ortszeit(j, mo, d, RECHT_FENSTER.bis.h, RECHT_FENSTER.bis.m);
    const ab = Math.max(seit.getTime(), auf.getTime());
    if (ab < zu.getTime()) {
      if (zu.getTime() - ab >= rest) return new Date(ab + rest);
      rest -= zu.getTime() - ab;
    }
    const morgen = new Date(Date.UTC(j, mo - 1, d + 1));
    [j, mo, d] = [morgen.getUTCFullYear(), morgen.getUTCMonth() + 1, morgen.getUTCDate()];
  }
  return new Date(seit.getTime() + 14 * 86_400_000);
}
