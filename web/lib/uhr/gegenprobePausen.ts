// Stimmen die Pausen, fuer die der Text keine Zahl nennt? Der zweite, unabhaengige Blick (R-135, 30.12.2026).
//
// ── DER ANLASS ───────────────────────────────────────────────────────────────
// Die Gegenprobe vergleicht Zahlen. «6×3 Min hart, dazwischen traben» ganz ohne Pause, «Pause gleich lang wie die
// Belastung» mit einer Minute statt drei, «dazwischen jeweils 1 Min Trab» nur am Ende der Runde: in allen drei stand
// jede Zahl aus dem Text auf der Uhr, also fiel nichts auf.
//
//  1. Genannt, ohne Zahl:   steht irgendwo im Block eine Pause?
//  2. Im Verhältnis:        ist jede so lang, wie der Text es an der Belastung misst?
//  3. In einer Runde:       nach jedem Teil oder nur am Schluss, wie es zur geplanten Dauer passt?
//  4. In jeder Serie:       hat jede von drei gleichen Serien ihre Pausen, nicht nur zwei davon?
//  5. Vertauscht:           steht etwas Hartes als Pause da oder die Trabpause als Belastung?
//  6. Zwischen den Runden:  liegt die Serienpause mitten in der Runde?
//  7. Einmal statt jedes Mal: steht sie nur hinter dem Block, obwohl sie zu jeder Wiederholung gehört?
//  8. Beim falschen Block:  hat der erste Block die Pause des zweiten?
//  9. Reihe statt Runde:    steht «3 Serien à 5 Min zügig, 3 Min hart, 1 Min Trab» als 3×5 Min und danach einmal 3 und 1?
// 10. Zwischen allen:       trennt die Pause wirklich jede Stufe der Pyramide und jeden grossen Block, oder nur einen?
// 11. Gar keine:            steht ein harter Block ohne jede Pause da, obwohl der Text das nicht verlangt?
// 12. Ein fremdes Wort:     liegt «mit 2 Min Zuckeln» in jeder Wiederholung, auch wenn niemand das Wort kennt?
// 13. Erfunden statt gelesen: liegt eine angenommene Pause im Block, und die aus dem Text steht einmal dahinter?
// 14. In jedem Block:       kommen «in jedem Kilometer drei Antritte» fünfmal drei oder nur dreimal, hinter dem letzten?
//
// Wie die Gegenprobe kennt diese Datei den Erbauer nicht (lib/uhr/bauplanPausen.ts). Rein, ohne Datenbank.

import type { WatchSingleStep, WatchStep } from "@/db/schema";
import { bejaht } from "./bauplanLesen";
import { blockVor, geebnet, massVon, mengeText, nurLocker, trifft, type Menge } from "./gegenprobe";

const PAUSE = /(?<![a-z])(?:[a-z-]*pausen?|[a-z]*erholung(?:en|szeit)?|dazwischen|zwischen|trab[a-z]*|[a-z]*traben|gehen|gehend|geht|geh|locker[a-z]*|ruhig[a-z]*|[a-z]*rollen|roll|stehen[a-z]*)(?![a-z])/;
/** Gemessen an der Belastung, nicht an der Zeit: wie oft so lang. */
const VERHAELTNIS: [RegExp, number][] = [
  [/(?<![a-z])doppelt(?:e[nrs]?)?\s+(?:so\s+lang|zeit|dauer|lange|laenge|strecke|distanz|belastung)/, 2],
  [/(?<![a-z])(?:halb\s+so\s+lang|halbe[nrs]?\s+(?:zeit|dauer|lange|laenge|strecke|distanz|belastung|intervall)|(?:halfte|haelfte)\s+(?:der|des|davon))/, 0.5],
  [/(?<![a-z])(?:gleich|genauso|genau\s+so|ebenso)\s+lang(?:e[nrsm]?)?(?![a-z])/, 1],
  [/(?<![a-z])so\s+lange?\s+wie\s+(?:der|die|das|dein[a-z]*|jede[a-z]*)\s+(?:[a-z-]+\s+)?(?:[a-z]*belastung|[a-z]*intervall|abschnitt|[a-z]*lauf|[a-z]*wiederholung|arbeit|[a-z]*sprint|teil|strecke|anstieg|block|reiz|stufe)/, 1],
  [/(?<![a-z])(?:gleiche|dieselbe|selbe)[nrs]?\s+(?:zeit|dauer|lange|laenge|strecke|distanz)(?![a-z])/, 1],
];
const MAL_SO_LANG = /(?<![\d.,a-z])(\d)\s*-?\s*(?:x|mal)\s+so\s+lang/;
/** «Pause 1:1», «Belastung zu Pause 2:1», «Verhältnis 1:2». */
const EINS_ZU_EINS = /(?<![\d:.,])1\s*(?::|zu)\s*1(?![\d:.,])/;
const LAST_ZU_PAUSE = /(?:belastung|arbeit|last)\s*(?:zu|:|\/|-)\s*(?:pause|erholung)[^.;\d]{0,25}(\d)\s*(?::|zu)\s*(\d)(?![\d:.,])/;
const PAUSE_ZU_LAST = /(?:pause|erholung)\s*(?:zu|:|\/|-)\s*(?:belastung|arbeit|last)[^.;\d]{0,25}(\d)\s*(?::|zu)\s*(\d)(?![\d:.,])/;
const NENNT = { 0.5: "halb so lang wie", 1: "so lang wie", 2: "doppelt so lang wie" } as Record<number, string>;

