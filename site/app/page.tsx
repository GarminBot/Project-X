import type { Metadata } from "next";
import Link from "next/link";
import Abschnitt from "@/components/Abschnitt";
import ArtikelKarten from "@/components/ArtikelKarten";
import Bild from "@/components/Bild";
import Einrichtung from "@/components/Einrichtung";
import Faq from "@/components/Faq";
import Film from "@/components/Film";
import Foto from "@/components/Foto";
import Knopf from "@/components/Knopf";
import Beispielwoche from "@/components/grafik/Beispielwoche";
import Sportarten from "@/components/grafik/Sportarten";
import Markdown from "@/components/Markdown";
import Preise from "@/components/Preise";
import BewertungenAbschnitt from "@/components/Bewertungen";
import BewertungsHinweis from "@/components/BewertungsHinweis";
import { leseBewertungen, zeigeBewertungen } from "@/lib/bewertungen";
import InstagramReihe from "@/components/InstagramReihe";
import { leseInstagram, START_HOECHSTENS, zeigeInstagram } from "@/lib/instagram";
import TeamAbschnitt from "@/components/TeamAbschnitt";
import Telegram from "@/components/Telegram";
import UspLeiste from "@/components/UspLeiste";
import Vergleich from "@/components/Vergleich";
import { kanonisch, registrierenUrl } from "@/lib/app";
import { startFragen } from "@/lib/faq";
import { inhalt } from "@/lib/inhalte";
import { abschnitte } from "@/lib/kopf";
import { alsJsonLd, strukturdaten, vorschau } from "@/lib/metadaten";
import { MORGEN } from "@/lib/nachrichten";
import { SPORT_SEITE } from "@/lib/navigation";
import { neusteArtikel } from "@/lib/wissen";
import { PLATZHALTER, ZAHLEN } from "@/lib/zahlen";

