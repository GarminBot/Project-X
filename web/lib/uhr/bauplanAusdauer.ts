// Die Uhr-Schritte einer Ausdauer-Einheit, vom Code aus dem Plantext gebaut (R-135, 25.12.2026).
//
// ── DER ANLASS ──────────────────────────────────────────────────────────────
// Bis zum 25.12.2026 machte ein Sprachmodell aus jeder Beschreibung die Schrittfolge. In den
// gespeicherten Folgen standen Steigerungen ueber 0.1 m, Antritte mit Grundlagen-Watt, vier
// Kadenz-Bloecke als ein Schritt von 28 Minuten und Uebungen, die nie im Plan standen. Jede Pruefung
// danach fing einen Teil davon ab, keine den Rest. Was der Text sagt, kann der Code lesen.
//
// ── WIE ─────────────────────────────────────────────────────────────────────
// lib/uhr/bauplanLesen.ts findet die Mengenangaben, lib/uhr/bauplanRollen.ts gibt jeder ihre Rolle
// (Einlaufen, Block, Pause, Steigerung, Grundlage …), hier entsteht die Schrittfolge. Die geplante Dauer
// der Planzeile entscheidet, was offen bleibt: ist «60 Min locker» die ganze Einheit oder der Teil davor?
// Zahlen aus dem Text bleiben, wie sie dastehen. Ergaenzt wird nur, was der Text offenlaesst (Ein- und
// Auslaufen ohne Dauer, freie Pausen, die Grundlage um die Bloecke herum).
//
// Passt etwas nicht zusammen (eine Zahl ohne Erklaerung, eine Summe weit weg von der geplanten Dauer),
// gibt es KEINE Schrittfolge und einen Grund. Geraten wird nie: dann baut wie bisher das Modell, mit
// denselben Pruefungen danach (lib/watchStepGen.ts).
//
// Rein, ohne Datenbank.

import type { WatchRepeatStep, WatchSingleStep, WatchSport, WatchStep, WatchStepTarget } from "@/db/schema";
import type { ZielAngabe } from "../fuehrendeVorgabe";
import { nenntKadenz, type KadenzStelle } from "../kadenz";
import { STARTWERTE } from "../startwerte";
import { schwellenFuer } from "./abbildung";
import type { Bauplan, BauplanEingabe } from "./bauplan";
import { bejaht, gleichLang, leseText, loseWiederholung, rx, type Angabe, type Mass, type Satzteil, type Spanne } from "./bauplanLesen";
import { formen, leichter } from "./bauplanFormen";
import { nebenbei, REIHT_AUF } from "./bauplanNebenbei";
import { messePausen } from "./bauplanPausen";
import { mengenImText, type Menge } from "./gegenprobe";
import type { Platz } from "./platz";
import { EIN_UND_AUS, gleich, istHart, klarVon, wortlaut, KURZER_REIZ, LAENGSTE_LOCKERE_PAUSE, LOCKER, nah, ruhigerAls, sammle, SPRINT, ueberGrundlage, zeit, type Art, type Sammlung, type Stueck, type Text } from "./bauplanRollen";
import { geschaetzteMinuten } from "./strukturPruefung";

// ── Zielwerte ───────────────────────────────────────────────────────────────

/** Einzelne Zahl als enges Band, Obergrenze als Band darunter: ein Ziel braucht auf der Uhr zwei Grenzen. */
const BAND = STARTWERTE.uhrSchritte.band;
const STRECKE_NEBEN_BLOECKEN = "Strecke neben Blöcken";

function zielAus(angaben: ZielAngabe[], e: BauplanEingabe): WatchStepTarget | undefined {
  if (e.fuehrt === "gefuehl") return undefined;
  const offen = angaben.filter((a) => !a.kontrolle && !a.abbruch && (!e.fuehrt || a.groesse === e.fuehrt));
  // «110 % FTP (275 W)»: die Watt daneben sind schon ausgerechnet, und sie liest der Athlet.
  const erste = offen.find((a) => a.groesse === offen[0].groesse && !/%/.test(a.roh) && a.ab - offen[0].bisStelle < 12) ?? offen[0];
  if (!erste) return undefined;
  const sw = schwellenFuer(e.sport, e.schwellen);
  const prozent = /%/.test(erste.roh);
  if (prozent && !sw.watt) return undefined;
  const f = prozent ? sw.watt! / 100 : 1;
  const [von, bis] = [erste.von == null ? null : erste.von * f, erste.bis == null ? null : erste.bis * f];
  if (erste.groesse === "tempo") {
    if (von == null || bis == null) return undefined;
    const [a, b] = von === bis ? [von - BAND.tempoSek, bis + BAND.tempoSek] : [von, bis];
    return { type: "pace", min: a / 60, max: b / 60 };
  }
  const type = erste.groesse === "puls" ? "heart_rate" : "power";
  const rund = (min: number, max: number): WatchStepTarget => ({ type, min: Math.round(min), max: Math.round(max) });
  if (von != null && bis != null) {
    if (von !== bis) return rund(von, bis);
    return type === "power" ? rund(von * (1 - BAND.watt), von * (1 + BAND.watt)) : rund(von - BAND.puls, von + BAND.puls);
  }
  if (bis != null) return rund(bis * (1 - (type === "power" ? BAND.deckelWatt : BAND.deckelPuls)), bis);
  return undefined;
}

// ── Beschriftung ────────────────────────────────────────────────────────────

const SPIEL = rx("fahrtspiel|fartlek|laufspiel|wechselnde[mnrs]? tempo|tempo wechselt");
/** Was an einem Schritt stehen kann — nur diese Worte, und nur, wenn der Text sie nennt. */
const WORTE: [RegExp, string][] = [
  [rx("over-?\\s?unders?"), "Over-Under"],
  [rx("unter (?:der|deiner|dem|deinem) schwell|sub-?\\s?schwell"), "Knapp unter der Schwelle"],
  [rx("über (?:der|deiner|die|dem|deinem) schwell|über lt§|(?:über|supra)-?schwell"), "Über der Schwelle"],
  [rx("schwelle|(?<![a-z])lt§"), "An der Schwelle"],
  [rx("vo§ ?max"), "VO2max"],
  [rx("sweet ?-?spot"), "Sweet Spot"],
  [rx("(?<!halb-?)marathon-?(?:tempo|pace)"), "Marathontempo"],
  [rx("halbmarathon-?(?:tempo|pace)|hm-(?:tempo|pace)"), "Halbmarathontempo"],
  [rx("renntempo|wettkampftempo|race ?pace"), "Renntempo"],
  [rx("zeitfahren"), "Zeitfahren"],
  [rx("feldtest"), "Feldtest"],
  // «dann 20 Min Test: so schnell du …», aber nicht «Zonen aus dem Test vom 15.10.» und nicht «Talk-Test».
  [rx("(?:min(?:uten)?|km|(?<![a-z])ftp)[ -]*test(?![a-z])|testblock|(?:zeit|test)lauf(?![a-z])|^[\\s,;]*test\\s*[:(]"), "Test"],
  [rx("bergauf|hügelan|am berg|im anstieg|steil"), "Bergauf"],
  [rx("all-?out|alles geben|vollgas|(?<![a-z])maximal(?! (?:[\\d§]|aerob))"), "Maximal"],
  // «Der Z2-Deckel gilt hart» meint streng, nicht anstrengend.
  [rx("(?<![a-z])(?<!(?:deckel|grenze|gilt|gelten|bleibt|limit) )hart(?:e|es|en)?(?![a-z]| (?:einhalten|begrenz|gedeckelt|gilt|bleibt))"), "Hart"],
  [rx("(?<![a-z])zügig[a-z]*\\s+(?:gehen|gehtempo)"), "Zügig gehen"],
  [rx("(?<![a-z])zügig(?!er|[a-z]*\\s+geh)"), "Zügig"],
  [rx("(?<![a-z])(?:flott(?!er)|locker-schnell)"), "Flott"],
  // «15 Min Tempo bei 4:50–5:00/km», aber nicht «24 Min Tempo nach Gefühl» und nicht «40 Min Tempo 6:10/km».
  [rx("tempo-?(?:dauer)?(?:lauf|block|blöck|abschnitt|teil|einheit)|(?<![a-z])tdl(?![a-z])|(?:min(?:uten)?|km) tempo(?=\\s*(?:[,.;:)]|$|bei |mit (?:je |\\d)|@))"), "Tempo"],
  // «1 Min schnell», nicht «so schnell du kannst» oder «nicht zu schnell».
  [rx("(?<![a-z])normal(?:e[mns]?)?(?: (?:tempo|gehtempo|schritttempo|gehen))?[\\s.,;)]*$"), "Normal"],
  [rx("(?<![a-z])hohe[mnrs]? tempo(?![a-z])|(?<![a-z-])(?<!(?:so|zu|wie) )schnell(?![a-z]|\\s+(?:genug|wie|du|start|angeh|beginn|los))"), "Schnell"],
  // «4 Min an der Schwelle, direkt danach 2 Min schneller»: schneller als der Teil davor.
  [rx("(?<![a-z])(?<!(?:etwas|leicht|wenig|bisschen|minim|nicht|immer|jeweils|zu [a-z]+) )(?:schneller|härter)(?![a-z]|\\s+(?:werden|wirst|wird|als\\s+(?:die|der|das)\\s+(?:vorige|vorherige|letzte|davor|erste)))"), "Schneller"],
  [rx("(?<![a-z])moderat|(?<![a-z])(?<!im )mittel(?:hart|schnell)?(?![a-z-])|(?<![a-z])mittlere[mnrs]? (?:intensität|tempo|belastung|anstrengung)"), "Moderat"],
  [rx("hohe[rn]? (?:kadenz|trittfrequenz)|schnelle[rn]? beine"), "Schnelle Beine"],
  [rx("kurze[rn]?,? (?:und )?schnelle[rn]? schritte"), "Kurze, schnelle Schritte"],
  [rx("kurze[rn]?,? (?:und )?leichte[rn]? schritte"), "Kurze, leichte Schritte"],
  [rx("(?:niedrige|tiefe)[rn]? (?:kadenz|trittfrequenz)|kraftausdauer"), "Schwerer Gang"],
  // «…, dabei steigern bis 5:00/km», aber nicht «wir steigern Richtung Marathon-Umfang».
  [rx("progressiv|crescendo|(?<![a-z])(?<!(?:nicht|nie|wir) )steiger(?:n|nd|st|t)(?![a-z])(?![^.;]*(?:umfang|woche|kilometer|volumen))"), "Steigernd"],
  [rx("lauf-?abc"), "Lauf-ABC"],
  [rx("drills?(?![a-z])|technik"), "Technik"],
  [rx("(?<![a-z])(?:stretching|dehnen|mobil)"), "Dehnen"],
  [rx("(?<![a-z])(?:steady|gleichmässig)"), "Gleichmässig"],
  [rx("(?<![a-z])(?:locker|leicht(?! (?:über|supra|unter|an|hüg|well|schnell|erhöht|zügig))|ruhig|grundlage)"), "Locker"],
  [SPIEL, "Fahrtspiel"],
];
/**
 * Streng, aber keines der Worte oben: es kommt woertlich auf die Uhr. Bis zum 30.12.2026 hiessen solche Teile «Locker», von
 * «30 Min in Z3» bis «30 Min zügiger Dauerlauf». «Etwas zügiger» steht weiter unten.
 */
const STRENG = rx(
  "(?<![a-z])(?:(?<!weniger )(?:intensiv|fordernd|kräftig|knackig|stramm|forsch)(?:e[mnrs]?)?|druckvoll|anstrengend|submaximal|threshold|comfortably hard|mit druck|am (?:limit|anschlag)|im (?:grenz|tempo|entwicklungs)bereich|im (?:wettkampf|renn)gefühl|(?:über|ausserhalb) der komfortzone|zonehart|ga ?2|(?:z|zone) ?[3-7](?:\\s*-\\s*(?:z|zone)?\\s*[3-7])?(?!\\d))(?![a-z])" +
    "|(?<![a-z])(?<!(?:etwas|leicht|wenig|bisschen|minim|immer|jeweils|mal|wird|werden|zu [a-z]+|jede[rsmn]? [a-z]+) )(?:zügig|flott)(?=er(?![a-z]|\\s+(?:geh|spazier|wander|schritt|trittfrequenz|kadenz|beine|als|werden|wird)))",
);
/** «20 Min in Z3, Schultern locker»: was bei der Zeit steht, gilt, das «locker» daneben nicht. */
function strenges(texte: Text[], worte: string[]): string | null {
  if (worte.some((w) => w !== "Locker")) return null;
  const t = (worte.length ? texte.slice(0, 1) : texte).find((x) => STRENG.test(x.klar) && !LOCKER.test(x.klar) && !ETWAS.test(x.klar));
  const m = t && STRENG.exec(gleichLang(t.roh));
  if (!m) return null;
  const wort = t.roh.slice(m.index, m.index + m[0].length).trim().replace(/ß/g, "ss");
  // «20 Min mit kräftigem Tritt»: gebeugt steht es nie allein.
  if (/[a-zäöü]em$/.test(wort) && woertlich([t])) return woertlich([t])!;
  return wort.slice(0, 1).toUpperCase() + wort.slice(1);
}
/** «4–5 Abschnitte von 2 Min etwas flotter» in einem lockeren Lauf: nicht hart, aber auch nicht «Locker» wie der Rest. */
// «Von Wiederholung zu Wiederholung etwas schneller» sagt, wie sie sich steigern, nicht wie schnell sie sind.
const ETWAS = rx("(?<![a-z])(?<!(?:jede[rs]?|jeweils|immer|nach und nach|zu (?!beginn)[a-z]+) )(?:etwas|leicht|ein wenig|ein bisschen|minim)\\s+(?:flotter|zügiger|schneller)(?!\\s+als\\s+(?:die|der|das)\\s+(?:vorige|vorherige|letzte|davor|erste))");
const SCHNELLER = rx("(?<![a-z])(?:schneller|zügiger|flotter|härter)(?![a-z])");
const SCHNELLER_ALS = /(?<![a-zäöü])(?<!(?:nicht|nie|kein|kaum) )(?:schneller|zügiger|flotter|härter|höher)\s+als\s+(?:(?:die|der|deine|deiner)\s+)?(?:(schwell)|[a-zäöü\d])/;
const ANSTIEGE = /(?<![a-z])anstiegen?(?![a-z])/;
const LOCKERE_WORTE = new Set(["Zügig gehen", "Locker", "Gleichmässig", "Moderat", "Fahrtspiel"]);
/** Wie sich ein lockerer Schritt anfuehlt: darf neben «Locker» stehen. */
const WIE = /^(?:Technik|Dehnen|Lauf-ABC|Steigernd|Schnelle Beine|Kurze, (?:schnelle|leichte) Schritte)$/;
const RENNDISTANZ = /(?<![\d.,])(\d{1,2}(?:[.,]\d)?)-km-(?:renn|wettkampf)?-?(?:tempo|pace)/;
/** «Schlagzahl 22–24», «bei 20 Schlägen pro Minute»: beim Rudern das, woran man sich haelt. */
const SCHLAGZAHL = /(?:schlagzahl|schlagfrequenz)[^\d.;]{0,24}?(\d{2})(?:\s*(?:-|bis)\s*(\d{2}))?(?!\d)|(?<![\d:])(\d{2})(?:\s*(?:-|bis)\s*(\d{2}))?\s*(?:ruder)?schläge?n?\s*(?:\/|pro|je|in der)\s*min/;
const RPE = /rpe\s*(?:~|ca\.?|um|von|bei|:|=)?\s*(\d+(?:[.,]\d)?)(?:\s*(?:-|bis)\s*(\d+(?:[.,]\d)?)(?!\d|[.,:]\d|\s*(?:x|min|s(?![a-z])|sek|h(?![a-z])|std|km|m(?![a-z])|meter)))?/;
const GEHTEMPO = /(\d+(?:[.,]\d)?)\s*-\s*(\d+(?:[.,]\d)?)\s*km\/h/;

const kadenzText = (k: KadenzStelle): string => {
  const [a, b] = k.band;
  return `${a === b ? a : `${a}-${b}`} ${k.familie === "lauf" ? "Schritte/min" : "U/min"}`;
};

/** Worte: was es ist («An der Schwelle»). Zusatz: woran man es misst («RPE 8», «170-180 Schritte/min»). */
type Etikett = { worte: string[]; zusatz: string[]; stumm?: boolean };

/** Wann oder womit ein lockerer Teil schneller wird: «am Ende zügig», «mit zügigen Abschnitten», «an den Anstiegen hart». */
const WEILE = rx("(?<![a-z])(?:(?:kurz )?(?:am|gegen|zum) (?:ende|schluss)|hinten ?raus|auf den letzten|(?:die|der|den) letzten?|dazwischen|zwischendurch|unterwegs|immer wieder|ab und zu|an den [a-z]+|bergauf|bis (?:zügig|flott|mittel|moderat|hart)|mit (?:[a-z]+ ){0,3}[a-z-]+)(?![a-z])");
/** Nur, was sicher ruhig ist: «auf der Rolle» und «zügiges Gehen» sagen es nicht. */
const RUHIG = rx("(?<![a-z])(?:locker|easy|ruhig|gemütlich|entspannt|jogg|plauder|wohlfühl|regenerativ|erholsam|leicht(?! (?:über|supra|unter|an|hüg|well|schnell|erhöht|zügig)))");
const fordert = (klar: string): boolean => istHart(klar) || STRENG.test(klar) || SCHNELLER.test(klar) || KURZER_REIZ.test(klar) || /(?<![a-z])tempo[\s.,;)]*$/.test(klar);
/**
 * «45 Min locker, am Ende zügig»: was bei der Zeit steht, gilt für die ganze Zeit, das andere nur eine Weile. Es kommt in den
 * Worten des Plans dazu. Bis zum 30.12.2026 hiess der ganze Schritt «Zügig», und niemand bemerkte es.
 */
