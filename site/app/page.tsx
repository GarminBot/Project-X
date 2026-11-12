import type { Metadata } from "next";
import Link from "next/link";
import Abschnitt from "@/components/Abschnitt";
import ArtikelKarten from "@/components/ArtikelKarten";
import Bild from "@/components/Bild";
import DieselbeZahl from "@/components/DieselbeZahl";
import Einrichtung from "@/components/Einrichtung";
import Faq from "@/components/Faq";
import Film from "@/components/Film";
import Foto from "@/components/Foto";
import Knopf from "@/components/Knopf";
import Zahl from "@/components/Zahl";
import Beispielwoche from "@/components/grafik/Beispielwoche";
import Datenfluss from "@/components/grafik/Datenfluss";
import Regelkette from "@/components/grafik/Regelkette";
import Sportarten from "@/components/grafik/Sportarten";
import Markdown from "@/components/Markdown";
import Panorama from "@/components/Panorama";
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
import type { BildName } from "@/lib/bilder";
import { startFragen } from "@/lib/faq";
import { inhalt } from "@/lib/inhalte";
import { abschnitte } from "@/lib/kopf";
import { alsJsonLd, strukturdaten, vorschau } from "@/lib/metadaten";
import { MORGEN } from "@/lib/nachrichten";
import { SPORT_SEITE } from "@/lib/navigation";
import { slug } from "@/lib/slug";
import { neusteArtikel } from "@/lib/wissen";
import { PLATZHALTER, ZAHLEN } from "@/lib/zahlen";

/**
 * Die Startseite, eine lange Seite in der Reihenfolge aus
 * AUFTRAG-MARKETING-SEITE.md, Abschnitt 3 — seit dem 21.09.2026 mit Fotos,
 * einem Nacht-Abschnitt und Bewegung. Jeder Abschnitt ist eine Markdown-
 * Datei unter content/start/ (Preise, FAQ und das Team kommen aus den
 * Dateien der Unterseiten — eine Quelle), das Layout steht hier.
 *
 * Rhythmus der Flaechen, damit die Seite beim Scrollen nicht wie eine Liste
 * wirkt: Foto (Hero) — Kacheln — Film — Zahlen — Text mit Raster — Schritte
 * in zwei Spalten — Foto als Pause (Panorama) — Nacht mit drei Beweisen — Tagesfahrplan an der
 * Linie — Fotowand — Kette — Text mit Foto — Tafeln — Bildkarten (die
 * neusten Artikel, sobald es welche gibt) — Aufklapper — Foto (Schluss).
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

/** Die vier Schritte: drei Screenshots, dann die Morgennachricht als Nachricht. */
const SCHRITT_BILDER: { name: BildName; alt: string }[] = [
  { name: "verbindungen", alt: "Die Seite Verbindungen: Strava und Garmin Connect mit dem Zeitpunkt der letzten Daten" },
  { name: "einrichten-zeit", alt: "Schritt 6 von 10 der Einrichtung: Wochenbudget in Stunden und die festen Tage — Montag Ruhetag, Dienstag Lauftreff um 19:00" },
  { name: "plan-saison", alt: "Die Saison auf dem Trainingsplan: Phase, Zielwettkampf in 68 Tagen, ein Zeitstrahl mit Turnier, Vereinslauf, Trainingslager und dem Taper vor dem Halbmarathon, darunter die laufende Woche" },
];

/**
 * Die sechs Funktionen als Fahrplan eines Tages: die Uhrzeit ist der Moment,
 * in dem die Funktion am Dienstag des Demo-Kontos dran war — jede steht so in
 * der Saat (Morgennachricht 06:52, Coach 12:11, die Banane per Chat 15:30).
 * Keine erfundene Uhrzeit: die Ueberlastungs-Pruefung hat keinen eigenen
 * Zeitpunkt, sie ist das, was die Morgennachricht vorher rechnet — deshalb
 * "vor 06:52" statt einer Zahl, die in keiner Zeile steht. Titel aus
 * content/start/funktionen.md; fehlt eine Zuordnung, bricht der Bau.
 */
