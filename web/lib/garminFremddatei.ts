// TCX- und GPX-Aufzeichnungen in der Form, die lib/garminFit.ts aus einer
// FIT-Datei liest.
//
// Auch eine von Hand hochgeladene Einheit soll Runden, Zonen und Strecke haben,
// nicht nur die Aufzeichnung der Uhr. Ab hier gilt fuer beide derselbe Weg:
// teileDatei und werteAus sehen keinen Unterschied.
//
// Kein XML-Paket, aus denselben Gruenden wie in lib/gpx.ts: gebraucht wird ein
// winziger Ausschnitt, es werden keine Entities aufgeloest und keine Verweise
// verfolgt, und jede Stelle der Datei wird genau einmal angesehen. Die Grenzen
// dort gelten aber einer Strecke; eine Aufzeichnung mit Puls und Watt je
// Sekunde ist ein Mehrfaches davon.
//
// Reine Funktionen, geprueft mit tests/garminFremddatei.test.mjs.
import type { FitNachrichten } from "./garminFit";
import { haversineMeter, MAX_PUNKTE } from "./gpx";

/** Wie bei der FIT-Datei (lib/corosFit.ts). */
const MAX_BYTES = 25 * 1024 * 1024;
/** Ein Triathlon hat fuenf Teile, ein Swimrun ein paar Dutzend. Mehr ist ein Archiv. */
const MAX_EINHEITEN = 50;

type Punkt = {
  ms: number;
  /** Zaehler der Aufzeichnungsstuecke: zwischen zweien liegt eine Pause oder eine neue Runde. */
  stueck: number;
  /** Index der Runde; -1, wo es keine gibt. */
  runde: number;
  lat: number | null;
  lon: number | null;
  hoehe: number | null;
  puls: number | null;
  kadenz: number | null;
  watt: number | null;
  tempo: number | null;
  /** Meter ab Start. */
  meter: number | null;
};
type Runde = { ms: number | null; sekunden: number | null; meter: number | null; kcal: number | null; puls: number | null; maxPuls: number | null };
type Einheit = { sport: string; punkte: Punkt[]; runden: Runde[] };
type Mesg = Record<string, unknown>;

// ── LESEN ───────────────────────────────────────────────────────────────────

type Tag = { name: string; attribute: string; zu: boolean; text: string };

/**
 * Die Tags der Reihe nach, ohne Namensraum-Praefix ("ns3:Watts" -> "Watts") und
 * mit dem Text dahinter. Kommentare und CDATA werden uebersprungen, sonst waere
 * ein auskommentierter Punkt ein echter. Zeichenweise statt mit einem Muster:
 * das ist der laengste Teil der Arbeit, sechs Stunden sind eine halbe Million Tags.
 */
function* tags(xml: string): Generator<Tag> {
  for (let i = xml.indexOf("<"); i >= 0; i = xml.indexOf("<", i + 1)) {
    const erstes = xml[i + 1];
    if (erstes === "!" || erstes === "?") {
      i = xml.indexOf(xml.startsWith("<!--", i) ? "-->" : xml.startsWith("<![CDATA[", i) ? "]]>" : ">", i);
      if (i < 0) return;
      continue;
    }
    const ende = xml.indexOf(">", i);
    if (ende < 0) return; // abgeschnitten: was davor steht, gilt
    const zu = erstes === "/";
    let von = i + (zu ? 2 : 1);
    let bis = von;
    for (; bis < ende; bis++) {
      const z = xml[bis];
      if (z === ":") von = bis + 1;
      else if (z === "/" || z <= " ") break;
    }
    const name = xml.slice(von, bis);
    const naechstes = zu ? 0 : xml.indexOf("<", ende);
    yield { name, attribute: xml.slice(bis, ende), zu, text: zu ? "" : xml.slice(ende + 1, naechstes < 0 ? undefined : naechstes).trim() };
    if (!zu && xml[ende - 1] === "/") yield { name, attribute: "", zu: true, text: "" };
    i = ende;
  }
}

