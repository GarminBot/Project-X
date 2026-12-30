// Tritt- und Schrittfrequenz nur als Zahl, wenn sie bei ihm auch ankommt (R-150, 24.12.2026).
//
// ── DER ANLASS ──────────────────────────────────────────────────────────────
// 173 von 453 geplanten Einheiten nannten eine Kadenz («170–180 Schritte/min»), aufgezeichnet war
// sie in acht Wochen genau einmal. Der Athlet bekam eine Vorgabe, die niemand pruefen konnte, und
// manchmal ein Urteil dazu. Fehlt die Groesse, steht jetzt ein Gefuehl da: «kurze, schnelle Schritte».
//
// Ob sie ankommt, sagt lib/messbar.ts (kadenzLage). Geschrieben wird es hier, an EINER Stelle fuer
// jeden Weg in den Plan (lib/repo.ts mitSichtbarerKadenz). Der Aufbau der Einheit bleibt immer: aus
// «4×5 Min mit 95–105 U/min» wird «4×5 Min mit schnellen Beinen». Nur «nie unter 50 rpm» bleibt
// stehen: das ist eine Eigenheit des Rollentrainers und keine Vorgabe.
//
// Rein, ohne Datenbank.

import type { WatchPlan, WatchSingleStep } from "@/db/schema";
import type { KadenzLage } from "./messbar";

/** Wie es heisst, wenn keine Zahl dasteht. Die Prompts nennen dieselben Worte. */
export const KADENZ_GEFUEHL = {
  lauf: "kurze, schnelle Schritte",
  rad: "lieber schnell als schwer treten",
  schnell: "schnelle Beine",
  langsam: "langsam und kräftig treten",
} as const;

const KOPF = String.raw`(?:(?:ziel|gesamt|schritt|tritt|tret|lauf)-?)?kadenz(?:-?fokus)?|(?:schritt|tritt|tret|lauf)frequenz|tritt`;
const RAD_EINHEIT = String.raw`(?:u|umdrehungen)\s*(?:\/|pro)\s*min(?:ute)?|umdrehungen|rpm`;
const LAUF_EINHEIT = String.raw`schritte?n?\s*(?:\/|pro)\s*min(?:ute)?|spm`;
const EINHEIT = `${RAD_EINHEIT}|${LAUF_EINHEIT}`;
/** Was zwischen Wort und Zahl steht, ohne etwas zu bedeuten («Kadenz bewusst Richtung 170»). */
const FUELL = String.raw`(?:(?:bewusst|richtung|von|bei|um|auf|rund|etwa|ca\.|ungef(?:ä|ae)hr|zwischen|mindestens|mind\.|(?:ü|ue)ber|:)\s+|[~≈>≥(]\s*)*`;
/** Wo sie gelten soll («Trittfrequenz im Anstieg 80-90»): das bleibt. */
const WO = String.raw`(?:im|in\s+den|in\s+der|beim|am)\s+[\p{L}-]+|sonst|dabei|dazwischen`;
const BAND = String.raw`\d{2,3}(?:\s*(?:[-–—]|bis)\s*\d{2,3}|\+)?`;
/** Eine andere Groesse, auch wenn das Wort davorsteht: «Tritt 60 Min». */
const ANDERE_GROESSE = String.raw`\d|\s*(?:[x×:%]|min\b|sek|km|hm|[msw](?![\wäöüß])|watt|bpm|\/\s*km|[.,]\d)`;

