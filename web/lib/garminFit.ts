// Die Originaldatei der Uhr (FIT) lesen — die eine Quelle fuer alles, was ueber
// die Zusammenfassung hinausgeht: Runden, Zonen, Strecke, Kraftsaetze,
// Trainingseffekt, Anstrengung, Laufdynamik und der Verlauf je Sekunde.
//
// Puls, Tempo, Leistung und Runden rechnet lib/corosFit.ts schon aus demselben
// Dateiformat. Hier kommt dazu, was nur Garmins eigene Uhren hineinschreiben.
//
// Rein bis auf ladeAufzeichnung; geprueft gegen Dateien aus Garmins eigenem
// Encoder (tests/garminFit.test.mjs).

import type { GarminActivityDetail, GarminKraftSatz, GarminWetter, GarminZonenMinuten, PerformanceSettings, WorkoutVerlauf } from "@/db/schema";
import { anbieterFetch } from "./anbieterFetch";
import { detailAusFitNachrichten, FIT_MAX_BYTES } from "./corosFit";
import { kurzerGrund } from "./garmin";
import { leseSelbstEinschaetzung } from "./garminActivityDetail";
import { baueRoute, leereRoute, type Route } from "./route";
import { classifySport } from "./trainingLoad";

type Mesg = Record<string, unknown>;
export type FitNachrichten = {
  sessionMesgs?: Mesg[];
  lapMesgs?: Mesg[];
  recordMesgs?: Mesg[];
  /** Start und Stopp der Uhr. */
  eventMesgs?: Mesg[];
  setMesgs?: Mesg[];
  timeInZoneMesgs?: Mesg[];
  weatherConditionsMesgs?: Mesg[];
};

// ── LADEN ───────────────────────────────────────────────────────────────────

export class GarminDateiFehler extends Error {
  /** weg: Garmin gibt sie nicht mehr heraus. pause: zu viele Abrufe. fehler: spaeter nochmal. */
  readonly art: "weg" | "pause" | "fehler";
  constructor(art: "weg" | "pause" | "fehler", message: string) {
    super(message);
    this.name = "GarminDateiFehler";
    this.art = art;
  }
}

/**
 * Die Adresse steht in Garmins Meldung, kommt also von aussen: geladen wird nur
 * von Garmins API. Ohne diese Schranke waere eine nachgebaute Meldung ein Abruf
 * gegen beliebige Adressen.
 */
export function istGarminDateiAdresse(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.hostname === "apis.garmin.com" && u.port === "" && !u.username && !u.password;
  } catch {
    return false;
  }
}

const DATEI_FRIST_MS = 25_000;
/** Fuer Antwort UND Inhalt zusammen: ein Abruf, der mitten in der Datei stockt, hielte den Lauf sonst bis zum harten Abbruch. */
const DATEI_GANZ_MS = 60_000;

/**
 * `token` ist das Zugangs-Token des Athleten. Es MUSS mit, obwohl die Adresse
 * selbst schon ein `token` traegt: das ist ein anderes. Ohne kam am 22.12.2026
 * bei der ersten echten Einheit eine 400 zurueck.
 */
export async function ladeAufzeichnung(url: string, token: string): Promise<Buffer> {
  if (!istGarminDateiAdresse(url)) throw new GarminDateiFehler("weg", "Die Dateiadresse zeigt nicht auf Garmin.");
  // Keine Weiterleitung mitgehen — sie koennte aus der Schranke hinausfuehren,
  // und mit ihr das Token.
  const res = await anbieterFetch(
    url,
    { headers: { Authorization: `Bearer ${token}` }, redirect: "error", signal: AbortSignal.timeout(DATEI_GANZ_MS) },
    DATEI_FRIST_MS,
  );
  if (res.status === 429) throw new GarminDateiFehler("pause", "Garmin bittet beim Dateiabruf um eine Pause.");
  if (!res.ok) {
    const grund = await kurzerGrund(res);
    const text = `Garmin gibt die Datei nicht heraus (HTTP ${res.status}${grund ? `: ${grund}` : ""}).`;
    // Weg ist sie NUR bei 404 und 410. Eine andere Absage (400, 401, 403) gilt
    // unserer Anfrage, die Datei liegt noch da: nochmal versuchen.
    throw new GarminDateiFehler(res.status === 404 || res.status === 410 ? "weg" : "fehler", text);
  }
  if (Number(res.headers.get("content-length") ?? 0) > FIT_MAX_BYTES) throw new GarminDateiFehler("weg", "Datei zu gross.");
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.byteLength > FIT_MAX_BYTES) throw new GarminDateiFehler("weg", "Datei zu gross.");
  if (buf.byteLength === 0) throw new GarminDateiFehler("fehler", "Garmin schickte eine leere Datei.");
  return buf;
}

