/**
 * Die letzten sieben Tage gegen die sieben davor — fuenf Zahlen, je mit dem
 * Vorwert daneben, dazu der Rhythmus der Woche Tag fuer Tag und die
 * Verteilung auf die Sportarten. Keine Bewertung ausser dort, wo eine
 * Richtung eindeutig gut ist (schnelleres Tempo bei gleichem Einsatz,
 * tieferer Puls): mehr oder weniger Training ist fuer sich genommen weder
 * das eine noch das andere.
 *
 * Rein, ohne Datenbank — die Aktivitaeten kommen bereits zusammengefuehrt
 * (mergeDuplicateActivities) aus app/page.tsx, sonst zaehlte Garmin + Strava
 * doppelt.
 */

import { sportFamilie, type SportFamilie } from "./sportFamilie";
import { ERKLAERUNG } from "./erklaerungen";
import type { ErklaerungText } from "@/components/Erklaerung";
import { dauerText } from "./zeitformat";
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
  /** Das "i" neben der Beschriftung — nur bei gemittelten Werten. */
  info?: ErklaerungText;
};

export type VergleichEinheit = {
  titel: string;
  familie: SportFamilie | null;
  minuten: number;
  km: number;
  avgHr: number | null;
};

export type VergleichTag = {
  date: string;
  minuten: number;
  einheiten: VergleichEinheit[];
};

export type SportAnteil = {
  familie: SportFamilie | null;
  label: string;
  minuten: number;
  einheiten: number;
};

export type Wochenvergleich = {
  von: string;
  bis: string;
  kennzahlen: WochenKennzahl[];
  /** Die sieben Tage des Fensters, chronologisch — heute zuletzt. */
  tage: VergleichTag[];
  /** Die sieben Tage davor, gleich ausgerichtet: tage[i] und vorherTage[i] sind eine Woche auseinander. */
  vorherTage: VergleichTag[];
  /** Minuten je Sportart, absteigend — fuer beide Wochen. */
  sportAnteile: SportAnteil[];
  sportAnteileVorher: SportAnteil[];
  /** Tage mit mindestens einer Einheit. */
  trainingstage: number;
  trainingstageVorher: number;
  laengste: (VergleichEinheit & { date: string }) | null;
};

export const FAMILIE_LABEL: Record<string, string> = {
  lauf: "Laufen",
  rad: "Rad",
  schwimmen: "Schwimmen",
  kraft: "Kraft",
  fussball: "Fussball",
  ski: "Ski",
  mx: "Motocross",
  sonst: "Anderes",
};

export function familieLabel(f: SportFamilie | null): string {
  return f ? (FAMILIE_LABEL[f] ?? f) : "Anderes";
}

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

function tageDesFensters(liste: VergleichAktivitaet[], von: string): VergleichTag[] {
  const tage: VergleichTag[] = [];
  for (let i = 0; i < 7; i++) {
    const date = shiftIsoDate(von, i);
    const einheiten = liste
      .filter((a) => a.date === date && a.durationMin > 0)
      .map((a) => ({
        titel: a.title?.trim() || a.type?.trim() || "Einheit",
        familie: sportFamilie(a.title, a.type),
        minuten: Math.round(a.durationMin),
        km: a.distanceKm,
        avgHr: a.avgHr ?? null,
      }));
    tage.push({ date, minuten: einheiten.reduce((s, e) => s + e.minuten, 0), einheiten });
  }
  return tage;
}

function anteile(tage: VergleichTag[]): SportAnteil[] {
  const map = new Map<string, SportAnteil>();
  for (const t of tage)
    for (const e of t.einheiten) {
      const key = e.familie ?? "sonst";
      const a = map.get(key) ?? { familie: e.familie, label: familieLabel(e.familie), minuten: 0, einheiten: 0 };
      a.minuten += e.minuten;
      a.einheiten += 1;
      map.set(key, a);
    }
  return [...map.values()].sort((a, b) => b.minuten - a.minuten);
}

export function baueWochenvergleich(aktivitaeten: VergleichAktivitaet[], heute: string): Wochenvergleich {
  const von = shiftIsoDate(heute, -6);
  const vorherVon = shiftIsoDate(heute, -13);
  const vorherBis = shiftIsoDate(heute, -7);
  const jetztListe = aktivitaeten.filter((a) => a.date >= von && a.date <= heute);
  const vorherListe = aktivitaeten.filter((a) => a.date >= vorherVon && a.date <= vorherBis);
  const jetzt = summiere(jetztListe);
  const vorher = summiere(vorherListe);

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
      // Std/Min statt Dezimalstunde — dieselbe Schreibweise wie ueberall sonst.
      wert: dauerText(jetzt.minuten),
      vorher: `war ${dauerText(vorher.minuten)}`,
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
      info: ERKLAERUNG.wochenTempoLaufen(),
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
      info: ERKLAERUNG.wochenPuls(),
      wert: puls != null ? String(puls) : null,
      einheit: "bpm",
      vorher: pulsVorher != null ? `war ${pulsVorher} bpm` : null,
      delta: puls != null && pulsVorher != null ? (puls === pulsVorher ? "±0" : `${puls > pulsVorher ? "+" : "−"}${Math.abs(puls - pulsVorher)} bpm`) : null,
      deltaTon: puls != null && pulsVorher != null && puls < pulsVorher ? "gut" : "neutral",
    },
  ];

  const tage = tageDesFensters(jetztListe, von);
  const vorherTage = tageDesFensters(vorherListe, vorherVon);
  let laengste: Wochenvergleich["laengste"] = null;
  for (const t of tage)
    for (const e of t.einheiten) if (!laengste || e.minuten > laengste.minuten) laengste = { ...e, date: t.date };

  return {
    von,
    bis: heute,
    kennzahlen,
    tage,
    vorherTage,
    sportAnteile: anteile(tage),
    sportAnteileVorher: anteile(vorherTage),
    trainingstage: tage.filter((t) => t.einheiten.length > 0).length,
    trainingstageVorher: vorherTage.filter((t) => t.einheiten.length > 0).length,
    laengste,
  };
}
