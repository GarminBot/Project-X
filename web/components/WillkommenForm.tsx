"use client";

import { useActionState } from "react";
import { schliesseRegistrierungAb } from "@/lib/willkommenAction";
import type { WillkommenState } from "@/lib/willkommenAction";
import { Hinweis } from "@/components/dashboard/Bausteine";

const eingabe =
  "w-full rounded-[6px] border border-hairline bg-transparent px-3 py-2 text-[13.5px] uppercase tracking-[0.12em] text-ink placeholder:normal-case placeholder:tracking-normal placeholder:text-faint focus:border-ink focus:outline-none";
const knopfPrimaer =
  "inline-flex w-full items-center justify-center rounded-full bg-brand px-4 py-2.5 text-[13.5px] font-medium text-[color:var(--brand-foreground)] transition-transform duration-150 ease-out hover:opacity-90 active:scale-[0.97] disabled:opacity-60";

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