// "link" steht ausgeschrieben da, weil "Mehr zu {Titel}" bei zwei der sechs
// Titel ungebeugt herauskommt ("Mehr zu Der Coach"). Der Linktext steht so in
// jeder Linkliste eines Vorlesers.
const FAHRPLAN: Record<string, { zeit: string; reihe: number; link: string; bild: { name: BildName; alt: string } | "morgennachricht" }> = {
  Überlastung: {
    zeit: "vor 06:52",
    reihe: 0,
    link: "Mehr zur Überlastung",
    bild: { name: "analyse-heute", alt: "Drei Urteile aus den Daten: Abweichung von der eigenen Norm, Verletzungsrisiko und Belastungs-Balance aus Load Ratio und Rampe, darunter die Pulszonen" },
  },
  Morgennachricht: { zeit: "06:52", reihe: 1, link: "Mehr zur Morgennachricht", bild: "morgennachricht" },
  Trainingsplan: {
    zeit: "07:05",
    reihe: 2,
    link: "Mehr zum Trainingsplan",
    bild: { name: "plan-woche", alt: "Zwei Wochen als Band: je Tag ein Block, so hoch wie die Einheit lang ist — Ruhetag, Intervalle, Rennrad, Wettkampf, Longrun" },
  },
  "Der Coach": {
    zeit: "12:11",
    reihe: 3,
    link: "Mehr zum Coach",
    bild: { name: "coach-chat", alt: "Der Chat: das Turnier am Samstag wird eingetragen, die Radtour verschoben, danach die Frage nach dem Tempo beim Longrun und die Antwort mit dem Schnitt der letzten acht Wochen" },
  },
  Ernährung: {
    zeit: "15:30",
    reihe: 4,
    link: "Mehr zur Ernährung",
    bild: { name: "ernaehrung-heute", alt: "Heute erfasst: 1'460 Kalorien aus drei Mahlzeiten, mit Kohlenhydraten, Protein und Fett je Eintrag" },
  },
  Analyse: {
    zeit: "jederzeit",
    reihe: 5,
    link: "Mehr zur Analyse",
    bild: { name: "analyse-last", alt: "Die Trainingslast über zwölf Wochen: Fitness, Ermüdung und Form als Linien über den Tageslasten" },
  },
};

function fahrplanZeile(titel: string) {
  const f = FAHRPLAN[titel];
  if (!f) throw new Error(`Funktion ohne Zeile im Fahrplan: ${titel}`);
  return f;
}

function fahrplanBild(bild: (typeof FAHRPLAN)[string]["bild"]) {
  if (bild === "morgennachricht") return <Telegram nachrichten={MORGEN} hinweis="Die Morgennachricht des Demo-Kontos, wie sie ankommt." />;
  return <Bild name={bild.name} alt={bild.alt} schwebt />;
}

