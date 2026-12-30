/**
 * Der letzte Blick auf einen Coach-Text, bevor ein Athlet ihn liest.
 * (R-136 und R-154, 23.12.2026)
 *
 * ── DER ANLASS ──────────────────────────────────────────────────────────────
 * In 60 Tagen Produktion standen vereinzelt Namen aus dem Maschinenraum in
 * Nachrichten: `edit_planned_workouts`, `avg_hr`, `durationMin`, `watchEligible`,
 * und Saetze wie «Das Werkzeug hat es gerade bestätigt» oder «das gibt das
 * Werkzeug nicht zurück». Eine Regel im Prompt gab es laengst — eine Grenze im
 * Prompt ist keine.
 *
 * ── ZWEI STUFEN, STRENG GETRENNT ────────────────────────────────────────────
 *   still bereinigen  Der Text ist gut, nur ein Wort darin ist unseres. Es wird
 *                     ersetzt oder umgeformt, und die Nachricht geht hinaus.
 *                     → `fuerAthleten` (jeder Ausgang), Gruende in `bereinigt`
 *   neu erzeugen      Der Text selbst ist verdorben: chinesische oder kyrillische
 *                     Zeichen mitten im Satz, oder ein hingeschriebener statt
 *                     ausgefuehrter Werkzeug-Aufruf. Den Inhalt kann hier niemand
 *                     retten, das Modell muss noch einmal ran.
 *                     → `neuErzeugen` mit Grund. Die Stellen, die ein Modell rufen
 *                     (lib/chatbot.ts, app/api/coach/route.ts, lib/proaktivRunde.ts),
 *                     fassen genau einmal nach; bleibt es dabei, gilt `notfassung`.
 *
 * ── KEIN SATZ GEHT VERLOREN ─────────────────────────────────────────────────
 * Umgeformt wird, gestrichen nur, was fuer sich nichts sagt (eine Klammer mit
 * einem Feldnamen, ein Feldname ohne deutsches Wort). «Block», «System», das
 * Werkzeug in der Satteltasche, Markennamen, Adressen, Codes, #hashtags, @namen
 * und die Marker am Ende einer Nachricht ([[rpe: …]]) bleiben unberuehrt. Ein Text
 * ohne Treffer kommt byte-gleich zurueck.
 *
 * Rein, ohne Datenbank und ohne Import eines Werkzeugs (tests/werkzeugImportKreis).
 */
import { ohneDokumentVerweise, verweisFilter } from "./internesWissen";
import { ohneWerkzeugReste } from "./textFormat";

export type StillGrund = "dokumentverweis" | "werkzeug-reste" | "werkzeugname" | "feldname" | "innenleben" | "modellname";
export type NeuGrund = "fremde-schrift" | "werkzeug-aufruf";
export type NeuBefund = { grund: NeuGrund; /** Die Stelle, gekuerzt — fuer Log und Nachfass-Hinweis. */ beleg: string };

export type AusgabeBefund = {
  /** Still bereinigt. Nie leer, wenn im Eingang etwas stand. */
  text: string;
  bereinigt: StillGrund[];
  /** Gesetzt: der Text ist verdorben und muss neu erzeugt werden. */
  neu: NeuBefund | null;
};

// ── WAS NIE ANGEFASST WIRD ──────────────────────────────────────────────────

const GESCHUETZT = new RegExp(
  [
    String.raw`\[\[[^\]]{0,300}\]\]`, // Marker (lib/chatMarker.ts)
    String.raw`https?:\/\/[^\s<>]+`,
    String.raw`www\.[^\s<>]+`,
    String.raw`[\w.+-]+@[\w-]+\.[\w.-]+`,
    String.raw`(?<![\w/#@])[@#][\p{L}\w.]+`,
    String.raw`[\w-]+\.(?:pdf|fit|gpx|tcx|csv|ics|png|jpe?g|heic|docx?|xlsx?)(?!\w)`,
  ].join("|"),
  "giu",
);
const AUF = "\uE010";
const ZU = "\uE011";

function mitSchutz(text: string, arbeit: (t: string) => string): string {
  const stellen: string[] = [];
  const maskiert = text.replace(GESCHUETZT, (m) => `${AUF}${stellen.push(m) - 1}${ZU}`);
  return arbeit(maskiert).replace(new RegExp(`${AUF}(\\d+)${ZU}`, "g"), (_g, i: string) => stellen[Number(i)]);
}

// ── NAMEN AUS DEM CODE ──────────────────────────────────────────────────────

/** Ein Werkzeug: englisches Verb, Unterstrich. So heisst jedes Werkzeug des Coachs (Waechter: tests/ausgabeFilter.test.mjs). */
const WERKZEUG = String.raw`(?<![\w-])(?:get|set|edit|update|create|delete|manage|log|push|schedule|find|consult|search|fetch|list)_[a-z0-9_]+(?!\w)`;
// Der Backtick steht als Regex-Escape da, nie als Zeichen: der Verkleinerer von Next setzt Konstanten
// in die Vorlagen unten ein, und ein echter Backtick beendete sie mitten im Muster. Der Build
// scheiterte daran, die Tests nicht (Waechter: tests/verkleinert.test.mjs).
const CODE_ZEICHEN = String.raw`\x60?`;
const WERKZEUG_IN_CODE = CODE_ZEICHEN + WERKZEUG + String.raw`(?:\(\))?` + CODE_ZEICHEN;

