// 404 — und der wichtigste Fall ist NICHT der Tippfehler in der Adresse.
//
// `requireAdmin` (lib/auth.ts) ruft bei einem Nicht-Admin absichtlich
// `notFound()` auf, statt "verboten" zu antworten: wer keine Rechte hat, soll
// gar nicht erfahren, dass es /admin gibt. Diese Seite ist damit garantiert
// erreichbar — und ohne sie sah der Athlet die nackte Next.js-Standardseite,
// englisch und ohne jeden Weg zurueck.
//
// Bewusst KEIN Hinweis auf fehlende Rechte: das waere genau die Auskunft, die
// der notFound()-Aufruf vermeiden soll.
import Link from "next/link";

export const metadata = { title: "Nicht gefunden — AI-Coach" };

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md py-12 text-center">
      <p className="font-display text-5xl font-bold text-brand">404</p>
      <h1 className="mt-4 text-xl font-semibold">Diese Seite gibt es nicht</h1>
      <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
        Vielleicht hat sich die Adresse geaendert, oder der Link ist alt. Deine Daten sind davon
        nicht betroffen.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Link
          href="/"
          className="rounded-full bg-brand px-4 py-1.5 text-xs font-medium text-brand-foreground hover:opacity-90"
        >
          Zum Dashboard
        </Link>
        <Link
          href="/coach"
          className="rounded-full border border-surface-border px-4 py-1.5 text-xs font-medium hover:bg-background-alt"
        >
          Zum Coach
        </Link>
      </div>
    </div>
  );
}
