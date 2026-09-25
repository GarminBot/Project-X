"use client";

import { useState } from "react";
import { Abschnitt, Kennzahlen } from "@/components/analytics/klartext/Rahmen";
import { HYROX_RENNGEWICHTE, type HyroxDivision } from "@/lib/hyrox";
import {
  HYROX_RUN_SPREIZUNG_ZIEL_SEK,
  HYROX_STATIONEN,
  UEBER_RENNGEWICHT_PCT,
  fmtZeit,
  hyroxDiagnose,
  parseDezimal,
  parseZeit,
  ueberRenngewicht,
} from "@/lib/werkzeuge";
import { Feld, Fussnote, Hinweistext, eingabe } from "./Rechner";

/**
 * Hyrox: Renn-Split-Diagnostik (16.5.1, 16.5.5) und die Renngewichte je
 * Division mit dem Ueber-Renngewicht-Prinzip (16.5.4). Die Tabelle ist
 * dieselbe, die der Coach im Kontext bekommt (lib/hyrox.ts).
 */

const RUN_START = ["4:35", "4:40", "4:42", "4:48", "4:55", "5:02", "5:08", "5:15"];
const STATION_START = ["4:10", "3:05", "4:40", "4:30", "4:20", "2:15", "5:10", "6:30"];

export function HyroxSplitsRechner() {
  const [runs, setRuns] = useState(RUN_START);
  const [stationen, setStationen] = useState(STATION_START);
  const [rox, setRox] = useState("5:30");

  const runsSek = runs.map((r) => parseZeit(r));
  const stSek = stationen.map((s) => parseZeit(s));
  const roxSek = parseZeit(rox);
  const alle = runsSek.every((s): s is number => s != null) && stSek.every((s): s is number => s != null) && roxSek != null;
  const erg = alle ? hyroxDiagnose(runsSek as number[], stSek as number[], roxSek!) : null;

  return (
    <Abschnitt
      id="hyrox-splits"
      titel="Renn-Splits"
      satz="Wo die Zeit liegt: acht Läufe, acht Stationen, Roxzone. Daraus folgt, ob dein Plan ein Kraftplan mit Laufanteil ist — oder umgekehrt."
    >
      <p className="mb-2 text-[12.5px] text-muted">Läufe (je 1 km, mm:ss)</p>
      <div className="grid grid-cols-4 gap-3 sm:grid-cols-8">
        {runs.map((r, i) => (
          <Feld key={i} label={`Run ${i + 1}`}>
            <input value={r} onChange={(e) => setRuns((a) => a.map((v, j) => (j === i ? e.target.value : v)))} className={eingabe} />
          </Feld>
        ))}
      </div>
      <p className="mb-2 mt-4 text-[12.5px] text-muted">Stationen (mm:ss)</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stationen.map((s, i) => (
          <Feld key={HYROX_STATIONEN[i]} label={HYROX_STATIONEN[i]}>
            <input value={s} onChange={(e) => setStationen((a) => a.map((v, j) => (j === i ? e.target.value : v)))} className={eingabe} />
          </Feld>
        ))}
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-4">
        <Feld label="Roxzone gesamt" hilfe="alle Wechsel zusammen">
          <input value={rox} onChange={(e) => setRox(e.target.value)} className={eingabe} />
        </Feld>
      </div>
      <div className="mt-5">
        {erg ? (
          <>
            <Kennzahlen
              zellen={[
                { label: "Gesamt", wert: fmtZeit(erg.gesamtSek) },
                { label: "Laufen", wert: fmtZeit(erg.laufenSek), notiz: `${erg.laufAnteilPct.toFixed(0)} %` },
                { label: "Stationen", wert: fmtZeit(erg.stationenSek), notiz: `${erg.stationsAnteilPct.toFixed(0)} %` },
                { label: "Roxzone", wert: fmtZeit(erg.roxzoneSek), notiz: "Ablauf, keine Fitness" },
                {
                  label: "Run-Spreizung",
                  wert: String(erg.runSpreizungSek),
                  einheit: "s",
                  ton: erg.runSpreizungSek > HYROX_RUN_SPREIZUNG_ZIEL_SEK ? "warn" : "gut",
                  notiz: `Run ${erg.schnellsteRun} bis Run ${erg.langsamsteRun}, Ziel ≤ ${HYROX_RUN_SPREIZUNG_ZIEL_SEK} s`,
                },
              ]}
            />
            <p className="mt-4 max-w-[80ch] text-[13.5px] text-ink">{erg.lesart}</p>
            <p className="mt-1 text-[12.5px] text-muted">
              Die meiste Zeit liegt in: {erg.groessteStationen.map((s) => `${s.name} (${fmtZeit(s.sek)})`).join(", ")}.
            </p>
          </>
        ) : (
          <Hinweistext>Alle Zeiten als mm:ss eingeben.</Hinweistext>
        )}
        <Fussnote>
          Run 1 wird bewusst gedeckelt — „fühlt sich zu langsam an, das ist genau richtig“ (16.5.5). Eine Spreizung über {HYROX_RUN_SPREIZUNG_ZIEL_SEK} Sekunden ist verschenktes Pacing, nicht fehlende Form. Stärken bekommen Erhaltungsdosis, die Zeit geht in die schwächste Komponente (R-43).
        </Fussnote>
      </div>
    </Abschnitt>
  );
}

