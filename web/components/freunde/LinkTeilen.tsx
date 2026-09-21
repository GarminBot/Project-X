"use client";

// Der Einladungslink — kopieren oder direkt per WhatsApp teilen.
//
// Die App verschickt NICHTS (AUFTRAG-TRAININGSPARTNER.md 3.4 und die
// BGH-Begruendung beim Empfehlungsprogramm): der Athlet kopiert den Link und
// verschickt ihn selbst, ueber seinen eigenen Kanal. Der WhatsApp-Knopf
// oeffnet nur den Teilen-Dialog mit vorgeschriebenem Text — abgeschickt wird
// dort, von ihm.

import { useState } from "react";

const LEISE = "inline-flex items-center rounded-full border border-hairline px-4 py-1.5 text-[13px] text-ink transition-colors hover:bg-surface-2";
const KNOPF =
  "inline-flex items-center rounded-full bg-brand px-4 py-1.5 text-[13px] font-medium text-[color:var(--brand-foreground)] transition-transform duration-150 ease-out hover:opacity-90 active:scale-[0.97]";

export default function LinkTeilen({ link, vonName }: { link: string; vonName: string }) {
  const [kopiert, setKopiert] = useState(false);
  const text = `${vonName} möchte mit dir trainieren — nimm die Einladung an, dann zeigt euch Sniixx, an welchen Tagen ein gemeinsames Training passt: ${link}`;

  async function kopiere() {
    try {
      await navigator.clipboard.writeText(link);
      setKopiert(true);
      window.setTimeout(() => setKopiert(false), 2200);
    } catch {
      // Ohne Zwischenablage-Recht bleibt der Link darunter sichtbar.
      setKopiert(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer noopener" className={KNOPF}>
          Per WhatsApp teilen
        </a>
        <button type="button" onClick={() => void kopiere()} className={LEISE}>
          {kopiert ? "Link kopiert" : "Link kopieren"}
        </button>
      </div>
      <p className="break-all text-[12px] text-faint">{link}</p>
    </div>
  );
}
