import type { Metadata } from "next";
import Link from "next/link";
import Abschnitt from "@/components/Abschnitt";
import Bild from "@/components/Bild";
import DieselbeZahl from "@/components/DieselbeZahl";
import Faq from "@/components/Faq";
import Beispielwoche from "@/components/grafik/Beispielwoche";
import Datenfluss from "@/components/grafik/Datenfluss";
import Regelkette from "@/components/grafik/Regelkette";
import Sportarten from "@/components/grafik/Sportarten";
import Markdown from "@/components/Markdown";
import Preise from "@/components/Preise";
import Telegram from "@/components/Telegram";
import { kanonisch, registrierenUrl } from "@/lib/app";
import type { BildName } from "@/lib/bilder";
import { startFragen } from "@/lib/faq";
import { inhalt } from "@/lib/inhalte";
import { abschnitte } from "@/lib/kopf";
import { MORGEN } from "@/lib/nachrichten";
import { slug } from "@/lib/slug";
import { ZAHLEN } from "@/lib/zahlen";

/**
 * Die Startseite, eine lange Seite in der Reihenfolge aus
 * AUFTRAG-MARKETING-SEITE.md, Abschnitt 3. Jeder Abschnitt ist eine
 * Markdown-Datei unter content/start/ (Preise, FAQ und der Gruender-Text
 * kommen aus den Dateien der Unterseiten — eine Quelle), das Layout steht
 * hier. Die Bilder sind Screenshots aus dem Demo-Konto (public/bilder, in
 * beiden Themen) oder als HTML gesetzte Grafiken (components/grafik).
 */
export function generateMetadata(): Metadata {
  const { kopf } = inhalt("start/hero.md");
  return {
    title: { absolute: kopf.titel ? `Sniixx — ${kopf.titel}` : "Sniixx" },
    description: kopf.beschreibung || kopf.untertitel || undefined,
    alternates: { canonical: kanonisch("/") },
  };
}

const WEITER = "inline-block text-[16px] font-bold text-tinte underline decoration-linie underline-offset-[4px] hover:decoration-current";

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
 * "vor 06:52" statt einer Zahl, die in keiner Zeile steht. Titel aus content/start/funktionen.md; fehlt eine Zuordnung, bricht
 * der Bau statt einer leeren Zeile.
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
  return <Bild name={bild.name} alt={bild.alt} />;
}

