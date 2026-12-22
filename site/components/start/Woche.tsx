import Foto from "@/components/Foto";
import Markdown from "@/components/Markdown";
import { inhalt } from "@/lib/inhalte";

/**
 * Der Rebell bricht den starren Plan, der Wissenschaftler rechnet neu: die
 * Geschichte hinter dem Claim, seit dem 22.12.2026 direkt nach dem Hero. Vorher
 * stand sie im letzten Drittel, und „Run like a rebel“ blieb eine Behauptung.
 *
 * Darunter eine Woche, in die das Leben hineinhaengt: was dazwischenkommt, faellt als
 * schwarzer Balken von oben und schiebt den Plan nach unten (globals.css,
 * .woche). Drei Eingriffe, alle aus Regeln, die in web/ so gebaut sind — ein
 * fester Termin (Match) ersetzt die Einheit, eine kurze Nacht stuft die harte
 * Einheit zurueck (R-14, lib/gating.ts), ein belegter Nachmittag verschiebt
 * die Kraft in ein freies Fenster (lib/tagesbloecke.ts).
 *
 * Eine Liste von Tagen statt einer Tabelle: am Handy stehen sie untereinander.
 * Vorleser hoeren je Tag „dazwischen“, „vorher“ und „danach“.
 *
 * Wie weit der Plan reicht, steht seit dem 22.12.2026 nur noch bei den
 * Schritten: hier stand es ein zweites Mal.
 */
type Tag = { tag: string; name: string; leben?: { was: string; wann?: string; lang: 1 | 2 | 3 }; vorher: string; nachher: string };

const WOCHE: Tag[] = [
  { tag: "Mo", name: "Montag", vorher: "Ruhetag", nachher: "Ruhetag" },
  { tag: "Di", name: "Dienstag", leben: { was: "Match", wann: "20:00", lang: 2 }, vorher: "Lockerer Lauf 45 Min", nachher: "Match statt Lauf" },
  { tag: "Mi", name: "Mittwoch", leben: { was: "4 h Schlaf", lang: 3 }, vorher: "Intervalle 6×800 m", nachher: "30 Min ruhig" },
  { tag: "Do", name: "Donnerstag", vorher: "Grundlage 60 Min", nachher: "Intervalle 6×800 m" },
  { tag: "Fr", name: "Freitag", leben: { was: "Sitzung", wann: "14–16", lang: 1 }, vorher: "Kraft 17:00", nachher: "Kraft 07:00" },
  { tag: "Sa", name: "Samstag", vorher: "Rad 90 Min", nachher: "Rad 60 Min" },
  { tag: "So", name: "Sonntag", vorher: "Longrun 90 Min", nachher: "Longrun 90 Min" },
];

export default function Woche() {
  const problem = inhalt("start/problem.md");
  return (
    <section id="problem" className="rebell">
      <header className="breit rebell-kopf">
        <h2 className="hebe titel-riese">{problem.kopf.titel}</h2>
        <div className="hebe rebell-text">
          <Markdown text={problem.text} />
        </div>
        <div className="lamelle">
          <Foto name="problem" bisBreite={1400} sizes="(min-width: 768px) 60vw, 100vw" />
        </div>
      </header>
      <figure className="hell woche">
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
          Beispielwoche: verschoben nach Regeln, nicht nach Lust und Laune.
        </figcaption>
      </figure>
    </section>
  );
}