const OHNE = /(?<![a-z])(?:ohne|keine[nr]?|nicht|statt)(?![a-z])/;
/** «dazwischen traben», «mit kurzer Trabpause», «danach jeweils locker»: eine Pause, von der nur die Laenge fehlt. */
const GENANNT = /(?<![a-z])(?:(?:trab|geh|steh|roll|erholungs)-?)?pausen?(?![a-z-])|(?<![a-z])(?:dazwischen|zwischen\s+den\s+[a-z]+|danach\s+(?:jeweils|immer))(?![a-z])[^.;]{0,40}?(?<![a-z])(?:[a-z]*trab(?:en)?|gehen|locker|leicht|ruhig|erhol[a-z]*|(?:aus)?rollen|ausschutteln|ausschuetteln)(?![a-z])|(?<![a-z])(?:zuruck|zurueck|runter|hinunter|bergab)\s*(?:traben|gehen|laufen|rollen|spazieren)(?![a-z])|(?<![a-z])(?:gehend|trabend|locker)\s+(?:zuruck|zurueck|runter|hinunter|bergab|nach\s+unten)(?![a-z])/;
/** Was hinter einer Zahl steht, bis zum naechsten Teil: « vo2max», « flotter als die schwelle». */
const IHRE_WORTE = /^(?:vo2-?(?:max)?|(?!(?<![a-z])(?:und|dann|danach|dazwischen|mit|je|jeweils)(?![a-z]))[^\d.,;:()/+])*/;
/** Das ist nie eine Pause. «Etwas flotter» in einem lockeren Fahrtspiel schon. */
const FORDERT = /(?<![a-z])(?:hart(?![a-z])|harte[nrs]?(?![a-z])|zugig(?!er)|zuegig(?!er)|flott(?!er)|schnell(?!er|e(?:n|r)?\s+(?:beine|schritte))|sprint|spurt|maximal|vollgas|voll\s+durch|alles\s+geben|all-?\s?out|auf\s+zeit|sweet|vo2|renntempo|wettkampftempo)|schwelle/;
const RUHIG = /(?<![a-z])(?:locker|leicht|ruhig|[a-z]*trab|gehen|easy|[a-z]*rollen|entspannt|gemutlich|gemuetlich|erhol)/;
/** «1 Min flotter als die Schwelle»: der Vergleich sagt hier, was es ist, und nicht nur, was es nicht ist. */
const UEBER_SCHWELLE = /(?<![a-z])(?:schneller|flotter|zugiger|zuegiger|harter|haerter)\s+als\s+(?:die|der|das|im|dein[a-z]*)?\s*(?:schwelle|renntempo|wettkampftempo)/;
/** «zwischen den Runden 3 Min», «Serienpause», «nach jeder Runde»: sie trennt die Durchgaenge. */
const DURCHGAENGE = /(?:serien|runden|satz|block)-?pause|(?:zwischen|nach)\s+(?:den|allen|jede[rmn]?|der)\s+(?:[a-z]+\s+)?(?:runde|serie|satz|saetz|block|bloeck|durchg)/;
const RUNDE = /(?<![\d.,:§]|[a-z])(\d{1,2}|zwei|drei|vier|funf|fuenf|sechs|sieben|acht|neun|zehn)\s*(?:x\s*)?(?:(?:runden?|serien?|satze?|saetze?|durchgange?|durchgaenge?|mal|x)\s*(?:(?:mit|von|zu|je|jeweils)\s+)?:|(?:x|mal)\s*\(|(?:runden?|serien?|satze?|saetze?|durchgange?|durchgaenge?)\s+(?:a|zu|von)\s)/g;

/** «… mit 3 Min Pause», «… / 3 Min», «… (Pause 3 Min)», «…, je 3 Min»: an die Wiederholung davor gehaengt, auch vor einem zweiten Block. */
const JE_WIEDERHOLUNG = /(?:(?<![a-z])(?:mit|je|jeweils|immer)|[/(])\s*(?:(?:je|jeweils|dann|danach|ca\.?|rund|etwa|~|[a-z]*pausen?:?)\s*)*$/;

/** «… 3×8 Min hart, je Block drei Surges»: es liegt darin. */
const JE_BLOCK = /(?<![a-z])(?:je|jeweils|jede[nrsm]?|pro|darin|innerhalb)(?![a-z])/;
/** Direkt vor der Zahl: «in jedem Kilometer drei Antritte», «mit je 3 Surges», «pro Block 4×20 s». */
const IN_JEDEM = /(?<![a-z])(?:in\s+jede[mr]|innerhalb|je|jeweils|pro)(?![a-z])[^.;,:()\d]*$/;
const DAZWISCHEN = /(?<![a-z])(?:dazwischen|zwischen)(?![a-z])[^.;]*$/;
const STUFEN = /(?<![a-z])stufen?(?![a-z])/;
/** Weder Pause noch Belastung, aber sicher ein eigener Teil: «4×3 Min hart, 3 Min steady». */
const EIGENER_TEIL = /(?<![a-z])(?:steady|gleichmassig|gleichmaessig|moderat|mittel|mittler|normal|konstant|durchgehend|am\s+stuck|am\s+stueck|fahrtspiel|technik|lauf-?abc|koordination|kadenz|frequenz|progressiv|steiger|antritt|hochfrequent|einbeinig)/;
/** Hier beginnt etwas Neues: ein Satzende, «dann», «zum Schluss», oder die Zahl liegt zwischen den anderen. */
const NICHT_MEHR_DABEI = /[.;!?](?=\s|$)|\n|(?<![a-z])(?:dann|danach|anschlie(?:ss|ß)end|nachher|hinterher|zuletzt|zum\s+(?:schluss|abschluss)|am\s+(?:ende|schluss)|dazwischen|zwischen)(?![a-z])/;

type Kette = { kinder: WatchSingleStep[]; mal: number; block: boolean };
const GEHT = /(?<![a-z])(?:gehen|marsch[a-z]*|walk[a-z]*)(?![a-z])/;
const erholt = (s: WatchSingleStep): boolean => s.stepType === "recovery" || s.stepType === "rest";
const satzEnde = (t: string, ab: number): number => {
  const i = t.slice(ab).search(/[.;!?](?=\s|$)|\n/);
  return i < 0 ? t.length : ab + i;
};

/** Was an den Pausen fehlt: «Pause so lang wie die Belastung (3 Min)». */
export function pausenBefunde(t: string, mengen: Menge[], steps: WatchStep[], opts: { durationMin?: number | null; gesamtMin: number; huellen?: { ganz: Menge; teile: Menge[] }[]; reihen?: Menge[][]; gruppen?: { n: [number, number]; teile: Menge[] }[] }): string[] {
  const aus: string[] = [];
  const ketten: Kette[] = [];
  for (const s of steps) {
    if (s.kind === "repeat") ketten.push({ kinder: s.steps, mal: s.iterations, block: true });
    else if (ketten.length && !ketten[ketten.length - 1].block) ketten[ketten.length - 1].kinder.push(s);
    else ketten.push({ kinder: [s], mal: 1, block: false });
  }
  const last = (s: WatchSingleStep | undefined): boolean => s?.stepType === "interval" && !nurLocker(s.description);
  const mitZahl = mengen.filter((m) => m.pause && !m.frei);
  const mit = (m: Menge) => ketten.filter((k) => k.kinder.some((s) => s.stepType === "interval" && trifft(massVon(s), m)));
  const bloecke = mengen.filter((m) => !m.pause && !m.frei && !m.gesamt && !m.kopf && m.lage !== "beginn" && m.lage !== "ende");

  // ── 3. Runden mit aufgezaehlten Teilen ──
  const runden = [...t.matchAll(RUNDE)].flatMap((x) => {
    const ab = x.index + x[0].length;
    const teile = mengen.filter((m) => m.bis > ab && m.bis <= satzEnde(t, ab) && !m.pause && !m.frei);
    // Die Anzahl haengt manchmal schon an der ersten Zahl: «3×(400 m, 300 m)», «3 Serien à 4 Min, 3 Min».
    if (teile.length < 2 || teile.slice(1).some((m) => m.n) || teile.some((m) => m.eigen === "leicht" || m.serien)) return [];
    // Bis zum naechsten Teil, der nicht mehr dazugehoert.
    const bis = Math.min(mengen.find((m) => m.ab > teile.at(-1)!.bis && !m.pause && !m.frei)?.ab ?? t.length, satzEnde(t, satzEnde(t, ab) + 1));
    return [{ teile, ab: teile.at(-1)!.bis, bis }];
  });
  const inRunde = (k: Kette, r: (typeof runden)[number]) => k.block && r.teile.every((m) => k.kinder.some((s) => trifft(massVon(s), m)));
  const nachJedem = (k: Kette) => k.kinder.every((s, i) => !last(s) || i === k.kinder.length - 1 || !last(k.kinder[i + 1]));

  // ── 2. Im Verhaeltnis ──
  const gemessen: Menge[] = [];
  for (const teil of t.matchAll(/[^.;,()]+/g)) {
    const [a, b] = [LAST_ZU_PAUSE.exec(teil[0]), PAUSE_ZU_LAST.exec(teil[0])];
    if (!PAUSE.test(teil[0])) continue;
    const oft = MAL_SO_LANG.exec(teil[0]);
    const mal = a ? Number(a[2]) / Number(a[1]) : b ? Number(b[1]) / Number(b[2]) : oft ? Number(oft[1]) : EINS_ZU_EINS.test(teil[0]) ? 1 : VERHAELTNIS.find(([re]) => re.test(teil[0]))?.[1];
    if (!mal) continue;
    const davor = bloecke.findLast((m) => m.ab <= teil.index + teil[0].length && (m.n || m.bis <= teil.index + teil[0].length));
    const m = davor?.n ? davor : (davor ?? bloecke.find((x) => x.n && x.ab > teil.index));
    if (!m) continue;
    gemessen.push(m);
    const strecke = /strecke|distanz/.test(teil[0]);
    const runde = runden.find((r) => r.teile.includes(m));
    const falsch = mit(m).some((k) => {
      const paare = k.kinder.flatMap((p, i) => {
        const vor = k.kinder[i - 1];
        return i > 0 && last(vor) && (erholt(p) || !last(p)) && p.stepType !== "cooldown" && p.stepType !== "warmup" ? [{ p, i }] : [];
      });
      if (!paare.length || (runde && !nachJedem(k))) return true;
      return paare.some(({ p, i }) => {
        const ist = massVon(p);
        if (mitZahl.some((x) => trifft(ist, x))) return false;
        // Alles ohne Pause davor zaehlt zusammen: «3 Min + 1 Min, Pause gleich lang» sind vier.
        const lauf = k.kinder.slice(0, i).reverse();
        const ende = lauf.findIndex((s) => !last(s));
        const zusammen = (ende < 0 ? lauf : lauf.slice(0, ende)).map(massVon);
        const danach = k.kinder[i + 1] ?? (k.block ? k.kinder[0] : undefined);
        const soll = [zusammen[0], ...(zusammen.length > 1 && zusammen.every((x) => x.art === zusammen[0].art) ? [{ art: zusammen[0].art, mass: zusammen.reduce((x, y) => x + y.mass, 0) }] : []), ...(danach && last(danach) ? [massVon(danach)] : [])];
        // «800 m, dazwischen gleich lang traben»: wie lange die 800 m dauern, weiss hier niemand.
        const messbar = soll.filter((x) => x.art === ist.art);
        if (!messbar.length) return strecke && zusammen[0].art === "strecke";
        return !messbar.some((x) => Math.abs(ist.mass - x.mass * mal) <= Math.max(ist.art === "zeit" ? 0.2 : 15, x.mass * mal * 0.12));
      });
    });
    if (falsch) aus.push(`Pause ${NENNT[mal] ?? `${String(mal).replace(".", ",")}-mal so lang wie`} die Belastung (${mengeText(m)})`);
  }

  for (const r of runden) {
    // «2×8 Min (2×(2 Min zügig, 2 Min hart)), dazwischen je 90 s»: die acht Minuten sind voll, die Pause liegt zwischen ihnen.
    if (r.teile.some((m) => opts.huellen?.some((h) => h.teile.includes(m)))) continue;
    const danach = t.slice(r.ab, r.bis);
    const pausen = mitZahl.filter((m) => m.ab >= r.ab && m.ab <= r.bis);
    const zwischen = pausen.find((m) => /(?<![a-z])(?:dazwischen|zwischen|je|jeweils)(?![a-z])/.test(t.slice(r.ab, m.ab)) && !DURCHGAENGE.test(t.slice(Math.max(r.ab, m.ab - 45), m.bis + 30)));
    if (r.teile.some((m) => gemessen.includes(m)) || OHNE.test(danach) || !zwischen || zwischen.art !== "zeit" || !opts.durationMin) continue;
    for (const k of ketten.filter((x) => inRunde(x, r))) {
      const dazu = k.mal * (r.teile.length - 1) * zwischen.w[0];
      const jedem = nachJedem(k);
      const nurAmSchluss = !k.kinder.some((s, i) => !last(s) && i < k.kinder.length - 1);
      if (!jedem && !nurAmSchluss) continue;
      const [so, anders] = [Math.abs(opts.gesamtMin - opts.durationMin), Math.abs(opts.gesamtMin + (jedem ? -dazu : dazu) - opts.durationMin)];
      if (anders + 1.5 < so) aus.push(jedem ? `${mengeText(zwischen)} Pause nur nach jeder Runde` : `${mengeText(zwischen)} Pause nach jedem Teil der Runde`);
    }
  }

  // ── 4. In jeder Serie ──
  const locker = (s: WatchSingleStep): boolean => erholt(s) || nurLocker(s.description);
  const ihreMengen = (k: Kette) => bloecke.filter((m) => m.n && k.mal >= m.n[0] && k.mal <= m.n[1] && k.kinder.some((s) => last(s) && trifft(massVon(s), m)));
  const serien = ketten.filter((k) => k.block && k.mal > 1 && ihreMengen(k).length > 0);
  for (const k of serien.filter((x) => x.kinder.every((s) => !locker(s)))) {
    const zwilling = serien.find((x) => x !== k && x.mal === k.mal && x.kinder.some(locker) && ihreMengen(x)[0] === ihreMengen(k)[0]);
    const eigene = ihreMengen(k);
    // «4×400 m mit 200 m Trab, dann 4×400 m ohne Pause» sind zwei verschiedene.
    if (zwilling && !eigene.some((m) => m.ohnePause) && !OHNE.test(t.slice(eigene[0].ab, satzEnde(t, eigene.at(-1)!.bis)))) aus.push(`Pause zwischen den ${mengeText(eigene[0])} in jeder Serie`);
  }

  // ── 5. Vertauscht ──
  /** Was hinter der Zahl steht. «3×(4 Min, 3 Min, 2 Min) zügig»: blosse Zahlen davor meinen dasselbe wie die letzte. */
  const ihreWorte = (m: Menge): string => {
    const naechste = mengen[mengen.indexOf(m) + 1];
    if (naechste && !naechste.n && !naechste.pause && naechste.art === m.art && /^\s*(?:[,+-]|und)\s*$/.test(t.slice(m.bis, naechste.ab))) return ihreWorte(naechste);
    return IHRE_WORTE.exec(t.slice(m.bis).replace(/^\s*\)(?=\s*[a-z])/, ""))![0];
  };
  // «8×3 Min leicht über der Schwelle»: das sind die Belastungen, und «leicht» sagt nur, wie weit darüber. «2 Min 200 W»
  // nach einer Minute bei 300 W ist ruhiger, aber keine Pause.
  const leicht = (m: Menge) => m.pause || (m.eigen === "leicht" && !m.n && RUHIG.test(ihreWorte(m)) && !/schwelle|(?<![a-z])(?:supra|uber|ueber|schneller|zugiger|zuegiger)/.test(ihreWorte(m)));
  const ebensoLang = (m: Menge) => mengen.some((x) => x !== m && !leicht(x) && x.art === m.art && x.w[0] <= m.w[1] + 0.02 && m.w[0] <= x.w[1] + 0.02);
  for (const m of mengen.filter((x) => !x.frei && !x.gesamt && !x.kopf && x.lage !== "beginn" && x.lage !== "ende" && x.rand == null)) {
    const da = ketten.map((k) => ({ block: k.block, dort: k.kinder.filter((s) => s.stepType !== "warmup" && s.stepType !== "cooldown" && massVon(s).art === m.art && trifft(massVon(s), m)) })).filter((x) => x.dort.length);
    if (!da.length) continue;
    const worte = ihreWorte(m);
    if (leicht(m)) {
      // «10×1 Min zügig / 1 Min locker»: ist sie gleich lang wie die Belastung, zaehlt erst, dass beide fordern.
      const harteBeide = (x: (typeof da)[number]) => x.dort.length > 1 && !da.some((y) => y.dort.some(locker));
      // «4×3 Min hart mit 1 Min Trab und 4×1 Min schnell mit 1 Min Trab»: im zweiten Block muss eine der beiden Minuten
      // ruhig sein, auch wenn im ersten eine ruhige steht.
      const ihr = blockVor(mengen, mengen.indexOf(m));
      const ohneRuhe = !!ihr?.n && !ihr.frei && !ihr.ohnePause && trifft({ art: ihr.art, mass: ihr.w[0] }, m) && ketten.some((k) => k.block && k.mal >= ihr.n![0] && k.mal <= ihr.n![1] && !k.kinder.some(locker) && k.kinder.filter((s) => trifft(massVon(s), m)).length > 1);
      if (ohneRuhe && (m.pause || JE_WIEDERHOLUNG.test(t.slice(ihr!.bis, m.ab)))) aus.push(`${mengeText(m)} als Pause`);
      // «5 Min zügig, 1 Min Trab, 2 Min hart»: ein Schritt ohne Namen heisst auf der Uhr «Intervall», nicht Trab.
      else if (da.some((x) => x.block && !x.dort.some(locker) && (m.pause || x.dort.some((s) => FORDERT.test(geebnet(s.description ?? ""))) || x.dort.every((s) => !s.description?.trim() && !s.target)) && (!ebensoLang(m) || harteBeide(x)))) aus.push(`${mengeText(m)} als Pause`);
      // «5 Min zügig gehen» steht als «Gehen» auf der Uhr: ruhig ist erst die Pause.
    } else if ((FORDERT.test(bejaht(worte)) || UEBER_SCHWELLE.test(worte)) && da.every((x) => x.dort.every((s) => locker(s) && !(s.stepType === "interval" && GEHT.test(worte))))) aus.push(`${mengeText(m)} als Belastung`);
  }

  // ── 6. Die Serienpause mitten in der Runde ──
  const trenntRunden = (m: Menge) => DURCHGAENGE.test(t.slice(Math.max(0, m.ab - 45), m.ab).split(/[.;,]\s/).at(-1)!) || DURCHGAENGE.test(/^[^.;,\d]*/.exec(t.slice(m.bis))![0]);
  for (const m of mitZahl.filter(trenntRunden)) {
    // Eine andere, die gleich lang ist, darf darin liegen: «nach dem 60er 2 Min, zwischen den Runden 2–3 Min».
    if (mengen.some((y) => y !== m && !y.frei && y.art === m.art && y.w[0] <= m.w[1] + 0.02 && m.w[0] <= y.w[1] + 0.02 && !trenntRunden(y))) continue;
    const dort = (s: WatchSingleStep) => erholt(s) && trifft(massVon(s), m);
    if (ketten.some((k) => k.block && !dort(k.kinder[k.kinder.length - 1]) && k.kinder.some((s, i) => dort(s) && k.kinder.slice(i + 1).some(last)))) aus.push(`${mengeText(m)} Pause zwischen den Runden`);
  }

  // ── 7. Einmal hinter dem Block statt nach jeder Wiederholung ──
  for (const [i, m] of mengen.entries()) {
    const davor = blockVor(mengen, i);
    if (!davor?.n || davor.n[1] < 2 || davor.frei || m.n || m.frei || m.nach || m.gesamt || m.kopf || !(m.pause || m.eigen === "leicht") || m.lage === "beginn" || (m.lage === "ende" && !m.pause)) continue;
    // «5×3 Min zügig. Danach 3 Min gehen»: das kommt nur einmal.
    if ((m.danach && !m.pause) || trenntRunden(m) || (/[(:]/.test(davor.roh) && !t.slice(davor.bis, m.ab).includes(")"))) continue;
    const da = ketten.findIndex((k, j) => k.block && k.kinder.some((s) => last(s) && trifft(massVon(s), davor)) && !!ketten[j + 1] && !ketten[j + 1].block && locker(ketten[j + 1].kinder[0]) && ketten[j + 1].kinder[0].stepType !== "cooldown" && trifft(massVon(ketten[j + 1].kinder[0]), m));
    if (da < 0) continue;
    const [k, eine] = [ketten[da], ketten[da + 1].kinder[0]];
    if (k.kinder.some((s) => locker(s) && mengen.some((x) => !x.n && !x.frei && trifft(massVon(s), x)))) continue;
    // Kommt danach noch eine Belastung, kann sie zwischen den Bloecken liegen: «3×5 Min zügig, 3 Min Pause, dann 4×1 Min
    // hart». «Mit 3 Min Pause», «/ 3 Min», «(3 Min Pause)» und «je 3 Min» haengen dagegen an der Wiederholung, und hat der
    // Block auf der Uhr gar keine Pause, ist es seine: sonst waeren 3×5 Min einfach 15 Min.
    const haengtDran = JE_WIEDERHOLUNG.test(t.slice(davor.bis, m.ab)) || (k.kinder.every(last) && !davor.ohnePause);
    if (ketten.slice(da + 1).some((x) => x.kinder.some(last)) && !haengtDran) continue;
    // «6×3 Min hart, 2 Min locker, 10 Min auslaufen»: ohne ein Pausenwort entscheidet die geplante Dauer. Haengt die Zeit
    // am Block («… / 2 Min locker»), muss sie klar dagegen sprechen.
    if (!m.pause && (!haengtDran || opts.durationMin)) {
      if (!opts.durationMin || (m.art !== "zeit" && !haengtDran)) continue;
      const angenommen = k.kinder.filter(erholt).reduce((a, s) => a + (s.durationMinutes ?? 0), 0) * k.mal;
      const jedes = opts.gesamtMin - (eine.durationMinutes ?? 0) - angenommen + m.w[0] * k.mal;
      if (m.art === "zeit" && Math.abs(jedes - opts.durationMin) + (haengtDran ? -Math.max(5, opts.durationMin * 0.1) : 1.5) >= Math.abs(opts.gesamtMin - opts.durationMin)) continue;
    }
    aus.push(`${mengeText(m)} nach jeder Wiederholung`);
  }

  // ── 8. Die Pause des anderen Blocks ──
  // «5×3 Min hart mit 2 Min Trab, dann 4×1 Min mit 1 Min Trab», auf der Uhr vertauscht: beide Zahlen stehen da.
  for (const [i, m] of mengen.entries()) {
    const davor = blockVor(mengen, i);
    if (!davor?.n || davor.n[1] < 2 || davor.frei || davor.ohnePause || m.n || m.frei || m.gesamt || m.kopf || m.lage === "beginn" || m.lage === "ende" || !(m.pause || (m.eigen === "leicht" && JE_WIEDERHOLUNG.test(t.slice(davor.bis, m.ab))))) continue;
    if (trenntRunden(m) || (m.nach && (m.nach.serie || m.nach.stelle !== 1 || !m.nach.immer))) continue;
    // Zwei Bloecke mit gleich langen Belastungen lassen sich auf der Uhr nicht zuordnen.
    if (mengen.some((x) => x !== davor && !x.frei && !x.pause && x.art === davor.art && x.w[0] <= davor.w[1] + 0.02 && davor.w[0] <= x.w[1] + 0.02)) continue;
    const falsch = (k: Kette) => {
      const pausen = k.kinder.filter(locker).map(massVon);
      const zusammen = { art: "zeit" as const, mass: pausen.reduce((a, x) => a + (x.art === "zeit" ? x.mass : NaN), 0) };
      return k.block && k.mal > 1 && k.kinder.filter(last).length === 1 && k.kinder.some((s) => last(s) && trifft(massVon(s), davor)) && pausen.length > 0 && !pausen.some((x) => trifft(x, m)) && !trifft(zusammen, m);
    };
    if (ketten.some(falsch)) aus.push(`${mengeText(m)} als Pause bei ${mengeText(davor)}`);
  }

  // ── 9. Reihe statt Runde ──
  for (const [i, m] of mengen.entries()) {
    if (!m.n || m.n[1] < 2 || m.frei || m.gesamt || m.kopf || m.ohnePause) continue;
    const reihe: Menge[] = [];
    for (const y of mengen.slice(i + 1)) {
      if (y.n || y.frei || y.gesamt || y.kopf || y.rand != null || y.lage === "beginn" || y.lage === "ende" || NICHT_MEHR_DABEI.test(t.slice((reihe.at(-1) ?? m).bis, y.ab)) || /^[^.;,\d]*(?<![a-z])(?:dazwischen|zwischen)(?![a-z])/.test(t.slice(y.bis))) break;
      reihe.push(y);
    }
    const dabei = reihe.slice(0, reihe.findLastIndex(leicht) + 1);
    const [ruhe, harte] = [dabei.at(-1), dabei.filter((y) => !leicht(y))];
    // «3×5 Min zügig, 10 Min steady, 5 Min locker.»: am Ende des Textes ist es eher das Auslaufen.
    if (!ruhe || !harte.length || (!ruhe.pause && ruhe.art === "zeit" && ruhe.w[0] >= 5 && ruhe === mengen.at(-1))) continue;
    const ihr = ketten.filter((k) => k.block && k.mal >= m.n![0] && k.mal <= m.n![1] && k.kinder.some((s) => last(s) && trifft(massVon(s), m)));
    if (!ihr.length) continue;
    const alsRunde = ihr.some((k) => k.kinder.filter(last).length > 1);
    if (!leicht(dabei[0])) {
      // Der Block hat keine eigene Pause: die am Schluss der Reihe ist seine, und dann steht sie nicht noch einmal danach.
      const [drin, danach] = [ihr, ketten.filter((k) => !k.block)].map((wo) => wo.some((k) => k.kinder.some((s) => locker(s) && s.stepType !== "cooldown" && s.stepType !== "warmup" && trifft(massVon(s), ruhe))));
      // «3×(5 Min zügig + 3 Min hart), 2 Min locker»: hinter der Klammer entscheidet Regel 7. Eine lange Zeit kann auch ein Teil sein.
      const offen = (m.roh.includes("(") && t.slice(m.bis, ruhe.ab).includes(")")) || (!ruhe.pause && ruhe.art === "zeit" && ruhe.w[0] > 5);
      if (alsRunde ? !drin && !offen : !drin || danach) aus.push(`${mengeText(ruhe)} Pause nach jeder Runde mit ${mengeText(harte[0])}`);
      continue;
    }
    // «3×5 Min zügig, 1 Min Trab, 3 Min hart, 2 Min Trab»: hier entscheidet die geplante Dauer.
    if (!opts.durationMin || m.n[0] !== m.n[1] || dabei.some((y) => y.art !== "zeit")) continue;
    const dazu = (m.n[0] - 1) * dabei.slice(1).reduce((a, y) => a + y.w[0], 0);
    const [so, anders] = [Math.abs(opts.gesamtMin - opts.durationMin), Math.abs(opts.gesamtMin + (alsRunde ? -dazu : dazu) - opts.durationMin)];
    if (anders + 1.5 < so && anders <= Math.max(3, opts.durationMin * 0.08)) aus.push(alsRunde ? `${mengeText(harte[0])} nur einmal` : `${mengeText(harte[0])} in jeder Runde`);
  }

  // ── 10. Zwischen allen ──
  // «4, 3, 2, 1 Min hart, je 2 Min locker», «5×8 Min hart, je Block drei Surges à 30 s, dazwischen 90 s locker», «3×12 Min
  // (3×(3 Min, 1 Min)), dazwischen 2 Min Trab»: die Pause steht oft genug da, und nicht nur einmal am Schluss.
  // «4 Runden: 1 km zügig, 200 m schnell, 2 Min Trab»: der Trab schliesst jede Runde ab.
  const getrennt: { oft: number; letzter: Menge; was: string; schliesst?: true }[] = [
    ...(opts.gruppen ?? []).flatMap((g) => (g.n[0] > 1 && !g.teile.some((m) => m.ohnePause || m.n || leicht(m)) ? [{ oft: g.n[0], letzter: g.teile[g.teile.length - 1], was: "nach jeder Runde", schliesst: true as const }] : [])),
    ...(opts.reihen ?? []).map((r) => ({ oft: r.length, letzter: r[r.length - 1], was: "zwischen allen Stufen" })),
    ...(opts.huellen ?? []).flatMap((h) => (h.ganz.n && !h.ganz.ohnePause ? [{ oft: h.ganz.n[0], letzter: h.teile[h.teile.length - 1], was: `zwischen den ${mengeText(h.ganz)}` }] : [])),
    ...mengen.flatMap((innen, i) => {
      const ganz = innen.n && !innen.frei ? blockVor(mengen, i) : undefined;
      const drin = !!ganz?.n && !ganz.frei && !ganz.ohnePause && innen.art === ganz.art && innen.w[1] < ganz.w[0] && JE_BLOCK.test(t.slice(ganz.bis, innen.ab));
      return drin ? [{ oft: ganz!.n![0], letzter: innen, was: `zwischen den ${mengeText(ganz!)}` }] : [];
    }),
  ];
  for (const { oft, letzter, was, schliesst } of getrennt) {
    // «… im 10-km-Tempo, dazwischen je 2 Min Trab»: die Strecke im Tempo ist kein Teil.
    const p = mengen.slice(mengen.indexOf(letzter) + 1).find((m) => !m.frei);
    if (!p || p.n || p.gesamt || p.kopf || p.eigen === "hart" || p.lage === "beginn" || (p.lage === "ende" && !p.pause)) continue;
    const vor = t.slice(letzter.bis, p.ab);
    const imSatz = !!schliesst && leicht(p) && p.w[1] < 5 && !NICHT_MEHR_DABEI.test(vor);
    if (!imSatz && !JE_WIEDERHOLUNG.test(vor) && !DAZWISCHEN.test(vor) && !/^[^.;,\d]*(?<![a-z])dazwischen(?![a-z])/.test(t.slice(p.bis))) continue;
    // Eine Pause trennt nur, wenn danach noch ein Teil kommt. Auch eine Pyramide ganz in Ruhe hat ihre Stufen.
    const teil = (s: WatchSingleStep) => last(s) || (s.stepType === "interval" && trifft(massVon(s), letzter));
    // 50 m und 30 s sind beide kurz, und doch ist das eine nie die Pause aus dem Text.
    const istSie = (s: WatchSingleStep) => locker(s) && s.stepType !== "cooldown" && s.stepType !== "warmup" && massVon(s).art === p.art && trifft(massVon(s), p);
    const da = ketten.reduce((a, k, x) => {
      const folgt = ketten.slice(x + 1).some((y) => y.kinder.some(teil));
      return k.kinder.reduce((b, s, y) => b + (istSie(s) ? k.mal - (folgt || k.kinder.slice(y + 1).some(teil) ? 0 : 1) : 0), a);
    }, 0);
    if (da < oft - 1) aus.push(`${mengeText(p)} Pause ${was}`);
  }

  const kurz = (m: Menge): boolean => (m.art === "zeit" ? m.w[0] <= 5 : m.w[0] <= 400);
  /** «3×30 s Steigerungen, 5 Min rollen»: so lang ruht niemand nach dreissig Sekunden, das kommt einmal danach. */
  const zuLang = (m: Menge, block: Menge): boolean => m.art === "zeit" && m.w[0] > (block.art === "zeit" ? Math.max(3, block.w[0] * 1.5) : 4);

  // ── 12. Ein Wort, das hier niemand kennt ──
  // «5×3 Min hart mit 2 Min Zuckeln»: hinter «mit», «je» oder einem Schraegstrich gehoert es zu jeder Wiederholung, was
  // immer es heisst. Hinter einem Komma ist es eher die Pause als ein eigener Teil, wenn die Pause auf der Uhr erfunden ist.
  for (const [i, m] of mengen.entries()) {
    const davor = blockVor(mengen, i);
    if (!davor?.n || davor.n[1] < 2 || davor.frei || davor.ohnePause || m.n || m.frei || m.nach || m.gesamt || m.kopf || m.pause || m.eigen || m.rand != null || m.lage === "beginn" || m.lage === "ende" || trenntRunden(m)) continue;
    if (/[(:]/.test(davor.roh) || FORDERT.test(bejaht(ihreWorte(m))) || !/[a-z]{3}/.test(ihreWorte(m))) continue;
    const ihr = ketten.filter((k) => k.block && k.mal > 1 && k.kinder.some((s) => last(s) && trifft(massVon(s), davor)));
    const wieDieLast = trifft({ art: davor.art, mass: davor.w[0] }, m);
    const drin = (k: Kette) => k.kinder.filter((s) => trifft(massVon(s), m)).length > (wieDieLast ? 1 : 0);
    if (!ihr.length) continue;
    if (JE_WIEDERHOLUNG.test(t.slice(davor.bis, m.ab))) {
      if (!ihr.some(drin)) aus.push(`${mengeText(m)} in jeder Wiederholung`);
      continue;
    }
    const erfunden = (k: Kette) => k.kinder.some((s) => locker(s) && !mengen.some((x) => x !== m && x !== davor && !x.frei && trifft(massVon(s), x)));
    const allein = ketten.some((k) => !k.block && k.kinder.some((s) => s.stepType !== "warmup" && s.stepType !== "cooldown" && trifft(massVon(s), m)));
    if (kurz(m) && !zuLang(m, davor) && allein && ihr.every(erfunden) && !EIGENER_TEIL.test(ihreWorte(m))) aus.push(`${mengeText(m)} nach jeder Wiederholung`);
  }

  // ── 13. Erfunden statt gelesen ──
  // «5×3 Min hart. 2 Min Trab. 10 Min auslaufen.»: im Block läge eine Pause, die niemand nennt, und die genannte käme danach
  // einmal. «Danach 2 Min Trab», «mit Gehpause. 2 Min locker» und «5 Min locker» ganz am Schluss dürfen das sagen.
  for (const [i, m] of mengen.entries()) {
    const davor = blockVor(mengen, i);
    if (!davor?.n || davor.n[1] < 2 || davor.frei || davor.ohnePause || !(m.pause || m.eigen === "leicht") || !kurz(m) || zuLang(m, davor) || m.n || m.frei || m.gesamt || m.kopf || m.danach || m === mengen.at(-1) || m.rand === "nie" || m.lage === "beginn" || m.lage === "ende" || trenntRunden(m)) continue;
    if ((m.nach && (m.nach.serie || m.nach.stelle !== 1 || !m.nach.immer)) || /[(:]/.test(davor.roh) || GENANNT.test(t.slice(davor.bis, m.ab))) continue;
    const seine = (s: WatchSingleStep) => last(s) && trifft(massVon(s), davor);
    const j = ketten.findLastIndex((k) => k.block && k.mal > 1 && k.kinder.some(seine));
    const [folgt, ...rest] = ketten[j + 1]?.block === false ? ketten[j + 1].kinder : [];
    if (j < 0 || !folgt || !locker(folgt) || folgt.stepType === "cooldown" || !trifft(massVon(folgt), m) || rest.some(seine)) continue;
    const pausen = ketten[j].kinder.filter(locker);
    if (pausen.length && !pausen.some((s) => mengen.some((x) => x !== m && x !== davor && !x.frei && trifft(massVon(s), x)))) aus.push(`${mengeText(m)} nach jeder Wiederholung`);
  }

  // ── 14. In jedem Block ──
  // Fehlen sie ganz, meldet es der Vergleich der Zahlen. Hier sind sie da, aber zu selten.
  for (const [i, innen] of mengen.entries()) {
    const ganz = innen.n && !innen.frei ? blockVor(mengen, i) : undefined;
    if (!ganz?.n || ganz.frei || ganz.n[0] < 2 || !IN_JEDEM.test(t.slice(ganz.bis, innen.ab))) continue;
    const oft = ketten.reduce((a, k) => a + k.mal * k.kinder.filter((s) => trifft(massVon(s), innen)).length, 0);
    if (oft > 0 && oft < ganz.n[0] * innen.n![0]) aus.push(`${mengeText(innen)} in jedem Block von ${mengeText(ganz)}`);
  }

  // ── 11. Gar keine Pause ──
  // «4×3 Min hart, 10 Min steady»: der Text nennt keine, und doch sind es nicht zwölf Minuten am Stück.
  // «5 Stufen à 5 Min, jede 20 W mehr»: Stufen folgen aufeinander.
  if (!mengen.some((m) => m.ohnePause) && !STUFEN.test(t))
    for (const k of ketten) {
      if (!k.block || k.mal < 2 || k.kinder.length > 1 || !last(k.kinder[0])) continue;
      const seine = bloecke.find((m) => m.n && trifft(massVon(k.kinder[0]), m));
      aus.push(`Pause zwischen den ${seine ? mengeText(seine) : `${k.mal} Wiederholungen`}`);
    }

  // ── 1. Genannt, aber nirgends da ──
  for (const m of bloecke.filter((x) => x.n && x.n[1] > 1 && !x.ohnePause && !gemessen.includes(x))) {
    // Bis zum naechsten Teil, hoechstens bis ans Ende des naechsten Satzes.
    const bis = Math.min(mengen.find((x) => x.ab > m.bis && !x.frei)?.ab ?? t.length, satzEnde(t, m.satzBis + 1));
    const text = t.slice(m.bis, bis);
    const stelle = GENANNT.exec(text);
    if (!stelle || OHNE.test(text.slice(Math.max(0, stelle.index - 25), stelle.index + stelle[0].length))) continue;
    // Gehoert zur Pause eine Zahl, zaehlt sie die Gegenprobe selbst.
    if (mitZahl.some((x) => x.ab >= m.bis && x.ab <= bis + 1)) continue;
    const ihre = mit(m).filter((k) => k.block && k.mal > 1);
    if (ihre.length && ihre.every((k) => k.kinder.every((s) => last(s)))) aus.push(`Pause zwischen den ${mengeText(m)}`);
  }
  return [...new Set(aus)];
}
