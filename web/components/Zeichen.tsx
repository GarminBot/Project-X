/**
 * Das Sniixx-Zeichen (die beiden i) als Inline-SVG — für die Kopfzeile.
 *
 * Dieselbe Zeichnung wie public/marke/sniixx.svg, aus der Favicon, App-Icons
 * und das Icon der iOS-App entstehen, und wie das Favicon der Website;
 * tests/marke.test.mjs hält alle gleich. Die Farben folgen bewusst NICHT dem
 * Dunkelmodus: das Zeichen sieht aus wie das Icon im Tab und auf dem
 * Home-Bildschirm.
 */
export default function Zeichen({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true" focusable="false">
      <rect width="64" height="64" rx="10" fill="#121615"/>
      <rect x="19" y="27" width="9" height="23" rx="1.5" fill="#8bd4ab"/>
      <rect x="36" y="27" width="9" height="23" rx="1.5" fill="#8bd4ab"/>
      <rect x="19" y="14" width="9" height="9" rx="1.5" fill="#8bd4ab"/>
      <rect x="36" y="14" width="9" height="9" rx="1.5" fill="#8bd4ab"/>
    </svg>
  );
}
