import Knopf from "./Knopf";
import { registrierenUrl } from "@/lib/app";
import { chf, ZAHLEN } from "@/lib/zahlen";

/**
 * Die zwei Abos als zwei Haelften: links schwarz der Monat, rechts weiss das
 * Jahr, das guenstigere (globals.css, .abo). Jede Zahl kommt aus lib/zahlen.ts,
 * also aus web/lib/abo.ts und web/lib/probezeit.ts — hier steht keine.
 *
 * Gross steht bei beiden der Preis im Monat (Wunsch 20.10.2026: „den Preis
 * fuer das ganze Jahr runterbrechen auf den Monat, so ist die Zahl nicht so
 * gross“). Was das Jahr wirklich kostet, steht als erste Zeile darunter und
 * hervorgehoben: bezahlt wird der Jahrespreis auf einmal, und den Preis, den
 * man tatsaechlich bezahlt, muss man sehen, nicht suchen.
 *
 * Die Zahlungsarten stehen seit dem 20.10.2026 in der Fusszeile, nicht hier.
 */
export default function Preise() {
  const abos: { name: string; preis: string; zeilen: React.ReactNode[]; hell: boolean }[] = [
    {
      name: "Monatlich",
      preis: chf(ZAHLEN.preis_monat),
      zeilen: ["Verlängert sich jeden Monat", "Kündbar zum Monatsende"],
      hell: false,
    },
    {
      name: "Jährlich",
      preis: chf(ZAHLEN.preis_jahr_je_monat),
      zeilen: [
        <>
          <strong className="font-semibold">{chf(ZAHLEN.preis_jahr)} CHF</strong>, einmal im Jahr verrechnet
        </>,
        `${chf(ZAHLEN.jahr_ersparnis)} CHF weniger als zwölf Monate einzeln`,
        "Kündbar zum Jahresende",
      ],
      hell: true,
    },
  ];
  return (
    <div className="abos">
      {abos.map((a) => (
        <section key={a.name} className={a.hell ? "abo hell" : "abo"}>
          <h2 className="hebe titel-reihe">{a.name}</h2>
          {/* Ohne .ziffern: unter tabellarischen Ziffern stuende auch der Punkt auf Ziffernbreite („33 . 25“). */}
          <p className="hebe abo-zahl">
            {a.preis}
            <small>CHF im Monat</small>
          </p>
          <ul className="hebe">
            {a.zeilen.map((z, i) => (
              <li key={i}>{z}</li>
            ))}
          </ul>
          <Knopf href={registrierenUrl()} art={a.hell ? "voll" : "leise"}>
            {ZAHLEN.probezeit_tage} Tage kostenlos testen
          </Knopf>
        </section>
      ))}
    </div>
  );
}
