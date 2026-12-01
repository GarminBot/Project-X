import Abschnitt from "./Abschnitt";
import Knopf from "./Knopf";
import Team from "./Team";
import { inhalt } from "@/lib/inhalte";
import { abschnitte } from "@/lib/kopf";
import { teamAus } from "@/lib/team";
import { teamFotoDa } from "@/lib/teamFoto";

/**
 * Der Abschnitt „Wer dahinter steht“ der Startseite: die Menschen aus
 * content/team.md, darunter der Weg nach /ueber. Liest seine Datei selbst,
 * damit die Startseite dafür nur eine Zeile braucht. Kompakt (01.12.2026):
 * je Person ein Satz, die Langfassung steht auf /ueber.
 */
export default function TeamAbschnitt() {
  const { kopf, text } = inhalt("team.md");
  const mitglieder = teamAus(abschnitte(text).teile, teamFotoDa);
  if (mitglieder.length === 0) return null;
  return (
    <Abschnitt id="wer-dahinter-steht" titel={kopf.titel} einleitung={kopf.untertitel}>
      <div className="space-y-6">
        <Team mitglieder={mitglieder} kompakt />
        <div className="hebe">
          <Knopf href="/ueber" art="leise">
            {kopf.link || "Mehr über uns"}
          </Knopf>
        </div>
      </div>
    </Abschnitt>
  );
}
