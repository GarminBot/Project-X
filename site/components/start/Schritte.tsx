import Knopf from "@/components/Knopf";
import { registrierenUrl } from "@/lib/app";
import { inhalt } from "@/lib/inhalte";
import { abschnitte } from "@/lib/kopf";

/**
 * Vier Schritte als Treppe aus dem Schwarz ins Weiss: jede Stufe ist heller
 * und rueckt im Winkel der Seite nach (globals.css, .stufe). Die Reihenfolge
 * traegt die Liste, eine Nummer steht nicht da. Unten im Weiss der Knopf: am
 * Handy lagen zwischen dem Hero und dem Preis dreizehn Bildschirme ohne einen.
 */
export default function Schritte({ knopf }: { knopf: string }) {
  const { kopf, text } = inhalt("start/schritte.md");
  return (
    <section id="so-funktioniert-es" className="stufen">
      <h2 className="breit hebe titel-riese">{kopf.titel}</h2>
      <ol>
        {abschnitte(text).teile.map((s) => (
          <li key={s.titel} className="stufe">
            <div className="breit">
              <h3>{s.titel}</h3>
              <p>{s.text}</p>
            </div>
          </li>
        ))}
      </ol>
      <div className="hell stufen-knopf">
        <div className="breit">
          <Knopf href={registrierenUrl()}>{knopf}</Knopf>
        </div>
      </div>
    </section>
  );
}
