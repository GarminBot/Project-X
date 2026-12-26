"use client";

// Schritt 3 — Sportarten. Nichts ist vorausgewaehlt: die Spaltenvorgabe
// "laufsport" ist ein Standard, keine Angabe — genau das hat der Coach im
// Chat als Fakt vorgelesen ("du bist ... Laufsport, Einsteiger"). Eine
// Vorbelegung gibt es nur aus Geraetedaten, und dann steht es dabei.

import { useState } from "react";
import { patchProfil } from "@/lib/actions";
import { speichereAufnahme } from "@/lib/einrichtenActions";
import Navigation from "./Navigation";
import { Kacheln, Pillen, PillenWahl, Quittung, useAktion, useFeld, Vorbelegung, wahlBlockiert, WahlQuittung, type Option } from "./Bausteine";

const ROLLEN: Option[] = [
  { id: "ernsthaft", name: "besser werden" },
  { id: "ausgleich", name: "nur Ausgleich" },
];

export default function SchrittSport({
  sport,
  zweit,
  rollen,
  optionen,
  vorschlag,
}: {
  /** null = noch nicht gewaehlt (Vorgabe zaehlt nicht als Wahl). */
  sport: string | null;
  zweit: string[];
  /** Was er zu seinen Zweitsportarten schon gesagt hat (lib/aufnahme.ts). */
  rollen: Record<string, string>;
  optionen: Option[];
  /** `nennung`: Garmin als Quelle der gezaehlten Einheiten (lib/garminNennung.ts), sonst null. */
  vorschlag: { sport: string; label: string; anzahl: number; nennung: string | null } | null;
}) {
  // Die Wahl gilt erst, wenn sie gespeichert ist: scheitert patchProfil
  // (Funkloch), bleibt "Weiter" gesperrt — sonst ginge es mit der
  // Spaltenvorgabe weiter, und der Coach plante fuer die falsche Sportart.
  const haupt = useFeld<string | null>(sport, (id) => (id ? patchProfil("sport", id) : Promise.resolve({ ok: true })), {
    verzoegerungMs: 0,
  });
  const gewaehlt = haupt.wert;
  const [dazu, setDazu] = useState<string[]>(zweit);
  const zweitQ = useAktion();
  // Ohne die Rolle entsteht kein Plan: «ernsthaft» gibt einer Sportart einen eigenen Aufbau, «Ausgleich» nicht.
  const rollenF = useFeld<Record<string, string>>(rollen, (r) => (Object.keys(r).length > 0 ? speichereAufnahme({ rollen: r }) : Promise.resolve({ ok: true })), {
    verzoegerungMs: 0,
    gleich: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });
  const offen = dazu.filter((id) => !rollenF.wert[id]);
  const nameVon = (id: string) => optionen.find((o) => o.id === id)?.name ?? id;

  function waehle(id: string) {
    haupt.setze(id);
    const rest = dazu.filter((x) => x !== id);
    if (rest.length !== dazu.length) setDazu(rest);
  }

  return (
    <div className="space-y-6">
      {vorschlag && !gewaehlt ? (
        <Vorbelegung nennung={vorschlag.nennung}>
          meist {vorschlag.label} ({vorschlag.anzahl} Einheiten in den letzten 90 Tagen).{" "}
          <button type="button" onClick={() => waehle(vorschlag.sport)} className="underline decoration-hairline underline-offset-2 hover:text-ink">
            Übernehmen
          </button>
        </Vorbelegung>
      ) : null}

      <Kacheln
        label="Hauptsportart"
        spalten={3}
        optionen={optionen}
        wert={gewaehlt}
        onWahl={waehle}
        quittung={<WahlQuittung feld={haupt} />}
        hinweis="Die Hauptsportart trägt die Schlüsseleinheiten. Was du daneben machst, ersetzt lockere Umfänge."
      />

      {gewaehlt ? (
        <Pillen
          label="Dazu noch (Hybrid)"
          optionen={optionen.filter((o) => o.id !== gewaehlt)}
          werte={dazu}
          onUmschalten={(id) => {
            const neu = dazu.includes(id) ? dazu.filter((x) => x !== id) : [...dazu, id];
            setDazu(neu);
            zweitQ.fuehreAus(() => patchProfil("secondarySports", neu));
          }}
          quittung={<Quittung zustand={zweitQ.zustand} text={zweitQ.fehler} />}
          hinweis="Nur, was du regelmässig machst — Vereinstraining zählt, ein Ausflug im Sommer nicht."
        />
      ) : null}

      {gewaehlt && dazu.length > 0 ? (
        <div>
          <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="text-[12.5px] text-muted">Was willst du dort?</span>
            <WahlQuittung feld={rollenF} />
          </div>
          <ul className="divide-y divide-hairline rounded-2xl border border-hairline bg-surface">
            {dazu.map((id) => (
              <li key={id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 py-2">
                <span className="text-[13.5px] text-ink">{nameVon(id)}</span>
                <PillenWahl
                  label={`Was du mit ${nameVon(id)} willst`}
                  optionen={ROLLEN}
                  wert={rollenF.wert[id] ?? null}
                  onWahl={(r) => rollenF.setze({ ...rollenF.jetzt(), [id]: r })}
                />
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <Navigation
        schritt="sport"
        blockiert={
          gewaehlt
            ? wahlBlockiert(haupt) ??
              (offen.length > 0 ? `Sag noch, was du mit ${offen.map(nameVon).join(" und ")} willst.` : dazu.length > 0 ? wahlBlockiert(rollenF) : null)
            : "Wähle zuerst deine Hauptsportart."
        }
      />
    </div>
  );
}
