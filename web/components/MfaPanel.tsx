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

// Klartext-Sprache: Haarlinien statt Flaechen, eine gefuellte Farbe nur dort,
// wo etwas angestossen wird.
const KNOPF =
  "rounded-full bg-brand px-4 py-1.5 text-[13px] font-medium text-brand-foreground hover:opacity-90 disabled:opacity-50";
const KNOPF_GRAU =
  "rounded-full border border-hairline px-4 py-1.5 text-[13px] text-ink hover:border-rule disabled:opacity-50";

export default function MfaPanel({ lage, pflicht }: { lage: MfaLage; pflicht: boolean }) {
  const [start, starteAction, startBusy] = useActionState<MfaState, FormData>(starteMfaAction, {});
  const [best, bestAction, bestBusy] = useActionState<MfaState, FormData>(bestaetigeMfaAction, {});
  const [weg, wegAction, wegBusy] = useActionState<MfaState, FormData>(entferneMfaAction, {});

  // Nach dem Bestaetigen zeigt die Serverantwort den Erfolg; die Lage selbst
  // kommt beim naechsten Laden frisch.
  const aktiv = lage.aktiv || best.ok === true;
  const inEinrichtung = Boolean(start.qr) && !best.ok;

  return (
    <section className="border-t border-hairline pt-4">
      <h2 className="mb-3 text-[11px] font-medium uppercase tracking-[0.11em] text-faint">Zweiter Faktor</h2>

      {pflicht && !aktiv && (
        <p className="mb-3 border-l-2 border-amber-500 pl-3 text-[13px] text-amber-700 dark:text-amber-400">
          Dein Konto hat Administratorrechte — es steuert die Engines aller Athleten und kann Konten löschen. Dafür ist
          ein Passwort allein zu wenig. Richte hier einen zweiten Faktor ein, danach ist <code>/admin</code> wieder
          erreichbar.
        </p>
      )}

      {aktiv && !inEinrichtung ? (
        <>
          <p className="text-[13.5px] text-emerald-600 dark:text-emerald-400">
            Aktiv. Bei der Anmeldung fragt der Coach nach einem Code aus deiner App.
          </p>
          {lage.anzahl < 2 && (
            <p className="mt-1 text-[12px] text-faint">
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
          {weg.text && <p className="mt-2 text-[13.5px] text-muted">{weg.text}</p>}
        </>
      ) : inEinrichtung ? (
        <div className="mt-3 space-y-3">
          <p className="max-w-[80ch] text-[13.5px] text-muted">
            Scanne den Code mit einer Authenticator-App (Google Authenticator, Aegis, 1Password, …) und gib dann die
            sechs Ziffern ein, die sie anzeigt.
          </p>
          {/* Der QR-Code kommt als SVG von Supabase. */}
          <div
            className="w-44 rounded-xl bg-white p-2"
            // eslint-disable-next-line react/no-danger
            dangerouslySetInnerHTML={{ __html: start.qr ?? "" }}
          />
          <details className="text-[12px] text-faint">
            <summary className="cursor-pointer">Kein Scanner? Geheimnis von Hand eingeben</summary>
            <code className="mt-1 block break-all rounded border border-hairline bg-surface-2 p-2">{start.geheimnis}</code>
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
              className="w-32 rounded-lg border border-hairline bg-surface px-3 py-2 text-center tracking-widest text-ink outline-none focus:border-brand"
            />
            <button type="submit" disabled={bestBusy} className={KNOPF}>
              {bestBusy ? "Wird geprüft …" : "Aktivieren"}
            </button>
          </form>
          {best.text && !best.ok && <p className="text-[13px] text-rose-600 dark:text-rose-400">{best.text}</p>}
        </div>
      ) : (
        <>
          <p className="mt-2 text-[13.5px] text-muted">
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

      {start.text && start.ok === false && <p className="mt-2 text-[13px] text-rose-600 dark:text-rose-400">{start.text}</p>}
      {best.ok && <p className="text-[13.5px] text-emerald-600 dark:text-emerald-400">{best.text}</p>}
    </section>
  );
}
