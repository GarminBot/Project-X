import Link from "next/link";
import { monatText, type Bewertungen as Stand } from "@/lib/bewertungen";

/**
 * Der Schnitt mit seiner Verteilung und die freigegebenen Stimmen
 * (site/lib/bewertungen.ts). Sterne und Balken in Tinte, nicht in Rot: Rot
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
 * Auf der Startseite die neusten `hoechstens` Stimmen und der Link auf
 * /bewertungen (`alleLink`), dort alle (Wunsch des Inhabers, 19.10.2026).
 */
export default function Bewertungen({
  stand,
  hoechstens,
  alleLink = false,
  kompakt = false,
}: {
  stand: Stand;
  hoechstens?: number;
  alleLink?: boolean;
  /** Startseite (seit 01.12.2026): Schnitt, Anzahl und Link in einer Zeile, darunter kleine Karten. Die Verteilung steht auf /bewertungen. */
  kompakt?: boolean;
}) {
  const schnitt = stand.schnitt ?? 0;
  const groesste = Math.max(1, ...Object.values(stand.verteilung));
  const stimmen = hoechstens ? stand.stimmen.slice(0, hoechstens) : stand.stimmen;
  if (kompakt) {
    return (
      <div className="space-y-5">
        <div className="hebe flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="text-[40px] font-extrabold leading-none tracking-[-0.04em] text-tinte">{schnitt.toFixed(1)}</p>
          <div className="text-[14px] text-grau">
            <Sterne wert={schnitt} groesse={18} />
            <p className="mt-1">
              <span className="sr-only">{`${schnitt.toFixed(1)} von 5 Sternen, `}</span>aus {stand.anzahl} {stand.anzahl === 1 ? "Bewertung" : "Bewertungen"}
            </p>
          </div>
          {alleLink ? (
            <Link href="/bewertungen" className="link -my-3 py-3 text-[15px] font-bold text-tinte sm:ml-auto">
              Alle Bewertungen lesen
            </Link>
          ) : null}
        </div>
        {stimmen.length > 0 ? (
          <ul className="staffel grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {stimmen.map((s, i) => (
              <li key={i} className="hebe flex flex-col rounded-[16px] border border-linie bg-papier p-4">
                <p>
                  <Sterne wert={s.wert} groesse={15} />
                  <span className="sr-only">{`${s.wert} von 5 Sternen`}</span>
                </p>
                {s.text ? <blockquote className="mt-2 flex-1 text-[15px] leading-[1.45] text-tinte">«{s.text}»</blockquote> : <div className="flex-1" />}
                <p className="mt-3 text-[13px] text-grau">{[s.name ?? "Ohne Namen", s.sportart, monatText(s.monat)].filter(Boolean).join(" · ")}</p>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    );
  }
  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-16">
      <div className="hebe lg:sticky lg:top-28 lg:self-start">
        {/* Ohne .ziffern: unter tabellarischen Ziffern setzt Schibsted auch den Punkt auf Ziffernbreite („4 . 6“). */}
        <p className="text-[52px] font-extrabold leading-none tracking-[-0.045em] text-tinte sm:text-[64px]">{schnitt.toFixed(1)}</p>
        <p className="mt-3">
          <Sterne wert={schnitt} groesse={24} />
        </p>
        <p className="mt-2 text-[15px] text-grau">
          <span className="sr-only">{`${schnitt.toFixed(1)} von 5 Sternen, `}</span>aus {stand.anzahl} {stand.anzahl === 1 ? "Bewertung" : "Bewertungen"}
        </p>
        <ul className="mt-6 space-y-1.5" aria-label="Verteilung der Noten">
          {(["5", "4", "3", "2", "1"] as const).map((n) => (
            <li key={n} className="grid grid-cols-[1.5rem_minmax(0,1fr)_2rem] items-center gap-3 text-[13px] text-grau">
              <span className="ziffern">
                {n}
                <span className="sr-only"> Sterne</span>
              </span>
              <span className="h-2 overflow-clip rounded-full bg-linie">
                <span className="block h-full rounded-full bg-tinte" style={{ width: `${(stand.verteilung[n] / groesste) * 100}%` }} />
              </span>
              <span className="ziffern text-right">{stand.verteilung[n]}</span>
            </li>
          ))}
        </ul>
        {alleLink ? (
          <Link href="/bewertungen" className="link mt-7 inline-block text-[16px] font-bold text-tinte">
            Alle Bewertungen lesen
          </Link>
        ) : null}
      </div>
      {stimmen.length > 0 ? (
        <ul className="staffel grid gap-4 sm:grid-cols-2">
          {stimmen.map((s, i) => (
            <li key={i} className="hebe flex flex-col rounded-[16px] border border-linie bg-papier p-6">
              <p>
                <Sterne wert={s.wert} />
                <span className="sr-only">{`${s.wert} von 5 Sternen`}</span>
              </p>
              {s.text ? <blockquote className="mt-3 flex-1 text-[16px] leading-[1.5] text-tinte">«{s.text}»</blockquote> : <div className="flex-1" />}
              <p className="mt-4 text-[13px] text-grau">{[s.name ?? "Ohne Namen", s.sportart, monatText(s.monat)].filter(Boolean).join(" · ")}</p>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
