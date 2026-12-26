// Bildet den kanonischen WatchPlan auf ein Ziel ab — und meldet JEDEN Verlust.
//
// DIE EINE REGEL: nichts geht still verloren. Ein Ziel, das ein Geraet nicht
// annimmt, wird entweder umgerechnet (und das steht dabei, mit Rechenweg) oder
// es entfaellt (und das steht dabei, mit Grund). Eine Wiederholung, die das
// Ziel nicht kennt, wird ausgeschrieben — gemeldet. Ein Blockname, der nicht
// ankommt — gemeldet. Was sich gar nicht abbilden laesst, ist `unmoeglich`
// mit Grund, nicht ein halbes Workout.
//
// REINE FUNKTION: kein Netz, keine Datenbank, keine Modellaufrufe. Genau
// deshalb ist sie ohne Geraet pruefbar (tests/uhrAbbildung.test.mjs).
//
// GARMIN IST DIE NULLPROBE: fuer jeden Plan ohne offenen Schritt kommt derselbe
// Plan wieder heraus (deep-equal). Der Garmin-Pfad wird von echten Athleten
// benutzt und darf sich nicht aendern — der Test haelt das fest.

import type { WatchPlan, WatchSingleStep, WatchSport, WatchStep, WatchStepTarget } from "@/db/schema";
import type { Faehigkeiten, ZielTyp } from "./faehigkeiten";
import { gewichtAusText, repsAusText } from "./garminKraft";
import { abschnitte, istKoppel, teilName } from "./koppel";
import {
  hfZone,
  hfZonenBand,
  hfZoneZuWatt,
  paceAnteil,
  paceAusAnteil,
  wattZone,
  wattZonenBand,
  wattZoneZuHf,
} from "./zielUmrechnung";

export type VerlustArt =
  | "ziel-umgerechnet"
  | "ziel-entfaellt"
  | "blockname"
  | "wiederholung-ausgeschrieben"
  | "schrittname-gekuerzt"
  | "offener-schritt"
  | "uhrzeit"
  | "termin"
  | "struktur"
  /** Kraft: eine Uebung ohne Eintrag in Garmins Katalog, oder der Katalog wurde abgelehnt (lib/uhr/garminKraft.ts). */
  | "uebung";

export type Verlust = { art: VerlustArt; text: string };

export type Abbildung = {
  plan: WatchPlan;
  verluste: Verlust[];
  /** Grund, warum das Ziel diesen Plan gar nicht ausfuehren kann — dann kein Push. */
  unmoeglich: string | null;
};

/** Die Schwellen, die eine Umrechnung braucht. Alles optional — was fehlt, verhindert die Umrechnung, nicht den Push. */
export type Schwellen = {
  ftpWatts?: number;
  strydCpWatts?: number;
  lthrRun?: number;
  lthrRide?: number;
  thresholdPaceMinPerKm?: number;
  /** Der Schwellenpuls dieser Sportart ist zweifelhaft (lib/schwellenPruefung.ts): kein Ersatz aus der anderen. */
  ohnePuls?: { rad?: true; lauf?: true };
};

const ZIEL_LABEL: Record<ZielTyp, string> = { heart_rate: "Puls", power: "Watt", pace: "Pace" };

/** "Puls 140-150", "Watt 200-250", "Pace 4:00-4:30" — dieselbe Schreibweise in jeder Meldung. */
export function zielText(t: WatchStepTarget): string {
  if (t.type === "pace") return `Pace ${paceText(t.min)}-${paceText(t.max)}`;
  return `${ZIEL_LABEL[t.type]} ${Math.round(t.min)}-${Math.round(t.max)}`;
}
export function paceText(minProKm: number): string {
  const min = Math.floor(minProKm);
  const sek = Math.round((minProKm - min) * 60);
  return sek === 60 ? `${min + 1}:00` : `${min}:${String(sek).padStart(2, "0")}`;
}

/**
 * Wie der Garmin-Pfad einen Schritt ohne Massangabe benennt — EINE Stelle fuer
 * den Fehlertext, damit Abbildung und Garmin-Adapter dasselbe sagen.
 */
