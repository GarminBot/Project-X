// Echtes Wetter über Open-Meteo (kostenlos, kein API-Key). Fällt bei Fehlern
// auf einen Mock-Wert zurück, damit der Prototyp offline funktioniert.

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

// Zürich
const LAT = 47.37;
const LON = 8.54;

export async function getWeather(): Promise<Weather> {
  try {
    const res = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}&current=temperature_2m,weather_code&daily=temperature_2m_max&timezone=Europe%2FZurich&forecast_days=1`,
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
    return { tempC: 24, maxTempC: 29, description: "sonnig", isMock: true };
  }
}

export function weatherToText(w: Weather): string {
  return `aktuell ${w.tempC}°C, Tageshöchstwert ${w.maxTempC}°C, ${w.description}`;
}
