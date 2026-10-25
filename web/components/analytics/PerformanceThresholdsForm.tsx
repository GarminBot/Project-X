"use client";

/**
 * Die Schwellenwerte des Athleten — SICHTBAR, als Reihe von Feldern, nicht
 * mehr in einem eingeklappten Untermenue am Ende der Trainingslast (vom
 * Nutzer am 21.09.2026 so gefordert). Jeder Wert steht mit seiner Herkunft
 * dabei; wer korrigieren will, tippt ins Feld und speichert.
 *
 * Die Schwellenpace steht als "m:ss" (4:45), nicht als Dezimalzahl (4.75):
 * das Dezimalfeld war die Ursache der Verwechslung vom 19.09.2026 ("4:32"
 * getippt, 4.32 = 4:19 gespeichert). Gelesen wird sie serverseitig ueber
 * paceAusText (lib/thresholds.ts) — dieselbe Regel wie beim Coach-Werkzeug.
 */

import { useState } from "react";
import { savePerformanceSettingsAction } from "@/lib/actions";
import type { PerformanceSettings } from "@/db/schema";
import { SCHWELLEN_GRENZEN, schwellenHerkunft, type SchwellenFeld } from "@/lib/thresholds";
import { paceMinSek } from "@/lib/zeitformat";
import SubmitButton from "@/components/SubmitButton";

const FELD = "feld-klein tnum";

function Beschriftung({ htmlFor, children }: { htmlFor: string; children: React.ReactNode }) {
  return (
    <label className="mb-1 block text-[11px] uppercase tracking-[0.06em] text-faint" htmlFor={htmlFor}>
      {children}
    </label>
  );
}

/** Die Herkunft unter dem Feld — oder, wenn es leer ist, woher der Wert kaeme. */
function Herkunft({ text }: { text: string | null }) {
  return <span className="mt-1 block text-[10.5px] leading-tight text-faint">{text ?? "noch leer — kommt vom nächsten Sync oder von dir"}</span>;
}

// min/max kommen aus SCHWELLEN_GRENZEN (lib/thresholds.ts) — damit meldet der
// Browser einen Tippfehler (500 statt 50 bpm) direkt am Feld, statt dass er
// stillschweigend in die Zonen und in jeden Coach-Prompt wandert. Der Riegel
// dahinter sitzt serverseitig in savePerformanceSettingsAction.
function NumberField({ name, label, defaultValue, grenzen, herkunft }: { name: string; label: string; defaultValue?: number; grenzen?: SchwellenFeld; herkunft?: string | null }) {
  const [min, max] = grenzen ? SCHWELLEN_GRENZEN[grenzen] : [undefined, undefined];
  return (
    <div>
      <Beschriftung htmlFor={name}>{label}</Beschriftung>
      <input id={name} name={name} type="number" step="any" min={min} max={max} defaultValue={defaultValue ?? ""} className={FELD} />
      {herkunft !== undefined ? <Herkunft text={herkunft} /> : null}
    </div>
  );
}

/**
 * Pace als Text "m:ss". Kein Zahlenfeld: ein Zahlenfeld kennt keinen
 * Doppelpunkt, und "4.5" ist fuer eine Pace mehrdeutig. Das Muster laesst
 * den Browser eine Dezimalzahl schon vor dem Absenden abweisen; was
 * durchkommt, prueft der Server nochmals (Bandbreite 2:30-12:00).
 */
function PaceField({ defaultValue, herkunft }: { defaultValue?: number; herkunft: string | null }) {
  return (
    <div>
      <Beschriftung htmlFor="thresholdPaceMinPerKm">Schwellenpace · Laufen (min:sek/km)</Beschriftung>
      <input
        id="thresholdPaceMinPerKm"
        name="thresholdPaceMinPerKm"
        type="text"
        autoComplete="off"
        pattern="[0-9]{1,2}:[0-5][0-9]"
        title="Minuten:Sekunden je Kilometer, zum Beispiel 4:30"
        placeholder="4:30"
        defaultValue={defaultValue != null ? paceMinSek(defaultValue) : ""}
        className={FELD}
      />
      <Herkunft text={herkunft} />
    </div>
  );
}

/**
 * `radZuerst` kommt von der Seite (lib/sportreihe.ts, laufRadFolge): fuer
 * Radsport, MTB und Motocross stehen Schwellenpuls Rad und FTP vorn, sonst
 * die drei Lauffelder. Vorher fest Laufen zuerst — auf dem Handy standen die
 * Rad-Felder fuer einen Radfahrer erst in der zweiten oder dritten Zeile.
 */
