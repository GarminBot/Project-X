import type { Metadata } from "next";
import Markdown, { Text } from "@/components/Markdown";
import Reihe from "@/components/Reihe";
import { Brotkrumen } from "@/components/Strukturdaten";
import { UnterseiteKopf, unterseiteMetadata } from "@/components/Unterseite";
import { inhalt } from "@/lib/inhalte";
import { abschnitte } from "@/lib/kopf";
import { nurText, parseMarkdown } from "@/lib/markdownLeicht";
import { slug } from "@/lib/slug";

export function generateMetadata(): Metadata {
  return unterseiteMetadata("geraete.md", "/geraete");
}

/** „Google Health (Fitbit, Pixel Watch)“: was in der Klammer steht, kommt klein auf eine zweite Zeile. */
function Name({ text }: { text: string }) {
  const m = /^(.*?)\s*\((.*)\)$/.exec(text);
  return m ? (
    <>
      {m[1]} <small>{m[2]}</small>
    </>
  ) : (
    text
  );
}

/**
 * Was sich verbinden laesst: die Tabelle aus content/geraete.md als Tafel mit
 * grossen Namen, darunter die Einzelheiten je Quelle in Reihen. Die Tabelle
 * bleibt in der Textdatei eine Tabelle, damit sie auf GitHub lesbar ist.
 */
export default function GeraeteSeite() {
  const { kopf, text } = inhalt("geraete.md");
  const { einleitung, teile } = abschnitte(text);
  const tabelle = parseMarkdown(einleitung).find((b) => b.art === "tabelle");
  if (!tabelle || tabelle.art !== "tabelle") throw new Error("content/geraete.md: die Tabelle der Quellen fehlt.");
  const danach = einleitung
    .split("\n")
    .filter((z) => !z.startsWith("|"))
    .join("\n")
    .trim();
  // Schwarz die Uhren und Apps, weiss die Kanaele und der Weg auf die Uhr.
  const mitte = Math.ceil(teile.length / 2);
  const gruppen = [teile.slice(0, mitte), teile.slice(mitte)];
  return (
    <>
      <Brotkrumen pfad="/geraete" />
      <UnterseiteKopf kopf={kopf} foto="geraete" />
      <section className="raum hell">
        <div className="breit">
          <dl className="staffel tafel">
            {tabelle.zeilen.map(([name, was]) => (
              <div key={nurText(name)} className="hebe">
                <dt>
                  <Name text={nurText(name)} />
                </dt>
                <dd>
                  <Text teile={was} />
                </dd>
              </div>
            ))}
          </dl>
          {danach && (
            <div className="hebe achse mt-12 border-t-[3px] border-tinte pt-5 sm:mt-20">
              <Markdown text={danach} />
            </div>
          )}
        </div>
      </section>
      <nav aria-label="Abschnitte" className="raum">
        <ul className="breit hebe saetze">
          {teile.map((t) => (
            <li key={t.titel}>
              <a href={`#${slug(t.titel)}`}>{t.titel.split(" — ")[0]}</a>
            </li>
          ))}
        </ul>
      </nav>
      {gruppen.map((g, i) => (
        <div key={i} className={i === 0 ? "raum pt-0" : "raum hell"}>
          <div className="breit">
            {g.map((t) => (
              <Reihe key={t.titel} id={slug(t.titel)} titel={t.titel} text={t.text} />
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
