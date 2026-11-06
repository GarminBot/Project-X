"use client";

/**
 * Wettkampfprognose im Verlauf — je Distanz ein Bild (5 km, 10 km,
 * Halbmarathon, Marathon) ueber ein waehlbares Fenster: 1 Woche, 1 Monat,
 * 4 Monate, 6 Monate.
 *
 * Seit dem 06.11.2026 EIN Bild mit Umschalter fuer die Distanz statt vier
 * Bilder untereinander (zusammen rund 1'850 px; Entscheid Fynn: „Ein Diagramm,
 * Umschalter“). Die vier Zeiten stehen als Zahlen darueber. Die anderen drei
 * Bilder bleiben im DOM (hidden), wie bei Reiter.tsx: ein Vorleser liest alle.
 *
 * Die Daten kommen fertig vom Server fuer das laengste Fenster (182 Tage);
 * ein kuerzeres Fenster ist ein Ausschnitt davon — geschnitten wird hier,
 * damit nicht vier Fenster mal vier Bilder im DOM stehen (mit je einer
 * versteckten Tabelle von bis zu 182 Zeilen). Die Detailzeile je Tag wird
 * mitgeschnitten, sie kommt wie bei jeder Zeitreihe fertig vom Server.
 *
 * Je Distanz ein EIGENES Bild statt vier Linien in einem: die Achsen liegen
 * um Faktor zehn auseinander (22 Minuten gegen 4 Stunden), und die
 * Bewegung, um die es geht, sind Sekunden — auf einer gemeinsamen Achse
 * waere jede der vier Linien flach.
 */

import { useState } from "react";
import { PROGNOSE_FENSTER, type PrognoseKey } from "@/lib/prognoseVerlauf";
import Zeitreihe from "./Zeitreihe";

type Reihe = { key: PrognoseKey; label: string; werte: (number | null)[] };

export default function PrognoseVerlauf({
  tage,
  reihen,
  detail,
  wer,
  standard = 1,
}: {
  tage: string[];
  reihen: Reihe[];
  detail: string[];
  /** Wessen Zahl das Bild zeigt ("Garmins Prognose", "Unsere Prognose") — fuer Vorleser und die Tabelle hinter dem Bild. */
  wer: string;
  /** Index in PROGNOSE_FENSTER, mit dem die Ansicht startet (Vorgabe: 1 Monat). */
  standard?: number;
}) {
  const [fenster, setFenster] = useState(Math.min(standard, PROGNOSE_FENSTER.length - 1));
  const [distanz, setDistanz] = useState(0);
  const n = Math.min(PROGNOSE_FENSTER[fenster].tage, tage.length);
  const von = tage.length - n;
  const t = tage.slice(von);
  const d = detail.slice(von);

  const knopf = (aktiv: boolean) =>
    ["rounded-full px-3 py-1 text-[12px] font-medium transition-colors duration-150", aktiv ? "bg-ink text-[color:var(--background)]" : "text-muted hover:text-ink"].join(" ");

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {reihen.length > 1 ? (
          <div role="tablist" aria-label="Distanz" className="inline-flex flex-wrap gap-1 rounded-full border border-hairline p-0.5">
            {reihen.map((r, i) => (
              <button key={r.key} role="tab" type="button" aria-selected={i === distanz} onClick={() => setDistanz(i)} className={knopf(i === distanz)}>
                {r.label}
              </button>
            ))}
          </div>
        ) : null}
        <div role="tablist" aria-label="Zeitraum der Prognose" className="inline-flex flex-wrap gap-1 rounded-full border border-hairline p-0.5">
          {PROGNOSE_FENSTER.map((f, i) => (
            <button key={f.label} role="tab" type="button" aria-selected={i === fenster} onClick={() => setFenster(i)} className={knopf(i === fenster)}>
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div>
        {reihen.map((r, ri) => {
          const w = r.werte.slice(von);
          return (
            <div key={r.key} hidden={ri !== distanz}>

              <Zeitreihe
                tage={t}
                serien={[
                  // Linie plus Punkte: in einem duennen Fenster (einzelne Tage
                  // mit Wert) zeigt eine Linie allein nichts, weil null sie
                  // unterbricht — die Punkte tragen dann den Wert.
                  // `kurz: ""` heisst: am Linienende steht nur die Zeit. Die Distanz
                  // ist die Ueberschrift direkt darueber — zweimal "Halbmarathon"
                  // waere nicht nur doppelt, es liefe auch aus dem Bild.
                  { name: r.label, kurz: "", werte: w, art: "linie", farbe: "brand", format: "dauer", einheit: "", endWert: true, markerWert: true },
                  { name: `${r.label} (Punkte)`, kurz: r.label, werte: w, art: "punkte", farbe: "brand", format: "dauer", einheit: "" },
                ]}
                // Alle vier Bilder mit Platz fuer Stunden: sonst begaenne der
                // Halbmarathon weiter rechts als die 5 km darueber.
                links={{ format: "dauer", stunden: true }}
                detail={d}
                beschreibung={`${wer} ${r.label} je Tag`}
                heute={t.length - 1}
                hoehe={190}
                leer={`In diesem Zeitraum keine Prognose für ${r.label}.`}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
