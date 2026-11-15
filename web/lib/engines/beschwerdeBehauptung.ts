// Sagt die Antwort des Coachs etwas ueber Schmerz oder Verletzung, das nicht stimmen
// darf? Zwei Pruefungen, beide reine Textpruefung:
//
//   1. SPORTPAUSE OHNE EINTRAG. "Laufen bleibt gestrichen" — und unter den gemeldeten
//      Beschwerden (lib/beschwerden.ts) steht keine Pause fuer diese Sportart. Dann
//      aendert der Satz keinen Plan.
//   2. DIAGNOSE. "Am wahrscheinlichsten eine Zerrung", "typisch fuer eine
//      Muskelzerrung" — die App stellt nie eine Diagnose, auch keine vermutete.
//
// ── DER ANLASS (15.11.2026) ────────────────────────────────────────────────
// Ein Athlet meldete am 12.11. einen Stich in der Wade. Der Coach schrieb an drei
// Tagen "Laufen bleibt gestrichen" und nannte fuenfmal eine Diagnose ("Zerrung
// oder feine Faserlaesion", "eher ein bis zwei Wochen"). Im Plan standen fuenf Tage
// spaeter Intervalle, zwei Laeufe und ein Long Run. Dieselbe Familie wie die
// Skelett- und die Phasen-Behauptung: was die Antwort ueber einen Zustand sagt, den
// der Code fuehrt, wird gegen den Stand gelesen — und bei Widerspruch fasst die
// Schleife einmal nach (lib/engines/nachfassen.ts).
//
// ── WAS NICHT ZAEHLT ───────────────────────────────────────────────────────
// Krankheit ("kein Laufen, bis das Fieber weg ist") hat ihre eigene Struktur
// (lib/krankheit.ts). Eine Verneinung ("kein Riss"), eine Frage, eine Bedingung und
// was in Anfuehrungszeichen steht, ist keine Behauptung. Berichtet der Athlet eine
// Diagnose einer Fachperson, darf der Coach sie wiedergeben.

import type { Beschwerde } from "@/db/schema";
import { sperreAus } from "../beschwerden";
import type { SportFamilie } from "../sportFamilie";

export type BeschwerdeWiderspruch = {
  /** Die Antwort erklaert eine Sportart fuer pausiert, der Stand nicht. */
  pause?: { zitat: string; sport: string; stand: "kein-eintrag" | "nur-locker" };
  /** Die Antwort nennt eine Diagnose. */
  diagnose?: { zitat: string };
};

function normalisiere(s: string): string {
  return s.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss");
}

/** Was in Anfuehrungszeichen oder in einem Knopf-Marker steht, sind nicht die Worte des Coachs. */
function ohneZitate(s: string): string {
  return s
    .replace(/«[^»]*»/g, " ")
    .replace(/„[^“”"]*[“”"]/g, " ")
    .replace(/"[^"]*"/g, " ")
    .replace(/\[\[[^\]]*\]\]/g, " ");
}