function zeitweise(texte: Text[]): { ruhig: Text[]; dazu: string } | null {
  const [erster, ...rest] = texte;
  if (!erster || SPIEL.test(klarVon({ texte }))) return null;
  const g = gleichLang(erster.roh);
  const m = WEILE.exec(g);
  const schnitt = m && fordert(bejaht(g.slice(m.index))) ? m.index : g.length;
  const vorn = bejaht(g.slice(0, schnitt));
  if (!RUHIG.test(vorn) || fordert(vorn)) return null;
  // «40 Min locker, Intervalle (4×4 Min hart)»: so heisst der nächste Teil, das ist kein Tempo in diesen vierzig Minuten.
  const harte = rest.filter((t) => fordert(t.klar) && !/^[^a-zäöü]*(?:(?:dann|danach|und|die) )*[a-zäöü-]*(?:intervalle?|hauptteil|hauptsatz|block|blöcke|serien?)[^a-zäöü]*$/.test(t.klar));
  const dazu = wortlaut([erster.roh.slice(schnitt), ...harte.map((t) => t.roh)].filter(Boolean).join(", "));
  if (!dazu) return null;
  return { ruhig: [{ klar: vorn, roh: erster.roh.slice(0, schnitt) }, ...rest.filter((t) => !harte.includes(t))], dazu: dazu.length <= 70 ? dazu : "" };
}

/** `last`: Hauptteil · `block`: Wiederholung · `grund`: Grundlage, dort steht nur, was locker ist. */
function etikett(texte: Text[], kadenz: KadenzStelle | null, art: "last" | "block" | "grund", spiel = false): Etikett {
  const weile = art === "last" && !spiel ? zeitweise(texte) : null;
  if (weile) {
    const e = etikett(weile.ruhig, kadenz, art);
    return { ...e, worte: e.worte.length ? e.worte : ["Locker"], zusatz: [...e.zusatz, weile.dazu].filter(Boolean) };
  }
  const klar = texte.map((t) => t.klar).join(" ");
  // «3 Anstiege à 8 Min»: die Wiederholungen sind Anstiege, sonst sagt das Wort nur, wie die Strecke ist.
  const alle = WORTE.filter(([re, w]) => (re.test(klar) || (w === "Bergauf" && art === "block" && ANSTIEGE.test(klar))) && !(art === "block" && w === "Fahrtspiel")).map(([, w]) => w);
  // Das erste treffende Wort je Gruppe: «knapp unter der Schwelle» schliesst «An der Schwelle» ein.
  const schwelle = alle.filter((w) => /Schwelle/.test(w));
  let worte = alle.filter((w) => !schwelle.includes(w) || w === schwelle[0]);
  // «2 h locker auf dem Trail, bergauf gehen erlaubt» beschreibt die Strecke, nicht den Reiz.
  if (art === "last" && worte.some((w) => LOCKERE_WORTE.has(w))) worte = worte.filter((w) => w !== "Bergauf");
  const hart = worte.filter((w) => !LOCKERE_WORTE.has(w));
  // «Fahrtspiel: mal zügig, mal ruhig» ist das Spiel, nicht das Zuegige.
  const istSpiel = art !== "block" && (spiel || (worte.includes("Fahrtspiel") && hart.every((w) => w === "Zügig" || w === "Flott")));
  if (istSpiel) worte = ["Locker", "Fahrtspiel"];
  else if (art === "grund") worte = worte.filter((w) => LOCKERE_WORTE.has(w) || WIE.test(w));
  // «40 Min locker, kurze, leichte Schritte»: beides, das zweite sagt nur, wie.
  else if (art === "last" && hart.length && hart.every((w) => WIE.test(w))) worte = [...worte.filter((w) => !hart.includes(w)), ...hart];
  else if (hart.length) worte = hart;
  if (worte.includes("Zügig gehen")) worte = ["Zügig gehen"];
  // «Zeitfahren, ab der Hälfte alles geben»: ein Test sagt schon, dass es alles sein darf.
  if (worte.some((w) => /^(?:Feldtest|Test|Zeitfahren)$/.test(w))) worte = worte.filter((w) => w !== "Maximal");
  if ((art === "block" || (art === "last" && !spiel)) && !hart.length && !worte.includes("Fahrtspiel") && ETWAS.test(klar)) worte = ["Locker", "etwas zügiger"];

  const streng = art === "grund" ? null : strenges(texte, worte);
  if (streng) worte = [streng];

  // «1 Min ganz schnell (deutlich schneller als die 3 Minuten)»: neben «Schnell» sagt «Schneller» nichts mehr.
  if (worte.some((w) => w !== "Schneller")) worte = worte.filter((w) => w !== "Schneller");
  // «3×10 Min an der Schwelle, 10 Min ausrollen (danach 10 Min dehnen)»: gedehnt wird nicht an der Schwelle.
  if (worte.some((w) => !LOCKERE_WORTE.has(w) && !WIE.test(w))) worte = worte.filter((w) => w !== "Dehnen");

  const roh = texte.map((t) => t.roh.toLowerCase().replace(/[–—]/g, "-")).join(" ");
  // «Gleichmässig in Z1/Z2, schnelle Beine»: die Zone sagt noch einmal dasselbe und verdrängt sonst das zweite Wort.
  if (worte.includes("Gleichmässig") && !/locker|leicht|ruhig|grundlage/.test(roh)) worte = alle.filter((w) => w !== "Locker" && (worte.includes(w) || WIE.test(w)));
  // «5×1 km im 10-km-Tempo»: wie schnell, steht nur in diesem Wort.
  const renn = art === "grund" ? null : RENNDISTANZ.exec(roh);
  if (renn) worte = [`${renn[1]}-km-Tempo`, ...worte.filter((w) => w !== "Renntempo" && w !== "Tempo" && !LOCKERE_WORTE.has(w))];
  const zusatz: string[] = [];
  const rpe = art === "grund" ? null : RPE.exec(roh);
  if (rpe) {
    // «RPE 8–9» sagt genauer, was «Hart» meint.
    if (worte.length > 1) worte = worte.filter((w) => w !== "Hart");
    zusatz.push(`RPE ${rpe[1]}${rpe[2] ? `–${rpe[2]}` : ""}`);
  }
  const gehen = art === "block" ? null : GEHTEMPO.exec(roh);
  if (gehen) zusatz.push(`${gehen[1]}–${gehen[2]} km/h`);
  if (kadenz && !kadenz.grenze) zusatz.push(kadenzText(kadenz));
  const schlag = SCHLAGZAHL.exec(roh);
  if (schlag) zusatz.push(`Schlagzahl ${schlag[1] ?? schlag[3]}${(schlag[2] ?? schlag[4]) ? `–${schlag[2] ?? schlag[4]}` : ""}`);
  // «30 Min bei RPE 7»: die Zahl allein, ohne ein «Locker» davor.
  const hoch = !worte.length && !!rpe && Number(rpe[1].replace(",", ".")) >= 5;
  return { worte: worte.slice(0, 2), zusatz, ...(hoch ? { stumm: true } : {}) };
}
/** «Jeweils die letzten 2 Min beissen»: kein Wort, das der Code kennt. Es steht im Plan, also steht es auch auf der Uhr. */
function woertlich(texte: Text[]): string | undefined {
  const worte = /\d\s*(?:min(?:uten?)?|sek(?:unden?)?|s|km|m|meter)\s+([a-zäöü][^,.;:()\d+/]*)/i.exec(texte[0]?.roh ?? "")?.[1].replace(/\s(?:und|dann|danach|mit|dazwischen)\s*$/i, "").trim() ?? "";
  return /[a-zäöü]{4}/i.test(worte) && worte.length <= 30 ? worte.slice(0, 1).toUpperCase() + worte.slice(1).replace(/ß/g, "ss") : undefined;
}
/** Was jemand tut, wo und womit: das sagt nicht, wie streng es ist. */
const NUR_WAS = new RegExp(
  "(?<![a-zäöü])(?:(?:lauf|fahr|roll|schwimm|ruder|geh|trab|jogg|walk|wander|spazier|tret|kurbel|pedal|radel|kraul)[a-zäöü]*|[a-zäöü]*(?:lauf|läufe|fahrt|ausfahrt|tour|runden?|einheit|training|strecke|gelände|profil|trail|weg|tempo|pace|puls|watt|zone|kadenz|trittfrequenz|schritte|teil|block|gefühl)|" +
    "(?:unter|über|zwischen|etwa|rund|knapp|maximal|höchstens|mindestens|ober|mittler|erst|zweit|letzt|nächst|ganz|nordic|walking|rad|rennrad|velo|gravel|bike|mtb|zwift|rolle|ergometer|indoor|draussen|laufband|bahn|wald|berg|asphalt|strasse|brust|rücken|delfin|lagen|flach|eben|hügelig|wellig|kupiert|kontinuierlich|durchgehend|stück|stetig|konstant|insgesamt|gesamt|total|unterwegs|weiter|weiterhin|normal|frei|wieder|zurück|heim|richtung|halten|dranbleiben)[a-zäöü]{0,3})(?![a-zäöü])",
  "g",
);
/**
 * «20 Min spritzig»: das Wort kennt der Code nicht. Dann steht es so da, denn «Locker» wäre erfunden. Ein Hauptwort sagt
 * meistens, wo: «65 Min flacher Rundkurs».
 */
function unbekannt(texte: Text[]): string | undefined {
  const wort = woertlich(texte.slice(0, 1));
  const uebrig = wort?.replace(/^./, (b) => b.toLowerCase()).replace(/(?<![A-Za-zäöüÄÖÜ])[A-ZÄÖÜ][A-Za-zäöüÄÖÜ-]*/g, " ").replace(NUR_WAS, " ").replace(new RegExp(NEUTRAL.source, "g"), " ");
  return uebrig && /[a-zäöü]{5}/.test(uebrig) ? wort : undefined;
}
/** «Sweet Spot, schnelle Beine»: als zweites Wort klein. */
const klein = (w: string): string => w.replace(/^(?:Kurze|Schnelle|Steigernd|Im |Beidbeinig|Einbeinig)/, (x) => x.toLowerCase());
/** «3 Min sitzend, 2 Min stehend»: das Einzige, was die beiden Haelften unterscheidet. */
const HALTUNGEN: [RegExp, string][] = [
  [rx("(?<![a-z])(?:sitzend|(?:im|am) sitzen)(?![a-z])"), "Im Sitzen"],
  [rx("(?<![a-z])(?:stehend|im stehen|(?:im )?wiegetritt|aus dem sattel)(?![a-z])"), "Im Stehen"],
  [rx("(?<![a-z])beidbeinig"), "Beidbeinig"],
  [rx("(?<![a-z])einbeinig"), "Einbeinig"],
];
const haltung = (klar: string): string | null => {
  const da = HALTUNGEN.filter(([re]) => re.test(klar));
  return da.length === 1 ? da[0][1] : null;
};
/** «2 Min im Wiegetritt bei gleicher Leistung»: dasselbe Ziel wie der Teil davor. */
const GLEICHES = rx("(?<![a-z])(?:gleiche[mnrs]?|derselben?|demselben|selbe[mnrs]?|unveränderte[mnr]?) (?:leistung|watt(?:zahl)?|tempo|pace|puls|intensität|druck)(?![a-z])");
/** Sagt der Text zu diesem Teil nichts, was seine Anstrengung aendern koennte? */
const NEUTRAL = rx("min(?:uten?)?|sek(?:unden?)?|jeweils|davon|dann|danach|sitzend|sitzen|stehend|stehen|wiegetritt|sattel|beidbeinig|einbeinig|gegenwind|rückenwind|gegen|wind|flachen?");
const sagtNichts = (klar: string): boolean => !/[a-zäöü]{4}/.test(klar.replace(new RegExp(NEUTRAL.source, "g"), " "));
/** Ein RPE ab 5 oder eine Zone ab 3. */
const STRENGE_ANGABE = /zonehart|(?<![a-z])(?:rpe\s*(?:~|ca\.?|um|von|bei|:|=)?\s*(?:[5-9]|10)|z(?:one)?\s*-?\s*[3-7])(?![\d.,]*\d|\s*(?:x|min))/;
/** «170-180 Schritte/min» allein sagt nicht, wie: ausserhalb der Kadenz-Bloecke ist es locker. */
const zeile = (e: Etikett, ...dazu: (string | undefined)[]): string =>
  [...(e.worte.length || e.stumm ? e.worte : ["Locker"]).map((w, i) => (i ? klein(w) : w)), ...e.zusatz.filter((z) => !dazu.some((d) => d !== z && !!d?.includes(z))), ...dazu.filter((d) => !e.zusatz.some((z) => !!d && z.includes(d)))].filter(Boolean).join(", ");
/**
 * Beschriftung und Hinweis. Ein Hinweis mit eigener Kadenz («alle 10 Min 1 Min mit 95–105 U/min») steht neben der
 * Beschriftung, nicht darin: aus ihr macht die Uhr ein Ziel fuer den ganzen Schritt (lib/uhr/garminTraining.ts).
 */
const beschriftet = (e: Etikett, dazu: (string | undefined)[]): Partial<WatchSingleStep> => ({
  description: zeile(e, ...dazu.filter((d) => !nenntKadenz(d))),
  hinweis: dazu.filter(nenntKadenz).join(", "),
});
const istLocker = (text: string | undefined): boolean => /^(?:Locker|Gleichmässig|Zügig gehen|Gehen|Laufen)/.test(text ?? "Locker");
/** «5 Min gehen, dann 8× 2 Min laufen / 1 Min gehen»: beim Laufen ist Gehen etwas Eigenes. */
const GEHTEIL = rx("(?:min(?:uten)?|km)\\s+(?:[a-z]+(?:es)?\\s+)?gehen(?![a-z])");

// ── Zusammensetzen ──────────────────────────────────────────────────────────

/** Pausen und Laengen in Minuten, wenn der Text keine nennt (Trainingsdokument, Formate der Einheitenfamilien). */
const STANDARD = STARTWERTE.uhrSchritte.ausdauer;

const klemme = (x: number, [von, bis]: Spanne): number => Math.min(bis, Math.max(von, x));
const minuten = (steps: WatchStep[], e: BauplanEingabe): number => geschaetzteMinuten({ sport: e.sport, steps }, e.schwellen);
/** Auf die Sekunde: 20 s sind 0.333 Minuten, nicht 0.3333333. */
const rundeMin = (m: number): number => Math.round(m * 60) / 60;
const einzel = (stepType: WatchSingleStep["stepType"], min: number, mehr: Partial<WatchSingleStep> = {}): WatchSingleStep => ({ kind: "single", stepType, durationMinutes: rundeMin(min), ...mehr });
const mitMass = (stepType: WatchSingleStep["stepType"], m: Mass, wert: number, mehr: Partial<WatchSingleStep> = {}): WatchSingleStep =>
  m.art === "zeit" ? einzel(stepType, wert, mehr) : { kind: "single", stepType, distanceMeters: Math.round(wert), ...mehr };
const ohneLeere = (s: Partial<WatchSingleStep>): Partial<WatchSingleStep> => Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined && v !== ""));

type Kontext = {
  e: BauplanEingabe;
  /** `kopf[0]` ist der Titel. */
  s: Sammlung;
  dauer: number | null;
  /** Die Bloecke stehen IN diesem Teil, nicht danach. */
  innen?: Stueck;
  /** Nicht die woertliche Lesart: gilt nur, wenn die woertliche nicht zur geplanten Dauer passt. */
  zweifel?: true;
  /** Was dazugehoert, sagt hier nur die geplante Dauer: ohne sie zu treffen, gilt diese Lesart nie. */
  nurPassend?: true;
  /** Minuten, von denen niemand sagt, was in ihnen zu tun ist: weggelassen, ausser sie fehlen an der geplanten Dauer. */
  stumm?: number;
  /** Was die Gegenprobe im selben Text liest: von ihr kommt, wo ein Teil liegt. */
  mengen: Menge[];
};

/** Wie viele Wiederholungen: die untere Zahl, ausser die Arbeitszeit der Planzeile sagt genau eine andere. */
function anzahl(b: Stueck, arbeitMin: number | null | undefined): number {
  const n = b.n!;
  const je = zeit(b.mass)?.[0];
  if (n[0] === n[1] || !je || !arbeitMin) return n[0];
  const passt = arbeitMin / (je * (b.serien?.[0] ?? 1));
  return passt > n[0] && passt <= n[1] && Math.abs(passt - Math.round(passt)) < 0.01 ? Math.round(passt) : n[0];
}

