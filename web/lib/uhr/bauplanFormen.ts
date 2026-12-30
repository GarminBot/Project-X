// Welche Mengen gehoeren zusammen, und welche steckt in einer anderen? (R-135, 29.12.2026)
//
// ── DER ANLASS ───────────────────────────────────────────────────────────────
// «3×12 Min Over-Under: je Block 4×(2 Min unter, 1 Min über der Schwelle)» sind dreimal zwoelf Minuten. Der Aufbau
// las jede Zahl fuer sich und stellte die drei langen Bloecke auf die Uhr und danach die vier kurzen nochmals:
// 101 statt 74 Minuten, und jede Zahl aus dem Text stand da. Dasselbe mit «25 Min abwechselnd 1 Min schnell und
// 1 Min locker», mit einer Pyramide «1, 2, 3, 2, 1 Min» und mit «Ein- und Auslaufen je 10 Min».
//
// Dieser Schritt liegt zwischen dem Lesen (lib/uhr/bauplanLesen.ts) und den Rollen (lib/uhr/bauplanRollen.ts). Er
// legt fest, was zusammengehoert, und laesst alles andere, wie es war:
//  1. Beide Enden:      «Ein- und Auslaufen je 10 Min», «davor und danach je 10 Min locker».
//  2. Ineinander:       «3×12 Min: je 4×(2 Min … + 1 Min …)», «25 Min im Wechsel 1 Min … / 1 Min …»,
//                       «2 Runden Tabata: 8×20 s hart / 10 s locker», «3 Runden: 5 Min …, 3 Min …, 2 Min Pause».
//  3. Reihen:           «1-2-3-2-1 Min», «10 Min … und 8 Min …, dazwischen 3 Min Trab».
//  4. Eigene Ziele:     «6×3 Min, die ersten drei bei 4:20/km, die letzten drei bei 4:10/km»,
//                       «4×6 Min mit 4:30, 4:25, 4:20 und 4:15/km».
//  5. Ohne Pause:       «5 Stufen à 6 Min ohne Pause dazwischen», «keine Pause zwischen den Serien».
//  6. Nach jeder:       «3× je 1 Min links, 1 Min rechts, danach 2 Min locker».
//
// Ob etwas ineinander steckt, sagt nie ein Wort allein: die Summe muss aufgehen. Sagt der Text «je Block», und die
// Minuten passen nicht, baut der Code nichts und nennt den Grund.
//
// Rein, ohne Datenbank.

import type { ZielAngabe } from "../fuehrendeVorgabe";
import { bejaht, gleichLang, rx, SOFORT, type Angabe, type Glied, type Mass, type Satzteil, type Spanne } from "./bauplanLesen";
import { AUF, AUS, istHart, LOCKER, NOCHMALS, OHNE_ANZAHL, PAUSE_MIT_DAUER, wortlaut } from "./bauplanRollen";

const klar = (t: Satzteil): string => bejaht(t.text);
const wert = (z: ZielAngabe): number => ((z.von ?? z.bis ?? 0) + (z.bis ?? z.von ?? 0)) / 2;
const nahe = (a: number, b: number): boolean => Math.abs(a - b) <= Math.max(0.02, b * 0.01);
const eineZahl = (s: Spanne): boolean => s[0] === s[1];

/** «ohne Pause dazwischen»: nichts, was zwei Teile trennt. */
const NICHTS_DAZWISCHEN = /(?<![a-z])(?:ohne|keine[nr]?)\s+(?:[a-z]+\s+)?[a-z-]*(?:pausen?|unterbruch|unterbrechung(?:en)?|erholung)\s+(?:dazwischen|zwischen\s+(?:den|allen)\s+[a-z]+)/g;
const ZWISCHEN_WORT = rx("(?<![a-z])(?:dazwischen|zwischendrin|zwischen (?:den|allen|jede[mr]|zwei)|(?:serien|satz|block|runden)pausen?)(?![a-z])");
/** Etwas zwischen den Wiederholungen: nie ein Stueck davon. */
const ZWISCHEN = { test: (text: string): boolean => ZWISCHEN_WORT.test(text.replace(NICHTS_DAZWISCHEN, " ")) };
/** Danach beginnt etwas Neues. */
const NEUES = rx("(?<![a-z])(?:dann|danach|anschliessend|abschliessend|nachher|hinterher|zum (?:schluss|abschluss)|am (?:ende|schluss)|gefolgt|zuletzt)(?![a-z])");
const DANACH = rx(`^[\\s,;(]*(?:und\\s+)?(?:${SOFORT}\\s+)?(?:dann|danach|anschliessend)(?![a-z])`);
/** «…, direkt danach 2 Min schneller»: ohne Pause davor, also noch in derselben Wiederholung. */
const GLEICH_DANACH = rx(`^[\\s,;(]*(?:und\\s+)?${SOFORT}\\s+(?:danach|darauf|anschliessend|im anschluss|gefolgt von)(?![a-z])`);
/** «im Wechsel», «abwechselnd», «Over-Under»: was folgt, wiederholt sich. */
const WECHSEL = rx("(?<![a-z])(?:im (?:[a-z]+ )?wechsel|abwechselnd|wechselnd|wechselweise|alternierend|over-?\\s?unders?)(?![a-z])");
/** «je Block», «in jedem Intervall», «pro Runde»: es steckt darin. */
const JE_BLOCK = rx("(?<![a-z])(?:je|jeweils|jede[rsmn]?|pro|innerhalb|darin)(?![a-z])");
/** «3×12 Min mit …», «3×12 Min (…)», «3×12 Min: …»: es kann darin stecken, die Summe entscheidet. */
const HINEIN = rx("(?<![a-z])(?:je|jeweils|jede[rsmn]?|pro|innerhalb|darin|dabei|davon|bestehend|besteht|aufgeteilt|unterteilt|gegliedert|mit|aus|als|(?:ersten?|letzten?)\\s*$)(?![a-z])|[:(=]");
/** «4×5 Min hart, je Wiederholung 1 Min bei 290 W, 4 Min bei 260 W», «… beginnt mit 1 Min …, danach 4 Min …». */
const TEILT = rx("(?<![a-z])(?:je|jeweils|jede[rsmn]?|pro|aufgeteilt|unterteilt|gegliedert|bestehend|besteht|davon|dabei|erst|zuerst|beginnt|startet|(?:ersten?|letzten?)\\s*$)(?![a-z])");
const SERIENWORT = /^(?:serie|satz|saetz|block|bloeck|set|runde|durchg)/;
/** «3 Runden: 5 Min …, 3 Min …, 2 Min …» laeuft man dreimal, «3 Stufen: 10 Min …, 10 Min …, 10 Min …» sind drei Teile. */
/** «…, 10 Min zügig und dann 10 Min hart»: das «und» steht allein zwischen zwei Teilen. */
const NUR_UND = /^[\s,]*und\s*$/;
const ALS_LETZTES = rx("^[\\s,;(]*(?:und\\s+)?(?:zum (?:schluss|abschluss)|am (?:ende|schluss)|zuletzt|abschliessend)(?![a-z])");
const RUNDENWORT = /^(?:serie|satz|saetz|set|runde|durchg|wiederholung|wdh)/;
const STUFENWORT = /^(?:stufe|teil|phase)/;
const NACH_DOPPELPUNKT = /:\s*(?:(?:erst|zuerst|ca\.?|rund|etwa|~)\s*)*$/;
/**
 * «24 Min Fahrtspiel: 2 Min hart, 1 Min locker», «24 Min Tempowechsel aus 6 Min …»: kein Komma, kein Strich und kein «dann» steht
 * zwischen der Zeit und der kürzeren dahinter. Dann kommt die kürzere nicht noch dazu, sie liegt darin.
 */
const DARAN = rx("^(?:(?!\\s[–-]\\s)[^,;+.\\n])*(?:[:(=]|(?<![a-z])(?:aus|a|von|immer|zwischen|[a-z]*(?:wechsel|rhythmus|takt|muster|schema|modus))(?![a-z]))\\s*(?:(?:je|jeweils|immer|zuerst|erst|die ersten?|ca\\.?|etwa|rund)\\s*)*$");
const MIT_DARIN = rx("^(?:(?!\\s[–-]\\s)[^,;+.\\n])*(?<![a-z])mit\\s*$");

const istRahmen = (t: Satzteil): boolean => AUF.test(klar(t)) || AUS.test(klar(t));
const GRUNDLAGE = rx("(?<![a-z])(?:grundlage(?!nint)|regenerativ)");
/** Traben, Pause, locker: in einer Wiederholung die Erholung. */
const istLeicht = (t: Satzteil): boolean => (LOCKER.test(klar(t)) || GRUNDLAGE.test(klar(t)) || PAUSE_MIT_DAUER.test(klar(t))) && !istHart(klar(t));
/** Eine Zeit oder Strecke ohne Anzahl, die ein Stueck der Einheit sein kann. */
const eineMenge = (t: Satzteil | undefined): t is Satzteil & { angabe: Angabe & { mass: Mass } } => !!t?.angabe?.mass && !t.angabe.n && !t.angabe.serien && !t.angabe.pause && !t.angabe.glied && !t.rolle;

/** Ist der eine Zielwert deutlich leichter als der andere? «280 W / 130 W» ist Belastung und Erholung. */
export function leichter(a: ZielAngabe[], b: ZielAngabe[], [tempo, watt, puls]: [number, number, number] = [1.2, 0.7, 0.85]): boolean {
  const [x, y] = [a[0], b[0]];
  if (!x || !y || x.groesse !== y.groesse) return false;
  const [p, q] = [wert(x), wert(y)];
  if (!p || !q) return false;
  return x.groesse === "tempo" ? p >= q * tempo : x.groesse === "watt" ? p <= q * watt : p <= q * puls;
}

/** Die Zielwerte eines Teils, auch wenn sie dahinter in Klammern stehen: «8 Min an der Schwelle (4:10/km)». */
function zieleVon(teile: Satzteil[], i: number): { ziele: ZielAngabe[]; bis: number } {
  const ziele = [...teile[i].ziele];
  let k = i;
  while (teile[k + 1] && !teile[k + 1].angabe && teile[k + 1].satz === teile[i].satz && teile[k + 1].inKlammer && !ZWISCHEN.test(teile[k + 1].text)) ziele.push(...teile[++k].ziele);
  return { ziele, bis: k };
}

// ── 1. Beide Enden ──────────────────────────────────────────────────────────

const WAS = "(?:lauf|läuf|roll|fahr|schwimm|trab|wärm|geh|ruder|paddel|walk|jogg|marsch|radel)[a-z]*";
const BEIDE_NAMEN = rx(`(?<![a-z])(?:(?:ein|auf|an)(?:-|${WAS})|warm-?\\s?up)\\s*(?:und|/|\\+|&|sowie)\\s*(?:(?:zum )?(?:aus|ab)${WAS}|cool-?\\s?down)(?![a-z])`);
const BEIDE_ORTE = rx("(?<![a-z])(?:davor|vorher|zuvor|am anfang|zu beginn|zum beginn)\\s*(?:und|sowie|/|wie)\\s*(?:auch\\s+)?(?:danach|nachher|hinterher|am (?:ende|schluss)|zum (?:schluss|abschluss))(?![a-z])|(?<![a-z])vor und nach (?:den|dem|der) [a-z]+");
/** «Mit Ein- und Auslaufen 45 Min» ist die ganze Einheit, «nach dem Ein- und Auslaufen» ein Zeitpunkt. */
const GANZES_DAVOR = rx("(?<![a-z])(?:inkl(?:usive|\\.)?|mit|samt|ohne|nach|vor|beim|zum|nur)\\s+(?:de[mnr]\\s+|allem\\s*,?\\s*)?$");
const JE = rx("(?<![a-z])(?:je|jeweils|beide(?:s)?|immer)(?![a-z])");

