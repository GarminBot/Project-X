// Dasselbe wie sentry.server.config.ts, fuer die Edge-Laufzeit — falls je
// eine Route dort laeuft. Heute laeuft alles auf Node ("nodejs"), die Datei
// ist die Vollstaendigkeit halber da und genauso verriegelt: ohne SENTRY_DSN
// passiert nichts.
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