export default function StartSeite() {
  const hero = inhalt("start/hero.md");
  const geraete = inhalt("start/geraete.md").kopf;
  const fakten = abschnitte(inhalt("start/fakten.md").text);
  const problem = inhalt("start/problem.md");
  const schritte = inhalt("start/schritte.md");
  const unterschiede = inhalt("start/unterschiede.md");
  const funktionen = inhalt("start/funktionen.md");
  const sportarten = inhalt("start/sportarten.md");
  const wissenschaft = inhalt("start/wissenschaft.md");
  const daten = inhalt("start/daten.md");
  const preise = inhalt("preise.md");
  const fragen = startFragen();
  const gruender = abschnitte(inhalt("ueber.md").text).teile.find((t) => t.titel === "Wer dahinter steht" && t.text.trim().length > 0);
  const schluss = inhalt("start/schluss.md").kopf;
  const knopf = hero.kopf.knopf || `${ZAHLEN.probezeit_tage} Tage kostenlos testen`;

  return (
    <>
      {/* 2. Hero */}
      <section className="mx-auto w-full max-w-[1200px] px-5 pb-12 pt-14 sm:px-8 sm:pb-16 sm:pt-20">
        <div className="grid gap-10 md:grid-cols-[minmax(0,7fr)_minmax(0,4fr)] md:items-end md:gap-14">
          <div>
            {hero.kopf.kicker && (
              <p className="mb-5 text-[13px] font-medium uppercase tracking-[0.08em] text-grau">{hero.kopf.kicker}</p>
            )}
            <h1 className="max-w-[16ch] text-[40px] font-extrabold leading-[1.0] tracking-[-0.03em] text-tinte sm:text-[56px] lg:text-[68px]">
              {hero.kopf.titel}
            </h1>
            {hero.kopf.untertitel && (
              <p className="mt-6 max-w-[42ch] text-[18px] leading-[1.45] text-grau sm:text-[20px]">{hero.kopf.untertitel}</p>
            )}
            <div className="mt-7">
              <a
                href={registrierenUrl()}
                className="inline-block rounded-full bg-akzent px-6 py-3.5 text-[16px] font-bold text-akzent-text hover:opacity-90"
              >
                {knopf}
              </a>
              {hero.kopf.hinweis && <p className="mt-3 text-[14px] text-grau">{hero.kopf.hinweis}</p>}
            </div>
          </div>
          <Bild
            name="dashboard-handy"
            alt="Das Dashboard auf dem Handy: die Schlagzeile des Tages, die Bereitschaft von der Uhr und der Tag als Achse mit Nacht, Morgenlauf und belegten Stunden"
            rahmen="handy"
            sofort
            className="hidden max-w-[340px] md:block md:justify-self-end"
          />
        </div>
        {hero.text && (
          <div className="mt-10">
            <Markdown text={hero.text} />
          </div>
        )}
      </section>

      {/* 3. Vertrauensstreifen: Geraete mit Stand, drei Fakten */}
      <section className="border-t border-linie">
        <div className="mx-auto flex w-full max-w-[1200px] flex-wrap gap-x-10 gap-y-2 px-5 py-4 text-[14px] leading-[1.5] text-grau sm:px-8">
          {geraete.im_einsatz && (
            <p>
              <span className="font-semibold text-tinte">Im Einsatz</span> {geraete.im_einsatz}
            </p>
          )}
          {geraete.vorbereitet && (
            <p>
              <span className="font-semibold text-tinte">Vorbereitet</span> {geraete.vorbereitet}
            </p>
          )}
        </div>
      </section>
      {fakten.teile.length > 0 && (
        <section className="border-y border-linie">
          <div className="mx-auto grid w-full max-w-[1200px] md:grid-cols-3">
            {fakten.teile.map((f, i) => (
              <div
                key={f.titel}
                className={["px-5 py-5 sm:px-8", i > 0 ? "border-t border-linie md:border-l md:border-t-0" : ""].join(" ")}
              >
                <p className="text-[15px] font-bold text-tinte">{f.titel}</p>
                <p className="mt-0.5 text-[15px] leading-[1.5] text-grau">{f.text}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 4. Das Problem — eine Woche als Fahrplan */}
      <Abschnitt id="problem" kicker={problem.kopf.kicker} titel={problem.kopf.titel} ohneLinie>
        <div className="grid gap-8 md:grid-cols-2 md:gap-14">
          <Markdown text={problem.text} />
          <Beispielwoche className="self-start" />
        </div>
      </Abschnitt>

      {/* 5. Vier Schritte — eine echte Reihenfolge, deshalb nummeriert */}
      <Abschnitt id="so-funktioniert-es" kicker={schritte.kopf.kicker} titel={schritte.kopf.titel}>
        {/* Zwei Spalten, auch breit: in vier Spalten waeren die Bilder zu klein zum Lesen. */}
        <ol className="grid gap-10 sm:grid-cols-2 md:gap-x-14">
          {abschnitte(schritte.text).teile.map((s, i) => (
            <li key={s.titel} className="border-t border-tinte pt-4">
              <p className="ziffern text-[13px] font-medium text-grau">{i + 1}</p>
              <h3 className="mt-2 text-[20px] font-bold leading-snug tracking-[-0.01em] text-tinte">{s.titel}</h3>
              <div className="mt-3 [&_p]:text-[16px]">
                <Markdown text={s.text} />
              </div>
              {SCHRITT_BILDER[i] ? (
                <Bild name={SCHRITT_BILDER[i].name} alt={SCHRITT_BILDER[i].alt} className="mt-5" />
              ) : (
                <Telegram nachrichten={MORGEN} hinweis="Die Morgennachricht des Demo-Kontos, wie sie ankommt." className="mt-5" />
              )}
            </li>
          ))}
        </ol>
      </Abschnitt>

      {/* 6. Was anders ist — drei Absaetze, Text und Bild wechseln die Seite */}
      <Abschnitt id="was-anders-ist" kicker={unterschiede.kopf.kicker} titel={unterschiede.kopf.titel}>
        <div>
          {abschnitte(unterschiede.text).teile.map((u, i) => (
            <div key={u.titel} className="grid gap-6 border-t border-linie py-10 first:border-t-0 first:pt-0 md:grid-cols-2 md:gap-14">
              <div className={i % 2 === 1 ? "md:order-2" : ""}>
                <h3 className="max-w-[28ch] text-[24px] font-extrabold leading-[1.1] tracking-[-0.02em] text-tinte sm:text-[28px]">{u.titel}</h3>
                <div className="mt-4">
                  <Markdown text={u.text} />
                </div>
              </div>
              {i === 0 ? (
                <Regelkette className="self-start" />
              ) : i === 1 ? (
                <DieselbeZahl className="self-start" />
              ) : (
                <Bild
                  name="chat-planaenderung"
                  alt="Ein Chat-Ausschnitt: das Turnier am Samstag ist dazugekommen, der Coach trägt es ein, legt die Radtour auf Freitag und kürzt den Longrun am Sonntag"
                  className="self-start"
                />
              )}
            </div>
          ))}
        </div>
      </Abschnitt>

      {/* 7. Funktionen — ein Tag als Fahrplan: Uhrzeit, Funktion, Bild; jede Zeile verlinkt auf ihren Abschnitt.
          Das Bild steht bis lg unter dem Text: mit drei Spalten blieben dem Text bei 768 px keine 170 px, und "Morgennachricht" lief ins Bild. */}
      <Abschnitt id="funktionen" kicker={funktionen.kopf.kicker} titel={funktionen.kopf.titel} einleitung={funktionen.kopf.untertitel}>
        <ol className="border-y border-tinte">
          {abschnitte(funktionen.text)
            .teile.map((k) => ({ k, f: fahrplanZeile(k.titel) }))
            .sort((a, b) => a.f.reihe - b.f.reihe)
            .map(({ k, f }, i) => (
              <li
                key={k.titel}
                className={[
                  "grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-4 gap-y-5 py-8 md:grid-cols-[6.5rem_minmax(0,1fr)] md:gap-x-10 md:py-10 lg:grid-cols-[6.5rem_minmax(0,1fr)_minmax(0,22rem)] xl:grid-cols-[7rem_minmax(0,1fr)_minmax(0,26rem)] xl:gap-x-14",
                  i > 0 ? "border-t border-linie" : "",
                ].join(" ")}
              >
                <p className="ziffern pt-1 text-[15px] font-medium text-grau md:pt-1.5 md:text-[17px]">
                  <span className="sr-only">Wann: </span>
                  {f.zeit}
                </p>
                <div>
                  <h3 className="text-[24px] font-extrabold leading-[1.1] tracking-[-0.02em] text-tinte sm:text-[28px]">{k.titel}</h3>
                  <div className="mt-3 max-w-[52ch] [&_p]:text-[16px]">
                    <Markdown text={k.text} />
                  </div>
                  <Link href={`/funktionen#${slug(k.titel)}`} className="mt-4 inline-block text-[15px] font-bold text-tinte underline decoration-linie underline-offset-[4px] hover:decoration-current">
                    {f.link}
                  </Link>
                </div>
                <div className="col-span-2 md:col-span-1 md:col-start-2 lg:col-start-auto lg:justify-self-end">{fahrplanBild(f.bild)}</div>
              </li>
            ))}
        </ol>
      </Abschnitt>

      {/* 8. Fuer wen */}
      <Abschnitt id="fuer-wen" kicker={sportarten.kopf.kicker} titel={sportarten.kopf.titel}>
        <div className="grid gap-8 md:grid-cols-2 md:gap-14">
          <Markdown text={sportarten.text} />
          <Sportarten className="self-start" />
        </div>
      </Abschnitt>

      {/* 9. Die Wissenschaft dahinter — der Datenfluss braucht die volle Breite, fuenf Kaesten passen in keine halbe Spalte */}
      <Abschnitt id="wissenschaft" kicker={wissenschaft.kopf.kicker} titel={wissenschaft.kopf.titel}>
        <div className="space-y-10">
          <div className="max-w-[62ch] space-y-6">
            <Markdown text={wissenschaft.text} />
            <Link href="/wissenschaft" className={WEITER}>
              {wissenschaft.kopf.link || "Mehr zur Wissenschaft"}
            </Link>
          </div>
          <Datenfluss />
        </div>
      </Abschnitt>

      {/* 10. Deine Daten */}
      <Abschnitt id="daten" kicker={daten.kopf.kicker} titel={daten.kopf.titel}>
        <div className="space-y-6">
          <Markdown text={daten.text} />
          <Link href="/datenschutz" className={WEITER}>
            {daten.kopf.link || "Zur Datenschutzerklärung"}
          </Link>
        </div>
      </Abschnitt>

      {/* 11. Preise — die Zahlen kommen aus dem Code */}
      <Abschnitt id="preise" kicker={preise.kopf.kicker} titel={preise.kopf.titel} einleitung={preise.kopf.untertitel}>
        <div className="space-y-6">
          <Preise />
          <Link href="/preise" className={WEITER}>
            {preise.kopf.link || "Alles zu Preisen und Abo"}
          </Link>
        </div>
      </Abschnitt>

      {/* 12. FAQ, die acht haeufigsten */}
      <Abschnitt id="fragen" kicker="Fragen" titel="Was vorher gefragt wird.">
        <div className="space-y-6">
          <Faq fragen={fragen} />
          <Link href="/faq" className={WEITER}>
            Alle Fragen und Antworten
          </Link>
        </div>
      </Abschnitt>

      {/* 13. Wer dahinter steht — erst, wenn der Text da ist (M9) */}
      {gruender && (
        <Abschnitt id="wer-dahinter-steht" kicker="Wer dahinter steht" titel={gruender.titel}>
          <div className="space-y-6">
            <Markdown text={gruender.text} />
            <Link href="/ueber" className={WEITER}>
              Mehr über Sniixx
            </Link>
          </div>
        </Abschnitt>
      )}

      {/* 14. Schluss */}
      <section className="border-t border-linie bg-toenung">
        <div className="mx-auto w-full max-w-[1200px] px-5 py-16 sm:px-8 sm:py-24">
          <h2 className="max-w-[20ch] text-[32px] font-extrabold leading-[1.02] tracking-[-0.03em] text-tinte sm:text-[48px]">{schluss.titel}</h2>
          {schluss.untertitel && <p className="mt-5 max-w-[48ch] text-[18px] leading-[1.5] text-grau sm:text-[20px]">{schluss.untertitel}</p>}
          <div className="mt-8">
            <a href={registrierenUrl()} className="inline-block rounded-full bg-akzent px-6 py-3.5 text-[16px] font-bold text-akzent-text hover:opacity-90">
              {schluss.knopf || knopf}
            </a>
            {schluss.hinweis && <p className="mt-3 text-[14px] text-grau">{schluss.hinweis}</p>}
          </div>
        </div>
      </section>
    </>
  );
}
