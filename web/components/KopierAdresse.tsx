"use client";

// Eine Adresse zum Kopieren — fuer die MCP-Adresse auf /ki und den Befehl fuer
// Claude Code. Ohne Zwischenablage-Recht bleibt der Text markierbar stehen.

import { useState } from "react";

export default function KopierAdresse({ text, knopf = "Kopieren" }: { text: string; knopf?: string }) {
  const [kopiert, setKopiert] = useState(false);

  async function kopiere() {
    try {
      await navigator.clipboard.writeText(text);
      setKopiert(true);
      window.setTimeout(() => setKopiert(false), 2200);
    } catch {
      setKopiert(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <code className="min-w-0 flex-1 select-all overflow-x-auto whitespace-nowrap rounded-[10px] border border-hairline bg-surface px-3 py-2 font-mono text-[13px] text-ink">
        {text}
      </code>
      <button type="button" onClick={() => void kopiere()} className="knopf-zweit-klein">
        {kopiert ? "Kopiert" : knopf}
      </button>
    </div>
  );
}
