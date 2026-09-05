"use client";

import { startTransition, useEffect, useRef, useState } from "react";
import { refreshDailyNutritionTargetAction } from "@/lib/actions";

/**
 * Hat sich das Training des Tages geaendert (Einheit absolviert, Plan
 * angepasst), wird der Tagesbedarf einmal automatisch nachgezogen — der
 * Athlet soll dafuer nicht selbst einen Knopf suchen muessen.
 *
 * Bewusst die einzige Client-Logik neben der Foto-Erfassung: der Rest der
 * Seite ist eine Server-Komponente und wird pro Aufruf frisch gerendert.
 */
export default function BedarfNachziehen({ stale }: { stale: boolean }) {
  const [laeuft, setLaeuft] = useState(false);
  const angefordert = useRef(false);
  useEffect(() => {
    if (!stale || angefordert.current) return;
    angefordert.current = true;
    setLaeuft(true);
    startTransition(async () => {
      await refreshDailyNutritionTargetAction();
      setLaeuft(false);
    });
  }, [stale]);
  if (!laeuft) return null;
  return <p className="text-[12px] text-faint">Bedarf für heute wird an dein Training angepasst…</p>;
}
