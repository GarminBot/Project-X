"use client";

// Schritt 6 — Wochenstunden und feste Termine.
//
// Die Stunden sind ein Budget fuer den Coach ("bestimm du das" = 0). Das
// Raster ist das Wochenskelett (R-35): ein Ruhetag oder ein fester Termin an
// einem Wochentag gilt in JEDER kuenftigen Woche — die Lektion vom Social
// Ride, der nach einer Woche aus dem Plan gefallen war, weil er nur als
// Kalendertag eingetragen war.

import { useState } from "react";
import { patchProfil } from "@/lib/actions";
import { speichereSkelett } from "@/lib/einrichtenActions";
import { STUNDEN_OPTIONEN, TAG_NAMEN, type RasterTag } from "@/lib/einrichten";
import Navigation from "./Navigation";
import type { Tageszeit, ZeitWahl } from "@/lib/aufnahmeFormular";
import { FELD, Kacheln, PillenWahl, Quittung, useFeld, wahlBlockiert, WahlQuittung } from "./Bausteine";

const ARTEN: { id: RasterTag["art"]; name: string }[] = [
  { id: "frei", name: "frei" },
  { id: "ruhe", name: "Ruhetag" },
  { id: "fix", name: "fester Termin" },
];

const ZEITEN: { id: Tageszeit; name: string }[] = [
  { id: "egal", name: "egal" },
  { id: "morgens", name: "morgens" },
  { id: "mittags", name: "mittags" },
  { id: "abends", name: "abends" },
];

