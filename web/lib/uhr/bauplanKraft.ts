// Die Uhr-Schritte einer Krafteinheit, vom Code aus dem Plantext gebaut (R-135, 25.12.2026).
//
// «Kniebeuge 4×5, Pause 2–3 Min; Seitstütz 2×30 s je Seite»: Uebung, Saetze, Wiederholungen oder
// Haltezeit, Pause. Der Text wird in Stuecke zerlegt (Komma, Strichpunkt, Klammer, «danach» …), ein
// Stueck samt seiner Klammer ist ein Posten. Jedes Stueck gibt seine Zahlen ab; was uebrig bleibt, ist
// der Name einer Uebung oder ein Hinweis dazu. Was vor einem Doppelpunkt steht, gilt fuer die Liste danach.
//
// Dieselbe Regel wie bei der Ausdauer (lib/uhr/bauplanAusdauer.ts): jede Zahl im Text muss erklaert sein, und
// jede genannte Uebung braucht ihre Saetze. Fehlt etwas davon («Kniebeuge, Kreuzheben, 3–6 Wdh.»), gibt
// es KEINE Schrittfolge und einen Grund. Erfunden wird nie eine Uebung und nie eine Wiederholungszahl;
// ergaenzt werden nur Pausen und Rahmen ohne Dauer, und zwar so, dass die geplante Dauer aufgeht.
//
// Rein, ohne Datenbank.

import type { WatchSingleStep, WatchStep } from "@/db/schema";
import { STARTWERTE } from "../startwerte";
import type { Bauplan, BauplanEingabe } from "./bauplan";
import { gleichLang, rx, type Spanne } from "./bauplanLesen";
import { nah, wortlaut } from "./bauplanRollen";
import { findeUebung } from "./garminKraft";

// ── Startwerte ──────────────────────────────────────────────────────────────

/** Was der Text offenlaesst. Pausen in Minuten, Zeiten in Sekunden. */
const STANDARD = STARTWERTE.uhrSchritte.kraft;
/** So lang darf ein Hinweis auf der Uhr werden, und was in einem Zeitblock alles drin ist. */
const ZEICHEN = { hinweis: 80, inhalt: 140 } as const;

// ── Der Text in Stuecken ────────────────────────────────────────────────────

type Glied = { ab: number; bis: number; satz: number; gruppe: number; klammer: number; trenner: string; danach: string };

const KEIN_SATZENDE = /(?:^|[^a-z])(?:ca|z|b|inkl|bzw|evtl|ggf|u|a|d|h|o|vs|nr)$/;
/** «3× max. Haltezeit» geht weiter, «Farmers Hold 2× max. Keine Sprünge» nicht. */
const MAX_WEITER = /max\.\s*halt/;
const VERBINDER = /(?:dann|danach|anschliessend|dazu|plus|sowie|zum schluss|zum abschluss|am ende|abschluss)(?![a-z-])/y;
/** «Hollow Hold 3×30 s und Side Plank 2×30 s»: zwei Uebungen, jede mit ihrer Zahl. */
const UND_ZAHL = /und\s+[^,;.:()]*?\d/y;

function zerlege(klar: string, original: string): Glied[] {
  const aus: Glied[] = [];
  let [ab, satz, gruppe, klammer, nr] = [0, 0, 0, 0, 0];
  let trenner = "";
  const schliesse = (bis: number, zeichen: string, weiter: number) => {
    const letztes = aus.at(-1);
    if (/[a-z\d]/.test(klar.slice(ab, bis))) aus.push({ ab, bis, satz, gruppe, klammer, trenner, danach: zeichen });
    // «Arm-Pump-Baustein (12 Min): …»: der Doppelpunkt gehoert zum Stueck davor.
    else if (letztes && /^[,;)+-]?$/.test(letztes.danach) && zeichen !== "(") letztes.danach = zeichen;
    trenner = zeichen;
    ab = weiter;
  };
  for (let i = 0; i < klar.length; i++) {
    const c = klar[i];
    const zwischenZahlen = /\d/.test(klar[i - 1] ?? "") && /\d/.test(klar[i + 1] ?? "");
    if (c === "(") {
      schliesse(i, c, i + 1);
      klammer = ++nr;
    } else if (c === ")") {
      schliesse(i, c, i + 1);
      klammer = 0;
    } else if (c === ";" || c === "\n") {
      schliesse(i, ";", i + 1);
      if (!klammer) gruppe++;
    } else if ((c === ":" || c === ",") && !zwischenZahlen) schliesse(i, c, i + 1);
    else if (c === "." && !zwischenZahlen && !KEIN_SATZENDE.test(klar.slice(Math.max(0, i - 8), i)) && !MAX_WEITER.test(klar.slice(Math.max(0, i - 3), i + 8)) && (klar[i - 1] === ")" || /^\s*$|^\s+[A-ZÄÖÜ\d(«„]/.test(original.slice(i + 1, i + 12)))) {
      schliesse(i, c, i + 1);
      satz++;
      gruppe++;
    } else if ((c === "-" || c === "+") && klar[i - 1] === " " && klar[i + 1] === " " && !(/\d\s$/.test(klar.slice(0, i)) && /^.\s\d/.test(klar.slice(i)))) schliesse(i, c, i + 1);
    else if (/[a-z]/.test(c) && !/[a-z-]/.test(klar[i - 1] ?? " ")) {
      VERBINDER.lastIndex = i;
      UND_ZAHL.lastIndex = i;
      const wort = VERBINDER.exec(klar)?.[0] ?? (/\d/.test(klar.slice(ab, i)) && UND_ZAHL.test(klar) ? "und" : null);
      if (wort) {
        schliesse(i, wort, i + wort.length);
        i += wort.length - 1;
      }
    }
  }
  schliesse(klar.length, "", klar.length);
  return aus;
}

// ── Die Zahlen eines Stuecks ────────────────────────────────────────────────

type Menge = { art: "wdh"; w: Spanne } | { art: "halt"; w: Spanne } | { art: "weg"; w: Spanne } | { art: "max"; wort: string } | { art: "frei"; wort: string };
/** `runde`: gilt erst am Ende einer Runde, nicht nach jeder Uebung. */
type Pause = { w: Spanne | null; art: "voll" | "kurz" | null; runde?: boolean };

type Zahlen = {
  saetze: Spanne | null;
  menge: Menge | null;
  /** «10–15 Wdh. bzw. 30–45 s Halten»: das zweite gilt fuer Halteuebungen. */
  halten: Menge | null;
  runden: Spanne | null;
  kontakte: Spanne | null;
  min: Spanne | null;
  /** «2 Übungen à 2 Sätze». */
  uebungen: Spanne | null;
  pause: Pause | null;
  kg: number | null;
  last: string | null;
  seite: string | null;
  stufe: string | null;
  langsam: boolean;
  /** Woertlich, ohne die Zahlen: vor und nach der Menge. */
  vor: string;
  nach: string;
  /** Eine Zahl, die keine Regel kennt; in einem Zirkel sind es Wiederholungen («Liegestütze 10–12»). */
  offen: { w: Spanne; vor: string; hinter: string } | null;
};

const Z = String.raw`(?<![\d.,/])(\d+(?:[.,]\d+)?)(?:\s*(?:-|bis)\s*(\d+(?:[.,]\d+)?))?`;
const ZEIT = String.raw`\s*(s|sek(?:unden)?|min(?:uten)?)(?![a-z])\.?`;
const EINHEIT = String.raw`(?:\s*(s|sek(?:unden)?|min(?:uten)?|m|meter|wdh|wiederholung(?:en)?|(?:boden)?kontakten?)(?![a-z])\.?)?`;
const MAX = String.raw`max(?:\.|imale?[rnms]?)?(?:\s*(?:haltezeit|halt(?:en)?))?(?![a-z])|bis\s+(?:[a-z]+\s+){0,4}(?:versagen|haltezeit|limit)`;
const ZWISCHEN = String.raw`(?:\s*(?:zwischen|nach)\s+(?:den\s+|jeder\s+|jedem\s+)?[a-zu]+)?`;

const zahl = (s: string): number => Number(s.replace(",", "."));
const spanne = (a: string, b?: string): Spanne => (b == null || zahl(b) < zahl(a) ? [zahl(a), zahl(a)] : [zahl(a), zahl(b)]);
const inMin = (w: Spanne, einheit: string): Spanne => (einheit.startsWith("m") ? w : [w[0] / 60, w[1] / 60]);
const alsMenge = (w: Spanne, einheit: string | undefined): Menge => {
  if (!einheit || /^(?:wdh|wied|kont|bod|rep)/.test(einheit)) return { art: "wdh", w };
  if (/^min/.test(einheit)) return { art: "halt", w: [w[0] * 60, w[1] * 60] };
  return einheit.startsWith("s") ? { art: "halt", w } : { art: "weg", w };
};
const maxWort = (t: string): Menge => ({ art: "max", wort: /versagen|limit/.test(t) ? "bis kurz vor dem Versagen" : "maximale Haltezeit" });

