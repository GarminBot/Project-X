import Link from "next/link";
import { Sterne } from "@/components/Bewertungen";
import { monatText, type Bewertungen as Stand } from "@/lib/bewertungen";

/**
 * Die Bewertungen auf der Startseite: die neusten Stimmen gross als Reihe zum
 * Schieben, im Wortlaut (site/lib/bewertungen.ts), darunter in EINER Zeile der
 * Schnitt mit der Anzahl. Bis zum 22.12.2026 stand die 4.8 so gross wie die
 * halbe Seite — bei einer Handvoll Antworten wirkt das duenn statt stark.
 *
 * Der Name steht so gross, wie sonst ein Gesicht waere: Fotos der Leute gibt es
 * nicht, und ein fremdes daneben gaebe sich als sie aus. Erfunden wird hier
 * nichts, auch kein Zitat: gezeigt wird nur, was in content/bewertungen.json
 * steht.
 *
 * Stimmen mit Namen stehen vorne, weil man sieht, wer spricht. Ausgelassen
 * wird keine: auch eine kritische bleibt in der Reihe, sonst waere die Auswahl
 * eine Behauptung. Alle Stimmen und die Verteilung der Noten stehen auf
 * /bewertungen. Sterne in Tinte: Rot heisst auf dieser Seite nie „gut“.
 */
export default function Stimmen({ stand, hoechstens }: { stand: Stand; hoechstens: number }) {
  const schnitt = (stand.schnitt ?? 0).toFixed(1);
  const stimmen = stand.stimmen.slice(0, hoechstens).sort((a, b) => Number(!a.name) - Number(!b.name));
  return (
    <div className="stimmen">
      {stimmen.length > 0 && (
        <ul className="stimmen-reihe" tabIndex={0} aria-label="Die neusten Bewertungen, seitlich verschiebbar">
          {stimmen.map((s, i) => (
            <li key={i} className={(s.text?.length ?? 0) > 150 ? "lang" : undefined}>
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
      <div className="hebe stimmen-schnitt">
        <p>
          <strong aria-hidden="true">{schnitt}</strong> <Sterne wert={stand.schnitt ?? 0} groesse={18} />{" "}
          <span className="sr-only">{`${schnitt} von 5 Sternen, `}</span>aus {stand.anzahl} {stand.anzahl === 1 ? "Bewertung" : "Bewertungen"}
        </p>
        <Link href="/bewertungen" className="weg">Alle Bewertungen lesen</Link>
      </div>
    </div>
  );
}
