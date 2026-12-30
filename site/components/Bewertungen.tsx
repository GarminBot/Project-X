import { monatText, type Bewertungen as Stand } from "@/lib/bewertungen";

/**
 * Der Schnitt mit seiner Verteilung und die freigegebenen Stimmen
 * (site/lib/bewertungen.ts). Sterne in Tinte, nicht in Rot: Rot
 * heisst auf dieser Seite nie „gut“ (CLAUDE.md, Design Signalrot).
 */
/** Ein gezeichneter Stern — kein Zeichen: die Website fuehrt keine Emojis (tests/design.test.mjs). */
function Stern({ voll, groesse }: { voll: boolean; groesse: number }) {
  return (
    <svg viewBox="0 0 20 20" width={groesse} height={groesse} className={voll ? "text-tinte" : "text-linie"} fill="currentColor" aria-hidden="true">
      <path d="M10 1.6l2.47 5.3 5.8.68-4.3 3.96 1.15 5.73L10 14.37 4.88 17.27l1.15-5.73L1.73 7.58l5.8-.68z" />
    </svg>
  );
}

export function Sterne({ wert, groesse = 18 }: { wert: number; groesse?: number }) {
  const voll = Math.max(0, Math.min(5, Math.round(wert)));
  return (
    <span aria-hidden="true" className="inline-flex gap-0.5 align-[-2px]">
      {[0, 1, 2, 3, 4].map((i) => (
        <Stern key={i} voll={i < voll} groesse={groesse} />
      ))}
    </span>
  );
}

/**
 * Alle Stimmen auf /bewertungen, gross und in zwei Spalten; darueber klein der
 * Schnitt und wie sich die Noten verteilen, als Zahlen statt als Balken. Die
 * Startseite zeigt components/start/Stimmen.tsx.
 */
export default function Bewertungen({ stand }: { stand: Stand }) {
  const schnitt = stand.schnitt ?? 0;
  return (
    <>
      <div className="hebe noten">
        <p>
          <strong aria-hidden="true">{schnitt.toFixed(1)}</strong> <Sterne wert={schnitt} />{" "}
          <span className="sr-only">{`${schnitt.toFixed(1)} von 5 Sternen, `}</span>aus {stand.anzahl} {stand.anzahl === 1 ? "Bewertung" : "Bewertungen"}
        </p>
        <ul className="flex flex-wrap gap-x-5" aria-label="Verteilung der Noten">
          {(["5", "4", "3", "2", "1"] as const).map((n) => (
            <li key={n}>
              {n} {n === "1" ? "Stern" : "Sterne"}: <strong>{stand.verteilung[n]}</strong>
            </li>
          ))}
        </ul>
      </div>
      {stand.stimmen.length > 0 && (
        <ul className="stimmen-alle">
          {stand.stimmen.map((s, i) => (
            <li key={i} className="hebe">
              <h3>{s.name ?? "Anonym"}</h3>
              <p className="stimmen-wer">
                <Sterne wert={s.wert} groesse={15} />
                <span className="sr-only">{`${s.wert} von 5 Sternen, `}</span>
                <span>{[s.sportart, monatText(s.monat)].filter(Boolean).join(" · ")}</span>
              </p>
              {s.text && <blockquote>«{s.text}»</blockquote>}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
