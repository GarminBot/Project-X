import type { Metadata, Viewport } from "next";
import { Geist_Mono, Schibsted_Grotesk } from "next/font/google";
// Vercel Web Analytics: Seitenaufrufe, Land, Geraetetyp, Browser — cookielos
// und ohne persoenliche Kennung (die IP wird bei Vercel gehasht, nicht
// gespeichert). Sammelt NUR, wenn Web Analytics im Vercel-Projekt eingeschaltet
// ist; sonst laedt das Skript ins Leere. Steht so in content/datenschutz.md —
// tests/analytics.test.mjs haelt beides zusammen.
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";
import Nav from "@/components/Nav";
import ProbezeitBalken from "@/components/ProbezeitBalken";
import PwaStart from "@/components/PwaStart";
import { getCurrentUser } from "@/lib/auth";
import { isAdmin } from "@/lib/repo";
import { erinnerungsBalkenFuer } from "@/lib/probezeit";
import { publicAppUrl } from "@/lib/appUrl";
import { rechtstextAdresse } from "@/lib/wechsel";
import { HINTERGRUND, INSTALLIERBAR_EREIGNIS } from "@/lib/pwa";

// EINE Familie fuer die ganze App (Marke „Signalrot", 25.09.2026): Schibsted
// Grotesk traegt Fliesstext, Knoepfe und Schlagzeilen (800). Als variable
// Schrift geladen, damit jedes Gewicht zwischen 400 und 900 ohne eigene Datei
// verfuegbar ist. Die Variable heisst weiter --font-display, weil rund siebzig
// Stellen font-[family-name:var(--font-display)] schreiben; globals.css legt
// --font-sans auf dieselbe Schrift. Bis dahin: Geist fuer Text, Space Grotesk
// fuer Ueberschriften.
const schibsted = Schibsted_Grotesk({
  variable: "--font-display",
  subsets: ["latin", "latin-ext"],
});

// Nur noch fuer Code, Schluessel und Kennungen (font-mono) — nicht fuer
// Uhrzeiten und Achsen, die stehen in der Grotesk mit .tnum.
const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  // metadataBase macht relative Pfade in den Vorschaukarten absolut. Ohne sie
  // verwerfen Crawler ein "/og.png" stillschweigend. Bewusst ueber
  // publicAppUrl() statt direkt aus APP_URL: die Variable kann leer gesetzt
  // sein, und new URL("") wirft — das haette den Seitenaufbau ueberall
  // gerissen, nicht nur die Vorschaukarte.
  metadataBase: new URL(publicAppUrl()),
  // Als Vorlage statt als 14 Einzeltitel: jede Seite setzt nur noch ihren
  // eigenen Namen, der Produktname steht genau hier. Beim naechsten
  // Namenswechsel ist das eine Zeile statt einer Suche durch app/.
  title: {
    default: "Sniixx — Dein persönlicher Trainingsplan",
    template: "%s — Sniixx",
  },
  description:
    "Persönlicher Trainingsplan für Ausdauer- und Fitness-Sportarten: jeden Tag an Uhr, Schlaf und Kalender angepasst, nach Studien statt Gefühl.",
  openGraph: {
    siteName: "Sniixx",
    locale: "de_CH",
    type: "website",
  },
  applicationName: "Sniixx",
  // iOS liest das Manifest (app/manifest.ts) nur zur Haelfte: dass die Seite
  // als App laufen darf, der Name unter dem Symbol und die Statusleiste
  // kommen aus diesen drei Meta-Tags. "default" statt "black-translucent":
  // die Seite soll NICHT unter die Statusleiste rutschen, sonst braeuchte
  // jede Kopfzeile ein safe-area-Polster.
  appleWebApp: { capable: true, title: "Sniixx", statusBarStyle: "default" },
  // Gemessen am gebauten Stand (21.09.2026): Next 16 schreibt fuer
  // capable:true nur noch das herstellerneutrale mobile-web-app-capable.
  // Safari auf dem iPhone liest weiterhin das apple-Tag — ohne es haengt das
  // App-Fenster allein am display-Feld des Manifests. Deshalb ausdruecklich.
  other: { "apple-mobile-web-app-capable": "yes" },
};

