"use client";

// Weiter und Zurueck fuer einen Schritt der Einrichtung.
//
// "Weiter" merkt den Schritt als abgeschlossen (Server-Aktion) und springt
// zum naechsten. Die Angaben selbst sind da laengst gespeichert — jedes Feld
// der Schritte speichert von selbst. Der Knopf ist deshalb kein "Speichern",
// sondern nur "ich bin mit diesem Schritt fertig".
//
// `blockiert` ist der Grund, warum es noch nicht weitergeht ("Waehle zuerst
// deine Hauptsportart."). Er steht sichtbar neben dem Knopf, statt dass der
// Knopf stumm nichts tut — die Schritte entscheiden das selbst, weil nur sie
// ihren Zustand kennen.
//
// "Zurueck" ist ein normaler Link auf den vorherigen Schritt: die Seite
// erlaubt jeden bereits erledigten Schritt ueber ?schritt= (lib/einrichten.ts,
// aktuellerSchritt), also braucht es dafuer keine Aktion.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { merkeSchritt } from "@/lib/einrichtenActions";
import { vorherigerSchritt, type SchrittId } from "@/lib/einrichten";
import { useSicherung } from "./Bausteine";
import { NETZ_SATZ } from "@/lib/feldSpeicher";

export const KNOPF_PRIMAER =
  "knopf";
export const KNOPF_LEISE =
  "knopf-zweit";

export default function Navigation({
  schritt,
  weiterText = "Weiter",
  /** Zweiter, leiser Knopf ("Später", "Nein, keinen"), tut dasselbe wie Weiter. */
  spaeterText,
  /** Warum es noch nicht weitergeht — deaktiviert "Weiter" und zeigt den Grund. */
  blockiert,
  /**
   * Laeuft VOR dem Merken des Schritts — fuer Schritte, deren Arbeit erst beim
   * Weiterklicken passiert (Schritt 8 zerlegt den Freitext). Ein { ok: false }
   * haelt den Athleten hier, mit dem Grund.
   */
  vorWeiter,
  /** Was der Knopf zeigt, waehrend vorWeiter laeuft ("Ich lese das gerade…"). */
  wartetext,
}: {
  schritt: SchrittId;
  weiterText?: string;
  spaeterText?: string;
  blockiert?: string | null;
  vorWeiter?: () => Promise<{ ok: boolean; text?: string }>;
  wartetext?: string;
}) {
  const router = useRouter();
  const [laeuft, starte] = useTransition();
  const [fehler, setFehler] = useState<string | null>(null);
  const zurueck = vorherigerSchritt(schritt);
  const rahmen = useSicherung();

  /**
   * `ueberspringen` (der leise Knopf, "Überspringen", "Später"): wer nichts
   * angeben will, wird nicht aufgehalten. Gespeichert wird trotzdem, was
   * stimmt; eine unplausible Angabe lehnt der Server ab (sie wird verworfen,
   * nichts Falsches gespeichert), und ein Netzfehler haelt auch nicht auf.
   */
  function weiter(ueberspringen = false) {
    setFehler(null);
    starte(async () => {
      try {
        // Zuerst alles sichern, was in den Feldern steht: am Handy kommt das
        // onBlur beim Tipp auf diesen Knopf nicht zuverlaessig an, und ohne
        // dieses Warten ginge ein getipptes Gewicht still verloren.
        if (rahmen) {
          const s = await rahmen.sichereAlle();
          if (!s.ok && !ueberspringen) {
            setFehler(s.text ?? "Das hat nicht geklappt.");
            return;
          }
        }
        if (vorWeiter) {
          const v = await vorWeiter();
          if (!v.ok) {
            setFehler(v.text ?? "Das hat nicht geklappt.");
            return;
          }
        }
        const r = await merkeSchritt(schritt);
        if (!r.ok) {
          setFehler(r.text ?? "Das hat nicht geklappt.");
          return;
        }
        // Nur push, KEIN router.refresh() dahinter: beides im selben Uebergang
        // liess die Navigation im Browser haengen ("Einen Moment…" ohne Ende,
        // obwohl der Server den naechsten Schritt laengst ausgeliefert hatte —
        // im Log stand GET ?schritt=erfahrung 200 in 123 ms). Die Seite ist
        // dynamisch, der naechste Schritt wird ohnehin frisch gerendert.
        router.push(`/einrichten?schritt=${r.naechster}`);
      } catch {
        // Kam ein Server-Aufruf gar nicht zurueck (Funkloch), dieselbe Meldung
        // wie beim Sichern der Felder — fuer «Weiter» und «Überspringen» gleich.
        // Das Merken des Schritts ist ein Server-Aufruf: ohne Netz geht es nicht weiter.
        setFehler(NETZ_SATZ);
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
        <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
          {blockiert ? <span className="text-[12px] text-faint">{blockiert}</span> : null}
          {spaeterText ? (
            <button type="button" onClick={() => weiter(true)} disabled={laeuft} className={KNOPF_LEISE}>
              {spaeterText}
            </button>
          ) : null}
          <button type="button" onClick={() => weiter(false)} disabled={laeuft || Boolean(blockiert)} className={KNOPF_PRIMAER}>
            {laeuft ? (wartetext ?? "Einen Moment…") : weiterText}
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
