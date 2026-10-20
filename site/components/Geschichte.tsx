import Markdown from "./Markdown";
import TeamFoto from "./TeamFoto";
import { inhalt } from "@/lib/inhalte";
import { abschnitte } from "@/lib/kopf";
import { teamAus } from "@/lib/team";
import { teamFotoDa } from "@/lib/teamFoto";

/**
 * „Wie Sniixx entstand“ auf /ueber (content/geschichte.md, Antworten von Fynn
 * und Erich vom 19.10.2026): links die Geschichte, rechts ein Zitat mit Foto,
 * Name und Rolle der Person aus content/team.md. Steht `zitat_von` nicht im
 * Team, bricht der Bau — ein Zitat ohne Person dahinter wäre wertlos.
 */
export default function Geschichte() {
  const { kopf, text } = inhalt("geschichte.md");
  const team = teamAus(abschnitte(inhalt("team.md").text).teile, teamFotoDa);
  const von = team.find((m) => m.name === kopf.zitat_von);
  if (kopf.zitat && !von) throw new Error(`content/geschichte.md: „${kopf.zitat_von}“ steht nicht in content/team.md`);
  return (
    <section id="geschichte" aria-labelledby="geschichte-titel" className="scroll-mt-24 border-t border-linie pt-16 sm:pt-24">
      <div className="grid gap-10 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:gap-16">
        <div className="hebe">
          <h2 id="geschichte-titel" className="text-[34px] font-extrabold leading-[1.0] tracking-[-0.035em] text-tinte sm:text-[48px]">
            {kopf.titel}
          </h2>
          <div className="mt-6 max-w-[62ch] space-y-4">
            <Markdown text={text} />
          </div>
        </div>
        {kopf.zitat && von && (
          <figure className="hebe self-start rounded-[16px] border border-linie bg-papier p-6 sm:p-8">
            <span aria-hidden="true" className="block text-[64px] font-extrabold leading-[0.6] text-akzent">
              „
            </span>
            <blockquote className="mt-4 text-[20px] font-semibold leading-[1.45] tracking-[-0.01em] text-tinte sm:text-[22px]">
              <p>{kopf.zitat}</p>
            </blockquote>
            <figcaption className="mt-6 flex items-center gap-4">
              {von.foto ? (
                <TeamFoto name={von.foto} variante="quadrat" sizes="56px" alt="" className="h-14 w-14 shrink-0 rounded-full" />
              ) : (
                <span aria-hidden className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-toenung text-[18px] font-extrabold text-tinte">
                  {von.initialen}
                </span>
              )}
              <span>
                <span className="block text-[16px] font-extrabold text-tinte">{von.name}</span>
                <span className="block text-[14px] text-grau">{von.rolle}</span>
              </span>
            </figcaption>
          </figure>
        )}
      </div>
    </section>
  );
}
