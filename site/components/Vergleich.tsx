import { inhalt } from "@/lib/inhalte";
import { parseMarkdown } from "@/lib/markdownLeicht";
import { vergleichAus } from "@/lib/vergleich";

/**
 * Persoenlicher Coach gegen Sniixx — die Tabelle aus content/start/vergleich.md
 * (gelesen von lib/vergleich.ts).
 *
 * Breit eine echte Tabelle mit der Sniixx-Spalte als betonte Karte (dieselbe
 * Betonung wie das Jahresabo in components/Preise.tsx: Linie im Akzent, darauf
 * Tinte auf der Toenung — nie Rot als „gut"). Schmal je Kriterium ein Block mit
 * beiden Antworten nebeneinander, statt einer Tabelle, die seitlich rollt.
 */
export default function Vergleich({ className = "" }: { className?: string }) {
  const { spalten, zeilen } = vergleichAus(parseMarkdown(inhalt("start/vergleich.md").text));
  const [coach, sniixx] = spalten;
  const letzte = zeilen.length - 1;

  return (
    <div className={className}>
      <table className="hebe hidden w-full border-separate border-spacing-0 text-left md:table">
        <colgroup>
          <col className="w-[24%]" />
          <col className="w-[34%]" />
          <col className="w-[42%]" />
        </colgroup>
        <thead>
          <tr>
            <td />
            <th scope="col" className="px-1 pb-3 align-bottom text-[14px] font-semibold text-grau">
              {coach}
            </th>
            <th scope="col" className="rounded-t-[16px] border-x border-t border-akzent bg-toenung px-5 pb-3 pt-4 align-bottom text-[16px] font-extrabold text-tinte">
              {sniixx}
            </th>
          </tr>
        </thead>
        <tbody>
          {zeilen.map(([kriterium, a, b], i) => (
            <tr key={kriterium}>
              <th scope="row" className="border-t border-linie py-2.5 pr-6 align-top text-[15px] font-bold text-tinte">
                {kriterium}
              </th>
              <td className="border-t border-linie px-1 py-2.5 pr-6 align-top text-[15px] leading-[1.45] text-grau">{a}</td>
              <td
                className={[
                  "border-x border-t border-x-akzent border-t-linie bg-toenung px-5 py-2.5 align-top text-[15px] font-semibold leading-[1.45] text-tinte",
                  i === letzte ? "rounded-b-[16px] border-b border-b-akzent pb-4" : "",
                ].join(" ")}
              >
                {b}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <dl className="divide-y divide-linie border-y border-linie md:hidden">
        {zeilen.map(([kriterium, a, b]) => (
          <div key={kriterium} className="py-3">
            <dt className="text-[13px] font-semibold uppercase tracking-[0.06em] text-grau">{kriterium}</dt>
            <dd className="mt-1.5 grid grid-cols-2 gap-3">
              <p className="py-1.5 text-[14px] leading-[1.4] text-grau">
                <span className="mb-0.5 block text-[12px] font-semibold">{coach}</span>
                {a}
              </p>
              <p className="rounded-[10px] bg-toenung px-3 py-1.5 text-[14px] font-semibold leading-[1.4] text-tinte">
                <span className="mb-0.5 block text-[12px] font-bold">{sniixx}</span>
                {b}
              </p>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