export function HyroxGewichteRechner({ geschlecht, divisionStart }: { geschlecht: "m" | "w" | null; divisionStart: HyroxDivision | null }) {
  const [division, setDivision] = useState<HyroxDivision>(divisionStart ?? "open");
  const [sex, setSex] = useState<"m" | "w">(geschlecht ?? "m");
  const [sled, setSled] = useState("");

  const key = sex === "w" ? (division === "pro" ? "wp" : "wo") : division === "pro" ? "mp" : "mo";
  const push = HYROX_RENNGEWICHTE.stationen.find((s) => s.name === "Sled Push");
  const rennKg = push ? push[key] : 0;
  const training = parseDezimal(sled);
  const ueber = training != null ? ueberRenngewicht(training, rennKg) : null;

  return (
    <Abschnitt
      id="hyrox-gewichte"
      titel="Renngewichte"
      meta={`Stand ${HYROX_RENNGEWICHTE.stand}`}
      satz="Die Stationsvorgaben deiner Division — und ob dein Trainingsgewicht am Sled genug darüber liegt, damit das Renngewicht am Wettkampftag submaximal ist."
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <Feld label="Division" hilfe={divisionStart ? "aus deinem Profil" : "im Profil nicht hinterlegt"}>
          <select value={division} onChange={(e) => setDivision(e.target.value as HyroxDivision)} className={eingabe}>
            <option value="open">Open</option>
            <option value="pro">Pro</option>
          </select>
        </Feld>
        <Feld label="Kategorie" hilfe={geschlecht ? "aus deinem Profil" : "im Profil nicht hinterlegt"}>
          <select value={sex} onChange={(e) => setSex(e.target.value as "m" | "w")} className={eingabe}>
            <option value="m">Männer</option>
            <option value="w">Frauen</option>
          </select>
        </Feld>
        <Feld label="Dein Sled Push im Training" hilfe="kg inkl. Schlitten">
          <input value={sled} onChange={(e) => setSled(e.target.value)} inputMode="decimal" className={eingabe} placeholder={`z.B. ${Math.round(rennKg * 1.15)}`} />
        </Feld>
      </div>
      <div className="mt-5">
        <ol className="divide-y divide-hairline border-t border-hairline">
          {HYROX_RENNGEWICHTE.stationen.map((s) => (
            <li key={s.name} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-2">
              <span className="text-[13.5px] text-ink">{s.name}</span>
              <span className="tnum font-[family-name:var(--font-display)] text-[16px] font-semibold text-ink">
                {s[key]}
                <span className="ml-1 text-[12px] font-normal text-muted">{s.einheit}</span>
              </span>
            </li>
          ))}
        </ol>
        {ueber ? (
          <div className="mt-4">
            <Kennzahlen
              zellen={[
                {
                  label: "Über Renngewicht",
                  wert: `${ueber.pct > 0 ? "+" : ""}${ueber.pct.toFixed(0)}`,
                  einheit: "%",
                  ton: ueber.imKorridor ? "gut" : ueber.pct < UEBER_RENNGEWICHT_PCT.min ? "warn" : null,
                  notiz: ueber.imKorridor
                    ? "im Korridor"
                    : ueber.pct < UEBER_RENNGEWICHT_PCT.min
                      ? `Ziel +${UEBER_RENNGEWICHT_PCT.min}–${UEBER_RENNGEWICHT_PCT.max} %`
                      : "mehr als nötig",
                },
              ]}
            />
          </div>
        ) : null}
        <Fussnote>
          Über-Renngewicht-Prinzip (16.5.4): Referenz Sled Push 170–180 kg bei 152 kg Renngewicht, also +{UEBER_RENNGEWICHT_PCT.min}–{UEBER_RENNGEWICHT_PCT.max} %. Deload heisst Sätze halbieren, Gewichte halten — nicht Gewichte senken.
        </Fussnote>
      </div>
    </Abschnitt>
  );
}
