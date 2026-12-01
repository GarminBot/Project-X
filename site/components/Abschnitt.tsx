/**
 * Ein Abschnitt der Startseite oder einer Unterseite: Haarlinie oben, ein
 * Kicker nur dort, wo er etwas ordnet (nicht ueber jedem Titel — das ist der
 * Rhythmus jeder generierten Seite), Ueberschrift links, darunter der
 * Inhalt. Der Kopf blendet beim Erreichen ein (.hebe).
 *
 * Groessen und Abstand kommen aus globals.css (.titel-abschnitt, .abschnitt),
 * seit dem 01.12.2026 eine Stufe kleiner und dichter.
 *
 * `nacht` stellt den Abschnitt auf den dunklen Grund (.nacht in globals.css):
 * dieselben Komponenten, andere Tokens.
 */
export default function Abschnitt({
  id,
  kicker,
  titel,
  einleitung,
  children,
  ohneLinie = false,
  nacht = false,
  eng = false,
  angebot = false,
}: {
  id?: string;
  kicker?: string;
  titel?: string;
  einleitung?: string;
  children?: React.ReactNode;
  ohneLinie?: boolean;
  nacht?: boolean;
  eng?: boolean;
  /** Die Einleitung nennt die Probezeit als Angebot: /bewegung.js setzt dort die Tage eines Aktionscodes ein. */
  angebot?: boolean;
}) {
  return (
    <section id={id} className={[nacht ? "nacht" : "", ohneLinie || nacht ? "" : "border-t border-linie"].join(" ")}>
      <div className={["mx-auto w-full max-w-[1280px] px-5 sm:px-8", eng ? "abschnitt-eng" : "abschnitt"].join(" ")}>
        {(kicker || titel) && (
          <header className="hebe mb-7 max-w-[64ch] sm:mb-9">
            {kicker && <p className="mb-2.5 text-[13px] font-semibold uppercase tracking-[0.06em] text-akzent">{kicker}</p>}
            {titel && <h2 className="titel-abschnitt text-tinte">{titel}</h2>}
            {einleitung && <p data-angebot={angebot || undefined} className="mt-3 max-w-[60ch] text-[16px] leading-[1.5] text-grau sm:text-[17px]">{einleitung}</p>}
          </header>
        )}
        {children}
      </div>
    </section>
  );
}
