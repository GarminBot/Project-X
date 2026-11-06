/**
 * Leistung auf dem Rad: FTP und Watt je Kilo, der Verlauf der normalisierten
 * Leistung je Fahrt gegen die FTP und die Coggan-Baender, Intensitaet und
 * Last der letzten Woche — und wo die Radminuten in den Leistungszonen
 * landen, sobald die Uhr Watt-Zonen liefert. Ehrlich ohne Bestwertkurve:
 * die braeuchte die Watt-Zeitreihe jeder Fahrt, die wir bewusst nicht
 * abrufen.
 *
 * Vorher: drei Zellen ueber die Breite verteilt und eine Liste der
 * staerksten Fahrten — "nicht wirklich aufschlussreich", und die FTP-Linie
 * lag ausserhalb der Achse. Jetzt bekommt das Bild die volle Breite, die
 * Achse reicht sicher ueber die FTP hinaus, und die Baender zeigen, in
 * welcher Zone eine Fahrt lag.
 */

import { formatWert, glaetten } from "@/lib/svgChart";
import { Kennzahlen, Legende, type Kennzahl } from "./Rahmen";
import { ERKLAERUNG } from "@/lib/erklaerungen";
import Zeitreihe from "./Zeitreihe";

export type LeistungsEinheit = {
  date: string;
  title: string;
  /** Normalisierte Leistung (sonst Ø-Watt) der ganzen Fahrt. */
  watts: number;
  /** false: von Strava geschaetzt, zaehlt nicht. */
  gemessen: boolean;
  durationMin: number;
  distanceKm: number | null;
  avgHr: number | null;
};

/** Coggan-Leistungszonen als Anteil der FTP (Obergrenzen) — dieselben wie in ZonenHeute. */
const PCT_FTP = [0.55, 0.75, 0.9, 1.05, 1.2, 1.5];
const ZONEN_NAMEN = ["Erholung", "Grundlage", "Tempo", "Schwelle", "VO2max", "Anaerob", "Neuromuskulär"];
// Eine steigende Rot-Skala: je haerter, desto voller. Vorher Gruen (Z2/Z3),
// Gelb, Rosa — mit Signalrot als Akzent waeren Z3 und Z5 dasselbe Rot.
const ZONEN_FARBE = ["bg-tick", "bg-brand/25", "bg-brand/45", "bg-brand/65", "bg-brand/85", "bg-brand-fill", "bg-ink"];

function dauer(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
}

