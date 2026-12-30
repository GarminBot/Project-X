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

import type { SportFamilie } from "./sportFamilie";
import { ERKLAERUNG } from "./erklaerungen";
import type { ErklaerungText } from "@/components/Erklaerung";
import { dauerText } from "./zeitformat";
import { shiftIsoDate } from "./time";
import { ohneUmfang, zaehltZumUmfang } from "./pistentag";
import { DISZIPLIN_NAME, disziplinDerEinheit, disziplinReihenfolge, type Disziplin } from "./sportreihe";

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
  /** Was unter "—" steht, wenn es weder Wert noch Vorwert gibt ("kein Lauf", "keine Fahrt"). */
  leer?: string;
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
  /** Die Folge der Sportarten des Athleten (lib/sportreihe.ts) — die Anzeige faerbt danach: die eigene voll. */
  reihenfolge: readonly Disziplin[];
};

// Dieselben Namen wie ueberall (lib/sportreihe.ts) — Kraft heisst Athletik.
export const FAMILIE_LABEL: Record<string, string> = { ...DISZIPLIN_NAME, sonst: "Anderes" };

export function familieLabel(f: SportFamilie | null, namen: Record<string, string> = FAMILIE_LABEL): string {
  return f ? (namen[f] ?? FAMILIE_LABEL[f] ?? f) : "Anderes";
}

/** Die Tempo-Kachel: Laufen als Pace, Rad und Langlauf als Geschwindigkeit. */
type TempoArt = "lauf" | "rad" | "ski";

function paceText(minProKm: number): string {
  const m = Math.floor(minProKm);
  const s = Math.round((minProKm - m) * 60);
  return s === 60 ? `${m + 1}:00` : `${m}:${String(s).padStart(2, "0")}`;
}

type Summe = { einheiten: number; minuten: number; tempoMin: number; tempoKm: number; pulsGewichtet: number; pulsMinuten: number };

function summiere(liste: VergleichAktivitaet[], tempoArt: TempoArt = "lauf"): Summe {
  const s: Summe = { einheiten: 0, minuten: 0, tempoMin: 0, tempoKm: 0, pulsGewichtet: 0, pulsMinuten: 0 };
  for (const a of liste) {
    if (a.durationMin <= 0) continue;
    s.einheiten += 1;
    s.minuten += a.durationMin;
    if (disziplinDerEinheit({ type: a.type ?? "", title: a.title }) === tempoArt && a.distanceKm > 0) {
      s.tempoMin += a.durationMin;
      s.tempoKm += a.distanceKm;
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
        // Dieselbe Zuordnung wie /analytics (lib/sportreihe.ts) — vorher ueber den
        // Titel zuerst, und dieselbe Woche stand auf beiden Seiten anders.
        familie: disziplinDerEinheit({ type: a.type ?? "", title: a.title }),
        minuten: Math.round(a.durationMin),
        km: a.distanceKm,
        avgHr: a.avgHr ?? null,
      }));
    tage.push({ date, minuten: einheiten.reduce((s, e) => s + e.minuten, 0), einheiten });
  }
  return tage;
}

function anteile(tage: VergleichTag[], namen: Record<string, string>): SportAnteil[] {
  const map = new Map<string, SportAnteil>();
  for (const t of tage)
    for (const e of t.einheiten) {
      const key = e.familie ?? "sonst";
      const a = map.get(key) ?? { familie: e.familie, label: familieLabel(e.familie, namen), minuten: 0, einheiten: 0 };
      a.minuten += e.minuten;
      a.einheiten += 1;
      map.set(key, a);
    }
  return [...map.values()].sort((a, b) => b.minuten - a.minuten);
}

/**
 * `opts.reihenfolge` und `opts.namen` aus lib/sportreihe.ts: die Tempo-Kachel
 * gilt der ersten Ausdauer-Sportart des Athleten (25.10.2026) — vorher fest
 * "Ø Tempo Laufen", auch fuer einen Radfahrer, der dann "—, kein Lauf" sah.
 */
