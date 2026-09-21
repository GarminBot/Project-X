/**
 * Der Knopf der Website: eine Pille, der Pfeil in seinem eigenen Kreis,
 * beim Klick ein Druckpunkt (globals.css, .knopf). Zwei Staerken: `voll`
 * (Akzent, der eine Weg ins Konto) und `leise` (Haarlinie, alles andere).
 * Innerhalb von .nacht wird der volle Knopf von selbst hell — die Tokens
 * drehen sich, die Komponente nicht.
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
    <a href={href} className={["knopf", art === "voll" ? "knopf-voll" : "knopf-leise", ohnePfeil ? "px-4 py-2.5" : "", "text-[15px]", className].join(" ")}>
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
