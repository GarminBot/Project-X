// Der Erinnerungsbalken der Probezeit (27.11.2026, lib/probezeit.ts
// ERINNERUNG_AB_TAG): ab Tag 5 ueber jeder Seite der App, wie viele Tage noch,
// bis wann, und der Knopf zum Abo.
//
// Ob er steht, entscheidet allein erinnerungsBalken (Schalter, laufende
// Probezeit, Tag 5) — das Layout reicht nur dessen Ergebnis durch. Die Worte
// kommen aus erinnerungsTexte, damit Dashboard, Tests und Balken dieselben
// sehen.
//
// KLEIN BLEIBEN: eine Zeile auf dem Rechner, zwei auf dem Handy. Der Zaehler
// ist ein Chip (Toenung, Tinte), in den letzten Tagen Signalrot mit Weiss —
// Rot heisst hier "es eilt", nie "gut". Die Hauptaktion ist der eine rote
// Knopf; auf /abo selbst steht der Balken nicht (NichtAuf).
//
// Seine Hoehe (53 px) zieht der Chat von seiner ab: data-probezeit-balken
// setzt --balken-hoehe (app/globals.css). Wer den Balken hoeher macht,
// aendert die Zahl dort mit.

import Link from "next/link";
import { erinnerungsTexte, type ErinnerungsBalken } from "@/lib/probezeit";
import NichtAuf from "./NichtAuf";

export default function ProbezeitBalken({ balken }: { balken: ErinnerungsBalken }) {
  const t = erinnerungsTexte(balken);
  return (
    <NichtAuf pfade={["/abo"]}>
      <aside aria-label="Probezeit" data-probezeit-balken="" className="border-b border-surface-border bg-surface">
        <div className="flex items-center gap-3 px-4 py-2 sm:px-6 lg:px-8">
          <span aria-hidden="true" className={balken.dringend ? "chip tnum shrink-0 bg-brand-fill text-brand-foreground" : "chip tnum shrink-0"}>
            {t.zaehler}
          </span>
          <p className="min-w-0 flex-1 text-[13px] leading-snug text-muted">
            <span className="sr-only">{t.vorgelesen}</span>
            <span aria-hidden="true">
              <span className="md:hidden">{t.kurz}</span>
              <span className="hidden md:inline">{t.lang}</span>
              <span className="hidden lg:inline"> · {t.zusatz}</span>
            </span>
          </p>
          <Link href="/abo" className="knopf-klein shrink-0">
            Abo abschliessen
          </Link>
        </div>
      </aside>
    </NichtAuf>
  );
}
