// Das Trainings-Wissenschafts-Referenzdokument, in der App lesbar.
//
// Warum: /profil verlinkte darauf mit einer festen GitHub-URL
// (github.com/GarminBot/Project-X/...). Das Repo ist privat — für jeden
// Tester ausser dem Besitzer endet dieser Link auf einer 404- oder
// Login-Seite. Genau die Stelle, an der die App erklärt, dass ihre
// Trainingslogik nicht aus dem Bauch des Modells kommt, führte damit ins
// Leere.
//
// Der Text liegt ohnehin als Modul im Code (lib/frameworkDoc.ts, von dort
// speist sich auch der Coach-Kontext) — es braucht also keinen Dateizugriff
// zur Laufzeit und nichts, was beim Hosten fehlen könnte.

import { frameworkSections } from "@/lib/frameworkDoc";

export const metadata = { title: "Trainingswissenschaft — AI-Coach" };

export default function FrameworkPage() {
  const sections = frameworkSections();

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <h1 className="text-xl font-semibold">Worauf dein Coach sich stützt</h1>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          Zonen, Periodisierung, Tapering, Erholung und Ernährung leitet dein Coach nicht aus
          Bauchgefühl her, sondern aus diesem Referenzdokument. Es geht bei jeder Planung mit —
          du liest hier also genau das, was auch er liest.
        </p>
      </header>

      <nav className="rounded-2xl border border-surface-border bg-surface p-4">
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">Inhalt</h2>
        <ol className="grid gap-1 text-sm sm:grid-cols-2">
          {sections.map((s) => (
            <li key={s.nummer}>
              <a href={`#abschnitt-${s.nummer}`} className="text-brand hover:underline">
                {s.nummer}. {s.titel}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      {sections.map((s) => (
        <section
          key={s.nummer}
          id={`abschnitt-${s.nummer}`}
          className="scroll-mt-20 rounded-2xl border border-surface-border bg-surface p-4"
        >
          <h2 className="mb-2 font-semibold">
            {s.nummer}. {s.titel}
          </h2>
          <pre className="overflow-x-auto whitespace-pre-wrap break-words font-sans text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
            {/* Die eigene "## N. Titel"-Zeile raus, sonst steht die Überschrift doppelt. */}
            {s.inhalt.replace(/^\s*##\s.*\n/, "").trim()}
          </pre>
        </section>
      ))}

      <p className="text-xs text-zinc-500">
        Keine medizinische Beratung. Bei Schmerzen oder Krankheitssymptomen gilt der Arztbesuch,
        nicht dieser Text.
      </p>
    </div>
  );
}
