// Welche Zahlen im Text gehoeren zusammen? Der zweite, unabhaengige Blick (R-135, 29.12.2026).
//
// ── DER ANLASS ───────────────────────────────────────────────────────────────
// «3×12 Min Over-Under: je Block 4×(2 Min …, 1 Min …)» stand als drei lange UND vier kurze Bloecke auf der Uhr. Jede
// Zahl aus dem Text war da, also fand die Gegenprobe nichts. Dass die zweite Zahl in der ersten steckt, sagt erst
// die Rechnung: 4 × (2 + 1) = 12.
//
// Hier steht nur, was der Text sagt. Ob es auf der Uhr so dasteht, misst lib/uhr/gegenprobe.ts. Wie dort kennt diese
// Datei den Erbauer nicht (lib/uhr/bauplanFormen.ts): verrechnet er sich, soll es hier auffallen.
//
// Rein, ohne Datenbank.

import type { Menge } from "./gegenprobe";
import { dazwischen, haengtAn, istRuhig, neuerTeil } from "./gegenprobeSummen";

type Spanne = [number, number];

/** «3×12 Min: je 4×(2 Min + 1 Min)»: `ganz` steckt voll von `mal` Durchgaengen der `teile`. */
export type Huelle = { ganz: Menge; teile: Menge[]; mal: Spanne };
/** «3 Runden: 5 Min …, 3 Min …», «8×2 Min … / 1 Min …»: diese Teile kommen zusammen so oft vor. */
export type Gruppe = {
  n: Spanne;
  teile: Menge[];
  /** «3 Runden: 5 Min zügig, 2 Min Trab, danach 10 Min locker»: vielleicht gehoert das Letzte nicht mehr dazu. */
  oder?: Menge[][];
};
export type Formen = {
  huellen: Huelle[];
  gruppen: Gruppe[];
  /** «1-2-3-2-1 Min»: genau diese Folge. */
  reihen: Menge[][];
  /** «Ein- und Auslaufen je 10 Min». `je`: beide so lang, sonst vielleicht zusammen. */
  enden: { m: Menge; je: boolean }[];
  /** «3 Blöcke: 10 Min …, 8 Min …, 6 Min …»: jeder einmal, in dieser Folge. Mit «n» koennten es auch so viele Runden sein. */
  folgen: { teile: Menge[]; n: number | null; eher: boolean }[];
  /** «5 Min hart, 5 Min locker, dreimal», «… das Ganze nochmals»: der Teil davor mindestens so oft. */
  lose: { oft: number; m: Menge }[];
};