export function offenerSchrittText(step: WatchSingleStep, position: string): string {
  // Mit Absicht offen (lib/renntag.ts): nicht der Plan ist falsch, das Geraet kann es nicht.
  if (step.offen) {
    return "Diese Verbindung kennt keine Schritte, die erst mit der Lap-Taste enden. Sag dem Coach, dass am Renntag nur das Einlaufen auf die Uhr soll.";
  }
  const name = step.description?.trim();
  const label = name ? `"${name}" (${position})` : `${position} (${step.stepType})`;
  return `Schritt ${label} hat weder eine Dauer noch eine Distanz — die Uhr kann ihn so nicht ausführen. Lass den Coach die Einheit mit Zeit- oder Distanzangabe je Schritt neu setzen.`;
}

/**
 * Welche Schwellen fuer diese Sportart gelten. Laufen: Stryd-CP, LTHR Lauf,
 * Schwellenpace. Rad: FTP, LTHR Rad. Alles andere: nur der Puls, ersatzweise
 * der jeweils andere Wert — dieselbe Ersatzregel wie in lib/erklaerungen.ts.
 */
export function schwellenFuer(sport: WatchSport, s: Schwellen | null | undefined) {
  const laufen = sport === "running" || sport === "walking" || sport === "hiking";
  const rad = sport === "cycling";
  // Ein zweifelhafter Schwellenpuls ergibt kein Pulsband: nicht in seiner Sportart, und auch nicht
  // als Ersatz fuer den fehlenden der anderen.
  const pulsLauf = s?.ohnePuls?.lauf ? undefined : s?.lthrRun;
  const pulsRad = s?.ohnePuls?.rad ? undefined : s?.lthrRide;
  const gesperrt = (laufen && s?.ohnePuls?.lauf) || (rad && s?.ohnePuls?.rad);
  return {
    laufen,
    rad,
    watt: laufen ? s?.strydCpWatts : rad ? s?.ftpWatts : undefined,
    lthr: gesperrt ? undefined : rad ? (pulsRad ?? pulsLauf) : (pulsLauf ?? pulsRad),
    pace: laufen ? s?.thresholdPaceMinPerKm : undefined,
  };
}

/** Anteile [unten, oben] eines Zielbands relativ zur Schwelle — oder null, wenn die Schwelle fehlt. */
function anteile(t: WatchStepTarget, sw: ReturnType<typeof schwellenFuer>): [number, number] | null {
  if (t.type === "power") return sw.watt ? [t.min / sw.watt, t.max / sw.watt] : null;
  if (t.type === "heart_rate") return sw.lthr ? [t.min / sw.lthr, t.max / sw.lthr] : null;
  // Pace: die LANGSAMERE Pace (groessere Zahl) ist der KLEINERE Anteil.
  return sw.pace ? [paceAnteil(Math.max(t.min, t.max), sw.pace), paceAnteil(Math.min(t.min, t.max), sw.pace)] : null;
}

/**
 * Aus Anteilen (relativ zur Watt- oder Pace-Schwelle) ein Pulsband ueber die
 * Zonen: der Bereich derselben Zonen in %LTHR.
 */
function hfBandAusWattAnteilen(a: [number, number], lthr: number): { min: number; max: number; zonen: string } {
  const zu = wattZoneZuHf(wattZone(a[0]));
  const zo = wattZoneZuHf(wattZone(a[1]));
  const [u] = hfZonenBand(zu);
  const [, o] = hfZonenBand(zo);
  return { min: Math.round(u * lthr), max: Math.round(o * lthr), zonen: zu === zo ? `Zone ${zu}` : `Zonen ${zu}-${zo}` };
}
function wattAnteileAusHf(a: [number, number]): { band: [number, number]; zonen: string } {
  const zu = hfZoneZuWatt(hfZone(a[0]));
  const zo = hfZoneZuWatt(hfZone(a[1]));
  const [u] = wattZonenBand(zu);
  const [, o] = wattZonenBand(zo);
  return { band: [u, o], zonen: zu === zo ? `Zone ${zu}` : `Zonen ${zu}-${zo}` };
}

