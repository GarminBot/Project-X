// Die geplante Dauer einer Planzeile stimmt mit dem Ablauf in ihrem Text ueberein (R-135, 29.12.2026).
//
// ── DER ANLASS ───────────────────────────────────────────────────────────────
// Kurze Intervalle auf dem Rad, im Chat gesetzt: Einrollen, 3 Serien à 13×30/15 s, Ausrollen, zusammen 53
// Minuten. In der Planzeile und im Text standen 33. Auf der Uhr galt jeder richtige Ablauf als zu lang, am Ende
// lag dort nur ein Block ueber 33 Minuten. Seit dem 29.12.2026 steht auf der Uhr der Ablauf aus dem Text. Falsch
// blieb die Zahl daneben: auf /plan, in den Wochenminuten, in jeder Pruefung, die mit ihr rechnet.
//
// Gemessen am Planprotokoll seit dem 23.12.2026, ausgeschriebene Ausdauer-Einheiten: der Planlauf lag in 103 von
// 103 Faellen hoechstens fuenf Minuten daneben, der Coach im Chat in 3 von 18 darueber. Ein Modell rechnet
// Serien, Wiederholungen und Pausen im Kopf zusammen. Der Code liest sie ohnehin fuer die Uhr, also zaehlt er.
//
// ── DIE REGEL ────────────────────────────────────────────────────────────────
//   - Nennt der Text jeden Teil mit seiner Zeit, ist die Dauer deren Summe. Nennt er nur einen Teil («danach
//     locker auslaufen»), dauert die Einheit mindestens so lange wie die Teile, die dastehen.
//   - Bis fuenf Minuten oder zehn Prozent daneben ist gerundet, nicht falsch.
//   - Was der Code nur annimmt, macht keine Dauer falsch: «10×30 s hoch, locker zurueck» nennt keine Pause, und
//     nach der letzten Wiederholung kommt keine mehr.
//   - Wer nur die Dauer aendert, meint eine kuerzere oder laengere Einheit: geht der Text nicht mit, sagt es
//     `nurDauerGeaendert`, und das Werkzeug fragt nach dem neuen Ablauf (lib/planEditTool.ts).
//
// Nur Ausdauer: eine Krafteinheit nennt Saetze, ihre Dauer ist geschaetzt (14 von 140 echten haetten sonst eine
// andere). Ein Rennen, ein fester Termin und ein Ruhetag haben ihre Dauer von woanders.
//
// Rein, ohne Datenbank.

import type { WatchSingleStep, WatchSport, WatchStep } from "@/db/schema";
import { sessionTypAusText } from "./gating";
import { mitDauer } from "./kuerzen";
import { sportFamilie } from "./sportFamilie";
import { bauePlan } from "./uhr/bauplan";
import { gegenprobe, massVon, mengenImText, trifft } from "./uhr/gegenprobe";
import { AUSDAUER, geschaetzteMinuten, giltDerText } from "./uhr/strukturPruefung";

export type DauerZeile = {
  title: string;
  detail: string;
  durationMin?: number | null;
  arbeitMin?: number | null;
  sessionTyp?: string | null;
  /** Die Sportart auf der Uhr, wie sie der Planer und der Chat nennen. Ohne sie zaehlt die gespeicherte, dann der Titel. */
  watchSport?: string | null;
  watchPlan?: { sport?: string | null } | null;
};

const OHNE_ABLAUF: ReadonlySet<string> = new Set(["wettkampf", "fix", "ruhe", "kraft"]);
const SPORT_DER_FAMILIE: Record<string, WatchSport | undefined> = { lauf: "running", rad: "cycling" };

/** Bis hierhin sind zwei Dauern dieselbe, nur gerundet. */
export const gleichLange = (a: number, b: number): boolean => Math.abs(a - b) <= Math.max(5, 0.1 * Math.max(a, b));

function ausdauerSport(z: DauerZeile): WatchSport | null {
  if (OHNE_ABLAUF.has(z.sessionTyp ?? sessionTypAusText(z.title, z.detail))) return null;
  const sport = ((z.watchSport ?? z.watchPlan?.sport) as WatchSport | null | undefined) ?? SPORT_DER_FAMILIE[sportFamilie(z.title) ?? ""];
  return sport && AUSDAUER.has(sport) ? sport : null;
}

/**
 * Wie lange der Ablauf im Text dauert, in ganzen Minuten.
 *
 *   ganz     jeder Teil steht mit seiner Zeit da
 *   minuten  sonst mindestens so viel: die Teile, die dastehen
 *
 * `null`, wenn der Text dafuer nicht reicht: keine Ausdauer, Strecken statt Zeiten, ein Ablauf, den der Code nicht
 * liest. Dazu gehoert auch einer, neben dem noch etwas steht («Danach 20 Min dehnen»).
 */
