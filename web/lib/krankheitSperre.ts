// Eine offene Krankheit gilt im Neuaufbau, egal was das Modell schreibt.
//
// ── DER ANLASS (22.12.2026) ────────────────────────────────────────────────
//
// Husten offen seit dem 19.12., im Kontext stand "Trainingsstopp, bis 48 h symptomfrei". Der
// Neuaufbau (Probe mit echten Daten) plante trotzdem 65 Minuten mit Antritten auf den naechsten
// Tag und Schwelle auf den uebernaechsten. Ein Satz im Kontext ist eine Bitte. Gemeldete
// Beschwerden setzt der Code seit dem 15.11.2026 selbst durch (lib/beschwerden.ts), eine
// Krankheit jetzt auch.
//
// ── WAS GILT (docs 11.2 und 11.3) ──────────────────────────────────────────
//
// Unterhalb des Halses: kein Training bis zum fruehesten Wiedereinstieg (`freiAb`: 48 h nach der
// Entwarnung; ist sie noch nicht da, gerechnet, als kaeme sie heute). Danach eine Woche ohne
// Schwelle und HIT. Oberhalb: locker geht, nur Intensitaet nicht, heute und morgen. Meldet er
// sich spaeter gesund, rechnet der naechste Neuaufbau neu.
//
// Vereinbartes, feste Termine und Wettkaempfe fasst das nicht an: die sagt der Athlet ab. Rein.

import { QUALITAET_SESSION_TYPEN } from "./intensitaet";
import type { KrankheitsLage } from "./krankheit";
import { shiftIsoDate } from "./time";

/** 11.3: Intensitaet erst nach ein bis zwei Wochen — die untere Grenze, der Infekt war kurz. */
export const OHNE_INTENSITAET_TAGE = 7;
/** Oberhalb des Halses ohne Ende: so weit voraus wie die 48 h unterhalb. */
const OBERHALB_TAGE = 2;

export type KrankheitsFenster = {
  /** Vor diesem Tag kein Training; null = kein Stopp. */
  ruheVor: string | null;
  /** Vor diesem Tag keine Schwelle und kein HIT. */
  lockerVor: string;
};

export function krankheitsFenster(k: Pick<KrankheitsLage, "lage" | "freiAb">, heute: string): KrankheitsFenster | null {
  if (k.lage === "unterhalb" && k.freiAb) return { ruheVor: k.freiAb, lockerVor: shiftIsoDate(k.freiAb, OHNE_INTENSITAET_TAGE) };
  if (k.lage === "oberhalb") return { ruheVor: null, lockerVor: shiftIsoDate(heute, OBERHALB_TAGE) };
  return null;
}

/**
 * Liegt der Tag im Trainingsstopp? Dann ist ein Ruhetag nie ein Verstoss, auch wenn an diesem
 * Wochentag keiner vereinbart ist: in der Probe vom 22.12.2026 plante das Modell richtig Ruhe,
 * und die Pruefung der Ruhetage schickte es dafuer in den Zweitversuch.
 */
export function imTrainingsstopp(k: Pick<KrankheitsLage, "lage" | "freiAb">, datum: string, heute: string): boolean {
  const f = krankheitsFenster(k, heute);
  return !!f?.ruheVor && datum >= heute && datum < f.ruheVor;
}

type Zeile = { date: string; title: string; sessionTyp?: string | null };
/** `heuteTrainiert`: heute ist schon eine Einheit aufgezeichnet — die heutigen Zeilen bleiben dann, wie sie sind. */
type Opts = { heute: string; heuteTrainiert?: boolean };

/** Was mit der Zeile geschieht, oder null. */
function folge(z: Zeile, f: KrankheitsFenster, o: Opts): "ruhe" | "locker" | null {
  if (z.date < o.heute || (z.date === o.heute && o.heuteTrainiert)) return null;
  if (z.sessionTyp === "fix" || z.sessionTyp === "wettkampf" || z.sessionTyp === "ruhe") return null;
  if (f.ruheVor && z.date < f.ruheVor) return "ruhe";
  return z.date < f.lockerVor && QUALITAET_SESSION_TYPEN.has(z.sessionTyp ?? "") ? "locker" : null;
}

