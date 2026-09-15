import Markdown from "./Markdown";
import type { Frage } from "@/lib/faq";

/**
 * Fragen als native Aufklapper: kein Skript, per Tastatur bedienbar, und
 * Chrome oeffnet ein <details> von selbst, wenn die Suche im Browser den
 * Text darin trifft. Das Plus rechts ist ein Zeichen, kein Icon.
 */
export default function Faq({ fragen }: { fragen: Frage[] }) {
  return (
    <div className="border-t border-linie">
      {fragen.map((f) => (
        <details key={f.frage} className="group border-b border-linie">
          <summary className="flex cursor-pointer list-none items-baseline justify-between gap-6 py-5 text-[18px] font-bold leading-snug text-tinte [&::-webkit-details-marker]:hidden">
            <span>{f.frage}</span>
            <span aria-hidden="true" className="shrink-0 text-[22px] font-normal leading-none text-grau group-open:hidden">
              +
            </span>
            <span aria-hidden="true" className="hidden shrink-0 text-[22px] font-normal leading-none text-grau group-open:inline">
              –
            </span>
          </summary>
          <div className="pb-6 pr-0 sm:pr-16">
            <Markdown text={f.antwort} />
          </div>
        </details>
      ))}
    </div>
  );
}
