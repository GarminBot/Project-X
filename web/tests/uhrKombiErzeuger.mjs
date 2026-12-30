// Einheiten aus Bausteinen, samt dem Ablauf, der auf die Uhr gehoert (tests/uhrKombinationen.test.mjs).
//
// Jeder Baustein ist fuer sich harmlos: ein Einlaufen, eine Anzahl, eine Pause, ein Trennzeichen. Zusammen ergeben sie
// Millionen Saetze, und in einigen davon stand die Pause einmal am Schluss statt nach jeder Wiederholung. ALLE EINHEITEN
// SIND ERFUNDEN. Derselbe Same ergibt immer dieselben Texte.

import { STARTWERTE } from "../lib/startwerte.ts";
import { ausKurzform } from "./uhrBauplanHilfe.mjs";

const { ausdauer: { steigerungPause, antrittPause }, band } = STARTWERTE.uhrSchritte;
/** «Unter 178»: das Band reicht von 178 nach unten, geprueft wird seine Mitte. */
const PULS_BIS_178 = 178 * (1 - band.deckelPuls / 2);

/** Text und Ablauf eines Teils; bei `last` und `pausenwort` der Zielwert, der auf der Uhr stehen muss (Watt, bpm oder min/km). */
const SPORT = {
  running: {
    auf: [["15 Min einlaufen", 15], ["15 Min locker einlaufen", 15], ["Einlaufen 15 Min", 15], ["Einlaufen: 15 Min", 15], ["15 Min Einlaufen", 15], ["12 Minuten warmlaufen", 12], ["Warm-up: 15 Min locker", 15], ["15' einlaufen", 15], ["Einlaufen (15 Min)", 15], ["15 Min ganz ruhig einlaufen (Puls unter 140)", 15], ["Aufwärmen: 15 Min locker traben", 15], ["15 min lockeres Einlaufen", 15]],
    aus: [["10 Min auslaufen", 10], ["10 Min locker auslaufen", 10], ["Auslaufen 10 Min", 10], ["Auslaufen: 10 Min", 10], ["10 Min Auslaufen", 10], ["10' auslaufen", 10], ["Cool-down: 10 Min locker", 10], ["zum Schluss 10 Min auslaufen", 10], ["10 Min austraben", 10], ["am Ende 10 Min ganz locker auslaufen", 10], ["Auslaufen (10 Min)", 10]],
    last: [["zügig"], ["hart"], ["bei 4:10/km", 25 / 6], ["bei 4:05–4:15/km", 25 / 6], ["im 10-km-Tempo"], ["an der Schwelle"], ["schnell"], ["bergauf"], [""], ["(RPE 8)"], ["bei 170–176 bpm", 173], ["kontrolliert hart"]],
    pausenwort: [["Trab"], ["Trabpause"], ["locker"], ["Pause"], ["Gehpause"], ["locker traben"], ["traben"], ["Erholung"], ["gehen"]],
    lang: [["3 Min", 3], ["4 Min", 4], ["90 s", 1.5], ["2 Minuten", 2], ["6 Min", 6], ["8 Min", 8], ["400 m", "400m"], ["1000 m", "1000m"], ["1 km", "1000m"], ["2:30 Min", 2.5], ["45 Sek", 0.75], ["3'", 3]],
    kurz: [["30 s", 0.5], ["1 Min", 1], ["40 Sek", 2 / 3], ["200 m", "200m"], ["45 s", 0.75]],
    pausen: [["2 Min", 2], ["90 s", 1.5], ["1:30 Min", 1.5], ["75 Sek", 1.25], ["200 m", "200m"], ["3 Min", 3], ["60 s", 1], ["2 Minuten", 2], ["2'", 2]],
    serienpausen: [["3 Min", 3], ["4 Min", 4], ["5 Minuten", 5]],
    zweite: [["hart"], ["schnell"], ["bei 3:55/km", 3 + 55 / 60]],
    antritte: [["Steigerungen", steigerungPause], ["Steigerungsläufe", steigerungPause], ["lockere Steigerungen", steigerungPause]],
    hinweise: [["Puls bleibt dabei unter 178.", PULS_BIS_178], ["Schultern locker, kurzer Bodenkontakt."], ["Falls die Beine schwer sind, lass die letzte Wiederholung weg."], ["RPE 7–8 zur Kontrolle."], ["Auf flacher Strecke."], ["Trink vorher genug."]],
  },
  cycling: {
    auf: [["15 Min einrollen", 15], ["15 Min einfahren", 15], ["Einfahren 15 Min", 15], ["Einrollen: 15 Min", 15], ["20 Min locker einfahren", 20], ["Warm-up 15 Min", 15], ["15 Min Einrollen (120–150 W)", 15], ["15' einrollen", 15]],
    aus: [["10 Min ausrollen", 10], ["10 Min locker ausfahren", 10], ["Ausfahren 10 Min", 10], ["Ausrollen: 10 Min", 10], ["zum Schluss 10 Min ausrollen", 10], ["10 Min Ausfahren", 10], ["Cool-down 10 Min", 10]],
    last: [["zügig"], ["hart"], ["bei 250 W", 250], ["bei 240–260 W", 250], ["an der Schwelle"], ["im Sweet Spot"], ["über der Schwelle"], [""], ["(RPE 8)"], ["@ 250 W", 250], ["bei 95–100 % FTP", 234], ["mit 100 U/min"]],
    pausenwort: [["locker"], ["Pause"], ["locker rollen"], ["lockeres Rollen"], ["Erholung"], ["ganz locker"], ["locker treten"], ["bei 120 W", 120]],
    lang: [["3 Min", 3], ["4 Min", 4], ["8 Min", 8], ["30 s", 0.5], ["40 Sek", 2 / 3], ["12 Minuten", 12], ["2:30 Min", 2.5], ["5'", 5], ["10 Min", 10], ["20 Min", 20]],
    kurz: [["30 s", 0.5], ["1 Min", 1], ["40 Sek", 2 / 3], ["20 s", 1 / 3]],
    pausen: [["2 Min", 2], ["3 Min", 3], ["90 s", 1.5], ["1:30 Min", 1.5], ["4 Min", 4], ["5 Minuten", 5], ["2'", 2]],
    serienpausen: [["3 Min", 3], ["4 Min", 4], ["5 Minuten", 5]],
    zweite: [["hart"], ["schnell"], ["bei 290 W", 290]],
    antritte: [["Antritte", antrittPause], ["kurze Antritte", antrittPause], ["Steigerungen", steigerungPause]],
    hinweise: [["Oberkörper ruhig halten."], ["Falls die Beine schwer sind, lass die letzte Wiederholung weg."], ["Puls 160–168 zur Kontrolle."], ["Am besten auf der Rolle."], ["Im Sitzen fahren."]],
  },
  swimming: {
    auf: [["300 m einschwimmen", "300m"], ["Einschwimmen 300 m", "300m"], ["Einschwimmen: 300 m locker", "300m"], ["400 m locker einschwimmen", "400m"]],
    aus: [["200 m ausschwimmen", "200m"], ["Ausschwimmen 200 m", "200m"], ["200 m locker ausschwimmen", "200m"], ["Ausschwimmen: 200 m", "200m"]],
    last: [["Kraul zügig"], ["zügig"], ["Kraul"], ["an der Schwelle"], ["hart"], [""], ["im CSS-Tempo"], ["Kraul, zügig"]],
    pausenwort: [["Pause"], ["Pause am Rand"], ["Erholung"], [""]],
    lang: [["100 m", "100m"], ["50 m", "50m"], ["200 m", "200m"], ["400 m", "400m"]],
    kurz: [["50 m", "50m"], ["25 m", "25m"]],
    pausen: [["20 s", 1 / 3], ["30 Sek", 0.5], ["15 s", 0.25], ["1 Min", 1]],
    serienpausen: [["2 Min", 2]],
    zweite: [["hart"], ["schnell"]],
    antritte: null,
    hinweise: [["Ellbogen hoch, lang ausatmen."], ["Ruhig atmen."], ["Mit Pull Buoy, wenn du magst."]],
  },
};

