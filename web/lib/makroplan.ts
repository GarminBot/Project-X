// Der abgemachte Makroplan, Woche fuer Woche: Stunden, Fahrtage, Schwerpunkt.
//
// ── WARUM ES DAS GIBT (22.12.2026) ─────────────────────────────────────────
//
// Ein Athlet und der Coach einigten sich im Chat auf die naechsten Wochen ("KW 53: 8 h, zwei
// Fahrtage; KW 1: Entlastung, 5 h"). Der Plan stand danach nur in dieser einen Nachricht. Das
// Modell sieht vom Chat vier Tage, und daneben standen im Gedaechtnis und in den Anweisungen
// noch Vorgaben von vor zwei Monaten. Die Neuplanung hielt sich an die alten.
//
// Jetzt sind die Wochen Struktur im Wochenskelett (JSONB, `makroplan`). Eine neue Abmachung
// ueber eine Woche ERSETZT die alte derselben Woche, der Rest bleibt stehen.
//
// Die Stunden sind das Ziel der Woche, nicht ihre Grenze: die Rampe aus dem, was der Athlet
// wirklich trainiert (lib/wochenumfang.ts), gilt weiter und geht vor.
//
// Rein, ohne Datenbank und ohne Importe ausser der Zeit: lib/skeleton.ts laedt diese Datei.

import type { SkelettMakroWoche, TrainingSkeleton } from "@/db/schema";
import { shiftIsoDate, wochenMontag } from "./time";

/** Ein Jahr im Voraus genuegt, und ein Tippfehler im Datum fuellt das JSON nicht. */
export const MAKRO_WOCHEN_MAX = 52;
/** Um so viel darf eine Woche von den abgemachten Stunden abweichen, bevor es ein Befund ist. Startwert. */
export const MAKRO_TOLERANZ = 0.2;

type Makroplan = NonNullable<TrainingSkeleton["makroplan"]>;

const istTag = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);

function wocheAus(roh: unknown): SkelettMakroWoche | null {
  if (!roh || typeof roh !== "object") return null;
  const o = roh as Record<string, unknown>;
  const tag = o.montag ?? o.woche;
  if (!istTag(tag)) return null;
  // Irgendein Tag der Woche genuegt: "ab Donnerstag" meint dieselbe Woche.
  const w: SkelettMakroWoche = { montag: wochenMontag(tag) };
  const stunden = Number(o.stunden);
  if (o.stunden != null && Number.isFinite(stunden) && stunden >= 0 && stunden <= 40) w.stunden = Math.round(stunden * 10) / 10;
  const fahrtage = Number(o.fahrtage);
  if (o.fahrtage != null && Number.isInteger(fahrtage) && fahrtage >= 0 && fahrtage <= 7) w.fahrtage = fahrtage;
  const schwerpunkt = text(o.schwerpunkt, 80);
  if (schwerpunkt) w.schwerpunkt = schwerpunkt;
  const notiz = text(o.notiz, 200);
  if (notiz) w.notiz = notiz;
  // Eine Woche ohne jede Aussage ist keine Abmachung.
  return Object.keys(w).length > 1 ? w : null;
}

export function normalisiereMakroplan(roh: unknown): Makroplan | null {
  if (!roh || typeof roh !== "object") return null;
  const o = roh as Record<string, unknown>;
  const je = new Map<string, SkelettMakroWoche>();
  for (const r of Array.isArray(o.wochen) ? o.wochen : []) {
    const w = wocheAus(r);
    if (w) je.set(w.montag, w);
  }
  if (je.size === 0) return null;
  const wochen = [...je.values()].sort((a, b) => a.montag.localeCompare(b.montag)).slice(-MAKRO_WOCHEN_MAX);
  return { am: istTag(o.am) ? o.am : wochen[0].montag, wochen };
}

/**
 * Neue Wochen in den Bestand: jede genannte Woche ersetzt die alte ganz, die uebrigen bleiben.
 * Vergangene Wochen fallen dabei weg (vier bleiben als Verlauf), sonst waechst die Liste ewig.
 */
export function mergeMakroplan(alt: Makroplan | null | undefined, neu: unknown[], entfernen: readonly string[], heute: string): Makroplan | null {
  const weg = new Set(entfernen.filter(istTag).map((t) => wochenMontag(t)));
  const abWann = shiftIsoDate(wochenMontag(heute), -28);
  const wochen = [...(alt?.wochen ?? []).filter((w) => !weg.has(w.montag) && w.montag >= abWann), ...neu];
  return normalisiereMakroplan({ am: heute, wochen });
}

/** Die abgemachte Woche, in der dieser Tag liegt — oder null. */
export const makroWocheAm = (plan: Makroplan | null | undefined, datum: string): SkelettMakroWoche | null =>
  plan?.wochen.find((w) => w.montag === wochenMontag(datum)) ?? null;

/** Der Inhalt einer Woche in Worten: "8 h, 2 Fahrtage, Grundlage". Auch der Athlet liest ihn (/plan). */
export function makroInhalt(w: SkelettMakroWoche): string {
  return [
    w.stunden != null ? `${w.stunden} h` : null,
    w.fahrtage != null ? (w.fahrtage === 0 ? "kein Fahrtag" : `${w.fahrtage} ${w.fahrtage === 1 ? "Fahrtag" : "Fahrtage"}`) : null,
    w.schwerpunkt ?? null,
    w.notiz ?? null,
  ]
    .filter(Boolean)
    .join(", ");
}

