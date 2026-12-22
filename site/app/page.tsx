import type { Metadata } from "next";
import Link from "next/link";
import Abschnitt from "@/components/Abschnitt";
import ArtikelKarten from "@/components/ArtikelKarten";
import Einrichtung from "@/components/Einrichtung";
import Etikett from "@/components/Etikett";
import Faq from "@/components/Faq";
import Film from "@/components/Film";
import Knopf from "@/components/Knopf";
import Beispielwoche from "@/components/grafik/Beispielwoche";
import Sportarten from "@/components/grafik/Sportarten";
import Markdown from "@/components/Markdown";
import BewertungenAbschnitt from "@/components/Bewertungen";
import BewertungsHinweis from "@/components/BewertungsHinweis";
import { leseBewertungen, zeigeBewertungen } from "@/lib/bewertungen";
import InstagramReihe from "@/components/InstagramReihe";
import { leseInstagram, START_HOECHSTENS, zeigeInstagram } from "@/lib/instagram";
import Held from "@/components/start/Held";
import Laufband from "@/components/start/Laufband";
import Reiter from "@/components/start/Reiter";
import Schluss from "@/components/start/Schluss";
import Schritte from "@/components/start/Schritte";
import Umbau from "@/components/start/Umbau";
import Verben from "@/components/start/Verben";
import UspLeiste from "@/components/UspLeiste";
import Vergleich from "@/components/Vergleich";
import { kanonisch } from "@/lib/app";
import { startFragen } from "@/lib/faq";
import { inhalt } from "@/lib/inhalte";
import { abschnitte } from "@/lib/kopf";
import { alsJsonLd, strukturdaten, vorschau } from "@/lib/metadaten";
import { SPORT_SEITE } from "@/lib/navigation";
import { neusteArtikel } from "@/lib/wissen";
import { PLATZHALTER, ZAHLEN } from "@/lib/zahlen";

/**
 * Die Startseite im Monster-Stil (Testwebsite, 22.12.2026; Vorlage
 * monster-erweitert.html im Zweig website-vorlage). Schwarz, weiss, wenig
 * Signalrot, ein Winkel. Laufen steht zuerst.
 *
 * Reihenfolge: Hero mit drei Bildern und „Funktioniert mit“ — sechs Punkte —
 * Sportarten — drei Verben — Umplanen mit der Beispielwoche — was der Coach
 * kann — Film — vier Schritte — Bewertungen — Vergleich mit der persoenlichen
 * Einrichtung — warum du dem Plan trauen kannst — Fragen — Aus dem Wissen —
 * Schluss mit Preis.
 *
 * KEIN TEAM: Fynn und Erich stehen nicht auf der Startseite, weder Name noch
 * Foto (Auftrag vom 22.12.2026, tests/team.test.mjs). Wer dahinter steht,
 * sagt /ueber.
 *
 * Jeder Abschnitt ist eine Markdown-Datei unter content/start/ (Preise und
 * FAQ kommen aus den Dateien der Unterseiten — eine Quelle). Die Bausteine,
 * die es nur hier gibt, liegen in components/start/, die Groessen und
 * Schraegen in globals.css.
 */
export function generateMetadata(): Metadata {
  const { kopf } = inhalt("start/hero.md");
  // Der Seitentitel hat ein eigenes Feld (seit 18.10.2026): die Ueberschrift darf
  // frei formuliert sein, der Titel fuer die Suche traegt "Trainingsplan".
  const seitentitel = kopf.seitentitel || kopf.titel;
  return {
    title: { absolute: seitentitel ? `Sniixx — ${seitentitel}` : "Sniixx" },
    description: kopf.beschreibung || kopf.untertitel || undefined,
    alternates: { canonical: kanonisch("/") },
    openGraph: vorschau("/"),
  };
}

/**
 * Die drei Karten „Warum du dem Plan trauen kannst“ (content/start/fakten.md)
 * und wohin jede fuehrt. Ein Titel ohne Ziel bricht den Bau, statt ohne Weg
 * dazustehen.
 */
const VERTRAUEN_LINKS: Record<string, { href: string; text: string }> = {
  "Regeln im Code": { href: "/wissenschaft", text: "Zur Wissenschaft" },
  "Eine Zahl, eine Quelle": { href: "/wissenschaft#was-ein-chatbot-nicht-kann", text: "So hängt es zusammen" },
  "Daten in Zürich": { href: "/datenschutz", text: "Zur Datenschutzerklärung" },
};

function vertrauenLink(titel: string) {
  const l = VERTRAUEN_LINKS[titel];
  if (!l) throw new Error(`Vertrauens-Karte ohne Link: ${titel} — in VERTRAUEN_LINKS (app/page.tsx) eintragen.`);
  return l;
}

