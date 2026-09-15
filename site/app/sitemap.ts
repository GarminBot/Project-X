import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/app";
import { alleSeiten } from "@/lib/navigation";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const basis = siteUrl();
  return alleSeiten().map((s) => ({
    url: s.pfad === "/" ? `${basis}/` : `${basis}${s.pfad}`,
    changeFrequency: "monthly",
    priority: s.pfad === "/" ? 1 : 0.6,
  }));
}
