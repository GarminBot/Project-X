// Seine Erholung von heute aus der Datenbank, ohne den ganzen Zustand (R-142, 24.12.2026): fuer die
// Startseite und fuer die Pruefung des fertigen Texts. Gerechnet wird in lib/readiness.ts, mit denselben
// Tagen, derselben Nacht-Regel und denselben zusammengefuehrten Einheiten wie im Chat und in /status.

import { mergeDuplicateActivities } from "./analyticsShaping";
import { HEALTH_CONTEXT_DAYS } from "./coach";
import { mitFertigerNacht } from "./nachtLage";
import { erholungHeute, type Readiness } from "./readiness";
import { getActivities, getAthleteProfile, getErholungsTage, getSourceOrder, type SichtOpts } from "./repo";
import { shiftIsoDate, todayIsoIn, zeitzoneOderZurich } from "./time";
import { geraetAus, type Geraet } from "./uhrwerte";

export type ErholungHeute = {
  erholung: Readiness;
  heute: string;
  geraet: Geraet;
  /** Der Tag hinter dem Wert, mit der Quelle je Feld. null ohne Wert. */
  tag: Awaited<ReturnType<typeof getErholungsTage>>[number] | null;
  /** Dieselben Tage, neuester zuerst und mit fertiger Nacht: daraus urteilt das Dashboard auch ueber die Last (lib/overload.ts). */
  tage: Awaited<ReturnType<typeof getErholungsTage>>;
};

/** Von gestern zaehlen die Trainingsminuten: so viele Zeilen reichen auch bei zwei Quellen und Doppeltagen. */
const EINHEITEN_ZEILEN = 20;

/** `einheiten`: roh, wie geladen. Was der Aufrufer schon hat, laedt diese Funktion nicht noch einmal. */
export async function ladeErholung(
  userId: string,
  da: { zone?: string | null; reihenfolge?: string[]; einheiten?: Awaited<ReturnType<typeof getActivities>>; sicht?: SichtOpts } = {},
): Promise<ErholungHeute> {
  const reihenfolge = da.reihenfolge ?? (await getSourceOrder(userId));
  const [zone, tage, roh] = await Promise.all([
    da.zone !== undefined ? da.zone : getAthleteProfile(userId).then((p) => p.timezone ?? null),
    getErholungsTage(userId, HEALTH_CONTEXT_DAYS, reihenfolge, da.sicht),
    da.einheiten ?? getActivities(userId, EINHEITEN_ZEILEN),
  ]);
  const heute = todayIsoIn(zeitzoneOderZurich(zone));
  const nacht = mitFertigerNacht(tage, heute);
  const einheiten = mergeDuplicateActivities(roh.filter((a) => a.date >= shiftIsoDate(heute, -2)), reihenfolge);
  const erholung = erholungHeute(nacht, einheiten, heute);
  return { erholung, heute, geraet: geraetAus(tage), tag: nacht.tage.find((t) => t.date === erholung.datum) ?? null, tage: nacht.tage };
}
