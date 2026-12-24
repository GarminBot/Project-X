"use client";

// Die Skala nach dem Training im Web-Chat — dieselbe wie die Knoepfe in
// Telegram (lib/telegramTasten.ts), Entscheid vom 25.09.2026: in beiden
// Kanaelen gleich. Ein Tipp schreibt die Zahl direkt an die Einheit
// (bewerteEinheitAction), ohne Modell.
//
// Sie steht unter der Nachricht, die danach fragt — auch weiter oben im
// Verlauf. Anders als die Antwort-Chips, die nur fuer die juengste Nachricht
// gelten: das Empfinden gehoert zu EINER Einheit, nicht zum Gespraech.

import { useState, useTransition } from "react";
import { bewerteEinheitAction } from "@/lib/actions";
import { RPE_HINWEIS, RPE_MAX, RPE_MIN, rpeBestaetigung } from "@/lib/rpeSkala";

const WERTE = Array.from({ length: RPE_MAX - RPE_MIN + 1 }, (_, i) => RPE_MIN + i);

export default function RpeSkala({
  activityId,
  anfang,
  offen = false,
  schonGefragt = false,
}: {
  activityId: string;
  anfang: number | null;
  offen?: boolean;
  /** Fragt die Nachricht darueber schon nach der Anstrengung? Dann steht hier nur, was die Zahlen heissen. */
  schonGefragt?: boolean;
}) {
  // Der Stand aus der Datenbank — auch, wenn per Telegram oder von der Uhr gewaehlt.
  const [wert, setWert] = useState<number | null>(anfang);
  // Passt die Zahl nicht zum Puls, bleibt die Skala einmal stehen und fragt nach (lib/rpePruefung.ts).
  const [frage, setFrage] = useState<string | null>(offen && anfang != null ? `Eingetragen ist ${anfang} von 10. Stimmt die Zahl?` : null);
  const [fehler, setFehler] = useState<string | null>(null);
  const [laeuft, starte] = useTransition();

  if (wert != null && !frage) {
    return <p className="pt-1 text-[12px] text-muted">✓ {rpeBestaetigung(wert)}</p>;
  }

  function waehle(n: number) {
    starte(async () => {
      setFehler(null);
      const r = await bewerteEinheitAction(activityId, n);
      if (r.ok) {
        setWert(n);
        setFrage(r.rueckfrage ?? null);
      } else setFehler(r.text);
    });
  }

  return (
    <div className="w-full max-w-[20rem] pt-1.5" role="group" aria-label="Wie anstrengend war es?">
      <p className="mb-1.5 text-[12px] text-muted" aria-live="polite">
        {frage ?? (schonGefragt ? null : "Wie anstrengend war es?")} <span className="text-faint">{RPE_HINWEIS}</span>
      </p>
      <div className="grid grid-cols-10 gap-1">
        {WERTE.map((n) => (
          <button
            key={n}
            type="button"
            disabled={laeuft}
            onClick={() => waehle(n)}
            aria-label={`${n} von 10`}
            aria-pressed={n === wert}
            className={`tnum h-8 rounded-full border text-[12.5px] transition-colors hover:border-rule hover:text-ink disabled:opacity-40 ${
              n === wert ? "border-rule text-ink" : "border-hairline text-muted"
            }`}
          >
            {n}
          </button>
        ))}
      </div>
      {fehler ? <p className="mt-1 text-[12px] text-rose-600 dark:text-rose-400">{fehler}</p> : null}
    </div>
  );
}
