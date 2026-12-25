// Qualitaet wird verschoben, nicht gestrichen (Validator 30; Mindestreiz geht vor Lastbegrenzung, R-120).
//
// ── DER ANLASS (Auftrag «Stabilisierung nach Audit», 22.12.2026) ────────────
// Lagen zwei harte Einheiten zu nah beieinander oder verbot eine feste Regel die eine an ihrem Tag,
// machte der Code sie sofort locker. Die Woche hatte danach einen Reiz weniger, obwohl zwei Tage
// spaeter Platz gewesen waere. Jetzt sucht er zuerst einen anderen Tag DERSELBEN Kalenderwoche; erst
// wenn es keinen gibt, wird sie locker und der Reiz verfaellt (lib/reizVerfall.ts). In die naechste
// Woche geht nie etwas: ein Reiz wird nicht nachgeholt (R-102).
//
// ── WIE ─────────────────────────────────────────────────────────────────────
// Zwei Tage tauschen, wie es auch der Athlet taete (lib/planTausch.ts): es faellt keine Einheit weg.
// Angenommen wird ein Tausch nur, wenn der Anlass damit behoben ist und auf dem GANZEN Plan nichts
// Neues bricht (lib/planSanity.ts pruefePlan): kein Abstand, keine feste Regel, keine Abmachung,
// keine Grenze. Nichts Vereinbartes bewegt sich, kein Termin, und die lange Einheit der Woche bleibt,
// wo sie ist. Weg darf eine harte Einheit auch von heute, das Ziel liegt immer nach heute. Rein, ohne
// Datenbank.

import { einheitPasst, regelVerstoesse } from "./festeRegelnPruefung";
import { abstandsVerstoesse, reizPlaetze } from "./harteTage";
import { QUALITAET_SESSION_TYPEN } from "./intensitaet";
import { neueVerstoesse, OHNE_HISTORIE, type PlanOperation, type PlanZeile } from "./planAenderung";
import { abstandKontextAus, abstandZeilen, pruefePlan, regelLageAus, reizGesperrtAm, type Befund, type PruefKontext } from "./planSanity";
import { steht, tauschZiele } from "./planTausch";
import { planDosis } from "./reiz";
import { shiftIsoDate, weekdayShortZurich, wochenMontag } from "./time";

/** `fest`: diese Zeile darf der Aufrufer nicht aendern (vereinbart, Verabredung, schon gemacht). */
export type VerlegbareZeile = PlanZeile & { fest?: boolean; herkunft?: string | null };
export type TauschOp = PlanOperation & { action: "swap"; date: string; toDate: string; vereinbart: false };
export type Verlegung<T> = {
  /** Alle Zeilen danach. */
  zeilen: T[];
  /** Die harte Einheit, wie sie vorher dastand. */
  zeile: T;
  /** Derselbe Tausch als Operation: so schreibt ihn der Planlauf (lib/planTauschAblauf.ts). */
  op: TauschOp;
  auf: string;
  vorher: string;
};

const slotVon = (z: { slot?: string | null }) => z.slot ?? "ganztags";
const dauer = (z: { durationMin?: number | null }) => z.durationMin ?? 0;
const istReiz = (z: VerlegbareZeile) => QUALITAET_SESSION_TYPEN.has(z.sessionTyp ?? "") && planDosis(z)?.dosis !== "darunter";
/** Ein Fahrtag haengt an Strecke und Oeffnungszeiten: den legt nur er. */
const beweglich = (z: VerlegbareZeile) =>
  z.pinned !== true && z.fest !== true && z.outcome == null && z.herkunft !== "standard" && z.sessionTyp !== "fix" && z.sessionTyp !== "wettkampf" && !einheitPasst(z, "mx");
/** Sagt ihr Name, dass sie die lange Einheit ist? Die Dauer allein nicht: 90 Minuten sind auf dem Rad gewoehnlich. */
const heisstLang = (z: VerlegbareZeile) => einheitPasst({ ...z, durationMin: null }, "lang");

/** Was in dieser Woche an lockeren und harten Einheiten steht, samt den vergangenen Tagen: ist die lange schon gelaufen, sind die uebrigen frei. */
function ausdauerDerWoche(zeilen: readonly VerlegbareZeile[], montag: string, ctx: PruefKontext) {
  const sonntag = shiftIsoDate(montag, 6);
  return abstandZeilen(zeilen, ctx).filter((z) => z.date >= montag && z.date <= sonntag && z.outcome !== "ausgefallen" && ["z1z2", "hit", "schwelle"].includes(z.sessionTyp ?? ""));
}

/** Steht diese harte Einheit an ihrem Tag richtig: Abstand gehalten, der Tag nicht gesperrt, keine feste Regel dagegen? Ein Fahrtag steht immer, wo er ihn hingelegt hat. */
export function stehtRichtig(zeilen: readonly VerlegbareZeile[], z: { date: string; title: string }, ctx: PruefKontext): boolean {
  if (einheitPasst(z, "mx")) return true;
  const k = abstandKontextAus(ctx);
  if (!k || reizGesperrtAm(ctx)(z.date)) return false;
  const alle = abstandZeilen(zeilen, ctx);
  return (
    !abstandsVerstoesse(alle, k).some((v) => v.vor === z.date || v.nach === z.date) &&
    !regelVerstoesse(alle, ctx.skelett?.festeRegeln, regelLageAus(ctx, k.heute)).some((v) => v.datum === z.date && v.titel === z.title)
  );
}