const NENNUNG = new RegExp(
  // Das Verhaeltniswort davor gehoert zur Nennung: «mit einer Trittfrequenz von 85–95 U/min».
  String.raw`(?<prae>(?<![\p{L}\d])(?:fokus(?:\s+auf)?|mit|bei|von|auf|und|[aà])\s+(?:(?:einer|einem|der|bewusst|rund|etwa|ca\.|um)\s+)*)?` +
    String.raw`(?:(?<![\p{L}\d-])(?<art>(?:hohe|tiefe|niedrige|leichte|freie|ruhige)[rnm]?)\s+)?` +
    String.raw`(?:(?<![\p{L}\d-])(?<kopf>${KOPF})(?!\p{L})\s*:?\s+(?:(?<wo>${WO})\s+)?${FUELL}(?<band1>${BAND})(?!${ANDERE_GROESSE})(?:\s*(?<einheit1>${EINHEIT}))?` +
    String.raw`|(?<![\d.,–—-])(?:(?:rund|etwa|ca\.|mindestens|mind\.|(?:ü|ue)ber)\s+|[~≈>≥]\s*)?(?<band2>${BAND})\s*(?<einheit2>${EINHEIT}))` +
    String.raw`(?!\p{L})(?:\s+(?:gesamt|insgesamt))?(?:\s+(?:halten|anpeilen|anstreben))?`,
  "giu",
);
/** «nie unter 50 rpm»: darunter verliert ein Rollentrainer im ERG-Modus den Halt. Hoehere Grenzen sind Vorgaben. */
const GRENZE = new RegExp(String.raw`(?:(?:nie|nicht)\s+unter|<)\s*(\d{2,3})\s*(?<einheit>${EINHEIT})(?!\p{L})(?:\s+(?:vermeiden|fallen))?`, "giu");
const GRENZE_ROLLE_BIS = 60;

type Familie = "rad" | "lauf";
type Treffer = { von: number; bis: number; familie: Familie; band: [number, number]; mitte: number; prae: string; art: string; kopf: string; wo: string; grenze: boolean };

/** Jede Kadenz-Zahl im Text. `sport`: die Sportart der Einheit, falls die Zahl allein es offen laesst. */
function nennungen(text: string, sport: Familie | null = null): Treffer[] {
  const grenzen = [...text.matchAll(GRENZE)].map((m) => ({ von: m.index, bis: m.index + m[0].length, wert: Number(m[1]), lauf: /schritt|spm/i.test(m.groups!.einheit) }));
  const out: Treffer[] = grenzen
    .filter((g) => g.wert > GRENZE_ROLLE_BIS)
    .map((g) => ({ von: g.von, bis: g.bis, familie: g.lauf ? "lauf" : "rad", band: [g.wert, g.wert], mitte: g.wert, prae: "", art: "", kopf: "", wo: "", grenze: true }));
  for (const m of text.matchAll(NENNUNG)) {
    const von = m.index;
    let bis = von + m[0].length;
    if (grenzen.some((g) => von < g.bis && bis > g.von)) continue;
    const g = m.groups!;
    const zahlen = (g.band1 ?? g.band2).match(/\d+/g)!.map(Number);
    const band: [number, number] = [zahlen[0], zahlen[zahlen.length - 1]];
    const mitte = (band[0] + band[1]) / 2;
    // «Tritt 30»: keine Frequenz.
    if (mitte < 40 || mitte > 230) continue;
    const einheit = g.einheit1 ?? g.einheit2 ?? "";
    const familie: Familie = einheit ? (/schritt|spm/i.test(einheit) ? "lauf" : "rad") : mitte >= 140 ? "lauf" : (sport ?? (/schritt|lauf/i.test(g.kopf ?? "") ? "lauf" : "rad"));
    // «Kadenz (170–180)»: die Klammer der Nennung geht mit, die einer Aufzaehlung nicht.
    if (m[0].includes("(")) bis += /^\s*\)/.exec(text.slice(bis))?.[0].length ?? 0;
    out.push({ von, bis, familie, band, mitte, prae: g.prae ?? "", art: g.art ?? "", kopf: g.kopf ?? "", wo: g.wo ?? "", grenze: false });
  }
  return out.sort((a, b) => a.von - b.von);
}

export type KadenzStelle = { von: number; bis: number; familie: Familie; band: [number, number]; grenze: boolean };
/** Wo der Text eine Kadenz-Zahl nennt (lib/uhr/bauplanLesen.ts ordnet sie einem Uhr-Schritt zu). */
export const kadenzStellen = (text: string, sport: Familie | null = null): KadenzStelle[] =>
  nennungen(text, sport).map(({ von, bis, familie, band, grenze }) => ({ von, bis, familie, band, grenze }));

/** Nennt der Text eine Kadenz als Zahl? */
export const nenntKadenz = (text: string | null | undefined): boolean => nennungen(text ?? "").length > 0;

/** Jede Kadenz-Vorgabe im Text als Spanne: «170–180» ist [170, 180], «180» ist [180, 180]. */
export const kadenzSpannen = (text: string): [number, number][] => nennungen(text).filter((t) => !t.grenze).map((t) => t.band);

