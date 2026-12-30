// Welche Zeit im Plantext ist kein Teil der Einheit? (R-135, 29.12.2026)
//
// ── DER ANLASS ───────────────────────────────────────────────────────────────
// «10 Min einlaufen, 5×4 Min hart, dazwischen 2 Min Trab, 10 Min auslaufen. Davon 20 Min hart.» Der letzte Satz
// fasst zusammen, und der Erbauer machte daraus einen eigenen Schritt: 20 Minuten hart, direkt vor dem Auslaufen.
// Dasselbe mit «Danach 10 Min duschen», «Der Anstieg ist 4 Min lang» und «Plane 50 Min ein».
//
// Vier Regeln:
//  1. Eine Zeit so lang wie die Arbeit der Bloecke, die zusammenfasst («davon», «also») oder ausserhalb des Ablaufs
//     steht, ist deren Summe.
//  2. Eine Zeit in einem eigenen Satz, ohne ein Wort dazu, was zu tun ist («Der Anstieg ist 4 Min lang»), wird nie
//     ein Schritt. Der Rest gilt nur, wenn die geplante Dauer mit ihm aufgeht, sonst liest das Modell. Aufgereiht («Zum
//     Schluss 5 Min zuckeln») ist es ein Teil, den hier niemand versteht: dann baut der Code nichts.
//  3. Lockeres vor dem Einlaufen oder nach dem Auslaufen («Danach 5 Min gehen») kommt genau dorthin.
//  4. Liegt ein Teil in einem anderen («in der Mitte 10 Min zügig»), baut der Code nichts: wo genau, waere geraten.
// Was sonst sagt, was zu tun ist, faellt nie weg.
//
// Rein, ohne Datenbank.

import { rx } from "./bauplanLesen";
import { istHart, klarVon, LOCKER, nah, zeit, type Stueck } from "./bauplanRollen";

/** «davon 20 Min hart», «das macht 24 Min an der Schwelle», «so kommst du auf 30 Min»: es rechnet zusammen. */
const FASST_ZUSAMMEN = rx("(?<![a-z])(?:davon|darin|also|das sind|sind das|macht|ergibt|ergeben|zusammen|insgesamt|gesamt|total|summe|netto|reine[rns]?|kommst|kommen|sammelst|sammeln|[a-z]*anteil|[a-z]*zeit|qualität|belastung|arbeit)(?![a-z])");
/** «Danach 5 Min gehen», «Zuerst 5 Min gehen»: es reiht auf. */
export const REIHT_AUF = rx("(?<![a-z])(?:dann|danach|anschliessend|abschliessend|nachher|noch|zum (?:schluss|abschluss)|am (?:schluss|ende)|zuerst|zunächst|erst|vorher|davor|vorab)(?![a-z])");
const DANACH = rx("(?<![a-z])(?:dann|danach|anschliessend|nachher)(?![a-z])");
/** «Falls es nicht geht, 20 Min locker laufen», «wer mag, hängt 10 Min an»: nur unter einer Bedingung. */
const BEDINGT = rx("(?<![a-z])(?:falls|wenn|sonst|wer|bei|statt|oder|kannst|darfst|optional)(?![a-z])");
/** «darin 10 Min zügig», «davon 10 Min zügig»: ein Teil in einem anderen. */
const INNEN = rx("(?<![a-z])(?:davon|darin|dabei|drin|mittendrin)(?![a-z])");
/** «10 Min zügig in der Mitte»: das kann auch dahinter stehen. */
const MITTE = rx("(?<![a-z])(?:mittendrin|(?:in der|zur|etwa) (?:mitte|halbzeit))(?![a-z])");
/** Hinter dem Auslaufen genannt, aber mit einem Platz im Ablauf: «Vor den Wiederholungen 15 Min locker», «Nach 20 Min …». */
const MIT_PLATZ = rx("(?<![a-z])(?:zwischen[a-z]*|nach [\\d§]|vor (?:den|jeder|jedem)|im hauptteil)");

export type Zuteilung = {
  /** Die Stuecke des Ablaufs, ohne Zusammenfassungen und Ratschlaege. */
  ablauf: Stueck[];
  /** Lockeres davor oder danach, das aufgereiht ist: ein Schritt, ausser die geplante Dauer widerspricht. */
  dazu: Stueck[];
  /** Lockeres davor oder danach ohne solches Wort: nur ein Schritt, wenn die geplante Dauer es sagt. */
  vielleicht: Stueck[];
  /** Im Ablauf, aber ob es dazugehoert oder zusammenfasst, entscheidet die geplante Dauer. */
  fraglich: Stueck[];
  /** Eine Zeit, von der niemand sagt, was in ihr zu tun ist, allein in ihrem Satz oder ausserhalb des Ablaufs (`rand`): nie ein Schritt. */
  stumm: Stueck[];
  /** «Danach nochmals 15 Min zügig», hinter dem Auslaufen: im Ablauf, aber nur, wenn die geplante Dauer dazu passt. */
  spaeter: Stueck[];
  /** Liegt in einem anderen Teil: wo genau, sagt der Text nicht in Zahlen. */
  innen: Stueck[];
};

const hauptteil = (x: Stueck): boolean => !x.fremd && (x.art === "block" || x.art === "teil");

/** Minuten im harten Teil, unten und oben: «4–5×5 Min» sind 20 bis 25. */
function arbeitVon(stuecke: Stueck[]): [number, number] {
  let [von, bis] = [0, 0];
  for (const x of stuecke) {
    const m = zeit(x.mass);
    if (!m || !hauptteil(x) || (x.art === "teil" && LOCKER.test(klarVon(x)))) continue;
    const dazu = x.wechsel.reduce((a, w) => a + (zeit(w.mass)?.[1] ?? 0), 0);
    von += (x.n?.[0] ?? 1) * (x.serien?.[0] ?? 1) * m[0];
    bis += (x.n?.[1] ?? 1) * (x.serien?.[1] ?? 1) * (m[1] + dazu);
  }
  return [von, bis];
}

