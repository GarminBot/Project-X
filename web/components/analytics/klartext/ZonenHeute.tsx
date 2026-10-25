/**
 * Die Zonen des Athleten als Zellenreihe: Herzfrequenz fuer Rad und Laufen
 * (%LTHR-Baender oder eigene Obergrenzen), Pace fuers Laufen (aus der
 * Schwellenpace), Leistung aus der FTP (Coggan). Feste Baender — sie aendern
 * sich nicht mit der Tagesform, und das steht dabei, damit niemand einen
 * "angepassten" Wert vermutet.
 *
 * ALLE REIHEN TEILEN SICH DIESELBEN SPALTEN: Z1 steht ueber Z1, Z5 ueber Z5,
 * egal ob die Reihe fuenf Zonen (Puls, Pace) oder sieben (Coggan) hat — die
 * Pulsreihe laesst die letzten Spalten dann leer. Vorher hatte jede Reihe
 * ihre eigene Spaltenbreite, und Z1 Laufen stand nicht ueber Z1 Rad.
 */

import { Fragment, type ReactNode } from "react";
import type { PerformanceSettings, ZoneCeilings } from "@/db/schema";
import { MitErklaerung, type ErklaerungText } from "@/components/Erklaerung";
import { ERKLAERUNG } from "@/lib/erklaerungen";
import { paceBereiche, paceZonenGrenzen } from "@/lib/paceZonen";
import { schwellenHerkunft } from "@/lib/thresholds";
import { paceMinSek } from "@/lib/zeitformat";
import { disziplinReihenfolge, ordneNachDisziplin, type Disziplin } from "@/lib/sportreihe";

// Die Tabellen liegen in lib/uhr/zielUmrechnung.ts: dieselben Zahlen steuern
// dort die Umrechnung der Uhr-Ziele (Watt <-> Puls ueber die Zone). Eine
// Regel, drei Stellen — Analyse, Zonenrechner, Uhr.
import { PCT_FTP, PCT_LTHR } from "@/lib/uhr/zielUmrechnung";
export { PCT_LTHR };
const ZONEN_NAMEN = ["Erholung", "Grundlage", "Tempo", "Schwelle", "VO2max"];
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

// Tailwind kennt nur Klassen, die woertlich im Code stehen — deshalb eine
// feste Zuordnung statt eines gebauten Strings. Unter md vier Spalten (sieben
// Zonen passen auf 390 px nicht nebeneinander); die Reihen bleiben auch dann
// buendig, weil alle dieselbe Spaltenzahl haben.
const SPALTEN: Record<number, string> = {
  5: "grid-cols-4 md:grid-cols-5",
  6: "grid-cols-4 md:grid-cols-6",
  7: "grid-cols-4 md:grid-cols-7",
};

type Zelle = { z: string; name: string; bereich: string };

function Reihe({ titel, meta, zellen, spalten, info }: { titel: string; meta: string; zellen: Zelle[]; spalten: number; info?: ErklaerungText }) {
  const leer = Math.max(0, spalten - zellen.length);
  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
        <span className="text-[12.5px] font-medium text-ink">
          <MitErklaerung info={info} zu={titel}>
            {titel}
          </MitErklaerung>
        </span>
        <span className="text-[11.5px] text-faint">{meta}</span>
      </div>
      <ol className={`grid gap-x-2 gap-y-2 sm:gap-x-3 ${SPALTEN[spalten] ?? SPALTEN[7]}`}>
        {zellen.map((c, i) => (
          <li key={c.z} className={i > 0 ? "border-l border-hairline pl-2 sm:pl-3" : ""}>
            <span className="tnum block text-[10.5px] uppercase tracking-[0.06em] text-faint">
              {c.z}
              <span className="hidden lg:inline"> · {c.name}</span>
            </span>
            <span className="tnum block font-[family-name:var(--font-display)] text-[15px] font-semibold leading-tight text-ink sm:text-[17px]">{c.bereich}</span>
          </li>
        ))}
        {Array.from({ length: leer }, (_, i) => (
          // Leere Spalten, damit Z1 ueber Z1 steht — fuer Vorleser unsichtbar.
          <li key={`leer${i}`} aria-hidden="true" className="hidden md:block" />
        ))}
      </ol>
    </div>
  );
}

/**
 * `reihenfolge` aus lib/sportreihe.ts: die Reihen stehen je Sportart
 * beisammen (Puls, dann Pace bzw. Leistung), die eigene Sportart zuerst —
 * vorher fest Puls Rad, Puls Laufen, Pace Laufen, Leistung Rad, und fuer einen
 * Radfahrer stand die FTP hinter zwei Laufreihen.
 */
