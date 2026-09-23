"use client";

// "Jetzt erstellen" auf /ernaehrung. Der Plan entsteht im Hintergrund (1-3
// Minuten, lib/essplanActions.ts); solange er laeuft, laedt sich die Seite
// alle 15 Sekunden selbst nach und zeigt ihn, sobald er da ist. Ein
// optionaler Wunsch geht mit ("mehr Meal Prep", "diese Woche ohne Fisch").

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { erstelleEssplanJetzt } from "@/lib/essplanActions";
import { MAX_ANWEISUNG } from "@/lib/essplan";
import { FELD } from "@/components/einrichten/Bausteine";

const KNOPF =
  "inline-flex items-center rounded-full bg-brand px-4 py-2 text-[13px] font-medium text-[color:var(--brand-foreground)] transition-transform duration-150 ease-out hover:opacity-90 active:scale-[0.97] disabled:opacity-60";
const KNOPF_LEISE =
  "inline-flex items-center rounded-full border border-hairline px-4 py-1.5 text-[13px] text-ink transition-transform duration-150 ease-out hover:border-rule active:scale-[0.97] disabled:opacity-60";

/** Wie oft nachgeladen wird, solange ein Plan entsteht. */
const NACHLADEN_MS = 15_000;

export default function EssplanErstellen({ hatPlan, laeuft }: { hatPlan: boolean; laeuft: boolean }) {
  const router = useRouter();
  const [wunsch, setWunsch] = useState("");
  const [fehler, setFehler] = useState<string | null>(null);
  const [sendet, starte] = useTransition();

  // Nachladen, solange der Server "laeuft" meldet — die Entscheidung liegt
  // beim Server (Spur mit Zeitstempel), nicht bei einem Zaehler hier: nach
  // zehn Minuten gilt ein Lauf dort als abgebrochen, und dann hoert auch das
  // Nachladen auf.
  useEffect(() => {
    if (!laeuft) return;
    // Im Hintergrund-Tab nicht — wie components/LiveAktualisierung.tsx.
    const t = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, NACHLADEN_MS);
    return () => clearInterval(t);
  }, [laeuft, router]);

  const beschaeftigt = sendet || laeuft;

  return (
    <div className="mt-4 space-y-2">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <input
          type="text"
          aria-label="Wunsch für den Plan (optional)"
          maxLength={MAX_ANWEISUNG}
          placeholder={hatPlan ? "Wunsch (optional), z.B. mehr Meal Prep" : "Wunsch (optional)"}
          value={wunsch}
          disabled={beschaeftigt}
          onChange={(e) => setWunsch(e.target.value)}
          className={`${FELD} sm:max-w-[22rem]`}
        />
        <button
          type="button"
          disabled={beschaeftigt}
          className={hatPlan ? KNOPF_LEISE : KNOPF}
          onClick={() => {
            setFehler(null);
            starte(async () => {
              try {
                const r = await erstelleEssplanJetzt(wunsch);
                if (!r.ok) setFehler(r.text ?? "Das hat nicht geklappt.");
                else setWunsch("");
              } catch {
                setFehler("Keine Verbindung — nochmals versuchen.");
              }
            });
          }}
        >
          {beschaeftigt ? "Wird erstellt…" : hatPlan ? "Neu erstellen" : "Plan für die nächsten 7 Tage erstellen"}
        </button>
      </div>
      {laeuft ? (
        <p role="status" className="text-[12px] leading-snug text-muted">
          Dein Coach plant gerade — das dauert ein bis drei Minuten. Die Seite zeigt den Plan von selbst, sobald er steht, und er
          kommt auch als Nachricht mit Link.
        </p>
      ) : null}
      {fehler ? (
        <p role="alert" className="text-[12.5px] text-rose-600 dark:text-rose-400">
          {fehler}
        </p>
      ) : null}
    </div>
  );
}
