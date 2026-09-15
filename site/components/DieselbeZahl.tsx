import Bild from "./Bild";
import { DEMO } from "@/lib/demoZahlen";

/**
 * Dieselbe Zahl an zwei Orten, aus demselben Demo-Konto in derselben
 * Minute: die Zahlenreihe der Startseite und die Antwort des Coachs im Chat.
 * Beide lesen dieselbe Zeile — deshalb stimmt es, und deshalb zwei Bilder
 * statt einer Behauptung.
 *
 * Die Zahl in den Bildbeschreibungen kommt aus lib/demoZahlen.ts, das die
 * Saat beim Schiessen der Bilder schreibt. Von Hand gepflegt lief sie einmal
 * auseinander: im Bild stand 91.3 km, in der Beschreibung 83.2 — sichtbar nur
 * fuer Vorleser und Suchmaschinen, also fuer die, die das Bild nicht sehen.
 */
const KM = DEMO.wochenKm.replace(".", ",");

export default function DieselbeZahl({ className = "" }: { className?: string }) {
  return (
    <figure className={`space-y-4 ${className}`}>
      <div>
        <p className="mb-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-grau">Auf der Startseite</p>
        <Bild
          name="dashboard-zahlen"
          alt={`Die Zahlenreihe der Startseite: Ruhepuls, HRV, Schlaf, Load Ratio, VO2max, Trainingsstatus, Schritte und die Woche mit ${KM} Kilometern`}
        />
      </div>
      <div>
        <p className="mb-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-grau">Im Chat</p>
        <Bild
          name="chat-zahl"
          alt={`Die Frage nach den Kilometern der letzten sieben Tage und die Antwort des Coachs: ${KM} Kilometer, drei Läufe und eine Rennrad-Ausfahrt`}
        />
      </div>
      <figcaption className="text-[13px] text-grau">Derselbe Tag, dasselbe Konto, dieselbe Zeile.</figcaption>
    </figure>
  );
}