const tag = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

/** Fuer den Auftrag an die Planung; "" ohne offene Krankheit. */
export function krankheitsAuftrag(k: Pick<KrankheitsLage, "lage" | "freiAb">, heute: string): string {
  const f = krankheitsFenster(k, heute);
  if (!f) return "";
  return (
    "\n\n## Krankheit offen — gilt für diesen Plan\n" +
    (f.ruheVor ? `- Bis und mit ${tag(shiftIsoDate(f.ruheVor, -1))}: KEIN Training, auch keine Kraft und nichts Lockeres. Plane Ruhetage.\n` : "") +
    `- ${f.ruheVor ? `Ab ${tag(f.ruheVor)} nur locker und kürzer als sonst; bis` : "Bis"} und mit ${tag(shiftIsoDate(f.lockerVor, -1))} keine Schwelle, kein HIT, kein Test.\n` +
    "- Das geht vor vereinbarten Ruhetagen, Wochenzahlen und Makroplan: weniger ist in diesen Tagen richtig.\n" +
    "- Der Code setzt es durch. Vereinbarte Tage und feste Termine bleiben stehen."
  );
}

/** Zeilen des Vorschlags gegen die offene Krankheit — fuer den Zweitversuch. */
export function krankheitsVerstoesse(zeilen: readonly Zeile[], k: Pick<KrankheitsLage, "lage" | "freiAb">, o: Opts): string[] {
  const f = krankheitsFenster(k, o.heute);
  if (!f) return [];
  return zeilen.flatMap((z) => {
    const was = folge(z, f, o);
    if (was === "ruhe") return [`${tag(z.date)} «${z.title}»: er ist krank gemeldet, kein Training vor dem ${tag(f.ruheVor!)}. Plane einen Ruhetag.`];
    if (was === "locker") return [`${tag(z.date)} «${z.title}»: er ist krank gemeldet, keine Intensität vor dem ${tag(f.lockerVor)}. Plane locker.`];
    return [];
  });
}

type PlanZeile = Zeile & {
  id?: string;
  detail: string;
  slot?: "am" | "pm" | "ganztags" | null;
  durationMin?: number;
  arbeitMin?: number | null;
  startTime?: string | null;
  watchEligible: boolean;
};

/**
 * Vor dem Schreiben: Ruhetag oder locker, was der Vorschlag trotzdem bricht. Zeilen mit `id`
 * sind vereinbart und bleiben. Ein Tag bekommt hoechstens EINEN Ruhetag, und keinen neben einer
 * Einheit, die stehen bleibt.
 */
export function wendeKrankheitAn<T extends PlanZeile>(
  zeilen: readonly T[],
  k: Pick<KrankheitsLage, "lage" | "freiAb">,
  o: Opts & { locker: (z: T) => T },
): { zeilen: T[]; geaendert: string[] } {
  const f = krankheitsFenster(k, o.heute);
  if (!f) return { zeilen: [...zeilen], geaendert: [] };
  const was = zeilen.map((z) => (z.id ? null : folge(z, f, o)));
  const belegt = new Set(zeilen.filter((_, i) => was[i] !== "ruhe").map((z) => z.date));
  const geaendert: string[] = [];
  const raus: T[] = [];
  for (const [i, z] of zeilen.entries()) {
    if (!was[i]) {
      raus.push(z);
      continue;
    }
    geaendert.push(`${tag(z.date)} «${z.title}» → ${was[i] === "ruhe" ? "Ruhetag" : "locker"}`);
    if (was[i] === "locker") {
      raus.push(o.locker(z));
    } else if (!belegt.has(z.date)) {
      belegt.add(z.date);
      raus.push({
        ...z,
        title: "Ruhetag",
        detail: "Kein Training an diesem Tag.",
        sessionTyp: "ruhe",
        slot: "ganztags",
        durationMin: 0,
        arbeitMin: null,
        startTime: null,
        watchEligible: false,
        watchSport: undefined,
      });
    }
  }
  return { zeilen: raus, geaendert };
}