/**
 * Ein Feld aus Datenbank oder Werkzeug-Antwort. Bewusst an Vor- und Endungen
 * gebunden statt «alles mit Unterstrich»: `max_muster` ist ein Benutzername,
 * iPhone und maxHF sind normale Woerter.
 */
const FELD_SCHLANGE = String.raw`(?:(?:avg|user|athlete|activity|planned|session|watch|gesamt|distance|duration|niederschlag)_[a-z0-9_]+|[a-z][a-z0-9]*(?:_[a-z0-9]+)*_(?:id|hr|km|min|sec|sek|at|type|typ|pace|watts|kg|pct|count|score|status|distance|duration|cadence|wahrscheinlichkeit))`;
const FELD_KAMEL = String.raw`(?:(?:avg|user|athlete|activity|planned|session|watch|gesamt|distance|duration|started|niederschlag|resting)(?:[A-Z][a-z0-9]+)+|[a-z]{3,}(?:[A-Z][a-z0-9]+)*(?:Min|Km|Hr|Id|Typ|Type|Watts|Pct|Sek|Sec|Eligible))`;
/**
 * Felder und Werte der Werkzeuge ohne eine der Endungen oben (R-136, Pruefpunkt 32; 25.12.2026). Eine Liste und
 * kein Muster fuer jeden Grossbuchstaben im Wort: «dieForm» und «zweiJacken» sind Tippfehler aus echten
 * Nachrichten, und da darf kein Satz wegfallen. Vollstaendig haelt sie tests/ausgabeFilter.test.mjs: dort
 * geht jeder Name aus den Schemas der Werkzeuge hindurch.
 */
const FELD_LISTE = (
  "abUhr allDay allergienText alltagSchmerzfrei armPumpRpe armRpe arztAbgeklaert aufWunsch belastungstestSchmerzfrei birthDate birthYear bisUhr " +
  "carbsPro100g cardioRpe clearFeedback cmjCm coachStyle customZones dauerGrenzen dauerGrenzenAufheben endDate endTime essenHinweise fahrtagVerfuegbarkeit " +
  "fatPro100g festeRegeln festeRegelnAufheben fixFaelltAus fuerAlle garminAutoPush gripLinksPlus10 gripLinksPost gripLinksPre gripRechtsPlus10 gripRechtsPost " +
  "gripRechtsPre gueltigBis harteErstNachmittagsAn harteErstNachmittagsAufheben heightCm hmAb hmAuf hoechsterPunktM hoursAgo hyroxDivision indexFingerCm " +
  "jedeWoche kcalPro100g keinRuhetagAn keinRuhetagAufheben keineDoppelAn keineDoppelAufheben keineIntensitaetAn keineIntensitaetAufheben keinePause " +
  "koerperkompositionGeklaertAm lthrRide lthrRun makroplanEntfernen makroplanVon menstrualFlow mentalRpe methodologyPreference morgenCheck morgenDanach " +
  "morningBriefingEnabled morningBriefingLatest morningBriefingTime nachtsErlaubt neuerWertBestaetigt nieVormittagsAn nieVormittagsAufheben nurDiesen nurPruefen " +
  "outcomeNote pauseWochen preferPowerTargets proteinG proteinPro100g replyLength schmerzBelastung schwelleBestaetigt secondarySports sleepHours " +
  "sourcePriority sportartenFrei startTime streichreihenfolgeAufheben stressScore testProtokoll textVorlieben textVorliebenAufheben toDate toSlot umfangMinuten " +
  "trainingAgeYears trainingApproach trainingSkeleton trainingSkeletonAufheben trainingSkeletonEntfernen verbindungTrennen versatzProzent weeklyGoalHours " +
  "weightKg wettkampfKalender wochenregelnAufheben selberTag tagDanach tagDavor zielPace z1Max z2Max z3Max z4Max " +
  "20min_lauf 20min_rad 30min_lauf_letzte20 apple_health blood_pressure body_battery cleanup_date clear_course day_detail garmin_plan google_health " +
  "health_connect hitze_kurz hitze_lang laktat_stufentest nutrition_log ohne_kochen profile_settings puls_brustgurt puls_handgelenk race_predictions " +
  "rampentest_letzte_minute recent_activities resting_heart_rate strecke_auf_uhr strecke_suchen"
).replaceAll(" ", "|");
const FELD = String.raw`(?<![\w-])(?:${FELD_SCHLANGE}|${FELD_KAMEL}|${FELD_LISTE})(?!\w)`;
const FELD_IN_CODE = CODE_ZEICHEN + `(${FELD})` + CODE_ZEICHEN;