function tageZurueck(iso: string, tage: number): string {
  const t = new Date(`${iso}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() - tage);
  return t.toISOString().slice(0, 10);
}

export default function Leistungsprofil({
  ftpWatts,
  vonGarmin,
  gewichtKg,
  heute,
  wattZonen,
  wattZonenFahrten,
  einheiten,
}: {
  ftpWatts: number | null;
  vonGarmin: boolean;
  gewichtKg: number | null;
  heute: string;
  /** Minuten je Coggan-Zone 1-7 aus den Watt-Zonen der Uhr, ueber den Zeitraum. */
  wattZonen: number[];
  wattZonenFahrten: number;
  einheiten: LeistungsEinheit[];
}) {
  const gemessen = einheiten.filter((e) => e.gemessen).slice().sort((a, b) => a.date.localeCompare(b.date));
  const geschaetzt = einheiten.length - gemessen.length;

  if (ftpWatts == null && gemessen.length === 0) {
    return (
      <p className="rounded-[10px] border border-dashed border-hairline px-3 py-4 text-[13px] text-muted">
        Noch keine Leistungsdaten. Sobald eine Radfahrt mit Leistungsmesser synchronisiert ist oder Garmin eine FTP kennt, steht sie hier.
        {geschaetzt > 0 ? ` ${geschaetzt} Fahrten haben nur von Strava geschätzte Watt — die zählen bewusst nicht.` : ""}
      </p>
    );
  }

  // Intensitaet (IF = NP/FTP) und Last (TSS = h × IF² × 100) — die
  // Standardgroessen der Leistungsanalyse, aus dem, was der Sync ohnehin hat.
  const intensitaet = (e: LeistungsEinheit) => (ftpWatts ? e.watts / ftpWatts : null);
  const last = (e: LeistungsEinheit) => {
    const i = intensitaet(e);
    return i != null ? Math.round((e.durationMin / 60) * i * i * 100) : null;
  };
  const schnitt = gemessen.length ? Math.round(gemessen.reduce((s, e) => s + e.watts, 0) / gemessen.length) : null;
  const beste = gemessen.reduce<LeistungsEinheit | null>((b, e) => (b == null || e.watts > b.watts ? e : b), null);
  const ifWerte = gemessen.map(intensitaet).filter((v): v is number => v != null);
  const ifSchnitt = ifWerte.length ? ifWerte.reduce((s, v) => s + v, 0) / ifWerte.length : null;
  const seit7 = tageZurueck(heute, 6);
  const last7 = gemessen.filter((e) => e.date >= seit7).reduce((s, e) => s + (last(e) ?? 0), 0);
  const fahrten7 = gemessen.filter((e) => e.date >= seit7).length;
  const wKg = ftpWatts != null && gewichtKg != null && gewichtKg > 25 ? ftpWatts / gewichtKg : null;

  const zellen: Kennzahl[] = [
    { label: "FTP", wert: ftpWatts != null ? String(ftpWatts) : null, einheit: "W", leerGrund: "keine FTP", notiz: ftpWatts != null ? (vonGarmin ? "von Garmin" : "selbst eingetragen") : null },
    { label: "Watt je Kilo", info: ERKLAERUNG.wattProKg(), wert: wKg != null ? wKg.toFixed(2) : null, einheit: "W/kg", leerGrund: gewichtKg == null ? "kein Gewicht" : "keine FTP", notiz: wKg != null ? (wKg >= 4 ? "ambitioniert — ab 4.0" : wKg >= 3 ? "solide — 3.0 bis 4.0" : "Einstieg — unter 3.0") : null },
    { label: "Beste Fahrt", wert: beste ? String(beste.watts) : null, einheit: "W NP", leerGrund: "keine Messung", notiz: beste && ftpWatts ? `${Math.round((beste.watts / ftpWatts) * 100)} % der FTP · ${beste.title}` : (beste?.title ?? null) },
    { label: "Schnitt", info: ERKLAERUNG.radSchnitt(), wert: schnitt != null ? String(schnitt) : null, einheit: "W NP", leerGrund: "keine Messung", notiz: schnitt != null ? `${gemessen.length} ${gemessen.length === 1 ? "Fahrt" : "Fahrten"} mit Messer` : null },
    {
      label: "Ø Intensität",
      info: ERKLAERUNG.radIntensitaet(),
      wert: ifSchnitt != null ? ifSchnitt.toFixed(2) : null,
      einheit: "IF",
      leerGrund: ftpWatts ? "keine Messung" : "braucht die FTP",
      notiz: ifSchnitt != null ? (ifSchnitt < 0.75 ? "Grundlage — unter 0.75" : ifSchnitt < 0.85 ? "Tempo — 0.75 bis 0.85" : "hart — ab 0.85 der FTP") : null,
    },
    { label: "Rad-Last, 7 Tage", info: ERKLAERUNG.radLast7(), wert: ftpWatts != null ? String(last7) : null, einheit: "TSS", leerGrund: "braucht die FTP", notiz: fahrten7 > 0 ? `${fahrten7} ${fahrten7 === 1 ? "Fahrt" : "Fahrten"} · h × IF² × 100` : "keine Fahrt mit Messer" },
  ];

  const werte = gemessen.map((e) => e.watts);
  const detail = gemessen.map((e) => {
    const i = intensitaet(e);
    const l = last(e);
    return [e.title, `NP ${e.watts} W`, i != null ? `IF ${i.toFixed(2)}` : null, dauer(e.durationMin), e.distanceKm != null ? `${formatWert(e.distanceKm, "eine")} km` : null, e.avgHr != null ? `Ø ${e.avgHr} bpm` : null, l != null ? `Last ${l}` : null]
      .filter(Boolean)
      .join(" · ");
  });
  // Die Achse reicht sicher ueber die FTP hinaus — vorher lag die Linie
  // oberhalb des Bildrands und fehlte, obwohl die Legende sie nannte.
  const obere = Math.ceil(Math.max(ftpWatts != null ? ftpWatts * 1.25 : 0, ...werte.map((w) => w * 1.1), 100) / 25) * 25;
  const baender = ftpWatts != null
    ? [
        { von: ftpWatts * 0.55, bis: ftpWatts * 0.75, farbe: "ink" as const, label: "Grundlage" },
        { von: ftpWatts * 0.9, bis: ftpWatts * 1.05, farbe: "amber" as const, label: "Schwelle" },
        { von: ftpWatts * 1.05, bis: obere, farbe: "rose" as const, label: "über der FTP" },
      ]
    : [];

  const zonenSumme = wattZonen.reduce((s, m) => s + m, 0);

  return (
    <div className="space-y-5">
      <Kennzahlen zellen={zellen} />
      <div>
        <Zeitreihe
          tage={gemessen.map((e) => e.date)}
          serien={[
            { name: "NP je Fahrt", werte, art: "punkte", farbe: "brand", format: "zahl", einheit: "W", markerWert: true },
            { name: "Trend", werte: glaetten(werte, 5), art: "linie", farbe: "brand", glatt: true, format: "zahl" },
          ]}
          links={{ einheit: "W NP", min: 0, max: obere }}
          baender={baender}
          linien={ftpWatts != null ? [{ wert: ftpWatts, label: `FTP ${ftpWatts} W`, farbe: "ink" }] : []}
          detail={detail}
          beschreibung="Normalisierte Leistung je Fahrt"
          hoehe={300}
          leer="Noch keine Fahrt mit Leistungsmesser in diesem Zeitraum."
        />
        {/* Eine Legende ohne Bild darueber erklaert nichts: ohne gemessene
            Fahrt steht nur der Leerzustand (seit 06.11.2026). */}
        {gemessen.length > 0 ? (
        <Legende
          eintraege={[
            { farbe: "brand", label: "NP je Fahrt", art: "punkt" },
            { farbe: "brand", label: "Trend über fünf Fahrten" },
            ...(ftpWatts != null
              ? [
                  { farbe: "ink" as const, label: `FTP ${ftpWatts} W`, art: "gestrichelt" as const },
                  { farbe: "ink" as const, label: "Band Grundlage (55–75 %)", art: "balken" as const },
                  { farbe: "amber" as const, label: "Band Schwelle (90–105 %)", art: "balken" as const },
                  { farbe: "rose" as const, label: "über der FTP", art: "balken" as const },
                ]
              : []),
          ]}
        />
        ) : null}
      </div>

      {zonenSumme > 0 ? <LeistungsZonen wattZonen={wattZonen} wattZonenFahrten={wattZonenFahrten} ftpWatts={ftpWatts} /> : null}

      {/* Was NP, IF und Last heissen, steht seit dem 06.11.2026 im "i" des
          Abschnitts (ERKLAERUNG.radLeistung). Hier bleibt nur, was fuer DIESEN
          Athleten gilt: wie viele Fahrten nicht zaehlen. */}
      {geschaetzt > 0 ? (
        <p className="text-[12px] text-faint">
          {geschaetzt} {geschaetzt === 1 ? "Fahrt hat" : "Fahrten haben"} nur von Strava geschätzte Watt und {geschaetzt === 1 ? "zählt" : "zählen"} hier nicht.
        </p>
      ) : null}
    </div>
  );
}

/**
 * Zeit in den Leistungszonen (Coggan, aus den Watt-Zonenminuten der Uhr) —
 * hier unter "Leistung auf dem Rad" und als Reiter "Leistung" in der Zeit je
 * Zone (Zonenverteilung.tsx). EIN Baustein, damit beide Stellen dieselben
 * Grenzen und Farben zeigen.
 */
export function LeistungsZonen({ wattZonen, wattZonenFahrten, ftpWatts }: { wattZonen: number[]; wattZonenFahrten: number; ftpWatts: number | null }) {
  const zonenSumme = wattZonen.reduce((s, m) => s + m, 0);
  const zonenMax = Math.max(1, ...wattZonen);
  const zonenGrenze = (i: number) => {
    if (ftpWatts == null) return null;
    const unten = i === 0 ? null : Math.round(ftpWatts * PCT_FTP[i - 1]) + 1;
    const oben = i === ZONEN_NAMEN.length - 1 ? null : Math.round(ftpWatts * PCT_FTP[i]);
    return unten == null ? `<${oben} W` : oben == null ? `>${unten} W` : `${unten}–${oben} W`;
  };
  return (
    <div>
      <p className="mb-2 text-[12.5px] font-medium text-ink">
        Zeit in den Leistungszonen{" "}
        <span className="font-normal text-muted">
          · {dauer(zonenSumme)} aus {wattZonenFahrten} {wattZonenFahrten === 1 ? "Fahrt" : "Fahrten"} mit Watt-Zonen der Uhr
        </span>
      </p>
      <ol className="grid gap-x-10 gap-y-2 md:grid-cols-2">
        {wattZonen.map((m, i) => {
          const pct = zonenSumme > 0 ? Math.round((m / zonenSumme) * 100) : 0;
          const grenze = zonenGrenze(i);
          return (
            <li key={i} className="flex items-center gap-3 text-[12px]">
              <span className="w-[8.5rem] shrink-0 leading-tight">
                <span className="tnum text-[10.5px] uppercase text-faint">Z{i + 1} </span>
                <span className="text-muted">{ZONEN_NAMEN[i]}</span>
                {grenze ? <span className="tnum block text-[10px] text-faint">{grenze}</span> : null}
              </span>
              <span className="h-3.5 min-w-0 flex-1 overflow-hidden rounded-[2px] bg-surface-2">
                <span className={`block h-full rounded-[2px] ${ZONEN_FARBE[i]}`} style={{ width: `${Math.max(m > 0 ? 2 : 0, (m / zonenMax) * 100)}%` }} />
              </span>
              <span className="tnum w-[4.6rem] shrink-0 whitespace-nowrap text-right text-[11px] text-muted">
                {pct} %<span className="block text-[9.5px] text-faint">{dauer(m)}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
