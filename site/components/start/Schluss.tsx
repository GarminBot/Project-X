import Link from "next/link";
import Knopf from "@/components/Knopf";
import Schnitt from "@/components/start/Schnitt";
import { registrierenUrl } from "@/lib/app";
import { inhalt } from "@/lib/inhalte";
import { chf, ZAHLEN } from "@/lib/zahlen";

/**
 * Der Schluss der Startseite: noch einmal der Schnitt aus dem Hero, diesmal
 * der Laeufer. Links der letzte Satz, rechts auf Weiss der Preis und noch
 * einmal der EINE rote Knopf. Jede Zahl kommt aus dem Code der App
 * (lib/zahlen.ts); beide Abos im Vergleich stehen auf /preise.
 */
export default function Schluss({ knopf }: { knopf: string }) {
  const schluss = inhalt("start/schluss.md").kopf;
  const preise = inhalt("preise.md").kopf;
  return (
    <section id="preise" aria-labelledby="schluss-titel" className="schluss">
      <Schnitt dunkel="laeufer-nacht" hell="laeufer-labor" schleier="links" />
      <div className="schluss-satz">
        <h2 id="schluss-titel">{schluss.titel}</h2>
        {schluss.untertitel && <p>{schluss.untertitel}</p>}
      </div>
      <div className="schluss-preis hell">
        <p className="schluss-zahl">
          <small>CHF </small>
          {chf(ZAHLEN.preis_monat)}
          <small> / Monat</small>
        </p>
        <p data-angebot="true" className="schluss-angebot">
          {preise.untertitel}
        </p>
        <Knopf href={registrierenUrl()}>{schluss.knopf || knopf}</Knopf>
        {schluss.hinweis && <p className="schluss-hinweis">{schluss.hinweis}</p>}
        <Link href="/preise" className="link inline-block py-2 text-[15px] font-semibold">
          {preise.link || "Alles zu Preisen und Abo"}
        </Link>
      </div>
    </section>
  );
}