/** Das deutsche Wort zum Feld, ohne Unterstriche und klein geschrieben nachgeschlagen. `art`: der oder das, sonst die. */
const FELD_WORT: Record<string, { wort: string; einheit?: string; art?: "m" | "n" }> = {
  avghr: { wort: "Ø-Puls", einheit: "bpm", art: "m" },
  maxhr: { wort: "Maximalpuls", einheit: "bpm", art: "m" },
  restinghr: { wort: "Ruhepuls", einheit: "bpm", art: "m" },
  durationmin: { wort: "Dauer", einheit: "Min" },
  gesamtmin: { wort: "Gesamtdauer", einheit: "Min" },
  distancekm: { wort: "Distanz", einheit: "km" },
  avgpace: { wort: "Ø-Pace" },
  avgpaceminperkm: { wort: "Ø-Pace" },
  avgwatts: { wort: "Ø-Leistung", einheit: "W" },
  startedat: { wort: "Startzeit" },
  niederschlagwahrscheinlichkeit: { wort: "Regenwahrscheinlichkeit", einheit: "%" },
  watchsport: { wort: "Sportart auf der Uhr" },
  watcheligible: { wort: "für die Uhr geeignet" },
  sessiontyp: { wort: "Art der Einheit" },
  sessiontype: { wort: "Art der Einheit" },
  arbeitmin: { wort: "Arbeitszeit", einheit: "Min" },
  starttime: { wort: "Startzeit" },
  endtime: { wort: "Endzeit" },
  enddate: { wort: "Enddatum", art: "n" },
  todate: { wort: "neues Datum", art: "n" },
  hmauf: { wort: "Höhenmeter" },
  hmab: { wort: "Höhenmeter bergab" },
  lthrrun: { wort: "Schwellenpuls beim Laufen", einheit: "bpm", art: "m" },
  lthrride: { wort: "Schwellenpuls auf dem Rad", einheit: "bpm", art: "m" },
  ftpwatts: { wort: "FTP", einheit: "W" },
  strydcpwatts: { wort: "Critical Power", einheit: "W" },
  thresholdpaceminperkm: { wort: "Schwellentempo", art: "n" },
  z1max: { wort: "Obergrenze Zone 1" },
  z2max: { wort: "Obergrenze Zone 2" },
  z3max: { wort: "Obergrenze Zone 3" },
  z4max: { wort: "Obergrenze Zone 4" },
  weightkg: { wort: "Gewicht", einheit: "kg", art: "n" },
  heightcm: { wort: "Grösse", einheit: "cm" },
  sleephours: { wort: "Schlaf", einheit: "h", art: "m" },
  stressscore: { wort: "Stress", art: "m" },
  weeklygoalhours: { wort: "Wochenziel", einheit: "h", art: "n" },
  proteing: { wort: "Protein", einheit: "g", art: "n" },
  gueltigbis: { wort: "gültig bis" },
  makroplanvon: { wort: "Makroplan", art: "m" },
  festeregeln: { wort: "feste Regeln" },
  trainingskeleton: { wort: "feste Struktur" },
  dauergrenzen: { wort: "Zeitgrenzen" },
  keineintensitaetan: { wort: "Tage ohne harte Einheit" },
  keinedoppelan: { wort: "Tage mit nur einer Einheit" },
  nievormittagsan: { wort: "Tage ohne Training am Vormittag" },
  keinruhetagan: { wort: "Tage ohne Ruhetag" },
  replylength: { wort: "Länge meiner Nachrichten" },
  zielpace: { wort: "Zielpace" },
  essenhinweise: { wort: "Hinweise zum Essen" },
  textvorlieben: { wort: "Vorlieben für meine Texte" },
  applehealth: { wort: "Apple Health" },
  healthconnect: { wort: "Health Connect" },
  googlehealth: { wort: "Google Health" },
  bodybattery: { wort: "Body Battery" },
  laktatstufentest: { wort: "Laktat-Stufentest", art: "m" },
  pulsbrustgurt: { wort: "Puls am Brustgurt", art: "m" },
  pulshandgelenk: { wort: "Puls am Handgelenk", art: "m" },
};
const feldWort = (name: string) => FELD_WORT[name.replaceAll("_", "").toLowerCase()];

/** Was das Werkzeug tut, als weibliches Hauptwort — dann stimmt der Artikel immer. */
function werkzeugWort(name: string): string {
  if (/weather/.test(name)) return "Wetterabfrage";
  if (/planned_workouts|training_plan/.test(name)) return "Planänderung";
  if (/^\W*push_/.test(name)) return "Übertragung auf die Uhr";
  if (/^\W*schedule_/.test(name)) return "Erinnerung";
  if (/^\W*log_/.test(name)) return "Eintragung";
  return /^\W*(?:get|find|consult|search|fetch|list)_/.test(name) ? "Abfrage" : "Änderung";
}

