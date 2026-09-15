// Fehlerberichte aus dem BROWSER an Sentry — NUR, wenn NEXT_PUBLIC_SENTRY_DSN
// gesetzt ist. Gegenstueck zu sentry.server.config.ts (Server), mit demselben
// Filter: was rausgeht, entscheidet lib/sentryFilter.ts.
//
// Warum es das braucht: bis zum 15.09.2026 war Sentry nur serverseitig
// verdrahtet. Ein Fehler im Chat-Client, in einem Formular oder in einer
// Fehlerseite (app/error.tsx) landete ausschliesslich in der Browser-Konsole
// des Athleten — also nirgends, wo der Betreiber es sieht.
//
// Next.js laedt diese Datei vor dem ersten Rendern im Browser. Das SDK wird
// DYNAMISCH importiert: ohne die Variable ist der Zweig toter Code, und die
// rund 100 KB landen nicht im Bundle jeder Seite. NEXT_PUBLIC_-Variablen werden
// beim Build fest eingesetzt — der Schalter wirkt also erst mit einem neuen
// Deploy, nicht sofort wie SENTRY_DSN auf dem Server.
//
// Kein Tracing, kein Session Replay: beides braeuchte Anfrage- und
// Bildschirminhalte, die diese App (Gesundheitsdaten, Chat) nicht mitschickt.
import { bereinigeEreignis } from "./lib/sentryFilter";

if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
  void import("@sentry/nextjs")
    .then((Sentry) => {
      Sentry.init({
        dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
        environment: process.env.NODE_ENV ?? "development",
        tracesSampleRate: 0,
        sendDefaultPii: false,
        beforeSend: (ereignis) => bereinigeEreignis(ereignis),
        beforeSendTransaction: () => null,
      });
    })
    .catch(() => {
      // Ein Fehlerdienst, der selbst nicht laedt, darf die Seite nicht kosten.
    });
}
