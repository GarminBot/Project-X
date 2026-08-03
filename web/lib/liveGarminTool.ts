// Gibt dem Coach Zugriff auf LIVE-Garmin-Daten (statt nur der zuletzt
// synchronisierten Momentaufnahme in der DB) — auf ausdrücklichen
// Nutzerwunsch, in Anlehnung an sein früheres privates Garmin-MCP mit >120
// Einzel-Tools. Bewusst EIN Tool mit einer category statt vieler
// Einzel-Tools, wie auch die anderen Coach-Tools (siehe lib/coachTools.ts).
// Deckt die für Coaching relevanten Kategorien ab, die garmin-connect-sdk
// öffentlich/stabil unterstützt (kein Golf/Menstruations-/Ernährungs-
// Tracking o.ä. — nicht relevant und teils nur über undokumentierte
// Endpunkte erreichbar, siehe garminAuth.ts für die Risiken davon). Rein
// lesend, schreibt nichts — im Unterschied zu push_workout_to_watch/
// update_training_plan.
//
// Nutzt für Schlaf/HRV denselben Roh-Request-Bypass wie syncGarminForUser
// (garminRawGet in garminConnect.ts) — die SDK-eigenen Methoden werfen für
// diese beiden Felder bei praktisch jedem Tag eine GarminValidationError
// (siehe Kommentar dort).

import type Anthropic from "@anthropic-ai/sdk";
import { formatPace } from "./analyticsShaping";
import { garminRawGet, garminRawGetAny, restoreGarminSession } from "./garminConnect";
import { fetchGarminSnapshot, formatDauer, syncGarminSnapshot } from "./garminMetrics";
import { parseSchlafDetail, renderSchlafDetail } from "./garminSleep";
import { todayIsoZurich } from "./time";

export const LIVE_GARMIN_TOOL: Anthropic.Tool = {
  name: "get_live_garmin_data",
  description:
    "Aktuelle Garmin-Werte live abrufen: Trainingsstatus, VO2max, Training Readiness, Wettkampfprognosen, Schwellenwerte (FTP/Laktatschwelle), Endurance-/Hill-Score, Bestleistungen, Schlaf inkl. Phasen (Tief/REM/Leicht/Wach) und Schlafscore, Runden/Intervalle einer Einheit, HRV, Ruhepuls, Stress, Body Battery, Schritte, Zeit je Herzfrequenz-Zone einer Aktivitaet, neueste Aktivitaeten.",
  input_schema: {
    type: "object",
    properties: {
      category: {
        type: "string",
        enum: ["training_status", "readiness", "race_predictions", "thresholds", "records", "sleep", "hrv", "resting_heart_rate", "stress", "body_battery", "activity_zones", "activity_splits", "recent_activities", "all"],
        description:
          "training_status: Garmins eigenes Urteil (produktiv/overreaching/...), VO2max, akute Last. readiness: Training Readiness inkl. Garmins Begruendung und Erholungszeit. race_predictions: Garmins Prognosen fuer 5k/10k/HM/Marathon. thresholds: Laktatschwelle (Puls und Pace) und FTP. records: persoenliche Bestleistungen. all: alles auf einmal, neu geholt. sleep: Gesamtdauer UND Phasen (Tief/REM/Leicht/Wach in Minuten), Schlafscore, Atmung, SpO2. hrv/resting_heart_rate/stress/body_battery: Tageswert fuer ein Datum (Default heute). activity_zones: Minuten je Herzfrequenz-Zone einer einzelnen Einheit (ohne Angabe die zuletzt aufgezeichnete). activity_splits: die einzelnen Runden/Intervalle einer Einheit mit Distanz, Zeit, Pace und Puls — damit laesst sich pruefen, ob eine geplante Intervall-Einheit wirklich getroffen wurde. recent_activities: Liste der letzten Aktivitaeten direkt von Garmin.",
      },
      date: { type: "string", description: "YYYY-MM-DD, nur für die Tageswert-Kategorien. Default: heute." },
      days: { type: "number", description: "Nur für recent_activities: wie viele Tage zurück (Default 3, max 14)." },
      activityId: { type: "number", description: "Nur für activity_zones/activity_splits: Garmins Aktivitäts-ID. Ohne Angabe wird die letzte (bzw. die des Datums) genommen." },
    },
    required: ["category"],
  },
};