// theme-color je Farbschema: der Rahmen des App-Fensters (Windows, macOS)
// und die Android-Statusleiste nehmen diese Farbe an. Sie ist die
// Grundflaeche, nicht das Markengruen — der Rahmen soll mit der Kopfzeile
// verschmelzen. Die ausdrueckliche Wahl des Athleten (data-theme) zieht
// components/PwaStart.tsx nach. Breite und Zoom bleiben Nexts Vorgabe.
//
// viewportFit "cover" (02.12.2026, mit der Leiste unten): erst damit meldet
// das iPhone den Platz des Home-Balkens (env(safe-area-inset-bottom)), und die
// Leiste haelt ihn frei; ohne meldet es 0, und die Leiste koennte im
// installierten Fenster unter dem Balken liegen. Oben sollte sich nichts
// aendern, solange statusBarStyle "default" bleibt (die Seite beginnt unter
// der Statusleiste) — am Geraet noch nicht nachgesehen. Links und rechts
// polstert app/globals.css den Rand fuer die Kamera-Aussparung im Querformat.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: HINTERGRUND.hell },
    { media: "(prefers-color-scheme: dark)", color: HINTERGRUND.dunkel },
  ],
  viewportFit: "cover",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = await getCurrentUser();
  // Eine Spalte per Primärschlüssel — Admin und Runclubs in der Liste hinter
  // «Mehr» (components/MehrMenue.tsx) dürfen nicht davon abhängen, dass jede
  // Seite die Rolle selbst durchreicht. Daneben der Erinnerungsbalken der
  // Probezeit (ab Tag 5, lib/probezeit.ts): aus demselben Grund hier und nicht
  // je Seite, und ohne Schalter ohne Abfrage.
  const [admin, balken] = user
    ? await Promise.all([isAdmin(user.sub).catch(() => false), erinnerungsBalkenFuer(user.sub)])
    : ([false, null] as const);

  return (
    <html
      lang="de"
      className={`${schibsted.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        {/*
          GEGEN DAS AUFBLITZEN. Laeuft blockierend im <head>, also bevor der
          erste Pixel faellt: ohne das saehe jemand mit dunkler Wahl auf einem
          hellen System bei JEDEM Seitenaufruf kurz die helle Fassung.

          Bewusst winzig und ohne Abhaengigkeit — was hier steht, verzoegert
          jeden Seitenaufbau. Ein Fehler (gesperrte Seitendaten, privater
          Modus) darf ihn nicht aufhalten, deshalb das try/catch.

          Zweiter Satz: die Install-Aufforderung des Browsers festhalten.
          Chromium meldet "beforeinstallprompt" genau einmal und nicht
          verlaesslich erst nach der Hydrierung — ein spaeter angemeldeter
          Horcher haette sie verpasst, und "Als App installieren" bliebe
          stumm (lib/pwa.ts). preventDefault unterdrueckt nur Chromes eigenes
          Banner auf Android; das Symbol in der Adressleiste bleibt.
        */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{var t=localStorage.getItem('theme');if(t==='dark'||t==='light')document.documentElement.setAttribute('data-theme',t)}catch(e){}" +
              `window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__sniixxInstall=e;window.dispatchEvent(new Event('${INSTALLIERBAR_EREIGNIS}'))});`,
          }}
        />
      </head>
      {/* Unten gepolstert um die Leiste (components/Nav.tsx): --leiste-hoehe
          in app/globals.css, 0 ohne Leiste und ab lg. Sonst laege die
          Fusszeile mit Impressum und Datenschutz unter ihr. */}
      <body className="flex min-h-full flex-col">
        <Nav angemeldet={Boolean(user)} admin={admin} />
        {/* Unter der Kopfzeile, nicht darin: er scrollt mit weg und nimmt
            auf dem Handy keinen Platz, wenn man liest. */}
        {balken && <ProbezeitBalken balken={balken} />}
        {/* VOLLE BREITE. Das fruehere max-w-5xl (1024px) liess auf jedem
            groesseren Monitor links und rechts leeren Rand. Die Seiten, die
            von einer schmalen Spalte leben (Chat, Formulare, Fliesstexte),
            bringen ihre eigene Begrenzung mit und bleiben unveraendert — nur
            Dashboard und Analytics werden wirklich breit. Das Polster waechst
            mit, sonst klebt der Inhalt am Fensterrand. */}
        <main className="w-full flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
        <footer className="border-t border-surface-border py-4 text-center text-xs text-muted">
          Sniixx — keine medizinische Beratung, keine Diagnose. Bei Schmerzen oder Symptomen: Arzt konsultieren.
          {/* Solange die App auf sniixx.com liegt, die eigenen Seiten; nach dem
              Wechsel die Fassung der Website (lib/wechsel.ts, an APP_URL). */}
          {" · "}
          <a href={rechtstextAdresse("/impressum", publicAppUrl())} className="underline decoration-dotted underline-offset-2 hover:text-ink">
            Impressum
          </a>
          {" · "}
          <a href={rechtstextAdresse("/agb", publicAppUrl())} className="underline decoration-dotted underline-offset-2 hover:text-ink">
            AGB
          </a>
          {" · "}
          <a href={rechtstextAdresse("/datenschutz", publicAppUrl())} className="underline decoration-dotted underline-offset-2 hover:text-ink">
            Datenschutz
          </a>
        </footer>
        <Analytics />
        {/* Service Worker (nur Produktion) und theme-color-Abgleich —
            rendert nichts, siehe components/PwaStart.tsx. */}
        <PwaStart />
      </body>
    </html>
  );
}
