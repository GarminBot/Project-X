import Markdown from "./Markdown";
import type { Frage } from "@/lib/faq";

/**
 * Fragen als native Aufklapper: kein Skript, per Tastatur bedienbar, und
 * Chrome oeffnet ein <details> von selbst, wenn die Suche im Browser den
 * Text darin trifft. Jede Frage ist ein Feld; offen bekommt es die rote
 * Kante, das Plus dreht sich zum Kreuz (globals.css, .frage).
 */
export default function Faq({ fragen }: { fragen: Frage[] }) {
  return (
    <div>
      {fragen.map((f) => (
        <details key={f.frage} className="frage">
          <summary>
            <span>{f.frage}</span>
            <span aria-hidden="true" className="plus shrink-0 text-akzent">
              +
            </span>
          </summary>
          <div>
            <Markdown text={f.antwort} />
          </div>
        </details>
      ))}
    </div>
  );
}