export type LiveGarminToolInput = {
  category:
    | "training_status"
    | "readiness"
    | "race_predictions"
    | "thresholds"
    | "records"
    | "all"
    | "sleep"
    | "hrv"
    | "resting_heart_rate"
    | "stress"
    | "body_battery"
    | "activity_zones"
    | "activity_splits"
    | "recent_activities";
  date?: string;
  days?: number;
  activityId?: number;
};

function todayIso(): string {
  return todayIsoZurich();
}

const istObj = (v: unknown): v is Record<string, unknown> =>
  Boolean(v) && typeof v === "object" && !Array.isArray(v);

/**
 * Sucht die gemeinte Einheit — ohne activityId die zuletzt aufgezeichnete
 * (bzw. die des angegebenen Datums). Der Athlet fragt praktisch immer nach
 * "meinem letzten Training", nie nach einer ID, die er gar nicht kennt.
 * Gibt bei Misserfolg den fertigen Antworttext zurueck statt zu werfen.
 */
async function waehleAktivitaet(
  sdk: { activities: { listAll: (o: { startDate: Date; endDate: Date }) => Promise<{ activityId: number | string; activityName?: string | null; startTimeLocal?: string | null }[]> } },
  input: LiveGarminToolInput,
  dateIso: string,
): Promise<{ id: number | string; name: string } | string> {
  if (input.activityId != null) return { id: input.activityId, name: "" };
  const seit = new Date(`${dateIso}T00:00:00.000Z`);
  if (!input.date) seit.setDate(seit.getDate() - 7);
  const liste = await sdk.activities.listAll({ startDate: seit, endDate: new Date(`${dateIso}T23:59:59.000Z`) });
  const treffer = input.date ? liste.find((a) => a.startTimeLocal?.slice(0, 10) === dateIso) : liste[0];
  if (!treffer) return `Keine passende Aktivität bei Garmin gefunden (${dateIso}).`;
  return { id: treffer.activityId, name: treffer.activityName ?? "" };
}