const WORT = { 2: "zwei", 3: "drei", 4: "vier", 5: "fünf", 6: "sechs", 8: "acht" };
const ANZAHL = [(n, m) => `${n}×${m}`, (n, m) => `${n}x${m}`, (n, m) => `${n} x ${m}`, (n, m) => `${n}× ${m}`, (n, m) => `${n} mal ${m}`, (n, m) => `${n}-mal ${m}`, (n, m) => `${n} Wiederholungen à ${m}`, (n, m) => `${n} Intervalle à ${m}`, (n, m) => `${n} Intervalle von je ${m}`, (n, m) => `${WORT[n]}mal ${m}`, (n, m) => `${n} Blöcke à ${m}`, (n, m) => `${n} Abschnitte à ${m}`];
const PAUSE = [(p, w) => `, dazwischen ${p} ${w}`, (p, w) => `, dazwischen je ${p} ${w}`, (p, w) => ` mit ${p} ${w}`, (p, w) => ` mit je ${p} ${w}`, (p, w) => `, je ${p} ${w}`, (p, w) => `, ${p} ${w}`, (p, w) => ` (${p} ${w})`, (p, w) => ` (dazwischen ${p} ${w})`, (p, w) => `, ${p} ${w} dazwischen`, (p, w) => ` / ${p} ${w}`, (p, w) => `, jeweils ${p} ${w}`, (p, w) => `. Dazwischen ${p} ${w}`, (p, w) => `, nach jeder Wiederholung ${p} ${w}`, (p, w) => `. Zwischen den Wiederholungen ${p} ${w}`, (p, w) => `, zwischen den Intervallen ${p} ${w}`, (p) => `, Pause ${p}`, (p) => ` (Pause ${p})`, (p) => `, Pause: ${p}`, (p, w) => ` + ${p} ${w}`, (p, w) => ` – ${p} ${w}`];
const VOR_DEM_BLOCK = [", ", ", ", ". ", ". ", ", dann ", ". Dann ", " – ", " + ", "; ", "\n", ", danach ", ". Danach ", " → ", ". Hauptteil: ", ". Hauptteil "];
const NACH_DEM_BLOCK = VOR_DEM_BLOCK.slice(0, 13);
const ZWISCHEN_BLOECKEN = [", danach ", ". Danach ", ", dann ", ". Dann "];
/** Eine Runde aus zwei Belastungen und einer Pause: `a`, `b` und `p` sind schon ausgeschrieben. */
const RUNDE = [
  (n, a, b, p) => `${n}×(${a}, ${b}, ${p})`, (n, a, b, p) => `${n}x (${a} + ${b} + ${p})`, (n, a, b, p) => `${n} Runden: ${a}, ${b}, ${p}`,
  (n, a, b, p) => `${n} Serien à ${a}, ${b}, ${p}`, (n, a, b, p) => `${n} Runden mit ${a}, ${b} und ${p}`, (n, a, b, p) => `${n} Durchgänge: ${a}, dann ${b}, dann ${p}`,
];
/** Ohne ein Wort fuer die Runde: ob nur der erste Teil mehrmals kommt oder alle, sagt erst die geplante Dauer. */
const NACKTE_RUNDE = [(n, a, b, p) => `${n}×${a}, ${b}, ${p}`, (n, a, b, p) => `${n} mal ${a}, ${b} und ${p}`];
/** Kurze Spitzen mitten in jeder Belastung, gleichmässig verteilt. Hinter dem Block sind sie falsch. */
const SPITZEN = [
  (k, s) => ` mit je ${k}×${s} Surges`, (k, s) => `, darin je ${k}×${s} Surges`, (k, s) => `, je Block ${WORT[k]} Surges à ${s}`, (k, s) => `, je Intervall ${k}×${s} Surges`,
  (k, s) => `, in jedem Block ${k} Surges à ${s}`, (k, s) => `, pro Wiederholung ${WORT[k]} Surges von je ${s}`, (k, s) => ` (je ${k}×${s} Surges)`, (k, s) => `. In jedem Block ${k}×${s} Surges`,
];
/** «3×12 Min» aus lauter kurzen Paaren: `a` unter und `b` über der Schwelle. */
const PAARE = [
  (n, ganz, mal, a, b) => `${n}×${ganz} Min Over-Under: je ${a}, ${b} im Wechsel`, (n, ganz, mal, a, b) => `${n}×${ganz} Min (${mal}×(${a}, ${b}))`,
  (n, ganz, mal, a, b) => `${n}×${ganz} Min, je Block ${mal}×(${a} + ${b})`, (n, ganz, mal, a, b) => `${n}×${ganz} Min Over-Under (${a}, ${b} im Wechsel)`,
  (n, ganz, mal, a, b) => `${n}×${ganz} Min (${a}, ${b} im Wechsel)`, (n, ganz, mal, a, b) => `${n}×${ganz} Min: je ${a} und ${b} im Wechsel`,
  (n, ganz, mal, a, b) => `${n}×${ganz} Min, abwechselnd ${a} und ${b}`, (n, ganz, mal, a, b) => `${n}×${ganz} Min: ${mal}×${a} / ${b}`,
];
const STUFEN = [[1, 2, 3, 2, 1], [2, 3, 4, 3, 2], [4, 3, 2, 1], [1, 2, 3, 4, 3, 2, 1], [2, 4, 6, 4, 2]];
const PYRAMIDE = [(l) => `${l.join(", ")} Min`, (l) => `${l.join("-")} Min`, (l) => `Pyramide ${l.join("-")} Min`, (l) => `Pyramide: ${l.map((x) => `${x} Min`).join(", ")}`];
/** Belastung `a` und Lockeres `b` im Wechsel, `n`-mal oder `t` Minuten lang. Die Anzahl steht davor, dahinter oder gar nicht. */
const IM_WECHSEL = [
  (n, t, a, b) => `${n}×(${a}, ${b})`, (n, t, a, b) => `${n} Mal abwechselnd ${a} und ${b}`, (n, t, a, b) => `${n}× im Wechsel ${a} und ${b}`,
  (n, t, a, b) => `${t} Min abwechselnd ${a} und ${b}`, (n, t, a, b) => `${t} Min: ${a}, ${b} im Wechsel`, (n, t, a, b) => `${t} Min im Wechsel ${a} / ${b}`,
  (n, t, a, b) => `abwechselnd ${a} und ${b}, ${n}×`, (n, t, a, b) => `${a} und ${b} im Wechsel, ${n} Wiederholungen`, (n, t, a, b) => `${a}, ${b} im Wechsel (${n}×)`,
  // Niemand schreibt «im Wechsel»: das Paar hängt an der Zeit davor, also füllt es sie.
  (n, t, a, b) => `${t} Min Fahrtspiel: ${a}, ${b}`, (n, t, a, b) => `${t} Min Tempowechsel aus ${a} und ${b}`, (n, t, a, b) => `${t} Min (${a}, ${b})`,
  (n, t, a, b) => `${t} Min Fahrtspiel mit ${a} und ${b}`, (n, t, a, b) => `${t} Min im Rhythmus ${a} / ${b}`,
];
export const FAMILIEN = ["ein Block", "zwei Blöcke", "Serien", "Runden", "Steigerungen davor", "mit einem Hinweis", "Spitzen im Intervall", "Über und unter der Schwelle", "Pyramide", "Im Wechsel"];
/** Im Wasser schreibt das niemand so. */
const NUR_AN_LAND = ["Spitzen im Intervall", "Über und unter der Schwelle", "Pyramide", "Im Wechsel"];

