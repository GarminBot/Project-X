import Knopf from "@/components/Knopf";
import Schnitt from "@/components/start/Schnitt";
import { registrierenUrl } from "@/lib/app";
import { NACHT } from "@/lib/demoTag";
import { inhalt } from "@/lib/inhalte";
import { ZAHLEN } from "@/lib/zahlen";

/**
 * Der Hero: eine Laeuferin, zwei Welten, ein Schnitt (components/start/Schnitt.tsx).
 * Der Claim liegt quer darueber und kehrt sich am Schnitt um (globals.css,
 * .held, mix-blend-mode) — er bleibt EIN h1, auch wenn seine zwei Haelften in
 * zwei Ecken stehen.
 *
 * Bewegung ohne Skript: der Schnitt schiebt sich beim Laden herein, gibt der
 * Haelfte Platz, ueber der die Maus steht, und beim Rollen uebernimmt Weiss.
 *
 * Die Motive sind erzeugt (components/KiBild.tsx), der Mensch ist erfunden.
 * Fynn und Erich stehen nicht auf der Startseite (Auftrag vom 22.12.2026).
 */

/** „Run like a rebel." in drei Zeilen: das erste Wort, die Mitte, das letzte. */
function zeilen(claim: string): [string, string, string] {
  const w = claim.split(" ");
  if (w.length < 3) throw new Error(`content/start/hero.md: „${claim}“ braucht mindestens drei Wörter, der Hero setzt drei Zeilen.`);
  return [w[0], w.slice(1, -1).join(" "), w[w.length - 1]];
}

/** Wo die drei Messlinien auf dem hellen Bild anfangen und enden, in Prozent der Buehne. */
const LINIEN = ["54.7,22 57.6,8 70,8", "51.4,25 53,21 70,21", "54.3,55 60.4,34 70,34"];

export default function Held() {
  const { kopf } = inhalt("start/hero.md");
  if (!kopf.claim || !kopf.claim_zweit) throw new Error("content/start/hero.md: claim oder claim_zweit fehlt.");
  if (NACHT.length !== LINIEN.length) throw new Error("components/start/Held.tsx: je Messwert eine Linie.");
  const knopf = kopf.knopf || `${ZAHLEN.probezeit_tage} Tage kostenlos testen`;
  return (
    <section aria-label="Sniixx" className="held">
      <Schnitt dunkel="laeuferin-nacht" dunkelHoch="laeuferin-nacht-hoch" hell="laeuferin-labor" hellHoch="laeuferin-labor-hoch" schleier="links" sofort>
        <div className="messung">
          <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
            {LINIEN.map((p) => (
              <polyline key={p} points={p} />
            ))}
          </svg>
          <dl aria-label="Messwerte einer Nacht aus dem Demo-Konto">
            {NACHT.map((w, i) => (
              <div key={w.was} style={{ top: `${LINIEN[i].split(",").pop()}%` }}>
                <dt>{w.was}</dt>
                <dd>{w.zahl}</dd>
              </div>
            ))}
          </dl>
        </div>
      </Schnitt>
      <span aria-hidden="true" className="held-zone" />
      <span aria-hidden="true" className="held-zone held-zone-rechts" />

      <h1 lang="en" className="held-claim">
        {[kopf.claim, kopf.claim_zweit].map((c, i) => (
          <span key={c} className={i === 0 ? "held-rebell" : "held-forscher"}>
            {zeilen(c).map((z) => (
              <span key={z}>{z} </span>
            ))}
          </span>
        ))}
      </h1>
      <div className="held-unten">
        <p>{kopf.claim_text}</p>
        <Knopf href={registrierenUrl()}>{knopf}</Knopf>
      </div>
    </section>
  );
}
