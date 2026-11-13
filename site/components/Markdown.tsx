/**
 * Rendert die Bloecke aus lib/markdownLeicht.ts in der Sprache der Richtung A:
 * grosse, fette Zwischenueberschriften in Kleinschreibung, Fliesstext in
 * Leseweite, Tabellen mit Haarlinien — auf dem Handy als gestapelte Zeilen,
 * in denen jede Zelle ihren Spaltennamen mitfuehrt, statt einer Tabelle, die
 * seitlich rollt.
 *
 * Der Leser (lib/markdownLeicht.ts) ist byte-gleich mit dem der App; ein
 * Test haelt das fest. Nur das Aussehen ist hier anders.
 *
 * Server-tauglich: keine Zustaende, keine Effekte.
 */
import { Fragment } from "react";
import type { Block, Inline, Liste } from "@/lib/markdownLeicht";
import { nurText, parseMarkdown } from "@/lib/markdownLeicht";

export function Text({ teile }: { teile: Inline[] }) {
  return (
    <>
      {teile.map((t, i) =>
        t.art === "umbruch" ? (
          <br key={i} />
        ) : t.art === "fett" ? (
          <strong key={i} className="font-bold text-tinte">
            {t.text}
          </strong>
        ) : t.art === "code" ? (
          <code key={i} className="rounded-[3px] bg-toenung px-1 py-0.5 text-[0.9em] text-tinte">
            {t.text}
          </code>
        ) : t.art === "link" ? (
          <a
            key={i}
            href={t.ziel}
            rel={t.ziel.startsWith("/") || t.ziel.startsWith("#") ? undefined : "noreferrer"}
            className="text-akzent underline decoration-linie underline-offset-[3px] hover:decoration-current"
          >
            {t.text}
          </a>
        ) : (
          <span key={i}>{t.text}</span>
        ),
      )}
    </>
  );
}

function ListeBaum({ liste, tiefe }: { liste: Liste; tiefe: number }) {
  const Tag = liste.art;
  return (
    <Tag
      className={[
        liste.art === "ol" ? "list-decimal" : "list-disc",
        "max-w-[62ch] space-y-1.5 pl-5 text-[17px] leading-[1.55] text-grau marker:text-linie",
        tiefe > 0 ? "mt-1.5" : "",
      ].join(" ")}
    >
      {liste.punkte.map((p, i) => (
        <li key={i}>
          <Text teile={p.inhalt} />
          {p.kinder && <ListeBaum liste={p.kinder} tiefe={tiefe + 1} />}
        </li>
      ))}
    </Tag>
  );
}

function Tabelle({ kopf, zeilen }: { kopf: Inline[][]; zeilen: Inline[][][] }) {
  const labels = kopf.map(nurText);
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-[16px] leading-[1.5]">
        {kopf.length > 0 && (
          <thead className="hidden md:table-header-group">
            <tr>
              {kopf.map((z, i) => (
                <th
                  key={i}
                  className="border-b border-tinte py-2 pr-6 text-left align-bottom text-[12px] font-semibold uppercase tracking-[0.06em] text-grau"
                >
                  <Text teile={z} />
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {zeilen.map((z, i) => (
            <tr key={i} className="block border-b border-linie py-3 md:table-row md:py-0">
              {z.map((zelle, j) => (
                <td
                  key={j}
                  data-label={labels[j]}
                  className={[
                    "block align-top text-grau [overflow-wrap:anywhere] md:table-cell md:py-3 md:pr-6",
                    labels[j]
                      ? "py-1 before:block before:text-[11px] before:uppercase before:tracking-[0.06em] before:text-grau md:before:hidden before:content-[attr(data-label)]"
                      : "py-0.5",
                    // Silbentrennung nur in der schmalen ersten Spalte (24 %) und nur für lange
                    // Wörter: dort brach «Gliederschmerzen» am Laptop als «Gliederschmerze / n»
                    // um (13.11.2026). Auf die ganze Tabelle angewendet, trennte der Browser auch
                    // «In-fekt» und «trai-nierst». overflow-wrap bleibt der Rückfall für
                    // Zeichenketten ohne Trennstelle.
                    j === 0 ? "font-bold text-tinte md:w-[24%] md:hyphens-auto [hyphenate-limit-chars:12_5_5]" : "",
                  ].join(" ")}
                >
                  <Text teile={zelle} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BlockAnsicht({ block }: { block: Block }) {
  switch (block.art) {
    case "h1":
      return (
        <h1 className="max-w-[20ch] pt-2 text-[40px] font-extrabold leading-[1.0] tracking-[-0.03em] text-tinte sm:text-[56px]">
          <Text teile={block.inhalt} />
        </h1>
      );
    case "h2":
      return (
        <h2 className="max-w-[28ch] pt-10 text-[26px] font-extrabold leading-[1.08] tracking-[-0.025em] text-tinte sm:text-[32px]">
          <Text teile={block.inhalt} />
        </h2>
      );
    case "h3":
      return (
        <h3 className="max-w-[40ch] pt-5 text-[18px] font-bold leading-snug tracking-[-0.01em] text-tinte">
          <Text teile={block.inhalt} />
        </h3>
      );
    case "p":
      return (
        <p className="max-w-[62ch] text-[17px] leading-[1.55] text-grau">
          <Text teile={block.inhalt} />
        </p>
      );
    case "liste":
      return <ListeBaum liste={block.liste} tiefe={0} />;
    case "tabelle":
      return <Tabelle kopf={block.kopf} zeilen={block.zeilen} />;
    case "code":
      return (
        <pre className="max-w-[62ch] overflow-x-auto rounded-[4px] bg-toenung p-3 text-[14px] leading-relaxed text-tinte">
          {block.text}
        </pre>
      );
    case "hr":
      return <hr className="my-4 border-linie" />;
    default: {
      // Zwingt den Typecheck, eine neue Block-Art hier einzufordern —
      // sonst verschwaende sie still von der Seite.
      const erschoepfend: never = block;
      return erschoepfend;
    }
  }
}

/**
 * `nachErstemAbsatz` setzt etwas zwischen die Bloecke — eine Abbildung nach
 * dem ersten Absatz (Wissensartikel). Ohne Absatz steht es vor dem Text, nie
 * still weg.
 */
export default function Markdown({
  text,
  className = "space-y-4",
  nachErstemAbsatz,
}: {
  text: string;
  className?: string;
  nachErstemAbsatz?: React.ReactNode;
}) {
  const bloecke = parseMarkdown(text);
  const nach = nachErstemAbsatz ? bloecke.findIndex((b) => b.art === "p") : -1;
  return (
    <div className={className}>
      {nachErstemAbsatz && nach < 0 && nachErstemAbsatz}
      {bloecke.map((b, i) => (
        <Fragment key={i}>
          <BlockAnsicht block={b} />
          {i === nach && nachErstemAbsatz}
        </Fragment>
      ))}
    </div>
  );
}