/** «8 Anstiege von je 60 bis 90 Sekunden» bei 12 Minuten Arbeit: je 90, bei 11 je 75. Ohne Arbeitszeit gilt die untere Zahl. */
function laenge(b: Stueck, m: Mass, k: Kontext): number {
  const n = b.n;
  if (m.art !== "zeit" || m.w[0] === m.w[1] || !n || n[0] !== n[1] || !k.e.arbeitMin || k.s.stuecke.filter((x) => x.art === "block" || x.art === "kurz").length !== 1 || b.wechsel.length) return m.w[0];
  const passt = k.e.arbeitMin / (n[0] * (b.serien?.[0] ?? 1));
  return klemme(Math.floor(passt * 4 + 0.01) / 4, m.w);
}

/** Wo der Text keine Pause nennt, gehoert eine freie dazu. «6×(3 Min + 2 Min)» laeuft durch, «ohne Pause» auch. */
const brauchtPause = (b: Stueck): boolean => !b.pause?.mass && !b.angabe?.ohnePause && !(b.wechsel.length && !b.pause);
/** Wie oft die Pause vorkommt. In einer Reihe («1-2-3-2-1 Min») liegt sie nur dazwischen. */
const pausenZahl = (b: Stueck, arbeitMin: number | null | undefined): number => (b.angabe?.reihe ? b.angabe.reihe.length - 1 : anzahl(b, arbeitMin) * (b.serien?.[0] ?? 1));

/** Ein Block mit allen Wiederholungen, bei Serien einer je Serie. `freie` ist die Pause, wenn der Text keine nennt. */
function blockSchritte(b: Stueck, k: Kontext, freie: number, erbt: WatchStepTarget | undefined, kadenz: KadenzStelle | null): WatchStep[] {
  const steps = wiederholungen(b, k, freie, erbt, kadenz);
  const p = b.danach;
  return p && steps.length ? [...steps, mitMass("recovery", p.mass ?? { art: "zeit", w: [3, 3] }, p.mass?.w[0] ?? 3, ohneLeere({ target: zielAus(p.ziele, k.e), description: pausenText(klarVon(p)) ?? "Pause zwischen den Blöcken" }))] : steps;
}

function wiederholungen(b: Stueck, k: Kontext, freie: number, erbt: WatchStepTarget | undefined, kadenz: KadenzStelle | null): WatchStep[] {
  const { e } = k;
  const kurz = b.art === "kurz";
  const n = anzahl(b, e.arbeitMin);
  const m: Mass = b.mass ?? { art: "zeit", w: [STANDARD.steigerung, STANDARD.steigerung] };
  const ziel = zielAus(b.ziele, e) ?? (kurz ? undefined : erbt);
  const takt = e.sport === "swimming" ? undefined : b.dazu;
  /** Nur wo zwei Haelften nebeneinanderstehen, sagt die Haltung, welche welche ist. */
  const haltungen = [klarVon(b), ...b.wechsel.map((w) => w.texte.map((x) => x.klar).join(" "))].map(haltung);
  const wie = haltungen.every(Boolean) && new Set(haltungen).size > 1;
  const haltungVon = (klar: string): string[] => (wie ? [haltung(klar)].filter((x) => x != null) : []);
  const mitHaltung = (name: string | undefined, klar: string): string | undefined => [name, ...haltungVon(klar)].filter(Boolean).map((w, i) => (i ? klein(w!) : w)).join(", ") || undefined;
  const nameDazu = [mitHaltung(blockName(b, k, kadenz), klarVon(b)), takt && !nenntKadenz(takt) ? takt : null].filter(Boolean).join(", ") || undefined;
  const last = mitMass("interval", m, laenge(b, m, k), ohneLeere({ target: ziel, description: nameDazu, ...(takt && nenntKadenz(takt) ? { hinweis: takt } : {}) }));

  const p = b.pause;
  const pm = p?.mass ?? null;
  const pZiel = p ? zielAus(p.ziele.map((z) => ({ ...z, nebenteil: false })), e) : undefined;
  const pText = p ? (p.name ?? pausenText(klarVon(p))) : undefined;
  const pausenArt: WatchSingleStep["stepType"] = e.sport === "swimming" ? "rest" : "recovery";
  const pause = pm ? mitMass(pausenArt, pm, pm.w[0], ohneLeere({ target: pZiel, description: pText })) : einzel(pausenArt, freie, ohneLeere({ target: pZiel, description: pText }));
  /** Was nach dem Teil `i` kommt: meist dieselbe Pause, «gleich lang wie der Abschnitt davor» misst sie an ihm. */
  const nr = p?.nachRunde;
  const nach = (i: number): WatchSingleStep[] => (nr?.mass && i === b.wechsel.length ? [mitMass(pausenArt, nr.mass, nr.mass.w[0], ohneLeere({ target: zielAus(nr.ziele, e), description: "Serienpause" }))] : p?.je ? p.je.slice(i, i + 1).map((x) => mitMass(pausenArt, x, x.w[0], ohneLeere({ target: pZiel, description: pText }))) : brauchtPause(b) || pm ? [pause] : []);

  const wechsel = b.wechsel.map((w) => {
    if (w.erholt) return mitMass(pausenArt, w.mass, w.mass.w[0], ohneLeere({ target: zielAus(w.ziele.map((z) => ({ ...z, nebenteil: false })), e), description: pausenText(w.texte.map((x) => x.klar).join(" ")) }));
    const name = etikett(w.texte, w.kadenz, "block");
    const klar = w.texte.map((x) => x.klar).join(" ");
    // «2 Min schneller als die Schwelle»: der Vergleich sagt, was es nicht ist, und doch, wohin es geht.
    const als = name.worte.length ? null : SCHNELLER_ALS.exec(w.texte.map((x) => x.roh.toLowerCase()).join(" "));
    // «3×10 Min zügig, die letzten 2 Min jeweils schneller»: schneller als der Teil davor.
    const schneller = !!als || ((!name.worte.length || name.worte[0] === "Schnell") && SCHNELLER.test(klar));
    const worte = w.name ? [w.name] : schneller ? [als?.[1] ? "Über der Schwelle" : "Schneller"] : name.worte.length || !KURZER_REIZ.test(klar) ? name.worte : [kurzName(klar, e.sport)];
    // «Je 5 Min tiefe und 5 Min hohe Kadenz. Leistung im Grundlagenband 140–188 W»: das Band gilt fuer beide Haelften.
    // «5×5 Min bei 200–210 W (3 Min sitzend, 2 Min stehend)»: ebenso, wenn die Haelfte sonst nichts sagt.
    const auchHier = GLEICHES.test(klar) || (!b.ziele.length && ((w.kadenz && kadenz) || (!worte.length && sagtNichts(klar)))) ? ziel : undefined;
    const target = zielAus(w.ziele, e) ?? auchHier;
    const description = mitHaltung([...worte, ...name.zusatz].join(", "), klar) || (target ? undefined : woertlich(w.texte));
    return mitMass("interval", w.mass, w.mass.w[0], ohneLeere({ target, description }));
  });
  // «3 Min bei 90 U/min, 3 Min bei 100 U/min, …»: jeder Teil hat seine eigene. Steht nur eine da, gilt sie fuer alle.
  const kadenzen = [...(b.angabe?.reihe ?? []), ...(b.angabe?.eigen ?? [])].filter((g) => g.teile.some((t) => t.kadenz)).length;
  /** Dieselbe Belastung mit eigenen Zielwerten und Worten. */
  const eigene = (g: { ziele: ZielAngabe[]; teile: Satzteil[] }, mass = m): WatchSingleStep => {
    const seine = kadenzen > 1 ? (g.teile.find((t) => t.kadenz)?.kadenz ?? null) : kadenz;
    const name = blockName({ ...b, texte: g.teile.map((t) => ({ klar: bejaht(t.text), roh: e.detail.slice(t.ab, t.bis) })) }, k, seine);
    // Im Wasser steht im Namen die Übung, hier gehört dazu, wie: «Kraul, Schnell».
    const wie = e.sport === "swimming" && b.dazu ? etikett(g.teile.map((t) => ({ klar: bejaht(t.text), roh: e.detail.slice(t.ab, t.bis) })), null, "block").worte.filter((w) => w !== name) : [];
    return mitMass("interval", mass, mass.w[0], ohneLeere({ target: zielAus(g.ziele, e) ?? ziel, description: [name ?? last.description ?? "Intervall", ...wie].join(", ") }));
  };
  // «1-2-3-2-1 Min zügig, dazwischen je 1 Min Trab»: nach der letzten kommt keine Pause mehr.
  const reihe = b.angabe?.reihe;
  if (reihe) return reihe.flatMap((g, i) => [eigene(g, g.mass), ...(i + 1 < reihe.length ? nach(i) : [])]);
  // «Die ersten drei bei 4:20/km, die letzten drei bei 4:10/km»: gleiche nebeneinander bleiben eine Wiederholung.
  const eigen = b.angabe?.eigen;
  if (eigen) {
    const je = Array.from({ length: n }, (_, i) => eigen.find((x) => i + 1 >= x.von && i + 1 <= x.bis) ?? null);
    // «Ungerade Wiederholungen schnell, gerade ganz locker»: halb so oft beide nacheinander.
    if (n > 2 && n % 2 === 0 && je[0] && je[1] && je[0].teile !== je[1].teile && je.every((g, i) => g?.teile === je[i % 2]!.teile)) {
      const nachher = [...wechsel, ...(brauchtPause(b) || pm ? [pause] : [])];
      return [{ kind: "repeat", iterations: n / 2, steps: [eigene(je[0]), ...nachher, eigene(je[1]), ...nachher] }];
    }
    const gruppen = je.reduce<{ g: (typeof je)[number]; mal: number }[]>((aus, g) => (aus.length && aus[aus.length - 1].g === g ? [...aus.slice(0, -1), { g, mal: aus[aus.length - 1].mal + 1 }] : [...aus, { g, mal: 1 }]), []);
    return gruppen.flatMap(({ g, mal }): WatchStep[] => {
      const steps = [g ? eigene(g) : last, ...wechsel, ...(brauchtPause(b) || pm ? [pause] : [])];
      return mal === 1 ? steps : [{ kind: "repeat", iterations: mal, steps }];
    });
  }
  // «3 Runden: 1 Min hart, 2 Min zügig, dazwischen je 1 Min Trab»: nach jedem Teil, wenn die geplante Dauer es sagt.
  let kinder: WatchSingleStep[] = p?.je || p?.jeder === true || nr ? [last, ...wechsel].flatMap((x, i) => [x, ...nach(i)]) : [last, ...wechsel, ...nach(0)];
  if (b.surge) {
    // Surges im Intervall: Grundlast und Surge im Wechsel, zusammen so lang wie das Intervall.
    const s = b.surge;
    const grundlast = m.w[0] / s.n[0] - s.mass.w[0];
    if (grundlast <= 0) return [];
    const paar = [{ ...last, durationMinutes: rundeMin(grundlast) }, einzel("interval", s.mass.w[0], ohneLeere({ target: zielAus(s.ziele, e), description: KURZER_REIZ.test(s.klar) ? kurzName(s.klar, e.sport) : "Surge" }))];
    kinder = [...Array.from({ length: s.n[0] }, () => paar).flat(), ...(brauchtPause(b) || pm ? [pause] : [])];
  }
  const eine: WatchRepeatStep = { kind: "repeat", iterations: n, steps: kinder };
  const serien = b.serien?.[0] ?? 1;
  if (serien <= 1) return n === 1 ? kinder : [eine];
  const sp = b.serienpause;
  // «3 Serien à 5×1 Min, ohne Pause zwischen den Serien»: fuenfzehnmal am Stueck.
  if (b.angabe?.ohneSerienpause && !sp?.mass) return [{ ...eine, iterations: n * serien }];
  // «zwischen den Serien 600 m Trab»: bis zum 30.12.2026 standen dort drei angenommene Minuten.
  const zwischen = mitMass("recovery", sp?.mass ?? { art: "zeit", w: [3, 3] }, sp?.mass?.w[0] ?? 3, ohneLeere({ target: sp ? zielAus(sp.ziele, e) : undefined, description: "Serienpause" }));
  return Array.from({ length: serien }, (_, i) => (i + 1 < serien ? [eine, zwischen] : [eine])).flat();
}

function blockName(b: Stueck, k: Kontext, kadenz: KadenzStelle | null): string | undefined {
  const eigen = etikett(b.texte, kadenz, "block");
  if (b.angabe?.seite) return [b.angabe.seite, ...eigen.zusatz].join(", ");
  if (b.art === "kurz") {
    const name = kurzName(klarVon(b), k.e.sport, eigen.worte.find((w) => /^(?:Schnell|Flott)$/.test(w)));
    // Nur, was der Name nicht schon sagt: «Steigerung, Locker, Flott» hilft niemandem.
    const dazu = eigen.worte.filter((w) => /^(?:Schnelle|Kurze)/.test(w) || (w === "Bergauf" && !/^Hügel/.test(name)));
    return [name, ...dazu, ...eigen.zusatz].join(", ");
  }
  if (k.e.sport === "swimming" && b.dazu) return b.dazu;
  const kopf = etikett(k.s.kopf, null, "block");
  const hart = kopf.worte.filter((w) => !LOCKERE_WORTE.has(w));
  // «4×8 Min an der Schwelle» unter dem Titel «Sub-Schwelle»: der Titel sagt es genauer.
  const genauer = kopf.worte.find((w) => /(?:Knapp unter|Über) der Schwelle/.test(w));
  // «RPE 8» oder «85-95 U/min» allein sagt nicht, was es ist: das Wort dazu steht im Titel.
  // Unter «Grundlage» sind 3×10 Min bei 200 W trotzdem nicht «Locker»: das sagt der Zielwert.
  // «4×10 Min mit ruhiger, hoher Trittfrequenz» unter dem Titel «Sweet Spot»: der Text sagt nur, wie, der Titel, was.
  const was = hart.filter((w) => !WIE.test(w));
  const nurWie = eigen.worte.length > 0 && eigen.worte.every((w) => WIE.test(w)) && was.length > 0 && k.s.stuecke.filter((x) => x.art === "block").length === 1;
  const worte = nurWie ? [was[0], klein(eigen.worte[0])] : eigen.worte.length ? eigen.worte.map((w) => (genauer && w === "An der Schwelle" ? genauer : w)) : eigen.zusatz.length || hart.length || b.ziele.length ? hart : kopf.worte;
  const rpe = eigen.worte.length || eigen.zusatz.some((z) => /^RPE/.test(z)) ? [] : kopf.zusatz.filter((z) => /^RPE/.test(z));
  const imWechselMitGehen = k.e.sport === "running" && !!b.pause && rx("lauf").test(klarVon(b)) && pausenText(klarVon(b.pause)) === "Gehen";
  return [...worte, ...eigen.zusatz, ...rpe].join(", ") || (imWechselMitGehen ? "Laufen" : undefined);
}

/** Der Name, den der Text zuerst nennt: «Steigerungsläufe … — Antritt und Laufökonomie» sind Steigerungen. Sonst sein Wort («4×30 s schnell»). */
function kurzName(klar: string, sport: WatchSport, wort?: string): string {
  if (rx("hügel|berg|steil").test(klar) && SPRINT.test(klar)) return "Hügelsprint";
  const erste = (
    [
      ["sprint", "Sprint"],
      ["antritt", "Antritt"],
      ["beschleunigung", "Beschleunigung"],
      ["locker-schnell", "Locker-schnell"],
      ["steigerung|strides", "Steigerung"],
    ] as const
  )
    .map(([muster, name]) => ({ name, ab: klar.search(rx(muster)) }))
    .filter((x) => x.ab >= 0)
    .sort((a, b) => a.ab - b.ab)[0];
  return erste?.name ?? wort ?? (sport === "cycling" ? "Antritt" : "Steigerung");
}

const EIGENE_PAUSE = rx("(?<![a-z])(?:[a-z]*-?pause|erholung)(?![a-z])");
function pausenText(klar: string): string | undefined {
  if (rx("trab").test(klar)) return "Traben";
  if (rx("geh(?:pause|en)").test(klar)) return "Gehen";
  if (rx("an der wand").test(klar)) return "Pause an der Wand";
  if (rx("(?<!kont)roll(?!schritt)").test(klar)) return "Locker rollen";
  if (LOCKER.test(klar)) return "Locker";
  return undefined;
}

function kurzPause(b: Stueck, e: BauplanEingabe): number {
  const klar = klarVon(b);
  if (e.sport === "cycling" && !rx("steigerung|strides").test(klar)) return SPRINT.test(klar) ? STANDARD.sprintPauseRad : STANDARD.antrittPause;
  return rx("hügel|berg|steil|sprint").test(klar) ? STANDARD.huegelPause : STANDARD.steigerungPause;
}

/** Eine Reihe von Minuten, deren Summe `summe` ist: jede beginnt unten, der Rest geht der Reihe nach bis oben. */
function verteile(spannen: Spanne[], summe: number): number[] {
  const aus = spannen.map((s) => s[0]);
  let rest = summe - aus.reduce((a, b) => a + b, 0);
  for (const [i, s] of spannen.entries()) {
    if (rest <= 0) break;
    const dazu = Math.min(Math.floor(rest), s[1] - s[0]);
    aus[i] += dazu;
    rest -= dazu;
  }
  return aus;
}

