// Hat der Athlet diese Zahl genannt? (R-146, Auftrag «Gespraech und Glaubwuerdigkeit», 23.12.2026)
//
// WARUM: ein Athlet beschrieb seine Huefte ohne Zahl, der Coach trug einen Schmerzwert ein und
// zitierte ihn Tage spaeter als Angabe des Athleten. Ein andermal wurde aus einer Umschreibung
// ("ging so") ein RPE. In beiden Faellen stand die Regel schon im Prompt ("Nicht schaetzen: fragen").
//
// DIE REGEL: ein Zustandswert wird nur geschrieben, wenn der Athlet ihn fuer genau dieses Feld
// genannt hat, als Zahl oder ueber einen Antwortknopf. Sonst faellt der Wert weg, der Rest der
// Eingabe bleibt, und der Coach fragt nach der Zahl.
//
// IM ZWEIFEL ANNEHMEN. Diese Pruefung soll erfundene Werte abfangen, nicht dem Athleten eine
// zweite Antwort abverlangen: gelehnt wird nur, wenn keine passende Zahl dasteht oder die Zahl
// erkennbar zu etwas anderem gehoert ("Schlaf 8/10" ist kein RPE, "nach 3 km" kein Schmerz 3).
//
// IMPORTFREI und ohne Datenbank: die Regeln stehen in tests/wertBeleg.test.mjs.

/** Die Felder, die einen Beleg brauchen. */
export type BelegFeld =
  | "rpe"
  | "schmerz"
  | "stress"
  | "muedigkeit"
  | "muskelkater"
  | "motivation"
  | "sprung"
  | "schlaf"
  | "ruhepuls"
  | "hrv"
  | "gewicht"
  | "puls"
  | "griff"
  | "mxRpe";

/** Ein Stueck Verlauf, aelteste Nachricht zuerst — ohne die Nachricht dieses Zugs. */
export type BelegNachricht = { role: string; content: string };

export type Beleg = {
  /** Was der Athlet in diesem Zug geschrieben hat. */
  aktuell: string;
  verlauf: readonly BelegNachricht[];
  /** War in diesem Zug (oder kurz davor) ein Foto oder Dokument dabei? Dann koennen Messwerte daraus stammen. */
  anhang?: boolean;
  /** Das RPE, das an der gemeinten Einheit schon steht (von der Uhr oder frueher genannt). */
  eingetragenesRpe?: number | null;
  /** Stehen Fragen nach Anstrengung UND Beschwerde offen? (zweiZahlenOffen, lib/coachTools.ts) */
  doppelfrage?: boolean;
};