/**
 * Die Startseite. Seit dem 01.12.2026 kurz (Fynn: „viel zu gross und viel zu
 * viel sachen drauf, mach es übersichtlicher“): vierzehn Abschnitte, keiner
 * doppelt, jeder kompakt. Vorher 19 Abschnitte und rund 31'700 px am Handy;
 * die Sechs Funktionen standen zweimal da, „Regeln im Code“ dreimal, die
 * Morgennachricht zweimal.
 *
 * Reihenfolge: Hero mit „Funktioniert mit“ — was Sniixx tut — Film —
 * Beispielwoche — vier Schritte mit der Morgennachricht — Bewertungen —
 * Vergleich mit der persoenlichen Einrichtung — Sportarten — Preise — warum
 * du dem Plan trauen kannst — Fragen — Team — Aus dem Wissen — Schluss.
 *
 * Was hier wegfiel, steht auf den Unterseiten: die Funktionen im Einzelnen
 * auf /funktionen, die Wissenschaft samt Datenfluss und die drei Unterschiede
 * zu einem Chatbot (Regelkette, dieselbe Zahl, der Coach aendert den Plan) auf
 * /wissenschaft, die Daten in der FAQ und der Datenschutzerklaerung.
 *
 * Jeder Abschnitt ist eine Markdown-Datei unter content/start/ (Preise, FAQ
 * und das Team kommen aus den Dateien der Unterseiten — eine Quelle), das
 * Layout steht hier, die Groessen in globals.css (.titel-*, .abschnitt).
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

const VERZUG = (ms: number) => ({ "--verzug": `${ms}ms` }) as React.CSSProperties;

/** "Dein Coach denkt voraus. Du trainierst." → zwei Saetze, je eine Zeile im Hero. */
const saetze = (titel: string) => titel.split(/(?<=[.!?])\s+/).filter(Boolean);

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
  const hero = inhalt("start/hero.md");
  const fakten = inhalt("start/fakten.md");
  const problem = inhalt("start/problem.md");
  const schritte = inhalt("start/schritte.md");
  const sportarten = inhalt("start/sportarten.md");
  const preise = inhalt("preise.md");
  const bewertungen = leseBewertungen();
  const bewertungenKopf = inhalt("start/bewertungen.md").kopf;
  const instagram = leseInstagram();
  const instagramKopf = inhalt("instagram.md").kopf;
  const wissen = inhalt("start/wissen.md").kopf;
  const neuste = neusteArtikel(3);
  const fragen = startFragen();
  const schluss = inhalt("start/schluss.md").kopf;
  const film = inhalt("start/film.md");
  const knopf = hero.kopf.knopf || `${ZAHLEN.probezeit_tage} Tage kostenlos testen`;

  return (
    <>
      {/*
        Strukturierte Daten fuer die Suche (lib/metadaten.ts): Seitenname,
        Organisation, die App mit Preisen und Bewertungen. Kein ausfuehrbares Skript — scripts/ohne-js.mjs laesst
        genau diese Form stehen, solange sie gueltiges JSON ist.
      */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: alsJsonLd(strukturdaten()) }} />

      {/* 1. Hero: das Foto traegt, der Text steht unten links, das Handy rechts. Seit dem 01.12.2026 niedriger und kleiner gesetzt. */}
      <section className="relative overflow-clip">
        <Foto name="hero" hoch="hero-hoch" sofort schleier="stark" sizes="100vw" className="absolute inset-0" bildKlasse="parallax" />
        <div className="nacht-text ueber-foto mx-auto flex min-h-[460px] w-full max-w-[1280px] flex-col justify-end px-5 pb-8 pt-20 sm:px-8 sm:pb-12 lg:min-h-[min(64svh,640px)]">
          <div className="grid gap-10 md:grid-cols-[minmax(0,7fr)_minmax(0,4fr)] md:items-end md:gap-14">
            <div>
              {/* Weiss statt Akzent: das Hellrot steht hier ueber Nebel und Himmel, wo es nicht traegt. */}
              {hero.kopf.kicker && <p className="auftritt mb-3 text-[13px] font-semibold uppercase tracking-[0.06em] text-tinte/85">{hero.kopf.kicker}</p>}
              {/* Jeder Satz des Titels auf eigener Zeile, ab dem zweiten leiser ("Dein Coach denkt voraus. / Du trainierst."). */}
              <h1 className="auftritt titel-seite max-w-[14ch] text-tinte" style={VERZUG(80)}>
                {saetze(hero.kopf.titel).map((s, i) => (
                  <span key={i} className={i === 0 ? "block" : "mt-[0.08em] block text-tinte/70"}>
                    {s}
                  </span>
                ))}
              </h1>
              {hero.kopf.untertitel && (
                <p className="auftritt mt-4 max-w-[44ch] text-[16px] leading-[1.5] text-tinte/85 sm:text-[18px]" style={VERZUG(160)}>
                  {hero.kopf.untertitel}
                </p>
              )}
              <div className="auftritt mt-6 flex flex-wrap items-center gap-x-5 gap-y-3" style={VERZUG(240)}>
                <Knopf href={registrierenUrl()}>{knopf}</Knopf>
                {hero.kopf.hinweis && <p className="text-[14px] text-grau">{hero.kopf.hinweis}</p>}
              </div>
            </div>
            <Bild
              name="dashboard-handy"
              alt="Das Dashboard auf dem Handy: die Schlagzeile des Tages, die Bereitschaft von der Uhr und der Tag als Achse mit Nacht, Morgenlauf und belegten Stunden"
              rahmen="handy"
              schwebt
              sofort
              className="auftritt hidden w-full max-w-[250px] md:block md:justify-self-end"
            />
          </div>
        </div>
      </section>

      {/*
        1b. Funktioniert mit … — was sich heute verbinden laesst, aus der App
        (web/lib/geraeteStand.ts ueber lib/zahlen.ts), nie getippt. Nur, was
        verfuegbar ist (Entscheid 18.10.2026); was bald kommt, nennt /geraete.
        Bis zum 01.12.2026 stand dieselbe Liste als vierte Zahl im Zahlenband.
      */}
      <section aria-label="Verbindungen" className="border-b border-linie">
        <p className="mx-auto w-full max-w-[1280px] px-5 py-3.5 text-[14px] leading-[1.5] text-grau sm:px-8">
          <span className="font-semibold text-tinte">Funktioniert mit</span> {`${PLATZHALTER.geraete_verfuegbar}.`} Strava: begrenzte Plätze.{" "}
          <Link href="/geraete" className="link -my-3 inline-block whitespace-nowrap py-3 font-semibold text-tinte">
            Alle Geräte
          </Link>
        </p>
      </section>

      {/* 2. Was Sniixx fuer dich tut — sechs Kacheln, jede fuehrt auf ihre Unterseite (components/UspLeiste.tsx). */}
      <section className="border-b border-linie">
        <div className="abschnitt-eng mx-auto w-full max-w-[1280px] px-5 sm:px-8">
          {/* Nur fuer Vorlesegeraete: ohne sie folgen auf die H1 sechs h3 ohne h2
              (PageSpeed, Barrierefreiheit). Sichtbar bleibt der Kicker. */}
          <h2 className="sr-only">{usp.kicker || "Was Sniixx für dich tut"}</h2>
          {usp.kicker && (
            <p aria-hidden="true" className="hebe mb-4 text-[13px] font-semibold uppercase tracking-[0.06em] text-akzent">
              {usp.kicker}
            </p>
          )}
          <UspLeiste />
        </div>
      </section>

      {/* 3. Der Film, 68 Sekunden — quer ab 768 px, hoch darunter (components/Film.tsx). */}
      <Abschnitt id="film" kicker={film.kopf.kicker} titel={film.kopf.titel} einleitung={film.kopf.untertitel} ohneLinie eng>
        <Film className="hebe" />
      </Abschnitt>

      {/* 4. Das Problem: zwei Saetze, daneben die Woche als Fahrplan — der Kern des Produkts. */}
      <Abschnitt id="problem" kicker={problem.kopf.kicker} titel={problem.kopf.titel}>
        <div className="grid gap-7 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:gap-14">
          <div className="hebe [&_p]:text-[16px]">
            <Markdown text={problem.text} />
          </div>
          <Beispielwoche className="self-start" />
        </div>
      </Abschnitt>

      {/* 5. Vier Schritte, je ein Satz, daneben (Laptop) bzw. darunter (Handy) die Morgennachricht — einmal auf der Seite. */}
      <Abschnitt id="so-funktioniert-es" kicker={schritte.kopf.kicker} titel={schritte.kopf.titel}>
        <div className="grid gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-start lg:gap-14">
          <ol className="staffel grid gap-x-8 gap-y-5 sm:grid-cols-2">
            {abschnitte(schritte.text).teile.map((s, i) => (
              <li key={s.titel} className="hebe border-t border-tinte pt-3">
                <p className="ziffern text-[13px] font-semibold text-akzent">0{i + 1}</p>
                <h3 className="titel-block mt-1 text-tinte">{s.titel}</h3>
                <div className="mt-1.5 [&_p]:text-[15px] [&_p]:leading-[1.5]">
                  <Markdown text={s.text} />
                </div>
              </li>
            ))}
          </ol>
          <Telegram nachrichten={MORGEN} hinweis="Die Morgennachricht des Demo-Kontos, wie sie ankommt." className="hebe lg:justify-self-end" />
        </div>
      </Abschnitt>

      {/*
        6. Bewertungen — nach zwei Wochen gefragt, der Schnitt ueber alle,
        einzeln nur mit Zustimmung und Freigabe (site/lib/bewertungen.ts).
        Seit dem 01.12.2026 nach vorn gezogen und kompakt: Schnitt und Link in
        einer Zeile, darunter die neusten sechs. Unter drei Bewertungen kein
        Abschnitt.

        Darin, seit dem 20.10.2026, die Instagram-Beitraege, in denen uns jemand
        markiert hat — die neusten vier, ab drei (site/lib/instagram.ts).
        Entscheid des Inhabers: Entwurf B, Stimmen und Bilder an einer Stelle.
        Stehen die Bewertungen einmal nicht da, traegt die Reihe einen eigenen
        Abschnitt — ein Kopf „Nach zwei Wochen gefragt.“ ueber Instagram-Bildern
        waere falsch.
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

      {/* 7. Persoenlicher Coach oder KI-Coach — sechs Zeilen, darunter die persoenliche Einrichtung als eine Zeile. */}
      <Abschnitt id="vergleich" kicker={vergleich.kicker} titel={vergleich.titel} einleitung={vergleich.untertitel}>
        <div className="space-y-6">
          <Vergleich />
          <Einrichtung zeile />
        </div>
      </Abschnitt>

      {/* 8. Fuer wen — ein Satz und neun Kacheln, jede fuehrt auf ihre Sportart. */}
      <Abschnitt id="fuer-wen" kicker={sportarten.kopf.kicker} titel={sportarten.kopf.titel}>
        <div className="space-y-5">
          <div className="hebe max-w-[62ch] [&_p]:text-[16px]">
            <Markdown text={sportarten.text} />
          </div>
          <Sportarten />
          <div className="hebe">
            {/* Seit dem 12.11.2026: jede Kachel führt auf ihre Sportart, dieser Knopf auf die Übersicht. */}
            <Knopf href={SPORT_SEITE.pfad} art="leise">
              {sportarten.kopf.link || "Alle Sportarten ansehen"}
            </Knopf>
          </div>
        </div>
      </Abschnitt>

      {/* 9. Preise — die Zahlen kommen aus dem Code */}
      <Abschnitt id="preise" angebot kicker={preise.kopf.kicker} titel={preise.kopf.titel} einleitung={preise.kopf.untertitel}>
        <div className="space-y-5">
          <Preise />
          <div className="hebe">
            <Link href="/preise" className="link -my-3 inline-block py-3 text-[15px] font-bold text-tinte">
              {preise.kopf.link || "Alles zu Preisen und Abo"}
            </Link>
          </div>
        </div>
      </Abschnitt>

      {/* 10. Warum du dem Plan trauen kannst — drei kurze Karten mit je einem Weg zur Langfassung. */}
      <Abschnitt id="vertrauen" titel={fakten.kopf.titel}>
        <ul className="staffel grid gap-3 sm:grid-cols-3">
          {abschnitte(fakten.text).teile.map((f) => {
            const l = vertrauenLink(f.titel);
            return (
              <li key={f.titel} className="hebe flex flex-col rounded-[16px] border border-linie bg-papier p-4 sm:p-5">
                <h3 className="text-[16px] font-bold text-tinte">{f.titel}</h3>
                <p className="mt-1.5 flex-1 text-[15px] leading-[1.5] text-grau">{f.text}</p>
                <Link href={l.href} className="link -mb-2 mt-1 self-start py-3 text-[14px] font-bold text-tinte">
                  {l.text}
                </Link>
              </li>
            );
          })}
        </ul>
        {fakten.kopf.hinweis && <p className="hebe mt-5 max-w-[62ch] text-[15px] leading-[1.5] text-grau">{fakten.kopf.hinweis}</p>}
      </Abschnitt>

      {/* 11. FAQ, die acht haeufigsten */}
      <Abschnitt id="fragen" titel="Was vorher gefragt wird.">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-14">
          <div className="hebe lg:sticky lg:top-28 lg:self-start">
            <p className="max-w-[34ch] text-[16px] leading-[1.5] text-grau">Die acht häufigsten. Alle weiteren, nach Gruppen geordnet, auf einer eigenen Seite.</p>
            <div className="mt-4">
              <Knopf href="/faq" art="leise">
                Alle Fragen und Antworten
              </Knopf>
            </div>
          </div>
          <div className="hebe">
            <Faq fragen={fragen} />
          </div>
        </div>
      </Abschnitt>

      {/* 12. Wer dahinter steht — kompakt, die Langfassung auf /ueber (content/team.md, seit 18.10.2026) */}
      <TeamAbschnitt />

      {/*
        13. Aus dem Wissen: die neusten drei Artikel als kleine Karten, mit dem
        Foto des Artikels. Ohne Artikel kein Abschnitt.
      */}
      {neuste.length > 0 && (
        <Abschnitt id="wissen" kicker={wissen.kicker} titel={wissen.titel}>
          <div className="space-y-6">
            <ArtikelKarten liste={neuste} ebene={3} klein />
            <div className="hebe">
              <Knopf href="/wissen" art="leise">
                {wissen.link || "Alle Artikel"}
              </Knopf>
            </div>
          </div>
        </Abschnitt>
      )}

      {/* 14. Schluss: noch einmal ein Foto, noch einmal der eine Knopf */}
      <section className="relative overflow-clip">
        <Foto name="schluss" schleier="stark" sizes="100vw" className="absolute inset-0" bildKlasse="parallax" />
        <div className="nacht-text ueber-foto mx-auto flex min-h-[360px] w-full max-w-[1280px] flex-col justify-end px-5 pb-10 pt-24 sm:min-h-[420px] sm:px-8 sm:pb-14">
          <h2 className="hebe titel-seite max-w-[18ch] text-tinte">{schluss.titel}</h2>
          {schluss.untertitel && (
            <p className="hebe mt-3 max-w-[46ch] text-[16px] leading-[1.5] text-tinte/85 sm:text-[18px]" style={VERZUG(80)}>
              {schluss.untertitel}
            </p>
          )}
          <div className="hebe mt-6 flex flex-wrap items-center gap-x-5 gap-y-3" style={VERZUG(160)}>
            <Knopf href={registrierenUrl()}>{schluss.knopf || knopf}</Knopf>
            {schluss.hinweis && <p className="text-[14px] text-grau">{schluss.hinweis}</p>}
          </div>
        </div>
      </section>

      {/* Das Siegel unten rechts (components/BewertungsHinweis.tsx), ab drei
          Bewertungen wie der Abschnitt. Am Ende der Seite: mit der Tastatur
          kommt es nach dem Inhalt, nicht vor dem Hero. */}
      {zeigeBewertungen(bewertungen) && <BewertungsHinweis stand={bewertungen} />}
    </>
  );
}