function liesZahlen(klar: string, original: string): Zahlen {
  const z: Zahlen = { saetze: null, menge: null, halten: null, runden: null, kontakte: null, min: null, uebungen: null, pause: null, kg: null, last: null, seite: null, stufe: null, langsam: false, vor: "", nach: "", offen: null };
  const rest = klar.split("");
  const erklaert = new Set<number>();
  let stelle = klar.length;
  const verdeckt = () => rest.map((c, i) => (erklaert.has(i) ? "§" : c)).join("");
  /** Liest eine Angabe. `bleibt`: ihr Wortlaut gehoert in den Hinweis. `mitte`: sie trennt Name und Hinweis. */
  const nimm = (muster: string, wie: "weg" | "bleibt" | "mitte" = "weg"): RegExpExecArray | null => {
    const m = rx(muster).exec(verdeckt());
    if (!m) return null;
    for (let i = m.index; i < m.index + m[0].length; i++) {
      if (wie === "bleibt") {
        if (/\d/.test(rest[i])) erklaert.add(i);
      } else rest[i] = " ";
    }
    if (wie === "mitte") stelle = Math.min(stelle, m.index);
    return m;
  };

  nimm(String.raw`(?:ab\s+|um\s+|gegen\s+)\d{1,2}[:.]\d\d(?:\s*uhr)?`);
  // Bleibt im Hinweis: «3–4 s ablassen», «ca. 20 cm», «90/90-Übergänge», «zwei Wiederholungen in Reserve».
  while (nimm(String.raw`(?:(?:über|mit|je|in|bei)\s+)?${Z}${ZEIT}\s+(?:lang(?:sam)?(?:e[snmr]?)?\s+)?(?:ablass|absenk|absink|absetz|exzentr|senken|runter)[a-z]*`, "bleibt")) z.langsam = true;
  nimm(String.raw`(?:ca\.?\s*)?${Z}\s*cm(?![a-z])`, "bleibt");
  nimm(String.raw`\d+/\d+`, "bleibt");
  nimm(String.raw`${Z}\s*(?:h|std|stunden)(?![a-z])`, "bleibt");
  nimm(String.raw`${Z}\s*(?:wdh|wiederholungen)\.?\s+(?:in\s+reserve|bleiben|übrig)`, "bleibt");
  nimm(String.raw`je\s+${Z}\s*übungen\s+${Z}${ZEIT}`, "bleibt");

  const setzePause = (m: RegExpExecArray, p: Pause) => {
    // «Pause zwischen den Runden» und «zwischen den Runden 90 s Pause».
    z.pause = { ...p, ...(/runden?/.test(m[0]) || rx("(?:zwischen|nach)\\s+(?:den\\s+|jeder\\s+)?(?:runde|durchg)").test(klar) ? { runde: true } : {}) };
  };
  const pause = nimm(String.raw`(?:je\s+|jeweils\s+)?(?:(?:volle?|kurze?|vollständige?|locker)[rnms]?\s+)?(?:satz)?pausen?(?:\s*(?:von|je|a|jeweils|ca\.?))?\s*${Z}${ZEIT}${ZWISCHEN}`);
  if (pause) setzePause(pause, { w: inMin(spanne(pause[1], pause[2]), pause[3]), art: null });
  const danach = pause ? null : nimm(String.raw`(?:je\s+|jeweils\s+)?${Z}${ZEIT}\s*(?:volle\s+)?(?:satz)?(?:pausen?|erholung)(?![a-z])${ZWISCHEN}`);
  if (danach) setzePause(danach, { w: inMin(spanne(danach[1], danach[2]), danach[3]), art: null });
  const worte = nimm(String.raw`(?:mit\s+)?(?:je\s+satz\s+)?(voll(?:e[rnms]?|ständige[rnms]?)?|kurze[rnms]?|kürzere[rnms]?)\s+(?:satz)?(?:pausen?|erholung)(?![a-z])${ZWISCHEN}`);
  if (worte && !z.pause) setzePause(worte, { w: null, art: worte[1].startsWith("v") ? "voll" : "kurz" });

  const last = nimm(String.raw`(?:(?:@|bei|mit)\s*)?~?\s*${Z}\s*%(?:\s*(?:1\s?rm|rm))?`);
  if (last) z.last = `${last[1]}${last[2] ? `–${last[2]}` : ""} % 1RM`;
  const rpe = nimm(String.raw`(?:bei\s+)?rpe\s*${Z}`);
  if (rpe) z.last = [z.last, `RPE ${rpe[1]}${rpe[2] ? `–${rpe[2]}` : ""}`].filter(Boolean).join(", ");
  const kg = nimm(String.raw`(?:(?:mit|bei|@)\s+)?${Z}\s*kg(?![a-z])`);
  if (kg && !kg[2]) z.kg = zahl(kg[1]);
  else if (kg) z.last = [z.last, `${kg[1]}–${kg[2]} kg`].filter(Boolean).join(", ");

  const seite = nimm(String.raw`(?:(?:je|pro)\s+|/\s*)(seite|bein|arm|position)(?![a-z])`);
  if (seite) z.seite = seite[1][0].toUpperCase() + seite[1].slice(1);
  const stufe = nimm(String.raw`stufe\s*([1-4])(?!\d)`);
  if (stufe) z.stufe = stufe[1];

  const uebungen = nimm(String.raw`${Z}\s*(?=(?:grund)?übungen(?![a-z]))`);
  if (uebungen) z.uebungen = spanne(uebungen[1], uebungen[2]);
  const mal = nimm(String.raw`${Z}\s*x\s*(?:(\d+)(?:\s*-\s*(\d+))?${EINHEIT}(?![a-z\d])|(${MAX})|(entspannt|locker|frei)(?![a-z]))`, "mitte");
  if (mal) {
    z.saetze = spanne(mal[1], mal[2]);
    z.menge = mal[3] ? alsMenge(spanne(mal[3], mal[4]), mal[5]) : mal[6] ? maxWort(mal[6]) : { art: "frei", wort: mal[7] };
  }
  const saetze = mal ? null : nimm(String.raw`(?:(?:mit|in|je|a)\s+)?${Z}\s*(?:sätzen?|satz|serien)(?![a-z])(?:\s*(?:a|zu|mit|je|von)?\s*(?:(\d+)(?:\s*-\s*(\d+))?${EINHEIT}(?![a-z\d])|(${MAX})))?(?:\s*je\s+übung)?`, "mitte");
  if (saetze) {
    z.saetze = spanne(saetze[1], saetze[2]);
    z.menge = saetze[3] ? alsMenge(spanne(saetze[3], saetze[4]), saetze[5]) : saetze[6] ? maxWort(saetze[6]) : null;
    const sonst = z.menge && nimm(String.raw`bzw\.?\s*${Z}${ZEIT}(?:\s*halten)?`);
    if (sonst) z.halten = alsMenge(spanne(sonst[1], sonst[2]), sonst[3]);
  }
  const runden = nimm(String.raw`(?:in\s+)?${Z}\s*(?:runden?|durchgänge?n?)(?![a-z])(?:\s*(?:a|zu|mit)\s*(?=\d))?`);
  if (runden) z.runden = spanne(runden[1], runden[2]);
  const kontakte =
    nimm(String.raw`(?:mit\s+)?(?:ca\.?\s*|~\s*|rund\s+|etwa\s+)?${Z}\s*(?:bodenkontakten?|kontakten?)(?![a-z])`, z.menge ? "weg" : "mitte") ??
    (z.menge ? null : nimm(String.raw`${Z}(?=\s+(?:[a-z-]+\s+){0,2}(?:landung|absprung|absprüng|sprung|sprüng))`, "mitte"));
  if (kontakte) z.kontakte = spanne(kontakte[1], kontakte[2]);
  if (!z.menge) {
    const allein =
      nimm(String.raw`${Z}\s*(?:kontrollierte\s+|saubere\s+)?(wdh|wiederholung(?:en)?|reps?)(?![a-z])\.?(?:\s*(?:je|pro)\s*satz)?`, "mitte") ??
      nimm(String.raw`${Z}\s*(s|sek(?:unden)?)(?![a-z])\.?(?:\s*halten(?![a-z]))?`, "mitte") ??
      nimm(String.raw`${Z}\s*(m|meter)(?![a-z])`, "mitte");
    if (allein) z.menge = alsMenge(spanne(allein[1], allein[2]), allein[3]);
  }
  const min = nimm(String.raw`(?:je\s+)?(?:ca\.?\s*|~\s*|rund\s+|etwa\s+)?${Z}\s*min(?:uten)?(?![a-z])\.?`);
  if (min) z.min = spanne(min[1], min[2]);

  const text = (ab: number, bis: number) => rest.slice(ab, bis).map((c, i) => (c === " " && klar[ab + i] !== " " ? " " : original[ab + i])).join("").replace(/\s+/g, " ").trim();
  const offen = /(?<![\d.,/§])(\d+)(?:\s*-\s*(\d+))?/.exec(verdeckt());
  if (offen) {
    const [davor, dahinter] = [text(0, offen.index), text(offen.index + offen[0].length, klar.length)];
    z.offen = { w: spanne(offen[1], offen[2]), vor: /^[\s.,]*$/.test(dahinter) ? davor : "", hinter: davor ? "" : dahinter };
  }
  z.vor = text(0, stelle);
  z.nach = text(stelle, klar.length);
  return z;
}

/** Was hinter der Klammer steht, gehoert zum Namen davor: «Bird Dog (statt Dead Bug) 2×10 je Seite». */
function ergaenze(a: Zahlen, b: Zahlen): void {
  a.saetze ??= b.saetze;
  a.menge ??= b.menge;
  a.halten ??= b.halten;
  a.runden ??= b.runden;
  a.kontakte ??= b.kontakte;
  a.min ??= b.min;
  a.uebungen ??= b.uebungen;
  a.pause ??= b.pause;
  a.kg ??= b.kg;
  a.last ??= b.last;
  a.seite ??= b.seite;
  a.stufe ??= b.stufe;
  a.langsam ||= b.langsam;
}

const hatZahl = (z: Zahlen): boolean =>
  !!(z.saetze || z.menge || z.runden || z.kontakte || z.min || z.uebungen || z.pause || z.kg || z.last || z.stufe || z.offen);

// ── Woerter ─────────────────────────────────────────────────────────────────

