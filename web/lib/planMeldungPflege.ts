// Sendet die eine Nachricht zu Planaenderungen (Text: lib/planMeldung.ts), tagsueber: im Planlauf
// dreimal am Tag, und im proaktiven Lauf jede halbe Stunde, sobald es um HEUTE geht. Nur im Planlauf
// kam sie fuer eine am Nachmittag gestrichene Einheit nie: am naechsten Tag war sie vorbei.

import { alsGemeldetMarkieren, raeumePlanProtokollAuf, ungemeldeteAenderungen } from "./planProtokoll";
import { betrifftHeute, planMeldungText } from "./planMeldung";
import { darfProaktiv } from "./budget";
import { ladePlanSicht } from "./plan";
import { getAthleteProfile } from "./repo";
import { zonenTeile } from "./time";

export const PLAN_MELDUNG_KIND = "plan-aenderung";

/** Ohne Modell, wirft nie. Gibt eine Zeile fuers Log zurueck, null = nichts offen. */
export async function pflegePlanMeldung(userId: string, heute: string, opts: { nurWennHeute?: boolean } = {}): Promise<string | null> {
  try {
    if (!opts.nurWennHeute) await raeumePlanProtokollAuf(userId);
    const offen = await ungemeldeteAenderungen(userId);
    if (offen.length === 0 || (opts.nurWennHeute && !betrifftHeute(offen, heute))) return null;
    // Verglichen wird mit dem, was er auf /plan sieht: liegt ein Rennen oder eine Verabredung auf dem
    // Tag, ist die Einheit darunter keine Nachricht wert.
    const sicht = await ladePlanSicht(userId, await getAthleteProfile(userId));
    const text = planMeldungText(offen, sicht.tage, heute);
    const ids = offen.map((e) => e.id);
    if (!text) {
      await alsGemeldetMarkieren(userId, ids);
      return `${offen.length} Planaenderung(en) ohne sichtbaren Unterschied`;
    }
    // Ein fester Text von sich aus: nur tagsueber (wie lib/qualitaetsWaechterPflege.ts).
    const minute = zonenTeile(Date.now(), "Europe/Zurich").minuten;
    if (minute < 8 * 60 || minute >= 20 * 60) return `${offen.length} Planaenderung(en) warten aufs Tagesfenster (8–20 Uhr)`;
    const darf = await darfProaktiv(userId, PLAN_MELDUNG_KIND);
    if (!darf.erlaubt) return `Planaenderung nicht gemeldet (${darf.nachricht ?? "nicht erlaubt"})`;
    // Dynamisch: athletenMeldung zieht telegram und chatbot nach (Importkreis).
    const { meldeAthleten } = await import("./athletenMeldung");
    const r = await meldeAthleten(userId, { kind: PLAN_MELDUNG_KIND, dedupKey: ids[ids.length - 1], text });
    if (r.status !== "fehler") await alsGemeldetMarkieren(userId, ids);
    return `${offen.length} Planaenderung(en) gemeldet (${r.status})`;
  } catch (err) {
    console.error(`Planmeldung ${userId}:`, err);
    return null;
  }
}
