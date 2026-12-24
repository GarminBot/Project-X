// Wonach steuert der Athlet diese Einheit? Genau EINE Groesse fuehrt, alles andere ist Kontrolle
// (R-144 und R-149, 24.12.2026).
//
// ── WARUM ES DAS GIBT ──────────────────────────────────────────────────────
//
// Rund 70 Einheiten seit Mitte November nannten zwei Zielgroessen ("5:20-5:50/km, Puls unter 135").
// Haelt der Athlet das Tempo und der Puls liegt darueber, hat er alles richtig gemacht und bekommt
// trotzdem zu hoeren, er sei zu hart gelaufen. Und wer sagt «lockere Laeufe nur noch mit Puls»,
// bekam zwei Tage spaeter wieder ein Tempo.
//
// Diese Datei liest aus Text und Uhr-Schritten, welche Zielwerte dastehen und welcher fuehrt, und
// nimmt einen Zielwert wieder heraus. Gebraucht wird sie von den festen Regeln
// (lib/festeRegelnPruefung.ts), vom Validator und von der Auswertung nach dem Training.
//
// Rein, ohne Datenbank. Die Kadenz ist Technik, keine Zielgroesse: sie fuehrt nie.

import type { VorgabeGroesse, WatchPlan, WatchStep } from "@/db/schema";

export const VORGABE_GROESSEN: readonly VorgabeGroesse[] = ["puls", "tempo", "watt", "gefuehl"];
/** So heisst die Groesse in einem Satz, den auch der Athlet liest. */
export const GROESSE_NAME: Record<VorgabeGroesse, string> = { puls: "Puls", tempo: "Tempo", watt: "Watt", gefuehl: "Gefühl" };

type Zahlgroesse = Exclude<VorgabeGroesse, "gefuehl">;

export type ZielAngabe = {
  groesse: Zahlgroesse;
  /** Untere und obere Grenze in bpm, Watt oder Sekunden je Kilometer (kleiner ist schneller). */
  von: number | null;
  bis: number | null;
  /** Wie es dasteht. */
  roh: string;
  /** Stelle im Text. */
  ab: number;
  bisStelle: number;
  /** Steht dabei, dass es nur zur Kontrolle da ist, oder steht es unter der fuehrenden Groesse? */
  kontrolle: boolean;
  /** Einlaufen, Pause, Auslaufen: kein Zielwert der Einheit. */
  nebenteil: boolean;
};

const STRICH = String.raw`\s*(?:[-–—]|bis)\s*`;
const CA = String.raw`(?:~|ca\.?\s*|rund\s+|etwa\s+|um\s+(?:die\s+)?)?`;

// Tempo: "5:20-5:50/km", "5:20 min/km", "~6:15-6:30/km", "Tempo 4:58–5:10/km". Eine blosse Uhrzeit
// ("18:30") ist keines: es braucht den Kilometer dahinter.
const TEMPO = new RegExp(String.raw`${CA}(\d{1,2}):([0-5]\d)(?:${STRICH}${CA}(\d{1,2}):([0-5]\d))?\s*(?:min(?:uten)?\s*)?(?:\/|pro\s+|je\s+)\s*k(?:m|ilometer)(?![a-zäöü])`, "gi");
// Watt: "126–169 W", "bei 200 Watt", "110 % FTP". Wattstunden und W/kg nicht.
const WATT = new RegExp(String.raw`${CA}(\d{2,4})(?:${STRICH}${CA}(\d{2,4}))?\s*(?:W|Watt)(?![a-zA-ZäöüÄÖÜ/])`, "g");
const FTP = new RegExp(String.raw`${CA}(\d{2,3})(?:${STRICH}${CA}(\d{2,3}))?\s*%\s*(?:der\s+|deiner\s+|von\s+(?:der\s+|deiner\s+)?)?FTP`, "gi");
// Puls mit Einheit: "140–166 bpm", "unter 135 bpm", "160 Schläge". Oder mit dem Wort davor:
// "Puls bis ~166", "Puls bleibt überall unter ca. 150", "HF 125-148".
const BPM = new RegExp(String.raw`(?:(unter|bis|max(?:imal|\.)?|höchstens|hoechstens|ab|über|ueber|mindestens)\s+)?${CA}(\d{2,3})(?:${STRICH}${CA}(\d{2,3}))?\s*(?:bpm|schl(?:ä|ae)ge(?:n)?(?:\s*(?:\/|pro)\s*min(?:ute)?)?)(?![a-zäöü])`, "gi");
const PULSWORT = new RegExp(
  String.raw`(?<![a-zäöüß])(?:Puls(?:bereich|deckel|-Deckel|obergrenze|ziel|band)?|HF|Herzfrequenz)(?![a-zäöüß])((?:\s+[a-zäöü]+){0,4}?)\s*[:=]?\s*(?:(unter|bis|max(?:imal|\.)?|höchstens|hoechstens|ab|über|ueber|mindestens)\s+)?${CA}(\d{2,3})(?:${STRICH}${CA}(\d{2,3}))?(?!\s*(?:%|min|s(?![a-z])|sek|km|m(?![a-z])|w(?![a-z])|watt|u\/|schritte|x|×|:|\.\d|\d))`,
  "gi",
);