export function baueWochenvergleich(
  aktivitaeten: VergleichAktivitaet[],
  heute: string,
  opts: { reihenfolge?: readonly Disziplin[]; namen?: Record<Disziplin, string> } = {},
): Wochenvergleich {
  const reihenfolge = opts.reihenfolge ?? disziplinReihenfolge(null);
  const namen: Record<string, string> = { ...FAMILIE_LABEL, ...(opts.namen ?? {}) };
  const tempoArt: TempoArt = reihenfolge.find((d): d is TempoArt => d === "lauf" || d === "rad" || d === "ski") ?? "lauf";
  const von = shiftIsoDate(heute, -6);
  const vorherVon = shiftIsoDate(heute, -13);
  const vorherBis = shiftIsoDate(heute, -7);
  const jetztListe = aktivitaeten.filter((a) => a.date >= von && a.date <= heute);
  const vorherListe = aktivitaeten.filter((a) => a.date >= vorherVon && a.date <= vorherBis);
  // Die Zahlen ohne Tage auf der Piste (R-156) und ohne Golf (R-161); die Tagesbalken und Anteile darunter zeigen sie.
  const jetzt = summiere(jetztListe.filter(zaehltZumUmfang), tempoArt);
  const vorher = summiere(vorherListe.filter(zaehltZumUmfang), tempoArt);
  const ohne = ohneUmfang([...jetztListe, ...vorherListe]);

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
      info: ohne.length > 0 ? ERKLAERUNG.volumenOhne({ ohne }) : undefined,
      // Std/Min statt Dezimalstunde — dieselbe Schreibweise wie ueberall sonst.
      wert: dauerText(jetzt.minuten),
      vorher: `war ${dauerText(vorher.minuten)}`,
      delta: prozent(jetzt.minuten, vorher.minuten),
      deltaTon: "neutral",
    },
    {
      // Nur die Sportart der Tempo-Kachel: Lauf- und Radkilometer zusammen sagen nichts
      // (R-153, lib/sportreihe.ts). Ueber alles steht die Zeit eine Kachel weiter vorn.
      label: `Distanz ${namen[tempoArt]}`,
      wert: jetzt.tempoKm.toFixed(1),
      einheit: "km",
      vorher: `war ${vorher.tempoKm.toFixed(1)} km`,
      delta: prozent(jetzt.tempoKm, vorher.tempoKm),
      deltaTon: "neutral",
    },
    tempoKennzahl(tempoArt, namen[tempoArt], jetzt, vorher),
    {
      label: "Ø Puls",
      info: ERKLAERUNG.wochenPuls(),
      wert: puls != null ? String(puls) : null,
      einheit: "bpm",
      vorher: pulsVorher != null ? `war ${pulsVorher} bpm` : null,
      delta: puls != null && pulsVorher != null ? (puls === pulsVorher ? "±0" : `${puls > pulsVorher ? "+" : "−"}${Math.abs(puls - pulsVorher)} bpm`) : null,
      deltaTon: puls != null && pulsVorher != null && puls < pulsVorher ? "gut" : "neutral",
      leer: "kein Puls",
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
    sportAnteile: anteile(tage, namen),
    sportAnteileVorher: anteile(vorherTage, namen),
    trainingstage: tage.filter((t) => t.einheiten.length > 0).length,
    trainingstageVorher: vorherTage.filter((t) => t.einheiten.length > 0).length,
    laengste,
    reihenfolge,
  };
}

/**
 * Die Tempo-Kachel der Hauptsportart. Laufen als Pace (distanzgewichtet, wie
 * bisher), Rad und Langlauf als Geschwindigkeit — dieselbe Rechnung, nur in
 * km/h, denn eine Fahrt in min/km liest niemand.
 */
function tempoKennzahl(art: TempoArt, name: string, jetzt: Summe, vorher: Summe): WochenKennzahl {
  const info = ERKLAERUNG.wochenTempo({ art, name });
  if (art === "lauf") {
    const pace = jetzt.tempoKm > 0 ? jetzt.tempoMin / jetzt.tempoKm : null;
    const paceVorher = vorher.tempoKm > 0 ? vorher.tempoMin / vorher.tempoKm : null;
    return {
      label: "Ø Tempo Laufen",
      info,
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
      leer: "kein Lauf",
    };
  }
  const kmh = jetzt.tempoMin > 0 && jetzt.tempoKm > 0 ? jetzt.tempoKm / (jetzt.tempoMin / 60) : null;
  const kmhVorher = vorher.tempoMin > 0 && vorher.tempoKm > 0 ? vorher.tempoKm / (vorher.tempoMin / 60) : null;
  const zehntel = (v: number) => (Math.round(v * 10) / 10).toFixed(1);
  return {
    label: `Ø Geschwindigkeit ${name}`,
    info,
    wert: kmh != null ? zehntel(kmh) : null,
    einheit: "km/h",
    vorher: kmhVorher != null ? `war ${zehntel(kmhVorher)} km/h` : null,
    delta:
      kmh != null && kmhVorher != null
        ? (() => {
            const d = Math.round((kmh - kmhVorher) * 10) / 10;
            return d === 0 ? "±0 km/h" : `${d > 0 ? "+" : "−"}${Math.abs(d).toFixed(1)} km/h`;
          })()
        : null,
    // Gruen erst ab 0.2 km/h schneller — dieselbe Zurueckhaltung wie beim Lauf.
    deltaTon: kmh != null && kmhVorher != null && kmh > kmhVorher + 0.2 ? "gut" : "neutral",
    leer: art === "rad" ? "keine Fahrt" : "keine Einheit",
  };
}
