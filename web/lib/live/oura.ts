// Live-Werkzeuge fuer Oura (Phase 10).
//
// Der Sync legt Schlafdauer, Ruhepuls, HRV und den Readiness-Score ab. Was er
// wegwirft und hier zu haben ist:
//   - Die BESTANDTEILE der Readiness. Oura sagt nicht nur "68", sondern warum:
//     Koerpertemperatur, HRV-Balance, Erholungsindex, Vortagsbelastung. Das
//     ist der Unterschied zwischen "dein Wert ist niedrig" und "deine
//     Temperatur ist erhoeht".
//   - Die Tagesaktivitaet (Schritte, MET-Minuten, Inaktivitaet) — bei uns gibt
//     es das nur von Garmin.
//   - Nickerchen, Meditation und eigene Notizen (Sessions und Tags). Ein
//     Mittagsschlaf erklaert eine ungewoehnliche Nacht.

import type { LiveWerkzeug } from "./hilfe";
import { block, heuteIso, vorTagen, z } from "./hilfe";
import { ouraRawGet } from "../oura";

const TAGE = 7;

type Beitraege = Record<string, number | undefined>;
type ReadinessTag = { day: string; score?: number; temperature_deviation?: number; contributors?: Beitraege };
type ActivityTag = {
  day: string;
  score?: number;
  steps?: number;
  active_calories?: number;
  equivalent_walking_distance?: number;
  high_activity_time?: number;
  sedentary_time?: number;
};

/** Beitraege lesbar machen: aus "hrv_balance" wird "HRV-Balance". */
const BEITRAG_LABEL: Record<string, string> = {
  activity_balance: "Aktivitaetsbilanz",
  body_temperature: "Koerpertemperatur",
  hrv_balance: "HRV-Balance",
  previous_day_activity: "Vortagsbelastung",
  previous_night: "Vornacht",
  recovery_index: "Erholungsindex",
  resting_heart_rate: "Ruhepuls",
  sleep_balance: "Schlafbilanz",
  sleep_regularity: "Schlafregelmaessigkeit",
};

function beitraegeText(c: Beitraege | undefined): string | null {
  if (!c) return null;
  const teile = Object.entries(c)
    .filter(([, v]) => typeof v === "number")
    // Die schwaechsten zuerst — sie sind der Grund fuer den Wert.
    .sort((a, b) => (a[1] as number) - (b[1] as number))
    .slice(0, 4)
    .map(([k, v]) => `${BEITRAG_LABEL[k] ?? k} ${v}`);
  return teile.length ? `  schwaechste: ${teile.join(", ")}` : null;
}

const READINESS: LiveWerkzeug = {
  provider: "oura",
  suchbegriffe:
    "Oura, Oura Ring, Readiness, Bereitschaft, Erholung, warum ist mein Wert niedrig, Koerpertemperatur, Temperaturabweichung, HRV-Balance, Erholungsindex, oura readiness, contributors",
  definition: {
    name: "get_oura_readiness",
    description:
      "Die Abweichung der Koerpertemperatur der letzten Tage von Oura — hol das bei Verdacht auf einen Infekt. Ouras Readiness und ihre Bestandteile (HRV-Balance, Erholungsindex, Vortagsbelastung) kommen nur mit, wenn er danach fragt.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  async ausfuehren(_userId, token, _input, urteil) {
    const a = await ouraRawGet<{ data?: ReadinessTag[] }>(
      `/usercollection/daily_readiness?start_date=${vorTagen(TAGE)}&end_date=${heuteIso()}`,
      token,
    );
    const tage = (a.data ?? []).slice(-5).reverse();
    if (tage.length === 0) return `Oura hat fuer die letzten ${TAGE} Tage keine Readiness.`;
    const temperatur = (t: ReadinessTag): string | null =>
      typeof t.temperature_deviation === "number" ? `Temperatur ${t.temperature_deviation > 0 ? "+" : ""}${z(t.temperature_deviation, 2, " °C")}` : null;
    if (!urteil) return block("Abweichung der Koerpertemperatur von Oura", tage.map((t) => (temperatur(t) ? `- ${t.day}: ${temperatur(t)}` : null)));
    return block(
      "Oura-Readiness",
      tage.flatMap((t) => [`- ${t.day}: ${[z(t.score, 0), temperatur(t)].filter(Boolean).join(", ")}`, beitraegeText(t.contributors)]),
    );
  },
};

