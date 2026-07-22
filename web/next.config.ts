import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
