import Link from "next/link";
import Markdown from "@/components/Markdown";
import { inhalt } from "@/lib/inhalte";
import { abschnitte } from "@/lib/kopf";

/**
 * Eine Woche, in die das Leben hineinhaengt: was dazwischenkommt, faellt als
 * schwarzer Balken von oben und schiebt den Plan nach unten (globals.css,
 * .woche). Drei Eingriffe, alle aus Regeln, die in web/ so gebaut sind — ein
 * fester Termin (Match) ersetzt die Einheit, eine kurze Nacht stuft die harte
 * Einheit zurueck (R-14, lib/gating.ts), ein belegter Nachmittag verschiebt
 * die Kraft in ein freies Fenster (lib/tagesbloecke.ts).
 *
 * Eine Liste von Tagen statt einer Tabelle: am Handy stehen sie untereinander.
 * Vorleser hoeren je Tag „dazwischen“, „vorher“ und „danach“.
 */
type Tag = { tag: string; name: string; leben?: { was: string; wann?: string; lang: 1 | 2 | 3 }; vorher: string; nachher: string };

const WOCHE: Tag[] = [
  { tag: "Mo", name: "Montag", vorher: "Ruhetag", nachher: "Ruhetag" },
  { tag: "Di", name: "Dienstag", leben: { was: "Match", wann: "20:00", lang: 2 }, vorher: "Lauftreff 19:00", nachher: "Match statt Lauftreff" },
  { tag: "Mi", name: "Mittwoch", leben: { was: "4 h Schlaf", lang: 3 }, vorher: "Intervalle 6×800 m", nachher: "30 Min ruhig" },
  { tag: "Do", name: "Donnerstag", vorher: "Grundlage 60 Min", nachher: "Intervalle 6×800 m" },
  { tag: "Fr", name: "Freitag", leben: { was: "Sitzung", wann: "14–16", lang: 1 }, vorher: "Kraft 17:00", nachher: "Kraft 07:00" },
  { tag: "Sa", name: "Samstag", vorher: "Rad 90 Min", nachher: "Rad 60 Min" },
  { tag: "So", name: "Sonntag", vorher: "Longrun 90 Min", nachher: "Longrun 90 Min" },
];

export default function Woche() {
  const problem = inhalt("start/problem.md");
  const funktionen = inhalt("start/funktionen.md");
  const plan = abschnitte(funktionen.text).teile.find((t) => t.titel === "Trainingsplan");
  if (!plan) throw new Error("content/start/funktionen.md: der Abschnitt „Trainingsplan“ fehlt — die Woche auf der Startseite zeigt ihn.");
  return (
    <section id="problem" className="hell woche">
      <header className="breit woche-kopf">
        <h2 className="hebe titel-riese">{problem.kopf.titel}</h2>
        <div className="hebe woche-text">
          <Markdown text={problem.text} />
        </div>
        <div className="hebe woche-text">
          <h3 className="titel-block">{funktionen.kopf.titel_trainingsplan}</h3>
          <p>{plan.text}</p>
          <Link href="/funktionen#trainingsplan" className="weg">
            {funktionen.kopf.link}
            <span className="sr-only">: Trainingsplan</span>
          </Link>
        </div>
      </header>
      <figure>
        <ol className="woche-tage">
          {WOCHE.map((t) => {
            const gleich = t.vorher === t.nachher;
            return (
              <li key={t.tag} className={t.leben ? `woche-tag woche-mit-${t.leben.lang}` : "woche-tag"}>
                {t.leben && (
                  <p className="woche-leben">
                    <span className="sr-only">Dazwischen: </span>
                    {t.leben.was} {t.leben.wann && <small>{t.leben.wann}</small>}
                  </p>
                )}
                <p className="woche-name">
                  <span aria-hidden="true">{t.tag}</span>
                  <span className="sr-only">{t.name}</span>
                </p>
                <p className="woche-plan">
                  {!gleich && (
                    <>
                      <span className="sr-only">Vorher: </span>
                      <s>{t.vorher}</s>
                      <span className="sr-only">, danach: </span>
                    </>
                  )}
                  <strong className={gleich ? "gleich" : undefined}>{t.nachher}</strong>
                </p>
              </li>
            );
          })}
        </ol>
        <figcaption className="breit">
          Beispielwoche. Der Match ersetzt den Lauftreff, die kurze Nacht stuft die harte Einheit zurück, die Sitzung schiebt die Kraft nach vorn — nach Regeln, nicht nach Gefühl.
        </figcaption>
      </figure>
    </section>
  );
}
