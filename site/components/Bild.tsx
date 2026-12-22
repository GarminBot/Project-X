import { BILDER, type BildName } from "@/lib/bilder";

/**
 * Ein Bild aus dem Demo-Konto. Die Dateien liegen unter public/bilder als
 * <name>-hell.webp und <name>-dunkel.webp, ihre Masse stehen in lib/bilder.ts
 * (erzeugt aus den Dateien), damit die Seite beim Laden nicht springt und ein
 * fehlendes Bild schon beim Typecheck auffaellt.
 *
 * Gezeigt wird die dunkle Fassung: die Website ist seit dem Monster-Stil
 * (22.12.2026) immer schwarz, ein heller Screenshot waere darauf ein
 * Leuchtkasten. Bis dahin folgte das Bild dem Systemthema. `thema="hell"`
 * bleibt fuer den Fall, dass eine Stelle ausdruecklich die helle zeigt.
 *
 * Drei Rahmen: die Haarlinie fuer Ausschnitte, das Geraet (dunkler Rand,
 * konzentrische Rundung) fuer das Handy, keiner fuer Bilder, die schon in
 * einem Rahmen stehen. `schwebt` legt den einen Schatten der Seite darunter.
 */
export default function Bild({
  name,
  alt,
  rahmen = "haarlinie",
  thema = "dunkel",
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
  const bild = (
    <img
      src={`/bilder/${name}-${thema}.webp`}
      alt={alt}
      width={m.breite}
      height={m.hoehe}
      loading={sofort ? "eager" : "lazy"}
      fetchPriority={sofort ? "high" : undefined}
      decoding="async"
      className={["block h-auto w-full", rahmen === "haarlinie" ? "rounded-[3px] border border-linie" : ""].join(" ")}
    />
  );
  if (rahmen === "handy") {
    return (
      <div className={`geraet ${schwebt ? "schwebt" : ""} ${className}`}>
        <div>{bild}</div>
      </div>
    );
  }
  return <div className={`${schwebt ? "schwebt rounded-[3px]" : ""} ${className}`}>{bild}</div>;
}
