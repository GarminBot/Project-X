"use client";

import { useState, useSyncExternalStore } from "react";
import { abonniereInstallLage, INSTALL_TEXTE, installieren, liesInstallLage, type InstallLage } from "@/lib/pwa";

/**
 * Der Abschnitt "Sniixx als App" auf /profil.
 *
 * Der Server kennt weder Browser noch Plattform — er liefert den neutralen
 * Text ("unbekannt"), und der erste Client-Durchgang ersetzt ihn durch die
 * Anleitung, die hier tatsaechlich gilt: ein Knopf, wo der Browser eine
 * Aufforderung liefert (Chrome/Edge), die Geste, wo es keine gibt (iPhone:
 * Teilen → Zum Home-Bildschirm; Safari auf dem Mac: Ablage → Zum Dock),
 * und ein ehrliches "geht hier nicht" fuer Firefox.
 *
 * Kein setState im Effect: die Lage ist Zustand AUSSERHALB von React (ein
 * Ereignis auf window, ein media query), useSyncExternalStore liest ihn.
 */
export default function AppInstallieren() {
  const lage = useSyncExternalStore(abonniereInstallLage, liesInstallLage, () => "unbekannt" as InstallLage);
  const [meldung, setMeldung] = useState<string | null>(null);
  const t = INSTALL_TEXTE[lage];

  async function klick() {
    setMeldung(null);
    const ergebnis = await installieren();
    if (ergebnis === "dismissed") setMeldung("Abgebrochen — du kannst es jederzeit hier wieder versuchen.");
    if (ergebnis === "keine-aufforderung") setMeldung("Der Browser bietet gerade keine Installation an. Versuche es über sein Menü.");
  }

  return (
    <div className="max-w-[80ch]">
      <p className="text-[13.5px] font-medium text-ink">{t.titel}</p>
      <p className="mt-1 text-[13.5px] leading-relaxed text-muted">{t.text}</p>
      {lage === "aufforderung" ? (
        <button
          type="button"
          onClick={klick}
          className="mt-3 inline-flex items-center gap-2 rounded-full bg-brand px-4 py-2 text-[13px] font-medium text-[color:var(--brand-foreground)] transition-transform duration-150 ease-out active:scale-[0.97]"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 3v12M6 9l6 6 6-6M4 19h16" />
          </svg>
          Als App installieren
        </button>
      ) : null}
      {meldung ? <p className="mt-2 text-[12.5px] text-faint">{meldung}</p> : null}
    </div>
  );
}
