import Link from "next/link";
import Foto from "../Foto";
import type { FotoName } from "@/lib/fotos";
import { sportAdresse, sportSeiteFuer } from "@/lib/sportarten";
import { ZAHLEN } from "@/lib/zahlen";

/**
 * Die Sportarten als Fotowand: jede Sportart aus web/lib/sportProfil.ts
 * (gelesen in lib/zahlen.ts — dieselbe Liste wie der Platzhalter
 * {{sportarten}}) bekommt eine Kachel mit Foto und Namen. Seit dem
 * 01.12.2026 neun gleich kleine Kacheln: drei je Zeile am Handy, alle neun in
 * einer Zeile ab 1280 px, darunter drei je Zeile — bei 1024 px war «Mountainbike» in
 * neun Spalten breiter als seine Kachel (vorher eine grosse und acht kleine, ueber zwei
 * Bildschirmhoehen).
 *
 * Seit dem 12.11.2026 fuehrt jede Kachel auf die Seite ihrer Sportart
 * (/trainingsplan/<adresse>, lib/sportarten.ts). Der Name auf der Kachel ist
 * der Linktext.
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

export default function Sportarten({ className = "" }: { className?: string }) {
  return (
    <ul className={`staffel grid grid-cols-3 gap-2 xl:grid-cols-9 ${className}`}>
      {ZAHLEN.sportarten.map((sport) => (
        <li key={sport} className="hebe kachel relative aspect-square overflow-hidden rounded-[10px] md:aspect-[16/10] xl:aspect-[3/4]">
          <Link href={sportAdresse(sportSeiteFuer(sport))} className="group absolute inset-0 block">
            <Foto name={sportFoto(sport)} schleier="unten" bisBreite={800} sizes="(min-width: 1280px) 140px, 33vw" className="absolute inset-0" />
            <span className="nacht-text absolute bottom-0 left-0 z-[2] block p-2.5 hyphens-auto text-[13px] font-bold leading-tight text-tinte group-hover:underline sm:p-3 sm:text-[14px]">{sport}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
