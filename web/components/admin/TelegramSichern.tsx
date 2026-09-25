"use client";

import { useActionState } from "react";
import { sichereTelegramWebhookAction, type TelegramState } from "@/lib/adminActions";
import SubmitButton from "@/components/SubmitButton";

/**
 * Zwei Fragen, nicht eine.
 *
 * 1. IST DIE ROUTE ABGESICHERT? Bis zur Umstellung liess der Telegram-Webhook
 *    JEDEN Aufruf durch, weil kein Geheimnis gesetzt war. Wer die Adresse
 *    kannte, konnte Nachrichten im Namen eines Athleten fälschen, und der
 *    Coach führt daraufhin Schreibwerkzeuge aus.
 *
 * 2. KOMMT ÜBERHAUPT NOCH ETWAS AN? Diese Frage fehlte — und ihr Fehlen hat
 *    einen Ausfall verdeckt. Nach dem Wechsel auf eine eigene Domain zeigte
 *    die bei Telegram registrierte Adresse weiter auf die alte; Vercel
 *    antwortet dort mit einer 308-Weiterleitung, und Telegram folgt bei einem
 *    Webhook keiner Weiterleitung. Hier stand die ganze Zeit "gesichert ✓",
 *    während kein einziges Update mehr durchkam.
 *
 * Deshalb steht jetzt die Adresse daneben, die Telegram tatsächlich hat.
 */
export default function TelegramSichern({
  gesichert,
  erwartet,
  registriert,
  wartend,
  letzterFehler,
  erreichbar,
}: {
  gesichert: boolean;
  /** Die Adresse, unter der wir erreichbar sein wollen. */
  erwartet: string;
  /** Die Adresse, die Telegram gespeichert hat. null = nicht abfragbar. */
  registriert: string | null;
  /** Updates, die bei Telegram liegen und nicht zugestellt werden konnten. */
  wartend: number | null;
  letzterFehler: string | null;
  erreichbar: boolean;
}) {
  const [state, action] = useActionState(sichereTelegramWebhookAction, null);

  const passt = registriert === erwartet;
  const keineAdresse = registriert === "";

  return (
    <div className="space-y-3 text-[13.5px]">
      {/* ── Zeigt die Adresse noch auf uns? ── */}
      {!erreichbar ? (
        <p className="border-l-2 border-hairline pl-3 text-[12.5px] text-muted">
          Telegram war gerade nicht erreichbar (oder es ist kein Bot-Token gesetzt) — der Zustand unten stammt aus
          unserer eigenen Aufzeichnung, nicht von Telegram.
        </p>
      ) : passt ? (
        <p className="border-l-2 border-emerald-500 pl-3 text-[12.5px] text-ink">
          ✓ Telegram schickt an <span className="font-[family-name:var(--font-mono)]">{erwartet}</span>
          {typeof wartend === "number" && wartend > 0 && (
            <> — aber {wartend} Update{wartend === 1 ? "" : "s"} warten noch.</>
          )}
        </p>
      ) : (
        <div className="border-l-2 border-rose-500 pl-3 text-[12.5px] text-ink">
          <p className="font-medium">
            ⚠️ Telegram schickt woandershin — es kommt nichts an.
          </p>
          <dl className="mt-1.5 space-y-0.5">
            <div className="flex flex-wrap gap-x-2">
              <dt className="text-faint">registriert</dt>
              <dd className="font-[family-name:var(--font-mono)] [overflow-wrap:anywhere]">
                {keineAdresse ? "keine Adresse gesetzt" : registriert}
              </dd>
            </div>
            <div className="flex flex-wrap gap-x-2">
              <dt className="text-faint">erwartet</dt>
              <dd className="font-[family-name:var(--font-mono)] [overflow-wrap:anywhere]">{erwartet}</dd>
            </div>
            {typeof wartend === "number" && wartend > 0 && (
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-faint">wartend</dt>
                <dd>
                  {wartend} Update{wartend === 1 ? "" : "s"} liegen bei Telegram
                </dd>
              </div>
            )}
            {letzterFehler && (
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-faint">letzter Fehler</dt>
                <dd className="[overflow-wrap:anywhere]">{letzterFehler}</dd>
              </div>
            )}
          </dl>
          <p className="mt-1.5 text-muted">
            Der Hintergrund-Takt zieht das von selbst nach. Der Knopf unten macht es sofort.
          </p>
        </div>
      )}

      {/* ── Weist die Route fremde Aufrufe ab? ── */}
      {gesichert ? (
        <p className="border-l-2 border-emerald-500 pl-3 text-[12.5px] text-ink">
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
        <p className={`border-l-2 pl-3 text-[12.5px] text-ink ${state.ok ? "border-emerald-500" : "border-rose-500"}`}>
          {state.text}
        </p>
      )}
    </div>
  );
}