export async function executeLiveGarminTool(userId: string, input: LiveGarminToolInput): Promise<string> {
  // Die Garmin-eigenen Trainingskennzahlen laufen ueber lib/garminMetrics.ts
  // (eigene Endpunkte, nicht im SDK enthalten) — deshalb VOR dem
  // Session-Restore des SDK behandelt.
  const kennzahlKategorien = ["training_status", "readiness", "race_predictions", "thresholds", "records", "all"];
  if (kennzahlKategorien.includes(input.category)) {
    return kennzahlen(userId, input);
  }

  const restored = await restoreGarminSession(userId);
  if ("error" in restored) return restored.error;
  const { sdk } = restored;
  const dateIso = input.date ?? todayIso();
  const date = new Date(`${dateIso}T00:00:00.000Z`);

  try {
    switch (input.category) {
      case "sleep": {
        const displayName = await sdk.user.getDisplayName();
        const payload = await garminRawGet(userId, `/wellness-service/wellness/dailySleepData/${displayName}`, {
          date: dateIso,
          nonSleepBufferMinutes: "60",
        });
        const dto = payload?.dailySleepDTO as Record<string, unknown> | undefined;
        const seconds = dto && typeof dto.sleepTimeSeconds === "number" ? dto.sleepTimeSeconds : null;
        // Phasen kommen aus DERSELBEN Antwort — sie wurden hier bisher nur
        // nicht gelesen. Genau deshalb bekam der Athlet auf "wie lang in
        // welcher Phase?" trotz Live-Abfrage nur die Gesamtsumme.
        const detail = renderSchlafDetail(parseSchlafDetail(payload));
        if (seconds == null && !detail) {
          return `Keine Schlafdaten von Garmin für ${dateIso} verfügbar (live abgefragt).`;
        }
        const summe = seconds != null ? `${Math.round((seconds / 3600) * 10) / 10} h` : "Dauer unbekannt";
        return `Schlaf ${dateIso}: ${summe}${detail ? `. ${detail}` : ""} (live von Garmin abgefragt).`;
      }
      case "activity_splits": {
        // Runden/Intervalle einer Einheit. Das schliesst den Soll-Ist-Abgleich
        // auf Einheits-EBENE: der Coach pusht strukturierte Intervalle auf die
        // Uhr (lib/garminWorkouts.ts), konnte danach aber nur Gesamtdistanz und
        // Ø-Puls lesen — ob die 6x800m getroffen wurden, war nicht erkennbar.
        const gewaehlt = await waehleAktivitaet(sdk, input, dateIso);
        if (typeof gewaehlt === "string") return gewaehlt;
        const payload = await garminRawGetAny(userId, `/activity-service/activity/${gewaehlt.id}/splits`);
        const runden = (istObj(payload) && Array.isArray(payload.lapDTOs) ? payload.lapDTOs : Array.isArray(payload) ? payload : []) as Record<string, unknown>[];
        if (runden.length === 0) return `Garmin liefert für diese Einheit keine Runden (evtl. ohne Rundentaste aufgezeichnet).`;
        const zahl = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
        const zeilen = runden.slice(0, 40).map((r, i) => {
          const m = zahl(r.distance);
          const sek = zahl(r.duration) ?? zahl(r.movingDuration);
          const hr = zahl(r.averageHR);
          const speed = zahl(r.averageSpeed);
          const teile = [
            m != null ? (m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m)} m`) : null,
            sek != null ? `${Math.floor(sek / 60)}:${String(Math.round(sek % 60)).padStart(2, "0")}` : null,
            // Pace nur, wo sie Sinn ergibt — bei sehr kleinen Werten (Rad in m/s
            // ist gross, Gehen klein) waere min/km irrefuehrend.
            speed != null && speed > 0.5 && speed < 8 ? formatPace(1000 / speed / 60) : null,
            hr != null ? `${Math.round(hr)} bpm` : null,
          ].filter(Boolean);
          return `${i + 1}. ${teile.join(", ") || "keine Werte"}`;
        });
        const rest = runden.length > 40 ? ` (${runden.length - 40} weitere Runden ausgelassen)` : "";
        return `Runden${gewaehlt.name ? ` für "${gewaehlt.name}"` : ""} (live von Garmin):\n${zeilen.join("\n")}${rest}`;
      }
      case "activity_zones": {
        const gewaehlt = await waehleAktivitaet(sdk, input, dateIso);
        if (typeof gewaehlt === "string") return gewaehlt;
        const { id, name } = gewaehlt;
        const zonen = await garminRawGetAny(userId, `/activity-service/activity/${id}/hrTimeInZones`);
        if (!Array.isArray(zonen) || zonen.length === 0) {
          return `Garmin liefert für diese Aktivität keine Zonen-Aufteilung (evtl. ohne Pulsgurt/Uhr aufgezeichnet).`;
        }
        const zeilen = (zonen as Record<string, unknown>[])
          .map((z) => {
            const nr = typeof z.zoneNumber === "number" ? z.zoneNumber : null;
            const sek = typeof z.secsInZone === "number" ? z.secsInZone : 0;
            const von = typeof z.zoneLowBoundary === "number" ? z.zoneLowBoundary : null;
            if (nr == null || sek < 1) return null;
            return `Zone ${nr}${von != null ? ` (ab ${von} bpm)` : ""}: ${Math.round(sek / 60)} Min`;
          })
          .filter(Boolean);
        if (zeilen.length === 0) return `Garmin liefert für diese Aktivität keine Zeit in den Zonen.`;
        return `Zonen-Aufteilung${name ? ` für "${name}"` : ""} (live von Garmin): ${zeilen.join(", ")}.`;
      }
      case "hrv": {
        const payload = await garminRawGet(userId, `/hrv-service/hrv/${dateIso}`);
        const summary = payload?.hrvSummary as Record<string, unknown> | undefined;
        const value = summary?.lastNightAvg ?? summary?.weeklyAvg;
        return typeof value === "number"
          ? `HRV ${dateIso}: ${Math.round(value)} ms (live von Garmin abgefragt).`
          : `Keine HRV-Daten von Garmin für ${dateIso} verfügbar (live abgefragt).`;
      }
      case "resting_heart_rate": {
        const hr = await sdk.health.getHeartRate(date);
        const values = (hr.heartRateValues ?? []).map(([, v]) => v).filter((v): v is number => v != null);
        return values.length > 0
          ? `Ruhepuls-Näherung (Tagesminimum) ${dateIso}: ${Math.min(...values)} bpm (live von Garmin abgefragt).`
          : `Keine Herzfrequenzdaten von Garmin für ${dateIso} verfügbar (live abgefragt).`;
      }
      case "stress": {
        const stress = await sdk.health.getStress(date);
        const values = (stress.stressValues ?? []).map(([, v]) => v).filter((v): v is number => v != null);
        if (values.length === 0) return `Keine Stressdaten von Garmin für ${dateIso} verfügbar (live abgefragt).`;
        const avg = Math.round(values.reduce((s, v) => s + v, 0) / values.length);
        return `Stress ${dateIso}: Ø ${avg}/100, aktuellster Wert ${values[values.length - 1]}/100 (live von Garmin abgefragt).`;
      }
      case "body_battery": {
        const bb = await sdk.health.getBodyBattery(date);
        const points = Array.isArray(bb) ? bb : [bb];
        const point = points.find((p) => p.calendarDate === dateIso) ?? points[0];
        const values = point?.bodyBatteryValuesArray ?? [];
        const last = [...values].reverse().find(([, v]) => v != null);
        return last
          ? `Body Battery ${dateIso}: aktuellster Wert ${last[1]}/100 (live von Garmin abgefragt).`
          : `Keine Body-Battery-Daten von Garmin für ${dateIso} verfügbar (live abgefragt).`;
      }
      case "recent_activities": {
        const days = Math.min(Math.max(input.days ?? 3, 1), 14);
        const since = new Date();
        since.setDate(since.getDate() - days);
        const activities = await sdk.activities.listAll({ startDate: since, endDate: new Date() });
        if (activities.length === 0) return `Keine Aktivitäten der letzten ${days} Tage direkt bei Garmin gefunden (live abgefragt).`;
        const lines = activities
          .slice(0, 10)
          .map(
            (a) =>
              `- ${a.startTimeLocal?.slice(0, 10) ?? "?"}: ${a.activityName ?? "Aktivität"} (${a.activityType?.typeKey ?? "?"}${
                a.distance ? `, ${Math.round((a.distance / 1000) * 10) / 10} km` : ""
              }${a.duration ? `, ${Math.round(a.duration / 60)} Min` : ""})`,
          );
        return `Aktivitäten der letzten ${days} Tage direkt von Garmin (live, evtl. noch nicht im regulären Sync):\n${lines.join("\n")}`;
      }
      default:
        return `Unbekannte Kategorie "${input.category}".`;
    }
  } catch (err) {
    console.error(`executeLiveGarminTool: fehlgeschlagen für User ${userId} (${input.category}):`, err);
    return `Live-Abfrage bei Garmin fehlgeschlagen: ${err instanceof Error ? err.message : "unbekannter Fehler"}`;
  }
}


/**
 * Garmins eigene Trainingsanalyse. Holt bei "all" bewusst frisch (force),
 * sonst reicht der zuletzt abgelegte Schnappschuss — der ist hoechstens 20
 * Minuten alt und schont Garmins Rate-Limit.
 */
async function kennzahlen(userId: string, input: LiveGarminToolInput): Promise<string> {
  const datum = input.date ?? todayIso();
  const snap = input.date
    ? await fetchGarminSnapshot(userId, datum)
    : await syncGarminSnapshot(userId, { force: input.category === "all" });
  if (!snap) return "Garmin hat aktuell keine Kennzahlen geliefert (Geraet moeglicherweise nicht synchronisiert).";

  const teile: string[] = [];
  const nimm = (bedingung: boolean, text: string | null) => {
    if (bedingung && text) teile.push(text);
  };
  const c = input.category;
  const alles = c === "all";

  nimm(
    alles || c === "training_status",
    [
      snap.trainingStatus && `Trainingsstatus: ${snap.trainingStatus}`,
      snap.vo2maxRunning != null && `VO2max Lauf ${snap.vo2maxRunning}`,
      snap.vo2maxCycling != null && `VO2max Rad ${snap.vo2maxCycling}`,
      snap.fitnessAge != null && `Fitnessalter ${snap.fitnessAge}`,
      snap.acuteLoad != null && `akute Last ${Math.round(snap.acuteLoad)}`,
      snap.loadRatio != null && `Last-Verhaeltnis ${snap.loadRatio.toFixed(2)}`,
      snap.enduranceScore != null && `Endurance Score ${snap.enduranceScore}`,
      snap.hillScore != null && `Hill Score ${snap.hillScore}`,
    ]
      .filter(Boolean)
      .join(", ") || null,
  );

  nimm(
    alles || c === "readiness",
    [
      snap.readinessScore != null && `Training Readiness ${snap.readinessScore}/100`,
      snap.readinessLevel && `Stufe ${snap.readinessLevel}`,
      snap.recoveryTimeHours != null && `Erholung noch ${snap.recoveryTimeHours} h`,
      snap.readinessFeedback && `Garmin sagt: ${snap.readinessFeedback}`,
    ]
      .filter(Boolean)
      .join(", ") || null,
  );

  const prognosen = ([
    ["5 km", snap.race5kSec],
    ["10 km", snap.race10kSec],
    ["Halbmarathon", snap.raceHalfSec],
    ["Marathon", snap.raceMarathonSec],
  ] as [string, number | null][])
    .map(([label, sek]) => {
      const t = formatDauer(sek);
      return t ? `${label} ${t}` : null;
    })
    .filter(Boolean);
  nimm(alles || c === "race_predictions", prognosen.length ? `Garmin-Prognose: ${prognosen.join(", ")}` : null);

  nimm(
    alles || c === "thresholds",
    [
      snap.lactateThresholdHr != null && `Schwellenpuls ${snap.lactateThresholdHr} bpm`,
      snap.lactateThresholdPace != null && `Schwellenpace ${snap.lactateThresholdPace.toFixed(2)} min/km`,
      snap.ftpWatts != null && `FTP ${snap.ftpWatts} W`,
    ]
      .filter(Boolean)
      .join(", ") || null,
  );

  // OFFEN: formatDauer nimmt an, dass jeder Rekordwert eine ZEIT in Sekunden
  // ist. Garmin mischt aber Einheiten je nach Rekordart (Sekunden bei
  // "5 km", Meter bei "Laengster Lauf", Watt bei Leistungsrekorden) — ein
  // Distanzrekord kaeme hier als Uhrzeit heraus. Der Pfad ist derzeit
  // unerreichbar, weil personalRecords ohne echtes Typ-Label leer bleibt
  // (siehe lib/garminMetrics.ts). Sobald der naechste Sync die tatsaechlichen
  // Feldnamen in `ohneWert` zeigt, gehoert hier die Einheit mitgefuehrt statt
  // angenommen.
  const prs = Object.entries(snap.personalRecords);
  nimm(
    (alles || c === "records") && prs.length > 0,
    `Bestleistungen: ${prs.map(([k, v]) => `${k} ${formatDauer(v) ?? v}`).join(", ")}`,
  );

  if (alles) {
    nimm(
      true,
      [
        snap.steps != null && `${snap.steps} Schritte`,
        snap.intensityMinutes != null && `${snap.intensityMinutes} Intensitaetsminuten`,
        snap.averageStress != null && `Stress ${snap.averageStress}`,
        snap.respirationAvg != null && `Atmung ${snap.respirationAvg}/min`,
        snap.spo2Avg != null && `SpO2 ${snap.spo2Avg}%`,
      ]
        .filter(Boolean)
        .join(", ") || null,
    );
  }

  if (teile.length === 0) {
    // Ehrlich benennen, WARUM nichts kam — nicht jedes Garmin-Geraet rechnet
    // jede Kennzahl (Hill Score und Endurance Score z.B. nur auf neueren
    // Uhren), und ohne getragene Uhr gibt es an dem Tag schlicht nichts.
    const grund = snap.fehlgeschlagen.length > 0 ? ` (${snap.fehlgeschlagen.slice(0, 2).join("; ")})` : "";
    return `Fuer ${datum} liefert Garmin dazu keinen Wert${grund}. Abgefragt wurden: ${snap.erfolgreich.join(", ") || "nichts"}.`;
  }
  return `Garmin (${snap.date}): ${teile.join(" | ")}`;
}
