// Wetter fuer einen BELIEBIGEN Ort — ohne dass der Athlet sein Profil aendert.
//
// ── WARUM ES DAS BRAUCHT ───────────────────────────────────────────────────
// lib/weather.ts konnte schon immer jeden Ort geocodieren, wurde aber
// ausschliesslich mit `profile.city` aufgerufen (sieben Stellen, alle gleich)
// — und es gab kein Werkzeug dafuer. Die Faehigkeit war da und unerreichbar.
//
// Der reale Anlass: ein Wettkampf oder Trainingslager findet woanders statt
// als zu Hause. Hitze (Abschnitt 16.3), Regen und Wind aendern Pacing,
// Fueling und Ausruestung. Dafuer soll niemand seinen Wohnort umstellen.
//
// ── WARUM NICHT UEBER DIE WEBSUCHE ─────────────────────────────────────────
// Weil sie es nachweislich nicht kann. Live geprueft am 01.09.2026 ueber den
// echten Recherche-Weg mit "Wetter Davos morgen": zurueck kam eine
// Vorhersage fuer den 11.05.2026 — fast vier Monate alt, aus dem Suchindex —
// und daneben eine zweite Quelle mit 22 °C, waehrend die erste 4-8 °C nannte.
// Das ist kein Ausreisser: Suchmaschinen indexieren Wetterseiten, nicht deren
// Inhalt von heute.
//
// Deshalb ein eigener Weg statt eines Sonderfalls in lib/recherche.ts: die
// Recherche ist fuer WISSEN gebaut (Quelle, Belastbarkeit, Fundstellen), das
// hier ist ein Messwert-Abruf. Beides zu vermischen haette dem Ergebnis eine
// Beleglage angeklebt, die es nicht hat.
import type Anthropic from "@anthropic-ai/sdk";
import { getForecast } from "./weather";

/** Vorgabe, wenn der Coach keine Zahl mitgibt. */
const VORGABE_TAGE = 3;

export const WEATHER_TOOL: Anthropic.Tool = {
  name: "get_weather",
  description:
    "Wettervorhersage fuer einen beliebigen Ort (echte Modelldaten, bis 16 Tage). Nimm das bei jeder Frage nach Wetter, Hitze, Regen oder Wind — auch fuer einen Wettkampf- oder Ferienort, den der Athlet NICHT im Profil hat. Fuer seinen Wohnort steht das heutige Wetter schon in deinem Kontext; hier geht es um andere Orte oder um mehrere Tage. NICHT ueber consult_framework recherchieren: eine Websuche liefert dafuer veraltete Werte.",
  input_schema: {
    type: "object",
    properties: {
      ort: {
        type: "string",
        description: "Ortsname, z.B. 'Davos' oder 'Davos, Schweiz'. Bei mehrdeutigen Namen das Land dazu.",
      },
      tage: {
        type: "integer",
        description: `Wie viele Tage ab heute. Vorgabe ${VORGABE_TAGE}, hoechstens 16. Ueber 7 Tage wird eine Vorhersage unzuverlaessig — sag das dazu.`,
      },
    },
    required: ["ort"],
  },
};

export type WeatherToolInput = { ort?: string; tage?: number };

export async function executeWeatherTool(_userId: string, input: WeatherToolInput): Promise<string> {
  const ort = input.ort?.trim();
  if (!ort) return "Kein Ort angegeben. Nenne den Ort, z.B. 'Davos'.";

  const v = await getForecast(ort, input.tage ?? VORGABE_TAGE);
  if (!v.gefunden || v.tage.length === 0) {
    // Ehrlich statt geraten: ein erfundenes Wetter fuer einen Wettkampfort
    // waere schlimmer als die Auskunft, dass es nicht ging.
    return `Fuer "${ort}" liess sich keine Vorhersage holen — entweder ist der Ortsname unbekannt oder der Wetterdienst antwortet gerade nicht. Frag nach der Schreibweise oder nenne das Land dazu.`;
  }

  const zeilen = v.tage.map((t) => {
    const teile = [`${t.minC} bis ${t.maxC} °C`, t.beschreibung];
    // Regen nur nennen, wenn er eine Rolle spielt — sonst ist jede Zeile
    // voller Nullen und die Information geht darin unter.
    if (t.regenProzent >= 20 || t.regenMm >= 1) teile.push(`Regen ${t.regenProzent} % / ${t.regenMm} mm`);
    if (t.windKmh >= 20) teile.push(`Wind bis ${t.windKmh} km/h`);
    return `- ${t.datum}: ${teile.join(", ")}`;
  });

  const hinweis =
    v.tage.length > 7
      ? "\n\nAb Tag 8 wird eine Vorhersage unzuverlaessig — gib sie nur als groben Trend weiter."
      : "";

  return `Wettervorhersage fuer ${v.ort} (Modelldaten, keine Websuche):\n${zeilen.join("\n")}${hinweis}`;
}
