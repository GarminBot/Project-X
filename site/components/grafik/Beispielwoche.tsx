/**
 * Eine Woche als Fahrplan: was dazwischenkommt, was der Plan vorher sagte,
 * was er danach sagt. Drei Eingriffe, alle aus Regeln, die in web/ so
 * gebaut sind — ein fester Termin (Match) ersetzt die Einheit, eine kurze
 * Nacht stuft die harte Einheit zurueck (R-14, lib/gating.ts), ein belegter
 * Nachmittag verschiebt die Kraft in ein freies Fenster (lib/tagesbloecke.ts).
 * Als Tabelle gesetzt, nicht als Bild: lesbar in jeder Breite, folgt dem
 * Thema, und ein Vorleser bekommt dieselben Zeilen.
 */
type Zeile = { tag: string; leben: string; vorher: string; nachher: string; art?: "gleich" | "neu" | "weg" };

const WOCHE: Zeile[] = [
  { tag: "Mo", leben: "", vorher: "Ruhetag", nachher: "Ruhetag", art: "gleich" },
  { tag: "Di", leben: "Match, 20:00", vorher: "Lauftreff 19:00", nachher: "Match statt Lauftreff", art: "weg" },
  { tag: "Mi", leben: "4 h Schlaf", vorher: "Intervalle 6×800 m", nachher: "30 Min ruhig", art: "neu" },
  { tag: "Do", leben: "", vorher: "Grundlage 60 Min", nachher: "Intervalle 6×800 m", art: "neu" },
  { tag: "Fr", leben: "Sitzung 14–16", vorher: "Kraft 17:00", nachher: "Kraft 07:00", art: "neu" },
  { tag: "Sa", leben: "", vorher: "Rad 90 Min", nachher: "Rad 60 Min", art: "neu" },
  { tag: "So", leben: "", vorher: "Longrun 90 Min", nachher: "Longrun 90 Min", art: "gleich" },
];

// break-words: in einer halben Spalte (768 px) darf "Intervalle" umbrechen,
// statt die Tabelle — und mit ihr die Seite — breiter zu machen als den Bildschirm.
const ZELLE = "break-words px-2 py-2.5 text-[14px] leading-snug sm:px-3";

export default function Beispielwoche({ className = "" }: { className?: string }) {
  return (
    <figure className={className}>
      <table className="w-full table-fixed border-collapse">
        <caption className="sr-only">Beispielwoche: was dazwischenkommt, der Plan vorher, der Plan danach</caption>
        <thead>
          <tr className="border-b border-tinte text-left">
            <th scope="col" className={`${ZELLE} w-[3ch] text-[11px] font-medium uppercase tracking-[0.08em] text-grau`}>
              Tag
            </th>
            <th scope="col" className={`${ZELLE} text-[11px] font-medium uppercase tracking-[0.08em] text-grau`}>
              Dazwischen
            </th>
            <th scope="col" className={`${ZELLE} text-[11px] font-medium uppercase tracking-[0.08em] text-grau`}>
              Plan vorher
            </th>
            <th scope="col" className={`${ZELLE} text-[11px] font-medium uppercase tracking-[0.08em] text-grau`}>
              Plan danach
            </th>
          </tr>
        </thead>
        <tbody>
          {WOCHE.map((z) => (
            <tr key={z.tag} className="border-b border-linie align-top">
              <th scope="row" className={`${ZELLE} ziffern font-medium text-grau`}>
                {z.tag}
              </th>
              <td className={`${ZELLE} font-semibold text-tinte`}>{z.leben || <span className="text-grau">—</span>}</td>
              <td className={`${ZELLE} ${z.art === "gleich" ? "text-tinte" : "text-grau line-through decoration-linie"}`}>{z.vorher}</td>
              <td className={`${ZELLE} ${z.art === "gleich" ? "text-tinte" : "font-semibold text-akzent"}`}>{z.nachher}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <figcaption className="mt-3 text-[13px] text-grau">
        Beispielwoche. Der Match ersetzt den Lauftreff, die kurze Nacht stuft die harte Einheit zurück, die Sitzung schiebt die Kraft nach vorn — nach Regeln, nicht nach Gefühl.
      </figcaption>
    </figure>
  );
}
