// Wonach kommt diese Zahl? Der zweite, unabhaengige Blick (R-135, 30.12.2026).
//
// ── DER ANLASS ───────────────────────────────────────────────────────────────
// «4×8 Min hart, nach jeder Wiederholung 3 Min locker» stand als 4×(8 Min + eine angenommene Pause) und danach einmal
// 3 Min locker auf der Uhr, «nach der dritten 5 Min Pause» am Schluss des Blocks. Die Gegenprobe fand jede Zahl aus dem
// Text wieder und sagte nichts: Sie kannte nur «dazwischen» und «Pause».
//
//  1. Nach jeder, danach jeweils, allein in der Klammer:  es ist die Pause des Blocks und muss in ihm stehen.
//  2. Nach der dritten, nach jeder zweiten, zur Hälfte:   es muss genau nach so vielen Wiederholungen kommen.
//
// Wie die Gegenprobe kennt diese Datei den Erbauer nicht (lib/uhr/bauplanWonach.ts). Rein, ohne Datenbank.

import type { Menge } from "./gegenprobe";

const WORT: Record<string, number> = { zwei: 2, drei: 3, vier: 4, funf: 5, fuenf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, zwolf: 12, zwoelf: 12 };
const SO_VIELE = `(\\d{1,2}|${Object.keys(WORT).join("|")})`;
/** Was sich wiederholt: «Intervall», «Serie», «Anstieg». */
export const WAS_SICH_WIEDERHOLT = "(?:wiederholung|intervall|belastung|block|bloeck|abschnitt|serie|satz|saetz|wdh|runde|durchg|stufe|anstieg|sprint|teil|lauf|laeuf|huegel|berg|antritt|steigerung|reiz)[a-z]*";
const IST_SERIE = /(?:serie|satz|saetz|block|bloeck|runde|durchg)/;
const WIEVIELTE = ["erst", "zweit", "dritt", "viert", "funft|fuenft", "sechst", "siebt|siebent", "acht", "neunt", "zehnt"];
/** Zwischen dem Ort und der Zahl: «nach jeder Wiederholung: ca. 3 Min». */
const BIS_ZUR_ZAHL = "\\s*(?:(?:je|jeweils|immer|dann|noch|eine?|:|\\(|ca\\.?|rund|etwa|~)\\s*)*$";

/** «Nach jeder Wiederholung», «nach jedem harten Intervall», «nach jedem der vier Blöcke», «nach jeder 3 Min». Nicht «nach jeder zweiten». */
export const NACH_JEDER =
  `nach\\s+jede[mr](?:\\s+der\\s+\\S+)?(?:\\s+(?!(?:${WIEVIELTE.join("|")})en)[a-z-]+en)?` +
  `(?:\\s+(?:${WAS_SICH_WIEDERHOLT}|(?:bahn|lange|laenge|minute)n?(?![a-z])|\\d+\\s*-?(?:er|m)(?![a-z]))|(?=\\s*:?\\s*(?:(?:je|jeweils|ca\\.?|rund|etwa|~)\\s*)*\\d))`;
const JEDER_DAVOR = new RegExp(`(?<![a-z])${NACH_JEDER}${BIS_ZUR_ZAHL}`);
const NACH_DER_WIEVIELTEN = new RegExp(
  `(?<![a-z])(?:nach|zwischen)\\s+(jede[mr]|der|dem|den)\\s+(?:(\\d{1,2})\\.|(?:${WIEVIELTE.map((x) => `(${x})`).join("|")})en?)(?:\\s+und\\s+(?:der\\s+|dem\\s+)?(?:\\d{1,2}\\.|[a-z]+ten))?(?:\\s+(${WAS_SICH_WIEDERHOLT}))?${BIS_ZUR_ZAHL}`,
);
const NACH_SO_VIELEN = new RegExp(`(?<![a-z])(nach|alle)\\s+(?:den\\s+)?(ersten\\s+)?(je\\s+|jeweils\\s+)?${SO_VIELE}(?:\\s+(?:[a-z-]+en\\s+)?(${WAS_SICH_WIEDERHOLT})|(?=\\s+(?:je|jeweils)\\s))${BIS_ZUR_ZAHL}`);
const ZUR_HAELFTE = new RegExp(`(?<![a-z])(?:(?:nach|zur)\\s+(?:der\\s+)?(?:halfte|haelfte|halbzeit)|nach\\s+der\\s+mitte)${BIS_ZUR_ZAHL}`);

/** `links` ist der Text vor der Zahl, klein und ohne Umlaute. */
export function nachWas(links: string): Menge["nach"] {
  const der = NACH_DER_WIEVIELTEN.exec(links);
  // «Nach den ersten 10 Min» ist ein Zeitpunkt.
  if (der && !(der[1] === "den" && !der[13])) return { stelle: der[2] ? Number(der[2]) : der.slice(3, 13).findIndex(Boolean) + 1, immer: der[1].startsWith("jede"), serie: IST_SERIE.test(der[13] ?? ""), gezaehlt: false };
  const viele = NACH_SO_VIELEN.exec(links);
  // «Nach den ersten vier Wiederholungen je 3 Min»: nach jeder von ihnen.
  if (viele) return { stelle: /(?<![a-z])je(?:weils)?\s[^a-z]*$/.test(links) && viele[2] ? 1 : (WORT[viele[4]] ?? Number(viele[4])), immer: viele[1] === "alle" || !!viele[3], serie: IST_SERIE.test(viele[5] ?? ""), gezaehlt: true };
  const jeder = JEDER_DAVOR.exec(links);
  if (jeder) return { stelle: 1, immer: true, serie: IST_SERIE.test(jeder[0]), gezaehlt: false };
  return ZUR_HAELFTE.test(links) ? { stelle: "haelfte", immer: false, serie: false, gezaehlt: false } : null;
}

