/**
 * Die Messgroessen (lib/messgroessen.ts) als Tabelle: je Groesse eine Zeile, je Kalenderwoche eine Spalte.
 * Darunter, bei wem und wann. Nie der Text einer Nachricht.
 */

import { tonKlasse } from "@/lib/briefingLage";
import type { MessStand } from "@/lib/messgroessenLaden";

const tag = (iso: string): string => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
const wann = (d: Date): string =>
  d.toLocaleString("de-CH", { timeZone: "Europe/Zurich", weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export default function Messgroessen({ stand, namen }: { stand: MessStand; namen: ReadonlyMap<string, string> }) {
  const mitTreffern = stand.zeilen.filter((z) => stand.zuletzt.some((t) => t.id === z.id));
  return (
    <>
      <div className="-mx-1 overflow-x-auto">
        <table className="w-full min-w-[52rem] text-[13.5px]">
          <thead>
            <tr className="border-b border-hairline text-left text-[12px] font-medium text-muted">
              <th className="py-2 pr-3 font-medium">Messgrösse</th>
              <th className="py-2 pr-3 font-medium">Ziel</th>
              {stand.wochen.map((w, i) => (
                <th key={w} className="py-2 pl-2 text-right font-medium">
                  {i === stand.wochen.length - 1 ? "laufend" : tag(w)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {stand.zeilen.map((z) => (
              <tr key={z.id} className="border-b border-hairline align-top last:border-0">
                <td className="max-w-[22rem] py-2 pr-3">
                  {z.titel}
                  <p className="mt-0.5 text-[12px] leading-snug text-muted">{z.was}</p>
                </td>
                <td className="py-2 pr-3 text-[12.5px] text-muted">{z.ziel}</td>
                {z.je.map((f, i) => (
                  <td key={stand.wochen[i]} className={`tnum whitespace-nowrap py-2 pl-2 text-right text-[12.5px] ${f.ton ? tonKlasse(f.ton) : "text-ink"}`}>
                    {f.text}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {mitTreffern.length > 0 ? (
        <div className="mt-4 space-y-3 text-[12.5px]">
          <p className="text-muted">Diese und letzte Woche, bei wem und wann:</p>
          {mitTreffern.map((z) => (
            <p key={z.id} className="leading-relaxed">
              <span className="text-ink">{z.titel}: </span>
              <span className="tnum text-muted">
                {stand.zuletzt
                  .filter((t) => t.id === z.id)
                  .map((t) => `${namen.get(t.userId) ?? t.userId.slice(0, 8)} (${wann(t.am)})`)
                  .join(" · ")}
              </span>
            </p>
          ))}
        </div>
      ) : null}
    </>
  );
}
