// Eine Einheit kuerzer machen, samt Titel und Beschreibung (R-128): `aufDauer` fuer eine lockere,
// `nimmUmfang` fuer mehrere in der Reihenfolge der Regel, `eineWiederholungWeniger` fuer eine harte.
//
// Traegt eine Woche zu viel, weicht zuerst der Umfang. Bis zum 24.12.2026 kuerzte der Code nie
// selbst: «die Texte der Einheiten nennen ihre Dauer, eine gekuerzte Zeile widerspraeche ihnen».
// Hier geht der Text mit:
//   - Nennt er nur die ganze Dauer («ca. 50 Min locker im Grundlagenband, rund 8 km»), wird sie
//     ersetzt und eine geschaetzte Strecke im selben Verhaeltnis kleiner. Eine Obergrenze («hoechstens
//     12 km») stimmt weiter und bleibt.
//   - Nennt er Abschnitte («10 Min einlaufen, dann 3×6 Min …»), geht keine Rechnung sicher auf: die
//     Einheit wird zur gleichmaessigen lockeren, Steigerungen am Ende bleiben. Die Form ist
//     Abwechslung (Stufe 5), der Umfang Lastbegrenzung (Stufe 4).
//   - Steht in den Abschnitten etwas, das den Athleten schuetzt (Gehpausen, eine Stelle, die
//     schmerzt), bleibt die Einheit, wie sie ist: `null`.
// Rein, ohne Datenbank.

import { planDosis } from "./reiz";
import { STARTWERTE } from "./startwerte";

type Zeile = { title: string; detail: string; durationMin?: number | null };

