import { ZAHLEN } from "@/lib/zahlen";

/**
 * Das Sportarten-Raster: jede Sportart aus web/lib/framework.ts (gelesen in
 * lib/zahlen.ts — dieselbe Liste wie der Platzhalter {{sportarten}}) auf
 * drei Stufen. Jede Zelle ist gebaut, nicht nur waehlbar: Zonen, Cocktail,
 * Tapering. Die Stufen heissen so wie in der App.
 */
const STUFEN = ["Einsteiger", "Amateur", "Elite"];

export default function Sportarten({ className = "" }: { className?: string }) {
  return (
    <figure className={className}>
      <table className="w-full border-collapse">
        <caption className="sr-only">Sportarten und Stufen, die Sniixx plant</caption>
        <thead>
          <tr className="border-b border-tinte text-left">
            <th scope="col" className="py-2 pr-2 text-[11px] font-medium uppercase tracking-[0.08em] text-grau">
              Sportart
            </th>
            {STUFEN.map((s) => (
              <th key={s} scope="col" className="w-[22%] py-2 pr-2 text-[11px] font-medium uppercase tracking-[0.08em] text-grau">
                {s}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ZAHLEN.sportarten.map((sport) => (
            <tr key={sport} className="border-b border-linie">
              <th scope="row" className="py-2.5 pr-2 text-left text-[15px] font-semibold text-tinte">
                {sport}
              </th>
              {STUFEN.map((s) => (
                <td key={s} className="py-2.5 pr-2">
                  <span aria-hidden="true" className="block h-3 w-3 rounded-[2px] bg-akzent" />
                  <span className="sr-only">{s}: gebaut</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <figcaption className="mt-3 text-[13px] text-grau">
        Auch kombiniert: eine Hauptsportart trägt die Schlüsseleinheiten, weitere ersetzen lockere Umfänge — Laufsport und Rad, Fussball und Laufen.
      </figcaption>
    </figure>
  );
}
