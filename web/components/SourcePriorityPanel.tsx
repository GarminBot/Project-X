import { moveSourcePriorityAction, resetSourcePriorityAction } from "@/lib/actions";
import SubmitButton from "./SubmitButton";

/**
 * Die Wunsch-Reihenfolge der Datenquellen — was gilt, wenn zwei Geräte
 * dasselbe liefern.
 *
 * Bewusst hoch/runter statt Ziehen-und-Ablegen: das funktioniert ohne
 * JavaScript, auf dem Handy zuverlässig und ohne eigene Client-Komponente.
 */
export default function SourcePriorityPanel({
  reihenfolge,
  verbunden,
  mitDaten,
  angepasst,
}: {
  /** Vollständige, aufgelöste Reihenfolge (lib/sourcePriority.ts). */
  reihenfolge: string[];
  /** Quellen mit einer aktiven Verbindung. */
  verbunden: Set<string>;
  /** Quellen, von denen bereits Daten in der Datenbank liegen. */
  mitDaten: Set<string>;
  /** true, sobald der Athlet die Reihenfolge selbst gesetzt hat. */
  angepasst: boolean;
}) {
  // Quellen, die weder verbunden sind noch je Daten geliefert haben, werden
  // ausgeblendet — eine Liste aus sechs Namen, von denen fünf nie etwas tun,
  // sieht nach Einstellung aus, ist aber nur Rauschen. Sie tauchen von selbst
  // auf, sobald sie verbunden werden.
  const sichtbar = reihenfolge.filter((q) => verbunden.has(q) || mitDaten.has(q));
  if (sichtbar.length < 2) return null;

  return (
    <section className="rounded-2xl border border-surface-border bg-surface p-4">
      <h2 className="text-sm font-semibold">Welche Quelle gilt</h2>
      <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
        Liefern mehrere Geräte dasselbe, gewinnt das oberste. Fehlt dort ein einzelner Wert — etwa
        HRV, weil deine Uhr sie nicht misst — wird er vom nächsten Gerät in der Liste ergänzt, statt
        leer zu bleiben. Ganz nach oben gehört, was direkt am Handgelenk misst; Portale wie Strava
        reichen meist nur weiter, was ohnehin von der Uhr kommt.
      </p>

      <ol className="mt-3 space-y-2">
        {sichtbar.map((quelle, i) => (
          <li
            key={quelle}
            className="flex items-center justify-between gap-3 rounded-xl border border-surface-border px-3 py-2"
          >
            <span className="flex min-w-0 items-center gap-2 text-sm">
              <span className="w-5 shrink-0 text-xs tabular-nums text-zinc-400">{i + 1}.</span>
              <span className="truncate font-medium">{quelle}</span>
              {!mitDaten.has(quelle) && (
                <span className="shrink-0 text-[11px] text-zinc-500">noch keine Daten</span>
              )}
              {!verbunden.has(quelle) && mitDaten.has(quelle) && (
                <span className="shrink-0 text-[11px] text-zinc-500">nicht mehr verbunden</span>
              )}
            </span>
            <span className="flex shrink-0 gap-1">
              {/* Der SICHTBARE Nachbar geht mit, nicht nur die Richtung: die
                  Liste blendet Quellen ohne Verbindung und ohne Daten aus, also
                  können zwischen zwei sichtbaren Zeilen unsichtbare stehen. Ein
                  Schritt "einen Platz weiter" in der vollen Reihenfolge landete
                  dann auf einer unsichtbaren Quelle, und der Klick sah wirkungslos
                  aus (bei Garmin + Strava: vier Klicks ohne sichtbare Änderung).
                  Die eigentliche Verschiebung macht moveSourcePriorityAction. */}
              <form action={moveSourcePriorityAction}>
                <input type="hidden" name="quelle" value={quelle} />
                <input type="hidden" name="nachbar" value={sichtbar[i - 1] ?? ""} />
                <input type="hidden" name="richtung" value="hoch" />
                <SubmitButton
                  pendingText="…"
                  disabled={i === 0}
                  className="rounded-lg border border-surface-border px-2 py-1 text-xs hover:border-brand hover:text-brand disabled:opacity-30"
                >
                  ↑
                </SubmitButton>
              </form>
              <form action={moveSourcePriorityAction}>
                <input type="hidden" name="quelle" value={quelle} />
                <input type="hidden" name="nachbar" value={sichtbar[i + 1] ?? ""} />
                <input type="hidden" name="richtung" value="runter" />
                <SubmitButton
                  pendingText="…"
                  disabled={i === sichtbar.length - 1}
                  className="rounded-lg border border-surface-border px-2 py-1 text-xs hover:border-brand hover:text-brand disabled:opacity-30"
                >
                  ↓
                </SubmitButton>
              </form>
            </span>
          </li>
        ))}
      </ol>

      {angepasst && (
        <form action={resetSourcePriorityAction} className="mt-3">
          <SubmitButton
            pendingText="Wird zurückgesetzt…"
            className="text-xs text-zinc-500 underline hover:text-brand"
          >
            Auf Standard zurücksetzen
          </SubmitButton>
        </form>
      )}
    </section>
  );
}
