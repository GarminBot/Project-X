import Markdown from "./Markdown";
import TeamFoto from "./TeamFoto";
import type { Mitglied } from "@/lib/team";

/** Der erste Satz eines Absatzes — für die Kurzfassung auf der Startseite. */
export function ersterSatz(text: string): string {
  const absatz = text.trim().split(/\n\s*\n/)[0].replace(/\s+/g, " ");
  const m = /^.*?[.!?](?=\s|$)/.exec(absatz);
  return m ? m[0] : absatz;
}

/**
 * Die Menschen hinter Sniixx als Karten auf der Startseite: Foto (oder,
 * solange keines da ist, die Initialen), Name, Rolle, EIN Satz (seit dem
 * 01.12.2026; vorher der ganze Absatz). Ausführlich, mit grossem Foto und
 * Steckbrief, stehen sie auf /ueber (components/TeamPortraet.tsx).
 *
 * Das Foto ist der quadratische Ausschnitt (400 px), gezeigt in 64 px
 * (Handy) bzw. 80 px.
 */
export default function Team({ mitglieder, kompakt = false }: { mitglieder: Mitglied[]; kompakt?: boolean }) {
  return (
    <ul className="staffel grid gap-3 sm:grid-cols-2 lg:gap-5">
      {mitglieder.map((m) => (
        <li key={m.name} className="hebe flex items-start gap-4 rounded-[16px] border border-linie bg-papier p-4 sm:gap-5 sm:p-5">
          {m.foto ? (
            <TeamFoto name={m.foto} variante="quadrat" sizes="80px" alt={`${m.name}, ${m.rolle}`} className="h-16 w-16 shrink-0 rounded-full sm:h-20 sm:w-20" />
          ) : (
            <div aria-hidden className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-toenung text-[24px] font-extrabold tracking-[-0.03em] text-tinte sm:h-20 sm:w-20 sm:text-[28px]">
              {m.initialen}
            </div>
          )}
          <div className="min-w-0">
            <h3 className="titel-block text-tinte">{m.name}</h3>
            <p className="mt-1 text-[12px] font-semibold uppercase tracking-[0.06em] text-akzent">{m.rolle}</p>
            {kompakt ? (
              <p className="mt-2 text-[15px] leading-[1.5] text-grau">{ersterSatz(m.text)}</p>
            ) : (
              <div className="mt-3">
                <Markdown text={m.text} />
              </div>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
