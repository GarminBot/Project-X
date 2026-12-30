import type { Metadata } from "next";
import Markdown from "@/components/Markdown";
import AppBlick from "@/components/start/AppBlick";
import { Brotkrumen } from "@/components/Strukturdaten";
import Telegram from "@/components/Telegram";
import { UnterseiteKopf, unterseiteMetadata } from "@/components/Unterseite";
import { TURNIER } from "@/lib/demoTag";
import { inhalt } from "@/lib/inhalte";
import { abschnitte } from "@/lib/kopf";
import { KRANKHEIT, MORGEN } from "@/lib/nachrichten";
import { slug } from "@/lib/slug";

export function generateMetadata(): Metadata {
  return unterseiteMetadata("funktionen.md", "/funktionen");
}

/** Der Titel ist zugleich der Anker: die Startseite verlinkt auf die Abschnitte. */
function Titel({ text, gross = false }: { text: string; gross?: boolean }) {
  return <h2 className={gross ? "hebe titel-riese" : "hebe titel-reihe"}>{text}</h2>;
}

/**
 * Alle Funktionen, je Abschnitt aus content/funktionen.md eine eigene
 * Komposition im Stil der Startseite: schwarz und weiss im Wechsel, die App in
 * lesbaren Ausschnitten (components/start/AppBlick.tsx), der Coach in seinen
 * eigenen Worten (components/Telegram.tsx). Zwei Haelften stehen nie zweimal
 * hintereinander gleich herum.
 *
 * Ein Abschnitt in der Textdatei, der hier keinen Platz hat, bricht den Bau.
 */
