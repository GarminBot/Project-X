/**
 * Seine Messreihen auf /profil: Zahlen, die er dem Coach nennt und kein Geraet misst (R-131).
 *
 * Bis zum 25.12.2026 standen sie als Notizen in der Liste darueber. Zugeklappt, weil eine einzige
 * Koerperanalyse fuenfzehn Zeilen hat. Koerperwerte sind ausgeblendet, solange es sein Gewicht auf
 * /analytics auch ist (lib/koerperkomposition.ts, RF-12).
 *
 * Ohne Zustand und ohne Effekte, ein Server-Baustein.
 */
import { deleteMessreiheAction } from "@/lib/actions";
import { KOERPERKOMPOSITION_HINWEIS } from "@/lib/koerperkomposition";
import { istKoerperwert, messreihen, reihenZeile, type Messwert } from "@/lib/messreihen";

/** So viele Werte zeigt eine Zeile: der erste und die letzten. */
const WERTE_JE_ZEILE = 6;

export default function Messreihen({ werte, heute, koerperAus }: { werte: readonly Messwert[]; heute: string; koerperAus: boolean }) {
  if (werte.length === 0) return null;
  const reihen = messreihen(koerperAus ? werte.filter((w) => !istKoerperwert(w.groesse)) : werte);
  const ausgeblendet = koerperAus && werte.some((w) => istKoerperwert(w.groesse));
  return (
    <details className="group mb-5">
      <summary className="cursor-pointer list-none text-[12.5px] text-muted [&::-webkit-details-marker]:hidden hover:text-ink">
        <span className="mr-1.5 inline-block w-3 text-faint transition-transform duration-150 group-open:rotate-90">›</span>
        {reihen.length === 0 ? "Messreihen" : `${reihen.length} ${reihen.length === 1 ? "Messreihe" : "Messreihen"}`}
      </summary>
      <p className="mt-2 max-w-[80ch] text-[12.5px] leading-snug text-muted">
        Werte, die du dem Coach genannt hast und die kein Gerät liefert. Einen einzelnen Wert korrigierst du im Chat.
      </p>
      {ausgeblendet ? <p className="mt-2 max-w-[80ch] text-[12.5px] leading-snug text-muted">{KOERPERKOMPOSITION_HINWEIS}</p> : null}
      <ul>
        {reihen.map((r) => (
          <li key={r.groesse} className="flex items-start justify-between gap-4 border-b border-hairline py-2.5">
            <p className="min-w-0 text-[13px] leading-snug text-muted">{reihenZeile(r, heute, WERTE_JE_ZEILE)}</p>
            <form action={deleteMessreiheAction.bind(null, r.groesse)}>
              <button type="submit" className="shrink-0 text-[12.5px] text-faint hover:text-rose-600 dark:hover:text-rose-400">
                Löschen
              </button>
            </form>
          </li>
        ))}
      </ul>
    </details>
  );
}
