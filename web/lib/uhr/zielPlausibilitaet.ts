// Plausibilitaet der Zielwerte einer Schrittfolge — BEVOR sie ein Geraet
// erreichen.
//
// ── DER ANLASS (Produktionsdaten, gemessen am 21.09.2026) ──────────────────
// 67 Zielwerte in 30 Tagen, 21 davon unbrauchbar: `power 0-0` (Erich, 08.09.,
// der Push scheiterte mit dem englischen SDK-Text "target.min must be a
// positive number."), `heart_rate 5-5`, `3-4`, `1-2`, `0.6-0.7` (Zonennummern
// und Anteile statt Schlagzahlen), `heart_rate 80-90` an Kniebeugen (das sind
// die "80-90 % 1RM" aus dem Text, keine bpm) und `55-65` als Aufwaerm-Puls.
// Alles ausser den Nullen haette Garmin ANGENOMMEN — die Uhr haette dann die
// ganze Einheit lang "Puls zu hoch" gemeldet.
//
// Das Schema verlangt Zahlen, nicht plausible Zahlen, und die Prompt-Regel
// "nur wenn aus den Schwellen ableitbar" haelt bei den guenstigen Modellen
// nicht. Deshalb rechnet hier Code: was kein Zielband sein kann, entfaellt —
// GEMELDET als Verlust (lib/uhr/abbildung.ts), nicht still. Und bei
// Trainingsarten, die die Uhr gar nicht ueber Puls, Watt oder Pace steuert
// (Kraft, Yoga, Pilates), entfaellt jedes Ziel: dort ist ein Zielband kein
// Verlust, sondern ein Fehler.
//
// REINE FUNKTION: kein Netz, keine Datenbank — pruefbar ohne Geraet
// (tests/uhrZielPlausibilitaet.test.mjs). Was unveraendert bleibt, bleibt
// dieselbe Objektreferenz: ein Plan ohne Befund kommt deep-equal heraus.

import type { WatchPlan, WatchSingleStep, WatchSport, WatchStep, WatchStepTarget } from "@/db/schema";
import { paceText, schwellenFuer, zielText, type Schwellen, type Verlust } from "./abbildung";
import { falscheZiele } from "./gegenprobeZiele";
import { HF_Z1_UNTERGRENZE } from "./zielUmrechnung";

/** Trainingsarten, bei denen die Uhr keinen Puls-, Watt- oder Pace-Bereich steuert. */
export const OHNE_STEUERGROESSE: ReadonlySet<WatchSport> = new Set<WatchSport>(["strength", "yoga", "pilates", "other"]);

const SPORT_WORT: Partial<Record<WatchSport, string>> = {
  strength: "Krafttraining",
  yoga: "Yoga",
  pilates: "Pilates",
  other: "diese Trainingsart",
};

// Absolute Bereiche, in denen ein Zielband ueberhaupt ein Trainingsziel sein
// kann — gelten, wenn keine Schwelle bekannt ist.
const HF_BPM: [number, number] = [60, 230];
const WATT: [number, number] = [20, 2500];
const PACE_MIN_KM: [number, number] = [1.5, 20];
// Relativ zur Schwelle, wenn sie bekannt ist.
//
// Puls: unten die Untergrenze von Zone 1, wie sie das Projekt selbst setzt
// (lib/uhr/zielUmrechnung.ts, 60 % LTHR) — was darunter liegt, ist kein
// Trainingsziel, das ein Coach auf eine Uhr schreibt. Genau dort lagen die
// "80-90" (46-51 % bei LTHR 175) und "55-65" aus der Produktion; 45 % haette
// die 80 noch durchgelassen, gemessen. Oben 125 %: ueber jedem Maximalpuls.
// Watt bewusst weiter (15 % FTP ist Rollen, 350 % ein Sprint), Pace ebenso
// (60 % der Schwellenpace ein Steigerungslauf, 250 % eine Gehpause).
const HF_ANTEIL: [number, number] = [HF_Z1_UNTERGRENZE, 1.25];
const WATT_ANTEIL: [number, number] = [0.15, 3.5];
// Laufwatt liegen viel enger an der Schwelle als Radwatt: lockeres Laufen ist
// rund 65-80 % der Critical Power, Traben in der Pause selten unter 55 %.
// 15 % (die Rad-Grenze) liess am 07.11.2026 "Watt 100-140" fuers Einlaufen
// durch — bei Fynns Lauf-CP von 416 W sind das 24-34 %, also seine RAD-Watt
// (FTP 200). Die Uhr haette den ganzen Lauf "Leistung zu hoch" gemeldet.
// Gemessen an allen Lauf-Watt der Produktion: das tiefste echte Ziel lag bei
// 55 % (Fynns lockere 230 W).
const WATT_ANTEIL_LAUF_UNTEN = 0.45;
const PACE_ANTEIL: [number, number] = [0.6, 2.5];