// Der Nebenteil steht VOR seinem Wert ("12 Min einrollen bei 100-140 W", "zwischen den Serien 3 Min bei
// 100-130 W") oder gleich dahinter ("bei 100-130 W ausrollen"). "5×6 Min an der Schwelle 4:36–4:47/km
// mit je 1 Min Trabpause" ist dagegen der Hauptteil.
const NEBENTEIL = /(?:ein(?:roll|lauf|fahr)|anlauf|aus(?:roll|lauf|fahr|trab)|aufw(?:ä|ae)rm|warm-?up|cool-?down|pause|zwischen den|dazwischen)[^,;.\n]*$/i;
const NEBENTEIL_DANACH = /^[^,;.()\n]{0,14}(?:ein|aus)(?:roll|lauf|fahr|trab)/i;
/** "Puls-Deckel 166 bpm": eine Obergrenze, kein Zielpunkt. */
const DECKEL = /(?:deckel|obergrenze|h(?:ö|oe)chstgrenze|limit)(?:\s+(?:bei|von|um))?\s*:?\s*$/i;
const KONTROLLE = /(?:zur\s+kontrolle|als\s+kontrolle|kontrollwert|nur\s+(?:als\s+)?(?:richtwert|orientierung)|zur\s+orientierung|sekund(?:ä|ae)r|nebenbei)/i;

const zahl = (v: string | undefined): number | null => (v == null ? null : Number(v));

/** Der Satzteil um eine Stelle: bis zum naechsten Komma, Strichpunkt oder Satzende. */
function satzteil(text: string, ab: number, bis: number): string {
  const davor = text.slice(0, ab).search(/[,;.()\n][^,;.()\n]*$/);
  const danach = text.slice(bis).search(/[,;()\n]|\.(?:\s|$)/);
  return text.slice(davor < 0 ? 0 : davor + 1, danach < 0 ? text.length : bis + danach);
}

