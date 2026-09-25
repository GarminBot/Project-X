"use client";

import { useRef } from "react";

/**
 * PDF-Ablage: die Datei geht los, sobald sie gewählt ist.
 *
 * Hier gibt es nichts zu bestätigen — eine Datei wählt man nicht versehentlich,
 * und der Knopf daneben war eine zweite Handlung für dieselbe Entscheidung. Das
 * eigentliche Absenden macht weiterhin die Server-Aktion des Formulars
 * (submitAthleteKnowledgeAction), inklusive Weiterleitung mit Fehlertext —
 * die Extraktion dauert je nach Dokument mehrere Sekunden.
 */
export default function PdfAblage({ name }: { name: string }) {
  const form = useRef<HTMLInputElement>(null);

  return (
    <input
      ref={form}
      type="file"
      name={name}
      accept="application/pdf"
      multiple
      onChange={(e) => {
        if (e.target.files?.length) e.target.form?.requestSubmit();
      }}
      className="block w-full text-[13px] text-muted file:mr-3 file:h-9 file:cursor-pointer file:rounded-[8px] file:border file:border-solid file:border-rule file:bg-surface file:px-3.5 file:text-[13.5px] file:font-semibold file:text-ink hover:file:border-ink"
    />
  );
}
