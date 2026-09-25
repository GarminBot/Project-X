import Bild from "./Bild";
import { DEMO } from "@/lib/demoZahlen";

/**
 * Dieselbe Zahl an zwei Orten, aus demselben Demo-Konto in derselben
 * Minute: die Zahlenreihe der Startseite und die Antwort des Coachs im Chat.
 * Beide lesen dieselbe Zeile — deshalb stimmt es, und deshalb zwei Bilder
 * statt einer Behauptung. Sie kommen nacheinander herein: erst die App,
 * dann der Chat — die Reihenfolge ist der Satz.
 *
 * Die Zahl in den Bildbeschreibungen kommt aus lib/demoZahlen.ts, das die
 * Saat beim Schiessen der Bilder schreibt. Von Hand gepflegt lief sie einmal
 * auseinander: im Bild stand 91.3 km, in der Beschreibung 83.2 — sichtbar nur
 * fuer Vorleser und Suchmaschinen, also fuer die, die das Bild nicht sehen.
 *
 * `thema` erzwingt eine Fassung der Screenshots (im .nacht-Abschnitt die
 * dunkle), `nebeneinander` legt beide in eine Zeile, wo Platz ist.
 */
const KM = DEMO.wochenKm.replace(".", ",");

export default function DieselbeZahl({ className = "", thema, nebeneinander = false }: { className?: string; thema?: "hell" | "dunkel"; nebeneinander?: boolean }) {
  return (
    <figure className={className}>
      <div className={nebeneinander ? "staffel grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-end lg:gap-8" : "staffel space-y-5"}>
        <div className="hebe">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-grau">Auf der Startseite</p>
          <Bild
            name="dashboard-zahlen"
            thema={thema}
            schwebt
            alt={`Die Zahlenreihe der Startseite: Ruhepuls, HRV, Schlaf, Load Ratio, VO2max, Trainingsstatus, Schritte und die Woche mit ${KM} Kilometern`}
          />
        </div>
        <div className="hebe">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-grau">Im Chat</p>
          <Bild
            name="chat-zahl"
            thema={thema}
            schwebt
            alt={`Die Frage nach den Kilometern der letzten sieben Tage und die Antwort des Coachs: ${KM} Kilometer, drei Läufe und eine Rennrad-Ausfahrt`}
          />
        </div>
      </div>
      <figcaption className="mt-4 text-[13px] text-grau">Derselbe Tag, dasselbe Konto, dieselbe Zeile.</figcaption>
    </figure>
  );
}
