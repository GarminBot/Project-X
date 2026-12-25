// Ein Reiz, der wegfaellt, steht mit Grund im Protokoll (Validator 30, R-102).
//
// ── DER ANLASS (Auftrag «Stabilisierung nach Audit», 22.12.2026) ────────────
// Harte Einheiten verschwanden still: das Netz der Nacht machte eine davon locker, der Neuaufbau
// setzte sie nicht mehr, und niemand sah der Woche an, dass ihr ein Reiz fehlte. Zuerst wird jetzt
// verschoben (lib/reizVerlegen.ts). Geht das nicht, VERFAELLT der Reiz: er wird nicht nachgeholt,
// aber im Aenderungsprotokoll steht, welcher es war und warum er keinen Tag mehr fand.
//
// Gezaehlt wird wie im Wochenvertrag, je Kalenderwoche: steht dieselbe Zahl an Reizen danach noch
// in der Woche, ist nichts verfallen, auch wenn Tag, Titel oder Zeile andere sind. Rein.

import { falte } from "./falte";
import { istMxEinheit } from "./mx";
import type { ProtokollInhalt, Unterschied } from "./planProtokoll";
import { planDosis, planReizZaehlt } from "./reiz";
import { weekdayShortZurich, wochenMontag } from "./time";

const KOPF = "Reiz verfallen:";
/** Womit lib/planProtokoll.ts mehrere Texte in der Spalte `konflikt` trennt. */
export const KONFLIKT_TRENNER = " | ";

const tag = (iso: string) => `${weekdayShortZurich(iso)} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
const name = (titel: string) => `«${titel.replace(/\s*\|\s*/g, " / ")}»`;

/** Traegt diese Zeile einen Reiz der Woche? Schwelle oder HIT mit genug Arbeitszeit, und jeder Fahrtag. */
export function istWochenReiz(z: { title: string; detail?: string | null; sessionTyp?: string | null; arbeitMin?: number | null }): boolean {
  if (z.sessionTyp === "ruhe" || z.sessionTyp === "kraft") return false;
  return istMxEinheit(z.title, z.detail) || planReizZaehlt(z);
}

type Paarbar = { date: string; title: string; sessionTyp?: string | null };

/** «Huegelsprints» und «Hügelsprints» sind dieselbe Einheit (lib/umlaute.ts). */
const gleicherTitel = (a: Paarbar, b: Paarbar) => falte(a.title) === falte(b.title);

/** Was von `vorher` in `nachher` keinen Partner hat: zuerst dieselbe Einheit am selben Tag, dann dieselbe an einem anderen, dann dieselbe Art, dann irgendeine. */
export function ohnePartner<T extends Paarbar>(vorher: readonly T[], nachher: readonly Paarbar[]): T[] {
  const offen = [...vorher];
  const da = [...nachher];
  const stufen: ((a: T, b: Paarbar) => boolean)[] = [(a, b) => gleicherTitel(a, b) && a.date === b.date, gleicherTitel, (a, b) => a.sessionTyp === b.sessionTyp, () => true];
  for (const passt of stufen) {
    for (const d of [...da]) {
      const i = offen.findIndex((w) => passt(w, d));
      if (i < 0) continue;
      offen.splice(i, 1);
      da.splice(da.indexOf(d), 1);
    }
  }
  return offen;
}

/** Die Woche, deren Reiz diese Zeile ist; null ohne Reiz. Ein Wettkampf ersetzt einen Reiz. */
const reizWoche = (z: ProtokollInhalt | null): string | null => (z && (z.sessionTyp === "wettkampf" || istWochenReiz(z)) ? wochenMontag(z.date) : null);

/**
 * Welche dieser Aenderungen einen Reiz gekostet haben, mit dem Text fuers Protokoll. `ab`: vorher ist
 * Vergangenheit. `bis`: der Neuaufbau schreibt auch die Vorschau der naechsten Woche neu, und die war
 * nie eine Zusage. Ein Platzhalter aus dem Standardplan zaehlt nie.
 */
export function verfallTexte(unterschied: readonly Unterschied[], k: { ab: string; bis?: string }): Map<Unterschied, string> {
  const wochen = new Map<string, { weg: Unterschied[]; dazu: Unterschied[] }>();
  const woche = (montag: string) => {
    const w = wochen.get(montag) ?? { weg: [], dazu: [] };
    wochen.set(montag, w);
    return w;
  };
  for (const u of unterschied) {
    const von = reizWoche(u.vorher);
    const nach = reizWoche(u.nachher);
    if (von === nach) continue;
    if (von && u.vorher!.sessionTyp !== "wettkampf" && u.vorher!.herkunft !== "standard" && u.vorher!.date >= k.ab && (k.bis == null || u.vorher!.date <= k.bis)) woche(von).weg.push(u);
    if (nach) woche(nach).dazu.push(u);
  }
  const out = new Map<Unterschied, string>();
  for (const { weg, dazu } of wochen.values()) {
    // Was neu dazukommt, ist einer der Weggefallenen an einem anderen Tag. Was uebrig bleibt, ist verfallen.
    const verfallen = new Set(ohnePartner(weg.map((u) => u.vorher!), dazu.map((u) => u.nachher!)));
    for (const u of weg.filter((x) => verfallen.has(x.vorher!))) {
      const { date, title } = u.vorher!;
      const verkleinert = u.nachher?.date === date && planDosis(u.nachher)?.dosis === "darunter";
      out.set(
        u,
        verkleinert
          ? `${KOPF} ${name(title)} vom ${tag(date)} hat nach der Änderung zu wenig harte Minuten, um als Reiz der Woche zu zählen.`
          : `${KOPF} ${name(title)} vom ${tag(date)} steht in derselben Woche an keinem anderen Tag.`,
      );
    }
  }
  return out;
}

/** Der Text, wenn der Code selbst keinen anderen Tag fand (lib/reizVerlegen.ts) und die Einheit locker wird. */
export function verfallOhnePlatz(datum: string, titel: string, warum: "abstand" | "regel"): string {
  const grund = warum === "abstand" ? "hatte zu wenig Abstand zu einem anderen harten Tag" : "passte nicht zu einer festen Regel";
  return `${KOPF} ${name(titel)} vom ${tag(datum)} ${grund}, und in derselben Woche war kein anderer Tag frei.`;
}

/** Der Satz zum Verfall aus der Spalte `konflikt`; null, wenn dort nur anderes steht. */
export const verfallAus = (konflikt: string | null | undefined): string | null => konflikt?.split(KONFLIKT_TRENNER).find((t) => t.startsWith(KOPF)) ?? null;
