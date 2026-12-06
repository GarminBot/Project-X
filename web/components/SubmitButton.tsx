"use client";

import { useFormStatus } from "react-dom";
import type { ReactNode } from "react";

// Nutzt useFormStatus statt eines lokalen useState — funktioniert nur
// innerhalb eines <form action={...}>, dessen pending-Status (react-dom)
// automatisch während einer laufenden Server Action true ist. Ohne das
// wusste man bei langsamen Aktionen (PDF-Upload, Claude-Aufruf) nicht, ob
// der Klick überhaupt etwas ausgelöst hat.
export default function SubmitButton({
  children,
  pendingText,
  className,
  disabled,
  label,
}: {
  children: ReactNode;
  pendingText: string;
  className?: string;
  /** Zusätzlich zum laufenden Absenden deaktivieren (z.B. "schon ganz oben"). */
  disabled?: boolean;
  /** Name für Vorleser, wenn der Knopf nur ein Zeichen zeigt (z.B. "↑"). */
  label?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending || disabled} className={className} aria-label={label}>
      {pending ? (
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
          {pendingText}
        </span>
      ) : (
        children
      )}
    </button>
  );
}
