// Eine Schrittfolge als eine Zeile, damit ein Test sie neben ihrem Text lesen laesst (tests/uhrBauplan*.test.mjs):
//
//   auf 12 [6:00-6:10] | 4x(5 «170-180 Schritte/min», P 3 «Traben») | 39 «Gleichmässig» | aus 5
//
// Zeiten ab einer Minute in Minuten, darunter in Sekunden («20s»), Strecken in Metern («400m»), Ziele in eckigen
// Klammern (Tempo, «bpm», «W»). «P» ist eine Pause, «R» eine Satzpause.

import { gegenprobe } from "../lib/uhr/gegenprobe.ts";
import { falscheZiele } from "../lib/uhr/gegenprobeZiele.ts";
import { AUSDAUER, geschaetzteMinuten } from "../lib/uhr/strukturPruefung.ts";

/**
 * Was die zweite Lesung an einer Schrittfolge auszusetzen hat, eine Zeile je Fund. Ein Fehlalarm ist so schlimm wie eine
 * Luecke: Er verwirft auch die richtige Schrittfolge, und auf der Uhr steht wieder nur ein Block.
 */
export function zweiteLesung({ detail, sport, durationMin, steps, schwellen, nurRahmen }) {
  // Beim Motocross steht mit Absicht nur der Rahmen auf der Uhr.
  if (nurRahmen) return [];
  // Langlauf und alles, was die Uhr nicht als eigene Sportart kennt, prueft die App genauso (lib/uhr/strukturPruefung.ts).
  if (!AUSDAUER.has(sport) && sport !== "other") return [];
  const p = gegenprobe(detail, steps, { durationMin, gesamtMin: geschaetzteMinuten({ sport, steps }, schwellen), sport });
  return [...["fehlt", "offen", "erfunden", "verschoben", "unklar"].flatMap((art) => p[art].map((x) => `${art}: ${x}`)), ...[...falscheZiele(detail, steps, schwellen).values()].map((x) => `Ziel: ${x}`)];
}

const ART = { warmup: "auf ", cooldown: "aus ", recovery: "P ", rest: "R ", interval: "" };
const zahl = (x) => String(Math.round(x * 100) / 100);
const tempo = (m) => `${Math.floor(m + 1e-9)}:${String(Math.round((m % 1) * 60) % 60).padStart(2, "0")}`;

function einer(s) {
  if (s.kind === "repeat") return `${s.iterations}x(${s.steps.map(einer).join(", ")})`;
  const mass = s.distanceMeters != null ? `${s.distanceMeters}m` : s.durationMinutes < 1 ? `${Math.round(s.durationMinutes * 60)}s` : zahl(s.durationMinutes);
  const t = s.target;
  const ziel = !t ? "" : t.type === "pace" ? ` [${tempo(t.min)}-${tempo(t.max)}]` : ` [${t.min}-${t.max} ${t.type === "power" ? "W" : "bpm"}]`;
  const kraft = `${s.reps != null ? ` ${s.reps}Wdh` : ""}${s.gewichtKg != null ? ` ${s.gewichtKg}kg` : ""}`;
  const name = s.description ? ` «${s.description}»` : "";
  return `${ART[s.stepType]}${mass}${kraft}${ziel}${name}${s.hinweis ? ` {${s.hinweis}}` : ""}`;
}
export const kurzform = (steps) => steps.map(einer).join(" | ");

// ── Zurueck: aus der einen Zeile die Schritte ───────────────────────────────

const TYP = { "auf ": "warmup", "aus ": "cooldown", "P ": "recovery", "R ": "rest" };
const EINER = /^(auf |aus |P |R )?(\d+(?:\.\d+)?)(m|s)?(?: \[(\d+(?::\d\d)?)-(\d+(?::\d\d)?)(?: (W|bpm))?\])?(?: «([^»]*)»)?$/;
const wert = (x) => (x.includes(":") ? Number(x.split(":")[0]) + Number(x.split(":")[1]) / 60 : Number(x));

function schritt(t) {
  const m = EINER.exec(t.trim());
  if (!m) throw new Error(`Nicht lesbar: «${t}»`);
  const [, art, laenge, einheit, von, bis, groesse, name] = m;
  return {
    kind: "single",
    stepType: TYP[art] ?? "interval",
    ...(einheit === "m" ? { distanceMeters: Number(laenge) } : { durationMinutes: einheit === "s" ? Number(laenge) / 60 : Number(laenge) }),
    ...(von ? { target: { type: groesse === "W" ? "power" : groesse === "bpm" ? "heart_rate" : "pace", min: wert(von), max: wert(bis) } } : {}),
    ...(name ? { description: name } : {}),
  };
}
/** «auf 10 | 3x(5 [200-210 W] «Zügig», P 2) | aus 10» als Schrittfolge. */
export const ausKurzform = (zeile) =>
  zeile.split(" | ").map((t) => {
    const r = /^(\d+)x\((.*)\)$/.exec(t);
    return r ? { kind: "repeat", iterations: Number(r[1]), steps: r[2].match(/(?:«[^»]*»|\[[^\]]*\]|[^,«[])+/g).map(schritt) } : schritt(t);
  });