export default function PerformanceThresholdsForm({ settings, radZuerst = false }: { settings: PerformanceSettings | null; radZuerst?: boolean }) {
  const [showCustomZones, setShowCustomZones] = useState(Boolean(settings?.customZones?.ride?.z1Max || settings?.customZones?.run?.z1Max));
  const herkunft = (feld: SchwellenFeld) => schwellenHerkunft(settings, feld);

  // Je Sportart ein Block; welcher zuerst steht, entscheidet radZuerst.
  const laufFelder = (
    <>
      <NumberField name="lthrRun" label="Schwellenpuls · Laufen (bpm)" defaultValue={settings?.lthrRun} grenzen="lthrRun" herkunft={herkunft("lthrRun")} />
      <PaceField defaultValue={settings?.thresholdPaceMinPerKm} herkunft={herkunft("thresholdPaceMinPerKm")} />
      <NumberField name="strydCpWatts" label="Stryd CP · Laufen (W)" defaultValue={settings?.strydCpWatts} grenzen="strydCpWatts" herkunft={herkunft("strydCpWatts")} />
    </>
  );
  const radFelder = (
    <>
      <NumberField name="lthrRide" label="Schwellenpuls · Rad (bpm)" defaultValue={settings?.lthrRide} grenzen="lthrRide" herkunft={herkunft("lthrRide")} />
      <NumberField name="ftpWatts" label="FTP · Rad (W)" defaultValue={settings?.ftpWatts} grenzen="ftpWatts" herkunft={herkunft("ftpWatts")} />
    </>
  );
  const radZonen = (
    <div>
      <div className="mb-1.5 text-[11px] font-medium uppercase tracking-[0.06em] text-faint">Rad · Obergrenzen in bpm</div>
      <div className="grid grid-cols-4 gap-2">
        <NumberField name="rideZ1Max" label="Z1 max" defaultValue={settings?.customZones?.ride?.z1Max} />
        <NumberField name="rideZ2Max" label="Z2 max" defaultValue={settings?.customZones?.ride?.z2Max} />
        <NumberField name="rideZ3Max" label="Z3 max" defaultValue={settings?.customZones?.ride?.z3Max} />
        <NumberField name="rideZ4Max" label="Z4 max" defaultValue={settings?.customZones?.ride?.z4Max} />
      </div>
    </div>
  );
  const laufZonen = (
    <div>
      <div className="mb-1.5 text-[11px] font-medium uppercase tracking-[0.06em] text-faint">Laufen · Obergrenzen in bpm</div>
      <div className="grid grid-cols-4 gap-2">
        <NumberField name="runZ1Max" label="Z1 max" defaultValue={settings?.customZones?.run?.z1Max} />
        <NumberField name="runZ2Max" label="Z2 max" defaultValue={settings?.customZones?.run?.z2Max} />
        <NumberField name="runZ3Max" label="Z3 max" defaultValue={settings?.customZones?.run?.z3Max} />
        <NumberField name="runZ4Max" label="Z4 max" defaultValue={settings?.customZones?.run?.z4Max} />
      </div>
    </div>
  );

  return (
    <div>
      {/* Der Athlet muss hier nichts mehr wissen: leere Felder werden beim
          nächsten Sync selbst gefüllt (lib/thresholds.ts — erst aus dem
          Garmin-Profil, sonst geschätzt aus den eigenen Trainings). Was hier
          steht, hat also entweder er selbst, seine Uhr oder die Schätzung
          bestimmt — und unter jedem Feld steht, wer. */}
      <p className="mb-3 max-w-[80ch] text-[12.5px] text-muted">
        Kommen automatisch aus deinem Garmin-Profil — und wo Garmin nichts hergibt, aus deinen eigenen Trainings geschätzt. Du musst nichts eintragen, nur korrigieren, wenn du echte Testwerte hast.
        Watt-Felder bleiben leer, solange kein Leistungsmesser Daten liefert.
      </p>
      <form action={savePerformanceSettingsAction} className="space-y-4">
        <div className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3 lg:grid-cols-5">
          {radZuerst ? radFelder : laufFelder}
          {radZuerst ? laufFelder : radFelder}
        </div>

        <label className="flex items-center gap-2 text-[12.5px] text-muted">
          <input type="checkbox" name="preferPowerTargets" defaultChecked={settings?.preferPowerTargets ?? false} className="accent-brand-fill" />
          Auf der Uhr wenn möglich nach Watt trainieren (Rad: FTP, Lauf: Stryd CP) statt Puls/Pace
        </label>

        {/* Eigene Zeile: als blosses Inline-Element stand der Link direkt am
            Speichern-Knopf, die Unterstreichung lief in ihn hinein. */}
        <div>
          <button type="button" onClick={() => setShowCustomZones((v) => !v)} className="text-[12.5px] font-medium text-brand underline underline-offset-2">
            {showCustomZones ? "Eigene Pulszonen ausblenden" : "Eigene Pulszonen anzeigen"}
          </button>
        </div>

        {showCustomZones && (
          <div className="space-y-4 rounded-[10px] bg-surface-2 p-4">
            <p className="text-[12.5px] leading-relaxed text-muted">
              Trag die Zonen-Obergrenzen aus deinem Labor-Report ein (Z5 ist alles über der Z4-Obergrenze). Sie ersetzen die aus dem Schwellenpuls abgeleiteten Zonen überall — in den Zonen unten, in der
              Zeit je Zone und in den Zielen auf der Uhr. Feld leer lassen, um für diese Sportart bei den Prozent-Zonen zu bleiben.
            </p>
            {radZuerst ? radZonen : laufZonen}
            {radZuerst ? laufZonen : radZonen}
          </div>
        )}

        <SubmitButton pendingText="Speichert…" className="knopf">
          Speichern
        </SubmitButton>
      </form>
    </div>
  );
}
