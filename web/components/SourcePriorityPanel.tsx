import { moveSourcePriorityAction, resetSourcePriorityAction } from "@/lib/actions";
import { Abschnitt } from "@/components/analytics/klartext/Rahmen";
import SubmitButton from "./SubmitButton";
import AnbieterLogo from "./AnbieterLogo";

/**
 * Die Wunsch-Reihenfolge der Datenquellen — was gilt, wenn zwei Geräte
 * dasselbe liefern.
 *
 * Bewusst hoch/runter statt Ziehen-und-Ablegen: das funktioniert ohne
 * JavaScript, auf dem Handy zuverlässig und ohne eigene Client-Komponente.
 *
 * Klartext-Sprache: ein Abschnitt mit Haarlinie, eine Zeile je Quelle, die
 * Pfeile als kleine Pillen. Keine Karte in der Karte.
 */
export default function SourcePriorityPanel({
  reihenfolge,
  verbunden,
  mitDaten,
  angepasst,
  anbieter = {},
}: {
  /** Vollständige, aufgelöste Reihenfolge (lib/sourcePriority.ts). */
  reihenfolge: string[];
  /** Quellen mit einer aktiven Verbindung. */
  verbunden: Set<string>;
  /** Quellen, von denen bereits Daten in der Datenbank liegen. */
  mitDaten: Set<string>;
  /** true, sobald der Athlet die Reihenfolge selbst gesetzt hat. */
  angepasst: boolean;
  /** Quellenname → Kennung in connections.provider, fuer das Logo (components/AnbieterLogo.tsx). */
  anbieter?: Readonly<Record<string, string>>;
}) {
  // Quellen, die weder verbunden sind noch je Daten geliefert haben, werden
  // ausgeblendet — eine Liste aus sechs Namen, von denen fünf nie etwas tun,
  // sieht nach Einstellung aus, ist aber nur Rauschen. Sie tauchen von selbst
  // auf, sobald sie verbunden werden.
  const sichtbar = reihenfolge.filter((q) => verbunden.has(q) || mitDaten.has(q));
  if (sichtbar.length < 2) return null;

  const pfeil = "inline-flex h-7 min-w-7 items-center justify-center rounded-[8px] border border-rule bg-surface px-2 text-[12px] text-muted hover:border-ink hover:text-ink disabled:opacity-30";

  return (
    <Abschnitt
      id="quellen"
      titel="Welche Quelle gilt"
      meta={angepasst ? "von dir gesetzt" : "Standard"}
      satz="Liefern zwei Geräte dasselbe, gilt das obere. Fehlt dort ein Wert, ergänzt ihn das nächste."
    >
      <ol className="divide-y divide-hairline">
        {sichtbar.map((quelle, i) => (
          <li key={quelle} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
            <span className="flex min-w-0 items-baseline gap-2">
              <span className="tnum w-5 shrink-0 text-[11.5px] text-faint">{i + 1}.</span>
              {/* Die Kachel mittig, die Schrift bleibt auf einer Grundlinie. */}
              {anbieter[quelle] && (
                <span className="self-center">
                  <AnbieterLogo anbieter={anbieter[quelle]} name={quelle} klein />
                </span>
              )}
              <span className="text-[14px] font-medium text-ink">{quelle}</span>
              {!mitDaten.has(quelle) && <span className="text-[12px] text-faint">noch keine Daten</span>}
              {!verbunden.has(quelle) && mitDaten.has(quelle) && (
                <span className="text-[12px] text-faint">nicht mehr verbunden</span>
              )}
            </span>
            <span className="flex shrink-0 gap-1.5">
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
                <SubmitButton pendingText="…" disabled={i === 0} className={pfeil}>
                  ↑
                </SubmitButton>
              </form>
              <form action={moveSourcePriorityAction}>
                <input type="hidden" name="quelle" value={quelle} />
                <input type="hidden" name="nachbar" value={sichtbar[i + 1] ?? ""} />
                <input type="hidden" name="richtung" value="runter" />
                <SubmitButton pendingText="…" disabled={i === sichtbar.length - 1} className={pfeil}>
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
            className="text-[12.5px] text-muted underline decoration-hairline underline-offset-[3px] hover:text-ink"
          >
            Auf Standard zurücksetzen
          </SubmitButton>
        </form>
      )}
    </Abschnitt>
  );
}
