// Next.js ruft register() einmal je Laufzeit beim Start — der vorgesehene
// Ort, um einen Fehlerdienst anzuschliessen, ohne jede Route anzufassen.
//
// onRequestError faengt, was in Server-Komponenten, Route-Handlern und
// Server Actions wirft — also genau die 500er, die heute nur ein Athlet
// bemerkt. Beides ist ueber SENTRY_DSN verriegelt: fehlt die Variable, laedt
// register() eine Datei, die nichts tut, und captureRequestError laeuft ins
// Leere, weil kein Client initialisiert ist.
//
// BEWUSST OHNE withSentryConfig in next.config.ts: das Build-Plugin dient
// dem Quellkarten-Upload und der Client-Instrumentierung. Beides braucht
// weitere Schluessel (SENTRY_AUTH_TOKEN, NEXT_PUBLIC_SENTRY_DSN) und aendert
// den Build — fuer den ersten Schritt reicht der Server, und der ist der Ort,
// an dem Gesundheitsdaten liegen; dort muss der Filter (lib/sentryFilter.ts)
// zuerst sitzen.
import * as Sentry from "@sentry/nextjs";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./sentry.server.config");
  }
  if (process.env.NEXT_RUNTIME === "edge") {
    await import("./sentry.edge.config");
  }
}

export const onRequestError = Sentry.captureRequestError;
