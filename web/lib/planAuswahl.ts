// Was vom Trainingsdokument und von den Planungsregeln DIESEN Athleten betrifft.
//
// ── WARUM ES DAS GIBT (22.12.2026) ─────────────────────────────────────────
//
// Der Neuaufbau schickte jedem Athleten das ganze Dokument: ein Laeufer bekam die Rennserie im
// Motocross, ein Motocross-Fahrer 44'000 Zeichen Gelaende, beide die Quellenliste, die Formeln fuer
// den Kalorienbedarf und wie der Morgenbericht klingen soll. Im Schnitt 120'000 Tokens. Seine
// eigenen Abmachungen standen irgendwo darin, und genau die gingen unter. Fynn: «wir machen es
// dumm».
//
// ── WORAN DIE AUSWAHL HAENGT ───────────────────────────────────────────────
//
// Am Kontext des Athleten selbst: Sportarten aus der Zeile "## Athlet", dazu was in Wettkaempfen,
// Wochenskelett und Anweisungen steht. Viele Regeln sagen ohnehin "Steht im Kontext ein Block X" —
// fehlt der Block, sagen sie nichts. So gilt dieselbe Auswahl fuer jeden Weg in die Planung.
//
// IM ZWEIFEL ALLES: laesst sich die Sportart nicht lesen, bleibt das Dokument ganz. Weggelassen
// wird nur, was benannt ist; ein neues Kapitel im Dokument geht mit, bis jemand es hier eintraegt.
//
// Rein, ohne Importe: lib/frameworkDoc.ts laedt diese Datei.

export type PlanAuswahl = {
  mx: boolean;
  hyrox: boolean;
  fussball: boolean;
  /** Lager, Hoehe, Hitze. */
  lager: boolean;
  /** "nein": keine Einheiten zu Fuss mit Hoehenmeter-Regeln. "grenzen": nur, was fuer jede Fuss-Einheit gilt. "rennen": alles. */
  gelaende: "nein" | "grenzen" | "rennen";
  /** Die Ueberschriften im Kontext: eine Regel zu einem Block, der fehlt, faellt weg. */
  kontext: string;
};

/** Ein Block des Kontexts, von seiner Ueberschrift bis zur naechsten. */
function block(kontext: string, kopf: string): string {
  const a = kontext.indexOf(`\n${kopf}`);
  if (a < 0) return "";
  const b = kontext.indexOf("\n## ", a + 1 + kopf.length);
  return kontext.slice(a, b < 0 ? undefined : b);
}

const MX = /motocross|supercross|enduro|fahrtag|(?<![a-zäöüß])(?:mx|sx)(?![a-zäöüß])|t(?:ö|oe)ff/i;
const HYROX = /hyrox/i;
const FUSSBALL = /fu(?:ss|ß)ball|match|(?<![a-zäöüß])(?:fc|sv)\s/i;
const LAGER = /trainingslager|abklingwoche|h(?:ö|oe)hen(?:lager|training)|hitze(?:training|lager|akklim)/i;
const BERG = /trail|berglauf|skyrace|ultra/i;
/** Die Sportarten, wie sie in der Athletenzeile stehen (lib/framework.ts SPORTS; ein Test haelt beide gleich). */
export const SPORT_LABELS = ["Laufsport", "Radsport", "Mountainbike", "Triathlon", "Hyrox", "Fitness / Allgemein", "Fussball", "Motocross", "Langlauf"] as const;

/** Die Auswahl aus dem Kontext, oder null: dann bleibt alles. */
export function planAuswahlAus(athletenKontext: string): PlanAuswahl | null {
  const k = `\n${athletenKontext}`;
  const athlet = block(k, "## Athlet\n");
  const zeile = athlet.split("\n")[2] ?? "";
  if (!SPORT_LABELS.some((l) => zeile.includes(`, ${l}`))) return null;
  // Die eigenen Angaben, nicht der ganze Kontext: fast jeder Regeltext nennt irgendwo Motocross.
  const eigen = [zeile, block(k, "## Wettkämpfe"), block(k, "## Wochenskelett"), block(k, "## Anweisungen des Athleten"), block(k, "## Makroplan"), athlet.match(/\nZiel: .*/)?.[0] ?? ""].join("\n");
  const gelaende = k.includes("\n## Gelaende-Regeln") || k.includes("\n## Gelaende-Grenzen");
  return {
    mx: MX.test(eigen),
    hyrox: HYROX.test(eigen),
    fussball: FUSSBALL.test(eigen),
    lager: LAGER.test(eigen) || /TRAININGSLAGER "|ABKLINGWOCHE/.test(k),
    gelaende: !gelaende ? "nein" : /\n## Gelaende-Regeln \(Abschnitt 19, gerechnet fuer/.test(k) || BERG.test(eigen) ? "rennen" : "grenzen",
    kontext: k,
  };
}

type Kapitel = { kopf: RegExp; behalten: (a: PlanAuswahl) => boolean };
const nie = () => false;

/**
 * Kapitel, die nicht immer mitgehen. `kopf` trifft die Ueberschriftzeile. Ohne Bedingung stehen
 * nur solche, die keine Planung beschreiben: wie Nachrichten klingen, wie Tagesbedarf und
 * Fluessigkeit gerechnet werden (das tut der Code), Datenquellen, der Geraete-Export, Quellen.
 */
