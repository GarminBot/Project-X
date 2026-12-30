import type { Metadata, Viewport } from "next";
import { Saira, Teko } from "next/font/google";
import "./globals.css";
import Fuss from "@/components/Fuss";
import Aktionsband from "@/components/Aktionsband";
import Hinweis from "@/components/Hinweis";
import Kopf from "@/components/Kopf";
import { appUrl, indexieren, siteUrl } from "@/lib/app";
import { vorschau } from "@/lib/metadaten";

/**
 * Zwei Schriften (Testwebsite im Monster-Stil, 22.12.2026): Teko fuer Titel,
 * Knoepfe und Zahlen, Saira fuer Text. next/font laedt sie beim Bauen
 * herunter und liefert sie von der eigenen Adresse aus — kein Aufruf an
 * Google beim Besuch, was zur Datenschutzerklaerung passt. Beide sind
 * variabel, deshalb ohne Gewichtsliste.
 */
const plakat = Teko({ subsets: ["latin"], variable: "--font-teko", display: "swap" });
const text = Saira({ subsets: ["latin"], variable: "--font-saira", display: "swap" });

/** Die Leiste des Handy-Browsers in der Farbe der Kopfzeile; die Seite ist immer dunkel. */
export const viewport: Viewport = { themeColor: "#000000", colorScheme: "dark" };

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: "Sniixx", template: "%s · Sniixx" },
  description:
    "Ein Trainingsplan, der weiss, was gestern war. Sniixx verbindet Uhr, Kalender und Training zu einem Plan, der sich anpasst — nach Regeln, nicht nach Gefühl.",
  // Bis zum Wechsel auf die Hauptdomain bleibt die Seite aus dem Index —
  // dieselbe Entscheidung wie in robots.txt, aus derselben Funktion.
  // Indexiert: Google darf grosse Vorschaubilder und Ausschnitte in voller
  // Laenge zeigen (ohne die Angabe nimmt Google bei Bildern die kleine Form).
  // Seiten mit eigenem robots (404, /wissen/bald) ersetzen diesen Eintrag.
  robots: indexieren()
    ? { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 }
    : { index: false, follow: false },
  // Vorschaukarte fuer Messenger und soziale Netze: 1200x630 in den Tokens
  // der Seite (Wortmarke, Titel des Heros, Adresse). Ein Bild fuer alle
  // Seiten — der Titel je Seite kommt aus deren Metadaten, die Adresse
  // (og:url) aus vorschau(pfad) auf jeder Seite; hier nur die Grundform
  // fuer Seiten ohne eigene Adresse (404).
  openGraph: vorschau(),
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

/**
 * Welcher Stand gerade ausgeliefert wird — als Meta-Eintrag in jeder Seite.
 *
 * WARUM: "ist mein Commit schon live?" war bei dieser Website mehrfach die
 * entscheidende Frage und jedesmal unbeantwortbar. `Last-Modified` ist bei
 * Vercel der Zeitpunkt, an dem die Edge die Datei geholt hat, nicht der des
 * Baus. Vercel setzt VERCEL_GIT_COMMIT_SHA beim Bauen; ohne die Variable
 * (lokal) steht hier "lokal".
 */
const BAU = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "lokal";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // suppressHydrationWarning: /bewegung.js haengt `bewegt` an <html>, bevor
    // React im Entwicklungsserver hydriert — im Export gibt es keine
    // Hydrierung mehr (ohne-js.mjs), der Hinweis waere dort gegenstandslos.
    <html lang="de-CH" className={`${plakat.variable} ${text.variable}`} data-app={appUrl()} suppressHydrationWarning>
      <head>
        <meta name="x-bau" content={BAU} />
        {/*
          Das eine Skript der Website (public/bewegung.js): Einblenden beim
          Scrollen, die Zahlen-Zaehler und das Zaehlen der Besuche (Vercel Web
          Analytics; geladen von dort, nicht als eigenes Tag, weil nur dort
          die Antwort auf den Hinweis bekannt ist). Handgeschrieben, unter 7 KB, ohne
          Framework — scripts/ohne-js.mjs nimmt dem Export weiterhin die
          gesamte Hydrierung von Next und laesst genau dieses Tag stehen.
          `defer`: es darf nichts blockieren; ohne das Skript ist die Seite
          vollstaendig, nur ohne Bewegung.
        */}
        <script src="/bewegung.js" defer />
      </head>
      <body className="flex min-h-screen flex-col">
        <a href="#inhalt" className="sprung">
          Zum Inhalt
        </a>
        {/* Gleich nach dem Sprung, vor der Kopfzeile: wer vorliest oder mit der
            Tastatur geht, trifft den Hinweis zuerst — sichtbar steht er unten. */}
        <Hinweis />
        {/* Das Angebot eines Flyers, verborgen, bis /bewegung.js den Code in der Adresse findet (01.12.2026). */}
        <Aktionsband />
        <Kopf />
        <main id="inhalt" className="flex-1">
          {children}
        </main>
        <Fuss />
      </body>
    </html>
  );
}