export default function StartSeite() {
  const usp = inhalt("start/usp.md").kopf;
  const vergleich = inhalt("start/vergleich.md").kopf;
  const hero = inhalt("start/hero.md").kopf;
  const fakten = inhalt("start/fakten.md");
  const problem = inhalt("start/problem.md");
  const sportarten = inhalt("start/sportarten.md");
  const bewertungen = leseBewertungen();
  const bewertungenKopf = inhalt("start/bewertungen.md").kopf;
  const instagram = leseInstagram();
  const instagramKopf = inhalt("instagram.md").kopf;
  const wissen = inhalt("start/wissen.md").kopf;
  const neuste = neusteArtikel(3);
  const film = inhalt("start/film.md").kopf;
  const knopf = hero.knopf || `${ZAHLEN.probezeit_tage} Tage kostenlos testen`;

  return (
    <>
      {/*
        Strukturierte Daten fuer die Suche (lib/metadaten.ts): Seitenname,
        Organisation, die App mit Preisen und Bewertungen. Kein ausfuehrbares Skript — scripts/ohne-js.mjs laesst
        genau diese Form stehen, solange sie gueltiges JSON ist.
      */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: alsJsonLd(strukturdaten()) }} />

      {/* 1. Hero: drei Bilder, das erste mit dem Claim (components/start/Held.tsx). */}
      <Held />

      {/*
        1b. Funktioniert mit … — was sich heute verbinden laesst, aus der App
        (web/lib/geraeteStand.ts ueber lib/zahlen.ts), nie getippt. Nur, was
        verfuegbar ist (Entscheid 18.10.2026); was bald kommt, nennt /geraete.
      */}
      <section aria-label="Verbindungen">
        {/* Rechts Luft fuer das Bewertungssiegel, das beim Laden auf dieser Hoehe steht. */}
        <p className="breit py-5 text-[14px] lg:pr-[290px] leading-[1.5] text-grau">
          <span className="font-semibold text-tinte">Funktioniert mit</span> {`${PLATZHALTER.geraete_verfuegbar}.`}{" "}
          <Link href="/geraete" className="link -my-3 inline-block whitespace-nowrap py-3 font-semibold text-tinte">
            Alle Geräte
          </Link>
        </p>
      </section>

      {/* 2. Was Sniixx fuer dich tut — sechs Punkte, jeder fuehrt auf seine Unterseite (components/UspLeiste.tsx). */}
      <section className="breit pt-1">
        <h2 className="sr-only">{usp.kicker || "Was Sniixx für dich tut"}</h2>
        <UspLeiste />
      </section>

      {/* 3. Die Sportarten als Dosen — jede fuehrt auf ihre Seite, der Verweis darunter auf die Uebersicht. */}
      <section id="fuer-wen" className="mx-auto max-w-[1600px] pt-16 lg:pt-20">
        <Etikett>{sportarten.kopf.etikett}</Etikett>
        <Sportarten kopf={sportarten.kopf} className="mt-7 lg:mt-9" />
        <div className="hebe mt-3 flex flex-wrap items-end justify-between gap-x-12 gap-y-3 px-[var(--rand)] lg:mt-6">
          <div className="max-w-[78ch] text-[15px] leading-[1.5] text-grau [&_p]:text-[15px] [&_p]:text-grau">
            <p>
              <strong className="font-semibold text-tinte">{sportarten.kopf.titel}</strong> {sportarten.text}
            </p>
          </div>
          <Link href={SPORT_SEITE.pfad} className="weg">
            {sportarten.kopf.link || "Alle Sportarten ansehen"}
          </Link>
        </div>
      </section>

      {/* 4. Trainieren, verbinden, nachrechnen — drei grosse Fotos. */}
      <Verben />

      {/* 5. Das Leben kommt dazwischen: der Chat, darunter dieselbe Sache als Woche. */}
      <Umbau />
      <Abschnitt id="problem" kicker={problem.kopf.kicker} titel={problem.kopf.titel}>
        <div className="grid gap-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:gap-20">
          <div className="hebe [&_p]:text-[16px] lg:[&_p]:text-[17px]">
            <Markdown text={problem.text} />
          </div>
          <Beispielwoche className="self-start" />
        </div>
      </Abschnitt>

      {/* 6. Was der Coach kann: fuenf Reiter mit den Ansichten aus der App. */}
      <Reiter />
      <Laufband />

      {/* 7. Der Film, 68 Sekunden — quer ab 768 px, hoch darunter (components/Film.tsx). */}
      <Abschnitt id="film" kicker={film.kicker} titel={film.titel} einleitung={film.untertitel}>
        <Film className="hebe" />
      </Abschnitt>

      {/* 8. Vier Schritte. */}
      <Schritte />

      {/*
        9. Bewertungen — nach zwei Wochen gefragt, der Schnitt ueber alle,
        einzeln nur mit Zustimmung und Freigabe (site/lib/bewertungen.ts).
        Schnitt und Link in einer Zeile, darunter die neusten sechs. Unter drei
        Bewertungen kein Abschnitt.

        Darin die Instagram-Beitraege, in denen uns jemand markiert hat — die
        neusten vier, ab drei (site/lib/instagram.ts). Stehen die Bewertungen
        einmal nicht da, traegt die Reihe einen eigenen Abschnitt — ein Kopf
        „Nach zwei Wochen gefragt.“ ueber Instagram-Bildern waere falsch.
      */}
      {zeigeBewertungen(bewertungen) ? (
        <Abschnitt id="bewertungen" kicker={bewertungenKopf.kicker} titel={bewertungenKopf.titel} einleitung={bewertungenKopf.untertitel}>
          <BewertungenAbschnitt stand={bewertungen} hoechstens={6} alleLink kompakt />
          {zeigeInstagram(instagram) && <InstagramReihe stand={instagram} hoechstens={START_HOECHSTENS} />}
        </Abschnitt>
      ) : (
        zeigeInstagram(instagram) && (
          <Abschnitt id="instagram" kicker={instagramKopf.allein_kicker} titel={instagramKopf.allein_titel}>
            <InstagramReihe stand={instagram} hoechstens={START_HOECHSTENS} allein />
          </Abschnitt>
        )
      )}

      {/* 10. Persoenlicher Coach oder KI-Coach — sechs Zeilen, darunter die persoenliche Einrichtung als eine Zeile. */}
      <Abschnitt id="vergleich" kicker={vergleich.kicker} titel={vergleich.titel} einleitung={vergleich.untertitel} eng>
        <div className="space-y-6">
          <Vergleich />
          <Einrichtung zeile />
        </div>
      </Abschnitt>

      {/* 11. Warum du dem Plan trauen kannst — drei kurze Tafeln mit je einem Weg zur Langfassung. */}
      <Abschnitt id="vertrauen" titel={fakten.kopf.titel} eng>
        <ul className="staffel grid gap-[14px] sm:grid-cols-3">
          {abschnitte(fakten.text).teile.map((f) => {
            const l = vertrauenLink(f.titel);
            return (
              <li key={f.titel} className="hebe flex flex-col bg-nacht p-6 lg:p-8">
                <h3 className="titel-zeile text-tinte">{f.titel}</h3>
                <p className="mt-2 flex-1 text-[15px] leading-[1.5] text-grau">{f.text}</p>
                <Link href={l.href} className="link -mb-2 mt-3 self-start py-3 text-[14px] font-semibold text-tinte">
                  {l.text}
                </Link>
              </li>
            );
          })}
        </ul>
        {fakten.kopf.hinweis && <p className="hebe mt-5 max-w-[62ch] text-[15px] leading-[1.5] text-grau">{fakten.kopf.hinweis}</p>}
      </Abschnitt>

      {/* 12. FAQ, die acht haeufigsten */}
      <section id="fragen" className="breit abschnitt-eng">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,25rem)_minmax(0,1fr)] lg:gap-14">
          <div className="hebe lg:sticky lg:top-28 lg:self-start">
            <h2 className="titel-gross text-tinte">Noch Fragen?</h2>
            <p className="mt-4 max-w-[34ch] text-[16px] leading-[1.5] text-grau">Die acht häufigsten. Alle weiteren, nach Gruppen geordnet, auf einer eigenen Seite.</p>
            <div className="mt-6 pl-1.5">
              <Knopf href="/faq" art="leise">
                Alle Fragen
              </Knopf>
            </div>
          </div>
          <div className="hebe">
            <Faq fragen={startFragen()} />
          </div>
        </div>
      </section>

      {/*
        13. Aus dem Wissen: die neusten drei Artikel mit ihrem Foto. Ohne
        Artikel kein Abschnitt.
      */}
      {neuste.length > 0 && (
        <Abschnitt id="wissen" kicker={wissen.kicker} titel={wissen.titel} weg={{ href: "/wissen", text: wissen.link || "Alle Artikel" }}>
          <ArtikelKarten liste={neuste} ebene={3} gross />
        </Abschnitt>
      )}

      {/* 14. Schluss: das Panorama, der Preis, noch einmal der eine Knopf (components/start/Schluss.tsx). */}
      <Schluss knopf={knopf} />

      {/* Das Siegel unten rechts (components/BewertungsHinweis.tsx), ab drei
          Bewertungen wie der Abschnitt. Am Ende der Seite: mit der Tastatur
          kommt es nach dem Inhalt, nicht vor dem Hero. */}
      {zeigeBewertungen(bewertungen) && <BewertungsHinweis stand={bewertungen} />}
    </>
  );
}
