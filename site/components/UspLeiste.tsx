import { abschnitte } from "@/lib/kopf";
import { inhalt } from "@/lib/inhalte";
import { uspPunkteAus } from "@/lib/usp";

/**
 * Was Sniixx ausmacht, in sechs Punkten direkt unter dem Hero — damit es in
 * den ersten Sekunden dasteht (Wunsch des Inhabers, 18.10.2026). Seit dem
 * 22.12.2026 keine Kacheln mehr: die Titel laufen gross hintereinander wie ein
 * Satz, getrennt durch rote Schraegstriche (globals.css, .saetze). Der Tag und
 * die Woche darunter erzaehlen dasselbe ausfuehrlich.
 *
 * Titel aus content/start/usp.md, gelesen ueber lib/usp.ts.
 */

/**
 * Wohin ein Punkt fuehrt (seit 01.12.2026): auf den Abschnitt, der ihn
 * ausfuehrt. Die Anker entstehen aus den Titeln in content/funktionen.md
 * (lib/slug.ts); tests/links.test.mjs prueft, dass es sie gibt. Die
 * persoenliche Einrichtung hat keine eigene Seite — ihr Weg ist die Zeile
 * unter dem Vergleich auf derselben Seite.
 */
export const USP_ZIELE: Record<string, string> = {
  "Alles per Chat": "/funktionen#der-coach",
  "Training auf der Uhr": "/geraete",
  "Analyse am Morgen": "/funktionen#morgennachricht",
  "Plan, der nachrechnet": "/funktionen#trainingsplan",
  "Bremst vor Überlastung": "/funktionen#ueberlastung",
  "Persönlich eingerichtet": "#einrichtung",
};

export default function UspLeiste() {
  return (
    <ul className="saetze">
      {uspPunkteAus(abschnitte(inhalt("start/usp.md").text).teile).map((p) => {
        const ziel = USP_ZIELE[p.titel];
        if (!ziel) throw new Error(`Punkt ohne Ziel: „${p.titel}“ — in USP_ZIELE (components/UspLeiste.tsx) eintragen.`);
        return (
          <li key={p.titel}>
            <a href={ziel}>{p.titel}</a>
          </li>
        );
      })}
    </ul>
  );
}
