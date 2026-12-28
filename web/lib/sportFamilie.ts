/**
 * Zu welcher Sportart-Familie eine Einheit gehoert — grob, aber verlaesslich.
 *
 * DER ANLASS: der Soll-Ist-Abgleich (lib/plan.ts comparePlanToActual) ordnete
 * Aktivitaeten einer geplanten Einheit allein ueber das DATUM zu. Am 02.09.
 * stand "Alles gemacht heute" auf dem Dashboard, weil die Radfahrt vom Morgen
 * als das geplante Krafttraining gezaehlt wurde. Eine Radfahrt IST kein
 * Krafttraining — aber die Zuordnung konnte das nicht sehen.
 *
 * Hier wird nichts gerechnet, nur benannt. Aus Titel, Typ (Garmin: "cycling",
 * Strava: "Rad") und Sportart der Uhr entsteht eine Familie. Zwei Familien
 * passen zusammen, wenn sie gleich sind — oder wenn eine von beiden gar nicht
 * bestimmbar ist. Ein "other" von Garmin sperrt also nichts, ein klarer
 * Widerspruch (kraft gegen rad) schon.
 *
 * KEIN Import ausser lib/ersatzTitel.ts (das selbst keinen hat): das Modul soll aus
 * lib/plan.ts, den Tests und der Achse gleichermassen benutzbar sein, ohne einen
 * Zyklus zu riskieren.
 */

import { ohneMxErsatz } from "./ersatzTitel";

export type SportFamilie = "lauf" | "rad" | "schwimmen" | "kraft" | "fussball" | "ski" | "mx" | "sonst";

/** So heisst eine Einheit dieser Familie als Planzeile: an diesem Titel erkennt sie jede Pruefung. */
export const TITEL_DER_FAMILIE: Partial<Record<SportFamilie, string>> = { lauf: "Lauf", rad: "Rad", schwimmen: "Schwimmen", fussball: "Fussball", mx: "Motocross", kraft: "Kraft" };

/**
 * Reihenfolge ist Absicht: "Langlauf" ist Ski, nicht Lauf, und "MX-Kraft-
 * ausdauer" soll am "mx" haengen bleiben, bevor "kraft" zaehlt. Geprueft wird
 * je TOKEN (an Nicht-Buchstaben getrennt), nicht im Fliesstext — "Grundlage"
 * enthaelt "run", und genau daran ist eine erste Fassung gescheitert.
 *
 * ".*" statt "\w*": ein Token hat ohnehin nur Buchstaben und Ziffern, und "\w" kennt
 * keinen Umlaut — "Huegellauf" war ein Lauf, "Hügellauf" nicht (25.12.2026).
 */
const FAMILIEN: [SportFamilie, RegExp][] = [
  // Rollski (auch Rollerski) ist das Sommertraining des Langlaufs (25.10.2026).
  ["ski", /^(ski.*|langlauf|skating|skitour.*|rollski.*|rollerski.*)$/],
  ["mx", /^(mx|motocross|moto.*|enduro)$/],
  // "Matchli" ist das Schweizer Wort fuer ein lockeres Spiel — als fester Termin ein harter Tag (lib/harteTage.ts).
  ["fussball", /^(fussball.*|fußball.*|soccer|football|match|matchli|meisterschaftsmatch)$/],
  ["schwimmen", /^(schwimm.*|swim.*)$/],
  ["rad", /^(rad|rad.+|velo.*|ride|rides|cycling|bike|biking|ebike|mtb|gravel|zwift|rennrad|rolle|rollentrainer|mywhoosh)$/],
  ["kraft", /^(kraft.*|strength|gym|core|stabi.*|athletik|hanteln|plank.*)$/],
  ["lauf", /^(lauf.*|läufe|laeufe|.*lauf|running|run|runs|jog.*|longrun|trail.*|shakeout)$/],
];

// Abkuerzungen, die im Freitext haeufig sind und sonst untergingen.
const ALIAS: Record<string, string> = {
  "z1/z2": "", // Zonen sagen nichts ueber die Sportart
};

/**
 * Kennungen der Uhr, in denen ein Wort etwas anderes heisst als im Plan. Gilt nur
 * fuer den GANZEN Hinweis, nie fuer ein Wort in einem Titel: "skating" ist im Plan
 * Langlauf, auf der Uhr Inline oder Eis; "football" ist dort American Football;
 * "enduro_mtb" ist ein Mountainbike, kein Motorrad. null heisst: keine unserer
 * Familien, wie bei jeder anderen Sportart, die wir nicht planen.
 */
const UHR_KENNUNG: Record<string, SportFamilie | null> = {
  inline_skating: null,
  skating_ws: null,
  american_football: null,
  enduro_mtb: "rad",
  e_enduro_mtb: "rad",
};

