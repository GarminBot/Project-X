"use client";

// Schritt 5 — das Ziel. Ein Satz als Text, und bei einem Wettkampf Name,
// Datum und Prioritaet — das wird direkt eine Zeile in `races`, denn ohne sie
// greifen weder Taper noch Makrozyklus.

import { useState } from "react";
import { patchProfil } from "@/lib/actions";
import { loescheWettkampf, speichereWettkampf } from "@/lib/einrichtenActions";
import { ZIEL_ARTEN } from "@/lib/einrichten";
import type { SportBeispiele } from "@/lib/sportBeispiele";
import Navigation from "./Navigation";
import { KNOPF_LEISE, KNOPF_PRIMAER } from "./Navigation";
import { FELD, Kacheln, Quittung, useAktion, useFeld, type Option } from "./Bausteine";
import { zielBlockiert } from "@/lib/einrichtenWeiter";

type Rennen = { id: string; name: string; date: string; priority: string };

const PRIO: Option[] = [
  { id: "A", name: "A — Saisonhöhepunkt" },
  { id: "B", name: "B — wichtig" },
  { id: "C", name: "C — Mitnahme" },
];

export default function SchrittZiel({
  goal,
  rennen,
  sportOptionen,
  heute,
  beispiele,
}: {
  goal: string;
  rennen: Rennen[];
  /** Nur bei Hybrid-Athleten: Haupt- und Zweitsportarten zur Auswahl. */
  sportOptionen: Option[];
  heute: string;
  /** Beispiele der gewaehlten Hauptsportart (lib/sportBeispiele.ts) — vorher fest ein 10-km-Ziel und ein Strassenmarathon. */
  beispiele: Pick<SportBeispiele, "wettkampf" | "ziel" | "bestzeit">;
}) {
  const [art, setArt] = useState<string | null>(null);
  // Der Zieltext speichert beim Tippen (nach einer kurzen Pause) und sicher
  // vor dem Weitergehen — nicht erst bei onBlur, das am Handy beim Tipp auf
  // "Weiter" nicht zuverlaessig kommt. "Weiter" haengt am GETIPPTEN Text.
  const ziel = useFeld(goal, (t: string) => patchProfil("goal", t), { gleich: (a, b) => a.trim() === b.trim(), feldId: "e-ziel" });
  const text = ziel.wert;
  const [liste, setListe] = useState<Rennen[]>(rennen);
  const [formOffen, setFormOffen] = useState(false);
  const [name, setName] = useState("");
  const [datum, setDatum] = useState("");
  const [prio, setPrio] = useState<string>("B");
  const [sport, setSport] = useState<string | null>(sportOptionen[0]?.id ?? null);
  const rennenQ = useAktion();

  function speichereText(t: string) {
    ziel.setze(t);
    void ziel.sichere();
  }

  function waehleArt(id: string) {
    setArt(id);
    // Die Bestzeit der eigenen Sportart (ein Radfahrer bekam eine 10-km-Laufbestzeit).
    const vorlage = id === "bestzeit" ? beispiele.bestzeit : (ZIEL_ARTEN.find((a) => a.id === id)?.vorlage ?? "");
    if (id === "wettkampf") setFormOffen(true);
    if (!text.trim() && vorlage) speichereText(vorlage);
  }

  function wettkampfSpeichern() {
    rennenQ.fuehreAus(async () => {
      const r = await speichereWettkampf({ name, date: datum, priority: prio, ...(sport ? { sport } : {}) });
      if (!r.ok) return r;
      setListe((l) => (l.some((x) => x.id === r.id) ? l : [...l, { id: r.id, name: name.trim(), date: datum, priority: prio }]));
      if (!ziel.wert.trim()) speichereText(`${name.trim()} am ${datum.split("-").reverse().join(".")}`);
      setName("");
      setDatum("");
      setFormOffen(false);
      return { ok: true };
    });
  }

  const blockiert = zielBlockiert({ text, rennen: liste.length, formOffen, name, datum });

  return (
    <div className="space-y-6">
      <Kacheln
        label="Worum geht es dir?"
        spalten={2}
        optionen={ZIEL_ARTEN.map((a) => ({ id: a.id, name: a.label }))}
        wert={art}
        onWahl={waehleArt}
      />

      <div>
        <div className="mb-1 flex items-baseline justify-between gap-3">
          <label htmlFor="e-ziel" className="text-[12.5px] text-muted">
            In deinen Worten
          </label>
          <Quittung zustand={ziel.zustand} text={ziel.fehler} />
        </div>
        <textarea
          id="e-ziel"
          rows={2}
          value={text}
          placeholder={`z.B. ${beispiele.ziel}, oder einfach wieder regelmässig trainieren`}
          onChange={(e) => ziel.setze(e.target.value)}
          onBlur={() => void ziel.sichere()}
          className={`${FELD} leading-snug`}
        />
      </div>

      <div className="border-t border-hairline pt-4">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <p className="text-[12.5px] text-muted">Wettkämpfe mit Datum</p>
          {!formOffen ? (
            <button type="button" onClick={() => setFormOffen(true)} className="text-[12.5px] text-muted underline decoration-hairline underline-offset-2 hover:text-ink">
              Wettkampf hinzufügen
            </button>
          ) : null}
        </div>
        {liste.length > 0 ? (
          <ul className="mt-2 divide-y divide-hairline">
            {liste.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 py-2 text-[13.5px]">
                <span>
                  <span className="text-ink">{r.name}</span>
                  <span className="ml-2 text-faint">
                    {r.date.split("-").reverse().join(".")} · Prio {r.priority}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    rennenQ.fuehreAus(
                      () => loescheWettkampf(r.id),
                      (ok) => {
                        if (ok) setListe((l) => l.filter((x) => x.id !== r.id));
                      },
                    )
                  }
                  className="text-[12px] text-faint hover:text-ink"
                >
                  entfernen
                </button>
              </li>
            ))}
          </ul>
        ) : !formOffen ? (
          <p className="mt-1 text-[12.5px] text-faint">Noch keiner. Ein Wettkampf steuert Taper und Aufbau — trag ihn ein, sobald das Datum steht.</p>
        ) : null}

        {formOffen ? (
          <div className="mt-3 space-y-3 rounded-2xl bg-surface border border-hairline px-4 py-4">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder={`Name, z.B. ${beispiele.wettkampf}`} className={FELD} />
            <div className="grid grid-cols-2 gap-3">
              <input type="date" value={datum} min={heute} onChange={(e) => setDatum(e.target.value)} className={FELD} />
              {sportOptionen.length > 1 ? (
                <select value={sport ?? ""} onChange={(e) => setSport(e.target.value)} className={FELD}>
                  {sportOptionen.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              ) : null}
            </div>
            <Kacheln label="Wie wichtig?" spalten={3} optionen={PRIO} wert={prio} onWahl={setPrio} />
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" onClick={wettkampfSpeichern} className={KNOPF_PRIMAER}>
                Eintragen
              </button>
              <button type="button" onClick={() => setFormOffen(false)} className={KNOPF_LEISE}>
                Abbrechen
              </button>
              <Quittung zustand={rennenQ.zustand} text={rennenQ.fehler} />
            </div>
          </div>
        ) : null}
      </div>

      <Navigation schritt="ziel" blockiert={blockiert} />
    </div>
  );
}
