// Die Arbeitszeit je Reizart steigt ueber den Block, bevor die Intensitaet steigt (Fynns Delta vom
// 14.11.2026, "Progression innerhalb der Reizart"; die Nummer kommt mit dem Register).
//
// Anlass aus seiner Gegenprobe eines Rad-Kontos: die Formate rotierten richtig (Sub-Schwelle 2×15,
// Mikrointervalle, Bossi, 40/20), aber die Dosis begann mit jedem neuen Format wieder bei der
// Mindestdosis. Das Delta: Schwelle und Sweet Spot 30 → 40 → 50 → 60 Min, VO2max 15 → 20 → 25 Min;
// ein neues Format startet mit der zuletzt erreichten Arbeitszeit der Reizart, nach einer
// Entlastungswoche oder einem Test eine Stufe zurueck.
//
// Ohne Rueckfrage entschieden: Die Stufen stammen aus einem Rad-Profil (60 Min an der Schwelle in
// einer Einheit ist fuer die meisten Laeufer kein Richtwert). Sie gehen als Auftrag nur an Rad und
// MTB. Fuer alle mit Ausdauerkern gilt der Kern der Regel: die erreichte Arbeitszeit nicht
// zuruecksetzen — die Pruefung meldet eine Woche, die darunter bleibt, als Hinweis (kein zweiter
// Versuch: ein Ruecknahme kann begruendet sein, der Coach sagt dann warum).
//
// Reine Rechnung.

import { planDosis, type ReizArt } from "./reiz";
import { istLeistungstest } from "./testOhneZiel";
import { wochenMontag } from "./time";

/** Die Stufen des Deltas in Minuten Arbeitszeit im Zielband (Richtwerte, Rad und MTB). */
export const ARBEITSZEIT_STUFEN: Record<ReizArt, readonly number[]> = {
  schwelle: [30, 40, 50, 60],
  vo2max: [15, 20, 25],
};
/** Eine Stufe: der Abstand zwischen zwei Stufen. Gilt auch fuer "eine Stufe zurueck" ohne Stufenliste. */
export const STUFE_MIN: Record<ReizArt, number> = { schwelle: 10, vo2max: 5 };
/** Die Sportarten, fuer die die Stufen als Auftrag gelten. */
export const STUFEN_SPORTARTEN: ReadonlySet<string> = new Set(["radsport", "mtb"]);
/** Unter der erreichten Arbeitszeit, aber nicht mehr als das: Rundung, kein Ruecksetzen. */
export const TOLERANZ_MIN = 2;

const NAME: Record<ReizArt, string> = { schwelle: "Schwelle", vo2max: "VO2max" };
const kurz = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

export type ArbeitszeitZeile = {
  date: string;
  title?: string | null;
  detail?: string | null;
  sessionTyp?: string | null;
  arbeitMin?: number | null;
  outcome?: string | null;
};

/** Was zuletzt erreicht wurde, je Reizart: die laengste Arbeitszeit der juengsten Woche mit ihr. */
export type ArbeitszeitStand = Partial<
  Record<ReizArt, { woche: string; arbeitMin: number; nachEntlastung: boolean }>
>;

/** Die Woche erreicht in dieser Reizart — die laengste Zeile mit Dosis, sonst null. */
function wochenMax(zeilen: readonly ArbeitszeitZeile[], art: ReizArt): number | null {
  let max: number | null = null;
  for (const z of zeilen) {
    if (z.outcome === "ausgefallen") continue;
    const d = planDosis(z);
    if (!d || d.art !== art || d.arbeitMin == null || d.dosis !== "erreicht") continue;
    max = max == null ? d.arbeitMin : Math.max(max, d.arbeitMin);
  }
  return max;
}

const istTest = (z: ArbeitszeitZeile) => istLeistungstest({ title: z.title ?? "", sessionTyp: z.sessionTyp ?? null }) && z.outcome !== "ausgefallen";