/**
 * Die Fallback-Kette fuer EIN Ziel. Gibt das neue Ziel (oder null = entfaellt)
 * und den Verlust zurueck. Wird nur gerufen, wenn das Geraet den Wunschtyp
 * NICHT annimmt.
 */
function ersetzeZiel(
  t: WatchStepTarget,
  ziel: Faehigkeiten,
  sport: WatchSport,
  s: Schwellen | null | undefined,
  position: string,
): { target: WatchStepTarget | undefined; verlust: Verlust } {
  const sw = schwellenFuer(sport, s);
  const nimmt = (typ: ZielTyp) => ziel.ziele.has(typ);
  const a = anteile(t, sw);
  const warum = `${ziel.label} nimmt keine ${ZIEL_LABEL[t.type]}-Ziele`;

  if (t.type === "power") {
    if (nimmt("pace") && sw.laufen && a && sw.pace) {
      const neu = { type: "pace" as const, min: paceAusAnteil(a[1], sw.pace), max: paceAusAnteil(a[0], sw.pace) };
      return {
        target: neu,
        verlust: {
          art: "ziel-umgerechnet",
          text: `${position}: ${zielText(t)} → ${zielText(neu)} (Annahme: Laufleistung ist proportional zur Geschwindigkeit, Schwellenpace ${paceText(sw.pace)} bei ${sw.watt} W) — ${warum}.`,
        },
      };
    }
    if (nimmt("heart_rate") && a && sw.lthr) {
      const hf = hfBandAusWattAnteilen(a, sw.lthr);
      return {
        target: { type: "heart_rate", min: hf.min, max: hf.max },
        verlust: { art: "ziel-umgerechnet", text: `${position}: ${zielText(t)} → Puls ${hf.min}-${hf.max} über ${hf.zonen} (LTHR ${sw.lthr}) — ${warum}.` },
      };
    }
  }

  if (t.type === "pace") {
    if (nimmt("heart_rate") && a && sw.lthr) {
      const hf = hfBandAusWattAnteilen(a, sw.lthr);
      return {
        target: { type: "heart_rate", min: hf.min, max: hf.max },
        verlust: { art: "ziel-umgerechnet", text: `${position}: ${zielText(t)} → Puls ${hf.min}-${hf.max} über ${hf.zonen} (LTHR ${sw.lthr}, Schwellenpace ${paceText(sw.pace!)}) — ${warum}.` },
      };
    }
    if (nimmt("power") && sw.laufen && a && sw.watt) {
      const neu = { type: "power" as const, min: Math.round(a[0] * sw.watt), max: Math.round(a[1] * sw.watt) };
      return {
        target: neu,
        verlust: { art: "ziel-umgerechnet", text: `${position}: ${zielText(t)} → ${zielText(neu)} (Anteil an der Schwellenpace, Stryd-CP ${sw.watt} W) — ${warum}.` },
      };
    }
  }

  if (t.type === "heart_rate") {
    if (nimmt("power") && a && sw.watt) {
      const w = wattAnteileAusHf(a);
      const neu = { type: "power" as const, min: Math.round(w.band[0] * sw.watt), max: Math.round(w.band[1] * sw.watt) };
      return {
        target: neu,
        verlust: { art: "ziel-umgerechnet", text: `${position}: ${zielText(t)} → ${zielText(neu)} über ${w.zonen} (Schwelle ${sw.watt} W) — ${warum}.` },
      };
    }
    if (nimmt("pace") && sw.laufen && a && sw.pace) {
      const w = wattAnteileAusHf(a);
      const neu = { type: "pace" as const, min: paceAusAnteil(w.band[1], sw.pace), max: paceAusAnteil(w.band[0], sw.pace) };
      return {
        target: neu,
        verlust: { art: "ziel-umgerechnet", text: `${position}: ${zielText(t)} → ${zielText(neu)} über ${w.zonen} (Schwellenpace ${paceText(sw.pace)}) — ${warum}.` },
      };
    }
  }

  // Der Grund, warum keine Umrechnung moeglich war — so konkret wie moeglich,
  // damit der Athlet weiss, welchen Wert er nachtragen muesste.
  const fehlt = !sw.lthr && !sw.pace && !sw.watt
    ? ", und es sind keine Schwellenwerte hinterlegt"
    : !a
      ? `, und die Schwelle für ${ZIEL_LABEL[t.type]} fehlt`
      : nimmt("heart_rate") && !sw.lthr
        ? ", und der Schwellenpuls fehlt"
        : nimmt("power") && !sw.watt
          ? ", und die Watt-Schwelle fehlt"
          : nimmt("pace") && !sw.pace
            ? ", und die Schwellenpace fehlt"
            : ", und keine Umrechnung passt zu dieser Trainingsart";
  return {
    target: undefined,
    verlust: { art: "ziel-entfaellt", text: `${position}: ${zielText(t)} entfällt — ${warum}${fehlt}. Der Schritt bleibt ohne Ziel.` },
  };
}

