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
    <div className="space-y-2 text-[13.5px]">
      {gesichert ? (
        <p className="border-l-2 border-brand pl-3 text-[12.5px] text-ink">
          ✓ Gesichert — Aufrufe ohne gültiges Geheimnis werden abgewiesen.
        </p>
      ) : (
        <p className="border-l-2 border-amber-500 pl-3 text-[12.5px] text-ink">
          ⚠️ Noch offen: Wer die Webhook-Adresse kennt, kann eine Nachricht im Namen eines Athleten fälschen — und der
          Coach ändert daraufhin Trainings oder löscht Gedächtnis-Einträge. Ein Klick schliesst das.
        </p>
      )}
      <form action={action}>
        <SubmitButton pendingText="Registriere…">
          {gesichert ? "Webhook neu registrieren" : "Telegram-Webhook sichern"}
        </SubmitButton>
      </form>
      <p className="text-[11.5px] text-muted">
        Registriert den Webhook bei Telegram mit einem Geheimnis, das aus SESSION_SECRET abgeleitet wird — es gibt
        also keine weitere Variable zu pflegen. Danach weist die Route fremde Aufrufe ab.
      </p>
      {state && (
        <p
          className={`border-l-2 pl-3 text-[12.5px] text-ink ${
            state.ok
              ? "border-brand"
              : "border-rose-500"
          }`}
        >
          {state.text}
        </p>
      )}
    </div>
  );
}
