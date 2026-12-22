import Link from "next/link";
import Bild from "@/components/Bild";
import Etikett from "@/components/Etikett";
import Telegram from "@/components/Telegram";
import type { BildName } from "@/lib/bilder";
import { inhalt } from "@/lib/inhalte";
import { abschnitte } from "@/lib/kopf";
import { MORGEN } from "@/lib/nachrichten";
import { slug } from "@/lib/slug";

/**
 * „Das kann dein Coach": fuenf Reiter, darunter je ein Satz und die Ansicht
 * aus der App. Umgeschaltet wird ohne Skript, wie im Hero (globals.css, .wahl
 * und .folien). Texte aus content/start/funktionen.md, der Weg fuehrt auf den
 * gleichnamigen Abschnitt von /funktionen.
 *
 * Die Morgennachricht steht als Nachricht da, nicht als Bild: dieselbe wie im
 * Demo-Konto (lib/nachrichten.ts).
 */
const REITER: { titel: string; bild: { name: BildName; alt: string } | null }[] = [
  {
    titel: "Trainingsplan",
    bild: { name: "plan-woche", alt: "Zwei Wochen als Band: je Tag ein Block, so hoch wie die Einheit lang ist — Ruhetag, Intervalle, Rennrad, Wettkampf, Longrun; fixe Termine sind als vereinbart markiert" },
  },
  { titel: "Morgennachricht", bild: null },
  { titel: "Analyse", bild: { name: "analyse-last", alt: "Die Trainingslast über Wochen: Fitness, Ermüdung und Form als Linien über den Tageslasten, mit Legende" } },
  { titel: "Ernährung", bild: { name: "ernaehrung-heute", alt: "Heute erfasst: 1'460 Kalorien aus drei Mahlzeiten mit Kohlenhydraten, Protein und Fett, darunter der Weg zum Erfassen per Foto" } },
  { titel: "Überlastung", bild: { name: "analyse-heute", alt: "Drei Urteile aus den Daten: Abweichung von der eigenen Norm, Verletzungsrisiko und Belastungs-Balance aus Load Ratio und Rampe, darunter die Pulszonen" } },
];

export default function Reiter() {
  const { kopf, text } = inhalt("start/funktionen.md");
  const { teile } = abschnitte(text);
  const liste = REITER.map((r) => {
    const teil = teile.find((t) => t.titel === r.titel);
    const gross = kopf[`titel_${slug(r.titel)}`];
    if (!teil || !gross) throw new Error(`Reiter ohne Text oder Titel in content/start/funktionen.md: ${r.titel}`);
    return { ...r, text: teil.text, gross, anker: slug(r.titel) };
  });
  return (
    <section id="funktionen" className="mx-auto max-w-[1600px] scroll-mt-20 pt-20 lg:pt-28">
      <Etikett>{kopf.etikett}</Etikett>
      <div className="relative mt-7 lg:mt-9">
        {liste.map((r, i) => (
          <input key={r.anker} type="radio" name="reiter" id={`reiter-${r.anker}`} className="wahl" defaultChecked={i === 0} autoComplete="off" aria-label={r.titel} />
        ))}
        <div aria-hidden="true" className="reiterzeile">
          {liste.map((r) => (
            <label key={r.anker} htmlFor={`reiter-${r.anker}`}>
              {r.titel}
            </label>
          ))}
        </div>
        <div className="folien">
          {liste.map((r) => (
            <div key={r.anker}>
              <div className="blick">
                <div className="blick-text">
                  <h3 className="titel-gross">{r.gross}</h3>
                  <p className="mt-4 text-[16px] leading-[1.55] text-[#c4c4c4] lg:text-[17px]">{r.text}</p>
                  <Link href={`/funktionen#${r.anker}`} className="weg mt-4">
                    {kopf.link}
                    <span className="sr-only">: {r.titel}</span>
                  </Link>
                </div>
                {r.bild ? (
                  <div className="schirm">
                    <Bild name={r.bild.name} alt={r.bild.alt} rahmen="keiner" />
                  </div>
                ) : (
                  <div className="schirm schirm-nachricht">
                    <Telegram nachrichten={MORGEN} hinweis="Die Morgennachricht des Demo-Kontos, wie sie ankommt." />
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
