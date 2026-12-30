// Dieselbe Einheit, anders geschrieben: was beide Lesungen zuerst mit dem Text machen (R-135, 30.12.2026).
//
// ── DER ANLASS ───────────────────────────────────────────────────────────────
// «15 Min einlaufen; 5×3 Min hart; 2 Min Trab; 10 Min auslaufen» gab etwas anderes als dieselbe Zeile mit Kommas: hinter
// dem Strichpunkt begann ein neuer Satz. Auf der Uhr lag zwischen den Belastungen eine erfundene Pause, die zwei Minuten
// kamen einmal am Schluss, und der Kontrolle fiel es nicht auf. Ebenso mit «→», einer neuen Zeile, «plus» und «gefolgt von».
//
// Gefunden hat es ein Tausch: in jedem bekannten Text ein Wort oder Zeichen durch ein gleichbedeutendes ersetzen, und der
// Ablauf muss derselbe bleiben. Was hier steht, gilt deshalb für den Erbauer (bauplan.ts) und die Kontrolle (gegenprobe.ts).
// Es schreibt nur um. Was der Text meint, entscheidet jede der beiden für sich.
//
// Rein, ohne Datenbank.

const EINHEIT = String.raw`(?:min(?:uten?)?|sek(?:unden?)?|s|km|m|meter|h|std|stunden?|')(?![a-zäöü])`;
/** Eine Menge, aber kein Tempo: «3 Min», «400 m», nicht «4:30 min/km». */
const MENGE = new RegExp(String.raw`\d\s*${EINHEIT}(?!\s*/\s*(?:km|100))`, "gi");
const BEGINNT_MIT_MENGE = new RegExp(String.raw`^\s*(?:(?:und|dann|danach|je|jeweils|ca\.?|rund|etwa|~|\+)\s*)*\d[\d.,:–-]*\s*${EINHEIT}(?!\s*/\s*(?:km|100))`, "i");
/** «5×3 Min», «3 Runden: …», «4 Serien à …». */
const BLOCK = /\d\s*[x×]\s*:?\s*\(?\s*\d|(?<![a-zäöü])(?:\d|zwei|drei|vier|fünf|sechs|acht|zehn)\s*(?:runden|serien|sätze|blöcke|stufen|durchgänge|wiederholungen|intervalle|abschnitte)(?![a-zäöü])/i;
/** Damit hat der Block seine Pause schon: «mit Trabpause», «13×30/15 s». */
const HAT_PAUSE = /pause|dazwischen|zwischen|erholung|(?<![a-zäöü])ohne(?![a-zäöü])|\d\s*(?:s|sek|min)?\s*\/\s*\d/i;
/** «Lauf in drei Teilen: …», «3 Blöcke: …»: bis zum Satzende wird aufgezählt. */
const TEILE = /(?<![a-zäöü\d])(?:\d|zwei|drei|vier|fünf|sechs)\s*(?:teile|blöcke|phasen|abschnitte|etappen|stufen)n?(?![a-zäöü])[^:;]*:/i;
/** «20 Min einlaufen: 15 Min locker», «je Wiederholung 1 Min bei 290 W»: ab hier wird aufgezählt, was darin liegt. */
const DARIN_LIEGT = /\d\s*(?:min|km|m)(?![a-zäöü])[^.;:,]*:\s|(?<![a-zäöü])(?:je|jede[rsn]?|pro)\s+(?:wiederholung|block|intervall|runde|serie|durchgang)(?![a-zäöü])/i;
/** «5×3 Min hart; dazwischen 2 Min Trab»: das Wort greift zurück, davor beginnt nichts Neues. */
const GREIFT_ZURUECK = /^\s*(?:und\s+)?(?:dazwischen|zwischen den)(?![a-zäöü])/i;
/** «4; 3; 2; 1 Min hart», «in 4:40; 4:35; 4:30»: blosse Zahlen hintereinander. */
const ZAHLENREIHE = new RegExp(String.raw`(?<![\d:.,×x])\d+(?::\d\d)?(?:\s*(?:${EINHEIT}|w(?![a-zäöü])))?(?:\s*[;→]\s*\d+(?::\d\d)?(?:\s*(?:${EINHEIT}|w(?![a-zäöü])))?(?!\s*[x×\d:])){2,}`, "gi");
/** Womit jemand Teile aufzählt, wenn er kein Komma setzt. */
const LISTENZEICHEN = /\s*(?:;|→|\||•|·|\/\/|\n)\s*(?:[-–•*]\s+)?/g;

const offeneKlammer = (t: string) => t.lastIndexOf("(") > t.lastIndexOf(")");

/**
 * Ein Strichpunkt trennt stärker als ein Komma, wenn der Block davor schon vollständig ist: «4×8 Min hart, 3 Min Trab; 10 Min
 * auslaufen». Fehlt dem Block noch seine Pause, zählt er nur auf: «5×3 Min hart; 2 Min Trab». Ebenso in einer Klammer, vor
 * «dazwischen» und in einer Liste mit Überschrift.
 */
function strichpunktAlsKomma(text: string): string {
  return text
    .split(/(?<=[.!?])(?=\s+[A-ZÄÖÜ\d])/)
    .map((satz) => {
      const zeichen = [...satz.matchAll(LISTENZEICHEN)];
      let [aus, ab, offen, liste] = ["", 0, false, false];
      for (const [i, z] of zeichen.entries()) {
        const teil = satz.slice(ab, z.index);
        const [block, darin] = [BLOCK.exec(teil), DARIN_LIEGT.exec(teil)];
        liste ||= TEILE.test(teil);
        // «4×5 Min hart: 1 Min bei 290 W; dann 4 Min bei 260 W»: aufgezählt wird, was hinter dem Doppelpunkt steht.
        const mengen = (darin ? teil.slice(darin.index + darin[0].length) : block ? teil.slice(block.index) : teil).split(/:\s/).at(-1)!.match(MENGE)?.length ?? 0;
        offen = (darin ? true : block ? !HAT_PAUSE.test(teil.slice(block.index)) : offen) && mengen === 1;
        ab = z.index + z[0].length;
        const naechster = satz.slice(ab, zeichen[i + 1]?.index);
        offen &&= BEGINNT_MIT_MENGE.test(naechster);
        // «|» und «//» kennt sonst niemand: ein Trenner zwischen fertigen Teilen, wie der Strichpunkt.
        aus += teil + (offen || liste || GREIFT_ZURUECK.test(naechster) || offeneKlammer(satz.slice(0, z.index)) ? ", " : z[0].replace(/\||\/\//, ";"));
      }
      return aus + satz.slice(ab);
    })
    .join("");
}

/** Am Anfang eines Teils. «Vorher und nachher», «dem Puls hinterher» und «zehn Minuten später» sind etwas anderes. */
const TEILANFANG = String.raw`(?<=(?:^|[.,;:(\n]|\s[–-])\s*(?:und\s+)?)`;
const FOLGEWORT = new RegExp(
  String.raw`(?<![a-zäöüß])(?:als\s+n(?:ä|ae)chstes|im\s+anschluss(?!\s+an)|daraufhin|hernach|sodann|anschl\.|gefolgt\s+von)(?![a-zäöüß])` +
    String.raw`|${TEILANFANG}(?:hinterher|nachher|(?:darauf|später|spaeter)(?=\s+\d))(?![a-zäöüß])`,
  "gi",
);

/**
 * «30 Min locker, unterbrochen von 4×2 Min zügig»: die Blöcke liegen in den dreissig Minuten. Vor einer einzelnen Zeit sagt
 * dasselbe Wort etwas anderes: «5×3 Min hart, unterbrochen von 2 Min Trab» ist die Pause.
 */
const DARIN = new RegExp(
  String.raw`,?\s+(?:(?:unterbrochen|aufgelockert)\s+(?:von|durch|mit)|gespickt\s+mit|(?:mit\s+)?(?:eingestreut|eingebaut|eingeschoben)(?:e|en)?|w(?:ä|ae)hrenddessen|in\s+dieser\s+zeit|unterwegs|zwischendurch)` +
    String.raw`(?=\s+(?:(?:je|ca\.?|rund|etwa)\s+)?(?:\d+(?:\s*(?:–|-|bis)\s*\d+)?|zwei|drei|vier|fünf|sechs|acht|zehn)\s*(?:[x×]\s*\d|(?:[a-zäöü-]+\s+)?[a-zäöü-]*(?:abschnitt|block|blöck|intervall|wiederholung|steigerung|antritt|sprint|einlage|serie)))`,
  "gi",
);

/** «30 Min zügig plus Ein- und Auslaufen»: das kommt vorne und hinten dazu. Ohne Komma gehörte es zu den dreissig Minuten. */
const BEIDE_ENDEN_DAZU = /(?<=[^\s,;:.(–-])\s+(?:plus|und|dazu|zuz(?:ü|ue)glich|zzgl\.?)\s+(?=(?:je\s+\d+\s*min(?:uten|\.)?\s+)?ein-\s*(?:und|\/|\+)\s*aus)/gi;

/** «Ein- und Auslaufen und 30 Min zügig», «Einlaufen und 30 Min zügig»: hinter dem Rahmen beginnt der nächste Teil. */
const HINTER_DEM_RAHMEN = new RegExp(
  String.raw`(ein-\s*(?:und|/|\+)\s*aus[a-zäöü]+(?:\s+(?:je|jeweils)\s+\d+\s*min(?:uten|\.)?)?|(?<![a-zäöü-]|\d\s*min(?:uten|\.)?\s+(?:locker(?:es)?\s+)?)(?:einlaufen|einrollen|einfahren|aufwärmen))` +
    String.raw`\s+(?:(?:und|plus|\+)\s+(?=(?:je\s+)?\d)|mit\s+(?=\d+\s*min(?:uten|\.)?\s+(?!locker|ruhig|leicht|je(?![a-z])|jeweils)[a-zäöü]))`,
  "gi",
);

/** «15 Min einlaufen + Intervalle (3×5 Min …)», «… + Pyramide: 2 Min, …»: das Hauptwort hinter dem Plus beginnt den nächsten Teil. */
const PLUS_VOR_TEIL = /(?<=[a-zäöü\d])\s+\+\s+(?=[A-ZÄÖÜ][A-Za-zäöüÄÖÜ-]{3,}\s*[:(]\s*(?:je\s+)?\d)/g;

const WORTENDE = "(?![A-Za-zäöüÄÖÜß-])";
/** Was jemand tut: das beginnt hinter einer Zeit kaum je einen neuen Satz. */
const TUN = String.raw`(?:Laufen|Fahren|Rollen|Rudern|Schwimmen|Traben|Gehen|Walking|Jogging|Trab|Grundlage|Dauerlauf|Lauf-ABC|Sweet[ -]?[Ss]pot|Over-Under|VO2max|(?:Schlagzahl|RPE|Zone|Z|GA)\s?\d+|(?:Steigerungs|Berg|Hügel)?(?:[Ss]teigerungen|[Ll]äufe|[Ss]prints?)|Antritte|Strides)${WORTENDE}`;
const PAUSE = String.raw`(?:(?:Trab|Geh|Roll|Serien|Satz|Steh)?[Pp]ause|Erholung)${WORTENDE}`;
const RAHMEN = String.raw`(?:(?:Ein|Aus|Warm)(?:laufen|fahren|rollen|rudern|schwimmen|traben|klingen)|Aufwärmen|Warm-?[Uu]p|Cool-?[Dd]own|Technik|Rumpf|Stretching|Dehnen|Mobility|Core)${WORTENDE}`;
/** Dahinter steht die Zeit des nächsten Teils: «Pause 2 Min. Auslaufen: 10 Min», «Auslaufen (10 Min)». */
const MIT_EIGENER_ZEIT = String.raw`(?!\s*(?::|~|\(?\s*(?:(?:ca|je|rund|etwa)\.?\s*)?\d))`;
/**
 * «Auslaufen 10 Min. RPE 7–8 zur Kontrolle.», «Pause 2 Min. Laufen nach Gefühl»: was in der Zeit geschieht, steht schon davor.
 * Dann beendet der Punkt den Satz.
 */
const TUT_SCHON_ETWAS = String.raw`(?<!(?:(?:ein|aus|warm)(?:laufen|fahren|rollen|rudern|schwimmen|traben|klingen)|aufwärmen|warm-?up|cool-?down|pause|erholung)\s*:?\s+(?:(?:ca|rund|etwa|je|noch)\.?\s+)*\d[\d–-]*\s*(?:min|sek|std))`;
/** «…, danach 10 Min. Auslaufen»: hier beginnt ein Teil. «Pause 2 Min. Auslaufen nach Gefühl»: hier endet einer. */
const TEIL_BEGINNT = String.raw`(?:^|[.,;!?(]\s*|\s[–-]\s)(?:(?:und|dann|danach|anschliessend|abschliessend|noch|nochmals|zum\s+schluss|am\s+ende)\s+)*`;
/**
 * «10 Min. Grundlage», «8 Sek. Sprints»: vor der Tätigkeit kürzt der Punkt ab. Vorne im Satz steht die Zeit nie allein:
 * «Nach 15 Min. Einlaufen 10 Min. zügig», «15 Min. Lauf-ABC: Skipping».
 */
const ABGEKUERZT_VOR_NOMEN = new RegExp(
  [
    // «10 Min. Grundlage (5:20–5:30/km)»: in der Klammer steht hier das Tempo, keine eigene Zeit.
    String.raw`(?<=(?:\d|[–-])\s*(?:min|sek|std))${TUT_SCHON_ETWAS}\.(?=\s+${TUN}(?!\s*(?::|~|\d|(?:ca|je)(?![a-z]))))`,
    String.raw`(?<=(?:${TEIL_BEGINNT}|(?<![a-zäöü])(?:dazwischen|mit|je|jeweils)\s+)\d[\d–-]*\s*(?:min|sek))\.(?=\s+${PAUSE}${MIT_EIGENER_ZEIT})`,
    String.raw`(?<=${TEIL_BEGINNT}\d[\d–-]*\s*(?:min|sek|std))\.(?=\s+${RAHMEN}${MIT_EIGENER_ZEIT})`,
    String.raw`(?<=(?:^|[.!?]\s+)(?:nach\s+(?:(?:etwa|ca|rund)\s+)?)?\d[\d–-]*\s*(?:min|std))\.(?=\s+(?:${TUN}|${RAHMEN}))`,
  ].join("|"),
  "gi",
);

/**
 * Eine Antwort, die sich endlos wiederholt, ist keine Einheit: das liest keiner der beiden. Die laengste echte
 * Ausdauer-Einheit hatte bis zum 30.12.2026 gut 1'200 Zeichen und 43 Zahlen, ein Rennen 2'249 und 59.
 */
export const zuLang = (text: string): boolean => text.length > 2500 || (text.match(/\d+/g)?.length ?? 0) > 100;

/** Der Text, wie ihn beide lesen: seltene Wörter und Zeichen als die gewöhnlichen, die dasselbe heissen. */
export const aufbereitet = (text: string): string =>
  strichpunktAlsKomma(
    text
      // «5*3 Min» ist «5×3 Min».
      .replace(/(?<=\d)\s?\*\s?(?=\d)/g, "×")
      // «bei ca. 200 W und 5 Min …»: der Punkt beendet keinen Satz.
      .replace(/(?<![a-zäöü])(ca|bzw|max|inkl|evtl)\.(?=\s*[\da-zäöü~(])/gi, "$1")
      // «10 Min. einlaufen», «5 Wdh. à 3 Min»: der Punkt kürzt ab. Vor einem grossen Wort kann er den Satz beenden.
      .replace(/((?:\d|[–-])\s*(?:[Mm]in|[Ss]ek|[Ss]td|[Ww]dh))\.(?=\s*[,;:)]|\s+(?:[a-zà-ü(]|[–-]\s))/g, "$1")
      .replace(ABGEKUERZT_VOR_NOMEN, "")
      // «5 Wiederholungen à 3 Min» ist «5×3 Min».
      .replace(/(\d+)\s*(?:Wiederholungen|Wdh)\s+(?:à|zu\s+je|von\s+je)\s+(?=\d)/gi, "$1×")
      .replace(ZAHLENREIHE, (reihe) => reihe.replace(/\s*[;→]\s*/g, ", "))
      // «4×8 Min hart, jeweils gefolgt von 3 Min locker»: hinter jeder, nicht einmal am Schluss.
      .replace(/(?<![a-zäöü])(jeweils|immer)\s+gefolgt\s+von(?![a-zäöü])/gi, "$1")
      // «10 Min auskühlen», «einpedalen»: gemeint ist das Ein- und Auslaufen, und die Uhr hat dafür eigene Schritte.
      .replace(/(?<![a-zäöü])(?:ausk(?:ü|ue)hlen|auscoolen|rausrollen|auspedal(?:en|ieren))(?![a-zäöü])/gi, (w) => (w[0] === w[0].toUpperCase() ? "Ausklingen" : "ausklingen"))
      .replace(/(?<![a-zäöü])einpedal(?:en|ieren)(?![a-zäöü])/gi, (w) => (w[0] === w[0].toUpperCase() ? "Einrollen" : "einrollen"))
      .replace(PLUS_VOR_TEIL, ", ")
      .replace(BEIDE_ENDEN_DAZU, ", dazu ")
      .replace(HINTER_DEM_RAHMEN, "$1, ")
      .replace(DARIN, ", darin")
      .replace(FOLGEWORT, (w) => (w[0] === w[0].toUpperCase() ? "Danach" : "danach"))
      .replace(/(?<![a-zäöü])plus(?=\s+(?:(?:je|jeweils|ca\.)\s+)*\d)/gi, "+"),
  );
