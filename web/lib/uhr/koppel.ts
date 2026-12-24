// Koppeltraining: eine Einheit, zwei Sportarten — Rad und danach Lauf, oder
// Krafttraining und danach eine Ausfahrt.
//
// ── DER ANLASS (23.12.2026) ────────────────────────────────────────────────
// Eine Planzeile traegt EINE Sportart fuer die Uhr (WatchPlan.sport). Das
// „Krafttraining (Maximalkraft) + Lockere Ausfahrt“ vom 07.11. lag deshalb ganz
// als Rad auf der Uhr: die Kniebeugen als Zeitschritte, ohne Uebung und ohne
// Wiederholungen. Solche Einheiten kommen rund ein- bis zweimal im Monat vor.
//
// ── WAS HIER GILT ──────────────────────────────────────────────────────────
//  - Nur in einer gekoppelten Einheit traegt ein Schritt `sport`, und nur, wenn
//    er von der Sportart der Planzeile abweicht. Jede andere Einheit hat kein
//    solches Feld und bleibt Wort fuer Wort, wie sie war.
//  - Ob eine Einheit gekoppelt ist, liest `koppelSportarten` aus Titel und
//    Beschreibung. Verpasst sie eine, bleibt es beim bisherigen Stand (eine
//    Sportart, alles darin). Meldet sie eine zu viel, bekaeme ein Radtraining
//    ploetzlich einen Kraftteil — deshalb im Zweifel: nein.
//  - Ein Wiederholungsblock hat EINE Sportart (lib/uhr/strukturPruefung.ts
//    schreibt einen gemischten aus).
//  - Kennt ein Geraet nur Trainings mit einer Sportart, faltet
//    lib/uhr/abbildung.ts die Einheit zusammen und sagt es.
//
// REINE FUNKTIONEN: keine Datenbank, kein Netz.

import type { WatchPlan, WatchSingleStep, WatchSport, WatchStep } from "@/db/schema";
import { sportFamilie, type SportFamilie } from "../sportFamilie";

/** Die Sportarten, aus denen eine gekoppelte Einheit besteht. */
export const KOPPEL_SPORTARTEN = ["swimming", "cycling", "running", "strength"] as const satisfies readonly WatchSport[];
export type KoppelSportart = (typeof KOPPEL_SPORTARTEN)[number];

/** So heisst ein Teil fuer den Athleten — auf der Uhr, im Aufbau und in Meldungen. */
export const TEIL_NAME: Record<KoppelSportart, string> = { swimming: "Schwimmen", cycling: "Rad", running: "Lauf", strength: "Kraft" };
export const teilName = (sport: WatchSport): string | null => TEIL_NAME[sport as KoppelSportart] ?? null;
/** „Rad: Einrollen“ — so heisst ein Schritt, der in einem Krafttraining nur mitlaeuft (alsEinSport, lib/uhr/abbildung.ts). Eine Uebung ist er nicht. */
export const laeuftNurMit = (name: string): boolean => /^(?:Schwimmen|Rad|Lauf)(?::|$)/.test(name);

// ── ERKENNEN ────────────────────────────────────────────────────────────────

const AUS_FAMILIE: Partial<Record<SportFamilie, KoppelSportart>> = { schwimmen: "swimming", rad: "cycling", lauf: "running", kraft: "strength" };

/**
 * Benennen einen Teil der Einheit, stehen aber nicht in lib/sportFamilie.ts.
 * Dort hinein gehoeren sie nicht: eine „MX-Ausfahrt“ waere sonst gemischt.
 */
const DAZU: [RegExp, KoppelSportart][] = [
  [/^ausfahrt(?:en)?$/, "cycling"],
  [/^(?:rumpf[a-zäöü]*|(?:maximal|schnell|griff)kraft|kraftübungen|kraftuebungen)$/, "strength"],
];
/** Nennen eine Sportart, ohne ein Teil zu sein: „Kraft für Radfahrer“, „Kraftausdauer (K3)“ auf dem Rad. */
const KEIN_TEIL = /(?:fahrer|läufer|laeufer|schwimmer)(?:in|innen|n|s)?$|spezifisch|^kraft(?:ausdauer|intervall|einsatz)/;