/**
 * Der Stand aus den vergangenen Planzeilen (vor `heute`): je Reizart die juengste Kalenderwoche,
 * in der sie mit Dosis stand, und ob danach eine Entlastungswoche oder ein Test lag — dann darf
 * die naechste Woche eine Stufe tiefer beginnen. `ausnahmeAm(montag)`: hebt eine Ausnahme die
 * Qualitaet dieser Woche auf (Entlastung, Taper, Krankheit …)? `ausfallAm(montag)`: war er in dieser
 * Woche krank oder lag sie weit unter dem Ueblichen (lib/wochenumfang.ts)? Auch danach geht es eine Stufe
 * zurueck; was er in ihr trotzdem gemacht hat, zaehlt.
 */
export function arbeitszeitStand(
  vergangen: readonly ArbeitszeitZeile[],
  heute: string,
  ausnahmeAm: (montag: string) => boolean,
  ausfallAm: (montag: string) => boolean = () => false,
): ArbeitszeitStand {
  const vorher = vergangen.filter((z) => z.date < heute);
  const wochen = [...new Set(vorher.map((z) => wochenMontag(z.date)))].sort();
  const stand: ArbeitszeitStand = {};
  for (const art of ["schwelle", "vo2max"] as const) {
    for (let i = wochen.length - 1; i >= 0; i--) {
      const montag = wochen[i];
      if (ausnahmeAm(montag)) continue;
      const dieWoche = vorher.filter((z) => wochenMontag(z.date) === montag);
      const max = wochenMax(dieWoche, art);
      if (max == null) continue;
      // Lag danach (bis heute) eine Entlastungswoche oder ein Test? Ein Test zaehlt ab dem Tag nach
      // der letzten Einheit dieser Art — auch am Sonntag derselben Woche: die naechste Woche
      // beginnt dann mit den neuen Zonen.
      const letzte = dieWoche
        .filter((z) => z.outcome !== "ausgefallen" && planDosis(z)?.art === art && planDosis(z)?.dosis === "erreicht")
        .map((z) => z.date)
        .sort()
        .at(-1)!;
      const spaeter = wochen.slice(i + 1);
      const nachEntlastung =
        spaeter.some((m) => ausnahmeAm(m) || ausfallAm(m)) ||
        vorher.some((z) => z.date > letzte && istTest(z)) ||
        ausnahmeAm(wochenMontag(heute));
      stand[art] = { woche: montag, arbeitMin: max, nachEntlastung };
      break;
    }
  }
  return stand;
}

/** Eine Stufe tiefer: die naechste Stufe unter `min`, ohne Stufenliste eine Stufenbreite. */
export function eineStufeZurueck(art: ReizArt, min: number, mitStufen: boolean): number {
  if (mitStufen) {
    const tiefer = [...ARBEITSZEIT_STUFEN[art]].reverse().find((s) => s < min);
    return tiefer ?? Math.min(min, ARBEITSZEIT_STUFEN[art][0]);
  }
  return Math.max(0, min - STUFE_MIN[art]);
}

/** Die naechste Stufe nach `min` (Rad/MTB): die erste ueber dem Erreichten, oben bleibt es die oberste. */
export function naechsteStufe(art: ReizArt, min: number): number {
  const stufen = ARBEITSZEIT_STUFEN[art];
  return stufen.find((s) => s > min) ?? stufen[stufen.length - 1];
}

export type ArbeitszeitBefund = { woche: string; art: ReizArt; text: string; athletenText: string };

/**
 * Eine kommende Woche plant eine Reizart kuerzer als zuletzt erreicht — ausser nach einer
 * Entlastungswoche oder einem Test (dann eine Stufe tiefer) und in Wochen mit Ausnahme. Die
 * Wochen werden der Reihe nach gelesen: was eine geplante Woche erreicht, ist der Massstab der
 * naechsten. Steht die Reizart in einer Woche gar nicht, sagt das diese Pruefung nicht (das ist
 * die Zahl der Reize, lib/wochenvertrag.ts).
 */
