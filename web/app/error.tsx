"use client";

// Fehlergrenze fuer alles unterhalb des Wurzel-Layouts.
//
// Vorher gab es im ganzen Projekt KEINE einzige Fehlergrenze: eine geworfene
// Server-Komponente endete auf Next.js' englischer Standardseite ohne Weg
// zurueck. Genau das hat der Betreiber schon zweimal live erlebt — nach einer
// vergessenen Migration ("This page couldn't load") war die App fuer den
// Athleten eine Sackgasse.
//
// Zwei bewusste Entscheidungen:
//
// 1. DIE KENNUNG WIRD ANGEZEIGT. `error.digest` ist ein Hash, den Next.js auch
//    ins Server-Log schreibt; die eigentliche Fehlermeldung wird in Produktion
//    absichtlich NICHT an den Browser gegeben (sie koennte Interna enthalten).
//    Die Kennung ist damit das einzige Bindeglied zwischen "bei mir kam ein
//    Fehler" und der Zeile im Log — bei vier Testern, die per Nachricht
//    melden, ist das der Unterschied zwischen Suche und Fund.
//
// 2. `unstable_retry` STATT `reset`. Seit Next 16.2 laedt retry die Daten neu
//    und rendert dann erst; `reset` raeumt nur den Fehlerzustand ab und
//    zeigt bei einem Datenfehler sofort wieder denselben Fehler. Die
//    haeufigste Ursache hier ist ein kurzzeitig nicht erreichbarer
//    Datenbank-Pooler — genau der Fall, den ein echtes Neuladen loest.
import { useEffect } from "react";
import Link from "next/link";

export default function ErrorPage({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  useEffect(() => {
    // Landet in Vercels Function-Log bzw. der Browser-Konsole — die einzige
    // Spur, die es von einem Fehler im Client-Teil sonst gaebe.
    console.error("Unbehandelter Fehler in der Oberflaeche:", error);
    // Und an Sentry, sobald der Browser-Teil eingeschaltet ist
    // (instrumentation-client.ts). Dynamisch geladen: ohne die Variable ist
    // der Zweig toter Code, und das SDK landet nicht im Bundle jeder Seite.
    if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
      void import("@sentry/nextjs")
        .then((Sentry) => Sentry.captureException(error))
        .catch(() => {});
    }
  }, [error]);

  return (
    <div className="mx-auto max-w-md py-12 text-center">
      <p className="font-display text-4xl font-bold text-brand">Ups</p>
      <h1 className="mt-4 text-xl font-semibold">Da ist etwas schiefgelaufen</h1>
      <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
        Diese Seite konnte nicht geladen werden. Deine Trainings- und Gesundheitsdaten sind davon
        nicht betroffen — es ist nur die Anzeige.
      </p>

      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <button
          onClick={() => unstable_retry()}
          className="rounded-full bg-brand px-4 py-1.5 text-xs font-medium text-brand-foreground hover:opacity-90"
        >
          Nochmal versuchen
        </button>
        <Link
          href="/"
          className="rounded-full border border-surface-border px-4 py-1.5 text-xs font-medium hover:bg-background-alt"
        >
          Zum Dashboard
        </Link>
      </div>

      {error.digest ? (
        <p className="mt-6 text-xs text-zinc-500">
          Kommt es wieder, schick mir diese Kennung — damit finde ich den Fehler im Protokoll:
          <br />
          <code className="mt-1 inline-block rounded bg-background-alt px-2 py-1 font-mono">
            {error.digest}
          </code>
        </p>
      ) : null}
    </div>
  );
}
