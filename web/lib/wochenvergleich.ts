/**
 * Die letzten sieben Tage gegen die sieben davor — fuenf Zahlen, je mit dem
 * Vorwert daneben. Keine Bewertung ausser dort, wo eine Richtung eindeutig
 * gut ist (schnelleres Tempo bei gleichem Einsatz, tieferer Puls): mehr oder
 * weniger Training ist fuer sich genommen weder das eine noch das andere.
 *
 * Rein, ohne Datenbank — die Aktivitaeten kommen bereits zusammengefuehrt
 * (mergeDuplicateActivities) aus app/page.tsx, sonst zaehlte Garmin + Strava
 * doppelt.
 */

import { sportFamilie } from "./sportFamilie";
import { shiftIsoDate } from "./time";

export type VergleichAktivitaet = {
  date: string;
  durationMin: number;
  distanceKm: number;
  avgHr?: number | null;
  type?: string | null;
  title?: string | null;
};

export type WochenKennzahl = {
  label: string;
  wert: string | null;
  einheit?: string;
  /** "war 6" / "war 5:53/km" — der Vorwert im Klartext. */
  vorher: string | null;
  /** "+38 %" / "−8 s/km" */
  delta: string | null;
  deltaTon: "gut" | "neutral";
};

export type Wochenvergleich = {
  von: string;
  bis: string;
  kennzahlen: WochenKennzahl[];
};

function paceText(minProKm: number): string {
  const m = Math.floor(minProKm);
  const s = Math.round((minProKm - m) * 60);
  return s === 60 ? `${m + 1}:00` : `${m}:${String(s).padStart(2, "0")}`;
}

type Summe = { einheiten: number; minuten: number; km: number; laufMin: number; laufKm: number; pulsGewichtet: number; pulsMinuten: number };

function summiere(liste: VergleichAktivitaet[]): Summe {
  const s: Summe = { einheiten: 0, minuten: 0, km: 0, laufMin: 0, laufKm: 0, pulsGewichtet: 0, pulsMinuten: 0 };
  for (const a of liste) {
    if (a.durationMin <= 0) continue;
    s.einheiten += 1;
    s.minuten += a.durationMin;
    s.km += a.distanceKm;
    if (sportFamilie(a.title, a.type) === "lauf" && a.distanceKm > 0) {
      s.laufMin += a.durationMin;
      s.laufKm += a.distanceKm;
    }
    if (a.avgHr) {
      s.pulsGewichtet += a.avgHr * a.durationMin;
      s.pulsMinuten += a.durationMin;
    }
  }
  return s;
}

function prozent(neu: number, alt: number): string | null {
  if (alt <= 0) return null;
  const p = Math.round(((neu - alt) / alt) * 100);
  if (p === 0) return "±0 %";
  return `${p > 0 ? "+" : "−"}${Math.abs(p)} %`;
}

export function baueWochenvergleich(aktivitaeten: VergleichAktivitaet[], heute: string): Wochenvergleich {
  const von = shiftIsoDate(heute, -6);
  const vorherVon = shiftIsoDate(heute, -13);
  const vorherBis = shiftIsoDate(heute, -7);
  const jetzt = summiere(aktivitaeten.filter((a) => a.date >= von && a.date <= heute));
  const vorher = summiere(aktivitaeten.filter((a) => a.date >= vorherVon && a.date <= vorherBis));

  const pace = jetzt.laufKm > 0 ? jetzt.laufMin / jetzt.laufKm : null;
  const paceVorher = vorher.laufKm > 0 ? vorher.laufMin / vorher.laufKm : null;
  const puls = jetzt.pulsMinuten > 0 ? Math.round(jetzt.pulsGewichtet / jetzt.pulsMinuten) : null;
  const pulsVorher = vorher.pulsMinuten > 0 ? Math.round(vorher.pulsGewichtet / vorher.pulsMinuten) : null;

  const kennzahlen: WochenKennzahl[] = [
    {
      label: "Einheiten",
      wert: String(jetzt.einheiten),
      vorher: `war ${vorher.einheiten}`,
      delta: prozent(jetzt.einheiten, vorher.einheiten),
      deltaTon: "neutral",
    },
    {
      label: "Volumen",
      wert: (jetzt.minuten / 60).toFixed(1),
      einheit: "h",
      vorher: `war ${(vorher.minuten / 60).toFixed(1)} h`,
      delta: prozent(jetzt.minuten, vorher.minuten),
      deltaTon: "neutral",
    },
    {
      label: "Distanz",
      wert: jetzt.km.toFixed(1),
      einheit: "km",
      vorher: `war ${vorher.km.toFixed(1)} km`,
      delta: prozent(jetzt.km, vorher.km),
      deltaTon: "neutral",
    },
    {
      label: "Ø Tempo Laufen",
      wert: pace != null ? paceText(pace) : null,
      einheit: "/km",
      vorher: paceVorher != null ? `war ${paceText(paceVorher)}/km` : null,
      delta:
        pace != null && paceVorher != null
          ? (() => {
              const s = Math.round((pace - paceVorher) * 60);
              return s === 0 ? "±0 s/km" : `${s < 0 ? "−" : "+"}${Math.abs(s)} s/km`;
            })()
          : null,
      // Schneller bei gleicher Aussage ist gut — aber nur, wenn es wirklich
      // schneller ist; langsamer ist keine Bewertung (kann ein bewusst
      // lockerer Block sein).
      deltaTon: pace != null && paceVorher != null && pace < paceVorher - 1 / 60 ? "gut" : "neutral",
    },
    {
      label: "Ø Puls",
      wert: puls != null ? String(puls) : null,
      einheit: "bpm",
      vorher: pulsVorher != null ? `war ${pulsVorher} bpm` : null,
      delta: puls != null && pulsVorher != null ? (puls === pulsVorher ? "±0" : `${puls > pulsVorher ? "+" : "−"}${Math.abs(puls - pulsVorher)} bpm`) : null,
      deltaTon: puls != null && pulsVorher != null && puls < pulsVorher ? "gut" : "neutral",
    },
  ];

  return { von, bis: heute, kennzahlen };
}
