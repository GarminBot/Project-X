/**
 * Der Verlauf INNERHALB einer Einheit — fuer die Kurven im Bild danach
 * (lib/einheitBild.ts).
 *
 * WARUM NICHT GESPEICHERT: Garmin liefert die Messpunkte ohne festen Abstand
 * (verdichtet auf maxChartSize, die Zeit steht daneben), und eine Zeitreihe zu
 * speichern, deren Abstaende niemand geprueft hat, ist laut lib/garminCatalog.ts
 * ein eigener Schritt. Das Bild braucht den Verlauf genau einmal, direkt nach
 * der Einheit — deshalb wird er dann geholt (ein Abruf, derselbe wie beim
 * Live-Werkzeug im Chat), hier auf ein festes Raster gebracht und nach dem
 * Zeichnen verworfen. Nur die Apple-Health-Einheiten tragen ihn schon in der
 * Datenbank (activities.workout_series).
 *
 * Rein und ohne Netz: die drei Leser nehmen die Antwort so, wie der Anbieter
 * sie schickt, und `kurvenAusVerlauf` rechnet daraus die Kurven. Geholt wird
 * in lib/einheitBildAblauf.ts.
 */
import type { WorkoutVerlauf } from "@/db/schema";
import { glaetten } from "./svgChart";
import type { SportBucket } from "./trainingLoad";

export type Reihe = (number | null)[];

export type Verlauf = {
  /** Sekunden seit dem Start, aufsteigend — je Messpunkt. */
  sek: number[];
  puls: Reihe | null;
  /** Geschwindigkeit in Metern je Sekunde. */
  tempo: Reihe | null;
  watt: Reihe | null;
  hoehe: Reihe | null;
};

export type KurvenArt = "pace" | "tempo" | "puls" | "leistung" | "hoehe";
export type Kurve = { art: KurvenArt; werte: Reihe };

// ── Plausibilitaet ──────────────────────────────────────────────────────────
//
// Ein Messfehler soll eine Luecke werden, keine Spitze, die die Achse
// sprengt. Die Grenzen sind physiologisch und technisch grosszuegig: sie
// sollen Unsinn erkennen, nicht ueber Leistung urteilen.

function imBereich(v: unknown, min: number, max: number): number | null {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) && n >= min && n <= max ? n : null;
}
const puls = (v: unknown) => imBereich(v, 25, 250);
/** Bis 40 m/s (144 km/h) — darueber ist es kein Training mehr. */
const tempo = (v: unknown) => imBereich(v, 0, 40);
const watt = (v: unknown) => imBereich(v, 0, 2500);
const hoehe = (v: unknown) => imBereich(v, -450, 9000);

function istObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function hatWerte(r: Reihe | null): Reihe | null {
  return r && r.some((v) => v != null) ? r : null;
}

// ── Garmin ──────────────────────────────────────────────────────────────────

/**
 * Garmins Detail-Antwort (/activity-service/activity/{id}/details).
 *
 * `metricDescriptors` sagt, in welcher Spalte was steht; `activityDetailMetrics`
 * traegt je Messpunkt eine Zahlenliste. Dieselben Schluessel liest das
 * Live-Werkzeug (lib/liveGarminTool.ts activityStream) seit Wochen in
 * Produktion: directHeartRate, directSpeed (m/s), directElevation; dazu
 * directPower und die Zeit.
 *
 * DIE ZEIT: sumDuration ist die Stoppuhr (Pausen zaehlen nicht), wie die
 * Runden und die Dauer der Einheit — damit endet die Zeitachse bei derselben
 * Zahl, die oben als Zeit steht. Fehlt sie, der Zeitstempel (Millisekunden),
 * und fehlt auch der, gleichmaessig verteilt ueber `gesamtSek`.
 */
