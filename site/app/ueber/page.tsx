import type { Metadata } from "next";
import Belege from "@/components/Belege";
import Einrichtung from "@/components/Einrichtung";
import Geschichte from "@/components/Geschichte";
import Reihe from "@/components/Reihe";
import TeamPortraet from "@/components/TeamPortraet";
import { UnterseiteKopf, unterseiteMetadata } from "@/components/Unterseite";
import { belegeAus } from "@/lib/belege";
import { inhalt } from "@/lib/inhalte";
import { abschnitte } from "@/lib/kopf";
import { slug } from "@/lib/slug";
import { teamAus } from "@/lib/team";
import { teamFotoDa } from "@/lib/teamFoto";
import { Brotkrumen, JsonLd } from "@/components/Strukturdaten";
import { kanonisch } from "@/lib/app";
import { ueberSeitenDaten } from "@/lib/strukturdaten";

export function generateMetadata(): Metadata {
  return unterseiteMetadata("ueber.md", "/ueber");
}

/**
 * „Über uns“ (Entwurf B „Zwei Geschichten“, gewählt von Fynn am 18.10.2026,
 * Auftrag: „es soll sehr glaubwürdig rüber kommen“): zuerst die Menschen mit
 * grossem Foto und Steckbrief (content/team.md), wie Sniixx entstand, mit
 * Erichs Zitat (content/geschichte.md, seit 19.10.2026), dann, was man nachprüfen kann — jede Aussage mit dem Link auf ihren Beleg
 * (content/belege.md) —, die persönliche Einrichtung, und am Schluss Stand,
 * Firma, Kontakt und Bildnachweise.
 *
 * Kein Stockfoto im Kopf: auf dieser Seite sind die Menschen das Motiv. Das
 * Foto, das bis dahin hier stand („ueber“, Hügel bei Hirzel), bleibt für
 * Wissensartikel wählbar (lib/wissenBild.ts).
 *
 * Die Anschrift des Inhabers steht nur in den Rechtstexten
 * (tests/inhaber.test.mjs). Bildnachweise ohne Namen (Entscheid des Inhabers,
 * 18.10.2026: „namen raus. braucht es nicht, sagen dass wir von unsplash
 * nehmen ist gut"); Urheber, Ort und Foto-ID jedes Stockfotos bleiben als
 * Nachweis in lib/fotos.ts und public/fotos/QUELLEN.md.
 */
export default function UeberSeite() {
  const { kopf, text } = inhalt("ueber.md");
  const { teile } = abschnitte(text);
  const kontakt = inhalt("kontakt.md").kopf;
  const mail = kontakt.mail?.trim();
  const team = inhalt("team.md");
  const mitglieder = teamAus(abschnitte(team.text).teile, teamFotoDa);
  const belegeDatei = inhalt("belege.md");
  const belege = belegeAus(abschnitte(belegeDatei.text).teile);
  return (
    <>
      <Brotkrumen pfad="/ueber" />
      <JsonLd daten={ueberSeitenDaten(kanonisch("/"), kanonisch("/ueber"), mitglieder)} />
      <UnterseiteKopf kopf={kopf} />

      {mitglieder.length > 0 && (
        <div id="wer-dahinter-steht" className="scroll-mt-16">
          {mitglieder.map((m, i) => (
            <TeamPortraet key={m.name} m={m} gespiegelt={i % 2 === 1} zuerst={i === 0} />
          ))}
          <Geschichte />
        </div>
      )}

      <section id="nachpruefen" aria-labelledby="belege-titel" className="raum hell scroll-mt-16">
        <header className="breit raum-kopf">
          <h2 id="belege-titel" className="hebe titel-riese">
            {belegeDatei.kopf.titel}
          </h2>
          {belegeDatei.kopf.einleitung && (
            <div className="hebe">
              <p>{belegeDatei.kopf.einleitung}</p>
            </div>
          )}
        </header>
        <div className="breit">
          <Belege belege={belege} />
        </div>
      </section>

      <div className="raum">
        <div className="breit">
          <Einrichtung />
          {teile
            .filter((t) => t.text.trim().length > 0)
            .map((t) => (
              <Reihe key={t.titel} id={slug(t.titel)} titel={t.titel} text={t.text} />
            ))}
          {mail && (
            <Reihe id="kontakt" titel="Kontakt">
              <p className="max-w-[62ch] text-[17px] leading-[1.55] text-grau">
                Schreib an{" "}
                <a href={`mailto:${mail}`} className="link text-akzent">
                  {mail}
                </a>
                {kopf.kontakt ? ` — ${kopf.kontakt}` : "."} Wer ein Konto hat, sagt es dem Coach direkt; was dort nicht funktioniert, lesen wir.
              </p>
            </Reihe>
          )}
          <Reihe id="bildnachweise" titel="Bildnachweise">
            <p className="max-w-[62ch] text-[17px] leading-[1.55] text-grau">
              Die Fotos von Fynn Zumstein und Erich Kohler stellen die beiden selbst zur Verfügung. Die Screenshots stammen aus einem Demo-Konto mit erfundenen Daten. Die Bilder und das Video auf der Startseite sind, ausser bei den Sportarten und den Artikeln, mit KI erzeugt: die Menschen darauf gibt es nicht. Alle übrigen Fotos stammen von{" "}
              <a href="https://unsplash.com" rel="noreferrer" className="link text-tinte">
                Unsplash
              </a>{" "}
              und stehen unter der Unsplash-Lizenz. Die meisten sind in der Schweiz aufgenommen, einige Fotos der Sportarten im Ausland.
            </p>
          </Reihe>
        </div>
      </div>
    </>
  );
}