/** So speichern die Kanaele eine Nachricht mit Anhang: Web «📎 name», Messenger ohne Text einen festen Satz. */
const ANHANG_SPUR = /📎|^\(Foto ohne Text|\(Ich habe dir "/;

/**
 * Der Beleg fuer diesen Zug aus dem gespeicherten Verlauf. Die Nachricht des Zugs steht dort schon
 * zuletzt (im Web mit dem Anhang dahinter) und zaehlt nur einmal: als `aktuell`.
 */
export function belegAus(aktuell: string, verlauf: readonly BelegNachricht[], anhang = false): Beleg {
  const letzte = verlauf[verlauf.length - 1];
  const kurz = aktuell.trim();
  const istAktuelle = letzte?.role === "user" && (kurz === "" ? ANHANG_SPUR.test(letzte.content) : letzte.content.includes(kurz) || kurz.includes(letzte.content.trim()));
  const davor = istAktuelle ? verlauf.slice(0, -1) : [...verlauf];
  return { aktuell, verlauf: davor, anhang: anhang || davor.slice(-6).some((m) => m.role === "user" && ANHANG_SPUR.test(m.content)) };
}

// ── Text ────────────────────────────────────────────────────────────────────

/** Klein, ohne Umlaute, Bindestriche und Anfuehrungszeichen vereinheitlicht. */
function norm(s: string): string {
  return s
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/\u{1F51F}/gu, "10")
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/[\u2018\u2019\u00B4`]/g, "'")
    .replace(/[\u00A0\u2000-\u200A\u202F]/g, " ")
    .replace(/[\uFE0F\u20E3\u200B-\u200D]/g, "");
}

const EINER: Record<string, number> = {
  ein: 1, eins: 1, zwei: 2, zwo: 2, drei: 3, vier: 4, fuenf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9,
};
const BIS_NEUNZEHN: Record<string, number> = {
  zehn: 10, elf: 11, zwoelf: 12, dreizehn: 13, vierzehn: 14, fuenfzehn: 15, sechzehn: 16, siebzehn: 17, achtzehn: 18, neunzehn: 19,
};
const ZEHNER: Record<string, number> = {
  zwanzig: 20, dreissig: 30, vierzig: 40, fuenfzig: 50, sechzig: 60, siebzig: 70, achtzig: 80, neunzig: 90,
};

/**
 * Zahlwoerter von null bis 199, dazu "sechseinhalb" und die Mundart-Formen, die in den Chats
 * vorkommen ("e sibni"). "ein" und "eine" allein zaehlen NICHT als 1: "eine Stunde", "ein bisschen".
 */
const ZAHLWORT: ReadonlyMap<string, string> = (() => {
  const m = new Map<string, string>();
  const bis99 = new Map<string, number>();
  for (const [w, n] of Object.entries(EINER)) if (w !== "ein") bis99.set(w, n);
  for (const [w, n] of Object.entries(BIS_NEUNZEHN)) bis99.set(w, n);
  for (const [z, zehn] of Object.entries(ZEHNER)) {
    bis99.set(z, zehn);
    for (const [e, n] of Object.entries(EINER)) if (e !== "eins") bis99.set(`${e}und${z}`, zehn + n);
  }
  m.set("null", "0");
  for (const [w, n] of bis99) m.set(w, String(n));
  for (const praefix of ["hundert", "einhundert"]) {
    m.set(praefix, "100");
    for (const [w, n] of bis99) m.set(praefix + w, String(100 + n));
  }
  for (const [w, n] of Object.entries({ ...EINER, ...BIS_NEUNZEHN })) if (w !== "eins") m.set(`${w}einhalb`, `${n}.5`);
  m.set("anderthalb", "1.5");
  for (const [w, n] of Object.entries({
    eis: 1, zwoei: 2, drue: 3, druei: 3, vieri: 4, fuef: 5, fuefi: 5, foif: 5, foeif: 5, saechs: 6, saechsi: 6,
    sibe: 7, siebe: 7, sibni: 7, siebni: 7, achti: 8, nuen: 9, nueni: 9, zaeni: 10, zehni: 10,
  })) m.set(w, String(n));
  return m;
})();
const ZAHLWORT_RE = new RegExp(String.raw`(?<![a-z])(?:${[...ZAHLWORT.keys()].sort((a, b) => b.length - a.length).join("|")})(?![a-z])`, "g");

/** "sieben von zehn" -> "7 von 10", "zweiundsiebzig Komma vier" -> "72.4". */
function mitZiffern(n: string): string {
  return n
    .replace(ZAHLWORT_RE, (w) => ZAHLWORT.get(w) ?? w)
    .replace(/(\d+)\s*(?:komma|punkt)\s*(\d+)/g, "$1.$2");
}

/** Saetze: an ! ? ; und Zeilenende, am Punkt nur mit Abstand danach und nicht mitten in "03.11. ". */
function saetze(n: string): string[] {
  return n
    .split(/[!?;\n]+|(?<![\s.]\d{1,2}\.\d{1,2})(?<!\b(?:am|vom|zum|im|der|die|das|den|dem|ca|bzw)\s?\d{0,2})\.(?=\s|$)/)
    .map((s) => s.trim())
    .filter(Boolean);
}

// ── Woerter je Feld ──────────────────────────────────────────────────────────

const KOERPERSTELLE =
  "huefte|hueft|knie|wade|fuss|fuesse|ferse|achill|ruecken|schulter|schienbein|oberschenkel|unterschenkel|leiste|sehne|nacken|ellbogen|becken|zeh|zehe|knoechel|sprunggelenk|gesaess|po|ischias\\w*|kreuz|rippe|handgelenk|patella|meniskus|hamstring|quadrizeps|adduktor\\w*|gelenk";

/**
 * Woran man erkennt, wovon eine Zahl handelt. Eigene Regexe statt einer Liste aus dem Code der
 * Beschwerden: hier zaehlt jedes Wort, das zum Thema gehoert, nicht nur der Name einer Stelle.
 */
const FELD_WORT: Record<BelegFeld, string> = {
  rpe:
    String.raw`rpe|\w*anstreng\w*|streng|hart\w*|haerte|intensi\w*|empfinden|empfunden|gefuehl\w*|effort|limit|locker\w*|easy|leicht\w*|schwer|zaeh|brutal|heftig|kaputt|platt|belastungsempfinden|` +
    String.raw`(?<!(?:beim|im|vom|nach dem|vor dem|waehrend dem|waehrend des) )(?:training|trainig|lauf|einheit|fahrt|ausfahrt|session|spiel|match|workout|rennen|run|ride|intervalle)`,
  schmerz: String.raw`\w*schmerz\w*|weh|zieh\w*|zieht|zog|gezogen|zwick\w*|gezwickt|stech\w*|sticht|gestochen|brenn\w*|pain|druckschmerz|verspann\w*|spuer\w*|gespuert|beschwerde\w*|${KOERPERSTELLE}`,
  stress: String.raw`\w*stress\w*|anspannung|angespannt|nervoes\w*|druck auf (?:der )?arbeit`,
  muedigkeit: String.raw`muedigkeit|muede|mued|ausgeruht|erschoepf\w*|schlapp|energie|frische?`,
  muskelkater: String.raw`muskelkater|kater|beine|muskeln?|muskulatur`,
  motivation: String.raw`motiv\w*|lust|bock|antrieb`,
  sprung: String.raw`cmj|sprung\w*|jump\w*|gesprungen|sprunghoehe`,
  schlaf: String.raw`\w*schlaf\w*|schlief|bett|aufgewacht|aufgestanden|erwacht|wach|nacht|gepennt|pennen|gschlafe|slept|sleep`,
  ruhepuls: String.raw`ruhepuls\w*|ruheherz\w*|puls|rhr|hf|herzfrequenz`,
  hrv: String.raw`hrv|herzratenvariab\w*|variabilitaet`,
  gewicht: String.raw`\w*gewicht|gewogen|wieg\w*|wiege|waage|abgenommen|zugenommen|kilos?`,
  puls: String.raw`\w*puls\w*|hf|herzfrequenz|bpm|schnitt|durchschnitt\w*`,
  griff: String.raw`griff\w*|grip|handkraft|links|rechts|dynamometer`,
  mxRpe: String.raw`arm|arme|arm-?pump\w*|pump\w*|luft|cardio|kopf|mental\w*|kondition`,
};
const WORT_RE = Object.fromEntries(
  Object.entries(FELD_WORT).map(([k, v]) => [k, new RegExp(String.raw`(?<![a-z])(?:${v})(?![a-z])`, "g")]),
) as Record<BelegFeld, RegExp>;

/** Felder, die sich ein Wort teilen duerfen: ein Puls ist beim Ruhepuls wie beim Einheitenpuls der Puls. */
const VERWANDT: Partial<Record<BelegFeld, readonly BelegFeld[]>> = {
  rpe: ["mxRpe"],
  mxRpe: ["rpe"],
  ruhepuls: ["puls"],
  puls: ["ruhepuls", "rpe"],
  muskelkater: ["schmerz"],
  gewicht: ["griff"],
  griff: ["gewicht", "schmerz"],
  sprung: ["rpe"],
};

/** "keine Schmerzen": das Wort ordnet keiner Zahl etwas zu. */
const VERNEINT_DAVOR = /(?:^|[^a-z])(?:kein|keine|keinen|keinerlei|ohne|null|0|nicht|nichts|nie)\s+(?:mehr\s+|gross(?:e|en)?\s+|wirklich(?:e|en)?\s+)?$/;

/** Fuellwoerter: steht zwischen Feldwort und Zahl nur das, gehoeren sie eng zusammen. */
const FUELL = new Set(
  (
    "war waren wars ist sind bei beim im in der die das dem den des vom von so ca circa etwa ungefaehr eher um rund heute gestern vorgestern jetzt noch nur nicht mehr hoechstens maximal max mindestens " +
    "gefuehlt wuerd wuerde ich du sagen sag sage sagte gebe geben gib eine ein einen einer ne na en e es isch gsi waere auf skala wert stufe level laufen joggen gehen rennen fahren radfahren training belastung alltag morgen " +
    "danach waehrend nach vor also aktuell momentan immer heut frueh abend mittag bis zu fuer mein meine meinen meiner dein deine und auch ueber unter knapp gut gute genau schon wieder hat hatte habe hab liegt lag steht mit " +
    "links rechts linke linken linker rechte rechten rechter aussen innen oben unten vorne hinten gesamt insgesamt schnitt durchschnitt wach aufwachen aufstehen"
  ).split(" "),
);
const nurFuell = (s: string): boolean => {
  if (/[,;()]/.test(s)) return false;
  return s
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .every((w) => FUELL.has(w));
};
/** Nur ein Bindewort zwischen zwei Feldwoertern: "RPE und Schmerz beide 3". */
const NUR_VERBUNDEN = /^\s*(?:und|&|\+|,|\/|sowie|u\.?|wie auch)?\s*(?:und|die|der|das|mein|meine)?\s*$/;

type Wort = { feld: BelegFeld; von: number; bis: number };

function woerter(satz: string): Wort[] {
  const out: Wort[] = [];
  for (const feld of Object.keys(FELD_WORT) as BelegFeld[]) {
    for (const m of satz.matchAll(WORT_RE[feld])) {
      const von = m.index ?? 0;
      // "Schmerz bei Belastung 3": das Wort sagt, wobei, nicht wie hart.
      if (feld === "rpe" && /belastung$/.test(m[0]) && /\bbei (?:der )?$/.test(satz.slice(0, von))) continue;
      if (VERNEINT_DAVOR.test(satz.slice(0, von))) continue;
      out.push({ feld, von, bis: von + m[0].length });
    }
  }
  return out.sort((a, b) => a.von - b.von || b.bis - a.bis);
}

// ── Zahlen im Satz ───────────────────────────────────────────────────────────

type Zahl = {
  von: number;
  bis: number;
  /** Der Bereich, den die Angabe deckt: "7-8" ist 7 bis 8. */
  min: number;
  max: number;
  einheit: string | null;
  /** "3/10", "4 von 5". */
  skala: 5 | 10 | null;
  /** Eine Uhrzeit oder Dauer "6:45" in Stunden. */
  uhr?: number;
};

const EINHEIT =
  /^\s*-?\s*(kilometern?|km\/h|kmh|km|k|hoehenmetern?|hm|metern?|m|minuten|minute|mins?|sekunden|sekunde|sek|sec|s|stunden|stunde|stund|std|h|uhr|kilogramm|kilo|kg|gramm|gr|g|bpm|schlaege\w*|millisekunden|ms|prozent|%|watt|w|kcal|kalorien|litern?|l|dl|ml|cm|mal|x|saetzen?|satz|wiederholungen|wdh|reps?|runden?|tagen?|tage?|naechten?|wochen?|monaten?|jahren?|grad|°|franken|chf|euro|leuten?|kollegen|toren?|laeufen?|einheiten|trainings|bloecken?|intervallen?|halbzeiten|etappen|liegestuetze?|klimmzuege|kniebeugen|spiele?|er|ern|'|")(?![a-z])/;
/** Woerter, nach denen eine Zahl etwas zaehlt: "Runde 5", "Zone 2", "KW 51". */
const ZAEHLT_DAVOR = /(?:^|[^a-z])(?:runde|tag|woche|kw|platz|rang|kilometer|km|zone|z|satz|phase|block|nummer|nr|mx|kapitel|folge|version|u|serie|gang|halbzeit)\.?\s*$/;
/** "am 3. Dezember", "der 2. Lauf": eine Reihenfolge, keine Angabe. */
const ORDNUNG_DAVOR = /(?:^|[^a-z])(?:am|vom|zum|beim|der|die|das|den|dem|im|seit|ab)\s*$/;

function zahlen(satz: string): Zahl[] {
  const out: Zahl[] = [];
  const belegt: boolean[] = [];
  const frei = (von: number, bis: number): boolean => {
    for (let i = von; i < bis; i++) if (belegt[i]) return false;
    return true;
  };
  const nimm = (von: number, bis: number, z?: Omit<Zahl, "von" | "bis">): void => {
    if (!frei(von, bis)) return;
    for (let i = von; i < bis; i++) belegt[i] = true;
    if (z) out.push({ von, bis, ...z });
  };
  const wert = (s: string): number => Number(s.replace(",", "."));

  // Daten: "03.11.", "3.11.2026", "2026-11-03". "Gewicht heute 72.4." und "Schlaf war 6.5." sind
  // Zahlen am Satzende: ein Datum braucht einen Tag bis 31, einen Monat bis 12 und entweder ein
  // Jahr, ein Vorwort ("am", "seit") oder eine Fortsetzung wie in einer Liste ("3.11. 47").
  for (const m of satz.matchAll(/(?<!\d)\d{4}-\d{2}-\d{2}(?!\d)|(?<![\d.])(\d{1,2})\.\s?(\d{1,2})\.(\d{2,4})?(?!\d)/g)) {
    const ende = m.index! + m[0].length;
    if (m[1]) {
      if (Number(m[1]) > 31 || Number(m[2]) > 12 || Number(m[1]) === 0 || Number(m[2]) === 0) continue;
      if (!m[3] && !ORDNUNG_DAVOR.test(satz.slice(0, m.index!)) && !/^\s*[:=(-]?\s*\d/.test(satz.slice(ende))) continue;
    }
    nimm(m.index!, ende);
  }

  // "7/10", "7 von 10", "4 von 5" — auch mit Bereich davor: "7-8/10".
  for (const m of satz.matchAll(/(?<![\d.,])(\d{1,2}(?:[.,]\d)?)(?:\s*(?:-|bis|oder)\s*(\d{1,2}(?:[.,]\d)?))?\s*(?:\/|von|aus)\s*(10|5)(?![\d.,]\d|\d|\s*(?:km|min|std|h|kg)\b)/g)) {
    // "2/1/3/5" ist eine Liste, keine Note.
    if (/[\d]\s*\/\s*$/.test(satz.slice(0, m.index!)) || /^\s*\/\s*\d/.test(satz.slice(m.index! + m[0].length))) continue;
    const a = wert(m[1]);
    const b = m[2] ? wert(m[2]) : a;
    const skala = Number(m[3]) as 5 | 10;
    if (Math.max(a, b) > skala) continue;
    nimm(m.index!, m.index! + m[0].length, { min: Math.min(a, b), max: Math.max(a, b), einheit: null, skala });
  }

  // "6:45", "22:30 uhr", "7h15", "4:10" hinter einem Skalenwort ist die Note 4.
  for (const m of satz.matchAll(/(?<![\d.,:])(\d{1,2})\s?(:|h)\s?([0-5]\d)(?!\d)(?:\s*(uhr|h|std|stunden|min\w*|\/km|pro km))?/g)) {
    const a = Number(m[1]);
    const min = Number(m[3]);
    const note = m[2] === ":" && m[3] === "10" && a <= 10 && !m[4] && /(?:rpe|skala|schmerz\w*|anstreng\w*)\W*(?:\w+\W+){0,2}$/.test(satz.slice(0, m.index!));
    if (note) nimm(m.index!, m.index! + m[0].length, { min: a, max: a, einheit: null, skala: 10 });
    else nimm(m.index!, m.index! + m[0].length, { min: a, max: a, einheit: "uhr", skala: null, uhr: a + min / 60 });
  }

  // "halb 7" ist 6:30.
  for (const m of satz.matchAll(/(?<![a-z])halb\s+(\d{1,2})(?!\d)/g)) {
    nimm(m.index!, m.index! + m[0].length, { min: Number(m[1]), max: Number(m[1]), einheit: "uhr", skala: null, uhr: Number(m[1]) - 0.5 });
  }

  // Bereiche: "7-8", "6 bis 7 Stunden", "4 oder 5". Mehr als zwei ("2-1-3-4") ist eine Liste.
  for (const m of satz.matchAll(/(?<![\d.,/-])(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:-|bis|oder|\/)\s*(\d{1,3}(?:[.,]\d{1,2})?)(?![\d]|\s*[-/]\s*\d|[.,]\d)/g)) {
    const a = wert(m[1]);
    const b = wert(m[2]);
    const ende = m.index! + m[0].length;
    const einheit = EINHEIT.exec(satz.slice(ende))?.[1] ?? null;
    nimm(m.index!, ende, { min: Math.min(a, b), max: Math.max(a, b), einheit, skala: null });
  }

  // Alles Uebrige. "2,1,3,4" ist eine Liste, "6,5" eine Dezimalzahl.
  for (const m of satz.matchAll(/\d+(?:[.,]\d+)*/g)) {
    const von = m.index!;
    const bis = von + m[0].length;
    if (!frei(von, bis)) continue;
    const teile = m[0].split(/[.,]/);
    const danach = satz.slice(bis);
    const einheit = EINHEIT.exec(danach)?.[1] ?? null;
    if (teile.length > 2) {
      // Tausender ("1.234.567") kommen im Chat nicht vor; einzelne Ziffern sind eine Liste.
      let pos = von;
      for (const t of teile) {
        nimm(pos, pos + t.length, { min: Number(t), max: Number(t), einheit: null, skala: null });
        pos += t.length + 1;
      }
      continue;
    }
    if (/^\.(?=\s*[a-z])/.test(danach) && ORDNUNG_DAVOR.test(satz.slice(0, von))) continue;
    if (ZAEHLT_DAVOR.test(satz.slice(0, von))) continue;
    const n = wert(m[0]);
    if (!Number.isFinite(n)) continue;
    // "+"/"-" hinter einer Note ("7+") gehoert zur Zahl.
    nimm(von, bis, { min: n, max: n, einheit, skala: null });
    // "2,1" kann auch zwei Antworten sein: "Muedigkeit und Muskelkater: 2,1".
    if (teile.length === 2 && teile.every((t) => t.length === 1) && !einheit) {
      out.push({ von, bis, min: Number(teile[0]), max: Number(teile[0]), einheit: null, skala: null });
      out.push({ von, bis, min: Number(teile[1]), max: Number(teile[1]), einheit: null, skala: null });
    }
  }
  return out.sort((a, b) => a.von - b.von);
}

// ── Wovon handelt die Zahl? ──────────────────────────────────────────────────

type Zuordnung = {
  felder: ReadonlySet<BelegFeld>;
  eng: boolean;
  /** Das Wort folgt erst spaeter und gehoert zu etwas anderem: "3, morgen dann locker", "3 und morgen locker laufen?". */
  lose?: boolean;
  /** Wovon die Zahl davor handelte: "links 48 vorher und 41 danach" — auch die 41 ist Griffkraft. */
  fortsetzung?: ReadonlySet<BelegFeld>;
};

/**
 * Die Felder, zu denen eine Zahl gehoert. Zuerst das Wort direkt davor ("RPE war 7"), dann das
 * direkt dahinter ("6 RPE"), dann das naechste davor, dann das naechste dahinter. Leer heisst:
 * sie steht fuer sich.
 */
function zuordnung(satz: string, z: Zahl, davor: readonly Wort[], danach: readonly Wort[], fuerAlle: boolean): Zuordnung {
  const gleichauf = (w: Wort, liste: readonly Wort[]): Wort[] => liste.filter((x) => x.von < w.bis && w.von < x.bis);

  /** Das Wort und alles, was nur mit "und" daran haengt ("RPE und Schmerz beide 3"). */
  const mitVerbundenen = (start: Wort[], liste: readonly Wort[]): Set<BelegFeld> => {
    const felder = new Set(start.map((w) => w.feld));
    let links = Math.min(...start.map((w) => w.von));
    for (;;) {
      const naechstes = [...liste].reverse().find((w) => w.bis <= links && NUR_VERBUNDEN.test(satz.slice(w.bis, links)));
      if (!naechstes) return felder;
      for (const w of gleichauf(naechstes, liste)) felder.add(w.feld);
      links = naechstes.von;
    }
  };

  const letztes = davor.length > 0 ? davor.reduce((a, b) => (b.bis > a.bis ? b : a)) : null;
  const erstes = danach[0] ?? null;
  if (fuerAlle && davor.length > 0) {
    return { felder: new Set(davor.map((w) => w.feld)), eng: true };
  }
  if (letztes && nurFuell(satz.slice(letztes.bis, z.von))) return { felder: mitVerbundenen(gleichauf(letztes, davor), davor), eng: true };
  const dazwischen = erstes ? satz.slice(z.bis, erstes.von) : "";
  if (erstes && nurFuell(dazwischen)) {
    return { felder: new Set(gleichauf(erstes, danach).map((w) => w.feld)), eng: true, lose: /(?<![a-z])(?:und|morgen)(?![a-z])/.test(dazwischen) };
  }
  if (letztes) return { felder: mitVerbundenen(gleichauf(letztes, davor), davor), eng: false };
  if (erstes) return { felder: new Set(gleichauf(erstes, danach).map((w) => w.feld)), eng: false, lose: true };
  return { felder: new Set(), eng: false };
}

// ── Passt die Zahl? ──────────────────────────────────────────────────────────

const SKALA_10: ReadonlySet<BelegFeld> = new Set(["rpe", "schmerz", "stress", "mxRpe"]);
const SKALA_5: ReadonlySet<BelegFeld> = new Set(["muedigkeit", "muskelkater", "motivation"]);
/** Das Ende der Skala, das "keine Schmerzen" bedeutet. */
const SKALA_NULL: Partial<Record<BelegFeld, number>> = { schmerz: 0, stress: 1, muedigkeit: 1, muskelkater: 1, motivation: 1, mxRpe: 0 };
const EIGENE_EINHEIT: Partial<Record<BelegFeld, RegExp>> = {
  schlaf: /^(?:stunden|stunde|stund|std|h|uhr)$/,
  ruhepuls: /^(?:bpm|schlaege\w*)$/,
  puls: /^(?:bpm|schlaege\w*|er|ern)$/,
  hrv: /^(?:ms|millisekunden)$/,
  gewicht: /^(?:kg|kilo|kilogramm)$/,
  griff: /^(?:kg|kilo|kilogramm)$/,
  sprung: /^cm$/,
  // "eine 7er Einheit", "ein 3er Schmerz".
  rpe: /^(?:er|ern)$/,
  schmerz: /^(?:er|ern)$/,
};
/** Wie weit gespeichert und genannt auseinanderliegen duerfen: Rundung, mehr nicht. */
const TOLERANZ: Partial<Record<BelegFeld, number>> = { sprung: 0.1 };

function zahlPasst(feld: BelegFeld, wert: number, z: Zahl): boolean {
  if (z.einheit && !(EIGENE_EINHEIT[feld]?.test(z.einheit) ?? false)) return false;
  if (z.uhr != null) return false;
  if (z.skala) {
    const eigen = SKALA_10.has(feld) ? 10 : SKALA_5.has(feld) ? 5 : 0;
    if (z.skala !== eigen) {
      // "Stress 4 von 5" steht im Morgenbericht auf der Fuenfer-, im Tagebuch auf der Zehnerskala.
      const faktor = eigen / z.skala;
      if (!eigen || (feld !== "stress" && !SKALA_5.has(feld))) return false;
      return wert >= z.min * faktor - 0.5 && wert <= z.max * faktor + 0.5;
    }
  }
  const tol = TOLERANZ[feld] ?? 0.5;
  return wert >= z.min - tol && wert <= z.max + tol;
}

/** Schlaf: eine Dauer, "7h15", oder der Abstand zwischen zwei Uhrzeiten ("von 23 bis 6"). */
function schlafPasst(wert: number, alle: readonly Zahl[]): boolean {
  const TOL = 0.3;
  const dauern: number[] = [];
  const uhren: number[] = [];
  alle.forEach((z, i) => {
    if (z.uhr != null) {
      dauern.push(z.uhr);
      uhren.push(z.uhr);
      return;
    }
    if (z.einheit && !/^(?:stunden|stunde|stund|std|h|uhr)$/.test(z.einheit)) return;
    const naechste = alle[i + 1];
    // "6 Stunden 30 Minuten", "6 Stunden und 30".
    if (z.einheit && z.einheit !== "uhr" && naechste && naechste.min < 60 && (!naechste.einheit || /^m(?:in\w*)?$/.test(naechste.einheit))) dauern.push(z.min + naechste.min / 60);
    if (z.einheit !== "uhr" && !z.skala) dauern.push((z.min + z.max) / 2, z.min, z.max);
    if (z.min <= 24 && !z.skala) uhren.push(z.min);
    if (z.max !== z.min && z.max <= 24 && !z.skala) uhren.push(z.max);
  });
  if (dauern.some((d) => Math.abs(d - wert) <= TOL)) return true;
  // Ab hier wird jede Zahl mit jeder verglichen: das ist fuer einen Satz ueber die Nacht gedacht,
  // nicht fuer eine Liste mit Hunderten Tagen. Dort steht die Dauer selbst da.
  if (alle.length > 24) return false;
  // Von … bis …: die Zeit zum Einschlafen darf der Coach abziehen, darum bis eine Stunde Abstand.
  for (const a of uhren) for (const b of uhren) {
    for (const m of [24, 12]) {
      const d = (((b - a) % m) + m) % m;
      if (d > 0 && Math.abs(d - wert) <= 1) return true;
    }
  }
  // "8 Stunden im Bett, eine davon wach".
  for (const a of dauern) for (const b of dauern) if (a !== b && Math.abs(a - b - wert) <= TOL) return true;
  return false;
}

const JA = /^\W*(?:ja+|jo+|jep|jup|yes|yep|genau|passt|stimmt|richtig|korrekt|ok|okay|exakt|jawohl|sicher|klar|kommt hin|haut hin|kann man so sagen|so ungefaehr|ungefaehr|etwa so|trifft zu|perfekt|gern\w*|mach das|bitte|sieht gut aus|\u{1F44D})(?![a-z])/u;

/** Hat der Coach zuletzt nach diesem Feld gefragt? */
function gefragt(feld: BelegFeld, coach: string): boolean {
  if (!coach) return false;
  if (feld === "rpe" && /\[\[\s*rpe\s*:/.test(coach)) return true;
  if (SKALA_5.has(feld) || feld === "stress") {
    if (/1\s*(?:-|bis)\s*5(?!\d)/.test(coach)) return true;
  }
  WORT_RE[feld].lastIndex = 0;
  const nenntWort = WORT_RE[feld].test(coach);
  WORT_RE[feld].lastIndex = 0;
  if (!nenntWort) return feld === "rpe" && /[01]\s*(?:-|bis)\s*10(?!\d)/.test(coach) && !/schmerz|stress/.test(coach);
  return /\?|[01]\s*(?:-|bis)\s*(?:10|5)(?!\d)/.test(coach);
}

/** "keine Schmerzen", "schmerzfrei", "nichts gespuert": das untere Ende der Skala, ohne Zahl eindeutig. */
function istKeinWert(feld: BelegFeld, n: string): boolean {
  if (feld === "schmerz") {
    return (
      /(?<![a-z])(?:kein(?:e|en|erlei)?|null|ohne|nicht|nichts)\s+(?:mehr\s+)?(?:\w+\s+){0,2}?(?:\w*schmerz\w*|weh|zieh\w*|zwick\w*|beschwerde\w*|gespuert|gemerkt|spuer\w*)(?![a-z])/.test(n) ||
      /(?:schmerz|beschwerde)-?(?:frei|los)/.test(n) ||
      /(?<![a-z])(?:spuer\w*|merk\w*|spuere?)\s+(?:ich\s+)?(?:gar\s+|ueberhaupt\s+)?nichts(?![a-z])/.test(n) ||
      /(?<![a-z])tut\s+(?:\w+\s+){0,2}?(?:nicht|nichts|nichts mehr|nicht mehr|nimmer)\s+(?:mehr\s+)?weh/.test(n)
    );
  }
  if (SKALA_NULL[feld] == null) return false;
  return new RegExp(String.raw`(?<![a-z])(?:kein(?:e|en|erlei)?|null|0|gar nicht|ueberhaupt nicht|nicht)\s+(?:mehr\s+)?(?:${FELD_WORT[feld]})(?![a-z])`).test(n);
}

/** Ein Text, einmal zerlegt. Eine Messreihe fragt denselben Text hundertfach ab. */
export type Gelesen = { n: string; saetze: readonly { zahlen: readonly Zahl[]; zu: readonly Zuordnung[] }[] };

export function lies(text: string): Gelesen {
  const n = mitZiffern(norm(ohneMarken(text)));
  return {
    n,
    saetze: saetze(n).map((satz) => {
      const alle = zahlen(satz);
      const ws = alle.length > 0 ? woerter(satz) : [];
      const fuerAlle = /(?:^|[^a-z])(?:beide|beides|beiden|alles|alle|jeweils|ueberall)(?![a-z])/.test(satz);
      const zu: Zuordnung[] = [];
      let thema: ReadonlySet<BelegFeld> = new Set();
      // Die Zahlen stehen der Reihe nach und ueberlappen nicht, ausser "2,1": das steht dreimal da,
      // als Dezimalzahl und als zwei Antworten, und gehoert zu EINEM Thema.
      for (let i = 0; i < alle.length; ) {
        const z = alle[i];
        let k = i + 1;
        while (k < alle.length && alle[k].von === z.von) k++;
        const vorige = i > 0 ? alle[i - 1].bis : 0;
        const naechste = k < alle.length ? alle[k].von : satz.length;
        const davor = ws.filter((w) => w.von >= vorige && w.bis <= z.von);
        const danach = ws.filter((w) => w.von >= z.bis && w.bis <= naechste);
        const eigene = zuordnung(satz, z, davor, danach, fuerAlle);
        const mit = davor.length === 0 && !eigene.eng && thema.size > 0 ? { ...eigene, fortsetzung: thema } : eigene;
        if (eigene.felder.size > 0) thema = eigene.felder;
        for (; i < k; i++) zu.push(mit);
      }
      return { zahlen: alle, zu };
    }),
  };
}

const ohneMarken = (s: string): string => s.replace(/\[\[(?!\s*rpe\s*:)[\s\S]*?\]\]/g, " ");

const MONAT = "jan(?:uar)?|feb(?:ruar)?|maerz|mrz|apr(?:il)?|mai|juni?|juli?|aug(?:ust)?|sept?(?:ember)?|okt(?:ober)?|nov(?:ember)?|dez(?:ember)?";
/** Was eine Zahl enthaelt und keine Angabe ist: ein Datum, die Nummer einer Woche. */
const KEINE_ANGABE = new RegExp(
  String.raw`\d{4}-\d{2}-\d{2}|(?<![\d.,])\d{1,2}\.\s?(?:0?[1-9]|1[0-2])\.(?:\s?\d{4}|\d{2}(?!\d))?|(?<![\d.,])\d{1,2}\.\s?(?:${MONAT})(?![a-z])|(?<![a-z])(?:kw|kalenderwoche)\s*\d{1,2}|(?<![a-z])woche\s*\d{1,2}(?=\s*[:)-])`,
  "g",
);

/**
 * Alle Zahlen eines Textes, auch als Wort («zwei Fahrtage», «zweimal Kraft», «ein Lauf») und als Dauer
 * («6:30 h» = 6.5). Fuer Angaben ohne eigenes Feld: die Wochen eines vorgegebenen Plans (lib/planVorgabe.ts).
 */
export function genannteZahlen(text: string): ReadonlySet<number> {
  const n = mitZiffern(norm(ohneMarken(text)).replace(/(?<![a-z])([a-z]+)mal(?![a-z])/g, "$1 mal")).replace(KEINE_ANGABE, " ");
  const out = new Set<number>();
  if (/(?<![a-z])ein(?:e|en|er|em)?(?![a-z])/.test(n)) out.add(1);
  for (const [, h, min] of n.matchAll(/(?<!\d)(\d{1,2})\s?[:h]\s?([0-5]\d)(?!\d)/g)) out.add(Math.round((Number(h) + Number(min) / 60) * 10) / 10);
  for (const [z] of n.matchAll(/\d+(?:[.,]\d+)?/g)) out.add(Number(z.replace(",", ".")));
  return out;
}

/** Steht der Wert in diesem Text als Angabe zu diesem Feld? `offen`: auch eine Zahl ohne Zuordnung zaehlt. */
function imText(feld: BelegFeld, wert: number, text: string | Gelesen, p: { offen: boolean; gefragt: boolean }): boolean {
  const { n, saetze: teile } = typeof text === "string" ? lies(text) : text;
  if (SKALA_NULL[feld] === wert && istKeinWert(feld, n)) return true;
  if (feld === "schlaf") {
    if (!schlafPasst(wert, teile.flatMap((s) => s.zahlen))) return false;
    WORT_RE.schlaf.lastIndex = 0;
    const nennt = WORT_RE.schlaf.test(n);
    WORT_RE.schlaf.lastIndex = 0;
    return nennt || p.offen || p.gefragt;
  }
  const erlaubt = new Set<BelegFeld>([feld, ...(VERWANDT[feld] ?? [])]);
  return teile.some((satz) =>
    satz.zahlen.some((z, i) => {
      if (!zahlPasst(feld, wert, z)) return false;
      const zu = satz.zu[i];
      if ([...zu.felder, ...(zu.fortsetzung ?? [])].some((f) => erlaubt.has(f))) return true;
      return zu.felder.size === 0 ? p.offen || p.gefragt : !zu.eng && p.gefragt;
    }),
  );
}

/**
 * «Wie anstrengend war es? Und was macht das Knie?» — «3/10, vor allem beim Hinuntergehen». Die eine
 * Zahl gehoert zu keinem der beiden sicher, also in keines der beiden Felder (F-05). Nennt er zwei,
 * oder sagt er bei einer davon, was sie meint, ist es klar genug. Ein Wort, das erst spaeter im Satz
 * folgt, sagt das nicht: in «3, morgen dann locker» haengt «locker» am Morgen.
 */
export function zahlOhneBezug(b: Beleg): boolean {
  if (!b.doppelfrage) return false;
  const alle = lies(b.aktuell).saetze.flatMap((s) => s.zahlen.map((z, i) => ({ z, felder: s.zu[i].lose ? null : s.zu[i].felder })));
  if (alle.some(({ felder }) => felder?.has("rpe") || felder?.has("schmerz"))) return false;
  return alle.filter(({ z, felder }) => !felder?.size && !z.einheit && z.uhr == null && z.max <= 10).length === 1;
}

/** Messwerte, die aus einem Foto oder Dokument stammen koennen (Waage, Uhr, Tagebuch). */
const AUS_ANHANG: ReadonlySet<BelegFeld> = new Set(["schlaf", "ruhepuls", "hrv", "gewicht", "puls", "griff", "sprung"]);

/**
 * Hat der Athlet diesen Wert fuer dieses Feld genannt?
 *
 * Es zaehlt: seine Nachricht dieses Zugs (auch eine Zahl ohne Zuordnung: "7"), sein Ja auf eine
 * Zahl des Coachs, und was er in den Nachrichten davor zu diesem Feld gesagt hat. Eine Zahl ohne
 * Zuordnung aus einer frueheren Nachricht zaehlt nur, wenn der Coach davor danach gefragt hatte.
 */
export function istBelegt(feld: BelegFeld, wert: number, b: Beleg): boolean {
  if (!Number.isFinite(wert)) return true; // Sache der Grenzpruefung im Werkzeug.
  if (b.anhang && AUS_ANHANG.has(feld)) return true;
  const coachDavor = (bis: number): string => {
    for (let i = bis - 1; i >= 0; i--) if (b.verlauf[i].role === "assistant") return norm(ohneMarken(b.verlauf[i].content));
    return "";
  };
  const letzte = coachDavor(b.verlauf.length);
  const ohneBezug = (feld === "rpe" || feld === "schmerz") && zahlOhneBezug(b);
  if (!ohneBezug && imText(feld, wert, b.aktuell, { offen: true, gefragt: gefragt(feld, letzte) })) return true;
  if (ohneBezug && SKALA_NULL[feld] === wert && istKeinWert(feld, lies(b.aktuell).n)) return true;
  // "Soll ich 3/10 eintragen?" — "Ja genau."
  if (JA.test(norm(b.aktuell)) && letzte && imText(feld, wert, letzte, { offen: true, gefragt: true })) return true;
  for (let i = b.verlauf.length - 1; i >= 0; i--) {
    const m = b.verlauf[i];
    if (m.role !== "user") continue;
    if (imText(feld, wert, m.content, { offen: false, gefragt: gefragt(feld, coachDavor(i)) })) return true;
    if (JA.test(norm(m.content))) {
      const davor = coachDavor(i);
      if (davor && gefragt(feld, davor) && imText(feld, wert, davor, { offen: true, gefragt: true })) return true;
    }
  }
  return false;
}

/**
 * Hat er diese Zahl genannt, egal wozu? Fuer Messwerte ohne eigenes Feld (Magermasse, Bauchumfang):
 * in einer Koerperanalyse stehen fuenfzehn Zahlen untereinander, welche zu welchem Namen gehoert, liest
 * das Modell. Erfinden darf es keine. Ein Ja auf die Zahl des Coachs zaehlt auch.
 */
export function genannteWerte(b: Beleg): (wert: number) => boolean {
  if (b.anhang) return () => true;
  const texte = [b.aktuell, ...b.verlauf.filter((m) => m.role === "user").map((m) => m.content)];
  if (JA.test(norm(b.aktuell))) texte.push(b.verlauf.findLast((m) => m.role === "assistant")?.content ?? "");
  const zahlen = texte.flatMap((t) => [...genannteZahlen(t)]);
  return (wert) => zahlen.some((z) => Math.abs(z - Math.abs(wert)) <= 0.051);
}

const TEST_WORT = /huepf|hops|spring|sprung|zehenst|kniebeug|einbein|belastungstest|test|gelaufen|gerannt|gejoggt|laufen|joggen|rennen/;

/**
 * Ist der schmerzfreie Belastungstest belegt? Er oeffnet den Weg aus der Pause. Hat in den letzten
 * Nachrichten niemand einen Test oder eine Belastung erwaehnt, hat ihn auch niemand gemacht.
 */
export function testBelegt(b: Beleg): boolean {
  if (TEST_WORT.test(norm(b.aktuell))) return true;
  return b.verlauf.some((m) => TEST_WORT.test(norm(m.content)));
}

/** Hat der Athlet in einer dieser Nachrichten eine Zahl zu diesem Feld genannt — egal welche Nachricht? */
export function nannteWert(feld: BelegFeld | null, wert: number, nachrichten: readonly (string | Gelesen)[]): boolean {
  const felder: readonly BelegFeld[] = feld ? [feld] : ["rpe", "schmerz", "stress", "muedigkeit", "muskelkater", "motivation"];
  return nachrichten.some((t) => felder.some((f) => imText(f, wert, t, { offen: true, gefragt: true })));
}
