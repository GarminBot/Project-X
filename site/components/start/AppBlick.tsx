import Bild from "@/components/Bild";
import { BILDER, type BildName } from "@/lib/bilder";

/**
 * Ein Ausschnitt aus einer echten App-Ansicht (public/bilder, Demo-Konto): so
 * gross, dass man ihn lesen kann. Die ganze Ansicht ist 1200 px breit, auf
 * eine halbe Seite oder ein Handy verkleinert waere ihr Text 5 px hoch.
 *
 * `quer` ist der Ausschnitt ab 1024 px, `hoch` der engere darunter, je
 * [links, oben, Breite, Hoehe] in Pixeln der Datei. `voll` fuellt die Spalte. Wer die Ansichten neu
 * schiesst, sieht hier nach: ein verschobenes Raster verschiebt den Ausschnitt.
 */
export type Ausschnitt = readonly [number, number, number, number];

function masse(name: BildName, [x, y, b, h]: Ausschnitt, p: string): Record<string, string> {
  const m = BILDER[name];
  if (x < 0 || y < 0 || x + b > m.breite || y + h > m.hoehe) throw new Error(`AppBlick: der Ausschnitt ${[x, y, b, h].join(", ")} liegt nicht in ${name} (${m.breite}×${m.hoehe}).`);
  const prozent = (z: number) => `${(z * 100).toFixed(3)}%`;
  return { [`--${p}-b`]: prozent(m.breite / b), [`--${p}-x`]: prozent(-x / b), [`--${p}-y`]: prozent(-y / h), [`--${p}-r`]: (b / h).toFixed(4) };
}

export default function AppBlick({ name, alt, quer, hoch = quer, voll = false, className = "" }: { name: BildName; alt: string; quer: Ausschnitt; hoch?: Ausschnitt; voll?: boolean; className?: string }) {
  return (
    <div className={["blick", voll ? "blick-voll" : "", className].filter(Boolean).join(" ")} style={{ ...masse(name, quer, "quer"), ...masse(name, hoch, "hoch") }}>
      <div>
        <Bild name={name} alt={alt} rahmen="keiner" />
      </div>
    </div>
  );
}
