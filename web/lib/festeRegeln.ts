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
// Zwei Arten genuegen fuer fast alles, was Athleten so sagen:
//
//   "paar"  eine Einheit steht nie am selben Tag wie eine andere, nie am Tag davor, nie am
//           Tag danach. ("Kraft nie am selben Tag wie Motocross")
//   "ohne"  diese Woerter kommen in keiner Einheit vor, auf Wunsch nur in einer Art von
//           Einheit. ("keine Unterarm-Uebungen": unterarm, griffkraft)
//
// Was eine Zahl je Woche ist, gehoert weiter in die Wochenregeln, was an einem Wochentag
// haengt, in Rollen und Ausschluesse (lib/skeleton.ts).
//
// Gespeichert im Wochenskelett (JSONB, `festeRegeln`), also ohne Migration. Geprueft wird in
// lib/festeRegelnPruefung.ts — im Chat-Werkzeug, im Neuaufbau, im Planlauf und auf /plan.
// Diese Datei ist rein und ohne Importe ausser der Zeit: lib/skeleton.ts laedt sie.

import type { SkelettRegel, RegelEinheit, RegelLage } from "@/db/schema";

export const REGEL_EINHEITEN: readonly RegelEinheit[] = ["kraft", "beinkraft", "hart", "lang", "lauf", "rad", "schwimmen", "mx", "fussball", "training"];
export const REGEL_LAGEN: readonly RegelLage[] = ["selberTag", "tagDavor", "tagDanach"];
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
function kennung(r: { art: "paar"; einheit: RegelEinheit; bezug: RegelEinheit; lage: RegelLage } | { art: "ohne"; begriffe: readonly string[]; in?: RegelEinheit }): string {
  if (r.art === "paar") return `${r.einheit}-${r.lage}-${r.bezug}`;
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

/** Gilt die Regel an diesem Tag (ab/bis)? */
export const regelGiltAm = (r: Pick<SkelettRegel, "ab" | "bis">, datum: string): boolean => (r.ab == null || r.ab <= datum) && (r.bis == null || datum <= r.bis);

const LAGE_TEXT: Record<RegelLage, (bezug: string) => string> = {
  selberTag: (b) => `nie am selben Tag wie ${b}`,
  tagDavor: (b) => `nie am Tag vor ${b}`,
  tagDanach: (b) => `nie am Tag nach ${b}`,
};
/** Der Dativ nach "vor" und "nach" ("vor einer harten Einheit"). */
const DATIV: Partial<Record<RegelEinheit, string>> = { hart: "einer harten Einheit", lang: "einer langen Einheit", beinkraft: "schwerer Beinkraft" };

/** Die Regel in einem Satz, den auch der Athlet liest: "Kraft nie am selben Tag wie Motocross". */
export function regelText(r: SkelettRegel): string {
  const zeit = `${r.ab ? ` ab ${r.ab}` : ""}${r.bis ? ` bis ${r.bis}` : ""}`;
  if (r.art === "paar") {
    const bezug = r.lage === "selberTag" ? EINHEIT_NAME[r.bezug] : (DATIV[r.bezug] ?? EINHEIT_NAME[r.bezug]);
    return `${gross(EINHEIT_NAME[r.einheit])} ${LAGE_TEXT[r.lage](bezug)}${zeit}`;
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
      r.art === "paar" ? THEMA[r.einheit].test(satz) && THEMA[r.bezug].test(satz) : r.begriffe.some((b) => satz.toLowerCase().includes(b)),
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
    .map((r) => `- ${regelText(r)}${r.wortlaut ? ` — seine Worte: «${r.wortlaut}»` : ""}${r.am ? ` (gesagt am ${r.am})` : ""} [${r.id}]`);
}
