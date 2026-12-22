import { KI_BILDER, type KiBildName } from "@/lib/kiBilder";

/**
 * Ein mit KI erzeugtes Bild aus public/ki (lib/kiBilder.ts, erzeugt von
 * werkzeug/ki/verarbeite.cjs): AVIF zuerst, WebP als Rueckfall, der Browser
 * waehlt nach `sizes`. Aufgebaut wie components/Foto.tsx, aber getrennt davon:
 * hier gibt es keinen Fotografen und keinen Ort, die Menschen sind erfunden,
 * und die Klasse .ki laesst den roten Akzent im Motiv stehen, den der
 * Schwarzweiss-Filter der Fotos schluckte.
 *
 * `hoch` ist die eigene Hochformat-Fassung (Art Direction), `hochBei` die
 * Bedingung dafuer — im Hero dieselbe wie in globals.css, sonst stuenden Bild
 * und Text verschieden. Den Bildfokus aus dem Manifest kann eine Regel in
 * globals.css mit --fokus ersetzen, wo der Rahmen ein anderes Format hat.
 * `sofort` nur fuer das erste Bild des Heros, das
 * groesste der Seite.
 */
export default function KiBild({
  name,
  hoch,
  hochBei = "(max-width: 767px)",
  sizes = "100vw",
  sofort = false,
  schleier,
  className = "",
  bildKlasse = "",
}: {
  name: KiBildName;
  hoch?: KiBildName;
  hochBei?: string;
  sizes?: string;
  sofort?: boolean;
  schleier?: "unten" | "links" | "stark";
  className?: string;
  bildKlasse?: string;
}) {
  const b = KI_BILDER[name];
  const quellen = (n: KiBildName, typ: "avif" | "webp") => KI_BILDER[n].breiten.map((w) => `/ki/${n}-${w}.${typ} ${w}w`).join(", ");
  const groesste = b.breiten[0];
  const schleierKlasse = schleier === "unten" ? "schleier" : schleier === "links" ? "schleier-links" : schleier === "stark" ? "schleier-stark" : "";
  return (
    <div className={["foto ki", schleierKlasse, className].filter(Boolean).join(" ")}>
      <picture>
        {hoch && <source media={hochBei} type="image/avif" srcSet={quellen(hoch, "avif")} sizes={sizes} />}
        {hoch && <source media={hochBei} type="image/webp" srcSet={quellen(hoch, "webp")} sizes={sizes} />}
        <source type="image/avif" srcSet={quellen(name, "avif")} sizes={sizes} />
        <img
          src={`/ki/${name}-${groesste}.webp`}
          srcSet={quellen(name, "webp")}
          sizes={sizes}
          alt={b.alt}
          width={groesste}
          height={Math.round(groesste / b.seiten)}
          loading={sofort ? "eager" : "lazy"}
          fetchPriority={sofort ? "high" : undefined}
          decoding="async"
          style={{ objectPosition: `var(--fokus, ${b.fokus})` }}
          className={bildKlasse}
        />
      </picture>
    </div>
  );
}