export function arbeitszeitBefunde(
  plan: readonly ArbeitszeitZeile[],
  stand: ArbeitszeitStand,
  opts: { ab: string; mitStufen: boolean; ausnahmeAm: (montag: string) => boolean },
): ArbeitszeitBefund[] {
  const out: ArbeitszeitBefund[] = [];
  const kommend = plan.filter((z) => z.date >= opts.ab);
  const wochen = [...new Set(kommend.map((z) => wochenMontag(z.date)))].sort();
  for (const art of ["schwelle", "vo2max"] as const) {
    const s = stand[art];
    if (!s) continue;
    let erreicht = s.arbeitMin;
    let erreichtWoche = s.woche;
    let nachEntlastung = s.nachEntlastung;
    for (const montag of wochen) {
      const zeilen = kommend.filter((z) => wochenMontag(z.date) === montag);
      if (opts.ausnahmeAm(montag) || zeilen.some(istTest)) {
        nachEntlastung = true;
        continue;
      }
      const max = wochenMax(zeilen, art);
      if (max == null) continue;
      // Die laufende Woche hat ihr Erreichtes schon (eine zweite, kuerzere Einheit derselben Art
      // setzt nichts zurueck): sie zaehlt mit ihrem Maximum weiter.
      if (montag === erreichtWoche) {
        erreicht = Math.max(erreicht, max);
        continue;
      }
      const untergrenze = nachEntlastung ? eineStufeZurueck(art, erreicht, opts.mitStufen) : erreicht;
      if (max < untergrenze - TOLERANZ_MIN) {
        out.push({
          woche: montag,
          art,
          text:
            `Woche ab ${kurz(montag)}: ${NAME[art]} mit hoechstens ${max} Min Arbeitszeit — zuletzt waren es ${erreicht} Min (Woche ab ${kurz(erreichtWoche)}). ` +
            `Ein neues Format beginnt mit der erreichten Arbeitszeit, nicht bei der Mindestdosis; eine Stufe zurueck nur nach einer Entlastungswoche, einem Test oder einer ausgefallenen Woche. ` +
            `Ist die Ruecknahme gewollt (Muedigkeit, Wiedereinstieg), sag ihm warum.`,
          athletenText:
            `In der Woche ab ${kurz(montag)} ist die ${art === "schwelle" ? "Schwellenarbeit" : "VO2max-Arbeit"} kürzer geplant als zuletzt (${max} statt ${erreicht} Minuten). ` +
            `Ist das nicht gewollt, sag es dem Coach im Chat.`,
        });
      }
      erreicht = nachEntlastung ? max : Math.max(erreicht, max);
      erreichtWoche = montag;
      nachEntlastung = false;
    }
  }
  return out;
}

/** Der Auftrag am Kontextende des Neuaufbaus — leer ohne Stand. */
export function arbeitszeitAuftrag(stand: ArbeitszeitStand, mitStufen: boolean): string {
  const teile: string[] = [];
  for (const art of ["schwelle", "vo2max"] as const) {
    const s = stand[art];
    if (!s) continue;
    const ziel = s.nachEntlastung
      ? eineStufeZurueck(art, s.arbeitMin, mitStufen)
      : mitStufen
        ? naechsteStufe(art, s.arbeitMin)
        : s.arbeitMin;
    teile.push(
      `${NAME[art]} zuletzt ${s.arbeitMin} Min (Woche ab ${kurz(s.woche)})` +
        (s.nachEntlastung
          ? `, danach Entlastung, Test, Krankheit oder Ausfall: eine Stufe zurueck, also ${ziel} Min`
          : mitStufen
            ? `, als naechste Stufe ${ziel} Min`
            : `, also mindestens ${ziel} Min`),
    );
  }
  if (teile.length === 0) return "";
  return (
    `\n\nARBEITSZEIT JE REIZART (gerechnet aus den letzten Planwochen): ${teile.join("; ")}. ` +
    `Die Arbeitszeit im Zielband steigt ueber den Block, bevor die Intensitaet steigt; ein neues Format beginnt mit der erreichten Arbeitszeit, nicht bei der Mindestdosis. ` +
    (mitStufen ? `Stufen: Schwelle/Sweet Spot ${ARBEITSZEIT_STUFEN.schwelle.join(" → ")} Min, VO2max ${ARBEITSZEIT_STUFEN.vo2max.join(" → ")} Min — erst oben steigt die Intensitaet. ` : "") +
    `Eine Woche darunter ist ein Hinweis auf /plan; ist sie gewollt, sag ihm warum.`
  );
}
