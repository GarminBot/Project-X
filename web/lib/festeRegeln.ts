// Feste Regeln des Athleten: "Kraft nie am MX-Tag", "nach dem Match kein Lauf",
// "keine Unterarm-Uebungen mehr".
//
// ── WARUM ES DAS GIBT (22.12.2026) ─────────────────────────────────────────
//
// Solche Saetze standen im Gedaechtnis und in den Anweisungen. Dort liest sie das Modell
// unter rund 60'000 Tokens — oder es liest sie nicht: am 22.12. stand nach dem Motocross
// wieder eine Krafteinheit, obwohl der Athlet das Gegenteil gesagt hatte. Das Wochenskelett
// kennt Wochentage und Zahlen je Woche, aber keine Beziehung zwischen zwei Einheiten und
// keinen Inhalt, den es nie geben soll. Fynn: «er soll nie mehr etwas einfach so vergessen».
//
// Drei Arten genuegen fuer fast alles, was Athleten so sagen:
//
//   "paar"  eine Einheit steht nie am selben Tag wie eine andere, nie am Tag davor, nie am
//           Tag danach. ("Kraft nie am selben Tag wie Motocross")
//   "ohne"  diese Woerter kommen in keiner Einheit vor, auf Wunsch nur in einer Art von
//           Einheit. ("keine Unterarm-Uebungen": unterarm, griffkraft)
//   "vorgabe"  eine Art von Einheit steuert er nach EINER Groesse; Zielwerte in einer anderen
//           stehen dann nicht mehr drin. ("lockere Laeufe nur noch mit Pulsbereich", 24.12.2026,
//           R-144: die Zusage stand im Chat, und zwei Tage spaeter kam wieder ein Tempo)
//
// Was eine Zahl je Woche ist, gehoert weiter in die Wochenregeln, was an einem Wochentag
// haengt, in Rollen und Ausschluesse (lib/skeleton.ts).
//
// Gespeichert im Wochenskelett (JSONB, `festeRegeln`), also ohne Migration. Geprueft wird in
// lib/festeRegelnPruefung.ts — im Chat-Werkzeug, im Neuaufbau, im Planlauf und auf /plan.
// Diese Datei ist rein und ohne Importe ausser der Zeit: lib/skeleton.ts laedt sie.

import type { SkelettRegel, RegelEinheit, RegelLage, VorgabeGroesse } from "@/db/schema";

export const REGEL_EINHEITEN: readonly RegelEinheit[] = ["kraft", "beinkraft", "hart", "lang", "lauf", "rad", "schwimmen", "mx", "fussball", "training"];
export const REGEL_LAGEN: readonly RegelLage[] = ["selberTag", "tagDavor", "tagDanach"];
/** Wonach er steuern kann, und fuer welche Einheiten das etwas heisst. */
export const REGEL_VORGABEN: readonly VorgabeGroesse[] = ["puls", "tempo", "watt", "gefuehl"];
export const VORGABE_EINHEITEN: readonly RegelEinheit[] = ["lauf", "rad", "schwimmen", "lang", "hart", "training"];
/** Mehr Regeln hat kein Athlet, und mehr liest kein Modell. */
export const REGELN_MAX = 20;
/** Woerter je "ohne"-Regel. */
export const BEGRIFFE_MAX = 8;
/** Kuerzere Stuecke traefen mitten in fremde Woerter ("arm" in "warm"). */
const BEGRIFF_MIN = 4;

/** Wie die Einheit in einem Satz heisst, der auch auf /plan steht. */
export const EINHEIT_NAME: Record<RegelEinheit, string> = {
  kraft: "Kraft",
  beinkraft: "schwere Beinkraft",
  hart: "eine harte Einheit",
  lang: "eine lange Einheit",
  lauf: "Laufen",
  rad: "Radfahren",
  schwimmen: "Schwimmen",
  mx: "Motocross",
  fussball: "Fussball",
  training: "Training",
};

const gross = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const istTag = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

