// Abschnitt 17.3: strukturierte Einheiten als GERAETE-DATEI (FIT).
//
// WER ETWAS DAVON HAT: als diese Datei entstand (07.09.2026), gab es genau
// EINEN Weg, ein strukturiertes Training auf ein Geraet zu bekommen — die
// Garmin-Anbindung. Seither sind Intervals.icu, Wahoo und COROS als Push-Ziele
// dazugekommen (lib/uhr/zieleLauf.ts). Polar und Suunto sind weiterhin nur
// lesend angebunden (lib/polar.ts, lib/suunto.ts: kein einziger schreibender
// Request); Whoop, Oura, Strava und Apple Health haben gar kein
// Trainingsvorgabe-Konzept.
//
// Diese Athleten lesen ihr Training als Prosa auf /plan und tippen es von Hand
// in die Uhr. Eine FIT-Datei ist der einzige Weg auf Polar, Suunto und
// Hammerhead, der WEDER ein Partnerprogramm NOCH eine inoffizielle API braucht
// — und fuer COROS- und Wahoo-Athleten der Rueckfall, solange der Betreiber
// die jeweilige Freigabe noch nicht hat.
//
// WARUM KEIN EIGENER ENCODER: nicht wegen des Aufwands (Header und CRC sind
// je 20 Zeilen), sondern wegen der Fehlerklasse. Eine FIT-Datei kann formal
// gueltig sein, die Integritaetspruefung bestehen — und trotzdem WEDER Dauern
// NOCH Ziele enthalten, weil ein Feldname danebenlag. Der Fehler ist still, und
// wir koennen das Ergebnis hier auf keiner echten Uhr pruefen. Deshalb
// @markw65/fit-file-writer (MIT): die Bibliothek WIRFT bei einem unbekannten
// Feld, statt es zu verwerfen. Genau die Eigenschaft, die hier zaehlt.
//
// WARUM KEIN ZWO: Zwifts Format kann WEDER Pulsziele NOCH absolute Pace, nur
// Watt als Anteil der FTP. Fuer einen Laeufer ohne Leistungsmesser — die
// Mehrheit hier — waere ein ZWO-Export eine Datei, die das Ziel STILL fallen
// laesst. Also dieselbe Fehlerklasse, gegen die oben argumentiert wird. FIT
// traegt jeden Zieltyp, den WatchPlan halten kann.

import { FitWriter } from "@markw65/fit-file-writer";
import type { WatchPlan, WatchSingleStep, WatchSport, WatchStepTarget } from "@/db/schema";
import { schreibeWiederholungenAus } from "./uhr/abbildung";

// ── Die fuenf Einheiten-Fallen, mit Einheit im Namen ────────────────────────
//
// Jede einzelne davon wuerde eine Datei erzeugen, die parst und trotzdem falsch
// ist. Deshalb als benannte Konstanten statt als Zahl im Ausdruck.
/** FIT erwartet Dauern in MILLISEKUNDEN, nicht Sekunden. */
const MS_PRO_MINUTE = 60_000;
/** FIT erwartet Distanzen in ZENTIMETERN. */
const CM_PRO_METER = 100;
/** Pulswerte werden mit +100 versetzt uebertragen (0-100 waeren Prozentwerte). */
const HR_OFFSET_BPM = 100;
/** Leistungswerte werden mit +1000 versetzt (0-1000 waeren Prozentwerte). */
const POWER_OFFSET_W = 1000;
/** Geschwindigkeit in MILLIMETERN pro Sekunde. */
const MM_PRO_METER = 1000;

/**
 * Sportart-Zuordnung als ERLAUBNISLISTE.
 *
 * Unbekanntes landet bewusst auf "generic" statt auf einer geratenen Nummer —
 * dieselbe Vorsicht wie bei den Garmin-Sportart-IDs (lib/garminSportTypes.ts),
 * wo eine geratene ID entweder abgelehnt oder falsch beschriftet worden waere.
 */
