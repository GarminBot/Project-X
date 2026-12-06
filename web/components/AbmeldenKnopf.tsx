"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/**
 * „Abmelden“ — bis zum 02.12.2026 der letzte Eintrag im Menü der Kopfzeile.
 * Seither steht er ganz unten in der Liste hinter «Mehr»
 * (components/MehrMenue.tsx, `art="zeile"`) und, solange die Leiste fehlt
 * (Anmeldung und Einrichtung, components/Nav.tsx), oben in der Kopfzeile
 * (`art="klein"`): wer mitten in der Einrichtung das falsche Konto merkt, muss
 * hinauskommen.
 *
 * Derselbe Weg wie vorher: POST auf /api/auth/logout, dann zur Anmeldung.
 */
export default function AbmeldenKnopf({ art = "knopf" }: { art?: "knopf" | "klein" | "zeile" }) {
  const router = useRouter();
  const [laeuft, setLaeuft] = useState(false);

  async function abmelden() {
    setLaeuft(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // Kein Netz: die Sitzung besteht noch. Nicht so tun, als sei er
      // abgemeldet — der Knopf wird wieder bedienbar.
      setLaeuft(false);
      return;
    }
    router.push("/login");
    router.refresh();
  }

  const klasse =
    art === "zeile"
      ? "flex w-full items-center gap-3 rounded-[10px] px-3 py-2.5 text-left text-[15px] text-muted hover:bg-surface-2 hover:text-ink disabled:opacity-60"
      : art === "klein"
        ? "knopf-zweit-klein"
        : "knopf-zweit";

  return (
    <button type="button" onClick={abmelden} disabled={laeuft} className={klasse}>
      {art === "zeile" ? <AbmeldenSymbol /> : null}
      {laeuft ? "Wird abgemeldet…" : "Abmelden"}
    </button>
  );
}

/** Pfeil aus der Tür — nur in der Liste, wo jeder Eintrag ein Symbol hat. */
function AbmeldenSymbol() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 4.5H6.5A1.5 1.5 0 0 0 5 6v12a1.5 1.5 0 0 0 1.5 1.5H14M10.5 12H20M16.5 8.5 20 12l-3.5 3.5" />
    </svg>
  );
}
