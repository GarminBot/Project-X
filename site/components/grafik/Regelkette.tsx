import Kette from "./Kette";
import { ZAHLEN } from "@/lib/zahlen";

/**
 * Eine Regel auf ihrem Weg: im Dokument nummeriert, im Code gerechnet, im
 * Plan sichtbar. R-14 ist echt (web/docs/TRAININGSWISSENSCHAFT.md, Register
 * Abschnitt 0; gerechnet in web/lib/overload.ts und web/lib/gating.ts) —
 * kein erfundenes Beispiel.
 */
export default function Regelkette({ className = "" }: { className?: string }) {
  return (
    <figure className={className}>
      <Kette
        spalten="md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto_minmax(0,1fr)]"
        kaesten={[
          { kicker: "Im Dokument", titel: "R-14", zeilen: ["HRV an zwei Tagen in Folge unter der eigenen Norm, minus 1,5 Standardabweichungen:", "die harte Einheit wird zur lockeren oder zum Ruhetag."] },
          { kicker: "Im Code", titel: "Jeden Morgen gerechnet", zeilen: ["Deine Norm aus den letzten 60 Tagen, ohne die geprüften Tage selbst.", "Ein zweites Zeichen muss dazu: Schlaf, Stress oder dein Empfinden — HRV und Ruhepuls allein reichen nicht."], betont: true },
          { kicker: "Im Plan", titel: "Donnerstag: Grundlage statt Intervalle", zeilen: ["Der Coach bekommt das Urteil fertig und schreibt dir, warum.", "Er darf die Regel anwenden, nicht erfinden."] },
        ]}
      />
      <figcaption className="mt-3 text-[13px] text-grau">Eine von {ZAHLEN.regeln} Regeln, so wie sie durch die App läuft.</figcaption>
    </figure>
  );
}