/** Eine Woche mit Datum: "Woche ab 2026-12-28: 8 h, 2 Fahrtage, Grundlage". */
export const makroWocheText = (w: SkelettMakroWoche): string => `Woche ab ${w.montag}: ${makroInhalt(w)}`;

/** Der Block fuer den Kontext des Coachs: ab der laufenden Woche. */
export function makroplanBlock(plan: Makroplan | null | undefined, heute?: string): string {
  const wochen = (plan?.wochen ?? []).filter((w) => !heute || w.montag >= wochenMontag(heute));
  if (!plan || wochen.length === 0) return "";
  return (
    `Makroplan (abgemacht am ${plan.am}, gilt vor jeder aelteren Vorgabe zu Wochenstunden oder Fahrtagen in Gedaechtnis und Anweisungen):\n` +
    wochen.map((w) => `- ${makroWocheText(w)}`).join("\n")
  );
}

/** Der Auftrag an den Neuaufbau: die Wochen dieses Plans. */
export function makroplanAuftrag(plan: Makroplan | null | undefined, von: string, bis: string): string {
  const wochen = (plan?.wochen ?? []).filter((w) => w.montag <= bis && shiftIsoDate(w.montag, 6) >= von);
  if (!plan || wochen.length === 0) return "";
  return (
    `\n\n## Makroplan (mit dem Athleten abgemacht am ${plan.am})\n` +
    wochen.map((w) => `- ${makroWocheText(w)}`).join("\n") +
    `\nHalte dich an Stunden, Zahl der Fahrtage und Schwerpunkt je Woche. Er gilt vor jeder aelteren Vorgabe dazu in Gedaechtnis, Anweisungen und Wortlaut. ` +
    `Erlaubt der Wochenumfang oben weniger Minuten, gilt der Wochenumfang.`
  );
}

export type MakroBefund = { montag: string; art: "fahrtage" | "stunden"; text: string; athletenText: string };

/**
 * Weicht eine AUSGEPLANTE Woche vom Makroplan ab? Mehr oder weniger Fahrtage als abgemacht, oder
 * die Stunden um mehr als ein Fuenftel. Zu wenige Stunden zaehlen nicht, wenn die Rampe
 * (`grenzeMin`) sie verlangt, und in einer Krankheitswoche (`krank`) ist weniger immer richtig.
 * Der Aufrufer rechnet Fahrtage und Minuten.
 */
export function makroBefunde(
  plan: Makroplan | null | undefined,
  wochen: readonly { montag: string; vollstaendig: boolean; fahrtage: number; minuten: number | null; grenzeMin?: number | null; krank?: boolean }[],
): MakroBefund[] {
  const out: MakroBefund[] = [];
  for (const w of wochen) {
    const soll = makroWocheAm(plan, w.montag);
    if (!soll || !w.vollstaendig) continue;
    if (soll.fahrtage != null && w.fahrtage !== soll.fahrtage && !(w.krank && w.fahrtage < soll.fahrtage)) {
      out.push({
        montag: w.montag,
        art: "fahrtage",
        text: `Woche ab ${w.montag}: ${w.fahrtage} Fahrtage geplant, abgemacht sind ${soll.fahrtage} (Makroplan). Plane genau die abgemachte Zahl; erfinde keinen Fahrtag, den er nicht genannt hat.`,
        athletenText: `In der Woche ab ${w.montag.slice(8, 10)}.${w.montag.slice(5, 7)}. ${w.fahrtage === 1 ? "steht 1 Fahrtag" : `stehen ${w.fahrtage} Fahrtage`} im Plan, abgemacht ${soll.fahrtage === 1 ? "ist 1" : `sind ${soll.fahrtage}`}.`,
      });
    }
    if (soll.stunden != null && w.minuten != null) {
      const ziel = soll.stunden * 60;
      const zuViel = w.minuten > ziel * (1 + MAKRO_TOLERANZ) && w.minuten - ziel > 30;
      const erlaubt = w.grenzeMin != null ? Math.min(ziel, w.grenzeMin) : ziel;
      const zuWenig = !w.krank && w.minuten < erlaubt * (1 - MAKRO_TOLERANZ) && erlaubt - w.minuten > 30;
      if (zuViel || zuWenig) {
        const ist = Math.round((w.minuten / 60) * 10) / 10;
        out.push({
          montag: w.montag,
          art: "stunden",
          text: `Woche ab ${w.montag}: ${ist} h geplant, abgemacht sind ${soll.stunden} h (Makroplan). ${zuViel ? "Kuerze lockere Einheiten." : "Fuell mit lockerer Grundlage auf."}`,
          athletenText: `Die Woche ab ${w.montag.slice(8, 10)}.${w.montag.slice(5, 7)}. hat ${ist} Stunden statt der abgemachten ${soll.stunden}.`,
        });
      }
    }
  }
  return out;
}