export default function StartSeite() {
  const usp = inhalt("start/usp.md").kopf;
  const vergleich = inhalt("start/vergleich.md").kopf;
  const hero = inhalt("start/hero.md");
  // Aus der App (web/lib/geraeteStand.ts), seit dem 29.10.2026 — vorher die
  // getippte Liste im_einsatz in content/start/geraete.md.
  const verbindungen = ZAHLEN.geraete_verfuegbar;
  const fakten = abschnitte(inhalt("start/fakten.md").text);
  const problem = inhalt("start/problem.md");
  const schritte = inhalt("start/schritte.md");
  const panorama = inhalt("start/panorama.md").kopf;
  const unterschiede = inhalt("start/unterschiede.md");
  const funktionen = inhalt("start/funktionen.md");
  const sportarten = inhalt("start/sportarten.md");
  const wissenschaft = inhalt("start/wissenschaft.md");
  const daten = inhalt("start/daten.md");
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
  const unterschiedTeile = abschnitte(unterschiede.text).teile;

  return (
    <>
      {/*
        Strukturierte Daten fuer die Suche (lib/metadaten.ts): Seitenname,
        Organisation, die App mit Preisen und Bewertungen. Kein ausfuehrbares Skript — scripts/ohne-js.mjs laesst
        genau diese Form stehen, solange sie gueltiges JSON ist.
      */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: alsJsonLd(strukturdaten()) }} />
      {/*
        2. Hero: das Foto traegt, der Text steht unten links, das Handy rechts.
        Seit dem 18.10.2026 etwas niedriger (74 statt 88 svh), damit die
        Kacheln darunter auf dem Laptop schon anschneiden.
      */}
      <section className="relative overflow-clip">
        <Foto name="hero" hoch="hero-hoch" sofort schleier="stark" sizes="100vw" className="absolute inset-0" bildKlasse="parallax" />
        <div className="nacht-text ueber-foto mx-auto flex min-h-[660px] w-full max-w-[1280px] flex-col justify-end px-5 pb-12 pt-32 sm:px-8 sm:pb-16 lg:min-h-[min(74svh,820px)]">
          <div className="grid gap-10 md:grid-cols-[minmax(0,7fr)_minmax(0,4fr)] md:items-end md:gap-14">
            <div>
              {/* Weiss statt Akzent: das Hellrot steht hier ueber Nebel und Himmel, wo es nicht traegt. */}
              {hero.kopf.kicker && <p className="auftritt mb-5 text-[13px] font-semibold uppercase tracking-[0.06em] text-tinte/85">{hero.kopf.kicker}</p>}
              {/* Jeder Satz des Titels auf eigener Zeile, ab dem zweiten leiser ("Dein Coach denkt voraus. / Du trainierst."). */}
              <h1 className="auftritt max-w-[13ch] text-[44px] font-extrabold leading-[0.95] tracking-[-0.035em] text-tinte sm:text-[64px] lg:text-[84px]" style={VERZUG(80)}>
                {saetze(hero.kopf.titel).map((s, i) => (
                  <span key={i} className={i === 0 ? "block" : "mt-[0.12em] block text-tinte/70"}>
                    {s}
                  </span>
                ))}
              </h1>
              {hero.kopf.untertitel && (
                <p className="auftritt mt-6 max-w-[40ch] text-[18px] leading-[1.45] text-tinte/85 sm:text-[21px]" style={VERZUG(160)}>
                  {hero.kopf.untertitel}
                </p>
              )}
              <div className="auftritt mt-8 flex flex-wrap items-center gap-x-5 gap-y-3" style={VERZUG(240)}>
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
              className="auftritt hidden w-full max-w-[320px] md:block md:justify-self-end"
            />
          </div>
        </div>
      </section>

      {/*
        2b. Was Sniixx fuer dich tut — sechs Kacheln direkt unter dem Hero, damit
        es in den ersten Sekunden dasteht (Entscheid des Inhabers, 18.10.2026,
        Entwurf B). Die Abschnitte weiter unten erzaehlen dasselbe ausfuehrlich.
      */}
      <section className="border-b border-linie">
        <div className="mx-auto w-full max-w-[1280px] px-5 py-12 sm:px-8 sm:py-16">
          {/* Nur fuer Vorlesegeraete: ohne sie folgen auf die H1 sechs h3 ohne h2
              (PageSpeed, Barrierefreiheit). Sichtbar bleibt der Kicker. */}
          <h2 className="sr-only">{usp.kicker || "Was Sniixx für dich tut"}</h2>
          {usp.kicker && (
            <p aria-hidden="true" className="hebe mb-6 text-[13px] font-semibold uppercase tracking-[0.06em] text-akzent">
              {usp.kicker}
            </p>
          )}
          <UspLeiste />
        </div>
      </section>

      {/*
        2c. Der Film, 68 Sekunden — quer ab 768 px, hoch darunter (components/Film.tsx).
        Nach den Kacheln, nicht davor: die stehen direkt unter dem Hero (Entscheid
        des Inhabers, 18.10.2026, aus drei Entwuerfen; die Mitte anstelle des
        Panoramas hatte er abgelehnt).
      */}
      <Abschnitt id="film" kicker={film.kopf.kicker} titel={film.kopf.titel} einleitung={film.kopf.untertitel} ohneLinie eng>
        <Film className="hebe" />
      </Abschnitt>

      {/*
        3. Vier Zahlen aus dem Code. Die vierte zaehlt, was sich heute
        verbinden laesst (web/lib/geraeteStand.ts), und nennt es. Bis zum
        20.10.2026 stand die Liste als Textleiste neben drei Zahlen — Fynn:
        „ich würde es durch eine andere zahl ersetzen“, gewaehlt aus drei
        Varianten: „8 Verbindungen“. Nur, was verfuegbar ist (Entscheid
        18.10.2026) — was bald kommt, nennt /geraete.
      */}
      <section className="border-b border-linie">
        <div className="staffel mx-auto grid w-full max-w-[1280px] gap-10 px-5 py-12 sm:grid-cols-2 sm:px-8 sm:py-16 lg:grid-cols-4 lg:gap-8">
          <Zahl wert={ZAHLEN.plan_tage} einheit="Tage" text="im Voraus geplant, Tag für Tag — und jeden Tag nachgerechnet." />
          <Zahl wert={ZAHLEN.sportarten_anzahl} text="Sportarten mit echter Trainingslogik, einzeln oder kombiniert." />
          <Zahl wert={ZAHLEN.probezeit_tage} einheit="Tage" text="Probezeit ohne Karte. Sie beginnt, wenn die Einrichtung fertig ist." />
          <Zahl wert={verbindungen.length} text={`Verbindungen, die du heute nutzen kannst: ${PLATZHALTER.geraete_verfuegbar}.`} />
        </div>
      </section>

      {/* 3b. Persoenlicher Coach oder KI-Coach — und die persoenliche Einrichtung (18.10.2026). */}
      <Abschnitt id="vergleich" kicker={vergleich.kicker} titel={vergleich.titel} einleitung={vergleich.untertitel} ohneLinie>
        <div className="space-y-10">
          <Vergleich />
          {vergleich.schluss && <p className="hebe max-w-[62ch] text-[17px] leading-[1.55] text-grau">{vergleich.schluss}</p>}
          <Einrichtung />
        </div>
      </Abschnitt>

      {/* 4. Das Problem — Text und Foto links, die Woche als Fahrplan rechts */}
      <Abschnitt id="problem" titel={problem.kopf.titel}>
        <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-16">
          <div className="space-y-8">
            <div className="hebe">
              <Markdown text={problem.text} />
            </div>
            <Foto name="problem" sizes="(min-width: 1024px) 42vw, 100vw" className="hebe aspect-[3/2] rounded-[16px]" />
          </div>
          <Beispielwoche className="self-start lg:pt-1" />
        </div>
      </Abschnitt>

      {/* 5. Vier Schritte — eine echte Reihenfolge, deshalb nummeriert; zwei Spalten, damit die Bilder lesbar bleiben */}
      <Abschnitt id="so-funktioniert-es" titel={schritte.kopf.titel}>
        <ol className="staffel grid gap-x-10 gap-y-16 sm:grid-cols-2 lg:gap-x-16">
          {abschnitte(schritte.text).teile.map((s, i) => (
            <li key={s.titel} className="hebe grid grid-rows-[auto_1fr] gap-7">
              <div className="border-t border-tinte pt-5">
                <p className="ziffern text-[13px] font-semibold text-akzent">0{i + 1}</p>
                <h3 className="mt-3 text-[24px] font-extrabold leading-[1.1] tracking-[-0.02em] text-tinte sm:text-[28px]">{s.titel}</h3>
                <div className="mt-3 max-w-[46ch] [&_p]:text-[16px]">
                  <Markdown text={s.text} />
                </div>
              </div>
              <div className="hebt-sich self-end">
                {SCHRITT_BILDER[i] ? (
                  <Bild name={SCHRITT_BILDER[i].name} alt={SCHRITT_BILDER[i].alt} schwebt />
                ) : (
                  <Telegram nachrichten={MORGEN} hinweis="Die Morgennachricht des Demo-Kontos, wie sie ankommt." />
                )}
              </div>
            </li>
          ))}
        </ol>
      </Abschnitt>

      {/* 5b. Atempause: ein Foto ueber die volle Breite, ein Satz darauf. */}
      <Panorama name="panorama" satz={panorama.satz} />

      {/* 6. Die Nacht: was anders ist — drei Fakten, drei Beweise. Nicht als Zickzack: Text/Grafik, breit, Grafik/Text. */}
      <Abschnitt id="was-anders-ist" titel={unterschiede.kopf.titel} nacht>
        {fakten.teile.length > 0 && (
          <div className="staffel mb-20 grid gap-8 border-y border-linie py-8 sm:grid-cols-3 sm:gap-10">
            {fakten.teile.map((f) => (
              <div key={f.titel} className="hebe">
                <p className="text-[16px] font-bold text-tinte">{f.titel}</p>
                <p className="mt-1.5 text-[15px] leading-[1.5] text-grau">{f.text}</p>
              </div>
            ))}
          </div>
        )}
        <div className="space-y-24">
          {unterschiedTeile[0] && (
            <div className="grid gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start lg:gap-16">
              <div className="hebe">
                <h3 className="max-w-[22ch] text-[28px] font-extrabold leading-[1.05] tracking-[-0.025em] text-tinte sm:text-[36px]">{unterschiedTeile[0].titel}</h3>
                <div className="mt-5">
                  <Markdown text={unterschiedTeile[0].text} />
                </div>
              </div>
              <Regelkette className="self-start" />
            </div>
          )}
          {unterschiedTeile[1] && (
            <div>
              <div className="hebe max-w-[62ch]">
                <h3 className="max-w-[22ch] text-[28px] font-extrabold leading-[1.05] tracking-[-0.025em] text-tinte sm:text-[36px]">{unterschiedTeile[1].titel}</h3>
                <div className="mt-5">
                  <Markdown text={unterschiedTeile[1].text} />
                </div>
              </div>
              <DieselbeZahl className="mt-10" thema="dunkel" nebeneinander />
            </div>
          )}
          {unterschiedTeile[2] && (
            <div className="grid gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-center lg:gap-16">
              <Bild
                name="chat-planaenderung"
                thema="dunkel"
                schwebt
                alt="Ein Chat-Ausschnitt: das Turnier am Samstag ist dazugekommen, der Coach trägt es ein, legt die Radtour auf Freitag und kürzt den Longrun am Sonntag"
                className="hebe"
              />
              <div className="hebe lg:order-first lg:order-none">
                <h3 className="max-w-[22ch] text-[28px] font-extrabold leading-[1.05] tracking-[-0.025em] text-tinte sm:text-[36px]">{unterschiedTeile[2].titel}</h3>
                <div className="mt-5">
                  <Markdown text={unterschiedTeile[2].text} />
                </div>
              </div>
            </div>
          )}
        </div>
      </Abschnitt>

      {/* 7. Funktionen — ein Tag als Fahrplan an einer Linie, die sich beim Scrollen zieht. Jede Zeile verlinkt auf ihren Abschnitt. */}
      <Abschnitt id="funktionen" kicker={funktionen.kopf.kicker} titel={funktionen.kopf.titel} einleitung={funktionen.kopf.untertitel}>
        <div className="relative">
          <div aria-hidden="true" className="absolute bottom-0 left-0 top-0 hidden w-px bg-linie md:block" />
          <div aria-hidden="true" className="zieh-linie absolute bottom-0 left-0 top-0 hidden w-[2px] bg-akzent md:block" />
          <ol className="border-t border-linie">
            {abschnitte(funktionen.text)
              .teile.map((k) => ({ k, f: fahrplanZeile(k.titel) }))
              .sort((a, b) => a.f.reihe - b.f.reihe)
              .map(({ k, f }) => (
                <li
                  key={k.titel}
                  className="hebe grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-4 gap-y-6 border-b border-linie py-10 md:grid-cols-[6rem_minmax(0,1fr)] md:gap-x-8 md:pl-10 md:py-12 lg:grid-cols-[6rem_minmax(0,1fr)_minmax(0,24rem)] xl:grid-cols-[7rem_minmax(0,1fr)_minmax(0,28rem)] xl:gap-x-14"
                >
                  <p className="ziffern pt-1 text-[15px] font-semibold text-akzent md:pt-1.5 md:text-[17px]">
                    <span className="sr-only">Wann: </span>
                    {f.zeit}
                  </p>
                  <div>
                    <h3 className="text-[26px] font-extrabold leading-[1.05] tracking-[-0.025em] text-tinte sm:text-[32px]">{k.titel}</h3>
                    <div className="mt-3 max-w-[52ch] [&_p]:text-[16px]">
                      <Markdown text={k.text} />
                    </div>
                    <Link href={`/funktionen#${slug(k.titel)}`} className="link mt-4 inline-block text-[15px] font-bold text-tinte">
                      {f.link}
                    </Link>
                  </div>
                  <div className="hebt-sich col-span-2 md:col-span-1 md:col-start-2 lg:col-start-auto lg:justify-self-end">{fahrplanBild(f.bild)}</div>
                </li>
              ))}
          </ol>
        </div>
      </Abschnitt>

      {/* 8. Fuer wen — der Text bleibt stehen, die Fotowand rollt vorbei */}
      <Abschnitt id="fuer-wen" titel={sportarten.kopf.titel}>
        <div className="grid gap-10 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:gap-16">
          <div className="hebe space-y-7 lg:sticky lg:top-28 lg:self-start">
            <Markdown text={sportarten.text} />
            {/* Seit dem 12.11.2026: jede Kachel führt auf ihre Sportart, dieser Knopf auf die Übersicht. */}
            <Knopf href={SPORT_SEITE.pfad} art="leise">
              {sportarten.kopf.link || "Alle Sportarten ansehen"}
            </Knopf>
          </div>
          <Sportarten />
        </div>
      </Abschnitt>

      {/* 9. Die Wissenschaft dahinter — der Datenfluss braucht die volle Breite */}
      <Abschnitt id="wissenschaft" titel={wissenschaft.kopf.titel}>
        <div className="space-y-12">
          <div className="hebe max-w-[62ch] space-y-7">
            <Markdown text={wissenschaft.text} />
            <Knopf href="/wissenschaft" art="leise">
              {wissenschaft.kopf.link || "Mehr zur Wissenschaft"}
            </Knopf>
          </div>
          <Datenfluss />
        </div>
      </Abschnitt>

      {/* 10. Deine Daten — mit dem Ort, an dem sie liegen */}
      <Abschnitt id="daten" titel={daten.kopf.titel}>
        <div className="grid gap-10 lg:grid-cols-2 lg:items-center lg:gap-16">
          <div className="hebe space-y-7">
            <Markdown text={daten.text} />
            <Knopf href="/datenschutz" art="leise">
              {daten.kopf.link || "Zur Datenschutzerklärung"}
            </Knopf>
          </div>
          <figure className="hebe">
            <Foto name="zuerich" sizes="(min-width: 1024px) 50vw, 100vw" className="aspect-[3/2] rounded-[16px]" />
            <figcaption className="mt-3 text-[13px] text-grau">Bürkliplatz, Zürich. Die Datenbank steht in der Region Zürich.</figcaption>
          </figure>
        </div>
      </Abschnitt>

      {/*
        10b. Bewertungen — nach zwei Wochen gefragt, der Schnitt ueber alle,
        einzeln nur mit Zustimmung und Freigabe (site/lib/bewertungen.ts). Vor
        den Preisen: wer hier liest, entscheidet gleich. Unter drei Bewertungen
        und ohne content/bewertungen.json kein Abschnitt.
      */}
      {/*
        Darin, seit dem 20.10.2026, die Instagram-Beitraege, in denen uns jemand
        markiert hat — die neusten vier, ab drei (site/lib/instagram.ts).
        Entscheid des Inhabers: Entwurf B, Stimmen und Bilder an einer Stelle.
        Stehen die Bewertungen einmal nicht da, traegt die Reihe einen eigenen
        Abschnitt — ein Kopf „Nach zwei Wochen gefragt.“ ueber Instagram-Bildern
        waere falsch.
      */}
      {zeigeBewertungen(bewertungen) ? (
        <Abschnitt id="bewertungen" kicker={bewertungenKopf.kicker} titel={bewertungenKopf.titel} einleitung={bewertungenKopf.untertitel}>
          <BewertungenAbschnitt stand={bewertungen} hoechstens={6} alleLink />
          {zeigeInstagram(instagram) && <InstagramReihe stand={instagram} hoechstens={START_HOECHSTENS} />}
        </Abschnitt>
      ) : (
        zeigeInstagram(instagram) && (
          <Abschnitt id="instagram" kicker={instagramKopf.allein_kicker} titel={instagramKopf.allein_titel}>
            <InstagramReihe stand={instagram} hoechstens={START_HOECHSTENS} allein />
          </Abschnitt>
        )
      )}

      {/* 11. Preise — die Zahlen kommen aus dem Code */}
      <Abschnitt id="preise" kicker={preise.kopf.kicker} titel={preise.kopf.titel} einleitung={preise.kopf.untertitel}>
        <div className="space-y-8">
          <Preise />
          <div className="hebe">
            <Link href="/preise" className="link text-[16px] font-bold text-tinte">
              {preise.kopf.link || "Alles zu Preisen und Abo"}
            </Link>
          </div>
        </div>
      </Abschnitt>

      {/*
        11b. Aus dem Wissen: die neusten drei Artikel, dieselbe Karte wie auf
        /wissen. Nach den Preisen und vor den Fragen — wer bis hier gelesen hat
        und noch zoegert, liest nach, was hinter dem Plan steht. Ohne Artikel
        kein Abschnitt.
      */}
      {neuste.length > 0 && (
        <Abschnitt id="wissen" kicker={wissen.kicker} titel={wissen.titel} einleitung={wissen.untertitel}>
          <div className="space-y-12">
            <ArtikelKarten liste={neuste} reihe ebene={3} />
            <div className="hebe">
              <Knopf href="/wissen" art="leise">
                {wissen.link || "Alle Artikel"}
              </Knopf>
            </div>
          </div>
        </Abschnitt>
      )}

      {/* 12. FAQ, die acht haeufigsten */}
      <Abschnitt id="fragen" titel="Was vorher gefragt wird.">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-16">
          <div className="hebe lg:sticky lg:top-28 lg:self-start">
            <p className="max-w-[34ch] text-[17px] leading-[1.55] text-grau">Die acht häufigsten. Alle weiteren, nach Gruppen geordnet, auf einer eigenen Seite.</p>
            <div className="mt-6">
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

      {/* 13. Wer dahinter steht — die Menschen aus content/team.md (seit 18.10.2026) */}
      <TeamAbschnitt />

      {/* 14. Schluss: noch einmal ein Foto, noch einmal der eine Knopf */}
      <section className="relative overflow-clip">
        <Foto name="schluss" schleier="stark" sizes="100vw" className="absolute inset-0" bildKlasse="parallax" />
        <div className="nacht-text ueber-foto mx-auto flex min-h-[560px] w-full max-w-[1280px] flex-col justify-end px-5 pb-16 pt-36 sm:min-h-[660px] sm:px-8 sm:pb-24">
          <h2 className="hebe max-w-[18ch] text-[40px] font-extrabold leading-[0.98] tracking-[-0.035em] text-tinte sm:text-[64px]">{schluss.titel}</h2>
          {schluss.untertitel && (
            <p className="hebe mt-5 max-w-[46ch] text-[18px] leading-[1.45] text-tinte/85 sm:text-[21px]" style={VERZUG(80)}>
              {schluss.untertitel}
            </p>
          )}
          <div className="hebe mt-8 flex flex-wrap items-center gap-x-5 gap-y-3" style={VERZUG(160)}>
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