/** Steht die Stelle am Anfang eines Satzes, einer Zeile oder eines Aufzaehlungspunkts? */
function amSatzanfang(text: string, stelle: number): boolean {
  return /(?:^|[.!?]["»“)*]*\s+|\n\s*|[-•*]\s+|\*\*)$/.test(text.slice(0, stelle));
}
const gross = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const wieGross = (vorlage: string, neu: string) => (vorlage[0] === vorlage[0].toUpperCase() ? gross(neu) : neu);

const ARTIKEL = String.raw`(?:(?:das|dem|den|der|die|des|mein|meinem|ein|einem|einen)\s+)?`;
const WERKZEUG_WORT = String.raw`(?:(?:Werkzeug|Tool|Befehl|Funktion|Kommando)s?(?:-?[Aa]ufruf)?\s+)?`;
const NACH_VORWORT: Record<string, string> = {
  im: "in der",
  in: "in der",
  bei: "bei der",
  beim: "bei der",
  zum: "zur",
  zu: "zu der",
  vom: "von der",
  von: "von der",
  nach: "nach der",
  aus: "aus der",
  mit: "mit einer",
  per: "mit einer",
  via: "mit einer",
  über: "über eine",
  durch: "durch eine",
};
const RE_WERKZEUG = new RegExp(WERKZEUG, "u");
const RE_WERKZEUG_KLAMMER = /[ \t]*\(([^()\n]{1,120})\)/g;
const RE_WERKZEUG_LAUT = new RegExp(String.raw`(laut|gemäss)\s+${ARTIKEL}${WERKZEUG_WORT}(${WERKZEUG_IN_CODE})`, "giu");
const RE_WERKZEUG_MIT = new RegExp(String.raw`(?<=[\p{L}\d,)])\s+(?:mit|per|via|über|durch|mittels)\s+${ARTIKEL}${WERKZEUG_WORT}${WERKZEUG_IN_CODE}`, "giu");
const RE_WERKZEUG_VORWORT = new RegExp(String.raw`(?<![\p{L}\w])(${Object.keys(NACH_VORWORT).join("|")})\s+${ARTIKEL}${WERKZEUG_WORT}(${WERKZEUG_IN_CODE})`, "giu");
const RE_WERKZEUG_REST = new RegExp(String.raw`(?<![\p{L}\w])${ARTIKEL}${WERKZEUG_WORT}(${WERKZEUG_IN_CODE})`, "giu");

function ohneWerkzeugNamen(text: string): string {
  if (!RE_WERKZEUG.test(text)) return text;
  return (
    text
      // Eine Klammer, in der ausser dem Namen nichts steht: "(get_weather)", "(via Werkzeug get_weather)".
      .replace(RE_WERKZEUG_KLAMMER, (ganz, innen: string) => {
        if (!RE_WERKZEUG.test(innen)) return ganz;
        const rest = innen.replace(new RegExp(WERKZEUG_IN_CODE, "gu"), "").replace(/(?<![\p{L}])(?:via|per|mit|über|laut|siehe|dem|das|und|Werkzeug|Tool|Aufruf)(?![\p{L}])/giu, "");
        return /[\p{L}\d]/u.test(rest) ? ganz : "";
      })
      .replace(RE_WERKZEUG_LAUT, (_g, laut: string, name: string) => `${laut} ${/weather/.test(name) ? "Wetterdienst" : "deinen Daten"}`)
      // "Ich habe mit get_weather nachgeschaut" → "Ich habe nachgeschaut".
      .replace(RE_WERKZEUG_MIT, "")
      .replace(RE_WERKZEUG_VORWORT, (_g, vorwort: string, name: string) => {
        return wieGross(vorwort, `${NACH_VORWORT[vorwort.toLowerCase()]} ${werkzeugWort(name)}`);
      })
      .replace(RE_WERKZEUG_REST, (_g, name: string, stelle: number, alles: string) => {
        const neu = `die ${werkzeugWort(name)}`;
        return amSatzanfang(alles, stelle) ? gross(neu) : neu;
      })
  );
}

const RE_FELD = new RegExp(FELD, "u");
const WERT = String.raw`(?:true|false|null|undefined|NaN|"[^"\n]{0,60}"|[\w-]*\d[\w.-]*)`;
const EINHEIT = String.raw`\s*(?:%|°C?|(?:Min(?:uten)?|h|Std|Stunden|km|Kilometer|m|bpm|Schläge|W|Watt|Sek(?:unden)?|s|kg)(?!\p{L}))`;
const RE_FELD_ZAHL = new RegExp(String.raw`${FELD_IN_CODE}\s*[:=]\s*(\d+(?:[.,]\d+)?)(?![\d.,]*\d)(${EINHEIT})?`, "gu");
/** "Deine avg_hr" → "Dein Ø-Puls": der Artikel richtet sich nach dem deutschen Wort. */
const RE_FELD_ARTIKEL = new RegExp(String.raw`(?<!\p{L})(deine|dein|die|das)(?=\s+${FELD_IN_CODE})`, "giu");
const ARTIKEL_ZU: Record<"m" | "n" | "w", Record<string, string>> = { m: { deine: "dein", die: "der", das: "der" }, n: { deine: "dein", die: "das" }, w: { dein: "deine", das: "die" } };
const RE_FELD_WERT = new RegExp(String.raw`${FELD_IN_CODE}(\s*[:=]\s*${WERT})?`, "gu");
/** Satzgrenze: nicht nach einer Abkuerzung und nicht vor einem kleinen Buchstaben. */
const SATZGRENZE = /(?<=[.!?]["»“)*]{0,3})(?<!(?:z\.\s?B|d\.\s?h|ca|bzw|inkl|evtl|Nr|Std|usw|vgl|\d)\.)[ \t]+(?=[\p{Lu}"„«*(\uE010])|(?<=\n)/u;

/** Lockere Einheiten heissen im Code z1z2, und so stand es im Plan: «45 Min lockerer Lauf z1z2». */
const RE_Z1Z2 = /(?<![\w-])((?:in|im|ab|bis)\s+)?\x60?z1z2\x60?(?!\w)(?:-(?=\p{L}))?/giu;
function ohneTypKennung(text: string): string {
  return text.replace(RE_Z1Z2, (ganz: string, vorwort: string | undefined, stelle: number, alles: string) => {
    if (ganz.endsWith("-")) return `${vorwort ?? ""}Zone-1–2-`;
    const davor = alles.slice(0, stelle);
    const frei = /[\p{L}\d)]\s+$/u.test(davor) && !/(?<!\p{L})(?:(?:[kr]?ein|d|dies|jed)(?:e[nrsm]?|as|ie)?|nur|Typ|Art|Zone|als|und|oder|mit|auf|aus|von|vom|zu|zur|für|statt|nach|sowie|heisst)\s+$/iu.test(davor);
    return `${vorwort ?? (frei ? "in " : "")}Zone 1–2`;
  });
}

/** `anfang`: der Text laeuft noch (ausgabeStrom). Dann nur, was am Schluss sicher so dasteht. */
function ohneFeldNamen(text: string, anfang = false): string {
  if (!RE_FELD.test(text)) return text;
  let t = text
    .replace(RE_FELD_ARTIKEL, (artikel: string, _a: string, name: string) => {
      const w = feldWort(name);
      const neu = w && ARTIKEL_ZU[w.art ?? "w"][artikel.toLowerCase()];
      return neu ? wieGross(artikel, neu) : artikel;
    })
    // "durationMin: 45" → "Dauer: 45 Min". Steht eine Einheit da, bleibt sie.
    .replace(RE_FELD_ZAHL, (ganz, name: string, zahl: string, einheit: string | undefined) => {
      const w = feldWort(name);
      return w ? `${w.wort}: ${zahl}${einheit ?? (w.einheit ? ` ${w.einheit}` : "")}` : ganz;
    })
    // Ein ja/nein-Feld mit Wort: "watchEligible: true" → "für die Uhr geeignet".
    .replace(RE_FELD_WERT, (ganz, name: string, wert: string | undefined) => {
      const w = feldWort(name);
      if (!w) return ganz;
      if (wert && /true/.test(wert)) return w.wort;
      if (wert && /false/.test(wert)) return `nicht ${w.wort}`;
      return `${w.wort}${wert ?? ""}`;
    })
    .replace(/Ø\s+Ø-/g, "Ø-");
  if (!RE_FELD.test(t)) return t;

  // Kein deutsches Wort. Eine Klammer, in der sonst nichts steht, faellt weg …
  t = t.replace(/[ \t]*\(([^()\n]{1,160})\)/g, (ganz, innen: string) => {
    if (!RE_FELD.test(innen)) return ganz;
    const rest = innen.replace(RE_FELD_WERT, "").replace(new RegExp(WERT, "g"), "");
    return /\p{L}/u.test(rest) ? ganz : "";
  });
  if (!RE_FELD.test(t)) return t;

  // … sonst der Satz, wenn er ausser dem Feld nichts Zaehlbares sagt und noch
  // anderes dasteht. Im Zweifel faellt nur der Name weg.
  const saetze = t.split(SATZGRENZE);
  const streichbar = (s: string) => {
    if (!RE_FELD.test(s)) return false;
    const ohne = s.replace(RE_FELD_WERT, "");
    return !/\d|(?:Mon|Diens|Donners|Frei|Sams|Sonn)tag|Mittwoch|heute|morgen|\?/i.test(ohne);
  };
  const fuege = (liste: string[]) => liste.join(" ").replace(/\n /g, "\n");
  const basis = fuege(saetze.filter((s) => !streichbar(s)));
  if (/\p{L}{3,}[\s\S]*\p{L}{3,}/u.test(basis.replace(RE_FELD_WERT, ""))) t = basis;
  // Ob ein gestrichener Satz doch stehen muss, zeigt erst der Rest: bis dahin nur, was davor steht.
  else if (anfang) t = fuege(saetze.slice(0, saetze.findIndex(streichbar)));
  return t.replace(new RegExp(String.raw`[ \t]*${FELD_IN_CODE}(?:\s*[:=]\s*${WERT})?`, "gu"), "").replace(/[ \t]+([.,;!?])/g, "$1");
}

// ── DAS INNENLEBEN: «das Werkzeug», «der Kontext» ───────────────────────────

const W = String.raw`(?:das|mein|dieses)\s+(?:Werkzeug|Tool)`;
const FUELLWORT = String.raw`(?:(?:mir|gerade|eben|soeben|schon|jetzt|auch|so|leider|dabei)\s+)*`;
/** Wer in einem Satz ueber Velo-Werkzeug eines davon schreibt, meint keines von uns. */
const REPARATUR = /Satteltasche|Multitool|Inbus|Reifen|[Ss]chlauch|Kette|Pumpe|Werkstatt|Rucksack|Schraube|Mechaniker|Trikottasche|einpacken|mitnehmen|(?<!\p{L})[Pp]ack(?:e|st)?(?!\p{L})|Panne/u;
const INNEN_VERB = /bestätigt|meldet|abgelehnt|lehnt|gespeichert|speichert|zurück(?:gibt|gegeben)|zurück(?=[\s.,;!?)]|$)|liefer|abgerufen|aufgerufen|aufrufen|eingetragen|übernommen|akzeptiert|unterstützt|Fehler|verschoben|geändert|sagt|zeigt|erlaubt|kennt/;

const INNENLEBEN: [RegExp, string | ((...a: string[]) => string)][] = [
  // "das gibt das Werkzeug nicht zurück" → "das sehe ich nicht".
  [new RegExp(String.raw`gibt\s+${FUELLWORT}${W}\s+${FUELLWORT}nicht\s+(?:zurück|her|aus)`, "giu"), "sehe ich nicht"],
  // "Das Werkzeug meldet, dass …" → "Ich sehe, dass …".
  [
    new RegExp(String.raw`${W}\s+(?:sagt|meldet|zeigt|bestätigt|hat\s+${FUELLWORT}(?:bestätigt|gemeldet))\s*,\s+(?=dass|ob)`, "giu"),
    (g) => wieGross(g, "ich sehe, "),
  ],
  // "Das Werkzeug hat es gerade bestätigt" → "Das ist gerade bestätigt".
  [
    new RegExp(String.raw`(${W})\s+hat\s+(?:(?:es|das|dies)\s+)?(${FUELLWORT})(bestätigt|gespeichert|übernommen|eingetragen|akzeptiert|angenommen)`, "giu"),
    (_g, w, fuell, verb) => `${wieGross(w, "das")} ist ${fuell.replace(/(?<!\p{L})mir\s+/u, "")}${verb}`,
  ],
  // "Das Werkzeug gibt keinen Puls je Runde zurück" → "Ich sehe keinen Puls je Runde".
  [
    new RegExp(String.raw`(${W})\s+(?:gibt|liefert)\s+${FUELLWORT}([^.,;:!?\n]{2,80}?)(?:\s+(?:zurück|her|aus))?(?=[.,;:!?\n]|$)`, "giu"),
    (_g, w, was) => `${wieGross(w, "ich")} sehe ${was}`,
  ],
  // "…, weil das Werkzeug keine Werte liefert" → "…, weil ich keine Werte sehe".
  [new RegExp(String.raw`${W}\s+${FUELLWORT}([^.,;:!?\n]{2,60}?)\s+(?:liefert|zurückgibt|hergibt)(?=[.,;:!?\n]|$)`, "gu"), "ich $1 sehe"],
  [/(?:Werkzeug|Tool)-?[Ee]rgebnis/g, "Ergebnis"],
  [/(?:Werkzeug|Tool)-?(?:[Aa]ufruf|[Cc]all)/g, "Schritt"],
];

const DATEN = "deinen Daten";
const KONTEXT: [RegExp, (...a: string[]) => string][] = [
  // Nicht: "aus dem Kontext gerissen", "aus dem Kontext deiner Saison".
  [/(?<!\p{L})aus (?:dem|meinem) (?:Athleten-?)?[Kk]ontext(?!\p{L}|\s+(?:gerissen|heraus|genommen|von|der|des|deine|eine|ein))/giu, (g) => wieGross(g, `aus ${DATEN}`)],
  [/(?<!\p{L})(?:laut|gemäss) (?:dem |meinem )?(?:Athleten-?)?Kontext(?!\p{L}|\s+(?:von|der|des|deine))/giu, (g) => wieGross(g, `laut ${DATEN}`)],
  [/(?<!\p{L})(?:im|in meinem) (?:Athleten-?)?Kontext(?=\s+(?:steht|stehen|sehe ich|finde ich|fehlt|fehlen|habe ich))/giu, (g) => wieGross(g, `in ${DATEN}`)],
  [/((?:steht|stehen|sehe ich|finde ich|fehlt|fehlen)(?:[^.!?\n]{0,40}?)) (?:im|in meinem) (?:Athleten-?)?Kontext(?=[.,;:!?)\n]|$)/gu, (_g, vor) => `${vor} in ${DATEN}`],
  [/(?<!\p{L})(?:der|mein) Kontext (?=zeigt|sagt|nennt|enthält)/giu, (g) => wieGross(g, "dein Stand ")],
];

