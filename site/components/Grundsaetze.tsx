import Markdown from "./Markdown";
import type { Grundsatz } from "@/lib/grundsaetze";

/**
 * Die Grundsätze als Karten: der Grundsatz in eigenen Worten, darunter seine
 * Studien — Autoren und Jahr fett, der Titel als Link auf die DOI, dahinter
 * die Zeitschrift. Bewusst ohne Nummern: es sind Grundsätze, keine Liste,
 * die man abzählt (siehe CLAUDE.md, „Die Trainingsgrundlagen sind intern“).
 *
 * Auf dem Handy eine Spalte, ab md zwei.
 */
export default function Grundsaetze({ liste }: { liste: Grundsatz[] }) {
  return (
    <ul className="staffel grid gap-4 md:grid-cols-2 lg:gap-6">
      {liste.map((g) => (
        <li key={g.titel} className="hebe flex flex-col rounded-[16px] border border-linie bg-papier p-5 min-[360px]:p-7">
          <h3 className="text-[21px] font-extrabold leading-[1.15] tracking-[-0.02em] text-tinte sm:text-[23px]">{g.titel}</h3>
          <div className="mt-3 [&_p]:text-[16px]">
            <Markdown text={g.text} />
          </div>
          <p className="mt-6 text-[12px] font-semibold uppercase tracking-[0.06em] text-grau">{g.studien.length === 1 ? "Studie" : "Studien"}</p>
          <ul className="mt-2 divide-y divide-linie border-t border-linie text-[14px] leading-[1.5] text-grau">
            {g.studien.map((s) => (
              <li key={s.doi} className="py-2.5">
                <span className="font-semibold text-tinte">
                  {s.autoren} {s.jahr}
                </span>
                {" · "}
                <a href={`https://doi.org/${s.doi}`} rel="noreferrer" className="text-tinte underline decoration-linie underline-offset-[3px] [overflow-wrap:anywhere] hover:decoration-current">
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