/** Alle Zielwerte eines Texts, in der Reihenfolge des Texts. */
export function zielAngaben(text: string): ZielAngabe[] {
  const roh: Omit<ZielAngabe, "kontrolle" | "nebenteil">[] = [];
  const grenzen = (wort: string | undefined, a: number, b: number | null): { von: number | null; bis: number | null } => {
    if (b != null) return { von: Math.min(a, b), bis: Math.max(a, b) };
    if (wort && /^(?:unter|bis|max|höchstens|hoechstens)/i.test(wort)) return { von: null, bis: a };
    if (wort && /^(?:ab|über|ueber|mindestens)/i.test(wort)) return { von: a, bis: null };
    return { von: a, bis: a };
  };
  for (const m of text.matchAll(TEMPO)) {
    const a = Number(m[1]) * 60 + Number(m[2]);
    const b = m[3] != null ? Number(m[3]) * 60 + Number(m[4]) : null;
    roh.push({ groesse: "tempo", ...grenzen(undefined, a, b), roh: m[0].trim(), ab: m.index, bisStelle: m.index + m[0].length });
  }
  for (const r of [WATT, FTP]) {
    for (const m of text.matchAll(r)) roh.push({ groesse: "watt", ...grenzen(undefined, Number(m[1]), zahl(m[2])), roh: m[0].trim(), ab: m.index, bisStelle: m.index + m[0].length });
  }
  for (const m of text.matchAll(BPM)) {
    if (Number(m[2]) < 60) continue;
    roh.push({ groesse: "puls", ...grenzen(m[1], Number(m[2]), zahl(m[3])), roh: m[0].trim(), ab: m.index, bisStelle: m.index + m[0].length });
  }
  for (const m of text.matchAll(PULSWORT)) {
    const a = Number(m[3]);
    if (a < 60 || a > 230) continue;
    const bisStelle = m.index + m[0].length;
    // Dieselbe Zahl mit "bpm" dahinter ist schon da.
    if (roh.some((z) => z.groesse === "puls" && z.ab < bisStelle && z.bisStelle > m.index)) continue;
    roh.push({ groesse: "puls", ...grenzen(m[2] ?? /(unter|bis)\s*$/i.exec(m[1] ?? "")?.[1], a, zahl(m[4])), roh: m[0].trim(), ab: m.index, bisStelle });
  }
  return roh
    .sort((a, b) => a.ab - b.ab)
    .map((z) => {
      const deckel = z.von != null && z.von === z.bis && DECKEL.test(text.slice(0, z.ab));
      return {
        ...z,
        ...(deckel ? { von: null } : {}),
        kontrolle: KONTROLLE.test(satzteil(text, z.ab, z.bisStelle)),
        nebenteil: NEBENTEIL.test(text.slice(0, z.ab)) || NEBENTEIL_DANACH.test(text.slice(z.bisStelle)),
      };
    });
}

/** Die Zielarten der Uhr-Schritte, haeufigste zuerst — nur Arbeitsschritte, mit `alle` jeder Schritt. */
export function uhrGroessen(plan: Pick<WatchPlan, "steps"> | null | undefined, alle = false): Zahlgroesse[] {
  const n = new Map<Zahlgroesse, number>();
  const lies = (s: WatchStep, mal: number): void => {
    if (s.kind === "repeat") return s.steps.forEach((k) => lies(k, mal * s.iterations));
    if (!s.target || (!alle && s.stepType !== "interval")) return;
    const g: Zahlgroesse = s.target.type === "heart_rate" ? "puls" : s.target.type === "pace" ? "tempo" : "watt";
    n.set(g, (n.get(g) ?? 0) + mal);
  };
  (plan?.steps ?? []).forEach((s) => lies(s, 1));
  return [...n.entries()].sort((a, b) => b[1] - a[1]).map(([g]) => g);
}

const SAGT_FUEHREND: { groesse: VorgabeGroesse; muster: RegExp }[] = [
  { groesse: "puls", muster: /(?<![a-zäöüß])(?:nur\s+nach\s+(?:dem\s+)?puls|nach\s+puls\s+(?:steuern|laufen|fahren)|puls\s+(?:führt|fuehrt|steuert)|steuerung\s+(?:über|ueber|nach)\s+(?:den\s+)?puls)/i },
  { groesse: "watt", muster: /(?<![a-zäöüß])(?:watt\s+(?:führt|fuehrt|steuern|steuert)|nach\s+watt|steuerung\s+(?:über|ueber|nach)\s+(?:die\s+)?(?:watt|leistung))/i },
  { groesse: "tempo", muster: /(?<![a-zäöüß])(?:(?:tempo|pace)\s+(?:führt|fuehrt|steuert)|steuerung\s+(?:über|ueber|nach)\s+(?:das\s+|die\s+)?(?:tempo|pace))/i },
  { groesse: "gefuehl", muster: /(?<![a-zäöüß])(?:nur\s+nach\s+gef(?:ü|ue)hl|gef(?:ü|ue)hl\s+(?:führt|fuehrt))/i },
];

