"use client";

import { useActionState } from "react";
import { erzeugeResetLinkAction, type ResetLinkState } from "@/lib/adminActions";
import SubmitButton from "@/components/SubmitButton";

/**
 * Passwort-Link für einen Athleten erzeugen.
 *
 * Die Brücke, solange es keinen Mailversand gibt (dafür bräuchte es eine
 * eigene Domain). Der Link wird von Hand weitergegeben; der Admin sieht dabei
 * nie ein Passwort — der Athlet setzt es selbst.
 */
export default function ResetLinkPanel({ userId, email }: { userId: string; email: string }) {
  const [state, action] = useActionState(erzeugeResetLinkAction, null);

  return (
    <div className="space-y-2">
      <form action={action}>
        <input type="hidden" name="userId" value={userId} />
        <SubmitButton pendingText="Erzeuge…">Passwort-Link für {email} erzeugen</SubmitButton>
      </form>
      {state && "fehler" in state && (
        <p className="rounded-lg bg-rose-50 p-2 text-xs text-rose-800 dark:bg-rose-950/40 dark:text-rose-300">
          {state.fehler}
        </p>
      )}
      {state && "link" in state && (
        <div className="rounded-lg border border-surface-border bg-surface p-2">
          <p className="mb-1 text-[11px] text-zinc-500">
            Einmal gültig, eine Stunde lang. Schick ihn {state.email} über einen Kanal, den du für sicher hältst — er
            wird hier nicht noch einmal angezeigt.
          </p>
          <code className="block break-all text-[11px]">{state.link}</code>
        </div>
      )}
    </div>
  );
}
