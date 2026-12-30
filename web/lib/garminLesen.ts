// Das Live-Werkzeug des Coachs (get_live_garmin_data) fuer Athleten, die ueber
// Garmins offizielle Schnittstelle verbunden sind.
//
// ── WARUM HIER NICHTS LIVE IST ─────────────────────────────────────────────
// Offiziell fragen wir Garmin nicht ab: Garmin schickt neue Werte von selbst,
// kurz nachdem die Uhr synchronisiert hat (lib/garminPush.ts). Was gespeichert
// ist, IST der neueste Stand. Dasselbe Werkzeug antwortet deshalb aus der
// Datenbank — nur der Kalender der Uhr wird wirklich nachgesehen.
//
// Was Garmin offiziell nicht weitergibt, wird beim Namen genannt. Sonst liest
// der Coach aus einer leeren Antwort "heute nicht gemessen" und fragt morgen
// wieder, oder er schickt den Athleten auf Fehlersuche.
//
// Laden nur per `await import()` (lib/liveGarminTool.ts): das Repo darf nicht in
// den Importkreis der Werkzeuge (tests/werkzeugImportKreis.test.mjs).
import { formatTempo, mergeDuplicateActivities } from "./analyticsShaping";
import { frequenzName } from "./einheitDetail";
import { brauchtOhneSoll, entwicklungText, OHNE_SOLL, vergleichText, verlaufText, werteZeilen } from "./einheitWerte";
import { garminAktivitaetsId, renderRunden, renderZonenZeile, RUNDEN_AUF_ANFRAGE } from "./garminActivityDetail";
import { beschreibeKalenderTag, holeKalenderTag } from "./garminKalender";
import { trinkmengeText, type GarminSnapshot } from "./garminMetrics";
import { leseSchlafDetail, renderSchlafDetail } from "./garminSleep";
import { batterieText, blutdruckText, essenText, nachtText, stressText, stundenText, tagTeile, type VerlaufReihe } from "./garminTag";
import type { LiveGarminToolInput } from "./liveGarminTool";
import { nachtStandAus } from "./nachtLage";
import { getActivities, getActivityById, getEinheitenMitWerten, getHealthMetrics, getLatestGarminSnapshot } from "./repo";
import { shiftIsoDate, todayIsoZurich } from "./time";
import { LAST_ZEILEN } from "./trainingLoad";

const QUELLE = "Garmin";
const zahl = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const r1 = (v: number) => Math.round(v * 10) / 10;

const NICHT_OFFIZIELL: Partial<Record<LiveGarminToolInput["category"], string>> = {
  readiness: "Training Readiness und Erholungszeit",
  race_predictions: "Wettkampfprognosen",
  records: "Bestleistungen",
  profile_settings: "Profileinstellungen",
};

/** Eine Kategorie, die es offiziell nicht gibt, mit dem Rat, was stattdessen gilt. */
export function nichtOffiziell(category: LiveGarminToolInput["category"]): string | null {
  const was = NICHT_OFFIZIELL[category];
  if (!was) return null;
  return `Garmin gibt ${was} über die offizielle Verbindung nicht weiter. Das ist kein Fehler und kommt auch später nicht. Nimm, was im Kontext steht (seine Erholung, Belastung, Schwellen, Einheiten), und schick den Athleten nicht auf Fehlersuche.`;
}

/**
 * Der gespeicherte Schnappschuss: der neueste, oder der eines Tages. Fuer die
 * Kennzahlen (VO2max, Schwellen, Tageswerte) in lib/liveGarminTool.ts.
 */
export async function gespeicherterSchnappschuss(userId: string, date?: string): Promise<GarminSnapshot | null> {
  const zeile = await getLatestGarminSnapshot(userId, date ? { bis: date } : {});
  if (!zeile || (date && zeile.date !== date)) return null;
  return zeile.payload as unknown as GarminSnapshot;
}

