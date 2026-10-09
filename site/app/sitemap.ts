import type { MetadataRoute } from "next";
import { kanonisch } from "@/lib/app";
import { alleSeiten } from "@/lib/navigation";
import { alleArtikel } from "@/lib/wissen";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  // Dieselbe Funktion wie das canonical im Seitenkopf — sonst kennt die
  // Website zwei Schreibweisen derselben Seite.
  // /wissen steht immer drin (die Seite gibt es immer, ein Test haelt Seiten
  // und Sitemap gleich), die Artikel kommen dazu, sobald es welche gibt
  // (lib/wissen.ts). Der Platzhalter /wissen/bald steht nie drin.
  const artikel = alleArtikel();
  return [
    ...alleSeiten().map((s) => ({
      url: kanonisch(s.pfad),
      changeFrequency: "monthly" as const,
      priority: s.pfad === "/" ? 1 : 0.6,
    })),
    { url: kanonisch("/wissen"), changeFrequency: "weekly" as const, priority: 0.6 },
    ...artikel.map((a) => ({ url: kanonisch(`/wissen/${a.slug}`), lastModified: a.datum, changeFrequency: "monthly" as const, priority: 0.5 })),
  ];
}
