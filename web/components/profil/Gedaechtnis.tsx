/**
 * Was der Coach ueber ihn weiss, auf /profil (R-131).
 *
 * Oben steht, wonach er sich heute richtet, mit Herkunft und, wo es gespeichert ist, wer es
 * gesagt hat und wovon es handelt. So sieht der Athlet, wenn dort «von dir gesagt» steht und er es
 * nie gesagt hat. Ersetztes und Abgelaufenes ist zugeklappt darunter: der Coach bekommt es nicht
 * mehr, aber hat er etwas zu Unrecht ersetzt, muss der Athlet es noch finden koennen.
 *
 * Ohne Zustand und ohne Effekte, ein Server-Baustein.
 */
import { deleteMemoryEntryAction } from "@/lib/actions";
import { istProtokoll, ohneEtikett, standVon, type GedaechtnisUrheber } from "@/lib/engines/gedaechtnisStruktur";
import type { MemoryEntry } from "@/lib/repo";

function herkunft(source: string): string {
  if (source === "manual") return "selbst notiert";
  if (source === "onboarding") return "aus der Einrichtung";
  if (source === "coach-memo") return "vom Coach gemerkt";
  if (source === "aus-chat") return "aus dem Chat gemerkt";
  if (source === "chat") return "aus dem Gespräch";
  if (source === "arzt") return "ärztliche Vorgabe";
  if (source === "testwerte-vorschlag") return "offene Rückfrage";
  return source.replace(/^(?:pdf|plan|phaseplan):/, "");
}

const VON: Record<GedaechtnisUrheber, string> = {
  athlet: "von dir gesagt",
  trainer: "Vorgabe deines Trainers",
  coach: "Vorschlag des Coachs",
  arzt: "ärztliche Vorgabe",
};

/** Warum er nicht mehr zaehlt, in Worten fuer den Athleten. Die uebrigen Gruende sind Prompttext. */
function warum(e: MemoryEntry, grund: string | null): string {
  if (/^(?:am \d|galt nur bis )/.test(grund ?? "")) return grund!;
  return istProtokoll(e) ? "Protokoll einer Umstellung" : "nicht mehr aktuell";
}

/** Was heute gilt, und was frueher galt: beides in der Reihenfolge, in der es kommt. */
export function teileGedaechtnis(eintraege: readonly MemoryEntry[], jetzt = Date.now()) {
  const alle = eintraege.map((e) => ({ e, stand: standVon(e, jetzt) }));
  return {
    gilt: alle.filter((x) => !x.stand.abgelaufen).map((x) => ({ e: x.e, zusatz: null as string | null })),
    frueher: alle.filter((x) => x.stand.abgelaufen).map((x) => ({ e: x.e, zusatz: warum(x.e, x.stand.grund) as string | null })),
  };
}

function Zeilen({ zeilen }: { zeilen: { e: MemoryEntry; zusatz: string | null }[] }) {
  return (
    <ul>
      {zeilen.map(({ e, zusatz }) => (
        <li key={e.id} className="flex items-start justify-between gap-4 border-b border-hairline py-2.5">
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-[0.06em] text-faint">
              {[herkunft(e.source), new Date(e.createdAt).toLocaleDateString("de-CH"), e.urheber && VON[e.urheber], e.thema, zusatz].filter(Boolean).join(" · ")}
            </p>
            <p className="mt-0.5 whitespace-pre-wrap text-[13px] leading-snug text-muted">{ohneEtikett(e.content)}</p>
          </div>
          <form action={deleteMemoryEntryAction.bind(null, e.id)}>
            <button type="submit" className="shrink-0 text-[12.5px] text-faint hover:text-rose-600 dark:hover:text-rose-400">
              Löschen
            </button>
          </form>
        </li>
      ))}
    </ul>
  );
}

export default function Gedaechtnis({ eintraege }: { eintraege: readonly MemoryEntry[] }) {
  const { gilt, frueher } = teileGedaechtnis(eintraege);
  return (
    <div className="mb-5">
      {gilt.length > 0 ? <Zeilen zeilen={gilt} /> : <p className="text-[13.5px] text-faint">Noch nichts hinterlegt.</p>}
      {frueher.length > 0 ? (
        <details className="group mt-3">
          <summary className="cursor-pointer list-none text-[12.5px] text-muted [&::-webkit-details-marker]:hidden hover:text-ink">
            <span className="mr-1.5 inline-block w-3 text-faint transition-transform duration-150 group-open:rotate-90">›</span>
            {frueher.length} {frueher.length === 1 ? "frühere Notiz" : "frühere Notizen"}
          </summary>
          <p className="mt-2 max-w-[80ch] text-[12.5px] leading-snug text-muted">
            Danach richtet sich der Coach nicht mehr: ersetzt, abgelaufen oder ein Protokoll davon, was er damals umgestellt hat. Gilt davon etwas weiter,
            schreib es ihm im Chat.
          </p>
          <Zeilen zeilen={frueher} />
        </details>
      ) : null}
    </div>
  );
}