const VORNE = /^(?:und|oder|sowie|dann|danach|dazu|zuerst|je|jeweils|ein(?:e[nmrs]?)?|der|die|das|den|deine?[nmrs]?|noch|z\. ?B\.|als Gegenspieler|(?:vier |drei )?Grundübungen|Grunduebungen|frisch|kurze[rsn]?|grosszügige|bei|mit|à|für)(?:\s+|$)/i;
/** Was vor dem Namen steht und in den Hinweis gehoert. */
const ART: [RegExp, string][] = [
  [/^langsame[nrms]?,? exzentrische[nrms]?\s+/i, "langsam exzentrisch"],
  [/^exzentrische[nrms]?\s+/i, "exzentrisch"],
  [/^langsame[nrms]?\s+/i, "langsam"],
  [/^schwere[nrms]?\s+/i, "schwer"],
  [/^leichte[nrms]?\s+/i, "leicht"],
];
const HINTEN = /\s+(?:langsam|schwer|leicht|locker|moderat(?:-lastig)?|progressiv|kontrolliert|sauber|beidseitig|beidbeinig|einstiegig|exzentrisch|explosiv|frisch|max\.?|in|je|à|zu|mit|von)$/i;
const SCHNITT = /\s+(?:oder|bzw\.|mit|ohne|vom|von|auf|über|aus|bei|im|in|an der|bis|wegen|für|ab|zum|zur|gegen|als)\s+/i;

/** «Y-T-W» zaehlt auch. */
const hatName = (s: string): boolean => (ohneVorspann(s).match(/[a-zäöü]/gi)?.length ?? 0) >= 3;
function ohneVorspann(s: string): string {
  let name = wortlaut(s);
  for (let vorher = ""; vorher !== name; ) {
    vorher = name;
    name = name.replace(VORNE, "");
  }
  return name;
}

/** «langsame exzentrische Handgelenk-Curls mit Band» → «Handgelenk-Curls» · «langsam exzentrisch», «mit Band». */
function benenne(roh: string): { name: string; dazu: string[] } {
  let name = roh;
  const dazu: string[] = [];
  for (let vorher = ""; vorher !== name; ) {
    vorher = name;
    name = ohneVorspann(name);
    const art = ART.find(([re]) => re.test(name));
    if (art) {
      dazu.push(art[1]);
      name = name.replace(art[0], "");
    }
  }
  const schnitt = SCHNITT.exec(name);
  if (schnitt && schnitt.index >= 3) {
    dazu.push(wortlaut(name.slice(schnitt.index)));
    name = name.slice(0, schnitt.index);
  }
  for (let m = HINTEN.exec(name); m; m = HINTEN.exec(name)) {
    if (m[0].trim().length > 3) dazu.push(m[0].trim());
    name = name.slice(0, m.index);
  }
  return { name: gross(wortlaut(name)), dazu };
}
const gross = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

const WEITERE = rx("y-?t-?w|wood ?-?chop|diagonalheber|gripper|reisgriff|griff-|farmers|überkopf-?halten|brustpresse|glute-?ham|nordic|plank|trizeps|bizeps|rows?(?![a-z])|curls?(?![a-z])");
const kennt = (text: string): boolean => WEITERE.test(gleichLang(text)) || findeUebung(text) != null;
const SPRUNG = rx("sprung|sprüng|landung|landing|hürde|counter-movement|sprungseil|seilspringen|richtungswechsel|absorption|bodenkontakt");
const LANDEN = rx("untergrund|boden|matte|höhe|weich|leise|federn");
const PLYO = rx("plyometri|bodenkontakt");

const AUFWAERMEN = rx("aufwärm|einwärm|einwarm|anwärm|warm-?up|warm werden");
const AUF = rx("aufwärm|einwärm|einwarm|anwärm|warm-?up|warm werden|aktivierung|mobilisier|mobil (?:machen|anwärm|und anwärm)|einrollen");
const EINSTIEG = rx("(?<![a-z])(?:rad|velo|ergometer|rudergerät|ruder-ergometer|crosstrainer|laufband|gehen|seilspringen|rolle|einfahren)(?![a-z])");
const AUS = rx("cool-?down|abwärm|ausdehnen|(?<![a-z])dehnen|ausklang|ausklingen|auslocker|ausschwing|ausfahren|auslaufen|ausradeln|ausrollen");
const ZONE = rx("mobil|beweglich|dehn|koordination|balanc|stabilisation|stabilität|athletik|(?<![a-z])rumpf");
const ZEITZONE = rx("mobil|beweglich|dehn|koordination");
const RUMPF = rx("^(?:rumpf|core)(?:[a-z-]*übung(?:en)?|[a-z-]*stabil[a-z]*)?$");
/** Nur, wo am Koerper: gehoert zum Block davor. */
const REGION = rx("^(?:(?:und|sowie|für|die|der|den)\\s+)*(?:(?:hüften?|hüftbeuger|brustwirbelsäule|wirbelsäule|schultern?|schultergürtel|waden?|sprunggelenke?|knöchel|knien?|unterarme?|brustkorb|rücken|oberschenkel|gesäss|becken|füsse?)(?:[\\s,/&-]+(?:und\\s+)?|$))+$");
const KREIS = rx("zirkel|kreis(?![a-z])|circuit");
const VERNEINT = rx("^(?:und |aber |sonst |alles )?(?:kein(?:e[nmrs]?)?|ohne|nie|nicht|statt|weder|bei zeitnot|harte untergründe)(?![a-z])");
const FAELLT_WEG = rx("bleib(?:en|t) raus|fällt weg|fallen weg|weglassen|entfall|auslassen");
/** Gilt fuer die ganze Einheit und steht im Text der App, nicht an einer Uebung. */
const ALLGEMEIN = rx("technik|qualität|versagen|intensität|erschöpfung|umfang|wiederholung|gewichte?(?![a-z])|einheit|last(?![a-z])|locker halten|alles|limit|bewusst|frei atmen|zu hause|hanteln/|gesamt|erhalt|körpergewicht|auslastung");
const NEBENBEI = rx("technik|qualität|versagen|erschöpfung|umfang|wiederholung|limit|bewusst|alles");
const VORAN = rx("einheitenbeginn|am anfang|am beginn|zuerst|frisch");
/** Begruendungen und Fuellwoerter sind kein Hinweis an einer Uebung. */
const ERKLAERT = rx("^(?:und )?(?:sie|er|es|das|dies|dein[a-z]*|ich|wir|denn|weil|damit|bei dir|reduziert|senkt|schützt)(?![a-z])");
const LEER = rx("^(?:(?:und|oder|mit|der|die|das|den|für|von|zu|in|je|bei|dabei|jeweils|(?:grund)?übung(?:en)?|sätzen?|satz)(?:[\\s,]+|$))*$");
const NUR_VORAN = rx("^(?:(?:ganz|immer|am|an|zuerst|frisch|anfang|beginn|einheitenbeginn|der|einheit)(?:\\s+|$))+$");
const PRAEPOSITION = rx("^(?:bei|mit|für|von|auf|in|je|pro|und|als|bis|nach|im|am|ohne|zu)(?![a-z])");

const GRUPPENWORT = rx("^(?:rumpf[a-z]*|core|haupt[a-z]*|ganzkörper[a-z]*|grundübung(?:en)?|übung(?:en)?|arm|pump|kreis|zirkel|oberkörper|unterkörper|maximalkraft[a-z]*|kraft(?!ausdauer)[a-z]*|calisthenics|einheit|training|block|baustein|protokoll|runden?|athletik|stabil[a-z]*|zug|druck|push|pull|programm|teil|anpassungsform|arbeit)$");
const FUELLWORT = rx("^(?:und|mit|der|die|das|den|für|von|zu|in|hause|leicht[a-z]*|schwer[a-z]*|kurz[a-z]*|moderat[a-z]*|komplett[a-z]*|präventiv[a-z]*|kombiniert[a-z]*|danach|körpergewicht|je|erhalt|umwandlung|grundlage|last|reduziert[a-z]*)$");
/** «Hauptteil», «Rumpf und Stabilität», «Arm-Pump-Baustein»: der Name einer Gruppe, keine Uebung. */
function istGruppe(name: string): boolean {
  const worte = gleichLang(name).split(/[^a-z]+/).filter(Boolean);
  return worte.some((w) => GRUPPENWORT.test(w)) && worte.every((w) => GRUPPENWORT.test(w) || FUELLWORT.test(w));
}
const istHalten = (name: string): boolean => rx("plank|(?<!liege)stütz(?!e)|halten|hold|hang|hängen|carry").test(gleichLang(name));
const ohneAllgemeines = (s: string, was = NEBENBEI): string => (was.test(gleichLang(s)) || ERKLAERT.test(gleichLang(s)) ? "" : wortlaut(s));

/** Der Name steht vor der Menge («Kniebeuge 4×5») oder dahinter («3×5 Nordic Hamstring Curls»). */
function nameVon(z: Zahlen): { name: string; dazu: string[] } {
  const nach = wortlaut(z.nach);
  if (hatName(z.vor)) {
    const { name, dazu } = benenne(z.vor);
    return { name, dazu: [...dazu, ohneAllgemeines(nach)].filter(Boolean) };
  }
  const klar = gleichLang(nach);
  const heisst = hatName(nach) && !PRAEPOSITION.test(klar) && (kennt(nach) || SPRUNG.test(klar) || (/(?:^|[\s/-])[A-ZÄÖÜ][a-zäöü]{2,}/.test(nach) && !ALLGEMEIN.test(klar)));
  return heisst ? benenne(nach) : { name: "", dazu: [ohneAllgemeines(nach)].filter(Boolean) };
}

// ── Posten: ein Stueck mit seiner Klammer ───────────────────────────────────

