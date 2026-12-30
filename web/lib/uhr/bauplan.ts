// Die Schrittfolge fuer die Uhr, vom Code aus dem Plantext gebaut (R-135, 25.12.2026): der eine Eingang.
//
//   Ausdauer   lib/uhr/bauplanAusdauer.ts (gelesen von bauplanLesen.ts, geordnet von bauplanRollen.ts)
//   Kraft      lib/uhr/bauplanKraft.ts
//   Dehnen, Yoga, Motocross   hier: da gibt es nichts zu zaehlen
//
// Reicht ein Text nicht fuer eine vollstaendige Schrittfolge, kommt ein Grund zurueck, und wie bisher baut das
// Modell (lib/watchStepGen.ts). Geraten wird nie.
//
// ── MOTOCROSS ────────────────────────────────────────────────────────────────
// Wann eine Moto beginnt und wie lange die Pause dauert, gibt die Strecke vor, nicht die Uhr. Das Modell machte
// aus acht Starts «8×50 m mit 1 Min Pause». Auf der Uhr steht deshalb nur der Rahmen: Aufwaermen, dann die Zeit
// auf der Strecke. Was darin zu tun ist, steht im Text (`nurRahmen`), und der bleibt neben dem Aufbau offen.
//
// Rein, ohne Datenbank.

import type { VorgabeGroesse, WatchSingleStep, WatchSport, WatchStep } from "@/db/schema";
import { sportFamilie } from "../sportFamilie";
import { mitUmlauten } from "../umlaute";
import type { Schwellen } from "./abbildung";
import { baueAusdauer } from "./bauplanAusdauer";
import { baueKraft } from "./bauplanKraft";
import { anzahlNachVorn, bejaht, ERSATZPLAN, gleichLang, leseText, ohneTausender, rx, strichHinterRahmen } from "./bauplanLesen";
import { AUF, nah, wortlaut, zeit } from "./bauplanRollen";
import { aufbereitet, zuLang } from "./schreibweisen";
import { koppelSportarten } from "./koppel";
import { baueKilometer, inKilometern } from "./kilometer";

export type BauplanEingabe = {
  title: string;
  detail: string;
  sport: WatchSport;
  durationMin?: number | null;
  /** Minuten im Zielbereich: entscheidet bei «4–5×5 Min» die Zahl der Wiederholungen. */
  arbeitMin?: number | null;
  schwellen?: Schwellen | null;
  /** Wonach er steuert, wenn er es festgelegt hat. */
  fuehrt?: VorgabeGroesse | null;
};
export type Bauplan =
  | {
      ok: true;
      steps: WatchStep[];
      kurz?: string;
      /** Die Schritte sind nur der Rahmen: was darin zu tun ist, steht im Text (WatchPlan.nurRahmen). */
      nurRahmen?: true;
    }
  | { ok: false; grund: string };

const nein = (grund: string): Bauplan => ({ ok: false, grund });

const DEHNEN = rx("(?<![a-z])(?:stretch|dehn|mobili|beweglichkeit|yoga)");
/** «Mobility + Rumpf», «Athletik leicht (Plyometrie + Mobilität)»: dort stehen Uebungen mit Saetzen. */
const MIT_UEBUNGEN = rx("(?<![a-z])(?:rumpf|core|kraft|stabil|athletik|plyo|gym)");
const LAENGSTER_NAME = 60;
const gross = (s: string): string => s.slice(0, 1).toUpperCase() + s.slice(1);

/** Der Titel als Name eines Schritts: ohne Klammern. */
const alsName = (title: string): string => (wortlaut(title.replace(/\([^()]*\)/g, " ")) || "Training").slice(0, LAENGSTER_NAME).trim();

/** «Fokus Beine, Hüfte und Rücken», «Beine, Hüfte und Waden ruhig halten»: worum es geht, ohne den Grund dahinter. */
function schwerpunkt(detail: string): string | undefined {
  const m = /(?<![a-zäöü])(fokus)(?:\s+auf)?:?\s+([^.;:()]+)/i.exec(detail) ?? /:()\s*([^.;:()]+)/.exec(detail);
  const worte = wortlaut((m?.[2] ?? "").replace(/,?\s+(?:nach|vor|ohne|wegen|weil|damit)(?![a-zäöü])[\s\S]*$/i, ""));
  return worte ? `${m![1] ? "Fokus " : ""}${worte}` : undefined;
}

