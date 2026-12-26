/**
 * Die Messgroessen aus Abschnitt 11 (lib/messgroessenBetrieb.ts): je Kalenderwoche, zwei Zeitraeume oder
 * Gruppen nebeneinander fuer den Modelltest, und der Kostenstand je Konto. Ohne Namen und ohne Texte.
 */

import { tonKlasse } from "@/lib/briefingLage";
import { AUFRUF_ARTEN } from "@/lib/kontextBudget";
import type { BetriebZeile } from "@/lib/messgroessenBetrieb";
import { GRUPPEN, type BetriebStand, type VergleichSeite } from "@/lib/messgroessenBetriebLaden";

const tag = (iso: string): string => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
const usd = (n: number | undefined): string => (n === undefined ? "–" : n.toFixed(2));
const KOPF = "border-b border-hairline text-left text-[12px] font-medium text-muted";
const ZAHL = "tnum whitespace-nowrap py-2 pl-3 text-right text-[12.5px]";
const TITEL = "mb-1 mt-6 text-[11px] font-medium uppercase tracking-[0.06em] text-muted";

function Tabelle({ koepfe, zeilen, breit, ohneWas }: { koepfe: string[]; zeilen: BetriebZeile[]; breit?: boolean; ohneWas?: boolean }) {
  return (
    <div className="-mx-1 overflow-x-auto">
      <table className={`w-full text-[13.5px] ${breit ? "min-w-[58rem]" : "min-w-[34rem]"}`}>
        <thead>
          <tr className={KOPF}>
            <th className="py-2 pr-3 font-medium">Messgrösse</th>
            <th className="py-2 pr-3 font-medium">Ziel</th>
            {koepfe.map((k) => (
              <th key={k} className="py-2 pl-3 text-right font-medium">
                {k}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {zeilen.map((z) => (
            <tr key={z.id} className="border-b border-hairline align-top last:border-0">
              <td className="max-w-[22rem] py-2 pr-3">
                {z.titel}
                {ohneWas ? null : <p className="mt-0.5 text-[12px] leading-snug text-muted">{z.was}</p>}
              </td>
              <td className="py-2 pr-3 text-[12.5px] text-muted">{z.ziel}</td>
              {z.je.map((f, i) => (
                <td key={koepfe[i]} className={`${ZAHL} ${f.ton ? tonKlasse(f.ton) : "text-ink"}`}>
                  {f.text}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Auswahl({ n, name, s }: { n: "a" | "b"; name: string; s: VergleichSeite }) {
  return (
    <fieldset className="flex flex-wrap items-end gap-2">
      <legend className="mb-1 text-[12.5px] font-medium">{name}</legend>
      <label className="text-[12px] text-muted">
        von
        <input type="date" name={`${n}von`} defaultValue={s.von} className="feld-klein mt-0.5 block" />
      </label>
      <label className="text-[12px] text-muted">
        bis
        <input type="date" name={`${n}bis`} defaultValue={s.bis} className="feld-klein mt-0.5 block" />
      </label>
      <label className="text-[12px] text-muted">
        wer
        <select name={`${n}wer`} defaultValue={s.gruppe} className="feld-klein mt-0.5 block">
          {Object.entries(GRUPPEN).map(([k, t]) => (
            <option key={k} value={k}>
              {t}
            </option>
          ))}
        </select>
      </label>
    </fieldset>
  );
}

export default function Betriebswerte({ stand, u }: { stand: BetriebStand; u?: string }) {
  const { seiten, konten } = stand.vergleich;
  const kopf = (i: 0 | 1): string => `${i === 0 ? "A" : "B"}: ${tag(seiten[i].von)}–${tag(seiten[i].bis)}, ${konten[i]} Konten`;
  return (
    <>
      <Tabelle breit koepfe={stand.wochen.map((w, i) => (i === stand.wochen.length - 1 ? "laufend" : tag(w)))} zeilen={stand.zeilen} />

      <h3 className={TITEL}>Zwei Seiten vergleichen</h3>
      <p className="mb-3 text-[12.5px] text-muted">Für den Modelltest: dieselben Konten vor und während des Tests, oder die Testgruppe gegen die übrigen im selben Zeitraum.</p>
      <form action="/admin/technik#betriebswerte" className="mb-3 flex flex-wrap items-end gap-x-6 gap-y-3">
        <input type="hidden" name="messwerte" value="betrieb" />
        {u ? <input type="hidden" name="u" value={u} /> : null}
        <Auswahl n="a" name="Seite A" s={seiten[0]} />
        <Auswahl n="b" name="Seite B" s={seiten[1]} />
        <button type="submit" className="knopf-zweit-klein">
          Vergleichen
        </button>
      </form>
      <Tabelle ohneWas koepfe={[kopf(0), kopf(1)]} zeilen={stand.vergleich.zeilen} />

      <h3 className={TITEL}>Kostenstand je Konto und Monat, USD</h3>
      {stand.kosten.length === 0 ? <p className="text-[12.5px] text-muted">Noch keine Modellaufrufe.</p> : null}
      {stand.kosten.map((m, i) => (
        <details key={m.monat} open={i === 0} className="py-1">
          <summary className="cursor-pointer text-[13px]">
            {m.monat.slice(5)}.{m.monat.slice(0, 4)} <span className="tnum text-muted">— {m.konten.length} {m.konten.length === 1 ? "Konto" : "Konten"}, zusammen {usd(m.total)}</span>
          </summary>
          <div className="-mx-1 overflow-x-auto">
            <table className="w-full min-w-[46rem] text-[12.5px]">
              <thead>
                <tr className={KOPF}>
                  <th className="py-2 pr-3 font-medium">Konto</th>
                  {AUFRUF_ARTEN.filter((a) => a.etiketten.length > 0).map((a) => (
                    <th key={a.art} className="py-2 pl-3 text-right font-medium">
                      {a.name}
                    </th>
                  ))}
                  <th className="py-2 pl-3 text-right font-medium">Übriges</th>
                  <th className="py-2 pl-3 text-right font-medium">Zusammen</th>
                </tr>
              </thead>
              <tbody>
                {m.konten.map((k) => (
                  <tr key={k.nummer} className="border-b border-hairline last:border-0">
                    <td className="tnum py-1.5 pr-3">Konto {k.nummer}</td>
                    {AUFRUF_ARTEN.filter((a) => a.etiketten.length > 0).map((a) => (
                      <td key={a.art} className="tnum py-1.5 pl-3 text-right text-muted">
                        {usd(k.je[a.art])}
                      </td>
                    ))}
                    <td className="tnum py-1.5 pl-3 text-right text-muted">{usd(k.je.uebriges)}</td>
                    <td className="tnum py-1.5 pl-3 text-right">{usd(k.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      ))}
    </>
  );
}
