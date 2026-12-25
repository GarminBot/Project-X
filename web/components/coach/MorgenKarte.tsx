"use client";

// Die Morgen-Karte im Web-Chat (26.09.2026) — dieselben vier Items wie die
// Knoepfe in Telegram (lib/telegramTasten.ts), hier alle vier auf einmal.
// Jeder Tipp speichert sein Item sofort (setzeMorgenItemAction), ohne Modell.
//
// Sie steht unter der Morgennachricht, die danach fragt ([[morgencheck: …]]).
// Ist der Morgen vorbei (morgenKarteOffen), zeigt sie nur noch, was gewaehlt
// wurde — oder gar nichts.
//
// Passt eine Zahl nicht zum Rest, steht die Rueckfrage direkt unter ihrer Zeile
// (R-130, lib/morgenPruefung.ts): derselbe Tipp nochmals bestaetigt sie.

import { useState, useTransition } from "react";
import { setzeMorgenItemAction } from "@/lib/actions";
import { ITEM_MAX, ITEM_MIN, MORGEN_KARTE, morgenZusammenfassung, type MorgenKartenSchluessel, type MorgenStand } from "@/lib/morgenCheck";
import { morgenNachfrage } from "@/lib/morgenPruefung";

const WERTE = Array.from({ length: ITEM_MAX - ITEM_MIN + 1 }, (_, i) => ITEM_MIN + i);

export default function MorgenKarte({ datum, anfang, offen }: { datum: string; anfang: MorgenStand; offen: boolean }) {
  // Der Stand aus der Datenbank — auch, was per Telegram gewaehlt wurde.
  const [stand, setStand] = useState<MorgenStand>(anfang);
  const [fehler, setFehler] = useState<string | null>(null);
  const [laeuft, starte] = useTransition();

  const zusammenfassung = morgenZusammenfassung(stand);
  const nachfrage = stand.nachfrage ?? [];
  // Solange gespeichert wird, bleibt die Karte stehen: erst die Antwort des Servers sagt, ob noch eine Rueckfrage kommt.
  const fertig = !laeuft && nachfrage.length === 0 && MORGEN_KARTE.every((k) => stand[k.schluessel] != null);
  if (fertig || !offen) {
    return zusammenfassung ? <p className="pt-1 text-[12px] text-muted">✓ Notiert: {zusammenfassung}</p> : null;
  }

  function waehle(schluessel: MorgenKartenSchluessel, n: number) {
    // Sofort zeigen, was getippt wurde — der Server bestaetigt danach. Scheitert
    // das Speichern, geht die Anzeige auf den vorherigen Wert zurueck.
    const vorher = stand[schluessel];
    const antwort = nachfrage.includes(schluessel);
    setStand((s) => ({ ...s, [schluessel]: n }));
    starte(async () => {
      setFehler(null);
      const r = await setzeMorgenItemAction(datum, schluessel, n, antwort);
      if (r.ok) {
        setStand((s) => ({ ...s, nachfrage: r.nachfrage }));
      } else {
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
            {nachfrage.includes(k.schluessel) && (
              <p role="status" className="mt-1 text-[12px] leading-snug text-ink">
                {morgenNachfrage(k.schluessel)}
              </p>
            )}
          </div>
        ))}
      </div>
      {fehler ? <p className="mt-1 text-[12px] text-rose-600 dark:text-rose-400">{fehler}</p> : null}
    </div>
  );
}
