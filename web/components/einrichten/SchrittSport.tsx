"use client";

// Schritt 3 — Sportarten. Nichts ist vorausgewaehlt: die Spaltenvorgabe
// "laufsport" ist ein Standard, keine Angabe — genau das hat der Coach im
// Chat als Fakt vorgelesen ("du bist ... Laufsport, Einsteiger"). Eine
// Vorbelegung gibt es nur aus Geraetedaten, und dann steht es dabei.

import { useState } from "react";
import { patchProfil } from "@/lib/actions";
import Navigation from "./Navigation";
import { Kacheln, Pillen, Quittung, useAktion, Vorbelegung, type Option } from "./Bausteine";

export default function SchrittSport({
  sport,
  zweit,
  optionen,
  vorschlag,
}: {
  /** null = noch nicht gewaehlt (Vorgabe zaehlt nicht als Wahl). */
  sport: string | null;
  zweit: string[];
  optionen: Option[];
  vorschlag: { sport: string; label: string; anzahl: number } | null;
}) {
  const [gewaehlt, setGewaehlt] = useState<string | null>(sport);
  const [dazu, setDazu] = useState<string[]>(zweit);
  const hauptQ = useAktion();
  const zweitQ = useAktion();

  function waehle(id: string) {
    setGewaehlt(id);
    const rest = dazu.filter((x) => x !== id);
    if (rest.length !== dazu.length) setDazu(rest);
    hauptQ.fuehreAus(() => patchProfil("sport", id));
  }

  return (
    <div className="space-y-6">
      {vorschlag && !gewaehlt ? (
        <Vorbelegung>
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
        quittung={<Quittung zustand={hauptQ.zustand} text={hauptQ.fehler} />}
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

      <Navigation schritt="sport" blockiert={gewaehlt ? null : "Wähle zuerst deine Hauptsportart."} />
    </div>
  );
}
