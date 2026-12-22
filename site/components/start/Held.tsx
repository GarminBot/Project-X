import Link from "next/link";
import Bild from "@/components/Bild";
import KiBild from "@/components/KiBild";
import Knopf from "@/components/Knopf";
import { registrierenUrl } from "@/lib/app";
import { inhalt } from "@/lib/inhalte";
import { abschnitte } from "@/lib/kopf";
import { saetze } from "@/lib/saetze";
import { ZAHLEN } from "@/lib/zahlen";

/**
 * Der Hero: drei Bilder zum Umschalten, ohne Skript. Drei Radiofelder stehen
 * vor den Folien (globals.css, .wahl und .folien); die Pfeile und die schraegen
 * Balken sind ihre Beschriftungen. Mit der Tastatur wechseln die Pfeiltasten.
 * Nichts wechselt von selbst — wer liest, soll nicht unterbrochen werden.
 *
 * Das erste Bild traegt den Claim und darueber eine stumme Schleife. Das Video
 * liegt UEBER dem Bild: bis es laeuft, und wo es nicht laeuft, steht das Bild
 * da. Jede Quelle verlangt `prefers-reduced-motion: no-preference` — wer
 * weniger Bewegung will, laedt es gar nicht erst. Den Knopf zum Anhalten
 * (WCAG 2.2.2) zeigt /bewegung.js, denn nur mit Skript laesst es sich anhalten.
 *
 * Die Motive sind erzeugt (components/KiBild.tsx), die Menschen erfunden. Fynn
 * und Erich stehen nicht auf der Startseite (Auftrag vom 22.12.2026).
 */
const RUHIG = "(prefers-reduced-motion: no-preference)";

function Pfeil({ nach, zurueck = false }: { nach: number; zurueck?: boolean }) {
  return (
    <label htmlFor={`held-${nach}`} aria-hidden="true" className="held-pfeil">
      <svg viewBox="0 0 16 16" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square">
        <path d={zurueck ? "M10 2.5 4.5 8l5.5 5.5" : "M6 2.5 11.5 8 6 13.5"} />
      </svg>
    </label>
  );
}