export type ZielUrteil = { ok: true; target: WatchStepTarget } | { ok: false; grund: string };

/**
 * Ist dieses Ziel ein Band, das die Uhr sinnvoll anzeigen kann? Liefert bei
 * "ja" das Ziel mit min <= max (ein vertauschtes Paar ist kein Fehler, nur
 * eine Schreibweise), bei "nein" den Grund fuer den Athleten.
 */
export function pruefeZiel(t: WatchStepTarget, sport: WatchSport, s?: Schwellen | null): ZielUrteil {
  const min = Number(t.min);
  const max = Number(t.max);
  if (!Number.isFinite(min) || !Number.isFinite(max) || min <= 0 || max <= 0) {
    return { ok: false, grund: `${zielText(t)} ist kein gültiger Wert (0 oder leer heisst: kein Ziel)` };
  }
  const [u, o] = min <= max ? [min, max] : [max, min];
  const sw = schwellenFuer(sport, s);

  if (t.type === "heart_rate") {
    const [lo, hi] = sw.lthr ? [sw.lthr * HF_ANTEIL[0], sw.lthr * HF_ANTEIL[1]] : HF_BPM;
    if (u < lo || o > hi) {
      return {
        ok: false,
        grund: `${zielText(t)} ist kein plausibles Pulsband in bpm${sw.lthr ? ` (Schwellenpuls ${sw.lthr})` : ""} — Zonennummer, Anteil oder Prozent statt Schlagzahl?`,
      };
    }
    return { ok: true, target: { type: "heart_rate", min: u, max: o } };
  }
  if (t.type === "power") {
    const [lo, hi] = sw.watt
      ? [sw.watt * (sw.laufen ? WATT_ANTEIL_LAUF_UNTEN : WATT_ANTEIL[0]), sw.watt * WATT_ANTEIL[1]]
      : WATT;
    if (u < lo || o > hi) {
      return {
        ok: false,
        grund: sw.laufen && sw.watt && u < lo && u >= sw.watt * WATT_ANTEIL[0]
          ? `${zielText(t)} liegt weit unter deiner Lauf-Schwelle von ${sw.watt} W — Rad-Watt statt Lauf-Watt?`
          : `${zielText(t)} ist kein plausibles Watt-Band${sw.watt ? ` (Schwelle ${sw.watt} W)` : ""} — Zonennummer oder Anteil statt Watt?`,
      };
    }
    return { ok: true, target: { type: "power", min: u, max: o } };
  }
  // Pace in min/km: min ist die SCHNELLERE Pace (kleinere Zahl).
  const [lo, hi] = sw.pace ? [sw.pace * PACE_ANTEIL[0], sw.pace * PACE_ANTEIL[1]] : PACE_MIN_KM;
  if (u < lo || o > hi) {
    return {
      ok: false,
      grund: `${zielText(t)} ist keine plausible Pace in min/km${sw.pace ? ` (Schwellenpace ${paceText(sw.pace)})` : ""} — Geschwindigkeit oder Sekunden statt min/km?`,
    };
  }
  return { ok: true, target: { type: "pace", min: u, max: o } };
}

/**
 * «8×2 Min hart / 1 Min locker bei 250–260 W»: der Wert steht im Text bei der Pause und ist der der Belastung. Eine Pause
 * ganz ueber der Schwelle gibt es nicht (gemessen am 30.12.2026 an allen gespeicherten Einheiten).
 */
