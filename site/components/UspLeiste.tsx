import { abschnitte } from "@/lib/kopf";
import { inhalt } from "@/lib/inhalte";
import { uspPunkteAus, type ZeichenName } from "@/lib/usp";

/**
 * Was Sniixx ausmacht, in sechs Kacheln direkt unter dem Hero — damit es in den
 * ersten Sekunden dasteht (Wunsch des Inhabers, 18.10.2026; Entwurf B von
 * dreien). Die Abschnitte weiter unten erzaehlen dasselbe ausfuehrlich; das
 * hier ist die Kurzfassung.
 *
 * Texte aus content/start/usp.md, Zeichen aus lib/usp.ts (USP_ZEICHEN).
 */
function Zeichen({ name, className = "" }: { name: ZeichenName; className?: string }) {
  const pfade: Record<ZeichenName, React.ReactNode> = {
    chat: <path d="M4.5 5.5h15v10h-9l-4.5 3.5v-3.5h-1.5z" />,
    uhr: (
      <>
        <rect x="7" y="6.5" width="10" height="11" rx="3" />
        <path d="M9.5 6.5V3.5h5v3M9.5 17.5v3h5v-3M12 9.5V12l1.6 1.2" />
      </>
    ),
    morgen: <path d="M3 17.5h18M7 17.5a5 5 0 0 1 10 0M12 5v3.2M5.4 9.4l1.9 1.5M18.6 9.4l-1.9 1.5M8.5 21h7" />,
    plan: (
      <>
        <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
        <path d="M3.5 10h17M8 3v4M16 3v4M14.5 13.2a2.9 2.9 0 1 0 .3 2.9M14.8 11.6v1.9h-1.9" />
      </>
    ),
    bremse: <path d="M3 12.5h4.2l2-5 3.6 10 2.2-5h6" />,
    person: (
      <>
        <circle cx="12" cy="8" r="3.5" />
        <path d="M5 20a7 7 0 0 1 14 0" />
      </>
    ),
  };
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className={className}>
      {pfade[name]}
    </svg>
  );
}

/**
 * Wohin eine Kachel fuehrt (seit 01.12.2026): auf den Abschnitt, der sie
 * ausfuehrt. Die Anker entstehen aus den Titeln in content/funktionen.md
 * (lib/slug.ts); tests/links.test.mjs prueft, dass es sie gibt. Die
 * persoenliche Einrichtung hat keine eigene Seite — ihr Weg ist die Zeile
 * unter dem Vergleich auf derselben Seite.
 */
export const USP_ZIELE: Record<string, string> = {
  "Alles per Chat": "/funktionen#der-coach",
  "Training auf der Uhr": "/geraete",
  "Analyse am Morgen": "/funktionen#morgennachricht",
  "Plan, der nachrechnet": "/funktionen#trainingsplan",
  "Bremst vor Überlastung": "/funktionen#ueberlastung",
  "Persönlich eingerichtet": "#einrichtung",
};

/**
 * Am Handy eine dichte Liste (Zeichen links, Titel und Satz rechts), ab sm
 * zwei, ab lg drei Spalten. Die ganze Kachel ist der Link (der Titel traegt
 * ihn, ein ::after deckt die Kachel).
 */
export default function UspLeiste() {
  const punkte = uspPunkteAus(abschnitte(inhalt("start/usp.md").text).teile);
  return (
    <ul className="staffel grid gap-px overflow-clip rounded-[16px] border border-linie bg-linie sm:grid-cols-2 lg:grid-cols-3">
      {punkte.map((p) => {
        const ziel = USP_ZIELE[p.titel];
        return (
          <li key={p.titel} className="hebe relative grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-3 bg-papier px-4 py-3.5 sm:px-5 sm:py-4">
            <Zeichen name={p.zeichen} className="mt-0.5 h-6 w-6 text-akzent" />
            <div>
              <h3 className="text-[16px] font-extrabold leading-[1.2] tracking-[-0.01em] text-tinte">
                {ziel ? (
                  <a href={ziel} className="after:absolute after:inset-0 hover:underline">
                    {p.titel}
                  </a>
                ) : (
                  p.titel
                )}
              </h3>
              <p className="mt-1 max-w-[42ch] text-[14px] leading-[1.45] text-grau">{p.text}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