type Stueck = { g: Glied; roh: string; klar: string; z: Zahlen; /** ohne die Zahlen, klein */ text: string; kennt: boolean; genutzt: boolean };
type Posten = { vorn: Stueck; inhalt: Stueck[]; /** Zahlen samt dem, was hinter der Klammer steht */ z: Zahlen; hinten: Stueck | null; satz: number; gruppe: number; trenner: string; danach: string };

function postenAus(stuecke: Stueck[]): Posten[] {
  const aus: Posten[] = [];
  for (let i = 0; i < stuecke.length; i++) {
    const vorn = stuecke[i];
    const p: Posten = { vorn, inhalt: [], z: { ...vorn.z }, hinten: null, satz: vorn.g.satz, gruppe: vorn.g.gruppe, trenner: vorn.g.trenner, danach: vorn.g.danach };
    while (!vorn.g.klammer && p.danach === "(" && stuecke[i + 1]?.g.klammer) {
      const k = stuecke[i + 1].g.klammer;
      while (stuecke[i + 1]?.g.klammer === k) p.inhalt.push(stuecke[++i]);
      p.danach = stuecke[i].g.danach;
      const naechstes = stuecke[i + 1];
      if (p.danach !== ")" || naechstes?.g.trenner !== ")" || /^\s*(?:und|sowie|oder|bzw)(?![a-z])/.test(naechstes.klar)) break;
      p.hinten = naechstes;
      ergaenze(p.z, naechstes.z);
      p.danach = naechstes.g.danach;
      i++;
    }
    aus.push(p);
  }
  return aus;
}

// ── Was im Text steht ───────────────────────────────────────────────────────

/** «Rumpf (Plank, Seitstütz)», «Arm-Pump-Baustein (15 Min): …»: unter welchem Namen Uebungen zusammenstehen. */
type Kopf = { name: string; min: Spanne | null; ganz?: Spanne | null };
type Uebung = {
  art: "uebung";
  name: string;
  hinweise: string[];
  saetze: Spanne | null;
  menge: Menge | null;
  seite: string | null;
  kg: number | null;
  last: string | null;
  pause: Pause | null;
  langsam: boolean;
  satz: number;
  gruppe: number;
  kreis: Kreis | null;
  kopf: Kopf | null;
  /** Wie es in der Klammer stand. */
  wortlaut: string | null;
  /** «Beidbeinige Absprünge 4×10» in einem Plyometrie-Satz. */
  sprung: Sprung | null;
};
type Block = { art: "block"; name: string; hinweise: string[]; min: Spanne | null; satz: number };
type Sprung = { art: "sprung"; stufe: string | null; kontakte: Spanne | null; min: Spanne | null; hinweise: string[]; voran: boolean; pause: Pause | null; gruppe: number; verteilt: Spanne | null };
type Rahmen = { min: Spanne | null; worte: string[] };
type Kreis = { runden: Spanne | null; menge: Menge | null; name: string; pause: Pause | null };
type Teil = Uebung | Block | Sprung;

type Kraftplan = { auf: Rahmen | null; aus: Rahmen | null; teile: Teil[]; pause: Pause | null; last: string | null };

/** Was fuer den Rest eines Satzes gilt: «8–12 Wdh. je Satz: …», «Rumpf in 3 Runden: …». */
type Gilt = { satz: number; saetze: Spanne | null; menge: Menge | null; halten: Menge | null; pause: Pause | null; last: string | null; kreis: Kreis | null; sprung: Sprung | null; rahmen: Rahmen | null; block: Block | null; kopf: Kopf | null };

const dazuTun = (liste: string[], worte: (string | null | undefined)[]) => {
  for (const w of worte) {
    const s = w && wortlaut(w);
    if (s && !LEER.test(gleichLang(s)) && !liste.includes(s)) liste.push(s);
  }
};
const textVon = (s: Stueck): string => wortlaut(`${s.z.vor} ${s.z.nach}`);

