// Seine Aenderung passt nicht in den Wochenumfang: womit geht sie doch? Vom Code durchgerechnet
// (28.12.2026).
//
// varianten (lib/planAenderung.ts) kuerzt nur die gewuenschte Einheit selbst, und erst ab 40 Minuten.
// Bei einem Tausch («Intervalle statt Kraft») oder einer kurzen Einheit blieb die Liste leer, und der
// Coach rechnete sich selbst etwas aus, das der Code danach ablehnte. Hier bleibt seine Aenderung,
// wie er sie will, und Platz macht der lockere Umfang derselben Woche, in der Reihenfolge der Regel
// (lib/kuerzen.ts nimmUmfang): zuerst kuerzer, und als zweite Moeglichkeit faellt eine lockere
// Einheit weg. Harte Einheiten, der lange Lauf, Termine und Abgemachtes bleiben.
//
// Nur ein Angebot: gespeichert wird erst, was er waehlt. Rein, ohne Datenbank.

import { nimmUmfang } from "./kuerzen";
import { minutenDerSportart } from "./lastJeSportart";
import { tagText, type PlanOperation, type PlanZeile } from "./planAenderung";
import type { Befund } from "./planSanity";
import type { SportFamilie } from "./sportFamilie";
import { wochenMontag } from "./time";

export type UmfangVariante = { text: string; ops: PlanOperation[] };

const LANG = /(?<![a-zäöü])(?:lange[rsn]?|long ?run|longrun)(?![a-zäöü])/i;
const slotVon = (z: { slot?: string | null }) => z.slot ?? "ganztags";
/** Steht dort ein Paar, muss der Aufruf sagen, welche der beiden gemeint ist. */
const haelfte = (z: PlanZeile): Pick<PlanOperation, "slot"> => (slotVon(z) === "ganztags" ? {} : { slot: slotVon(z) });
const amTag = (z: PlanZeile) => `am ${z.date}${slotVon(z) === "ganztags" ? "" : `, slot ${slotVon(z)}`}`;

