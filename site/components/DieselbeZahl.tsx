import AppBlick from "./start/AppBlick";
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
 */
const KM = DEMO.wochenKm.replace(".", ",");

export default function DieselbeZahl() {
  return (
    <figure>
      <div className="staffel grid gap-8 lg:grid-cols-2 lg:gap-[5vw]">
        <div className="hebe">
          <p className="mb-3 text-[16px] font-semibold">Auf der Startseite</p>
          <AppBlick
            name="dashboard-zahlen"
            quer={[596, 60, 604, 262]}
            hoch={[896, 190, 304, 126]}
            voll
            alt={`Die Zahlenreihe der Startseite: Ruhepuls, HRV, Schlaf, Load Ratio, VO2max, Trainingsstatus, Schritte und die Woche mit ${KM} Kilometern`}
          />
        </div>
        <div className="hebe">
          <p className="mb-3 text-[16px] font-semibold">Im Chat</p>
          <AppBlick
            name="chat-zahl"
            quer={[24, 4, 1160, 312]}
            hoch={[30, 146, 456, 68]}
            voll
            alt={`Die Frage nach den Kilometern der letzten sieben Tage und die Antwort des Coachs: ${KM} Kilometer, drei Läufe und eine Rennrad-Ausfahrt`}
          />
        </div>
      </div>
      <figcaption className="mt-5 text-[14px] text-grau">Derselbe Tag, dasselbe Konto, dieselbe Zeile.</figcaption>
    </figure>
  );
}