export function verlaufAusGarmin(payload: unknown, gesamtSek?: number | null): Verlauf | null {
  if (!istObj(payload)) return null;
  const beschreibung = payload.metricDescriptors;
  const punkte = payload.activityDetailMetrics;
  if (!Array.isArray(beschreibung) || !Array.isArray(punkte) || punkte.length < 2) return null;

  const spalte = (schluessel: string): number | null => {
    const liste = beschreibung.filter(istObj);
    const genau = liste.find((m) => m.key === schluessel);
    const idx = genau?.metricsIndex;
    return typeof idx === "number" ? idx : null;
  };
  const zeilen = punkte.map((p) => (istObj(p) && Array.isArray(p.metrics) ? (p.metrics as unknown[]) : null));
  const lies = (idx: number | null, pruefe: (v: unknown) => number | null): Reihe | null =>
    idx == null ? null : hatWerte(zeilen.map((z) => (z ? pruefe(z[idx]) : null)));

  const iDauer = spalte("sumDuration");
  const iStempel = spalte("directTimestamp");
  const roh = (idx: number | null) => zeilen.map((z) => (z && idx != null ? imBereich(z[idx], 0, Number.MAX_SAFE_INTEGER) : null));
  let sek: (number | null)[];
  if (iDauer != null && roh(iDauer).filter((v) => v != null).length >= 2) {
    sek = roh(iDauer);
  } else if (iStempel != null && roh(iStempel).filter((v) => v != null).length >= 2) {
    const stempel = roh(iStempel);
    const start = stempel.find((v) => v != null) as number;
    sek = stempel.map((v) => (v == null ? null : (v - start) / 1000));
  } else if (gesamtSek && gesamtSek > 0) {
    sek = zeilen.map((_, i) => (i * gesamtSek) / (zeilen.length - 1));
  } else {
    return null;
  }

  return sortiert({
    sek,
    puls: lies(spalte("directHeartRate"), puls),
    tempo: lies(spalte("directSpeed"), tempo),
    watt: lies(spalte("directPower"), watt),
    hoehe: lies(spalte("directElevation"), hoehe),
  });
}

// ── Strava ──────────────────────────────────────────────────────────────────

/**
 * Stravas Streams (/activities/{id}/streams, key_by_type=true). Beide Formen,
 * die die Schnittstelle kennt, werden gelesen: das Objekt je Typ und die
 * Liste mit `type` — welche kommt, haengt allein am Parameter.
 * velocity_smooth ist in m/s, altitude in Metern, time in Sekunden seit Start.
 */
export function verlaufAusStrava(antwort: unknown): Verlauf | null {
  const reihen: Record<string, unknown[]> = {};
  if (Array.isArray(antwort)) {
    for (const s of antwort) if (istObj(s) && typeof s.type === "string" && Array.isArray(s.data)) reihen[s.type] = s.data;
  } else if (istObj(antwort)) {
    for (const [k, s] of Object.entries(antwort)) if (istObj(s) && Array.isArray(s.data)) reihen[k] = s.data;
  }
  const zeit = reihen.time;
  if (!zeit || zeit.length < 2) return null;
  const lies = (name: string, pruefe: (v: unknown) => number | null): Reihe | null =>
    reihen[name] ? hatWerte(zeit.map((_, i) => pruefe(reihen[name][i]))) : null;
  return sortiert({
    sek: zeit.map((v) => imBereich(v, 0, Number.MAX_SAFE_INTEGER)),
    puls: lies("heartrate", puls),
    tempo: lies("velocity_smooth", tempo),
    watt: lies("watts", watt),
    hoehe: lies("altitude", hoehe),
  });
}

// ── Apple Health ────────────────────────────────────────────────────────────

/**
 * Der gespeicherte Verlauf der Sync-App. `distance` ist die Strecke JE
 * Zeitscheibe (lib/healthkit/workoutDetail.ts summiert sie zu Runden), die
 * Geschwindigkeit also Strecke durch Scheibenlaenge. Eine Hoehenreihe liefert
 * die Sync-App nicht.
 */
