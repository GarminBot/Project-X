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
import { bejaht, gleichLang, leseText, rx, type Mass, type Satzteil, type Spanne } from "./bauplanLesen";
import { gleich, istHart, klarVon, KURZER_REIZ, LOCKER, nah, sammle, SPRINT, zeit, type Art, type Sammlung, type Stueck, type Text } from "./bauplanRollen";
import { geschaetzteMinuten } from "./strukturPruefung";

// ── Zielwerte ───────────────────────────────────────────────────────────────

/** Einzelne Zahl als enges Band, Obergrenze als Band darunter: ein Ziel braucht auf der Uhr zwei Grenzen. */
const BAND = STARTWERTE.uhrSchritte.band;

function zielAus(angaben: ZielAngabe[], e: BauplanEingabe): WatchStepTarget | undefined {
  if (e.fuehrt === "gefuehl") return undefined;
  const offen = angaben.filter((a) => !a.kontrolle && !a.abbruch && (!e.fuehrt || a.groesse === e.fuehrt));
  const erste = offen[0];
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
  [rx("(?:min(?:uten)?|km|(?<![a-z])ftp)[ -]*test(?![a-z])|testblock|^[\\s,;]*test\\s*[:(]"), "Test"],
  [rx("bergauf|hügelan|am berg|im anstieg|steil"), "Bergauf"],
  [rx("all-?out|(?<![a-z])maximal(?! (?:[\\d§]|aerob))"), "Maximal"],
  // «Der Z2-Deckel gilt hart» meint streng, nicht anstrengend.
  [rx("(?<![a-z])(?<!(?:deckel|grenze|gilt|gelten|bleibt|limit) )hart(?:e|es|en)?(?![a-z]| (?:einhalten|begrenz|gedeckelt|gilt|bleibt))"), "Hart"],
  [rx("(?<![a-z])zügig[a-z]*\\s+(?:gehen|gehtempo)"), "Zügig gehen"],
  [rx("(?<![a-z])zügig(?!er|[a-z]*\\s+geh)"), "Zügig"],
  [rx("(?<![a-z])(?:flott(?!er)|locker-schnell)"), "Flott"],
  [rx("tempo-?(?:dauer)?(?:lauf|block|blöck|abschnitt|teil|einheit)|(?<![a-z])tdl(?![a-z])"), "Tempo"],
  // «1 Min schnell», nicht «so schnell du kannst» oder «nicht zu schnell».
  [rx("(?<![a-z-])(?<!(?:so|zu|wie) )schnell(?![a-z]|\\s+(?:genug|wie|du|start|angeh|beginn|los))"), "Schnell"],
  [rx("(?<![a-z])moderat"), "Moderat"],
  [rx("hohe[rn]? (?:kadenz|trittfrequenz)|schnelle[rn]? beine"), "Schnelle Beine"],
  [rx("kurze[rn]?,? (?:und )?schnelle[rn]? schritte"), "Kurze, schnelle Schritte"],
  [rx("kurze[rn]?,? (?:und )?leichte[rn]? schritte"), "Kurze, leichte Schritte"],
  [rx("(?:niedrige|tiefe)[rn]? (?:kadenz|trittfrequenz)|kraftausdauer"), "Schwerer Gang"],
  [rx("lauf-?abc"), "Lauf-ABC"],
  [rx("drills?(?![a-z])|technik"), "Technik"],
  [rx("(?<![a-z])(?:stretching|dehnen|mobil)"), "Dehnen"],
  [rx("(?<![a-z])(?:steady|gleichmässig)"), "Gleichmässig"],
  [rx("(?<![a-z])(?:locker|leicht(?! (?:über|supra|unter|an|hüg|well|schnell|erhöht|zügig))|ruhig|grundlage)"), "Locker"],
  [SPIEL, "Fahrtspiel"],
];
/** «4–5 Abschnitte von 2 Min etwas flotter» in einem lockeren Lauf: nicht hart, aber auch nicht «Locker» wie der Rest. */
const ETWAS = rx("(?<![a-z])(?:etwas|leicht|ein wenig|ein bisschen|minim)\\s+(?:flotter|zügiger|schneller)");
const LOCKERE_WORTE = new Set(["Zügig gehen", "Locker", "Gleichmässig", "Moderat", "Fahrtspiel"]);
/** Wie sich ein lockerer Schritt anfuehlt: darf neben «Locker» stehen. */
const WIE = /^(?:Technik|Dehnen|Lauf-ABC|Schnelle Beine|Kurze, (?:schnelle|leichte) Schritte)$/;
const RPE = /rpe\s*(?:~|ca\.?|um|von|bei|:|=)?\s*(\d+(?:[.,]\d)?)(?:\s*(?:-|bis)\s*(\d+(?:[.,]\d)?))?/;
const GEHTEMPO = /(\d+(?:[.,]\d)?)\s*-\s*(\d+(?:[.,]\d)?)\s*km\/h/;

