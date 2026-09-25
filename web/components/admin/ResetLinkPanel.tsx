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
        <p className="border-l-2 border-rose-500 pl-3 text-[12.5px] text-ink">
          {state.fehler}
        </p>
      )}
      {state && "link" in state && (
        <div className="rounded-[10px] border border-hairline p-2.5">
          <p className="mb-1 text-[11.5px] text-muted">
            Einmal gültig, eine Stunde lang. Schick ihn {state.email} über einen Kanal, den du für sicher hältst — er
            wird hier nicht noch einmal angezeigt.
          </p>
          <code className="block break-all font-[family-name:var(--font-mono)] text-[11.5px] text-ink">{state.link}</code>
        </div>
      )}
    </div>
  );
}
