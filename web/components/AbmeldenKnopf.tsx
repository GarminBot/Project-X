"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/**
 * „Abmelden“ — bis zum 02.12.2026 der letzte Eintrag im Menü der Kopfzeile.
 * Seither steht er unten auf /profil und, solange die Leiste fehlt (Anmeldung
 * und Einrichtung, components/Nav.tsx), oben in der Kopfzeile: wer mitten in
 * der Einrichtung das falsche Konto merkt, muss hinauskommen.
 *
 * Derselbe Weg wie vorher: POST auf /api/auth/logout, dann zur Anmeldung.
 */
export default function AbmeldenKnopf({ klein = false }: { klein?: boolean }) {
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

  return (
    <button type="button" onClick={abmelden} disabled={laeuft} className={klein ? "knopf-zweit-klein" : "knopf-zweit"}>
      {laeuft ? "Wird abgemeldet…" : "Abmelden"}
    </button>
  );
}