function pauseUeberSchwelle(step: WatchSingleStep, sport: WatchSport, s?: Schwellen | null): string | null {
  const t = step.target;
  if (!t || (step.stepType !== "recovery" && step.stepType !== "rest")) return null;
  const sw = schwellenFuer(sport, s);
  const [u, o] = [Math.min(t.min, t.max), Math.max(t.min, t.max)];
  const drueber = t.type === "power" ? sw.watt && u >= sw.watt : t.type === "heart_rate" ? sw.lthr && u >= sw.lthr : sw.pace && o <= sw.pace;
  return drueber ? `${zielText(t)} liegt über deiner Schwelle, für eine Pause ist das zu hart` : null;
}

export type ZielBereinigung = { plan: WatchPlan; verluste: Verlust[] };

/**
 * Die Kadenz-Baender eines Textes: "170-180 Schritte/min", "Kadenz 85–95",
 * "95-105 U/min" → "170-180", "85-95", "95-105".
 */
export function kadenzBaender(text: string | null | undefined): Set<string> {
  const baender = new Set<string>();
  if (!text) return baender;
  const muster = [
    /(\d{2,3})\s*[-–]\s*(\d{2,3})\s*(?:Schritte|Schritt\/|U\/?min|Umdrehungen|spm|rpm)/gi,
    /Kadenz\s*(?:von\s*|um\s*|bei\s*)?(\d{2,3})\s*[-–]\s*(\d{2,3})/gi,
  ];
  for (const re of muster) for (const m of text.matchAll(re)) baender.add(`${Number(m[1])}-${Number(m[2])}`);
  return baender;
}

/**
 * Dieselbe Zahl kann im Text AUCH als Puls oder Watt stehen ("HF 170-180" fuer
 * die Schwelle, "Kadenz 170-180" fuers Einlaufen) — dann ist das Ziel
 * womoeglich gemeint und bleibt.
 */
function steuerBaender(text: string | null | undefined, art: "heart_rate" | "power"): Set<string> {
  const baender = new Set<string>();
  if (!text) return baender;
  const muster =
    art === "heart_rate"
      ? [
          /(?:HF|Puls|Herzfrequenz)\s*(?:von\s*|bei\s*|um\s*|bis\s*|Richtung\s*)?(\d{2,3})\s*[-–]\s*(\d{2,3})/gi,
          /(\d{2,3})\s*[-–]\s*(\d{2,3})\s*bpm/gi,
        ]
      : [/(\d{2,4})\s*[-–]\s*(\d{2,4})\s*(?:W\b|Watt)/gi];
  for (const re of muster) for (const m of text.matchAll(re)) baender.add(`${Number(m[1])}-${Number(m[2])}`);
  return baender;
}

/**
 * Entfernt, was kein Zielband sein kann, und meldet jeden Eingriff.
 *
 * Bei Trainingsarten ohne Steuergroesse (Kraft, Yoga, Pilates, Sonstiges)
 * entfaellt jedes Ziel — als EINE Meldung, nicht eine je Schritt: zwoelf
 * Zeilen "Puls 80-90 entfaellt" wuerden den echten Hinweis darunter (etwa zur
 * Struktur) begraben. In einer gekoppelten Einheit (lib/uhr/koppel.ts) gilt das
 * nur fuer den Kraftteil.
 *
 * `kadenzText` ist der Plantext: ein Puls- oder Watt-Ziel, das genau ein
 * Kadenz-Band daraus ist, ist die Kadenz und kein Ziel. Gemessen am Testkonto
 * (02.10.): "Puls 170-180" fuer einen lockeren Lauf mit "Kadenz 170-180
 * Schritte/min" — bei einem Schwellenpuls um 175 laege das sonst im
 * plausiblen Bereich und die Uhr verlangte Schwellenpuls im Grundlagenlauf.
 * Mit dem Plantext entfaellt auch ein Ziel, das ihm widerspricht: das Tempo der
 * Belastung in der Pause (lib/uhr/gegenprobeZiele.ts, 29.12.2026).
 */
