import { BILDER, type BildName } from "@/lib/bilder";

/**
 * Ein Bild aus dem Demo-Konto, in beiden Themen: <picture> mit einer Quelle
 * fuer den Dunkelmodus und dem hellen Bild als Rueckfall. Die Dateien liegen
 * unter public/bilder/<name>-hell.webp und <name>-dunkel.webp, ihre Masse
 * stehen in lib/bilder.ts (erzeugt aus den Dateien), damit die Seite beim
 * Laden nicht springt und ein fehlendes Bild schon beim Typecheck auffaellt.
 *
 * `thema` erzwingt eine Fassung: in einem .nacht-Abschnitt gehoert der
 * dunkle Screenshot hin, egal was das System sagt — ein heller Screenshot
 * auf Tannengruen waere ein Leuchtkasten.
 *
 * Drei Rahmen: die Haarlinie fuer Ausschnitte, das Geraet (doppelter Rand,
 * konzentrische Rundung, Schatten) fuer das Handy, keiner fuer Bilder, die
 * schon einen Rand mitbringen. `schwebt` legt den einen Schatten der Seite
 * unter einen Ausschnitt, der aus der Flaeche heraustreten soll.
 */
export default function Bild({
  name,
  alt,
  rahmen = "haarlinie",
  thema,
  schwebt = false,
  sofort = false,
  className = "",
}: {
  name: BildName;
  alt: string;
  rahmen?: "haarlinie" | "handy" | "keiner";
  thema?: "hell" | "dunkel";
  schwebt?: boolean;
  sofort?: boolean;
  className?: string;
}) {
  const m = BILDER[name];
  const hell = `/bilder/${name}-hell.webp`;
  const dunkel = `/bilder/${name}-dunkel.webp`;
  const img = (
    <img
      src={thema === "dunkel" ? dunkel : hell}
      alt={alt}
      width={m.breite}
      height={m.hoehe}
      loading={sofort ? "eager" : "lazy"}
      fetchPriority={sofort ? "high" : undefined}
      decoding="async"
      className={["block h-auto w-full", rahmen === "haarlinie" ? "rounded-[10px] border border-linie" : ""].join(" ")}
    />
  );
  const bild = thema ? (
    img
  ) : (
    <picture className="block w-full">
      <source srcSet={dunkel} media="(prefers-color-scheme: dark)" type="image/webp" />
      {img}
    </picture>
  );
  if (rahmen === "handy") {
    return (
      <div className={`geraet ${schwebt ? "schwebt" : ""} ${className}`}>
        <div>{bild}</div>
      </div>
    );
  }
  return <div className={`${schwebt ? "schwebt rounded-[10px]" : ""} ${className}`}>{bild}</div>;
}