/** Die Schrittfolge einer Ausdauer-Einheit, oder warum der Text dafuer nicht reicht. */
export function baueAusdauer(e: BauplanEingabe): Bauplan {
  const g = leseText(e.detail, e.sport === "cycling", e.sport === "running");
  if (g.ungelesen.length) return { ok: false, grund: `Zahl ohne Erklärung: ${g.ungelesen[0]}` };
  // «5 Min hart, 5 Min locker, dreimal»: als Summe waere es ein Drittel davon.
  const lose = loseWiederholung(g.text, g.angaben);
  if (lose) return { ok: false, grund: `Wiederholung ohne Bezug: ${lose}` };
  // «dann die Rampe bis zum Abbruch»: wie lange das geht, weiss vorher niemand.
  if (OFFENES_ENDE.test(bejaht(g.text))) return { ok: false, grund: "Test bis zum Abbruch" };
  const anteil = ANTEIL_OHNE_LAENGE.exec(bejaht(g.text));
  if (anteil) return { ok: false, grund: `Anteil ohne Länge: ${anteil[0]}` };
  const teile = formen(g.teile, e.detail, e.durationMin ?? null, (z) => {
    const r = ruhigerAls(z, [], e);
    return r && r === "klar";
  });
  if (typeof teile === "string") return { ok: false, grund: teile };
  const s = sammle(teile, e.detail, e);
  if (typeof s === "string") return { ok: false, grund: s };
  const pausen = messePausen(s.stuecke, bejaht(g.text));
  if (pausen) return { ok: false, grund: pausen };
  const geplant = e.durationMin && e.durationMin > 0 ? e.durationMin : null;
  // «… locker auslaufen, bis 50 Min voll sind» neben geplanten 70: eine der beiden Zahlen stimmt nicht.
  const voll = s.bisVoll?.[1] ?? null;
  if (voll && geplant && !nah(voll, geplant, 0.1, 5)) return { ok: false, grund: `Summe ${Math.round(voll)} statt ${geplant} Min` };
  const dauer = voll ?? geplant ?? s.ganzes?.[1] ?? null;
  const titel: Text = { klar: bejaht(leseText(e.title, false).text), roh: e.title };
  const fremde = s.stuecke.some((x) => x.fremd);
  const k: Kontext = { e, s: { ...s, stuecke: s.stuecke.filter((x) => !x.fremd), kopf: [titel, ...s.kopf] }, dauer, mengen: mengenImText(e.detail) };

  const je = nachJeder(k) ?? zwischenTeilen(k);
  // «4×8 Min hart, 3 Min bei 120 W» ohne geplante Dauer: die Erholung in jeder Wiederholung oder ein Teil danach?
  const kurzerTeil = je?.art === "komma" && !dauer ? s.stuecke.find((x) => x.angabe?.jeRunde === "komma") : null;
  if (kurzerTeil && (zeit(kurzerTeil.mass)?.[1] ?? 99) <= LAENGSTE_LOCKERE_PAUSE && !istHart(klarVon(kurzerTeil))) return { ok: false, grund: "in jeder Wiederholung oder einmal am Schluss" };
  const gebaut = je ? einmalOderJe(je.art, je.lesarten.map((x) => besteLesart(x, titel, fremde)), dauer) : besteLesart(k, titel, fremde);
  if (typeof gebaut === "string") return { ok: false, grund: gebaut };
  return { ok: true, steps: geplant ? ohneLetztePause(gebaut.steps, e, geplant) : gebaut.steps, kurz: kurzSatz(g.teile, e.detail) ?? familienSatz(gebaut.steps, e.sport, titel.klar, !istLeicht(k)) };
}

/**
 * «60 Min: 5 Min einlaufen, 4×5 Min zügig, dazwischen jeweils 10 Min locker, zum Schluss 5 Min»: nach der letzten kommt
 * keine Pause mehr, der Block auf der Uhr hat aber vier davon und dauert 70. Kurze Pausen fallen nicht auf und bleiben
 * im Block («4×» liest sich besser als «3×» und noch eine). Wird die Einheit durch die letzte zu lang, steht die letzte
 * Wiederholung einzeln da.
 */
function ohneLetztePause(steps: WatchStep[], e: BauplanEingabe, geplant: number): WatchStep[] {
  const i = steps.findLastIndex((s) => s.kind === "repeat");
  const block = steps[i];
  if (block?.kind !== "repeat" || block.iterations < 2 || steps.slice(i + 1).some((s) => s.kind !== "single" || s.stepType !== "cooldown")) return steps;
  const [pause, kinder] = [block.steps[block.steps.length - 1], block.steps.slice(0, -1)];
  if ((pause.stepType !== "recovery" && pause.stepType !== "rest") || !kinder.length) return steps;
  const [mit, ohne] = [minuten(steps, e), minuten(steps, e) - minuten([pause], e)];
  if (nah(mit, geplant, 0.1, 5) || !nah(ohne, geplant, 0.05, 3)) return steps;
  const davor: WatchStep[] = block.iterations === 2 ? block.steps : [{ ...block, iterations: block.iterations - 1 }];
  return [...steps.slice(0, i), ...davor, ...kinder, ...steps.slice(i + 1)];
}

/** `strecken`: so viele der Minuten sind aus Metern geschätzt. */
type Gebaut = { steps: WatchStep[]; daneben: number; strecken: number };
const nurStrecken = (steps: WatchStep[]): WatchStep[] => steps.flatMap((s): WatchStep[] => (s.kind === "repeat" ? [{ ...s, steps: s.steps.filter((x) => x.distanceMeters) }] : s.distanceMeters ? [s] : []));

type JeRunde = NonNullable<Angabe["jeRunde"]>;
/** «3× je 1 Min links, 1 Min rechts, danach 2 Min locker»: nach jeder Wiederholung, oder einmal am Schluss? Beides. */
function nachJeder(k: Kontext): { art: JeRunde; lesarten: Kontext[] } | null {
  const st = k.s.stuecke;
  const x = st.find((y) => y.art === "teil" && y.angabe?.jeRunde);
  const block = x && st.slice(0, st.indexOf(x)).findLast((y) => y.art === "block" || y.art === "kurz");
  if (!x || !block || (block.pause?.mass && x.angabe!.jeRunde === "pause")) return null;
  const dazu = { mass: x.mass, ziele: x.ziele, texte: x.texte, satz: x.satz };
  const mitBeidem: Stueck = x.angabe!.jeRunde === "pause" ? { ...block, pause: dazu } : { ...block, wechsel: [...block.wechsel, { ...dazu, mass: x.mass!, kadenz: x.kadenz }] };
  return { art: x.angabe!.jeRunde!, lesarten: [{ ...k, s: { ...k.s, stuecke: st.filter((y) => y !== x).map((y) => (y === block ? mitBeidem : y)) } }, k] };
}

/** «3 Runden: 1 Min hart, 2 Min zügig, dazwischen je 1 Min Trab»: nach jedem Teil, oder nur nach der Runde? Beides. */
function zwischenTeilen(k: Kontext): { art: JeRunde; lesarten: Kontext[] } | null {
  const block = k.s.stuecke.find((x) => x.pause?.jeder === "vielleicht");
  if (!block) return null;
  const nachJedem: Stueck = { ...block, pause: { ...block.pause!, jeder: true } };
  return { art: "pause", lesarten: [{ ...k, s: { ...k.s, stuecke: k.s.stuecke.map((x) => (x === block ? nachJedem : x)) } }, k] };
}

/** Was davon gilt, sagt die geplante Dauer. Passt beides gleich gut dazu, steht es nicht da. */
function einmalOderJe(art: JeRunde, [jedes, einmal]: (Gebaut | string)[], dauer: number | null): Gebaut | string {
  if (art === "pause") {
    if (typeof jedes === "string") return einmal;
    // «5×1000 m zügig, 1 km locker.»: dass sich eine Strecke neben Blöcken nicht setzen lässt, sagt nichts über den Text.
    if (typeof einmal === "string") return einmal === STRECKE_NEBEN_BLOECKEN ? "Pause nach jeder Wiederholung oder einmal am Schluss" : jedes;
    const naeher = jedes.daneben < einmal.daneben ? jedes : einmal;
    // Die Dauer entscheidet nur, wenn eine der beiden auch wirklich dazu passt. Wie lange 400 m dauern, ist nur geschätzt:
    // «3 Runden: 400 m hart, 800 m zügig, 400 m hart, dazwischen 200 m Trab» sind mal vier, mal fünf Minuten auf den Kilometer.
    if (!dauer || Math.abs(jedes.daneben - einmal.daneben) < Math.max(1.5, 0.15 * Math.max(jedes.strecken, einmal.strecken)) || naeher.daneben > Math.max(3, dauer * 0.06)) return "Pause nach jeder Wiederholung oder einmal am Schluss";
    return naeher;
  }
  // «3×5 Min zügig und 5 Min hart»: als einmaliger Teil braucht der Block eine Pause, von der nichts dasteht. Die fuellt
  // jede Luecke, also zaehlt nicht, was naeher liegt, sondern ob die Wiederholung zu zweit genau aufgeht.
  const genau = typeof jedes !== "string" && !!dauer && jedes.daneben < 1.5;
  if (genau && art === "wechsel") return jedes;
  if (genau || typeof einmal === "string" || (art === "wechsel" && typeof jedes !== "string")) return "in jeder Wiederholung oder einmal am Schluss";
  return einmal;
}

/**
 * Mehrere Lesarten («5×6 Min» im Kopf und nochmals im Ablauf, «60 Min» als Summe): zuerst die woertliche.
 * Liegt sie weit neben der geplanten Dauer, gilt die, die ihr am naechsten kommt.
 */
function besteLesart(k: Kontext, titel: Text, fremde: boolean): Gebaut | string {
  const { e, s, dauer } = k;
  let beste: Gebaut | null = null;
  let grund = "kein Aufbau";
  const varianten = mitNebenbei(k);
  if (typeof varianten === "string") return varianten;
  varianten.splice(0, varianten.length, ...varianten.flatMap(mitTechnik));
  for (const lesart of varianten.flatMap(lesarten)) {
    const steps = setzeZusammen(lesart);
    if (typeof steps === "string") {
      grund = steps;
      continue;
    }
    if (!steps.length) continue;

    // «6×200 m, danach kurz austraben», und die geplante Dauer ist schon voll: drei Minuten, solange die Einheit damit noch passt.
    const kurzAus = dauer && steps.at(-1)!.kind === "repeat" && minuten(steps, e) + 3 - dauer < 8 ? lesart.s.stuecke.find((x) => x.art === "aus" && !x.mass) : undefined;
    if (kurzAus) steps.push(einzel("cooldown", 3));
    const fehlt = harterTeilFehlt(steps, e, titel.klar, ausgeschrieben(lesart.s.stuecke));
    if (fehlt) {
      grund = fehlt;
      continue;
    }
    if (fremde && genannt(lesart.s.stuecke, e) < (dauer ?? 0) * 0.9 - 2) {
      grund = "gekoppelte Einheit";
      continue;
    }
    const ist = minuten(steps, e);
    const daneben = dauer ? Math.abs(ist - dauer) : 0;
    // «… 10 Min auslaufen. Danach 15 Min.», und genau diese 15 fehlen an der geplanten Dauer.
    if (dauer && lesart.stumm && nah(ist + lesart.stumm, dauer, 0.06, 3) && Math.abs(ist + lesart.stumm - dauer) < daneben - 0.5) {
      grund = "Zeit ohne Angabe, was zu tun ist";
      continue;
    }
    // Sagt der Text jede Zahl selbst, kommt der Aufbau zurueck, auch wenn die Planzeile etwas anderes sagt: «2 Serien à
    // 10×40/20 s» sind 46 Minuten, auch neben einer alten 28. Was dann gilt, entscheidet generateWatchSteps.
    // Weniger als die halbe Dauer: dann beschreibt der Text nur einen Teil der Einheit.
    const passt = !dauer || nah(ist, dauer, 0.15, 5) || (!lesart.nurPassend && ist >= dauer * 0.5 && ausgeschrieben(lesart.s.stuecke.filter((x) => x !== kurzAus)));
    // «10 Min auslaufen, bis 50 Min voll sind»: dann muessen es auch 50 sein.
    if (!passt || (s.bisVoll && dauer && !nah(ist, dauer, 0.04, 3))) {
      if (!beste) grund = `Summe ${Math.round(ist)} statt ${dauer} Min`;
      continue;
    }
    // «15 Min einlaufen mit 4 Steigerungen»: danach, wie es dasteht, solange die Dauer damit ungefaehr stimmt.
    if (lesart.zweifel && beste && beste.daneben <= Math.max(5, 0.08 * (dauer ?? 0))) continue;
    if (!beste || daneben < beste.daneben - 1) beste = { steps, daneben, strecken: minuten(nurStrecken(steps), e) };
    if (dauer && nah(ist, dauer, 0.06, 3) && (varianten.length === 1 || daneben < 1)) break;
  }
  return beste ?? grund;
}

const AM_SCHLUSS = (p: Platz): boolean => p.art === "ende" || p.art === "gegenEnde";
/** Wie viel Lockeres vor den Teil gehoert, den der Text an einen Ort setzt: «Am Ende», «Nach 20 Min». */
function vorDem(p: Platz, frei: number, teil: number, ein: number, aus: number): number {
  const ganz = ein + frei + teil + aus;
  const soll = AM_SCHLUSS(p) ? frei : p.art === "spaet" ? Math.max(frei * 0.6, ganz * p.anteil! - ein) : p.art === "mitte" ? (ganz - teil) / 2 - ein : p.art === "nach" ? p.ab![0] - ein : STANDARD.rahmen[1] - ein;
  return Math.round(klemme(soll, [0, frei]));
}
/** «Nach 20 Min 3×5 Min …», «Nach etwa 20 Min Laufen …», «Ab Minute 20 …»: was davor liegt, ist locker, auch unter einem harten Titel. */
const ANLAUF = rx("^\\s*(?:nach|ab)\\s+(?:(?:den|der|ersten|etwa|rund|ca\\.?|gut|knapp|minute)\\s+)*[\\d§]+(?:\\s*-\\s*[\\d§]+)?(?:\\s*min(?:uten)?)?(?![a-z])");
const istAnlauf = (x: Stueck | undefined): boolean => !!x && x.art === "teil" && !x.n && ANLAUF.test(klarVon(x)) && !istHart(klarVon(x));


/** «Danach 6 Min joggen»: es sagt, was zu tun ist, auch ohne ein Wort zur Belastung. */
const BEWEGT = rx("(?<![a-z])(?:weiter|zurück)?(?:laufen|joggen|fahren|radeln|rollen|marschieren|spazieren|wandern|schwimmen|kurbeln|treten|rudern)(?![a-z])");

/** «Davon 20 Min hart», «Danach 5 Min gehen», «Der Anstieg ist 4 Min lang»: was davon ein Schritt sein kann, und was nie. */
function mitNebenbei(k: Kontext): Kontext[] | string {
  // «50 Min locker. Nach etwa 20 Min Laufen 8×30 s zügig» sagt, wann die Blöcke kommen, nicht, was noch dazukommt.
  const sagtWas = (x: Stueck) => !istAnlauf(x) && (x.ziele.length > 0 || !!x.kadenz || x.texte.some((t) => RPE.test(gleichLang(t.roh))) || LOCKER.test(klarVon(x)) || BEWEGT.test(klarVon(x)) || etikett(x.texte, null, "last").worte.length > 0);
  const { ablauf, dazu, vielleicht, fraglich: offen, stumm, spaeter, innen } = nebenbei(k.s.stuecke, k.dauer, sagtWas, istAnlauf);
  if (innen.length) return "Teil liegt in einem anderen";
  if (stumm.some((x) => !x.rand && REIHT_AUF.test(`${x.davor ?? ""} ${x.texte[0]?.klar ?? ""}`))) return "Zeit ohne Angabe, was zu tun ist";
  // «15 Min moderat. 15 Min zügig.»: ohne geplante Dauer sagt nichts, dass die zweite Zeit nur die Summe ist. Bis zum
  // 30.12.2026 fiel sie weg. Hinter Blöcken («6×4 Min hart. 24 Min in Zone 4.») ist beides möglich.
  const nurOhneDauer = k.dauer ? [] : offen.filter(sagtWas);
  if (nurOhneDauer.length && ablauf.some((x) => x.art === "block")) return "Summe oder eigener Teil";
  const fraglich = offen.filter((x) => !nurOhneDauer.includes(x));
  const mit = (stuecke: Stueck[], mehr: Partial<Kontext> = {}): Kontext => ({ ...k, ...mehr, s: { ...k.s, stuecke } });
  const ohne = ablauf.filter((x) => !fraglich.includes(x));
  // Hinter dem Auslaufen stoert ein solcher Satz den Ablauf nicht, mittendrin koennte er einen Teil meinen.
  const unsicher: Partial<Kontext> = {
    ...(k.dauer && (fraglich.length || spaeter.length || stumm.some((x) => !x.rand)) ? { nurPassend: true } : {}),
    ...(stumm.length ? { stumm: stumm.reduce((a, x) => a + (zeit(x.mass)?.[1] ?? 0), 0) } : {}),
  };
  const aus = [mit([...ohne, ...dazu], unsicher)];
  if (fraglich.length) aus.push(mit([...ablauf, ...dazu], unsicher));
  if (dazu.length) aus.push(mit(ohne, { nurPassend: true, zweifel: true }));
  if (vielleicht.length) aus.push(mit([...ohne, ...dazu, ...vielleicht], { nurPassend: true }));
  return aus;
}