export default function FunktionenSeite() {
  const { kopf, text } = inhalt("funktionen.md");
  const { teile } = abschnitte(text);
  const gezeigt = ["Trainingsplan", "Der Coach", "Analyse", "Morgennachricht", "Ernährung", "Überlastung", "Gesundheit und Krankheit", "Athletinnen", "Kalender"];
  if (teile.map((t) => t.titel).join("|") !== gezeigt.join("|")) throw new Error(`Abschnitte in content/funktionen.md passen nicht zu /funktionen: ${teile.map((t) => t.titel).join(", ")}`);
  const [plan, coach, analyse, morgen, ernaehrung, last, krank, athletinnen, kalender] = teile;
  return (
    <>
      <Brotkrumen pfad="/funktionen" />
      <UnterseiteKopf kopf={kopf} foto="funktionen" />

      <nav aria-label="Bereiche" className="raum">
        <ul className="breit hebe saetze">
          {teile.map((t) => (
            <li key={t.titel}>
              <a href={`#${slug(t.titel)}`}>{t.titel}</a>
            </li>
          ))}
        </ul>
      </nav>

      <section id={slug(plan.titel)} className="raum hell scroll-mt-16">
        <div className="breit">
          <Titel text={plan.titel} gross />
          <div className="hebe mt-8 sm:mt-12">
            <AppBlick
              name="plan-woche"
              quer={[6, 8, 1188, 652]}
              hoch={[512, 52, 344, 172]}
              className="blick-breit"
              alt="Zwei Wochen als Band: je Tag ein Block, so hoch wie die Einheit lang ist, mit Ruhetag, Intervallen, Rennrad, Wettkampf und Longrun; fixe Termine sind als vereinbart markiert"
            />
          </div>
          <div className="hebe">
            <Markdown text={plan.text} className="spalten" />
          </div>
        </div>
      </section>

      <section id={slug(coach.titel)} className="haelften scroll-mt-16">
        <div className="haelfte">
          <Titel text={coach.titel} gross />
          <div className="hebe mt-6 sm:mt-10">
            <Markdown text={coach.text} />
          </div>
        </div>
        <div className="haelfte hell">
          <Telegram nachrichten={TURNIER} hinweis="Aus dem Chat des Demo-Kontos." />
        </div>
      </section>

      <section id={slug(analyse.titel)} className="raum scroll-mt-16">
        <div className="breit">
          <Titel text={analyse.titel} gross />
          <div className="hebe achse mt-8 sm:mt-10">
            <Markdown text={analyse.text} />
          </div>
          <div className="hebe mt-10 sm:mt-16">
            <AppBlick
              name="analyse-last"
              quer={[6, 205, 1188, 470]}
              hoch={[700, 208, 480, 380]}
              voll
              alt="Die Trainingslast über zwölf Wochen: Fitness, Ermüdung und Form als Linien über den Tageslasten, mit Legende"
            />
          </div>
        </div>
      </section>

      <section id={slug(morgen.titel)} className="haelften haelften-gedreht scroll-mt-16">
        <div className="haelfte hell">
          <Titel text={morgen.titel} />
          <div className="hebe">
            <Markdown text={morgen.text} />
          </div>
        </div>
        <div className="haelfte">
          <Telegram nachrichten={MORGEN} hinweis="Die Morgennachricht des Demo-Kontos, wie sie ankommt." />
        </div>
      </section>

      <section id={slug(ernaehrung.titel)} className="raum hell scroll-mt-16">
        <div className="breit anschnitt">
          <div>
            <Titel text={ernaehrung.titel} gross />
            <div className="hebe mt-6 sm:mt-10">
              <Markdown text={ernaehrung.text} />
            </div>
          </div>
          <div>
            <AppBlick
              name="ernaehrung-heute"
              quer={[6, 155, 598, 335]}
              hoch={[6, 155, 470, 330]}
              alt="Heute erfasst: 1'460 von 2'650 Kalorien, dazu die Kohlenhydrate, darunter drei Mahlzeiten, zwei davon per Foto und eine im Chat erfasst"
            />
          </div>
        </div>
      </section>

      <section id={slug(last.titel)} className="raum scroll-mt-16">
        <div className="breit">
          <Titel text={last.titel} gross />
          <div className="hebe mt-8 sm:mt-12">
            <AppBlick
              name="analyse-heute"
              quer={[6, 134, 1188, 462]}
              hoch={[800, 134, 394, 200]}
              className="blick-breit"
              alt="Drei Urteile aus den Daten: Abweichung von der eigenen Norm, Verletzungsrisiko und Belastungs-Balance aus Load Ratio und Rampe"
            />
          </div>
          <div className="hebe">
            <Markdown text={last.text} className="spalten" />
          </div>
        </div>
      </section>

      <section id={slug(krank.titel)} className="haelften scroll-mt-16">
        <div className="haelfte hell">
          <Titel text={krank.titel} />
          <div className="hebe">
            <Markdown text={krank.text} />
          </div>
        </div>
        <div className="haelfte">
          <Telegram nachrichten={KRANKHEIT} hinweis="Nachgestellt. Die Regel dahinter rechnet die App, nicht das Modell." />
        </div>
      </section>

      {/* Zwei Einstellungen nebeneinander: beide gibst du selbst frei. */}
      <div className="haelften">
        <section id={slug(athletinnen.titel)} className="haelfte haelfte-oben">
          <Titel text={athletinnen.titel} />
          <div className="hebe">
            <Markdown text={athletinnen.text} />
          </div>
          <div className="hebe mt-10">
            <AppBlick
              name="profil-zyklus"
              quer={[30, 62, 720, 194]}
              hoch={[30, 60, 230, 46]}
              voll
              alt="Die Einstellung auf der Profilseite: Zyklusdaten einbeziehen, mit dem Hinweis, was damit nicht gemacht wird und dass ein Widerruf die Daten löscht"
            />
          </div>
        </section>
        <section id={slug(kalender.titel)} className="haelfte haelfte-oben hell">
          <Titel text={kalender.titel} />
          <div className="hebe">
            <Markdown text={kalender.text} />
          </div>
          <div className="hebe mt-10">
            <AppBlick
              name="kalender-freigaben"
              quer={[420, 58, 690, 194]}
              hoch={[422, 60, 336, 66]}
              voll
              alt="Ein Kalender-Abo mit vier Schaltern: der Coach darf ihn sehen, Titel und Ort mitschicken, als Wettkampfkalender einstufen, Trainings hineinschreiben"
            />
          </div>
        </section>
      </div>
    </>
  );
}
