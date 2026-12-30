import Markdown from "./Markdown";
import TeamFoto from "./TeamFoto";
import { inhalt } from "@/lib/inhalte";
import { abschnitte } from "@/lib/kopf";
import { teamAus } from "@/lib/team";
import { teamFotoDa } from "@/lib/teamFoto";

/**
 * „Wie Sniixx entstand“ auf /ueber (content/geschichte.md, Antworten von Fynn
 * und Erich vom 19.10.2026): weiss die Geschichte, darunter schwarz das Zitat, gross, mit Foto,
 * Name und Rolle der Person aus content/team.md. Steht `zitat_von` nicht im
 * Team, bricht der Bau — ein Zitat ohne Person dahinter wäre wertlos.
 */
export default function Geschichte() {
  const { kopf, text } = inhalt("geschichte.md");
  const team = teamAus(abschnitte(inhalt("team.md").text).teile, teamFotoDa);
  const von = team.find((m) => m.name === kopf.zitat_von);
  if (kopf.zitat && !von) throw new Error(`content/geschichte.md: „${kopf.zitat_von}“ steht nicht in content/team.md`);
  return (
    <section id="geschichte" aria-labelledby="geschichte-titel" className="scroll-mt-16">
      <div className="raum hell">
        <div className="breit">
          <h2 id="geschichte-titel" className="hebe titel-riese">
            {kopf.titel}
          </h2>
          <div className="hebe mt-8 sm:mt-12">
            <Markdown text={text} className="spalten" />
          </div>
        </div>
      </div>
      {kopf.zitat && von && (
        <div className="raum">
          <figure className="breit hebe zitat">
            <blockquote>
              <p>«{kopf.zitat}»</p>
            </blockquote>
            <figcaption>
              {von.foto ? (
                <TeamFoto name={von.foto} variante="quadrat" sizes="72px" alt="" className="h-[72px] w-[72px] shrink-0 grayscale" />
              ) : (
                <span aria-hidden className="flex h-[72px] w-[72px] shrink-0 items-center justify-center bg-toenung text-[18px] font-semibold text-tinte">
                  {von.initialen}
                </span>
              )}
              <span>
                <strong>{von.name}</strong>
                {von.rolle}
              </span>
            </figcaption>
          </figure>
        </div>
      )}
    </section>
  );
}