export type Fuehrung = {
  /** Die eine Groesse, nach der er sich richtet. */
  groesse: VorgabeGroesse;
  /** Ihr Zielwert, wenn einer dasteht. */
  ziel: ZielAngabe | null;
  /** Alle Zielwerte dieser Groesse im Hauptteil (ein Negative Split nennt zwei). */
  alle: ZielAngabe[];
  /** Alles andere mit einer Zahl: Kontrolle, nie ein Urteil. */
  kontrolle: ZielAngabe[];
};

/**
 * Welche Groesse fuehrt? Zuerst, was der Athlet festgelegt hat (`festgelegt`), dann was der Text
 * ausdruecklich sagt, dann was die Uhr anzeigt, dann die erste Zielgroesse im Text. Ohne Zahl
 * fuehrt das Gefuehl.
 */
export function fuehrung(
  z: { title: string; detail?: string | null; watchPlan?: Pick<WatchPlan, "steps"> | null },
  festgelegt?: VorgabeGroesse | null,
): Fuehrung {
  const text = `${z.detail ?? ""}`;
  const alle = zielAngaben(text);
  const haupt = alle.filter((a) => !a.nebenteil);
  const aus = (groesse: VorgabeGroesse): Fuehrung => {
    const eigene = haupt.filter((a) => a.groesse === groesse);
    const fuehrende = eigene.some((a) => !a.kontrolle) ? eigene.filter((a) => !a.kontrolle) : eigene;
    return { groesse, ziel: fuehrende[0] ?? null, alle: fuehrende, kontrolle: haupt.filter((a) => a.groesse !== groesse) };
  };
  if (festgelegt) return aus(festgelegt);
  const gesagt = SAGT_FUEHREND.find((s) => s.muster.test(text));
  if (gesagt) return aus(gesagt.groesse);
  const uhr = uhrGroessen(z.watchPlan)[0];
  if (uhr) return aus(uhr);
  const erste = haupt.find((a) => !a.kontrolle) ?? haupt[0];
  return aus(erste?.groesse ?? "gefuehl");
}

// ── EINEN ZIELWERT WIEDER HERAUSNEHMEN ──────────────────────────────────────

const RICHTWERT = /(?:pace|tempo|watt)\w*\s+(?:sind|ist)\s+(?:nur\s+)?(?:ein\s+)?richtwert/i;
/** Woerter, die ohne den Wert dahinter in der Luft haengen. */
const DAVOR: Record<Zahlgroesse, string> = {
  tempo: String.raw`(?:(?:in\s+einem\s+|im\s+|bei\s+|mit\s+|einem\s+)?(?:Grundlagen|Z2-|Z1/Z2-|Ziel)?(?:tempo|pace|band)(?:\s+(?:von|um|bei|zwischen))?\s*:?|bei|mit|in|im|um|von|à|@|zu)`,
  watt: String.raw`(?:(?:mit\s+|bei\s+|die\s+)?(?:Watt|Leistung|FTP)(?:\s+(?:grob|rund|ca\.?|von|um|bei|zwischen))?\s*:?|bei|mit|in|im|um|von|à|@|zu)`,
  puls: String.raw`(?:(?:der\s+|dein\s+|mit\s+(?:dem\s+)?|bei\s+|im\s+)?(?:Puls(?:bereich|deckel|-Deckel|ziel|band)?|HF|Herzfrequenz)(?:\s+(?:dabei|bleibt|überall|ueberall|soll|liegt|stets|im\s+Deckel\s+von))*\s*:?|bei|mit|in|im|um|von|à|zu)`,
};

/**
 * Der Text ohne die Zielwerte dieser Groessen. Aufbau, Dauer, Kadenz und die uebrigen Zielwerte
 * bleiben stehen. Null, wenn danach etwas uebrig bliebe, das nicht mehr lesbar ist: dann muss die
 * Einheit neu geschrieben werden.
 */