export function verlaufAusApple(v: WorkoutVerlauf | null | undefined): Verlauf | null {
  if (!v || !(v.schrittSek > 0) || !istObj(v.reihen)) return null;
  const n = Math.max(0, ...Object.values(v.reihen).map((r) => (Array.isArray(r) ? r.length : 0)));
  if (n < 2) return null;
  const r = (name: string) => (Array.isArray(v.reihen[name]) ? v.reihen[name] : null);
  const lies = (name: string, pruefe: (w: unknown) => number | null, umrechnen = (w: number) => w): Reihe | null => {
    const quelle = r(name);
    if (!quelle) return null;
    return hatWerte(
      Array.from({ length: n }, (_, i) => {
        const w = quelle[i];
        return w == null ? null : pruefe(umrechnen(w));
      }),
    );
  };
  return {
    sek: Array.from({ length: n }, (_, i) => i * v.schrittSek),
    puls: lies("heartRate", puls),
    tempo: lies("distance", tempo, (m) => m / v.schrittSek),
    watt: lies("power", watt),
    hoehe: null,
  };
}

/** Punkte ohne Zeit fallen weg, der Rest aufsteigend — beides ohne die Reihen zu verschieben. */
function sortiert(v: { sek: (number | null)[]; puls: Reihe | null; tempo: Reihe | null; watt: Reihe | null; hoehe: Reihe | null }): Verlauf | null {
  const idx = v.sek.map((s, i) => [s, i] as const).filter(([s]) => s != null) as [number, number][];
  idx.sort((a, b) => a[0] - b[0]);
  if (idx.length < 2) return null;
  const nimm = (r: Reihe | null) => (r ? hatWerte(idx.map(([, i]) => r[i] ?? null)) : null);
  return { sek: idx.map(([s]) => s), puls: nimm(v.puls), tempo: nimm(v.tempo), watt: nimm(v.watt), hoehe: nimm(v.hoehe) };
}

// ── Gegen die Zeile pruefen ─────────────────────────────────────────────────

/**
 * Passt die Geschwindigkeit zur Einheit? Gemessen am Schnitt aus Distanz und
 * Dauer der Zeile.
 *
 * WARUM: Garmins Einheit fuer directSpeed ist nirgends zugesagt — das
 * Live-Werkzeug liest sie als m/s, nachgeprueft gegen eine echte Antwort ist
 * das von hier aus nicht (der Produktions-Tresor ist bewusst nicht zu
 * oeffnen). Liegt die Reihe um den Faktor zehn daneben, wird sie umgerechnet;
 * passt sie gar nicht, faellt sie weg. Eine fehlende Kurve ist ehrlicher als
 * eine Pace von 0:32/km.
 */
export function stimmeTempoAb(v: Verlauf | null, sollMs: number | null): Verlauf | null {
  if (!v?.tempo || !sollMs || !(sollMs > 0)) return v;
  const bewegt = v.tempo.filter((w): w is number => w != null && w > STEHT_MS / 10);
  if (bewegt.length < MIN_SCHEIBEN) return v;
  const mittel = bewegt.reduce((s, w) => s + w, 0) / bewegt.length;
  const verhaeltnis = mittel / sollMs;
  const faktor = verhaeltnis > 5 && verhaeltnis < 20 ? 0.1 : verhaeltnis > 0.05 && verhaeltnis < 0.2 ? 10 : 1;
  const neu = faktor === 1 ? verhaeltnis : verhaeltnis * faktor;
  if (neu < 0.5 || neu > 2) return { ...v, tempo: null };
  return faktor === 1 ? v : { ...v, tempo: v.tempo.map((w) => (w == null ? null : w * faktor)) };
}

// ── Aufs Raster ─────────────────────────────────────────────────────────────

/**
 * Wie viele Werte eine Kurve hat. 180 auf 880 px Breite sind knapp 5 px je
 * Wert: fein genug fuer jedes Intervall ueber 30 Sekunden, grob genug, dass
 * das GPS-Zittern im Mittel der Scheibe verschwindet.
 */
export const RASTER = 180;

/** Unter dieser Geschwindigkeit steht der Athlet — eine Pace gibt es dann nicht. */
const STEHT_MS = 0.6;

/** Mindestens so viele Scheiben mit Wert, sonst ist es keine Kurve. */
const MIN_SCHEIBEN = 12;

