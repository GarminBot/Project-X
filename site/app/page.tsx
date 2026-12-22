import type { Metadata } from "next";
import Link from "next/link";
import Abschnitt from "@/components/Abschnitt";
import ArtikelKarten from "@/components/ArtikelKarten";
import Einrichtung from "@/components/Einrichtung";
import Faq from "@/components/Faq";
import Film from "@/components/Film";
import Bild from "@/components/Bild";
import KiBild from "@/components/KiBild";
import Knopf from "@/components/Knopf";
import BewertungsHinweis from "@/components/BewertungsHinweis";
import { leseBewertungen, zeigeBewertungen } from "@/lib/bewertungen";
import InstagramReihe from "@/components/InstagramReihe";
import { leseInstagram, START_HOECHSTENS, zeigeInstagram } from "@/lib/instagram";
import FuerWen from "@/components/start/FuerWen";
import Held from "@/components/start/Held";
import Schluss from "@/components/start/Schluss";
import Schritte from "@/components/start/Schritte";
import Stimmen from "@/components/start/Stimmen";
import Tag from "@/components/start/Tag";
import Woche from "@/components/start/Woche";
import UspLeiste from "@/components/UspLeiste";
import Vergleich from "@/components/Vergleich";
import { kanonisch, registrierenUrl } from "@/lib/app";
import { startFragen } from "@/lib/faq";
import { FILM } from "@/lib/film";
import { inhalt } from "@/lib/inhalte";
import { abschnitte } from "@/lib/kopf";
import { alsJsonLd, strukturdaten, vorschau } from "@/lib/metadaten";
import { startArtikel } from "@/lib/wissen";
import { PLATZHALTER, ZAHLEN } from "@/lib/zahlen";

/**
 * Die Startseite der Testwebsite, zweite Fassung (22.12.2026; Fynn zur ersten:
 * „das ist noch zusehr wie die alte. mach komplett neu“, „vielleicht auch mit
 * weissem hintergrund? ich finde aber schwarz cool“). Der Gedanke: Schwarz ist
 * der Rebell, also du. Weiss ist der Wissenschaftler, also der Coach. Die
 * Seite ist in der Mitte zerschnitten, und an dieser Achse kehrt sich alles um.
 *
 * Reihenfolge: Hero mit dem Schnitt — der starre Plan bricht (die Woche) —
 * sechs Punkte, „Funktioniert mit“ und die App auf dem Handy — ein Tag, zwei
 * Seiten — fuer wen und Sportarten — warum du dem Plan trauen kannst — Film —
 * vier Schritte — Bewertungen — warum nicht gratis, mit dem persoenlichen Coach
 * zum Aufklappen und der persoenlichen Einrichtung — Fragen — Aus dem Wissen — Schluss mit Preis.
 *
 * Die Klasse .start schaltet auch die Kopfzeile um: in der Mitte geschnitten,
 * mit dem Menue als ganze Flaeche (globals.css). Die Unterseiten bleiben, wie
 * sie waren, bis Fynn sie freigibt.
 *
 * KEIN TEAM: Fynn und Erich stehen nicht auf der Startseite, weder Name noch
 * Foto (Auftrag vom 22.12.2026, tests/team.test.mjs). Wer dahinter steht,
 * sagt /ueber.
 *
 * Jeder Abschnitt ist eine Markdown-Datei unter content/start/ (Preise und
 * FAQ kommen aus den Dateien der Unterseiten — eine Quelle). Die Bausteine,
 * die es nur hier gibt, liegen in components/start/, alles Aussehen in
 * globals.css.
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
 * Die drei Punkte „Warum du dem Plan trauen kannst“ (content/start/fakten.md)
 * und wohin jede fuehrt. Ein Titel ohne Ziel bricht den Bau, statt ohne Weg
 * dazustehen.
 */
