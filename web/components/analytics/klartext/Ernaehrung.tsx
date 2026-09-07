/**
 * Ernaehrung ueber den Zeitraum: die Schnitte als Zellen, Kalorien je Tag
 * als Balken mit dem Protein als Linie, darunter die letzten Tage als
 * Tabelle mit Quelle. Alles aus derselben Aggregation wie /ernaehrung.
 */

import { datumPunkt } from "@/lib/svgChart";
import { Kennzahlen } from "./Rahmen";
import { ERKLAERUNG } from "@/lib/erklaerungen";
import Zeitreihe from "./Zeitreihe";

export type ErnaehrungTag = { date: string; calories: number; carbs: number; protein: number; fat: number; entries: number; quellen: string[] };

export default function Ernaehrung({ tage, ziel, gewichtKg }: { tage: ErnaehrungTag[]; ziel: { calories: number; carbs: number; protein: number; fat: number } | null; gewichtKg: number | null }) {
  const mit = tage.filter((d) => d.entries > 0);
  if (mit.length === 0) {
    return (
      <p className="rounded-[6px] border border-dashed border-hairline px-3 py-4 text-[13px] text-muted">
        Noch keine Mahlzeiten erfasst. Ein Foto im Chat oder ein Satz an den Coach reicht — oder Cronometer über Apple Health.
      </p>
    );
  }
  const schnitt = (f: (d: ErnaehrungTag) => number) => Math.round(mit.reduce((s, d) => s + f(d), 0) / mit.length);
  const kcal = schnitt((d) => d.calories);
  const protein = schnitt((d) => d.protein);
  const carbs = schnitt((d) => d.carbs);
  const fat = schnitt((d) => d.fat);
  const proteinProKg = gewichtKg && gewichtKg > 0 ? Math.round((protein / gewichtKg) * 10) / 10 : null;

  const detail = tage.map((d) =>
    d.entries > 0
      ? `${d.calories.toLocaleString("de-CH")} kcal · Protein ${Math.round(d.protein)} g · Kohlenhydrate ${Math.round(d.carbs)} g · Fett ${Math.round(d.fat)} g · ${d.entries} ${d.entries === 1 ? "Eintrag" : "Einträge"}${d.quellen.length ? ` (${d.quellen.join(", ")})` : ""}`
      : "nichts erfasst",
  );

  return (
    <div className="space-y-4">
      <Kennzahlen
        klein
        zellen={[
          { label: "Ø Kalorien", info: ERKLAERUNG.ernaehrungSchnitt({ tage: mit.length }), wert: kcal.toLocaleString("de-CH"), einheit: "kcal", notiz: ziel ? `Ziel heute ${ziel.calories.toLocaleString("de-CH")}` : `an ${mit.length} Tagen mit Einträgen` },
          { label: "Ø Protein", wert: String(protein), einheit: "g", notiz: ziel ? `Ziel ${Math.round(ziel.protein)} g` : null },
          { label: "Ø Kohlenhydrate", wert: String(carbs), einheit: "g", notiz: ziel ? `Ziel ${Math.round(ziel.carbs)} g` : null },
          { label: "Ø Fett", wert: String(fat), einheit: "g", notiz: ziel ? `Ziel ${Math.round(ziel.fat)} g` : null },
          { label: "Protein je kg", info: ERKLAERUNG.proteinProKg(), wert: proteinProKg != null ? proteinProKg.toFixed(1) : null, einheit: "g/kg", leerGrund: "kein Gewicht", notiz: proteinProKg != null ? "Richtwert 1.4–2.0 für Ausdauer" : "Gewicht dem Coach nennen" },
        ]}
      />
      <Zeitreihe
        tage={tage.map((d) => d.date)}
        serien={[
          { name: "Kalorien", werte: tage.map((d) => (d.entries > 0 ? d.calories : null)), art: "balken", farbe: "tick", format: "zahl", markerWert: true },
          { name: "Protein", werte: tage.map((d) => (d.entries > 0 ? d.protein : null)), art: "linie", farbe: "brand", achse: "rechts", glatt: true, format: "zahl", markerWert: true },
        ]}
        links={{ min: 0, einheit: "kcal" }}
        rechts={{ min: 0, einheit: "g Protein" }}
        linien={ziel ? [{ wert: ziel.calories, label: `Ziel ${ziel.calories.toLocaleString("de-CH")} kcal`, farbe: "muted" }] : []}
        detail={detail}
        beschreibung="Kalorien und Protein je Tag"
        hoehe={280}
      />
      <table className="w-full text-[12.5px]">
        <thead>
          <tr className="text-left text-[11px] uppercase tracking-[0.06em] text-faint">
            <th className="py-1 font-medium">Tag</th>
            <th className="py-1 text-right font-medium">kcal</th>
            <th className="hidden py-1 text-right font-medium sm:table-cell">P / K / F</th>
            <th className="py-1 text-right font-medium">Einträge</th>
            <th className="hidden py-1 text-right font-medium sm:table-cell">Quelle</th>
          </tr>
        </thead>
        <tbody>
          {[...tage]
            .reverse()
            .filter((d) => d.entries > 0)
            .slice(0, 7)
            .map((d) => (
              <tr key={d.date} className="border-t border-hairline">
                <td className="tnum py-1.5 font-mono text-[11.5px] text-muted">{datumPunkt(d.date)}</td>
                <td className="tnum py-1.5 text-right text-ink">{d.calories.toLocaleString("de-CH")}</td>
                <td className="tnum hidden py-1.5 text-right text-muted sm:table-cell">
                  {Math.round(d.protein)} / {Math.round(d.carbs)} / {Math.round(d.fat)}
                </td>
                <td className="tnum py-1.5 text-right text-muted">{d.entries}</td>
                <td className="hidden py-1.5 text-right text-muted sm:table-cell">{d.quellen.join(", ")}</td>
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
}
