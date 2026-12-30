import type { Metadata } from "next";
import Link from "next/link";
import ArtikelKarten from "@/components/ArtikelKarten";
import DieselbeZahl from "@/components/DieselbeZahl";
import Datenfluss from "@/components/grafik/Datenfluss";
import Regelkette from "@/components/grafik/Regelkette";
import Grundsaetze from "@/components/Grundsaetze";
import Markdown from "@/components/Markdown";
import Quellen from "@/components/Quellen";
import Reihe from "@/components/Reihe";
import Telegram from "@/components/Telegram";
import { UnterseiteKopf, unterseiteMetadata } from "@/components/Unterseite";
import { TURNIER } from "@/lib/demoTag";
import { grundsaetzeAus } from "@/lib/grundsaetze";
import { inhalt } from "@/lib/inhalte";
import { abschnitte } from "@/lib/kopf";
import { slug } from "@/lib/slug";
import { neusteArtikel } from "@/lib/wissen";
import { QUELLEN_GRUPPEN, QUELLEN_STAND } from "@/lib/quellen";
import { Brotkrumen } from "@/components/Strukturdaten";

export function generateMetadata(): Metadata {
  return unterseiteMetadata("wissenschaft.md", "/wissenschaft");
}

/**
 * Die Methode erklaert: was gerechnet wird, was das Modell darf. Die
 * Trainingsgrundlagen selbst sind intern (seit 13.10.2026, siehe
 * web/lib/internesWissen.ts) — diese Seite nennt sie nicht, auch nicht ihre
 * Nummern oder ihren Aufbau. Nach dem ersten Abschnitt der Datenfluss.
 *
 * Danach die Grundsaetze mit ihren Studien (content/grundsaetze.md, seit
 * 18.10.2026, Entscheid Fynn): WAS und WARUM in eigenen Worten, mit Autor,
 * Jahr und Zeitschrift — die Schwellen und die Planungslogik bleiben intern.
 *
 * Dann das Quellenverzeichnis (lib/quellen.ts, seit 20.10.2026): alle Studien
 * und Bücher, auf die sich der Plan stützt, je mit Link — nur die Angaben,
 * nie wofür Sniixx sie braucht.
 *
 * Am Ende die neusten Artikel (hoechstens fuenf) und der Weg zu allen unter
 * /wissen. Ohne Artikel kein Abschnitt.
 */
