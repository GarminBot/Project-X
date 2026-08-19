"use client";

import { useActionState } from "react";
import { sichereTelegramWebhookAction, type TelegramState } from "@/lib/adminActions";
import SubmitButton from "@/components/SubmitButton";

/**
 * Ein Klick statt eines curl-Aufrufs — und danach ist die Lücke zu.
 *
 * Bis hierher liess der Telegram-Webhook JEDEN Aufruf durch, weil kein
 * Geheimnis gesetzt war. Wer die Adresse kannte, konnte Nachrichten im Namen
 * eines Athleten fälschen, und der Coach führt daraufhin Schreibwerkzeuge aus.
 */
export default function TelegramSichern({ gesichert }: { gesichert: boolean }) {
  const [state, action] = useActionState(sichereTelegramWebhookAction, null);

  return (
    <div className="space-y-2 text-sm">
      {gesichert ? (
        <p className="rounded-lg bg-emerald-50 p-2 text-xs text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
          ✓ Gesichert — Aufrufe ohne gültiges Geheimnis werden abgewiesen.
        </p>
      ) : (
        <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
          ⚠️ Noch offen: Wer die Webhook-Adresse kennt, kann eine Nachricht im Namen eines Athleten fälschen — und der
          Coach ändert daraufhin Trainings oder löscht Gedächtnis-Einträge. Ein Klick schliesst das.
        </p>
      )}
      <form action={action}>
        <SubmitButton pendingText="Registriere…">
          {gesichert ? "Webhook neu registrieren" : "Telegram-Webhook sichern"}
        </SubmitButton>
      </form>
      <p className="text-[11px] text-zinc-500">
        Registriert den Webhook bei Telegram mit einem Geheimnis, das aus SESSION_SECRET abgeleitet wird — es gibt
        also keine weitere Variable zu pflegen. Danach weist die Route fremde Aufrufe ab.
      </p>
      {state && (
        <p
          className={`rounded-lg p-2 text-xs ${
            state.ok
              ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
              : "bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300"
          }`}
        >
          {state.text}
        </p>
      )}
    </div>
  );
}
