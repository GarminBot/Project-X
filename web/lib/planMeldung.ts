// Die EINE Nachricht zu Planaenderungen, die ohne den Athleten geschahen (lib/planProtokoll.ts).
//
// Bis zum 23.12.2026 aenderten die Netze der Nacht (Abstand harter Tage, Kraft, feste Regeln, offene
// Krankheit) und der automatische Neuaufbau den Plan, und niemand sagte es. Der Athlet sah am
// Morgen eine andere Einheit und fragte nach. Jetzt sammelt eine Nachricht, was sich in den
// naechsten Tagen geaendert hat: was, statt was, und warum. Im Gespraech sagt es der Coach selbst.
//
// Fester Text ohne Modell: jede Zeile steht so im Protokoll. Rein; gesendet wird in
// lib/planMeldungPflege.ts.

import { ersatzArt } from "./ersatzTitel";
import { falte } from "./falte";
import type { ProtokollInhalt } from "./planProtokoll";
import { STARTWERTE } from "./startwerte";
import { shiftIsoDate, weekdayShortZurich } from "./time";
import { mitKurzenDaten } from "./zeitformat";

export type MeldeEintrag = {
  id: string;
  grund: string;
  art: string;
  datum: string;
  slot: string;
  vorher: ProtokollInhalt | null;
  nachher: ProtokollInhalt | null;
};
type PlanStand = { date: string; title: string; durationMin?: number | null };

