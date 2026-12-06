import { moveSourcePriorityAction, resetSourcePriorityAction } from "@/lib/actions";
import SubmitButton from "./SubmitButton";

/**
 * Die Pfeile in einer Zeile der Liste «Verbunden» auf /verbindungen: sie
 * sortieren die Quellen. Liefern zwei Geräte dasselbe, gilt das obere.
 *
 * Bis zum 06.12.2026 stand die Reihenfolge als eigener Abschnitt «Welche
 * Quelle gilt» unter der Liste, mit denselben Geräten noch einmal (Fynn:
 * „fasse zusammen: verbunden und welche quelle zuerst“). Welche Zeile wohin
 * gehört, rechnet `verbundenListe` (lib/verbindungenKlartext.ts).
 *
 * Bewusst hoch/runter statt Ziehen-und-Ablegen: das geht ohne JavaScript, auf
 * dem Handy zuverlässig und ohne eigene Client-Komponente.
 */
const pfeil =
  "inline-flex h-7 min-w-7 items-center justify-center rounded-[8px] border border-rule bg-surface px-2 text-[12px] text-muted hover:border-ink hover:text-ink disabled:opacity-30";

export function QuellenPfeile({ quelle, name, oben, unten }: { quelle: string; name: string; oben: string | null; unten: string | null }) {
  // Der SICHTBARE Nachbar geht mit, nicht nur die Richtung: die Liste blendet
  // Quellen ohne Verbindung und ohne Daten aus, also können zwischen zwei
  // sichtbaren Zeilen unsichtbare stehen. Ein Schritt "einen Platz weiter" in
  // der vollen Reihenfolge landete dann auf einer unsichtbaren Quelle, und der
  // Klick sah wirkungslos aus (bei Garmin + Strava: vier Klicks ohne sichtbare
  // Änderung). Die eigentliche Verschiebung macht moveSourcePriorityAction.
  return (
    <span className="flex shrink-0 gap-1.5">
      <form action={moveSourcePriorityAction}>
        <input type="hidden" name="quelle" value={quelle} />
        <input type="hidden" name="nachbar" value={oben ?? ""} />
        <input type="hidden" name="richtung" value="hoch" />
        <SubmitButton pendingText="…" disabled={!oben} className={pfeil} label={`${name} nach oben`}>
          ↑
        </SubmitButton>
      </form>
      <form action={moveSourcePriorityAction}>
        <input type="hidden" name="quelle" value={quelle} />
        <input type="hidden" name="nachbar" value={unten ?? ""} />
        <input type="hidden" name="richtung" value="runter" />
        <SubmitButton pendingText="…" disabled={!unten} className={pfeil} label={`${name} nach unten`}>
          ↓
        </SubmitButton>
      </form>
    </span>
  );
}

/** Zurück auf die Werkseinstellung (Geräte zuerst, Portale zuletzt) — nur, wenn der Athlet umsortiert hat. */
export function StandardReihenfolge() {
  return (
    <form action={resetSourcePriorityAction} className="mt-3">
      <SubmitButton
        pendingText="Wird zurückgesetzt…"
        className="text-[12.5px] text-muted underline decoration-hairline underline-offset-[3px] hover:text-ink"
      >
        Auf Standard zurücksetzen
      </SubmitButton>
    </form>
  );
}