const VERBINDET = /(?<![a-z])(?:je|jeweils|jede[nmrs]?|pro|innerhalb|darin|dabei|davon|besteh[a-z]*|aufgeteilt|unterteilt|aus|als|mit)(?![a-z])|[:(=]/;
const WECHSEL = /(?<![a-z])(?:im\s+(?:[a-z]+\s+)?wechsel|abwechselnd|wechselnd|wechselweise|alternierend|over-?\s?unders?)(?![a-z])/;
const TRENNT = /(?<![a-z])(?:dann|danach|anschliessend|abschliessend|nachher|hinterher|zum\s+(?:schluss|abschluss)|am\s+(?:ende|schluss)|gefolgt|zuletzt|dazwischen|zwischen|(?:serien|satz|block|runden)pausen?)(?![a-z])/;
/** «4×5 Min hart, je Wiederholung 1 Min …, 4 Min …»: ergeben sie zusammen den Block, stecken sie darin. */
const GETEILT = /(?<![a-z])(?:je|jeweils|jede[nmrs]?|pro|aufgeteilt|unterteilt|gegliedert|besteh[a-z]*|davon|dabei|erst|zuerst|beginnt|startet)(?![a-z])/;
/** «3×5 Min an der Schwelle, direkt danach 2 Min schneller»: das Zweite gehoert in jede Wiederholung. */
const SOFORT_DANACH = /(?<![a-z])(?:direkt|gleich|unmittelbar|sofort|nahtlos)\s+(?:danach|darauf(?:hin)?|anschliessend|gefolgt|im anschluss)(?![a-z])/;
/** «3 Runden» wiederholen sich immer, «3 Blöcke» koennen auch aufgezaehlt sein. */
export const RUNDENWORT = /(?<![a-z])(?:runden?|serien?|satze?|saetze?|sets?|durchgange?|durchgaenge?|mal|wiederholungen?|wdh)(?![a-z])/;
/** «3×12 Min mit 4 Min Pause. In jedem Block 4×…»: der naechste Satz sagt, was darin ist. */
const IN_JEDEM = /[.;]\s*(?:in\s+jede[mr]|innerhalb|je(?:weils)?\s|pro\s|jede[rs]?\s|darin)/;
const SATZENDE = /[.;!?](?:\s|$)/;
const AM_SCHLUSS = /(?<![a-z])(?:(?:zum|am)\s+(?:schluss|abschluss|ende)|zuletzt|abschliessend)(?![a-z])/;
const DAVON = /(?<![a-z])(?:davon|darin|dabei|aufgeteilt|verteilt)(?![a-z])/;
const RUNDEN = /(?<![\d.,:§]|[a-z])(\d{1,2}|zwei|drei|vier|funf|fuenf|sechs|sieben|acht|neun|zehn)\s*(?:x\s*)?(?:runden?|serien?|satze?|saetze?|sets?|blocke?|bloecke?|durchgange?|durchgaenge?|mal)\s*(?:[a-z][a-z-]*\s*){0,2}(?:mit\s*)?(?:je(?:weils)?\s*)?[:(]*\s*(?:je(?:weils)?\s*)?$/;
const WORT: Record<string, number> = { zwei: 2, drei: 3, vier: 4, funf: 5, fuenf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10 };
const AM_ANFANG = String.raw`(?:(?:ein|auf|an|warm)(?:-|lauf|roll|fahr|schwimm|trab|warm|waerm|geh|ruder|paddel|\s?up)[a-z]*|ein-|auf-)`;
const AM_ENDE = String.raw`(?:(?:aus|ab)(?:lauf|roll|fahr|schwimm|trab|warm|waerm|geh|kling|ruder|paddel)[a-z]*|cool-?\s?down)`;
const BEIDE = new RegExp(String.raw`(?<![a-z])${AM_ANFANG}\s*(?:und|/|\+|&|sowie)\s*(?:zum\s+)?${AM_ENDE}(?![a-z])`);
const BEIDE_ORTE = /(?<![a-z])(?:davor|vorher|zuvor|am anfang|zu beginn)\s*(?:und|sowie|\/|wie)\s*(?:auch\s+)?(?:danach|nachher|hinterher|am (?:ende|schluss)|zum (?:schluss|abschluss))(?![a-z])/;
const EIN_ENDE = new RegExp(String.raw`(?<![a-z])(?:${AM_ANFANG}|${AM_ENDE})`);
const JE = /(?<![a-z])(?:je|jeweils|beides?|immer)(?![a-z])/;
/** «dreimal», «(3×)», «3× wiederholen» am Ende eines Satzteils: daran haengt keine Zeit. «2× 250 ml trinken» schon. */
const LOSE = /(?<![\d.,:§/-]|[a-wyz]|[a-z]x)(\d{1,2}|zwei|drei|vier|funf|fuenf|sechs|sieben|acht|neun|zehn)\s*-?\s*(?:(x|mal)(?![a-z\d])|(?:runden|durchgange|durchgaenge)(?![a-z]))(?=\s*(?:[.,;:)]|$|(?:wiederhol|hintereinander|nacheinander|insgesamt|durch)[a-z]*))/g;
/** «abwechselnd 1 Min laufen und 2 Min gehen, 8×»: wie oft, steht erst hinter dem Paar. */
const HINTER_DEM_PAAR = /^[^\d.;:]*?(?:[\s,(-]|[;→]\s*)(?:(?:das ganze|insgesamt|total)\s+)?(\d{1,2}|zwei|drei|vier|funf|fuenf|sechs|sieben|acht|neun|zehn)\s*(?:x|-?mal|runden|wiederholungen|durchgange|durchgaenge)(?![a-z\d])(?!\s*\d)/;
const NOCHMALS = /(?<![a-z])(?:(?:dann|danach|anschliessend|und|das ganze|alles|den block|die (?:folge|serie|runde))\s+(?:einmal\s+)?(?:wiederholen|von vorne?)|(?:das ganze|alles)\s+(?:dann\s+)?(?:nochmals?|noch\s?mal|noch einmal|doppelt))(?![a-z])/g;
/** «Die letzten 2×», «nach 2 Runden»: ein Teil davon, keine Wiederholung. */
const TEIL_DAVON = /(?<![a-z])(?:letzten?|ersten?|nach|von|davon|nur|jede[nrs]?|pro|statt|bis|alle|die|den|der|in|um|uber|ueber)\s+$/;
const ALLES_DAVOR = /^[\s,]*(?:(?:und|dann|danach|also)\s+)*(?:das\s+(?:ganze\s+)?|alles\s+|(?:diese[nr]?|den|die)\s+[a-z]+\s+)?(?:(?:dann|insgesamt|nochmals)\s+)*$/;

const nah = (a: number, b: number): boolean => Math.abs(a - b) <= Math.max(0.03, b * 0.02);
/** Nennt der Text genau eine Seite? */
function seite(worte: string): "links" | "rechts" | null {
  const [l, r] = [/(?<![a-z])link[es]/.test(worte), /(?<![a-z])recht[es]/.test(worte)];
  return l === r ? null : l ? "links" : "rechts";
}
const eineZahl = (s: Spanne | null): s is Spanne => !!s && s[0] === s[1];
const amRand = (m: Menge): boolean => m.lage === "beginn" || m.lage === "ende";

/** Die Mengen ab `i`, zwischen denen nur ein Komma, ein Strich oder ein «und» steht: «4 Min, 3 Min, 2 Min zügig». */
export function blosseListe(mengen: Menge[], t: string, i: number): Menge[] {
  const aus = [mengen[i]];
  for (const m of mengen.slice(i + 1)) {
    if (m.n || m.frei || m.pause || m.eigen === "leicht" || m.art !== mengen[i].art || amRand(m) || !/^\s*(?:[,+-]\s*(?:und\s*)?|und\s*)$/.test(t.slice(aus.at(-1)!.bis, m.ab))) break;
    aus.push(m);
  }
  return aus;
}

/** `t` ist der Text, in dem die Mengen gezaehlt sind, `koepfe` sind die Summen vor einem Doppelpunkt (gegenprobeSummen.ts). */
export function formenImText(alle: Menge[], t: string, koepfe: Menge[] = []): Formen {
  // «2 Runden: 1 km im 10-km-Tempo, 200 m schnell»: die zehn Kilometer nennen das Tempo, sie sind kein Teil der Runde.
  const mengen = alle.filter((m) => !(m.frei && !m.n && m.art === "strecke" && /^-[a-z]/.test(t.slice(m.bis))));
  const zwischen = (i: number) => t.slice(mengen[i - 1].bis, mengen[i].ab);
  /** Was ab `j` zu einem Durchgang gehoeren kann: im selben Satz, ohne eigene Anzahl, bis zur naechsten Trennung. */
  const folge = (j: number, nurTrenner?: RegExp, auchDann = false): Menge[] => {
    const aus = [mengen[j]];
    // Steht die erste Zahl in einer Klammer, endet die Gruppe mit ihr.
    const tiefe = (bis: number) => [...t.slice(t.lastIndexOf(".", mengen[j].ab) + 1, bis)].reduce((a, z) => a + (z === "(" ? 1 : z === ")" ? -1 : 0), 0);
    const klammer = tiefe(mengen[j].bis);
    for (let k = j + 1; k < mengen.length; k++) {
      const [m, zw] = [mengen[k], zwischen(k)];
      // «3 Runden: 5 Min zügig, 1 Min hart, mit je 2 Min locker»: das Letzte ist die Pause, sie liegt auch nach jedem Teil richtig.
      if (aus.length > 1 && m.eigen === "leicht" && /(?<![a-z])(?:je|jeweils)\s*$/.test(zw)) break;
      if (m.n || m.art !== mengen[j].art || m.gesamt || amRand(m) || SATZENDE.test(zw) || TRENNT.test(auchDann ? zw.replace(/(?<![a-z])(?:dann|danach|anschliessend)(?![a-z])/, " ") : zw.replace(SOFORT_DANACH, " ")) || (nurTrenner && !nurTrenner.test(zw)) || (klammer > 0 && tiefe(m.ab) < klammer)) break;
      aus.push(m);
    }
    return aus;
  };
  const summe = (g: Menge[]) => g.reduce((a, m) => a + m.w[0], 0);
  const f: Formen = { huellen: [], gruppen: [], reihen: [], enden: [], folgen: [], lose: [] };

  /** Beginnt bei `i` ein Paar im Wechsel, hinter dem seine Anzahl steht? */
  const paarMal = (i: number): number | null => {
    const [a, b] = [mengen[i], mengen[i + 1]];
    // «2×10 Min: je 15 s hart im Wechsel mit 15 s locker, 20 Wiederholungen pro Block»: da sagt es der Block schon.
    if (!a || !b || a.n || b.n || a.gesamt || b.gesamt || amRand(a) || SATZENDE.test(zwischen(i + 1)) || (mengen[i - 1]?.n && !SATZENDE.test(zwischen(i)))) return null;
    const danach = t.slice(b.bis, mengen[i + 2]?.ab);
    const zahl = HINTER_DEM_PAAR.exec(danach);
    if (!zahl || !WECHSEL.test(`${t.slice(Math.max(0, a.ab - 30), a.ab).replace(/.*[.;,:]/, "")} ${zwischen(i + 1)} ${danach.slice(0, zahl.index + zahl[0].length)}`)) return null;
    const mal = WORT[zahl[1]] ?? Number(zahl[1]);
    // «24 Min im Wechsel 1 Min zügig / 1 Min locker (12×)»: dann ist es die Huelle davor, die Anzahl sagt dasselbe noch einmal.
    // «10 Min gehen, abwechselnd 1 Min laufen und 1 Min gehen, 5×»: das Ruhige davor besteht nicht daraus.
    const davor = mengen[i - 1];
    const fuerSich = davor?.eigen === "leicht" && /^[^:(]*,/.test(zwischen(i));
    return davor && !davor.n && !fuerSich && !amRand(davor) && !SATZENDE.test(zwischen(i)) && nah(davor.w[0], mal * (a.w[0] + b.w[0])) ? null : mal;
  };

  for (const [i, m] of mengen.entries()) {
    // «45 Min: 2 Min hart, 1 Min locker»: auch die ganze Einheit kann aus einem Paar bestehen.
    if ((m.gesamt && (!!mengen[i + 1]?.n || !haengtAn(mengen, i + 1, t))) || m.pause || amRand(m) || !eineZahl(m.w) || paarMal(i) || paarMal(i + 1)) continue;
    // «2×12 Min: je 3 Min zügig, 1 Min hart im Wechsel, 1:30 Min Gehpause»: die drei Minuten sind schon ein Teil.
    if (!m.n && f.huellen.some((h) => h.teile.length > 1 && h.teile.includes(m))) continue;
    // «3×12 Min mit 4 Min Pause. In jedem Block 4×(…)»: die Pause gehoert nicht hinein.
    let j = i + 1;
    while (m.n && mengen[j] && !mengen[j].n && mengen[j].eigen === "leicht" && mengen[j + 1]?.n && IN_JEDEM.test(zwischen(j + 1))) j++;
    const innen = mengen[j];
    if (!innen || innen.art !== m.art || innen.gesamt || amRand(innen) || innen.w[1] >= m.w[0]) continue;
    // «Beinschlag 4×25 m, Armzug (Faust oder Einarm) 4×25 m»: was in Klammern steht, verbindet nichts.
    // In «15 Min bei 5:30/km, 10 Min …, 5 Min …» gehoert der Doppelpunkt zum Tempo.
    // «3×12 Min. Over-Under: je 3 Min …», «20 Min. Technik, davon 5 Min …»: hinter einem Block kürzt der Punkt ab, und ein
    // «davon» greift über ihn zurück.
    const zw = (j === i + 1 && !m.n && !DAVON.test(zwischen(j)) ? dazwischen(t, m, innen) : zwischen(j)).replace(/\([^()]*\)|\d{1,2}:[0-5]\d/g, " ");
    if ((SATZENDE.test(zw) && !IN_JEDEM.test(zw)) || TRENNT.test(zw.replace(/.*[.;]/, "").replace(/wechsel\s+zwischen\s*$/, "wechsel"))) continue;
    const davor = t.slice(Math.max(0, m.ab - 30), m.ab).replace(/.*[.;,:]/, "");
    // «2×10 Min: je 15 s hart im Wechsel mit 15 s locker»: das Wort steht zwischen den beiden Teilen.
    // «3×12 Min (3 Min bei 260 W, 1 Min bei 220 W im Wechsel)»: hinter dem zweiten.
    const amSchluss = () => (!!m.n || /[:(]/.test(zw)) && WECHSEL.test(t.slice(mengen[j + 1].bis, mengen[j + 2]?.ab).split(/[,;()]|[.](?=\s|$)|\n/)[0]);
    const wechselt = WECHSEL.test(`${davor} ${zw}`) || (!innen.n && !!mengen[j + 1] && !mengen[j + 1].n && !SATZENDE.test(zwischen(j + 1)) && (WECHSEL.test(zwischen(j + 1)) || amSchluss()));
    // «24 Min Fahrtspiel: 2 Min hart, 1 Min locker»: hängt beides an der Zeit davor, füllen Belastung und Erholung sie aus. Das
    // Lockere nennt der Text nur, weil es die Erholung ist.
    const haengt = j === i + 1 && !m.n && !innen.n && m.eigen !== "leicht" ? haengtAn(mengen, j, t) : null;
    const kette = haengt ? folge(j) : [];
    const hinten = kette[kette.length - 1];
    // «4 Min hart / 2 Min bei 120 W», «4 Min bei 95 % FTP, 1 Min bei 120 W»: ohne ein Wort dafür sagt der Wert, was es ist.
    const mitWert = (x: Menge) => /^\s*(?:bei|mit|@)\s*\d/.test(t.slice(x.bis));
    const zuZweit = kette.length === 2 && hinten.eigen == null && (kette[0].eigen === "hart" || kette.every(mitWert));
    const fuellt = kette.length > 1 && kette[0].eigen !== "leicht" && !kette[0].pause && (hinten.eigen === "leicht" || hinten.pause || zuZweit);
    if (!wechselt && !fuellt && (m.gesamt || !VERBINDET.test(zw))) continue;
    // «18 Min locker, Pyramide: 2 Min, 4 Min, …», «15 Min locker, Intervalle: 3×5 Min»: der ruhige Teil davor zählt nicht
    // zusammen, was dahinter kommt.
    if (!m.n && !wechselt && istRuhig(m) && (/^[^:(]*,[^:(]*[:(]/.test(zw) || neuerTeil(m, zw)) && !DAVON.test(zw)) continue;
    const geteilt = !!m.n && !innen.n && innen.eigen !== "leicht" && (GETEILT.test(zw) || /[:(]/.test(zw));
    const alleTeile = folge(j, undefined, geteilt);
    // «3×8 Min Over-Under: je 3 Min zügig, 1 Min hart im Wechsel, 4 Min locker dazwischen»: das Lockere trennt die Blöcke.
    const letzter = alleTeile[alleTeile.length - 1];
    // «…, 2 Min bei 120 W dazwischen» ebenso.
    const trennt = wechselt && alleTeile.length > 2 && letzter.eigen !== "hart" && /^[^,.;:()]*(?<![a-z])dazwischen/.test(t.slice(letzter.bis, mengen[mengen.indexOf(letzter) + 1]?.ab));
    const g = trennt ? alleTeile.slice(0, -1) : alleTeile;
    const laengen = g.map((_, x) => g.length - x);
    if (innen.n) {
      // «ca. 60 Min: 3 Sätze à 12×40 s hart mit 20 s Trab und 4 Min Satzpause»: die Satzpause kommt nicht zwölfmal vor. Dass
      // zwölfmal alles zusammen sechzig Minuten ergibt, ist Zufall.
      if (innen.serien) continue;
      const l = laengen.find((x) => {
        const s = summe(g.slice(0, x)) * innen.n![0];
        return nah(s, m.w[0]) || (x > 1 && !m.n && nah(s - g[x - 1].w[0], m.w[0]));
      });
      if (l && (l > 1 || !m.n)) f.huellen.push({ ganz: m, teile: g.slice(0, l), mal: innen.n });
      continue;
    }
    const l = laengen.find((x) => x > 1 && nah(m.w[0] / summe(g.slice(0, x)), Math.round(m.w[0] / summe(g.slice(0, x)))));
    const mal = l ? Math.round(m.w[0] / summe(g.slice(0, l))) : 0;
    // «5 Min gehen, 10 Runden: 3 Min laufen, 2 Min gehen»: die fünf Minuten davor sind nicht eine solche Runde.
    const runden = RUNDEN.exec(zw);
    if (runden && mal !== (WORT[runden[1]] ?? Number(runden[1]))) continue;
    // «2 Blöcke à 12 Min: je 30 s hart / 30 s locker»: das Paar fuellt den Block.
    const paar = !!m.n && l === 2 && /[:(]\s*(?:je|jeweils|immer)?\s*$/.test(zw) && /^[^,;:()]*\/[^,;:()]*$/.test(zwischen(j + 1));
    // «Hauptteil 18 Min: 2 Min, 4 Min, … zügig, dazwischen je 2 Min Trab»: mit einer Pause dazwischen stehen sie nicht am Stück.
    const getrennt = !m.n && !wechselt && !!l && !!mengen[mengen.indexOf(g[l - 1]) + 1]?.pause && mengen[mengen.indexOf(g[l - 1]) + 1].satzBis === g[l - 1].satzBis;
    if (l && mal >= 1 && (wechselt || fuellt || paar || (mal === 1 && (geteilt || (/[:(]/.test(zw) && !neuerTeil(m, zw) && !getrennt))))) f.huellen.push({ ganz: m, teile: g.slice(0, l), mal: [mal, mal] });
    // «25 Min abwechselnd 1 Min schnell, 1 Min locker»: es geht nicht auf, die letzte Runde steht ueber.
    // «… 3 Min zügig, 1 Min hart im Wechsel, 3 Min locker dazwischen»: in drei Minuten passt keine Runde zu vier.
    else if (!l && wechselt && !m.n && g.length > 1 && m.w[0] > summe(g)) f.huellen.push({ ganz: m, teile: g, mal: [Math.ceil(m.w[0] / summe(g) - 0.01), Math.ceil(m.w[0] / summe(g) - 0.01)] });
  }

  // «3 Runden: 5 Min …, 3 Min …, 2 Min Pause», «8×2 Min … / 1 Min …», «6×(3 Min … + 2 Min …)».
  const inHuelle = (m: Menge) => f.huellen.some((h) => h.ganz === m || h.teile.includes(m));
  for (const [i, m] of mengen.entries()) {
    if (m.gesamt || m.pause || amRand(m)) continue;
    const mal = paarMal(i);
    if (mal) {
      f.gruppen.push({ n: [mal, mal], teile: [m, mengen[i + 1]] });
      continue;
    }
    if (m.aufgezaehlt) {
      f.folgen.push({ teile: m.aufgezaehlt.mit, n: m.aufgezaehlt.n, eher: m.aufgezaehlt.eher });
      continue;
    }
    if (m.n) {
      if (inHuelle(m)) continue;
      // «6×(3 Min … + 2 Min …)», «3x: 1 Min 300 W, 2 Min 200 W, 3 Min 150 W»: alles dahinter gehoert in jede Wiederholung.
      const anzahl = t.slice(m.ab, m.bis).replace(/[\d.,]+\s*[a-z]*\.?$/, "");
      // «3 Serien à 4 Min, 3 Min, 2 Min zügig»: alle drei in jeder Serie.
      const liste = RUNDENWORT.test(anzahl) && !/(?<![a-z])mal(?![a-z])/.test(anzahl) ? blosseListe(mengen, t, i) : [];
      if (liste.length > 1) {
        f.gruppen.push({ n: m.n, teile: liste });
        continue;
      }
      const alles = /\(\s*$/.test(anzahl) || /:\s*(?:(?:je|jeweils)\s*)?$/.test(anzahl);
      // «…: je 3 Min hinauf und wieder zurück, 24 Min»: die Summe am Schluss ist kein Teil davon.
      const g = folge(i, alles ? /^(?:(?!\)).)*$/ : /^[^,;:()]*\/[^,;:()]*$/).filter((x) => x === m || !x.frei);
      if (g.length > 1) f.gruppen.push({ n: m.n, teile: g });
      // «3× je 1 Min linkes Bein, 1 Min rechtes Bein»: zweimal dieselbe Zahl, beides in jeder Wiederholung.
      const zweite = mengen[i + 1];
      const [a, b] = [seite(t.slice(m.bis, zweite?.ab)), zweite ? seite(/^[^\d,;.]*/.exec(t.slice(zweite.bis))![0]) : null];
      const paar = g.length === 1 && !!zweite && !zweite.n && zweite.art === m.art && !zweite.pause && !SATZENDE.test(zwischen(i + 1));
      if (paar && nah(zweite.w[0], m.w[0]) && a && b && a !== b) f.gruppen.push({ n: m.n, teile: [m, zweite] });
      else if (paar) {
        let k = i;
        while (mengen[k + 1] && !mengen[k + 1].n && mengen[k + 1].art === m.art && !mengen[k + 1].pause && mengen[k + 1].eigen !== "leicht" && !amRand(mengen[k + 1]) && !SATZENDE.test(zwischen(k + 1)) && SOFORT_DANACH.test(zwischen(k + 1))) k++;
        if (k > i) f.gruppen.push({ n: m.n, teile: mengen.slice(i, k + 1) });
      }
      continue;
    }
    const r = RUNDEN.exec(t.slice(Math.max(0, m.ab - 60), m.ab));
    if (!r || inHuelle(m)) continue;
    const g = folge(i);
    const n = WORT[r[1]] ?? Number(r[1]);
    // «3 Serien: 5 Min zügig, dann 2 Min Trab»: hinter dem Doppelpunkt gehoert auch das «dann» in jede Runde.
    if (RUNDENWORT.test(r[0]) && /:/.test(r[0])) {
      const mitDann = folge(i, undefined, true);
      const danach = mengen[mengen.indexOf(mitDann[mitDann.length - 1]) + 1];
      const mitSchluss = danach && !danach.n && !danach.gesamt && !amRand(danach) && danach.art === m.art && !SATZENDE.test(zwischen(mengen.indexOf(danach))) && AM_SCHLUSS.test(zwischen(mengen.indexOf(danach))) ? [...mitDann, danach] : mitDann;
      const arten = [...new Set([mitSchluss, mitDann, g].map((x) => x.length))].filter((l) => l > 1);
      if (arten.length && mitSchluss.length > g.length) {
        f.gruppen.push({ n: [n, n], teile: mitSchluss.slice(0, arten[0]), ...(arten.length > 1 ? { oder: arten.slice(1).map((l) => mitSchluss.slice(0, l)) } : {}) });
        continue;
      }
    }
    // «3 Blöcke: 10 Min …, 8 Min …, 6 Min …» sind aufgezaehlt, nicht wiederholt.
    if (g.length < 2) continue;
    if (RUNDENWORT.test(r[0]) || (g.length !== n && g.filter((x) => x.eigen !== "leicht").length !== n)) f.gruppen.push({ n: [n, n], teile: g });
    // «Drei Blöcke ohne Pausen: 10 Min locker, 10 Min zügig, 10 Min hart»: beides moeglich, das sagt die geplante Dauer.
    else f.folgen.push({ teile: g, n, eher: g.every((x) => x.eigen !== "leicht") });
  }

  // «1-2-3-2-1 Min», «1 Min 280 W, 2 Min 260 W, 3 Min 240 W»: mindestens drei, dazwischen nur Zeichen und Zielwerte.
  const nurZeichen = (s: string) => !/[a-z]/.test(s.replace(/(?<![a-z])(?:und|dann|bei|mit|w|watt|km|min|bpm|ftp|ca|um)(?![a-z])/g, " "));
  // «1-2-3 Min bei 170 bpm mit je 75 s gehen»: das Gehen gehört zur Zeit dahinter, nicht zu den Stufen.
  const nurDiePause = (m: Menge) => {
    const p = mengen.slice(mengen.indexOf(m) + 1).find((x) => !x.frei && (x.eigen === "leicht" || x.pause));
    return !!p && p.satzBis === m.satzBis && /(?<![a-z])(?:mit|je|jeweils|dazwischen|zwischen)(?![a-z])[^.;]*$/.test(zwischen(mengen.indexOf(p)));
  };
  for (let i = 0; i < mengen.length; i++) {
    let k = i;
    // «Hauptteil 18 Min: 2 Min, 4 Min, …»: die Summe davor ist keine Stufe.
    const gilt = (m: Menge | undefined) => !!m && !m.n && !m.frei && !m.pause && !koepfe.includes(m) && m.eigen !== "leicht" && !m.gesamt && !amRand(m) && (m.lage !== "locker" || nurDiePause(m)) && !inHuelle(m) && ![...f.gruppen, ...f.folgen].some((g) => g.teile.includes(m));
    while (gilt(mengen[k]) && gilt(mengen[k + 1]) && mengen[k + 1].art === mengen[i].art && nurZeichen(zwischen(k + 1))) k++;
    if (k - i >= 2) f.reihen.push(mengen.slice(i, k + 1));
    i = k;
  }

  // «Ein- und Auslaufen je 10 Min», «davor und danach je 10 Min locker».
  for (const m of mengen) {
    if (m.n || m.gesamt || m.frei) continue;
    const satz = (s: string) => s.replace(/(?<=(?<![a-z])(?:inkl|ca|min|sek))\./g, " ");
    const vorn = satz(t.slice(0, m.ab)).split(/[.;]\s/).at(-1)!.split(",").at(-1)!;
    const hinten = satz(t.slice(m.bis)).split(/[.;,]/)[0];
    const nah40 = `${vorn.slice(-45)} # ${hinten.slice(0, 45)}`;
    const beide = BEIDE.exec(nah40) ?? BEIDE_ORTE.exec(nah40);
    // «Inkl. Ein- und Auslaufen: 15 Min einlaufen, …»: die 15 Minuten sagen selbst, welches Ende sie meinen.
    const eigenes = !!beide && beide.index < vorn.slice(-45).length && EIN_ENDE.test(hinten);
    if (!beide || eigenes || /(?<![a-z])(?:inkl[a-z.]*|mit|samt|ohne|nach|vor|beim)\s+(?:de[mnr]\s+)?$/.test(nah40.slice(0, beide.index))) continue;
    // «30 Min zügig plus Ein- und Auslaufen», «30 Min zügig mit je 10 Min Ein- und Auslaufen»: die dreissig sind der Hauptteil.
    if (/\d|\+|(?<![a-z])(?:plus|und|dazu|zuzuglich|zuzueglich|zzgl)(?![a-z])/.test(nah40.slice(vorn.slice(-45).length, beide.index))) continue;
    const je = JE.test(nah40);
    if (je || BEIDE.test(nah40)) f.enden.push({ m, je });
  }

  // «5 Min hart, 5 Min locker, dreimal»: gemeint ist, was im selben Satz davor steht, oder im Satz vor «Das Ganze dreimal».
  const satzVon = (stelle: number) => [...t.slice(0, stelle).matchAll(/[.;!?](?=\s)/g)].at(-1)?.index ?? -1;
  const stellen = [...[...t.matchAll(LOSE)].map((x) => ({ ab: x.index, mal: WORT[x[1]] ?? Number(x[1]), runden: !x[2] })), ...[...t.matchAll(NOCHMALS)].map((x) => ({ ab: x.index, mal: 2, runden: false }))];
  for (const { ab, mal, runden } of stellen) {
    if (mengen.some((m) => (m.ab <= ab && m.bis > ab) || [m.n, m.serien].some((n) => n && n[0] <= mal && n[1] >= mal)) || TEIL_DAVON.test(t.slice(Math.max(0, ab - 14), ab))) continue;
    const beginn = satzVon(ab);
    const imSatz = (von: number, bis: number) => mengen.filter((m) => m.ab > von && m.bis <= bis && !m.gesamt && !m.frei && !amRand(m));
    const hier = imSatz(beginn, ab);
    const davor = hier.length || beginn < 0 || !ALLES_DAVOR.test(t.slice(beginn + 1, ab)) ? hier : imSatz(satzVon(beginn), beginn);
    // Hinter einem Paar gilt die Anzahl dem Paar, das steht schon bei den Gruppen.
    if (davor.length > 1 && paarMal(mengen.indexOf(davor[davor.length - 2])) === mal) continue;
    if (f.huellen.some((h) => h.mal[0] === mal && davor.includes(h.ganz))) continue;
    const m = davor.find((x) => !x.pause && x.eigen !== "leicht" && x.lage === "fordernd");
    // «20 Min im Park, 4 Runden» wiederholt nichts.
    if (m && (!runden || davor.length > 1)) f.lose.push({ oft: mal, m });
  }
  return f;
}