const kadenzText = (k: KadenzStelle): string => {
  const [a, b] = k.band;
  return `${a === b ? a : `${a}-${b}`} ${k.familie === "lauf" ? "Schritte/min" : "U/min"}`;
};

/** Worte: was es ist («An der Schwelle»). Zusatz: woran man es misst («RPE 8», «170-180 Schritte/min»). */
type Etikett = { worte: string[]; zusatz: string[] };

/** `last`: Hauptteil · `block`: Wiederholung · `grund`: Grundlage, dort steht nur, was locker ist. */
function etikett(texte: Text[], kadenz: KadenzStelle | null, art: "last" | "block" | "grund", spiel = false): Etikett {
  const klar = texte.map((t) => t.klar).join(" ");
  const alle = WORTE.filter(([re, w]) => re.test(klar) && !(art === "block" && w === "Fahrtspiel")).map(([, w]) => w);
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
  if (art === "block" && !hart.length && ETWAS.test(klar)) worte = ["Locker", "etwas zügiger"];

  const roh = texte.map((t) => t.roh.toLowerCase().replace(/[–—]/g, "-")).join(" ");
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
  return { worte: worte.slice(0, 2), zusatz };
}
/** «170-180 Schritte/min» allein sagt nicht, wie: ausserhalb der Kadenz-Bloecke ist es locker. */
const zeile = (e: Etikett, ...dazu: (string | undefined)[]): string =>
  [...(e.worte.length ? e.worte : ["Locker"]).map((w, i) => (i ? w.replace(/^(?:Kurze|Schnelle)/, (x) => x.toLowerCase()) : w)), ...e.zusatz, ...dazu].filter(Boolean).join(", ");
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
};

/** Wie viele Wiederholungen: die untere Zahl, ausser die Arbeitszeit der Planzeile sagt genau eine andere. */
function anzahl(b: Stueck, arbeitMin: number | null | undefined): number {
  const n = b.n!;
  const je = zeit(b.mass)?.[0];
  if (n[0] === n[1] || !je || !arbeitMin) return n[0];
  const passt = arbeitMin / (je * (b.serien?.[0] ?? 1));
  return passt > n[0] && passt <= n[1] && Math.abs(passt - Math.round(passt)) < 0.01 ? Math.round(passt) : n[0];
}

/** Wo der Text keine Pause nennt, gehoert eine freie dazu. «6×(3 Min + 2 Min)» laeuft durch. */
const brauchtPause = (b: Stueck): boolean => !b.pause?.mass && !(b.wechsel.length && !b.pause);

/** Ein Block mit allen Wiederholungen, bei Serien einer je Serie. `freie` ist die Pause, wenn der Text keine nennt. */
function blockSchritte(b: Stueck, k: Kontext, freie: number, erbt: WatchStepTarget | undefined, kadenz: KadenzStelle | null): WatchStep[] {
  const { e } = k;
  const kurz = b.art === "kurz";
  const n = anzahl(b, e.arbeitMin);
  const m: Mass = b.mass ?? { art: "zeit", w: [STANDARD.steigerung, STANDARD.steigerung] };
  const ziel = zielAus(b.ziele, e) ?? (kurz ? undefined : erbt);
  const last = mitMass("interval", m, m.w[0], ohneLeere({ target: ziel, description: blockName(b, k, kadenz) }));

  const p = b.pause;
  const pm = p?.mass ?? null;
  const pZiel = p ? zielAus(p.ziele.map((z) => ({ ...z, nebenteil: false })), e) : undefined;
  const pText = p ? pausenText(klarVon(p)) : undefined;
  const pausenArt: WatchSingleStep["stepType"] = e.sport === "swimming" ? "rest" : "recovery";
  const pause = pm ? mitMass(pausenArt, pm, pm.w[0], ohneLeere({ target: pZiel, description: pText })) : einzel(pausenArt, freie, ohneLeere({ target: pZiel, description: pText }));

  const wechsel = b.wechsel.map((w) => {
    const name = etikett(w.texte, null, "block");
    return mitMass("interval", w.mass, w.mass.w[0], ohneLeere({ target: zielAus(w.ziele, e), description: [...name.worte, ...name.zusatz].join(", ") }));
  });
  let kinder: WatchSingleStep[] = [last, ...wechsel, ...(brauchtPause(b) || pm ? [pause] : [])];
  if (b.surge) {
    // Surges im Intervall: Grundlast und Surge im Wechsel, zusammen so lang wie das Intervall.
    const s = b.surge;
    const grundlast = m.w[0] / s.n[0] - s.mass.w[0];
    if (grundlast <= 0) return [];
    const paar = [{ ...last, durationMinutes: rundeMin(grundlast) }, einzel("interval", s.mass.w[0], ohneLeere({ target: zielAus(s.ziele, e), description: "Surge" }))];
    kinder = [...Array.from({ length: s.n[0] }, () => paar).flat(), pause];
  }
  const eine: WatchRepeatStep = { kind: "repeat", iterations: n, steps: kinder };
  const serien = b.serien?.[0] ?? 1;
  if (serien <= 1) return n === 1 ? kinder : [eine];
  const sp = b.serienpause;
  const zwischen = einzel("recovery", zeit(sp?.mass)?.[0] ?? 3, ohneLeere({ target: sp ? zielAus(sp.ziele, e) : undefined, description: "Serienpause" }));
  return Array.from({ length: serien }, (_, i) => (i + 1 < serien ? [eine, zwischen] : [eine])).flat();
}