/**
 * «15 Min einlaufen, danach Lauf-ABC, 5×4 Min …»: bleiben neben den genannten Minuten drei bis fuenfzehn uebrig, sind
 * sie das Lauf-ABC, dort, wo es steht. Sonst ist es ein Hinweis am Teil davor.
 */
function mitTechnik(k: Kontext): Kontext[] {
  const x = k.s.stuecke.find((y) => y.art === "technik");
  if (!x) return [k];
  const davor = k.s.stuecke[k.s.stuecke.indexOf(x) - 1];
  const mit = (stuecke: Stueck[], mehr: Partial<Kontext> = {}): Kontext => ({ ...k, ...mehr, s: { ...k.s, stuecke } });
  const hinweis = mit(k.s.stuecke.filter((y) => y !== x).map((y) => (y === davor ? { ...y, dazu: [y.dazu, `danach ${/abc/.test(klarVon(x)) ? "Lauf-ABC" : "Technik"}`].filter(Boolean).join(", ") } : y)));
  const andere = hinweis.s.stuecke;
  const genau = k.dauer && ausgeschrieben(andere) ? setzeZusammen({ ...hinweis, dauer: null }) : null;
  const frei = genau && typeof genau !== "string" ? Math.round(k.dauer! - minuten(genau, k.e)) : 0;
  if (frei < STANDARD.technik[0] || frei > STANDARD.technik[1]) return [hinweis];
  return [mit(k.s.stuecke.map((y) => (y === x ? { ...y, art: "teil", mass: { art: "zeit", w: [frei, frei] } } : y)), { nurPassend: true }), hinweis];
}

/** «Erstes Drittel locker, letztes Drittel zügig», «die Hälfte davon zügig»: das teilt der Code nicht auf. «Das letzte Drittel zügig» allein bleibt ein Hinweis am Block. */
const ANTEIL_OHNE_LAENGE = rx(
  String.raw`(?<![a-z])(?:(?:erste|zweite|mittlere|dritte)[nrs]?\s+(?:drittel|viertel)(?![a-z])[^.;\d§]{0,60}(?:zweite|mittlere|dritte|vierte|letzte)[nrs]?\s+(?:drittel|viertel)(?![a-z])|in\s+(?:[a-z]+\s+)?(?:hälften|dritteln|vierteln)(?![a-z])|(?:die\s+hälfte|zur\s+hälfte|(?:ein|zwei|drei)\s+(?:drittel|viertel))\s+(?:(?:davon|der\s+(?:zeit|strecke|einheit)|im|in|etwas|leicht)\s+)*(?:locker|ruhig|moderat|zügig|hart|schnell|flott|(?:halb)?marathontempo|renntempo|schwelle))`,
);
const OFFENES_ENDE = rx("bis (?:zum |zur )?(?:abbruch|erschöpfung|ausbelastung)");
const HARTER_TITEL = rx("schwelle|vo§|intervall|(?<![a-z])hit(?![a-z])|tempo(?:lauf|dauer)|zeitfahren|feldtest|rampentest|ftp-?test|wettkampftempo|renntempo|sweet");

/**
 * «Schwellenreiz als Cruise-Intervalle, ca. 50 Min»: der harte Teil ist versprochen, aber nicht
 * beschrieben. Daraus duerfen keine 50 Minuten «Locker» werden. Steht dagegen jeder Teil mit seiner Zeit da
 * (`ganz`), hat sich verrechnet, wer die Arbeitszeit daneben schrieb: 2 × 8 × 30 s sind 8 Minuten, nicht 12.
 */
function harterTeilFehlt(steps: WatchStep[], e: BauplanEingabe, titel: string, ganz: boolean): string | null {
  const last = (s: WatchStep): WatchSingleStep[] =>
    s.kind === "repeat" ? Array.from({ length: s.iterations }, () => s.steps.filter((x) => x.stepType === "interval")).flat() : s.stepType === "interval" && !istLocker(s.description) ? [s] : [];
  const arbeit = minuten(steps.flatMap(last), e);
  if (e.arbeitMin && e.arbeitMin >= 5) return arbeit < e.arbeitMin * 0.75 && !(ganz && arbeit > 0) ? `${Math.round(arbeit)} statt ${e.arbeitMin} Min Arbeitszeit` : null;
  return arbeit === 0 && HARTER_TITEL.test(titel) ? "harter Teil ohne Aufbau" : null;
}

/** Eine leichte Einheit: nichts in ihr braucht ein Aufwaermen, die offene Zeit ist Grundlage. */
function istLeicht({ e, s }: Kontext): boolean {
  if (e.arbeitMin && e.arbeitMin >= 5) return false;
  return !HARTER_TITEL.test(s.kopf[0]?.klar ?? "") && !s.stuecke.some((x) => x.art === "block" && !x.kadenz && istHart(klarVon(x)));
}

/** Minuten, die der Text selbst nennt. */
const genannt = (st: Stueck[], e: BauplanEingabe): number =>
  st.reduce((a, x) => a + ((zeit(x.mass)?.[1] ?? 0) + x.wechsel.reduce((w, y) => w + (zeit(y.mass)?.[1] ?? 0), 0)) * (x.n?.[0] ?? 1) * (x.serien?.[0] ?? 1) + (zeit(x.pause?.mass)?.[1] ?? 0) * (x.n?.[0] ?? 1) * (x.serien?.[0] ?? 1) + (zeit(x.serienpause?.mass)?.[1] ?? 0) * ((x.serien?.[0] ?? 1) - 1) + (x.mass?.art === "strecke" ? minuten([mitMass("interval", x.mass, x.mass.w[0])], e) * (x.n?.[0] ?? 1) : 0), 0);

/** Nennt der Text Einlaufen, Auslaufen, jeden Block und jede Pause mit einer Zahl? */
const ausgeschrieben = (st: Stueck[]): boolean =>
  ["auf", "aus"].every((art) => st.some((x) => x.art === art && x.mass)) && st.every((x) => x.art === "kurz" || x.art === "fuell" || (!!x.mass && (x.art !== "block" || !brauchtPause(x))));

/**
 * «10 Min einlaufen, darin 4 Steigerungen à 15 s»: zusammen sind es diese 10 Minuten. Das Einlaufen davor wird um die
 * Zeit der Steigerungen kuerzer; bliebe davon fast nichts, kommen sie danach.
 */
function steigerungenImEinlaufen(k: Kontext, auch: "vielleicht" | null = null): Kontext {
  const auf = k.s.stuecke.find((x) => x.art === "auf");
  const minAuf = zeit(auf?.mass);
  const drin = k.s.stuecke.filter((x) => (x.art === "kurz" || x.art === "block") && x.n && (x.imEinlaufen === "sicher" || (!!auch && x.imEinlaufen === auch)));
  if (!auf || !minAuf || !drin.length) return k;
  const dafuer = minuten(drin.flatMap((b) => blockSchritte(b, k, kurzPause(b, k.e), undefined, null)), k.e);
  const davor = Math.round(minAuf[0] - dafuer);
  if (davor < 3) return k;
  const kuerzer: Stueck = { ...auf, mass: { art: "zeit", w: [davor, davor + minAuf[1] - minAuf[0]] } };
  return { ...k, s: { ...k.s, stuecke: k.s.stuecke.map((x) => (x === auf ? kuerzer : x)) } };
}

function lesarten(roh: Kontext): Kontext[] {
  const alle = alleLesarten(roh);
  // «40 Min locker, darin 5×1 Min zügig»: nur, was den Block in diesen 40 Minuten laesst.
  const { stuecke } = roh.s;
  const drin = stuecke.findIndex((x) => x.imTeil);
  const teil = drin < 0 ? undefined : stuecke.slice(0, drin).findLast((x) => x.art === "teil" && !x.n && zeit(x.mass));
  if (!teil) return alle;
  const passend = alle.filter((x) => x.innen === teil || (x.s.stuecke.includes(teil) && !!x.dauer && nah(zeit(teil.mass)![1], x.dauer, 0.06, 2)));
  // Ohne geplante Dauer ist die Einheit so lang wie alles, was neben dem Block dasteht.
  const dauer = roh.dauer ?? stuecke.reduce((a, x) => a + (x.n ? 0 : (zeit(x.mass)?.[0] ?? 0)), 0);
  return passend.length ? passend : [{ ...steigerungenImEinlaufen(roh), dauer, innen: teil }];
}

function alleLesarten(roh: Kontext): Kontext[] {
  const k = steigerungenImEinlaufen(roh);
  const aus = [k];
  // «20 Min Ein- und Auslaufen»: je zwanzig oder zusammen? Auch das entscheidet die geplante Dauer.
  if (k.s.stuecke.some((x) => x.angabe?.zusammen)) aus.push({ ...k, nurPassend: true, s: { ...k.s, stuecke: k.s.stuecke.map((x) => (x.angabe?.zusammen && x.mass ? { ...x, mass: { ...x.mass, w: [x.mass.w[0] / 2, x.mass.w[1] / 2] } } : x)) } });
  // «20 Min einlaufen mit 4 Steigerungen»: danach oder darin? Das entscheidet die geplante Dauer.
  const auchDrin = steigerungenImEinlaufen(roh, "vielleicht");
  const st = k.s.stuecke;
  const mit = (stuecke: Stueck[], s: Partial<Sammlung> = {}) => aus.push({ ...k, s: { ...k.s, ...s, stuecke } });
  // Derselbe Block zweimal: der Kopf fasst zusammen, der Ablauf nennt ihn genau. Im Wasser ist jede Uebung eine eigene.
  const doppelt = k.e.sport === "swimming" ? [] : st.filter((x, i) => x.art === "block" && st.some((y, j) => j > i && y.art === "block" && gleich(x.mass, y.mass) && x.n![0] === y.n![0] && (x.serien?.[0] ?? 1) === (y.serien?.[0] ?? 1)));
  if (doppelt.length) {
    mit(
      st.filter((x) => !doppelt.includes(x)).map((y): Stueck => {
        const vor = y.art === "block" ? doppelt.find((x) => gleich(x.mass, y.mass)) : undefined;
        return vor ? { ...y, pause: y.pause?.mass ? y.pause : vor.pause, ziele: y.ziele.length ? y.ziele : vor.ziele, texte: [...vor.texte, ...y.texte] } : y;
      }),
    );
  }
  // «Ca. 46 Min.» als eigener Satz, und die anderen Stuecke geben zusammen genau das: die ganze Einheit, kein Teil davon.
  const nurZahl = st.find((x) => x.art === "teil" && zeit(x.mass) && x.texte.every((t) => NUR_ZAHL.test(t.klar)));
  if (nurZahl) {
    const ohne = { ...k, s: { ...k.s, stuecke: st.filter((x) => x !== nurZahl) } };
    const rest = setzeZusammen({ ...ohne, dauer: zeit(nurZahl.mass)![0] });
    if (typeof rest !== "string" && nah(minuten(rest, k.e), zeit(nurZahl.mass)![1], 0.08, 3)) aus.push(ohne);
  }
  if (!k.dauer) return aus;
  if (roh.s.stuecke.some((x) => x.imEinlaufen === "vielleicht") && auchDrin !== roh) aus.push({ ...auchDrin, zweifel: true });
  // «60 Min locker» am Anfang als Summe: der Rest nennt jeden Teil selbst.
  const summe = st.find((x) => x.art === "teil" && zeit(x.mass) && nah(zeit(x.mass)![1], k.dauer!, 0.06, 2));
  if (summe && st.some((x) => x !== summe && x.art === "teil" && x.mass && !x.rand)) mit(st.filter((x) => x !== summe), { kopf: [...k.s.kopf, ...summe.texte], kopfZiele: [...k.s.kopfZiele, ...summe.ziele], kadenz: k.s.kadenz ?? summe.kadenz });
  // «30 Min locker, am Ende 4×20 s Antritte, 5 Min ausrollen» bei 35 Minuten: die Antritte gehoeren zu den 30.
  const erster = st.findIndex((x) => x.art === "block" || x.art === "kurz");
  const leicht = istLeicht(k);
  const innen = st.slice(0, Math.max(0, erster)).findLast((x) => x.art === "teil" && zeit(x.mass) && !istHart(klarVon(x)) && (leicht || LOCKER.test(klarVon(x))));
  // «35 Min locker, danach 6×20 s Steigerungen mit 1 Min Trab» nennt eine Folge: die 35 Minuten bleiben. Ohne Laenge der
  // Pause ist offen, wie lange das dauert, dann stehen sie notfalls doch darin.
  const folgt = !!innen && FOLGT.test(klarVon(st[erster]));
  if (innen && !(folgt && st[erster].pause?.mass)) aus.push({ ...k, innen, ...(folgt ? { zweifel: true } : {}) });
  // «20 Min locker. 3×5 Min mit 95–105 U/min, dazwischen je 2 Min» bei 25 Minuten.
  if (innen && st.some((x) => x.art === "block" && x.kadenz) && nah(zeit(innen.mass)![1], k.dauer, 0.25, 5)) mit(st.map((x) => (x === innen ? { ...x, mass: { art: "zeit", w: [k.dauer!, k.dauer!] } } : x)));
  return aus;
}

const ZULETZT = rx("(?<![a-z])(?:am ende|gegen ende|zum (?:ende|schluss|abschluss)|am schluss|abschliessend|zuletzt|letzten?)(?![a-z])");
const RESTLICHE = rx("(?<![a-z])(?:rest|restliche[a-z]*|übrige[a-z]*)(?![a-z])");
const DANACH = rx("(?<![a-z])(?:danach|dann|anschliessend|hinterher|nachher)(?![a-z])");
const FOLGT = rx(`${DANACH.source}|(?<![a-z])(?:zum abschluss|abschliessend)(?![a-z])`);
/** «ca. 46 Min», «Dauer 45–50 Min», «insgesamt rund 60 Min»: nur eine Zahl, kein Wort dazu, was zu tun ist. */
const NUR_ZAHL = rx("^[\\s,;:.(=-]*(?:(?:(?:gesamt|total)?dauer|gesamt|insgesamt|total|zusammen|das sind|macht|also|ca\\.?|rund|etwa|ungefähr|~)[\\s:]*)*[\\d.,:\\s-]+(?:min(?:uten)?|h|std|stunden?)?[\\s.).,;:]*$");
const NEGATIV = rx("negativ[a-z]*[ -]?split");
/** Etwas in der Hälfte sagt, wie schnell oder wie hart: «am oberen Ende», «10 Watt mehr». */
const TEMPOWORT = rx("ober|unter|mehr|wenig|schnell|zügig|flott|steiger|druck|watt|tempo|puls|zone|ruhig|langsam|locker|gemütlich|hart|kräftig|band|progressiv");
const KADENZ_TEILE = rx("(?:kadenz|frequenz)[a-z]*[ -]?(?:bl(?:ö|o)ck|abschnitt|phase|spiel)");
const ZWEITE = rx("(?<![a-z])(?:zweiten?|z\\.|letzten?) ");
const RUHIGER = rx("ruhiger|lockerer|langsamer|gemütlicher|unter(?:e[nrs]?|en teil)");

