// Sieben Wochentage zum Ankreuzen — ISO-Werte 1 (Mo) bis 7 (So), NIE die
// JavaScript-Zaehlung. Reines Formular-Element, kein Zustand: die Server
// Action liest `wd` als Liste (formData.getAll).

import { WOCHENTAGE } from "@/lib/tagesbloecke";

export default function WochentagWahl({ vorgewaehlt = [], name = "wd" }: { vorgewaehlt?: number[]; name?: string }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {WOCHENTAGE.map((kuerzel, i) => {
        const wert = i + 1;
        return (
          <label key={wert} className="cursor-pointer">
            <input type="checkbox" name={name} value={wert} defaultChecked={vorgewaehlt.includes(wert)} className="peer sr-only" />
            <span className="inline-flex h-8 min-w-[2.6rem] items-center justify-center rounded-full border border-hairline px-3 text-[13px] text-muted transition-colors peer-checked:border-brand-fill peer-checked:bg-brand-fill peer-checked:text-[color:var(--brand-foreground)] peer-focus-visible:ring-2 peer-focus-visible:ring-brand/40 hover:text-ink">
              {kuerzel}
            </span>
          </label>
        );
      })}
    </div>
  );
}
