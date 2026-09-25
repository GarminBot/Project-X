/**
 * Das Sniixx-Zeichen (die beiden i, Form „Schräg") als Inline-SVG.
 *
 * Dieselbe Zeichnung wie public/marke/sniixx.svg, aus der Favicon und
 * App-Icons entstehen; tests/marke.test.mjs hält beide gleich. Die Farben
 * folgen bewusst NICHT dem Dunkelmodus: das Zeichen sieht aus wie das Icon im
 * Tab und auf dem Home-Bildschirm — Signalrot mit weissen i, auch auf Russ
 * (so steht es in der Vorlage).
 */
export default function Zeichen({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true" focusable="false">
      <rect width="100" height="100" rx="22" fill="#d92b20"/>
      <path d="M32.39 47L45.39 47L39.36 78L26.36 78ZM57.14 38L70.14 38L62.36 78L49.36 78Z" fill="#ffffff"/>
      <path d="M35.89 29L48.89 29L46.36 42L33.36 42ZM60.64 20L73.64 20L71.11 33L58.11 33Z" fill="#ffffff"/>
    </svg>
  );
}