function kuerzeName(name: string | undefined, max: number | null, position: string, verluste: Verlust[]): string | undefined {
  const n = name?.trim();
  if (!n) return undefined;
  if (max != null && n.length > max) {
    verluste.push({ art: "schrittname-gekuerzt", text: `${position}: Schrittname auf ${max} Zeichen gekürzt („${n.slice(0, max)}…“).` });
    return n.slice(0, max);
  }
  return n;
}

/**
 * Wiederholungen ausschreiben, so wie es lib/workoutFile.ts immer getan hat:
 * jede Runde als eigene Schritte, mit "i/n" vor dem Schrittnamen. Exportiert,
 * damit der FIT-Encoder dieselbe Funktion benutzt statt einer eigenen Kopie.
 */
export function schreibeWiederholungenAus(steps: WatchStep[]): WatchSingleStep[] {
  const out: WatchSingleStep[] = [];
  for (const s of steps) {
    if (s.kind === "single") {
      out.push(s);
      continue;
    }
    const runden = Math.max(1, Math.min(50, Math.round(s.iterations)));
    for (let i = 1; i <= runden; i++) {
      for (const kind of s.steps) {
        const { description, ...rest } = kind;
        const name = [`${i}/${runden}`, description].filter(Boolean).join(" ");
        out.push({ ...rest, description: name });
      }
    }
  }
  return out;
}

/**
 * Eine gekoppelte Einheit (lib/uhr/koppel.ts) fuer ein Geraet, das nur eine
 * Sportart je Training kennt: alles laeuft unter der Sportart der Planzeile, und
 * jeder Schritt der anderen traegt seine Disziplin im Namen. Wiederholungen und
 * Gewicht zaehlt dort niemand, also stehen sie ebenfalls im Namen — auch wo er
 * kurz sein muss (`maxZeichen`): dann faellt eher der Zusatz weg als die Zahl.
 */
export function alsEinSport(plan: WatchPlan, maxZeichen: number | null = null): WatchPlan {
  // Im Krafttraining steuert die Uhr weder Puls noch Watt: dort gehoert auch das Ziel in den Namen.
  const ohneZiel = plan.sport === "strength" || plan.sport === "other";
  const einzeln = (s: WatchSingleStep): WatchSingleStep => {
    const { sport, reps, gewichtKg, uebung, hinweis, target, ...rest } = s;
    if (!sport || sport === plan.sport) return s;
    const neu: WatchSingleStep = { ...rest, ...(target && !ohneZiel ? { target } : {}) };
    // Eine Pause ist in jeder Sportart eine Pause.
    if (s.stepType === "rest" || s.stepType === "recovery") return neu;
    const name = s.description?.trim() || [uebung, hinweis].map((t) => t?.trim()).filter(Boolean).join(", ");
    const dazu = [
      reps && !repsAusText(name) ? `${reps} Wdh.` : null,
      gewichtKg && !gewichtAusText(name) ? `${String(gewichtKg).replace(".", ",")} kg` : null,
      target && ohneZiel ? zielText(target) : null,
    ];
    const mitZahlen = (n: string) => [n, ...dazu].filter(Boolean).join(", ");
    const voll = [teilName(sport), mitZahlen(name)].filter(Boolean).join(": ");
    const zuLang = maxZeichen != null && voll.length > maxZeichen;
    return { ...neu, description: zuLang && uebung?.trim() ? mitZahlen(uebung.trim()) : voll };
  };
  return { ...plan, steps: plan.steps.map((st) => (st.kind === "repeat" ? { ...st, steps: st.steps.map(einzeln) } : einzeln(st))) };
}

