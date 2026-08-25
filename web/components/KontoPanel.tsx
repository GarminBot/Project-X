"use client";

import { useActionState, useState } from "react";
import {
  alleGeraeteAbmeldenAction,
  loescheEigenesKontoAction,
  wechslePasswortAction,
  type KontoState,
} from "@/lib/actions";
import SubmitButton from "@/components/SubmitButton";

const FELD =
  "w-full rounded-xl border border-surface-border bg-surface px-3 py-2 text-sm outline-none focus:border-brand";

function Meldung({ state }: { state: KontoState }) {
  if (!state) return null;
  return (
    <p
      className={`mt-2 rounded-lg p-2 text-xs ${
        state.ok
          ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
          : "bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300"
      }`}
    >
      {state.text}
    </p>
  );
}

/**
 * Konto-Selbstverwaltung: Passwort wechseln, andere Geräte abmelden, Konto
 * löschen.
 *
 * Alle drei gab es nicht — bei einem Session-Cookie mit 30 Tagen Laufzeit und
 * Gesundheitsdaten dahinter. Löschen konnte bis hierher nur der Admin.
 */
export default function KontoPanel({ email }: { email: string }) {
  const [pwState, pwAction] = useActionState(wechslePasswortAction, null);
  const [abState, abAction] = useActionState(alleGeraeteAbmeldenAction, null);
  const [delState, delAction] = useActionState(loescheEigenesKontoAction, null);
  const [loeschenOffen, setLoeschenOffen] = useState(false);

  return (
    <section className="space-y-6 rounded-2xl border border-surface-border bg-surface p-5">
      <div>
        <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">Konto</h2>
        <p className="mt-1 text-xs text-zinc-500">Angemeldet als {email}</p>
      </div>

      <form action={pwAction} className="space-y-2">
        <h3 className="text-xs font-medium">Passwort ändern</h3>
        <input name="altesPasswort" type="password" placeholder="Aktuelles Passwort" required className={FELD} />
        <input
          name="neuesPasswort"
          type="password"
          placeholder="Neues Passwort (mind. 8 Zeichen)"
          required
          minLength={8}
          className={FELD}
        />
        <SubmitButton pendingText="Ändere…">Passwort ändern</SubmitButton>
        <p className="text-[11px] text-zinc-500">
          Ein Wechsel meldet alle anderen Geräte ab. Dieses hier bleibt angemeldet.
        </p>
        <Meldung state={pwState} />
      </form>

      <form action={abAction} className="space-y-2 border-t border-surface-border pt-4">
        <h3 className="text-xs font-medium">Andere Geräte abmelden</h3>
        <p className="text-[11px] text-zinc-500">
          Beendet jede andere angemeldete Sitzung sofort — sinnvoll, wenn du dich irgendwo fremd angemeldet hast und
          nicht mehr drankommst.
        </p>
        <SubmitButton pendingText="Melde ab…">Alle anderen abmelden</SubmitButton>
        <Meldung state={abState} />
      </form>

      {/* Bewusst DIREKT ueber dem Loeschknopf: wer loeschen will, sieht den
          Weg zum Sichern, ohne danach zu suchen. Vorher gab es ihn gar nicht,
          und das Loeschen ist unwiderruflich. */}
      <div className="space-y-2 border-t border-surface-border pt-4">
        <h3 className="text-xs font-medium">Daten herunterladen</h3>
        <p className="text-[11px] text-zinc-500">
          Alles, was zu deinem Konto gespeichert ist, als JSON-Datei: Trainings, Gesundheitsdaten, Gedächtnis,
          Chatverlauf, Plan, Wettkämpfe, Mahlzeiten. Zugangs-Tokens sind bewusst nicht dabei — sie sind ohne den
          Server-Schlüssel wertlos und gehören nicht in eine Datei, die weitergereicht wird.
        </p>
        <a
          href="/api/konto/export"
          className="inline-block rounded-full border border-surface-border px-4 py-1.5 text-xs font-medium hover:bg-surface"
        >
          Export herunterladen
        </a>
      </div>

      <div className="border-t border-surface-border pt-4">
        <h3 className="text-xs font-medium text-rose-700 dark:text-rose-400">Konto löschen</h3>
        {!loeschenOffen ? (
          <button
            type="button"
            onClick={() => setLoeschenOffen(true)}
            className="mt-2 text-xs text-rose-700 hover:underline dark:text-rose-400"
          >
            Konto und alle Daten endgültig löschen
          </button>
        ) : (
          <form action={delAction} className="mt-2 space-y-2">
            <p className="text-[11px] text-zinc-500">
              Gelöscht werden Trainings, Gesundheitsdaten, Gedächtnis, Chatverlauf, Plan und alle Geräte-Verbindungen
              samt Zugangsdaten. Das ist endgültig.
            </p>
            <p className="text-[11px] text-zinc-500">
              <strong>Nicht</strong> mitgelöscht: Trainings, die schon auf deiner Uhr liegen, die App-Freigaben bei
              Strava und Garmin, und dein Telegram-Verlauf — die räumst du dort selbst ab.
            </p>
            <input name="passwort" type="password" placeholder="Passwort" required className={FELD} />
            <input name="bestaetigung" placeholder={`Zum Bestätigen: ${email}`} required className={FELD} />
            <div className="flex gap-2">
              <SubmitButton pendingText="Lösche…">Endgültig löschen</SubmitButton>
              <button
                type="button"
                onClick={() => setLoeschenOffen(false)}
                className="text-xs text-zinc-500 hover:underline"
              >
                Abbrechen
              </button>
            </div>
            <Meldung state={delState} />
          </form>
        )}
      </div>
    </section>
  );
}