function leseKraft(e: BauplanEingabe): Kraftplan | string {
  const original = e.detail.replace(/(?:Davor|Danach|Vorher|Nachher)\s+eine\s+vollst[^.]*\.?|davor eine vollst[^.;]*/gi, (m) => " ".repeat(m.length)).replace(/(?<![a-zäöü])(zwei|drei|vier|fünf)(?=\s+(?:Runden|Sätze|Saetze|Durchgänge)(?![a-zäöü]))/gi, (w) => String({ z: 2, d: 3, v: 4, f: 5 }[w[0].toLowerCase()]).padEnd(w.length));
  const klar = gleichLang(original);
  const stuecke = zerlege(klar, original).map((g): Stueck => {
    const [roh, kl] = [original.slice(g.ab, g.bis), klar.slice(g.ab, g.bis)];
    const z = liesZahlen(kl, roh);
    const text = gleichLang(wortlaut(`${z.vor} ${z.nach}`));
    return { g, roh, klar: kl, z, text, kennt: kennt(`${z.vor} ${z.nach}`), genutzt: false };
  });
  const posten = postenAus(stuecke);
  const plan: Kraftplan = { auf: null, aus: null, teile: [], pause: null, last: null };
  const { teile } = plan;
  const neu = (satz: number): Gilt => ({ satz, saetze: null, menge: null, halten: null, pause: null, last: null, kreis: null, sprung: null, rahmen: null, block: null, kopf: null });
  let gilt = neu(-1);

  const uebungen = (satz?: number) => teile.filter((t): t is Uebung => t.art === "uebung" && (satz == null || t.satz === satz));
  const alleVon = (p: Posten) => [p.vorn, ...p.inhalt, ...(p.hinten ? [p.hinten] : [])];
  const fertig = (p: Posten) => alleVon(p).forEach((s) => (s.genutzt = true));
  const istGanzes = (min: Spanne) => !!e.durationMin && nah(min[1], e.durationMin, 0.1, 5);
  const spaeterSaetze = (i: number) => posten.slice(i + 1).some((p) => alleVon(p).some((s) => s.z.saetze || s.z.runden));
  const istUebung = (p: Posten) => p.vorn.kennt || p.inhalt.some((s) => s.kennt) || (!!p.z.saetze && !!nameVon(p.vorn.z).name && !istGruppe(nameVon(p.vorn.z).name));

  // ── Plyometrie ──
  const nimmSprung = (s: Sprung, st: Stueck) => {
    const { z } = st;
    s.stufe ??= z.stufe;
    s.kontakte ??= z.kontakte;
    s.min ??= z.min && !istGanzes(z.min) ? z.min : null;
    s.pause ??= z.pause;
    s.voran ||= VORAN.test(st.klar) || VORAN.test(st.g.trenner);
    const rest = textVon(st).replace(/(?:kurze[rs]?\s+)?plyometrie[a-zäöü-]*|(?:ganz |immer )?(?:am (?:anfang|beginn|einheitenbeginn)|frisch|zuerst)(?![a-zäöü])/gi, " ");
    const kl = gleichLang(rest);
    if ((SPRUNG.test(kl) || LANDEN.test(kl)) && !VERNEINT.test(st.text)) dazuTun(s.hinweise, [rest]);
  };
  const neuerSprung = (p: Posten): Sprung => {
    const s: Sprung = { art: "sprung", stufe: null, kontakte: null, min: null, hinweise: [], voran: false, pause: null, gruppe: p.gruppe, verteilt: null };
    teile.push(s);
    return s;
  };

  // ── Eine Uebung, mit dem, was fuer den Satz gilt ──
  const neueUebung = (p: Posten, z: Zahlen, namen: { name: string; dazu: string[] }, einzelheiten: Stueck[], kopf: Kopf | null): Uebung => {
    const u: Uebung = { art: "uebung", name: namen.name, hinweise: [], saetze: z.saetze, menge: z.menge, seite: z.seite, kg: z.kg, last: z.last, pause: z.pause, langsam: z.langsam, satz: p.satz, gruppe: p.gruppe, kreis: null, kopf, wortlaut: null, sprung: null };
    for (const s of einzelheiten) {
      const eigen = { ...s.z };
      u.saetze ??= eigen.saetze;
      u.menge ??= eigen.menge;
      u.seite ??= eigen.seite;
      u.kg ??= eigen.kg;
      if (eigen.last) u.last = [u.last, eigen.last].filter(Boolean).join(", ");
      u.pause ??= eigen.pause ?? (eigen.min && !s.text ? { w: eigen.min, art: null } : null);
      u.langsam ||= eigen.langsam;
    }
    // Was nach einer Begruendung in derselben Klammer steht, gehoert zu ihr.
    const grund = einzelheiten.findIndex((s) => ERKLAERT.test(s.text));
    dazuTun(u.hinweise, [...namen.dazu, ...(grund < 0 ? einzelheiten : einzelheiten.slice(0, grund)).map((s) => ohneAllgemeines(textVon(s)))]);
    return u;
  };
  const einsetzen = (u: Uebung, trenner: string) => {
    // «dazu Hollow Hold 3×30 s» steht nicht mehr im Zirkel davor.
    if (gilt.kreis && u.saetze && /dazu|danach|zum abschluss|zum schluss/.test(trenner)) gilt = { ...gilt, kreis: null };
    const k = gilt.kreis;
    u.saetze ??= gilt.saetze;
    // «3 Sätze je 8–12 Wdh.: …, Plank»: fuer eine Halteuebung sind das keine Wiederholungen.
    u.menge ??= istHalten(u.name) ? (gilt.halten ?? (gilt.menge?.art === "wdh" ? null : gilt.menge)) : gilt.menge;
    u.pause ??= gilt.pause;
    u.last ??= gilt.last;
    if (k && (!u.saetze || !k.runden || u.saetze[0] === k.runden[0])) {
      k.runden ??= u.saetze;
      u.menge ??= istHalten(u.name) && k.menge?.art === "wdh" ? null : k.menge;
      u.kreis = k;
    }
    teile.push(u);
  };
  /** «Face Pulls und Y-T-W»: zwei Uebungen, wenn beide welche sind. */
  const einzelne = (n: { name: string; dazu: string[] }): { name: string; dazu: string[] }[] => {
    // «Kniebeuge oder Beinpresse und Ausfallschritte»: die Wahl gilt nur bis zum «und».
    const wahl = /^((?:oder|bzw\.)\s.+?)\s+und\s+(\S.+)$/i.exec(n.dazu[0] ?? "");
    if (wahl && kennt(wahl[2])) return [{ name: n.name, dazu: [wahl[1]] }, { ...benenne(wahl[2]), dazu: [...benenne(wahl[2]).dazu, ...n.dazu.slice(1)] }];
    const namen = n.name.split(/\s+(?:und|\+)\s+|\s*&\s*/).filter(Boolean);
    if (namen.length < 2 || !namen.every(kennt)) return [n];
    return namen.map((name, i) => ({ name: gross(name), dazu: i === namen.length - 1 ? n.dazu : [] }));
  };
  /** Im Zirkel ist eine nackte Zahl die Wiederholungszahl: «Kniebeuge 10» oder «10 Kniebeugen». */
  const kreisName = (z: Zahlen): string => z.offen?.vor || (z.offen?.hinter && kennt(z.offen.hinter) ? z.offen.hinter : "");
  const kreisZahl = (z: Zahlen): Zahlen => (z.offen && kreisName(z) && !z.menge ? { ...z, menge: { art: "wdh", w: z.offen.w }, vor: kreisName(z), nach: "", offen: null } : z);
  const nurZahl = (s: Stueck): boolean => !!s.z.offen && !s.text;

  // ── Was vor einem Doppelpunkt steht ──
  const kopfBis = (i: number): number => {
    const p0 = posten[i];
    const listeFolgt = p0.danach === "-" && (p0.z.runden || p0.z.saetze) && !nameVon(p0.vorn.z).name && !p0.inhalt.length && !uebungen(p0.satz).some((u) => !u.saetze && !u.kreis);
    const j = listeFolgt ? i : posten.findIndex((p, k) => k >= i && p.satz === p0.satz && p.danach === ":");
    if (j < 0 || istUebung(posten[j])) return -1;
    const ganz = (p: Posten) => ZONE.test(p.vorn.text) || KREIS.test(p.vorn.text) || PLYO.test(p.vorn.text) || AUF.test(p.vorn.text) || p.vorn.text.split(/[^a-z]+/).some((w) => GRUPPENWORT.test(w));
    let a = j;
    while (a > i && !ganz(posten[a]) && /^[,+-]?$/.test(posten[a].trenner) && !istUebung(posten[a - 1])) a--;
    return a === i ? j : -1;
  };
  const leseKopf = (liste: Posten[]): string | null => {
    const g = neu(liste[0].satz);
    let min: Spanne | null = null;
    let ganz: Spanne | null = null;
    let name = "";
    for (const p of liste) {
      for (const s of alleVon(p)) {
        const { z, text } = s;
        if (z.offen) return `Zahl ohne Erklärung: ${s.roh.trim().slice(0, 60)}`;
        s.genutzt = true;
        if (z.min && !istGanzes(z.min)) min ??= z.min;
        else if (z.min) ganz = z.min;
        if (AUF.test(text) && !plan.auf) g.rahmen = plan.auf = { min: null, worte: [] };
        if (z.runden || KREIS.test(text)) {
          g.kreis ??= { runden: null, menge: null, name: "", pause: null };
          g.kreis.runden ??= z.runden;
          g.kreis.menge ??= z.menge;
          if (KREIS.test(text)) g.kreis.name ||= ohneVorspann(textVon(s));
        } else {
          g.saetze ??= z.saetze;
          g.menge ??= z.menge;
          g.halten ??= z.halten;
        }
        g.pause ??= z.pause;
        g.last ??= z.last;
        if (PLYO.test(text) || z.stufe || z.kontakte) g.sprung ??= gilt.satz === p.satz && gilt.sprung ? gilt.sprung : neuerSprung(p);
        if (g.sprung) nimmSprung(g.sprung, s);
        if (ZEITZONE.test(text) && !g.rahmen && !istGruppe(textVon(s)) && s === p.vorn) g.block = { art: "block", name: ohneVorspann(textVon(s)), hinweise: [], min: null, satz: p.satz };
        if (s === p.vorn && (ZONE.test(text) || rx("arm-?pump").test(text))) name ||= ohneVorspann(textVon(s));
      }
    }
    if (g.kreis && !g.kreis.name) g.kreis.name = name && RUMPF.test(gleichLang(name).split(" ")[0]) ? "Rumpf-Zirkel" : "Zirkel";
    if (g.rahmen) g.rahmen.min = min;
    if (g.block) {
      g.block.min = min;
      teile.push(g.block);
    } else if (name) g.kopf = { name: gross(name), min, ganz };
    gilt = g;
    return null;
  };

  const lesePosten = (p: Posten, i: number): string | null => {
    const { vorn } = p;
    if (FAELLT_WEG.test(p.inhalt.map((s) => s.klar).join(" "))) p.inhalt.splice(0).forEach((s) => (s.genutzt = true));
    if (VERNEINT.test(vorn.text) && !p.z.saetze) return fertig(p), null;
    const erklaert = p.inhalt.length > 0 && rx("^(?:statt|wegen)(?![a-z])").test(p.inhalt[0].text);
    const inhalt = p.inhalt.filter((s) => !(VERNEINT.test(s.text) || (erklaert && !hatZahl(s.z))) || ((s.genutzt = true), false));
    let z = p.z;
    const text = vorn.text;
    const satzUebungen = uebungen(p.satz);
    const letzter: Teil | undefined = teile.at(-1);
    const kreisHier = !!gilt.kreis || !!z.runden || (KREIS.test(text) && !z.saetze);
    const wdhKlammer = !z.menge && (gilt.saetze || gilt.kreis || z.saetze) ? inhalt.find(nurZahl) : undefined;
    if (wdhKlammer) {
      z = { ...z, menge: { art: "wdh", w: wdhKlammer.z.offen!.w } };
      inhalt.splice(inhalt.indexOf(wdhKlammer), 1);
    }
    const offen = [vorn, ...inhalt, ...(p.hinten ? [p.hinten] : [])].find((s) => s.z.offen && !(kreisHier && kreisName(s.z)));
    if (offen) return `Zahl ohne Erklärung: ${offen.roh.trim().slice(0, 60)}`;

    // ── Die ganze Einheit: «ca. 45 Min», «Ca. 35 Min gesamt» ──
    if (z.min && istGanzes(z.min) && /^(?:(?:gesamt|insgesamt|ca|total|einheit)\s*)*$/.test(text)) return fertig(p), null;

    // «ganz am Anfang frisch —» sagt, wo das Naechste steht; «…, 25 Bodenkontakte, immer am Anfang», wo das Letzte.
    if (NUR_VORAN.test(text) && !hatZahl(z)) {
      if (gilt.sprung) gilt.sprung.voran = true;
      return fertig(p), null;
    }

    // ── Plyometrie ──
    if (gilt.sprung && /^(?:danach|dann|anschliessend)$/.test(p.trenner)) gilt = { ...gilt, sprung: null };
    if (PLYO.test(text) || (z.kontakte && !z.saetze) || (z.stufe && !z.saetze)) {
      const s = gilt.sprung ?? neuerSprung(p);
      gilt = { ...gilt, sprung: s };
      s.voran ||= posten.slice(0, i).some((x) => x.satz === p.satz && VORAN.test(x.vorn.klar));
      alleVon(p).forEach((st) => nimmSprung(s, st));
      return fertig(p), null;
    }
    if (gilt.sprung) {
      const s = gilt.sprung;
      const nahe = p.gruppe === s.gruppe;
      const springt = SPRUNG.test(gleichLang(vorn.roh)) || (nahe && !vorn.kennt && !inhalt.some((x) => x.kennt));
      if (z.saetze && z.menge && springt && nahe) {
        s.kontakte ??= z.kontakte;
        const u = neueUebung(p, z, nameVon(vorn.z), inhalt, null);
        u.sprung = s;
        teile.push(u);
        return fertig(p), null;
      }
      if (!z.menge && springt && !AUF.test(text) && !AUS.test(text) && !(ZEITZONE.test(text) && z.min)) {
        s.verteilt ??= z.saetze;
        alleVon(p).forEach((st) => nimmSprung(s, st));
        return fertig(p), null;
      }
      gilt = { ...gilt, sprung: null };
    }

    // ── Rahmen ──
    const amSchluss = /zum schluss|zum abschluss|am ende|abschluss/.test(`${p.trenner} ${p.danach}`);
    const inRahmen = (r: Rahmen) => {
      r.min = r.min && z.min && r === plan.aus ? [r.min[0] + z.min[0], r.min[1] + z.min[1]] : (r.min ?? z.min ?? inhalt.find((s) => s.z.min)?.z.min ?? null);
      r.worte.push(...[vorn, ...inhalt, ...(p.hinten ? [p.hinten] : [])].map(textVon).filter(Boolean));
      gilt = { ...gilt, rahmen: r };
      return fertig(p), null;
    };
    if (gilt.rahmen && !z.saetze && !z.menge && (/^(?:,|\+|plus|und|mit|\)|:|-)$/.test(p.trenner)) && (!vorn.kennt || SPRUNG.test(text)) && !AUS.test(text)) return inRahmen(gilt.rahmen);
    gilt = { ...gilt, rahmen: null };
    if (!z.saetze && !z.runden) {
      const kurzRein = !!z.min && z.min[1] <= 15 && EINSTIEG.test(text);
      if (!plan.auf && (AUFWAERMEN.test(text) || ((AUF.test(text) || kurzRein) && !uebungen().length))) return inRahmen((plan.auf = { min: null, worte: [] }));
      if ((AUS.test(text) || (amSchluss && (ZONE.test(text) || kurzRein))) && !spaeterSaetze(i) && uebungen().length + teile.length > 0) return inRahmen((plan.aus ??= { min: null, worte: [] }));
    }

    // ── Pausen ──
    if (z.pause && !z.saetze && !z.menge && !z.runden && !vorn.kennt && !inhalt.some((s) => s.kennt)) {
      const zeit = z.pause.w == null ? inhalt.find((s) => s.z.min && !s.text)?.z.min : null;
      const pause: Pause = zeit ? { ...z.pause, w: zeit, art: null } : z.pause;
      const hier = satzUebungen.filter((u) => u.gruppe === p.gruppe);
      if (gilt.kreis) gilt.kreis.pause = pause;
      // «— je Satz volle Pausen» gilt fuer alles davor, «Pause 2 Min;» nur bis zum Strichpunkt.
      else if (satzUebungen.length) for (const u of pause.w && hier.length ? hier : satzUebungen) u.pause ??= pause;
      else plan.pause = pause;
      return fertig(p), null;
    }

    // ── Zirkel ──
    if (z.runden || (KREIS.test(text) && !z.saetze)) {
      const kreis: Kreis = { runden: z.runden, menge: null, name: KREIS.test(text) ? gross(benenne(textVon(vorn)).name) : "Zirkel", pause: z.pause };
      if (inhalt.length) {
        gilt = { ...gilt, kreis };
        for (const s of inhalt) {
          if (s.z.runden) kreis.runden ??= s.z.runden;
          else if (s.z.pause && !s.kennt) kreis.pause ??= s.z.pause;
          else {
            const zahlen = kreisZahl(s.z);
            for (const n of einzelne(nameVon(zahlen))) if (n.name) einsetzen(neueUebung(p, zahlen, n, [], null), ",");
          }
        }
        gilt = { ...gilt, kreis: null };
        return fertig(p), null;
      }
      // «Kniebeuge 10 Wdh., Liegestütze 10 Wdh. — 3 Runden».
      const davor = satzUebungen.filter((u) => !u.saetze && !u.kreis);
      if (!davor.length) return `Zirkel ohne Übungen: ${vorn.roh.trim().slice(0, 50)}`;
      for (const u of davor) u.kreis = kreis;
      return fertig(p), null;
    }
    if (gilt.kreis) z = kreisZahl(z);

    // ── Uebungen ──
    const heisst = nameVon({ ...z });
    const gruppe = !heisst.name || istGruppe(heisst.name);
    const drin = inhalt.some((s) => s.kennt);
    const nurZeit = (ZEITZONE.test(text) || REGION.test(text)) && !z.saetze && !z.menge && !inhalt.some((s) => s.z.saetze || s.z.menge);
    const istZone = nurZeit || (ZONE.test(text) && !z.saetze && !z.menge && !drin);
    if (!vorn.kennt && drin && !nurZeit && (gruppe || !z.saetze)) {
      // «Rumpf (Plank, Seitstütz) 2×30 s», «ein Zug (Rudern) 3×5», «3–4 Grundübungen 3×8–12 (Kniebeuge, …)».
      const kopf: Kopf = { name: gross(ohneVorspann(textVon(vorn))), min: z.min ?? inhalt.find((s) => s.z.min && !s.text)?.z.min ?? null };
      const vorher = gilt;
      gilt = { ...gilt, saetze: z.saetze ?? gilt.saetze, menge: z.menge ?? gilt.menge, halten: z.halten ?? gilt.halten, pause: z.pause ?? gilt.pause, last: z.last ?? gilt.last };
      for (const s of inhalt) {
        if (!s.text) continue;
        for (const n of einzelne(nameVon(s.z))) if (n.name) einsetzen({ ...neueUebung(p, { ...s.z, seite: s.z.seite ?? z.seite }, n, [], kopf), wortlaut: textVon(s) }, ",");
      }
      gilt = vorher;
      return fertig(p), null;
    }
    if ((z.saetze || z.menge) && gruppe) {
      const ohneSaetze = teile.filter((t): t is Uebung | Block => (t.art === "uebung" && t.satz === p.satz && !t.saetze && !t.kreis) || (t.art === "block" && t.satz === p.satz && !t.min && RUMPF.test(gleichLang(t.name))));
      if (z.uebungen && z.saetze && heisst.name && !ohneSaetze.length) {
        // «Rumpf 2 Übungen à 2 Sätze»: welche, waehlt er selbst.
        const was = heisst.name.replace(/\s*Übungen$/i, "");
        if (!was) return "Übungen ohne Namen";
        for (let k = 1; k <= z.uebungen[0]; k++) einsetzen(neueUebung(p, z, { name: `${was}, Übung ${k}`, dazu: [] }, inhalt, null), "");
      } else if (ohneSaetze.length && z.saetze) {
        // «Kniebeuge, Kreuzheben, Ausfallschritt — je 3–4 Sätze à 3–6 Wdh.»
        for (const t of ohneSaetze) {
          const u: Uebung = t.art === "uebung" ? t : neueUebung(p, { ...z, seite: null, last: null }, { name: t.name, dazu: [] }, [], null);
          if (u !== t) teile[teile.indexOf(t)] = u;
          u.saetze = z.saetze;
          u.menge ??= istHalten(u.name) ? (z.halten ?? (z.menge?.art === "wdh" ? null : z.menge)) : z.menge;
          u.seite ??= z.seite;
          u.last ??= z.last;
          u.pause ??= z.pause;
          u.langsam ||= z.langsam;
        }
        dazuTun((ohneSaetze.at(-1) as Uebung).hinweise ?? [], heisst.name ? [] : heisst.dazu);
      } else if (z.menge && satzUebungen.some((u) => u.saetze && !u.menge)) for (const u of satzUebungen) u.menge ??= z.menge;
      else if (z.saetze && RUMPF.test(gleichLang(heisst.name))) einsetzen(neueUebung(p, z, heisst, inhalt, null), p.trenner);
      else return `Sätze ohne Übung: ${vorn.roh.trim().slice(0, 50)}`;
      if (z.pause) for (const u of satzUebungen) u.pause ??= z.pause;
      return fertig(p), null;
    }
    // «Latzug als Ersatz», «oder Bankdrücken».
    const vorige = letzter?.art === "uebung" && letzter.satz === p.satz ? letzter : null;
    if (vorige && !z.saetze && !z.menge && rx("als (?:ersatz|alternative)|^(?:oder|bzw)(?![a-z])").test(text)) {
      dazuTun(vorige.hinweise, [textVon(vorn)]);
      return fertig(p), null;
    }
    if (!istZone && !gruppe && (z.saetze || vorn.kennt || (gilt.kreis && z.menge))) {
      const einzelheiten = inhalt.filter((s) => s.text || hatZahl(s.z));
      const neueUebungen = einzelne(heisst).map((n) => neueUebung(p, z, n, einzelheiten, gilt.kopf));
      // «Face Pulls + Y-T-W 2×12»: die Menge gilt fuer beide.
      const mit = neueUebungen[0];
      if (vorige && !vorige.saetze && !vorige.kreis && /^(?:\+|und)$/.test(p.trenner)) Object.assign(vorige, { saetze: mit.saetze, menge: vorige.menge ?? mit.menge, seite: vorige.seite ?? mit.seite });
      if (gilt.block && !gilt.block.min && !gilt.block.hinweise.length && teile.at(-1) === gilt.block) teile.pop();
      neueUebungen.forEach((u, k) => einsetzen(u, k ? "," : p.trenner));
      return fertig(p), null;
    }

    // ── Zeitbloecke: «10 Min Mobility für Hüfte», «dazu Mobilität für die Hüfte» ──
    const block = letzter?.art === "block" && letzter.satz === p.satz ? letzter : null;
    if (gilt.block && !z.saetze && !z.menge) {
      dazuTun(gilt.block.hinweise, [vorn, ...inhalt].map(textVon));
      gilt.block.min ??= z.min;
      return fertig(p), null;
    }
    const worte = ohneVorspann(textVon(vorn));
    if (block && !z.min && (p.trenner === "," || !inhalt.length) && (REGION.test(text) || (ZEITZONE.test(text) && p.trenner === ","))) {
      block.name = `${block.name}${p.trenner === ")" ? " und" : ","} ${worte}`;
      dazuTun(block.hinweise, inhalt.map(textVon));
      return fertig(p), null;
    }
    const istBlock = !z.menge && worte && (ZONE.test(text) || (block && REGION.test(text)) || (z.min && istGruppe(worte)));
    if (istBlock) {
      // «Ganzkörper schwer, Arm-Pump-Baustein 12 Min.»: eine Zusammenfassung, der Baustein kommt noch.
      const stamm = text.split(/[^a-z-]+/)[0];
      const zusammenfassung = istGruppe(worte) && !ZEITZONE.test(text) && !inhalt.length && posten.slice(i + 1).some((x) => x.satz > p.satz && x.danach === ":" && (x.vorn.text.startsWith(stamm) || stamm.startsWith(x.vorn.text.split(" ")[0])));
      const ueberschrift = istGruppe(worte) && !z.min && !RUMPF.test(gleichLang(worte).split(" ")[0]);
      if (!zusammenfassung && !ueberschrift) {
        const b: Block = { art: "block", name: gross(worte), hinweise: [], min: z.min ?? inhalt.find((s) => s.z.min)?.z.min ?? null, satz: p.satz };
        dazuTun(b.hinweise, inhalt.map(textVon));
        // «Hüftmobilität (…) und Brustwirbelsäule (…) je 5–6 Min».
        if (z.min && /je\s/.test(p.hinten?.klar ?? vorn.klar)) for (const t of teile) if (t.art === "block" && t.satz === p.satz) t.min ??= z.min;
        teile.push(b);
      }
      return fertig(p), null;
    }

    // ── Hinweise ──
    if (vorige) {
      for (const s of [vorn, ...inhalt]) {
        if (s.z.min || s.z.runden || s.z.kontakte || s.z.stufe) return `Zahl ohne Erklärung: ${s.roh.trim().slice(0, 60)}`;
        vorige.pause ??= s.z.pause;
        vorige.last ??= s.z.last;
        vorige.kg ??= s.z.kg;
        vorige.langsam ||= s.z.langsam;
        dazuTun(vorige.hinweise, [ohneAllgemeines(textVon(s), ALLGEMEIN)]);
      }
      return fertig(p), null;
    }
    // «Alle Sätze RPE 7–8.» als eigener Satz; «die 8 kg sind leicht».
    if (z.last && !z.min) plan.last ??= z.last;
    if (!z.min && !z.stufe && !z.kontakte) return fertig(p), null;
    return `Minuten ohne Erklärung: ${vorn.roh.trim().slice(0, 60)}`;
  };

  for (let i = 0; i < posten.length; i++) {
    if (gilt.satz !== posten[i].satz) gilt = neu(posten[i].satz);
    const bis = kopfBis(i);
    const grund = bis >= 0 ? leseKopf(posten.slice(i, bis + 1)) : lesePosten(posten[i], i);
    if (grund) return grund;
    if (bis >= 0) i = bis;
  }

  // Nichts geht still verloren: jede Zahl hat ihren Platz, jede genannte Uebung steht im Plan.
  const vergessen = stuecke.find((s) => !s.genutzt && hatZahl(s.z));
  if (vergessen) return `Zahl ohne Übung: ${vergessen.roh.trim().slice(0, 60)}`;
  ausZonen(plan);
  gleicheLast(plan);
  const steht = gleichLang([...(plan.auf?.worte ?? []), ...(plan.aus?.worte ?? []), ...teile.flatMap((t) => [t.art === "sprung" ? "" : t.name, ...t.hinweise])].join(" "));
  const fehlt = stuecke.find((s) => {
    const p = posten.find((x) => alleVon(x).includes(s));
    if (!s.kennt || VERNEINT.test(s.text) || (p && VERNEINT.test(p.vorn.text)) || !p) return false;
    const wort = gleichLang(benenne(textVon(s)).name).split(/[^a-z-]+/).find((w) => w.length >= 4);
    return !!wort && !steht.includes(wort);
  });
  if (fehlt) return `Übung nicht untergebracht: ${fehlt.roh.trim().slice(0, 60)}`;
  return plan;
}

