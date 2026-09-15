"use client";

import { useState } from "react";
import { Abschnitt, Kennzahlen } from "@/components/analytics/klartext/Rahmen";
import {
  EIN_RM_MAX_WDH,
  KRAFT_BEREICHE,
  MONOTONIE_WARNUNG,
  MX_RENNEN_FAKTOR,
  einRm,
  lastFuerWdh,
  parseDezimal,
  sessionRpe,
  sessionRpeSumme,
  sprintserie,
  wochenlast,
  type RpeEinheit,
} from "@/lib/werkzeuge";
import { Feld, Fussnote, Hinweistext, eingabe } from "./Rechner";

/**
 * Belastungs-Rechner ohne Uhr: Session-RPE (5.3, R-20), Wochenlast nach
 * Foster (dieselbe Rechnung wie unter Analyse), 1RM (KPI Fitness) und
 * wiederholte Sprints (KPI Fussball).
 */

const RPE_HILFE = "1 = ganz locker, 10 = maximal — wie anstrengend war die GANZE Einheit, 30 Minuten danach beurteilt.";

/**
 * Session-RPE. Mit `motos` lassen sich mehrere Einheiten desselben Tages
 * summieren (16.4.2: der MX-Tag besteht aus mehreren Motos, nicht einer
 * Einzeleinheit), mit `rennen` zaehlt ein Rennen mit dem 16.4.3-Aufschlag.
 */