const SPORT_MAP: Record<WatchSport, { sport: string; sub?: string }> = {
  running: { sport: "running" },
  cycling: { sport: "cycling" },
  swimming: { sport: "swimming" },
  walking: { sport: "walking" },
  hiking: { sport: "hiking" },
  strength: { sport: "training", sub: "strength_training" },
  cardio: { sport: "training", sub: "cardio_training" },
  hiit: { sport: "training", sub: "cardio_training" },
  yoga: { sport: "training", sub: "yoga" },
  pilates: { sport: "training", sub: "pilates" },
  rowing: { sport: "rowing" },
  elliptical: { sport: "fitness_equipment", sub: "elliptical" },
  other: { sport: "generic" },
};

/** FIT-Intensitaet je Schritt-Typ. */
const INTENSITY: Record<WatchSingleStep["stepType"], string> = {
  warmup: "warmup",
  interval: "active",
  recovery: "recovery",
  cooldown: "cooldown",
  rest: "rest",
};

type FitSchritt = {
  name?: string;
  intensity: string;
  durationType: "time" | "distance" | "open";
  durationValue?: number;
  target?: WatchStepTarget;
};

/**
 * Flacht Wiederholungsbloecke aus — ueber DIESELBE Funktion, die auch die
 * Abbildung (lib/uhr/abbildung.ts) benutzt. Vorher stand das Ausschreiben hier
 * als eigene Schleife; zwei Fassungen derselben Regel waeren die naechste
 * Stelle, an der Datei und Verlustmeldung auseinanderlaufen koennten.
 */
function flach(plan: WatchPlan): FitSchritt[] {
  const out: FitSchritt[] = [];
  const einzeln = (s: WatchSingleStep) => {
    const name = (s.description ?? "").slice(0, 30) || undefined;
    if (s.durationMinutes != null && s.durationMinutes > 0) {
      out.push({
        name,
        intensity: INTENSITY[s.stepType],
        durationType: "time",
        // Bruchteil-Minuten auf mindestens eine Sekunde runden — 0 waere ein
        // Schritt ohne Dauer, den die Uhr sofort ueberspringt.
        durationValue: Math.max(1000, Math.round(s.durationMinutes * MS_PRO_MINUTE)),
        target: s.target,
      });
      return;
    }
    if (s.distanceMeters != null && s.distanceMeters > 0) {
      out.push({
        name,
        intensity: INTENSITY[s.stepType],
        durationType: "distance",
        durationValue: Math.round(s.distanceMeters * CM_PRO_METER),
        target: s.target,
      });
      return;
    }
    // Weder Dauer noch Distanz: offener Schritt (bis der Athlet weiterdrueckt)
    // statt eines Schritts, der sofort vorbei ist.
    out.push({ name, intensity: INTENSITY[s.stepType], durationType: "open", target: s.target });
  };

  // FIT kann Wiederholungen nativ (repeat_until_steps_cmplt), aber das
  // braucht Rueckwaerts-Indizes und ist die haeufigste Fehlerquelle beim
  // Erzeugen. Ausgeschrieben ist die Datei etwas laenger und dafuer
  // nachweislich richtig — bei hoechstens ein paar Dutzend Schritten ist
  // das der bessere Handel.
  for (const s of schreibeWiederholungenAus(plan.steps)) einzeln(s);
  return out;
}