/** «Rumpf (Plank-Varianten, Pallof Press)» ohne Saetze ist ein Zeitblock: welche davon er macht, entscheidet er. */
function ausZonen(plan: Kraftplan): void {
  const { teile } = plan;
  const mitSaetzen = teile.some((t) => t.art === "uebung" && (t.saetze || t.kreis));
  const koepfe = new Set(teile.flatMap((t) => (t.art === "uebung" && t.kopf ? [t.kopf] : [])));
  for (const kopf of koepfe) {
    const drin = teile.filter((t): t is Uebung => t.art === "uebung" && t.kopf === kopf);
    // «Rumpf 10 Min: Plank, Seitstütz im Wechsel» als ganze Einheit.
    const min = kopf.min ?? (drin.length === teile.length ? (kopf.ganz ?? null) : null);
    if (drin.some((u) => u.saetze || u.kreis) || !(ZONE.test(gleichLang(kopf.name)) || rx("arm-?pump").test(gleichLang(kopf.name))) || !(min || mitSaetzen)) continue;
    const block: Block = { art: "block", name: kopf.name, hinweise: [...new Set(drin.map((u) => u.wortlaut ?? u.name))], min, satz: drin[0].satz };
    teile.splice(teile.indexOf(drin[0]), 1, block);
    for (const u of drin.slice(1)) teile.splice(teile.indexOf(u), 1);
  }
}