/** Die Kennung folgt aus dem Inhalt: dieselbe Regel zweimal gesagt ist eine Regel. */
function kennung(
  r:
    | { art: "paar"; einheit: RegelEinheit; bezug: RegelEinheit; lage: RegelLage }
    | { art: "ohne"; begriffe: readonly string[]; in?: RegelEinheit }
    | { art: "vorgabe"; einheit: RegelEinheit; nur?: "locker" | "hart" },
): string {
  if (r.art === "paar") return `${r.einheit}-${r.lage}-${r.bezug}`;
  // Ohne die Groesse: «doch wieder nach Tempo» ersetzt «nur nach Puls», statt danebenzustehen.
  if (r.art === "vorgabe") return `vorgabe-${r.einheit}${r.nur ? `-${r.nur}` : ""}`;
  const wort = r.begriffe[0].replace(/[^a-z0-9äöüß]+/g, "-").replace(/^-+|-+$/g, "");
  return `ohne-${wort}${r.in ? `-in-${r.in}` : ""}`;
}

/**
 * Aus roher Eingabe oder Bestand die gueltigen Regeln. Unlesbares faellt weg, dieselbe
 * Kennung ersetzt die aeltere. Liest keine Uhr (wie normalisiereSkelett): ob eine Regel heute
 * gilt, sagt `regelGiltAm`.
 */
export function normalisiereRegeln(roh: unknown): SkelettRegel[] {
  const je = new Map<string, SkelettRegel>();
  for (const r of Array.isArray(roh) ? roh : []) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const wortlaut = typeof o.wortlaut === "string" ? o.wortlaut.trim().slice(0, 200) : "";
    const basis = {
      ...(wortlaut ? { wortlaut } : {}),
      ...(istTag(o.ab) ? { ab: o.ab } : {}),
      ...(istTag(o.bis) && (!istTag(o.ab) || o.ab <= o.bis) ? { bis: o.bis } : {}),
      ...(istTag(o.am) ? { am: o.am } : {}),
    };
    if (o.art === "paar") {
      const einheit = o.einheit as RegelEinheit;
      const bezug = o.bezug as RegelEinheit;
      const lage = o.lage as RegelLage;
      if (!REGEL_EINHEITEN.includes(einheit) || !REGEL_EINHEITEN.includes(bezug) || !REGEL_LAGEN.includes(lage)) continue;
      // "Training nie am selben Tag wie Training" ist die Doppeltag-Regel des Skeletts, und
      // "Kraft nie am selben Tag wie Kraft" traefe jede Krafteinheit mit sich selbst.
      if (lage === "selberTag" && einheit === bezug) continue;
      const kern = { art: "paar" as const, einheit, bezug, lage };
      const id = kennung(kern);
      je.delete(id);
      je.set(id, { id, ...kern, ...basis });
      continue;
    }
    if (o.art === "vorgabe") {
      const einheit = o.einheit as RegelEinheit;
      const fuehrt = o.fuehrt as VorgabeGroesse;
      if (!VORGABE_EINHEITEN.includes(einheit) || !REGEL_VORGABEN.includes(fuehrt)) continue;
      const nur = o.nur === "locker" || o.nur === "hart" ? { nur: o.nur as "locker" | "hart" } : {};
      const kern = { art: "vorgabe" as const, einheit, ...nur, fuehrt };
      const id = kennung(kern);
      je.delete(id);
      je.set(id, { id, ...kern, ...basis });
      continue;
    }
    if (o.art === "ohne") {
      const begriffe = [
        ...new Set(
          (Array.isArray(o.begriffe) ? o.begriffe : [])
            .filter((b): b is string => typeof b === "string")
            .map((b) => b.trim().toLowerCase().slice(0, 40))
            .filter((b) => b.length >= BEGRIFF_MIN),
        ),
      ].slice(0, BEGRIFFE_MAX);
      if (begriffe.length === 0) continue;
      const kern = { art: "ohne" as const, begriffe, ...(REGEL_EINHEITEN.includes(o.in as RegelEinheit) ? { in: o.in as RegelEinheit } : {}) };
      const id = kennung(kern);
      je.delete(id);
      je.set(id, { id, ...kern, ...basis });
    }
  }
  // Ueber der Grenze faellt die AELTESTE weg, nicht die eben gesagte.
  return [...je.values()].slice(-REGELN_MAX);
}

