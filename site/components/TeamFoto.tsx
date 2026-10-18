import { teamDatei, teamFotoEintrag, type TeamVarianteName } from "@/lib/teamFoto";

/**
 * Ein Foto aus public/team/ als <picture>: AVIF, sonst WebP, in den Breiten
 * aus lib/teamFotos.ts. `sizes` sagt dem Browser, wie breit es dasteht —
 * auf dem Handy nimmt er so die kleine Datei.
 *
 * Nur aufrufen, wenn `teamFotoDa` (lib/teamFoto.ts) Ja gesagt hat; die
 * Aufrufer zeigen sonst Initialen.
 */
export default function TeamFoto({
  name,
  variante,
  sizes,
  alt,
  className = "",
  bildKlasse = "",
  laden = "lazy",
}: {
  name: string;
  variante: TeamVarianteName;
  sizes: string;
  alt: string;
  className?: string;
  bildKlasse?: string;
  /** "eager" nur fuer ein Foto, das beim Oeffnen schon zu sehen ist. */
  laden?: "lazy" | "eager";
}) {
  const e = teamFotoEintrag(name);
  if (!e) return null;
  const v = e[variante];
  const set = (x: "avif" | "webp") => v.breiten.map((b) => `${teamDatei(name, variante, b, x)} ${b}w`).join(", ");
  const gross = v.breiten[v.breiten.length - 1]!;
  return (
    <picture className={`block overflow-hidden bg-toenung ${className}`}>
      <source type="image/avif" srcSet={set("avif")} sizes={sizes} />
      <img
        src={teamDatei(name, variante, gross, "webp")}
        srcSet={set("webp")}
        sizes={sizes}
        alt={alt}
        width={gross}
        height={Math.round(gross / v.seiten)}
        loading={laden}
        decoding="async"
        className={`h-full w-full object-cover ${bildKlasse}`}
      />
    </picture>
  );
}