const SCHWER = /^(?:SQUAT|DEADLIFT|BENCH_PRESS|PULL_UP|SHOULDER_PRESS|LUNGE|ROW|HIP_RAISE|LEG_CURL|PLYO)$/;
const istSchwer = (u: Uebung): boolean => SCHWER.test(findeUebung(u.name)?.category ?? "");

/** «Kniebeuge 4×4, Kreuzheben 3×4, Ausfallschritte 3×5 bei 80–85 % 1RM»: die Last gilt fuer alle drei. */
function gleicheLast(plan: Kraftplan): void {
  const alle = plan.teile.filter((t): t is Uebung => t.art === "uebung");
  for (const [i, u] of alle.entries()) {
    const letzte = !alle[i + 1] || alle[i + 1].satz !== u.satz || alle[i + 1].gruppe !== u.gruppe;
    if (!letzte || !u.last?.includes("%")) continue;
    for (const v of alle) if (v.satz === u.satz && v.gruppe === u.gruppe && istSchwer(v) && !v.kg) v.last ??= u.last;
  }
  if (plan.last) for (const u of alle) if (u.menge?.art === "wdh") u.last ??= plan.last;
}

// ── Die Schrittfolge ────────────────────────────────────────────────────────

const rund = (min: number): number => Math.round(min * 100) / 100;
const bereich = (w: Spanne): string => (w[0] === w[1] ? `${w[0]}` : `${w[0]}–${w[1]}`);

function satzMinuten(u: Uebung): number {
  const seiten = u.seite === "Position" ? 3 : u.seite ? 2 : 1;
  const m = u.menge;
  if (!m) return (STANDARD.ohneMenge * seiten) / 60;
  if (m.art === "max") return STANDARD.maxHalten / 60;
  if (m.art === "frei") return STANDARD.ohneMenge / 60;
  if (m.art === "halt") return (m.w[1] * seiten) / 60;
  const sek = m.art === "weg" ? m.w[0] * STANDARD.sekJeMeter : m.w[0] * (u.langsam ? STANDARD.sekJeWdhLangsam : STANDARD.sekJeWdh);
  return (Math.max(STANDARD.satzSek, sek) * seiten) / 60;
}

/** Zwischen welchen Pausen die Dauer der Einheit entscheidet; eine genannte Spanne gilt. */
function pausenBand(u: Uebung, plan: Kraftplan): Spanne {
  const p = u.pause ?? plan.pause;
  if (p?.w) return p.w;
  if (p?.art === "kurz") return STANDARD.kurz;
  if (u.menge?.art === "max" && !istHalten(u.name)) return STANDARD.sonst;
  if (!u.menge || u.menge.art !== "wdh") return STANDARD.halten;
  const schwer = u.menge.w[0] <= 6 && istSchwer(u);
  if (p?.art === "voll") return schwer ? STANDARD.voll : STANDARD.schwer;
  return schwer ? STANDARD.schwer : STANDARD.sonst;
}

const hinweisAus = (worte: string[], grenze: number = ZEICHEN.hinweis): string => {
  let aus = "";
  for (const w of worte) if (w && (aus ? `${aus}, ${w}` : w).length <= grenze) aus = aus ? `${aus}, ${w}` : w;
  return aus;
};

function schritt(u: Uebung): WatchSingleStep {
  const m = u.menge;
  const seite = u.seite ? ` je ${u.seite}` : "";
  const text = !m
    ? `${u.name}${seite}`
    : m.art === "wdh"
      ? `${u.name} ${m.w[0]} Wdh.${seite}`
      : m.art === "halt"
        ? `${u.name} ${bereich(m.w)} s${seite}`
        : m.art === "weg"
          ? `${u.name} ${bereich(m.w)} m${seite}`
          : /^bis/.test(m.wort)
            ? `${u.name} ${m.wort}`
            : `${u.name}, ${m.wort}`;
  const hinweis = hinweisAus([m?.art === "wdh" && m.w[1] > m.w[0] ? `bis ${m.w[1]} Wdh.` : "", u.last ?? "", ...u.hinweise]);
  return {
    kind: "single",
    stepType: "interval",
    description: text,
    uebung: u.name,
    ...(hinweis ? { hinweis } : {}),
    durationMinutes: rund(satzMinuten(u)),
    ...(m?.art === "wdh" ? { reps: m.w[0] } : {}),
    ...(u.kg ? { gewichtKg: u.kg } : {}),
  };
}

