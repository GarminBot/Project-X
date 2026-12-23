// Eine offene Krankheit und der Wiedereinstieg danach gelten im Plan, egal was das Modell schreibt.
//
// ── DER ANLASS (22.12.2026) ────────────────────────────────────────────────
//
// Husten offen seit dem 19.12., im Kontext stand "Trainingsstopp, bis 48 h symptomfrei". Der
// Neuaufbau (Probe mit echten Daten) plante trotzdem 65 Minuten mit Antritten auf den naechsten
// Tag und Schwelle auf den uebernaechsten. Ein Satz im Kontext ist eine Bitte. Gemeldete
// Beschwerden setzt der Code seit dem 15.11.2026 selbst durch (lib/beschwerden.ts), eine
// Krankheit jetzt auch.
//
// ── WAS GILT (docs 11.2, 11.3 und R-122; Auftrag «Stabilisierung», 22.12.2026) ─────────────
//
// Bis zur Freigabe: unterhalb des Halses kein Training, oberhalb nichts ueber locker. Danach der
// Wiedereinstieg, so lang wie die Krankheit: im ersten Drittel kurz und locker, dann locker im
// normalen Umfang. Intensitaet, Tests, Sprints, Antritte, Spruenge und schwere Kraft erst nach
// Ablauf — oder, wenn eine Abklaerung noetig ist, erst mit ihr. Die Tage rechnet lib/krankheit.ts;
// ohne Freigabe als kaeme sie so frueh wie moeglich. Kommt sie spaeter, zieht der naechste Lauf nach
// (lib/krankheitAblauf.ts).
//
// Feste Termine und Wettkaempfe fasst das nicht an: die sagt der Athlet ab. Rein.

import { bausteineIn, ohneBausteine, type Baustein } from "./bausteinSperre";
import { istTestZeile } from "./beschwerden";
import { leichteKraftStatt, lockerStattHart } from "./ersatzEinheit";
import { sessionTypAusText } from "./gating";
import { QUALITAET_SESSION_TYPEN } from "./intensitaet";
import type { KrankheitsLage } from "./krankheit";
import type { NormalisierbarerTag } from "./planNormalize";
import { STARTWERTE } from "./startwerte";
import { shiftIsoDate } from "./time";

/** Oberhalb des Halses, ohne dass etwas offen bleibt (Kopfweh): so weit voraus wie die 48 h unterhalb. */
const OBERHALB_TAGE = 2;
/** «Erst nach der Abklaerung»: kein Datum, also jeder Tag, der im Plan steht. */
const OHNE_ENDE = "9999-12-31";
const GESPERRT: ReadonlySet<Baustein> = new Set<Baustein>(["sprint", "sprung", "schwereKraft"]);

export type KrankheitsFenster = {
  /** Vor diesem Tag kein Training; null = kein Stopp. */
  ruheVor: string | null;
  /** Von `kurzAb` bis vor `kurzVor` kurz und locker; null = kein kurzer Teil. */
  kurzAb: string | null;
  kurzVor: string | null;
  /** Vor diesem Tag keine Schwelle, kein HIT, kein Test, keine Sprints, keine schwere Kraft. */
  lockerVor: string;
  /** Die Sperre endet nicht mit einem Tag, sondern mit der bestaetigten Abklaerung. */
  bisAbklaerung: boolean;
};

type Lage = Pick<KrankheitsLage, "lage" | "freiAb" | "einstieg">;

export function krankheitsFenster(k: Lage, heute: string): KrankheitsFenster | null {
  const ruheVor = k.lage === "unterhalb" ? k.freiAb : null;
  if (k.einstieg) {
    const ab = k.einstieg.intensitaetAb;
    const mindestens = k.lage === "oberhalb" ? shiftIsoDate(heute, OBERHALB_TAGE) : "";
    return {
      ruheVor,
      kurzAb: k.einstieg.ab,
      kurzVor: k.einstieg.kurzVor,
      lockerVor: ab == null ? OHNE_ENDE : ab > mindestens ? ab : mindestens,
      bisAbklaerung: ab == null,
    };
  }
  if (ruheVor) return { ruheVor, kurzAb: null, kurzVor: null, lockerVor: shiftIsoDate(ruheVor, STARTWERTE.krankheit.wiedereinstiegMinTage), bisAbklaerung: false };
  if (k.lage === "oberhalb") return { ruheVor: null, kurzAb: null, kurzVor: null, lockerVor: shiftIsoDate(heute, OBERHALB_TAGE), bisAbklaerung: false };
  return null;
}