/** Mulberry32: klein, und derselbe Same ergibt immer dieselbe Reihe. */
function zufall(same) {
  let s = same >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const gross = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const mass = (m) => (typeof m === "number" ? (m < 1 ? `${Math.round(m * 60)}s` : String(m)) : m);
/** Haengt den naechsten Teil an, gross geschrieben, wo ein Satz beginnt. */
const an = (links, trenner, rechts) => `${links}${trenner}${/(?:[.\n:]\s?|→ )$/.test(trenner) ? gross(rechts) : rechts}`;

/**
 * `anzahl` erfundene Einheiten: `{ sport, familie, text, soll, steps, haupt, werte }`. `haupt` ist der wievielte Block von
 * vorne der ist, dessen Pause der Text nennt (vor ihm stehen höchstens Steigerungen). `werte` sind je Block die Ziele der
 * Belastungen und zuletzt das der Pause; `null` heisst, dass der Text keines nennt.
 */
export function* einheiten(anzahl, same) {
  const z = zufall(same);
  const aus = (l) => l[Math.floor(z() * l.length)];
  for (let i = 0; i < anzahl; i++) {
    const sport = aus(["running", "running", "cycling", "cycling", "swimming"]);
    const v = SPORT[sport];
    const p = sport === "swimming" ? "R" : "P";
    let familie = aus(FAMILIEN);
    if ((familie === "Steigerungen davor" && !v.antritte) || (sport === "swimming" && NUR_AN_LAND.includes(familie))) familie = "zwei Blöcke";
    /** Eine Pause in Minuten, mit Wort und Zielwert. */
    const erholung = (hoechstens) => [...aus(v.pausen.filter((x) => typeof x[1] === "number" && x[1] <= hoechstens)), ...aus(v.pausenwort)];
    const block = (masse, lasten) => {
      const [[mt, m], [last, ziel], [pt, pm], [wort, pausenziel], n] = [aus(masse), aus(lasten), aus(v.pausen), aus(v.pausenwort), aus([3, 4, 5, 6, 8])];
      const pause = aus(PAUSE)(pt, wort);
      return {
        text: `${aus(ANZAHL)(n, mt)}${last ? ` ${last}` : ""}${pause.replace(/ +(?=$|\))/g, "").replace(/ {2,}/g, " ")}`,
        soll: [`${n}x(${mass(m)}, ${p} ${mass(pm)})`],
        werte: [ziel ?? null, pause.includes(wort) ? (pausenziel ?? null) : null],
      };
    };
    const [[auf, aufMass], [ab, abMass]] = [aus(v.auf), aus(v.aus)];
    const teile = [];
    let nackt = false;
    if (familie === "Serien") {
      const [S, n, [mt, m], [last, ziel], [st, sm]] = [aus([2, 3]), aus([4, 5, 6, 8]), aus(v.kurz), aus(v.last), aus(v.serienpausen)];
      const [pt, pm] = aus(v.pausen.filter((x) => typeof x[1] === "number" && x[1] <= 1.5));
      const [wort] = aus(v.pausenwort.filter((x) => !x[1]));
      const innen = `${n}×${mt}${last ? ` ${last}` : ""}${aus([" / ", " mit ", ", dazwischen "])}${pt} ${wort}`.trim();
      const kopf = aus([`${S} Serien à ${innen}`, `${S} Serien mit je ${innen}`, `${S}×(${innen})`, `${S} Sätze à ${innen}`]);
      teile.push({
        text: `${kopf}${aus([`, zwischen den Serien ${st} ${wort || "Pause"}`, `, Serienpause ${st}`, `. Zwischen den Serien ${st} Pause`, `, ${st} Serienpause`])}`,
        soll: Array.from({ length: S }, (_, k) => [`${n}x(${mass(m)}, ${p} ${mass(pm)})`, ...(k < S - 1 ? [`${p} ${mass(sm)}`] : [])]).flat(),
        werte: [ziel ?? null, null],
      });
    } else if (familie === "Spitzen im Intervall") {
      const [n, min, k, s, [last, ziel], [pt, pm, wort, pz]] = [aus([3, 4, 5, 6]), aus([5, 6, 8]), aus([2, 3, 4]), aus([15, 20, 30]), aus(v.last.filter((x) => x[0])), erholung(3)];
      const [rest, spitze] = [Math.round(((min * 60 - k * s) / k) * (100 / 60)) / 100, `${s}s`];
      const stuecke = Array.from({ length: k }, () => [String(rest), spitze]).flat();
      const werte = Array.from({ length: k }, () => [ziel ?? null, null]).flat();
      teile.push({
        text: `${n}×${min} Min ${last}${aus(SPITZEN)(k, `${s} s`)}${aus([", dazwischen ", ", dazwischen je ", ". Dazwischen "])}${pt} ${wort}`,
        soll: [`${n}x(${stuecke.join(", ")}, ${p} ${mass(pm)})`],
        werte: [...werte, pz ?? null],
      });
    } else if (familie === "Über und unter der Schwelle") {
      const [n, mal, a, b, [aw, az], [bw, bz], [pt, pm, wort]] = [aus([2, 3, 4]), aus([2, 3, 4]), aus([2, 3]), aus([1, 2]), aus(v.last.filter((x) => x[0])), aus(v.zweite), erholung(5)];
      const pause = aus([`, dazwischen ${pt} ${wort}`, `, dazwischen je ${pt} ${wort}`, `. Zwischen den Blöcken ${pt} ${wort}`, `, ${pt} ${wort} dazwischen`]);
      teile.push({
        text: `${aus(PAARE)(n, mal * (a + b), mal, `${a} Min ${aw}`, `${b} Min ${bw}`)}${pause}`,
        soll: Array.from({ length: n }, (_, k) => [`${mal}x(${a}, ${b})`, ...(k < n - 1 ? [`${p} ${mass(pm)}`] : [])]).flat(),
        werte: [az ?? null, bz ?? null],
      });
    } else if (familie === "Pyramide") {
      const [stufen, [last, ziel], [pt, pm, wort, pz]] = [aus(STUFEN), aus(v.last.filter((x) => x[0])), erholung(3)];
      teile.push({
        text: `${aus(PYRAMIDE)(stufen)} ${last}${aus([", dazwischen je ", ", dazwischen jeweils ", " mit je ", ", je "])}${pt} ${wort}`,
        soll: stufen.flatMap((x, k) => [String(x), ...(k < stufen.length - 1 ? [`${p} ${mass(pm)}`] : [])]),
        werte: [ziel ?? null, pz ?? null],
      });
    } else if (familie === "Im Wechsel") {
      const [n, a, b, [last, ziel], [wort, pz]] = [aus([4, 5, 6, 8, 10]), aus([1, 2, 3, 4]), aus([1, 2]), aus(v.last.filter((x) => /^[a-zü@]/i.test(x[0]))), aus(v.pausenwort)];
      teile.push({ text: aus(IM_WECHSEL)(n, n * (a + b), `${a} Min ${last}`, `${b} Min ${wort}`), soll: [`${n}x(${a}, ${p} ${b})`], werte: [ziel ?? null, pz ?? null] });
    } else if (familie === "Runden") {
      const art = aus(["zeit", "zeit", "strecke"]);
      const form = aus([...RUNDE, ...NACKTE_RUNDE]);
      nackt = NACKTE_RUNDE.includes(form);
      const nur = (l) => l.filter((x) => (typeof x[1] === "number") === (art === "zeit"));
      const [langes, kurzes] = [nur(v.lang), nur(v.kurz)];
      const [n, [at, am], [bt, bm], [aw, az], [bw, bz], [pt, pm], [wort, pz]] = [aus([2, 3, 4]), aus(langes.length ? langes : v.lang), aus(kurzes.length ? kurzes : v.kurz), aus(v.last.filter((x) => x[0])), aus(v.zweite), aus(v.pausen.filter((x) => typeof x[1] === "number")), aus(v.pausenwort)];
      teile.push({
        text: form(n, `${at} ${aw}`, `${bt} ${bw}`, `${pt} ${wort || "Pause"}`),
        soll: [`${n}x(${mass(am)}, ${mass(bm)}, ${p} ${mass(pm)})`],
        werte: [az ?? null, bz ?? null, pz ?? null],
      });
    } else {
      if (familie === "Steigerungen davor") {
        const [n, [art, frei]] = [aus([3, 4]), aus(v.antritte)];
        const genannt = aus([false, false, true]);
        teile.push({ text: genannt ? `${n} ${art} über 20 s mit 1 Min ${sport === "cycling" ? "locker" : "Trab"}` : aus([`${n} ${art} à 20 s`, `${n}×20 s ${art}`]), soll: [`${n}x(20s, P ${genannt ? 1 : frei})`], werte: null });
      }
      teile.push(block(v.lang, v.last));
      if (familie === "zwei Blöcke") teile.push(block(v.kurz, [["hart"], ["schnell"], ["zügig"]]));
    }
    let text = teile.reduce((links, t, k) => an(links, k ? aus(ZWISCHEN_BLOECKEN) : aus(VOR_DEM_BLOCK), t.text), gross(auf));
    const [hinweis, gilt] = familie === "mit einem Hinweis" ? aus(v.hinweise) : [];
    text = `${an(text, aus(NACH_DEM_BLOCK), ab)}.${hinweis ? ` ${hinweis}` : ""}`;
    // «Puls bleibt dabei unter 178» gilt für die Belastung, wenn sie keinen eigenen Wert hat.
    if (gilt) teile.at(-1).werte[0] ??= gilt;
    const soll = [`auf ${mass(aufMass)}`, ...teile.flatMap((t) => t.soll), `aus ${mass(abMass)}`].join(" | ");
    yield { sport, familie, text, soll, steps: ausKurzform(soll), haupt: familie === "Steigerungen davor" ? 1 : 0, werte: teile.map((t) => t.werte), nackt };
  }
}

/**
 * Die Zeit im Kopf zählt das Ein- und Auslaufen mit («ca. 60 Min: 3 Sätze à 12×40 s …, dazu Ein- und Auslaufen»). Hier ist sie mit
 * Absicht so gross wie die Wiederholungen mal alles, was dahinter steht. `mitte` ist der Ablauf ohne Rahmen.
 */
export function* zeitImKopf() {
  const dauer = (min) => (min < 1 ? `${min * 60} s` : `${min} Min`);
  const kurz = (min) => (min < 1 ? `${min * 60}s` : `${min}`);
  const satz = [(t, b) => `Intervalle, ca. ${t} Min: ${b}, dazu Ein- und Auslaufen.`, (t, b) => `Ca. ${t} Min mit Ein- und Auslaufen, ${b}.`, (t, b) => `${t} Min inkl. Ein- und Auslaufen: ${b}.`];
  for (const s of [2, 3, 4])
    for (const n of [6, 8, 10, 12])
      for (const a of [0.5, 1, 2])
        for (const b of [0.5, 1, 2])
          for (const p of [3, 4, 5]) {
            const [zufall, kern] = [n * (a + b + p), s * n * (a + b) + (s - 1) * p];
            if (zufall < kern + 10 || zufall > kern + 40 || zufall > 120) continue;
            const block = `${n}x(${kurz(a)}, P ${kurz(b)})`;
            for (const bau of satz) yield { sport: "running", dauer: zufall, text: bau(zufall, `${s} Sätze à ${n}×${dauer(a)} hart mit ${dauer(b)} Trab und ${p} Min Satzpause`), mitte: Array(s).fill(block).join(` | P ${p} | `) };
          }
}

/**
 * Eine kürzere Zeit hinter einer längeren: «24 Min Fahrtspiel: 2 Min hart, 1 Min locker» liegt darin, «24 Min Fahrtspiel, dann
 * 2 Min hart, …» kommt danach. `dazu` ist der Ablauf mit allen Zeiten hintereinander, `soll` der richtige, oder `null`, wenn der
 * Text zu wenig sagt (wo liegen «6 Min hart» in 24?).
 */
export function* haengtAn() {
  const koepfe = ["24 Min", "Hauptteil 24 Min", "24 Min Fahrtspiel", "24 Min Tempowechsel", "24 Min Intervalle", "24 Min im Gelände", "24 Min zügig", "24 Min hart und locker", "24 Min bergauf und bergab"];
  const daran = [(x) => `: ${x}`, (x) => ` (${x})`, (x) => ` aus ${x}`, (x) => ` mit ${x}`, (x) => ` von ${x}`, (x) => `: immer ${x}`, (x) => ` im Rhythmus ${x}`];
  const danach = [(x) => `, dann ${x}`, (x) => `. Danach ${x}`, (x) => ` + ${x}`, (x) => `, anschliessend ${x}`];
  const teile = [
    ["2 Min hart, 1 Min locker", "8x(2, P 1)", [2, 1]], ["3 Min hart und 1 Min Trab", "6x(3, P 1)", [3, 1]], ["5 Min hart / 3 Min locker", "3x(5, P 3)", [5, 3]],
    ["14 Min hart, 10 Min locker", "14 | 10", [14, 10]], ["6 Min hart", null, [6]], ["5 Min hart, 2 Min locker", null, [5, 2]], ["4 Min zügig, 2 Min hart", null, [4, 2]],
  ];
  for (const kopf of koepfe)
    for (const [text, soll, w] of teile)
      for (const [verbunden, liste] of [[true, daran], [false, danach]])
        for (const v of liste) {
          const ganz = [24, ...w].join(" | ");
          yield { sport: "running", verbunden, dauer: 44 + (verbunden ? 0 : w.reduce((a, b) => a + b, 0)), text: `10 Min einlaufen, ${kopf}${v(text)}. 10 Min auslaufen.`, soll: verbunden ? soll && `auf 10 | ${soll} | aus 10` : `auf 10 | ${ganz} | aus 10`, dazu: `auf 10 | ${ganz} | aus 10` };
        }
}

/**
 * Der Teil davor ist mit Absicht genau so lang wie die ersten Stufen, die Belastungen oder alles zusammen: «Einlaufen 12 Min –
 * Pyramide: 2 Min, 4 Min, 6 Min, …». Wer hier zusammenrechnet, was zufaellig gleich ist, laesst das Einlaufen weg oder zwei
 * Stufen. Jede `jede`-te Kombination aus Anfang, Trennzeichen, Hauptteil und Pause: `{ sport, text, soll, steps }`.
 */
export function* gleicheSummen(jede) {
  const anfang = [(x) => `${x} Min einlaufen`, (x) => `Einlaufen ${x} Min`, (x) => `Einlaufen: ${x} Min locker`, (x) => `${x} Min locker`];
  const trenner = [", ", ". ", ", dann ", ". Dann ", " – ", " + ", "; ", "\n", ", danach ", " → ", ". Hauptteil: ", " und dann ", " - "];
  const pausen = [(p) => `, dazwischen je ${p} Min Trab`, (p) => `, ${p} Min Trab dazwischen`, (p) => ` mit je ${p} Min Trab`, (p) => `. Dazwischen ${p} Min Trab`];
  const zusammen = (l) => l.reduce((a, b) => a + b, 0);
  const kerne = [];
  for (const l of [[2, 4, 6, 4, 2], [3, 4, 5, 4, 3], [5, 4, 3], [2, 3, 5, 6]])
    for (const p of [2, 3])
      for (const pause of pausen)
        for (const t of [`${l.join(", ")} Min zügig`, `Pyramide ${l.join("-")} Min zügig`, `Pyramide: ${l.map((x) => `${x} Min`).join(", ")} zügig`, `Leiter: ${l.map((x) => `${x} Min zügig`).join(", ")}`])
          kerne.push([t + pause(p), l.join(` | P ${p} | `), [...l.map((_, k) => zusammen(l.slice(0, k + 1))).slice(1), zusammen(l) + (l.length - 1) * p]]);
  for (const [n, a, p] of [[3, 5, 3], [4, 3, 2], [5, 3, 1], [2, 8, 4], [6, 2, 1]])
    for (const t of [...pausen.flatMap((x) => [`${n}×${a} Min zügig`, `${n} Wiederholungen à ${a} Min zügig`, `Intervalle: ${n}×${a} Min zügig`].map((y) => y + x(p))), `${n}×(${a} Min zügig, ${p} Min Trab)`, `Intervalle (${n}×${a} Min zügig, ${p} Min Trab)`, `${n} Runden: ${a} Min zügig, ${p} Min Trab`])
      kerne.push([t, `${n}x(${a}, P ${p})`, [a, a + p, n * a, n * (a + p), n * a + (n - 1) * p]]);
  for (const [n, a, b, p] of [[3, 3, 2, 2], [4, 2, 1, 2], [2, 6, 3, 3]])
    for (const t of [`${n}×(${a} Min zügig, ${b} Min hart, ${p} Min Trab)`, `${n} Runden: ${a} Min zügig, ${b} Min hart, ${p} Min Trab`, `${n} Runden à ${a} Min zügig, ${b} Min hart, ${p} Min Trab`])
      kerne.push([t, `${n}x(${a}, ${b}, P ${p})`, [a + b, n * a, a + b + p, n * (a + b), n * (a + b + p)]]);
  let i = 0;
  for (const [text, haupt, summen] of kerne)
    for (const x of new Set(summen.filter((y) => y >= 5 && y <= 25)))
      for (const a of anfang)
        for (const t of trenner) {
          if (i++ % jede) continue;
          const soll = `auf ${x} | ${haupt} | aus 10`;
          yield { sport: "running", text: `${an(a(x), t, text)}. 10 Min auslaufen.`, soll, steps: ausKurzform(soll) };
        }
}
