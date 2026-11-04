"use client";

import { useActionState } from "react";
import { schliesseRegistrierungAb } from "@/lib/willkommenAction";
import type { WillkommenState } from "@/lib/willkommenAction";
import { Hinweis } from "@/components/dashboard/Bausteine";
import HerkunftFelder from "@/components/HerkunftFelder";

const eingabe =
  "feld uppercase tracking-[0.12em] placeholder:normal-case placeholder:tracking-normal";
const knopfPrimaer =
  "knopf w-full";

export default function WillkommenForm({
  codeNoetig,
  codeVorgabe = null,
  werbePlattform = null,
}: {
  codeNoetig: boolean;
  /** Der Code, der auf /login schon im Feld stand (lib/codeCookie.ts). */
  codeVorgabe?: string | null;
  werbePlattform?: string | null;
}) {
  const [state, action, busy] = useActionState<WillkommenState, FormData>(schliesseRegistrierungAb, {});

  return (
    <form action={action} className="mt-5 space-y-4">
      {/* Das Feld stand bis zum 09.10.2026 nur bei codeNoetig da — die Seite
          darueber sagte aber „trag ihn ein“: wer sich per Google registrierte,
          konnte keinen Empfehlungscode eingeben. Jetzt immer, Pflicht nur mit
          Schranke. */}
      <label className="block">
        <span className="mb-1 block text-[12.5px] text-muted">{codeNoetig ? "Einladungscode" : "Einladungs- oder Aktionscode (freiwillig)"}</span>
        <input
          name="invite"
          defaultValue={codeVorgabe ?? ""}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          required={codeNoetig}
          className={eingabe}
        />
      </label>
      <HerkunftFelder werbePlattform={werbePlattform} />
      {state.fehler && <Hinweis art="gefahr">{state.fehler}</Hinweis>}
      <button type="submit" disabled={busy} className={knopfPrimaer}>
        {busy ? "Wird geprüft …" : "Loslegen"}
      </button>
    </form>
  );
}
