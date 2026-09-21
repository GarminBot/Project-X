"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { abonniereInstallLage, installieren, liesInstallLage, type InstallLage } from "@/lib/pwa";

/**
 * "Als App installieren" im Hauptmenue — nur, wenn der Eintrag irgendwohin
 * fuehrt: bei einer Aufforderung des Browsers oeffnet er den Install-Dialog
 * direkt, auf iPhone und Mac-Safari fuehrt er zur Anleitung auf /profil.
 * Laeuft Sniixx schon als App (oder kann der Browser es nicht), steht hier
 * nichts — ein Menue soll nicht erklaeren, sondern fuehren.
 */
export default function InstallMenueEintrag({ schliessen }: { schliessen: () => void }) {
  const lage = useSyncExternalStore(abonniereInstallLage, liesInstallLage, () => "unbekannt" as InstallLage);
  const klasse = "block w-full border-t border-hairline px-3 py-2 text-left text-[13.5px] text-ink hover:bg-surface-2";

  if (lage === "aufforderung") {
    return (
      <button
        type="button"
        className={klasse}
        onClick={() => {
          schliessen();
          // prompt() braucht die Nutzergeste — deshalb direkt im Klick, nicht
          // nach einem Seitenwechsel.
          void installieren();
        }}
      >
        Als App installieren
      </button>
    );
  }
  if (lage === "ios" || lage === "mac-safari") {
    return (
      <Link href="/profil#app" className={klasse} onClick={schliessen}>
        Als App installieren
      </Link>
    );
  }
  return null;
}
