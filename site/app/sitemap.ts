import type { MetadataRoute } from "next";
import { kanonisch } from "@/lib/app";
import { alleSeiten } from "@/lib/navigation";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  // Dieselbe Funktion wie das canonical im Seitenkopf — sonst kennt die
  // Website zwei Schreibweisen derselben Seite.
  return alleSeiten().map((s) => ({
    url: kanonisch(s.pfad),
    changeFrequency: "monthly",
    priority: s.pfad === "/" ? 1 : 0.6,
  }));
}
