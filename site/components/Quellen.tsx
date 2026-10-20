import type { Quelle, QuellenGruppe } from "@/lib/quellen";

/**
 * Das Quellenverzeichnis (lib/quellen.ts) als Aufklapper je Thema, wie die
 * FAQ: kein Skript, per Tastatur bedienbar, und die Suche im Browser öffnet
 * ein <details>, wenn sie einen Namen darin trifft. Je Eintrag nur die
 * Angabe selbst — Autoren, Jahr, Titel, Zeitschrift, Link —, nie, wofür
 * Sniixx sie braucht (die Trainingsgrundlagen sind intern).
 */
function Eintrag({ q }: { q: Quelle }) {
  const link = q.doi ? `https://doi.org/${q.doi}` : q.pmid ? `https://pubmed.ncbi.nlm.nih.gov/${q.pmid}/` : null;
  const ziel = q.doi ? `doi:${q.doi}` : q.pmid ? `PubMed ${q.pmid}` : null;
  return (
    <li className="text-[15px] leading-[1.55] text-grau [overflow-wrap:anywhere]">
      {/* Ein Titel, der mit ? oder ! endet, bekommt keinen Punkt dazu („…Athletes?.“ stand so im ersten Bau). */}
      <span className="text-tinte">{q.autoren}</span> ({q.jahr}). {q.titel}
      {/[?!.]$/.test(q.titel) ? "" : "."}{" "}
      {q.zeitschrift ? (
        <>
          <i>{q.zeitschrift}</i>
          {q.band ? `, ${q.band}` : ""}
          {q.seiten ? `, ${q.seiten}` : ""}.
        </>
      ) : (
        <>
          {q.verlag}
          {q.isbn ? `, ISBN ${q.isbn}` : ""}.
        </>
      )}{" "}
      {link && ziel && (
        <a href={link} rel="noreferrer" className="link text-akzent">
          {ziel}
        </a>
      )}
    </li>
  );
}

export default function Quellen({ gruppen }: { gruppen: QuellenGruppe[] }) {
  return (
    <div className="border-t border-linie">
      {gruppen.map((g) => {
        const anzahl = g.teile.reduce((n, t) => n + t.quellen.length, 0);
        return (
          <details key={g.titel} className="border-b border-linie">
            <summary className="flex cursor-pointer list-none items-baseline justify-between gap-6 py-5 text-[18px] font-bold leading-snug text-tinte [&::-webkit-details-marker]:hidden sm:text-[19px]">
              <span>
                {g.titel} <span className="ml-1 text-[15px] font-semibold text-grau">{anzahl}</span>
              </span>
              <span aria-hidden="true" className="plus shrink-0 text-[26px] font-light leading-none text-grau">
                +
              </span>
            </summary>
            <div className="space-y-6 pb-7">
              {g.teile.map((t, i) => (
                <div key={t.titel ?? i}>
                  {t.titel && <h3 className="mb-3 text-[13px] font-semibold uppercase tracking-[0.06em] text-grau">{t.titel}</h3>}
                  <ol className="space-y-3">
                    {t.quellen.map((q) => (
                      <Eintrag key={q.doi ?? q.pmid ?? q.isbn} q={q} />
                    ))}
                  </ol>
                </div>
              ))}
            </div>
          </details>
        );
      })}
    </div>
  );
}