/** Die Sportarten in einem Text, in der Reihenfolge ihres Auftretens. `fremd`: eine, die es als Teil nicht gibt (MX, Ski, Fussball). */
function sportartenIn(text: string): { arten: KoppelSportart[]; fremd: boolean } {
  const arten: KoppelSportart[] = [];
  let fremd = false;
  // „Kraft-Ausdauer“ ist dasselbe Wort wie „Kraftausdauer“.
  for (const wort of text.toLowerCase().replace(/kraft-\s?(?=ausdauer)/g, "kraft").split(/[^a-zäöüß0-9]+/)) {
    if (!wort || KEIN_TEIL.test(wort)) continue;
    const familie = sportFamilie(wort);
    const art = DAZU.find(([re]) => re.test(wort))?.[1] ?? (familie ? AUS_FAMILIE[familie] : undefined);
    if (art) {
      if (!arten.includes(art)) arten.push(art);
    } else if (familie) fremd = true;
  }
  return { arten, fremd };
}

/** Trennt die Teile im Titel. Ein Schraegstrich nicht („Lauf/Rad locker“ ist eine Wahl), und „mit“ auch nicht („Rad mit Kraftblöcken“). */
const VERBINDER = /\s*(?:\+|&|→|->)\s*|\s+(?:und|plus|dann|danach|anschlie(?:ss|ß)end|gefolgt von)\s+/i;

/** Sagt ausdruecklich, dass zwei Sportarten zusammengehoeren. „Entkopplung“ (Puls gegen Tempo) trifft es nicht. */
const KOPPELWORT =
  /\bkopp(?:el|lungs)[-\s]?(?:training|einheit|session|workout|tag|block)|\bkoppel\b|\bgekoppelte[rsnm]?\s+(?:einheit|training|session)|\bbrick\b|\bmultisport|\b(?:dua|tria|aqua)thlon-?\s?(?:simulation|probe)/i;
/** In der Beschreibung nur am Anfang eines Satzes: „Beine schonen fürs Koppeltraining“ meint eine andere Einheit. */
const KOPPELSATZ = new RegExp(`(?:^|[.!?\\n]\\s*)(?:${KOPPELWORT.source})`, "i");
/** Der Lauf direkt nach dem Rad. */
const KOPPELLAUF = /(?<!\b(?:kein|keinen|ohne)\s(?:\w+\s)?)\bkoppell(?:auf|äufe|aeufe)/i;

/**
 * Die Sportarten einer gekoppelten Einheit in der Reihenfolge, in der sie
 * genannt sind — oder null, wenn es eine gewoehnliche Einheit ist.
 *
 *   1. Der TITEL nennt sie nebeneinander: „Rad-Grundlage + Rumpf/Athletik“,
 *      „Kraft und lockeres Rad“. Jeder Teil muss genau eine Sportart nennen;
 *      „Rad oder Lauf + Kraft“ laesst offen, was gemeint ist.
 *   2. Ein KOPPELWORT steht im Titel oder beginnt einen Satz der Beschreibung,
 *      und beide zusammen nennen zwei Sportarten.
 *   3. Ein KOPPELLAUF haengt an einer Einheit, deren Titel eine andere Sportart
 *      nennt. „Koppellauf“ allein ist der zweite Termin des Tages, ein Lauf.
 *
 * Die Reihenfolge der AUSFUEHRUNG steht oft erst in der Beschreibung („erst Rad,
 * dann Kraft“) — die liest das Modell, das die Schritte baut.
 */
