// Echtes Wetter über Open-Meteo (kostenlos, kein API-Key). Geocodiert den vom
// Nutzer angegebenen Wohnort automatisch (ebenfalls Open-Meteo, kostenlos).
//
// Antwortet der Dienst nicht oder findet er den Ort nicht, gibt es kein Wetter. Bis zum 24.12.2026 kamen
// dann 20 °C und «wechselhaft» zurück, für einen unbekannten Ort das Wetter von Zürich. In einer Probe
// mit dem echten Modell wurde daraus an Heiligabend «such dir die schattige Runde» und ein warmer Tag,
// der den Puls erklärt.

import { anbieterFetch } from "./anbieterFetch";

export type Weather = {
  tempC: number;
  maxTempC: number;
  description: string;
};

const WEATHER_CODES: Record<number, string> = {
  0: "klar",
  1: "überwiegend klar",
  2: "teils bewölkt",
  3: "bedeckt",
  45: "Nebel",
  51: "leichter Nieselregen",
  61: "leichter Regen",
  63: "Regen",
  65: "starker Regen",
  80: "Regenschauer",
  95: "Gewitter",
};

async function geocodeEinmal(city: string): Promise<{ lat: number; lon: number } | null> {
  try {
    const res = await anbieterFetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=de`,
      { next: { revalidate: 86_400 } },
    );
    if (!res.ok) return null;
    const data = await res.json();
    const hit = data.results?.[0];
    return hit ? { lat: hit.latitude, lon: hit.longitude } : null;
  } catch {
    return null;
  }
}

/**
 * Ortsname in Koordinaten — mit einem zweiten Versuch fuer umschriebene Umlaute.
 *
 * WARUM DER ZWEITE VERSUCH NOETIG IST: der System-Prompt des Coachs ist
 * durchgehend in ASCII-Umschreibung geschrieben ("Ueberlastung", "Ernaehrung").
 * Er schreibt Ortsnamen deshalb genauso — und Open-Meteo findet "Zuerich"
 * nicht, nur "Zürich". Im Test war das der Unterschied zwischen einer
 * Vorhersage und einer Fehlmeldung fuer die groesste Stadt des Landes.
 *
 * Der zweite Versuch laeuft NUR, wenn der erste nichts fand, und er kann
 * daneben liegen ("Neuenburg" wuerde zu "Nüenburg"). Das ist folgenlos: dann
 * findet auch er nichts, und es bleibt bei der ehrlichen Fehlmeldung.
 */
async function geocode(city: string): Promise<{ lat: number; lon: number } | null> {
  const treffer = await geocodeEinmal(city);
  if (treffer) return treffer;
  const mitUmlauten = city
    .replace(/ue/g, "ü")
    .replace(/oe/g, "ö")
    .replace(/ae/g, "ä")
    .replace(/Ue/g, "Ü")
    .replace(/Oe/g, "Ö")
    .replace(/Ae/g, "Ä");
  if (mitUmlauten === city) return null;
  return geocodeEinmal(mitUmlauten);
}

export async function getWeather(city: string = "Zürich"): Promise<Weather | null> {
  try {
    const coords = await geocode(city);
    if (!coords) return null;
    const res = await anbieterFetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat}&longitude=${coords.lon}&current=temperature_2m,weather_code&daily=temperature_2m_max&timezone=auto&forecast_days=1`,
      { next: { revalidate: 1800 } },
    );
    if (!res.ok) throw new Error(`open-meteo ${res.status}`);
    const data = await res.json();
    const tempC = Math.round(data.current.temperature_2m);
    const maxTempC = Math.round(data.daily.temperature_2m_max[0]);
    if (!Number.isFinite(tempC) || !Number.isFinite(maxTempC)) return null;
    return { tempC, maxTempC, description: WEATHER_CODES[data.current.weather_code] ?? "wechselhaft" };
  } catch {
    return null;
  }
}

