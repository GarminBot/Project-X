import type { Metadata } from "next";
import Reihe from "@/components/Reihe";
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
  const mitte = Math.ceil(teile.length / 2);
  return (
    <>
      <Brotkrumen pfad="/mcp" />
      <UnterseiteKopf kopf={kopf} />
      <section className="raum">
        <div className="breit">
          {/* Die Adresse, die in Claude oder ChatGPT gehoert — die der App, nicht
              diese Seite. Wer sniixx.com/mcp eintruege, faende keinen Server. */}
          <p className="hebe text-[18px]">Die Adresse für deine KI-App:</p>
          <p className="hebe adresse">
            <code>{`${appUrl()}/mcp`}</code>
          </p>
          {/* Nicht die gewoehnliche Registrierung: der Einstieg merkt sich KI-Apps,
              sonst fuehrte die App danach in die zehn Schritte des Coachs. */}
          <Knopf href={kiEinstiegUrl()} className="hebe ml-[6px] mt-8 sm:mt-12">
            Kostenlos testen
          </Knopf>
        </div>
      </section>
      {[teile.slice(0, mitte), teile.slice(mitte)].map((g, i) => (
        <div key={i} className={i === 0 ? "raum hell" : "raum"}>
          <div className="breit">
            {g.map((t) => (
              <Reihe key={t.titel} id={slug(t.titel)} titel={t.titel} text={t.text} />
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
