import Markdown, { Text } from "./Markdown";
import TeamFoto from "./TeamFoto";
import { inline } from "@/lib/markdownLeicht";
import type { Mitglied } from "@/lib/team";
import { slug } from "@/lib/slug";
import { teamFotoEintrag } from "@/lib/teamFoto";

/**
 * Eine Person auf /ueber (Entwurf B „Zwei Geschichten“, gewählt von Fynn am
 * 18.10.2026): grosses Foto im Hochformat, daneben Rolle, Name, Text und der
 * Steckbrief aus content/team.md (Felder `zeile`). Die zweite Person steht
 * gespiegelt, das Foto rechts — auf dem Handy immer Foto, dann Text.
 *
 * Ohne Foto eine Fläche mit den Initialen im selben Format, damit der
 * Abschnitt nicht in sich zusammenfällt.
 */
export default function TeamPortraet({ m, gespiegelt = false, zuerst = false }: { m: Mitglied; gespiegelt?: boolean; zuerst?: boolean }) {
  const foto = m.foto ? teamFotoEintrag(m.foto) : null;
  return (
    <section
      aria-labelledby={`person-${slug(m.name)}`}
      className={[
        "grid items-center gap-8 lg:gap-16",
        gespiegelt ? "lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]" : "lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]",
      ].join(" ")}
    >
      <div className={["hebe", gespiegelt ? "lg:order-2" : ""].join(" ")}>
        {m.foto && foto ? (
          <TeamFoto
            name={m.foto}
            variante="gross"
            sizes="(min-width: 1280px) 528px, (min-width: 1024px) 42vw, (min-width: 640px) 576px, 100vw"
            alt={foto.alt}
            laden={zuerst ? "eager" : "lazy"}
            className="aspect-[3/4] w-full max-w-[36rem] rounded-[16px]"
          />
        ) : (
          <div aria-hidden className="flex aspect-[3/4] w-full max-w-[36rem] items-center justify-center rounded-[16px] bg-toenung text-[96px] font-extrabold tracking-[-0.04em] text-tinte">
            {m.initialen}
          </div>
        )}
      </div>
      <div className={["hebe", gespiegelt ? "lg:order-1" : ""].join(" ")}>
        <p className="text-[13px] font-semibold uppercase tracking-[0.06em] text-akzent">{m.rolle}</p>
        <h2 id={`person-${slug(m.name)}`} className="mt-3 text-[40px] font-extrabold leading-[0.98] tracking-[-0.035em] text-tinte sm:text-[56px]">
          {m.name}
        </h2>
        <div className="mt-6 max-w-[46ch] [&_p]:text-[19px] sm:[&_p]:text-[21px]">
          <Markdown text={m.text} />
        </div>
        {m.zeilen.length > 0 && (
          <dl className="mt-8 max-w-[46ch] divide-y divide-linie border-y border-linie">
            {m.zeilen.map((z) => (
              <div key={z.titel} className="flex justify-between gap-6 py-3 text-[15px]">
                <dt className="shrink-0 text-grau">{z.titel}</dt>
                <dd className="text-right font-semibold text-tinte">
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
