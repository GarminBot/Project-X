import Markdown, { Text } from "./Markdown";
import TeamFoto from "./TeamFoto";
import { inline } from "@/lib/markdownLeicht";
import type { Mitglied } from "@/lib/team";
import { slug } from "@/lib/slug";
import { teamFotoEintrag } from "@/lib/teamFoto";

/**
 * Eine Person auf /ueber (Entwurf B „Zwei Geschichten“, gewählt von Fynn am
 * 18.10.2026): das Foto füllt eine Hälfte, daneben Rolle, Name, Text und der
 * Steckbrief aus content/team.md (Felder `zeile`). Die erste Person steht auf
 * Weiss, die zweite gespiegelt auf Schwarz — auf dem Handy immer Foto, dann Text.
 *
 * Ohne Foto eine Fläche mit den Initialen im selben Format, damit der
 * Abschnitt nicht in sich zusammenfällt.
 */
export default function TeamPortraet({ m, gespiegelt = false, zuerst = false }: { m: Mitglied; gespiegelt?: boolean; zuerst?: boolean }) {
  const foto = m.foto ? teamFotoEintrag(m.foto) : null;
  return (
    <section aria-labelledby={`person-${slug(m.name)}`} className={gespiegelt ? "portraet portraet-gedreht" : "portraet hell"}>
      {m.foto && foto ? (
        <TeamFoto name={m.foto} variante="gross" sizes="(min-width: 1024px) 50vw, 100vw" alt={foto.alt} laden={zuerst ? "eager" : "lazy"} />
      ) : (
        <div aria-hidden className="flex aspect-square w-full items-center justify-center bg-toenung text-[96px] font-semibold text-tinte">
          {m.initialen}
        </div>
      )}
      <div className="portraet-text">
        <h2 id={`person-${slug(m.name)}`} className="hebe">
          {m.name}
        </h2>
        <p className="hebe mt-2 text-[17px] font-semibold text-akzent">{m.rolle}</p>
        <div className="hebe mt-6 max-w-[36rem] sm:[&_p]:text-[19px]">
          <Markdown text={m.text} />
        </div>
        {m.zeilen.length > 0 && (
          <dl className="hebe">
            {m.zeilen.map((z) => (
              <div key={z.titel}>
                <dt>{z.titel}</dt>
                <dd>
                  <Text teile={inline(z.wert)} />
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </section>
  );
}
