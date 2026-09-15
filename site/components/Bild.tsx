import { BILDER, type BildName } from "@/lib/bilder";

/**
 * Ein Bild aus dem Demo-Konto, in beiden Themen: <picture> mit einer Quelle
 * fuer den Dunkelmodus und dem hellen Bild als Rueckfall. Die Dateien liegen
 * unter public/bilder/<name>-hell.webp und <name>-dunkel.webp, ihre Masse
 * stehen in lib/bilder.ts (erzeugt aus den Dateien), damit die Seite beim
 * Laden nicht springt und ein fehlendes Bild schon beim Typecheck auffaellt.
 *
 * Kein next/image: die Seite ist ein statischer Export ohne Bildoptimierung,
 * und <picture> ist der einzige Weg, dem Betriebssystem-Thema zu folgen —
 * ein Screenshot der hellen App auf dunklem Papier waere ein Leuchtkasten.
 *
 * Drei Rahmen: die Haarlinie fuer Ausschnitte, die Handy-Rundung fuer das
 * Dashboard im Hero, keiner fuer Bilder, die schon einen Rand mitbringen.
 */
export default function Bild({
  name,
  alt,
  rahmen = "haarlinie",
  sofort = false,
  className = "",
}: {
  name: BildName;
  alt: string;
  rahmen?: "haarlinie" | "handy" | "keiner";
  sofort?: boolean;
  className?: string;
}) {
  const m = BILDER[name];
  const rand = rahmen === "handy" ? "rounded-[28px] border border-linie" : rahmen === "haarlinie" ? "rounded-[6px] border border-linie" : "";
  return (
    <picture className={`block w-full ${className}`}>
      <source srcSet={`/bilder/${name}-dunkel.webp`} media="(prefers-color-scheme: dark)" type="image/webp" />
      <img
        src={`/bilder/${name}-hell.webp`}
        alt={alt}
        width={m.breite}
        height={m.hoehe}
        loading={sofort ? "eager" : "lazy"}
        fetchPriority={sofort ? "high" : undefined}
        decoding="async"
        className={`block h-auto w-full ${rand}`}
      />
    </picture>
  );
}
