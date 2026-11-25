/**
 * Die Saison als eine Leiste ueber dem Plan — nur auf dem Handy (/plan).
 *
 * Vorschlag B vom 25.11.2026: auf dem Handy begann der Plan erst unter dem
 * Rand, weil Seitenkopf und Saison davor standen. Die Leiste sagt das
 * Wichtigste der Saison in zwei Zeilen und springt zum ganzen Abschnitt, der
 * dort unter dem Plan steht. Ab md bleibt die Seite, wie sie war.
 *
 * Ein Link statt eines Knopfs: er fuehrt an eine Stelle der Seite (#saison)
 * und braucht dafuer kein JavaScript.
 */
import type { LeistenMarke, SaisonLeiste as LeistenDaten } from "@/lib/planKlartext";

export default function SaisonLeiste({ leiste }: { leiste: LeistenDaten }) {
  const prozent = (x: number) => `${Math.round(Math.min(1, Math.max(0, x)) * 1000) / 10}%`;
  return (
    <a
      href="#saison"
      aria-label={`${[leiste.titel, ...leiste.unter].join(". ")}. Zur Saison`}
      className="block rounded-[16px] border border-hairline bg-surface px-3.5 pb-3 pt-2.5 text-ink transition-colors hover:bg-surface-2"
    >
      <span className="flex items-center gap-2.5">
        <Marke marke={leiste.marke} />
        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-semibold leading-snug">{leiste.titel}</span>
          {leiste.unter.length > 0 ? (
            <span className="mt-px block text-[12px] leading-snug text-muted">
              {leiste.unter.map((teil, i) => (
                <span key={teil}>
                  {i > 0 ? " · " : null}
                  <span className="whitespace-nowrap">{teil}</span>
                </span>
              ))}
            </span>
          ) : null}
        </span>
        {/* Nach unten: die Saison steht auf dem Handy unter dem Plan. */}
        <svg aria-hidden="true" viewBox="0 0 16 16" className="h-4 w-4 shrink-0 text-faint" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 6l4 4 4-4" />
        </svg>
      </span>
      {/* Dieselbe Achse wie der Strahl, nur ohne Namen: bis heute ausgefuellt,
          dann die kommenden Termine als Punkte. */}
      <span aria-hidden="true" className="relative mt-2.5 block h-2.5">
        <span className="absolute inset-x-0 top-1 block h-0.5 rounded-full bg-hairline" />
        <span className="absolute left-0 top-1 block h-0.5 rounded-full bg-ink" style={{ width: prozent(leiste.heuteX) }} />
        <span className="absolute top-[1px] block h-2 w-2 -translate-x-1/2 rounded-full bg-ink" style={{ left: prozent(leiste.heuteX) }} />
        {leiste.punkte.map((p) => (
          <span key={p.id} className={`absolute block -translate-x-1/2 ${punktKlasse(p.marke, p.ziel)}`} style={{ left: prozent(p.x) }} />
        ))}
      </span>
    </a>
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
  const rund = "grid h-6 w-6 shrink-0 place-items-center rounded-full text-[12px] font-bold";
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
