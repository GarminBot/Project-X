import type { NextConfig } from "next";
import path from "node:path";

/**
 * Die Website ist ein statischer Export: kein Server, keine Datenbank, kein
 * Cookie. Vercel liefert die Dateien aus `out/` aus. Alles, was nach einem
 * Server aussehen koennte (Weiterleitungen, Kopfzeilen), liegt deshalb in
 * vercel.json und nicht hier — `headers()` und `redirects()` werden bei
 * `output: "export"` still ignoriert, und ein Eintrag, der nichts tut, ist
 * schlimmer als keiner.
 *
 * outputFileTracingRoot zeigt auf das Repo, nicht auf site/: die Rechtstexte
 * werden beim Bauen aus ../web/content gelesen, und Next soll die zweite
 * package-lock.json der App nicht als Fehler werten.
 */
const config: NextConfig = {
  output: "export",
  trailingSlash: false,
  images: { unoptimized: true },
  outputFileTracingRoot: path.join(__dirname, ".."),
};

export default config;
