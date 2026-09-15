/**
 * Die Wortmarke ist das Logo: der Name in der Schrift der Seite, die beiden
 * i in Gruen. Entschieden am 15.09.2026 — fuer eine Einzelfirma ehrlicher als
 * ein erfundenes Symbol, und ein Symbol laesst sich spaeter daraus ableiten.
 *
 * Als HTML-Text gesetzt, nicht als Bild: so ist sie scharf in jeder Groesse,
 * folgt dem Dunkelmodus und kostet keine Datei. Das Favicon (public/favicon.svg)
 * ist die Kurzform "ii", dort geometrisch gezeichnet, weil ein SVG-Favicon
 * keine Webschrift laden kann.
 */
export default function Wortmarke({ groesse = 26 }: { groesse?: number }) {
  return (
    <span
      className="inline-block font-extrabold leading-none tracking-[-0.045em] text-tinte"
      style={{ fontSize: groesse }}
      aria-label="Sniixx"
    >
      sn<span className="text-akzent">ii</span>xx
    </span>
  );
}
