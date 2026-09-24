"use client";

import { useActionState, useState } from "react";
import {
  alleGeraeteAbmeldenAction,
  loescheEigenesKontoAction,
  wechslePasswortAction,
  type KontoState,
} from "@/lib/actions";
import PasswortFeld from "@/components/PasswortFeld";
import SubmitButton from "@/components/SubmitButton";

const KNOPF = "rounded-full border border-hairline px-4 py-1.5 text-[13px] text-ink hover:border-rule disabled:opacity-60";

const FELD =
  "w-full max-w-md rounded-lg border border-hairline bg-surface px-3 py-2 text-[14px] text-ink outline-none placeholder:text-faint focus:border-brand";

function Meldung({ state }: { state: KontoState }) {
  if (!state) return null;
  return (
    <p
      className={`mt-2 rounded-lg p-2 text-[12.5px] ${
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
export default function KontoPanel({ email, name, mitPasswort = true }: { email: string; name?: string | null; mitPasswort?: boolean }) {
  const [pwState, pwAction] = useActionState(wechslePasswortAction, null);
  const [abState, abAction] = useActionState(alleGeraeteAbmeldenAction, null);
  const [delState, delAction] = useActionState(loescheEigenesKontoAction, null);
  const [loeschenOffen, setLoeschenOffen] = useState(false);

  return (
    <section className="abschnitt space-y-6">
      <div>
        <h2 className="abschnitt-titel">Konto</h2>
        <p className="mt-1 text-[12.5px] text-muted">Angemeldet als {email}</p>
      </div>

      <form action={pwAction} className="space-y-2">
        <h3 className="text-[12.5px] font-medium text-ink">Passwort ändern</h3>
        {/* Ohne minLength: das AKTUELLE Passwort kann aus der Zeit vor der
            neuen Regel stammen und kuerzer sein. */}
        <input
          name="altesPasswort"
          type="password"
          placeholder="Aktuelles Passwort"
          autoComplete="current-password"
          required
          className={FELD}
        />
        <div className="max-w-md">
          <PasswortFeld name="neuesPasswort" label="Neues Passwort" email={email} athletName={name} klasse={`${FELD} pr-11`} />
        </div>
        <SubmitButton pendingText="Ändere…" className={KNOPF}>Ändern</SubmitButton>
        <p className="max-w-[80ch] text-[11.5px] leading-snug text-faint">
          Ein Wechsel meldet alle anderen Geräte ab. Dieses hier bleibt angemeldet.
        </p>
        <Meldung state={pwState} />
      </form>

      <form action={abAction} className="space-y-2 border-t border-hairline pt-4">
        <h3 className="text-[12.5px] font-medium text-ink">Andere Geräte abmelden</h3>
        <p className="max-w-[80ch] text-[11.5px] leading-snug text-faint">
          Beendet jede andere angemeldete Sitzung sofort — sinnvoll, wenn du dich irgendwo fremd angemeldet hast und
          nicht mehr drankommst.
        </p>
        <SubmitButton pendingText="Melde ab…" className={KNOPF}>Alle anderen abmelden</SubmitButton>
        <Meldung state={abState} />
      </form>

      {/* Bewusst DIREKT ueber dem Loeschknopf: wer loeschen will, sieht den
          Weg zum Sichern, ohne danach zu suchen. Vorher gab es ihn gar nicht,
          und das Loeschen ist unwiderruflich. */}
      <div className="space-y-2 border-t border-hairline pt-4">
        <h3 className="text-[12.5px] font-medium text-ink">Daten herunterladen</h3>
        <p className="max-w-[80ch] text-[11.5px] leading-snug text-faint">
          Alles, was zu deinem Konto gespeichert ist, als JSON-Datei: Trainings, Gesundheitsdaten, Gedächtnis,
          Chatverlauf, Plan, Wettkämpfe, Mahlzeiten. Zugangs-Tokens sind bewusst nicht dabei — sie sind ohne den
          Server-Schlüssel wertlos und gehören nicht in eine Datei, die weitergereicht wird.
        </p>
        <a
          href="/api/konto/export"
          className="inline-block rounded-full border border-hairline px-4 py-1.5 text-[13px] text-ink hover:border-rule"
        >
          Export herunterladen
        </a>
      </div>

      <div className="border-t border-hairline pt-4">
        <h3 className="text-[12.5px] font-medium text-rose-600 dark:text-rose-400">Konto löschen</h3>
        {!loeschenOffen ? (
          <button
            type="button"
            onClick={() => setLoeschenOffen(true)}
            className="mt-2 text-[12.5px] text-rose-600 hover:underline dark:text-rose-400"
          >
            Konto und alle Daten endgültig löschen
          </button>
        ) : (
          <form action={delAction} className="mt-2 space-y-2">
            <p className="max-w-[80ch] text-[11.5px] leading-snug text-faint">
              Gelöscht werden Trainings, Gesundheitsdaten, Gedächtnis, Chatverlauf, Plan und alle Geräte-Verbindungen
              samt Zugangsdaten. Das ist endgültig.
            </p>
            <p className="max-w-[80ch] text-[11.5px] leading-snug text-faint">
              <strong>Nicht</strong> mitgelöscht: Trainings, die schon auf deiner Uhr liegen, die App-Freigaben bei
              Strava und Garmin, und dein Telegram-Verlauf — die räumst du dort selbst ab.
            </p>
            {mitPasswort ? (
              <input name="passwort" type="password" placeholder="Passwort" required className={FELD} />
            ) : (
              // Nur Google, kein Passwort (lib/kontoLoeschen.ts): der Beweis ist
              // eine frische Anmeldung statt eines Passworts, das es nicht gibt.
              <p className="max-w-[80ch] text-[11.5px] leading-snug text-faint">
                Du meldest dich mit Google an und hast kein Passwort. Zur Sicherheit geht das Löschen nur, wenn du dich
                in den letzten 15 Minuten angemeldet hast — sonst melde dich einmal ab und wieder mit Google an.
              </p>
            )}
            <input name="bestaetigung" placeholder={`Zum Bestätigen: ${email}`} required className={FELD} />
            <div className="flex gap-2">
              <SubmitButton pendingText="Lösche…" className="rounded-full border border-rose-300 px-4 py-1.5 text-[13px] font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-60 dark:border-rose-900 dark:text-rose-400">Endgültig löschen</SubmitButton>
              <button
                type="button"
                onClick={() => setLoeschenOffen(false)}
                className="text-[12.5px] text-muted hover:underline"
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
