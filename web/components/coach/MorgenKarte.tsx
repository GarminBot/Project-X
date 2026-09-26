"use client";

// Die Morgen-Karte im Web-Chat (26.09.2026) — dieselben vier Items wie die
// Knoepfe in Telegram (lib/telegramTasten.ts), hier alle vier auf einmal.
// Jeder Tipp speichert sein Item sofort (setzeMorgenItemAction), ohne Modell.
//
// Sie steht unter der Morgennachricht, die danach fragt ([[morgencheck: …]]).
// Ist der Morgen vorbei (morgenKarteOffen), zeigt sie nur noch, was gewaehlt
// wurde — oder gar nichts.

import { useState, useTransition } from "react";
import { setzeMorgenItemAction } from "@/lib/actions";
import { ITEM_MAX, ITEM_MIN, MORGEN_KARTE, morgenZusammenfassung, type MorgenKartenSchluessel, type MorgenStand } from "@/lib/morgenCheck";

const WERTE = Array.from({ length: ITEM_MAX - ITEM_MIN + 1 }, (_, i) => ITEM_MIN + i);

export default function MorgenKarte({ datum, anfang, offen }: { datum: string; anfang: MorgenStand; offen: boolean }) {
  // Der Stand aus der Datenbank — auch, was per Telegram gewaehlt wurde.
  const [stand, setStand] = useState<MorgenStand>(anfang);
  const [fehler, setFehler] = useState<string | null>(null);
  const [laeuft, starte] = useTransition();

  const zusammenfassung = morgenZusammenfassung(stand);
  const fertig = MORGEN_KARTE.every((k) => stand[k.schluessel] != null);
  if (fertig || !offen) {
    return zusammenfassung ? <p className="pt-1 text-[12px] text-muted">✓ Notiert: {zusammenfassung}</p> : null;
  }

  function waehle(schluessel: MorgenKartenSchluessel, n: number) {
    // Sofort zeigen, was getippt wurde — der Server bestaetigt danach. Scheitert
    // das Speichern, geht die Anzeige auf den vorherigen Wert zurueck.
    const vorher = stand[schluessel];
    setStand((s) => ({ ...s, [schluessel]: n }));
    starte(async () => {
      setFehler(null);
      const r = await setzeMorgenItemAction(datum, schluessel, n);
      if (!r.ok) {
        setStand((s) => ({ ...s, [schluessel]: vorher }));
        setFehler(r.text);
      }
    });
  }

  return (
    <div className="w-full max-w-[22rem] pt-1.5" role="group" aria-label="Kurz in Zahlen: wie geht es dir heute?">
      <p className="mb-1.5 text-[12px] text-muted">Kurz in Zahlen, je 1 bis 5</p>
      <div className="space-y-2">
        {MORGEN_KARTE.map((k) => (
          <div key={k.schluessel}>
            <p className="text-[12px] leading-snug text-ink">
              {k.name} <span className="text-faint">{k.skala}</span>
            </p>
            <div className="mt-1 grid grid-cols-5 gap-1" role="group" aria-label={k.name}>
              {WERTE.map((n) => {
                const gewaehlt = stand[k.schluessel] === n;
                return (
                  <button
                    key={n}
                    type="button"
                    disabled={laeuft}
                    onClick={() => waehle(k.schluessel, n)}
                    aria-pressed={gewaehlt}
                    aria-label={`${k.name} ${n}`}
                    className={`tnum h-8 rounded-full border text-[12.5px] transition-colors disabled:opacity-40 ${
                      gewaehlt ? "border-ink text-ink" : "border-hairline text-muted hover:border-rule hover:text-ink"
                    }`}
                  >
                    {n}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      {fehler ? <p className="mt-1 text-[12px] text-rose-600 dark:text-rose-400">{fehler}</p> : null}
    </div>
  );
}