/** Die Tage nach heute, die in der Woche ab `montag` noch eine harte Einheit aufnehmen: mit Abstand, ohne etwas Festes und nicht am Tag der langen Einheit. */
export function freieReizTage<T extends VerlegbareZeile>(zeilen: readonly T[], montag: string, ctx: PruefKontext): string[] {
  const k = abstandKontextAus(ctx);
  if (!k) return [];
  const am = (d: string) => zeilen.filter((z) => z.date === d);
  const lockere = ausdauerDerWoche(zeilen, montag, ctx).filter((z) => z.sessionTyp === "z1z2").map(dauer);
  const laengste = Math.max(0, ...lockere);
  const istDieLange = (z: T) => heisstLang(z) || (z.sessionTyp === "z1z2" && lockere.length > 1 && dauer(z) === laengste && lockere.filter((d) => d === laengste).length === 1);
  return reizPlaetze(abstandZeilen(zeilen, ctx), k, montag, shiftIsoDate(montag, 6), reizGesperrtAm(ctx)).filter(
    (d) => d > k.heute && am(d).length > 0 && am(d).every(beweglich) && !am(d).some(istDieLange),
  );
}

/**
 * Legt die harte Einheit vom `datum` auf einen anderen Tag derselben Woche, oder null, wenn es keinen
 * gibt. `behoben` sagt, ob der Anlass damit weg ist (der zu kleine Abstand, die verletzte Regel).
 */
export function verlegeReiz<T extends VerlegbareZeile>(zeilen: readonly T[], datum: string, ctx: PruefKontext, behoben: (neu: readonly T[]) => boolean): Verlegung<T> | null {
  const k = abstandKontextAus(ctx);
  if (!k || datum < k.heute) return null;
  const am = (d: string) => zeilen.filter((z) => z.date === d);
  const reize = am(datum).filter(istReiz);
  // Zwei harte Einheiten an einem Tag sind ein Sonderfall, den niemand so geplant haben will.
  if (reize.length !== 1 || !beweglich(reize[0])) return null;
  const [reiz] = reize;

  const montag = wochenMontag(datum);
  // Eine harte Einheit, die zugleich die lange der Woche ist, bleibt an ihrem Tag.
  if (heisstLang(reiz) || (einheitPasst(reiz, "lang") && ausdauerDerWoche(zeilen, montag, ctx).every((z) => dauer(z) <= dauer(reiz)))) return null;

  const ruht = (d: string) => !am(d).some(steht);
  const entfernt = (d: string) => Math.abs(Date.parse(d) - Date.parse(datum));
  const tage = freieReizTage(zeilen.filter((z) => z !== reiz), montag, ctx)
    .filter((d) => d !== datum)
    // Zuerst ein Tag, an dem ohnehin Training steht: warum ein Tag frei ist, weiss oft nur er. Dann der
    // naechste, bei gleichem Weg der spaetere.
    .sort((a, b) => Number(ruht(a)) - Number(ruht(b)) || entfernt(a) - entfernt(b) || b.localeCompare(a));

  const regeln = ctx.skelett?.festeRegeln;
  const brueche = (zs: readonly T[]) => new Set(regelVerstoesse(abstandZeilen(zs, ctx), regeln, regelLageAus(ctx, k.heute)).map((v) => `${v.regel.id}|${v.datum}|${v.titel}`));
  const pruefbar = (zs: readonly T[]): PlanZeile[] => zs.map((z) => (z.fest === true ? { ...z, pinned: true } : z));
  let bisher: { befunde: Befund[]; brueche: Set<string> } | null = null;

  for (const auf of tage) {
    const op: TauschOp = { action: "swap", date: datum, toDate: auf, vereinbart: false };
    const dort = am(auf).filter(steht);
    const gegen = dort.find((z) => z.sessionTyp === "z1z2") ?? dort[0];
    const versuche: TauschOp[] = [
      // Beide Tage ganz. Steht am eigenen Tag daneben etwas fest, wechselt nur die Einheit.
      ...(am(datum).every(beweglich) ? [op] : []),
      ...(gegen && (am(datum).length > 1 || am(auf).length > 1) ? [{ ...op, slot: slotVon(reiz), toSlot: slotVon(gegen) }] : []),
    ];
    for (const versuch of versuche) {
      const t = tauschZiele(zeilen, versuch);
      if ("fehlt" in t || !t.ziele.some((x) => x.zeile === reiz && x.date === auf)) continue;
      const neu = zeilen.map((z) => {
        const x = t.ziele.find((y) => y.zeile === z);
        if (!x) return z;
        return { ...z, date: x.date, slot: x.slot, ...("startTime" in x ? { startTime: x.startTime } : {}), ...("day" in z ? { day: weekdayShortZurich(x.date) } : {}) };
      });
      if (!behoben(neu)) continue;
      bisher ??= { befunde: pruefePlan(pruefbar(zeilen), OHNE_HISTORIE, ctx), brueche: brueche(zeilen) };
      const alt = bisher;
      if ([...brueche(neu)].some((b) => !alt.brueche.has(b))) continue;
      const nachher = pruefePlan(pruefbar(neu), OHNE_HISTORIE, ctx);
      if (neueVerstoesse({ vorher: alt.befunde, nachher, zeilenVorher: zeilen, zeilenNachher: neu, beruehrt: new Set([datum, auf]), heute: k.heute }).length > 0) continue;
      return { zeilen: neu, zeile: reiz, op: versuch, auf, vorher: reiz.title };
    }
  }
  return null;
}
