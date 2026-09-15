import type { Metadata } from "next";
import { Schibsted_Grotesk } from "next/font/google";
import "./globals.css";
import Fuss from "@/components/Fuss";
import Kopf from "@/components/Kopf";
import { indexieren, siteUrl } from "@/lib/app";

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
  // Vorschaukarte fuer Messenger und soziale Netze: 1200x630 in den Tokens
  // der Seite, aus dem Scratchpad-Skript der Bild-Session erzeugt (Wortmarke,
  // Titel des Heros, Adresse). Ein Bild fuer alle Seiten — der Titel je Seite
  // kommt aus deren Metadaten.
  openGraph: {
    type: "website",
    locale: "de_CH",
    siteName: "Sniixx",
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "Sniixx — Ein Trainingsplan, der weiss, was gestern war." }],
  },
  twitter: { card: "summary_large_image" },
  // SVG fuer moderne Browser, 32px PNG fuer die, die keins koennen, und das
  // Touch-Icon fuer den Home-Bildschirm — alle drei aus derselben Kurzform "ii".
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon-32.png", sizes: "32x32", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="de-CH" className={schrift.variable}>
      <body className="flex min-h-screen flex-col">
        <Kopf />
        <main className="flex-1">{children}</main>
        <Fuss />
      </body>
    </html>
  );
}
