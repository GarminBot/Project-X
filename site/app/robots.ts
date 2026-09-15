import type { MetadataRoute } from "next";
import { indexieren, siteUrl } from "@/lib/app";

// Statischer Export: robots.txt entsteht beim Bauen.
export const dynamic = "force-static";

/**
 * Bis zum Wechsel auf die Hauptdomain bleibt die Seite aus dem Index. Die
 * Entscheidung faellt in lib/app.ts (NEXT_PUBLIC_SITE_INDEXIEREN=1) und gilt
 * hier und im Robots-Meta-Eintrag des Layouts gleichzeitig.
 */
export default function robots(): MetadataRoute.Robots {
  if (!indexieren()) {
    return { rules: { userAgent: "*", disallow: "/" } };
  }
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
