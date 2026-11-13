import type { MetadataRoute } from "next";
import { kanonisch } from "@/lib/app";
import { alleSeiten } from "@/lib/navigation";
import { sportAdresse, sportSeiten } from "@/lib/sportarten";
import { alleArtikel } from "@/lib/wissen";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  // Dieselbe Funktion wie das canonical im Seitenkopf — sonst kennt die
  // Website zwei Schreibweisen derselben Seite.
  // /wissen steht immer drin (die Seite gibt es immer, ein Test haelt Seiten
  // und Sitemap gleich), die Artikel kommen dazu, sobald es welche gibt
  // (lib/wissen.ts). Der Platzhalter /wissen/bald steht nie drin.
  // Die Uebersicht /trainingsplan steht in alleSeiten(), die Seiten je
  // Sportart kommen hier dazu (lib/sportarten.ts) — eine je Sportart der App.
  const artikel = alleArtikel();
  return [
    ...alleSeiten().map((s) => ({
      url: kanonisch(s.pfad),
      changeFrequency: "monthly" as const,
      priority: s.pfad === "/" ? 1 : 0.6,
    })),
    ...sportSeiten().map((s) => ({ url: kanonisch(sportAdresse(s)), changeFrequency: "monthly" as const, priority: 0.6 })),
    { url: kanonisch("/wissen"), changeFrequency: "weekly" as const, priority: 0.6 },
    // Geändert zählt vor erschienen: lastmod sagt Google, wann es sich lohnt, wieder vorbeizuschauen.
    ...artikel.map((a) => ({ url: kanonisch(`/wissen/${a.slug}`), lastModified: a.geaendert ?? a.datum, changeFrequency: "monthly" as const, priority: 0.5 })),
  ];
}