/** «Kein Test» meint den Leistungstest — nicht den Gel-Test und nicht den Testlauf in neuen Schuhen. */
export const istTestBegriff = (begriff: string): boolean => /^(?:(?:leistungs|feld|schwellen|stufen|rampen|laktat|ftp|vdot|css)[- ]?)?tests?$/.test(begriff);

/**
 * Hat er Leistungstests bis zu einem Tag ausgeschlossen («kein Test vor dem 10.», R-144)? Dann
 * steht keiner im Plan, und niemand kuendigt einen an. Der Grund als halber Satz, sonst null.
 * `familie`: die Sportart, deren Test gemeint ist; eine Regel nur fuers Rad sperrt den Lauftest nicht.
 */
export function testSperreAusRegel(regeln: readonly SkelettRegel[] | null | undefined, tag: string, familie?: string | null): string | null {
  const r = (regeln ?? []).find((x) => x.art === "ohne" && regelGiltAm(x, tag) && x.begriffe.some(istTestBegriff) && (x.in == null || x.in === "training" || x.in === "hart" || x.in === familie));
  return r ? `so mit ihm vereinbart: kein Leistungstest${r.bis ? ` bis ${r.bis}` : ""}` : null;
}

/** Gilt die Regel an diesem Tag (ab/bis)? */
export const regelGiltAm = (r: Pick<SkelettRegel, "ab" | "bis">, datum: string): boolean => (r.ab == null || r.ab <= datum) && (r.bis == null || datum <= r.bis);

const LAGE_TEXT: Record<RegelLage, (bezug: string) => string> = {
  selberTag: (b) => `nie am selben Tag wie ${b}`,
  tagDavor: (b) => `nie am Tag vor ${b}`,
  tagDanach: (b) => `nie am Tag nach ${b}`,
};
/** Der Dativ nach "vor" und "nach" ("vor einer harten Einheit"). */
const DATIV: Partial<Record<RegelEinheit, string>> = { hart: "einer harten Einheit", lang: "einer langen Einheit", beinkraft: "schwerer Beinkraft" };

/** Die Art von Einheit in der Mehrzahl: "Lockere Läufe". */
const MEHRZAHL: Partial<Record<RegelEinheit, string>> = { lauf: "Läufe", rad: "Radfahrten", schwimmen: "Schwimmeinheiten", lang: "lange Einheiten", hart: "harte Einheiten", training: "Einheiten" };
const OHNE_ZIEL: Record<VorgabeGroesse, string> = {
  puls: "nur nach Puls, ohne Tempo- oder Wattziel",
  tempo: "nur nach Tempo, ohne Puls- oder Wattziel",
  watt: "nur nach Watt, ohne Tempo- oder Pulsziel",
  gefuehl: "nur nach Gefühl, ohne Zielwerte",
};

/** Die Regel in einem Satz, den auch der Athlet liest: "Kraft nie am selben Tag wie Motocross". */
export function regelText(r: SkelettRegel): string {
  const zeit = `${r.ab ? ` ab ${r.ab}` : ""}${r.bis ? ` bis ${r.bis}` : ""}`;
  if (r.art === "paar") {
    const bezug = r.lage === "selberTag" ? EINHEIT_NAME[r.bezug] : (DATIV[r.bezug] ?? EINHEIT_NAME[r.bezug]);
    return `${gross(EINHEIT_NAME[r.einheit])} ${LAGE_TEXT[r.lage](bezug)}${zeit}`;
  }
  if (r.art === "vorgabe") {
    const was = `${r.nur === "locker" ? "lockere " : r.nur === "hart" && r.einheit !== "hart" ? "harte " : ""}${MEHRZAHL[r.einheit] ?? "Einheiten"}`;
    return `${gross(was)} ${OHNE_ZIEL[r.fuehrt]}${zeit}`;
  }
  const wo = r.in ? ` (gilt für ${EINHEIT_NAME[r.in]})` : "";
  return `Nie im Plan: ${r.begriffe.map(gross).join(", ")}${wo}${zeit}`;
}