/** Für den Kontext des Coachs. Ohne Wetter steht das da, sonst nimmt er an, was zur Jahreszeit passt. */
export function weatherToText(w: Weather | null): string {
  return w ? `aktuell ${w.tempC}°C, Tageshöchstwert ${w.maxTempC}°C, ${w.description}` : "gerade nicht abrufbar. Nenn also kein Wetter und keine Temperatur.";
}

export type Vorhersagetag = {
  datum: string;
  minC: number;
  maxC: number;
  beschreibung: string;
  regenMm: number;
  /** Wahrscheinlichkeit in Prozent, dass es überhaupt regnet. */
  regenProzent: number;
  windKmh: number;
};

export type Vorhersage = {
  ort: string;
  gefunden: boolean;
  tage: Vorhersagetag[];
};

/** Open-Meteo liefert höchstens 16 Tage; darüber hinaus ist nichts zu holen. */
const MAX_TAGE = 16;

/**
 * Mehrtägige Vorhersage für einen BELIEBIGEN Ort.
 *
 * ── WARUM NICHT ÜBER DIE WEBSUCHE ─────────────────────────────────────────
 * Weil sie es nachweislich nicht kann. Live geprüft am 01.09.2026 mit
 * "Wetter Davos morgen": die Websuche lieferte eine Vorhersage für den
 * 11.05.2026 (fast vier Monate alt, aus dem Suchindex) und daneben eine
 * zweite Quelle mit 22 °C, während die erste 4-8 °C nannte. Suchmaschinen
 * indexieren Wetterseiten, nicht deren Inhalt von heute.
 *
 * Open-Meteo dagegen ist kostenlos, braucht keinen Schlüssel, geocodiert den
 * Ortsnamen selbst und liefert echte Modelldaten. Der Unterschied ist nicht
 * Bequemlichkeit, sondern richtig gegen falsch.
 *
 * ── WOFÜR DER COACH DAS BRAUCHT ───────────────────────────────────────────
 * Ein Wettkampf oder Trainingslager findet woanders statt als zu Hause. Hitze
 * (Abschnitt 16.3), Regen und Wind ändern Pacing, Fueling und Ausrüstung —
 * und der Athlet soll dafür nicht seinen Wohnort im Profil umstellen müssen.
 */
export async function getForecast(ort: string, tage = 3): Promise<Vorhersage> {
  const anzahl = Math.min(Math.max(Math.round(tage), 1), MAX_TAGE);
  const coords = await geocode(ort);
  if (!coords) return { ort, gefunden: false, tage: [] };
  try {
    const res = await anbieterFetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat}&longitude=${coords.lon}` +
        "&daily=temperature_2m_min,temperature_2m_max,weather_code,precipitation_sum,precipitation_probability_max,wind_speed_10m_max" +
        `&timezone=auto&forecast_days=${anzahl}`,
      // Eine Vorhersage ändert sich nicht minütlich; eine halbe Stunde ist
      // dieselbe Frist wie beim Tageswetter oben.
      { next: { revalidate: 1800 } },
    );
    if (!res.ok) throw new Error(`open-meteo ${res.status}`);
    const d = await res.json();
    const daten = d?.daily;
    if (!Array.isArray(daten?.time)) return { ort, gefunden: false, tage: [] };
    return {
      ort,
      gefunden: true,
      tage: daten.time.map((datum: string, i: number) => ({
        datum,
        minC: Math.round(daten.temperature_2m_min?.[i] ?? 0),
        maxC: Math.round(daten.temperature_2m_max?.[i] ?? 0),
        beschreibung: WEATHER_CODES[daten.weather_code?.[i]] ?? "wechselhaft",
        regenMm: Math.round((daten.precipitation_sum?.[i] ?? 0) * 10) / 10,
        regenProzent: Math.round(daten.precipitation_probability_max?.[i] ?? 0),
        windKmh: Math.round(daten.wind_speed_10m_max?.[i] ?? 0),
      })),
    };
  } catch {
    // Kein Ersatzwert, wie bei getWeather: eine erfundene Vorhersage wäre
    // schlimmer als ein ehrliches "ging nicht".
    return { ort, gefunden: false, tage: [] };
  }
}
