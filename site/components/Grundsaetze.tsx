import Markdown from "./Markdown";
import type { Grundsatz } from "@/lib/grundsaetze";

/**
 * Die Grundsätze in zwei Spalten (globals.css, .paare): der Grundsatz in eigenen Worten, darunter seine
 * Studien — Autoren und Jahr fett, der Titel als Link auf die DOI, dahinter
 * die Zeitschrift. Bewusst ohne Nummern: es sind Grundsätze, keine Liste,
 * die man abzählt (siehe CLAUDE.md, „Die Trainingsgrundlagen sind intern“).
 *
 * Auf dem Handy eine Spalte, ab md zwei.
 */
export default function Grundsaetze({ liste }: { liste: Grundsatz[] }) {
  return (
    <ul className="paare">
      {liste.map((g) => (
        <li key={g.titel} className="hebe">
          <h3 className="titel-reihe">{g.titel}</h3>
          <div className="mt-4 max-w-[36rem]">
            <Markdown text={g.text} />
          </div>
          <p className="mt-6 text-[15px] font-semibold">{g.studien.length === 1 ? "Studie" : "Studien"}</p>
          <ul className="mt-2 max-w-[36rem] space-y-2.5 text-[15px] leading-[1.5] text-grau">
            {g.studien.map((s) => (
              <li key={s.doi}>
                <span className="font-semibold text-tinte">
                  {s.autoren} {s.jahr}
                </span>
                {" · "}
                <a href={`https://doi.org/${s.doi}`} rel="noreferrer" className="link text-tinte [overflow-wrap:anywhere]">
                  {s.titel}
                </a>
                {" · "}
                {s.zeitschrift}
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}