export function bereinigeZiele(plan: WatchPlan, s?: Schwellen | null, opts?: { kadenzText?: string | null }): ZielBereinigung {
  const verluste: Verlust[] = [];
  const entfernt = new Map<WatchSport, number>();
  let geaendert = false;

  const ohneZiel = (step: WatchSingleStep): WatchSingleStep => {
    const kopie: WatchSingleStep = { ...step };
    delete kopie.target;
    return kopie;
  };
  const kadenzImText = kadenzBaender(opts?.kadenzText);
  const falsch = opts?.kadenzText ? falscheZiele(opts.kadenzText, plan.steps, s) : null;
  const einzeln = (step: WatchSingleStep, position: string): WatchSingleStep => {
    if (!step.target) return step;
    const sport = step.sport ?? plan.sport;
    if (OHNE_STEUERGROESSE.has(sport)) {
      entfernt.set(sport, (entfernt.get(sport) ?? 0) + 1);
      geaendert = true;
      return ohneZiel(step);
    }
    if (step.target.type !== "pace") {
      const band = `${Math.min(step.target.min, step.target.max)}-${Math.max(step.target.min, step.target.max)}`;
      const istKadenz = kadenzImText.has(band) || kadenzBaender(step.description).has(band);
      const auchAlsZiel = steuerBaender(opts?.kadenzText, step.target.type).has(band) || steuerBaender(step.description, step.target.type).has(band);
      if (istKadenz && !auchAlsZiel) {
        geaendert = true;
        verluste.push({
          art: "ziel-entfaellt",
          text: `${position}: ${zielText(step.target)} ist die Kadenz aus dem Plan, kein ${step.target.type === "power" ? "Watt" : "Puls"}-Ziel — der Schritt bleibt ohne Ziel.`,
        });
        return ohneZiel(step);
      }
    }
    const grund = falsch?.get(step);
    if (grund) {
      geaendert = true;
      verluste.push({ art: "ziel-entfaellt", text: `${position}: ${zielText(step.target)} passt nicht zum Plan (${grund}) — der Schritt bleibt ohne Ziel.` });
      return ohneZiel(step);
    }
    const zuHart = pauseUeberSchwelle(step, sport, s);
    const urteil: ZielUrteil = zuHart ? { ok: false, grund: zuHart } : pruefeZiel(step.target, sport, s);
    if (urteil.ok) {
      if (urteil.target.min === step.target.min && urteil.target.max === step.target.max) return step;
      geaendert = true;
      return { ...step, target: urteil.target };
    }
    geaendert = true;
    verluste.push({ art: "ziel-entfaellt", text: `${position}: ${urteil.grund} — der Schritt bleibt ohne Ziel.` });
    return ohneZiel(step);
  };

  const steps: WatchStep[] = plan.steps.map((step, i) => {
    const position = `Schritt ${i + 1}`;
    if (step.kind === "single") return einzeln(step, position);
    const kinder = step.steps.map((k, j) => einzeln(k, `${position}.${j + 1}`));
    return kinder.every((k, j) => k === step.steps[j]) ? step : { ...step, steps: kinder };
  });

  for (const [sport, n] of entfernt) {
    verluste.push({
      art: "ziel-entfaellt",
      text: `${n === 1 ? "1 Zielwert" : `${n} Zielwerte`} entfernt — ${SPORT_WORT[sport] ?? "diese Trainingsart"} steuert die Uhr nicht über Puls, Watt oder Pace.`,
    });
  }
  // `...plan`, nicht `{ sport, steps }`: der Plan traegt inzwischen weitere
  // Felder (nachgebaut), und die muessen die Bereinigung ueberleben.
  return { plan: geaendert ? { ...plan, steps } : plan, verluste };
}

/**
 * Fuer das Pruef-Praedikat der Erzeugung (lib/watchStepGen.ts): sind alle
 * Ziele plausibel? Faellt das durch, bekommt das starke Modell den Versuch.
 *
 * Bei Trainingsarten ohne Steuergroesse zaehlen Ziele nicht: sie werden
 * ohnehin entfernt, und ein zweiter Modellaufruf nur deswegen waere Geld fuer
 * nichts.
 */
export function zielePlausibel(sport: WatchSport, steps: WatchStep[], s?: Schwellen | null): boolean {
  const alle: WatchSingleStep[] = [];
  for (const st of steps) {
    if (st.kind === "repeat") alle.push(...(st.steps ?? []));
    else alle.push(st);
  }
  return alle.every((st) => !st.target || OHNE_STEUERGROESSE.has(st.sport ?? sport) || pruefeZiel(st.target, st.sport ?? sport, s).ok);
}