export default function SchrittZeit({ stundenId, raster, zeiten }: { stundenId: string | null; raster: RasterTag[]; zeiten: ZeitWahl }) {
  // Die Stunden gelten erst, wenn sie gespeichert sind (Funkloch: "Weiter" bleibt gesperrt).
  const stundenF = useFeld<string | null>(stundenId, (id) => (id ? patchProfil("weeklyGoalHours", id) : Promise.resolve({ ok: true })), {
    verzoegerungMs: 0,
  });
  const stunden = stundenF.wert;
  // Das Raster speichert gesammelt, 600 ms nach der letzten Aenderung — beim
  // Tippen eines Hinweises soll nicht jeder Buchstabe eine Aktion sein — und
  // sicher vor dem Weitergehen. Vorher loeschte der Wechsel zum naechsten
  // Schritt den wartenden Timer: wer den Termin tippte und gleich auf
  // "Weiter" tippte, hatte ihn nicht im Skelett.
  // Die Tageszeit gehoert dazu: wird ein Tag zum Ruhetag, faellt seine Uhrzeit weg.
  const rasterF = useFeld<{ tage: RasterTag[]; zeiten: ZeitWahl }>({ tage: raster, zeiten }, (t) => speichereSkelett(t.tage, t.zeiten), {
    gleich: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });
  const { tage, zeiten: wahl } = rasterF.wert;
  const [einzeln, setEinzeln] = useState(Object.keys(zeiten.anders).length > 0);

  const setze = (tag: RasterTag["tag"], patch: Partial<RasterTag>) => {
    const jetzt = rasterF.jetzt();
    rasterF.setze({ ...jetzt, tage: jetzt.tage.map((x) => (x.tag === tag ? { ...x, ...patch } : x)) });
  };
  const setzeZeit = (tag: RasterTag["tag"] | null, z: Tageszeit) => {
    const jetzt = rasterF.jetzt();
    if (tag == null) return rasterF.setze({ ...jetzt, zeiten: { ...jetzt.zeiten, meist: z } });
    const anders = { ...jetzt.zeiten.anders, [tag]: z };
    if (z === jetzt.zeiten.meist) delete anders[tag];
    rasterF.setze({ ...jetzt, zeiten: { ...jetzt.zeiten, anders } });
  };

  return (
    <div className="space-y-6">
      <Kacheln
        label="Wie viel Zeit hast du pro Woche fürs Training?"
        spalten={3}
        optionen={STUNDEN_OPTIONEN.map((o) => ({ id: o.id, name: o.label }))}
        wert={stunden}
        onWahl={(id) => stundenF.setze(id)}
        quittung={<WahlQuittung feld={stundenF} />}
        hinweis="Ein Rahmen, kein Soll. Dein Coach plant hinein und sagt dir, wenn dein Ziel mehr bräuchte."
      />

      <div>
        <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-3">
          <span className="text-[12.5px] text-muted">Feste Tage — Vereinstraining, Kurs, Familie, dein fester Ruhetag</span>
          <Quittung zustand={rasterF.zustand} text={rasterF.fehler} />
        </div>
        <ul className="divide-y divide-hairline rounded-2xl bg-surface border border-hairline">
          {tage.map((t) => (
            <li key={t.tag} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
              <span className="w-24 text-[13.5px] text-ink">{TAG_NAMEN[t.tag]}</span>
              <div className="flex gap-1" role="radiogroup" aria-label={TAG_NAMEN[t.tag]}>
                {ARTEN.map((a) => {
                  const aktiv = t.art === a.id;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      role="radio"
                      aria-checked={aktiv}
                      onClick={() => setze(t.tag, { art: a.id, ...(a.id !== "fix" ? { hinweis: undefined } : {}) })}
                      className={[
                        "rounded-full border px-2.5 py-1 text-[12.5px] transition-colors",
                        aktiv
                          ? "border-[color:var(--brand-line)] bg-[color:var(--brand-tint)] font-medium text-ink"
                          : "border-hairline text-muted hover:border-rule",
                      ].join(" ")}
                    >
                      {a.name}
                    </button>
                  );
                })}
              </div>
              {t.art === "fix" ? (
                <input
                  value={t.hinweis ?? ""}
                  onChange={(e) => setze(t.tag, { hinweis: e.target.value })}
                  placeholder="Was? z.B. Vereinstraining 19:30"
                  aria-label={`Fester Termin am ${TAG_NAMEN[t.tag]}`}
                  className={`${FELD} min-w-[12rem] flex-1 py-1 text-[13px]`}
                />
              ) : null}
            </li>
          ))}
        </ul>
        <p className="mt-2 max-w-[80ch] text-[11.5px] leading-snug text-faint">
          Ein fester Termin steht in jeder Woche wieder im Plan und wird nie verschoben. Alles, was hier frei bleibt,
          plant dein Coach.
        </p>
      </div>

      <div>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <span className="text-[12.5px] text-muted">Wann trainierst du?</span>
          <PillenWahl label="Tageszeit" optionen={ZEITEN} wert={wahl.meist} onWahl={(z) => setzeZeit(null, z as Tageszeit)} />
        </div>
        {einzeln ? (
          <ul className="mt-2 divide-y divide-hairline rounded-2xl border border-hairline bg-surface">
            {tage
              .filter((t) => t.art === "frei")
              .map((t) => (
                <li key={t.tag} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 py-2">
                  <span className="text-[13.5px] text-ink">{TAG_NAMEN[t.tag]}</span>
                  <PillenWahl
                    label={`Tageszeit am ${TAG_NAMEN[t.tag]}`}
                    optionen={ZEITEN}
                    wert={wahl.anders[t.tag] ?? wahl.meist}
                    onWahl={(z) => setzeZeit(t.tag, z as Tageszeit)}
                  />
                </li>
              ))}
          </ul>
        ) : (
          <button type="button" onClick={() => setEinzeln(true)} className="mt-2 text-[12.5px] text-muted underline decoration-hairline underline-offset-[3px] hover:text-ink">
            An einzelnen Tagen anders
          </button>
        )}
      </div>

      <Navigation schritt="zeit" blockiert={stunden ? wahlBlockiert(stundenF) : "Wähle, wie viel Zeit du pro Woche hast."} />
    </div>
  );
}
