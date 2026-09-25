/**
 * Der Knopf der Website, wie in der Vorlage „B2 · Signalrot": 48 px hoch,
 * Radius 10, der Pfeil in einem eigenen Feld, beim Klick ein Druckpunkt
 * (globals.css, .knopf). Zwei Staerken: `voll` (Signalrot, der eine Weg ins
 * Konto) und `leise` (Haarlinie, alles andere). Der volle Knopf bleibt auch
 * in der Nacht und dunkel Signalrot mit Weiss (--akzent-flaeche).
 *
 * Immer ein <a>: jeder Knopf dieser Website fuehrt irgendwohin.
 */
export default function Knopf({
  href,
  art = "voll",
  ohnePfeil = false,
  className = "",
  children,
}: {
  href: string;
  art?: "voll" | "leise";
  ohnePfeil?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <a href={href} className={["knopf", art === "voll" ? "knopf-voll" : "knopf-leise", ohnePfeil ? "px-5" : "", "text-[15px]", className].join(" ")}>
      <span className="py-1">{children}</span>
      {!ohnePfeil && (
        <span aria-hidden="true" className="knopf-pfeil">
          <svg className="h-3.5 w-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 8h10M9 4l4 4-4 4" />
          </svg>
        </span>
      )}
    </a>
  );
}
