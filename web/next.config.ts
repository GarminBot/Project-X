import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Erlaubt PDF-Uploads (bisheriger Trainingsplan/Coach-Anweisungen) über
    // Server Actions, siehe lib/trainingHistory.ts.
    serverActions: {
      bodySizeLimit: "8mb",
    },
  },
};

export default nextConfig;
