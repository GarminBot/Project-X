"use client";

// Zweiter Faktor einrichten, ansehen, entfernen.
//
// Alles laeuft ueber Server Actions: die Sitzungs-Cookies sind httpOnly, ein
// Browser-Client koennte die Sitzung gar nicht lesen. Der QR-Code kommt
// deshalb als fertiges SVG vom Server und wird hier nur eingesetzt.
import { useActionState } from "react";
import type { MfaLage } from "@/lib/supabase/mfa";
import { bestaetigeMfaAction, entferneMfaAction, starteMfaAction } from "@/lib/mfaActions";
import type { MfaState } from "@/lib/mfaActions";

const KNOPF =
  "rounded-full bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50";
const KNOPF_GRAU =
  "rounded-full border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800";

export default function MfaPanel({ lage, pflicht }: { lage: MfaLage; pflicht: boolean }) {
  const [start, starteAction, startBusy] = useActionState<MfaState, FormData>(starteMfaAction, {});
  const [best, bestAction, bestBusy] = useActionState<MfaState, FormData>(bestaetigeMfaAction, {});
  const [weg, wegAction, wegBusy] = useActionState<MfaState, FormData>(entferneMfaAction, {});

  // Nach dem Bestaetigen zeigt die Serverantwort den Erfolg; die Lage selbst
  // kommt beim naechsten Laden frisch.
  const aktiv = lage.aktiv || best.ok === true;
  const inEinrichtung = Boolean(start.qr) && !best.ok;

  return (
    <section className="rounded-2xl border border-surface-border p-5">
      <h2 className="font-display text-sm font-semibold uppercase tracking-wide">Zweiter Faktor</h2>

      {pflicht && !aktiv && (
        <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          Dein Konto hat Administratorrechte — es steuert die Engines aller Athleten und kann Konten löschen. Dafür ist
          ein Passwort allein zu wenig. Richte hier einen zweiten Faktor ein, danach ist <code>/admin</code> wieder
          erreichbar.
        </p>
      )}

      {aktiv && !inEinrichtung ? (
        <>
          <p className="mt-2 text-sm text-emerald-700 dark:text-emerald-400">
            Aktiv. Bei der Anmeldung fragt der Coach nach einem Code aus deiner App.
          </p>
          {lage.anzahl < 2 && (
            <p className="mt-2 text-xs text-zinc-500">
              Es gibt bewusst keine Wiederherstellungs-Codes. Verlierst du dein Gerät, kann nur der Betreiber den
              Faktor zurücksetzen. Wer das vermeiden will, richtet einen zweiten Faktor auf einem anderen Gerät ein.
            </p>
          )}
          {lage.faktorId && (
            <form action={wegAction} className="mt-3">
              <input type="hidden" name="faktorId" value={lage.faktorId} />
              <button type="submit" disabled={wegBusy} className={KNOPF_GRAU}>
                {wegBusy ? "Wird entfernt …" : "Zweiten Faktor entfernen"}
              </button>
            </form>
          )}
          {weg.text && <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">{weg.text}</p>}
        </>
      ) : inEinrichtung ? (
        <div className="mt-3 space-y-3">
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Scanne den Code mit einer Authenticator-App (Google Authenticator, Aegis, 1Password, …) und gib dann die
            sechs Ziffern ein, die sie anzeigt.
          </p>
          {/* Der QR-Code kommt als SVG von Supabase. */}
          <div
            className="w-44 rounded-xl bg-white p-2"
            // eslint-disable-next-line react/no-danger
            dangerouslySetInnerHTML={{ __html: start.qr ?? "" }}
          />
          <details className="text-xs text-zinc-500">
            <summary className="cursor-pointer">Kein Scanner? Geheimnis von Hand eingeben</summary>
            <code className="mt-1 block break-all rounded bg-zinc-100 p-2 dark:bg-zinc-800">{start.geheimnis}</code>
          </details>
          <form action={bestAction} className="flex gap-2">
            <input type="hidden" name="faktorId" value={start.faktorId ?? ""} />
            <input
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="123456"
              maxLength={6}
              required
              className="w-32 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-center tracking-widest outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900"
            />
            <button type="submit" disabled={bestBusy} className={KNOPF}>
              {bestBusy ? "Wird geprüft …" : "Aktivieren"}
            </button>
          </form>
          {best.text && !best.ok && <p className="text-sm text-red-600">{best.text}</p>}
        </div>
      ) : (
        <>
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
            Zusätzlich zum Passwort ein Code aus einer App auf deinem Handy. Wer dein Passwort kennt, kommt damit
            trotzdem nicht hinein.
          </p>
          <form action={starteAction} className="mt-3">
            <button type="submit" disabled={startBusy} className={KNOPF}>
              {startBusy ? "Wird vorbereitet …" : "Einrichten"}
            </button>
          </form>
        </>
      )}

      {start.text && start.ok === false && <p className="mt-2 text-sm text-red-600">{start.text}</p>}
      {best.ok && <p className="mt-2 text-sm text-emerald-700 dark:text-emerald-400">{best.text}</p>}
    </section>
  );
}