/** Bytes -> Nachrichten; null, wenn es keine lesbare FIT-Datei ist. */
export async function leseFit(bytes: Uint8Array): Promise<FitNachrichten | null> {
  const { Decoder, Stream } = await import("@garmin/fitsdk");
  const stream = Stream.fromByteArray(bytes);
  if (!Decoder.isFIT(stream)) return null;
  const { messages } = new Decoder(stream).read({
    applyScaleAndOffset: true,
    expandSubFields: true,
    expandComponents: true,
    convertTypesToStrings: true,
    convertDateTimesToDates: true,
    includeUnknownData: false,
    mergeHeartRates: true,
  });
  const m = messages as FitNachrichten;
  return m.sessionMesgs?.length || m.recordMesgs?.length ? m : null;
}

// ── TEILE EINER DATEI ───────────────────────────────────────────────────────

const zahl = (o: Mesg | undefined, k: string): number | null => {
  const v = o?.[k];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
};
const zeit = (o: Mesg | undefined, k: string): number | null => {
  const v = o?.[k];
  return v instanceof Date && Number.isFinite(v.getTime()) ? v.getTime() : null;
};
const zahlen = (v: unknown): number[] => (Array.isArray(v) ? v.map((x) => (typeof x === "number" && Number.isFinite(x) ? x : 0)) : []);

export type FitTeil = { startMs: number; nachrichten: FitNachrichten };

/**
 * Eine Datei in ihre Einheiten zerlegen. Fast immer ist es eine; ein Triathlon
 * traegt je Disziplin eine, dazwischen die Wechselzonen.
 */
export function teileDatei(m: FitNachrichten): FitTeil[] {
  const sessions = m.sessionMesgs ?? [];
  if (sessions.length <= 1) {
    const start = zeit(sessions[0], "startTime") ?? zeit(m.recordMesgs?.[0], "timestamp");
    return start == null ? [] : [{ startMs: start, nachrichten: m }];
  }
  const teile: FitTeil[] = [];
  for (const s of sessions) {
    const von = zeit(s, "startTime");
    const dauer = zahl(s, "totalElapsedTime") ?? zahl(s, "totalTimerTime");
    if (von == null || dauer == null) continue;
    const bis = von + dauer * 1000;
    const drin = (liste: Mesg[] | undefined, feld: string) =>
      (liste ?? []).filter((x) => {
        const t = zeit(x, feld);
        return t != null && t >= von && t < bis;
      });
    teile.push({
      startMs: von,
      nachrichten: {
        sessionMesgs: [s],
        recordMesgs: drin(m.recordMesgs, "timestamp"),
        eventMesgs: drin(m.eventMesgs, "timestamp"),
        lapMesgs: drin(m.lapMesgs, "startTime"),
        setMesgs: drin(m.setMesgs, "startTime"),
        timeInZoneMesgs: (m.timeInZoneMesgs ?? []).filter((z) => z.referenceMesg === "session" && z.referenceIndex === s.messageIndex),
        weatherConditionsMesgs: m.weatherConditionsMesgs,
      },
    });
  }
  return teile;
}

// ── AUSWERTEN ───────────────────────────────────────────────────────────────

/** Die Zonen, wie sie auf der Uhr eingestellt sind. */
function zonenVonDerUhr(m: FitNachrichten, art: "bpm" | "watt"): GarminZonenMinuten[] {
  const z = (m.timeInZoneMesgs ?? []).find((x) => x.referenceMesg === "session");
  const sek = zahlen(z?.[art === "bpm" ? "timeInHrZone" : "timeInPowerZone"]);
  const oben = zahlen(z?.[art === "bpm" ? "hrZoneHighBoundary" : "powerZoneHighBoundary"]);
  if (sek.length < 2 || oben.length < 2) return [];
  // Stelle 0 liegt UNTER Zone 1, und was ueber der letzten Grenze liegt, steht
  // hinter der letzten Zone. Beides ist keine eigene Zone: unten faellt es weg,
  // oben gehoert es zur hoechsten.
  const zonen = oben.length - 1;
  const erg: GarminZonenMinuten[] = [];
  for (let i = 1; i <= zonen; i++) {
    const s = (sek[i] ?? 0) + (i === zonen ? sek.slice(zonen + 1).reduce((a, b) => a + b, 0) : 0);
    if (s < 30) continue; // unter einer halben Minute ist Rauschen
    erg.push({ zone: i, minuten: Math.round(s / 60), von: Math.round(oben[i - 1]), ...(i < zonen ? { bis: Math.round(oben[i]) } : {}), einheit: art });
  }
  return erg;
}