function ohneInnenleben(text: string): string {
  let t = text;
  if (/Werkzeug|(?<!\p{L})Tool/u.test(t)) {
    t = t
      .split(/(?<=[.!?\n])/)
      .map((satz) => {
        if (!/Werkzeug|(?<!\p{L})Tool/u.test(satz) || REPARATUR.test(satz)) return satz;
        let s = satz;
        for (const [muster, ersatz] of INNENLEBEN) s = typeof ersatz === "string" ? s.replace(muster, ersatz) : s.replace(muster, ersatz);
        // Was bleibt, heisst «System» — gleiches Geschlecht, der Satz steht noch.
        return INNEN_VERB.test(satz)
          ? s.replace(/(?<!\p{L})((?:das|dem|des|mein|meinem|dieses|ein|kein|laut|per|vom|beim|im)\s+)(?:Werkzeug|Tool)(?!\p{L}|-)/giu, "$1System")
          : s;
      })
      .join("");
  }
  if (/[Kk]ontext/.test(t)) for (const [muster, ersatz] of KONTEXT) t = t.replace(muster, ersatz);
  // «null» nach einem Doppelpunkt nur, wo der Wert allein steht: «Heute: null Intensität» ist Deutsch.
  return t.replace(/([:=]\s*)(?:undefined|NaN)(?!\w)|(=\s*)null(?!\w)|(:\s*)null(?=\s*(?:[.,;:!?)\]|*]|\n|$)|\s+[–—-]\s)/g, (_g, a = "", b = "", c = "") => `${a}${b}${c}kein Wert`);
}

