"use client";

import { useActionState } from "react";
import { schliesseRegistrierungAb } from "@/lib/willkommenAction";
import type { WillkommenState } from "@/lib/willkommenAction";

export default function WillkommenForm({ codeNoetig }: { codeNoetig: boolean }) {
  const [state, action, busy] = useActionState<WillkommenState, FormData>(schliesseRegistrierungAb, {});

  return (
    <form action={action} className="mt-5 space-y-3">
      {codeNoetig && (
        <input
          name="invite"
          placeholder="Einladungscode"
          autoCapitalize="characters"
          autoComplete="off"
          required
          className="w-full rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-sm uppercase tracking-wider outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900"
        />
      )}
      {state.fehler && <p className="text-sm text-red-600">{state.fehler}</p>}
      <button
        type="submit"
        disabled={busy}
        className="w-full rounded-full bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
      >
        {busy ? "Wird geprüft …" : "Loslegen"}
      </button>
    </form>
  );
}