/** Gilt gerade eine Krankheit oder der Wiedereinstieg danach? Dann verlangt niemand Reize oder Kraft. */
export function krankOderEinstieg(k: Pick<KrankheitsLage, "zustand">): boolean {
  return k.zustand !== "frei";
}

/**
 * Bis wann eine Woche wegen der Krankheit eine Ausnahme ist (lib/planPruefKontext.ts ausnahmenAus):
 * der letzte Tag ohne Intensitaet; `null` = kein Ende absehbar. undefined = keine Ausnahme.
 */
export function ausnahmeBis(k: Lage, heute: string): string | null | undefined {
  const f = krankheitsFenster(k, heute);
  if (!f) return undefined;
  return f.bisAbklaerung ? null : shiftIsoDate(f.lockerVor, -1);
}

/**
 * Liegt der Tag im Trainingsstopp? Dann ist ein Ruhetag nie ein Verstoss, auch wenn an diesem
 * Wochentag keiner vereinbart ist: in der Probe vom 22.12.2026 plante das Modell richtig Ruhe,
 * und die Pruefung der Ruhetage schickte es dafuer in den Zweitversuch.
 */
export function imTrainingsstopp(k: Lage, datum: string, heute: string): boolean {
  const f = krankheitsFenster(k, heute);
  return !!f?.ruheVor && datum >= heute && datum < f.ruheVor;
}

type Zeile = { date: string; title: string; detail?: string | null; sessionTyp?: string | null; durationMin?: number | null; outcome?: string | null };
/** `heuteTrainiert`: heute ist schon eine Einheit aufgezeichnet — die heutigen Zeilen bleiben dann, wie sie sind. */
type Opts = { heute: string; heuteTrainiert?: boolean };
type Folge = "ruhe" | "kurz" | "locker" | "baustein";

/** Was mit der Zeile geschieht, oder null. */
function folge(z: Zeile, f: KrankheitsFenster, o: Opts): Folge | null {
  if (z.date < o.heute || z.outcome || (z.date === o.heute && o.heuteTrainiert)) return null;
  const typ = z.sessionTyp || sessionTypAusText(z.title, z.detail);
  if (typ === "fix" || typ === "wettkampf" || typ === "ruhe") return null;
  if (f.ruheVor && z.date < f.ruheVor) return "ruhe";
  if (z.date >= f.lockerVor) return null;
  const hart = QUALITAET_SESSION_TYPEN.has(typ) || istTestZeile(z);
  const kurz = f.kurzAb != null && z.date >= f.kurzAb && z.date < f.kurzVor!;
  if (kurz && (hart || (z.durationMin ?? 0) > STARTWERTE.krankheit.kurzMaxMin)) return "kurz";
  if (hart) return "locker";
  return [...bausteineIn(z)].some((b) => GESPERRT.has(b)) ? "baustein" : null;
}

const tag = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
const OHNE_WAS = "keine Schwelle, kein HIT, kein Test, keine Sprints oder Antritte, keine Sprünge und keine schwere Kraft";

