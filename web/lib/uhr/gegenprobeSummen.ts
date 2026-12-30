// Welche Zahl im Text zaehlt nur zusammen, was dahinter steht? Der zweite, unabhaengige Blick (R-135, 30.12.2026).
//
// ── DER ANLASS ───────────────────────────────────────────────────────────────
// «Hauptteil 40 Min: 4×5 Min zügig, dazwischen 5 Min locker» stand als vierzig Minuten locker auf der Uhr und dahinter
// nochmals als viermal 5 Minuten. Jede Zahl aus dem Text war da, also fand die Gegenprobe nichts, und die zu lange
// Einheit galt als Irrtum der Planzeile. Ebenso «20 Min einlaufen: 15 Min locker, 5 Min zügiger».
//
// Wie die anderen Dateien der Gegenprobe kennt diese den Erbauer nicht (lib/uhr/bauplanFormen.ts).
//
// Rein, ohne Datenbank.

import type { Menge } from "./gegenprobe";

/** «Hauptteil 40 Min: 4×5 Min …, dazwischen 5 Min …»: `ganz` ist die Summe der `teile`, samt den Pausen. */
export type Summe = { ganz: Menge; teile: Menge[] };

/**
 * Mit einem Plus oder Strich vor dem Doppelpunkt beginnt ein neuer Teil: in «15 Min einrollen – Pyramide: 1 Min, 2 Min, …»
 * ist die 15 keine Summe. In «Hauptteil 30 Min – Aufbau: …» gehört der Strich noch zur Zahl, hinter dem Einlaufen nie.
 * «9 Min einrollen, dann Leiter: …», «… und Leiter: …» und eine neue Zeile ebenso, hinter einem ruhigen Teil auch jedes «und»
 * und ein zweiter Doppelpunkt: «Einlaufen 6 Min: Leiter: 2 Min, 4 Min, …». In «24 Min bergauf und bergab: …» trennt es nichts.
 */
