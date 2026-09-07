// Fehlerberichte an Sentry — NUR, wenn SENTRY_DSN gesetzt ist.
//
// Ohne die Variable wird nichts initialisiert, nichts gesammelt, nichts
// verschickt: die Datei ist dann ein leerer Import. Das ist die Verriegelung,
// die dieses Projekt fuer jeden externen Dienst verlangt (vgl. Mailversand:
// ohne RESEND_API_KEY laeuft alles unveraendert weiter).
//
// Was rausgeht, entscheidet lib/sentryFilter.ts — Stapelspur, Meldung, Route,
// Commit; keine Anfragekoerper, keine Cookies, keine Gesundheitsfelder.
// Bewusst kein Tracing (tracesSampleRate 0): Leistungsdaten braeuchten
// Anfrage-Details, die wir gerade nicht mitschicken wollen, und das
// Gratis-Kontingent (5'000 Fehler/Monat) ist fuer Fehler da.
import * as Sentry from "@sentry/nextjs";
import { bereinigeEreignis } from "./lib/sentryFilter";

if (process.env.SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? "development",
    release: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7),
    tracesSampleRate: 0,
    sendDefaultPii: false,
    beforeSend: (ereignis) => bereinigeEreignis(ereignis),
    beforeSendTransaction: () => null,
  });
}
