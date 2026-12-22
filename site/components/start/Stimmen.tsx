import Link from "next/link";
import { Sterne } from "@/components/Bewertungen";
import { monatText, type Bewertungen as Stand } from "@/lib/bewertungen";

/**
 * Die Bewertungen auf der Startseite: der Schnitt so gross wie die halbe
 * Seite, daneben die neusten Stimmen als Reihe zum Schieben, im Wortlaut
 * (site/lib/bewertungen.ts). Alle Stimmen und die Verteilung der Noten stehen
 * auf /bewertungen. Sterne in Tinte: Rot heisst auf dieser Seite nie „gut“.
 */
export default function Stimmen({ stand, hoechstens }: { stand: Stand; hoechstens: number }) {
  const schnitt = (stand.schnitt ?? 0).toFixed(1);
  const stimmen = stand.stimmen.slice(0, hoechstens);
  return (
    <div className="stimmen">
      <div className="hebe stimmen-schnitt">
        <p className="stimmen-zahl">{schnitt}</p>
        <div>
          <Sterne wert={stand.schnitt ?? 0} groesse={26} />
          <p>
            <span className="sr-only">{`${schnitt} von 5 Sternen, `}</span>aus {stand.anzahl} {stand.anzahl === 1 ? "Bewertung" : "Bewertungen"}
          </p>
          <Link href="/bewertungen" className="weg">Alle Bewertungen lesen</Link>
        </div>
      </div>
      {stimmen.length > 0 && (
        <ul className="stimmen-reihe" tabIndex={0} aria-label="Die neusten Bewertungen, seitlich verschiebbar">
          {stimmen.map((s, i) => (
            <li key={i}>
              <p>
                <Sterne wert={s.wert} groesse={16} />
                <span className="sr-only">{`${s.wert} von 5 Sternen`}</span>
              </p>
              {s.text && <blockquote>«{s.text}»</blockquote>}
              <p className="stimmen-wer">{[s.name ?? "Ohne Namen", s.sportart, monatText(s.monat)].filter(Boolean).join(" · ")}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