export function koppelSportarten(title: string | null | undefined, detail?: string | null): KoppelSportart[] | null {
  const t = (title ?? "").trim();
  if (!t) return null;
  const ganz = sportartenIn(t);
  if (ganz.fremd) return null;

  const teile = t.split(VERBINDER).map((teil) => sportartenIn(teil).arten);
  if (teile.every((arten) => arten.length <= 1)) {
    const genannt = [...new Set(teile.flat())];
    if (genannt.length > 1) return genannt;
  }

  const text = (detail ?? "").trim();
  if (KOPPELWORT.test(t) || KOPPELSATZ.test(text)) {
    const genannt = sportartenIn(`${t} ${text}`).arten;
    if (genannt.length > 1) return genannt;
  }
  if (KOPPELLAUF.test(`${t} ${text}`)) {
    const davor = ganz.arten.filter((a) => a !== "running");
    if (davor.length > 0) return [...davor, "running"];
  }
  return null;
}

// ── DIE TEILE EINER SCHRITTFOLGE ────────────────────────────────────────────

type MitSport = Pick<WatchPlan, "sport" | "steps">;

/** Die Sportart, in der ein Schritt ausgefuehrt wird. Ein Block hat die seiner Schritte. */
export function sportDesSchritts(step: WatchStep, planSport: WatchSport): WatchSport {
  if (step.kind === "repeat") return step.steps?.[0]?.sport ?? planSport;
  return step.sport ?? planSport;
}

/** Hat diese Schrittfolge Schritte in mehr als einer Sportart? */
export function istKoppel(plan: MitSport): boolean {
  const arten = new Set<WatchSport>();
  for (const st of plan.steps ?? []) {
    for (const s of st.kind === "repeat" ? (st.steps ?? []) : [st]) arten.add(s.sport ?? plan.sport);
  }
  return arten.size > 1;
}

export type Abschnitt = { sport: WatchSport; steps: WatchStep[] };

/**
 * Die Teile der Einheit in ihrer Reihenfolge: aufeinanderfolgende Schritte
 * derselben Sportart. Eine gewoehnliche Einheit ist genau ein Abschnitt mit
 * ihrer eigenen Schrittliste.
 */
export function abschnitte(plan: MitSport): Abschnitt[] {
  if (!istKoppel(plan)) return [{ sport: plan.sport, steps: plan.steps ?? [] }];
  const teile: Abschnitt[] = [];
  for (const step of plan.steps) {
    const sport = sportDesSchritts(step, plan.sport);
    const letzter = teile[teile.length - 1];
    if (letzter?.sport === sport) letzter.steps.push(step);
    else teile.push({ sport, steps: [step] });
  }
  return teile;
}

/**
 * Raeumt die Sportarten auf, die das Modell je Schritt geliefert hat: fehlt eine,
 * gilt die des Schritts davor; was der Planzeile entspricht, faellt weg. Steht
 * ueberall dieselbe, ist es keine gekoppelte Schrittfolge, und keine bleibt.
 *
 * Eine Pause hat keine eigene Sportart: sie gehoert zu dem, was davor steht (im
 * Block zu den anderen Schritten). Sonst schaltete die Uhr fuer eine Satzpause um.
 */
export function mitSportarten(steps: WatchStep[], planSport: WatchSport): WatchStep[] {
  const gueltig = new Set<string>(KOPPEL_SPORTARTEN);
  let bisher: WatchSport = planSport;
  const genannt = (s: WatchSingleStep | undefined) => (s && s.stepType !== "rest" && s.sport && gueltig.has(s.sport) ? s.sport : null);
  const einzeln = (s: WatchSingleStep): WatchSingleStep => {
    bisher = genannt(s) ?? bisher;
    return { ...s, sport: bisher };
  };
  const voll = steps.map((st): WatchStep => {
    if (st.kind !== "repeat") return einzeln(st);
    const kinder = st.steps ?? [];
    if (kinder[0]?.stepType === "rest") bisher = genannt(kinder.find((k) => genannt(k))) ?? bisher;
    return { ...st, steps: kinder.map(einzeln) };
  });
  const behalte = istKoppel({ sport: planSport, steps: voll });
  const knapp = (s: WatchSingleStep): WatchSingleStep => {
    if (behalte && s.sport !== planSport) return s;
    const kopie = { ...s };
    delete kopie.sport;
    return kopie;
  };
  return voll.map((st) => (st.kind === "repeat" ? { ...st, steps: st.steps.map(knapp) } : knapp(st)));
}