/** Was dabei verlorengeht, in einem Satz: unter welcher Sportart die Einheit steht und was darin mitlaeuft. */
function einSportVerlust(plan: WatchPlan, ziel: Faehigkeiten): Verlust {
  const andere = [...new Set(abschnitte(plan).map((a) => a.sport))].filter((s) => s !== plan.sport);
  const namen = andere.map((s) => `«${teilName(s) ?? s}»`).join(" und ");
  const haupt = teilName(plan.sport);
  const warum =
    ziel.kennung === "garmin"
      ? "Mit zwei Sportarten kommt diese Einheit nicht auf deine Garmin-Uhr."
      : `${ziel.label} kennt kein Training mit zwei Sportarten.`;
  return {
    art: "struktur",
    text: `${warum} ${haupt ? `Sie steht dort als «${haupt}», die Schritte für ${namen}` : `Die Schritte für ${namen}`} sind mit Namen dabei${andere.includes("strength") ? ", ohne Wiederholungszähler" : ""}.`,
  };
}

export function bildeAb(
  eingang: WatchPlan,
  ziel: Faehigkeiten,
  schwellen: Schwellen | null | undefined,
  extras: { startTime?: string | null } = {},
): Abbildung {
  const verluste: Verlust[] = [];
  let unmoeglich: string | null = null;

  if (!ziel.struktur) {
    verluste.push({ art: "struktur", text: `${ziel.label} bekommt nur Titel und Beschreibung — Schritte und Ziele kommen dort nicht an.` });
  }
  const falten = !ziel.mehrsport && istKoppel(eingang);
  if (falten && ziel.struktur) verluste.push(einSportVerlust(eingang, ziel));
  const plan = falten ? alsEinSport(eingang, ziel.schrittname?.maxZeichen) : eingang;

  const einzeln = (step: WatchSingleStep, position: string): WatchSingleStep => {
    const hatMass = (step.durationMinutes != null && step.durationMinutes > 0) || (step.distanceMeters != null && step.distanceMeters > 0);
    if (!hatMass && !ziel.offeneSchritte) {
      unmoeglich ??= offenerSchrittText(step, position);
    }
    const neu: WatchSingleStep = { ...step };
    if (step.offen && ziel.offeneSchritte) {
      // Das Mass daneben ist nur der Ersatz fuer Geraete, die das nicht koennen.
      delete neu.durationMinutes;
      delete neu.distanceMeters;
    } else if (step.offen && hatMass) {
      delete neu.offen;
      const nach = step.durationMinutes ? `${step.durationMinutes} Min` : `${String((step.distanceMeters ?? 0) / 1000).replace(".", ",")} km`;
      verluste.push({ art: "offener-schritt", text: `${position}: «${step.description ?? step.stepType}» endet nach ${nach} statt erst auf Tastendruck. Anders geht es über diese Verbindung nicht.` });
    }
    const name = kuerzeName(step.description, ziel.schrittname?.maxZeichen ?? null, position, verluste);
    if (name) neu.description = name;
    else delete neu.description;
    if (step.target && !ziel.ziele.has(step.target.type)) {
      const { target, verlust } = ersetzeZiel(step.target, ziel, step.sport ?? plan.sport, schwellen, position);
      verluste.push(verlust);
      if (target) neu.target = target;
      else delete neu.target;
    }
    return neu;
  };

  const steps: WatchStep[] = [];
  plan.steps.forEach((step, i) => {
    const position = `Schritt ${i + 1}`;
    if (step.kind === "single") {
      steps.push(einzeln(step, position));
      return;
    }
    const kinder = step.steps.map((k, j) => einzeln(k, `${position}.${j + 1}`));
    if (ziel.wiederholungen) {
      const neu = { ...step, steps: kinder };
      if (step.description && !ziel.blockname) {
        verluste.push({ art: "blockname", text: `${position}: der Blockname „${step.description}“ kommt bei ${ziel.label} nicht an.` });
        delete (neu as { description?: string }).description;
      }
      steps.push(neu);
      return;
    }
    if (step.description && !ziel.blockname) {
      verluste.push({ art: "blockname", text: `${position}: der Blockname „${step.description}“ kommt bei ${ziel.label} nicht an.` });
    }
    verluste.push({
      art: "wiederholung-ausgeschrieben",
      text: `${position}: ${step.iterations}× Wiederholung wird als ${step.iterations * kinder.length} einzelne Schritte ausgeschrieben — ${ziel.label} kennt keine Wiederholungsblöcke.`,
    });
    steps.push(...schreibeWiederholungenAus([{ ...step, steps: kinder }]));
  });

  if (extras.startTime && !ziel.uhrzeit) {
    verluste.push({
      art: "uhrzeit",
      text: ziel.terminieren
        ? `Die Startzeit ${extras.startTime} kommt nicht mit — ${ziel.label} kennt nur den Tag.`
        : `Die Startzeit ${extras.startTime} kommt nicht mit.`,
    });
  }
  if (!ziel.terminieren) {
    verluste.push({ art: "termin", text: `${ziel.label} kennt keinen Kalendertag — du legst die Einheit selbst auf den Tag.` });
  }

  // Der Rahmen bleibt einer: an ihm haengt, dass der Text der Einheit mit auf die Uhr geht (trainingsBeschreibung).
  // Am Renntag kommen der Satz dazu und der Name fuer die Uhr mit (lib/renntag.ts).
  const renntag = plan.renntag ? { renntag: plan.renntag, titel: plan.titel, kurz: plan.kurz } : {};
  return { plan: { sport: plan.sport, steps, ...(plan.nurRahmen ? { nurRahmen: true as const } : {}), ...renntag }, verluste, unmoeglich };
}

