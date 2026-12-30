import type { Metadata } from "next";
import Link from "next/link";
import Markdown from "@/components/Markdown";
import Preise from "@/components/Preise";
import Reihe from "@/components/Reihe";
import { UnterseiteKopf, unterseiteMetadata } from "@/components/Unterseite";
import { inhalt } from "@/lib/inhalte";
import { abschnitte } from "@/lib/kopf";
import { slug } from "@/lib/slug";
import { Brotkrumen } from "@/components/Strukturdaten";

export function generateMetadata(): Metadata {
  return unterseiteMetadata("preise.md", "/preise");
}

/**
 * Die zwei Tafeln (Zahlen aus dem Code), darunter die Antworten zu
 * Probezeit, Zahlung, Kuendigung und Einladungen aus content/preise.md.
 * Kein Foto: ein Preis braucht keines, und eines ohne Aussage waere Fuellung.
 */
export default function PreiseSeite() {
  const { kopf, text } = inhalt("preise.md");
  const { teile } = abschnitte(text);
  return (
    <>
      <Brotkrumen pfad="/preise" />
      <UnterseiteKopf kopf={kopf} angebot />
      <Preise />
      <div className="raum">
        <div className="breit">
          {teile.map((t) => (
            <Reihe key={t.titel} id={slug(t.titel)} titel={t.titel}>
              {/* Die Probezeit nennt das Angebot: /bewegung.js setzt dort die Tage eines Aktionscodes ein (wie in der Einleitung). */}
              <div data-angebot={slug(t.titel) === "die-probezeit" || undefined}>
                <Markdown text={t.text} />
              </div>
            </Reihe>
          ))}
          <p className="hebe achse mt-10 text-[16px] text-grau">
            Die Einzelheiten stehen in den{" "}
            <Link href="/agb" className="link text-tinte">
              AGB
            </Link>
            .
          </p>
        </div>
      </div>
    </>
  );
}
