/**
 * Die Zonen des Athleten als Zellenreihe: Herzfrequenz fuer Rad und Laufen
 * (%LTHR-Baender oder eigene Obergrenzen), Leistung aus der FTP (Coggan).
 * Feste Baender — sie aendern sich nicht mit der Tagesform, und das steht
 * dabei, damit niemand einen "angepassten" Wert vermutet.
 */

import type { PerformanceSettings, ZoneCeilings } from "@/db/schema";

const PCT_LTHR = { z1: 0.81, z2: 0.89, z3: 0.94, z4: 0.99 };
const ZONEN_NAMEN = ["Erholung", "Grundlage", "Tempo", "Schwelle", "VO2max"];
/** Coggan-Leistungszonen als Anteil der FTP (Obergrenzen). */
const PCT_FTP = [0.55, 0.75, 0.9, 1.05, 1.2, 1.5];
const LEISTUNG_NAMEN = ["Erholung", "Grundlage", "Tempo", "Schwelle", "VO2max", "Anaerob", "Neuromuskulär"];

export function hfZonen(lthr: number | undefined, eigene: ZoneCeilings | undefined): { z1: number; z2: number; z3: number; z4: number } | null {
  if (!lthr && !eigene) return null;
  const z1 = eigene?.z1Max ?? (lthr ? Math.round(lthr * PCT_LTHR.z1) : undefined);
  const z2 = eigene?.z2Max ?? (lthr ? Math.round(lthr * PCT_LTHR.z2) : undefined);
  const z3 = eigene?.z3Max ?? (lthr ? Math.round(lthr * PCT_LTHR.z3) : undefined);
  const z4 = eigene?.z4Max ?? (lthr ? Math.round(lthr * PCT_LTHR.z4) : undefined);
  if (z1 == null || z2 == null || z3 == null || z4 == null) return null;
  return { z1, z2, z3, z4 };
}

function herkunft(settings: PerformanceSettings | null, feld: "lthrRide" | "lthrRun" | "ftpWatts"): string {
  const wert = settings?.[feld];
  const ausGarmin = settings?.__garmin?.[feld];
  return wert != null && ausGarmin === wert ? "von Garmin" : "selbst eingetragen";
}

function Reihe({ titel, meta, zellen }: { titel: string; meta: string; zellen: { z: string; name: string; bereich: string }[] }) {
  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
        <span className="text-[12.5px] font-medium text-ink">{titel}</span>
        <span className="text-[11.5px] text-faint">{meta}</span>
      </div>
      <ol className="grid grid-cols-5 gap-x-2 sm:gap-x-3" style={{ gridTemplateColumns: `repeat(${zellen.length}, minmax(0, 1fr))` }}>
        {zellen.map((c, i) => (
          <li key={c.z} className={i > 0 ? "border-l border-hairline pl-2 sm:pl-3" : ""}>
            <span className="tnum block font-mono text-[10.5px] uppercase tracking-[0.06em] text-faint">
              {c.z}
              <span className="hidden sm:inline"> · {c.name}</span>
            </span>
            <span className="tnum block font-[family-name:var(--font-display)] text-[15px] font-medium leading-tight text-ink sm:text-[17px]">{c.bereich}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export default function ZonenHeute({ settings }: { settings: PerformanceSettings | null }) {
  const rad = hfZonen(settings?.lthrRide, settings?.customZones?.ride);
  const lauf = hfZonen(settings?.lthrRun, settings?.customZones?.run);
  const ftp = settings?.ftpWatts;

  const hfZellen = (z: { z1: number; z2: number; z3: number; z4: number }) =>
    [`<${z.z1}`, `${z.z1}–${z.z2}`, `${z.z2}–${z.z3}`, `${z.z3}–${z.z4}`, `>${z.z4}`].map((bereich, i) => ({ z: `Z${i + 1}`, name: ZONEN_NAMEN[i], bereich }));

  const leistungZellen = ftp
    ? LEISTUNG_NAMEN.map((name, i) => {
        const unten = i === 0 ? null : Math.round(ftp * PCT_FTP[i - 1]) + 1;
        const oben = i === LEISTUNG_NAMEN.length - 1 ? null : Math.round(ftp * PCT_FTP[i]);
        const bereich = unten == null ? `<${oben} W` : oben == null ? `>${unten} W` : `${unten}–${oben}`;
        return { z: `Z${i + 1}`, name, bereich };
      })
    : null;

  if (!rad && !lauf && !leistungZellen) {
    return (
      <p className="rounded-[6px] border border-dashed border-hairline px-3 py-4 text-[13px] text-muted">
        Noch keine Schwellenwerte — sie kommen beim nächsten Sync aus dem Garmin-Profil oder aus deinen Trainings geschätzt, unten unter Schwellenwerte kannst du sie eintragen.
      </p>
    );
  }

  return (
    <div className="space-y-5">
      {rad ? (
        <Reihe
          titel="Herzfrequenz, Rad"
          meta={`Schwellenpuls ${settings?.lthrRide} bpm · ${herkunft(settings, "lthrRide")}${settings?.customZones?.ride?.z1Max ? " · eigene Grenzen" : ""}`}
          zellen={hfZellen(rad)}
        />
      ) : null}
      {lauf ? (
        <Reihe
          titel="Herzfrequenz, Laufen"
          meta={`Schwellenpuls ${settings?.lthrRun} bpm · ${herkunft(settings, "lthrRun")}${settings?.customZones?.run?.z1Max ? " · eigene Grenzen" : ""}`}
          zellen={hfZellen(lauf)}
        />
      ) : null}
      {leistungZellen ? <Reihe titel="Leistung, Rad" meta={`FTP ${ftp} W · ${herkunft(settings, "ftpWatts")} · Zonen nach Coggan`} zellen={leistungZellen} /> : null}
      <p className="text-[12px] text-faint">Feste Bänder um deine Schwellen — sie ändern sich nicht mit der Tagesform.</p>
    </div>
  );
}