type Zeile = Awaited<ReturnType<typeof getActivities>>[number];
const garminEinheiten = async (userId: string): Promise<Zeile[]> => (await getActivities(userId, LAST_ZEILEN, QUELLE)).filter((a) => a.source === QUELLE);

/** Die gemeinte Einheit: nach Garmins ID, nach Tag, sonst die letzte. `auch`: was am selben Tag sonst noch da ist. */
async function waehle(userId: string, input: LiveGarminToolInput) {
  const alle = await garminEinheiten(userId);
  const treffer =
    input.activityId != null
      ? alle.find((a) => garminAktivitaetsId(a.externalId) === String(input.activityId))
      : input.date
        ? alle.find((a) => a.date === input.date)
        : alle[0];
  const a = treffer ? await getActivityById(userId, treffer.id) : null;
  if (!treffer || !a) return null;
  return { a, alle, auch: input.activityId == null ? alle.filter((x) => x.date === a.date && x.id !== a.id) : [] };
}
type Einheit = NonNullable<Awaited<ReturnType<typeof waehle>>>["a"];

const eckwerte = (a: Zeile | Einheit): string =>
  [
    a.type,
    a.distanceKm ? `${r1(a.distanceKm)} km` : null,
    a.durationMin ? `${a.durationMin} Min` : null,
    a.avgHr ? `Ø Puls ${a.avgHr}` : null,
    a.avgPaceMinPerKm ? formatTempo(a.avgPaceMinPerKm, a.type) : null,
  ]
    .filter(Boolean)
    .join(", ");

function einheitZeile(a: Zeile): string {
  const id = garminAktivitaetsId(a.externalId);
  return `- ${a.date}: ${a.title} (${eckwerte(a)})${id ? ` [activityId ${id}]` : ""}`;
}

/** Seit diesem Tag liest die App alles aus der Datei der Uhr. Garmin gibt sie nur einmal heraus. */
const ALLES_AB = "2026-12-25";
/** Warum etwas fehlt. Ohne diesen Satz erfand der Coach einen Grund («die Uhr liefert das nicht je Runde», 24.12.2026). */
const warumFehlt = (a: Einheit): string =>
  a.date < ALLES_AB
    ? "Was hier fehlt, ist für diese Einheit nicht gespeichert. Alle Werte liest die App erst seit dem 25.12.2026, frühere Einheiten lassen sich nicht nachholen."
    : "Was hier fehlt, hat die Uhr für diese Einheit nicht geschickt.";

/** Die Runden, und ob ihnen die Schritt- oder Trittfrequenz fehlt, die es zur ganzen Einheit gibt. */
function rundenText(a: Einheit): string {
  const text = renderRunden(a.garminDetail, a.type, RUNDEN_AUF_ANFRAGE, true);
  const ohneFrequenz = a.garminDetail?.trittfrequenz != null && !a.garminDetail.runden?.some((r) => r.frequenz);
  return text && ohneFrequenz ? `${text}\n${frequenzName(a.type)} je Runde: fehlt. ${warumFehlt(a)}` : text;
}

/** Alles, was zu einer Einheit da ist. Nur der Verlauf hat seine eigene Kategorie. */
function allesText(a: Einheit, alle: Zeile[]): string {
  const vergleich = vergleichText(a, alle);
  return [
    ...werteZeilen(a, { anfrage: true }).map((z) => `- ${z}`),
    renderZonenZeile(a.garminDetail, a.title, a.date),
    renderRunden(a.garminDetail, a.type, undefined, true),
    vergleich && `- ${vergleich}`,
    brauchtOhneSoll(a.garminDetail) && `- ${OHNE_SOLL}`,
    warumFehlt(a),
  ]
    .filter(Boolean)
    .join("\n");
}

/** Ein Tageswert aus den gespeicherten Gesundheitswerten von Garmin. */
async function tag(userId: string, date: string) {
  return (await getHealthMetrics(userId, 1, QUELLE, undefined, { bis: date })).find((h) => h.date === date) ?? null;
}

