import Link from "next/link";
import Foto from "../Foto";
import type { FotoName } from "@/lib/fotos";
import { sportAdresse, sportSeiteFuer } from "@/lib/sportarten";
import { ZAHLEN } from "@/lib/zahlen";

/**
 * Die Sportarten als „Dosen“ (Vorlage vom 22.12.2026): jede Sportart aus
 * web/lib/framework.ts (gelesen in lib/zahlen.ts — dieselbe Liste wie der
 * Platzhalter {{sportarten}}) bekommt ein hohes, oben rundes Foto mit Namen
 * darüber. Neun in einer Reihe ab 1200 px, darunter läuft die Reihe seitlich
 * (globals.css, .dosen).
 *
 * Jede Dose fuehrt auf die Seite ihrer Sportart (/trainingsplan/<adresse>,
 * lib/sportarten.ts). Der Name ist der Linktext, seine Flaeche die ganze Dose.
 *
 * Die Zuordnung ist ausgeschrieben, nicht aus dem Namen gebaut: so steht
 * jeder Fotoname woertlich im Quelltext, und tests/fotos.test.mjs kann
 * pruefen, dass jedes Foto gebraucht wird. Eine Sportart ohne Foto bricht
 * den Bau — statt einer leeren Kachel. Dieselbe Zuordnung benutzen die
 * Uebersicht und die Seiten je Sportart (`sportFoto`).
 */
const FOTO: Record<string, FotoName> = {
  Laufsport: "sport-laufsport",
  Radsport: "sport-radsport",
  Mountainbike: "sport-mountainbike",
  Triathlon: "sport-triathlon",
  Hyrox: "sport-hyrox",
  "Fitness / Allgemein": "sport-fitness",
  Fussball: "sport-fussball",
  Motocross: "sport-motocross",
  Langlauf: "sport-langlauf",
};

/** Das Foto einer Sportart der App. Ohne Zuordnung bricht der Bau. */
export function sportFoto(sportart: string): FotoName {
  const name = FOTO[sportart];
  if (!name) throw new Error(`Sportart ohne Foto: ${sportart}`);
  return name;
}

/**
 * Das rote Wort unter dem Namen, aus content/start/sportarten.md
 * (zusatz_<adresse>). Steht ausserhalb des Links: der Linktext bleibt der Name
 * der Sportart, wie ihn die App nennt.
 */
function zusatz(kopf: Record<string, string>, adresse: string): string {
  const wort = kopf[`zusatz_${adresse.replace(/-/g, "_")}`];
  if (!wort) throw new Error(`content/start/sportarten.md: zusatz_${adresse} fehlt`);
  return wort;
}

export default function Sportarten({ kopf, className = "" }: { kopf: Record<string, string>; className?: string }) {
  return (
    <ul className={`staffel dosen ${className}`}>
      {ZAHLEN.sportarten.map((sport) => {
        const seite = sportSeiteFuer(sport);
        return (
          <li key={sport} className="hebe dose">
            <Link href={sportAdresse(seite)}>{sport}</Link>
            <small>{zusatz(kopf, seite.slug)}</small>
            <Foto name={sportFoto(sport)} bisBreite={800} sizes="(min-width: 1200px) 160px, 122px" />
          </li>
        );
      })}
    </ul>
  );
}