/** Fuer den Auftrag an die Planung; "" ohne offene Krankheit und ohne Wiedereinstieg. */
export function krankheitsAuftrag(k: Lage, heute: string): string {
  const f = krankheitsFenster(k, heute);
  if (!f) return "";
  const kurz = f.kurzAb && f.kurzVor && f.kurzVor > heute;
  return (
    `\n\n## ${k.lage === "keine" ? "Wiedereinstieg nach der Krankheit" : "Krankheit offen"} — gilt für diesen Plan\n` +
    (f.ruheVor ? `- Bis und mit ${tag(shiftIsoDate(f.ruheVor, -1))}: KEIN Training, auch keine Kraft und nichts Lockeres. Plane Ruhetage.\n` : "") +
    (kurz ? `- Vom ${tag(f.kurzAb!)} bis und mit ${tag(shiftIsoDate(f.kurzVor!, -1))}: kurz und locker, höchstens ${STARTWERTE.krankheit.kurzMaxMin} Minuten je Einheit.\n` : "") +
    (f.bisAbklaerung
      ? `- ${f.ruheVor ? `Ab ${tag(f.ruheVor)} nur locker` : "Nur locker"}, im ganzen Plan ${OHNE_WAS}: das gibt erst eine Abklärung durch eine Fachperson frei, und die fehlt noch.\n`
      : `- ${f.ruheVor ? `Ab ${tag(f.ruheVor)} nur locker; bis` : "Bis"} und mit ${tag(shiftIsoDate(f.lockerVor, -1))} ${OHNE_WAS}. Nach dem kurzen Teil ist der lockere Umfang wieder normal.\n`) +
    "- Das geht vor vereinbarten Ruhetagen, Wochenzahlen und Makroplan: weniger ist in diesen Tagen richtig.\n" +
    "- Der Code setzt es durch. Feste Termine bleiben stehen."
  );
}

/** Eine Zeile gegen die offene Krankheit oder den Wiedereinstieg: der Satz dazu, oder null. */
export function krankheitsVerstoss(z: Zeile, k: Lage, o: Opts): string | null {
  const f = krankheitsFenster(k, o.heute);
  const was = f && folge(z, f, o);
  if (!f || !was) return null;
  const kopf = `${tag(z.date)} «${z.title}»: `;
  const warum = k.lage === "keine" ? "er steigt nach der Krankheit gerade wieder ein" : "er ist krank gemeldet";
  if (was === "ruhe") return `${kopf}${warum}, kein Training vor dem ${tag(f.ruheVor!)} Plane einen Ruhetag.`;
  if (was === "kurz") return `${kopf}${warum}, bis und mit ${tag(shiftIsoDate(f.kurzVor!, -1))} nur kurz und locker, höchstens ${STARTWERTE.krankheit.kurzMaxMin} Minuten.`;
  // Das Datum endet selbst mit einem Punkt.
  const bis = f.bisAbklaerung ? "bevor eine Fachperson es abgeklärt hat." : `vor dem ${tag(f.lockerVor)}`;
  return was === "locker" ? `${kopf}${warum}, keine Intensität ${bis} Plane locker.` : `${kopf}${warum}, keine Sprints oder Antritte, keine Sprünge und keine schwere Kraft ${bis}`;
}

/** Zeilen des Vorschlags gegen die offene Krankheit — fuer den Zweitversuch und den Validator (Punkt 21). */
export function krankheitsVerstoesse(zeilen: readonly Zeile[], k: Lage, o: Opts): string[] {
  return zeilen.flatMap((z) => krankheitsVerstoss(z, k, o) ?? []);
}

/** Der Text der kurzen Einheit nennt ihre Dauer: der alte nannte die laengere. */
function kurzStatt<T extends NormalisierbarerTag>(z: T): T {
  const max = STARTWERTE.krankheit.kurzMaxMin;
  if (z.sessionTyp === "kraft") return leichteKraftStatt(z, { art: "vorReiz" });
  const dauer = typeof z.durationMin === "number" && z.durationMin > 0 ? Math.min(z.durationMin, max) : max;
  return { ...lockerStattHart(z), durationMin: dauer, detail: `${dauer} Minuten locker im Grundlagenbereich, gleichmässig und ohne Tempoanteile.` };
}

