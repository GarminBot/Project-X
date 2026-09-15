"use client";

// Letzte Verteidigungslinie: greift NUR, wenn das Wurzel-Layout selbst wirft.
//
// app/error.tsx umschliesst alles UNTERHALB des Wurzel-Layouts, aber nicht das
// Layout selbst. Und dieses Layout tut echte Arbeit — es liest die Sitzung und
// fragt die Datenbank nach der Admin-Rolle (`getCurrentUser`, `isAdmin`). Faellt
// dort etwas aus, greift error.tsx nicht mehr, und ohne diese Datei stuende der
// Athlet vor einer weissen Seite.
//
// BEWUSST OHNE JEDE ABHAENGIGKEIT: keine Tailwind-Klassen, kein globals.css,
// keine Schrift, kein Link-Komponente. Diese Datei ERSETZT das Wurzel-Layout —
// alles, was sie zusaetzlich laedt, ist eine weitere Sache, die im selben
// Moment kaputt sein kann. Inline-Stile sind hier kein Schludrian, sondern der
// Punkt. Deshalb steht auch `lang="de"` hier nochmal: es kam sonst aus dem
// Layout, das gerade nicht laeuft.
// Die eine Ausnahme von "ohne Abhaengigkeit": useEffect ist React selbst, das
// die Komponente ohnehin traegt. Der Sentry-Aufruf darin ist dynamisch und
// gefangen — schlaegt er fehl, sieht der Athlet die Seite trotzdem.
import { useEffect } from "react";

export default function GlobalError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  useEffect(() => {
    console.error("Fehler im Wurzel-Layout:", error);
    if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
      void import("@sentry/nextjs")
        .then((Sentry) => Sentry.captureException(error))
        .catch(() => {});
    }
  }, [error]);

  return (
    <html lang="de">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#f6f7f5",
          color: "#141713",
          fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
        }}
      >
        <main style={{ maxWidth: "28rem", padding: "2rem", textAlign: "center" }}>
          <h1 style={{ fontSize: "1.25rem", margin: "0 0 0.75rem" }}>Die App konnte nicht starten</h1>
          <p style={{ fontSize: "0.875rem", lineHeight: 1.5, color: "#4a4f47", margin: 0 }}>
            Das ist ein Fehler auf meiner Seite, nicht bei dir. Deine Daten sind davon nicht
            betroffen.
          </p>
          <button
            onClick={() => unstable_retry()}
            style={{
              marginTop: "1.5rem",
              border: 0,
              borderRadius: "9999px",
              padding: "0.5rem 1.25rem",
              fontSize: "0.8125rem",
              background: "#1f6b4d",
              color: "#ffffff",
              cursor: "pointer",
            }}
          >
            Nochmal versuchen
          </button>
          {error.digest ? (
            <p style={{ marginTop: "1.5rem", fontSize: "0.75rem", color: "#6b7066" }}>
              Kennung fuer das Protokoll: <code>{error.digest}</code>
            </p>
          ) : null}
        </main>
      </body>
    </html>
  );
}