function saetze(text: string): string[] {
  return ohneZitate(text)
    .split(/(?<=[.!?…])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

const kurz = (s: string): string => {
  const t = s.replace(/\s+/g, " ").replace(/\*\*/g, "").trim();
  return t.length > 160 ? `${t.slice(0, 157)}…` : t;
};

// ── 1. Sportpause ────────────────────────────────────────────────────────────

// `re`: die Sportart als Taetigkeit ("Laufen", "Laeufe"). `auchEinzeln`: dazu die Form,
// die auch EINE Einheit meint ("Lauf", "Rad") — nur fuer "kein … bis/fuer N Tage".
// Gemessen an 3'002 Antworten (15.11.2026): mit "Lauf" und "Rad" in jedem Muster
// galten "Der Lauf heute Abend ist raus" und "das Rad morgen ist gestrichen" als
// Sportpause — das sind einzelne Einheiten.
const SPORT: { familie: SportFamilie; name: string; re: string; auchEinzeln: string }[] = [
  { familie: "lauf", name: "Laufen", re: "laufen|joggen|jogging|lauftraining|laufeinheiten|laeufe", auchEinzeln: "laufen|joggen|jogging|lauftraining|laufeinheiten|laeufe|lauf" },
  { familie: "rad", name: "Radfahren", re: "radfahren|velofahren|radeinheiten", auchEinzeln: "radfahren|velofahren|radeinheiten|rad" },
  { familie: "schwimmen", name: "Schwimmen", re: "schwimmen|schwimmeinheiten", auchEinzeln: "schwimmen|schwimmeinheiten" },
  { familie: "fussball", name: "Fussball", re: "fussball|fussballspielen", auchEinzeln: "fussball|fussballspielen" },
];

/** Koerperstelle oder Schmerzwort — nur damit ist eine Sportpause eine Sache der Beschwerden. */
const SCHMERZ_UMFELD =
  /\b(?:schmerz\w*|zieht|ziehen|stich\w*|gestochen|sticht|zerr\w*|verletz\w*|wade\w*|knie\w*|sehne\w*|achilles\w*|huefte|oberschenkel|schienbein\w*|sprunggelenk|knoechel|fussgelenk|fusssohle|fuss|fuesse|mittelfuss\w*|zehe\w*|ferse|ruecken|schulter|leiste|adduktor\w*|muskel\w*|faser\w*|geschwollen|schwellung|entzuend\w*|beschwerde\w*|humpel\w*|hinke\w*)\b/;
const KRANKHEIT_UMFELD = /\b(?:fieber|husten|infekt\w*|erkaeltung|erkaeltet|grippe|halsweh|halsschmerz\w*|schnupfen|symptomfrei|krank\b|kranksein)\b/;

function pauseMuster(sport: string, auchEinzeln: string): RegExp[] {
  return [
    // "Laufen bleibt gestrichen", "Joggen ist kein Thema", "Laufen ist vorerst tabu"
    new RegExp(`\\b(?:${sport})\\b[^.!?\\n]{0,30}\\b(?:bleibt|bleiben|ist|sind)\\b[^.!?\\n]{0,25}\\b(?:gestrichen|pausiert|tabu|gesperrt|kein thema|verboten)\\b`),
    // "Kein Laufen fuer 48 Stunden", "kein Laufen, kein Rad, bis die Wade schmerzfrei ist",
    // "Kein Laufen mehr diese Woche" — mit einer Dauer oder Bedingung, nicht "kein Lauf mehr morgens".
    new RegExp(
      `\\bkein(?:e|en)?\\s+(?:einzige[rsn]?\\s+)?(?:${auchEinzeln})\\b[^.!?\\n]{0,60}(?:\\bfuer\\s+(?:\\d+|zwei|drei|vier|fuenf|ein paar)\\b|\\b(?:\\d+|zwei|drei|vier|fuenf|sechs|sieben)\\s*(?:tage?|stunden|wochen?)\\b|\\bbis\\b|\\bsolange\\b|\\bvorerst\\b|\\berstmal\\b|\\berst einmal\\b|\\bdiese woche\\b)`,
    ),
    // "laufen erst, wenn das Ziehen weg ist"
    new RegExp(`\\b(?:${sport})\\b[^.!?\\n]{0,15}\\berst(?: wieder)?,? wenn\\b`),
    // "wir pausieren das Laufen", "ich streiche die Laeufe"
    new RegExp(`\\b(?:pausier\\w*|streich\\w*)\\b[^.!?\\n]{0,40}\\b(?:${sport})\\b`),
    // "du darfst nicht joggen, bis …"
    new RegExp(`\\bnicht\\s+(?:mehr\\s+)?(?:${sport})\\b[^.!?\\n]{0,40}(?:\\bbis\\b|\\bsolange\\b|\\b\\d+\\s*(?:tage?|wochen?)\\b)`),
    // "Das Laufen faellt diese Woche aus", "wir lassen das Laufen weg",
    // "ich wuerde das Laufen pausieren, bis …" (Pruefer, 15.11.2026: fehlten)
    new RegExp(`\\b(?:${sport})\\b[^.!?\\n]{0,30}\\bfaellt\\b[^.!?\\n]{0,25}\\baus\\b`),
    new RegExp(`\\blass\\w*\\b[^.!?\\n]{0,30}\\b(?:${sport})\\b[^.!?\\n]{0,20}\\bweg\\b`),
    new RegExp(`\\b(?:${sport})\\b[^.!?\\n]{0,20}\\b(?:pausieren|streichen|weglassen|aussetzen)\\b`),
  ];
}

// Das Muster "erst, wenn" ist selbst eine Bedingung: dort zaehlt ein "wenn" nicht als Vorbehalt.
const ERST_WENN = 2;
const SPORT_MUSTER = SPORT.map((s) => ({ ...s, muster: pauseMuster(s.re, s.auchEinzeln) }));
/** Eine Bedingung zuerst ("Wenn es Donnerstag noch zieht, streichen wir …") ist keine Pause, die schon gilt. */
const BEDINGUNG_ZUERST = /^(?:[-*•]\s*)?(?:wenn|falls|sollte|sobald)\b/;
/** Ein Vorbehalt irgendwo im Satz ("… streichen wir das Laufen, wenn es Donnerstag noch zieht"). */
const VORBEHALT = /\b(?:wenn|falls|sollte|sobald)\b/;
/** Ein abgesagter Vereinstermin ("vom Trainer gestrichen") ist kein Fall fuer die Beschwerden. */
const TERMIN_ABSAGE = /\b(?:trainer\w*|abgesagt|absage|verein\w*)\b/;
/** Die Pause einer Uhr oder Aufzeichnung ("beim Laufen ist die Uhr pausiert"). */
const GERAET = /\b(?:uhr|garmin|aufzeichnung|auto-?pause|ampel)\b/;
/** Verneint: "Laufen ist nicht gestrichen", "ich streiche das Laufen nicht" (Pruefer, 15.11.2026). */
const VERNEINT =
  // Ohne Komma dazwischen: "pausieren, bis es nicht mehr zieht" ist keine Verneinung.
  /\bnicht\s+(?:mehr\s+)?(?:gestrichen|pausiert|tabu|gesperrt|verboten|ausfallen|weglassen|streichen|pausieren)\b|\b(?:streich\w*|pausier\w*)\b[^.!?\n,]{0,40}\bnicht\b|\bkein grund\b/;

/**
 * Erklaert die Antwort eine Sportart wegen Schmerz fuer pausiert? Liefert den Satz
 * und die Sportart, sonst null. `athletenText` zaehlt fuers Umfeld mit: "Kein Laufen
 * fuer 48 Stunden" als Antwort auf "es hat mir in die Wade gestochen".
 */
export function behauptetSportpause(antwort: string, athletenText = ""): { zitat: string; familie: SportFamilie; sport: string } | null {
  const ganz = normalisiere(ohneZitate(antwort));
  const umfeld = `${ganz} ${normalisiere(athletenText)}`;
  if (!SCHMERZ_UMFELD.test(umfeld)) return null;
  // Reine Krankheit ohne Koerperstelle in der Antwort selbst: Sache von lib/krankheit.ts.
  if (KRANKHEIT_UMFELD.test(ganz) && !SCHMERZ_UMFELD.test(ganz)) return null;
  for (const satz of saetze(antwort)) {
    const n = normalisiere(satz);
    if (/\?\s*$/.test(n) || BEDINGUNG_ZUERST.test(n) || TERMIN_ABSAGE.test(n) || GERAET.test(n) || VERNEINT.test(n)) continue;
    const vorbehalt = VORBEHALT.test(n);
    for (const s of SPORT_MUSTER) {
      if (s.muster.some((m, i) => m.test(n) && (!vorbehalt || i === ERST_WENN))) return { zitat: kurz(satz), familie: s.familie, sport: s.name };
    }
  }
  return null;
}

// ── 2. Diagnose ──────────────────────────────────────────────────────────────

const DIAGNOSE =
  "muskelzerrung|zerrung|muskelfaserriss|faserriss|faserlaesion|muskelbuendelriss|muskelriss|baenderriss|baenderdehnung|sehnenentzuendung|sehnenreizung|" +
  "sehnenscheidenentzuendung|tendinitis|tendinopathie|schleimbeutelentzuendung|bursitis|ermuedungsbruch|stressfraktur|stressreaktion|laeuferknie|runners knee|" +
  "schienbeinkantensyndrom|shin splints|knochenhautentzuendung|plantarfasziitis|fersensporn|achillodynie|meniskusriss|meniskusschaden|kreuzbandriss|" +
  "bandscheibenvorfall|ischias|arthrose|kompartmentsyndrom|bronchitis|lungenentzuendung|herzmuskelentzuendung|myokarditis|belastungsasthma|" +
  // Pruefer, 15.11.2026: "Entzuendung der Sehne", "Verhaertung", "Krampf" fehlten.
  "entzuendung|reizung|verhaertung|muskelverhaertung|krampf|wadenkrampf|muskelkrampf|ueberlastungsreaktion|ueberlastungsschaden";

const DIAGNOSE_RAHMEN = [
  // "Am wahrscheinlichsten eine Zerrung", "klingt nach einer Sehnenreizung", "typisch fuer eine Zerrung"
  new RegExp(
    `\\b(?:am wahrscheinlichsten|hoechstwahrscheinlich|sehr wahrscheinlich|wahrscheinlich|vermutlich|ich tippe auf|tippe ich auf|ich vermute|vermute ich|klingt nach|sieht nach|spricht fuer|deutet auf|passt zu|typisch fuer|das (?:typische |klassische )?bild einer|das ist (?:eine?|ein)|es ist (?:eine?|ein)|du hast (?:dir )?(?:eine?|ein)|nach dem bild ja)\\b[^.!?\\n]{0,80}\\b(?:${DIAGNOSE})\\b`,
  ),
  // "Eine Zerrung ist am wahrscheinlichsten", "Zerrung liegt nahe"
  new RegExp(`\\b(?:${DIAGNOSE})\\b[^.!?\\n]{0,40}\\b(?:ist (?:am )?wahrscheinlich\\w*|liegt nahe|wuerde passen|passt ins bild)\\b`),
];
/** In diesem Satz wird die Diagnose verneint, abgelehnt oder einer Fachperson zugeschrieben. */
const DIAGNOSE_AUSNAHME = new RegExp(
  `\\bkein(?:e|en|er)?\\s+(?:${DIAGNOSE})\\b|\\bnicht (?:unbedingt |zwingend )?(?:eine?n? )?(?:${DIAGNOSE})\\b|\\bob es (?:eine?n? )?(?:${DIAGNOSE})\\b|` +
    `\\bkann ich (?:von hier aus )?nicht\\b|\\bkeine diagnose\\b|\\bnicht diagnostizier\\w*|\\b(?:arzt|aerztin|physio\\w*|orthopaed\\w*|fachperson)\\b[^.!?\\n]{0,40}\\b(?:hat|sagt|meint|diagnos\\w*|festgestellt)\\b|\\blaut (?:dein\\w* )?(?:arzt|aerztin|physio\\w*|befund|mri|mrt)\\b|` +
    // Die Zuschreibung am Satzende: "Das ist eine Zerrung, sagt der Arzt." (Pruefer, 15.11.2026)
    `\\b(?:sagt|sagte|meint|meinte|diagnostiziert\\w*|stellte|hat festgestellt)\\b[^.!?\\n]{0,25}\\b(?:arzt|aerztin|physio\\w*|orthopaed\\w*|fachperson|doktor)\\b`,
);
/** Der Athlet berichtet selbst von einer Untersuchung — dann ist die Diagnose seine Auskunft. */
const FACHPERSON_IM_ATHLETENTEXT = /\b(?:arzt|aerztin|physio\w*|orthopaed\w*|sportmedizin\w*|mri|mrt|ultraschall|roentgen|befund|diagnos\w*|untersuch\w*)\b/;

/** Nennt die Antwort eine Diagnose als eigene Einschaetzung? Liefert den Satz, sonst null. */
export function nenntDiagnose(antwort: string, athletenText = ""): string | null {
  if (FACHPERSON_IM_ATHLETENTEXT.test(normalisiere(athletenText))) return null;
  for (const satz of saetze(antwort)) {
    const n = normalisiere(satz);
    if (/\?\s*$/.test(n)) continue;
    if (!DIAGNOSE_RAHMEN.some((m) => m.test(n))) continue;
    if (DIAGNOSE_AUSNAHME.test(n)) continue;
    return kurz(satz);
  }
  return null;
}

// ── Gegen den Stand ──────────────────────────────────────────────────────────

/**
 * Widerspricht die Antwort dem Stand der Beschwerden?
 *
 * `liste`: die gespeicherten Beschwerden NACH den Werkzeugen dieses Zuges — hat der
 * Coach die Pause gerade eingetragen, stimmt der Satz.
 */
export function beschwerdeWiderspruch(antwort: string, athletenText: string, liste: readonly Beschwerde[], heute: string): BeschwerdeWiderspruch | null {
  const w: BeschwerdeWiderspruch = {};
  const pause = behauptetSportpause(antwort, athletenText);
  if (pause) {
    const sperre = sperreAus(liste, heute);
    const grund = sperre.familien.get(pause.familie) ?? sperre.alle;
    if (!grund) w.pause = { zitat: pause.zitat, sport: pause.sport, stand: "kein-eintrag" };
    else if (grund.stufe !== "pause") w.pause = { zitat: pause.zitat, sport: pause.sport, stand: "nur-locker" };
  }
  const diagnose = nenntDiagnose(antwort, athletenText);
  if (diagnose) w.diagnose = { zitat: diagnose };
  return w.pause || w.diagnose ? w : null;
}

/** Der Nachsatz fuer die Nachfass-Runde. */
export function beschwerdeNachfassHinweis(w: BeschwerdeWiderspruch): string {
  const teile: string[] = [];
  if (w.pause) {
    teile.push(
      w.pause.stand === "kein-eintrag"
        ? `Du schreibst, ${w.pause.sport} sei gestrichen oder pausiert («${w.pause.zitat}») — aber es ist keine Beschwerde eingetragen, die das sperrt. ` +
            "Ohne Eintrag bleibt der Plan, wie er ist: die nächsten Einheiten dieser Sportart stehen weiter da. " +
            "Ruf JETZT manage_injury auf (action 'report' mit ort, sportarten und stufe 'pause' — oder 'update' zu einer offenen Beschwerde). " +
            "Hast du keine Pause wegen einer Beschwerde gemeint, formulier den Satz so, dass er zum Plan passt."
        : `Du schreibst, ${w.pause.sport} sei gestrichen oder pausiert («${w.pause.zitat}») — unter "## Beschwerden" steht dafür aber «nur locker» (die Sportart ist erlaubt, ohne Intensität). ` +
            "Ist es wieder schlechter, führ den Stand nach (manage_injury 'update' mit den Angaben). Sonst sag, was dort steht.",
    );
  }
  if (w.diagnose) {
    teile.push(
      `Du nennst eine Diagnose («${w.diagnose.zitat}»). Das darfst du nicht — auch keine wahrscheinlichste, keine "typisch für" und keine Heilungsdauer. ` +
        "Schreib die Antwort neu: sag, dass du das von hier aus nicht beurteilen kannst, was du aus seinen Angaben fürs Training ableitest, " +
        "und bei welchen Zeichen (Schwellung, Wärme, Druckschmerz, Belastung nicht möglich, nach zwei Wochen nicht besser) eine Fachperson es ansehen soll.",
    );
  }
  return teile.join("\n");
}

/** Fuer die Diagnose-Spur (coach_last_turn.nachfassGrund). */
export function beschwerdeGrund(w: BeschwerdeWiderspruch): string {
  return [w.pause ? "beschwerde-pause" : "", w.diagnose ? "diagnose" : ""].filter(Boolean).join("+");
}
