import Markdown from "./Markdown";

/**
 * Ein Thema auf einer Unterseite: eine kraeftige Linie, links der Titel, der
 * Text beginnt auf der Achse in der Mitte (globals.css, .reihe). Mehrere
 * Reihen stehen in EINEM Abschnitt (.raum), schwarz oder weiss.
 */
export default function Reihe({ id, titel, text, children }: { id?: string; titel: string; text?: string; children?: React.ReactNode }) {
  return (
    <section id={id} className="reihe">
      <h2 className="hebe titel-reihe">{titel}</h2>
      <div className="hebe">
        {text && <Markdown text={text} />}
        {children}
      </div>
    </section>
  );
}
