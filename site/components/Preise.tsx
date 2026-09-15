import { registrierenUrl } from "@/lib/app";
import { chf, ZAHLEN } from "@/lib/zahlen";

/**
 * Die zwei Abos als Karten. Jede Zahl kommt aus lib/zahlen.ts, also aus
 * web/lib/abo.ts und web/lib/probezeit.ts — hier steht keine.
 */
export default function Preise({ kompakt = false }: { kompakt?: boolean }) {
  const karten = [
    {
      name: "Monatlich",
      preis: chf(ZAHLEN.preis_monat),
      einheit: "CHF pro Monat",
      zeilen: ["Verlängert sich jeden Monat", "Kündbar zum Monatsende"],
    },
    {
      name: "Jährlich",
      preis: chf(ZAHLEN.preis_jahr),
      einheit: "CHF pro Jahr",
      zeilen: [`${chf(ZAHLEN.preis_jahr_je_monat)} CHF im Monat`, `${chf(ZAHLEN.jahr_ersparnis)} CHF weniger als zwölf Monate einzeln`, "Kündbar zum Jahresende"],
    },
  ];
  return (
    <div className="grid gap-px border border-linie bg-linie sm:grid-cols-2">
      {karten.map((k) => (
        <div key={k.name} className="flex flex-col bg-papier p-6 sm:p-8">
          <p className="text-[13px] font-medium uppercase tracking-[0.08em] text-grau">{k.name}</p>
          <p className="ziffern mt-3 text-[44px] font-extrabold leading-none tracking-[-0.03em] text-tinte">
            {k.preis}
            <span className="ml-2 text-[16px] font-medium tracking-normal text-grau">{k.einheit}</span>
          </p>
          <ul className="mt-5 space-y-1.5 text-[15px] leading-[1.5] text-grau">
            {k.zeilen.map((z) => (
              <li key={z}>{z}</li>
            ))}
          </ul>
          {!kompakt && (
            <a
              href={registrierenUrl()}
              className="mt-8 inline-block self-start rounded-full border border-linie px-5 py-2.5 text-[15px] font-bold text-tinte hover:border-grau"
            >
              {ZAHLEN.probezeit_tage} Tage kostenlos testen
            </a>
          )}
        </div>
      ))}
    </div>
  );
}