// ── DER AUSKLANG ────────────────────────────────────────────────────────────
// GEMESSEN (23.12.2026, erste Probe mit dem echten Modell): bei „direkt danach
// 15 Min Koppellauf und 5 Min austraben“ trug das Austraben wieder Rad, mit
// 80-130 Watt. Die Uhr haette fuer die letzten fuenf Minuten zurueckgeschaltet.

const AUSKLANG: Record<string, KoppelSportart> = {
  traben: "running",
  laufen: "running",
  joggen: "running",
  rollen: "cycling",
  fahren: "cycling",
  radeln: "cycling",
  schwimmen: "swimming",
};
/** Die Sportart des letzten Ausklangs in einem Text: „austraben“ ist der Lauf, „ausrollen“ das Rad. */
function ausklangIn(text: string | null | undefined): KoppelSportart | null {
  const treffer = [...(text ?? "").toLowerCase().matchAll(/(?<![a-zäöüß])aus(traben|laufen|joggen|rollen|fahren|radeln|schwimmen)(?![a-zäöüß])/g)];
  return treffer.length > 0 ? AUSKLANG[treffer[treffer.length - 1][1]] : null;
}
const schritteVon = (st: WatchStep): WatchSingleStep[] => (st.kind === "repeat" ? (st.steps ?? []) : [st]);

/**
 * Ein Teil, der zu einer schon beendeten Sportart zurueckkehrt, ohne dass dort
 * noch trainiert wird, samt dem Teil davor — oder null. Nennt der Text den
 * Ausklang selbst („Kraft, danach 10 Min ausrollen“), stimmt die Rueckkehr am
 * Schluss. Dehnen nach dem Lauf gehoert zur Kraft und ist auch keine.
 */
export function leereRueckkehr(plan: MitSport, text: string | null | undefined): { teil: Abschnitt; davor: Abschnitt; amSchluss: boolean } | null {
  const teile = abschnitte(plan);
  for (let i = 2; i < teile.length; i++) {
    const teil = teile[i];
    const amSchluss = i === teile.length - 1;
    if (teil.sport === "strength" || !teile.slice(0, i - 1).some((t) => t.sport === teil.sport)) continue;
    if (teil.steps.flatMap(schritteVon).some((s) => s.stepType === "interval")) continue;
    if (amSchluss && ausklangIn(text) === teil.sport) continue;
    return { teil, davor: teile[i - 1], amSchluss };
  }
  return null;
}

/**
 * Legt den Ausklang zu dem Teil, nach dem er steht, wenn der Text ihn so nennt.
 * Ein Watt- oder Tempoziel der anderen Sportart faellt dabei weg, der Puls
 * bleibt. Laesst der Text es offen, bleibt die Schrittfolge, und die Pruefung
 * fragt das Modell noch einmal (bewerteEntwurf, lib/watchStepGen.ts).
 */
export function mitAusklang(steps: WatchStep[], planSport: WatchSport, text: string | null | undefined): WatchStep[] {
  const r = leereRueckkehr({ sport: planSport, steps }, text);
  if (!r?.amSchluss || ausklangIn(text) !== r.davor.sport) return steps;
  // Sagt der Schritt selbst etwas anderes („Ausrollen“), ist der Widerspruch groesser als die Sportart.
  if (r.teil.steps.flatMap(schritteVon).some((s) => (ausklangIn(s.description) ?? r.davor.sport) !== r.davor.sport)) return steps;
  const betroffen = new Set(r.teil.steps);
  const um = (s: WatchSingleStep): WatchSingleStep => {
    const neu: WatchSingleStep = { ...s, sport: r.davor.sport };
    if (r.davor.sport === planSport) delete neu.sport;
    if (neu.target && neu.target.type !== "heart_rate") delete neu.target;
    return neu;
  };
  return steps.map((st) => (!betroffen.has(st) ? st : st.kind === "repeat" ? { ...st, steps: st.steps.map(um) } : um(st)));
}
