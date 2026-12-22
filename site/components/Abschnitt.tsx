import Link from "next/link";

/**
 * Ein Abschnitt der Startseite, schwarz oder weiss (`hell`). Die Ueberschrift
 * laeuft gross ueber die ganze Breite, die Einleitung beginnt auf der Achse in
 * der Mitte — derselben Linie, an der der Tag und der Vergleich geteilt sind
 * (globals.css, .raum). Kein Kicker, kein Strich, kein Kasten.
 *
 * `vorweg` steht fett vor der Einleitung, wenn der Abschnitt seinen Namen
 * nennen muss („Aus dem Wissen“). `weg` ist der Verweis darunter.
 */
export default function Abschnitt({
  id,
  titel,
  vorweg,
  einleitung,
  weg,
  hell = false,
  children,
}: {
  id?: string;
  titel?: string;
  vorweg?: string;
  einleitung?: string;
  weg?: { href: string; text: string };
  hell?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <section id={id} className={hell ? "raum hell" : "raum"}>
      {titel && (
        <header className="breit raum-kopf">
          <h2 className="hebe titel-riese">{titel}</h2>
          {(einleitung || weg) && (
            <div className="hebe">
              {einleitung && (
                <p>
                  {vorweg && <strong>{vorweg}. </strong>}
                  {einleitung}
                </p>
              )}
              {weg && (
                <Link href={weg.href} className="weg">
                  {weg.text}
                </Link>
              )}
            </div>
          )}
        </header>
      )}
      {children}
    </section>
  );
}
