// Wo im Ablauf ein Teil liegt (R-135, 29.12.2026).
//
// «60 Min locker. Am Ende 10 Min zügig.» Jede Zahl stand auf der Uhr, die Summe stimmte, nur lagen die zehn Minuten in
// der Mitte. Keine Pruefung sah es: sie verglichen, WAS dasteht, nicht WO. Gefunden mit erfundenen Texten, im Plan
// stand bis dahin nur «am Ende 4×20 s Steigerungen», und die stehen richtig.
//
// Rein, ohne Datenbank. Der Text kommt eingeebnet herein (`gleichLang`): klein, ohne Umlaute.

export type Platz = {
  art: "ende" | "gegenEnde" | "spaet" | "beginn" | "frueh" | "einlaufen" | "mitte" | "nach";
  /** «Nach 20–25 Min»: so viele Minuten nach dem Beginn. */
  ab?: [number, number];
  /** «Im letzten Drittel»: ab diesem Anteil der Einheit. «Im ersten Drittel»: bis dahin. */
  anteil?: number;
  /** So steht es da, fuer den Satz an das Modell. */
  wort: string;
};

/** «am Ende der Ausfahrt», aber nicht «am Ende der Woche» und nicht «am Ende jeder Wiederholung». */
const VON_ETWAS = String.raw`(?!\s+(?:de[rs]|diese[rs]|jede[rs]|eine[rs]|von)\s+(?!einheit|ausfahrt|fahrt|runde|(?:dauer)?laufs?(?![a-z])|training))`;
const ORTE: [Platz["art"], RegExp][] = [
  ["ende", new RegExp(String.raw`(?<![a-z])(?:(?:zum|am)\s+(?:schluss|abschluss|ende|finale)(?![a-z])${VON_ETWAS}|finish\s+mit(?![a-z])|(?:finish|schluss|finale)\s*:)`)],
  ["spaet", /(?<![a-z])(?:(?:in|ab|nach)\s+der\s+(?:zweiten\s+|2\.\s+)?halfte|im\s+letzten\s+(?:drittel|viertel))(?![a-z])/],
  ["gegenEnde", /(?<![a-z])gegen\s+(?:ende|schluss)(?![a-z])/],
  ["einlaufen", /(?<![a-z])nach\s+dem\s+(?:ein|an|auf|warm)[a-z-]+(?![a-z])/],
  ["beginn", /(?<![a-z])(?:(?:zu|am)\s+(?:beginn|anfang)|anfangs)(?![a-z])/],
  ["frueh", /(?<![a-z])(?:in\s+der\s+(?:ersten|1\.)\s+halfte|im\s+ersten\s+(?:drittel|viertel))(?![a-z])/],
  ["mitte", /(?<![a-z])(?:in\s+der\s+mitte|mittendrin|zur\s+halbzeit)(?![a-z])/],
];
/** «Nach 20 Min 3×5 Min», «Ab Minute 30: 10 Min», «Nach 10 Min Einlaufen dann 4×3 Min»: direkt vor der Menge. */
const NACH = /(?<![a-z])(?:nach|ab)\s+(?:(?:den|der|minute|ersten|etwa|ca\.?|rund|gut|~)\s+)*(\d{1,3})(?:\s*(?:-|bis)\s*(\d{1,3}))?\s*(?:min(?:uten)?\.?(?![a-z]))?[,:]?\s*((?:[a-z-]+[,:]?\s+){0,4})$/;
/** «nach 3 Min Pause 2×4 Min»: der Platz zaehlt ab dem Block davor, nicht ab dem Beginn. */
const NACH_PAUSE = /pause|erholung|trab|serie|block|intervall|wiederholung/;
/** «Zuletzt 10 Min», «die letzten 10 Min», «zuerst 4×4 Min»: das Wort steht direkt vor der Zahl. */
const DIREKT: [Platz["art"], RegExp][] = [
  ["ende", /(?<![a-z])(?:zuletzt|(?:die\s+)?letzten?)\s+(?:(?:noch|nochmals|dann|ca\.?|rund|etwa|~)\s*)*$/],
  ["beginn", /(?<![a-z])(?:zuerst|zunachst|als\s+erstes)\s+(?:(?:noch|dann|ca\.?|rund|etwa|~)\s*)*$/],
];

