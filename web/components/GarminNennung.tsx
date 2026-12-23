import { alsZeile } from "@/lib/garminNennung";

/**
 * Die Quelle neben Werten aus Garmin-Geraeten — Wortlaut und Regeln stehen in
 * lib/garminNennung.ts, hier wird sie nur gezeichnet.
 *
 * Klein und gedeckt, aber immer als Text beim Titel. Kein `truncate` und nie
 * hinter einem Tipp: wird der Geraetename abgeschnitten oder versteckt, ist die
 * Quelle nicht genannt. Ohne Garmin-Werte (text null) steht nichts da.
 *
 * `inline` fuer eine Angabe mitten in einer Zeile: Groesse und Farbe kommen
 * dann von der Zeile, und der erste Buchstabe bleibt, wie er ist.
 */
export default function GarminNennung({ text, inline = false, className = "" }: { text: string | null | undefined; inline?: boolean; className?: string }) {
  if (!text) return null;
  if (inline)
    return (
      <span data-nennung="garmin" className={className || undefined}>
        {text}
      </span>
    );
  return (
    <p data-nennung="garmin" className={`text-[11.5px] leading-snug text-muted ${className}`.trim()}>
      {alsZeile(text)}
    </p>
  );
}
