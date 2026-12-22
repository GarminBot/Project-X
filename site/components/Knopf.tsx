/**
 * Der Knopf der Website: ein Parallelogramm im Winkel der Seite (globals.css,
 * .knopf). Zwei Staerken: `voll` (Signalrot mit Weiss, der eine Weg ins Konto)
 * und `leise` (weisser Umriss, alles andere). `klein` fuer die Kopfzeile.
 *
 * Schraeg ist nur die Flaeche dahinter, der Text steht gerade. Der Text
 * liegt in einem <span>: /bewegung.js setzt dort die Tage eines
 * Aktionscodes ein („14 Tage …“).
 *
 * Immer ein <a>: jeder Knopf dieser Website fuehrt irgendwohin.
 */
export default function Knopf({
  href,
  art = "voll",
  klein = false,
  className = "",
  children,
}: {
  href: string;
  art?: "voll" | "leise";
  klein?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <a href={href} className={["knopf", art === "voll" ? "knopf-voll" : "knopf-leise", klein ? "knopf-klein" : "", className].filter(Boolean).join(" ")}>
      <span>{children}</span>
    </a>
  );
}