function mittelJeScheibe(v: Verlauf, r: Reihe | null, dauer: number): Reihe | null {
  if (!r) return null;
  const summe = new Array<number>(RASTER).fill(0);
  const anzahl = new Array<number>(RASTER).fill(0);
  for (let i = 0; i < v.sek.length; i++) {
    const w = r[i];
    if (w == null) continue;
    const s = Math.min(RASTER - 1, Math.max(0, Math.floor((v.sek[i] / dauer) * RASTER)));
    summe[s] += w;
    anzahl[s]++;
  }
  return summe.map((s, i) => (anzahl[i] ? s / anzahl[i] : null));
}

function perzentil(werte: number[], p: number): number {
  const s = [...werte].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.round((p / 100) * (s.length - 1))))];
}

function genug(r: Reihe | null): r is Reihe {
  return r != null && r.filter((v) => v != null).length >= MIN_SCHEIBEN;
}

/**
 * Die Kurven fuer das Bild, in fester Reihenfolge: Pace (oder Tempo auf dem
 * Rad), Puls, Leistung, Hoehe — jede nur, wenn sie wirklich gemessen ist.
 *
 * PACE: aus der Geschwindigkeit, nicht umgekehrt gemittelt (das Mittel von
 * Paces ist nicht die Pace des Mittels). Stehen ist eine Luecke. Die
 * langsame Seite wird beim 1.8-fachen Median gekappt: eine Ampelpause mit
 * 25:00/km wuerde sonst die Achse so dehnen, dass der Lauf selbst zur
 * flachen Linie wird. Die schnelle Seite beim 1. Perzentil — dort sitzen
 * GPS-Spruenge, keine Sprints.
 *
 * Schwimmen bekommt keine Pace-Kurve: die Geschwindigkeit der Uhr im Becken
 * ist zu grob, um eine Linie daraus zu zeichnen.
 */
export function kurvenAusVerlauf(v: Verlauf | null, sport: SportBucket): { kurven: Kurve[]; dauerSek: number | null } {
  if (!v) return { kurven: [], dauerSek: null };
  const dauer = v.sek[v.sek.length - 1];
  if (!(dauer > 0)) return { kurven: [], dauerSek: null };
  const kurven: Kurve[] = [];

  const ms = mittelJeScheibe(v, v.tempo, dauer);
  if (genug(ms) && sport !== "swim") {
    if (sport === "ride") {
      const kmh = glaetten(ms.map((w) => (w == null ? null : w * 3.6)), 3);
      if (genug(kmh)) kurven.push({ art: "tempo", werte: kmh });
    } else {
      const geglaettet = glaetten(ms.map((w) => (w == null || w < STEHT_MS ? null : w)), 3);
      const pace = geglaettet.map((w) => (w == null || w < STEHT_MS ? null : 1000 / 60 / w));
      const z = pace.filter((w): w is number => w != null);
      if (z.length >= MIN_SCHEIBEN) {
        const langsam = Math.min(perzentil(z, 99), perzentil(z, 50) * 1.8);
        const schnell = perzentil(z, 1);
        kurven.push({ art: "pace", werte: pace.map((w) => (w == null ? null : Math.min(langsam, Math.max(schnell, w)))) });
      }
    }
  }

  const hf = mittelJeScheibe(v, v.puls, dauer);
  if (genug(hf)) kurven.push({ art: "puls", werte: hf });

  const w = mittelJeScheibe(v, v.watt, dauer);
  if (genug(w) && w.some((x) => x != null && x > 0)) kurven.push({ art: "leistung", werte: glaetten(w, 3) });

  const h = mittelJeScheibe(v, v.hoehe, dauer);
  if (genug(h)) {
    const z = h.filter((x): x is number => x != null);
    // Unter drei Metern Unterschied ist es eine flache Linie und Rauschen des
    // Hoehenmessers — kein Profil, das etwas erzaehlt.
    if (Math.max(...z) - Math.min(...z) >= 3) kurven.push({ art: "hoehe", werte: glaetten(h, 3) });
  }

  return { kurven, dauerSek: dauer };
}