// ── DAS MODELL DAHINTER ─────────────────────────────────────────────────────
//
// Welches Modell gerade antwortet, erfaehrt kein Athlet (R-137): es wechselt je Aufgabe und, wenn das
// Monatsbudget knapp wird, mitten im Gespraech. Feste Texte haelt tests/ausfalltexte.test.mjs frei; hier
// geht es um Saetze, die das Modell ueber sich selbst schreibt («Ich bin Claude von Anthropic»).
// Nur solche: «Sniixx in Claude verbinden» ist eine echte Funktion, der Mistral ein Wind, und fragt er
// nach DeepSeek als App, bleibt die Antwort stehen.

/** Eine Kennung aus dem Routing (anbieter/modell-version) sagt niemandem etwas, egal in welchem Satz. */
const MODELL_KENNUNG = /(?<![\w/.])(?:deepseek|minimax|z-ai|mistralai|anthropic|openai|moonshotai|qwen)\/[\w.:-]+/iu;
const MODELL_NAME =
  /(?<![\p{L}\d])(?:DeepSeek|MiniMax|OpenRouter|DeepInfra|Fireworks|Together AI|GLM(?=[- ]?\d)|Claude|Anthropic|Mistral|ChatGPT|GPT(?=[- ]?\d)|OpenAI|Gemini|Qwen|Llama)(?!\p{L})/iu;
