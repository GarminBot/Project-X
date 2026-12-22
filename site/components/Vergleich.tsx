import { inhalt } from "@/lib/inhalte";
import { parseMarkdown } from "@/lib/markdownLeicht";
import { vergleichAus } from "@/lib/vergleich";

/**
 * Persoenlicher Coach gegen Sniixx — die Tabelle aus content/start/vergleich.md
 * (gelesen von lib/vergleich.ts), gesetzt wie die Paarung vor einem Kampf:
 * links schwarz der Coach, rechts weiss Sniixx, das Kriterium dazwischen auf
 * der Achse, wo es sich umkehrt (globals.css, .paarung).
 *
 * Eine echte Tabelle mit dem Kriterium als Zeilenkopf in der Mitte. Am Handy
 * rueckt es ueber seine zwei Antworten; die Rollen stehen ausgeschrieben, weil
 * display: grid sie dem Browser nimmt.
 */
export default function Vergleich() {
  const { spalten, zeilen } = vergleichAus(parseMarkdown(inhalt("start/vergleich.md").text));
  const [coach, sniixx] = spalten;
  return (
    <table className="paarung" role="table">
      <thead role="rowgroup">
        <tr role="row">
          <th scope="col" role="columnheader">
            {coach}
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
          <tr key={kriterium} role="row" className="hebe">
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
