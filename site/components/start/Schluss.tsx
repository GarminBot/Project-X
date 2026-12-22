import Link from "next/link";
import Knopf from "@/components/Knopf";
import Schnitt from "@/components/start/Schnitt";
import { registrierenUrl } from "@/lib/app";
import { inhalt } from "@/lib/inhalte";
import { chf, ZAHLEN } from "@/lib/zahlen";

/**
 * Der Schluss der Startseite: noch einmal der Schnitt aus dem Hero, diesmal
 * der Laeufer. Links der letzte Satz, rechts auf Weiss der Preis und noch
 * einmal der EINE rote Knopf. Unter dem Preis steht, was er alles enthaelt
 * (die Liste in content/start/schluss.md): ohne sie steht die Zahl nackt da.
 * Jede Zahl kommt aus dem Code der App
 * (lib/zahlen.ts); beide Abos im Vergleich stehen auf /preise.
 */
export default function Schluss({ knopf }: { knopf: string }) {
  const { kopf: schluss, text } = inhalt("start/schluss.md");
  const drin = text
    .split("\n")
    .filter((z) => z.startsWith("- "))
    .map((z) => z.slice(2).trim());
  if (!schluss.drin || drin.length === 0) throw new Error("content/start/schluss.md: drin oder die Liste darunter fehlt.");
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
        <div className="schluss-drin">
          <h3>{schluss.drin}</h3>
          <ul>
            {drin.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
        </div>
        <Knopf href={registrierenUrl()}>{schluss.knopf || knopf}</Knopf>
        {schluss.hinweis && <p className="schluss-hinweis">{schluss.hinweis}</p>}
        <Link href="/preise" className="link inline-block py-2 text-[15px] font-semibold">
          {preise.link || "Alles zu Preisen und Abo"}
        </Link>
      </div>
    </section>
  );
}