const BETRIFFT = /(?<!\p{L})(?:(?:ziel|gesamt|schritt|tritt|tret|lauf)-?)?(?:kadenz|(?<=schritt|tritt|tret|lauf)frequenz)|(?:schritte?n?|u)\s*(?:\/|pro)\s*min|(?<!\p{L})rpm(?!\p{L})|(?:kurze|schnelle)n?,?\s+(?:(?:und\s+)?(?:schnelle|leichte|flotte)n?\s+)?(?:schritte|beine)n?|schnell als schwer|langsam und kr(?:ä|ae)ftig/iu;
/** Geht es im Text um die Kadenz, als Zahl, als Wort oder als Gefuehl? */
export const betrifftKadenz = (text: string | null | undefined): boolean => BETRIFFT.test(text ?? "");

const gross = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
/** Hier beginnt ein Satz oder ein Punkt einer Liste. */
const amAnfang = (davor: string): boolean => /(?:^|[.!?]\s+|\n\s*)(?:[-•*]\s+)?$/.test(davor);

/** Das Gefuehl, allein und nach «mit». */
function gefuehl(t: Treffer): { allein: string; mit: string | null } {
  if (t.familie === "lauf") return { allein: KADENZ_GEFUEHL.lauf, mit: "mit kurzen, schnellen Schritten" };
  if (t.grenze) return { allein: "nicht zu langsam treten", mit: null };
  if (t.mitte >= 95) return { allein: KADENZ_GEFUEHL.schnell, mit: "mit schnellen Beinen" };
  return { allein: t.mitte < 75 ? KADENZ_GEFUEHL.langsam : KADENZ_GEFUEHL.rad, mit: null };
}

