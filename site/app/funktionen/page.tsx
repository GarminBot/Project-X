import type { Metadata } from "next";
import Bild from "@/components/Bild";
import Markdown from "@/components/Markdown";
import Telegram, { type Nachricht } from "@/components/Telegram";
import { UnterseiteKopf, unterseiteMetadata } from "@/components/Unterseite";
import type { BildName } from "@/lib/bilder";
import { inhalt } from "@/lib/inhalte";
import { abschnitte } from "@/lib/kopf";
import { KRANKHEIT, MORGEN } from "@/lib/nachrichten";
import { slug } from "@/lib/slug";
import { Brotkrumen } from "@/components/Strukturdaten";

export function generateMetadata(): Metadata {
  return unterseiteMetadata("funktionen.md", "/funktionen");
}

/**
 * Jeder Bereich ist ein Abschnitt in content/funktionen.md, hier mit Anker
 * (fuer die Zeilen der Startseite) und einem Bild daneben. Text und Bild
 * wechseln die Seite, jeder Bereich kommt beim Erreichen herein. Oben eine
 * Zeile mit allen Bereichen, weil neun Abschnitte ohne Inhaltsverzeichnis
 * eine lange Suche sind. Jeder Abschnitt braucht eine Zuordnung unten; fehlt
 * sie, bricht der Bau statt einer leeren Flaeche.
 */
const BILDER: Record<string, { name: BildName; alt: string } | { nachrichten: Nachricht[]; hinweis: string }> = {
  Trainingsplan: { name: "plan-woche", alt: "Zwei Wochen als Band: je Tag ein Block, so hoch wie die Einheit lang ist — Ruhetag, Intervalle, Rennrad, Wettkampf, Longrun; fixe Termine sind als vereinbart markiert" },
  "Der Coach": { name: "coach-chat", alt: "Der Chat: das Turnier am Samstag wird eingetragen, die Radtour verschoben, danach die Frage nach dem Tempo beim Longrun und die Antwort mit dem Schnitt der letzten acht Wochen" },
  Analyse: { name: "analyse-last", alt: "Die Trainingslast über Wochen: Fitness, Ermüdung und Form als Linien über den Tageslasten, mit Legende" },
  Morgennachricht: { nachrichten: MORGEN, hinweis: "Die Morgennachricht des Demo-Kontos, wie sie ankommt." },
  Ernährung: { name: "ernaehrung-heute", alt: "Heute erfasst: 1'460 Kalorien aus drei Mahlzeiten mit Kohlenhydraten, Protein und Fett, darunter der Weg zum Erfassen per Foto" },
  Überlastung: { name: "analyse-heute", alt: "Drei Urteile aus den Daten: Abweichung von der eigenen Norm, Verletzungsrisiko und Belastungs-Balance aus Load Ratio und Rampe, darunter die Pulszonen" },
  "Gesundheit und Krankheit": { nachrichten: KRANKHEIT, hinweis: "Nachgestellt. Die Regel dahinter rechnet die App, nicht das Modell." },
  Athletinnen: { name: "profil-zyklus", alt: "Die Einstellung auf der Profilseite: Zyklusdaten einbeziehen, mit dem Hinweis, was damit nicht gemacht wird und dass ein Widerruf die Daten löscht" },
  Kalender: { name: "kalender-freigaben", alt: "Ein Kalender-Abo mit vier Schaltern: der Coach darf ihn sehen, Titel und Ort mitschicken, als Wettkampfkalender einstufen, Trainings hineinschreiben" },
};

function bild(titel: string) {
  const b = BILDER[titel];
  if (!b) throw new Error(`Abschnitt ohne Bild auf /funktionen: ${titel}`);
  if ("nachrichten" in b) return <Telegram nachrichten={b.nachrichten} hinweis={b.hinweis} className="self-start" />;
  return <Bild name={b.name} alt={b.alt} schwebt className="hebt-sich self-start" />;
}

export default function FunktionenSeite() {
  const { kopf, text } = inhalt("funktionen.md");
  const { teile } = abschnitte(text);
  return (
    <>
      <Brotkrumen pfad="/funktionen" />
      <UnterseiteKopf kopf={kopf} foto="funktionen" />
      <nav aria-label="Bereiche" className="border-b border-linie">
        <div className="mx-auto flex w-full max-w-[1280px] flex-wrap gap-x-6 gap-y-2 px-5 py-4 text-[14px] font-medium text-grau sm:px-8">
          {teile.map((t) => (
            <a key={t.titel} href={`#${slug(t.titel)}`} className="link-nav">
              {t.titel}
            </a>
          ))}
        </div>
      </nav>
      {teile.map((t, i) => (
        <section key={t.titel} id={slug(t.titel)} className={["scroll-mt-24", i > 0 ? "border-t border-linie" : ""].join(" ")}>
          <div className="mx-auto grid w-full max-w-[1280px] gap-10 px-5 py-16 sm:px-8 sm:py-24 lg:grid-cols-2 lg:items-center lg:gap-16">
            <div className={["hebe", i % 2 === 1 ? "lg:order-2" : ""].join(" ")}>
              <p className="ziffern text-[13px] font-semibold text-akzent">0{i + 1}</p>
              <h2 className="mt-3 max-w-[24ch] text-[30px] font-extrabold leading-[1.05] tracking-[-0.03em] text-tinte sm:text-[40px]">{t.titel}</h2>
              <div className="mt-6">
                <Markdown text={t.text} />
              </div>
            </div>
            <div className="hebe">{bild(t.titel)}</div>
          </div>
        </section>
      ))}
    </>
  );
}
