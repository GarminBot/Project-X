/**
 * Rendert die Bloecke aus lib/markdownLeicht.ts in der Klartext-Sprache:
 * Zwischenueberschriften klein und fett, Absaetze in Leseweite, Tabellen mit
 * Haarlinien — und unter md als gestapelte Zeilen, in denen jede Zelle ihren
 * Spaltennamen mitfuehrt (data-label ueber ::before), statt einer Tabelle,
 * die auf dem Handy seitlich rollt. Ein Markup, zwei Darstellungen.
 *
 * Server-tauglich: keine Zustaende, keine Effekte.
 */

import type { Block, Inline, Liste } from "@/lib/markdownLeicht";
import { anker, nurText, parseMarkdown } from "@/lib/markdownLeicht";

function Text({ teile }: { teile: Inline[] }) {
  return (
    <>
      {teile.map((t, i) =>
        t.art === "umbruch" ? (
          <br key={i} />
        ) : t.art === "fett" ? (
          <strong key={i} className="font-medium text-ink">
            {t.text}
          </strong>
        ) : t.art === "code" ? (
          <code key={i} className="rounded-[4px] bg-surface-2 px-1 py-0.5 font-[family-name:var(--font-mono)] text-[12.5px] text-ink">
            {t.text}
          </code>
        ) : t.art === "link" ? (
          // Kein target="_blank": ein erzwungener neuer Tab nimmt dem Leser
          // die Entscheidung ab. noreferrer schickt beim Verlassen der Seite
          // nicht mit, woher jemand kam — kostet nichts und ist sparsamer.
          <a
            key={i}
            href={t.ziel}
            rel={t.ziel.startsWith("/") || t.ziel.startsWith("#") ? undefined : "noreferrer"}
            className="text-brand underline decoration-[color:var(--brand-line)] underline-offset-2 hover:decoration-current"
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
        "space-y-1 pl-5 text-[14px] leading-relaxed text-muted marker:text-faint",
        tiefe > 0 ? "mt-1" : "",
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
  // Der Rahmen rollt, nie die Seite: eine Tabelle mit sechs Spalten kann ab md
  // breiter werden als 100 % (table-layout auto plus kurze nowrap-Zellen) — dann
  // gehoert die Bildlaufleiste an die Tabelle, nicht an den ganzen Bildschirm.
  return (
    <div className="overflow-x-auto">
    <table className="w-full border-t border-hairline text-[13.5px] leading-relaxed">
      {kopf.length > 0 && (
        <thead className="hidden md:table-header-group">
          <tr>
            {kopf.map((z, i) => (
              <th key={i} className="py-2 pr-4 text-left align-bottom text-[12px] font-medium text-muted">
                <Text teile={z} />
              </th>
            ))}
          </tr>
        </thead>
      )}
      <tbody>
        {zeilen.map((z, i) => (
          <tr key={i} className="block border-b border-hairline py-2 md:table-row md:py-0">
            {z.map((zelle, j) => (
              <td
                key={j}
                data-label={labels[j]}
                className={[
                  // overflow-wrap: ein langer Dateiname in `code` darf die gestapelte Zelle
                  // nicht breiter als den Bildschirm machen.
                  "block align-top text-muted [overflow-wrap:anywhere] md:table-cell md:py-2 md:pr-4",
                  labels[j] ? "py-1 before:block before:text-[11px] before:text-faint before:content-[attr(data-label)] md:before:hidden" : "py-0.5",
                  j === 0 ? "text-ink" : "",
                  // Sehr kurze Zellen (Regel-IDs, Nummern, Prozente) brechen nicht mitten im
                  // Wert — die Schwelle ist eng, weil jede nowrap-Zelle die Tabelle breiter machen kann.
                  nurText(zelle).length <= 8 ? "whitespace-nowrap" : "",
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
        <h1 className="max-w-[28ch] pt-2 font-[family-name:var(--font-display)] text-[32px] font-extrabold leading-[1.04] tracking-[-0.03em] text-ink sm:max-w-[36ch] sm:text-[40px]">
          <Text teile={block.inhalt} />
        </h1>
      );
    case "h2":
      return (
        // Eine Sprungmarke je Abschnitt ("/datenschutz#uebungsvideos") — der
        // Hinweis unter einem Uebungsvideo verlinkt genau dorthin.
        <h2
          id={anker(nurText(block.inhalt))}
          className="max-w-[40ch] scroll-mt-20 pt-7 font-[family-name:var(--font-display)] text-[22px] font-bold leading-tight tracking-[-0.02em] text-ink"
        >
          <Text teile={block.inhalt} />
        </h2>
      );
    case "h3":
      return (
        <h3 className="pt-3 text-[15px] font-medium text-ink">
          <Text teile={block.inhalt} />
        </h3>
      );
    case "p":
      return (
        <p className="max-w-[72ch] text-[14px] leading-relaxed text-muted">
          <Text teile={block.inhalt} />
        </p>
      );
    case "liste":
      return <ListeBaum liste={block.liste} tiefe={0} />;
    case "tabelle":
      return <Tabelle kopf={block.kopf} zeilen={block.zeilen} />;
    case "code":
      return (
        <pre className="overflow-x-auto rounded-[10px] bg-surface-2 p-3 font-[family-name:var(--font-mono)] text-[12.5px] leading-relaxed text-ink">
          {block.text}
        </pre>
      );
    case "hr":
      return <hr className="border-hairline" />;
    default: {
      // Zwingt den Typecheck, eine neue Block-Art hier einzufordern. Ohne
      // diese Zeile bleibt tsc bei einer vergessenen Art gruen (gemessen:
      // Exitcode 0), die Funktion liefert still undefined, und der Block
      // verschwindet spurlos von der Seite.
      const _erschoepfend: never = block;
      return _erschoepfend;
    }
  }
}

export default function MarkdownLeicht({ text }: { text: string }) {
  const bloecke = parseMarkdown(text);
  return (
    <div className="space-y-3">
      {bloecke.map((b, i) => (
        <BlockAnsicht key={i} block={b} />
      ))}
    </div>
  );
}