export function SessionRpeRechner({ motos, rennen, titel }: { motos: boolean; rennen: boolean; titel?: string }) {
  const [zeilen, setZeilen] = useState<{ rpe: string; min: string; rennen: boolean }[]>([{ rpe: "7", min: "60", rennen: false }]);

  const einheiten: RpeEinheit[] = zeilen
    .map((z) => ({ rpe: parseDezimal(z.rpe) ?? 0, minuten: parseDezimal(z.min) ?? 0, rennen: z.rennen }))
    .filter((e) => e.rpe >= 1 && e.rpe <= 10 && e.minuten > 0);
  const summe = sessionRpeSumme(einheiten);

  const setze = (i: number, patch: Partial<{ rpe: string; min: string; rennen: boolean }>) =>
    setZeilen((alt) => alt.map((z, j) => (j === i ? { ...z, ...patch } : z)));

  return (
    <Abschnitt
      id="session-rpe"
      titel={titel ?? "Belastung einer Einheit"}
      satz={
        motos
          ? "Session-RPE je Moto, für den Tag summiert — bei MX ist das die Steuergrösse, nicht der Puls (9.3)."
          : "Session-RPE nach Foster: Anstrengung mal Dauer. Die Belastungszahl, die ohne Uhr funktioniert und bei Spielformen gleichrangig zur Herzfrequenz gilt."
      }
    >
      <div className="space-y-3">
        {zeilen.map((z, i) => (
          <div key={i} className="grid gap-4 sm:grid-cols-3">
            <Feld label={motos ? `Moto ${i + 1} · RPE` : "RPE (1–10)"} hilfe={i === 0 ? RPE_HILFE : undefined}>
              <input value={z.rpe} onChange={(e) => setze(i, { rpe: e.target.value })} inputMode="decimal" className={eingabe} />
            </Feld>
            <Feld label="Dauer in Minuten">
              <input value={z.min} onChange={(e) => setze(i, { min: e.target.value })} inputMode="numeric" className={eingabe} />
            </Feld>
            {rennen ? (
              <label className="flex items-center gap-2 self-end pb-2 text-[13px] text-ink">
                <input type="checkbox" checked={z.rennen} onChange={(e) => setze(i, { rennen: e.target.checked })} className="h-4 w-4 accent-[color:var(--brand)]" />
                Rennen (+{Math.round((MX_RENNEN_FAKTOR.mitte - 1) * 100)} %)
              </label>
            ) : null}
          </div>
        ))}
        {motos ? (
          <div className="flex gap-3 text-[12.5px]">
            <button type="button" onClick={() => setZeilen((a) => [...a, { rpe: "7", min: "30", rennen: false }])} className="text-brand hover:underline">
              + Moto
            </button>
            {zeilen.length > 1 ? (
              <button type="button" onClick={() => setZeilen((a) => a.slice(0, -1))} className="text-muted hover:text-ink">
                letzte entfernen
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
      <div className="mt-5">
        {einheiten.length > 0 ? (
          <Kennzahlen
            zellen={[
              { label: motos ? "Tageslast" : "Belastung", wert: String(summe), notiz: "RPE × Minuten" },
              ...(motos && einheiten.length > 1
                ? einheiten.map((e, i) => ({ label: `Moto ${i + 1}`, wert: String(sessionRpe(e)), notiz: e.rennen ? "Rennen" : undefined }))
                : []),
            ]}
          />
        ) : (
          <Hinweistext>RPE zwischen 1 und 10 und eine Dauer eingeben.</Hinweistext>
        )}
        <Fussnote>
          {rennen
            ? `Ein Rennen zählt mit +${Math.round((MX_RENNEN_FAKTOR.min - 1) * 100)}–${Math.round((MX_RENNEN_FAKTOR.max - 1) * 100)} % (16.4.3, gerechnet wird die Mitte) — Renntempo, Vollgas-Anteile, Überholmanöver. Eine Startannahme, keine belegte Formel; sie wird mit echten Daten kalibriert.`
            : "Für Krafttraining und Spielformen ist das die Belastungszahl, die in Trainingslast und Verletzungsrisiko einfliesst — dieselbe, die der Coach nach dem Training erfragt."}
        </Fussnote>
      </div>
    </Abschnitt>
  );
}

const TAGE = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];

/** Sieben Tageslasten -> Wochenlast, Monotonie, Strain (Foster). */
export function WochenlastRechner() {
  const [tage, setTage] = useState(["420", "0", "360", "0", "480", "600", "0"]);
  const werte = tage.map((t) => Math.max(0, parseDezimal(t) ?? 0));
  const erg = wochenlast(werte);
  const eintoenig = erg.monotonie != null && erg.monotonie > MONOTONIE_WARNUNG;

  return (
    <Abschnitt
      id="wochenlast"
      titel="Wochenlast"
      satz="Die Tageslasten einer Woche (RPE × Minuten) ergeben Wochenlast, Monotonie und Strain — dieselbe Rechnung wie die Belastungs-Balance unter Analyse."
    >
      <div className="grid grid-cols-4 gap-3 sm:grid-cols-7">
        {TAGE.map((t, i) => (
          <Feld key={t} label={t}>
            <input
              value={tage[i]}
              onChange={(e) => setTage((alt) => alt.map((v, j) => (j === i ? e.target.value : v)))}
              inputMode="numeric"
              className={eingabe}
            />
          </Feld>
        ))}
      </div>
      <div className="mt-5">
        {erg.wochenlast > 0 ? (
          <Kennzahlen
            zellen={[
              { label: "Wochenlast", wert: erg.wochenlast.toLocaleString("de-CH"), notiz: `${erg.tageMitLast} Tage mit Last` },
              {
                label: "Monotonie",
                wert: erg.monotonie != null ? erg.monotonie.toFixed(2) : null,
                leerGrund: "braucht Tage mit und ohne Last",
                ton: eintoenig ? "warn" : null,
                notiz: erg.monotonie == null ? null : eintoenig ? "jeden Tag ähnlich viel — Ruhetage fehlen" : "Wechsel von Last und Ruhe",
              },
              { label: "Strain", wert: erg.strain != null ? erg.strain.toLocaleString("de-CH") : null, leerGrund: "kein Wert", notiz: "Wochenlast × Monotonie" },
            ]}
          />
        ) : (
          <Hinweistext>Mindestens einen Tag mit Last eingeben — Belastung einer Einheit = RPE × Minuten.</Hinweistext>
        )}
        <Fussnote>
          Monotonie über {MONOTONIE_WARNUNG} heisst: die Woche hat keinen Rhythmus. Foster fand das Risiko nicht in der Höhe der Last, sondern in ihrer Gleichförmigkeit — zwei harte Tage und echte Ruhetage sind besser als sieben mittlere.
        </Fussnote>
      </div>
    </Abschnitt>
  );
}

/** 1RM-Schaetzung und daraus die Lasten fuer die Bereiche aus dem Dokument. */
export function EinRmRechner() {
  const [gewicht, setGewicht] = useState("80");
  const [wdh, setWdh] = useState("5");
  const g = parseDezimal(gewicht);
  const w = parseInt(wdh, 10);
  const erg = g != null && !Number.isNaN(w) ? einRm(g, w) : null;

  return (
    <Abschnitt
      id="ein-rm"
      titel="1RM und Trainingslasten"
      satz="Aus einem sauberen Satz das geschätzte Maximum — und daraus die Last für die Wiederholungsbereiche, die das Dokument vorsieht."
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Feld label="Gewicht in kg" hilfe="ein Satz bis nahe ans Ende, saubere Technik">
          <input value={gewicht} onChange={(e) => setGewicht(e.target.value)} inputMode="decimal" className={eingabe} />
        </Feld>
        <Feld label="Wiederholungen" hilfe={`1 bis ${EIN_RM_MAX_WDH} — darüber laufen die Formeln auseinander`}>
          <input value={wdh} onChange={(e) => setWdh(e.target.value)} inputMode="numeric" className={eingabe} />
        </Feld>
      </div>
      <div className="mt-5">
        {erg ? (
          <>
            <Kennzahlen
              zellen={[
                { label: "1RM geschätzt", wert: String(Math.round(erg.mittel)), einheit: "kg", notiz: `Epley ${Math.round(erg.epley)}, Brzycki ${Math.round(erg.brzycki)}` },
                ...KRAFT_BEREICHE.map((b) => ({
                  label: b.name,
                  wert: `${Math.round(lastFuerWdh(erg.mittel, b.wdh[1]))}–${Math.round(lastFuerWdh(erg.mittel, b.wdh[0]))}`,
                  einheit: "kg",
                  notiz: `${b.wdh[0]}–${b.wdh[1]} Wdh`,
                })),
              ]}
            />
            <Fussnote>
              Maximalkraft nach 8.1 (3–6 Wdh, volle Pausen), Basis/Technik nach 16.5.4 (6–8 Wdh). Alle Zahlen sind Planwerte: geht der letzte Satz nicht mit sauberer Technik durch, bleibt das Gewicht eine Woche stehen.
            </Fussnote>
          </>
        ) : (
          <Hinweistext>Gewicht und 1 bis {EIN_RM_MAX_WDH} Wiederholungen eingeben.</Hinweistext>
        )}
      </div>
    </Abschnitt>
  );
}

/** Wiederholte Sprints: Bestzeit, Mittel, Abfall — der KPI "wiederholbare Sprintzeit". */
export function SprintRechner() {
  const [text, setText] = useState("4.21 4.25 4.28 4.34 4.41 4.47");
  const zeiten = text
    .split(/[\s,;]+/)
    .map((t) => parseDezimal(t))
    .filter((t): t is number => t != null && t > 0);
  const erg = sprintserie(zeiten);

  return (
    <Abschnitt
      id="sprints"
      titel="Wiederholte Sprints"
      satz="Sechs bis zehn Sprints mit kurzer Pause: Bestzeit, Schnitt und wie stark du über die Serie abfällst."
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Feld label="Sprintzeiten in Sekunden" hilfe="mit Leerzeichen getrennt, in der gelaufenen Reihenfolge">
          <input value={text} onChange={(e) => setText(e.target.value)} className={eingabe} />
        </Feld>
      </div>
      <div className="mt-5">
        {erg ? (
          <Kennzahlen
            zellen={[
              { label: "Bestzeit", wert: erg.beste.toFixed(2), einheit: "s" },
              { label: "Schnitt", wert: erg.mittel.toFixed(2), einheit: "s", notiz: `${erg.n} Sprints` },
              { label: "Abfall", wert: erg.abfallPct.toFixed(1), einheit: "%", ton: erg.abfallPct > 8 ? "warn" : null, notiz: "Schnitt gegen Bestzeit" },
              { label: "Letzter", wert: erg.letzte.toFixed(2), einheit: "s" },
            ]}
          />
        ) : (
          <Hinweistext>Mindestens drei Zeiten eingeben, z.B. 4.21 4.25 4.28.</Hinweistext>
        )}
        <Fussnote>
          Der Abfall ist der Anteil, den die Serie über der Bestzeit liegt — er zeigt, ob du schnell bleibst, wenn es mehrmals hintereinander geht. Immer gleiche Strecke, gleiche Pause, gleicher Belag, sonst vergleichst du Bedingungen statt Form.
        </Fussnote>
      </div>
    </Abschnitt>
  );
}
