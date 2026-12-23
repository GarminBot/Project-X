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
 */
export function mitSportarten(steps: WatchStep[], planSport: WatchSport): WatchStep[] {
  const gueltig = new Set<string>(KOPPEL_SPORTARTEN);
  let bisher: WatchSport = planSport;
  const einzeln = (s: WatchSingleStep): WatchSingleStep => {
    if (s.sport && gueltig.has(s.sport)) bisher = s.sport;
    return { ...s, sport: bisher };
  };
  const voll = steps.map((st): WatchStep => (st.kind === "repeat" ? { ...st, steps: (st.steps ?? []).map(einzeln) } : einzeln(st)));
  const behalte = istKoppel({ sport: planSport, steps: voll });
  const knapp = (s: WatchSingleStep): WatchSingleStep => {
    if (behalte && s.sport !== planSport) return s;
    const kopie = { ...s };
    delete kopie.sport;
    return kopie;
  };
  return voll.map((st) => (st.kind === "repeat" ? { ...st, steps: st.steps.map(knapp) } : knapp(st)));
}
