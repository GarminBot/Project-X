/**
 * Eine Flaeche, die in Phase 2 ein Bild bekommt (Screenshot aus dem
 * Demo-Konto oder eine SVG-Grafik). Bis dahin eine gestrichelte Flaeche mit
 * dem Hinweis, was dort hinkommt — fuer Vorleser unsichtbar, fuer den
 * Betreiber beim Lesen der Texte sichtbar. Die einzige Stelle der Website,
 * an der Text zentriert steht (siehe tests/design.test.mjs).
 */
export default function Platzhalter({ text, verhaeltnis = "aspect-[4/3]", className = "" }: { text: string; verhaeltnis?: string; className?: string }) {
  return (
    <div aria-hidden="true" className={`flex ${verhaeltnis} w-full items-center justify-center border border-dashed border-linie p-6 text-center text-[13px] text-grau ${className}`}>
      {text}
    </div>
  );
}