const UEBER_SICH =
  /(?<!\p{L})(?:ich (?:bin|laufe|basiere|beruhe|nutze|verwende|benutze|arbeite|wurde|werde)|(?:bin|laufe|basiere|beruhe|nutze|verwende|arbeite|wurde|werde) ich|mein(?:em|en|es)? (?:Sprach|KI-)?modell|(?:hinter|unter) mir|Sniixx (?:nutzt|verwendet|läuft|basiert)|(?:zum|das|dem|vom) (?:Sprach|KI-)?modell)(?!\p{L})/iu;
/** Die Antwort auf «Welche KI bist du?», ohne Namen und ohne Ausrede. */
const OHNE_MODELL = "Ich bin der KI-Coach von Sniixx. Wer deine Daten verarbeitet, steht in der Datenschutzerklärung.";

function ohneModellName(text: string): string {
  if (!MODELL_KENNUNG.test(text) && !MODELL_NAME.test(text)) return text;
  let gesagt = text.includes(OHNE_MODELL);
  return text
    .split(/(?<=[.!?]["»“)*]*)(?=\s)|(?<=\n)/u)
    .map((satz) => {
      if (!MODELL_KENNUNG.test(satz) && !(MODELL_NAME.test(satz) && UEBER_SICH.test(satz))) return satz;
      const [, vor, nach] = /^(\s*)[\s\S]*?(\s*)$/.exec(satz)!;
      if (gesagt) return nach;
      gesagt = true;
      return vor + OHNE_MODELL + nach;
    })
    .join("");
}

// ── STUFE 1: STILL BEREINIGEN ───────────────────────────────────────────────

function bereinige(roh: string, anfang = false): { text: string; bereinigt: StillGrund[] } {
  const bereinigt: StillGrund[] = [];
  let text = roh;
  const schritt = (grund: StillGrund, neu: string) => {
    if (neu === text) return;
    // Lieber der Text von vorher als eine leere Nachricht. Im laufenden Text heisst leer: noch nichts zeigen.
    if (!anfang && !/[\p{L}\d]/u.test(neu.replace(GESCHUETZT, ""))) return;
    text = neu;
    bereinigt.push(grund);
  };
  schritt("dokumentverweis", ohneDokumentVerweise(text));
  schritt("werkzeug-reste", ohneWerkzeugReste(text).text);
  schritt("werkzeugname", mitSchutz(text, ohneWerkzeugNamen));
  schritt("feldname", mitSchutz(text, (t) => ohneFeldNamen(ohneTypKennung(t), anfang)));
  schritt("innenleben", mitSchutz(text, ohneInnenleben));
  schritt("modellname", ohneModellName(text));
  return { text, bereinigt };
}

/** Der Text, wie ein Athlet ihn lesen darf. Ohne Treffer byte-gleich, zweimal gefiltert dasselbe. */
export function fuerAthleten(text: string): string {
  return text ? bereinige(text).text : text;
}

// ── STUFE 2: NEU ERZEUGEN ───────────────────────────────────────────────────

const SCHRIFTEN = ["Han", "Hiragana", "Katakana", "Hangul", "Cyrillic", "Arabic", "Hebrew", "Thai", "Devanagari", "Bengali", "Tamil", "Armenian", "Georgian"];
/** Fremde Buchstaben und die breiten Satzzeichen, die sie mitbringen. Griechisch nicht: Δ, µ und Ω sind Formelzeichen. */
const FREMD = String.raw`(?:${SCHRIFTEN.map((s) => String.raw`\p{Script=${s}}`).join("|")}|[\u3000-\u303F\uFF01-\uFF60])`;
const RE_FREMD = new RegExp(String.raw`${FREMD}(?:[\s·]*${FREMD})*`, "gu");

/** Ein hingeschriebener Aufruf: `get_weather({"ort": …})`, ein JSON-Objekt, ein ```json-Block, `<DSML invoke name=…>`. */
const AUFRUF: RegExp[] = [
  new RegExp(WERKZEUG + String.raw`\s*(?:\(\s*[^)\s]|\{)`, "u"),
  /\{\s*"[\w-]+"\s*:/,
  /\x60{3}\s*(?:json|tool|xml)/i,
  /(?<!\w)functions\.\w+/,
  /<[\s|\uFF5C]*DSML/i,
];

/**
 * Nur Marken und kein Satz, zum Beispiel «[[plan: …]]», wo das Modell eine Erinnerung setzen wollte (30.12.2026,
 * Gespraechsprobe). Jeder Ausgang streicht Marken, die er nicht kennt: der Athlet bekaeme eine leere Nachricht.
 */
const NUR_MARKEN = /^(?:\s*\[\[[^\]]{0,300}\]\])+\s*$/;

/**
 * Muss dieser Text neu erzeugt werden, und warum?
 *
 * @param vorlage was der Athlet geschrieben hat: nennt er selbst einen Lauf in
 *   Kyjiw auf Ukrainisch, darf der Coach den Namen wiederholen.
 */
export function neuErzeugen(text: string, vorlage = ""): NeuBefund | null {
  if (!text) return null;
  const kurz = (s: string) => s.trim().replace(/\s+/g, " ").slice(0, 80);
  const rest = ohneWerkzeugReste(text);
  if (rest.verworfen || NUR_MARKEN.test(text)) return { grund: "werkzeug-aufruf", beleg: kurz(text) };
  for (const muster of AUFRUF) {
    const m = muster.exec(text);
    if (m) return { grund: "werkzeug-aufruf", beleg: kurz(text.slice(m.index, m.index + 80)) };
  }
  // Gelesen wird, was der Athlet bekaeme: ein angeklebter Rest («</｜DSML｜invoke>») faellt ohnehin weg.
  for (const m of rest.text.matchAll(RE_FREMD)) {
    if (!vorlage.includes(m[0])) return { grund: "fremde-schrift", beleg: kurz(m[0]) };
  }
  return null;
}

/**
 * Was das Modell zu hoeren bekommt, wenn es noch einmal schreiben soll.
 *
 * @param mitWerkzeugen ob es in diesem zweiten Versuch ein Werkzeug rufen darf.
 */
export function neuErzeugenHinweis(befund: NeuBefund, mitWerkzeugen = true): string {
  if (befund.grund === "fremde-schrift") {
    return `Deine Antwort enthielt Zeichen aus einer fremden Schrift («${befund.beleg}»). Der Athlet hat sie NICHT bekommen. Schreib sie noch einmal ganz, nur auf Deutsch.`;
  }
  return (
    "Deine Antwort enthielt einen Werkzeug-Aufruf als Text. Er wurde NICHT ausgefuehrt, und der Athlet hat die Antwort nicht bekommen. " +
    (mitWerkzeugen
      ? "Brauchst du das Werkzeug, ruf es jetzt richtig auf; sonst schreib die Antwort noch einmal ganz, nur als Text an den Athleten."
      : "Schreib sie noch einmal ganz, nur als Text an den Athleten, und behaupte keine Aenderung, die nicht passiert ist.")
  );
}

/**
 * Das Beste, was von einem verdorbenen Text bleibt, wenn auch der zweite Versuch
 * nichts wurde. Leer, wenn nichts Lesbares uebrig ist — dann gilt, was der Aufrufer
 * bei einer leeren Antwort tut.
 */
export function notfassung(text: string, vorlage = ""): string {
  if (!neuErzeugen(text, vorlage)) return text;
  let t = ohneWerkzeugReste(text).text
    .replace(/\x60{3}[\s\S]*?(?:\x60{3}|$)/g, "")
    .replace(new RegExp(WERKZEUG + String.raw`\s*\([^\n]*?\)(?=\s|[.,;!?]|$)`, "gu"), "")
    .replace(/(?<!\w)functions\.\w+(?:\([^\n]*?\))?/g, "");
  // JSON-Objekte von innen nach aussen, damit auch verschachtelte ganz verschwinden.
  for (let i = 0; i < 6 && /\{[^{}]*\}/.test(t); i++) t = t.replace(/\{[^{}]*\}/g, "");
  t = t.replace(RE_FREMD, (m) => (vorlage.includes(m) ? m : ""));
  t = t.replace(/\([ \t]*\)/g, "").replace(/[ \t]{2,}/g, " ").replace(/[ \t]+([.,;!?])/g, "$1").trim();
  return /\p{L}{2,}[\s\S]*\p{L}{2,}/u.test(t) && !neuErzeugen(t, vorlage) ? t : "";
}

/**
 * Ein Text, der gespeichert und spaeter gezeigt wird (Plan, Phase, Einschaetzung, Uhr). Hier schreibt niemand
 * neu, also faellt ein hingeschriebener Aufruf weg (R-136, Pruefpunkt 32). Fremde Schrift bleibt: im Titel
 * steht auch, was der Athlet selbst genannt hat.
 */
export function gespeicherterText(text: string): string {
  return fuerAthleten(notfassung(text, text) || text);
}

/** Beides in einem: der bereinigte Text, die Gruende, und ob das Modell noch einmal ran muss. */
export function pruefeAusgabe(text: string, vorlage = ""): AusgabeBefund {
  return { ...bereinige(text), neu: neuErzeugen(text, vorlage) };
}

// ── DER STROM ───────────────────────────────────────────────────────────────

/**
 * Bis zum letzten fertigen Satz. Umgeformt wird satzweise, und ein gesendetes Wort
 * laesst sich nicht zuruecknehmen: «Das Werkzeug» darf nicht hinaus, solange «hat es
 * bestätigt» noch kommt. Ein Satz ist bei der Schreibgeschwindigkeit der Modelle
 * unter einer Sekunde.
 */
function satzSchnitt(roh: string): number {
  let schnitt = 0;
  for (const m of roh.matchAll(/[.!?:]["»“)*]*(?=\s)|\n/g)) schnitt = m.index + m[0].length;
  const offen = roh.lastIndexOf("(", schnitt);
  if (offen >= 0 && offen > roh.lastIndexOf(")", schnitt)) schnitt = Math.min(schnitt, offen);
  while (schnitt > 0 && /\s/.test(roh[schnitt - 1])) schnitt--;
  return schnitt;
}

/** Derselbe Filter fuer einen Strom (Web-Chat): was hinausgeht, ist schon bereinigt. `dazu`: seine Vorlieben (lib/gespraechsStand.ts). */
export function ausgabeStrom(dazu: (text: string, laufend?: boolean) => string = (text) => text): ReturnType<typeof verweisFilter> {
  return verweisFilter({ filter: (roh) => dazu(fuerAthleten(roh)), teilFilter: (roh) => dazu(bereinige(roh, true).text, true), schnitt: satzSchnitt });
}