const VERTRAUEN_LINKS: Record<string, { href: string; text: string }> = {
  "Gerechnet, nicht geraten": { href: "/wissenschaft", text: "Zur Wissenschaft" },
  "Chat und App sagen dasselbe": { href: "/wissenschaft#was-ein-chatbot-nicht-kann", text: "So hängt es zusammen" },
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
  const gratis = inhalt("start/gratis.md").kopf;
  const hero = inhalt("start/hero.md").kopf;
  const fakten = inhalt("start/fakten.md");
  const bewertungen = leseBewertungen();
  const bewertungenKopf = inhalt("start/bewertungen.md").kopf;
  const instagram = leseInstagram();
  const instagramKopf = inhalt("instagram.md").kopf;
  const wissen = inhalt("start/wissen.md").kopf;
  const artikel = startArtikel(wissen.zuerst);
  const film = inhalt("start/film.md").kopf;
  const knopf = hero.knopf || `${ZAHLEN.probezeit_tage} Tage kostenlos testen`;
  // „Sniixx in 68 Sekunden.": die Zahl steht so gross wie der Film daneben.
  const [vorZahl, nachZahl] = film.titel.split(String(FILM.sekunden));
  if (nachZahl === undefined) throw new Error(`content/start/film.md: der Titel nennt nicht ${FILM.sekunden} Sekunden (lib/film.ts).`);

  return (
    <div className="start">
      {/*
        Strukturierte Daten fuer die Suche (lib/metadaten.ts): Seitenname,
        Organisation, die App mit Preisen und Bewertungen. Kein ausfuehrbares Skript — scripts/ohne-js.mjs laesst
        genau diese Form stehen, solange sie gueltiges JSON ist.
      */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: alsJsonLd(strukturdaten()) }} />

      {/* 1. Hero: eine Laeuferin, zwei Welten, ein Schnitt (components/start/Held.tsx). */}
      <Held />

      {/* 2. Der starre Plan bricht, Sniixx rechnet neu (components/start/Woche.tsx). */}
      <Woche />

      {/* 3. Was Sniixx fuer dich tut — sechs Punkte als ein grosser Satz (components/UspLeiste.tsx). */}
      <section className="hell punkte">
        <h2 className="sr-only">{usp.kicker || "Was Sniixx für dich tut"}</h2>
        <UspLeiste />
        {/*
          Funktioniert mit … — was sich heute verbinden laesst, aus der App
          (web/lib/geraeteStand.ts ueber lib/zahlen.ts), nie getippt. Nur, was
          verfuegbar ist (Entscheid 18.10.2026); was bald kommt, nennt /geraete.
        */}
        <div className="verbunden">
          <p>
            <span className="font-semibold text-tinte">Funktioniert mit</span> {`${PLATZHALTER.geraete_verfuegbar}.`}{" "}
            <Link href="/geraete" className="link inline-block whitespace-nowrap font-semibold text-tinte">
              Alle Geräte
            </Link>
          </p>
          {/* Die App selbst, bevor irgendetwas erklaert wird: sonst sieht man erst im Film, was man da testet. */}
          <div className="buehne">
            <div className="lamelle">
              <KiBild name="handgelenk" sizes="(min-width: 768px) 60vw, 100vw" />
            </div>
            <Bild
              name="dashboard-handy"
              rahmen="handy"
              alt="Das Dashboard der App auf dem Handy: Guten Abend Mara, der Morgenlauf ist erledigt, heute Abend noch Lauftreff um 19:00. Darunter die Bereitschaft, 74 von 100, und der Tagesablauf."
            />
          </div>
        </div>
      </section>

      {/* 4. Ein Tag in zwei Haelften: links du, rechts der Coach (components/start/Tag.tsx). */}
      <Tag />

      {/* 5. Fuer wen: drei Stufen, dann die Sportarten als Lamellen — jede fuehrt auf ihre Seite (components/start/FuerWen.tsx). */}
      <FuerWen knopf={knopf} />

      {/* 6. Warum du dem Plan trauen kannst — klein wie Fussnoten, je ein Weg zur Langfassung. */}
      <section id="vertrauen" className="hell belegt">
        <div className="breit">
          <h2 className="titel-block">{fakten.kopf.titel}</h2>
          <ul>
            {abschnitte(fakten.text).teile.map((f) => {
              const l = vertrauenLink(f.titel);
              return (
                <li key={f.titel}>
                  <h3>{f.titel}</h3>
                  <p>{f.text}</p>
                  <Link href={l.href} className="link inline-block py-2 font-semibold text-tinte">
                    {l.text}
                  </Link>
                </li>
              );
            })}
          </ul>
          {fakten.kopf.hinweis && <p>{fakten.kopf.hinweis}</p>}
        </div>
      </section>

      {/* 7. Der Film — klein, wie Fynn ihn wollte (components/Film.tsx), daneben seine Laenge in voller Hoehe. */}
      <section id="film" className="kino">
        <div className="breit">
          <div>
            <h2 className="hebe">
              {vorZahl}
              <span>{FILM.sekunden}</span>
              {nachZahl}
            </h2>
            <p className="hebe">{film.untertitel}</p>
          </div>
          <Film className="hebe" />
        </div>
      </section>

      {/* 8. Vier Schritte, eine Treppe aus dem Schwarz ins Weiss. */}
      <Schritte knopf={knopf} />

      {/*
        9. Bewertungen — nach zwei Wochen gefragt, der Schnitt ueber alle,
        einzeln nur mit Zustimmung und Freigabe (site/lib/bewertungen.ts). Die
        Stimmen gross, der Schnitt klein darunter. Unter drei Bewertungen kein
        Abschnitt.

        Darin die Instagram-Beitraege, in denen uns jemand markiert hat — die
        neusten vier, ab drei (site/lib/instagram.ts). Stehen die Bewertungen
        einmal nicht da, traegt die Reihe einen eigenen Abschnitt — ein Kopf
        „Das sagen die anderen.“ ueber Instagram-Bildern waere falsch.
      */}
      {zeigeBewertungen(bewertungen) ? (
        <Abschnitt id="bewertungen" titel={bewertungenKopf.titel} einleitung={bewertungenKopf.untertitel} hell>
          <Stimmen stand={bewertungen} hoechstens={6} />
          {zeigeInstagram(instagram) && (
            <div className="breit">
              <InstagramReihe stand={instagram} hoechstens={START_HOECHSTENS} />
            </div>
          )}
        </Abschnitt>
      ) : (
        zeigeInstagram(instagram) && (
          <Abschnitt id="instagram" titel={instagramKopf.allein_titel} hell>
            <div className="breit">
              <InstagramReihe stand={instagram} hoechstens={START_HOECHSTENS} allein />
            </div>
          </Abschnitt>
        )
      )}

      {/*
        10. Warum nicht gratis — die Frage, die sich fast alle stellen (seit dem
        22.12.2026). Sie sagt auch, wann gratis reicht. Der Vergleich mit dem
        persoenlichen Coach (Wunsch des Inhabers, 18.10.2026) steht darunter zum
        Aufklappen: mit 25 hat kaum jemand einen, den er ersetzen koennte.
      */}
      <Abschnitt id="vergleich" titel={gratis.titel} einleitung={gratis.untertitel} weg={{ href: gratis.link_ziel, text: gratis.link }}>
        <Vergleich datei="start/gratis.md" />
        <div className="breit hebe probe">
          <p>{gratis.probe}</p>
          <Knopf href={registrierenUrl()}>{knopf}</Knopf>
        </div>
        <details className="frage gegen-coach">
          <summary>
            <span>{vergleich.titel}</span>
            <span aria-hidden="true" className="plus shrink-0 text-akzent">
              +
            </span>
          </summary>
          <p>{vergleich.untertitel}</p>
          <Vergleich datei="start/vergleich.md" still />
        </details>
        <Einrichtung zeile />
      </Abschnitt>

      {/* 11. FAQ, die acht haeufigsten */}
      <section id="fragen" className="raum hell">
        <header className="breit raum-kopf">
          <h2 className="hebe titel-riese">Noch Fragen?</h2>
          <div className="hebe">
            <p>Die acht häufigsten. Alle weiteren, nach Gruppen geordnet, auf einer eigenen Seite.</p>
            <Link href="/faq" className="weg">
              Alle Fragen
            </Link>
          </div>
        </header>
        <div className="breit hebe">
          <Faq fragen={startFragen()} />
        </div>
      </section>

      {/* 12. Aus dem Wissen: Joggen zuerst, dann die neusten zwei Artikel mit ihrem Foto. Ohne Artikel kein Abschnitt. */}
      {artikel.length > 0 && (
        <Abschnitt id="wissen" titel={wissen.titel} vorweg={wissen.kicker} einleitung={wissen.untertitel} weg={{ href: "/wissen", text: wissen.link || "Alle Artikel" }}>
          <ArtikelKarten liste={artikel} ebene={3} lamellen />
        </Abschnitt>
      )}

      {/* 13. Schluss: der Schnitt noch einmal, daneben der Preis und der eine Knopf (components/start/Schluss.tsx). */}
      <Schluss knopf={knopf} />

      {/* Das Siegel unten rechts (components/BewertungsHinweis.tsx), ab drei
          Bewertungen wie der Abschnitt. Am Ende der Seite: mit der Tastatur
          kommt es nach dem Inhalt, nicht vor dem Hero. */}
      {zeigeBewertungen(bewertungen) && <BewertungsHinweis stand={bewertungen} />}
    </div>
  );
}
