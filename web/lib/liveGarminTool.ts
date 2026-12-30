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
import { formatTempo, mergeDuplicateActivities } from "./analyticsShaping";
import { garminRawGet, garminRawGetAny, restoreGarminSession } from "./garminConnect";
import { beschreibeKalenderTag, holeKalenderTag } from "./garminKalender";
import { fetchGarminSnapshot, formatBestleistung, formatDauer, rekordDisziplin, syncGarminSnapshot, vo2maxLaufHinweis } from "./garminMetrics";
import { parseSchlafDetail, renderSchlafDetail } from "./garminSleep";
import { uhrTagKurz } from "./garminTag";
import { istOffiziell } from "./garminWeg";
import { shiftIsoDate, todayIsoZurich } from "./time";
import { NUR_AUF_FRAGE } from "./uhrwerte";
import { disziplinReihenfolge, hauptSportBucket, laufRadFolge, ordneNachDisziplin, type Disziplin } from "./sportreihe";

export const LIVE_GARMIN_TOOL: Anthropic.Tool = {
  name: "get_live_garmin_data",
  // KURZ HALTEN. Diese Beschreibung geht bei jeder Nachricht mit, in der das
  // Werkzeug geladen ist — und seit dem 26.08. sind das ALLE Nachrichten,
  // samt der vollen ~2'500 Zeichen Schema. Sie ist Etikett fuer die
  // Werkzeug-Auswahl, kein Handbuch: was die einzelnen Kategorien liefern,
  // steht im enum-Feld darunter, und wann man sie nimmt, im Katalog
  // (lib/werkzeugKatalog.ts).
  description:
    "Live von Garmin lesen (nichts schreiben): VO2max, Prognosen, Schwellen, Schlaf, HRV, Ruhepuls, Stress, alle Messwerte einer Einheit (Schrittfrequenz, Bodenkontakt, Atmung, Leistung, Runden, Zonen, Verlauf), aeltere Historie, Garmins eigene Plaene. Garmins Urteile (Readiness, Erholungszeit, Body Battery, Trainingsstatus) nur, wenn er danach fragt.",
  input_schema: {
    type: "object",
    properties: {
      category: {
        type: "string",
        enum: [
          "training_status",
          "readiness",
          "race_predictions",
          "thresholds",
          "records",
          "sleep",
          "hrv",
          "resting_heart_rate",
          "stress",
          "body_battery",
          "activity_zones",
          "activity_splits",
          "activity_stream",
          "activity_extra",
          "recent_activities",
          "day_detail",
          "progress",
          "history",
          "nutrition_log",
          "blood_pressure",
          "garmin_plan",
          "profile_settings",
          "all",
        ],
        // Nur die Kategorien erklaeren, deren Name es NICHT schon sagt. Der
        // Rest (sleep, hrv, stress, records, ...) ist selbsterklaerend, und
        // jede Zeile hier geht bei jeder Nachricht mit.
        description:
          "training_status: Garmins Urteil, VO2max, akute Last. all: Status, Readiness, Prognosen, Schwellen und Rekorde zusammen. activity_zones: Minuten je Pulszone. activity_extra: ALLE Messwerte einer Einheit samt Vergleich mit aehnlich schnellen. activity_splits: jede Runde mit Tempo, Puls, Frequenz und Laufdynamik — Intervall-Soll-Ist. activity_stream: dieselben Werte im Verlauf der Einheit. progress: Umfang und Entwicklung dieser Werte ueber Wochen. day_detail: Puls-Tagesverlauf und Tagesereignisse. history: aeltere Einheiten, blaetternd — reicht hinter das 90-Tage-Sync-Fenster zurueck. garmin_plan MIT date: was an dem Tag auf der Uhr steht, je Eintrag mit id und der Angabe, ob er zum Plan gehoert oder eine Altlast ist — das ist die Kategorie fuer 'was liegt am Freitag' und fuers Aufraeumen. Ohne date: die Workout-Bibliothek ohne Termine.",
      },
      date: { type: "string", description: "YYYY-MM-DD. Tageswert-Kategorien (Default heute), activity_* (die Einheit dieses Tages) und garmin_plan (dort: welcher Tag im Uhr-Kalender)." },
      days: { type: "number", description: "Zeitraum: recent_activities (3, max 14), progress/blood_pressure (28, max 365). Bei resting_heart_rate den Verlauf statt eines Tageswerts." },
      activityId: { type: "number", description: "Aktivitäts-ID für activity_*. Ohne Angabe die letzte." },
      start: { type: "number", description: "Nur history: Blätter-Position, Schritte von 20 (Default 0 = neueste)." },
      objectId: { type: "string", description: "Nur garmin_plan: ID eines Workouts oder Plans." },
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
    | "activity_stream"
    | "activity_extra"
    | "recent_activities"
    | "day_detail"
    | "progress"
    | "history"
    | "nutrition_log"
    | "blood_pressure"
    | "garmin_plan"
    | "profile_settings";
  date?: string;
  days?: number;
  activityId?: number;
  start?: number;
  objectId?: string;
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
// Die SPORTART kommt mit zurueck: ohne sie muss jede Renderstelle raten, ob
// ein Tempo als min/km oder als km/h zu lesen ist — genau die Verwechslung,
// die der Athlet gemeldet hat.
async function waehleAktivitaet(
  sdk: {
    activities: {
      listAll: (o: { startDate: Date; endDate: Date }) => Promise<
        {
          activityId: number | string;
          activityName?: string | null;
          startTimeLocal?: string | null;
          activityType?: { typeKey?: string } | null;
        }[]
      >;
    };
  },
  input: LiveGarminToolInput,
  dateIso: string,
): Promise<{ id: number | string; name: string; typ: string } | string> {
  // Bei ausdruecklich genannter ID kennen wir die Sportart nicht — dann
  // entscheidet die Plausibilitaetsgrenze in formatTempo.
  if (input.activityId != null) return { id: input.activityId, name: "", typ: "" };
  const seit = new Date(`${dateIso}T00:00:00.000Z`);
  if (!input.date) seit.setDate(seit.getDate() - 7);
  const liste = await sdk.activities.listAll({ startDate: seit, endDate: new Date(`${dateIso}T23:59:59.000Z`) });
  const treffer = input.date ? liste.find((a) => a.startTimeLocal?.slice(0, 10) === dateIso) : liste[0];
  if (!treffer) return `Keine passende Aktivität bei Garmin gefunden (${dateIso}).`;
  return { id: treffer.activityId, name: treffer.activityName ?? "", typ: treffer.activityType?.typeKey ?? "" };
}

/** Laeuft die Verbindung ueber Garmins offizielle Schnittstelle? Dann antwortet lib/garminLesen.ts. */
async function offiziellVerbunden(userId: string): Promise<boolean> {
  const { getConnectionOhneToken } = await import("./repo");
  return istOffiziell(await getConnectionOhneToken(userId, "garmin"));
}

/**
 * `urteil`: darf die Antwort enthalten, was Garmin selbst ueber seine Erholung und Form urteilt? Nur, wenn er
 * danach gefragt hat (R-142). Sonst zaehlt seine eigene Erholung, und die steht im Kontext.
 */
export async function executeLiveGarminTool(userId: string, input: LiveGarminToolInput, urteil = true): Promise<string> {
  if (!urteil && (input.category === "readiness" || input.category === "body_battery")) return NUR_AUF_FRAGE;
  // Die Garmin-eigenen Trainingskennzahlen laufen ueber lib/garminMetrics.ts
  // (eigene Endpunkte, nicht im SDK enthalten) — deshalb VOR dem
  // Session-Restore des SDK behandelt.
  const kennzahlKategorien = ["training_status", "readiness", "race_predictions", "thresholds", "records", "all"];
  const offiziell = await offiziellVerbunden(userId);
  if (offiziell) {
    const lesen = await import("./garminLesen");
    const ohne = lesen.nichtOffiziell(input.category);
    if (ohne) return ohne;
    if (!kennzahlKategorien.includes(input.category)) return lesen.liesOffiziell(userId, input, urteil);
  }
  if (kennzahlKategorien.includes(input.category)) {
    return kennzahlen(userId, input, offiziell, urteil);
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
          return `Keine Schlafdaten von deiner Uhr für ${dateIso} verfügbar (live abgefragt).`;
        }
        const summe = seconds != null ? `${Math.round((seconds / 3600) * 10) / 10} h` : "Dauer unbekannt";
        return `Schlaf ${dateIso}: ${summe}${detail ? `. ${detail}` : ""} (gerade frisch von deiner Uhr geholt).`;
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
        if (runden.length === 0) return `Fuer diese Einheit sind keine Runden aufgezeichnet (evtl. ohne Rundentaste aufgezeichnet).`;
        const zahl = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
        const zeilen = runden.slice(0, 40).map((r, i) => {
          const m = zahl(r.distance);
          const sek = zahl(r.duration) ?? zahl(r.movingDuration);
          const hr = zahl(r.averageHR);
          const speed = zahl(r.averageSpeed);
          const teile = [
            m != null ? (m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m)} m`) : null,
            // "Zeit" MUSS dabeistehen. Vorher stand hier ein nacktes "10:00"
            // direkt neben einem "6:28/km" — zwei gleich aussehende Zahlen,
            // von denen die eine eine Dauer und die andere ein Tempo ist.
            sek != null ? `Zeit ${Math.floor(sek / 60)}:${String(Math.round(sek % 60)).padStart(2, "0")}` : null,
            // Garmin liefert m/s. Die Einheit der Ausgabe haengt an der
            // Sportart, nicht an einem Zahlenband: die alte Schranke
            // (0.5 bis 8 m/s) liess eine Radfahrt mit 22.5 km/h (6.25 m/s)
            // als "2:40/km" durch und warf gleichzeitig schnelle Laeufer weg.
            speed != null && speed > 0.3 ? formatTempo(1000 / speed / 60, gewaehlt.typ) : null,
            hr != null ? `${Math.round(hr)} bpm` : null,
          ].filter(Boolean);
          return `${i + 1}. ${teile.join(", ") || "keine Werte"}`;
        });
        const rest = runden.length > 40 ? ` (${runden.length - 40} weitere Runden ausgelassen)` : "";
        return `Runden${gewaehlt.name ? ` für "${gewaehlt.name}"` : ""} (gerade frisch von deiner Uhr geholt):\n${zeilen.join("\n")}${rest}`;
      }
      case "activity_zones": {
        const gewaehlt = await waehleAktivitaet(sdk, input, dateIso);
        if (typeof gewaehlt === "string") return gewaehlt;
        const { id, name } = gewaehlt;
        const zonen = await garminRawGetAny(userId, `/activity-service/activity/${id}/hrTimeInZones`);
        if (!Array.isArray(zonen) || zonen.length === 0) {
          return `Fuer diese Einheit ist keine Zonen-Aufteilung aufgezeichnet (evtl. ohne Pulsgurt/Uhr aufgezeichnet).`;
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
        if (zeilen.length === 0) return `Fuer diese Einheit ist keine Zeit in den Zonen aufgezeichnet.`;
        return `Zonen-Aufteilung${name ? ` für "${name}"` : ""} (gerade frisch von deiner Uhr geholt): ${zeilen.join(", ")}.`;
      }
      case "hrv": {
        const payload = await garminRawGet(userId, `/hrv-service/hrv/${dateIso}`);
        const summary = payload?.hrvSummary as Record<string, unknown> | undefined;
        const value = summary?.lastNightAvg ?? summary?.weeklyAvg;
        return typeof value === "number"
          ? `HRV ${dateIso}: ${Math.round(value)} ms (gerade frisch von deiner Uhr geholt).`
          : `Keine HRV-Daten von deiner Uhr für ${dateIso} verfügbar (live abgefragt).`;
      }
      case "resting_heart_rate": {
        // Mit `days` ein ganzer ZEITRAUM in EINER Anfrage — Garmins eigener
        // Ruhepuls Tag fuer Tag. Das ist der sauberste Weg zu einer echten
        // Ruhepuls-Baseline: ein ueber Wochen steigender Ruhepuls ist neben
        // der HRV das zweite verlaessliche Fruehwarnzeichen, und bisher
        // mussten wir sie aus einzelnen gespeicherten Tageswerten
        // zusammensetzen (was nur so weit zurueckreicht, wie synchronisiert
        // wurde). Ohne `days` bleibt es beim bisherigen Tageswert.
        if (input.days != null) {
          const tage = Math.min(Math.max(input.days, 2), 180);
          const displayName = await sdk.user.getDisplayName();
          const von = shiftIsoDate(dateIso, -tage);
          const reihe = await garminRawGetAny(userId, `/userstats-service/wellness/daily/${displayName}`, {
            fromDate: von,
            untilDate: dateIso,
            metricId: "60",
          }).catch(() => null);
          // Garmin verschachtelt die Reihe unter allMetrics.metricsMap.<Kennzahl>
          // — tolerant gesucht statt fest angenommen, wie ueberall in dieser
          // inoffiziellen Schnittstelle.
          const roh = feld(reihe, ["WELLNESS_RESTING_HEART_RATE", "metrics"]) ?? reihe;
          const punkte = (Array.isArray(roh) ? roh : []) as Record<string, unknown>[];
          const werte = punkte
            .map((p) => ({ datum: String(p.calendarDate ?? ""), wert: typeof p.value === "number" ? p.value : null }))
            .filter((p) => p.wert != null);
          if (werte.length) {
            const zahlen = werte.map((w) => w.wert as number);
            const schnitt = Math.round(zahlen.reduce((s, v) => s + v, 0) / zahlen.length);
            return `Ruhepuls ${von} bis ${dateIso} (gerade frisch von deiner Uhr geholt): Ø ${schnitt} bpm, tiefster ${Math.min(...zahlen)}, höchster ${Math.max(...zahlen)}. Zuletzt: ${werte.slice(-7).map((w) => `${w.datum.slice(5)} ${w.wert}`).join(", ")}.`;
          }
          return `Fuer ${von} bis ${dateIso} ist kein Ruhepuls-Verlauf aufgezeichnet.`;
        }
        const hr = await sdk.health.getHeartRate(date);
        const values = (hr.heartRateValues ?? []).map(([, v]) => v).filter((v): v is number => v != null);
        return values.length > 0
          ? `Ruhepuls-Näherung (Tagesminimum) ${dateIso}: ${Math.min(...values)} bpm (gerade frisch von deiner Uhr geholt).`
          : `Keine Herzfrequenzdaten von deiner Uhr für ${dateIso} verfügbar (live abgefragt).`;
      }
      case "stress": {
        const stress = await sdk.health.getStress(date);
        const values = (stress.stressValues ?? []).map(([, v]) => v).filter((v): v is number => v != null);
        if (values.length === 0) return `Keine Stressdaten von deiner Uhr für ${dateIso} verfügbar (live abgefragt).`;
        const avg = Math.round(values.reduce((s, v) => s + v, 0) / values.length);
        return `Stress ${dateIso}: Ø ${avg}/100, aktuellster Wert ${values[values.length - 1]}/100 (gerade frisch von deiner Uhr geholt).`;
      }
      case "body_battery": {
        const bb = await sdk.health.getBodyBattery(date);
        const points = Array.isArray(bb) ? bb : [bb];
        // Garmin schickt das Datum hier als `date`, nicht als `calendarDate` (lib/garminBodyBattery.ts).
        const point = points.find((p) => (p.calendarDate ?? (p as { date?: unknown }).date) === dateIso) ?? points[0];
        const values = point?.bodyBatteryValuesArray ?? [];
        const last = [...values].reverse().find(([, v]) => v != null);
        return last
          ? `Body Battery ${dateIso}: aktuellster Wert ${last[1]}/100 (gerade frisch von deiner Uhr geholt).`
          : `Keine Erholungs-Daten von deiner Uhr für ${dateIso} verfügbar (live abgefragt).`;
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
      case "activity_stream":
        return activityStream(userId, sdk, input, dateIso);
      case "activity_extra":
        return activityExtra(userId, sdk, input, dateIso);
      case "day_detail":
        return dayDetail(userId, sdk, dateIso, urteil);
      case "progress":
        return progress(userId, input, dateIso);
      case "history":
        return history(userId, input);
      case "nutrition_log":
        return nutritionLog(userId, dateIso);
      case "blood_pressure":
        return bloodPressure(userId, input, dateIso);
      case "garmin_plan":
        return garminPlan(userId, input);
      case "profile_settings":
        return profileSettings(userId);
      default:
        return `Unbekannte Kategorie "${input.category}".`;
    }
  } catch (err) {
    console.error(`executeLiveGarminTool: fehlgeschlagen für User ${userId} (${input.category}):`, err);
    return `Live-Abfrage bei Garmin fehlgeschlagen: ${err instanceof Error ? err.message : "unbekannter Fehler"}`;
  }
}


// ---------------------------------------------------------------------------
// Stufe 4: Werte, die zu selten gefragt sind oder zu grosse Antworten liefern,
// um sie zu synchronisieren oder gar in den Kontext zu rendern. Sie kommen
// ausschliesslich hier, auf ausdrueckliche Nachfrage — kein Sync, kein Prompt.
// ---------------------------------------------------------------------------

type SdkFuerAuswahl = Parameters<typeof waehleAktivitaet>[0];

const zahl = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/**
 * Ein Garmin-Gewicht in Kilogramm. Garmin speichert es in GRAMM (75 kg =
 * 75000), liefert es aber nicht ueberall gleich — deshalb dieselbe
 * Plausibilitaetsgrenze wie in garminMetrics.ts und garminWeekly.ts statt
 * einer blinden Division, die aus 75 kg "0 kg" machen wuerde.
 */
function gewichtKg(wert: number | null): number | null {
  if (wert == null || wert <= 0) return null;
  const k = wert > 500 ? wert / 1000 : wert;
  return k > 20 && k < 400 ? Math.round(k * 10) / 10 : null;
}

/** Sucht rekursiv das erste Feld mit einem der Namen — Garmin verschachtelt gern. */
function feld(obj: unknown, namen: string[], tiefe = 0): unknown {
  if (!istObj(obj) || tiefe > 4) return undefined;
  for (const n of namen) if (obj[n] != null) return obj[n];
  for (const wert of Object.values(obj)) {
    const treffer = feld(wert, namen, tiefe + 1);
    if (treffer !== undefined) return treffer;
  }
  return undefined;
}

/**
 * Der Verlauf INNERHALB einer Einheit (Sekunden-Zeitreihe).
 *
 * Die Rohantwort hat je nach Laenge Tausende Messpunkte — sie darf NIE
 * unverdichtet in eine Modell-Antwort. Deshalb wird hier auf ein Dutzend
 * Abschnitte heruntergerechnet: das beantwortet die eigentliche Frage
 * ("ist mir der Puls im Longrun weggelaufen?"), ohne den Kontext zu sprengen.
 */
async function activityStream(
  userId: string,
  sdk: SdkFuerAuswahl,
  input: LiveGarminToolInput,
  dateIso: string,
): Promise<string> {
  const gewaehlt = await waehleAktivitaet(sdk, input, dateIso);
  if (typeof gewaehlt === "string") return gewaehlt;
  const payload = await garminRawGetAny(userId, `/activity-service/activity/${gewaehlt.id}/details`, {
    maxChartSize: "200",
    maxPolylineSize: "0",
  });
  const metrics = feld(payload, ["metricDescriptors"]);
  const punkte = feld(payload, ["activityDetailMetrics"]);
  if (!Array.isArray(metrics) || !Array.isArray(punkte) || punkte.length === 0) {
    return `Fuer diese Einheit ist kein Verlauf aufgezeichnet.`;
  }
  // Welche Spalte ist was? Die Beschreibung nennt die Schluessel; ohne sie
  // waeren die Zahlenreihen bedeutungslos.
  const spalte = (schluessel: string): number | null => {
    const treffer = (metrics as Record<string, unknown>[]).find((m) => String(m.key ?? "").includes(schluessel));
    return treffer ? (zahl(treffer.metricsIndex) ?? null) : null;
  };
  const iHr = spalte("directHeartRate");
  const iSpeed = spalte("directSpeed");
  const iElev = spalte("directElevation");
  const werte = (punkte as Record<string, unknown>[])
    .map((p) => (Array.isArray(p.metrics) ? (p.metrics as unknown[]) : []))
    .filter((m) => m.length > 0);
  if (werte.length === 0) return `Fuer diese Einheit ist kein Verlauf aufgezeichnet.`;

  // In zehn gleich grosse Abschnitte verdichten — der Verlauf bleibt sichtbar,
  // die Antwort bleibt lesbar.
  const abschnitte = 10;
  const proAbschnitt = Math.max(1, Math.ceil(werte.length / abschnitte));
  const zeilen: string[] = [];
  for (let i = 0; i < werte.length; i += proAbschnitt) {
    const teil = werte.slice(i, i + proAbschnitt);
    const mittel = (idx: number | null) => {
      if (idx == null) return null;
      const v = teil.map((m) => zahl(m[idx])).filter((x): x is number => x != null);
      return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
    };
    const hr = mittel(iHr);
    const speed = mittel(iSpeed);
    const elev = mittel(iElev);
    const teile = [
      hr != null ? `${Math.round(hr)} bpm` : null,
      // Einheit nach Sportart, nicht nach Zahlenband — siehe formatTempo.
      speed != null && speed > 0.3 ? formatTempo(1000 / speed / 60, gewaehlt.typ) : null,
      elev != null ? `${Math.round(elev)} m` : null,
    ].filter(Boolean);
    zeilen.push(`${Math.round((i / werte.length) * 100)}-${Math.round(((i + teil.length) / werte.length) * 100)}%: ${teile.join(", ") || "keine Werte"}`);
  }
  return `Verlauf${gewaehlt.name ? ` für "${gewaehlt.name}"` : ""} in 10 Abschnitten (gerade frisch von deiner Uhr geholt):\n${zeilen.join("\n")}`;
}

/** Rundentypen, Runden-Zusammenfassung und die benutzte Ausruestung einer Einheit. */
async function activityExtra(
  userId: string,
  sdk: SdkFuerAuswahl,
  input: LiveGarminToolInput,
  dateIso: string,
): Promise<string> {
  const gewaehlt = await waehleAktivitaet(sdk, input, dateIso);
  if (typeof gewaehlt === "string") return gewaehlt;
  const teile: string[] = [];

  const zusammen = await garminRawGetAny(userId, `/activity-service/activity/${gewaehlt.id}/split_summaries`).catch(() => null);
  const liste = Array.isArray(zusammen) ? zusammen : istObj(zusammen) && Array.isArray(zusammen.splitSummaries) ? zusammen.splitSummaries : [];
  if (liste.length) {
    const zeilen = (liste as Record<string, unknown>[]).slice(0, 12).map((s) => {
      const art = String(s.splitType ?? s.type ?? "Abschnitt");
      const n = zahl(s.noOfSplits);
      const dist = zahl(s.distance);
      const dauer = zahl(s.duration);
      return `${art}${n != null ? ` ×${n}` : ""}${dist != null ? `, ${(dist / 1000).toFixed(2)} km` : ""}${dauer != null ? `, ${Math.round(dauer / 60)} Min` : ""}`;
    });
    teile.push(`Abschnitte nach Typ: ${zeilen.join(" | ")}`);
  }

  const gear = await garminRawGetAny(userId, `/gear-service/gear/filterGear`, { activityId: String(gewaehlt.id) }).catch(() => null);
  if (Array.isArray(gear) && gear.length) {
    const namen = (gear as Record<string, unknown>[])
      .map((g) => String(g.displayName ?? g.customMakeModel ?? "").trim())
      .filter(Boolean);
    if (namen.length) teile.push(`Ausrüstung: ${namen.join(", ")}`);
  }

  if (teile.length === 0) return `Fuer diese Einheit sind weder Abschnitte noch Ausruestung hinterlegt.`;
  return `Zusatzdaten${gewaehlt.name ? ` für "${gewaehlt.name}"` : ""} (gerade frisch von deiner Uhr geholt): ${teile.join(" · ")}`;
}

/** Herzfrequenz-Tagesverlauf, Body-Battery-Ereignisse und Tagesereignisse. */
async function dayDetail(userId: string, sdk: SdkFuerAuswahl & { user: { getDisplayName: () => Promise<string> } }, dateIso: string, urteil: boolean): Promise<string> {
  const teile: string[] = [];

  const displayName = await sdk.user.getDisplayName();
  const hr = await garminRawGetAny(userId, `/wellness-service/wellness/dailyHeartRate/${displayName}`, { date: dateIso }).catch(() => null);
  if (istObj(hr)) {
    const min = zahl(hr.minHeartRate);
    const max = zahl(hr.maxHeartRate);
    const ruhe = zahl(hr.restingHeartRate);
    const werte = [
      ruhe != null ? `Ruhepuls ${ruhe}` : null,
      min != null ? `Tagesminimum ${min}` : null,
      max != null ? `Tagesmaximum ${max}` : null,
    ].filter(Boolean);
    if (werte.length) teile.push(`Puls: ${werte.join(", ")} bpm`);
  }

  const bb = urteil ? await garminRawGetAny(userId, `/wellness-service/wellness/bodyBattery/events/${dateIso}`).catch(() => null) : null;
  if (Array.isArray(bb) && bb.length) {
    const zeilen = (bb as Record<string, unknown>[]).slice(0, 8).map((e) => {
      const art = String(feld(e, ["eventType", "event"]) ?? "Ereignis");
      const delta = zahl(feld(e, ["bodyBatteryImpact", "impact", "durationInMilliseconds"]));
      return `${art}${delta != null ? ` (${delta})` : ""}`;
    });
    teile.push(`Body-Battery-Ereignisse: ${zeilen.join(", ")}`);
  }

  const events = await garminRawGetAny(userId, `/wellness-service/wellness/dailyEvents`, { calendarDate: dateIso }).catch(() => null);
  if (Array.isArray(events) && events.length) {
    teile.push(`${events.length} Tagesereignisse aufgezeichnet`);
  }

  if (teile.length === 0) return `Fuer ${dateIso} sind keine Tagesdetails aufgezeichnet (Uhr vermutlich nicht getragen).`;
  return `Tagesdetails ${dateIso} (gerade frisch von deiner Uhr geholt): ${teile.join(" · ")}`;
}

/** Garmins eigene Fortschrittsauswertung ueber einen Zeitraum. */
async function progress(userId: string, input: LiveGarminToolInput, dateIso: string): Promise<string> {
  const tage = Math.min(Math.max(input.days ?? 28, 7), 365);
  const von = shiftIsoDate(dateIso, -tage);
  const payload = await garminRawGetAny(userId, `/fitnessstats-service/activity`, {
    startDate: von,
    endDate: dateIso,
    aggregation: "lifetime",
    groupByParentActivityType: "true",
    metric: "duration",
  }).catch(() => null);
  const gruppen = Array.isArray(payload) ? payload : istObj(payload) && Array.isArray(payload.stats) ? payload.stats : [];
  if (gruppen.length === 0) return `Fuer ${von} bis ${dateIso} ist keine Fortschrittsauswertung hinterlegt.`;
  const zeilen = (gruppen as Record<string, unknown>[]).slice(0, 10).map((g) => {
    const art = String(feld(g, ["activityType", "group", "key"]) ?? "gesamt");
    const dauer = zahl(feld(g, ["duration", "sumDuration", "value"]));
    const dist = zahl(feld(g, ["distance", "sumDistance"]));
    return `${art}: ${dauer != null ? `${Math.round(dauer / 3600)} h` : "?"}${dist != null ? `, ${Math.round(dist / 1000)} km` : ""}`;
  });
  return `Fortschritt ${von} bis ${dateIso} (gerade frisch von deiner Uhr geholt):\n${zeilen.join("\n")}`;
}

/**
 * Garmins Aktivitaetsliste, BLAETTERND — der Weg zu Einheiten aelter als
 * unser Sync-Fenster.
 *
 * Der Sync holt 90 Tage. Fragen wie "wie lief mein Marathon-Aufbau letztes
 * Jahr?" waren damit unbeantwortbar — die Daten liegen bei Garmin, nur nicht
 * bei uns. Bewusst blaetternd statt als Massenimport: eine Jahreshistorie in
 * die Datenbank zu ziehen waeren Hunderte Anfragen an eine inoffizielle
 * Schnittstelle, fuer eine Frage, die selten kommt.
 *
 * WICHTIG fuer die Werkzeug-Beschreibung: `start=0` liefert die NEUESTEN 20,
 * nicht die aeltesten. Die Beschreibung sagte frueher "Einheiten AELTER als 90
 * Tage" — das Modell haette also einen Sprung erwartet, den der Endpunkt nicht
 * macht. Zurueck geht es nur ueber `start`, in Zwanzigerschritten.
 */
async function history(userId: string, input: LiveGarminToolInput): Promise<string> {
  const start = Math.max(input.start ?? 0, 0);
  const payload = await garminRawGetAny(userId, `/activitylist-service/activities/search/activities`, {
    start: String(start),
    limit: "20",
  });
  const liste = Array.isArray(payload) ? payload : [];
  if (liste.length === 0) return `Ab Position ${start} sind keine weiteren Einheiten aufgezeichnet.`;
  const zeilen = (liste as Record<string, unknown>[]).map((a) => {
    const datum = String(a.startTimeLocal ?? "").slice(0, 10) || "?";
    const dist = zahl(a.distance);
    const dauer = zahl(a.duration);
    return `- ${datum}: ${String(a.activityName ?? "Aktivität")}${dist ? `, ${(dist / 1000).toFixed(1)} km` : ""}${dauer ? `, ${Math.round(dauer / 60)} Min` : ""}`;
  });
  return `Einheiten ${start + 1}–${start + liste.length} der Garmin-Historie (live, neueste zuerst):\n${zeilen.join("\n")}\nWeiter mit start=${start + 20}.`;
}

/**
 * Was der Athlet IN GARMIN an Essen/Trinken geloggt hat.
 *
 * Bewusst nur lesend und nur auf Nachfrage: unsere eigene Ernaehrungsbilanz
 * (lib/nutritionStore.ts) speist sich aus Fotos, Chat und Cronometer. Ein
 * automatischer Abgleich waere eine zweite Wahrheit — das hier ist ein Blick
 * hinueber, keine Quelle.
 */
async function nutritionLog(userId: string, dateIso: string): Promise<string> {
  const teile: string[] = [];
  const log = await garminRawGetAny(userId, `/nutrition-service/food/logs/${dateIso}`).catch(() => null);
  const eintraege = Array.isArray(log) ? log : istObj(log) && Array.isArray(log.foodLogs) ? log.foodLogs : [];
  if (eintraege.length) {
    const kcal = (eintraege as Record<string, unknown>[])
      .map((e) => zahl(feld(e, ["calories", "energy"])) ?? 0)
      .reduce((s, v) => s + v, 0);
    teile.push(`${eintraege.length} Einträge, zusammen ${Math.round(kcal)} kcal`);
  }
  const mahlzeiten = await garminRawGetAny(userId, `/nutrition-service/meals/${dateIso}`).catch(() => null);
  if (Array.isArray(mahlzeiten) && mahlzeiten.length) teile.push(`${mahlzeiten.length} Mahlzeiten`);

  const lifestyle = await garminRawGetAny(userId, `/lifestylelogging-service/dailyLog/${dateIso}`).catch(() => null);
  if (istObj(lifestyle) && Object.keys(lifestyle).length) teile.push("Lifestyle-Protokoll vorhanden");

  if (teile.length === 0) return `In Garmin ist für ${dateIso} nichts an Essen/Trinken geloggt (der Athlet nutzt dort vermutlich kein Ernährungs-Tracking).`;
  return `In Garmin geloggt für ${dateIso}: ${teile.join(" · ")}. Unsere eigene Bilanz auf /ernaehrung ist davon unabhängig.`;
}

/** Gemessene Blutdruckwerte eines Zeitraums. */
async function bloodPressure(userId: string, input: LiveGarminToolInput, dateIso: string): Promise<string> {
  const tage = Math.min(Math.max(input.days ?? 28, 1), 365);
  const von = shiftIsoDate(dateIso, -tage);
  const payload = await garminRawGetAny(userId, `/bloodpressure-service/bloodpressure/range/${von}/${dateIso}`, {
    includeAll: "true",
  }).catch(() => null);
  const tage_ = istObj(payload) && Array.isArray(payload.measurementSummaries) ? payload.measurementSummaries : Array.isArray(payload) ? payload : [];
  const messungen: string[] = [];
  for (const eintrag of tage_ as Record<string, unknown>[]) {
    const liste = Array.isArray(eintrag.measurements) ? eintrag.measurements : [eintrag];
    for (const m of liste as Record<string, unknown>[]) {
      const sys = zahl(feld(m, ["systolic"]));
      const dia = zahl(feld(m, ["diastolic"]));
      const puls = zahl(feld(m, ["pulse"]));
      if (sys == null || dia == null) continue;
      messungen.push(`${String(feld(m, ["measurementTimestampLocal", "calendarDate"]) ?? "").slice(0, 10)}: ${sys}/${dia}${puls != null ? ` (Puls ${puls})` : ""}`);
    }
  }
  if (messungen.length === 0) return `Keine Blutdruckwerte bei Garmin zwischen ${von} und ${dateIso}.`;
  return `Blutdruck ${von} bis ${dateIso} (gerade frisch von deiner Uhr geholt):\n${messungen.slice(-10).join("\n")}`;
}

/**
 * Garmins EIGENE Workouts und Trainingsplaene.
 *
 * Wichtig fuer die Abstimmung: laeuft in Garmin parallel ein fertiger
 * Trainingsplan, sieht unser Coach ihn sonst nicht — und plant gegen ihn an.
 * Die Uebersicht steht bereits im Wochenblock (lib/garminWeekly.ts); hier
 * kommt die Einzelansicht auf Nachfrage dazu.
 */
async function garminPlan(userId: string, input: LiveGarminToolInput): Promise<string> {
  if (input.objectId) {
    const workout = await garminRawGetAny(userId, `/workout-service/workout/${input.objectId}`).catch(() => null);
    if (istObj(workout) && workout.workoutName) {
      const schritte = feld(workout, ["workoutSteps"]);
      return `Garmin-Workout "${String(workout.workoutName)}"${Array.isArray(schritte) ? ` mit ${schritte.length} Schritten` : ""} (gerade frisch von deiner Uhr geholt).`;
    }
    const plan = await garminRawGetAny(userId, `/trainingplan-service/trainingplan/phased/${input.objectId}`).catch(() => null);
    if (istObj(plan)) {
      const name = feld(plan, ["planName", "name", "title"]);
      return `Garmin-Trainingsplan${name ? ` "${String(name)}"` : ""} (gerade frisch von deiner Uhr geholt).`;
    }
    return `Zu der ID ${input.objectId} findet Garmin weder ein Workout noch einen Trainingsplan.`;
  }
  // MIT Datum: der Kalender, nicht die Bibliothek.
  //
  // Das war der gemeldete Fehlschlag. Ohne Datum liefert diese Kategorie
  // /workout-service/workouts — eine Liste von VORLAGEN ohne jeden Termin.
  // Auf "loesch die falschen drei vom Freitag" konnte der Coach damit nur
  // zurueckfragen, weil in dieser Antwort kein einziges Datum vorkommt.
  if (input.date) {
    const liste = await holeKalenderTag(userId, input.date).catch(() => null);
    if (liste == null) return `Garmins Kalender für ${input.date} ist gerade nicht abrufbar.`;
    return beschreibeKalenderTag(input.date, liste);
  }

  // start "0", nicht "1" — derselbe Wert wie im Wochenblock
  // (lib/garminWeekly.ts). Zwei verschiedene Startwerte auf demselben
  // Endpunkt hiessen: einer von beiden ueberspringt den ersten Eintrag oder
  // zaehlt ihn doppelt, und niemand konnte sagen welcher.
  const workouts = await garminRawGetAny(userId, `/workout-service/workouts`, { start: "0", limit: "20" }).catch(() => null);
  const liste = Array.isArray(workouts) ? workouts : [];
  if (liste.length === 0) return `In Garmin sind keine eigenen Workouts hinterlegt.`;
  const zeilen = (liste as Record<string, unknown>[]).slice(0, 15).map((w) => {
    const id = feld(w, ["workoutId"]);
    return `- ${String(w.workoutName ?? "Workout")}${id != null ? ` [id ${String(id)}]` : ""}`;
  });
  return `Workouts in Garmin (live):\n${zeilen.join("\n")}`;
}

/** Garmins Profileinstellungen — Alter, Groesse, Zonen, Einheitensystem. */
/**
 * Die Folge der Sportarten des Athleten (lib/sportreihe.ts) — dieselbe wie im
 * Kontext, damit das Werkzeug einem Radfahrer nicht wieder "VO2max Lauf"
 * zuerst nennt. Die Einheiten braucht es nur, wo die Stunden entscheiden
 * (Fitness ohne Zweitsportart); sonst reicht das Profil. Dynamisch geladen
 * wie die uebrigen Repo-Zugriffe (Importkreis, tests/werkzeugImportKreis).
 * Scheitert das Laden, gilt die Vorgabe (Laufen zuerst) — das Werkzeug soll
 * an einer Reihenfolge nie scheitern.
 */
async function reihenfolgeFuer(userId: string): Promise<readonly Disziplin[]> {
  try {
    const repo = await import("./repo");
    const profil = await repo.getAthleteProfile(userId);
    const einheiten =
      hauptSportBucket(profil.sport, profil.secondarySports) === undefined
        ? mergeDuplicateActivities(await repo.getActivities(userId, 200), profil.sourcePriority)
        : undefined;
    return disziplinReihenfolge(profil.sport, { zweitsportarten: profil.secondarySports, einheiten, heute: todayIso() });
  } catch {
    return disziplinReihenfolge(null);
  }
}

async function profileSettings(userId: string): Promise<string> {
  const payload = await garminRawGet(userId, `/userprofile-service/userprofile/settings`);
  if (!payload) return `Von deiner Uhr liegen keine Profileinstellungen vor.`;
  const daten = (istObj(payload.userData) ? payload.userData : payload) as Record<string, unknown>;
  // Derselbe Hinweis wie im Kontext und auf den Seiten (vo2maxLaufHinweis):
  // fuehrt Garmin die Lauf-VO2max mit der Rad-Zahl, sagt es das dazu. Der
  // letzte Lauf kommt aus unseren Aktivitaeten; scheitert die Abfrage, steht
  // nur "gleich wie Rad". Dynamisch geladen wie die uebrigen Repo-Zugriffe
  // der Werkzeuge (Importkreis, tests/werkzeugImportKreis.test.mjs).
  const laufZahl = zahl(daten.vo2MaxRunning);
  const radZahl = zahl(daten.vo2MaxCycling);
  const radZuerst = laufRadFolge(await reihenfolgeFuer(userId))[0] === "ride";
  let laufHinweis: string | null = null;
  if (laufZahl != null && laufZahl === radZahl) {
    const letzterLauf = await import("./repo").then((r) => r.getLetzterLauf(userId)).catch(() => undefined);
    laufHinweis = vo2maxLaufHinweis({ vo2maxRunning: laufZahl, vo2maxCycling: radZahl, date: todayIso(), letzterLauf });
  }
  const teile = [
    zahl(daten.birthDate) == null && daten.birthDate ? `Geburtsdatum ${String(daten.birthDate)}` : null,
    zahl(daten.height) != null ? `Grösse ${Math.round(zahl(daten.height)!)} cm` : null,
    // Garmin speichert Gewichte in GRAMM — aber ohne Plausibilitaetsgrenze
    // waere ein bereits in Kilogramm geliefertes Feld hier "0 kg". Dieselbe
    // Regel wie in garminMetrics.ts und garminWeekly.ts, hier fehlte sie.
    gewichtKg(zahl(daten.weight)) != null ? `Gewicht ${gewichtKg(zahl(daten.weight))} kg` : null,
    // Die Rad-VO2max steht im selben Profil — fehlte sie hier, hiess es fuer
    // einen Rad-Athleten wieder "nur Laufen" (17.10.2026). Welche zuerst,
    // sagt die Folge der Sportarten (25.10.2026).
    ...(() => {
      const vo2 = [
        zahl(daten.vo2MaxRunning) != null ? `VO2max Lauf ${zahl(daten.vo2MaxRunning)}${laufHinweis ? ` (${laufHinweis})` : ""}` : null,
        zahl(daten.vo2MaxCycling) != null ? `VO2max Rad ${zahl(daten.vo2MaxCycling)}` : null,
      ];
      return radZuerst ? vo2.reverse() : vo2;
    })(),
    zahl(daten.lactateThresholdHeartRate) != null ? `Laktatschwelle ${zahl(daten.lactateThresholdHeartRate)} bpm` : null,
    daten.measurementSystem ? `Einheiten ${String(daten.measurementSystem)}` : null,
  ].filter(Boolean);
  if (teile.length === 0) return `Garmins Profileinstellungen enthalten keine verwertbaren Felder (vorhanden: ${Object.keys(daten).slice(0, 12).join(", ")}).`;
  return `Garmin-Profil (live): ${teile.join(", ")}.`;
}

/**
 * Garmins eigene Trainingsanalyse. Holt bei "all" bevorzugt frisch (force),
 * sonst reicht der zuletzt abgelegte Schnappschuss — der ist hoechstens 20
 * Minuten alt und schont Garmins Rate-Limit.
 *
 * `force` schaltet die Drosselung NICHT ab, es verkuerzt sie nur auf 5 Minuten
 * (siehe SNAPSHOT_FORCE_MIN_ALTER_MS). Ohne diese Grenze kostete jeder
 * Werkzeug-Aufruf mit "all" den vollen Block von 17 Anfragen, beliebig oft im
 * selben Gespraech.
 */
async function kennzahlen(userId: string, input: LiveGarminToolInput, offiziell: boolean, urteil: boolean): Promise<string> {
  const datum = input.date ?? todayIso();
  const snap = offiziell
    ? await (await import("./garminLesen")).gespeicherterSchnappschuss(userId, input.date)
    : input.date
      ? await fetchGarminSnapshot(userId, datum)
      : await syncGarminSnapshot(userId, { force: input.category === "all" });
  const nochNichts = "Dazu hat Garmin noch nichts geschickt. Neue Werte kommen von selbst, kurz nachdem die Uhr synchronisiert hat.";
  if (!snap && offiziell) return nochNichts;
  if (!snap) return "Deine Uhr hat aktuell keine Kennzahlen geliefert (moeglicherweise noch nicht synchronisiert).";

  const teile: string[] = [];
  const nimm = (bedingung: boolean, text: string | null) => {
    if (bedingung && text) teile.push(text);
  };
  const c = input.category;
  const alles = c === "all";
  // Dieselbe Folge wie im Kontext und auf /analytics (lib/sportreihe.ts).
  const reihenfolge = await reihenfolgeFuer(userId);
  const radZuerst = laufRadFolge(reihenfolge)[0] === "ride";
  const vo2 = [
    snap.vo2maxRunning != null && `VO2max Lauf ${snap.vo2maxRunning}${vo2maxLaufHinweis(snap) ? ` (${vo2maxLaufHinweis(snap)})` : ""}`,
    snap.vo2maxCycling != null && `VO2max Rad ${snap.vo2maxCycling}`,
  ];

  nimm(
    alles || c === "training_status",
    [
      urteil && snap.trainingStatus && `Trainingsstatus: ${snap.trainingStatus}`,
      ...(radZuerst ? vo2.reverse() : vo2),
      snap.fitnessAge != null && `Fitnessalter ${snap.fitnessAge}`,
      urteil && snap.acuteLoad != null && `akute Last ${Math.round(snap.acuteLoad)}`,
      urteil && snap.loadRatio != null && `Last-Verhaeltnis ${snap.loadRatio.toFixed(2)}`,
      snap.enduranceScore != null && `Endurance Score ${snap.enduranceScore}`,
      snap.hillScore != null && `Hill Score ${snap.hillScore}`,
    ]
      .filter(Boolean)
      .join(", ") || null,
  );

  nimm(
    urteil && (alles || c === "readiness"),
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
  // Die Prognose gibt es nur fuers Laufen: wer Rad zuerst hat, liest sie nach
  // den Schwellen, sonst davor wie bisher.
  const prognoseText = prognosen.length ? `Garmin-Prognose (Laufen): ${prognosen.join(", ")}` : null;
  if (!radZuerst) nimm(alles || c === "race_predictions", prognoseText);

  // Garmins Laktatschwelle misst die Uhr beim Laufen — "Lauf" dabei, damit
  // das Modell sie nicht aufs Rad uebertraegt; wer Rad zuerst hat, liest die FTP vorn.
  const laufSchwellen = [
    snap.lactateThresholdHr != null && `Schwellenpuls Lauf ${snap.lactateThresholdHr} bpm`,
    snap.lactateThresholdPace != null && `Schwellenpace ${snap.lactateThresholdPace.toFixed(2)} min/km`,
  ];
  const radSchwellen = [snap.ftpWatts != null && `FTP ${snap.ftpWatts} W`];
  nimm(
    alles || c === "thresholds",
    (radZuerst ? [...radSchwellen, ...laufSchwellen] : [...laufSchwellen, ...radSchwellen]).filter(Boolean).join(", ") || null,
  );
  if (radZuerst) nimm(alles || c === "race_predictions", prognoseText);

  // Die Einheit wird jetzt MITGEFUEHRT statt angenommen (siehe
  // GarminBestleistung in lib/garminMetrics.ts): formatDauer hat frueher jeden
  // Rekordwert als Sekunden gelesen, also aus einem Distanzrekord eine Uhrzeit
  // gemacht. `?? []` faengt aeltere Schnappschuesse ab, die das Feld noch nicht
  // haben.
  // In der Folge der Sportarten (typeId 1-7 Lauf, 8-11 Rad), darin wie geliefert.
  const prs = ordneNachDisziplin(
    snap.bestleistungen ?? [],
    rekordDisziplin,
    reihenfolge,
  );
  nimm((alles || c === "records") && prs.length > 0, `Bestleistungen: ${prs.map(formatBestleistung).join(", ")}`);

  if (alles) {
    nimm(
      true,
      [
        snap.steps != null && `${snap.steps} Schritte`,
        snap.intensityMinutes != null && `${snap.intensityMinutes} Intensitaetsminuten`,
        snap.averageStress != null && `Stress ${snap.averageStress}`,
        snap.respirationAvg != null && `Atmung ${snap.respirationAvg}/min`,
        snap.spo2Avg != null && `SpO2 ${snap.spo2Avg}%`,
        ...uhrTagKurz(snap.tag),
      ]
        .filter(Boolean)
        .join(", ") || null,
    );
  }

  if (teile.length === 0 && offiziell) return nochNichts;
  if (teile.length === 0) {
    // Ehrlich benennen, WARUM nichts kam — nicht jedes Garmin-Geraet rechnet
    // jede Kennzahl (Hill Score und Endurance Score z.B. nur auf neueren
    // Uhren), und ohne getragene Uhr gibt es an dem Tag schlicht nichts.
    const grund = snap.fehlgeschlagen.length > 0 ? ` (${snap.fehlgeschlagen.slice(0, 2).join("; ")})` : "";
    return `Fuer ${datum} liefert Garmin dazu keinen Wert${grund}. Abgefragt wurden: ${snap.erfolgreich.join(", ") || "nichts"}.`;
  }
  // Offiziell gibt es Trainingsstatus, Readiness, Prognosen und Rekorde nicht —
  // sonst haelt der Coach das Fehlen fuer eine Luecke von heute.
  const ohne = offiziell && (alles || c === "training_status") ? " | Trainingsstatus, Readiness, Prognosen und Bestleistungen gibt Garmin über die offizielle Verbindung nicht weiter." : "";
  return `Garmin (${snap.date}): ${teile.join(" | ")}${ohne}`;
}
