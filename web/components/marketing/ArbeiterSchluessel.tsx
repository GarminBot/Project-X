"use client";

// Der Schluessel fuer die Claude-Code-Routinen: einmal erzeugt, einmal
// gezeigt. Er kommt aus der Server-Aktion als Rueckgabewert — nicht ueber die
// Adresse (Verlauf, Protokolle) und nicht ein zweites Mal: gespeichert ist
// nur sein SHA-256 (lib/marketing/arbeiter.ts).

import { useActionState, useState } from "react";
import { schluesselErzeugenAction } from "@/lib/marketing/adminActions";

export default function ArbeiterSchluessel({ vorhanden }: { vorhanden: boolean }) {
  const [ergebnis, aktion, laeuft] = useActionState(schluesselErzeugenAction, null);
  const [kopiert, setKopiert] = useState(false);

  async function kopieren(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setKopiert(true);
      setTimeout(() => setKopiert(false), 2000);
    } catch {
      /* Zwischenablage gesperrt — der Schluessel steht zum Markieren da. */
    }
  }

  if (ergebnis && "schluessel" in ergebnis) {
    return (
      <div className="space-y-2 rounded-[10px] border border-hairline bg-surface-2 p-3">
        <p className="text-[12.5px] font-semibold text-ink">Dein neuer Schlüssel — er erscheint nur jetzt:</p>
        <code className="block break-all rounded-[10px] bg-surface px-2.5 py-2 font-mono text-[12.5px] text-ink">{ergebnis.schluessel}</code>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => kopieren(ergebnis.schluessel)} className="knopf-zweit-klein">
            {kopiert ? "Kopiert" : "Kopieren"}
          </button>
          <span className="text-[12px] text-muted">Als „Network Secret“ in die Cloud-Umgebung der Routinen (ANLEITUNG-MARKETING.md, Schritt 11). Nirgends sonst ablegen.</span>
        </div>
      </div>
    );
  }
  return (
    <form action={aktion} className="space-y-2">
      {ergebnis && "fehler" in ergebnis && <p className="text-[12.5px] text-rose-700 dark:text-rose-400">{ergebnis.fehler}</p>}
      <button type="submit" disabled={laeuft} className="knopf-zweit-klein">
        {laeuft ? "…" : vorhanden ? "Neuen Schlüssel erzeugen" : "Schlüssel erzeugen"}
      </button>
      {vorhanden && <p className="text-[12px] text-muted">Der alte gilt danach nicht mehr — die Routinen brauchen dann den neuen.</p>}
    </form>
  );
}