export function ohneZielwerte(text: string, groessen: readonly Zahlgroesse[]): string | null {
  const weg = zielAngaben(text).filter((a) => groessen.includes(a.groesse));
  if (weg.length === 0) return text;
  let aus = text;
  for (const a of [...weg].reverse()) {
    let von = a.ab;
    let bis = a.bisStelle;
    // Das Wort davor ("Tempo 6:15-6:55/km", "bei 126–169 W") geht mit.
    const davor = new RegExp(String.raw`(?:^|(?<=[\s(,;]))${DAVOR[a.groesse]}\s*(?:~|ca\.?)?\s*$`, "i").exec(aus.slice(0, von));
    if (davor) von = davor.index;
    // Ein Name fuer das Band dahinter ("… 4:36–4:47/km Tempo") ebenso.
    const nach = /^\s*(?:Tempo|Pace|Leistung)(?![a-zäöü])/i.exec(aus.slice(bis));
    if (nach) bis += nach[0].length;
    aus = aus.slice(0, von) + aus.slice(bis);
  }
  // Ein Satz, der die herausgenommene Groesse zur Steuerung erklaert, stimmt nicht mehr.
  aus = aus.replace(/[^.!?\n]+(?:[.!?](?=\s|$)|$)/g, (satz) => (SAGT_FUEHREND.some((s) => (groessen as readonly string[]).includes(s.groesse) && s.muster.test(satz)) || RICHTWERT.test(satz) ? "" : satz));
  aus = aufgeraeumt(aus);
  // Haengt ein Wort in der Luft ("… so, dass bleibt", "Bleibt, …", "laufen bei."), ist der Satz kaputt.
  if (/(?<![a-zäöüß])(?:bei|mit|von|um|zwischen|unter|bis|im|in)\s*(?=[,.;)]|$)/i.test(aus)) return null;
  if (/(?<![a-zäöüß])(?:dass|wenn|damit)\s+(?:bleibt|liegt|h(?:ä|ae)lt|ist|soll)(?![a-zäöüß])|(?:^|[.!?]\s+)(?:Bleibt|Liegt|Soll|H(?:ä|ae)lt)(?![a-zäöüß])/.test(aus)) return null;
  return aus.replace(/[^a-zäöüß]/gi, "").length >= 12 ? aus : null;
}

/** Leere Klammern, doppelte Kommas und Striche ohne Inhalt: was beim Herausnehmen uebrig bleibt. */
function aufgeraeumt(text: string): string {
  return text
    .replace(/\(\s*(?:[,;–—-]\s*)+/g, "(")
    .replace(/(?:\s*[,;–—-])+\s*\)/g, ")")
    .replace(/\s*\(\s*\)/g, "")
    .replace(/([,;])(?:\s*[,;])+/g, "$1")
    .replace(/(\s[—–-])\s*[,;]\s*/g, "$1 ")
    .replace(/(\s[—–])(?:\s*[—–])+/g, "$1")
    .replace(/\s+([,;.)])/g, "$1")
    .replace(/(^|[.!?:])\s*[,;]\s*/g, "$1 ")
    .replace(/\s*[,;—–]\s*(?=[.!?](?:\s|$))/g, "")
    .replace(/:\s*(?=[.!?](?:\s|$))/g, "")
    .replace(/(^|\s)\.(?=\s|$)/g, "$1")
    .replace(/\s*[,;—–]\s*$/g, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/(^|[.!?]\s+)([a-zäöü])/g, (_, vor: string, b: string) => vor + b.toUpperCase())
    .trim();
}

/** Die Uhr-Schritte ohne Ziele dieser Groessen; null, wenn sich nichts aendert. */
export function schritteOhneZiele(plan: WatchPlan, groessen: readonly Zahlgroesse[]): WatchPlan | null {
  let geaendert = false;
  const lies = (s: WatchStep): WatchStep => {
    if (s.kind === "repeat") return { ...s, steps: s.steps.map((k) => lies(k) as typeof k) };
    const g: Zahlgroesse | null = !s.target ? null : s.target.type === "heart_rate" ? "puls" : s.target.type === "pace" ? "tempo" : "watt";
    if (!g || !groessen.includes(g)) return s;
    geaendert = true;
    const { target: _weg, ...rest } = s;
    void _weg;
    return rest;
  };
  const steps = plan.steps.map(lies);
  return geaendert ? { ...plan, steps } : null;
}

/** Welche Groessen gegen diese Festlegung verstossen. */
export const fremdeGroessen = (fuehrt: VorgabeGroesse): Zahlgroesse[] => (["puls", "tempo", "watt"] as const).filter((g) => g !== fuehrt);