export default function WissenschaftSeite() {
  const { kopf, text } = inhalt("wissenschaft.md");
  const { teile } = abschnitte(text);
  const grundsaetze = inhalt("grundsaetze.md");
  const liste = grundsaetzeAus(abschnitte(grundsaetze.text).teile);
  const artikel = neusteArtikel(5);
  const quellen = inhalt("quellen.md").kopf;
  const unterschiedeDatei = inhalt("start/unterschiede.md");
  const unterschiedeKopf = unterschiedeDatei.kopf;
  const unterschiede = abschnitte(unterschiedeDatei.text).teile;
  const stand = new Date(`${QUELLEN_STAND}T12:00:00Z`).toLocaleDateString("de-CH", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Zurich" });
  const [grundlage, ...rest] = teile;
  // Was das Modell darf und was nicht, steht als weisse und schwarze Haelfte nebeneinander.
  const darf = rest.find((t) => t.titel === "Was das Modell darf");
  const darfNicht = rest.find((t) => t.titel === "Was es nicht darf");
  if (!grundlage || !darf || !darfNicht) throw new Error("content/wissenschaft.md: ein Abschnitt fehlt (Grundlage, „Was das Modell darf“ oder „Was es nicht darf“).");
  const vorher = rest.slice(0, rest.indexOf(darf));
  const nachher = rest.slice(rest.indexOf(darfNicht) + 1);
  return (
    <>
      <Brotkrumen pfad="/wissenschaft" />
      <UnterseiteKopf kopf={kopf} foto="wissenschaft" />

      <div className="raum hell">
        <div className="breit">
          <Reihe id={slug(grundlage.titel)} titel={grundlage.titel} text={grundlage.text} />
        </div>
      </div>
      {/* Der Datenfluss nach dem ersten Abschnitt, als Treppe ueber die volle Breite. */}
      <Datenfluss />

      {/* Die Grundsaetze mit ihren Studien direkt nach der Grundlage: erst die Haltung, dann die Belege */}
      <section id="grundsaetze" aria-labelledby="grundsaetze-titel" className="raum scroll-mt-16">
        <header className="breit raum-kopf">
          <h2 id="grundsaetze-titel" className="hebe titel-riese">
            {grundsaetze.kopf.titel}
          </h2>
          <div className="hebe">
            {grundsaetze.kopf.untertitel && <p>{grundsaetze.kopf.untertitel}</p>}
            <a href="#quellen" className="weg">
              Alle Quellen im Verzeichnis
            </a>
          </div>
        </header>
        <div className="breit">
          <Grundsaetze liste={liste} />
        </div>
      </section>

      {vorher.length > 0 && (
        <div className="raum hell">
          <div className="breit">
            {vorher.map((t) => (
              <Reihe key={t.titel} id={slug(t.titel)} titel={t.titel} text={t.text} />
            ))}
          </div>
        </div>
      )}
      <div className="haelften">
        {[darf, darfNicht].map((t, i) => (
          <section key={t.titel} id={slug(t.titel)} className={i === 0 ? "haelfte haelfte-oben hell" : "haelfte haelfte-oben"}>
            <h2 className="hebe titel-reihe">{t.titel}</h2>
            <div className="hebe">
              <Markdown text={t.text} />
            </div>
          </section>
        ))}
      </div>
      {nachher.length > 0 && (
        <div className="raum hell">
          <div className="breit">
            {nachher.map((t) => (
              <Reihe key={t.titel} id={slug(t.titel)} titel={t.titel} text={t.text} />
            ))}
          </div>
        </div>
      )}

      {/*
        Drei Dinge, die ein Chatbot mit deinen Daten nicht kann — bis zum
        01.12.2026 der lange Nacht-Abschnitt der Startseite, seither hier,
        mit seinen drei Beweisen: die Regel auf ihrem Weg, dieselbe Zahl an
        zwei Orten, der Coach, der den Plan aendert.
      */}
      {unterschiede.length > 0 && (
        <section id="was-ein-chatbot-nicht-kann" aria-labelledby="chatbot-titel" className="scroll-mt-16">
          <div className="raum">
            <div className="breit">
              <h2 id="chatbot-titel" className="hebe titel-riese">
                {unterschiedeKopf.titel}
              </h2>
              {unterschiede[0] && <Unterschied titel={unterschiede[0].titel} text={unterschiede[0].text} />}
            </div>
          </div>
          <Regelkette />
          {unterschiede[1] && (
            <div className="raum hell">
              <div className="breit">
                <Unterschied titel={unterschiede[1].titel} text={unterschiede[1].text} oben />
                <div className="mt-10 sm:mt-16">
                  <DieselbeZahl />
                </div>
              </div>
            </div>
          )}
          {unterschiede[2] && (
            <div className="haelften">
              <div className="haelfte">
                <h3 className="hebe titel-reihe">{unterschiede[2].titel}</h3>
                <div className="hebe">
                  <Markdown text={unterschiede[2].text} />
                </div>
              </div>
              <div className="haelfte hell">
                <Telegram nachrichten={TURNIER} hinweis="Aus dem Chat des Demo-Kontos." />
              </div>
            </div>
          )}
        </section>
      )}

      <section id="quellen" aria-labelledby="quellen-titel" className="raum scroll-mt-16">
        <header className="breit raum-kopf">
          <h2 id="quellen-titel" className="hebe titel-riese">
            {quellen.titel}
          </h2>
          <div className="hebe">
            {quellen.untertitel && <p>{quellen.untertitel}</p>}
            <p className="mt-3 text-[15px] text-grau">Abgeglichen am {stand}.</p>
          </div>
        </header>
        <div className="breit">
          <Quellen gruppen={QUELLEN_GRUPPEN} />
        </div>
      </section>

      {artikel.length > 0 && (
        <section id="artikel" aria-labelledby="artikel-titel" className="raum hell scroll-mt-16">
          <header className="breit raum-kopf">
            <h2 id="artikel-titel" className="hebe titel-riese">
              Zum Weiterlesen
            </h2>
            <div className="hebe">
              <p>Einzelne Themen dieser Seite, ausgeführt für das eigene Training.</p>
              <Link href="/wissen" className="weg">
                Alle Artikel
              </Link>
            </div>
          </header>
          <ArtikelKarten liste={artikel} ebene={3} lamellen />
        </section>
      )}
    </>
  );
}

/** Einer der drei Unterschiede: der Titel links, der Text auf der Achse. */
function Unterschied({ titel, text, oben = false }: { titel: string; text: string; oben?: boolean }) {
  return (
    <div className={oben ? "reihe" : "reihe mt-10 sm:mt-16"}>
      <h3 className="hebe titel-reihe">{titel}</h3>
      <div className="hebe">
        <Markdown text={text} />
      </div>
    </div>
  );
}
