import type { Metadata } from "next";
import { Schibsted_Grotesk } from "next/font/google";
import "./globals.css";
import Fuss from "@/components/Fuss";
import Kopf from "@/components/Kopf";
import { indexieren, siteUrl } from "@/lib/app";
import { SpeedInsights } from "@vercel/speed-insights/next";

/**
 * Schibsted Grotesk, die eine Schrift der Website (Richtung A). next/font
 * laedt sie beim Bauen herunter und liefert sie von der eigenen Adresse aus —
 * kein Aufruf an Google beim Besuch, was zur Datenschutzerklaerung passt.
 * Variable Schrift, 400 bis 900, deshalb ohne Gewichtsliste.
 */
const schrift = Schibsted_Grotesk({
  subsets: ["latin"],
  variable: "--font-schibsted",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: "Sniixx", template: "%s · Sniixx" },
  description:
    "Ein Trainingsplan, der weiss, was gestern war. Sniixx verbindet Uhr, Kalender und Training zu einem Plan, der sich anpasst — nach Regeln, die du nachlesen kannst.",
  // Bis zum Wechsel auf die Hauptdomain bleibt die Seite aus dem Index —
  // dieselbe Entscheidung wie in robots.txt, aus derselben Funktion.
  robots: indexieren() ? undefined : { index: false, follow: false },
  icons: { icon: "/favicon.svg" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="de-CH" className={schrift.variable}>
      <body className="flex min-h-screen flex-col">
        <Kopf />
        <main className="flex-1">{children}</main>
        <Fuss />
        <SpeedInsights />
      </body>
    </html>
  );
}
