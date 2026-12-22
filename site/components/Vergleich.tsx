import { inhalt } from "@/lib/inhalte";
import { parseMarkdown } from "@/lib/markdownLeicht";
import { vergleichAus } from "@/lib/vergleich";

/**
 * Zwei Seiten im Vergleich — gratis gegen Sniixx (content/start/gratis.md) und
 * persoenlicher Coach gegen Sniixx (content/start/vergleich.md), gelesen von
 * lib/vergleich.ts, gesetzt wie die Paarung vor einem Kampf:
 * links schwarz das andere, rechts weiss Sniixx, das Kriterium dazwischen auf
 * der Achse, wo es sich umkehrt (globals.css, .paarung).
 *
 * Eine echte Tabelle mit dem Kriterium als Zeilenkopf in der Mitte. Am Handy
 * rueckt es ueber seine zwei Antworten; die Rollen stehen ausgeschrieben, weil
 * display: grid sie dem Browser nimmt. `still` ohne Bewegung beim Rollen,
 * fuer die Tabelle im Aufklapper.
 */
export default function Vergleich({ datei, still = false }: { datei: string; still?: boolean }) {
  const { spalten, zeilen } = vergleichAus(parseMarkdown(inhalt(datei).text));
  const [anderes, sniixx] = spalten;
  return (
    <table className="paarung" role="table">
      <thead role="rowgroup">
        <tr role="row">
          <th scope="col" role="columnheader">
            {anderes}
          </th>
          <th scope="col" role="columnheader">
            <span className="sr-only">Kriterium</span>
          </th>
          <th scope="col" role="columnheader">
            {sniixx}
          </th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        {zeilen.map(([kriterium, a, b]) => (
          <tr key={kriterium} role="row" className={still ? undefined : "hebe"}>
            <td role="cell">{a}</td>
            <th scope="row" role="rowheader">
              {kriterium}
            </th>
            <td role="cell">{b}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