/**
 * Was an einem Ziel STRUKTURELL verloren geht — ohne den konkreten Plan zu
 * kennen. Fuer /plan, wo die Schrittfolge meist noch gar nicht existiert (sie
 * entsteht erst beim Push): der Athlet soll vorher wissen, was die Datei oder
 * die Uhr nicht traegt, nicht erst hinterher.
 *
 * `gekoppelt`: die Einheit hat zwei Sportarten (lib/uhr/koppel.ts). Bei Garmin
 * haengt es an der Uhr, ob beide ankommen; das sagt erst das Ergebnis.
 */
export function zielHinweise(ziel: Faehigkeiten, startTime: string | null | undefined, gekoppelt = false): string[] {
  const hinweise: string[] = [];
  if (!ziel.struktur) {
    hinweise.push(`${ziel.label}: nur Titel und Beschreibung — Schritte und Ziele kommen dort nicht an.`);
  } else {
    const teile: string[] = [];
    if (gekoppelt && !ziel.mehrsport && ziel.kennung !== "garmin") teile.push("alles läuft unter einer Sportart");
    if (!ziel.wiederholungen) teile.push("Wiederholungen werden ausgeschrieben");
    if (!ziel.blockname) teile.push("Blocknamen entfallen");
    if (!ziel.terminieren) teile.push("den Tag legst du selbst fest");
    if (teile.length > 0) hinweise.push(`${ziel.label}: ${teile.join(", ")}.`);
  }
  if (startTime && !ziel.uhrzeit && ziel.terminieren) {
    hinweise.push(`${ziel.label} kennt nur den Tag — die Startzeit ${startTime} kommt nicht mit.`);
  }
  return hinweise;
}

/** Kurzfassung fuer die Anzeige: eine Zeile, oder null wenn nichts verloren geht. */
export function verlusteKurz(verluste: Verlust[]): string | null {
  if (verluste.length === 0) return null;
  const texte = verluste.map((v) => v.text.replace(/^Schritt [\d.]+: /, ""));
  return texte.join(" · ");
}