export const neuerTeil = (davor: Menge, zwischen: string): boolean =>
  /^[^:(]*(?:[a-z]{3}[^:(]*\s[–-]\s|\+|\n|(?<![a-z])(?:dann|danach|anschliessend|darauf|und\s+(?:die\s+|eine\s+)?(?:pyramide|leiter|treppe|[a-z-]*(?:intervall|steigerung|haupt|block|bloeck|serie|sprint|antritt))[a-z-]*)(?![a-z]))[^:(]*:/.test(zwischen) || (istRuhig(davor) && (/^[^:(]*(?:\s[–-]\s|:[^:(]*[a-z]|(?<![a-z])und(?![a-z]))[^:(]*:/.test(zwischen) || HAUPTWORT.test(zwischen)));
/** «15 Min einlaufen – Intervalle (5×3 Min …)»: das Hauptwort vor der Klammer ist der nächste Teil. «… und Mobilisation (…)» nicht. */
const HAUPTWORT = /(?:[,+.\n]|\s[–-]|(?<![a-z])(?:und|dann|danach|anschliessend))\s*(?:(?:und|dann|danach|anschliessend)\s+)*(?:die\s+)?(?:[a-z-]*(?:intervalle?|hauptteil|hauptsatz|hauptblock|kernteil|kernblock)|serien?|blo(?:e)?cke?|wiederholungen|tempoteil)\s*\([^()\d]*$/;
/** Das Einlaufen oder ein lockerer Teil. */
export const istRuhig = (m: Menge): boolean => m.lage === "beginn" || m.lage === "locker" || m.eigen === "leicht";
/** Was zwischen zwei Zahlen steht. «Einlaufen 21 Min. Intervalle: …»: der Punkt gehört noch zur Einheit und beendet den Satz. */
export const dazwischen = (t: string, a: Menge, b: Menge): string => (/\.$/.test(t.slice(a.ab, a.bis)) ? "." : "") + t.slice(a.bis, b.ab);
/** Bis zur Zahl nur Worte, zuletzt ein Doppelpunkt, eine Klammer oder eines, das sie an die Zeit davor hängt. */
const ANGEHAENGT = /^(?:(?!\s[–-]\s)[^,;+.\n])*?(?:[:(=]|(?<![a-z])(aus|a|von|immer|mit|[a-z]*wechsel\s+zwischen|(?:im|als|mit)\s+[a-z]*(?:wechsel|rhythmus|takt|muster|schema|modus)))\s*(?:(?:je|jeweils|immer|zuerst|erst|(?:die\s+)?ersten?|ca|etwa|rund)\s*)*$/;
/**
 * «24 Min Fahrtspiel: 2 Min hart, 1 Min locker», «24 Min Tempowechsel aus …», «24 Min zügig mit 6 Min hart»: ohne Komma, Strich oder
 * «dann» dazwischen kommt die kürzere Zeit nicht dazu, sie liegt in der längeren. Bis zum 30.12.2026 standen beide
 * nebeneinander auf der Uhr, und weil es nur drei Minuten mehr waren, passte sogar die geplante Dauer.
 *
 * Nicht, wenn die Teile zusammen länger sind: hinter «12 Min einlaufen: 2 Min, 4 Min, 6 Min, 4 Min, 2 Min zügig» liegt nichts darin.
 */
export function haengtAn(mengen: Menge[], i: number, t: string): "fest" | "mit" | null {
  const [davor, m] = [mengen[i - 1], mengen[i]] as (Menge | undefined)[];
  if (!davor || !m || davor.n || (davor.frei && !davor.gesamt) || davor.pause || m.frei || m.gesamt || m.pause || m.art !== davor.art || m.lage === "beginn" || m.lage === "ende") return null;
  if (m.w[1] * (m.n?.[1] ?? 1) >= davor.w[0]) return null;
  // «15 Min locker einlaufen (4:48–5:26/km) und dann 4 Serien: 3 Min …»: was in Klammern steht, gehört zur Zeit davor.
  const zwischen = dazwischen(t, davor, m).replace(/\([^()]*\)|\d{1,2}:[0-5]\d/g, " ");
  const treffer = ANGEHAENGT.exec(zwischen);
  if (!treffer || KOMMT_DAZU.test(zwischen) || neuerTeil(davor, zwischen)) return null;
  let zusammen = 0;
  for (const [k, x] of mengen.slice(i).entries()) {
    if (x.ab >= m.satzBis || x.lage === "beginn" || x.lage === "ende" || (k && KOMMT_DAZU.test(dazwischen(t, mengen[i + k - 1], x)))) break;
    if (x.art === m.art && !x.frei && !x.pause && !x.gesamt) zusammen += x.w[0] * (x.n?.[0] ?? 1) * (x.serien?.[0] ?? 1);
  }
  return zusammen > davor.w[1] * 1.02 ? null : treffer[1] === "mit" ? "mit" : "fest";
}
/** Hier kommt der Teil dahinter sicher dazu. «Zum Schluss» und «am Ende» nicht: das kann auch das Ende des Teils davor sein. */
const KOMMT_DAZU = /(?<![a-z])(?:dann|danach|anschliessend|darauf|nachher|hinterher|noch|dazu|zusatzlich|zusaetzlich|gefolgt|plus|extra|nochmals)(?![a-z])|\+/;
/**
 * «24 Min Fahrtspiel, immer 2 Min hart, 1 Min locker» in 44 Minuten: kein Wort sagt, dass die drei Minuten darin liegen, aber
 * die geplante Dauer. Ist der Ablauf um `zuviel` Minuten zu lang, und passt er ohne die kürzeren Zeiten hinter einer
 * längeren, liegen sie darin. An 347 echten Einheiten schlug das nie falsch an.
 *
 * Kurze Steigerungen kommen am Ende immer dazu, und «30 Min zügig, 5 Min locker» sind zwei Teile, auch wenn die Dauer nicht stimmt.
 */
export function liegtLautDauerDarin(mengen: Menge[], t: string, zuviel: number): Menge | null {
  if (zuviel < 0.9) return null;
  const zeiten = mengen.filter((m) => m.art === "zeit" && !m.gesamt && !m.frei);
  for (const [i, ganz] of zeiten.entries()) {
    const erster = zeiten[i + 1];
    if (!erster || ganz.n || ganz.w[0] < 10 || ganz.pause || (erster.n && erster.w[1] < 0.75) || ganz.lage === "beginn" || ganz.lage === "ende" || erster.pause || (ganz.eigen === "hart" && erster.eigen === "leicht") || KOMMT_DAZU.test(dazwischen(t, ganz, erster))) continue;
    let summen = [0];
    let oft = 1;
    for (const x of zeiten.slice(i + 1)) {
      if (x.lage === "beginn" || x.lage === "ende") break;
      const n = (x.n?.[0] ?? 1) * (x.serien?.[0] ?? 1);
      const mal = x.n ? [n] : oft > 1 ? [1, oft - 1, oft] : [1];
      summen = [...new Set(summen.flatMap((s) => mal.map((k) => s + k * x.w[0])))];
      if (x.n) oft = n;
      if (summen.some((s) => s >= 0.9 && s < ganz.w[0] && Math.abs(zuviel - s) < zuviel - 0.5)) return ganz;
    }
  }
  return null;
}
/** Zwischen der Summe und dem ersten Teil steht ein Doppelpunkt oder eine Klammer, und sonst keine Zahl. */
const DOPPELPUNKT = /^[^\d.;,:(]*:[^\d.;()]*$/;
const KLAMMER = /^[^\d.;,:()]*\([^\d.;()]*$/;
const nah = (a: number, m: Menge): boolean => a >= m.w[0] - Math.max(0.03, m.w[0] * 0.02) && a <= m.w[1] + Math.max(0.03, m.w[1] * 0.02);

/** `t` ist der Text, in dem die Mengen gezaehlt sind. */
export function summenImText(mengen: Menge[], t: string): Summe[] {
  const aus: Summe[] = [];
  for (const [i, m] of mengen.entries()) {
    const erster = mengen[i + 1];
    if (!erster || m.n || m.frei || m.gesamt || m.pause) continue;
    const zwischen = dazwischen(t, m, erster);
    const inKlammer = KLAMMER.test(zwischen);
    if ((!inKlammer && !DOPPELPUNKT.test(zwischen)) || neuerTeil(m, zwischen)) continue;
    const zu = inKlammer ? t.indexOf(")", erster.bis) : -1;
    const bis = zu < 0 ? m.satzBis : Math.min(zu, m.satzBis);
    const teile: Menge[] = [];
    // Eine Pause steht einmal da und zaehlt nach jeder Wiederholung, oder nach jeder ausser der letzten.
    let summen = [0];
    let oft = 1;
    for (const x of mengen.slice(i + 1)) {
      if (x.ab >= bis || x.gesamt || x.lage === "beginn" || x.lage === "ende") break;
      if (x.frei) continue;
      // «Hauptteil 1000 m: 5×200 m, 20 s Pause»: die Sekunden zaehlen bei den Metern nicht mit.
      if (x.art !== m.art) {
        if (m.art === "strecke") continue;
        break;
      }
      const n = (x.n?.[0] ?? 1) * (x.serien?.[0] ?? 1);
      const mal = x.n ? [n] : oft > 1 ? [1, oft - 1, oft] : [1];
      summen = [...new Set(summen.flatMap((s) => mal.map((k) => s + k * x.w[0])))];
      if (x.n) oft = n;
      teile.push(x);
      // «Pyramide: 2 Min, 4 Min, 6 Min, 4 Min, 2 Min»: hinter der nackten Zahl geht die Reihe weiter. Dass die ersten drei
      // zusammen zwölf ergeben, ist Zufall.
      const folgt = mengen[mengen.indexOf(x) + 1];
      if (folgt && folgt.ab < bis && folgt.art === m.art && /^[\s,;–-]*$/.test(t.slice(x.bis, folgt.ab))) continue;
      if ((teile.length > 1 || n > 1) && summen.some((s) => nah(s, m))) {
        aus.push({ ganz: m, teile: [...teile] });
        break;
      }
    }
  }
  return aus;
}