/** "barbellBenchPress" -> "barbell bench press", wie der alte Weg es ablegte. */
const klartext = (s: string): string =>
  s
    .replace(/([a-z])([A-Z0-9])/g, "$1 $2")
    .replace(/([0-9])([A-Za-z])/g, "$1 $2")
    .toLowerCase()
    .trim();

type Uebungsnamen = Record<string, Record<string, string> | undefined>;

function kraftSaetze(m: FitNachrichten, namen: Uebungsnamen): GarminKraftSatz[] {
  const erg: GarminKraftSatz[] = [];
  for (const s of m.setMesgs ?? []) {
    if (s.setType === "rest") continue;
    const satz: GarminKraftSatz = {};
    const kat = Array.isArray(s.category) ? s.category[0] : s.category;
    const unter = Array.isArray(s.categorySubtype) ? s.categorySubtype[0] : s.categorySubtype;
    if (typeof kat === "string" && kat !== "unknown") {
      const name = typeof unter === "number" ? namen[`${kat}ExerciseName`]?.[String(unter)] : undefined;
      satz.uebung = klartext(name ?? kat);
    }
    const wdh = zahl(s, "repetitions");
    if (wdh != null && wdh > 0 && wdh < 1000) satz.wiederholungen = Math.round(wdh);
    const kg = zahl(s, "weight");
    if (kg != null && kg > 0 && kg <= 1000) satz.gewichtKg = Math.round(kg * 10) / 10;
    const dauer = zahl(s, "duration");
    if (dauer != null && dauer > 0) satz.dauerSek = Math.round(dauer);
    if (satz.uebung || satz.wiederholungen) erg.push(satz);
  }
  return erg;
}

const HIMMEL = ["N", "NO", "O", "SO", "S", "SW", "W", "NW"];

function wetterAus(m: FitNachrichten): GarminWetter | null {
  const w = (m.weatherConditionsMesgs ?? []).find((x) => x.weatherReport === "current");
  if (!w) return null;
  const wetter: GarminWetter = {};
  const grad = (k: string) => {
    const v = zahl(w, k);
    return v != null && v > -60 && v < 60 ? Math.round(v) : null;
  };
  const temp = grad("temperature");
  if (temp != null) wetter.tempC = temp;
  const gefuehlt = grad("temperatureFeelsLike");
  if (gefuehlt != null) wetter.gefuehltC = gefuehlt;
  const feuchte = zahl(w, "relativeHumidity");
  if (feuchte != null && feuchte > 0 && feuchte <= 100) wetter.feuchte = Math.round(feuchte);
  const wind = zahl(w, "windSpeed");
  if (wind != null && wind >= 0 && wind < 80) {
    const richtung = zahl(w, "windDirection");
    wetter.wind = `${Math.round(wind * 3.6)} km/h${richtung != null ? ` ${HIMMEL[Math.round(richtung / 45) % 8]}` : ""}`;
  }
  return Object.keys(wetter).length ? wetter : null;
}

/** FIT zaehlt Koordinaten in Halbkreisen: 2^31 sind 180 Grad. */
const GRAD = 180 / 2 ** 31;

function strecke(m: FitNachrichten): Route | null {
  const punkte = (m.recordMesgs ?? []).flatMap((r) => {
    const lat = zahl(r, "positionLat");
    const lon = zahl(r, "positionLong");
    return lat != null && lon != null ? [{ lat: lat * GRAD, lon: lon * GRAD }] : [];
  });
  return baueRoute(punkte, "garmin");
}

/** So viele Messpunkte je Einheit hoechstens: eine Stunde sekundengenau, laengere grober. */
const MAX_SCHEIBEN = 3600;

