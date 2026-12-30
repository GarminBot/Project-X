import Link from "next/link";
import Foto from "../Foto";
import type { FotoName } from "@/lib/fotos";
import { sportAdresse, sportSeiteFuer } from "@/lib/sportarten";
import { ZAHLEN } from "@/lib/zahlen";

/**
 * Die Sportarten als Lamellen (seit dem 22.12.2026): jede Sportart aus
 * web/lib/sportProfil.ts (gelesen in lib/zahlen.ts — dieselbe Liste wie der
 * Platzhalter {{sportarten}}) ist eine Zeile ueber die ganze Breite, links der
 * Name gross, rechts ein Streifen ihres Fotos im Winkel der Seite. Unter der
 * Maus und im Fokus wird die Zeile weiss und geht auf (globals.css,
 * .lamellen); die Liste bleibt dabei gleich hoch.
 *
 * Jede Zeile fuehrt auf die Seite ihrer Sportart (/trainingsplan/<adresse>,
 * lib/sportarten.ts). Der Name ist der Linktext, seine Flaeche die ganze Zeile.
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

/**
 * Der Streifen ist flach und zeigt nur ein Band des Fotos. Wo der Bildfokus aus
 * lib/fotos.ts darin leeres Wasser oder ein schwarzes Shirt trifft, steht hier
 * ein eigener.
 */
const STREIFEN: Record<string, string> = { Triathlon: "50% 78%", Hyrox: "60% 92%" };

/** Das Foto einer Sportart der App. Ohne Zuordnung bricht der Bau. */
export function sportFoto(sportart: string): FotoName {
  const name = FOTO[sportart];
  if (!name) throw new Error(`Sportart ohne Foto: ${sportart}`);
  return name;
}

/**
 * Das rote Wort neben dem Namen, aus content/start/sportarten.md
 * (zusatz_<adresse>). Steht ausserhalb des Links: der Linktext bleibt der Name
 * der Sportart, wie ihn die App nennt.
 */
function zusatz(kopf: Record<string, string>, adresse: string): string {
  const wort = kopf[`zusatz_${adresse.replace(/-/g, "_")}`];
  if (!wort) throw new Error(`content/start/sportarten.md: zusatz_${adresse} fehlt`);
  return wort;
}

export default function Sportarten({ kopf }: { kopf: Record<string, string> }) {
  return (
    <ul className="lamellen">
      {ZAHLEN.sportarten.map((sport) => {
        const seite = sportSeiteFuer(sport);
        return (
          <li key={sport} style={STREIFEN[sport] ? ({ "--streifen": STREIFEN[sport] } as React.CSSProperties) : undefined}>
            <Link href={sportAdresse(seite)}>{sport}</Link>
            <small>{zusatz(kopf, seite.slug)}</small>
            <div className="lamelle">
              <Foto name={sportFoto(sport)} bisBreite={800} sizes="(min-width: 768px) 56vw, 50vw" />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