/** Die Zeile, wie sie mit der Sperre dastehen soll; null = Ruhetag. */
export function krankheitsErsatz<T extends NormalisierbarerTag>(z: T, k: Lage, o: Opts): { was: Folge; neu: T | null } | null {
  const f = krankheitsFenster(k, o.heute);
  const was = f && folge(z, f, o);
  if (!was) return null;
  if (was === "ruhe") return { was, neu: null };
  if (was === "kurz") return { was, neu: kurzStatt(z) };
  if (was === "locker") return { was, neu: lockerStattHart(z) };
  return { was, neu: ohneBausteine(z, GESPERRT, (x) => (x.sessionTyp === "kraft" ? leichteKraftStatt(x, { art: "vorReiz" }) : lockerStattHart(x))) };
}

/**
 * Fuer /plan, in den Worten des Athleten: warum gebremst ist, womit es endet und wann das naechste
 * Mal geprueft wird. null = nichts gebremst.
 */
export function krankheitsHinweis(k: KrankheitsLage, heute: string): string | null {
  const f = krankheitsFenster(k, heute);
  if (!f || k.zustand === "frei") return null;
  const hart = "Harte Einheiten, Sprints und schwere Kraft";
  const danach = f.bisAbklaerung
    ? `${hart} kommen erst zurück, wenn eine Fachperson es abgeklärt hat. Sag deinem Coach, was sie gesagt hat.`
    : `${hart} kommen frühestens ab ${tag(f.lockerVor)} zurück.`;
  if (k.zustand === "wiedereinstieg") {
    return `Wiedereinstieg nach deiner Krankheit: ${f.kurzVor && f.kurzVor > heute ? `bis ${tag(shiftIsoDate(f.kurzVor, -1))} kurz und locker, danach locker` : "locker"} im normalen Umfang. ${danach}`;
  }
  const jetzt = f.ruheVor ? "Du bist krank gemeldet, im Plan steht kein Training" : "Du bist krank gemeldet, im Plan steht nur Lockeres";
  const womit = k.freigabeFrage
    ? "Warst du 48 Stunden beschwerdefrei? Sag es deinem Coach, erst dann geht es weiter."
    : "Das endet, wenn du 48 Stunden beschwerdefrei warst und es deinem Coach sagst; er fragt dich jeden Tag kurz danach.";
  return `${jetzt}. ${womit} ${danach}`;
}

const FOLGE_NAME: Record<Folge, string> = { ruhe: "Ruhetag", kurz: "kurz und locker", locker: "locker", baustein: "ohne Sprints, Sprünge und schwere Kraft" };
export const folgeText = (z: Pick<Zeile, "date" | "title">, was: Folge) => `${tag(z.date)} «${z.title}» → ${FOLGE_NAME[was]}`;

/**
 * Vor dem Schreiben: ersetzen, was der Vorschlag trotzdem bricht. Zeilen mit `id` sind schon
 * gespeichert (vereinbart); die prueft lib/krankheitAblauf.ts nach dem Schreiben. Ein Tag bekommt
 * hoechstens EINEN Ruhetag, und keinen neben einer Einheit, die stehen bleibt.
 */
export function wendeKrankheitAn<T extends NormalisierbarerTag & { detail: string; id?: string }>(
  zeilen: readonly T[],
  k: Lage,
  o: Opts,
): { zeilen: T[]; geaendert: string[] } {
  if (!krankheitsFenster(k, o.heute)) return { zeilen: [...zeilen], geaendert: [] };
  const ersatz = zeilen.map((z) => (z.id ? null : krankheitsErsatz(z, k, o)));
  const belegt = new Set(zeilen.filter((_, i) => ersatz[i]?.was !== "ruhe").map((z) => z.date));
  const geaendert: string[] = [];
  const raus: T[] = [];
  for (const [i, z] of zeilen.entries()) {
    const e = ersatz[i];
    if (!e) {
      raus.push(z);
      continue;
    }
    geaendert.push(folgeText(z, e.was));
    if (e.neu) {
      raus.push(e.neu);
    } else if (!belegt.has(z.date)) {
      belegt.add(z.date);
      raus.push({ ...z, title: "Ruhetag", detail: "Kein Training an diesem Tag.", sessionTyp: "ruhe", slot: "ganztags", durationMin: 0, arbeitMin: null, startTime: null, watchEligible: false, watchSport: undefined });
    }
  }
  return { zeilen: raus, geaendert };
}