const AKTIVITAET: LiveWerkzeug = {
  provider: "oura",
  suchbegriffe:
    "Schritte, Schrittzahl, Tagesaktivitaet, Alltagsbewegung, wie viel bewegt, Sitzzeit, Inaktivitaet, aktive Kalorien, Oura Activity, steps, daily activity, sedentary",
  definition: {
    name: "get_oura_activity",
    description:
      "Ouras Tagesaktivitaet: Schritte, aktive Kalorien, Zeit in hoher Aktivitaet, Sitzzeit. Steht NICHT in deinem Kontext (Schritte gibt es dort nur von Garmin) — relevant fuer den Alltagsanteil im Kalorienbedarf und fuer die Frage, ob ein Ruhetag wirklich einer war.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  async ausfuehren(_userId, token) {
    const a = await ouraRawGet<{ data?: ActivityTag[] }>(
      `/usercollection/daily_activity?start_date=${vorTagen(TAGE)}&end_date=${heuteIso()}`,
      token,
    );
    const tage = (a.data ?? []).slice(-5).reverse();
    if (tage.length === 0) return `Oura hat fuer die letzten ${TAGE} Tage keine Aktivitaetsdaten.`;
    return block(
      "Oura-Tagesaktivitaet",
      tage.map(
        (t) =>
          `- ${t.day}: ${z(t.steps, 0)} Schritte, ${z(t.active_calories, 0, " kcal")} aktiv, hohe Aktivitaet ${z((t.high_activity_time ?? 0) / 60, 0, " Min")}, sitzend ${z((t.sedentary_time ?? 0) / 3600, 1, " h")}`,
      ),
    );
  },
};

type Session = { day: string; type?: string; start_datetime?: string; end_datetime?: string; mood?: string };
type Tag = { day: string; text?: string; tags?: string[] };

const NOTIZEN: LiveWerkzeug = {
  provider: "oura",
  suchbegriffe:
    "Nickerchen, Mittagsschlaf, Nap, Meditation, Atemuebung, Entspannung, Notiz im Ring, Tags, Oura Sessions, session, nap, meditation, tag",
  definition: {
    name: "get_oura_sessions",
    description:
      "Nickerchen, Meditations- und Atemsitzungen sowie eigene Notizen (Tags) aus Oura. Steht nirgends bei uns — erklaert oft eine ungewoehnliche Nacht oder einen abweichenden Erholungswert.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  async ausfuehren(_userId, token) {
    const [sessions, tags] = await Promise.all([
      ouraRawGet<{ data?: Session[] }>(
        `/usercollection/session?start_date=${vorTagen(TAGE)}&end_date=${heuteIso()}`,
        token,
      ).catch(() => ({ data: [] as Session[] })),
      ouraRawGet<{ data?: Tag[] }>(
        `/usercollection/enhanced_tag?start_date=${vorTagen(TAGE)}&end_date=${heuteIso()}`,
        token,
      ).catch(() => ({ data: [] as Tag[] })),
    ]);
    const zeilen = [
      ...(sessions.data ?? []).map((s) => {
        const min =
          s.start_datetime && s.end_datetime
            ? Math.round((Date.parse(s.end_datetime) - Date.parse(s.start_datetime)) / 60000)
            : null;
        return `- ${s.day}: ${s.type ?? "Sitzung"}${min ? `, ${min} Min` : ""}${s.mood ? `, Stimmung ${s.mood}` : ""}`;
      }),
      ...(tags.data ?? []).map((t) => `- ${t.day}: ${(t.tags ?? []).join(", ") || t.text || "Notiz"}`),
    ];
    if (zeilen.length === 0) return `Oura hat fuer die letzten ${TAGE} Tage keine Sitzungen oder Notizen.`;
    return block("Oura-Sitzungen und Notizen", zeilen);
  },
};

export const OURA_LIVE: LiveWerkzeug[] = [READINESS, AKTIVITAET, NOTIZEN];