const SPORT_ATTRIBUT = /\sSport\s*=\s*["']([^"']*)/;
const START_ATTRIBUT = /\sStartTime\s*=\s*["']([^"']*)/;
const LAT_ATTRIBUT = /\slat\s*=\s*["']([^"']*)/;
const LON_ATTRIBUT = /\slon\s*=\s*["']([^"']*)/;

const zahl = (t: string | undefined): number | null => {
  const v = t?.trim() ? Number(t) : NaN;
  return Number.isFinite(v) ? v : null;
};
const imBand = (v: number | null, min: number, max: number): number | null => (v != null && v >= min && v <= max ? v : null);

/** Zeiten ohne Zone lesen wir als UTC. Vor 2000 ging die Uhr falsch. */
function zeit(t: string | undefined): number | null {
  if (!t) return null;
  const ms = Date.parse(/(?:z|[+-]\d{2}:?\d{2})$/i.test(t) ? t : `${t}Z`);
  return ms >= Date.UTC(2000, 0, 1) ? ms : null;
}

const neuerPunkt = (stueck: number, runde: number): Punkt => ({ ms: NaN, stueck, runde, lat: null, lon: null, hoehe: null, puls: null, kadenz: null, watt: null, tempo: null, meter: null });

function leseTcx(xml: string): Einheit[] {
  const einheiten: Einheit[] = [];
  let einheit: Einheit | null = null;
  let runde: Runde | null = null;
  let punkt: Punkt | null = null;
  let stueck = 0;
  // Pulswerte stehen in einem eigenen <Value>: welcher gemeint ist, sagt das Element darum.
  let puls = "";
  for (const { name, attribute, zu, text } of tags(xml)) {
    if (zu) {
      if (name === "Trackpoint" && punkt) {
        if (!Number.isNaN(punkt.ms)) einheit?.punkte.push(punkt);
        punkt = null;
      } else if (name === "Lap") runde = null;
      else if (name === "Activity") einheit = null;
      continue;
    }
    if (name === "Activity") {
      einheit = { sport: SPORT_ATTRIBUT.exec(attribute)?.[1] ?? "", punkte: [], runden: [] };
      einheiten.push(einheit);
    }
    // Strecken und Trainingsplaene (<Course>, <Workout>) koennen in derselben Datei liegen.
    if (!einheit) continue;
    if (name === "Lap") {
      runde = { ms: zeit(START_ATTRIBUT.exec(attribute)?.[1]), sekunden: null, meter: null, kcal: null, puls: null, maxPuls: null };
      einheit.runden.push(runde);
    } else if (name === "Track") stueck += 1;
    else if (name === "Trackpoint") punkt = neuerPunkt(stueck, einheit.runden.length - 1);
    else if (name.endsWith("HeartRateBpm")) puls = name;
    else if (punkt) {
      if (name === "Time") punkt.ms = zeit(text) ?? NaN;
      else if (name === "LatitudeDegrees") punkt.lat = zahl(text);
      else if (name === "LongitudeDegrees") punkt.lon = zahl(text);
      else if (name === "AltitudeMeters") punkt.hoehe = zahl(text);
      else if (name === "DistanceMeters") punkt.meter = zahl(text);
      else if (name === "Value" && puls === "HeartRateBpm") punkt.puls = zahl(text);
      else if (name === "Cadence" || name === "RunCadence") punkt.kadenz = zahl(text);
      else if (name === "Watts") punkt.watt = zahl(text);
      else if (name === "Speed") punkt.tempo = zahl(text);
    } else if (runde) {
      if (name === "TotalTimeSeconds") runde.sekunden = zahl(text);
      else if (name === "DistanceMeters") runde.meter = zahl(text);
      else if (name === "Calories") runde.kcal = zahl(text);
      else if (name === "Value" && puls === "AverageHeartRateBpm") runde.puls = zahl(text);
      else if (name === "Value" && puls === "MaximumHeartRateBpm") runde.maxPuls = zahl(text);
    }
  }
  return einheiten;
}

function leseGpx(xml: string): Einheit[] {
  const einheit: Einheit = { sport: "", punkte: [], runden: [] };
  let punkt: Punkt | null = null;
  let stueck = 0;
  // <type> tragen auch Wegpunkte und Verweise: die Sportart steht direkt in der Spur.
  let inSpur = false;
  for (const { name: roh, attribute, zu, text } of tags(xml)) {
    const name = roh.toLowerCase();
    if (name === "trk") inSpur = !zu;
    if (zu) {
      if (name === "trkpt" && punkt) {
        if (!Number.isNaN(punkt.ms)) einheit.punkte.push(punkt);
        punkt = null;
      }
    } else if (name === "trkseg") stueck += 1;
    else if (name === "trkpt") punkt = { ...neuerPunkt(stueck, -1), lat: zahl(LAT_ATTRIBUT.exec(attribute)?.[1]), lon: zahl(LON_ATTRIBUT.exec(attribute)?.[1]) };
    else if (!punkt) {
      if (name === "type" && inSpur && !text.includes("/")) einheit.sport ||= text;
    } else if (name === "time") punkt.ms = zeit(text) ?? NaN;
    else if (name === "ele") punkt.hoehe = zahl(text);
    else if (name === "hr" || name === "heartrate") punkt.puls = zahl(text);
    else if (name === "cad" || name === "cadence") punkt.kadenz = zahl(text);
    else if (name === "power" || name === "powerinwatts" || name === "watts") punkt.watt = zahl(text);
    else if (name === "speed") punkt.tempo = zahl(text);
    else if (name === "distance") punkt.meter = zahl(text);
  }
  return [einheit];
}

// ── IN DIE FORM DER FIT-DATEI ───────────────────────────────────────────────

const SPORTARTEN: [RegExp, string][] = [
  [/run/i, "running"],
  [/bik|cycl|ride/i, "cycling"],
  [/swim/i, "swimming"],
  [/hik/i, "hiking"],
  [/walk/i, "walking"],
];

const median = (werte: number[]): number => [...werte].sort((a, b) => a - b)[werte.length >> 1] ?? 0;
const hoechster = (werte: number[]): number | undefined => (werte.length ? werte.reduce((a, b) => Math.max(a, b)) : undefined);
const da = (werte: (number | null | undefined)[]): number[] => werte.filter((v): v is number => v != null);
/** Die Summe, wenn jede Runde den Wert traegt — eine halbe waere falsch. */
const summe = (werte: (number | null)[]): number | undefined => (werte.length && werte.every((v) => v != null) ? da(werte).reduce((a, b) => a + b, 0) : undefined);

/** Unplausibles heraus, und nur Punkte, deren Zeit vorangeht. */
function bereinige(e: Einheit): Punkt[] {
  const punkte: Punkt[] = [];
  for (const p of e.punkte) {
    const vorher = punkte.at(-1);
    if (vorher && p.ms <= vorher.ms) continue;
    // 0/0 heisst: noch kein Satellit.
    const ort = imBand(p.lat, -90, 90) != null && imBand(p.lon, -180, 180) != null && (p.lat !== 0 || p.lon !== 0);
    punkte.push({
      ...p,
      lat: ort ? p.lat : null,
      lon: ort ? p.lon : null,
      puls: imBand(p.puls, 20, 250),
      kadenz: imBand(p.kadenz, 1, 300),
      watt: imBand(p.watt, 0, 3000),
      meter: imBand(p.meter, 0, 2_000_000),
    });
  }
  // FIT zaehlt zu Fuss EIN Bein, die Auswertung verdoppelt. Manche Programme
  // schreiben beide: im Lauf-, Geh- und Rad-Schnitt kommt keine so hohe Zahl vor.
  const hoechstens = /hik|walk/i.test(e.sport) ? 75 : 120;
  if (median(da(punkte.map((p) => p.kadenz))) > hoechstens) for (const p of punkte) if (p.kadenz != null) p.kadenz /= 2;
  return punkte;
}

/** Meter ab Start: aus der Datei, sonst aus den Koordinaten. */
function setzeMeter(punkte: Punkt[], istPause: (a: Punkt, b: Punkt) => boolean): void {
  if ((hoechster(da(punkte.map((p) => p.meter))) ?? 0) > 0) {
    // Manche Programme beginnen mit jeder Runde von vorn. Ein kleiner
    // Rueckschritt ist nur das GPS, eine Null mittendrin nur ein Aussetzer.
    let vorher = 0;
    let versatz = 0;
    for (const p of punkte) {
      if (p.meter === 0 && vorher > 0) p.meter = null;
      if (p.meter == null) continue;
      if (p.meter < vorher / 2) versatz += vorher;
      vorher = p.meter;
      p.meter += versatz;
    }
    return;
  }
  let meter = 0;
  let letzter: { p: Punkt; lat: number; lon: number } | null = null;
  for (const p of punkte) {
    if (p.lat == null || p.lon == null) continue;
    const hier = { p, lat: p.lat, lon: p.lon };
    // Der Weg waehrend einer Pause (Shuttle, Seilbahn) gehoert nicht zur Einheit.
    if (letzter && !istPause(letzter.p, p)) meter += haversineMeter(letzter, hier);
    p.meter = meter;
    letzter = hier;
  }
}

const HALBKREIS = 2 ** 31 / 180;
/** Nur, was da ist: ein Feld mit null saehe aus wie ein Wert. */
const mitWert = (felder: Mesg): Mesg => Object.fromEntries(Object.entries(felder).filter(([, v]) => v != null));

function alsNachrichten(e: Einheit, messageIndex: number): { session: Mesg; runden: Mesg[]; punkte: Mesg[]; uhr: Mesg[] } | null {
  const punkte = bereinige(e);
  const abstand = (a: Punkt, b: Punkt) => (b.ms - a.ms) / 1000;
  const ueblich = median(punkte.slice(1).map((p, i) => abstand(punkte[i], p)));
  // Ein neues Stueck beginnt auch mit jeder Runde: eine Pause ist es erst, wenn
  // dazwischen mehr Zeit liegt als sonst.
  const istPause = (a: Punkt, b: Punkt) => a.stueck !== b.stueck && abstand(a, b) > Math.max(2, 2 * ueblich);
  const verbunden = (a: Punkt, b: Punkt) => !istPause(a, b) && abstand(a, b) <= Math.min(120, Math.max(10, 3 * ueblich));
  setzeMeter(punkte, istPause);
  // Viele Programme schreiben nur alle paar Sekunden: ein Wert gilt, bis der naechste kommt.
  const gilt = punkte.map((p, i) => (punkte[i + 1] && verbunden(p, punkte[i + 1]) ? abstand(p, punkte[i + 1]) : 1));
  const schnitt = (feld: "puls" | "watt", runde?: number): number | null => {
    let summe = 0;
    let sekunden = 0;
    punkte.forEach((p, i) => {
      const wert = p[feld];
      if (wert == null || (runde != null && p.runde !== runde)) return;
      summe += wert * gilt[i];
      sekunden += gilt[i];
    });
    return sekunden > 0 ? Math.round(summe / sekunden) : null;
  };

  const start = e.runden[0]?.ms ?? punkte[0]?.ms;
  if (start == null) return null;
  const letzteRunde = e.runden.at(-1);
  const ende = Math.max(punkte.at(-1)?.ms ?? start, (letzteRunde?.ms ?? start) + (letzteRunde?.sekunden ?? 0) * 1000);

  const pulsJeRunde = e.runden.map((): number[] => []);
  for (const p of punkte) if (p.puls != null) pulsJeRunde[p.runde]?.push(p.puls);

  const runden = e.runden.flatMap<Mesg>((r, i) => {
    if (r.ms == null) return [];
    const bis = e.runden[i + 1]?.ms ?? ende;
    return mitWert({
      messageIndex: i,
      startTime: new Date(r.ms),
      timestamp: new Date(bis),
      totalElapsedTime: (bis - r.ms) / 1000,
      totalTimerTime: r.sekunden ?? (bis - r.ms) / 1000,
      totalDistance: r.meter,
      totalCalories: r.kcal,
      avgHeartRate: imBand(r.puls, 20, 250) ?? schnitt("puls", i),
      maxHeartRate: imBand(r.maxPuls, 20, 250) ?? hoechster(pulsJeRunde[i]),
    });
  });

  const pulse = da(punkte.map((p) => p.puls));
  const bewegt = punkte.slice(1).reduce((s, p, i) => (verbunden(punkte[i], p) ? s + abstand(punkte[i], p) : s), 0);
  return {
    session: mitWert({
      messageIndex,
      sport: SPORTARTEN.find(([m]) => m.test(e.sport))?.[1] ?? "generic",
      startTime: new Date(start),
      timestamp: new Date(ende),
      totalElapsedTime: (ende - start) / 1000,
      totalTimerTime: summe(e.runden.map((r) => r.sekunden)) ?? bewegt,
      totalDistance: summe(e.runden.map((r) => r.meter)) ?? da(punkte.map((p) => p.meter)).at(-1),
      totalCalories: summe(e.runden.map((r) => r.kcal)),
      avgHeartRate: schnitt("puls"),
      maxHeartRate: hoechster([...pulse, ...da(e.runden.map((r) => imBand(r.maxPuls, 20, 250)))]),
      avgPower: schnitt("watt"),
    }),
    runden,
    // Wo nichts aufgezeichnet wurde, stand die Uhr (gelesen in lib/corosFit.ts).
    uhr: [
      { timestamp: new Date(start), event: "timer", eventType: "start" },
      ...punkte.slice(0, -1).flatMap((p, i) => (verbunden(p, punkte[i + 1]) ? [] : [{ timestamp: new Date(p.ms), event: "timer", eventType: "stop" }])),
    ],
    punkte: punkte.map((p) =>
      mitWert({
        timestamp: new Date(p.ms),
        positionLat: p.lat == null ? null : Math.round(p.lat * HALBKREIS),
        positionLong: p.lon == null ? null : Math.round(p.lon * HALBKREIS),
        enhancedAltitude: p.hoehe,
        heartRate: p.puls,
        cadence: p.kadenz,
        power: p.watt,
        enhancedSpeed: p.tempo,
        distance: p.meter,
      }),
    ),
  };
}

/**
 * Bytes -> Nachrichten wie aus leseFit; null, wenn nichts Lesbares darin steht.
 * `art` ist "TCX" oder "GPX", alles andere ergibt null. Wirft nie.
 */
export function leseFremddatei(bytes: Uint8Array, art: string): FitNachrichten | null {
  try {
    if (bytes.byteLength > MAX_BYTES) return null;
    const typ = art.trim().toUpperCase();
    const lies = typ === "TCX" ? leseTcx : typ === "GPX" ? leseGpx : null;
    const einheiten = lies?.(new TextDecoder().decode(bytes)) ?? [];
    if (einheiten.length > MAX_EINHEITEN || einheiten.reduce((s, e) => s + e.punkte.length, 0) > MAX_PUNKTE) return null;
    const teile = einheiten.flatMap((e, i) => alsNachrichten(e, i) ?? []);
    if (teile.length === 0) return null;
    return {
      sessionMesgs: teile.map((t) => t.session),
      lapMesgs: teile.flatMap((t) => t.runden),
      recordMesgs: teile.flatMap((t) => t.punkte),
      eventMesgs: teile.flatMap((t) => t.uhr),
    };
  } catch {
    return null;
  }
}
