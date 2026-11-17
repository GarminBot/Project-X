import type { Metadata } from "next";
import Markdown from "@/components/Markdown";
import Knopf from "@/components/Knopf";
import { UnterseiteKopf, unterseiteMetadata } from "@/components/Unterseite";
import { appUrl, kiEinstiegUrl } from "@/lib/app";
import { inhalt } from "@/lib/inhalte";
import { abschnitte } from "@/lib/kopf";
import { slug } from "@/lib/slug";
import { Brotkrumen } from "@/components/Strukturdaten";

export function generateMetadata(): Metadata {
  return unterseiteMetadata("mcp.md", "/mcp");
}

/**
 * Sniixx in Claude, ChatGPT und anderen KI-Apps (MCP) — die Produktseite zum
 * eigenen Abo (web/lib/mcp/zugang.ts). Auf diese Adresse zeigen der Server
 * selbst (websiteUrl, resource_documentation) und spaeter das Verzeichnis von
 * Claude. Aufbau wie /preise: Abschnitte aus content/mcp.md, Zahlen aus dem
 * Code. Kein Foto: eine Anleitung braucht keins.
 */
export default function McpSeite() {
  const { kopf, text } = inhalt("mcp.md");
  const { teile } = abschnitte(text);
  return (
    <>
      <Brotkrumen pfad="/mcp" />
      <UnterseiteKopf kopf={kopf} />
      <div className="mx-auto w-full max-w-[1280px] space-y-5 px-5 pb-8 sm:px-8">
        {/* Die Adresse, die in Claude oder ChatGPT gehoert — die der App, nicht
            diese Seite. Wer sniixx.com/mcp eintruege, faende keinen Server. */}
        <p className="hebe max-w-[62ch] text-[15px] text-grau">
          Die Adresse für deine KI-App: <code className="rounded-[8px] border border-linie px-2 py-0.5 font-mono text-[14px] text-tinte">{`${appUrl()}/mcp`}</code>
        </p>
        {/* Nicht die gewoehnliche Registrierung: der Einstieg merkt sich KI-Apps,
            sonst fuehrte die App danach in die zehn Schritte des Coachs. */}
        <Knopf href={kiEinstiegUrl()}>Kostenlos testen</Knopf>
      </div>
      <div className="mx-auto w-full max-w-[1280px] px-5 pb-16 pt-8 sm:px-8">
        {teile.map((t) => (
          <section key={t.titel} id={slug(t.titel)} className="hebe scroll-mt-24 border-t border-linie py-12 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:gap-14">
            <h2 className="max-w-[20ch] text-[26px] font-extrabold leading-[1.1] tracking-[-0.025em] text-tinte sm:text-[32px]">{t.titel}</h2>
            <div className="mt-5 md:mt-0">
              <Markdown text={t.text} />
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
