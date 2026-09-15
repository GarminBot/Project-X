/**
 * Eine Kette aus Kaesten mit Pfeilen dazwischen — nebeneinander ab md,
 * untereinander darunter. Grundform fuer Datenfluss und Regelkette: Text
 * bleibt Text (lesbar in jeder Breite, folgt dem Thema), nur der Pfeil ist
 * gezeichnet. Kein Schatten, kein Verlauf: Haarlinien und eine Toenung.
 */
export type Kasten = { kicker?: string; titel: string; zeilen: string[]; betont?: boolean };

function Pfeil() {
  return (
    <span aria-hidden="true" className="flex items-center justify-center text-grau md:px-1">
      <svg className="h-5 w-5 rotate-90 md:rotate-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 10h13M11 5l5 5-5 5" />
      </svg>
    </span>
  );
}

export default function Kette({ kaesten, spalten, className = "" }: { kaesten: Kasten[]; spalten: string; className?: string }) {
  return (
    <div className={`grid gap-3 md:items-stretch ${spalten} ${className}`}>
      {kaesten.map((k, i) => (
        <div key={k.titel} className="contents">
          {i > 0 && <Pfeil />}
          {/* min-w-0 und Silbentrennung: ein Kasten darf schmaler werden als sein laengstes Wort, sonst rollt die Seite. */}
          <div className={["min-w-0 hyphens-auto break-words rounded-[6px] border px-4 py-3.5", k.betont ? "border-akzent bg-toenung" : "border-linie"].join(" ")}>
            {k.kicker && <p className="mb-1 text-[11px] font-medium uppercase tracking-[0.08em] text-grau">{k.kicker}</p>}
            <p className="text-[15px] font-bold leading-snug text-tinte">{k.titel}</p>
            <ul className="mt-2 space-y-1">
              {k.zeilen.map((z) => (
                <li key={z} className="text-[13.5px] leading-[1.4] text-grau">
                  {z}
                </li>
              ))}
            </ul>
          </div>
        </div>
      ))}
    </div>
  );
}
