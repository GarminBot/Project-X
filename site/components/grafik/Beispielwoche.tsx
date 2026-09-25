/**
 * Eine Woche als Fahrplan: was dazwischenkommt, und was der Plan daraus
 * macht. Drei Eingriffe, alle aus Regeln, die in web/ so gebaut sind — ein
 * fester Termin (Match) ersetzt die Einheit, eine kurze Nacht stuft die harte
 * Einheit zurueck (R-14, lib/gating.ts), ein belegter Nachmittag verschiebt
 * die Kraft in ein freies Fenster (lib/tagesbloecke.ts).
 *
 * Die Tage kommen von oben nach unten nacheinander herein (.staffel) — so
 * liest man die Woche, und so faellt der Blick zuerst auf das, was sich
 * aendert.
 *
 * Die Kopfzeile ist auf dem Handy "sr-only" statt "hidden": sichtbar braucht
 * sie dort niemand, aber ohne sie meldet ein Vorleser eine Tabelle mit drei
 * Spalten und keiner einzigen Spaltenueberschrift.
 *
 * Als Raster gesetzt, nicht als Tabelle: die Tagesspalte hat eine feste
 * Breite, in der "Mo" nie umbricht (eine Tabelle mit fester Spaltenbreite hat
 * die Buchstaben senkrecht gestapelt), und auf dem Handy ruecken "vorher" und
 * "danach" auf eine zweite Zeile, statt vier Spalten in 350 px zu quetschen.
 */
type Zeile = { tag: string; leben?: string; vorher: string; nachher: string };

const WOCHE: Zeile[] = [
  { tag: "Mo", vorher: "Ruhetag", nachher: "Ruhetag" },
  { tag: "Di", leben: "Match, 20:00", vorher: "Lauftreff 19:00", nachher: "Match statt Lauftreff" },
  { tag: "Mi", leben: "4 h Schlaf", vorher: "Intervalle 6×800 m", nachher: "30 Min ruhig" },
  { tag: "Do", vorher: "Grundlage 60 Min", nachher: "Intervalle 6×800 m" },
  { tag: "Fr", leben: "Sitzung 14–16", vorher: "Kraft 17:00", nachher: "Kraft 07:00" },
  { tag: "Sa", vorher: "Rad 90 Min", nachher: "Rad 60 Min" },
  { tag: "So", vorher: "Longrun 90 Min", nachher: "Longrun 90 Min" },
];

const KOPF = "text-[11px] font-semibold uppercase tracking-[0.06em] text-grau";

export default function Beispielwoche({ className = "" }: { className?: string }) {
  return (
    <figure className={className}>
      <div role="table" aria-label="Beispielwoche: was dazwischenkommt, der Plan vorher, der Plan danach" className="staffel w-full">
        <div role="row" className="sr-only grid-cols-[2.75rem_minmax(0,1fr)_minmax(0,1.3fr)] gap-x-4 border-b border-tinte pb-2 sm:not-sr-only sm:grid">
          <span role="columnheader" className={KOPF}>
            Tag
          </span>
          <span role="columnheader" className={KOPF}>
            Dazwischen
          </span>
          <span role="columnheader" className={KOPF}>
            Plan vorher, Plan danach
          </span>
        </div>
        {WOCHE.map((z, i) => {
          const gleich = z.vorher === z.nachher;
          return (
            <div
              key={z.tag}
              role="row"
              className={[
                "hebe grid grid-cols-[2.75rem_minmax(0,1fr)] gap-x-4 gap-y-1 py-3.5 sm:grid-cols-[2.75rem_minmax(0,1fr)_minmax(0,1.3fr)]",
                i === 0 ? "border-t border-tinte sm:border-t-0" : "border-t border-linie",
              ].join(" ")}
            >
              <span role="rowheader" className="ziffern whitespace-nowrap text-[15px] font-semibold text-tinte">
                {z.tag}
              </span>
              <span role="cell" className="text-[15px] leading-snug text-tinte">
                {z.leben ? <span className="font-semibold">{z.leben}</span> : <span className="text-grau">—</span>}
              </span>
              <span role="cell" className="col-start-2 text-[15px] leading-snug sm:col-start-3">
                {gleich ? (
                  <span className="text-tinte">{z.nachher}</span>
                ) : (
                  <>
                    <span className="text-grau line-through decoration-linie">{z.vorher}</span>
                    <span className="mx-2 text-grau" aria-hidden="true">
                      ·
                    </span>
                    <span className="sr-only">, danach: </span>
                    <span className="font-semibold text-akzent">{z.nachher}</span>
                  </>
                )}
              </span>
            </div>
          );
        })}
      </div>
      <figcaption className="mt-4 text-[13px] leading-[1.5] text-grau">
        Beispielwoche. Der Match ersetzt den Lauftreff, die kurze Nacht stuft die harte Einheit zurück, die Sitzung schiebt die Kraft nach vorn — nach Regeln, nicht nach Gefühl.
      </figcaption>
    </figure>
  );
}
