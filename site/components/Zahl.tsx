/**
 * Eine grosse Zahl mit ihrem Satz. Die Zahl steht fertig im HTML — fuer
 * Vorleser, Suchmaschinen und Browser ohne Skript — und wird von
 * /bewegung.js nur beim ersten Erscheinen hochgezaehlt (data-zaehler).
 *
 * Jede Zahl kommt aus lib/zahlen.ts, also aus dem Code der App. Hier steht
 * keine getippte.
 */
export default function Zahl({ wert, einheit, text, className = "" }: { wert: number | string; einheit?: string; text: string; className?: string }) {
  return (
    <div className={`hebe ${className}`}>
      <p className="ziffern text-[56px] font-extrabold leading-none tracking-[-0.045em] text-tinte sm:text-[72px]">
        <span data-zaehler={String(wert)}>{wert}</span>
        {einheit && <span className="ml-1 text-[22px] font-bold tracking-normal text-grau sm:text-[26px]">{einheit}</span>}
      </p>
      <p className="mt-3 max-w-[26ch] text-[15px] leading-[1.5] text-grau sm:text-[16px]">{text}</p>
    </div>
  );
}