/** Womit eine aeltere Vorgabe dasselbe Thema nennt — fuer aeltereVorgaben. */
const THEMA: Record<RegelEinheit, RegExp> = {
  kraft: /kraft|gym|hantel|gewichte/i,
  beinkraft: /beinkraft|beintraining|kniebeug|squat|kreuzheb/i,
  hart: /intervall|schwelle|vo2|hart|intensiv/i,
  lang: /long\s?run|lange[rns]?\s|long\s?ride/i,
  lauf: /lauf|jogg/i,
  rad: /rad(?![a-zäöü]*ikal)|velo|bike/i,
  schwimmen: /schwimm/i,
  mx: /(?<![a-zäöüß])mx(?![a-zäöüß])|moto|fahrtag|töff|toeff/i,
  fussball: /fussball|match/i,
  training: /training|einheit/i,
};
const VORGABE_THEMA = /puls|herzfrequenz|tempo|pace|watt|zielwert|min\/km|nach gef(?:ü|ue)hl/i;
const MAKRO_THEMA = /(?<![a-zäöüß])mx(?![a-zäöüß])|motocross|fahrtag|\d\s*(?:h|std|stunden)(?![a-zäöüß])|wochenstunden|umfang|entlastung/i;

/**
 * Aeltere Vorgaben zum selben Thema — Neues ersetzt Altes nur, wenn jemand das Alte sieht. Beim
 * Fall vom 22.12.2026 standen im Gedaechtnis und in den Anweisungen noch Vorgaben vom Oktober
 * («kein MX unter der Woche») neben der neuen Abmachung, und die Planung las beide.
 *
 * Findet nur, was dasselbe Thema NENNT; ob es widerspricht, entscheidet das Modell mit dem
 * Athleten. Bei einer Paarregel muessen beide Seiten vorkommen, sonst kaeme jede Notiz zu Kraft.
 */
export function aeltereVorgaben(quellen: readonly { woher: string; text: string }[], neu: { regeln: readonly SkelettRegel[]; makroplan: boolean }): { woher: string; satz: string }[] {
  const out: { woher: string; satz: string }[] = [];
  const passt = (satz: string) =>
    (neu.makroplan && MAKRO_THEMA.test(satz)) ||
    neu.regeln.some((r) =>
      r.art === "paar"
        ? THEMA[r.einheit].test(satz) && THEMA[r.bezug].test(satz)
        : r.art === "vorgabe"
          ? THEMA[r.einheit].test(satz) && VORGABE_THEMA.test(satz)
          : r.begriffe.some((b) => satz.toLowerCase().includes(b)),
    );
  for (const q of quellen) {
    for (const satz of q.text.split(/\n+|(?<=[.!?;])\s+(?=[A-ZÄÖÜ-])/)) {
      const s = satz.trim();
      if (s.length >= 8 && passt(s) && !out.some((o) => o.satz === s)) out.push({ woher: q.woher, satz: s.slice(0, 220) });
    }
  }
  return out.slice(0, 8);
}

/** Eine Zeile je Regel fuer den Kontext des Modells: Satz, Wortlaut, Kennung zum Aufheben. */
export function regelZeilen(regeln: readonly SkelettRegel[] | null | undefined, heute?: string): string[] {
  return (regeln ?? [])
    .filter((r) => !heute || r.bis == null || r.bis >= heute)
    .map((r) => `- ${regelText(r)}${r.art === "ohne" && r.begriffe.some(istTestBegriff) ? " — solange auch keinen vorschlagen, ankündigen oder in Aussicht stellen" : ""}${r.wortlaut ? ` — seine Worte: «${r.wortlaut}»` : ""}${r.am ? ` (gesagt am ${r.am})` : ""} [${r.id}]`);
}
