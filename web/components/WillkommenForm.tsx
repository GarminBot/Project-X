"use client";

import { useActionState } from "react";
import { schliesseRegistrierungAb } from "@/lib/willkommenAction";
import type { WillkommenState } from "@/lib/willkommenAction";
import { Hinweis } from "@/components/dashboard/Bausteine";

const eingabe =
  "feld uppercase tracking-[0.12em] placeholder:normal-case placeholder:tracking-normal";
const knopfPrimaer =
  "knopf w-full";

export default function WillkommenForm({ codeNoetig }: { codeNoetig: boolean }) {
  const [state, action, busy] = useActionState<WillkommenState, FormData>(schliesseRegistrierungAb, {});

  return (
    <form action={action} className="mt-5 space-y-4">
      {codeNoetig && (
        <label className="block">
          <span className="mb-1 block text-[12.5px] text-muted">Einladungscode</span>
          <input name="invite" autoCapitalize="characters" autoComplete="off" spellCheck={false} required className={eingabe} />
        </label>
      )}
      {state.fehler && <Hinweis art="gefahr">{state.fehler}</Hinweis>}
      <button type="submit" disabled={busy} className={knopfPrimaer}>
        {busy ? "Wird geprüft …" : "Loslegen"}
      </button>
    </form>
  );
}