const JEDES_MAL = "(?:je|jeweils|immer|jedes\\s*mal)";
const HINTERHER = "(?:mit|danach|nachher|hinterher|anschliessend|im\\s+anschluss|darauf|gefolgt\\s+von)";
/** «danach jeweils 3 Min locker», «jeweils gefolgt von 3 Min Trab», «mit je 3 Min Trab»: hinter einem Block kommt es jedes Mal. */
export const JEDESMAL_DAVOR = new RegExp(`(?<![a-z])(?:${HINTERHER}\\s+${JEDES_MAL}|${JEDES_MAL}\\s+${HINTERHER})\\s*(?:(?:ca\\.?|rund|etwa|~|von|noch)\\s*)*$`);
/** «4×8 Min hart (3 Min locker)»: allein in der Klammer hinter dem Block. */
export const ALLEIN_IN_KLAMMER = /^[^\d().;]*\(\s*(?:(?:je|jeweils|dann|danach|mit|ca\.?|rund|etwa|~)\s*)*$/;

/** «4×8 Min hart mit 3 Min», «… + 1 Min», «… / 3 Min»: an den Block davor gehaengt. */
export const AM_BLOCK = /(?:(?<![a-z])mit|[/+])\s*(?:(?:je|jeweils|ca\.?|rund|etwa|~)\s*)*$/;
/** Im Wasser auch hinter einem Komma oder in der Klammer: «6×100 m Kraul, 15 s», «6×100 m (15 s)». */
export const AM_BLOCK_IM_WASSER = /[,(]\s*(?:(?:je|jeweils|ca\.?|rund|etwa|~)\s*)*$/;

/** Was an der falschen Stelle steht. `istDa` sagt fuer jeden Schritt des Ablaufs, ob er zu dieser Zahl gehoert. */
export function wonachBefunde(mengen: Menge[], istDa: (m: Menge, alsBelastung: boolean) => boolean[], name: (m: Menge) => string): string[] {
  const aus: string[] = [];
  for (const m of mengen) {
    if (!m.nach || m.frei || m.n || m.gesamt || m.kopf) continue;
    const block = mengen.findLast((x) => !!x.n && x.n[0] === x.n[1] && x.n[0] > 1 && !x.frei && x.bis <= m.ab);
    if (!block || (block.serien && block.serien[0] !== block.serien[1])) continue;
    // «Nach jedem Block», und davor stehen zwei: zwischen ihnen. «Nach dem ersten Block», und einer folgt noch: dahinter.
    const davor = mengen.filter((x) => x.n && !x.frei && x.ab < m.ab).length;
    if (m.nach.serie && !block.serien && (m.nach.immer ? davor > 1 : m.nach.stelle === davor && (davor > 1 || mengen.some((x) => x.n && !x.frei && x.ab > m.ab)))) continue;
    const [jeSerie, serien] = [block.n![0], block.serien?.[0] ?? 1];
    const [je, alle] = m.nach.serie && block.serien ? [jeSerie, serien] : [1, jeSerie * serien];
    const last = istDa(block, true);
    // Sind die Belastungen unterteilt (70 s, 30 s Surge, …), laesst sich hier nichts zaehlen.
    if (last.filter(Boolean).length !== jeSerie * serien) continue;
    const da = istDa(m, false).flatMap((x, k) => (x ? [last.slice(0, k).filter(Boolean).length / je] : []));
    const soll = m.nach.stelle === "haelfte" ? null : m.nach.immer ? Array.from({ length: Math.ceil(alle / m.nach.stelle) - 1 }, (_, i) => (i + 1) * (m.nach!.stelle as number)) : m.nach.stelle < alle ? [m.nach.stelle] : [];
    const fehlt = soll ? soll.some((x) => !da.includes(x)) : !da.some((x) => Math.abs(x - alle / 2) <= 0.5);
    // «Nach jeder zweiten» heisst auch: nicht nach jeder.
    const zuOft = m.nach.immer && soll != null && soll.length > 0 && m.nach.stelle !== 1 && da.some((x) => x < alle && !soll.includes(x));
    if (fehlt || zuOft) aus.push(`${name(m)} (${m.nach.stelle === "haelfte" ? "zur Hälfte" : `nach ${m.nach.immer ? "jeder" : "der"}${m.nach.stelle === 1 && m.nach.immer ? "" : ` ${m.nach.stelle}.`} ${m.nach.serie ? "Serie" : "Wiederholung"}`})`);
  }
  return aus;
}
