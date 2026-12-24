// Live-Werkzeuge fuer Polar (Phase 10).
//
// Der Sync legt Schlafdauer, Ruhepuls, HRV und Gewicht ab. Zwei Dinge nimmt er
// bewusst nicht mit, und beide sind hier zu haben:
//   - NIGHTLY RECHARGE im Detail (ANS-Ladung, Atemfrequenz). Der Statuswert
//     1-6 laesst sich nicht sinnvoll auf unsere 0-100-Skala rechnen, ohne eine
//     Skala zu erfinden — als Auskunft im Klartext ist er dagegen brauchbar.
//   - CARDIO LOAD, Polars eigenes Trainingslast-Urteil. Es NEBEN unsere
//     gerechnete Last zu legen waere gefaehrlich, wenn beide dasselbe Etikett
//     traegen; auf Nachfrage und ausdruecklich als Polars Urteil benannt ist
//     es eine zweite Meinung — so wie Garmins Trainingsstatus.

import type { LiveWerkzeug } from "./hilfe";
import { block, z } from "./hilfe";
import { polarRawGet } from "../polar";
import { NUR_AUF_FRAGE } from "../uhrwerte";

type Recharge = {
  date?: string;
  heart_rate_avg?: number;
  heart_rate_variability_avg?: number;
  breathing_rate_avg?: number;
  nightly_recharge_status?: number;
  ans_charge?: number;
};

/** Polars eigene Stufen. Die Bedeutung steht in ihrer Spezifikation. */
const RECHARGE_STATUS: Record<number, string> = {
  1: "sehr schlecht",
  2: "schlecht",
  3: "kompensiert",
  4: "gut",
  5: "sehr gut",
  6: "ausgezeichnet",
};

const RECHARGE: LiveWerkzeug = {
  provider: "polar",
  suchbegriffe:
    "Polar, Nightly Recharge, naechtliche Erholung, ANS, autonomes Nervensystem, Atemfrequenz nachts, Polar Erholung, nightly recharge, ans charge, breathing rate",
  definition: {
    name: "get_polar_recharge",
    description:
      "Naechtlicher Puls, HRV und Atemfrequenz der letzten Naechte von Polar. Schlaf und HRV stehen schon in deinem Kontext — hol das hier fuer die Atemfrequenz. Polars Nightly Recharge (Status, ANS-Ladung) kommt nur mit, wenn er danach fragt.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  async ausfuehren(_userId, token, _input, urteil) {
    const a = await polarRawGet<{ recharges?: Recharge[] }>("/v3/users/nightly-recharge", token);
    const naechte = (a?.recharges ?? []).slice(0, 5);
    if (naechte.length === 0) return "Polar hat gerade keine Nightly-Recharge-Naechte.";
    return block(
      urteil ? "Polar Nightly Recharge" : "Messwerte der Nacht von Polar",
      naechte.map((n) => {
        const status =
          typeof n.nightly_recharge_status === "number"
            ? `${RECHARGE_STATUS[n.nightly_recharge_status] ?? "?"} (${n.nightly_recharge_status}/6)`
            : "—";
        const vorn = urteil ? `${status}, ANS ${z(n.ans_charge, 1)}, ` : "";
        return `- ${n.date ?? "?"}: ${vorn}Puls ${z(n.heart_rate_avg, 0, " bpm")}, HRV ${z(n.heart_rate_variability_avg, 0, " ms")}, Atmung ${z(n.breathing_rate_avg, 1, "/min")}`;
      }),
    );
  },
};

type PhysicalInfo = {
  weight?: number;
  height?: number;
  maximum_heart_rate?: number;
  resting_heart_rate?: number;
  aerobic_threshold?: number;
  anaerobic_threshold?: number;
  vo2_max?: number;
};

const SCHWELLEN: LiveWerkzeug = {
  provider: "polar",
  suchbegriffe:
    "Polar Schwellen, aerobe Schwelle, anaerobe Schwelle, VO2max bei Polar, Maximalpuls, Polar physical info, threshold, vo2 max, maximum heart rate",
  definition: {
    name: "get_polar_thresholds",
    description:
      "Die Werte, die POLAR fuer den Athleten fuehrt: aerobe und anaerobe Schwelle, VO2max, Maximalpuls. Nur zur Auskunft und zum Abgleich — uebernommen wird nichts automatisch; wenn ein Wert stimmen soll, traegst du ihn mit update_performance_settings ein.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  async ausfuehren(_userId, token) {
    const p = await polarRawGet<PhysicalInfo>("/v3/users/physical-info", token);
    if (!p) return "Polar hat keine Profilwerte hinterlegt.";
    return block("Polar-Profilwerte", [
      typeof p.vo2_max === "number" ? `- VO2max: ${z(p.vo2_max, 0)}` : null,
      typeof p.maximum_heart_rate === "number" ? `- Maximalpuls: ${z(p.maximum_heart_rate, 0, " bpm")}` : null,
      typeof p.resting_heart_rate === "number" ? `- Ruhepuls (Profil, kein Tageswert): ${z(p.resting_heart_rate, 0, " bpm")}` : null,
      typeof p.aerobic_threshold === "number" ? `- Aerobe Schwelle: ${z(p.aerobic_threshold, 0, " bpm")}` : null,
      typeof p.anaerobic_threshold === "number" ? `- Anaerobe Schwelle: ${z(p.anaerobic_threshold, 0, " bpm")}` : null,
      typeof p.weight === "number" ? `- Gewicht laut Polar: ${z(p.weight, 1, " kg")}` : null,
    ]);
  },
};

type CardioLoad = {
  date?: string;
  cardio_load?: number;
  strain?: number;
  tolerance?: number;
  cardio_load_ratio?: number;
  cardio_load_status?: string;
};

const LAST: LiveWerkzeug = {
  provider: "polar",
  suchbegriffe:
    "Cardio Load, Polar Trainingslast, Polar Belastung, strain tolerance, Belastungsverhaeltnis, Polar Status, cardio load, training load polar",
  definition: {
    name: "get_polar_cardio_load",
    description:
      "POLARS EIGENES Lasturteil (Cardio Load, Strain, Tolerance, Status), nur wenn er danach fragt. Das ist eine zweite Meinung neben unserer gerechneten Trainingslast — nenn es immer als Polars Urteil, nie als unseres, sonst stehen zwei verschiedene Zahlen unter demselben Etikett.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  async ausfuehren(_userId, token, _input, urteil) {
    if (!urteil) return NUR_AUF_FRAGE;
    const a = await polarRawGet<{ "cardio-loads"?: CardioLoad[]; cardio_loads?: CardioLoad[] }>(
      "/v3/users/cardio-load",
      token,
    );
    // Polar schreibt den Schluessel je nach Endpunkt mit Binde- oder
    // Unterstrich — beides lesen statt auf eine Schreibweise zu wetten.
    const tage = (a?.["cardio-loads"] ?? a?.cardio_loads ?? []).slice(0, 5);
    if (tage.length === 0) return "Polar liefert gerade keine Cardio-Load-Werte.";
    return block(
      "Polars eigenes Lasturteil",
      tage.map(
        (t) =>
          `- ${t.date ?? "?"}: Last ${z(t.cardio_load, 1)}, Strain ${z(t.strain, 1)}, Toleranz ${z(t.tolerance, 1)}, Verhaeltnis ${z(t.cardio_load_ratio, 2)}${t.cardio_load_status ? `, Status ${t.cardio_load_status}` : ""}`,
      ),
    );
  },
};

export const POLAR_LIVE: LiveWerkzeug[] = [RECHARGE, SCHWELLEN, LAST];
