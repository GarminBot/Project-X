"use client";

// «Strecke auf die Uhr»: der Knopf an der Strecke eines Wettkampfs (/plan) und
// an der Spur einer Einheit (Dashboard). Wohin sie geht und was dabei
// schiefgehen kann, steht in lib/garminStrecke.ts.
import { useState } from "react";

type Antwort = { ok: boolean; text: string };

export function StreckeAufUhr({ senden }: { senden: () => Promise<Antwort> }) {
  const [laeuft, setLaeuft] = useState(false);
  const [antwort, setAntwort] = useState<Antwort | null>(null);

  async function schicke() {
    setLaeuft(true);
    setAntwort(null);
    try {
      setAntwort(await senden());
    } catch {
      setAntwort({ ok: false, text: "Keine Verbindung — nochmal versuchen." });
    } finally {
      setLaeuft(false);
    }
  }

  return (
    <div className="mt-2">
      <button type="button" className="knopf-zweit-klein" disabled={laeuft} onClick={() => void schicke()}>
        {laeuft ? "Wird geschickt…" : "Strecke auf die Uhr"}
      </button>
      {antwort && (
        <p role="status" className={`mt-2 text-xs ${antwort.ok ? "text-muted" : "text-amber-700 dark:text-amber-400"}`}>
          {antwort.text}
        </p>
      )}
    </div>
  );
}
