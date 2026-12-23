// Was heute schon aufgezeichnet ist, je Sportart — fuer die Sperren (lib/beschwerden.ts,
// lib/krankheitSperre.ts): eine heutige Planzeile bleibt nur stehen, wenn SIE die gemachte Einheit
// ist. Bis zum 23.12.2026 fragte die Krankheits-Sperre nur, ob heute irgendetwas aufgezeichnet war:
// nach einem Spaziergang am Morgen blieb das VO2max am Abend trotz gemeldetem Fieber im Plan.
//
// Rein, ohne Datenbank.

import { sportFamilie, type SportFamilie } from "./sportFamilie";
import { classifySport } from "./trainingLoad";

type Einheit = { date: string; type: string; title?: string | null; durationMin?: number | null; startedAt?: string | null };

const FAMILIE_AUS_KLASSE: Partial<Record<string, SportFamilie>> = { run: "lauf", ride: "rad", swim: "schwimmen" };

/**
 * Je Sportart, wie viele Einheiten heute aufgezeichnet sind. Garmin und Strava liefern dieselbe
 * Einheit oft zweimal; doppelt gezaehlt bliebe bei einem Doppeltag auch die zweite Zeile stehen.
 * Deshalb je Sportart und Startminute nur einmal.
 */
export function heuteGemachtAus(einheiten: readonly Einheit[], heute: string): Map<SportFamilie, number> {
  const gesehen = new Set<string>();
  const out = new Map<SportFamilie, number>();
  for (const a of einheiten) {
    if (a.date !== heute) continue;
    // Zuerst die Klasse, die jede Lastrechnung nimmt; der Titel nur, wo sie nichts sagt.
    const f = FAMILIE_AUS_KLASSE[classifySport(a.type)] ?? sportFamilie(a.type, a.title ?? undefined);
    if (!f || f === "sonst") continue;
    const start = a.startedAt?.slice(0, 16) ?? "";
    const schluessel = start ? `${f}|${start}` : `${f}|${Math.round((a.durationMin ?? 0) / 10)}`;
    if (gesehen.has(schluessel)) continue;
    gesehen.add(schluessel);
    out.set(f, (out.get(f) ?? 0) + 1);
  }
  return out;
}
