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

export default function UspLeiste() {
  const punkte = uspPunkteAus(abschnitte(inhalt("start/usp.md").text).teile);
  return (
    <ul className="staffel grid gap-px overflow-clip rounded-[16px] border border-linie bg-linie sm:grid-cols-2 lg:grid-cols-3">
      {punkte.map((p) => (
        <li key={p.titel} className="hebe bg-papier p-6 sm:p-7">
          <Zeichen name={p.zeichen} className="h-7 w-7 text-akzent" />
          <h3 className="mt-5 text-[20px] font-extrabold leading-[1.15] tracking-[-0.015em] text-tinte">{p.titel}</h3>
          <p className="mt-2 max-w-[38ch] text-[15px] leading-[1.5] text-grau">{p.text}</p>
        </li>
      ))}
    </ul>
  );
}