function blockName(b: Stueck, k: Kontext, kadenz: KadenzStelle | null): string | undefined {
  const eigen = etikett(b.texte, kadenz, "block");
  if (b.art === "kurz") {
    const name = kurzName(klarVon(b), k.e.sport);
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
  const worte = eigen.worte.length ? eigen.worte.map((w) => (genauer && w === "An der Schwelle" ? genauer : w)) : eigen.zusatz.length || hart.length ? hart : kopf.worte;
  const rpe = eigen.worte.length || eigen.zusatz.some((z) => /^RPE/.test(z)) ? [] : kopf.zusatz.filter((z) => /^RPE/.test(z));
  const imWechselMitGehen = k.e.sport === "running" && !!b.pause && rx("lauf").test(klarVon(b)) && pausenText(klarVon(b.pause)) === "Gehen";
  return [...worte, ...eigen.zusatz, ...rpe].join(", ") || (imWechselMitGehen ? "Laufen" : undefined);
}

/** Der Name, den der Text zuerst nennt: «Steigerungsläufe … — Antritt und Laufökonomie» sind Steigerungen. */
function kurzName(klar: string, sport: WatchSport): string {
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
  return erste?.name ?? (sport === "cycling" ? "Antritt" : "Steigerung");
}

function pausenText(klar: string): string | undefined {
  if (rx("trab").test(klar)) return "Traben";
  if (rx("geh(?:pause|en)").test(klar)) return "Gehen";
  if (rx("an der wand").test(klar)) return "Pause an der Wand";
  if (rx("roll(?!schritt)").test(klar)) return "Locker rollen";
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
  const s = sammle(g.teile, e.detail, e);
  if (typeof s === "string") return { ok: false, grund: s };
  // «dann die Rampe bis zum Abbruch»: wie lange das geht, weiss vorher niemand.
  if (OFFENES_ENDE.test(bejaht(g.text))) return { ok: false, grund: "Test bis zum Abbruch" };
  const dauer = e.durationMin && e.durationMin > 0 ? e.durationMin : s.ganzes ? s.ganzes[1] : null;
  const titel: Text = { klar: bejaht(leseText(e.title, false).text), roh: e.title };
  const fremde = s.stuecke.some((x) => x.fremd);
  const k: Kontext = { e, s: { ...s, stuecke: s.stuecke.filter((x) => !x.fremd), kopf: [titel, ...s.kopf] }, dauer };

  // Mehrere Lesarten («5×6 Min» im Kopf und nochmals im Ablauf, «60 Min» als Summe): zuerst die woertliche.
  // Liegt sie weit neben der geplanten Dauer, gilt die, die ihr am naechsten kommt.
  let beste: { steps: WatchStep[]; daneben: number } | null = null;
  let grund = "kein Aufbau";
  for (const lesart of lesarten(k)) {
    const steps = setzeZusammen(lesart);
    if (typeof steps === "string") {
      grund = steps;
      continue;
    }
    if (!steps.length) continue;
    // «6×200 m, danach kurz austraben», und die geplante Dauer ist schon voll: drei Minuten, solange die Einheit damit noch passt.
    const kurzAus = dauer && steps.at(-1)!.kind === "repeat" && minuten(steps, e) + 3 - dauer < 8 ? lesart.s.stuecke.find((x) => x.art === "aus" && !x.mass) : undefined;
    if (kurzAus) steps.push(einzel("cooldown", 3));
    const fehlt = harterTeilFehlt(steps, e, titel.klar);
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
    // Sagt der Text jede Zahl selbst, kommt der Aufbau zurueck, auch wenn die Planzeile etwas anderes sagt: «2 Serien à
    // 10×40/20 s» sind 46 Minuten, auch neben einer alten 28. Was dann gilt, entscheidet generateWatchSteps.
    // Weniger als die halbe Dauer: dann beschreibt der Text nur einen Teil der Einheit.
    const passt = !dauer || nah(ist, dauer, 0.15, 5) || (ist >= dauer * 0.5 && ausgeschrieben(lesart.s.stuecke.filter((x) => x !== kurzAus)));
    if (!passt) {
      if (!beste) grund = `Summe ${Math.round(ist)} statt ${dauer} Min`;
      continue;
    }
    // «15 Min einlaufen mit 4 Steigerungen»: danach, wie es dasteht, solange die Dauer damit ungefaehr stimmt.
    if (lesart.zweifel && beste && beste.daneben <= Math.max(5, 0.08 * (dauer ?? 0))) continue;
    if (!beste || daneben < beste.daneben - 1) beste = { steps, daneben };
    if (dauer && nah(ist, dauer, 0.06, 3)) break;
  }
  if (!beste) return { ok: false, grund };
  return { ok: true, steps: beste.steps, kurz: kurzSatz(g.teile, e.detail) ?? familienSatz(beste.steps, e.sport, titel.klar, !istLeicht(k)) };
}

const OFFENES_ENDE = rx("bis (?:zum |zur )?(?:abbruch|erschöpfung|ausbelastung)");
const HARTER_TITEL = rx("schwelle|vo§|intervall|(?<![a-z])hit(?![a-z])|tempo(?:lauf|dauer)|zeitfahren|feldtest|rampentest|ftp-?test|wettkampftempo|renntempo|sweet");

/**
 * «Schwellenreiz als Cruise-Intervalle, ca. 50 Min»: der harte Teil ist versprochen, aber nicht
 * beschrieben. Daraus duerfen keine 50 Minuten «Locker» werden.
 */
function harterTeilFehlt(steps: WatchStep[], e: BauplanEingabe, titel: string): string | null {
  const last = (s: WatchStep): WatchSingleStep[] =>
    s.kind === "repeat" ? Array.from({ length: s.iterations }, () => s.steps.filter((x) => x.stepType === "interval")).flat() : s.stepType === "interval" && !istLocker(s.description) ? [s] : [];
  const arbeit = minuten(steps.flatMap(last), e);
  if (e.arbeitMin && e.arbeitMin >= 5) return arbeit < e.arbeitMin * 0.75 ? `${Math.round(arbeit)} statt ${e.arbeitMin} Min Arbeitszeit` : null;
  return arbeit === 0 && HARTER_TITEL.test(titel) ? "harter Teil ohne Aufbau" : null;
}

/** Eine leichte Einheit: nichts in ihr braucht ein Aufwaermen, die offene Zeit ist Grundlage. */
function istLeicht({ e, s }: Kontext): boolean {
  if (e.arbeitMin && e.arbeitMin >= 5) return false;
  return !HARTER_TITEL.test(s.kopf[0]?.klar ?? "") && !s.stuecke.some((x) => x.art === "block" && !x.kadenz && istHart(klarVon(x)));
}

/** Minuten, die der Text selbst nennt. */
const genannt = (st: Stueck[], e: BauplanEingabe): number =>
  st.reduce((a, x) => a + (zeit(x.mass)?.[1] ?? 0) * (x.n?.[0] ?? 1) * (x.serien?.[0] ?? 1) + (zeit(x.pause?.mass)?.[1] ?? 0) * (x.n?.[0] ?? 1) + (x.mass?.art === "strecke" ? minuten([mitMass("interval", x.mass, x.mass.w[0])], e) * (x.n?.[0] ?? 1) : 0), 0);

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
  const drin = k.s.stuecke.filter((x) => x.art === "kurz" && x.n && (x.imEinlaufen === "sicher" || (!!auch && x.imEinlaufen === auch)));
  if (!auf || !minAuf || !drin.length) return k;
  const dafuer = minuten(drin.flatMap((b) => blockSchritte(b, k, kurzPause(b, k.e), undefined, null)), k.e);
  const davor = Math.round(minAuf[0] - dafuer);
  if (davor < 3) return k;
  const kuerzer: Stueck = { ...auf, mass: { art: "zeit", w: [davor, davor + minAuf[1] - minAuf[0]] } };
  return { ...k, s: { ...k.s, stuecke: k.s.stuecke.map((x) => (x === auf ? kuerzer : x)) } };
}

