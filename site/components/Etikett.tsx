/**
 * Das Etikett der Vorlage: ein schraeges Schild mit roter Kante, in der Mitte
 * ueber einem Block, der fuer sich steht (Sportarten, Reiter). Es ist die
 * Ueberschrift des Abschnitts, darum ein h2. Aussehen in globals.css (.etikett).
 */
export default function Etikett({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`hebe flex justify-center px-5 ${className}`}>
      <h2 className="etikett">{children}</h2>
    </div>
  );
}