export function ablaufDauer(z: DauerZeile): { minuten: number; ganz: boolean } | null {
  const a = leseAblauf(z);
  return a && { minuten: a.minuten, ganz: a.ganz };
}
/** Dazu `mindestens`: ohne die Pausen, die nur der Code annimmt. */
function leseAblauf(z: DauerZeile): { minuten: number; mindestens: number; ganz: boolean } | null {
  const sport = ausdauerSport(z);
  if (!sport) return null;
  const baue = (durationMin: number | null) => bauePlan({ title: z.title, detail: z.detail, sport, durationMin, arbeitMin: z.arbeitMin, schwellen: null });
  const geplant = z.durationMin && z.durationMin > 0 ? z.durationMin : null;
  let b = baue(geplant);
  // Die Teile ergeben eine andere Dauer als geplant: mit ihrer Summe laesst sich der Ablauf bauen.
  const summe = !b.ok ? SUMME.exec(b.grund) : null;
  if (summe) b = baue(Number(summe[1]));
  if (!b.ok) return null;
  const einzeln = b.steps.flatMap((s) => (s.kind === "repeat" ? s.steps : [s]));
  if (einzeln.some((s) => !(typeof s.durationMinutes === "number" && s.durationMinutes > 0))) return null;
  // «4×5 Min, dazwischen je 10 Min locker»: nach der letzten kommt keine Pause mehr. Eine lange zaehlt darum nicht mit.
  const alles = geschaetzteMinuten({ sport, steps: b.steps });
  const pause = letztePause(b.steps);
  if (pause > Math.max(5, 0.1 * alles) && !(geplant && gleichLange(geplant, alles))) {
    const kuerzer = baue(Math.round(alles - pause));
    if (kuerzer.ok) b = kuerzer;
  }
  const minuten = geschaetzteMinuten({ sport, steps: b.steps });
  const probe = gegenprobe(z.detail, b.steps, { durationMin: geplant, gesamtMin: minuten, sport });
  // Beanstandet die Gegenprobe etwas, ist der Text anders gemeint: dann sagt er auch ueber die Dauer nichts.
  if ([probe.fehlt, probe.offen, probe.erfunden, probe.verschoben].some((l) => l.length)) return null;
  const mindestens = Math.round(minuten - angenommen(z.detail, b.steps));
  return { minuten: Math.round(minuten), mindestens, ganz: giltDerText(probe, b.steps, minuten, geplant) };
}
/** So viele Minuten sind Pausen, die im Text keine Zahl haben, und die Pause nach der letzten Wiederholung. */
function angenommen(detail: string, steps: WatchStep[]): number {
  // «10×1 Min im Wechsel hart und locker» nennt eine Minute fuer beides, die Pause hat keine eigene Zahl.
  const mengen = mengenImText(detail).filter((m) => !m.n);
  const istPause = (s: WatchSingleStep) => s.stepType === "recovery" || s.stepType === "rest";
  const jede = (s: WatchStep) => (s.kind === "repeat" ? s.steps.map((k) => ({ s: k, mal: s.iterations })) : [{ s, mal: 1 }]);
  const frei = (s: WatchSingleStep) => istPause(s) && !mengen.some((m) => trifft(massVon(s), m));
  const ohneZahl = steps.flatMap(jede).reduce((a, { s, mal }) => a + (frei(s) ? mal * (s.durationMinutes ?? 0) : 0), 0);
  const letzte = steps.findLast((s) => s.kind === "repeat")?.steps.at(-1);
  return ohneZahl + (letzte && !frei(letzte) ? letztePause(steps) : 0);
}
/** Die Pause nach der letzten Wiederholung, wenn danach nur noch das Auslaufen kommt. */
function letztePause(steps: WatchStep[]): number {
  const block = steps.findLast((s) => s.kind === "repeat");
  if (block?.kind !== "repeat" || steps.slice(steps.indexOf(block) + 1).some((s) => s.kind !== "single" || s.stepType !== "cooldown")) return 0;
  const pause = block.steps[block.steps.length - 1];
  return pause.stepType === "recovery" || pause.stepType === "rest" ? (pause.durationMinutes ?? 0) : 0;
}
/** So sagt es der Erbauer (lib/uhr/bauplanAusdauer.ts), tests/planDauer.test.mjs haelt den Wortlaut fest. */
const SUMME = /^Summe (\d+) statt \d+ Min$/;

