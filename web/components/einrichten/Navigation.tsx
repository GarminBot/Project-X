"use client";

// Weiter und Zurueck fuer einen Schritt der Einrichtung.
//
// "Weiter" merkt den Schritt als abgeschlossen (Server-Aktion) und springt
// zum naechsten. Die Angaben selbst sind da laengst gespeichert — jedes Feld
// der Schritte speichert von selbst (components/profil/Auto.tsx). Der Knopf
// ist deshalb kein "Speichern", sondern nur "ich bin mit diesem Schritt
// fertig".
//
// "Zurueck" ist ein normaler Link auf den vorherigen Schritt: die Seite
// erlaubt jeden bereits erledigten Schritt ueber ?schritt= (lib/einrichten.ts,
// aktuellerSchritt), also braucht es dafuer keine Aktion.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { merkeSchritt } from "@/lib/einrichtenActions";
import { vorherigerSchritt, type SchrittId } from "@/lib/einrichten";

export const KNOPF_PRIMAER =
  "inline-flex items-center justify-center rounded-full bg-brand px-5 py-2.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50";
export const KNOPF_LEISE =
  "inline-flex items-center justify-center rounded-full border border-hairline px-5 py-2.5 text-sm font-medium text-muted hover:text-foreground";

export default function Navigation({
  schritt,
  weiterText = "Weiter",
  /** Zweiter, leiser Knopf ("Später", "Nein, keinen"), tut dasselbe wie Weiter. */
  spaeterText,
}: {
  schritt: SchrittId;
  weiterText?: string;
  spaeterText?: string;
}) {
  const router = useRouter();
  const [laeuft, starte] = useTransition();
  const [fehler, setFehler] = useState<string | null>(null);
  const zurueck = vorherigerSchritt(schritt);

  function weiter() {
    setFehler(null);
    starte(async () => {
      try {
        const r = await merkeSchritt(schritt);
        if (!r.ok) {
          setFehler(r.text ?? "Das hat nicht geklappt.");
          return;
        }
        router.push(`/einrichten?schritt=${r.naechster}`);
        router.refresh();
      } catch {
        setFehler("Das hat nicht geklappt. Bitte nochmal.");
      }
    });
  }

  return (
    <div className="mt-8 border-t border-hairline pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {zurueck ? (
          <Link href={`/einrichten?schritt=${zurueck}`} className="text-sm text-muted hover:text-foreground">
            ← Zurück
          </Link>
        ) : (
          <span />
        )}
        <div className="flex items-center gap-2">
          {spaeterText ? (
            <button type="button" onClick={weiter} disabled={laeuft} className={KNOPF_LEISE}>
              {spaeterText}
            </button>
          ) : null}
          <button type="button" onClick={weiter} disabled={laeuft} className={KNOPF_PRIMAER}>
            {laeuft ? "Einen Moment…" : weiterText}
          </button>
        </div>
      </div>
      {fehler ? (
        <p role="alert" className="mt-2 text-right text-[12px] text-rose-600 dark:text-rose-400">
          {fehler}
        </p>
      ) : null}
    </div>
  );
}
