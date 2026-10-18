import Knopf from "./Knopf";
import { registrierenUrl } from "@/lib/app";
import { chf, ZAHLEN } from "@/lib/zahlen";

/**
 * Die zwei Abos als Tafeln. Das Jahr ist betont (Toenung, Akzentrand), weil
 * es das guenstigere ist — nicht hoeher, nicht groesser, nur eingefaerbt.
 * Jede Zahl kommt aus lib/zahlen.ts, also aus web/lib/abo.ts und
 * web/lib/probezeit.ts — hier steht keine.
 */
export default function Preise({ kompakt = false }: { kompakt?: boolean }) {
  const karten = [
    {
      name: "Monatlich",
      preis: chf(ZAHLEN.preis_monat),
      einheit: "CHF im Monat",
      zeilen: ["Verlängert sich jeden Monat", "Kündbar zum Monatsende"],
      betont: false,
    },
    {
      name: "Jährlich",
      preis: chf(ZAHLEN.preis_jahr),
      einheit: "CHF im Jahr",
      zeilen: [`${chf(ZAHLEN.preis_jahr_je_monat)} CHF im Monat`, `${chf(ZAHLEN.jahr_ersparnis)} CHF weniger als zwölf Monate einzeln`, "Kündbar zum Jahresende"],
      betont: true,
    },
  ];
  return (
    <div className="space-y-5">
      <div className="staffel grid gap-4 sm:grid-cols-2 lg:gap-6">
        {karten.map((k) => (
          <div key={k.name} className={["hebe hebt-sich flex flex-col rounded-[16px] border p-5 min-[360px]:p-7 sm:p-9", k.betont ? "border-akzent bg-toenung" : "border-linie bg-papier"].join(" ")}>
            <p className="text-[13px] font-semibold uppercase tracking-[0.06em] text-grau">{k.name}</p>
            <p className="ziffern mt-6 text-[56px] font-extrabold leading-none tracking-[-0.04em] text-tinte sm:text-[64px]">
              {k.preis}
              <span className="ml-2 text-[16px] font-medium tracking-normal text-grau">{k.einheit}</span>
            </p>
            <ul className="mt-7 divide-y divide-linie border-y border-linie text-[15px] leading-[1.5] text-grau">
              {k.zeilen.map((z) => (
                <li key={z} className="py-2.5">
                  {z}
                </li>
              ))}
            </ul>
            {!kompakt && (
              <div className="mt-8 pt-1">
                <Knopf href={registrierenUrl()} art={k.betont ? "voll" : "leise"}>
                  {ZAHLEN.probezeit_tage} Tage kostenlos testen
                </Knopf>
              </div>
            )}
          </div>
        ))}
      </div>
      {/*
        Die Zahlungsarten sichtbar, nicht nur im Fliesstext (Wunsch 18.10.2026:
        "klar anzeigen, dass man mit TWINT bezahlen kann"). TWINT als dunkles
        Schild in unserer Schrift — nicht das Logo von TWINT nachgebaut.
      */}
      <div className="hebe space-y-2">
        <p className="flex flex-wrap items-center gap-x-2.5 gap-y-2 text-[15px] text-grau">
          <span>Bezahlen mit</span>
          <span className="rounded-full bg-tinte px-3 py-1 text-[13px] font-extrabold tracking-[0.04em] text-papier">TWINT</span>
          <span>oder</span>
          <span className="rounded-full border border-linie px-3 py-1 text-[13px] font-semibold text-tinte">Karte</span>
        </p>
        <p className="text-[14px] text-grau">Abgewickelt über Stripe. Sniixx sieht deine Zahlungsdaten nie.</p>
      </div>
    </div>
  );
}
