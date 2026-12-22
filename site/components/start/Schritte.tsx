import { inhalt } from "@/lib/inhalte";
import { abschnitte } from "@/lib/kopf";

/**
 * Vier Schritte als Treppe aus dem Schwarz ins Weiss: jede Stufe ist heller
 * und rueckt im Winkel der Seite nach (globals.css, .stufe). Die Reihenfolge
 * traegt die Liste, eine Nummer steht nicht da.
 */
export default function Schritte() {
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
    </section>
  );
}