/** Den Sekundenverlauf auf hoechstens MAX_SCHEIBEN Punkte zusammenfassen. */
export function verdichte(v: WorkoutVerlauf): WorkoutVerlauf {
  const n = Math.max(0, ...Object.values(v.reihen).map((r) => r.length));
  const k = Math.ceil(n / MAX_SCHEIBEN);
  if (k <= 1) return v;
  const reihen: WorkoutVerlauf["reihen"] = {};
  for (const [name, r] of Object.entries(v.reihen)) {
    const neu: (number | null)[] = [];
    for (let i = 0; i < n; i += k) {
      const w = r.slice(i, i + k).filter((x): x is number => x != null);
      // Strecke ist Weg je Scheibe und wird zusammengezaehlt, alles andere gemittelt.
      const summe = w.reduce((a, b) => a + b, 0);
      neu.push(w.length === 0 ? null : Math.round((name === "distance" ? summe : summe / w.length) * 10) / 10);
    }
    reihen[name] = neu;
  }
  return { schrittSek: v.schrittSek * k, startAt: v.startAt, reihen };
}

/** Schwellen, wie sie auf der Uhr stehen — Laufpuls nur aus einem Lauf, FTP nur vom Rad. */
export type UhrSchwellen = { lthrLauf: number | null; ftpRad: number | null };

export type Aufzeichnung = {
  detail: GarminActivityDetail;
  avgHr: number | null;
  watt: { avg: number | null; norm: number | null; max: number | null };
  selbst: { rpe: number | null; gefuehl: string | null };
  route: Route;
  verlauf: WorkoutVerlauf | null;
  schwellen: UhrSchwellen;
};

const imBand = (v: number | null, min: number, max: number): number | null => (v != null && v >= min && v <= max ? v : null);

export async function werteAus(
  m: FitNachrichten,
  p: { type: string; settings: PerformanceSettings | null | undefined; startZeit: string | null },
): Promise<Aufzeichnung> {
  const { Profile } = await import("@garmin/fitsdk");
  const basis = detailAusFitNachrichten(m, p);
  const s = m.sessionMesgs?.[0];
  const sport = classifySport(p.type);
  const detail: GarminActivityDetail = { ...basis.detail };
  // Der Vermerk nennt die Quelle nur, wenn sie NICHT Garmin ist (db/schema.ts).
  delete detail.quelle;
  // Ortszeit wie beim alten Weg: der Coach liest daraus die Uhrzeit.
  if (p.startZeit) detail.startZeit = p.startZeit;

  // Die eigenen Zonen des Athleten gewinnen; ohne sie die Einteilung der Uhr.
  if (!detail.zonenMinuten?.length) {
    const z = zonenVonDerUhr(m, "bpm");
    if (z.length) detail.zonenMinuten = z;
  }
  if (sport === "ride" && !detail.leistungsZonenMinuten?.length) {
    const z = zonenVonDerUhr(m, "watt");
    if (z.length) detail.leistungsZonenMinuten = z;
  }

  const effekt = (k: string) => {
    const v = imBand(zahl(s, k), 0, 5.5);
    return v == null ? undefined : Math.round(v * 10) / 10;
  };
  const aerob = effekt("totalTrainingEffect");
  if (aerob != null) detail.trainingseffektAerob = aerob;
  const anaerob = effekt("totalAnaerobicTrainingEffect");
  if (anaerob != null) detail.trainingseffektAnaerob = anaerob;

  if (sport === "run") {
    const kontakt = imBand(zahl(s, "avgStanceTime"), 100, 500);
    if (kontakt != null) detail.bodenkontaktMs = Math.round(kontakt);
    const hub = imBand(zahl(s, "avgVerticalOscillation"), 20, 250);
    if (hub != null) detail.vertikaleBewegungCm = Math.round(hub) / 10;
    const schritt = imBand(zahl(s, "avgStepLength"), 200, 3000);
    if (schritt != null) detail.schrittlaengeM = Math.round(schritt / 10) / 100;
  }

  const saetze = kraftSaetze(m, Profile.types as unknown as Uebungsnamen);
  if (saetze.length) detail.kraftSaetze = saetze;
  const wetter = wetterAus(m);
  if (wetter) detail.wetter = wetter;

  const uhr = (m.timeInZoneMesgs ?? []).find((x) => x.referenceMesg === "session");
  return {
    detail,
    avgHr: basis.avgHr,
    watt: basis.watt,
    selbst: leseSelbstEinschaetzung({ directWorkoutRpe: s?.workoutRpe, directWorkoutFeel: s?.workoutFeel }),
    route: strecke(m) ?? leereRoute("garmin"),
    verlauf: basis.verlauf ? verdichte(basis.verlauf) : null,
    schwellen: {
      lthrLauf: sport === "run" ? imBand(zahl(uhr, "thresholdHeartRate"), 100, 215) : null,
      ftpRad: sport === "ride" ? imBand(zahl(uhr, "functionalThresholdPower") ?? zahl(s, "thresholdPower"), 60, 600) : null,
    },
  };
}