/**
 * Teilt die Stuecke auf. `sagtWas`: nennt der Text zu diesem Stueck, was in der Zeit zu tun ist? Die Wortliste dafuer
 * hat der Aufbau (lib/uhr/bauplanAusdauer.ts). `anlauf`: «Nach 25 Min Laufen 5×1 Min zügig» sagt neben «45 Min locker»,
 * wann der Block kommt, und ist kein eigener Teil.
 */
export function nebenbei(stuecke: Stueck[], dauer: number | null, sagtWas: (x: Stueck) => boolean, anlauf: (x: Stueck) => boolean = () => false): Zuteilung {
  const aus: Zuteilung = { ablauf: [], dazu: [], vielleicht: [], fraglich: [], stumm: [], spaeter: [], innen: [] };
  const einlaufen = stuecke.findIndex((x) => x.art === "auf" && x.mass);
  const auslaufen = stuecke.findIndex((x) => x.art === "aus" && x.mass);
  const zuEnde = auslaufen >= 0 && stuecke.slice(0, auslaufen).some(hauptteil);
  const faengtAn = einlaufen >= 0 && stuecke.slice(einlaufen + 1, auslaufen > einlaufen ? auslaufen : undefined).some(hauptteil);
  const minuten = (x: Stueck): number | null => zeit(x.mass)?.[1] ?? null;
  /** «90 Min Rad. 15 Min einrollen, …»: so lang wie geplant ist die ganze Einheit, dafuer hat der Aufbau eigene Regeln. */
  const wieGeplant = (x: Stueck): boolean => !!dauer && minuten(x) != null && nah(minuten(x)!, dauer, 0.06, 2);

  for (const [i, x] of stuecke.entries()) {
    if (x.art !== "teil" || x.n || x.fremd || !x.mass || wieGeplant(x) || !stuecke.some((y) => y !== x && hauptteil(y))) {
      aus.ablauf.push(x);
      continue;
    }
    const min = minuten(x);
    /** Der Satzteil mit der Zeit, und der davor, wenn er keine nennt. */
    const eigen = `${x.davor ?? ""} ${x.texte[0]?.klar ?? ""}`;
    const klar = `${x.davor ?? ""} ${klarVon(x)}`;
    const leicht = min != null && LOCKER.test(klar) && !istHart(klar);
    const danach = zuEnde && i > auslaufen;
    const davor = faengtAn && i < einlaufen && (leicht || x.satz < stuecke[einlaufen].satz);
    // Die Bloecke zaehlen ueberall, ein einzelner Teil nur, wenn er im Ablauf steht.
    const imAblauf = (y: Stueck): boolean => (davor ? stuecke.indexOf(y) > einlaufen : aus.ablauf.includes(y) && !aus.fraglich.includes(y));
    const arbeit = arbeitVon(stuecke.filter((y) => y !== x && (y.art === "block" || imAblauf(y))));
    const istSumme = min != null && !LOCKER.test(klar) && arbeit[1] > 0 && min >= arbeit[0] * 0.94 - 0.5 && min <= arbeit[1] * 1.06 + 0.5;
    if (istSumme && (danach || davor || FASST_ZUSAMMEN.test(klar))) continue;

    if (danach || davor) {
      if (BEDINGT.test(eigen)) continue;
      if (!sagtWas(x)) aus.stumm.push({ ...x, rand: danach ? "nach" : "vor" });
      else if (INNEN.test(eigen) || MITTE.test(klar) || MIT_PLATZ.test(eigen)) aus.innen.push(x);
      else if (leicht) (REIHT_AUF.test(eigen) || x.satz === stuecke[danach ? auslaufen : einlaufen].satz ? aus.dazu : aus.vielleicht).push({ ...x, rand: danach ? "nach" : "vor" });
      else {
        aus.spaeter.push(x);
        aus.ablauf.push(x);
      }
      continue;
    }
    // «50 Min locker. Danach 5 Min gehen»: neben dem, was schon die ganze Einheit ist.
    const ganzes = stuecke.findIndex((y) => y !== x && y.art === "teil" && wieGeplant(y));
    if (ganzes >= 0 && leicht && i > ganzes && DANACH.test(eigen) && !stuecke.slice(ganzes + 1).some((y) => y !== x)) {
      aus.dazu.push({ ...x, rand: "nach" });
      continue;
    }
    // Nur neben einem Teil, in dem es liegen kann.
    if ((INNEN.test(eigen) || MITTE.test(klar)) && aus.ablauf.some((y) => y.art === "teil" && (minuten(y) ?? 0) > (min ?? 0))) {
      aus.innen.push(x);
      continue;
    }
    // Allein in seinem Satz, oder neben einer Zeit, die schon die ganze Einheit ist («50 Min locker, starte um …»).
    const steheAllein = !stuecke.some((y) => y !== x && y.satz === x.satz && (aus.ablauf.includes(y) || stuecke.indexOf(y) > i));
    if (steheAllein && !sagtWas(x)) {
      aus.stumm.push(x);
      continue;
    }
    const imTraeger = anlauf(x) && aus.ablauf.some((y) => y.art === "teil" && (minuten(y) ?? 0) > (min ?? 0));
    if ((steheAllein || ganzes >= 0 || imTraeger) && (istSumme || !sagtWas(x))) aus.fraglich.push(x);
    aus.ablauf.push(x);
  }
  return aus;
}
