import Markdown from "./Markdown";
import type { Frage } from "@/lib/faq";

/**
 * Fragen als native Aufklapper: kein Skript, per Tastatur bedienbar, und
 * Chrome oeffnet ein <details> von selbst, wenn die Suche im Browser den
 * Text darin trifft. Das Plus dreht sich beim Oeffnen zum Kreuz, die
 * Antwort kommt herein (globals.css, details) — Rueckmeldung, nicht Zierde.
 */
export default function Faq({ fragen }: { fragen: Frage[] }) {
  return (
    <div className="border-t border-linie">
      {fragen.map((f) => (
        <details key={f.frage} className="border-b border-linie">
          <summary className="flex cursor-pointer list-none items-baseline justify-between gap-6 py-4 text-[16px] font-bold leading-snug text-tinte [&::-webkit-details-marker]:hidden sm:text-[17px]">
            <span>{f.frage}</span>
            <span aria-hidden="true" className="plus shrink-0 text-[26px] font-light leading-none text-grau">
              +
            </span>
          </summary>
          <div className="pb-5 pr-0 sm:pr-16">
            <Markdown text={f.antwort} />
          </div>
        </details>
      ))}
    </div>
  );
}