/** Der Text, in dem jede Kadenz-Zahl, die bei ihm nicht ankommt, als Gefuehl dasteht. */
export function kadenzAlsGefuehl(text: string, lage: KadenzLage, sport: Familie | null = null): string {
  let aus = "";
  let stelle = 0;
  for (const t of nennungen(text, sport)) {
    if (lage[t.familie] || t.von < stelle) continue;
    let davor = aus + text.slice(stelle, t.von);
    let bis = t.bis;
    const danach = text.slice(bis);
    const { allein, mit } = gefuehl(t);
    const prae = t.prae.trim().toLowerCase();
    // Steht das Gefuehl im selben Satz schon da («Kurze, leichte Schritte mit rund 170–180»), faellt nur die Zahl weg.
    const satz = davor.split(/[.!?]\s|\n/).at(-1)!;
    const schonGesagt = t.familie === "lauf" && /(?:kurze|kleine|leichte|flotte)\w*,?\s+(?:\p{L}+,?\s+)?schritte/iu.test(satz);
    const inKlammern = /\(\s*$/.test(davor) && /^\s*\)/.test(danach);
    let neu: string;

    if (t.grenze) {
      davor = davor.replace(new RegExp(String.raw`(?<!\p{L})(?:${KOPF})\s*$`, "iu"), "");
      neu = amAnfang(davor) ? gross(allein) : allein;
    } else if (t.art && t.kopf) {
      // «Hohe Kadenz 90-100 U/min»: das Wort sagt es schon.
      neu = `${t.prae}${t.art} ${t.kopf}`;
    } else if (inKlammern && (schonGesagt || /(?:frequenz|kadenz|schritte\w*|rhythmus)\s*\(\s*$/i.test(davor))) {
      davor = davor.replace(/\s*\(\s*$/, "");
      bis += /^\s*\)/.exec(danach)![0].length;
      neu = "";
    } else if (schonGesagt) {
      davor = davor.replace(/[\s,;–—-]+$/, "");
      neu = "";
    } else if (/fokus$/i.test(t.kopf)) {
      neu = `${t.prae}${t.kopf}: ${allein}`;
    } else if (prae.startsWith("fokus")) {
      neu = `Fokus auf ${allein}`;
    } else if (prae.startsWith("auf") && (/(?<!\p{L})(?:acht|konzentrier)\p{L}*\s+(?:\p{L}+\s+)?$/iu.test(davor) || /^\s*(?:\p{L}+\s+)?(?:fokussier|konzentrier|acht)/iu.test(danach))) {
      neu = `${t.prae}${allein}`;
    } else if (prae && mit && prae !== "und") {
      neu = mit;
    } else if (prae) {
      const weiter = /^\s+und\s+(?=\d)/.exec(danach);
      if (weiter && prae !== "und") {
        // «bei 85-95 U/min und 101-125 W»: die andere Zahl braucht ihr Verhaeltniswort weiter.
        neu = t.prae;
        bis += weiter[0].length;
      } else {
        davor = davor.replace(/[\s,;]+$/, "");
        neu = davor === "" ? gross(allein) : /[(]$/.test(davor) ? allein : /[.!?]$/.test(davor) ? ` ${gross(allein)}` : /[:–—-]$/.test(davor) ? ` ${allein}` : `, ${allein}`;
      }
    } else if (mit && /(?:min|sek|s|m|km)\s*$/i.test(davor)) {
      // «2x6 Min Kadenz 95-105 rpm».
      neu = mit;
    } else {
      davor = davor.replace(/(?<!\p{L})halte\s+(?:(?:die|eine|deine)\s+)?$/iu, "").replace(/(?<!\p{L})(ziel):?\s*$/iu, "$1: ");
      neu = `${t.wo ? `${t.wo} ` : ""}${allein}`;
      if (amAnfang(davor)) neu = gross(neu);
    }
    aus = davor + neu;
    stelle = bis;
  }
  return aus + text.slice(stelle);
}

/** Steht auf der Uhr eine Kadenz-Zahl in einer Beschriftung? Eine Struktur ohne Schritte nennt keine. */
export const uhrNenntKadenz = (plan: WatchPlan | null | undefined): boolean =>
  !!plan && (nenntKadenz(plan.kurz) || (plan.steps ?? []).flatMap((s) => (s.kind === "repeat" ? s.steps : [s])).some((s) => nenntKadenz(s.description) || nenntKadenz(s.hinweis)));

/** Die Uhr-Struktur ohne eine Kadenz-Zahl in den Beschriftungen — wenn der Text der Einheit keine nennt. */
export function schritteOhneKadenz(plan: WatchPlan): WatchPlan {
  const einer = (s: WatchSingleStep): WatchSingleStep => {
    if (!nenntKadenz(s.description) && !nenntKadenz(s.hinweis)) return s;
    const { description, hinweis, ...rest } = s;
    // Traegt der Schritt einen Namen («Kadenz-Block»), braucht der Hinweis darunter keinen Ersatz.
    const kurz = (t: string | undefined, ersatz: boolean) => (t && nenntKadenz(t) ? ohneKadenzZahl(t, ersatz) : t) || undefined;
    const d = kurz(description, !s.uebung);
    const h = kurz(hinweis, false);
    return { ...rest, ...(d ? { description: d } : {}), ...(h ? { hinweis: h } : {}) };
  };
  return {
    ...plan,
    ...(plan.kurz && nenntKadenz(plan.kurz) ? { kurz: kadenzAlsGefuehl(plan.kurz, { rad: false, lauf: false }) } : {}),
    steps: (plan.steps ?? []).map((s) => (s.kind === "repeat" ? { ...s, steps: s.steps.map(einer) } : einer(s))),
  };
}

/**
 * Die Beschriftung eines Uhr-Schritts ohne Kadenz-Zahl: «Z2 locker, 85-95 U/min» → «Z2 locker». War
 * sie alles, steht das Gefuehl da: ein Kadenz-Block ohne Namen waere auf der Uhr nur «Interval».
 */
export function ohneKadenzZahl(beschriftung: string, ersatz = true): string {
  const treffer = nennungen(beschriftung);
  if (treffer.length === 0) return beschriftung;
  let aus = beschriftung;
  for (const t of [...treffer].reverse()) aus = aus.slice(0, t.von) + aus.slice(t.bis);
  aus = aus
    .replace(/\(\s*\)/g, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\s*[,;:–—-]+\s*(?=[,;:–—-]|$)/g, "")
    .replace(/^[\s,;:–—-]+|[\s,;:–—-]+$/g, "");
  if (!aus) return ersatz ? gross(gefuehl(treffer[0]).allein) : "";
  return treffer[0].von === 0 ? gross(aus) : aus;
}
