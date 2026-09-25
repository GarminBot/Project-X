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
          // Papier und Tinte aus app/globals.css — hier ohne Stylesheet, weil
          // genau das Layout gescheitert ist, das es laedt.
          background: "#faf7f6",
          color: "#1c1414",
          fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
        }}
      >
        <main style={{ maxWidth: "28rem", padding: "2rem", textAlign: "center" }}>
          <h1 style={{ fontSize: "1.5rem", lineHeight: 1.15, letterSpacing: "-0.03em", fontWeight: 800, margin: "0 0 0.75rem" }}>Die App konnte nicht starten</h1>
          <p style={{ fontSize: "0.875rem", lineHeight: 1.5, color: "#62585a", margin: 0 }}>
            Das ist ein Fehler auf meiner Seite, nicht bei dir. Deine Daten sind davon nicht
            betroffen.
          </p>
          <button
            onClick={() => unstable_retry()}
            style={{
              marginTop: "1.5rem",
              border: 0,
              borderRadius: "10px",
              height: "48px",
              padding: "0 20px",
              fontSize: "15px",
              fontWeight: 600,
              background: "#d92b20",
              color: "#ffffff",
              cursor: "pointer",
            }}
          >
            Nochmal versuchen
          </button>
          {error.digest ? (
            <p style={{ marginTop: "1.5rem", fontSize: "0.75rem", color: "#756a6c" }}>
              Kennung fuer das Protokoll: <code>{error.digest}</code>
            </p>
          ) : null}
        </main>
      </body>
    </html>
  );
}