/** «Ein- und Auslaufen je 10 Min»: ein Wert, zwei Teile. */
function beideEnden(teile: Satzteil[]): Satzteil[] {
  const aus = [...teile];
  for (const satz of new Set(teile.map((t) => t.satz))) {
    const imSatz = aus.filter((t) => t.satz === satz);
    if (!imSatz.length) continue;
    const text = imSatz.map((t) => t.text).join("");
    const m = BEIDE_NAMEN.exec(text) ?? BEIDE_ORTE.exec(text);
    if (!m) continue;
    const [ab, bis] = [imSatz[0].ab + m.index, imSatz[0].ab + m.index + m[0].length];
    const mitNamen = imSatz.filter((t) => t.bis > ab && t.ab < bis);
    const [davor, danach] = [imSatz[imSatz.indexOf(mitNamen[0]) - 1], imSatz[imSatz.indexOf(mitNamen[mitNamen.length - 1]) + 1]];
    // Die Zahl steht im selben Teil, hinter dem Doppelpunkt oder direkt davor: «je 10 Min locker davor und danach».
    const wert = mitNamen.find(eineMenge) ?? (danach && eineMenge(danach) && /^(?::|je|jeweils|\()$/.test(danach.trenner) ? danach : davor && eineMenge(davor) && JE.test(davor.text) ? davor : undefined);
    if (!wert || !eineMenge(wert) || mitNamen.some((t) => t.angabe && t !== wert)) continue;
    const je = JE.test(text.slice(Math.min(wert.ab, ab) - imSatz[0].ab, Math.max(wert.bis, bis) - imSatz[0].ab));
    if (!je && (GANZES_DAVOR.test(text.slice(0, m.index)) || BEIDE_ORTE.test(m[0]))) continue;
    const teil = (rolle: "auf" | "aus"): Satzteil => ({ ...wert, rolle, angabe: { ...wert.angabe, ...(je ? {} : { zusammen: true as const }) } });
    // Steht es am Anfang, folgt der Rest auf das Einlaufen, steht es am Schluss, auf das Auslaufen.
    const frueh = !aus.some((t) => t.ab < imSatz[0].ab && t.angabe?.n);
    const weg = new Set([...mitNamen, wert]);
    aus.splice(aus.indexOf(mitNamen.includes(wert) ? mitNamen[0] : wert), 0, ...(frueh ? [teil("aus"), teil("auf")] : [teil("auf"), teil("aus")]));
    for (const t of weg) aus.splice(aus.indexOf(t), 1);
  }
  return aus;
}

// ── 2. Ineinander ───────────────────────────────────────────────────────────

/** Die Teile ab `j`, die zu einer Wiederholung gehoeren koennen: bis zur Klammer, zur Pause dazwischen oder zum Naechsten. */
const EIN_WORT = /^[\s,]*[a-z]+[\s,]*$/;
function gruppeAb(teile: Satzteil[], j: number, trenner: RegExp, auchDann = false): number[] {
  const erste = teile[j];
  const aus = [j];
  for (let k = j + 1; k < teile.length; k++) {
    const t = teile[k];
    if (t.satz !== erste.satz || t.rolle || (erste.inKlammer && !t.inKlammer) || ZWISCHEN.test(t.text) || (NEUES.test(t.text) && !(auchDann && DANACH.test(t.text)))) break;
    if (!t.angabe) {
      // Zielwerte und Worte zum Stueck davor: «2 Min knapp unter der Schwelle (220–230 W) und …».
      // «2 Durchgänge: 100 m Kraul, zügig, dann 25 m hart»: das einzelne Wort sagt, wie die hundert Meter gehen.
      if (t.inKlammer || t.trenner === "(" || t.ziele.length > 0 || NUR_UND.test(t.text) || EIN_WORT.test(t.text) || rx("^[\\s,)]*im (?:[a-z]+ )?wechsel\\s*$").test(t.text)) continue;
      break;
    }
    if (!eineMenge(t) || t.angabe.mass.art !== erste.angabe!.mass!.art || istRahmen(t) || !trenner.test(t.trenner)) break;
    aus.push(k);
  }
  return aus;
}
/**
 * «3 Serien à 5 Min zügig, 3 Min hart, 1 Min Trab», «4×400 m zügig, 200 m hart, 2 Min Trab»: hinter der Belastung steht eine
 * zweite und am Schluss der Kette die Pause. Einmal hinter dem Block trennte sie nichts, also ist es eine Runde. Bis zum
 * 30.12.2026 waren es 3×5 Min mit einer angenommenen Pause und danach einmal 3 Min und 1 Min. Leer: keine solche Kette.
 */
function bisZurRuhe(teile: Satzteil[], i: number, istRuhe: IstRuhe): number[] {
  const g = [i];
  for (let k = i + 1; k < teile.length; k++) {
    const t = teile[k];
    if (t.satz !== teile[i].satz || t.rolle || istRahmen(t) || ZWISCHEN.test(t.text) || NEUES.test(t.text)) break;
    // «6×200 m zügig (ca. 48–52 s) mit 200 m Trab»: die Klammer erklaert die Belastung und ist keine zweite.
    if (t.inKlammer || t.trenner === "(" || !t.angabe) continue;
    if (!eineMenge(t) || !JEDER_TRENNER.test(t.trenner)) break;
    g.push(k);
  }
  const ende = g.findLastIndex((k) => k !== i && ruhig(teile, k, istRuhe));
  const ruhe = teile[g[ende]];
  // «3×5 Min zügig, 10 Min steady, 5 Min locker.»: am Ende des Textes ist es eher das Auslaufen.
  if (ende < 2 || (ruhe.angabe!.mass!.art === "zeit" && ruhe.angabe!.mass!.w[0] >= 5 && !teile.slice(g[ende] + 1).some((x) => x.angabe || x.rolle))) return [];
  return g.slice(1, ende).some((k) => !ruhig(teile, k, istRuhe)) ? g.slice(0, ende + 1) : [];
}
/**
 * «3 Blöcke: 10 Min …, 8 Min …, 6 Min …» zaehlt auf, «3 Runden: 5 Min zügig, 3 Min hart, 2 Min Trab» wiederholt. Stehen
 * so viele da, wie angesagt sind, ist es eine Aufzaehlung. Passt beides («3 Blöcke: 5 Min locker, 3 Min zügig, 2 Min
 * hart»), sagt es die geplante Dauer, und sagt sie es nicht, baut der Code nichts.
 */
function aufzaehlung(teile: Satzteil[], ab: number, n: number, wort: string, dauer: number | null): { einzeln: boolean; g: number[] } | "unklar" | null {
  const [mitDann, ohneDann] = [gruppeAb(teile, ab, TRENNER_ODER_DANN, true), gruppeAb(teile, ab, JEDER_TRENNER)];
  const passt = (g: number[], mal: number): boolean => passtZurDauer(teile, g, mal, ab, dauer);
  // «…, 3 Min zügig und zum Schluss 2 Min hart»: das Letzte in jeder Wiederholung oder einmal am Ende.
  const letzter = teile.slice(mitDann[mitDann.length - 1] + 1).find((t) => !NUR_UND.test(t.text));
  const ganz = letzter && eineMenge(letzter) && !istRahmen(letzter) && letzter.satz === teile[ab].satz && ALS_LETZTES.test(letzter.text) ? [...mitDann, teile.indexOf(letzter)] : null;
  // «3 Runden» wiederholen sich immer, auch wenn drei Teile dastehen und die geplante Dauer nur eine meint.
  if (RUNDENWORT.test(wort)) {
    if (ganz && passt(ganz, n)) return passt(mitDann, n) ? "unklar" : { einzeln: false, g: ganz };
    // «3 Runden: 5 Min zügig, 2 Min Trab, danach 10 Min locker»: ob das Letzte noch dazugehoert, sagt nur die Dauer.
    // «3 Runden: 5 Min zügig, dann 2 Min Trab» gehoert zusammen, sonst waere es gar keine Runde.
    if (mitDann.length > ohneDann.length && ohneDann.length === 1) {
      // «2 Durchgänge: 400 m zügig, dann 25 m hart, dann 1 Min Pause»: die Pause am Schluss der Kette auch, selbst wenn sie in
      // Minuten steht und der Rest in Metern.
      const k = mitDann[mitDann.length - 1] + 1;
      const p = teile[k];
      const pause = !!p && eineMenge(p) && !istRahmen(p) && p.satz === teile[ab].satz && TRENNER_ODER_DANN.test(p.trenner) && istLeicht(p) && p.angabe.mass.art === "zeit" && p.angabe.mass.w[1] <= LAENGSTE_ERHOLUNG;
      return { einzeln: false, g: pause ? [...mitDann, k] : mitDann };
    }
    if (mitDann.length > ohneDann.length) {
      const [mit, ohne] = [passt(mitDann, n), passt(ohneDann, n)];
      return mit === ohne ? "unklar" : { einzeln: false, g: mit ? mitDann : ohneDann };
    }
    return ohneDann.length > 1 ? { einzeln: false, g: ohneDann } : null;
  }
  if (ganz?.length === n) {
    const [einmal, jedesMal] = [STUFENWORT.test(wort) || passt(ganz, 1), !STUFENWORT.test(wort) && passt(ganz, n)];
    return einmal === jedesMal ? "unklar" : { einzeln: einmal, g: ganz };
  }
  // «Drei Teile: 15 Min einlaufen, dann 20 Min zügig, dann 10 Min auslaufen».
  const imSatz = teile.flatMap((t, k) => (t.satz === teile[ab].satz && k >= ab && t.angabe && !t.inKlammer ? [k] : []));
  if (STUFENWORT.test(wort) && imSatz.length === n && imSatz.every((k) => eineMenge(teile[k])) && imSatz.some((k) => istRahmen(teile[k]))) return { einzeln: true, g: imSatz };
  // «2 Teile: 30 Min locker, dann 5×20 s Steigerungen»: ein Block ist auch nur ein Teil. Teile wiederholen sich nie.
  if (STUFENWORT.test(wort) && imSatz.some((k) => teile[k].angabe!.n)) {
    const g = imSatz.filter((k) => (k === ab || teile[k].trenner !== "mit") && !ZWISCHEN.test(teile[k].text) && !(eineMenge(teile[k]) && PAUSE_MIT_DAUER.test(klar(teile[k]))));
    return g.length === n ? { einzeln: true, g } : "unklar";
  }
  const hart = (g: number[]) => g.filter((k) => !istLeicht(teile[k])).length;
  const soviel = [mitDann, ohneDann].find((g) => g.length > 1 && (hart(g) === n || (g.length === n && !PAUSE_MIT_DAUER.test(klar(teile[g[g.length - 1]])))));
  // «2 Blöcke: 8 Min zügig, dann 4 Min hart»: so viele, wie angesagt sind. Geht die geplante Dauer nur mit der
  // Wiederholung auf, sind es trotzdem zwei Durchgaenge.
  if (soviel && STUFENWORT.test(wort)) return { einzeln: true, g: soviel };
  // «2 Blöcke: 2 km zügig, dann 1 km hart»: 7 oder 11 km in einer Stunde, beides kann sein.
  if (soviel && n === 2 && soviel.some((k) => teile[k].angabe!.mass!.art === "strecke")) return "unklar";
  if (soviel && hart(soviel) === n) return { einzeln: passt(soviel, 1) || !passt(soviel, n), g: soviel };
  if (!soviel && mitDann.length > 1 && STUFENWORT.test(wort)) return "unklar";
  if (!soviel) return ohneDann.length > 1 ? { einzeln: false, g: ohneDann } : null;
  return passt(soviel, 1) === passt(soviel, n) ? "unklar" : { einzeln: passt(soviel, 1), g: soviel };
}
/** Geht die geplante Dauer auf, wenn die Teile `g` so oft vorkommen? Der Teil `ab` traegt die Anzahl der Gruppe. */
function passtZurDauer(teile: Satzteil[], g: number[], mal: number, ab: number, dauer: number | null): boolean {
  const min = (k: number) => {
    const a = teile[k].angabe;
    return a?.mass?.art === "zeit" ? (a.mass.w[0] + (a.pause?.w[0] ?? 0)) * (k === ab ? 1 : (a.n?.[0] ?? 1)) * (a.serien?.[0] ?? 1) : 0;
  };
  const [drin, rest] = [g.reduce((a, k) => a + min(k), 0), teile.reduce((a, _, k) => a + (g.includes(k) ? 0 : min(k)), 0)];
  return !!dauer && Math.abs(rest + drin * mal - dauer) <= Math.max(3, dauer * 0.08);
}
/** Nennt der Text ab hier die Pause zwischen den Wiederholungen? Bis zum naechsten Block oder zum Auslaufen. */
function pauseFolgt(teile: Satzteil[], ab: number): boolean {
  for (const x of teile.slice(ab)) {
    if (x.angabe?.n || x.rolle || istRahmen(x) || x.satz - teile[ab - 1].satz > 1) return false;
    if (ZWISCHEN.test(x.text) || (eineMenge(x) && PAUSE_MIT_DAUER.test(klar(x)))) return true;
  }
  return false;
}
/** Liegt der Wert weit unter der Schwelle des Athleten? null: sie ist nicht bekannt. */
type IstRuhe = (ziele: ZielAngabe[]) => boolean | null;
/** «90 s locker» oder «90 s bei 120 W»: das Wort oder der Wert macht es zur Erholung. */
const ruhig = (teile: Satzteil[], k: number, istRuhe: IstRuhe): boolean => {
  const { ziele } = zieleVon(teile, k);
  return istLeicht(teile[k]) || (ziele.length > 0 && !istHart(klar(teile[k])) && istRuhe(ziele) === true);
};
/** Hinter der Zahl steht kein Wort mehr dazu. */
const OHNE_WORTE = /^[\s,;)+-]*(?:und)?\s*$/;
/** «3 Serien à 4 Min, 3 Min, 2 Min zügig»: wie viele Zahlen ohne eigenes Wort hinter der ersten aufgereiht sind. */
function nackteListe(teile: Satzteil[], i: number): number {
  const t = teile[i];
  if (!OHNE_WORTE.test(t.text.slice(t.angabe!.bis - t.ab)) || t.ziele.length) return 0;
  let k = i + 1;
  for (; kannGlied(teile[k]) && teile[k].satz === t.satz && teile[k].angabe!.mass!.art === t.angabe!.mass!.art && /^(?:,|und|\+|-)$/.test(teile[k].trenner); k++) if (!NACKT.test(teile[k].text)) return k - i;
  return k - i - 1;
}
/**
 * «3 Serien à 400 m, 300 m, 200 m bei 4:00/km»: was hinter der letzten Zahl steht, gilt fuer alle davor, die nichts
 * Eigenes haben. Bis zum 30.12.2026 trug nur die letzte das Zieltempo. «4 Blöcke à 10 Min – 2 Min bei 120 W» ist keine
 * solche Liste: ein Wert weit unter der Schwelle, oder ein Wort wie «locker», macht die letzte zur Erholung. Ist die
 * Schwelle nicht bekannt, bleibt der Wert bei nur zwei Teilen dort, wo er steht.
 */