/** Die Einheit als Schrittfolge, oder der Grund, warum der Text dafuer nicht reicht. */
export function baueKraft(e: BauplanEingabe): Bauplan {
  const plan = leseKraft(e);
  if (typeof plan === "string") return { ok: false, grund: plan };
  let { teile } = plan;
  const uebungen = teile.filter((t): t is Uebung => t.art === "uebung");

  // Plyometrie mit eigenen Saetzen («2×8 einbeinige Sprünge»): die Bodenkontakte sind dann nur die Summe.
  const voran: Teil[] = [];
  for (const s of teile.filter((t): t is Sprung => t.art === "sprung")) {
    const saetze = uebungen.filter((u) => u.sprung === s);
    for (const u of saetze) u.pause ??= s.pause;
    if (saetze.length) teile = teile.filter((t) => t !== s);
    else if (!s.kontakte && !s.min) return { ok: false, grund: "Plyometrie ohne Menge" };
    // «frisch am Einheitenbeginn» steht manchmal erst am Ende des Texts.
    if (s.voran) voran.push(...(saetze.length ? saetze : [s]));
  }
  teile = [...voran, ...teile.filter((t) => !voran.includes(t))];

  const ohneSaetze = uebungen.find((u) => !u.saetze && !u.kreis);
  if (ohneSaetze) return { ok: false, grund: `Übung ohne Satzzahl: ${ohneSaetze.name}` };
  if (uebungen.some((u) => u.kreis && !u.kreis.runden)) return { ok: false, grund: "Zirkel ohne Rundenzahl" };
  if (uebungen.some((u) => u.kreis && !u.menge)) return { ok: false, grund: "Zirkel ohne Menge" };
  const namenlos = uebungen.find((u) => u.name.length < 3 || u.name.length > 45);
  if (namenlos) return { ok: false, grund: `Kein Übungsname: ${namenlos.name.slice(0, 60)}` };
  if (!uebungen.length && !teile.some((t) => t.art === "block" && t.min)) return { ok: false, grund: "keine Übung mit Sätzen" };

  const geplant = e.durationMin ?? null;
  const unten = setze(plan, teile, 0, geplant);
  const oben = setze(plan, teile, 1, geplant);
  const besser = geplant && Math.abs(oben.min - geplant) < Math.abs(unten.min - geplant) - 1 && unten.min < geplant * 0.85 ? oben : unten;
  return { ok: true, steps: besser.steps, kurz: kurzVon(e, teile) };
}

/** Baut die Folge mit der unteren (0) oder oberen (1) Satzzahl; Pausen und offene Rahmen fuellen bis zur geplanten Dauer. */
function setze(plan: Kraftplan, teile: Teil[], grenze: 0 | 1, geplant: number | null): { steps: WatchStep[]; min: number } {
  const versuch = (anteil: number): { steps: WatchStep[]; min: number } => {
    const steps: WatchStep[] = [];
    let min = 0;
    const zwischen = (w: Spanne) => w[0] + (w[1] - w[0]) * anteil;
    // Eine genannte Zahl bleibt («20 s Pause»), in einer Spanne auf die Viertelminute.
    const pausenMin = (w: Spanne): number => (w[0] === w[1] ? rund(w[0]) : Math.min(w[1], Math.max(w[0], Math.round(zwischen(w) * 4) / 4)));
    const ruhe = (w: Spanne): WatchSingleStep => ({ kind: "single", stepType: "rest", description: "Pause", durationMinutes: pausenMin(w) });
    const einzeln = (s: WatchSingleStep) => {
      steps.push(s);
      min += s.durationMinutes ?? 0;
    };
    const block = (n: number, description: string, kinder: WatchSingleStep[]) => {
      steps.push({ kind: "repeat", iterations: n, description, steps: kinder });
      min += n * kinder.reduce((a, s) => a + (s.durationMinutes ?? 0), 0);
    };
    const rahmen = (r: Rahmen | null, stepType: "warmup" | "cooldown", offen: Spanne) => {
      if (!r) return;
      const text = rahmenText(r.worte);
      einzeln({ kind: "single", stepType, ...(text ? { description: text } : {}), durationMinutes: r.min ? r.min[grenze] : Math.round(zwischen(offen)) });
    };
    rahmen(plan.auf, "warmup", STANDARD.auf);
    const fertig = new Set<Kreis>();
    teile.forEach((t, i) => {
      if (t.art === "sprung") {
        const { saetze, schritt: s } = sprungSchritt(t, grenze);
        if (saetze > 1) block(saetze, s.uebung ?? "Plyometrie", [s, ruhe(t.pause?.w ?? STANDARD.runde)]);
        else {
          einzeln(s);
          if (teile.slice(i + 1).some((x) => x.art !== "block")) einzeln(ruhe(STANDARD.runde));
        }
      } else if (t.art === "block") {
        const [name, ...rest] = t.name.split(/\s+(?=für |von )|, /);
        const hinweis = hinweisAus([rest.join(", "), ...t.hinweise], ZEICHEN.inhalt);
        einzeln({ kind: "single", stepType: "interval", description: t.name.slice(0, 100), uebung: name, ...(hinweis ? { hinweis } : {}), durationMinutes: t.min ? t.min[grenze] : Math.round(zwischen(STANDARD.block)) });
      } else if (t.kreis) {
        const k = t.kreis;
        if (fertig.has(k)) return;
        fertig.add(k);
        const alle = teile.filter((x): x is Uebung => x.art === "uebung" && x.kreis === k);
        const p = k.pause ?? plan.pause;
        const kinder = alle.flatMap((x, j) => {
          const nachUebung = x.pause?.w ?? (p?.runde ? null : p?.w);
          const amEnde = p?.w ?? (p?.art === "kurz" ? STANDARD.kurz : STANDARD.runde);
          return [schritt(x), ...(nachUebung ? [ruhe(nachUebung)] : j === alle.length - 1 ? [ruhe(amEnde)] : [])];
        });
        block(k.runden![grenze], k.name || "Zirkel", kinder);
      } else block(t.saetze![grenze], t.name, [schritt(t), ruhe(pausenBand(t, plan))]);
    });
    rahmen(plan.aus, "cooldown", STANDARD.aus);
    return { steps, min };
  };
  if (!geplant) return versuch(0.5);
  // Die offenen Pausen so, dass die geplante Dauer aufgeht, aber nie ausserhalb ihres Bands.
  const [kurz, lang] = [versuch(0), versuch(1)];
  if (kurz.min >= geplant || lang.min <= kurz.min) return kurz;
  return versuch(Math.min(1, (geplant - kurz.min) / (lang.min - kurz.min)));
}

function sprungSchritt(t: Sprung, grenze: 0 | 1): { saetze: number; schritt: WatchSingleStep } {
  const name = `Plyometrie${t.stufe ? ` Stufe ${t.stufe}` : ""}`;
  const n = t.kontakte;
  // «auf 2–3 Sätze verteilt»: so viele, dass es aufgeht.
  const saetze = n && t.verteilt ? ([t.verteilt[1], t.verteilt[0]].find((s) => s > 1 && n[0] % s === 0) ?? 1) : 1;
  const sek = n ? n[0] * STANDARD.sekJeKontakt * (t.pause?.art === "voll" ? 1.5 : 1) : 0;
  const hinweis = hinweisAus(t.hinweise);
  const jeSatz = n ? (saetze > 1 ? `${n[0] / saetze}` : bereich(n)) : null;
  return {
    saetze,
    schritt: {
      kind: "single",
      stepType: "interval",
      description: jeSatz ? `${name}, ${jeSatz} Bodenkontakte` : name,
      uebung: name,
      ...(hinweis ? { hinweis } : {}),
      durationMinutes: rund((t.min ? t.min[grenze] : Math.min(10, Math.max(3, Math.round(sek / 60)))) / saetze),
      ...(n ? { reps: n[0] / saetze } : {}),
    },
  };
}

/** «Aufwärmen 10 Min locker (Fahrrad)» → «Locker, Fahrrad»: dass es das Aufwaermen ist, sagt der Schritt selbst. */
function rahmenText(worte: string[]): string {
  const teile = worte
    .map((w) => w.replace(/(?<![a-zäöü])(?:auf|ein|an|ab)w(?:ä|ae)rmen(?![a-zäöü])|(?<![a-z])(?:warm-?up|cool-?down|einwarmern|warm werden|ausklang)(?![a-z])/gi, " "))
    .map((w) => ohneVorspann(w.replace(/^[\s/,]*(?:(?:sanftes?|lockeres|kurz(?:es)?|und)(?:\s+|$))+/i, "").replace(/^[\s/]+|\s+(?:und|oder|zum|zur|als|f(?:ü|ue)rs?)\s*$|[\s/]+$/gi, "")))
    .filter((w) => /[a-zäöü]{3}/i.test(w) && !/^(?:ü|ue)bung(?:en)?$/i.test(w.trim()));
  return gross(teile.join(", ").slice(0, 100));
}

// ── Der Satz ueber dem Aufbau ───────────────────────────────────────────────

function kurzVon(e: BauplanEingabe, teile: Teil[]): string {
  if (e.sport === "hiit") return "Zügig, aber sauber: lieber eine Wiederholung weniger als eine unsaubere.";
  const [titel, klar] = [gleichLang(e.title), gleichLang(`${e.title} ${e.detail}`)];
  const springen = teile[0]?.art === "sprung" || (teile[0]?.art === "uebung" && !!teile[0].sprung);
  const leicht = rx("(?<![a-z])leicht|präventiv|locker|wiedereinstieg");
  if (rx("erhalt|taper").test(titel)) return "Kraft halten, nicht steigern: sauber arbeiten und mit Reserve aufhören.";
  if (rx("maximalkraft|ganzkörper schwer|kniebeugen?[^,;.]*schwer|8\\d ?%").test(klar) && !leicht.test(titel)) return springen ? "Zuerst frisch springen, dann schwer und sauber heben, mit vollen Pausen." : "Schwer, aber sauber: Technik vor Gewicht, mit vollen Pausen.";
  if (leicht.test(titel)) return "Leicht und kontrolliert: sauber bewegen, nie bis zum Versagen.";
  if (springen) return "Zuerst frisch springen und weich landen, dann sauber und kontrolliert arbeiten.";
  if (e.sport !== "strength" || (rx("rumpf|core|stabil").test(titel) && !rx("bein|ober|ganz|hüft|griff|schulter").test(titel))) return "Ruhig und kontrolliert: Haltung vor Tempo.";
  return "Sauber und kontrolliert: Technik vor Gewicht.";
}