function setzeZusammen(k: Kontext): WatchStep[] | string {
  const { e, s, dauer } = k;
  const st = s.stuecke;
  const alle = (art: Art) => st.filter((x) => x.art === art);
  const [auf, aus] = [alle("auf")[0] ?? null, alle("aus")[0] ?? null];
  const bloecke = st.filter((x) => x.art === "block" || x.art === "kurz");
  const lang = alle("block");
  const fuell = alle("fuell");
  const haelften = alle("haelfte");
  let teile = alle("teil");
  const leicht = istLeicht(k);

  /** Minuten eines Stuecks, unten; Strecken geschaetzt. */
  const fest = (x: Stueck | null): number => (!x?.mass ? 0 : (zeit(x.mass)?.[0] ?? minuten([mitMass("interval", x.mass, x.mass.w[0], ohneLeere({ target: zielAus(x.ziele, e) }))], e)));
  /** «dann 5 km Test», «10 km als Zeitfahren»: die eine Strecke, um die es geht. */
  const strecken = teile.filter((x) => x.mass?.art === "strecke");
  const testStrecke = !leicht && strecken.length === 1 && istHart(klarVon(strecken[0]));
  const summe = (liste: Stueck[]): number => liste.reduce((a, x) => a + fest(x), 0);
  // «10 Min auslaufen. Danach 5 Min gehen»: was ausserhalb steht, kommt davor oder dahinter, nicht in die Mitte.
  const rand = st.filter((x) => x.rand);
  if (rand.length) {
    const innen = setzeZusammen({ ...k, s: { ...s, stuecke: st.filter((x) => !x.rand) }, dauer: dauer && Math.max(1, dauer - summe(rand)) });
    const schritt = (x: Stueck) => einzel(x.rand === "vor" ? "warmup" : "cooldown", fest(x), ohneLeere({ target: zielAus(x.ziele, e), description: rx("(?<![a-z])geh").test(klarVon(x)) ? "Gehen" : "Locker" }));
    return typeof innen === "string" ? innen : [...rand.filter((x) => x.rand === "vor").map(schritt), ...innen, ...rand.filter((x) => x.rand === "nach").map(schritt)];
  }
  /** Ein- oder Auslaufen, genannt, aber ohne Dauer. */
  const offen = (x: Stueck | null): number => {
    if (!x || x.mass) return 0;
    return rx("(?<![a-z])kurz").test(klarVon(x)) ? klemme(Math.round((dauer ?? 0) * 0.1), STANDARD.rahmenKurz) : klemme(Math.round((dauer ?? 0) * 0.15), STANDARD.rahmen);
  };

  // «40 Min locker»: das Ganze, wenn es der geplanten Dauer entspricht und noch etwas danebensteht.
  let grund: Stueck | null = null;
  if (dauer && bloecke.length + (auf?.mass ? 1 : 0) + (aus?.mass ? 1 : 0) + haelften.length + teile.length > 1) {
    // «40 Min locker, danach 6×20 s Steigerungen mit 1 Min Trab»: die 40 Minuten kommen davor, sie sind nicht das Ganze.
    const gehtVor = (x: Stueck): boolean => {
      const y = st[st.indexOf(x) + 1];
      return !!y && bloecke.includes(y) && !!y.pause?.mass && LOCKER.test(klarVon(x)) && DANACH.test(klarVon(y));
    };
    grund = teile.find((x) => zeit(x.mass) && !gehtVor(x) && (nah(zeit(x.mass)![0], dauer, 0.06, 2) || nah(zeit(x.mass)![1], dauer, 0.06, 2) || (zeit(x.mass)![0] <= dauer && zeit(x.mass)![1] >= dauer))) ?? null;
    if (grund) teile = teile.filter((x) => x !== grund);
    // «40 Min locker: 5 Min einlaufen, 30 Min …, 5 Min auslaufen»: die 40 sind nur die Ueberschrift.
    if (grund && !bloecke.length && teile.length && nah(fest(auf) + fest(aus) + summe(teile), dauer, 0.05, 2)) {
      const g = grund;
      return setzeZusammen({ ...k, s: { ...s, stuecke: st.filter((x) => x !== g), kopf: [...s.kopf, ...g.texte], kopfZiele: [...s.kopfZiele, ...g.ziele], kadenz: s.kadenz ?? g.kadenz } });
    }
    // «70 Min locker, etwa 12–13 km»: dieselbe Einheit, in Kilometern.
    const km = teile.filter((x) => x.mass?.art === "strecke" && x.mass.w[0] >= 2000);
    const ohneKm = grund ? dauer : fest(auf) + fest(aus) + summe(teile.filter((x) => !km.includes(x)));
    if (km.length && nah(ohneKm, dauer, 0.1, 5)) teile = teile.filter((x) => !km.includes(x));
  }
  /** Traegt, was fuer die ganze Einheit gesagt ist (Kadenz, Hinweise): der laengste Teil, sonst die Grundlage. */
  const haupt = grund ?? [...teile].sort((a, b) => fest(b) - fest(a)).at(0) ?? null;

  // ── Zielwerte und Kadenz ──
  const hauptZiel = zielAus(s.hauptZiele, e);
  const kopfZiel = zielAus(s.kopfZiele, e);
  // «4×3 Min schnelle Beine, dazwischen ohne Vorgabe, Puls 110–130»: in einer leichten Einheit gilt der eine Wert fuer alles.
  const eigene = [...s.hauptZiele, ...s.kopfZiele, ...st.flatMap((x) => [...x.ziele, ...(x.pause?.ziele ?? [])])];
  const dahinter = leicht ? bloecke.flatMap((b) => b.pause?.dahinter ?? []) : [];
  const nurDahinter = dahinter.length > 0 && eigene.every((z) => dahinter.includes(z)) ? zielAus(dahinter, e) : undefined;
  const bodenZiel = zielAus([...(grund?.ziele ?? []), ...fuell.flatMap((x) => x.ziele)], e) ?? (leicht ? (hauptZiel ?? kopfZiel ?? nurDahinter) : undefined);
  /** Leichte Bloecke laufen im Band der Grundlage, harte im Band aus «Arbeitszeit im Zielband …» oder dem Kopf. */
  const erbt = (b: Stueck): WatchStepTarget | undefined => (leicht ? (k.innen ? (zielAus(k.innen.ziele, e) ?? bodenZiel) : bodenZiel) : (hauptZiel ?? (!grund && lang[0] === b ? kopfZiel : undefined)));
  const kadenzImKopf = KADENZ_TEILE.test([...s.kopf.map((t) => t.klar), ...st.map(klarVon)].join(" "));
  const kadenzFuer: Stueck | "boden" | null = !s.kadenz ? null : leicht ? (lang.length && !lang.some((b) => b.kadenz) && kadenzImKopf ? lang[0] : (haupt ?? "boden")) : (lang.at(0) ?? haupt ?? "boden");
  /** «14 Min unten, dann 14 Min oben. 170–180 Schritte/min»: ein Satz fuer den ganzen lockeren Lauf gilt fuer jeden Teil. */
  const fuerAlle = leicht && !lang.length && teile.length > 1 && teile.every((x) => !x.kadenz && fest(x) >= 5);
  const kadenzVon = (x: Stueck): KadenzStelle | null => x.kadenz ?? (x === kadenzFuer || (fuerAlle && teile.includes(x)) ? s.kadenz : null);
  const bodenKadenz = grund ? (kadenzVon(grund) ?? fuell.find((x) => x.kadenz)?.kadenz ?? null) : (fuell.find((x) => x.kadenz)?.kadenz ?? (kadenzFuer === "boden" ? s.kadenz : null));

  // ── Hinweise ohne eigenen Schritt ──
  const notizen = s.notizen.filter((n, i) => !(bloecke.some((b) => b.art === "kurz") && KURZER_REIZ.test(n.toLowerCase())) && !s.notizen.some((m, j) => j !== i && m.includes(n) && (m !== n || j < i)));
  const spiel = leicht && !lang.length && !haelften.length && SPIEL.test([...s.kopf, ...(haupt?.texte ?? []), ...fuell.flatMap((x) => x.texte)].map((t) => t.klar).join(" "));
  // «Kadenz-Blöcke, ca. 25 Min locker»: Abschnitte ohne Zahl. Wann, entscheidet er selbst.
  if (leicht && !lang.length && !notizen.length && !bodenKadenz && !(haupt && kadenzVon(haupt)) && kadenzImKopf) notizen.push(e.sport === "cycling" ? "immer wieder ein paar Minuten mit schnellen Beinen" : "immer wieder ein paar Minuten mit kurzen, schnellen Schritten");

  /**
   * Steht kein Wort da, heisst ein Teil «Locker». Das ist eine Annahme, und ein strenger Zielwert spricht dagegen, ebenso ein RPE
   * ab 5 oder eine Zone ab 3, egal in welchem Satz: «45 Min, RPE 7», «25 Min laufen. Hauptteil in Zone 4».
   */
  const widerspricht = (x: Stueck | null, ziele: ZielAngabe[]): boolean =>
    (ziele.length > 0 && ueberGrundlage(ziele, e) !== false) ||
    (!bloecke.length && !haelften.length && STRENGE_ANGABE.test(bejaht(gleichLang(e.detail))) && !teile.some((y) => y !== x && (y.ziele.length > 0 || istHart(klarVon(y)) || STRENGE_ANGABE.test(klarVon(y)))));
  const boden = (min: number): WatchSingleStep => {
    const x = grund ?? fuell[0] ?? null;
    const eigen = etikett(x ? x.texte : s.kopf, bodenKadenz, "grund", spiel);
    const worte = eigen.worte.length ? eigen.worte : etikett(s.kopf, null, "grund", spiel).worte;
    const ziele = !bodenZiel ? [] : ([x?.ziele, ...fuell.map((y) => y.ziele), s.hauptZiele, s.kopfZiele].find((z) => z?.length) ?? []);
    const stumm = !worte.length && widerspricht(x, ziele);
    // «45 Min, RPE 7»: die Zahl steht beim Teil, also steht sie auch auf der Uhr.
    const zusatz = stumm && !bloecke.length ? etikett(x ? x.texte : s.kopf, bodenKadenz, "last", spiel).zusatz : eigen.zusatz;
    return einzel("interval", min, ohneLeere({ target: bodenZiel, ...beschriftet({ ...eigen, zusatz, worte, ...(stumm ? { stumm } : {}) }, [x?.dazu, ...notizen]) }));
  };
  const teilSchritt = (x: Stueck, min = fest(x)): WatchSingleStep => {
    if (istAnlauf(x)) return { ...boden(min), ...ohneLeere({ target: zielAus(x.ziele, e) }) };
    // «5 Min an der Schwelle, 4 Min Pause, 4 Min an der Schwelle»: eine Pause ist es auch ohne Block.
    if (EIGENE_PAUSE.test(klarVon(x)) && !istHart(klarVon(x)) && x.mass && x !== teile[0] && (x !== teile[teile.length - 1] || !!aus?.mass))
      return mitMass(e.sport === "swimming" ? "rest" : "recovery", x.mass, x.mass.art === "strecke" ? x.mass.w[0] : min, ohneLeere({ target: zielAus(x.ziele, e), description: pausenText(klarVon(x)) }));
    const traegt = x === haupt;
    // «24 Min Fahrtspiel: 6 Min hart, 3 Min locker, 10 Min zügig, …»: der längste Teil hat sein eigenes Wort.
    const imSpiel = traegt && spiel && (SPIEL.test(klarVon(x)) || !istHart(klarVon(x)));
    const eigen = etikett(x.texte, kadenzVon(x), "last", imSpiel);
    // «15 Min einlaufen, 25 Min bei 4:50–5:00/km»: dass es der harte Teil ist, sagt nur die Arbeitszeit der Planzeile.
    // Bei «15 Min mittel, 15 Min hart» ist es der andere: der sagt es selbst.
    const nahArbeit = (m: number) => !!e.arbeitMin && nah(m, e.arbeitMin, 0.08, 1);
    const nurLocker = (worte: string[]) => worte.every((w) => LOCKERE_WORTE.has(w));
    const zielbereich = !leicht && !LOCKER.test(klarVon(x)) && nahArbeit(min) && !teile.some((y) => y !== x && (istHart(klarVon(y)) || !nurLocker(etikett(y.texte, null, "last").worte)) && nahArbeit(fest(y)));
    const ausKopf = etikett(s.kopf, null, leicht ? "grund" : "last", imSpiel).worte;
    // «30 Min durchgehend zügig» unter «30-Min-Feldtest»: der Titel sagt, dass es alles sein darf.
    const nenntTest = eigen.worte.some((w) => /^(?:Feldtest|Test|Zeitfahren|Maximal)$/.test(w));
    const test = !leicht && traegt && !nenntTest && istHart(klarVon(x)) ? etikett(s.kopf.slice(0, 1), null, "last").worte.find((w) => /^(?:Feldtest|Test|Zeitfahren)$/.test(w)) : undefined;
    const geht = e.sport === "running" && GEHTEIL.test(klarVon(x));
    // «3×5 Min bei 5:20/km, dann 5 Min bei 4:50/km», «30 Min locker, am Ende 10 Min bei 5:00/km»: neben Intervallen oder
    // einem lockeren Teil sagt das Ziel, wie. «Locker» waere hier falsch, auch wenn es im Titel steht.
    const nebenLockerem = teile.some((y) => y !== x && (y.ziele.length ? leichter(y.ziele, x.ziele, [1.1, 0.87, 0.92]) : LOCKER.test(klarVon(y))));
    // «10 Min bei 5:00/km, dann 10 Min bei 4:45/km, dann 10 Min bei 4:30/km»: drei Tempi, und keines heisst «Locker».
    const stufen = teile.filter((y) => y.ziele.length > 0).length > 1 && !s.kopf.some((t) => LOCKER.test(t.klar));
    const worte = test ? [test] : geht ? ["Gehen"] : zielbereich && nurLocker(eigen.worte) ? (!nurLocker(ausKopf) ? ausKopf : eigen.worte.includes("Moderat") ? eigen.worte : ["Im Zielbereich"]) : eigen.worte.length ? eigen.worte : (LOCKER.test(klarVon(x)) || /(?<![a-z])jogg/.test(klarVon(x))) && !istHart(klarVon(x)) ? ["Locker"] : nurLocker(ausKopf) && unbekannt(x.texte) ? [unbekannt(x.texte)!] : x.ziele.length && (nebenLockerem || stufen) && nurLocker(ausKopf) ? [] : ausKopf;
    const geerbt = !zielAus(x.ziele, e) && teile.length === 1 && ((traegt && !lang.length) || (leicht && x === k.innen));
    const ziel = zielAus(x.ziele, e) ?? (geerbt ? (hauptZiel ?? kopfZiel ?? nurDahinter) : undefined);
    const ziele = x.ziele.length ? x.ziele : geerbt && ziel ? [s.hauptZiele, s.kopfZiele, dahinter].find((z) => z.length)! : [];
    const stumm = !worte.length && ((x.ziele.length > 0 && (nebenLockerem || stufen || (bloecke.some((b) => b.art === "block") && !s.kopf.some((t) => LOCKER.test(t.klar))))) || (traegt ? widerspricht(x, ziele) : ziele.length > 0 && ueberGrundlage(ziele, e) !== false));
    return mitMass("interval", x.mass ?? { art: "zeit", w: [min, min] }, x.mass?.art === "strecke" ? x.mass.w[0] : min, ohneLeere({ target: ziel, ...beschriftet({ ...eigen, worte, ...(stumm ? { stumm } : {}) }, [x.dazu, ...(traegt ? notizen : [])]) }));
  };
  const rahmen = (art: "warmup" | "cooldown", x: Stueck | null, min = fest(x)): WatchSingleStep[] => {
    if (x?.mass?.art === "strecke") return [mitMass(art, x.mass, x.mass.w[0], ohneLeere({ target: zielAus(x.ziele, e), description: x.dazu }))];
    return min >= 1 ? [einzel(art, min, ohneLeere({ target: x ? zielAus(x.ziele, e) : undefined, description: x?.dazu }))] : [];
  };
  /** «Am Ende 10 Min zügig»: wo der Teil liegt. Steht dieselbe Zahl an zwei Orten, ist es offen, und die Gegenprobe entscheidet. */
  const ortVon = (x: Stueck | undefined): Platz | null => {
    const w = zeit(x?.mass);
    const gleiche = w ? k.mengen.filter((m) => m.art === "zeit" && !!m.n === bloecke.includes(x!) && m.w.every((min, i) => Math.abs(min - w[i]) < 0.02)) : [];
    const orte = gleiche.flatMap((m) => m.platz ?? []);
    return orte.every((o) => o.wort === orte[0].wort) ? (orte[0] ?? null) : null;
  };
  const flaeche = (min: number): WatchStep[] => (min >= 2 ? [boden(min)] : []);
  const bau = (b: Stueck, frei: number): WatchStep[] => blockSchritte(b, k, b.art === "kurz" ? kurzPause(b, e) : frei, erbt(b), kadenzVon(b));
  const blockZeit = (frei: number): number => bloecke.reduce((a, b) => a + minuten(bau(b, frei), e), 0);

  // ── Zwei Haelften ──
  const zwei = inHaelften();
  if (zwei) return zwei;

  // ── Ohne Bloecke: eine Grundlage oder ein Hauptteil, mit oder ohne Rahmen ──
  if (!bloecke.length) return ohneBloecke();

  // ── Mit Bloecken ──
  if (bloecke.some((b) => b.n === null)) return "Block ohne Anzahl";
  if (strecken.length && !testStrecke) return STRECKE_NEBEN_BLOECKEN;
  if (bloecke.some((b) => bau(b, 2).length === 0)) return "Surges länger als der Block";
  // Nennt der Text jede Zahl selbst, vom Einlaufen bis zum Auslaufen, gilt er, auch wenn die Planzeile mehr sagt: ein
  // lockeres Stueck in der Mitte stuende nirgends im Plan. Steht die laengere Dauer auch im Text («90 Min Rad. …»), ist
  // der Rest locker. Unter der halben Dauer beschreibt er nur einen Teil.
  const langeImText = !!grund || (s.ganzes?.[1] ?? 0) >= 0.9 * (dauer ?? 0);
  const selbst = !k.innen && !fuell.length && ausgeschrieben(st.filter((x) => x !== grund)) && fest(auf) + fest(aus) + summe(teile) + blockZeit(0) >= (langeImText ? 0.8 : 0.5) * (dauer ?? 0);
  const imLockeren = !!k.innen || (leicht ? !!grund || !teile.length || fuell.length > 0 : !!grund && !auf?.mass && !aus?.mass && LOCKER.test(klarVon(grund)));
  // «danach locker auslaufen, bis 100 Min voll sind»: was fehlt, ist das Auslaufen, keine Grundlage dazwischen.
  if (dauer && !selbst && imLockeren && !(aus?.bisVoll && !k.innen)) return inGrundlage(dauer);
  return derReiheNach();

  /** «15 Min einlaufen mit 3–4 Steigerungen»: sie gehoeren ans Einlaufen, wenn danach noch etwas kommt. */
  function nachDemEinlaufen(x: Stueck): boolean {
    const vor = st[st.indexOf(x) - 1];
    return x.art === "kurz" && x.lage !== "schluss" && vor?.art === "auf" && vor.satz === x.satz && (lang.length > 0 || teile.length > 0 || fuell.length > 0);
  }

  /** «Erste Hälfte 6:10–6:28/km, zweite Hälfte 5:50–6:05/km», «als Negative Split», «die letzten 10 Min zügig». */
  function inHaelften(): WatchStep[] | string | null {
    const negativ = leicht && NEGATIV.test([...s.kopf, ...st.flatMap((x) => x.texte)].map((t) => t.klar).join(" "));
    if (!haelften.length && !(negativ && !lang.length && teile.length <= 1)) return null;
    // «Erste Hälfte im Wald, zweite Hälfte auf der Strasse»: das Tempo bleibt dasselbe, und die Uhr hat nichts zu melden.
    const nenntTempo = (h: Stueck) => !!h.mass || !!h.ziele.length || !!h.kadenz || etikett(h.texte, null, "last").worte.length > 0 || TEMPOWORT.test(klarVon(h));
    if (!negativ && haelften.length === 2 && !haelften.some(nenntTempo)) return null;
    // «80 Min locker, die letzten 20 Min im Halbmarathontempo» bei 100 Minuten: zwei Teile, jeder mit seiner Zeit.
    // «10 Min einlaufen, dann 40 Min ruhig. Die letzten 20 Min zügig. 5 Min auslaufen»: 75 Minuten oder 55, je nachdem, ob
    // die 20 in den 40 stecken. Geplant waren 70, also stehen sie daneben.
    const nebeneinander = fest(auf) + fest(aus) + summe(teile) + summe(haelften);
    const naeher = !!dauer && Math.abs(nebeneinander - dauer) < Math.abs(nebeneinander - summe(haelften) - dauer) - 2 && nah(nebeneinander, dauer, 0.1, 5);
    if (dauer && !lang.length && teile.length && haelften.length && haelften.every((h) => h.mass) && (nah(nebeneinander, dauer, 0.05, 2) || naeher)) {
      return setzeZusammen({ ...k, s: { ...s, stuecke: st.map((x) => (x.art === "haelfte" ? { ...x, art: "teil" } : x)) } });
    }
    // «In der ersten Hälfte 10 Min zügig»: ein Teil darin, nicht die Haelfte selbst.
    if (haelften.length === 1 && dauer && fest(haelften[0]) > 0 && fest(haelften[0]) < dauer * 0.4 && ortVon(haelften[0])?.art === "frueh") {
      return setzeZusammen({ ...k, s: { ...s, stuecke: st.map((x) => (x.art === "haelfte" ? { ...x, art: "teil" } : x)) } });
    }
    // «STRUKTUR: 10 Min einrollen, 15 Min unten, 15 Min oben, 5 Min ausfahren»: beide stehen schon mit Minuten da.
    if (haelften.every((h) => !h.mass) && teile.length >= 2 && (!dauer || nah(fest(auf) + fest(aus) + summe(teile), dauer, 0.1, 5))) return null;
    if (lang.length) return haelften.length ? "Hälfte ohne Gegenstück" : null;
    // «30 Min am Stück: die ersten 10 zügig, die letzten 20 hart»: die Summe steht schon davor.
    const genau = haelften.reduce((a, h) => a + fest(h), 0);
    const daneben = teile.filter((x) => !(genau && nah(fest(x), genau, 0.02, 1)));
    // «die ersten 2 km ruhig»: wie lange das dauert, waere geraten, und die Mitte der Einheit ist es sicher nicht.
    // «Die letzten 20 Min zügiger: die letzten 20 Min im Marathontempo» sind nicht die ersten 20 und die letzten 80.
    const zweimalHinten = haelften.length === 2 && haelften.every((h) => ZWEITE.test(h.texte[0].klar));
    if (haelften.length > 2 || zweimalHinten || daneben.length > 1 || haelften.some((h) => h.mass?.art === "strecke")) return "Hälften nicht eindeutig";
    // «16 km Longrun, die letzten 20 Min zügig»: wie viele Minuten davor liegen, weiss niemand.
    if (daneben[0]?.mass?.art === "strecke") return "Strecke und Zeit gemischt";
    if (daneben.length && !leicht) return "Hälfte ohne Gegenstück";
    const basis = daneben[0] ?? grund;
    const gesamt = daneben[0] ? fest(daneben[0]) : (dauer ?? 0) - fest(auf) - fest(aus) - offen(auf) - offen(aus) - blockZeit(2);
    const [a, b] = haelften.length === 2 ? haelften : haelften[0] && ZWEITE.test(haelften[0].texte[0].klar) ? [null, haelften[0]] : [haelften[0] ?? null, null];
    const zweite = b && zeit(b.mass)?.[0];
    const erste = (a && zeit(a.mass)?.[0]) ?? (zweite != null ? Math.round(gesamt - zweite) : Math.round(gesamt / 2));
    const rest = Math.round(gesamt - erste);
    if (erste < 3 || rest < 3) return "Hälften nicht eindeutig";
    // Die Kadenz steht meist einmal, hinter der zweiten Haelfte, und gilt fuer beide.
    const kadenz = a?.kadenz ?? b?.kadenz ?? (basis ? kadenzVon(basis) : null) ?? bodenKadenz ?? s.kadenz;
    const imGanzen = (basis ? zielAus(basis.ziele, e) : undefined) ?? bodenZiel ?? hauptZiel ?? kopfZiel;
    const gemeinsam = a?.ziele.length || b?.ziele.length ? undefined : imGanzen;
    const umgekehrt = !!b && RUHIGER.test(klarVon(b)) && !(a && RUHIGER.test(klarVon(a)));
    // «20 Min zügig bei 4:50/km, die letzten 5 Min bei 4:30/km»: der andere Teil ist, was vom Ganzen gesagt ist.
    const vomGanzen = basis && !(a && b) ? etikett(basis.texte, null, "last") : null;
    const deutlich = !!basis && leichter(basis.ziele, (b ?? a)?.ziele ?? [], [1.1, 0.87, 0.92]);
    // «Locker» nur, wenn es der Text sagt oder nichts anderes dasteht: «30 Min bei 5:00/km, die letzten 10 bei 4:40/km».
    const nichtLocker = !!vomGanzen && (vomGanzen.worte.length ? !istLocker(vomGanzen.worte[0]) : basis!.ziele.length > 0 && ![...basis!.texte, ...s.kopf].some((t) => LOCKER.test(t.klar)));
    const teil = (h: Stueck | null, min: number, i: number): WatchSingleStep => {
      const worte = h ? etikett(h.texte, null, "last") : vomGanzen;
      // «20 Min locker, die ersten 5 Min ruhig»: danach ist es locker, nicht zügiger.
      const standard = !negativ && (h ? !nenntTempo(h) : a) ? "Locker" : umgekehrt ? ["Locker", "Locker, noch ruhiger"][i] : ["Locker, ruhig", "Locker, etwas zügiger"][i];
      // Deutlich schneller als der lockere Teil davor ist nicht mehr «Locker»: dann sagt es das Ziel.
      // «60 Min, die letzten 10 Min RPE 7»: dann sagt es die Zahl.
      const streng = !!h && !worte!.worte.length && (!!worte!.stumm || (ueberGrundlage(h.ziele, e) === true && ![...h.texte, ...s.kopf].some((t) => LOCKER.test(t.klar))));
      const text = worte?.worte.length && !istLocker(worte.worte[0]) ? zeile(worte) : streng ? zeile({ ...worte!, stumm: true }) : nichtLocker || (h && deutlich) ? "" : standard;
      return einzel("interval", min, ohneLeere({ target: (h ? zielAus(h.ziele, e) : vomGanzen ? imGanzen : undefined) ?? gemeinsam, description: [text, kadenz && !kadenz.grenze ? kadenzText(kadenz) : null, h?.dazu].filter(Boolean).join(", ") }));
    };
    return [...rahmen("warmup", auf, fest(auf) || offen(auf)), teil(a, erste, 0), teil(b, rest, 1), ...bloecke.flatMap((x) => bau(x, 2)), ...rahmen("cooldown", aus, fest(aus) || offen(aus))];
  }

  function ohneBloecke(): WatchStep[] | string {
    if (!teile.length) {
      if (!dauer) return "keine Dauer";
      const rest = dauer - fest(auf) - fest(aus) - offen(auf) - offen(aus);
      if (rest < 5) return "kein Hauptteil";
      return [...rahmen("warmup", auf, fest(auf) || offen(auf)), boden(Math.round(rest)), ...rahmen("cooldown", aus, fest(aus) || offen(aus))];
    }
    const liste = [auf?.mass ? auf : null, ...teile, aus?.mass ? aus : null].filter((x): x is Stueck => !!x);
    // «2 km einlaufen, 8 km zügig, 2 km auslaufen»: jeder Teil in Metern, keiner offen.
    if (liste.length > 1 && liste.every((x) => x.mass?.art === "strecke") && !grund && !fuell.length && (!auf || auf.mass) && (!aus || aus.mass)) return [...rahmen("warmup", auf), ...teile.map((x) => teilSchritt(x)), ...rahmen("cooldown", aus)];
    if (liste.some((x) => x.mass?.art === "strecke" && !(testStrecke && x === strecken[0]))) return liste.length > 1 ? "Strecke und Zeit gemischt" : [teilSchritt(liste[0])];
    const spannen = liste.map((x): Spanne => zeit(x.mass) ?? [fest(x), fest(x)]);
    const werte = dauer != null ? verteile(spannen, dauer) : spannen.map((x) => x[0]);
    const wert = (x: Stueck | null) => (x?.mass ? werte[liste.indexOf(x)] : 0);
    const rest = dauer != null ? dauer - werte.reduce((a, b) => a + b, 0) : 0;
    // «In der zweiten Hälfte 15 Min an der Schwelle», «am Ende 10 Min zügig»: davor und danach Grundlage.
    const ort = teile.length === 1 && rest >= 4 ? ortVon(teile[0]) : null;
    if (ort) {
      const [ein, ab] = [Math.min(offen(auf), rest), Math.min(offen(aus), rest)];
      const vorne = Math.max(vorDem(ort, rest - ab, wert(teile[0]), wert(auf), wert(aus) + ab), ein);
      return [...rahmen("warmup", auf, wert(auf) || ein), ...flaeche(vorne - ein), teilSchritt(teile[0], wert(teile[0])), ...flaeche(Math.round(rest) - vorne - ab), ...rahmen("cooldown", aus, wert(aus) || ab)];
    }
    // «Nach 15 Min lockerem Laufen 10 Min zügig, danach 15 Min locker»: was fehlt, sind genau diese 15 Minuten.
    const beginnt = teile.length > 1 && !fuell.length ? ortVon(teile[0]) : null;
    if (rest >= 2 && beginnt?.art === "nach" && !(auf && !auf.mass) && !(aus && !aus.mass) && [beginnt.ab![0] - wert(auf), beginnt.ab![0]].some((min) => nah(rest, min, 0.1, 2))) {
      return [...rahmen("warmup", auf, wert(auf)), boden(Math.round(rest)), ...teile.map((x) => teilSchritt(x, wert(x))), ...rahmen("cooldown", aus, wert(aus))];
    }
    const hart = !leicht && !grund && teile.some((x) => istHart(klarVon(x)));
    let [vor, nach] = [0, 0];
    let grundlage: "vor" | "nach" | null = null;
    if (rest >= 4) {
      const beide = verteileRahmen(rest, !auf?.mass, !aus?.mass, hart);
      if (hart && beide) [vor, nach] = beide;
      // «20 Min zügig, Rest locker» in einem lockeren Lauf: niemand beginnt damit, das Lockere liegt davor und danach.
      else if (!auf && istHart(klarVon(teile[0]))) {
        const [vorne, hinten] = verteileRahmen(rest, true, !aus?.mass, true)!;
        return [boden(vorne), ...teile.map((x) => teilSchritt(x, wert(x))), ...(aus ? rahmen("cooldown", aus, wert(aus) || hinten) : hinten ? [boden(hinten)] : [])];
      }
      else if ((auf && !auf.mass) || (aus && !aus.mass)) {
        vor = Math.min(offen(auf), rest);
        nach = aus?.bisVoll ? rest - vor : Math.min(offen(aus), rest - vor);
        // «Einlaufen, 30 Min zügig, auslaufen» in 60 Min, «…, danach austraben»: was übrig bleibt, ist das Ein- und Auslaufen
        // und kein vierter Teil.
        const enden = rest - vor - nach >= 2 && !fuell.length && !grund ? verteileRahmen(rest, !!auf && !auf.mass, !!aus && !aus.mass, false) : null;
        if (enden?.every((x) => x <= LAENGSTES_EINLAUFEN)) [vor, nach] = enden;
        else if (rest - vor - nach >= 5) grundlage = "nach";
      } else if (fuell.length) grundlage = st.indexOf(fuell[0]) < st.indexOf(teile[0]) ? "vor" : "nach";
      else if (auf?.mass && !aus && rest <= STANDARD.rahmen[1]) nach = rest;
      else if (!nah(dauer! - rest, dauer!, 0.15, 5)) return `Summe ${Math.round(dauer! - rest)} statt ${dauer} Min`;
    }
    const uebrig = Math.round(rest - vor - nach);
    return [
      ...rahmen("warmup", auf, wert(auf) || vor),
      ...(grundlage === "vor" ? [boden(uebrig)] : []),
      ...teile.map((x) => teilSchritt(x, wert(x))),
      ...(grundlage === "nach" ? [boden(uebrig)] : []),
      ...rahmen("cooldown", aus, wert(aus) || nach),
    ];
  }

  /** Die Bloecke stehen in der Grundlage: Steigerungen am Ende, alles andere in der Mitte. */
  function inGrundlage(ganz: number): WatchStep[] | string {
    const schwimmt = e.sport === "swimming";
    const andere = teile.filter((x) => x !== k.innen);
    const reihe = st.filter((x) => bloecke.includes(x) || andere.includes(x));
    const rand = fest(auf) + fest(aus);
    const imTeil = k.innen ? zeit(k.innen.mass)! : null;
    // Ein- und Auslaufen ohne Dauer bekommen Platz, solange die Einheit nicht laenger wird als geplant.
    const luft = Math.max(0, ganz * 1.08 + 1 - rand - summe(andere) - (imTeil ? imTeil[0] : blockZeit(schwimmt ? STANDARD.schwimmPause[0] : STANDARD.freiePause[0])));
    const vorMin = Math.min(offen(auf), Math.floor(luft));
    const nachMin = aus?.bisVoll ? Math.max(0, Math.round(ganz - rand - vorMin - summe(andere) - (imTeil ? imTeil[0] : 0))) : Math.min(offen(aus), Math.floor(luft) - vorMin);
    const raum = ganz - rand - vorMin - nachMin - summe(andere);
    const platzFuer = imTeil ? klemme(raum, imTeil) : raum;

    const freieWdh = lang.filter(brauchtPause).reduce((a, b) => a + pausenZahl(b, e.arbeitMin), 0);
    const jePause = freieWdh ? (platzFuer - blockZeit(0)) / freieWdh : 0;
    const halbe = Math.round(jePause * 2) / 2;
    // Ein- und Ausrollen sind genannt, sonst nichts: dann ist der Rest die Pause.
    const nurPausen = schwimmt || (!!auf && !!aus && !grund && !k.innen && !fuell.length && halbe >= 1.5 && halbe <= STANDARD.freiePause[1]);
    const frei = schwimmt ? klemme(halbe, STANDARD.schwimmPause) : nurPausen ? halbe : klemme(Math.round(jePause * 0.35), STANDARD.freiePause);

    let platz = schwimmt ? 0 : Math.round(platzFuer - blockZeit(frei));
    if (!schwimmt && (grund || k.innen) && platz < (grund ? 3 : 5)) return `Blöcke passen nicht in ${grund ? `${ganz} Min` : "den Teil davor"}`;
    if (platz < 2) platz = 0;
    const locker = (min: number): WatchStep[] => (min > 0 ? [k.innen ? teilSchritt(k.innen, min) : boden(min)] : []);

    // «Nach 20 Min 6×10 s Sprint …, danach locker bis zum Schluss»: dann stehen sie nicht am Ende.
    const gehtWeiter = (x: Stueck) => andere.length > 0 && fuell.some((f) => st.indexOf(f) > st.indexOf(x) && rx("(?<![a-z])(?:danach|anschliessend|nachher)(?![a-z])").test(f.texte.map((t) => gleichLang(t.roh)).join(" ")))
      // «Locker einlaufen, danach 5×4 Min …. Restliche Zeit ruhig»: das «danach» zählt vom Einlaufen, nicht vom Ganzen.
      || (!!auf && !ZULETZT.test(klarVon(x)) && fuell.some((f) => st.indexOf(f) > st.indexOf(x) && RESTLICHE.test(klarVon(f))));
    // «9 Min einrollen, danach 3×4 Min mit hoher Kadenz»: nach dem Einrollen, nicht am Schluss der Einheit.
    const nachAuf = (x: Stueck) => lang.includes(x) && st[st.indexOf(x) - 1]?.art === "auf" && !ZULETZT.test(klarVon(x));
    const amEnde = (x: Stueck) => bloecke.includes(x) && (ortVon(x) ? AM_SCHLUSS(ortVon(x)!) : (x.lage === "schluss" && !nachAuf(x)) || (x.art === "kurz" && x.lage !== "spaet")) && !gehtWeiter(x);
    const beimEinlaufen = reihe.filter(nachDemEinlaufen);
    // «10 Min Lauf-ABC. Danach 35 Min locker …»: was vor der Grundlage steht, kommt auch davor.
    const traeger = k.innen ?? grund ?? fuell[0];
    const vorab = !traeger ? [] : andere.filter((x) => st.indexOf(x) < st.indexOf(traeger) && !ortVon(x) && !istAnlauf(x) && !st.slice(0, st.indexOf(x)).some((y) => lang.includes(y)));
    const uebrige = reihe.filter((x) => !beimEinlaufen.includes(x) && !vorab.includes(x));
    let i = uebrige.length;
    while (i > 0 && amEnde(uebrige[i - 1])) i--;
    const [mitte, ende] = [uebrige.slice(0, i), uebrige.slice(i)];
    const ersterBlock = st.indexOf(mitte.find((x) => bloecke.includes(x)) ?? mitte[0]);
    // «sonst 85–95 U/min» gilt davor und danach, «danach locker weiter» nur danach.
    const danach = (!!auf || andere.some((x) => st.indexOf(x) < ersterBlock || !mitte.some((m) => bloecke.includes(m)))) && fuell.some((x) => st.indexOf(x) > ersterBlock && !rx("(?<![a-z])(?:sonst|übrige|davor|vorab|dazwischen)").test(klarVon(x)));
    // «15 Min einrollen, dann 3×5 Min …, danach locker weiter»: die Bloecke folgen aufs Einrollen.
    const anteil = !mitte.length ? 1 : grund || k.innen ? (danach ? 0 : mitte[0].lage === "spaet" ? 0.6 : 0.5) : danach || auf ? 0 : fuell.length ? 1 : 0.5;
    const ort = mitte.length === 1 ? ortVon(mitte[0]) : null;
    let vorne = ort ? vorDem(ort, platz, ganz - platz - rand - vorMin - nachMin, fest(auf) || vorMin, fest(aus) || nachMin) : Math.round(platz * anteil);
    if (vorne < 2) vorne = 0;
    if (platz - vorne < 2) vorne = platz;
    const schritte = (x: Stueck): WatchStep[] => (bloecke.includes(x) ? bau(x, frei) : [teilSchritt(x)]);
    // «Lauf in drei Blöcken. Block 1: locker, …. Danach austraben»: er beginnt schon locker, und der Rest ist das Austraben.
    const [erster] = mitte.length && !grund && !k.innen && !fuell.length && !auf && !vorab.length ? schritte(mitte[0]) : [];
    if (erster?.kind === "single" && erster.stepType === "interval" && erster.description && istLocker(erster.description)) vorne = 0;
    const insAus = vorne === 0 && !ende.length && !grund && !k.innen && !fuell.length && !!aus && !aus.mass && platz + nachMin <= LAENGSTES_EINLAUFEN ? platz : 0;
    return [...rahmen("warmup", auf, fest(auf) || vorMin), ...beimEinlaufen.flatMap(schritte), ...vorab.flatMap(schritte), ...locker(vorne), ...mitte.flatMap(schritte), ...locker(platz - vorne - insAus), ...ende.flatMap(schritte), ...rahmen("cooldown", aus, fest(aus) || nachMin + insAus)];
  }

  /** Eine harte Einheit: Einlaufen, Bloecke und Teile in der Folge des Texts, Auslaufen. */
  function derReiheNach(): WatchStep[] {
    const alleStuecke = st.filter((x) => bloecke.includes(x) || teile.includes(x));
    const reihe = [...alleStuecke.filter(nachDemEinlaufen), ...alleStuecke.filter((x) => !nachDemEinlaufen(x))];
    let frei = lang.some(brauchtPause) ? 2.5 : 0;
    const uebrig = () => (dauer != null ? dauer - fest(auf) - fest(aus) - summe(teile) - blockZeit(frei) : 0);
    // Ein- und Auslaufen stehen fest, die Pause nicht («bergab locker zurück»): dann ist die offene Zeit Pause.
    // Kuerzer als die Belastung wird sie nur, wenn die laenger als zwei Minuten geht.
    const freie = lang.filter(brauchtPause);
    const freieWdh = freie.reduce((a, b) => a + pausenZahl(b, e.arbeitMin), 0);
    if (freieWdh && auf?.mass && aus?.mass && !fuell.length) {
      const unten = klemme(Math.max(...freie.map(fest)), [STANDARD.kuerzestePause, STANDARD.freiePause[0]]);
      frei = klemme(frei + Math.floor((uebrig() / freieWdh) * 2) / 2, [unten, STANDARD.freiePause[1]]);
    }
    let rest = uebrig();
    const mehr = (x: Stueck | null): number => {
      const sp = zeit(x?.mass);
      const dazu = sp && rest > 0 ? Math.min(Math.floor(rest), sp[1] - sp[0]) : 0;
      rest -= dazu;
      return dazu;
    };
    let [aufMin, ausMin] = [fest(auf) + mehr(auf), fest(aus) + mehr(aus)];
    const teilMin = new Map(teile.map((x) => [x, fest(x) + mehr(x)]));
    // Eine Pause «3–4 Min» beginnt unten und geht nach oben, wenn die geplante Dauer Platz laesst.
    const mitPause = new Map<Stueck, Stueck>();
    for (const b of bloecke) {
      const p = zeit(b.pause?.mass);
      if (!p || p[0] === p[1]) continue;
      const dazu = pausenZahl(b, e.arbeitMin) * (p[1] - p[0]);
      if (rest < dazu * 0.8) continue;
      mitPause.set(b, { ...b, pause: { ...b.pause!, mass: { art: "zeit", w: [p[1], p[1]] } } });
      rest -= dazu;
    }
    let [davor, danach]: [WatchStep[], WatchStep[]] = [[], []];
    const ort = reihe.length === 1 ? ortVon(reihe[0]) : null;
    if (rest >= 4 && ort) {
      const vorne = vorDem(ort, rest, blockZeit(frei) + summe(teile), aufMin, ausMin);
      const hinten = Math.round(rest) - vorne;
      // Kurz ist es Ein- oder Auslaufen, sonst ein lockerer Teil.
      if (!auf?.mass && vorne <= LAENGSTES_EINLAUFEN) aufMin += vorne;
      else davor = flaeche(vorne);
      if (!aus?.mass && hinten <= STANDARD.aus[1]) ausMin += hinten;
      else danach = flaeche(hinten);
    } else if (rest >= 4) {
      // «Nach 20 Min 3×5 Min zügig»: die 20 Minuten davor sind das Einlaufen.
      const aufOffen = !auf?.mass && !istAnlauf(reihe[0]);
      const ein = aufOffen ? klemme(Math.round(rest / 2), [0, STANDARD.rahmen[1]]) : 0;
      // «Locker einlaufen, dann 5×4 Min …. Restliche Zeit ruhig laufen»: was übrig ist, kommt dahinter, wie es dasteht.
      const restDahinter = !aus?.bisVoll && fuell.length > 0 && st.indexOf(fuell[fuell.length - 1]) > Math.max(...reihe.map((x) => st.indexOf(x)));
      const beide = restDahinter ? null : aus?.bisVoll ? ([ein, rest - ein] as const) : verteileRahmen(rest, aufOffen, !aus?.mass, !leicht);
      if (restDahinter) {
        aufMin += ein;
        danach = flaeche(Math.round(rest - ein));
      }
      // «4 Stunden Rad, darin 2×30 Min Tempo»: zwei Stunden sind kein Einrollen, sondern die Ausfahrt, davor und danach.
      // Steht «inklusive Ein- und Ausfahren» da, ist es das Einrollen, so lang es auch wird.
      const genannt = EIN_UND_AUS.test(k.e.detail.toLowerCase());
      const [ausfahrt, ausklang] = [!auf && !genannt && !!beide && beide[0] > LAENGSTES_EINLAUFEN, !aus && !genannt && !!beide && beide[1] > LAENGSTES_EINLAUFEN];
      if (ausfahrt && !aus) [davor, danach] = [flaeche(Math.round(rest / 2)), flaeche(Math.round(rest) - Math.round(rest / 2))];
      else if (beide) {
        if (ausfahrt) davor = flaeche(Math.round(beide[0]));
        else aufMin += beide[0];
        if (ausklang) danach = flaeche(Math.round(beide[1]));
        else ausMin += beide[1];
      }
      else if (fuell.length && !restDahinter) danach = [boden(Math.round(rest))];
    }
    return [...rahmen("warmup", auf, Math.round(aufMin)), ...davor, ...reihe.flatMap((x) => (bloecke.includes(x) ? bau(mitPause.get(x) ?? x, frei) : [teilSchritt(x, teilMin.get(x))])), ...danach, ...rahmen("cooldown", aus, Math.round(ausMin))];
  }
}

