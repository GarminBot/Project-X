/**
 * Leistung auf dem Rad: FTP, die besten Einheiten nach normalisierter
 * Leistung, die Zonen. Ehrlich ohne Bestwertkurve — die braeuchte die
 * Watt-Zeitreihe jeder Fahrt, die wir bewusst nicht abrufen.
 */

import { datumPunkt } from "@/lib/svgChart";
import { Kennzahlen } from "./Rahmen";

export type LeistungsEinheit = { date: string; title: string; watts: number; gemessen: boolean };

export default function Leistungsprofil({ ftpWatts, vonGarmin, einheiten }: { ftpWatts: number | null; vonGarmin: boolean; einheiten: LeistungsEinheit[] }) {
  const gemessen = einheiten.filter((e) => e.gemessen);
  const geschaetzt = einheiten.length - gemessen.length;
  const beste = [...gemessen].sort((a, b) => b.watts - a.watts).slice(0, 5);
  const schnitt = gemessen.length ? Math.round(gemessen.reduce((s, e) => s + e.watts, 0) / gemessen.length) : null;
  const max = beste[0]?.watts ?? null;

  if (ftpWatts == null && gemessen.length === 0) {
    return (
      <p className="rounded-[6px] border border-dashed border-hairline px-3 py-4 text-[13px] text-muted">
        Noch keine Leistungsdaten. Sobald eine Radfahrt mit Leistungsmesser synchronisiert ist oder Garmin eine FTP kennt, steht sie hier.
        {geschaetzt > 0 ? ` ${geschaetzt} Fahrten haben nur von Strava geschätzte Watt — die zählen bewusst nicht.` : ""}
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <Kennzahlen
        zellen={[
          { label: "FTP", wert: ftpWatts != null ? String(ftpWatts) : null, einheit: "W", leerGrund: "keine FTP", notiz: ftpWatts != null ? (vonGarmin ? "von Garmin" : "selbst eingetragen") : null },
          { label: "Beste Einheit", wert: max != null ? String(max) : null, einheit: "W NP", leerGrund: "keine Messung", notiz: max != null && ftpWatts ? `${Math.round((max / ftpWatts) * 100)} % der FTP` : null },
          { label: "Schnitt", wert: schnitt != null ? String(schnitt) : null, einheit: "W NP", leerGrund: "keine Messung", notiz: schnitt != null ? `aus ${gemessen.length} Einheiten mit Messer` : null },
        ]}
      />
      {beste.length > 0 ? (
        <div>
          <p className="mb-1.5 text-[12.5px] text-muted">Die stärksten Fahrten im Zeitraum, normalisierte Leistung</p>
          <ol className="space-y-1">
            {beste.map((e, i) => (
              <li key={`${e.date}-${i}`} className="flex items-center gap-3 text-[12.5px]">
                <span className="tnum w-12 shrink-0 font-mono text-[11px] text-faint">{datumPunkt(e.date)}</span>
                <span className="min-w-0 flex-1 truncate text-ink">{e.title}</span>
                <span className="h-1.5 w-24 shrink-0 overflow-hidden rounded-full bg-surface-2">
                  <span className="block h-full rounded-full bg-brand" style={{ width: `${Math.round((e.watts / (max ?? e.watts)) * 100)}%` }} />
                </span>
                <span className="tnum w-14 shrink-0 text-right font-mono text-[11px] text-muted">{e.watts} W</span>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
      <p className="text-[12px] text-faint">
        Werte je Einheit sind die normalisierte Leistung der ganzen Fahrt — keine Bestwertkurve über 5 s bis 20 min, die bräuchte die Watt-Zeitreihe jeder Fahrt.
        {geschaetzt > 0 ? ` ${geschaetzt} ${geschaetzt === 1 ? "Fahrt hat" : "Fahrten haben"} nur von Strava geschätzte Watt und zählt hier nicht.` : ""}
      </p>
    </div>
  );
}
