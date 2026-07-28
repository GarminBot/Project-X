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
      <body className="flex min-h-full flex-col pb-16 sm:pb-0">
        <Nav user={user ? { name: user.name, email: user.email } : null} isAdmin={admin} />
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">{children}</main>
        <footer className="border-t border-surface-border py-4 text-center text-xs text-zinc-500 dark:text-zinc-500">
          AI-Coach — keine medizinische Beratung, keine Diagnose. Bei Schmerzen oder Symptomen: Arzt konsultieren.
        </footer>
      </body>
    </html>
  );
}