export default function Held() {
  const { kopf } = inhalt("start/hero.md");
  const uhr = abschnitte(inhalt("start/usp.md").text).teile.find((t) => t.titel === "Training auf der Uhr");
  if (!kopf.claim || !kopf.claim_zweit) throw new Error("content/start/hero.md: claim oder claim_zweit fehlt.");
  if (!uhr) throw new Error("content/start/usp.md: der Abschnitt „Training auf der Uhr“ fehlt — das dritte Bild des Heros zeigt ihn.");
  const knopf = kopf.knopf || `${ZAHLEN.probezeit_tage} Tage kostenlos testen`;
  // „Run like a rebel." auf zwei Zeilen, getrennt nach dem zweiten Wort.
  const worte = kopf.claim.split(" ");
  const zeilen = [worte.slice(0, 2).join(" "), worte.slice(2).join(" ")];
  const namen = [`${kopf.claim} ${kopf.claim_zweit}`, kopf.titel, uhr.titel];

  return (
    <section aria-label="Sniixx in drei Bildern" className="held">
      {namen.map((n, i) => (
        <input key={n} type="radio" name="held" id={`held-${i + 1}`} className="wahl" defaultChecked={i === 0} autoComplete="off" aria-label={`Bild ${i + 1} von 3: ${n}`} />
      ))}

      <div className="folien">
        <div className="held-folie">
          <KiBild name="unterfuehrung" hoch="unterfuehrung-hoch" sofort sizes="100vw" className="absolute inset-0" />
          <video className="held-film" autoPlay muted loop playsInline disablePictureInPicture aria-hidden="true" tabIndex={-1}>
            <source src="/ki/unterfuehrung-hoch.mp4" type="video/mp4" media={`${RUHIG} and (max-width: 767px)`} />
            <source src="/ki/unterfuehrung.mp4" type="video/mp4" media={`${RUHIG} and (min-width: 768px)`} />
          </video>
          <div className="schleier-links absolute inset-0 max-md:hidden" />
          <div className="schleier absolute inset-0 md:hidden" />
          <div className="held-text">
            <h1 lang="en" className="auftritt titel-held">
              {zeilen.map((z) => (
                <span key={z} className="held-zeile">
                  {z}{" "}
                </span>
              ))}
              <span className="held-zweit">{kopf.claim_zweit}</span>
            </h1>
            <div className="held-unter auftritt" style={{ "--verzug": "120ms" } as React.CSSProperties}>
              <Knopf href={registrierenUrl()} className="ml-1.5">
                {knopf}
              </Knopf>
              <p className="max-w-[320px] text-[14px] leading-[1.45] text-[#d0d0d0]">
                <strong className="block text-[15px] font-semibold uppercase tracking-[0.04em] text-tinte">{kopf.claim_name}</strong>
                {kopf.claim_text}
              </p>
            </div>
          </div>
          <Pfeil nach={3} zurueck />
          <Pfeil nach={2} />
        </div>

        <div className="held-folie">
          <KiBild name="schnuersenkel" hoch="schnuersenkel-hoch" sizes="100vw" className="absolute inset-0" />
          <div className="schleier-links absolute inset-0 max-md:hidden" />
          <div className="schleier-stark absolute inset-0 md:hidden" />
          <div className="held-text">
            {kopf.kicker && <p className="kicker mb-4 text-tinte">{kopf.kicker}</p>}
            <h2 className="titel-gross max-w-[14ch]">
              {saetze(kopf.titel).map((s) => (
                <span key={s} className="block">
                  {s}{" "}
                </span>
              ))}
            </h2>
            <p className="mt-4 max-w-[46ch] text-[15px] leading-[1.5] text-[#d0d0d0] lg:text-[16px]">{kopf.untertitel}</p>
            <Link href="/funktionen" className="weg mt-4">
              {kopf.link}
            </Link>
          </div>
          <Bild
            name="dashboard-handy"
            alt="Das Dashboard auf dem Handy: die Schlagzeile des Tages, die Bereitschaft von der Uhr und der Tag als Achse mit Nacht, Morgenlauf und belegten Stunden"
            rahmen="handy"
            schwebt
            className="held-handy"
          />
          <Pfeil nach={1} zurueck />
          <Pfeil nach={3} />
        </div>

        <div className="held-folie">
          <KiBild name="handgelenk" hoch="handgelenk-hoch" sizes="100vw" className="absolute inset-0" />
          <div className="schleier-links absolute inset-0 max-md:hidden" />
          <div className="schleier-stark absolute inset-0 md:hidden" />
          <div className="held-text">
            <h2 className="titel-gross max-w-[12ch]">{uhr.titel}</h2>
            <p className="mt-4 max-w-[44ch] text-[15px] leading-[1.5] text-[#d0d0d0] lg:text-[16px]">{uhr.text}</p>
            <Link href="/geraete" className="weg mt-4">
              {kopf.link_uhr}
            </Link>
          </div>
          <Pfeil nach={2} zurueck />
          <Pfeil nach={1} />
        </div>
      </div>

      <div aria-hidden="true" className="held-balken">
        {namen.map((n, i) => (
          <label key={n} htmlFor={`held-${i + 1}`} />
        ))}
      </div>
      <button type="button" className="held-halt" aria-pressed="false" aria-label="Video anhalten" hidden>
        <svg viewBox="0 0 16 16" width="18" height="18" fill="currentColor" aria-hidden="true">
          <path className="halt" d="M3.5 2.5h3v11h-3zM9.5 2.5h3v11h-3z" />
          <path className="weiter" d="M4 2.2 13.5 8 4 13.8z" />
        </svg>
      </button>
    </section>
  );
}