const tag = (iso: string) => `${weekdayShortZurich(iso)} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
const istRuhe = (z: ProtokollInhalt | null) => z == null || z.sessionTyp === "ruhe";
/** «Huefte» und «Hüfte» sind dieselbe Einheit (lib/umlaute.ts). */
const gleicherTitel = (a: { title: string }, b: { title: string }) => falte(a.title) === falte(b.title);
/** Steht im Titel schon ein Zitat («Locker statt «X»»), wird es zum inneren. */
const name = (z: ProtokollInhalt, mitDauer: boolean) => `«${z.title.replace(/«/g, "‹").replace(/»/g, "›")}»${mitDauer && z.durationMin ? ` (${z.durationMin} Min)` : ""}`;

/** Der Satz zu einem Tag; null, wenn der Athlet keinen Unterschied sieht. */
export function aenderungInWorten(vorher: ProtokollInhalt | null, nachher: ProtokollInhalt | null): string | null {
  if (vorher == null || (istRuhe(vorher) && istRuhe(nachher))) return null;
  if (nachher && nachher.date !== vorher.date) return `${tag(nachher.date)}: ${name(gleicherTitel(nachher, vorher) ? nachher : vorher, false)} vom ${tag(vorher.date)} hierhin verschoben`;
  if (istRuhe(nachher)) return `${tag(vorher.date)}: ${name(vorher, false)} fällt weg`;
  if (istRuhe(vorher)) return `${tag(vorher.date)}: ${name(nachher!, true)} statt Ruhetag`;
  // Der Ersatz der Beschwerden-Sperre nennt die alte Einheit schon im Titel: einmal reicht.
  if (ersatzArt(nachher!.title) === "locker" && ersatzArt(vorher.title) == null) {
    const [neu, alt] = [nachher!.durationMin, vorher.durationMin];
    return `${tag(vorher.date)}: locker statt ${name(vorher, false)}${neu ? ` (${neu}${alt && alt !== neu ? ` statt ${alt}` : ""} Min)` : ""}`;
  }
  if (!gleicherTitel(nachher!, vorher)) return `${tag(vorher.date)}: ${name(nachher!, true)} statt ${name(vorher, true)}`;
  if (nachher!.durationMin !== vorher.durationMin && nachher!.durationMin && vorher.durationMin) return `${tag(vorher.date)}: ${name(nachher!, false)} dauert neu ${nachher!.durationMin} statt ${vorher.durationMin} Minuten`;
  if (nachher!.slot !== vorher.slot && nachher!.slot !== "ganztags") return `${tag(vorher.date)}: ${name(nachher!, false)} neu ${nachher!.slot === "am" ? "am Morgen" : "am Abend"}`;
  return null;
}

/** Geht es um heute? Dann wartet die Nachricht nicht auf den naechsten Planlauf (lib/planMeldungPflege.ts). */
export function betrifftHeute(eintraege: readonly MeldeEintrag[], heute: string): boolean {
  return eintraege.some((e) => e.vorher?.date === heute || e.nachher?.date === heute);
}

/**
 * Mehrere Aenderungen derselben Einheit sind fuer ihn eine: vom ersten Vorher zum letzten Nachher.
 * Gemeldet wird nur, was heute noch so im Plan steht und die naechsten Tage betrifft. Eine Vorschau
 * aus dem Standardrhythmus war nie eine Zusage. null = nichts zu sagen.
 */
export function planMeldungText(eintraege: readonly MeldeEintrag[], plan: readonly PlanStand[], heute: string): string | null {
  const bis = shiftIsoDate(heute, STARTWERTE.planProtokoll.meldenTage);
  type Kette = { vorher: ProtokollInhalt | null; nachher: ProtokollInhalt | null; gruende: string[] };
  const ketten: Kette[] = [];
  for (const e of eintraege) {
    const wo = e.vorher ?? e.nachher;
    if (!wo) continue;
    // Am selben Platz UND dieselbe Einheit: bei einem Tausch steht dort eben noch die andere, und aus
    // zwei Verschiebungen wuerde eine falsche («Lauf» statt «Intervalle» am selben Tag).
    const k = ketten.find((x) => x.nachher && e.vorher && x.nachher.date === e.vorher.date && x.nachher.slot === e.vorher.slot && gleicherTitel(x.nachher, e.vorher));
    if (k) {
      k.nachher = e.nachher;
      if (!k.gruende.includes(e.grund)) k.gruende.push(e.grund);
    } else ketten.push({ vorher: e.vorher, nachher: e.nachher, gruende: [e.grund] });
  }
  const stehtNoch = (k: Kette) =>
    k.nachher == null
      ? !plan.some((p) => p.date === k.vorher!.date && gleicherTitel(p, k.vorher!))
      : plan.some((p) => p.date === k.nachher!.date && gleicherTitel(p, k.nachher!) && p.durationMin === k.nachher!.durationMin);
  const zeilen = ketten
    .filter((k) => k.vorher?.herkunft !== "standard" && stehtNoch(k))
    .map((k) => ({ am: (k.nachher ?? k.vorher)!.date, text: aenderungInWorten(k.vorher, k.nachher), gruende: k.gruende }))
    .filter((z): z is typeof z & { text: string } => z.text != null && z.am >= heute && z.am <= bis)
    .sort((a, b) => a.am.localeCompare(b.am));
  if (zeilen.length === 0) return null;

  const zeigen = zeilen.slice(0, STARTWERTE.planProtokoll.meldenZeilen);
  const rest = zeilen.length - zeigen.length;
  const gruende = [...new Set(zeigen.flatMap((z) => z.gruende))];
  // Ein Grund fuer alles steht einmal oben, sonst hinter der ersten Zeile, die er betrifft.
  const einer = gruende.length === 1;
  const schon = new Map<string, string>();
  const warum = (z: (typeof zeigen)[number]): string => {
    if (einer) return "";
    const grund = z.gruende.join(" ");
    const wann = schon.get(grund);
    if (wann) return wann === z.am ? ", aus demselben Grund" : `, aus demselben Grund wie am ${tag(wann)}`;
    schon.set(grund, z.am);
    return `. ${grund}`;
  };
  // Eine feste Regel als Grund nennt ihre Daten roh («bis 2027-01-31»).
  return mitKurzenDaten([
    `**Dein Plan hat sich geändert.**${einer ? ` ${gruende[0]}` : ""}`,
    "",
    ...zeigen.map((z) => `- ${z.text}${warum(z)}`),
    ...(rest > 0 ? [`- und ${rest} weitere ${rest === 1 ? "Änderung" : "Änderungen"} unter «Plan»`] : []),
    "",
    "Passt dir etwas davon nicht, schreib mir.",
  ].join("\n"));
}