function lesarten(roh: Kontext): Kontext[] {
  const k = steigerungenImEinlaufen(roh);
  const aus = [k];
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
  if (summe && st.some((x) => x !== summe && x.art === "teil" && x.mass)) mit(st.filter((x) => x !== summe), { kopf: [...k.s.kopf, ...summe.texte], kopfZiele: [...k.s.kopfZiele, ...summe.ziele], kadenz: k.s.kadenz ?? summe.kadenz });
  // «30 Min locker, am Ende 4×20 s Antritte, 5 Min ausrollen» bei 35 Minuten: die Antritte gehoeren zu den 30.
  const erster = st.findIndex((x) => x.art === "block" || x.art === "kurz");
  const leicht = istLeicht(k);
  const innen = st.slice(0, Math.max(0, erster)).findLast((x) => x.art === "teil" && zeit(x.mass) && !istHart(klarVon(x)) && (leicht || LOCKER.test(klarVon(x))));
  if (innen) aus.push({ ...k, innen });
  // «20 Min locker. 3×5 Min mit 95–105 U/min, dazwischen je 2 Min» bei 25 Minuten.
  if (innen && st.some((x) => x.art === "block" && x.kadenz) && nah(zeit(innen.mass)![1], k.dauer, 0.25, 5)) mit(st.map((x) => (x === innen ? { ...x, mass: { art: "zeit", w: [k.dauer!, k.dauer!] } } : x)));
  return aus;
}

