"use client";

// Die zwei Fragen zur Herkunft bei der Registrierung — per E-Mail
// (LoginFormular) und per Google (WillkommenForm) dieselben.
//
// 1. „Wie hast du von Sniixx erfahren?“ — freiwillig, vorausgewaehlt ist
//    nichts. Fuer Mundpropaganda, Runclubs und die Strava-Signatur ist das die
//    einzige Quelle; keine davon hinterlaesst eine Klick-ID.
// 2. Die Einwilligung zur Rueckmeldung an Google/Meta — NUR, wenn jemand ueber
//    eine Anzeige kam (die Seite prueft das am Herkunfts-Cookie). Nie
//    vorausgewaehlt; ohne Haekchen erfaehrt die Plattform nichts.
//
// Unkontrolliert mit Namen (quelle, quelleText, werbung), damit beide
// Formulare die Werte gleich lesen: per FormData.

import { useState } from "react";
import { SELBSTAUSKUNFT } from "@/lib/marketing/herkunft";

/** werbePlattform: "Google", "Meta" oder "Google und Meta" — null, wenn niemand ueber eine Anzeige kam. */
export default function HerkunftFelder({ werbePlattform }: { werbePlattform: string | null }) {
  const [quelle, setQuelle] = useState("");
  return (
    <div className="space-y-4">
      <label className="block">
        <span className="mb-1 block text-[12.5px] text-muted">Wie hast du von Sniixx erfahren? (freiwillig)</span>
        <select name="quelle" value={quelle} onChange={(e) => setQuelle(e.target.value)} className="feld">
          <option value="">Keine Angabe</option>
          {SELBSTAUSKUNFT.map((s) => (
            <option key={s.id} value={s.id}>
              {s.text}
            </option>
          ))}
        </select>
      </label>
      {quelle === "anderes" && (
        <label className="block">
          <span className="mb-1 block text-[12.5px] text-muted">Woher genau?</span>
          <input name="quelleText" maxLength={120} autoComplete="off" className="feld" />
        </label>
      )}
      {werbePlattform && (
        <label className="flex items-start gap-3 text-[12.5px] leading-relaxed text-muted">
          <input type="checkbox" name="werbung" value="ja" className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--brand-fill)]" />
          <span>
            Du bist über eine Anzeige gekommen. Sniixx darf {werbePlattform} melden, dass deine Anmeldung über diese Anzeige
            kam — das hilft uns, weniger für Werbung auszugeben. Freiwillig: ohne Häkchen erfährt {werbePlattform} nichts davon.
          </span>
        </label>
      )}
    </div>
  );
}
