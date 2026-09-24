import type { MetadataRoute } from "next";

/**
 * robots.txt der App — bis zum 24.09.2026 gab es keine, und /robots.txt
 * leitete auf die Anmeldeseite.
 *
 * Abrufen darf eine Suchmaschine alles. Was sie davon AUFNEHMEN darf,
 * entscheidet der Kopf X-Robots-Tag, den der Proxy nach lib/indexierung.ts
 * setzt: ein noindex liest sie nur auf einer Seite, die sie abrufen darf.
 * Ein "Disallow: /" haette bekannte Adressen als blosse URL im Index stehen
 * lassen, statt sie zu entfernen.
 *
 * Keine Sitemap: die fuehrt die Website (site/app/sitemap.ts). Die App hat
 * hoechstens vier Seiten fuer den Index, und die findet eine Suchmaschine
 * ueber die Wurzel.
 */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/" } };
}