/** «50 Min», «78–80 Min», «65 Minuten» — nicht «5:30 min/km». */
const ZEIT = /(?<!\d|\d[.,:])(\d{1,3})(?:\s*(?:–|-|bis)\s*(\d{1,3}))?(\s*min(?:uten?)?(?![a-zäöü]))(?!\s*\/)/gi;
/** Alles, was sonst noch eine Dauer oder eine Form sagt und sich nicht mitrechnen laesst; «6×20 s» am Ende stoert nicht. */
const ANDERE_ZEIT = /\d\s?[×x*]\s?\d+(?:\s*[–-]\s*\d+)?[\s-]*(?:min|m(?![\wäöüß])|km)|\bminute\s*\d|\d(?:[.,:]\d+)?\s*(?:h|std\.?|stunden?)(?![a-zäöü])|\d\s?['′](?!\d)|h(?:ä|ae)lfte|drittel/i;
/** Jede Minutenangabe, auch eine, die ZEIT nicht liest («7.5 Min»). */
const JEDE_ZEIT = /\d\s*min(?:uten?)?(?![a-zäöü])(?!\s*\/)/gi;
const STRECKE = /(?<![\d.,])(\d{1,2}(?:[.,]\d{1,2})?)(?:(\s*[–-]\s*)(\d{1,2}(?:[.,]\d{1,2})?))?(\s?km)(?![\/a-z])/gi;
const OBERGRENZE = /(?:h(?:ö|oe)chstens|maximal|max\.?|unter|bis|grenze(?:\s+von)?|nicht\s+(?:ü|ue)ber|l(?:ä|ae)ngster[^.;]*)\s*(?:zu|der|rund|ca\.?|~)?\s*$/i;
const SCHUTZ = /\bgeh(?:en|pause|minute|-)|\bwalk|schmerz|\bzieh(?:t|en)\b|abbrech|wade|knie|achill|schienbein|h(?:ü|ue)ft|ferse|r(?:ü|ue)cken/i;
const STEIGERUNG = /steigerung|strides?\b|antritt|\bsprint/i;

const runde = (km: number) => Math.round(km * 2) / 2;

/** Der Text mit der neuen Dauer, oder null, wenn er noch andere Zeiten nennt. */
export function mitDauer(text: string, alt: number, neu: number): string | null {
  if (ANDERE_ZEIT.test(text)) return null;
  let ersetzt = 0;
  const zeit = text.replace(ZEIT, (ganz, a: string, b: string | undefined, wort: string) => {
    const [von, bis] = [Number(a), Number(b ?? a)];
    if (von > alt + 2 || bis < alt - 2 || bis - von > 10) return ganz;
    ersetzt++;
    return `${neu}${wort}`;
  });
  if (ersetzt !== (text.match(JEDE_ZEIT)?.length ?? 0)) return null;
  return zeit.replace(STRECKE, (ganz, a: string, strich: string | undefined, b: string | undefined, einheit: string, ...rest: unknown[]) => {
    const stelle = rest.find((r): r is number => typeof r === "number") ?? 0;
    if (OBERGRENZE.test(zeit.slice(0, stelle))) return ganz;
    const komma = a.includes(",") || b?.includes(",") === true;
    const km = (s: string) => String(runde((Number(s.replace(",", ".")) * neu) / alt)).replace(".", komma ? "," : ".");
    return b != null && km(a) !== km(b) ? `${km(a)}${strich}${km(b)}${einheit}` : `${km(a)}${einheit}`;
  });
}

/** Was die Einheit ist, ohne ihre Form: «Lockerer Dauerlauf: Kadenz-Bloecke» ist ein lockerer Dauerlauf. */
const kopf = (titel: string) => titel.split(/\s*(?::|\(|—|–|\s-\s|,|\smit\s)/)[0].trim() || titel;

/** Dieselbe lockere Einheit mit `neu` Minuten, oder null, wenn ihr Text das nicht sicher mitmacht. */
export function aufDauer<T extends Zeile>(z: T, neu: number): T | null {
  const alt = z.durationMin ?? 0;
  if (alt <= 0 || neu >= alt) return null;
  const title = mitDauer(z.title, alt, neu);
  const detail = mitDauer(z.detail, alt, neu);
  if (title != null && detail != null) return { ...z, title, detail, durationMin: neu };
  if (SCHUTZ.test(`${z.title} ${z.detail}`)) return null;
  return {
    ...z,
    title: kopf(z.title),
    detail: `${neu} Min locker im Grundlagenbereich, gleichmässig und im Gesprächstempo.${STEIGERUNG.test(`${z.title} ${z.detail}`) ? " Am Ende 4 bis 6 Steigerungen über 15 bis 20 Sekunden, dazwischen voll erholen." : ""}`,
    durationMin: neu,
  };
}

/** In Schritten von so vielen Minuten wird weggenommen. */
export const KUERZE_SCHRITT_MIN = 5;

export type Gekuerzt<T> = { zeilen: T[]; /** Stelle in der Liste → Dauer davor. */ gekuerzt: Map<number, number>; minuten: number };

/**
 * `minuten` aus lockeren Einheiten nehmen, in der Reihenfolge der Regel: zuerst aus den gewoehnlichen,
 * immer bei der laengsten und keine unter 30 Minuten; dann aus den langen, hoechstens ein Viertel und
 * nie kuerzer als die anderen. Keine faellt weg, und keine, deren Text das nicht mitmacht, wird
 * angefasst. `kandidaten` und `lange` sind Stellen in `zeilen`. Reicht es nicht, ist `minuten` kleiner
 * als verlangt: das entscheidet der Aufrufer.
 */
export function nimmUmfang<T extends Zeile>(zeilen: readonly T[], kandidaten: readonly number[], lange: ReadonlySet<number>, minuten: number): Gekuerzt<T> {
  const S = STARTWERTE.lastJeSportart;
  const dauer = (i: number) => zeilen[i].durationMin ?? 0;
  const moeglich = kandidaten.filter((i) => dauer(i) > S.kuerzesteLockereMin && aufDauer(zeilen[i], S.kuerzesteLockereMin) != null);
  const neu = new Map(moeglich.map((i) => [i, dauer(i)]));
  let rest = minuten;
  const nimm = (auswahl: readonly number[], mindestens: (i: number) => number) => {
    while (rest > 0) {
      const offen = auswahl.filter((i) => neu.get(i)! - KUERZE_SCHRITT_MIN >= mindestens(i));
      if (offen.length === 0) return;
      const i = offen.reduce((a, b) => (neu.get(b)! > neu.get(a)! ? b : a));
      neu.set(i, neu.get(i)! - KUERZE_SCHRITT_MIN);
      rest -= KUERZE_SCHRITT_MIN;
    }
  };
  const lockere = moeglich.filter((i) => !lange.has(i));
  nimm(lockere, () => S.kuerzesteLockereMin);
  nimm(moeglich.filter((i) => lange.has(i)), (i) => Math.max(dauer(i) * S.langeMindestAnteil, ...lockere.map((x) => neu.get(x)! + KUERZE_SCHRITT_MIN)));

  const stand = [...zeilen];
  const gekuerzt = new Map<number, number>();
  for (const [i, min] of neu) {
    const kurz = min < dauer(i) ? aufDauer(zeilen[i], min) : null;
    if (!kurz) continue;
    stand[i] = kurz;
    gekuerzt.set(i, dauer(i));
  }
  return { zeilen: stand, gekuerzt, minuten: [...gekuerzt].reduce((s, [i, vorher]) => s + vorher - (stand[i].durationMin ?? 0), 0) };
}

/** «5×6 Min», «4 x 1000 m», «6*3 min» — die Wiederholungen und was eine davon ist. */
const SERIE = /(?<![\d.,])(\d{1,2})(\s*[×x*]\s*)(\d{1,4}(?:[.,]\d+)?)(\s*(?:min(?:uten?)?|m|km)(?![a-zäöü]))/gi;
const PAUSE_WORT = "(?:trab|geh|serien)?-?\\s*(?:pause|erholung|locker(?:e[snr]?)?|trab(?:en)?|dazwischen)";
const PAUSE = new RegExp(`(\\d{1,3}(?:[.,]\\d+)?)\\s*(min(?:uten?)?|s(?:ek(?:unden)?)?)(?![a-zäöü])\\s*${PAUSE_WORT}|(?:pause|dazwischen|erholung)[^.;\\d]{0,24}(\\d{1,3}(?:[.,]\\d+)?)\\s*(min(?:uten?)?|s(?:ek(?:unden)?)?)(?![a-zäöü])`, "i");
/** Die Pause zwischen zwei Wiederholungen in Minuten; 0, wenn der Text keine nennt. */
function pauseMin(text: string): number {
  const m = PAUSE.exec(text);
  if (!m) return 0;
  const zahl = Number((m[1] ?? m[3]).replace(",", "."));
  return /^s/i.test(m[2] ?? m[4]) ? zahl / 60 : zahl;
}
/** Eine Zahl vor diesen Worten zaehlt dieselben Wiederholungen noch einmal, eine Ordnungszahl meint eine bestimmte davon. Die erste und die letzte gibt es weiterhin. */
const GEZAEHLT = /\b(\d{1,2}|zwei|drei|vier|f(?:ü|ue)nf|sechs|sieben|acht)\s+(?:wiederholungen|intervalle|bl(?:ö|oe)cke|serien|runden|mal)(?![a-zäöü])|\b(?:zweite|dritte|vierte|f(?:ü|ue)nfte|sechste|siebte|achte)[nrs]?\s+(?:wiederholung|intervall|block|serie|runde)|\bnach\s+(?:der|dem|jeder)\s+(?:zweiten|dritten|vierten)/i;

/**
 * Dieselbe harte Einheit mit einer Wiederholung weniger, oder null, wenn ihr Text das nicht sicher
 * mitmacht. Das Ziel (Tempo, Watt, Puls) bleibt: weniger Zeit in der Intensitaet, nicht weniger
 * Intensitaet. Nur bei genau einer Serie mit mindestens drei Wiederholungen — aus zweien wuerde eine
 * andere Einheit —, und nur, wenn der Text sie nirgends sonst zaehlt oder zusammenrechnet. Nie unter
 * die Mindestdosis (lib/reiz.ts): dann waere es kein Reiz der Woche mehr, und der geht vor (R-120).
 */
export function eineWiederholungWeniger<T extends Zeile & { arbeitMin?: number | null; sessionTyp?: string | null }>(z: T): T | null {
  const text = `${z.title}\n${z.detail}`;
  const serien = [...text.matchAll(SERIE)].map((m) => ({ mal: Number(m[1]), was: `${m[3].replace(",", ".")}${m[4].trim().toLowerCase().replace(/^min.*/, "min")}`, laenge: Number(m[3].replace(",", ".")), inMin: /^min/i.test(m[4].trim()) }));
  // «6×20 s Steigerungen» am Ende ist keine Serie der Einheit und wird von SERIE nicht gelesen.
  if (serien.length === 0 || new Set(serien.map((s) => `${s.mal}|${s.was}`)).size !== 1) return null;
  const { mal, laenge, inMin } = serien[0];
  if (mal < 3 || GEZAEHLT.test(text)) return null;
  const alt = z.durationMin ?? 0;
  const arbeitJe = z.arbeitMin ? z.arbeitMin / mal : inMin ? laenge : null;
  if (arbeitJe == null || arbeitJe <= 0) return null;
  const gesamt = [Math.round(arbeitJe * mal), alt].filter((n) => n > 0);
  const nennt = (n: number) => new RegExp(`(?<![\\d.,×x*])(?:${[n - 1, n, n + 1].join("|")})\\s*min`, "i").test(text.replace(SERIE, " "));
  if (gesamt.some(nennt)) return null;
  const arbeitMin = Math.round(arbeitJe * (mal - 1));
  if (planDosis(z)?.dosis !== "darunter" && planDosis({ ...z, arbeitMin })?.dosis === "darunter") return null;
  const je = arbeitJe + pauseMin(text.replace(SERIE, " "));
  const weniger = (t: string) => t.replace(SERIE, (_, _n: string, mitte: string, l: string, einheit: string) => `${mal - 1}${mitte}${l}${einheit}`);
  return {
    ...z,
    title: weniger(z.title),
    detail: weniger(z.detail),
    ...(alt > 0 ? { durationMin: Math.max(1, Math.round(alt - je)) } : {}),
    // Immer dabei: ohne Arbeitszeit ueberspringt die Vorpruefung eine harte Einheit (lib/planAenderung.ts spieleDurch).
    arbeitMin,
  };
}
