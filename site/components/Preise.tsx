import Knopf from "./Knopf";
import { registrierenUrl } from "@/lib/app";
import { chf, ZAHLEN } from "@/lib/zahlen";

/**
 * Die zwei Abos als Tafeln. Das Jahr ist betont (Toenung, Akzentrand), weil
 * es das guenstigere ist — nicht hoeher, nicht groesser, nur eingefaerbt.
 * Jede Zahl kommt aus lib/zahlen.ts, also aus web/lib/abo.ts und
 * web/lib/probezeit.ts — hier steht keine.
 *
 * Gross steht bei beiden der Preis im Monat (Wunsch 20.10.2026: „den Preis
 * fuer das ganze Jahr runterbrechen auf den Monat, so ist die Zahl nicht so
 * gross“). Was das Jahr wirklich kostet, steht als erste Zeile darunter und
 * hervorgehoben: bezahlt wird der Jahrespreis auf einmal, und den Preis, den
 * man tatsaechlich bezahlt, muss man sehen, nicht suchen.
 *
 * Die Knoepfe sitzen unten auf einer Hoehe (mt-auto), auch wenn eine Tafel
 * eine Zeile mehr hat: das Raster streckt beide Tafeln auf dieselbe Hoehe.
 *
 * Die Zahlungsarten stehen seit dem 20.10.2026 in der Fusszeile, nicht hier.
 */
export default function Preise({ kompakt = false }: { kompakt?: boolean }) {
  const karten: { name: string; preis: string; einheit: string; zeilen: React.ReactNode[]; betont: boolean }[] = [
    {
      name: "Monatlich",
      preis: chf(ZAHLEN.preis_monat),
      einheit: "CHF im Monat",
      zeilen: ["Verlängert sich jeden Monat", "Kündbar zum Monatsende"],
      betont: false,
    },
    {
      name: "Jährlich",
      preis: chf(ZAHLEN.preis_jahr_je_monat),
      einheit: "CHF im Monat",
      zeilen: [
        <>
          <span className="font-semibold text-tinte">{chf(ZAHLEN.preis_jahr)} CHF</span>, einmal im Jahr verrechnet
        </>,
        `${chf(ZAHLEN.jahr_ersparnis)} CHF weniger als zwölf Monate einzeln`,
        "Kündbar zum Jahresende",
      ],
      betont: true,
    },
  ];
  return (
    <div className="staffel grid gap-4 sm:grid-cols-2 lg:gap-6">
      {karten.map((k) => (
        <div key={k.name} className={["hebe hebt-sich flex flex-col rounded-[16px] border p-5 min-[360px]:p-7 sm:p-9", k.betont ? "border-akzent bg-toenung" : "border-linie bg-papier"].join(" ")}>
          <p className="text-[13px] font-semibold uppercase tracking-[0.06em] text-grau">{k.name}</p>
          {/* Ohne .ziffern: unter tabellarischen Ziffern setzt Schibsted auch den Punkt auf Ziffernbreite („33 . 25“). */}
          <p className="mt-6 text-[56px] font-extrabold leading-none tracking-[-0.04em] text-tinte sm:text-[64px]">
            {k.preis}
            <span className="ml-2 text-[16px] font-medium tracking-normal text-grau">{k.einheit}</span>
          </p>
          <ul className="mt-7 divide-y divide-linie border-y border-linie text-[15px] leading-[1.5] text-grau">
            {k.zeilen.map((z, i) => (
              <li key={i} className="py-2.5">
                {z}
              </li>
            ))}
          </ul>
          {!kompakt && (
            <div className="mt-auto pt-9">
              <Knopf href={registrierenUrl()} art={k.betont ? "voll" : "leise"}>
                {ZAHLEN.probezeit_tage} Tage kostenlos testen
              </Knopf>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