/** So lang darf ein Einlaufen sein, das der Text nicht nennt. */
const LAENGSTES_EINLAUFEN = 20;

/** Die fehlenden Minuten auf Ein- und Auslaufen, wo der Text keine Dauer nennt. */
function verteileRahmen(rest: number, aufOffen: boolean, ausOffen: boolean, hart: boolean): [number, number] | null {
  if (!aufOffen && !ausOffen) return null;
  if (!aufOffen) return [0, rest];
  if (!ausOffen) return [rest, 0];
  const aus = klemme(Math.round(rest * 0.4), STANDARD.aus);
  // Ist es knapp, bekommt das Einlaufen vor einem harten Teil mehr als das Auslaufen.
  const knapp = hart ? Math.min(aus, Math.floor(rest / 2)) : aus;
  // Eine Minute Einlaufen ist keines.
  return rest - knapp < 2 ? [0, rest] : [rest - knapp, knapp];
}

// ── Der Satz ueber dem Aufbau ───────────────────────────────────────────────

/** Woran ein Satz als Hinweis zur Ausfuehrung zu erkennen ist. */
const HINWEIS = rx("(?<![a-z])(?:gleichmäss|kontrolliert|sauber|nicht (?:zu )?(?:schnell|hart|überzieh)|nicht den ersten|im selben (?:tempo|gefühl)|gleich(?:es|em) tempo|(?:kadenz|frequenz) hoch|locker bleiben|entspannt|steuer|nach gefühl|sekundär|ohne (?:druck|sprint)|keine? (?:sprint|tempodruck|endspurt)|unterhalt|sprech)");
/** Was daneben steht und dort nicht hingehoert: Planung, Essen, Messen. */
const KEIN_HINWEIS = rx("ankereinheit|gestrichen|fueling|essen|trinken|mahlzeit|notier|zonen|kalibrier|ersetzt|woche|geplant|verschieb|reiz|müde|runde in|strecke|wetter");
const AUFBAU_WORT = rx("(?<![a-z])(?:ein|aus)(?:zu)?(?:roll|lauf|läuf|fahr|trab)|pause|dazwischen");