function tokens(text: string): string[] {
  // «Harte Intervalle – MX-Ersatz» sagt, welche Sportart NICHT stattfindet.
  return ohneMxErsatz(text)
    .toLowerCase()
    .replace(/[‐-―]/g, "-")
    .split(/[^a-zäöüß0-9]+/)
    .map((t) => ALIAS[t] ?? t)
    .filter(Boolean);
}

/**
 * Familie aus beliebig vielen Hinweisen (Titel, Typ, Uhr-Sportart, …).
 *
 *   - genau EINE Familie erkannt  -> diese
 *   - mehrere ("Rad + Kraft")     -> "sonst" — eine gemischte Einheit passt zu allem
 *   - keine                       -> null   — unbekannt, sperrt nichts
 */
export function sportFamilie(...hinweise: (string | null | undefined)[]): SportFamilie | null {
  const gefunden = new Set<SportFamilie>();
  for (const h of hinweise) {
    if (!h) continue;
    // «Inline Skating» als Sportart im Profil meint dasselbe wie die Kennung "inline_skating".
    const kennung = h.trim().toLowerCase().replace(/[\s-]+/g, "_");
    if (Object.hasOwn(UHR_KENNUNG, kennung)) {
      const familie = UHR_KENNUNG[kennung];
      if (familie) gefunden.add(familie);
      continue;
    }
    for (const t of tokens(h)) {
      const treffer = FAMILIEN.find(([, re]) => re.test(t));
      if (treffer) gefunden.add(treffer[0]);
    }
  }
  // «VO2max auf dem Peloton» ist ein Rad, solange nichts anderes dasteht: das Laufband und der Kraftkurs heissen auch so.
  if (gefunden.size === 0) return hinweise.some((h) => h != null && tokens(h).includes("peloton")) ? "rad" : null;
  if (gefunden.size > 1) return "sonst";
  return [...gefunden][0];
}

/**
 * Sportarten ohne eigene Familie, die ein Titel oder die Kennung der Uhr sicher nennt. Der Anlass (26.12.2026):
 * ein Schwellenlauf galt als gemacht, weil an dem Tag gerudert wurde; «unbekannt» passte zu allem. Seit eine
 * Zweitsportart ein freies Wort sein darf, steht so etwas jede Woche im Plan.
 *
 * Nur Worte, die nichts anderes heissen. Gehen, Wandern, Yoga, Mobility und Stretching fehlen mit Absicht: damit
 * ersetzt oder ergaenzt man eine Einheit (Geh-Lauf-Wechsel, Stabi mit Mobility), und im Zweifel sperrt der Abgleich
 * nichts. "stair climbing" ist der Treppensteiger, kein Klettern.
 */
const WEITERE: [string, RegExp][] = [
  ["rudern", / (ruder\S*|rowing) /],
  ["tennis", / (tennis\S*|tischtennis\S*) /],
  ["padel", / (padel\S*|paddelball) /],
  ["squash", / squash\S* /],
  ["badminton", / badminton\S* /],
  ["klettern", / (kletter\S*|boulder\S*|(indoor|rock) climbing) /],
  ["hockey", / (\S*hockey\S*|floorball) /],
  ["handball", / handball\S* /],
  ["volleyball", / (volleyball\S*|beachvolley\S*) /],
  ["basketball", / basketball\S* /],
  ["golf", / golf\S* /],
  ["paddeln", / (paddeln|kanu\S*|kajak\S*|kayaking|canoeing|sup|paddling|paddleboarding) /],
];

/**
 * Die Sportart einer Einheit fuer den Abgleich geplant gegen gemacht: ihre Familie, sonst eine der weiteren.
 * Beides zusammen («Rudern oder locker laufen») ist gemischt und passt zu allem; in einem Krafttitel ist
 * «Rudern» eine Uebung.
 */
export function sportDerEinheit(...hinweise: (string | null | undefined)[]): string | null {
  const familie = sportFamilie(...hinweise);
  if (familie === "kraft" || familie === "sonst") return familie;
  const text = hinweise.map((h) => ` ${tokens(h ?? "").join(" ")} `).join("");
  const weitere = WEITERE.filter(([, re]) => re.test(text)).map(([name]) => name);
  if (weitere.length === 0) return familie;
  return familie || weitere.length > 1 ? "sonst" : weitere[0];
}

/** Uhr-Sportart (watchPlan.sport) in einen Hinweis-Text, den sportFamilie versteht. */
export function watchSportHinweis(sport: string | null | undefined): string | null {
  if (!sport) return null;
  const s = sport.toLowerCase();
  if (s === "strength") return "kraft";
  if (s === "other") return null;
  return s; // running, cycling, swimming — die Muster kennen sie
}

/** Passt eine Aktivitaet zu einer geplanten Einheit? Unbekannt oder gemischt passt immer. */
export function passtZurEinheit(plan: string | null, aktivitaet: string | null): boolean {
  if (!plan || !aktivitaet || plan === "sonst" || aktivitaet === "sonst") return true;
  return plan === aktivitaet;
}
