import Kette from "./Kette";

/**
 * Eine Regel auf ihrem Weg: festgelegt, im Code gerechnet, im Plan sichtbar.
 * Das Beispiel ist echt (gerechnet in web/lib/overload.ts und
 * web/lib/gating.ts) — aber ohne Nummer, ohne Schwellenwert und ohne
 * Wortlaut: die Trainingsgrundlagen sind seit dem 13.10.2026 intern
 * (web/lib/internesWissen.ts).
 */
export default function Regelkette({ className = "" }: { className?: string }) {
  return (
    <figure className={className}>
      <Kette
        spalten="md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto_minmax(0,1fr)]"
        kaesten={[
          { kicker: "Die Regel", titel: "Zwei schlechte HRV-Tage", zeilen: ["HRV an zwei Tagen in Folge deutlich unter deiner eigenen Norm:", "die harte Einheit wird zur lockeren oder zum Ruhetag."] },
          { kicker: "Im Code", titel: "Jeden Morgen gerechnet", zeilen: ["Deine Norm aus den letzten 60 Tagen, ohne die geprüften Tage selbst.", "Ein zweites Zeichen muss dazu: Schlaf, Stress oder dein Empfinden — HRV und Ruhepuls allein reichen nicht."], betont: true },
          { kicker: "Im Plan", titel: "Donnerstag: Grundlage statt Intervalle", zeilen: ["Der Coach bekommt das Urteil fertig und schreibt dir, warum.", "Er darf die Regel anwenden, nicht erfinden."] },
        ]}
      />
      <figcaption className="mt-3 text-[13px] text-grau">Eine Regel, so wie sie durch die App läuft.</figcaption>
    </figure>
  );
}
