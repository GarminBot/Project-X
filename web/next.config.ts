import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Das sportwissenschaftliche Referenzdokument wird zur Laufzeit gelesen
  // (lib/frameworkDoc.ts). Ohne diesen Eintrag landet es beim Deploy NICHT
  // neben dem Code — Next.js verfolgt nur importierte Module, keine per
  // fs.readFileSync gelesenen Dateien. Der Schlüssel "/*" gilt für alle
  // Routen, die Pfade sind relativ zum Next-Projektordner (web/).
  outputFileTracingIncludes: {
    "/*": ["docs/**/*.md"],
  },
  experimental: {
    // Erlaubt PDF-Uploads (bisherige Unterlagen + Phasenplan, mehrere pro
    // Anfrage möglich) über Server Actions, siehe lib/trainingHistory.ts /
    // lib/phasePlan.ts.
    serverActions: {
      bodySizeLimit: "20mb",
    },
  },
};

export default nextConfig;
