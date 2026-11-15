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
 * KEIN Import: das Modul soll aus lib/plan.ts, den Tests und der Achse
 * gleichermassen benutzbar sein, ohne einen Zyklus zu riskieren.
 */

export type SportFamilie = "lauf" | "rad" | "schwimmen" | "kraft" | "fussball" | "ski" | "mx" | "sonst";

/**
 * Reihenfolge ist Absicht: "Langlauf" ist Ski, nicht Lauf, und "MX-Kraft-
 * ausdauer" soll am "mx" haengen bleiben, bevor "kraft" zaehlt. Geprueft wird
 * je TOKEN (an Nicht-Buchstaben getrennt), nicht im Fliesstext — "Grundlage"
 * enthaelt "run", und genau daran ist eine erste Fassung gescheitert.
 */
const FAMILIEN: [SportFamilie, RegExp][] = [
  // Rollski (auch Rollerski) ist das Sommertraining des Langlaufs (25.10.2026).
  ["ski", /^(ski\w*|langlauf|skating|skitour\w*|rollski\w*|rollerski\w*)$/],
  ["mx", /^(mx|motocross|moto\w*|enduro)$/],
  // "Matchli" ist das Schweizer Wort fuer ein lockeres Spiel — als fester Termin ein harter Tag (lib/harteTage.ts).
  ["fussball", /^(fussball\w*|fußball\w*|soccer|football|match|matchli|meisterschaftsmatch)$/],
  ["schwimmen", /^(schwimm\w*|swim\w*)$/],
  ["rad", /^(rad|rad\w+|velo\w*|ride|rides|cycling|bike|biking|ebike|mtb|gravel|zwift|rennrad|rolle|rollentrainer|mywhoosh)$/],
  ["kraft", /^(kraft\w*|strength|gym|core|stabi\w*|athletik|hanteln|plank\w*)$/],
  ["lauf", /^(lauf\w*|läufe|laeufe|\w*lauf|running|run|runs|jog\w*|longrun|trail\w*|shakeout)$/],
];

// Abkuerzungen, die im Freitext haeufig sind und sonst untergingen.
const ALIAS: Record<string, string> = {
  "z1/z2": "", // Zonen sagen nichts ueber die Sportart
};

function tokens(text: string): string[] {
  return text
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
    for (const t of tokens(h)) {
      const treffer = FAMILIEN.find(([, re]) => re.test(t));
      if (treffer) gefunden.add(treffer[0]);
    }
  }
  if (gefunden.size === 0) return null;
  if (gefunden.size > 1) return "sonst";
  return [...gefunden][0];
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
export function passtZurEinheit(plan: SportFamilie | null, aktivitaet: SportFamilie | null): boolean {
  if (!plan || !aktivitaet || plan === "sonst" || aktivitaet === "sonst") return true;
  return plan === aktivitaet;
}