/** Dehnen und Yoga: ein Block ueber die ganze Zeit. Uebungen, die der Text nicht nennt, kommen nicht dazu. */
function baueDehnen(e: BauplanEingabe): Bauplan {
  const g = leseText(e.detail, false);
  if (g.ungelesen.length) return nein(`Zahl ohne Erklärung: ${g.ungelesen[0]}`);
  if (g.angaben.some((a) => a.n || a.serien)) return nein("Dehnen mit einzelnen Übungen");
  const zeiten = g.angaben.map((a) => zeit(a.mass));
  const dauer = e.durationMin || zeiten[0]?.[0];
  if (!dauer) return nein("keine Dauer");
  const kurz = "Ruhig und ohne Druck: in die Dehnung hineinatmen, nichts erzwingen.";
  // «5 Min ankommen, 15 Min Hüftöffner, 5 Min Entspannung»: jeder Teil mit seiner Zeit und seinem Namen.
  if (zeiten.length > 1 && zeiten.every((z) => z) && nah(zeiten.reduce((a, z) => a + z![0], 0), dauer)) {
    const teile = g.teile.filter((t) => t.angabe).map((t) => ({ min: zeit(t.angabe!.mass)![0], name: gross(wortlaut(`${e.detail.slice(t.ab, t.angabe!.ab)} ${e.detail.slice(t.angabe!.bis, t.bis)}`.replace(/^[\s,;:.]*(?:dann|danach|zuerst|zum schluss|und)\s/i, " "))) }));
    if (teile.some((t) => t.name.length < 4 || t.name.length > LAENGSTER_NAME)) return nein("Dehnen in mehreren Teilen");
    return { ok: true, kurz, steps: teile.map((t) => ({ kind: "single", stepType: "interval", durationMinutes: t.min, description: t.name })) };
  }
  if (zeiten.some((z) => !z || !nah(z[1], dauer))) return nein("Dehnen in mehreren Teilen");
  const name = alsName(e.title.replace(/\s(?:nach|vor|am|zum)\s[\s\S]*$/i, ""));
  const hinweis = schwerpunkt(e.detail);
  return {
    ok: true,
    steps: [{ kind: "single", stepType: "interval", durationMinutes: dauer, description: name, ...(hinweis ? { hinweis } : {}) }],
    kurz,
  };
}

/** «10–15 Min Aufwärmen per leichtem Radfahren»: die Zeit und wie. Je Satzstueck gelesen, damit die Zahlen daneben nicht stoeren. */
function aufwaermen(detail: string): { min: number; wie: string } | null {
  const planB = gleichLang(detail).search(ERSATZPLAN);
  for (const stueck of (planB < 0 ? detail : detail.slice(0, planB)).split(/[.;:,]\s/)) {
    const teil = leseText(stueck, false).teile.find((t) => t.angabe && !t.angabe.n && zeit(t.angabe.mass) && AUF.test(bejaht(t.text)));
    if (!teil) continue;
    const { ab, bis, mass } = teil.angabe!;
    const wie = `${stueck.slice(teil.ab, ab)} ${stueck.slice(bis, teil.bis)}`.replace(/(?:Auf|Ein)w(?:ä|ae)rmen|Warm-?\s?up/i, " ");
    return { min: zeit(mass)![0], wie: gross(wortlaut(wie)) };
  }
  return null;
}

/** Motocross: Aufwaermen, wenn der Text eine Zeit dafuer nennt, danach die Zeit auf der Strecke am Stueck. */
function baueStrecke(e: BauplanEingabe): Bauplan {
  const dauer = e.durationMin;
  if (!dauer) return nein("keine geplante Dauer");
  const auf = aufwaermen(e.detail);
  const steps: WatchSingleStep[] = [];
  if (auf && auf.min <= dauer / 2) steps.push({ kind: "single", stepType: "warmup", durationMinutes: auf.min, ...(auf.wie ? { description: auf.wie } : {}) });
  const davor = steps[0]?.durationMinutes ?? 0;
  return { ok: true, nurRahmen: true, steps: [...steps, { kind: "single", stepType: "interval", durationMinutes: dauer - davor, description: alsName(e.title) }] };
}

const baueText = (e: BauplanEingabe): Bauplan => baueAusdauer({ ...e, detail: anzahlNachVorn(strichHinterRahmen(aufbereitet(e.detail))) });

/** Die Schrittfolge aus dem Text der Planzeile, oder warum er dafuer nicht reicht. */
export function bauePlan(roh: BauplanEingabe): Bauplan {
  if (zuLang(roh.detail)) return nein("Text zu lang");
  // Alte Planzeilen tragen noch die Umschreibung: «2 Uebungen à 3 Saetze» sind «2 Übungen à 3 Sätze».
  const e = { ...roh, title: mitUmlauten(roh.title), detail: ohneTausender(mitUmlauten(roh.detail)) };
  if (koppelSportarten(e.title, e.detail)) return nein("gekoppelte Einheit");
  const titel = gleichLang(e.title);
  switch (e.sport) {
    case "running":
    case "cycling":
    case "swimming":
    case "walking":
    case "hiking":
    case "rowing":
    case "elliptical":
      return (inKilometern(e.sport) ? baueKilometer(e, baueText) : null) ?? baueText(e);
    case "strength":
    case "yoga":
    case "pilates":
    case "other":
      if (DEHNEN.test(titel) && !MIT_UEBUNGEN.test(titel)) return baueDehnen(e);
      if (sportFamilie(e.title) === "mx") return baueStrecke(e);
      return e.sport === "other" ? baueAusdauer({ ...e, detail: aufbereitet(e.detail) }) : baueKraft(e);
    default:
      return baueKraft(e);
  }
}