/** «ca. 46 Min», «Dauer 45–50 Min», «insgesamt rund 60 Min»: nur eine Zahl, kein Wort dazu, was zu tun ist. */
const NUR_ZAHL = rx("^[\\s,;:.(=-]*(?:(?:(?:gesamt|total)?dauer|gesamt|insgesamt|total|zusammen|das sind|macht|also|ca\\.?|rund|etwa|ungefähr|~)[\\s:]*)*[\\d.,:\\s-]+(?:min(?:uten)?|h|std|stunden?)?[\\s.).,;:]*$");
const NEGATIV = rx("negativ[a-z]*[ -]?split");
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
  /** Ein- oder Auslaufen, genannt, aber ohne Dauer. */
  const offen = (x: Stueck | null): number => {
    if (!x || x.mass) return 0;
    return rx("(?<![a-z])kurz").test(klarVon(x)) ? klemme(Math.round((dauer ?? 0) * 0.1), STANDARD.rahmenKurz) : klemme(Math.round((dauer ?? 0) * 0.15), STANDARD.rahmen);
  };

  // «40 Min locker»: das Ganze, wenn es der geplanten Dauer entspricht und noch etwas danebensteht.
  let grund: Stueck | null = null;
  if (dauer && bloecke.length + (auf?.mass ? 1 : 0) + (aus?.mass ? 1 : 0) + haelften.length + teile.length > 1) {
    grund = teile.find((x) => zeit(x.mass) && (nah(zeit(x.mass)![0], dauer, 0.06, 2) || nah(zeit(x.mass)![1], dauer, 0.06, 2) || (zeit(x.mass)![0] <= dauer && zeit(x.mass)![1] >= dauer))) ?? null;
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
  // «3×4 Min mit schnellen Beinen, dazwischen frei, Puls 118–136»: in einer leichten Einheit gilt der eine Wert fuer alles.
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

  const boden = (min: number): WatchSingleStep => {
    const x = grund ?? fuell[0] ?? null;
    const eigen = etikett(x ? x.texte : s.kopf, bodenKadenz, "grund", spiel);
    const worte = eigen.worte.length ? eigen.worte : etikett(s.kopf, null, "grund", spiel).worte;
    return einzel("interval", min, ohneLeere({ target: bodenZiel, ...beschriftet({ ...eigen, worte }, [x?.dazu, ...notizen]) }));
  };
  const teilSchritt = (x: Stueck, min = fest(x)): WatchSingleStep => {
    const traegt = x === haupt;
    const eigen = etikett(x.texte, kadenzVon(x), "last", traegt && spiel);
    // «15 Min einlaufen, 25 Min bei 4:50–5:00/km»: dass es der harte Teil ist, sagt nur die Arbeitszeit der Planzeile.
    const zielbereich = !leicht && !!e.arbeitMin && !LOCKER.test(klarVon(x)) && nah(min, e.arbeitMin, 0.08, 1);
    const ausKopf = etikett(s.kopf, null, leicht ? "grund" : "last", traegt && spiel).worte;
    const nurLocker = (worte: string[]) => worte.every((w) => LOCKERE_WORTE.has(w));
    // «30 Min durchgehend zügig» unter «30-Min-Feldtest»: der Titel sagt, dass es alles sein darf.
    const nenntTest = eigen.worte.some((w) => /^(?:Feldtest|Test|Zeitfahren|Maximal)$/.test(w));
    const test = !leicht && traegt && !nenntTest && istHart(klarVon(x)) ? etikett(s.kopf.slice(0, 1), null, "last").worte.find((w) => /^(?:Feldtest|Test|Zeitfahren)$/.test(w)) : undefined;
    const geht = e.sport === "running" && GEHTEIL.test(klarVon(x));
    const worte = test ? [test] : geht ? ["Gehen"] : zielbereich && nurLocker(eigen.worte) ? (nurLocker(ausKopf) ? ["Im Zielbereich"] : ausKopf) : eigen.worte.length ? eigen.worte : ausKopf;
    const ziel = zielAus(x.ziele, e) ?? (teile.length === 1 && ((traegt && !lang.length) || (leicht && x === k.innen)) ? (hauptZiel ?? kopfZiel ?? nurDahinter) : undefined);
    return mitMass("interval", x.mass ?? { art: "zeit", w: [min, min] }, x.mass?.art === "strecke" ? x.mass.w[0] : min, ohneLeere({ target: ziel, ...beschriftet({ ...eigen, worte }, [x.dazu, ...(traegt ? notizen : [])]) }));
  };
  const rahmen = (art: "warmup" | "cooldown", x: Stueck | null, min = fest(x)): WatchSingleStep[] => {
    if (x?.mass?.art === "strecke") return [mitMass(art, x.mass, x.mass.w[0], ohneLeere({ target: zielAus(x.ziele, e), description: x.dazu }))];
    return min >= 1 ? [einzel(art, min, ohneLeere({ target: x ? zielAus(x.ziele, e) : undefined, description: x?.dazu }))] : [];
  };
  const bau = (b: Stueck, frei: number): WatchStep[] => blockSchritte(b, k, b.art === "kurz" ? kurzPause(b, e) : frei, erbt(b), kadenzVon(b));
  const blockZeit = (frei: number): number => bloecke.reduce((a, b) => a + minuten(bau(b, frei), e), 0);

  // ── Zwei Haelften ──
  const zwei = inHaelften();
  if (zwei) return zwei;

  // ── Ohne Bloecke: eine Grundlage oder ein Hauptteil, mit oder ohne Rahmen ──
  if (!bloecke.length) return ohneBloecke();

  // ── Mit Bloecken ──
  if (bloecke.some((b) => b.n === null)) return "Block ohne Anzahl";
  if (strecken.length && !testStrecke) return "Strecke neben Blöcken";
  if (bloecke.some((b) => bau(b, 2).length === 0)) return "Surges länger als der Block";
  // Nennt der Text jede Zahl selbst, gilt er, auch wenn die Planzeile etwas mehr sagt.
  const selbst = !k.innen && !fuell.length && ausgeschrieben(st.filter((x) => x !== grund)) && fest(auf) + fest(aus) + summe(teile) + blockZeit(0) >= 0.8 * (dauer ?? 0);
  const imLockeren = !!k.innen || (leicht ? !!grund || !teile.length || fuell.length > 0 : !!grund && !auf?.mass && !aus?.mass && LOCKER.test(klarVon(grund)));
  if (dauer && !selbst && imLockeren) return inGrundlage(dauer);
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
    // «80 Min locker, die letzten 20 Min im Halbmarathontempo» bei 100 Minuten: zwei Teile, jeder mit seiner Zeit.
    if (dauer && !lang.length && teile.length && haelften.every((h) => h.mass) && nah(fest(auf) + fest(aus) + summe(teile) + summe(haelften), dauer, 0.05, 2)) {
      return setzeZusammen({ ...k, s: { ...s, stuecke: st.map((x) => (x.art === "haelfte" ? { ...x, art: "teil" } : x)) } });
    }
    // «STRUKTUR: 10 Min einrollen, 15 Min unten, 15 Min oben, 5 Min ausfahren»: beide stehen schon mit Minuten da.
    if (haelften.every((h) => !h.mass) && teile.length >= 2 && (!dauer || nah(fest(auf) + fest(aus) + summe(teile), dauer, 0.1, 5))) return null;
    if (lang.length) return haelften.length ? "Hälfte ohne Gegenstück" : null;
    // «30 Min am Stück: die ersten 10 zügig, die letzten 20 hart»: die Summe steht schon davor.
    const genau = haelften.reduce((a, h) => a + fest(h), 0);
    const daneben = teile.filter((x) => !(genau && nah(fest(x), genau, 0.02, 1)));
    if (haelften.length > 2 || daneben.length > 1) return "Hälften nicht eindeutig";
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
    const gemeinsam = a?.ziele.length || b?.ziele.length ? undefined : ((basis ? zielAus(basis.ziele, e) : undefined) ?? bodenZiel ?? hauptZiel ?? kopfZiel);
    const umgekehrt = !!b && RUHIGER.test(klarVon(b)) && !(a && RUHIGER.test(klarVon(a)));
    const teil = (h: Stueck | null, min: number, i: number): WatchSingleStep => {
      const worte = h ? etikett(h.texte, null, "last") : null;
      // «20 Min locker, die ersten 5 Min ruhig»: danach ist es locker, nicht zügiger.
      const text = worte?.worte.length && !istLocker(worte.worte[0]) ? zeile(worte) : !h && a && !negativ ? "Locker" : umgekehrt ? ["Locker", "Locker, noch ruhiger"][i] : ["Locker, ruhig", "Locker, etwas zügiger"][i];
      return einzel("interval", min, ohneLeere({ target: h && zielAus(h.ziele, e) ? zielAus(h.ziele, e) : gemeinsam, description: [text, kadenz && !kadenz.grenze ? kadenzText(kadenz) : null, h?.dazu].filter(Boolean).join(", ") }));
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
    if (liste.some((x) => x.mass?.art === "strecke" && !(testStrecke && x === strecken[0]))) return liste.length > 1 ? "Strecke und Zeit gemischt" : [teilSchritt(liste[0])];
    const spannen = liste.map((x): Spanne => zeit(x.mass) ?? [fest(x), fest(x)]);
    const werte = dauer != null ? verteile(spannen, dauer) : spannen.map((x) => x[0]);
    const wert = (x: Stueck | null) => (x?.mass ? werte[liste.indexOf(x)] : 0);
    const rest = dauer != null ? dauer - werte.reduce((a, b) => a + b, 0) : 0;
    // «In der zweiten Hälfte 18 Min knapp unter der Schwelle»: davor und danach Grundlage.
    if (teile.length === 1 && teile[0].lage === "spaet" && rest >= 10) {
      const vorne = Math.round(Math.max(rest * 0.6, dauer! / 2 - wert(auf)));
      return [...rahmen("warmup", auf, wert(auf)), boden(vorne), teilSchritt(teile[0], wert(teile[0])), ...(rest - vorne >= 2 ? [boden(rest - vorne)] : []), ...rahmen("cooldown", aus, wert(aus))];
    }
    const hart = !leicht && !grund && teile.some((x) => istHart(klarVon(x)));
    let [vor, nach] = [0, 0];
    let grundlage: "vor" | "nach" | null = null;
    if (rest >= 4) {
      const beide = verteileRahmen(rest, !auf?.mass, !aus?.mass, hart);
      if (hart && beide) [vor, nach] = beide;
      else if ((auf && !auf.mass) || (aus && !aus.mass)) {
        vor = Math.min(offen(auf), rest);
        nach = Math.min(offen(aus), rest - vor);
        if (rest - vor - nach >= 5) grundlage = "nach";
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
    const nachMin = Math.min(offen(aus), Math.floor(luft) - vorMin);
    const raum = ganz - rand - vorMin - nachMin - summe(andere);
    const platzFuer = imTeil ? klemme(raum, imTeil) : raum;

    const freieWdh = lang.filter(brauchtPause).reduce((a, b) => a + anzahl(b, e.arbeitMin) * (b.serien?.[0] ?? 1), 0);
    const jePause = freieWdh ? (platzFuer - blockZeit(0)) / freieWdh : 0;
    const halbe = Math.round(jePause * 2) / 2;
    // Ein- und Ausrollen sind genannt, sonst nichts: dann ist der Rest die Pause.
    const nurPausen = schwimmt || (!!auf && !!aus && !grund && !k.innen && !fuell.length && halbe >= 1.5 && halbe <= STANDARD.freiePause[1]);
    const frei = schwimmt ? klemme(halbe, STANDARD.schwimmPause) : nurPausen ? halbe : klemme(Math.round(jePause * 0.35), STANDARD.freiePause);

    let platz = schwimmt ? 0 : Math.round(platzFuer - blockZeit(frei));
    if (!schwimmt && (grund || k.innen) && platz < (grund ? 3 : 5)) return `Blöcke passen nicht in ${grund ? `${ganz} Min` : "den Teil davor"}`;
    if (platz < 2) platz = 0;
    const flaeche = (min: number): WatchStep[] => (min > 0 ? [k.innen ? teilSchritt(k.innen, min) : boden(min)] : []);

    // «Nach 20 Min 6×10 s Sprint …, danach locker bis zum Schluss»: dann stehen sie nicht am Ende.
    const gehtWeiter = (x: Stueck) => andere.length > 0 && fuell.some((f) => st.indexOf(f) > st.indexOf(x) && rx("(?<![a-z])(?:danach|anschliessend|nachher)(?![a-z])").test(f.texte.map((t) => gleichLang(t.roh)).join(" ")));
    const amEnde = (x: Stueck) => bloecke.includes(x) && (x.lage === "schluss" || (x.art === "kurz" && x.lage !== "spaet")) && !gehtWeiter(x);
    const beimEinlaufen = reihe.filter(nachDemEinlaufen);
    const uebrige = reihe.filter((x) => !beimEinlaufen.includes(x));
    let i = uebrige.length;
    while (i > 0 && amEnde(uebrige[i - 1])) i--;
    const [mitte, ende] = [uebrige.slice(0, i), uebrige.slice(i)];
    const ersterBlock = st.indexOf(mitte.find((x) => bloecke.includes(x)) ?? mitte[0]);
    // «sonst 85–95 U/min» gilt davor und danach, «danach locker weiter» nur danach.
    const danach = (!!auf || andere.some((x) => st.indexOf(x) < ersterBlock || !mitte.some((m) => bloecke.includes(m)))) && fuell.some((x) => st.indexOf(x) > ersterBlock && !rx("(?<![a-z])(?:sonst|übrige|davor|vorab|dazwischen)").test(klarVon(x)));
    // «15 Min einrollen, dann 3×5 Min …, danach locker weiter»: die Bloecke folgen aufs Einrollen.
    const anteil = !mitte.length ? 1 : grund || k.innen ? (danach ? 0 : mitte[0].lage === "spaet" ? 0.6 : 0.5) : danach || auf ? 0 : fuell.length ? 1 : 0.5;
    let vorne = Math.round(platz * anteil);
    if (vorne < 2) vorne = 0;
    if (platz - vorne < 2) vorne = platz;
    const schritte = (x: Stueck): WatchStep[] => (bloecke.includes(x) ? bau(x, frei) : [teilSchritt(x)]);
    return [...rahmen("warmup", auf, fest(auf) || vorMin), ...beimEinlaufen.flatMap(schritte), ...flaeche(vorne), ...mitte.flatMap(schritte), ...flaeche(platz - vorne), ...ende.flatMap(schritte), ...rahmen("cooldown", aus, fest(aus) || nachMin)];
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
    const freieWdh = freie.reduce((a, b) => a + anzahl(b, e.arbeitMin) * (b.serien?.[0] ?? 1), 0);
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
      const dazu = anzahl(b, e.arbeitMin) * (b.serien?.[0] ?? 1) * (p[1] - p[0]);
      if (rest < dazu * 0.8) continue;
      mitPause.set(b, { ...b, pause: { ...b.pause!, mass: { art: "zeit", w: [p[1], p[1]] } } });
      rest -= dazu;
    }
    let danach: WatchStep[] = [];
    if (rest >= 4) {
      const beide = verteileRahmen(rest, !auf?.mass, !aus?.mass, !leicht);
      if (beide) [aufMin, ausMin] = [aufMin + beide[0], ausMin + beide[1]];
      else if (fuell.length) danach = [boden(Math.round(rest))];
    }
    return [...rahmen("warmup", auf, Math.round(aufMin)), ...reihe.flatMap((x) => (bloecke.includes(x) ? bau(mitPause.get(x) ?? x, frei) : [teilSchritt(x, teilMin.get(x))])), ...danach, ...rahmen("cooldown", aus, Math.round(ausMin))];
  }
}

/** Die fehlenden Minuten auf Ein- und Auslaufen, wo der Text keine Dauer nennt. */
function verteileRahmen(rest: number, aufOffen: boolean, ausOffen: boolean, hart: boolean): [number, number] | null {
  if (!aufOffen && !ausOffen) return null;
  if (!aufOffen) return [0, rest];
  if (!ausOffen) return [rest, 0];
  const aus = klemme(Math.round(rest * 0.4), STANDARD.aus);
  // Ist es knapp, bekommt das Einlaufen vor einem harten Teil mehr als das Auslaufen.
  const knapp = hart ? Math.min(aus, Math.floor(rest / 2)) : aus;
  return [rest - knapp, knapp];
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