/**
 * Neben einem Wert der letzten Nacht, solange sie nicht ganz da ist (R-143): was hier steht, ist
 * dann ein Zwischenstand. Auf eine Frage darf der Coach ihn nennen, aber nichts daraus schliessen.
 */
async function vorbehalt(userId: string, date: string): Promise<string> {
  if (date !== todayIsoZurich()) return "";
  const stand = nachtStandAus(await getHealthMetrics(userId, 15, QUELLE, undefined, { bis: date }), date);
  return stand === "unvollstaendig" ? " ACHTUNG: Die Nacht ist noch nicht vollständig übertragen. Das ist ein Zwischenstand: sag das dazu und schliess nichts daraus." : "";
}

/**
 * Alles ausser den Kennzahlen (die rendert lib/liveGarminTool.ts aus dem
 * Schnappschuss, fuer beide Wege gleich).
 */
export async function liesOffiziell(userId: string, input: LiveGarminToolInput, urteil = true): Promise<string> {
  const ohne = nichtOffiziell(input.category);
  if (ohne) return ohne;
  const date = input.date ?? todayIsoZurich();
  const fehlt = (was: string) => `Für ${date} hat deine Uhr noch ${was} geschickt. Neue Werte kommen von selbst, kurz nachdem sie synchronisiert hat.`;
  const schnappschuss = () => gespeicherterSchnappschuss(userId, date);
  const stundenweise = (s: GarminSnapshot | null, reihen: VerlaufReihe[]) => {
    const text = stundenText(s?.verlauf, reihen);
    return text ? `\nStunde für Stunde:\n${text}` : "";
  };

  switch (input.category) {
    case "sleep": {
      const h = await tag(userId, date);
      const detail = renderSchlafDetail(leseSchlafDetail(h?.sleepDetail));
      const nacht = nachtText((await schnappschuss())?.tag);
      const dauer = h?.sleepHours != null ? `${r1(h.sleepHours)} h` : detail ? "Dauer unbekannt" : null;
      const teile = [dauer, detail, nacht].filter(Boolean);
      return teile.length ? `Schlaf ${date}: ${teile.join(". ")}.${await vorbehalt(userId, date)}` : fehlt("keinen Schlaf");
    }
    case "hrv": {
      const v = (await tag(userId, date))?.hrv;
      if (v == null) return fehlt("keine HRV");
      const s = await schnappschuss();
      const hoechst = s?.tag?.hrvHoechst;
      return `HRV ${date}: ${Math.round(v)} ms${hoechst != null ? `, im besten 5-Minuten-Abschnitt ${hoechst} ms` : ""}.${await vorbehalt(userId, date)}${stundenweise(s, ["hrv"])}`;
    }
    case "resting_heart_rate": {
      if (input.days == null) {
        const v = (await tag(userId, date))?.restingHr;
        return v != null ? `Ruhepuls ${date}: ${v} bpm.${await vorbehalt(userId, date)}` : fehlt("keinen Ruhepuls");
      }
      const tage = Math.min(Math.max(input.days, 2), 180);
      const von = shiftIsoDate(date, -tage);
      const werte = (await getHealthMetrics(userId, tage + 1, QUELLE, undefined, { bis: date }))
        .filter((h) => h.date >= von && h.restingHr != null)
        .sort((a, b) => a.date.localeCompare(b.date));
      if (werte.length === 0) return `Zwischen ${von} und ${date} ist kein Ruhepuls gespeichert.`;
      const zahlen = werte.map((h) => h.restingHr as number);
      return `Ruhepuls ${werte[0].date} bis ${date} (${werte.length} Tage): Ø ${Math.round(zahlen.reduce((s, v) => s + v, 0) / zahlen.length)} bpm, tiefster ${Math.min(...zahlen)}, höchster ${Math.max(...zahlen)}. Zuletzt: ${werte.slice(-7).map((h) => `${h.date.slice(5)} ${h.restingHr}`).join(", ")}.`;
    }
    case "stress": {
      // Nur der Wert der Uhr. health_metrics.stressScore ist etwas anderes: was
      // der Athlet selbst angibt, von 1 bis 10.
      const s = await schnappschuss();
      const v = zahl(s?.averageStress);
      const teile = [v != null ? `Ø ${v}/100` : null, stressText(s?.tag)].filter(Boolean);
      return teile.length ? `Stress ${date}: ${teile.join(", ")}.${stundenweise(s, ["stress"])}` : fehlt("keinen Stresswert");
    }
    case "body_battery": {
      const v = (await tag(userId, date))?.bodyBattery;
      const s = await schnappschuss();
      const teile = [v != null ? `nach der Nacht: ${v}/100` : null, batterieText(s?.tag)].filter(Boolean);
      return teile.length ? `Body Battery ${date} ${teile.join(", ")}.${stundenweise(s, ["bodyBattery"])}` : fehlt("keine Body Battery");
    }
    case "nutrition_log": {
      const essen = essenText((await schnappschuss())?.tag?.essen);
      return essen
        ? `Ernährungsprotokoll in Garmin Connect ${date}: ${essen}. Diese Summe steckt schon in der Tagesbilanz, nicht dazuzählen.`
        : `Für ${date} ist in Garmin Connect kein Essen eingetragen. Neue Einträge kommen von selbst.`;
    }
    case "blood_pressure": {
      const tage = Math.min(Math.max(input.days ?? 28, 1), 365);
      const von = shiftIsoDate(date, -tage);
      const genau = blutdruckText((await schnappschuss())?.tag);
      const zeilen = (await getHealthMetrics(userId, tage + 1, QUELLE, undefined, { bis: date }))
        .filter((h) => h.date >= von)
        .flatMap((h) => {
          if (h.date === date && genau) return [`${date}: ${genau}`];
          const b = h.tagesDetail?.blutdruck;
          return b ? [`${h.date}: ${b.sys}/${b.dia} mmHg`] : [];
        })
        .slice(0, 10);
      return zeilen.length
        ? `Blutdruck, neueste zuerst (frühere Tage: die letzte Messung):\n${zeilen.join("\n")}`
        : `Zwischen ${von} und ${date} ist kein Blutdruck gespeichert. Neue Messungen aus Garmin Connect kommen von selbst.`;
    }
    case "day_detail": {
      const s = await schnappschuss();
      const h = await tag(userId, date);
      const teile = [
        h?.restingHr != null ? `Ruhepuls ${h.restingHr} bpm` : null,
        s?.steps != null ? `${s.steps} Schritte` : null,
        s?.intensityMinutes != null ? `${s.intensityMinutes} Intensitätsminuten` : null,
        s?.averageStress != null ? `Stress ${s.averageStress}` : null,
        s?.respirationAvg != null ? `Atmung ${s.respirationAvg}/min` : null,
        s?.spo2Avg != null ? `SpO2 ${s.spo2Avg}%` : null,
        s ? trinkmengeText(s) : null,
        // Die Body Battery nur, wenn er danach fragt (R-142).
        ...tagTeile(s?.tag).filter((t) => urteil || !t.startsWith("Body Battery")),
      ].filter(Boolean);
      return teile.length ? `Tageswerte ${date}: ${teile.join(", ")}.${stundenweise(s, ["puls", "schritte", "aktiveMin", "atmung", "spo2"])}` : fehlt("keine Tageswerte");
    }
    case "activity_splits":
    case "activity_zones":
    case "activity_stream":
    case "activity_extra": {
      const gemeint = await waehle(userId, input);
      if (!gemeint) return `Keine passende Garmin-Einheit gespeichert${input.date ? ` (${input.date})` : ""}.`;
      const { a, alle, auch } = gemeint;
      const mehr = auch.length > 0 ? `\nAm selben Tag auch:\n${auch.map(einheitZeile).join("\n")}` : "";
      const [was, text] = {
        activity_zones: ["Pulszonen", renderZonenZeile(a.garminDetail, a.title, a.date)],
        activity_splits: ["Runden", rundenText(a)],
        activity_stream: ["Messreihen", verlaufText(a, "\n")],
        activity_extra: ["Messwerte", a.garminDetail ? allesText(a, alle) : ""],
      }[input.category];
      // Die Aufzeichnung kommt als eigene Datei, meist Sekunden nach der Einheit.
      const wartet = a.garminDetailAt ? "" : "Die Aufzeichnung dazu ist noch nicht da. Sie kommt von selbst, meist innert Minuten.";
      return `"${a.title}" (${a.date}): ${eckwerte(a)}\n${[text, wartet].filter(Boolean).join("\n") || `Für diese Einheit sind keine ${was} aufgezeichnet.`}${mehr}`;
    }
    case "recent_activities": {
      const tage = Math.min(Math.max(input.days ?? 3, 1), 14);
      const von = shiftIsoDate(todayIsoZurich(), -tage);
      const liste = (await garminEinheiten(userId)).filter((a) => a.date >= von);
      if (liste.length === 0) return `In den letzten ${tage} Tagen hat deine Uhr keine Einheit geschickt. Ist sie schon synchronisiert?`;
      return `Einheiten der letzten ${tage} Tage von Garmin:\n${liste.slice(0, 10).map(einheitZeile).join("\n")}`;
    }
    case "history": {
      const start = Math.max(Math.floor(input.start ?? 0), 0);
      const liste = (await garminEinheiten(userId)).slice(start, start + 20);
      if (liste.length === 0) return `Ab Position ${start} sind keine weiteren Einheiten gespeichert. Was vor dem Verbinden war, schickt Garmin nicht nach.`;
      return `Einheiten ${start + 1}–${start + liste.length} (neueste zuerst):\n${liste.map(einheitZeile).join("\n")}\nWeiter mit start=${start + 20}.`;
    }
    case "progress": {
      const tage = Math.min(Math.max(input.days ?? 28, 7), 365);
      const von = shiftIsoDate(date, -tage);
      const liste = mergeDuplicateActivities(await garminEinheiten(userId)).filter((a) => a.date >= von && a.date <= date);
      if (liste.length === 0) return `Zwischen ${von} und ${date} sind keine Einheiten gespeichert.`;
      const jeArt = new Map<string, { n: number; min: number; km: number }>();
      for (const a of liste) {
        const s = jeArt.get(a.type) ?? { n: 0, min: 0, km: 0 };
        jeArt.set(a.type, { n: s.n + 1, min: s.min + a.durationMin, km: s.km + a.distanceKm });
      }
      const zeilen = [...jeArt].sort((x, y) => y[1].min - x[1].min).map(([art, s]) => `${art}: ${s.n} Einheiten, ${r1(s.min / 60)} h${s.km > 0 ? `, ${Math.round(s.km)} km` : ""}`);
      const entwicklung = entwicklungText(await getEinheitenMitWerten(userId, von, date, QUELLE));
      return `Umfang ${von} bis ${date}:\n${zeilen.join("\n")}${entwicklung && `\n\n${entwicklung}`}`;
    }
    case "garmin_plan": {
      if (!input.date) return "Die Vorlagen-Bibliothek gibt Garmin nicht weiter. Was an einem Tag auf der Uhr liegt, siehst du mit garmin_plan und date.";
      try {
        return beschreibeKalenderTag(input.date, await holeKalenderTag(userId, input.date));
      } catch (err) {
        console.error(`liesOffiziell: Kalender ${input.date} nicht lesbar:`, err instanceof Error ? err.message : err);
        return `Garmins Kalender für ${input.date} ist gerade nicht abrufbar.`;
      }
    }
    default:
      return `Unbekannte Kategorie "${input.category}".`;
  }
}
