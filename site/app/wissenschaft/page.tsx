import type { Metadata } from "next";
import Link from "next/link";
import { Fragment } from "react";
import Bild from "@/components/Bild";
import DieselbeZahl from "@/components/DieselbeZahl";
import Datenfluss from "@/components/grafik/Datenfluss";
import Regelkette from "@/components/grafik/Regelkette";
import Grundsaetze from "@/components/Grundsaetze";
import Knopf from "@/components/Knopf";
import Markdown from "@/components/Markdown";
import Quellen from "@/components/Quellen";
import { UnterseiteKopf, unterseiteMetadata } from "@/components/Unterseite";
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
  return (
    <>
      <Brotkrumen pfad="/wissenschaft" />
      <UnterseiteKopf kopf={kopf} foto="wissenschaft" />
      <div className="mx-auto w-full max-w-[1280px] px-5 pb-8 pt-6 sm:px-8 sm:pt-10">
        {teile.map((t, i) => (
          <Fragment key={t.titel}>
            <section id={slug(t.titel)} className={["scroll-mt-24 py-12", i > 0 ? "border-t border-linie" : ""].join(" ")}>
              <div className="hebe md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:gap-14">
                <h2 className="max-w-[20ch] text-[26px] font-extrabold leading-[1.1] tracking-[-0.025em] text-tinte sm:text-[32px]">{t.titel}</h2>
                <div className="mt-5 md:mt-0">
                  <Markdown text={t.text} />
                </div>
              </div>
              {/* Der Datenfluss unter dem ersten Abschnitt, in voller Breite — fuenf Kaesten nebeneinander */}
              {i === 0 && <Datenfluss className="mt-12" />}
            </section>
            {/* Die Grundsaetze mit ihren Studien direkt nach der Grundlage: erst die Haltung, dann die Belege */}
            {i === 0 && (
              <section id="grundsaetze" aria-labelledby="grundsaetze-titel" className="scroll-mt-24 border-t border-linie py-12">
                <header className="hebe mb-10 max-w-[64ch]">
                  <h2 id="grundsaetze-titel" className="max-w-[24ch] text-[26px] font-extrabold leading-[1.1] tracking-[-0.025em] text-tinte sm:text-[32px]">
                    {grundsaetze.kopf.titel}
                  </h2>
                  {grundsaetze.kopf.untertitel && <p className="mt-4 max-w-[62ch] text-[17px] leading-[1.55] text-grau">{grundsaetze.kopf.untertitel}</p>}
                  <p className="mt-3 text-[15px]">
                    <a href="#quellen" className="link text-akzent">
                      Alle Quellen im Verzeichnis
                    </a>
                  </p>
                </header>
                <Grundsaetze liste={liste} />
              </section>
            )}
          </Fragment>
        ))}
        {/*
          Drei Dinge, die ein Chatbot mit deinen Daten nicht kann — bis zum
          01.12.2026 der lange Nacht-Abschnitt der Startseite, seither hier,
          mit seinen drei Beweisen: die Regel auf ihrem Weg, dieselbe Zahl an
          zwei Orten, der Coach, der den Plan aendert.
        */}
        {unterschiede.length > 0 && (
          <section id="was-ein-chatbot-nicht-kann" aria-labelledby="chatbot-titel" className="scroll-mt-24 border-t border-linie py-12">
            <h2 id="chatbot-titel" className="hebe max-w-[28ch] text-[26px] font-extrabold leading-[1.1] tracking-[-0.025em] text-tinte sm:text-[32px]">
              {unterschiedeKopf.titel}
            </h2>
            <div className="mt-10 space-y-14">
              {unterschiede[0] && (
                <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start lg:gap-14">
                  <div className="hebe">
                    <h3 className="titel-block max-w-[24ch] text-tinte">{unterschiede[0].titel}</h3>
                    <div className="mt-3">
                      <Markdown text={unterschiede[0].text} />
                    </div>
                  </div>
                  <Regelkette className="self-start" />
                </div>
              )}
              {unterschiede[1] && (
                <div>
                  <div className="hebe max-w-[62ch]">
                    <h3 className="titel-block max-w-[24ch] text-tinte">{unterschiede[1].titel}</h3>
                    <div className="mt-3">
                      <Markdown text={unterschiede[1].text} />
                    </div>
                  </div>
                  <DieselbeZahl className="mt-8" nebeneinander />
                </div>
              )}
              {unterschiede[2] && (
                <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-center lg:gap-14">
                  <div className="hebe">
                    <h3 className="titel-block max-w-[24ch] text-tinte">{unterschiede[2].titel}</h3>
                    <div className="mt-3">
                      <Markdown text={unterschiede[2].text} />
                    </div>
                  </div>
                  <Bild
                    name="chat-planaenderung"
                    schwebt
                    alt="Ein Chat-Ausschnitt: das Turnier am Samstag ist dazugekommen, der Coach trägt es ein, legt die Radtour auf Freitag und kürzt den Longrun am Sonntag"
                    className="hebe"
                  />
                </div>
              )}
            </div>
          </section>
        )}
        <section id="quellen" aria-labelledby="quellen-titel" className="scroll-mt-24 border-t border-linie py-12">
          <div className="hebe md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:gap-14">
            <div>
              <h2 id="quellen-titel" className="max-w-[20ch] text-[26px] font-extrabold leading-[1.1] tracking-[-0.025em] text-tinte sm:text-[32px]">
                {quellen.titel}
              </h2>
              {quellen.untertitel && <p className="mt-4 max-w-[46ch] text-[17px] leading-[1.55] text-grau">{quellen.untertitel}</p>}
              <p className="mt-3 text-[14px] text-grau">Abgeglichen am {stand}.</p>
            </div>
            <div className="mt-8 md:mt-0">
              <Quellen gruppen={QUELLEN_GRUPPEN} />
            </div>
          </div>
        </section>
        {artikel.length > 0 && (
          <section id="artikel" aria-labelledby="artikel-titel" className="scroll-mt-24 border-t border-linie py-12">
            <div className="hebe md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:gap-14">
              <h2 id="artikel-titel" className="max-w-[20ch] text-[26px] font-extrabold leading-[1.1] tracking-[-0.025em] text-tinte sm:text-[32px]">
                Zum Weiterlesen
              </h2>
              <div className="mt-5 space-y-7 md:mt-0">
                <p className="max-w-[62ch] text-[17px] leading-[1.55] text-grau">
                  Einzelne Themen dieser Seite, ausgeführt für das eigene Training.
                </p>
                <ul className="space-y-5 border-t border-linie pt-5">
                  {artikel.map((a) => (
                    <li key={a.slug}>
                      <Link href={`/wissen/${a.slug}`} className="link text-[18px] font-bold leading-snug text-tinte">
                        {a.titel}
                      </Link>
                    </li>
                  ))}
                </ul>
                <Knopf href="/wissen" art="leise">
                  Alle Artikel
                </Knopf>
              </div>
            </div>
          </section>
        )}
      </div>
    </>
  );
}
