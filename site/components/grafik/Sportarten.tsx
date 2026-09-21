import Foto from "../Foto";
import type { FotoName } from "@/lib/fotos";
import { ZAHLEN } from "@/lib/zahlen";

/**
 * Die Sportarten als Fotowand: jede Sportart aus web/lib/framework.ts
 * (gelesen in lib/zahlen.ts — dieselbe Liste wie der Platzhalter
 * {{sportarten}}) bekommt eine Kachel mit Foto und Namen. Die erste ist
 * gross: neun gleiche Kacheln waeren ein Raster, eine grosse und acht kleine
 * sind ein Bild. Auf dem Handy liegt die grosse quer ueber beide Spalten,
 * damit keine Luecke bleibt (9 = 1×2 + 8×1 in zwei Spalten; am Laptop
 * 12 = 1×4 + 8×1 in drei Spalten).
 *
 * Die Zuordnung ist ausgeschrieben, nicht aus dem Namen gebaut: so steht
 * jeder Fotoname woertlich im Quelltext, und tests/fotos.test.mjs kann
 * pruefen, dass jedes Foto gebraucht wird. Eine Sportart ohne Foto bricht
 * den Bau — statt einer leeren Kachel.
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
  "Skifahren (Langlauf)": "sport-langlauf",
};

const STUFEN = ["Einsteiger", "Amateur", "Elite"];

export default function Sportarten({ className = "" }: { className?: string }) {
  return (
    <figure className={className}>
      <ul className="staffel grid grid-cols-2 gap-2 sm:gap-3 lg:grid-flow-dense lg:grid-cols-3">
        {ZAHLEN.sportarten.map((sport, i) => {
          const name = FOTO[sport];
          if (!name) throw new Error(`Sportart ohne Foto: ${sport}`);
          const gross = i === 0;
          return (
            <li key={sport} className={["hebe kachel relative overflow-hidden rounded-[10px]", gross ? "col-span-2 aspect-[8/5] lg:row-span-2 lg:aspect-auto" : "aspect-[4/5]"].join(" ")}>
              <Foto name={name} schleier="unten" sizes={gross ? "(min-width: 1024px) 44vw, 100vw" : "(min-width: 1024px) 22vw, 50vw"} className="absolute inset-0" />
              <p className="nacht-text absolute bottom-0 left-0 z-[2] p-4 text-[15px] font-bold leading-tight text-tinte sm:p-5 sm:text-[17px]">{sport}</p>
            </li>
          );
        })}
      </ul>
      <figcaption className="mt-4 max-w-[62ch] text-[13px] leading-[1.5] text-grau">
        {STUFEN.join(", ")}: für jede Sportart gebaut, nicht nur beschriftet. Auch kombiniert — eine Hauptsportart trägt die Schlüsseleinheiten, weitere ersetzen lockere Umfänge.
      </figcaption>
    </figure>
  );
}