export default function ZonenHeute({ settings, reihenfolge = disziplinReihenfolge(null) }: { settings: PerformanceSettings | null; reihenfolge?: readonly Disziplin[] }) {
  const rad = hfZonen(settings?.lthrRide, settings?.customZones?.ride);
  const lauf = hfZonen(settings?.lthrRun, settings?.customZones?.run);
  const pace = paceZonenGrenzen(settings?.thresholdPaceMinPerKm);
  const ftp = settings?.ftpWatts;

  // Jede Zelle traegt ihre Einheit — "149–164" allein liest sich in der
  // Pulsreihe wie in der Wattreihe gleich, und genau das soll es nicht.
  const hfZellen = (z: { z1: number; z2: number; z3: number; z4: number }): Zelle[] =>
    [`<${z.z1} bpm`, `${z.z1}–${z.z2} bpm`, `${z.z2}–${z.z3} bpm`, `${z.z3}–${z.z4} bpm`, `>${z.z4} bpm`].map((bereich, i) => ({ z: `Z${i + 1}`, name: ZONEN_NAMEN[i], bereich }));

  // Pace: Z1 ist die GROESSTE Zahl (langsamer), Z5 die kleinste — die Spalte
  // bleibt trotzdem dieselbe wie beim Puls, weil die Zone dieselbe ist.
  const paceZellen: Zelle[] | null = pace ? paceBereiche(pace, "/km").map((bereich, i) => ({ z: `Z${i + 1}`, name: ZONEN_NAMEN[i], bereich })) : null;

  const leistungZellen: Zelle[] | null = ftp
    ? LEISTUNG_NAMEN.map((name, i) => {
        const unten = i === 0 ? null : Math.round(ftp * PCT_FTP[i - 1]) + 1;
        const oben = i === LEISTUNG_NAMEN.length - 1 ? null : Math.round(ftp * PCT_FTP[i]);
        const bereich = unten == null ? `<${oben} W` : oben == null ? `>${unten} W` : `${unten}–${oben} W`;
        return { z: `Z${i + 1}`, name, bereich };
      })
    : null;

  if (!rad && !lauf && !paceZellen && !leistungZellen) {
    return (
      <p className="rounded-[10px] border border-dashed border-hairline px-3 py-4 text-[13px] text-muted">
        Noch keine Schwellenwerte — sie kommen beim nächsten Sync aus dem Garmin-Profil oder werden aus deinen Trainings geschätzt. Oben kannst du sie selbst eintragen; die Zonen erscheinen dann hier.
      </p>
    );
  }

  const spalten = leistungZellen ? LEISTUNG_NAMEN.length : ZONEN_NAMEN.length;
  const herkunft = (feld: "lthrRide" | "lthrRun" | "ftpWatts" | "thresholdPaceMinPerKm") => schwellenHerkunft(settings, feld) ?? "";

  // Je Sportart erst der Puls, dann ihre eigene Groesse; die Sportarten in
  // der Folge des Profils (stabil sortiert, siehe ordneNachDisziplin).
  const reihen: { key: string; disziplin: Disziplin; inhalt: ReactNode }[] = [];
  if (rad)
    reihen.push({
      key: "hf-rad",
      disziplin: "rad",
      inhalt: (
        <Reihe
          titel="Herzfrequenz, Rad"
          info={ERKLAERUNG.zonenPuls({ sport: "Rad", lthr: settings?.lthrRide, eigene: Boolean(settings?.customZones?.ride?.z1Max) })}
          meta={`Schwellenpuls ${settings?.lthrRide} bpm · ${herkunft("lthrRide")}${settings?.customZones?.ride?.z1Max ? " · eigene Grenzen" : ""}`}
          zellen={hfZellen(rad)}
          spalten={spalten}
        />
      ),
    });
  if (leistungZellen)
    reihen.push({ key: "leistung-rad", disziplin: "rad", inhalt: <Reihe titel="Leistung, Rad" meta={`FTP ${ftp} W · ${herkunft("ftpWatts")} · Zonen nach Coggan`} zellen={leistungZellen} spalten={spalten} /> });
  if (lauf)
    reihen.push({
      key: "hf-lauf",
      disziplin: "lauf",
      inhalt: (
        <Reihe
          titel="Herzfrequenz, Laufen"
          info={ERKLAERUNG.zonenPuls({ sport: "Laufen", lthr: settings?.lthrRun, eigene: Boolean(settings?.customZones?.run?.z1Max) })}
          meta={`Schwellenpuls ${settings?.lthrRun} bpm · ${herkunft("lthrRun")}${settings?.customZones?.run?.z1Max ? " · eigene Grenzen" : ""}`}
          zellen={hfZellen(lauf)}
          spalten={spalten}
        />
      ),
    });
  if (paceZellen)
    reihen.push({
      key: "pace-lauf",
      disziplin: "lauf",
      inhalt: (
        <Reihe
          titel="Pace, Laufen"
          info={ERKLAERUNG.zonenPace({ schwellenpace: settings?.thresholdPaceMinPerKm })}
          meta={`Schwellenpace ${paceMinSek(settings!.thresholdPaceMinPerKm!)} min/km · ${herkunft("thresholdPaceMinPerKm")}`}
          zellen={paceZellen}
          spalten={spalten}
        />
      ),
    });

  return (
    <div className="space-y-5">
      {ordneNachDisziplin(reihen, (r) => r.disziplin, reihenfolge).map((r) => (
        <Fragment key={r.key}>{r.inhalt}</Fragment>
      ))}
      <p className="text-[12px] text-faint">Feste Bänder um deine Schwellen — sie ändern sich nicht mit der Tagesform. Gleiche Zone, gleiche Spalte: Z1 steht über Z1, bei der Pace ist Z1 die langsamste.</p>
    </div>
  );
}
