// Der Wochen-Ernaehrungsplan auf /ernaehrung — reine Anzeige des GESPEICHERTEN
// Plans (lib/essplanRepo.ts). Nichts wird hier nachgerechnet: Energie,
// Proteinziel und Trinkmenge stehen so da, wie sie beim Planen galten
// (grundlage), sonst zeigte die Seite nach einer Planaenderung andere Zahlen,
// als der Plan beruecksichtigt hat.
//
// Ein Tag je Zeile zum Aufklappen, heute offen. Die Einkaufsliste darunter,
// ebenfalls zum Aufklappen — sie ist so lang wie der Rest zusammen.
//
// Seit dem 28.09.2026 oben die zwei PDFs (lib/essplanPdf.ts) und, wenn der
// Plan fuer mehrere Personen gerechnet ist, je Mahlzeit die Mengen fuer alle.

import type { EssplanZeile } from "@/lib/essplanRepo";
import { datumKurz, literText, MAHLZEIT_NAMEN, personenText, planPersonen, zubereitungHinweis } from "@/lib/essplan";
import { PDF_ARTEN, pdfKnopfText, pdfPfad } from "@/lib/essplanDatei";

function tausender(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "'");
}

export default function Wochenplan({
  plan,
  heute,
  personenEingestellt = 1,
}: {
  plan: EssplanZeile;
  heute: string;
  /** Die heutige Einstellung — weicht sie vom Plan ab, sagt die Seite, dass erst ein neuer Plan sie uebernimmt. */
  personenEingestellt?: number;
}) {
  const g = plan.grundlage;
  const artikel = plan.inhalt.einkaufsliste.reduce((n, k) => n + k.artikel.length, 0);
  const personen = planPersonen(g);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {PDF_ARTEN.map((art) => (
          <a key={art} href={pdfPfad(art, plan.start)} download className="knopf-zweit-klein">
            {pdfKnopfText(art)}
          </a>
        ))}
        {personen > 1 ? <span className="text-[12px] text-muted">Mengen für {personen} Personen</span> : null}
      </div>
      {personenEingestellt !== personen ? (
        <p className="mb-3 max-w-[70ch] text-[12px] leading-snug text-muted">
          Dieser Plan ist für {personenText(personen)} gerechnet, eingestellt {personenEingestellt === 1 ? "ist" : "sind"} {personenText(personenEingestellt)}.
          „Neu erstellen“ rechnet Einkaufsliste und Mengen neu.
        </p>
      ) : null}
      <ol className="divide-y divide-hairline border-y border-hairline">
        {plan.inhalt.tage.map((tag) => {
          const grund = g.tage.find((x) => x.datum === tag.datum);
          const trinken = grund ? literText(grund.trinkenMinMl, grund.trinkenMaxMl) : null;
          const vorbei = tag.datum < heute;
          const istHeute = tag.datum === heute;
          return (
            <li key={tag.datum}>
              <details className="group" open={istHeute}>
                <summary className="flex cursor-pointer list-none items-baseline gap-3 py-2.5 [&::-webkit-details-marker]:hidden">
                  <span className="tnum w-[4.6rem] shrink-0 text-[11.5px] text-faint">{datumKurz(tag.datum)}</span>
                  <span className={`min-w-0 flex-1 text-[13.5px] ${vorbei ? "text-muted" : "text-ink"}`}>
                    {grund?.training ?? "—"}
                    {istHeute ? <span className="ml-2 text-[11px] uppercase tracking-[0.06em] text-brand">heute</span> : null}
                  </span>
                  {grund?.kcal != null ? <span className="tnum hidden shrink-0 text-[12px] text-muted sm:inline">~{tausender(grund.kcal)} kcal</span> : null}
                  <span aria-hidden="true" className="shrink-0 text-[11px] text-faint transition-transform group-open:rotate-90">
                    ›
                  </span>
                </summary>
                <div className="pb-3 sm:pl-[5.35rem]">
                  {tag.fokus ? <p className="mb-2 max-w-[70ch] text-[12.5px] leading-snug text-muted">{tag.fokus}</p> : null}
                  <ul className="space-y-2">
                    {tag.mahlzeiten.map((m, i) => (
                      <li key={`${m.art}-${i}`} className="flex gap-3">
                        <span className="w-[4.6rem] shrink-0 pt-px text-[12px] text-faint">{MAHLZEIT_NAMEN[m.art]}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13.5px] leading-snug text-ink">
                            {m.gericht}
                            {zubereitungHinweis(m) ? <span className="ml-1.5 text-[12px] text-muted">· {zubereitungHinweis(m)}</span> : null}
                          </span>
                          <span className="block text-[12px] leading-snug text-muted">
                            {m.portion}
                            {m.proteinG != null ? ` · ${m.proteinG} g Protein` : ""}
                            {m.zeitpunkt ? ` · ${m.zeitpunkt}` : ""}
                          </span>
                          {personen > 1 && m.fuerAlle ? (
                            <span className="block text-[12px] leading-snug text-muted">
                              Für alle {personen}: {m.fuerAlle}
                            </span>
                          ) : null}
                        </span>
                      </li>
                    ))}
                  </ul>
                  {tag.vorkochen ? (
                    <p className="mt-2 max-w-[70ch] text-[12.5px] leading-snug text-ink">
                      <span className="text-muted">Vorkochen: </span>
                      {tag.vorkochen}
                    </p>
                  ) : null}
                  <p className="mt-2 text-[12px] text-muted">
                    {trinken ? `Trinken: ${trinken}` : null}
                    {/* Die Energie steht ab sm in der Kopfzeile — hier nur auf dem
                        Handy, und der Trenner gehoert mit in diesen Teil. */}
                    {grund?.kcal != null ? (
                      <span className="sm:hidden">
                        {trinken ? " · " : ""}Energie ~{tausender(grund.kcal)} kcal
                      </span>
                    ) : null}
                  </p>
                </div>
              </details>
            </li>
          );
        })}
      </ol>

      <details className="group mt-4">
        <summary className="flex cursor-pointer list-none items-baseline justify-between gap-3 [&::-webkit-details-marker]:hidden">
          <span className="text-[13.5px] font-medium text-ink">Einkaufsliste{personen > 1 ? ` für ${personen} Personen` : ""}</span>
          <span className="text-[12px] text-muted">
            {artikel} Artikel <span aria-hidden="true" className="inline-block text-faint transition-transform group-open:rotate-90">›</span>
          </span>
        </summary>
        <div className="mt-3 grid gap-x-8 gap-y-4 sm:grid-cols-2">
          {plan.inhalt.einkaufsliste.map((k) => (
            <div key={k.kategorie}>
              <p className="mb-1 text-[12px] text-faint">{k.kategorie}</p>
              <ul className="space-y-0.5">
                {k.artikel.map((a, i) => (
                  <li key={`${a.name}-${i}`} className="flex justify-between gap-3 text-[13px]">
                    <span className="min-w-0 text-ink">{a.name}</span>
                    {a.menge ? <span className="tnum shrink-0 text-muted">{a.menge}</span> : null}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </details>

      {plan.inhalt.tipps.length > 0 ? (
        <ul className="mt-4 space-y-1 border-t border-hairline pt-3">
          {plan.inhalt.tipps.map((t, i) => (
            <li key={i} className="text-[12.5px] leading-snug text-muted">
              {t}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