/**
 * Der Platz einer Menge.
 *
 *   satz    vom Beginn ihres Satzes bis zu ihr
 *   vorne   davon nur, was hinter der vorigen Zahl steht
 *   hinten  bis zum Ende ihres Satzteils
 */
export function platzVon(satz: string, vorne: string, hinten: string): Platz | null {
  const nach = NACH.exec(satz);
  if (nach && Number(nach[1]) >= 5 && !NACH_PAUSE.test(nach[3])) {
    const [a, b] = [Number(nach[1]), Number(nach[2] ?? nach[1])];
    return { art: "nach", ab: [Math.min(a, b), Math.max(a, b)], wort: `nach ${a === b ? a : `${a}–${b}`} Min` };
  }
  const direkt = DIREKT.find(([, re]) => re.test(vorne));
  if (direkt) return { art: direkt[0], wort: WORT[direkt[0]] };
  // «Antritte am Ende: 4×5 Min …»: das Etikett meint etwas anderes. «Schluss: 10 Min zügig» meint die Zahl dahinter.
  const eigen = vorne.replace(/[^.:]*[a-z]{4,}[^.:]*(?:am|zum)\s+(?:ende|schluss|abschluss)\s*:/g, " ");
  for (const [art, re] of ORTE) {
    const m = re.exec(eigen) ?? re.exec(hinten);
    if (!m) continue;
    const teil = /drittel/.test(m[0]) ? 1 / 3 : /viertel/.test(m[0]) ? 1 / 4 : 1 / 2;
    return art === "spaet" ? { art, anteil: 1 - teil, wort: m[0].trim() } : art === "frueh" ? { art, anteil: teil, wort: m[0].trim() } : { art, wort: WORT[art] };
  }
  return null;
}
const WORT: Record<Platz["art"], string> = { ende: "am Ende", gegenEnde: "gegen Ende", spaet: "in der zweiten Hälfte", beginn: "am Anfang", frueh: "in der ersten Hälfte", einlaufen: "nach dem Einlaufen", mitte: "in der Mitte", nach: "nach" };

/** Der Ablauf um den Teil herum, in Minuten. */
export type Lage = {
  davor: number;
  /** Davon Einlaufen. */
  einlaufen: number;
  /** Davon Lockeres, das der Text vor diesem Teil nicht nennt. */
  davorUngenannt: number;
  /** Seit dem letzten Teil, den der Text nennt: «Nach 5 Min locker 4×30 s» kann ab dort zählen. */
  seitGenanntem: number;
  danach: number;
  /** Davon, was der Text nach diesem Teil nicht nennt. */
  danachUngenannt: number;
};

/** Liegt der Teil dort? Grosszuegig: eine Haelfte ist keine Stoppuhr. */
export function liegtDort(p: Platz, l: Lage, teilMin: number): boolean {
  const ganz = l.davor + teilMin + l.danach;
  if (p.art === "ende") return l.danachUngenannt <= 5;
  if (p.art === "spaet" || p.art === "gegenEnde") return l.davor >= ganz * (p.anteil ?? 0.5) * 0.96 - 1;
  if (p.art === "beginn") return l.davorUngenannt <= Math.max(20, ganz * 0.25);
  if (p.art === "einlaufen") return l.davorUngenannt <= Math.max(20, l.einlaufen + 6);
  if (p.art === "frueh") return l.davor + teilMin / 2 <= ganz * p.anteil! * 1.04 + 1;
  // Fuellt der Block die Einheit fast aus, bleibt davor und danach wenig: 15, 60, 15 Min ist trotzdem die Mitte.
  if (p.art === "mitte") return l.davor >= Math.min(ganz * 0.2, (l.davor + l.danach) * 0.4) && l.danach >= Math.min(ganz * 0.15, (l.davor + l.danach) * 0.3);
  // «Nach 5 Min locker 4×30 s» kann auch ab dem Teil davor zaehlen.
  return [l.davor, l.davor - l.einlaufen, l.seitGenanntem].some((x) => x >= p.ab![0] - 2.5 && x <= p.ab![1] + 2.5);
}
