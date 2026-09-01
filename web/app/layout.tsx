import type { Metadata } from "next";
import { Geist, Geist_Mono, Space_Grotesk } from "next/font/google";
import "./globals.css";
import Nav from "@/components/Nav";
import { getCurrentUser } from "@/lib/auth";
import { isAdmin } from "@/lib/repo";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Eigene Display-Schrift für Überschriften & grosse Kennzahlen — sonst sieht
// jede Seite wie derselbe Fliesstext aus (das "generische AI-App"-Signal).
const displayFont = Space_Grotesk({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["500", "700"],
});

export const metadata: Metadata = {
  title: "AI-Coach — Dein persönlicher Trainingsbegleiter",
  description:
    "AI-Trainingsbegleiter für Ausdauer- und Fitness-Sportarten — Training, Ernährung und Alltag, begleitet von Claude.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = await getCurrentUser();
  // Eine Spalte per Primärschlüssel — der Menü-Eintrag darf nicht davon
  // abhängen, dass jede Seite ihn selbst durchreicht.
  const admin = user ? await isAdmin(user.sub).catch(() => false) : false;

  return (
    <html
      lang="de"
      className={`${geistSans.variable} ${geistMono.variable} ${displayFont.variable} h-full antialiased`}
    >
      <head>
        {/*
          GEGEN DAS AUFBLITZEN. Laeuft blockierend im <head>, also bevor der
          erste Pixel faellt: ohne das saehe jemand mit dunkler Wahl auf einem
          hellen System bei JEDEM Seitenaufruf kurz die helle Fassung.

          Bewusst winzig und ohne Abhaengigkeit — was hier steht, verzoegert
          jeden Seitenaufbau. Ein Fehler (gesperrte Seitendaten, privater
          Modus) darf ihn nicht aufhalten, deshalb das try/catch.
        */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{var t=localStorage.getItem('theme');if(t==='dark'||t==='light')document.documentElement.setAttribute('data-theme',t)}catch(e){}",
          }}
        />
      </head>
      {/* Kein pb-16 mehr: die untere Reiterleiste ist entfallen, es gibt nur
          noch das eine Menue in der Kopfzeile. */}
      <body className="flex min-h-full flex-col">
        <Nav user={user ? { name: user.name, email: user.email } : null} isAdmin={admin} />
        {/* VOLLE BREITE. Das fruehere max-w-5xl (1024px) liess auf jedem
            groesseren Monitor links und rechts leeren Rand. Die Seiten, die
            von einer schmalen Spalte leben (Chat, Formulare, Fliesstexte),
            bringen ihre eigene Begrenzung mit und bleiben unveraendert — nur
            Dashboard und Analytics werden wirklich breit. Das Polster waechst
            mit, sonst klebt der Inhalt am Fensterrand. */}
        <main className="w-full flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
        <footer className="border-t border-surface-border py-4 text-center text-xs text-muted">
          AI-Coach — keine medizinische Beratung, keine Diagnose. Bei Schmerzen oder Symptomen: Arzt konsultieren.
        </footer>
      </body>
    </html>
  );
}
