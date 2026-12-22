import KiBild from "@/components/KiBild";
import type { KiBildName } from "@/lib/kiBilder";

/**
 * Das Zeichen der Startseite: derselbe Mensch zweimal, in derselben Haltung,
 * einmal nachts im Regen und einmal im Labor, im Winkel der Seite
 * durchgeschnitten (globals.css, .schnitt). Links ist der Rebell, rechts die
 * Wissenschaft. Steht im Hero (Held.tsx) und am Ende neben dem Preis
 * (Schluss.tsx).
 *
 * Beide Bilder haben dieselben Masse und liegen auf derselben Buehne, sonst
 * passten sie am Schnitt nicht aufeinander. Den Bildtext traegt das dunkle
 * Bild; das helle beschreibt nur, was dort anders ist.
 */
export default function Schnitt({
  dunkel,
  hell,
  dunkelHoch,
  hellHoch,
  sofort = false,
  schleier,
  children,
}: {
  dunkel: KiBildName;
  hell: KiBildName;
  dunkelHoch?: KiBildName;
  hellHoch?: KiBildName;
  sofort?: boolean;
  /** Verlauf unter dem Text, der sich am Schnitt umkehrt: auf dem dunklen Bild ins Schwarz (nasser Asphalt, Scheinwerfer), am Handy auf dem hellen ins Weiss (Bein und Schuh). */
  schleier?: "links";
  /** Liegt auf der hellen Haelfte und wird mit ihr beschnitten (die Messwerte im Hero). */
  children?: React.ReactNode;
}) {
  const sizes = "(min-aspect-ratio: 16/9) 100vw, (min-width: 768px) 178vh, 100vw";
  return (
    <div className={`schnitt ${dunkelHoch ? "schnitt-hoch" : ""}`}>
      <div className="schnitt-buehne">
        {sofort ? (
          <KiBild name={dunkel} hoch={dunkelHoch} schleier={schleier} sofort sizes={sizes} className="absolute inset-0" />
        ) : (
          <KiBild name={dunkel} hoch={dunkelHoch} schleier={schleier} sizes={sizes} className="absolute inset-0" />
        )}
      </div>
      <div className="schnitt-hell">
        <div className="schnitt-buehne">
          <KiBild name={hell} hoch={hellHoch} schleier={schleier} sizes={sizes} className="absolute inset-0" />
          {children}
        </div>
      </div>
    </div>
  );
}