/** Zielwerte in die FIT-Darstellung, inkl. der Versatz-Fallen. */
function ziel(t: WatchStepTarget | undefined): {
  target_type: string;
  target_value: number;
  custom_target_value_low: number;
  custom_target_value_high: number;
} {
  // Ohne Ziel: "open" mit Nullen — NICHT weglassen, sonst erbt der Schritt
  // je nach Geraet das Ziel des vorherigen.
  if (!t) return { target_type: "open", target_value: 0, custom_target_value_low: 0, custom_target_value_high: 0 };

  if (t.type === "heart_rate") {
    return {
      target_type: "heart_rate",
      // 0 heisst "eigener Bereich statt einer Geraete-Zone".
      target_value: 0,
      custom_target_value_low: Math.round(t.min) + HR_OFFSET_BPM,
      custom_target_value_high: Math.round(t.max) + HR_OFFSET_BPM,
    };
  }
  if (t.type === "power") {
    return {
      target_type: "power",
      target_value: 0,
      custom_target_value_low: Math.round(t.min) + POWER_OFFSET_W,
      custom_target_value_high: Math.round(t.max) + POWER_OFFSET_W,
    };
  }
  // Pace kommt als min/km herein, FIT will Geschwindigkeit in mm/s — dabei
  // DREHT SICH min und max um: die schnellere Pace (kleinere Zahl) ist die
  // HOEHERE Geschwindigkeit.
  const nachMmProS = (minProKm: number) => Math.round((MM_PRO_METER * MM_PRO_METER) / (minProKm * 60));
  const schnell = nachMmProS(Math.min(t.min, t.max));
  const langsam = nachMmProS(Math.max(t.min, t.max));
  return {
    target_type: "speed",
    target_value: 0,
    custom_target_value_low: langsam,
    custom_target_value_high: schnell,
  };
}

/**
 * Baut die FIT-Datei. Gibt die Bytes zurueck, schreibt nichts.
 *
 * Rueckgabe ist ausdruecklich ein Uint8Array-AUSSCHNITT auf den tatsaechlich
 * beschriebenen Bereich — nicht `dv.buffer`, der ist typischerweise groesser
 * und wuerde eine Datei mit Nullen am Ende erzeugen.
 */
export function baueWorkoutFit(plan: WatchPlan, name: string, zeitpunkt = new Date()): Uint8Array {
  const schritte = flach(plan);
  if (schritte.length === 0) throw new Error("Diese Einheit hat keine Schritte, aus denen sich eine Datei bauen liesse.");

  const w = new FitWriter();
  const s = SPORT_MAP[plan.sport] ?? SPORT_MAP.other;

  w.writeMessage("file_id", {
    type: "workout",
    manufacturer: "development",
    product: 0,
    serial_number: 1,
    time_created: w.time(zeitpunkt),
  });

  w.writeMessage("workout", {
    wkt_name: name.slice(0, 30),
    sport: s.sport as never,
    ...(s.sub ? { sub_sport: s.sub as never } : {}),
    num_valid_steps: schritte.length,
  });

  schritte.forEach((sch, i) => {
    const z = ziel(sch.target);
    // EINE Typzusicherung fuer die ganze Nachricht, mit Begruendung:
    // die Bibliothek typisiert `target_value` als Masken-OBJEKT (Zonennummer
    // plus reserved/selected-Optionen) und die Enum-Felder als Literal-Unions,
    // die sich aus unseren eigenen Typen heraus nicht ausdruecken lassen.
    //
    // Das ist vertretbar, weil die Bibliothek zur LAUFZEIT prueft und bei einem
    // unbekannten Feld WIRFT — genau die Eigenschaft, wegen der sie gewaehlt
    // wurde. Und das Ergebnis ist gegen Garmins eigenen Decoder geprueft: er
    // liest daraus targetHrZone/targetSpeedZone 0 ("eigener Bereich statt
    // Geraete-Zone") sowie die richtigen Dauern und Grenzen.
    const msg = {
      message_index: i,
      ...(sch.name ? { wkt_step_name: sch.name } : {}),
      intensity: sch.intensity,
      duration_type: sch.durationType,
      ...(sch.durationValue != null ? { duration_value: sch.durationValue } : {}),
      target_type: z.target_type,
      target_value: z.target_value,
      custom_target_value_low: z.custom_target_value_low,
      custom_target_value_high: z.custom_target_value_high,
    } as unknown as Parameters<typeof w.writeMessage<"workout_step", never>>[1];
    w.writeMessage("workout_step", msg);
  });

  const dv = w.finish();
  return new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength);
}

/** Dateiname ohne Sonderzeichen — landet in einem Content-Disposition-Header. */
export function fitDateiname(datum: string, titel: string): string {
  const sauber = titel
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `${datum}${sauber ? `-${sauber}` : ""}.fit`;
}
