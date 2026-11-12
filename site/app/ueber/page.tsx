import type { Metadata } from "next";
import Belege from "@/components/Belege";
import Einrichtung from "@/components/Einrichtung";
import Geschichte from "@/components/Geschichte";
import Markdown from "@/components/Markdown";
import TeamPortraet from "@/components/TeamPortraet";
import { unterseiteMetadata } from "@/components/Unterseite";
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

const VERZUG = (ms: number) => ({ "--verzug": `${ms}ms` }) as React.CSSProperties;

/**
 * „Über uns“ (Entwurf B „Zwei Geschichten“, gewählt von Fynn am 18.10.2026,
 * Auftrag: „es soll sehr glaubwürdig rüber kommen“): zuerst die Menschen mit
 * grossem Foto und Steckbrief (content/team.md), wie Sniixx entstand, mit
 * Erichs Zitat (content/geschichte.md, seit 19.10.2026), dann im dunklen Band, was
 * man nachprüfen kann — jede Aussage mit dem Link auf ihren Beleg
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
  const zeile = "hebe scroll-mt-24 border-t border-linie py-12 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:gap-14";
  const zeilenTitel = "max-w-[20ch] text-[26px] font-extrabold leading-[1.1] tracking-[-0.025em] text-tinte sm:text-[32px]";
  return (
    <>
      <Brotkrumen pfad="/ueber" />
      <JsonLd daten={ueberSeitenDaten(kanonisch("/"), kanonisch("/ueber"), mitglieder)} />
      <header className="mx-auto w-full max-w-[1280px] px-5 pb-12 pt-14 sm:px-8 sm:pb-16 sm:pt-20">
        <div className="max-w-[62ch]">
          {kopf.kicker && <p className="auftritt mb-4 text-[13px] font-semibold uppercase tracking-[0.06em] text-akzent">{kopf.kicker}</p>}
          <h1 className="auftritt text-[40px] font-extrabold leading-[0.98] tracking-[-0.035em] text-tinte sm:text-[64px]">{kopf.titel}</h1>
          {kopf.untertitel && (
            <p className="auftritt mt-5 max-w-[56ch] text-[18px] leading-[1.5] text-grau sm:text-[21px]" style={VERZUG(100)}>
              {kopf.untertitel}
            </p>
          )}
        </div>
      </header>

      {mitglieder.length > 0 && (
        <div id="wer-dahinter-steht" className="mx-auto w-full max-w-[1280px] scroll-mt-24 space-y-16 px-5 sm:space-y-24 sm:px-8">
          {mitglieder.map((m, i) => (
            <TeamPortraet key={m.name} m={m} gespiegelt={i % 2 === 1} zuerst={i === 0} />
          ))}
          <Geschichte />
        </div>
      )}

      <section id="nachpruefen" aria-labelledby="belege-titel" className="nacht mt-24 scroll-mt-24 sm:mt-32">
        <div className="mx-auto w-full max-w-[1280px] px-5 py-16 sm:px-8 sm:py-24">
          <header className="hebe mb-10 max-w-[64ch] sm:mb-14">
            <h2 id="belege-titel" className="text-[34px] font-extrabold leading-[1.0] tracking-[-0.035em] text-tinte sm:text-[48px]">
              {belegeDatei.kopf.titel}
            </h2>
            {belegeDatei.kopf.einleitung && <p className="mt-5 max-w-[52ch] text-[18px] leading-[1.5] text-grau sm:text-[20px]">{belegeDatei.kopf.einleitung}</p>}
          </header>
          <Belege belege={belege} />
        </div>
      </section>

      <div className="mx-auto w-full max-w-[1280px] px-5 sm:px-8">
        <div className="py-14 sm:py-20">
          <Einrichtung />
        </div>
        {teile
          .filter((t) => t.text.trim().length > 0)
          .map((t) => (
            <section key={t.titel} id={slug(t.titel)} className={zeile}>
              <h2 className={zeilenTitel}>{t.titel}</h2>
              <div className="mt-5 md:mt-0">
                <Markdown text={t.text} />
              </div>
            </section>
          ))}
        {mail && (
          <section id="kontakt" className={zeile}>
            <h2 className={zeilenTitel}>Kontakt</h2>
            <p className="mt-5 max-w-[62ch] text-[17px] leading-[1.55] text-grau md:mt-0">
              Schreib an{" "}
              <a href={`mailto:${mail}`} className="link text-akzent">
                {mail}
              </a>
              {kopf.kontakt ? ` — ${kopf.kontakt}` : "."} Wer ein Konto hat, sagt es dem Coach direkt; was dort nicht funktioniert, lesen wir.
            </p>
          </section>
        )}
        <section id="bildnachweise" className={zeile}>
          <h2 className={zeilenTitel}>Bildnachweise</h2>
          <p className="mt-5 max-w-[62ch] text-[17px] leading-[1.55] text-grau md:mt-0">
            Die Fotos von Fynn Zumstein und Erich Kohler stellen die beiden selbst zur Verfügung. Die Screenshots stammen aus einem Demo-Konto mit erfundenen Daten. Alle übrigen Fotos stammen von{" "}
            <a href="https://unsplash.com" rel="noreferrer" className="link text-tinte">
              Unsplash
            </a>{" "}
            und stehen unter der Unsplash-Lizenz. Die meisten sind in der Schweiz aufgenommen, einige Fotos der Sportarten im Ausland.
          </p>
        </section>
      </div>
    </>
  );
}
