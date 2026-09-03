/**
 * Leistung auf dem Rad: FTP, normalisierte Leistung je Fahrt im Verlauf,
 * Intensitaet und Watt je Puls, die staerksten Fahrten. Ehrlich ohne
 * Bestwertkurve — die braeuchte die Watt-Zeitreihe jeder Fahrt, die wir
 * bewusst nicht abrufen.
 *
 * Links die Zahlen und die Liste, rechts der Verlauf: NP jeder Fahrt als
 * Punkt, die FTP als Linie, ein gleitender Schnitt als Richtung. Vorher
 * standen drei Zellen ueber die ganze Breite verteilt — viel Luft, wenig
 * Aussage.
 */

import { datumPunkt, formatWert, glaetten } from "@/lib/svgChart";
import { Kennzahlen, Legende } from "./Rahmen";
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

function dauer(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h > 0 ? `${h}:${String(m).padStart(2, "0")} h` : `${m} Min`;
}

export default function Leistungsprofil({ ftpWatts, vonGarmin, einheiten }: { ftpWatts: number | null; vonGarmin: boolean; einheiten: LeistungsEinheit[] }) {
  const gemessen = einheiten.filter((e) => e.gemessen).slice().sort((a, b) => a.date.localeCompare(b.date));
  const geschaetzt = einheiten.length - gemessen.length;
  const schnitt = gemessen.length ? Math.round(gemessen.reduce((s, e) => s + e.watts, 0) / gemessen.length) : null;
  const beste = [...gemessen].sort((a, b) => b.watts - a.watts).slice(0, 6);
  const max = beste[0]?.watts ?? null;

  if (ftpWatts == null && gemessen.length === 0) {
    return (
      <p className="rounded-[6px] border border-dashed border-hairline px-3 py-4 text-[13px] text-muted">
        Noch keine Leistungsdaten. Sobald eine Radfahrt mit Leistungsmesser synchronisiert ist oder Garmin eine FTP kennt, steht sie hier.
        {geschaetzt > 0 ? ` ${geschaetzt} Fahrten haben nur von Strava geschätzte Watt — die zählen bewusst nicht.` : ""}
      </p>
    );
  }

  // Intensitaet (IF = NP/FTP), Last (TSS = h × IF² × 100) und Watt je Puls —
  // die Standardgroessen der Leistungsanalyse, alle aus dem, was der Sync
  // ohnehin speichert.
  const intensitaet = (e: LeistungsEinheit) => (ftpWatts ? e.watts / ftpWatts : null);
  const last = (e: LeistungsEinheit) => {
    const i = intensitaet(e);
    return i != null ? Math.round((e.durationMin / 60) * i * i * 100) : null;
  };
  const wattJePuls = (e: LeistungsEinheit) => (e.avgHr ? Math.round((e.watts / e.avgHr) * 100) / 100 : null);
  const ifWerte = gemessen.map(intensitaet).filter((v): v is number => v != null);
  const ifSchnitt = ifWerte.length ? ifWerte.reduce((s, v) => s + v, 0) / ifWerte.length : null;
  const wpWerte = gemessen.map(wattJePuls).filter((v): v is number => v != null);
  const wpSchnitt = wpWerte.length ? wpWerte.reduce((s, v) => s + v, 0) / wpWerte.length : null;

  const werte = gemessen.map((e) => e.watts);
  const detail = gemessen.map((e) => {
    const i = intensitaet(e);
    const l = last(e);
    const wp = wattJePuls(e);
    return [
      e.title,
      `NP ${e.watts} W`,
      i != null ? `IF ${i.toFixed(2)}` : null,
      dauer(e.durationMin),
      e.distanceKm != null ? `${formatWert(e.distanceKm, "eine")} km` : null,
      e.avgHr != null ? `Ø ${e.avgHr} bpm` : null,
      wp != null ? `${wp.toFixed(2)} W/bpm` : null,
      l != null ? `Last ${l}` : null,
    ]
      .filter(Boolean)
      .join(" · ");
  });

  return (
    <div className="space-y-4">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-10">
        <div className="space-y-5">
          <Kennzahlen
            klein
            zellen={[
              { label: "FTP", wert: ftpWatts != null ? String(ftpWatts) : null, einheit: "W", leerGrund: "keine FTP", notiz: ftpWatts != null ? (vonGarmin ? "von Garmin" : "selbst eingetragen") : null },
              { label: "Beste Fahrt", wert: max != null ? String(max) : null, einheit: "W NP", leerGrund: "keine Messung", notiz: max != null && ftpWatts ? `${Math.round((max / ftpWatts) * 100)} % der FTP` : null },
              { label: "Schnitt", wert: schnitt != null ? String(schnitt) : null, einheit: "W NP", leerGrund: "keine Messung", notiz: schnitt != null ? `${gemessen.length} ${gemessen.length === 1 ? "Fahrt" : "Fahrten"} mit Messer` : null },
              {
                label: "Ø Intensität",
                wert: ifSchnitt != null ? ifSchnitt.toFixed(2) : null,
                einheit: "IF",
                leerGrund: ftpWatts ? "keine Messung" : "braucht die FTP",
                notiz: ifSchnitt != null ? (ifSchnitt < 0.75 ? "Grundlage — unter 0.75" : ifSchnitt < 0.85 ? "Tempo — 0.75 bis 0.85" : "hart — ab 0.85 der FTP") : null,
              },
              { label: "Watt je Puls", wert: wpSchnitt != null ? wpSchnitt.toFixed(2) : null, einheit: "W/bpm", leerGrund: "kein Puls dazu", notiz: wpSchnitt != null ? "steigt, wenn die Grundlage besser wird" : null },
            ]}
          />
          {beste.length > 0 ? (
            <div>
              <p className="mb-2 text-[12.5px] text-muted">Die stärksten Fahrten im Zeitraum, normalisierte Leistung</p>
              <ol className="divide-y divide-hairline border-t border-hairline">
                {beste.map((e, i) => {
                  const iw = intensitaet(e);
                  const l = last(e);
                  return (
                    <li key={`${e.date}-${i}`} className="grid grid-cols-[3.4rem_minmax(0,1fr)_auto] items-center gap-x-3 py-2 text-[12.5px]">
                      <span className="tnum font-mono text-[11px] text-faint">{datumPunkt(e.date)}</span>
                      <span className="min-w-0">
                        <span className="block truncate text-ink">{e.title}</span>
                        <span className="block text-[11.5px] text-muted">
                          {dauer(e.durationMin)}
                          {e.distanceKm != null ? ` · ${formatWert(e.distanceKm, "eine")} km` : ""}
                          {e.avgHr != null ? ` · Ø ${e.avgHr} bpm` : ""}
                          {l != null ? ` · Last ${l}` : ""}
                        </span>
                      </span>
                      <span className="text-right">
                        <span className="tnum block font-[family-name:var(--font-display)] text-[17px] font-medium leading-none text-ink">
                          {e.watts} <span className="text-[11px] font-normal text-muted">W</span>
                        </span>
                        <span className="mt-1 flex items-center justify-end gap-1.5">
                          <span className="h-1 w-16 overflow-hidden rounded-full bg-surface-2">
                            <span className="block h-full rounded-full bg-brand" style={{ width: `${Math.round((e.watts / (max ?? e.watts)) * 100)}%` }} />
                          </span>
                          <span className="tnum w-12 font-mono text-[10.5px] text-faint">{iw != null ? `IF ${iw.toFixed(2)}` : ""}</span>
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ol>
            </div>
          ) : null}
        </div>
        <div>
          <Zeitreihe
            tage={gemessen.map((e) => e.date)}
            serien={[
              { name: "NP je Fahrt", werte, art: "punkte", farbe: "brand", format: "zahl", markerWert: true },
              { name: "Trend", werte: glaetten(werte, 5), art: "linie", farbe: "brand", glatt: true, format: "zahl" },
            ]}
            links={{ einheit: "W NP", min: 0 }}
            linien={ftpWatts != null ? [{ wert: ftpWatts, label: `FTP ${ftpWatts} W`, farbe: "ink" }] : []}
            detail={detail}
            beschreibung="Normalisierte Leistung je Fahrt"
            hoehe={260}
            leer="Noch keine Fahrt mit Leistungsmesser in diesem Zeitraum."
          />
          <Legende
            eintraege={[
              { farbe: "brand", label: "NP je Fahrt", art: "punkt" },
              { farbe: "brand", label: "Trend über fünf Fahrten" },
              ...(ftpWatts != null ? [{ farbe: "ink" as const, label: "FTP", art: "gestrichelt" as const }] : []),
            ]}
          />
        </div>
      </div>
      <p className="text-[12px] text-faint">
        NP ist die normalisierte Leistung der ganzen Fahrt, IF ihr Anteil an der FTP, Last die daraus gerechnete Trainingslast (h × IF² × 100). Keine Bestwertkurve über 5 s bis 20 min — die bräuchte die Watt-Zeitreihe jeder Fahrt.
        {geschaetzt > 0 ? ` ${geschaetzt} ${geschaetzt === 1 ? "Fahrt hat" : "Fahrten haben"} nur von Strava geschätzte Watt und zählt hier nicht.` : ""}
      </p>
    </div>
  );
}
