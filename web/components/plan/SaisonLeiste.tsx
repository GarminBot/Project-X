/**
 * Die Saison als eine Leiste ueber dem Plan (/plan), die sie aufklappt.
 *
 * Vorschlag B vom 25.11.2026: der Plan begann unter dem Rand, weil der
 * Seitenkopf und die ganze Saison davor standen. Zugeklappt sagt die Leiste
 * das Wichtigste in zwei Zeilen und zeigt die kommenden Termine auf einer
 * kleinen Achse: auf dem Handy ohne Namen darunter, ab md mit Namen darunter
 * (Entwurf iPad), ab xl daneben in derselben Zeile (Entwurf Laptop) — erst
 * dort hat sie neben dem Titel die Breite fuer Namen. Aufgeklappt
 * steht darunter, was vorher der Abschnitt "Die Saison" zeigte — die Achse
 * faellt dann weg, der Strahl darunter ist dieselbe in gross.
 *
 * <details> statt eines Zustands in React: geht ohne JavaScript, und die Seite
 * bleibt eine Server-Komponente. Die Gruppe heisst "leiste": darin steht der
 * Aufklapper "Ausblick" mit eigenem group-open, den sie sonst mitdrehte.
 */
import type { ReactNode } from "react";
import { namensAusrichtung, type LeistenMarke, type SaisonLeiste as LeistenDaten } from "@/lib/planKlartext";

const prozent = (x: number) => `${Math.round(Math.min(1, Math.max(0, x)) * 1000) / 10}%`;

export default function SaisonLeiste({ leiste, children }: { leiste: LeistenDaten; children: ReactNode }) {
  return (
    <details className="group/leiste rounded-[16px] border border-hairline bg-surface text-ink">
      <summary className="block cursor-pointer list-none rounded-[16px] px-3.5 pb-3 pt-2.5 transition-colors group-open/leiste:rounded-b-none hover:bg-surface-2 md:px-4 md:py-3 [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-2.5 md:gap-4">
          <Marke marke={leiste.marke} />
          <span className="min-w-0 flex-1 md:max-w-[24rem] md:flex-none">
            <span className="block text-[13.5px] font-semibold leading-snug md:text-[14.5px]">{leiste.titel}</span>
            {leiste.unter.length > 0 ? (
              <span className="mt-px block text-[12px] leading-snug text-muted md:text-[12.5px]">
                {leiste.unter.map((teil, i) => (
                  <span key={teil}>
                    {i > 0 ? " · " : null}
                    <span className="whitespace-nowrap">{teil}</span>
                  </span>
                ))}
              </span>
            ) : null}
          </span>
          <Achse leiste={leiste} mitNamen className="hidden min-w-0 flex-1 xl:block xl:group-open/leiste:hidden" />
          <span className="ml-auto flex shrink-0 items-center gap-1 text-[12.5px] text-muted">
            <span className="hidden md:inline">Saison</span>
            <svg aria-hidden="true" viewBox="0 0 16 16" className="h-4 w-4 text-faint transition-transform duration-150 group-open/leiste:rotate-180" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 6l4 4 4-4" />
            </svg>
          </span>
        </span>
        <Achse leiste={leiste} className="mt-2.5 block md:hidden group-open/leiste:hidden" />
        <Achse leiste={leiste} mitNamen className="mt-3 hidden md:block xl:hidden md:group-open/leiste:hidden" />
      </summary>
      <div className="border-t border-hairline px-3.5 pb-4 pt-4 md:px-4">{children}</div>
    </details>
  );
}

/** Dieselbe Achse wie der Strahl, verkleinert: bis heute ausgefuellt, dann die kommenden Termine. */
function Achse({ leiste, mitNamen = false, className }: { leiste: LeistenDaten; mitNamen?: boolean; className: string }) {
  // Ein Name am Rand laeuft nicht ueber die Achse hinaus (namensAusrichtung, wie in der Rechnung).
  const namePos = (x: number) => ({ links: "translate-x-0", rechts: "-translate-x-full", mitte: "-translate-x-1/2" })[namensAusrichtung(x)];
  return (
    <span aria-hidden="true" className={`relative ${mitNamen ? "h-[34px]" : "h-2.5"} ${className}`}>
      <span className={`absolute inset-x-0 ${mitNamen ? "top-[9px]" : "top-1"} block h-0.5 rounded-full bg-hairline`} />
      <span className={`absolute left-0 ${mitNamen ? "top-[9px]" : "top-1"} block h-0.5 rounded-full bg-ink`} style={{ width: prozent(leiste.heuteX) }} />
      <span className={`absolute ${mitNamen ? "top-[6px]" : "top-[1px]"} block h-2 w-2 -translate-x-1/2 rounded-full bg-ink`} style={{ left: prozent(leiste.heuteX) }} />
      {mitNamen && leiste.heuteName ? (
        <span className={`absolute top-[19px] block whitespace-nowrap text-[11px] text-muted ${namePos(leiste.heuteX)}`} style={{ left: prozent(leiste.heuteX) }}>
          heute
        </span>
      ) : null}
      {leiste.punkte.map((p) => (
        <span key={p.id}>
          <span
            className={`absolute block -translate-x-1/2 ${mitNamen ? "mt-[5px]" : ""} ${punktKlasse(p.marke, p.ziel)}`}
            style={{ left: prozent(p.x) }}
          />
          {mitNamen && p.zeigeName ? (
            <span
              className={`absolute top-[19px] block whitespace-nowrap text-[11px] ${p.ziel || p.marke === "A" ? "font-semibold text-ink" : "text-muted"} ${namePos(p.x)}`}
              style={{ left: prozent(p.x) }}
            >
              {p.kurz}
            </span>
          ) : null}
        </span>
      ))}
    </span>
  );
}

/** Dieselben Zeichen wie im Strahl: A gefuellt, B als Ring, C klein, Lager als Quadrat. */
function punktKlasse(marke: LeistenMarke, ziel: boolean): string {
  if (marke === "lager") return ziel ? "top-0 h-2.5 w-2.5 rounded-[2px] bg-sky-500" : "top-[1px] h-2 w-2 rounded-[2px] bg-sky-500";
  if (marke === "A") return ziel ? "top-0 h-2.5 w-2.5 rounded-full bg-brand" : "top-[1px] h-2 w-2 rounded-full bg-brand";
  if (marke === "B") return ziel ? "top-0 h-2.5 w-2.5 rounded-full bg-surface ring-2 ring-inset ring-brand" : "top-[1px] h-2 w-2 rounded-full bg-surface ring-[1.5px] ring-inset ring-brand";
  return ziel ? "top-[1px] h-2 w-2 rounded-full bg-ink" : "top-[3px] h-1 w-1 rounded-full bg-tick";
}

function Marke({ marke }: { marke: LeistenMarke }) {
  const rund = "grid h-6 w-6 shrink-0 place-items-center rounded-full text-[12px] font-bold md:h-[26px] md:w-[26px]";
  if (marke === "lager")
    return (
      <span aria-hidden="true" className={`${rund} bg-sky-500/15`}>
        <span className="h-2.5 w-2.5 rounded-[2px] bg-sky-500" />
      </span>
    );
  if (marke === "A")
    return (
      <span aria-hidden="true" className={`${rund} bg-brand-fill text-brand-foreground`}>
        A
      </span>
    );
  if (marke === "B")
    return (
      <span aria-hidden="true" className={`${rund} text-brand ring-2 ring-inset ring-brand`}>
        B
      </span>
    );
  return (
    <span aria-hidden="true" className={`${rund} bg-surface-2 text-muted`}>
      C
    </span>
  );
}