export function umfangVarianten(a: {
  ops: readonly PlanOperation[];
  /** Der Plan ab heute, vor der Aenderung und mit ihr. */
  vorher: readonly PlanZeile[];
  nachher: readonly PlanZeile[];
  heute: string;
  sperrt: readonly Befund[];
  hauptsport: string | null;
  /** Steht aus einem anderen Grund fest (die Einheit einer Verabredung). */
  istFest?: (z: PlanZeile) => boolean;
  /** Bricht der Plan mit diesen Operationen neu etwas? */
  gehtDurch: (ops: PlanOperation[]) => boolean;
}): UmfangVariante[] {
  const konflikte = a.sperrt.flatMap((b) => (b.art === "umfang" && b.datum && b.minuten != null && b.hoechstens != null ? [{ montag: b.datum, zuViel: b.minuten - b.hoechstens, sport: b.sport as SportFamilie | undefined }] : []));
  // Zwei Wochen auf einmal oder daneben ein anderer Konflikt: jede Kombination waere geraten.
  if (konflikte.length !== a.sperrt.length || new Set(konflikte.map((k) => k.montag)).size !== 1) return [];
  const { montag } = konflikte[0];
  const dauer = (z: PlanZeile) => z.durationMin ?? 0;
  const inSport = (z: PlanZeile, sport: SportFamilie | undefined) => !sport || minutenDerSportart(z, sport, a.hauptsport) === dauer(z);
  /** Was er eben aendert, macht nicht selbst Platz, und was heute schon erledigt ist, auch nicht. */
  const unberuehrt = (z: PlanZeile) => a.vorher.some((v) => v.date === z.date && slotVon(v) === slotVon(z) && v.title === z.title && dauer(v) === dauer(z));
  const locker = (z: PlanZeile) =>
    z.date >= a.heute && wochenMontag(z.date) === montag && z.sessionTyp === "z1z2" && dauer(z) > 0 && !z.outcome && !z.pinned && !z.rennen && a.istFest?.(z) !== true && unberuehrt(z);
  /** Die lange der Woche: die laengste lockere, auch neben einer, die feststeht, und was so heisst. */
  const lockere = a.nachher.flatMap((z, i) => (wochenMontag(z.date) === montag && z.sessionTyp === "z1z2" ? [i] : []));
  const laengste = lockere.length > 1 ? lockere.reduce((x, y) => (dauer(a.nachher[y]) > dauer(a.nachher[x]) ? y : x)) : null;
  const lange = new Set(lockere.filter((i) => i === laengste || LANG.test(a.nachher[i].title)));
  const out: UmfangVariante[] = [];

  let zeilen = [...a.nachher];
  const davor = new Map<number, number>();
  // Zuerst die Sportart mit eigener Grenze: was dort wegfaellt, zaehlt auch fuer die ganze Woche.
  for (const k of [...konflikte].sort((x, y) => Number(y.sport != null) - Number(x.sport != null))) {
    const schon = [...davor].reduce((s, [i, von]) => s + (inSport(zeilen[i], k.sport) ? von - dauer(zeilen[i]) : 0), 0);
    const stellen = zeilen.flatMap((z, i) => ((locker(z) || davor.has(i)) && inSport(z, k.sport) ? [i] : []));
    const r = nimmUmfang(zeilen, stellen, lange, k.zuViel - schon);
    zeilen = r.zeilen;
    for (const [i, von] of r.gekuerzt) if (!davor.has(i)) davor.set(i, von);
  }
  if (davor.size > 0) {
    // Titel und Beschreibung gehoeren mit in den Aufruf: `edit` aendert nur, was darin steht (R-148), und
    // sonst stuende «40 Min locker» ueber 30 geplanten Minuten.
    const kuerzer = [...davor]
      .map(([i, von]) => {
        const z = a.nachher[i];
        const neu = zeilen[i];
        return { z, von, felder: { durationMin: dauer(neu), ...(neu.title !== z.title ? { title: neu.title } : {}), ...(neu.detail !== z.detail ? { detail: neu.detail } : {}) } };
      })
      .sort((x, y) => x.z.date.localeCompare(y.z.date));
    const ops: PlanOperation[] = [...a.ops, ...kuerzer.map(({ z, felder }) => ({ action: "edit", date: z.date, ...haelfte(z), ...felder }))];
    if (a.gehtDurch(ops)) {
      const aufruf = (f: (typeof kuerzer)[number]["felder"]) =>
        [`durationMin ${f.durationMin}`, ...(f.title ? [`title «${f.title}»`] : []), ...(f.detail ? [`detail «${f.detail}»`] : [])].join(", ");
      out.push({ ops, text: `dazu ${kuerzer.map(({ z, von, felder }) => `«${z.title}» am ${tagText(z.date)} ${felder.durationMin} statt ${von} Minuten (edit ${amTag(z)} mit ${aufruf(felder)})`).join(" und ")}` });
    }
  }

  // Die kleinste, die reicht. Der lange Lauf und die laengste lockere bleiben.
  const weg = a.nachher
    .filter((z, i) => locker(z) && !lange.has(i) && konflikte.every((k) => inSport(z, k.sport)))
    .sort((x, y) => dauer(x) - dauer(y))
    .map((z) => ({ z, ops: [...a.ops, { action: "clear", date: z.date, ...haelfte(z) }] as PlanOperation[] }));
  const reicht = weg.find(({ z, ops }) => konflikte.every((k) => dauer(z) >= k.zuViel) && a.gehtDurch(ops)) ?? weg.find(({ ops }) => a.gehtDurch(ops));
  if (reicht) out.push({ ops: reicht.ops, text: `dazu fällt «${reicht.z.title}» am ${tagText(reicht.z.date)} weg, ${dauer(reicht.z)} Minuten (clear ${amTag(reicht.z)})` });
  return out;
}