function giltFuerAlle(teile: Satzteil[], i: number, liste: number, istRuhe: IstRuhe): void {
  const letzter = teile[i + liste];
  const { ziele } = zieleVon(teile, i + liste);
  const ruhe = ziele.length > 0 ? istRuhe(ziele) : false;
  if (!letzter || ruhe || (ruhe == null && liste === 1) || (!ziele.length && !letzter.kadenz && NACKT.test(letzter.text))) return;
  for (let k = i; k < i + liste; k++) teile[k] = { ...teile[k], ziele, kadenz: teile[k].kadenz ?? letzter.kadenz, wie: letzter };
}
const summeVon = (teile: Satzteil[], g: number[]): number => g.reduce((a, k) => a + teile[k].angabe!.mass!.w[0] + (teile[k].angabe!.pause?.w[0] ?? 0), 0);
const JEDER_TRENNER = /^(?:|,|\/|\+|-|und|mit|sowie|:|\()$/;
const TRENNER_ODER_DANN = /^(?:|,|\/|\+|-|und|mit|sowie|:|\(|dann|danach|anschliessend)$/;

/** Setzt die Teile `g` zu einer Wiederholung zusammen: der erste traegt die Anzahl, die anderen gehoeren hinein. */
function alsGruppe(teile: Satzteil[], g: number[], kopf: Partial<Angabe>, pauseFolgt: boolean, istRuhe: IstRuhe): void {
  const [erste, ...weitere] = g;
  teile[erste] = { ...teile[erste], angabe: { ...teile[erste].angabe!, gruppeBis: undefined, voll: true, ...kopf } };
  for (const [i, k] of weitere.entries()) {
    const t = teile[k];
    const letzte = i === weitere.length - 1;
    const erholung = letzte && !pauseFolgt && (ruhig(teile, k, istRuhe) || leichter(zieleVon(teile, k).ziele, zieleVon(teile, erste).ziele));
    teile[k] = { ...t, angabe: { ...t.angabe!, glied: erholung ? "pause" : "wechsel" } };
  }
}

const LINKS = rx("(?<![a-z])(?:linke[mnrs]?|links)(?![a-z])");
const RECHTS = rx("(?<![a-z])(?:rechte[mnrs]?|rechts)(?![a-z])");
/** «1 Min linkes Bein, 1 Min rechtes Bein»: zweimal dieselbe Zahl, und beide gehoeren in eine Wiederholung. */
const beideSeiten = (a: Satzteil, b: Satzteil): boolean => (LINKS.test(a.text) && !RECHTS.test(a.text) && RECHTS.test(b.text)) || (RECHTS.test(a.text) && !LINKS.test(a.text) && LINKS.test(b.text));
const seite = (t: Satzteil): string => {
  const [welche, was] = [LINKS.test(t.text) ? "Link" : "Recht", /(?<![a-z])(bein|arm)(?![a-z])/.exec(t.text)?.[1]];
  return was ? `${welche}e${was === "bein" ? "s Bein" : "r Arm"}` : `${welche}s`;
};

/** «mit je 3 Surges à 20 s», «je Block 4 Antritte»: kurze Spitzen in einem langen Block, die ihn nicht ausfuellen. */
const istSpitze = (b: Angabe, block: Mass): boolean => b.mass!.art === "zeit" && block.art === "zeit" && b.mass!.w[1] <= 1 && (b.n?.[1] ?? 1) * b.mass!.w[1] <= block.w[0] * 0.5;

/** So heisst, was kurz aus einem Block herausragt. «4×30 s hart» kann ihn auch ausmachen. */
const SPITZENWORT = rx("(?<![a-z])[a-z]*(?:surge|spitze|antritt|tempowechsel|rhythmuswechsel)");

function ineinander(alle: Satzteil[], original: string, dauer: number | null, istRuhe: IstRuhe): Satzteil[] | string {
  const teile = [...alle];
  const zwischen = (a: Angabe, b: Angabe) => gleichLang(original.slice(a.bis, b.ab));
  const gruppiere = (g: number[], kopf: Partial<Angabe>, folgt: boolean) => alsGruppe(teile, g, kopf, folgt, istRuhe);
  for (let i = 0; i < teile.length; i++) {
    const t = teile[i];
    const a = t.angabe;
    if (!a || a.glied || a.voll || t.rolle) continue;
    /** Der naechste Teil mit einer Zahl. Die Pause dazwischen («3×12 Min mit 4 Min Pause. Je Block 4×…») zaehlt nicht. */
    let j = teile.findIndex((x, k) => k > i && !!x.angabe);
    const pausen: number[] = [];
    while (j > 0 && a.n && a.mass && eineMenge(teile[j]) && (istLeicht(teile[j]) || ZWISCHEN.test(`${teile[j - 1].text} ${teile[j].text}`))) {
      const n = teile.findIndex((x, k) => k > j && !!x.angabe);
      if (n < 0 || !JE_BLOCK.test(gleichLang(original.slice(teile[j].angabe!.bis, teile[n].angabe!.ab))) || !teile[n].angabe!.n) break;
      pausen.push(j);
      j = n;
    }
    const innen = teile[j];
    const b = innen?.angabe;
    if (!b?.mass || innen.rolle) continue;
    // «Beinschlag 4×25 m, Armzug (Faust oder Einarm) 4×25 m»: was in Klammern steht, verbindet nichts.
    const zw = (pausen.length ? gleichLang(original.slice(teile[pausen.at(-1)!].angabe!.bis, b.ab)) : zwischen(a, b)).replace(/\([^()]*\)|\d{1,2}:[0-5]\d/g, " ").replace(NICHTS_DAZWISCHEN, " ");
    const andererSatz = innen.satz !== t.satz;
    if (innen.satz - t.satz > 1 || (andererSatz && !rx("^[\\s.;:,]*(?:in jede|je(?:weils)? |jede|pro |innerhalb|darin)").test(zw.replace(/^[^.;\n]*[.;\n]/, "")))) continue;
    // «2×10 Min: je 15 s hart im Wechsel mit 15 s locker»: das Wort steht auch zwischen den beiden Teilen.
    const zweites = !b.n && eineMenge(innen) ? teile.slice(j + 1).find((x) => !!x.angabe) : undefined;
    // «3×12 Min: je 2 Min zügig und 1 Min hart im Wechsel, 2 Min Trab dazwischen»: das Wort steht hinter dem zweiten.
    // «24 Min Fahrtspiel: 2 Min hart, 1 Min locker»: Belastung und Erholung füllen die Zeit davor, auch ohne ein Wort dafür. Das
    // Lockere steht nur da, weil es die Erholung ist.
    const mitten = teile.slice(0, i).some((x) => !!x.angabe?.mass && !x.angabe.pause);
    const kuerzer = !a.n && !!a.mass && !a.pause && !andererSatz && !istRahmen(innen) && b.mass.art === a.mass.art && (b.n?.[1] ?? 1) * b.mass.w[1] < a.mass.w[0];
    const daran = kuerzer && DARAN.test(zw);
    const paar = (daran || (kuerzer && MIT_DARIN.test(zw))) && !istRahmen(t) && !istLeicht(t) && !istLeicht(innen) && !!zweites && eineMenge(zweites) && zweites.satz === innen.satz && istLeicht(zweites) && zweites.angabe.mass.art === b.mass.art && 2 * (b.mass.w[0] + zweites.angabe.mass.w[0]) <= a.mass!.w[0] + 0.01;
    const wechsel = WECHSEL.test(`${t.text} ${zw}`) || (!!zweites && eineMenge(zweites) && zweites.satz === innen.satz && (WECHSEL.test(gleichLang(original.slice(b.bis, zweites.angabe.ab))) || ((!!a.n || /[:(]/.test(zw)) && WECHSEL.test(zweites.text))));
    // «3×20 Min, abwechselnd 3 Min an der Schwelle und 2 Min bei 290 W, 5 Min locker dazwischen»: die beiden füllen den Block.
    const oft = wechsel && a.n && a.mass && zweites && eineMenge(zweites) && zweites.angabe.mass.art === a.mass.art && b.mass.art === a.mass.art ? a.mass.w[0] / (b.mass.w[0] + zweites.angabe.mass.w[0]) : 0;
    const gefuellt = oft > 1.5 && nahe(oft, Math.round(oft));
    // «3× 5 Min bei 4:30/km, direkt danach 2 Min bei 4:10/km, dazwischen je 3 Min Trab»: beides ist eine Wiederholung. Bis
    // zum 29.12.2026 lagen die 2 Minuten einmal hinter dem Block.
    if (a.n && a.n[1] > 1 && a.mass && !a.pause && !pausen.length) {
      // «3 Sätze: 5 Min Schwelle, direkt danach 3 Min VO2max, direkt danach 1 Min Sprint»: so weit die Kette reicht.
      const kette = [i];
      for (let x = j; x >= 0; x = teile.findIndex((y, k) => k > x && !!y.angabe)) {
        const y = teile[x];
        if (!eineMenge(y) || y.satz !== t.satz || y.angabe.mass.art !== a.mass.art || !GLEICH_DANACH.test(y.text) || istLeicht(y) || istRahmen(y)) break;
        kette.push(x);
      }
      if (kette.length > 1 && pauseFolgt(teile, kette[kette.length - 1] + 1)) {
        gruppiere(kette, { n: a.n, voll: undefined }, true);
        continue;
      }
    }
    const runde = a.n && a.n[1] > 1 && a.mass && !a.pause && !a.gruppeBis && !pausen.length && !gefuellt ? bisZurRuhe(teile, i, istRuhe) : [];
    if (runde.length) {
      const eigenePause = ruhig(teile, runde[1], istRuhe);
      const [einmal, jedesMal] = [passtZurDauer(teile, runde, 1, i, dauer), passtZurDauer(teile, runde, a.n![0], i, dauer)];
      const immer = RUNDENWORT.test(a.wort) && !eigenePause;
      if (immer || (jedesMal && !(eigenePause && einmal))) {
        gruppiere(runde, { n: a.n, voll: undefined, runde: true }, false);
        continue;
      }
      // «3×5 Min zügig mit 2 Min Trab, 10 Min steady, 3 Min locker»: der Block hat seine Pause, was folgt, kommt einmal.
      if (!eigenePause || RUNDENWORT.test(a.wort)) return "Aufzählung oder Wiederholung";
    }
    // «3 Blöcke: 10 Min locker, dann 10 Min zügig, dann 10 Min hart»: hinter dem Doppelpunkt trennt das «dann» nichts ab.
    const liste = a.n && a.n[1] > 1 && a.mass && !a.pause && !a.gruppeBis ? nackteListe(teile, i) : 0;
    // «3× 200 m, 100 m, 50 m Kraul»: dreimal alles oder nur die ersten 200? Hinter «3 Serien à» ist es klar.
    if (liste > 1 && !SERIENWORT.test(a.wort)) return "Liste hinter der Anzahl: alles oder nur das Erste";
    const nachWort = a.n && a.mass && a.wort && !a.pause && !a.serien && eineZahl(a.n) && a.n[0] > 1 && (eineMenge(innen) || (STUFENWORT.test(a.wort) && !!innen.angabe?.n)) && innen.satz === t.satz && (liste > 0 || NACH_DOPPELPUNKT.test(gleichLang(original.slice(a.ab, a.bis)).replace(/[\d.,:-]+\s*[a-z'"]*$/, "")));
    // «3 Runden: 5 Min, 1 Min hart» sagt ueber die 5 Minuten nichts. «3 Serien à 3 Min, 2 Min zügig» schon.
    const gemeinsam = liste > 1 || (liste === 1 && !NACH_DOPPELPUNKT.test(gleichLang(original.slice(a!.ab, a!.bis)).replace(/[\d.,:-]+\s*[a-z'"]*$/, "")));
    // «3 Blöcke à 10 Min, 8 Min, 6 Min bei 230 W»: aufgezaehlt beginnt der erste Teil bei seiner Zahl, wie die anderen.
    const einzeln: Satzteil = { ...t, angabe: { ...a, ab: liste ? a.ab + gleichLang(original.slice(a.ab, a.bis)).replace(/[\d.,:-]+\s*[a-z'"]*$/, "").length : a.ab, n: null, wort: "" } };
    if (nachWort && NEUES.test(zw) && !WECHSEL.test(`${t.text} ${zw}`)) {
      const auf = aufzaehlung(teile.map((x) => (x === t ? { ...t, angabe: { ...a, n: null } } : x)), i, a.n![0], a.wort, dauer);
      if (auf === "unklar") return "Aufzählung oder Wiederholung";
      if (auf) {
        if (!auf.einzeln && gemeinsam) giltFuerAlle(teile, i, liste, istRuhe);
        if (auf.einzeln) teile[i] = einzeln;
        else gruppiere(auf.g, { n: a.n, voll: undefined, runde: true }, pauseFolgt(teile, auf.g[auf.g.length - 1] + 1));
        continue;
      }
    }
    if (NEUES.test(zw) || (!pausen.length && ZWISCHEN.test(zw))) continue;
    const hinein = HINEIN.test(zw);
    const kopfTeil: Satzteil = { ...t, angabe: null, rolle: "kopf" };

    // «2 Runden Tabata: 8×20 s hart / 10 s locker», «3 Runden: 5 Min zügig, 3 Min hart, 2 Min Pause», «13 Mal abwechselnd …».
    if (a.n && !a.mass) {
      const serie = SERIENWORT.test(a.wort);
      // «Drei Abschnitte ohne Pause: 15 Min …, 10 Min …, 5 Min …».
      const auf = !wechsel && eineMenge(innen) && innen.satz === t.satz && eineZahl(a.n) && NACH_DOPPELPUNKT.test(zw) ? aufzaehlung(teile, j, a.n[0], a.wort, dauer) : null;
      if (auf === "unklar") return "Aufzählung oder Wiederholung";
      if (auf) {
        if (!auf.einzeln) gruppiere(auf.g, { n: a.n, runde: true }, pauseFolgt(teile, auf.g[auf.g.length - 1] + 1));
        teile[i] = kopfTeil;
        continue;
      }
      if (serie && hinein && b.n && !b.serien) {
        const nochEiner = teile.some((x, k) => k > j && x.satz === innen.satz && x.angabe?.n && x.angabe.mass);
        if (nochEiner) continue;
        teile[j] = { ...innen, angabe: { ...b, serien: a.n } };
        teile[i] = kopfTeil;
        continue;
      }
      if (b.n || !(wechsel || (serie && /[:(]/.test(zw)))) continue;
      const g = gruppeAb(teile, j, wechsel ? /^(?:\/|\+|und|mit|,|)$/ : JEDER_TRENNER);
      // «3 Blöcke: 10 Min …, 8 Min …, 6 Min …»: so viele, wie dastehen, sind sie aufgezaehlt.
      if (g.length < 2 || (!wechsel && g.filter((k) => !istLeicht(teile[k])).length === a.n[1])) continue;
      gruppiere(g, { n: a.n }, false);
      teile[i] = kopfTeil;
      continue;
    }

    // «3 Blöcke: 10 Min …, 8 Min …, 6 Min …», «3 Runden: 5 Min …, 3 Min …, 2 Min Trab»: die Anzahl hing am ersten Teil.
    const auf = nachWort && !wechsel ? aufzaehlung(teile.map((x) => (x === t ? { ...t, angabe: { ...a, n: null } } : x)), i, a.n![0], a.wort, dauer) : null;
    if (auf === "unklar") return "Aufzählung oder Wiederholung";
    if (auf) {
      if (!auf.einzeln && gemeinsam) giltFuerAlle(teile, i, liste, istRuhe);
      if (auf.einzeln) teile[i] = einzeln;
      else gruppiere(auf.g, { n: a.n, voll: undefined, runde: true }, pauseFolgt(teile, auf.g[auf.g.length - 1] + 1));
      continue;
    }

    // «3× je 1 Min linkes Bein, 1 Min rechtes Bein, dazwischen 2 Min locker».
    if (a.n && a.mass && !a.pause && eineMenge(innen) && innen.satz === t.satz && nahe(b.mass.w[0], a.mass.w[0]) && b.mass.art === a.mass.art && beideSeiten(t, innen)) {
      gruppiere([i, j], { n: a.n, voll: undefined, seite: seite(t) }, true);
      teile[j] = { ...teile[j], angabe: { ...teile[j].angabe!, seite: seite(innen) } };
      continue;
    }
    // «4×8 Min an der Schwelle, die letzten 2 Min bei 4:05/km»: sechs so, zwei so.
    const welches = /(?<![a-z])(erste|letzte)n?\s*(?:ca\.?\s*|rund\s+|etwa\s+)?$/.exec(zw)?.[1];
    if (a.n && a.mass && !a.pause && welches && eineMenge(innen) && innen.satz === t.satz && !pausen.length && b.mass.art === a.mass.art && eineZahl(a.mass.w) && eineZahl(b.mass.w) && b.mass.w[0] < a.mass.w[0] - 0.01) {
      const g = gruppeAb(teile, j, TRENNER_ODER_DANN, true);
      if (!g.slice(1).some((_, x) => nahe(summeVon(teile, g.slice(0, x + 2)), a.mass!.w[0]))) {
        if (a.serien || teile.slice(i + 1, j).some((x) => x.angabe || (x.ziele.length && !x.inKlammer))) return "Block im Block, die Minuten passen nicht zusammen";
        const rest: Mass = { ...a.mass, w: [a.mass.w[0] - b.mass.w[0], a.mass.w[0] - b.mass.w[0]] };
        const { ziele, bis } = zieleVon(teile, i);
        const [grund, stueck] = [{ ...t, ziele, angabe: { ...a, mass: rest } }, { ...innen, angabe: { ...b } }];
        // Die Werte in Klammern gehoeren zum Rest, auch wenn der jetzt an zweiter Stelle steht.
        for (let k = i + 1; k <= bis; k++) teile[k] = { ...teile[k], ziele: [] };
        [teile[i], teile[j]] = welches === "erste" ? [stueck, { ...grund, trenner: "," }] : [grund, stueck];
        gruppiere([i, j], { n: a.n }, true);
        teile[j] = { ...teile[j], angabe: { ...teile[j].angabe!, n: null } };
        continue;
      }
    }
    // «8×2 Min bei 225 W / 1 Min bei 260 W», «13× im Wechsel 1 Min schnell und 1 Min locker».
    if (a.n && a.mass && !a.pause && !b.n && innen.satz === t.satz && !pausen.length && b.mass.art === a.mass.art && !istRahmen(innen)) {
      const g = gruppeAb(teile, i, WECHSEL.test(t.text) ? /^(?:\/|\+|und|mit|,)$/ : /^\/$/);
      if (g.length > 1 && !(HINEIN.test(zw) && nahe(summeVon(teile, g.slice(1)), a.mass.w[0]))) {
        gruppiere(g, { n: a.n, voll: undefined }, false);
        continue;
      }
    }
    // «12 Min einlaufen + Pyramide: 2 Min, 4 Min, 6 Min, …»: hinter dem Plus oder Strich beginnt ein neuer Teil. Dass die ersten
    // drei zusammen zwölf ergeben, ist Zufall. In «Hauptteil 30 Min – Aufbau: …» gehört der Strich noch zur Zahl.
    const [kopfDavor, doppelpunkt] = /^([^:(]*)(:)?/.exec(zw)!.slice(1);
    // «Einlaufen 6 Min: Leiter: 2 Min, 4 Min, …»: hinter einem ruhigen Teil ebenso ein zweiter Doppelpunkt.
    if (!a.n && !wechsel && (istRahmen(t) || istLeicht(t)) && /^[^:(]*:[^:(]*[a-zäöü][^:(]*:/i.test(zw)) continue;
    // «15 Min locker und Leiter: …» beginnt etwas Neues, mit einem Hauptwort auch hinter einem harten Teil. In «24 Min bergauf und
    // bergab: …» und «24 Min hart und locker: …» verbindet das «und» zwei Worte zur Zeit davor.
    const undNeues = !wechsel && !paar && /(?<![a-zäöü])und(?![a-zäöü])/i.test(kopfDavor) && (istRahmen(t) || istLeicht(t) || /(?<![a-zäöü])und\s+(?:(?:die|eine?|der|das)\s+)?[A-ZÄÖÜ]/.test(original.slice(a.bis, b.ab)));
    if (doppelpunkt && (undNeues || /\+|[a-zäöü]{3}.*\s[–-]\s|(?<![a-zäöü])(?:dann|danach|anschliessend|darauf)(?![a-zäöü])/i.test(kopfDavor) || (istRahmen(t) && /\s[–-]\s/.test(kopfDavor)))) continue;
    // Drei Steigerungen fallen nicht auf, und «40 Min locker mit Tempowechseln von 1 Min» ist ein Hinweis: wann, entscheidet er
    // selbst. Alles andere, was darin liegt und nicht aufgeht, baut der Code nicht.
    const nebenher = !b.n ? !paar && OHNE_ANZAHL.test(zw) && !(zweites && zweites.satz === innen.satz && !istRahmen(zweites)) : b.mass.art === "zeit" && b.n[1] * b.mass.w[1] < Math.min(5, (a.mass?.w[0] ?? 0) * 0.15);
    const nichtDazu = !nebenher && ((daran && mitten) || (mitten && kuerzer && !b.n && MIT_DARIN.test(zw) && !istLeicht(innen) && !istRahmen(t)));
    const LIEGT_DARIN = "Teil liegt in einem anderen";
    // «20 Min einlaufen: 15 Min locker, 5 Min zügiger», «15 Min auslaufen (10 Min locker, 5 Min gehen)»: die Zahl davor zählt
    // zusammen, was dahinter steht. Es bleibt ein Schritt, und wie er geht, steht dabei.
    if (a.mass && !a.pause && !a.n && !b.n && istRahmen(t) && b.mass.art === a.mass.art && (daran || /^[^.;,]*[:(]\s*$/.test(zw))) {
      const g = gruppeAb(teile, j, JEDER_TRENNER);
      // «2 Min, 4 Min, 6 Min, 4 Min, …»: hinter der nackten Zahl geht die Reihe weiter, und eine Summe ist es dann nicht.
      const gehtWeiter = (x: number) => !!teile[g[x] + 1]?.angabe?.mass && !/[a-zäöü]{4}/i.test(original.slice(teile[g[x]].angabe!.bis, teile[g[x] + 1].angabe!.ab));
      const l = g.findIndex((_, x) => x > 0 && nahe(summeVon(teile, g.slice(0, x + 1)), a.mass!.w[0]) && !gehtWeiter(x));
      if (l > 0) {
        teile[i] = { ...t, dazu: wortlaut(original.slice(b.ab, teile[g[l]].bis).replace(/\)\s*,?\s*$/, "")) };
        teile.splice(j, g[l] - j + 1);
      } else if (daran && !innen.inKlammer && summeVon(teile, g) < a.mass.w[0]) return LIEGT_DARIN;
      continue;
    }
    if (daran && istRahmen(t) && !nebenher && !innen.inKlammer) return LIEGT_DARIN;
    if (!a.mass || a.pause || istRahmen(t) || istRahmen(innen) || b.mass.art !== a.mass.art) continue;
    if (!wechsel && !hinein && !daran) continue;
    const ganz = a.mass.w[0];
    // «Einlaufen: 18 Min locker, Pyramide: 2 Min, 4 Min, 6 Min, …»: der ruhige Teil davor steht für sich, auch wenn die Stufen
    // zufällig gleich viel ergeben. «60 Min locker, Struktur: …» meint bei sechzig geplanten Minuten das Ganze.
    if (!a.n && !wechsel && istLeicht(t) && /^[^:(]*,[^:(]*[:(]/.test(zw) && !/(?<![a-z])(?:davon|darin|dabei|aufgeteilt|verteilt)(?![a-z])/.test(zw) && !(dauer != null && nahe(ganz, dauer))) continue;
    // «5 Min gehen, 20 Min abwechselnd 1 Min laufen und 1 Min gehen»: die zwanzig Minuten stecken nicht in den fünf davor.
    if (!a.n && b.mass.w[0] > a.mass.w[1]) continue;

    if (b.n) {
      // «90 Min locker mit 5×3 Min …»: sie liegen darin, sie fuellen es nicht.
      if (!a.n && !wechsel && (istLeicht(t) || !rx("[:(=]|(?<![a-z])(?:als|aufgeteilt|davon|darin|bestehend|besteht|aus|von|immer)(?![a-z])").test(zw))) {
        if (nichtDazu) return LIEGT_DARIN;
        continue;
      }
      const g = gruppeAb(teile, j, JEDER_TRENNER);
      const n2 = b.n;
      // «Hauptteil 35 Min: 4×5 Min zügig, dazwischen je 5 Min locker»: auch die Pausen zählen mit.
      const pause = teile.slice(g[g.length - 1] + 1).find((x) => !!x.angabe);
      const dazwischen = !a.n && pause && pause.satz === innen.satz && eineMenge(pause) && pause.angabe.mass.art === a.mass.art && (istLeicht(pause) || ZWISCHEN.test(gleichLang(original.slice(b.bis, pause.bis)))) ? pause.angabe.mass.w[0] : 0;
      const fuellt = (l: number) => {
        const teil = g.slice(0, l);
        const s = summeVon(teile, teil) * n2[0];
        const letzte = teile[teil[teil.length - 1]];
        // «30 Min Schwellenarbeit: 3×8 Min mit 3 Min Trab»: nach der letzten Wiederholung kommt keine Pause mehr.
        const mitPausen = dazwischen > 0 && l === g.length && [n2[0] - 1, n2[0]].some((oft) => nahe(s + oft * dazwischen, ganz));
        return nahe(s, ganz) || mitPausen || (!a.n && l > 1 && istLeicht(letzte) && nahe(s - letzte.angabe!.mass!.w[0], ganz));
      };
      // «6×8 Min hart, je Block vier Spitzen à 30 s, 90 s locker»: die 90 Sekunden machen die acht Minuten zufällig voll. Sie
      // kommen nach dem Block, solange der Text keine zweite Pause nennt.
      const pauseDesBlocks = (l: number) => !!a.n && l === 2 && istLeicht(teile[g[1]]) && SPITZENWORT.test(innen.text) && istSpitze(b, a.mass!) && /^(?:(?!mit )[^,.;/+(])*[,.;]/.test(zwischen(b, teile[g[1]].angabe!)) && !pauseFolgt(teile, g[1] + 1);
      const laenge = g.map((_, x) => x + 1).filter((l) => (l > 1 || !!b.pause || !a.n) && fuellt(l) && !pauseDesBlocks(l)).at(0);
      if (a.n && (!laenge || !eineZahl(n2) || a.serien)) {
        // «mit je 3 Surges à 20 s» fuellt den Block nicht, das baut bauplanAusdauer.ts. Alles andere ist zu unklar.
        const drin = JE_BLOCK.test(zw) || /[(:]/.test(zw) || wechsel;
        if (drin && istSpitze(b, a.mass)) teile[j] = { ...innen, angabe: { ...b, spitze: true } };
        else if (drin) return "Block im Block, die Minuten passen nicht zusammen";
        continue;
      }
      if (!laenge && nichtDazu) return LIEGT_DARIN;
      if (!laenge) continue;
      if (a.n) gruppiere(g.slice(0, laenge), { serien: a.n }, false);
      teile[i] = kopfTeil;
    } else {
      const inKlammer = /\(\s*$/.test(zw) || innen.inKlammer;
      const teilt = !!a.n && (!istLeicht(innen) || !!welches) && TEILT.test(zw);
      if (!wechsel && !paar && !inKlammer && !/:/.test(zw) && !teilt && !daran) {
        if (nichtDazu) return LIEGT_DARIN;
        continue;
      }
      const g = a.n && !wechsel ? gruppeAb(teile, j, TRENNER_ODER_DANN, true) : gruppeAb(teile, j, JEDER_TRENNER);
      /** Wie oft die Teile zusammen in die Zeit davor passen. Weniger Teile als dastehen, nur wenn der naechste eine Pause ist. */
      const mal = (l: number) => ganz / summeVon(teile, g.slice(0, l));
      const kandidaten = g.map((_, x) => x + 1).filter((l) => l > 1 && (l === g.length || ruhig(teile, g[l], istRuhe))).reverse();
      const gehtAuf = (l: number) => nahe(mal(l), Math.round(mal(l))) && Math.round(mal(l)) >= 1;
      // «3×8 Min Over-Under: je 3 Min zügig, 1 Min hart im Wechsel, 4 Min locker dazwischen»: zusammen sind es zufällig acht,
      // und doch liegen die vier Minuten zwischen den Blöcken.
      const trennt = (l: number) => wechsel && ruhig(teile, g[l - 1], istRuhe) && !!teile[g[l - 1] + 1] && !teile[g[l - 1] + 1].angabe && ZWISCHEN.test(teile[g[l - 1] + 1].text);
      const laenge = kandidaten.find((l) => gehtAuf(l) && !trennt(l)) ?? kandidaten.find(gehtAuf);
      if (a.n) {
        if (!laenge || !eineZahl(a.mass.w)) {
          if (wechsel && kandidaten.length) return "Wechsel geht in der Zeit nicht auf";
          if (teilt && g.length > 1 && !istLeicht(teile[g[1]])) return "Block im Block, die Minuten passen nicht zusammen";
          continue;
        }
        const k = Math.round(mal(laenge));
        const nach = teile.slice(g[laenge - 1] + 1).some((x) => x.satz <= innen.satz + 1 && (ZWISCHEN.test(x.text) || (eineMenge(x) && rx("pause").test(x.text))));
        if (k === 1) gruppiere(g.slice(0, laenge), { n: a.n, serien: a.serien }, nach);
        else if (a.serien) return "Block im Block im Block";
        else gruppiere(g.slice(0, laenge), { n: [k, k], serien: a.n }, false);
        teile[i] = kopfTeil;
      } else if (wechsel || (paar && !(laenge && nahe(mal(laenge), 1)))) {
        const l = laenge ?? kandidaten[0];
        if (!l && nichtDazu) return LIEGT_DARIN;
        if (!l) continue;
        const [von, bis] = [a.mass.w[0] / summeVon(teile, g.slice(0, l)), a.mass.w[1] / summeVon(teile, g.slice(0, l))];
        // «25 Min abwechselnd 1 Min schnell und 1 Min locker»: dreizehnmal schnell, die letzte Minute laeuft ins Auslaufen.
        const n: Spanne = nahe(von, Math.round(von)) ? [Math.round(von), Math.max(Math.round(von), Math.floor(bis + 0.01))] : [Math.ceil(von - 0.01), Math.max(Math.ceil(von - 0.01), Math.floor(bis + 0.01))];
        if (n[0] < 2 || n[0] * summeVon(teile, g.slice(0, l)) - ganz > Math.max(1, ganz * 0.06)) return "Wechsel geht in der Zeit nicht auf";
        gruppiere(g.slice(0, l), { n }, false);
        teile[i] = kopfTeil;
      } else if (laenge && nahe(mal(laenge), 1)) {
        // «30 Min zügig (15 Min flach, 15 Min bergauf)»: die 30 sind die Ueberschrift.
        teile[i] = kopfTeil;
        for (const k of g.slice(0, laenge)) teile[k] = { ...teile[k], angabe: { ...teile[k].angabe!, voll: true } };
      } else if (nichtDazu) return LIEGT_DARIN;
    }
    if (pausen.length) {
      // Die Pause stand vor dem, was sie trennt: jetzt dahinter.
      const p = pausen.map((k) => teile[k]);
      const letzte = teile.findLast((x) => x.angabe?.glied || x.angabe?.voll)!;
      for (const x of p) teile.splice(teile.indexOf(x), 1);
      teile.splice(teile.indexOf(letzte) + 1, 0, ...p.map((x) => ({ ...x, satz: letzte.satz })));
    }
  }
  return teile;
}

/** «Zwischen den Intervallen je 2 Min Trab: 5×4 Min hart»: die Pause steht vor dem Block, den sie trennt. */
function pauseVoraus(alle: Satzteil[]): Satzteil[] {
  const teile = [...alle];
  const i = teile.findIndex((t, k) => eineMenge(t) && !teile.slice(0, k).some((x) => x.angabe?.n) && ZWISCHEN.test(`${teile[k - 1]?.satz === t.satz && !teile[k - 1].angabe ? teile[k - 1].text : ""} ${t.text}`));
  const block = teile[i + 1];
  if (i < 0 || !block?.angabe?.n || !block.angabe.mass || block.angabe.pause || block.satz !== teile[i].satz) return teile;
  const ab = ZWISCHEN.test(teile[i].text) ? i : i - 1;
  const pause = teile.splice(ab, i - ab + 1);
  // Hinter den Block und die Zielwerte, die in Klammern zu ihm gehoeren.
  let k = ab + 1;
  while (teile[k] && teile[k].satz === block.satz && (teile[k].inKlammer || teile[k].angabe?.glied)) k++;
  teile.splice(k, 0, ...pause.map((x) => ({ ...x, trenner: x.trenner || "," })));
  return teile;
}

// ── 3. Reihen ───────────────────────────────────────────────────────────────

/** Vor und hinter der Zahl steht nichts, was sie beschreibt: «2,», «und 3 Min,», «dann 1 Min,». */
const NACKT = rx("^[\\s,;:(+/-]*(?:(?:dann|danach|und|zuerst|erst|je|a|von)\\s+)*[\\d.,:]+\\s*(?:min(?:uten)?|s|sek(?:unden)?|m|meter|km|')?[\\s,;:)+/-]*(?:und)?\\s*$");
/** «10 Min … und 8 Min …»: Belastungen, die eine gemeinsame Pause trennt. */
const kannGlied = (t: Satzteil | undefined): boolean => eineMenge(t) && !t.angabe.wort && !istRahmen(t) && !istLeicht(t) && !ZWISCHEN.test(t.text);
/** «Einrollen: 15 Min, 1-2-3-2-1 Min hart»: die 15 Minuten haben ihre Ueberschrift, sie sind keine Stufe. */
const hatRahmenKopf = (teile: Satzteil[], k: number): boolean => {
  const davor = teile[k - 1];
  return !!davor && davor.satz === teile[k].satz && !davor.angabe && /:\s*$/.test(davor.text) && istRahmen(davor);
};
/** «3×(400 m, 300 m, 200 m)»: die 300 und die 200 gehoeren in die Klammer, sie sind keine eigene Reihe dahinter. */
const inGruppe = (teile: Satzteil[], k: number): boolean => teile.slice(0, k).some((x) => teile[k].angabe!.ab < (x.angabe?.gruppeBis ?? -1));

function reihen(alle: Satzteil[]): Satzteil[] {
  const teile = [...alle];
  for (let i = 0; i < teile.length; i++) {
    if (!kannGlied(teile[i]) || inGruppe(teile, i) || hatRahmenKopf(teile, i)) continue;
    const glieder: { von: number; bis: number; ziele: ZielAngabe[] }[] = [];
    let ende = i;
    for (let k = i; k < teile.length; ) {
      const t = teile[k];
      if (!kannGlied(t) || t.satz !== teile[i].satz || t.angabe!.mass!.art !== teile[i].angabe!.mass!.art || t.inKlammer !== teile[i].inKlammer || (k > i && !/^(?:|,|und|\+|-|dann|sowie)$/.test(t.trenner))) break;
      const { ziele, bis } = zieleVon(teile, k);
      glieder.push({ von: k, bis, ziele });
      ende = bis;
      k = bis + 1;
    }
    if (glieder.length < 2) continue;
    // Die Pause steht dahinter («dazwischen je 1 Min Trab», «mit je 1 Min Pause») oder davor («zwischen den Stufen je 1 Min locker: …»).
    const danach = teile.slice(ende + 1, ende + 4).filter((x, y, l) => x.satz - teile[i].satz <= 1 && !l.slice(0, y).some((z) => istRahmen(z) || z.angabe?.n));
    const pauseDahinter = danach.some((x) => ZWISCHEN.test(x.text) || (eineMenge(x) && !istRahmen(x) && rx("(?<![a-z])(?:je|jeweils)(?![a-z])").test(x.text) && istLeicht(x)));
    const pauseDavor = i > 0 && eineMenge(teile[i - 1]) && teile[i - 1].satz === teile[i].satz && ZWISCHEN.test(`${teile[i - 2]?.satz === teile[i].satz ? teile[i - 2].text : ""} ${teile[i - 1].text}`);
    // «Danach die Leiter über 400-800-1200 m»: vor der ersten Zahl steht, was es ist, nicht wie sie zu laufen ist.
    const abZahl = (g: { von: number }) => (g.von === i ? teile[i].text.slice(teile[i].angabe!.ab - teile[i].ab) : teile[g.von].text);
    const nackt = glieder.slice(0, -1).every((g) => g.bis === g.von && NACKT.test(abZahl(g)) && !teile[g.von].ziele.length);
    if (!(glieder.length >= 3 && nackt) && !pauseDahinter && !pauseDavor) continue;

    const letztes = glieder[glieder.length - 1];
    const reihe: Glied[] = glieder.map((g) => {
      const gemeinsam = nackt ? letztes : g;
      return { mass: teile[g.von].angabe!.mass!, ziele: g.ziele.length ? g.ziele : gemeinsam.ziele, teile: teile.slice(gemeinsam.von, gemeinsam.bis + 1) };
    });
    const summe = (k: 0 | 1) => reihe.reduce((a, g) => a + g.mass.w[k], 0);
    const [erster, letzter] = [teile[i], teile[ende]];
    const zusammen: Satzteil = {
      ...erster,
      bis: letzter.bis,
      text: teile.slice(i, ende + 1).map((x) => x.text).join(""),
      ziele: [],
      kadenz: teile.slice(i, ende + 1).find((x) => x.kadenz)?.kadenz ?? null,
      angabe: { ...erster.angabe!, bis: teile[letztes.von].angabe!.bis, n: [1, 1], mass: { art: erster.angabe!.mass!.art, w: [summe(0), summe(1)] }, reihe },
    };
    teile.splice(i, ende - i + 1, zusammen);
    if (pauseDavor && !pauseDahinter) {
      const mitWort = ZWISCHEN.test(teile[i - 1].text) ? 1 : 2;
      const p = teile.splice(i - mitWort, mitWort);
      teile.splice(teile.indexOf(zusammen) + 1, 0, ...p.map((x) => ({ ...x, trenner: x.trenner || "," })));
      i -= mitWort;
    }
  }
  return teile;
}

// ── 4. Eigene Ziele je Wiederholung ─────────────────────────────────────────

const WORTZAHL: Record<string, number> = { eins: 1, zwei: 2, beiden: 2, drei: 3, vier: 4, funf: 5, fuenf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, zwolf: 12, zwoelf: 12 };
const ORDNUNG = ["erste", "zweite", "dritte", "vierte", "funfte", "sechste", "siebte", "achte", "neunte", "zehnte"];
const ANZAHL = String.raw`(\d{1,2}|${Object.keys(WORTZAHL).join("|")})`;
const ERSTE_N = new RegExp(String.raw`(?<![a-z])ersten\s+${ANZAHL}(?![a-z\d])`);
const LETZTE_N = new RegExp(String.raw`(?<![a-z])letzten\s+${ANZAHL}(?![a-z\d])`);
const EINE = new RegExp(String.raw`(?<![a-z])(?:der|die|das|den|dem|im|beim|bei der|in der)\s+(${ORDNUNG.join("|")}|letzte)[nrsm]?(?![a-z])(?!\s+(?:halfte|haelfte|woche|einheit|min|km|teil|drittel|serie))`);
/** «Block 2 …», «Stufe 3 …», «1–3: …», aber nicht «4:10/km», «85 U/min» oder «20 s». */
const NUMMER = /^[\s,;:(]*(?:(?:und|dann|danach)\s+)?(?:(?:block|stufe|teil|stuck|intervall|wiederholung|wdh\.?|nr\.?|nummer|runde|satz|durchgang|abschnitt|belastung)(?:e?n)?\s+(\d{1,2})(?:\s*(?:-|bis|und|\+|\/)\s*(\d{1,2}))?(?![\d.,]*\d|:\d)|(\d{1,2})(?:\s*(?:-|bis|und|\+)\s*(\d{1,2}))?\s*:(?!\d))/;
const REST = rx("(?<![a-z])(?:restliche|übrige|andere)[nrs]?(?![a-z])");
/** «Die letzte darf schneller sein»: erlaubt, nicht verlangt. */
const ERLAUBT = rx("(?<![a-z])(?:darf|darfst|kann|kannst|wenn|falls|gern|gerne|optional|wer)(?![a-z])");

/** Welche Wiederholungen ein Teil meint: «die ersten drei», «Block 2», «1–3:». */
function welche(t: Satzteil, original: string, n: number): [number, number] | "rest" | null {
  const text = gleichLang(original.slice(t.ab, t.bis));
  const zahl = (s: string) => WORTZAHL[s] ?? Number(s);
  const erste = ERSTE_N.exec(text);
  if (erste) return [1, zahl(erste[1])];
  const letzte = LETZTE_N.exec(text);
  if (letzte) return [n - zahl(letzte[1]) + 1, n];
  const eine = EINE.exec(text);
  if (eine) return eine[1] === "letzte" ? [n, n] : [ORDNUNG.indexOf(eine[1]) + 1, ORDNUNG.indexOf(eine[1]) + 1];
  if (REST.test(text)) return "rest";
  const nr = NUMMER.exec(text);
  return nr ? [Number(nr[1] ?? nr[3]), Number(nr[2] ?? nr[4] ?? nr[1] ?? nr[3])] : null;
}

const NICHT_ZUZUORDNEN = "eigene Ziele je Wiederholung nicht zuzuordnen";

/** «4×6 Min mit 4:30, 4:25, 4:20 und 4:15/km»: je ein Wert fuer eine Wiederholung. Geht es nicht auf, baut der Code nichts. */
function folgenZuteilen(alle: Satzteil[]): Satzteil[] | string {
  const teile = [...alle];
  const geleert = new Set<number>();
  const anzahl = (a: Angabe): number => a.reihe?.length ?? (a.n && eineZahl(a.n) ? a.n[0] : 0);
  for (const folge of alle.flatMap((t) => (t.folge ? [t.folge] : []))) {
    // Zu welchem Teil? Rueckwaerts bis zu dem mit so vielen Wiederholungen. Nur eine Erholung darf dazwischenstehen.
    const k = teile.findIndex((t) => t.folge === folge);
    let i = k;
    for (; i >= 0 && teile[k].satz - teile[i].satz <= 1; i--) {
      const a = teile[i].angabe;
      if (!a?.mass || a.glied || teile[i].rolle) continue;
      if (anzahl(a) === folge.length || i === k || istRahmen(teile[i]) || !(eineMenge(teile[i]) && istLeicht(teile[i]))) break;
    }
    const a = teile[i]?.angabe;
    if (!a?.mass || teile[k].satz - teile[i].satz > 1) return NICHT_ZUZUORDNEN;
    for (const [x, t] of teile.entries()) {
      if (!t.ziele.some((z) => folge.includes(z))) continue;
      teile[x] = { ...t, ziele: t.ziele.filter((z) => !folge.includes(z)), folge: t.folge === folge ? undefined : t.folge };
      if (x !== i) geleert.add(t.ab);
    }
    const setze = (neu: Partial<Angabe>) => void (teile[i] = { ...teile[i], angabe: { ...a, ...neu } });
    if (a.reihe && anzahl(a) === folge.length) setze({ reihe: a.reihe.map((g, x) => ({ ...g, ziele: [folge[x], ...g.ziele.filter((z) => !folge.includes(z))] })) });
    else if (a.n && anzahl(a) === folge.length && !a.serien) setze({ eigen: folge.map((z, x) => ({ von: x + 1, bis: x + 1, ziele: [...(a.eigen?.[x]?.ziele ?? []), z], teile: [teile[i]] })) });
    // «30 Min bei 5:00, 4:50 und 4:40/km»: ein Teil, der Bereich ueber alle.
    else if (!a.n && !a.reihe) teile[i] = { ...teile[i], ziele: [{ ...folge[0], von: Math.min(...folge.map((z) => z.von!)), bis: Math.max(...folge.map((z) => z.bis!)) }, ...teile[i].ziele] };
    else return NICHT_ZUZUORDNEN;
  }
  // «4:25,» sagt danach nichts mehr.
  return teile.filter((t) => !geleert.has(t.ab) || !!t.angabe || t.ziele.length > 0 || !!t.kadenz || /[a-z]{4}/.test(t.text));
}

const UNGERADE = rx("(?<![a-z])ungeraden?(?![a-z])");
const GERADE = rx("(?<![a-z])geraden?(?![a-z]|\\s+(?:haltung|korper|ruecken|rucken|so|noch|eben|erst|strecke|stuck))");
/** Die Satzteile zu den ungeraden und den geraden Wiederholungen des Blocks `i`, oder nichts, wenn er sie nicht trennt. */
function ungeradeGerade(teile: Satzteil[], i: number): [Satzteil[], Satzteil[]] | "unklar" | null {
  const a = teile[i].angabe!;
  const paar: [Satzteil[], Satzteil[]] = [[], []];
  let dran: 0 | 1 | null = null;
  for (const t of teile.slice(i + 1)) {
    if (t.rolle || t.satz - teile[i].satz > 1 || istRahmen(t)) break;
    // Die Pause darf dazwischenstehen, der naechste Teil der Einheit nicht.
    if (t.angabe || ZWISCHEN.test(t.text)) {
      if (t.angabe && !ZWISCHEN.test(t.text) && !(eineMenge(t) && istLeicht(t))) break;
      dran = null;
      continue;
    }
    const neu: 0 | 1 | null = UNGERADE.test(t.text) ? 0 : GERADE.test(t.text) ? 1 : t.inKlammer || t.trenner === "(" ? dran : null;
    if (neu === null) {
      if (dran !== null) break;
      continue;
    }
    dran = neu;
    paar[neu].push(t);
  }
  // «… und gerade durchziehen»: ohne «ungerade» daneben zaehlt das Wort nichts.
  if (!paar[0].length) return null;
  return paar[0].length && paar[1].length && eineZahl(a.n!) && a.n![0] % 2 === 0 && !a.serien ? paar : "unklar";
}

function eigeneZiele(alle: Satzteil[], original: string): Satzteil[] | string {
  const teile = [...alle];
  for (let i = 0; i < teile.length; i++) {
    const a = teile[i].angabe;
    if (!a?.n || !a.mass || a.reihe || a.eigen || teile[i].rolle || a.n[1] < 2) continue;
    // «12×50 m: ungerade Wiederholungen schnell, gerade ganz locker»: abwechselnd zwei verschiedene.
    const paar = ungeradeGerade(teile, i);
    if (paar === "unklar") return NICHT_ZUZUORDNEN;
    if (paar) {
      teile[i] = { ...teile[i], angabe: { ...a, eigen: Array.from({ length: a.n[0] }, (_, k) => ({ von: k + 1, bis: k + 1, ziele: paar[k % 2].flatMap((t) => t.ziele), teile: paar[k % 2] })) } };
      for (const t of paar.flat()) teile.splice(teile.indexOf(t), 1);
      continue;
    }
    const eigen: NonNullable<Angabe["eigen"]> = [];
    const weg: Satzteil[] = [];
    let offen: (typeof eigen)[number] | null = null;
    for (let k = i + 1; k < teile.length; k++) {
      const t = teile[k];
      if (t.angabe || t.rolle) {
        // Die Pause darf dazwischenstehen, der naechste Teil der Einheit nicht.
        if (!t.rolle && (t.angabe!.glied || (eineMenge(t) && istLeicht(t) && !istRahmen(t)))) {
          offen = null;
          continue;
        }
        break;
      }
      // «Block 1: …. Block 2: …. Block 3: …»: jeder in seinem Satz.
      if (t.satz - (offen?.teile[0].satz ?? teile[i].satz) > 1 || istRahmen(t)) break;
      const w = welche(t, original, a.n[1]);
      if (w) {
        const [von, bis] = w === "rest" ? [0, 0] : w;
        offen = { von, bis, ziele: [...t.ziele], teile: [t] };
        if (!ERLAUBT.test(t.text)) eigen.push(offen);
        weg.push(t);
      } else if (offen && t.satz === offen.teile[0].satz && !ZWISCHEN.test(t.text)) {
        offen.ziele.push(...t.ziele);
        offen.teile.push(t);
        weg.push(t);
      } else if (t.satz !== teile[i].satz && t.satz !== offen?.teile[0].satz) break;
    }
    // «Die ersten beiden ruhig angehen» ohne Zielwert bleibt ein Hinweis.
    const mitZiel = eigen.filter((x) => x.ziele.length > 0);
    // «3×10 Min ohne Pause. Block 1: locker. Block 2: zügig. Block 3: an der Schwelle»: jeder ist etwas anderes.
    if (mitZiel.length < eigen.length && eineZahl(a.n) && eigen.length === a.n[0] && !a.serien && !a.pause && eigen.every((x, k) => x.von === k + 1 && x.bis === k + 1)) {
      const mass = a.mass;
      teile[i] = { ...teile[i], angabe: { ...a, n: [1, 1], mass: { ...mass, w: [mass.w[0] * eigen.length, mass.w[1] * eigen.length] }, reihe: eigen.map((x) => ({ mass, ziele: x.ziele, teile: x.teile })) } };
      for (const t of weg) teile.splice(teile.indexOf(t), 1);
      continue;
    }
    if (!mitZiel.length) {
      const nurErlaubt = weg.filter((t) => t.ziele.length > 0 || ERLAUBT.test(t.text));
      if (nurErlaubt.length && !eigen.length) for (const t of weg) teile.splice(teile.indexOf(t), 1);
      continue;
    }
    const n = a.n[1];
    const belegt = new Set<number>();
    for (const x of mitZiel.filter((y) => y.von > 0)) for (let k = x.von; k <= x.bis; k++) {
      if (k < 1 || k > n || belegt.has(k)) return NICHT_ZUZUORDNEN;
      belegt.add(k);
    }
    for (const x of mitZiel.filter((y) => y.von === 0)) {
      const frei = Array.from({ length: n }, (_, k) => k + 1).filter((k) => !belegt.has(k));
      if (!frei.length || frei[frei.length - 1] - frei[0] !== frei.length - 1) return NICHT_ZUZUORDNEN;
      [x.von, x.bis] = [frei[0], frei[frei.length - 1]];
      frei.forEach((k) => belegt.add(k));
    }
    if (!eineZahl(a.n) || a.serien || a.pause) return NICHT_ZUZUORDNEN;
    teile[i] = { ...teile[i], angabe: { ...a, eigen: mitZiel } };
    for (const t of weg) teile.splice(teile.indexOf(t), 1);
  }
  return teile;
}

// ── 5. Ohne Pause ───────────────────────────────────────────────────────────

/** «ohne Pause», «keine Pause», «es wird nicht ausgerollt». «Ohne lange Pause» und «keine Pause im Stehen» sagen etwas anderes. */
const OHNE_PAUSE = rx(
  "(?<![a-z])(?:ohne|keine[nr]?)\\s+(?:(?:eine|jede|weitere|extra|eigene|zusätzliche|richtige)\\s+)?(?:(?:trab|geh|steh|roll|serien|satz|block)?-?pausen?|unterbruch|unterbrechung(?:en)?|erholung(?:en|sphasen?)?|stopps?|anzuhalten|(?:zu )?stoppen)(?![a-z])(?!\\s+(?:im|am|zum)\\s)" +
    "|(?<![a-z])(?:pausenlos|nahtlos)(?![a-z])|(?<![a-z])nicht\\s+(?:ausgerollt|ausgetrabt|pausiert|gestoppt|ausrollen|pausieren|stoppen|anhalten)(?![a-z])",
);
const DER_SERIEN = rx("^[^.;,]{0,20}?zwischen (?:den|allen) (?:serien|sätzen|blöcken|sets|runden)|^\\s*zwischen (?:den|allen) (?:serien|sätzen|blöcken)");
const SERIEN_PAUSE = rx("(?:ohne|keine)\\s+(?:serien|satz|block)-?pause");

/** «5 Stufen à 6 Min ohne Pause dazwischen: …»: das «dazwischen» gehoert zum «ohne Pause» davor und trennt nichts. */
function ohneDazwischen(alle: Satzteil[]): Satzteil[] {
  const aus: Satzteil[] = [];
  for (const t of alle) {
    const vor = aus[aus.length - 1];
    const ende = new RegExp(`(?:${OHNE_PAUSE.source})\\s*$`);
    if (vor && vor.satz === t.satz && !t.angabe && ZWISCHEN.test(t.text) && ende.test(vor.text)) aus[aus.length - 1] = { ...vor, bis: t.bis, text: vor.text + t.text, ziele: [...vor.ziele, ...t.ziele], kadenz: vor.kadenz ?? t.kadenz, folge: vor.folge ?? t.folge };
    else aus.push(t);
  }
  return aus;
}

/** Sagt der Text, dass nichts dazwischenliegt, kommt auch keine freie Pause dazu. */
function ohnePausen(alle: Satzteil[], gelesen: Satzteil[], original: string): Satzteil[] {
  const teile = [...alle];
  /** «Die 2 Min sind die Erholung, es wird nicht ausgerollt»: eine Zahl von eben, kein neuer Teil. */
  const nochmals = (t: Satzteil) => !t.angabe!.n && NOCHMALS.test(gleichLang(original.slice(Math.max(0, t.angabe!.ab - 40), t.angabe!.ab)));
  for (const satz of new Set(gelesen.map((t) => t.satz))) {
    const imSatz = gelesen.filter((t) => t.satz === satz);
    const text = imSatz.map((t) => t.text).join("");
    const m = OHNE_PAUSE.exec(text);
    if (!m) continue;
    const stelle = imSatz[0].ab + m.index;
    const [mitZahl, block] = [(t: Satzteil) => !!t.angabe?.mass && !t.angabe.glied && !t.rolle, (t: Satzteil) => mitZahl(t) && ((t.angabe!.n?.[1] ?? 1) > 1 || (t.angabe!.serien?.[1] ?? 1) > 1 || !!t.angabe!.reihe)];
    const hier = teile.filter((t) => t.satz === satz && mitZahl(t) && !nochmals(t));
    // Die Zahl davor im selben Satz, sonst die danach («Hauptteil ohne Pause: 5×(…)»), sonst der Block im Satz davor.
    const davor = hier.filter((t) => t.ab < stelle).filter((t, _, l) => !l.some((x) => t !== x && t.angabe!.ab < (x.angabe!.gruppeBis ?? -1) && t.ab > x.ab)).at(-1);
    const derSerien = DER_SERIEN.test(text.slice(m.index)) || SERIEN_PAUSE.test(m[0]);
    // «2 Serien à 6×1 Min mit Druck / 1 Min Trab, ohne Pause zwischen den Serien»: die Serien stehen vor dem Trab.
    const serie = derSerien && davor && !davor.angabe!.serien ? hier.findLast((t) => t.ab < stelle && !!t.angabe!.serien) : undefined;
    const wahl = hier.length ? (serie ?? davor ?? hier.find(block)) : teile.filter((t) => t.satz < satz && satz - t.satz <= 2 && block(t)).at(-1);
    if (!wahl || !block(wahl)) continue;
    const i = teile.indexOf(wahl);
    const serien = !!wahl.angabe!.serien && derSerien;
    teile[i] = { ...wahl, angabe: { ...wahl.angabe!, ...(serien ? { ohneSerienpause: true as const } : { ohnePause: true as const }) } };
  }
  return teile;
}

// ── 6. Nach jeder Wiederholung ──────────────────────────────────────────────

const GEHT_WEITER = rx("(?<![a-z])(?:weiter[a-z]*|rest|bis)(?![a-z])");
/** Laenger ist eine Erholung nach jeder Wiederholung selten: dann steht sie eher einmal da. */
const LAENGSTE_ERHOLUNG = 5;
/** Kuerzer laeuft niemand aus: dann ist die lockere Zeit hinter einem Block seine Pause, auch ganz am Schluss. */
const KUERZESTER_AUSKLANG = 5;
const SAGT_PAUSE = rx("(?<![a-z])(?:[a-z]*pause|(?:er|aus)holung|[a-z]*trab|geh(?:en|t)?(?![a-z])|dazwischen|zwischen|jeweils|je(?![a-z])|jede)");
/** «10 Min einlaufen, 3×5 Min zügig, 5 Min locker.»: das Letzte im Text, und von einem Ausklang steht sonst nichts. */
function klingtVielleichtAus(alle: Satzteil[], k: number, block: Mass): boolean {
  const [t, m] = [alle[k], alle[k].angabe!.mass!];
  const lang = m.art === "zeit" ? m.w[0] >= KUERZESTER_AUSKLANG && m.w[1] <= Math.max(LAENGSTE_ERHOLUNG, block.art === "zeit" ? block.w[1] : 0) : m.w[0] >= 800 || (block.art === "strecke" && m.w[0] >= Math.max(100, block.w[1] * 1.5));
  return lang && /^[,-]$/.test(t.trenner) && !SAGT_PAUSE.test(klar(t)) && !alle.some((x, i) => (i > k && (!!x.angabe || SAGT_PAUSE.test(klar(x)))) || AUS.test(klar(x)));
}

const NUR_ZEIT = rx("^[\\s,;(-]*(?:(?:ca\\.?|circa|rund|etwa|ungefähr|~)\\s*)*[\\d.,:\\s-]+(?:min(?:uten?)?|s|sek(?:unden)?)[\\s.).,;:]*$");
const ARBEITSZEIT = rx("(?<![a-z])(?:arbeit(?:szeit)?|belastungszeit|netto|insgesamt|gesamt|total|zusammen)(?![a-z])");
/** Vor der Zahl steht nichts, was sie auf eine andere bezieht: «über 20 s hochziehen» meint die 20 s von eben. */
const DIREKT = rx("^[\\s,;/+]*(?:(?:und|mit|je|jeweils|ca\\.?|rund|etwa|nochmals|weitere|~)\\s*)*$");

/**
 * «5×3 Min hart, danach 2 Min locker», «3×5 Min bei 5:20/km und 5 Min bei 4:50/km»: nach jeder oder einmal am Schluss?
 * Das entscheidet die geplante Dauer (bauplanAusdauer.ts).
 */
function nachJeder(alle: Satzteil[]): Satzteil[] {
  return alle.map((t, k) => {
    if (!eineMenge(t) || istRahmen(t) || t.inKlammer) return t;
    const block = alle.slice(0, k).findLast((x) => !!x.angabe && !x.angabe.glied);
    const a = block?.angabe;
    if (!a?.n || !a.mass || a.n[1] < 2 || a.pause || a.serien || a.ohnePause || a.voll || block!.satz !== t.satz || t.angabe.ab < (a.gruppeBis ?? -1)) return t;
    if (istLeicht(t)) {
      const danach = t.angabe.mass.art === "zeit" && t.angabe.mass.w[1] <= LAENGSTE_ERHOLUNG && DANACH.test(t.text);
      if ((!danach && !klingtVielleichtAus(alle, k, a.mass)) || GEHT_WEITER.test(t.text)) return t;
      return { ...t, angabe: { ...t.angabe, jeRunde: "pause" as const } };
    }
    // Bis zum 29.12.2026 galt die zweite Zahl als Nennung der ersten, und der harte Teil stand als Pause auf der Uhr.
    const folgt = alle[k + 1] && !alle[k + 1].angabe && alle[k + 1].satz === t.satz ? alle[k + 1] : null;
    // «8×45 s hart, dazwischen locker traben, etwa 2 Min»: die Zeit gehoert zur Pause, die gerade genannt ist.
    if (NUR_ZEIT.test(t.text) && alle.slice(alle.indexOf(block!) + 1, k).some((x) => !x.angabe && (SAGT_PAUSE.test(klar(x)) || istLeicht(x)))) return t;
    // «4×5 Min mit Surges, rund 20 Min Arbeit im Zielband»: die Summe der Belastungen.
    if (ARBEITSZEIT.test(t.text) || nahe(t.angabe.mass.w[0], a.n[0] * a.mass.w[0])) return t;
    const sofort = GLEICH_DANACH.test(t.text);
    const daneben = sofort || (/^(?:und|\/|\+|,)$/.test(t.trenner) && DIREKT.test(t.text.slice(0, t.angabe.ab - t.ab)) && !ZWISCHEN.test(t.text + (folgt?.text ?? "")) && !NEUES.test(t.text) && !(folgt && istLeicht(folgt)));
    if (!daneben || t.angabe.mass.art !== a.mass.art || t.angabe.wort || leichter(zieleVon(alle, k).ziele, zieleVon(alle, alle.indexOf(block!)).ziele)) return t;
    return { ...t, angabe: { ...t.angabe, jeRunde: t.trenner === "," || sofort ? ("komma" as const) : ("wechsel" as const) } };
  });
}

/** «4×1 Min je Bein»: zweimal so viel, wie dasteht. In welcher Folge, sagt der Text nicht. */
const JE_SEITE = rx("(?<![a-z])(?:je|pro|jedes)\\s+(?:bein|seite|arm)(?![a-z])");

/**
 * «4×(3 Min im Sitzen, 1 Min im Stehen) bei 220 W»: was hinter der Klammer steht, gilt fuer alles darin. Bis zum
 * 30.12.2026 bekam es nur der letzte Teil. Ist einer davon locker, bleibt offen, wem es gehoert. Worte («3×(400 m, 300 m,
 * 200 m) zügig») gelten nur, wo in der Klammer keine eigenen stehen.
 */
function hinterKlammer(alle: Satzteil[]): Satzteil[] {
  const teile = [...alle];
  for (const [i, t] of alle.entries()) {
    if (t.trenner !== ")" || t.angabe) continue;
    const kopf = alle.findLastIndex((x, k) => k < i && !!x.angabe?.n);
    const drin = kopf < 0 || alle[kopf].satz !== t.satz ? [] : alle.flatMap((x, k) => (k >= kopf && k < i && x.angabe ? [k] : []));
    if (drin.length < 2 || !(t.ab >= (alle[kopf].angabe!.gruppeBis ?? Infinity) - 1) || !/\)\s*$/.test(alle[i - 1].text)) continue;
    if (drin.some((k) => istLeicht(alle[k]) || alle[k].angabe!.glied === "pause") || alle.slice(kopf, i).some((x) => (t.ziele.length > 0 && x.ziele.length > 0) || (!!t.kadenz && !!x.kadenz))) continue;
    for (const k of drin) {
      const nackt = k !== drin[drin.length - 1] && OHNE_WORTE.test(alle[k].text.slice(alle[k].angabe!.bis - alle[k].ab));
      teile[k] = { ...teile[k], ziele: [...teile[k].ziele, ...t.ziele], kadenz: teile[k].kadenz ?? t.kadenz, ...(nackt ? { wie: t } : {}) };
    }
    teile[i] = { ...t, ziele: [], kadenz: null };
  }
  return teile.filter((t, i) => t === alle[i] || !!t.angabe || /[a-z]{4}/.test(t.text));
}

/** Was zusammengehoert, zusammengelegt. Ein Text heisst: hier ist etwas ineinander, das der Code nicht aufloesen kann. */
export function formen(roh: Satzteil[], original: string, dauer: number | null = null, istRuhe: IstRuhe = () => null): Satzteil[] | string {
  const alle = hinterKlammer(roh);
  if (alle.some((t) => t.angabe?.n && t.angabe.mass && JE_SEITE.test(t.text))) return "je Seite";
  const gelesen = ohneDazwischen(alle);
  const gruppen = ineinander(beideEnden(gelesen), original, dauer, istRuhe);
  if (typeof gruppen === "string") return gruppen;
  const zugeteilt = folgenZuteilen(pauseVoraus(reihen(gruppen)));
  if (typeof zugeteilt === "string") return zugeteilt;
  const eigene = eigeneZiele(zugeteilt, original);
  if (typeof eigene === "string") return eigene;
  return nachJeder(ohnePausen(eigene, gelesen, original));
}
