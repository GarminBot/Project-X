// Echtes Wetter über Open-Meteo (kostenlos, kein API-Key). Geocodiert den vom
// Nutzer angegebenen Wohnort automatisch (ebenfalls Open-Meteo, kostenlos).
// Fällt bei Fehlern auf einen Mock-Wert zurück, damit die App auch ohne
// Internetzugriff nicht abstürzt.

import { anbieterFetch } from "./anbieterFetch";

export type Weather = {
  tempC: number;
  maxTempC: number;
  description: string;
  isMock: boolean;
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

const ZURICH = { lat: 47.37, lon: 8.54 };

async function geocode(city: string): Promise<{ lat: number; lon: number } | null> {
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

export async function getWeather(city: string = "Zürich"): Promise<Weather> {
  try {
    const coords = (await geocode(city)) ?? ZURICH;
    const res = await anbieterFetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat}&longitude=${coords.lon}&current=temperature_2m,weather_code&daily=temperature_2m_max&timezone=auto&forecast_days=1`,
      { next: { revalidate: 1800 } },
    );
    if (!res.ok) throw new Error(`open-meteo ${res.status}`);
    const data = await res.json();
    return {
      tempC: Math.round(data.current.temperature_2m),
      maxTempC: Math.round(data.daily.temperature_2m_max[0]),
      description: WEATHER_CODES[data.current.weather_code] ?? "wechselhaft",
      isMock: false,
    };
  } catch {
    return { tempC: 20, maxTempC: 24, description: "wechselhaft", isMock: true };
  }
}

export function weatherToText(w: Weather): string {
  return `aktuell ${w.tempC}°C, Tageshöchstwert ${w.maxTempC}°C, ${w.description}`;
}
