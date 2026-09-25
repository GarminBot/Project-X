// Sieben Tage in einer Zeile — welche jemand anbietet, und wann.
//
// Reine Anzeige (kein Formular): "Du: Mo · Mi · Fr · Sa · So, ganztägig"
// und "Robin: Mi, 17:15–19:00" untereinander machen auf einen Blick klar,
// wo sich die Angaben treffen — die Frage, an der die Seite bisher
// gescheitert ist ("er hat den Mittwoch freigegeben, ich auch, und trotzdem…").

import { WOCHENTAGE } from "@/lib/tagesbloecke";
import type { Fenster } from "@/lib/partnerMatch";

export default function WochenLeiste({
  fenster,
  ton = "brand",
}: {
  fenster: Fenster[];
  /** "brand" (eigene Angaben) oder "ink" (die des Freundes). */
  ton?: "brand" | "ink";
}) {
  const zeiten = new Map<number, string>();
  for (const f of fenster) {
    const text = f.startTime && f.endTime ? `${f.startTime}–${f.endTime}` : "ganztägig";
    for (const wd of f.weekdays) zeiten.set(wd, zeiten.has(wd) && zeiten.get(wd) !== text ? `${zeiten.get(wd)}, ${text}` : text);
  }
  const aktivKlasse = ton === "brand" ? "border-brand-fill bg-brand-fill text-[color:var(--brand-foreground)]" : "border-ink bg-ink text-[color:var(--background)]";
  return (
    <div className="flex flex-wrap gap-1.5">
      {WOCHENTAGE.map((kuerzel, i) => {
        const wd = i + 1;
        const zeit = zeiten.get(wd);
        return (
          <span
            key={wd}
            title={zeit ? `${kuerzel}: ${zeit}` : `${kuerzel}: nicht angeboten`}
            className={`inline-flex h-8 min-w-[2.6rem] flex-col items-center justify-center rounded-full border px-2 text-[12.5px] leading-none ${
              zeit ? aktivKlasse : "border-hairline text-faint"
            }`}
          >
            {kuerzel}
          </span>
        );
      })}
    </div>
  );
}