export const KAPITEL: readonly Kapitel[] = [
  { kopf: /^### 0\.4 /, behalten: nie },
  { kopf: /^### 0\.6 /, behalten: nie },
  { kopf: /^### 5\.(?:6|8|9|10|11|12|13) /, behalten: nie },
  { kopf: /^### 6\.5 /, behalten: nie },
  { kopf: /^### 14\.(?:2\.1|3) /, behalten: nie },
  // Den Satz zum Aufwaermen fuer genau dieses Rennen schreibt renntagAuftrag (lib/renntagPlan.ts).
  { kopf: /^### 7\.4 /, behalten: nie },
  { kopf: /^### 9\.1 /, behalten: nie },
  { kopf: /^### 9\.3 Körperkomposition/, behalten: nie },
  { kopf: /^## 17\. /, behalten: nie },
  { kopf: /^### 17\./, behalten: nie },
  { kopf: /^## 18\. /, behalten: nie },
  { kopf: /^### Hyrox/, behalten: (a) => a.hyrox },
  { kopf: /^### Fu(?:ß|ss)ball/, behalten: (a) => a.fussball },
  { kopf: /^### MX /, behalten: (a) => a.mx },
  { kopf: /^### 16\.(?:1|2|3) /, behalten: (a) => a.lager },
  { kopf: /^### 16\.4(?:\.\d+)? /, behalten: (a) => a.mx },
  // 16.5.2 (harte Tage als Kontingent, Streichreihenfolge) gilt fuer jede Planung (R-61) und bleibt.
  { kopf: /^### 16\.5 /, behalten: (a) => a.hyrox },
  { kopf: /^#### 16\.5\.(?:1|3|4|5) /, behalten: (a) => a.hyrox },
  { kopf: /^### 0\.7 /, behalten: (a) => a.gelaende !== "nein" },
  { kopf: /^## 19\. /, behalten: (a) => a.gelaende !== "nein" },
  { kopf: /^### 19\.(?:1|2|7) /, behalten: (a) => a.gelaende !== "nein" },
  { kopf: /^### 19\.(?:3|4|5|6|8|9|10|11|12) /, behalten: (a) => a.gelaende === "rennen" },
];

const nummer = (kopf: string) => /^#{2,4} (\d+(?:\.\d+)*)/.exec(kopf)?.[1] ?? null;

/** Das Dokument ohne die Kapitel, die diesen Athleten nicht betreffen, und ohne ihre Zeilen im Register. */
export function dokumentAuswahl(dokument: string, a: PlanAuswahl): string {
  const teile = dokument.split(/\n(?=#{2,4} )/);
  const weg = new Set<string>();
  const bleiben = teile.filter((t) => {
    const kopf = t.slice(0, t.indexOf("\n") < 0 ? undefined : t.indexOf("\n"));
    const k = KAPITEL.find((x) => x.kopf.test(kopf));
    if (!k || k.behalten(a)) return true;
    const n = nummer(kopf);
    if (n) weg.add(n);
    return false;
  });
  // Zwei Kapitel tragen die Nummer 9.3; faellt nur eines weg, bleibt die Nummer gueltig.
  for (const t of bleiben) {
    const n = nummer(t.split("\n", 1)[0]);
    if (n) weg.delete(n);
  }
  const namen = [a.mx ? MX : null, a.hyrox ? HYROX : null, a.fussball ? /fu(?:ss|ß)ball/i : null].filter((x): x is RegExp => x != null);
  // Eine Registerzeile faellt weg, wenn ALLE Kapitel, auf die sie zeigt, weg sind und sie keine
  // Sportart des Athleten nennt (R-103 zeigt auf Motocross-Kapitel und gilt auch fuer Fussball).
  const zeileBleibt = (l: string) => {
    if (!/^\|\s*R-\d+/.test(l)) return true;
    const spalten = l.split("|").map((x) => x.trim()).filter(Boolean);
    const ziele = (spalten.at(-1) ?? "").match(/\d+(?:\.\d+)*/g) ?? [];
    return ziele.length === 0 || ziele.some((z) => !weg.has(z)) || namen.some((n) => n.test(l));
  };
  return bleiben
    .map((t, i) => (i === 0 ? t.split("\n").filter((l) => /^#/.test(l)).join("\n") : t.split("\n").filter(zeileBleibt).join("\n")))
    .join("\n");
}

/** Regeln der Planung, die nur zu einem Block oder einer Sportart etwas sagen. Der Anfang der Zeile, und wann sie bleibt. */
export const REGELN_NUR_WENN: readonly { anfang: string; behalten: (a: PlanAuswahl) => boolean }[] = [
  { anfang: "- HYROX (", behalten: (a) => a.hyrox },
  { anfang: "- RENN-DIAGNOSTIK UND ZEITBUDGET", behalten: (a) => a.kontext.includes("\n## Renn-Diagnostik") },
  { anfang: "- ARM-PUMP (", behalten: (a) => a.kontext.includes("\n## Arm-Pump-Protokoll") },
  { anfang: "- SESSION-VARIANTEN (", behalten: (a) => a.kontext.includes("\n## Session-Varianten") },
  { anfang: "- PLYOMETRIE (", behalten: (a) => a.kontext.includes("\n## Plyometrie") },
  { anfang: "- GELAENDE (", behalten: (a) => a.gelaende !== "nein" },
  { anfang: "- MX (Motocross)", behalten: (a) => a.mx },
];

export function regelnAuswahl(rahmen: string, a?: PlanAuswahl | null): string {
  if (!a) return rahmen;
  return rahmen
    .split("\n")
    .filter((l) => {
      const r = REGELN_NUR_WENN.find((x) => l.startsWith(x.anfang));
      return !r || r.behalten(a);
    })
    .join("\n");
}