/** «33 Min», «30–35 Minuten», «33'»: nicht «5:30 min/km» und nicht «3×8 Min». */
const ZEITEN = /(?<![\d.,:/]|\d\s?[-–]\s?|[×x*]\s?)(\d{1,3})(?:\s*(?:–|-|bis)\s*(\d{1,3}))?(\s*(?:min(?:uten?)?|['′])(?![a-zäöü]))(?!\s*\/)/gi;

/**
 * Die Gesamtdauer im Text auf `neu`: «Ca. 33 Min.» wird «Ca. 53 Min.». Gerundet zaehlt mit («30–35 Min»). Meint
 * dieselbe Zahl auch einen Teil des Ablaufs, bleibt sie stehen. Im Titel meint sie immer die ganze Einheit.
 */
export function mitGesamtdauer(text: string, alt: number, neu: number, titel = false): string {
  const zeiten = titel ? [] : mengenImText(text).filter((m) => m.art === "zeit");
  const istAlles = (a: number, b: number): boolean => {
    const gleiche = zeiten.filter((m) => m.w[0] === a && m.w[1] === b);
    return titel || (gleiche.length > 0 && gleiche.every((m) => !m.n && (m.gesamt || m.kopf || (!m.rolle && !m.frei))));
  };
  return text.replace(ZEITEN, (roh, a: string, b: string | undefined, wort: string) => {
    const [von, bis] = [Number(a), Number(b ?? a)];
    return von <= alt + 2 && bis >= alt - 2 && bis - von <= 10 && istAlles(von, bis) ? `${neu}${wort}` : roh;
  });
}

/** So lange dauert der Ablauf, wenn die geplante Dauer ihm widerspricht, sonst `null`. */
function widerspruch(z: DauerZeile, geplant: number): number | null {
  const d = lies({ ...z, durationMin: geplant });
  if (!d || (geplant >= d.mindestens && geplant <= d.minuten) || gleichLange(geplant, d.minuten) || gleichLange(geplant, d.mindestens)) return null;
  // Ist mehr geplant, als dasteht, fehlt im Text vielleicht nur ein Satz: dann muss jeder Teil dastehen.
  return geplant > d.minuten && !d.ganz ? null : d.minuten;
}

/**
 * Dieselbe Zeile mit der Dauer, die ihr Ablauf braucht. Unveraendert (dieselbe Referenz), wenn sie passt oder der
 * Text sie nicht hergibt. Die falsche Gesamtdauer in Titel und Text geht mit.
 */
export function mitStimmigerDauer<T extends DauerZeile>(z: T): T {
  // Was keine Zeile ist, weist zurueck, wer die Antwort des Modells liest (lib/umplanungAblauf.ts).
  if (z == null) return z;
  const alt = z.durationMin ?? null;
  if (alt === 0) return z;
  if (alt == null) {
    const d = lies(z);
    return d?.ganz ? { ...z, durationMin: d.minuten } : z;
  }
  const min = widerspruch(z, alt);
  return min == null ? z : { ...z, durationMin: min, title: mitGesamtdauer(z.title, alt, min, true), detail: mitGesamtdauer(z.detail, alt, min) };
}

/** Ein Text, an dem die Lesart scheitert, haelt kein Schreiben auf: dann bleibt die Dauer, wie sie ist. */
function lies(z: DauerZeile): ReturnType<typeof leseAblauf> {
  try {
    return leseAblauf(z);
  } catch (err) {
    console.error("[planDauer] Ablauf nicht lesbar:", err);
    return null;
  }
}

/**
 * Nur die Dauer aendert sich, der Text bleibt: «mach daraus 40 Minuten».
 *
 *   { title, detail }  so geht der Text mit: «Ca. 50 Min locker, rund 8 km» wird «Ca. 40 Min locker, rund 6.5 km»
 *   { ablaufMin }      der Ablauf im Text dauert weiter so lange, die neue Dauer passt nicht dazu
 *   null               nichts zu tun
 */
export function nurDauerGeaendert(z: DauerZeile, neu: number): { title: string; detail: string } | { ablaufMin: number } | null {
  if (neu <= 0 || !ausdauerSport(z)) return null;
  const alt = z.durationMin ?? 0;
  const geht = (text: string, titel: boolean) => (alt > 0 ? (mitDauer(text, alt, neu) ?? mitGesamtdauer(text, alt, neu, titel)) : text);
  const mit = { title: geht(z.title, true), detail: geht(z.detail, false) };
  const ablaufMin = widerspruch({ ...z, ...mit }, neu);
  if (ablaufMin != null) return { ablaufMin };
  return mit.title !== z.title || mit.detail !== z.detail ? mit : null;
}