/** Ein Ausfuehrungshinweis des Coachs: der erste kurze, ganze Satz ohne Zahl und ohne Aufbau, woertlich. */
function kurzSatz(teile: Satzteil[], original: string): string | null {
  const saetze = new Map<number, Satzteil[]>();
  for (const t of teile) saetze.set(t.satz, [...(saetze.get(t.satz) ?? []), t]);
  for (const liste of saetze.values()) {
    const klar = liste.map((t) => t.text).join("");
    if (!HINWEIS.test(klar) || KEIN_HINWEIS.test(klar) || /[\d§;]/.test(klar) || AUFBAU_WORT.test(klar)) continue;
    const ganz = original.slice(liste[0].ab, liste[liste.length - 1].bis).replace(/\s+/g, " ").trim();
    if (ganz.length >= 20 && ganz.length <= 110 && /^[A-ZÄÖÜ].*[.!]$/.test(ganz)) return ganz;
  }
  return null;
}

/** Nennt der Text keinen: ein fester Satz je Art der Einheit, wie sie sich anfuehlen soll. */
const SAETZE = {
  schwelle: "Fordernd, aber kontrolliert: kurze Sätze gehen noch.",
  hart: "Hart, aber gleichmässig: die letzte Wiederholung so sauber wie die erste.",
};
const FAST_ALLES_LOCKER = "Fast alles locker, nur der schnellere Teil darf fordern.";
const FAMILIEN: [RegExp, string][] = [
  [/Feldtest|Zeitfahren|^Test|\| Test/, "Ruhig angehen und dann so hart, wie du es gleichmässig bis zum Schluss halten kannst."],
  [/Renntempo|marathontempo/i, "Renntempo einüben: ruhig anlaufen, jede Wiederholung gleich."],
  [/Über der Schwelle/, "Fordernd mit kurzen Pausen: nach jedem Intervall ginge gerade noch eines."],
  [/Schwelle|Over-Under/, SAETZE.schwelle],
  [/VO2max|Hart|Maximal/, SAETZE.hart],
  [/Sweet Spot|Flott|Zügig(?! gehen|,? [\d–, ]*km)|(?:^|\| )(?:Tempo|Im Zielbereich)/, "Zügig und gleichmässig, nie am Anschlag."],
  [/Moderat/, "Spürbar fordernd, aber du kannst noch in ganzen Sätzen sprechen."],
];
const KURZE = /^(?:Steigerung|Antritt|Sprint|Hügelsprint|Beschleunigung|Locker-schnell)/;
function familienSatz(steps: WatchStep[], sport: WatchSport, titel: string, hart: boolean): string {
  const alle = steps.flatMap((s) => (s.kind === "repeat" ? s.steps : [s])).filter((s) => s.stepType === "interval");
  const texte = alle.map((s) => s.description ?? "").join(" | ");
  const imBlock = steps.flatMap((s) => (s.kind === "repeat" ? s.steps : [])).map((s) => s.description ?? "").filter((t) => !KURZE.test(t)).join(" | ");
  if (sport === "swimming") return "Locker und mit langen Zügen, die Pausen so lang wie nötig.";
  if ((sport === "walking" || /Zügig gehen/.test(texte)) && !/Schwelle|Hart/.test(texte)) return "Zügig, aber so, dass du dich die ganze Zeit unterhalten kannst.";
  const lang = steps.filter((s): s is WatchSingleStep => s.kind === "single" && s.stepType === "interval");
  const zeitVon = (liste: WatchSingleStep[]) => liste.reduce((a, s) => a + (s.durationMinutes ?? 0), 0);
  const zuegig = zeitVon(lang.filter((s) => !istLocker(s.description) && !WIE.test((s.description ?? "").split(", ")[0]) && !/^Kurze/.test(s.description ?? "")));
  if (zuegig > 0 && zeitVon(lang.filter((s) => istLocker(s.description))) > zuegig * 1.5) return FAST_ALLES_LOCKER;
  const treffer = FAMILIEN.find(([re]) => re.test(texte));
  if (treffer) return treffer[1];
  // «Bergauf, RPE 8–9»: worum es geht, sagt der Titel.
  if (/RPE (?:[7-9]|10)/.test(texte)) return rx("schwelle").test(titel) ? SAETZE.schwelle : SAETZE.hart;
  // «6×800 m» ohne ein Wort dazu: der Titel oder die Arbeitszeit sagt, dass es fordern soll.
  if (hart && steps.some((s) => s.kind === "repeat" && s.steps.some((x) => x.stepType === "interval" && !KURZE.test(x.description ?? "")))) {
    const imWechsel = minuten(steps.flatMap((s) => (s.kind === "repeat" ? Array.from({ length: s.iterations }, () => s.steps.filter((x) => x.stepType === "interval")).flat() : [])), { sport, title: titel, detail: "" });
    if (zeitVon(lang) > imWechsel * 1.5) return FAST_ALLES_LOCKER;
    return rx("schwelle").test(titel) ? SAETZE.schwelle : SAETZE.hart;
  }
  if (/Steigernd|steigernd/.test(texte)) return "Ruhig anfangen und gleichmässig steigern, ohne Sprint am Schluss.";
  if (/etwas zügiger/.test(texte)) return "Ruhig anfangen, danach etwas zügiger, aber immer locker.";
  if (/Hügelsprint|Sprint/.test(texte)) return "Locker bleiben, die Sprints kurz und frisch, danach ganz erholen.";
  if (/Schritte\/min|schnelle Schritte/.test(imBlock)) return "Locker laufen: in den Blöcken werden nur die Schritte schneller, nicht das Tempo.";
  if (/Schwerer Gang/.test(imBlock)) return "Langsam und mit Druck treten, der Oberkörper bleibt ruhig.";
  if (/U\/min|Schnelle Beine/.test(imBlock)) return "Locker treten: in den Blöcken drehen nur die Beine schneller, der Druck bleibt klein.";
  if (/Fahrtspiel/.test(texte)) return "Spiel mit dem Tempo, aber bleib so locker, dass du reden kannst.";
  if (/Antritt/.test(texte)) return `Locker ${sport === "cycling" ? "rollen" : "bleiben"}, die Antritte kurz und frisch, danach ganz erholen.`;
  if (/Steigerung|Beschleunigung|Locker-schnell/.test(texte)) return "Locker bleiben, die Steigerungen flott, aber nie im Sprint.";
  return "Locker: du kannst dich die ganze Zeit unterhalten.";
}
