// Textauszeichnung — EINE Schreibweise, drei Ziele.
//
// DAS PROBLEM, DAS DIESES MODUL LOEST: der Coach schrieb Markdown (oder es
// wurde ihm im Prompt verboten), und jeder Kanal ging anders damit um.
// Telegram sendete ohne parse_mode, also stand "**8.4 h**" woertlich in der
// Nachricht; der Web-Chat rendert einen Absatz mit whitespace-pre-wrap, also
// ebenfalls woertlich; WhatsApp kennt eine eigene Syntax mit EINEM Zeichen.
// Sechs Prompt-Stellen sagten deshalb "kein Markdown" — die Formatierung war
// nicht kaputt, sie war abgeschaltet.
//
// AB JETZT SCHREIBT DER COACH IMMER DASSELBE, egal welcher Kanal:
//
//   **fett**   __kursiv__   ~~unterstrichen~~
//
// und dieses Modul uebersetzt es an der jeweiligen Ausgabe. Damit gibt es
// genau eine Anleitung im Prompt (FORMAT_ANLEITUNG) statt einer pro Kanal,
// und der im Verlauf GESPEICHERTE Text ist kanal-unabhaengig — dieselbe
// Nachricht sieht in Telegram und im Web gleich aus, ohne Rueckuebersetzung.
//
// WARUM DOPPELTE ZEICHEN. Einfache waeren kuerzer, aber in diesem
// Anwendungsgebiet stehen sie mitten im Text: "6x400m", "3 * 4 Runden",
// "Zone_2". Ein einzelnes * oder _ als Auszeichnung zu lesen wuerde genau die
// Zahlen zerreissen, um die es hier geht. Doppelte Zeichen kommen zufaellig
// nicht vor.

/** Welche Auszeichnungen an einer Textstelle gelten. */
export type Stil = { fett: boolean; kursiv: boolean; unterstrichen: boolean };

/** Ein Stueck Text mit einheitlicher Auszeichnung. */
export type Abschnitt = Stil & { text: string };

type StilName = keyof Stil;

const MARKER_ZEICHEN: Record<string, StilName> = {
  "*": "fett",
  _: "kursiv",
  "~": "unterstrichen",
};

/** Wie viele gleiche Zeichen stehen ab hier hintereinander? */
function laufLaenge(text: string, i: number): number {
  const c = text[i];
  let n = 0;
  while (text[i + n] === c) n++;
  return n;
}

/**
 * Eine Auszeichnung endet spaetestens am ZEILENENDE.
 *
 * Das ist die staerkste einzelne Sicherung in diesem Modul, und sie kam aus
 * einer Sichtpruefung: mit einer Absatzgrenze (Leerzeile) reichte ein
 * vergessener Schliesser, um mehrere Zeilen zu verschlucken, sobald irgendwo
 * spaeter im selben Absatz ein gueltiger Schliesser stand. Aus
 *
 *     - **Longrun: 90 Min
 *     - **Recovery: 30 Min
 *     Verirrt: ** ** danach **wirklich fett**
 *
 * wurde EIN fetter Block ueber alle drei Zeilen. Zeilenweise kann ein
 * verirrter Marker hoechstens seine eigene Zeile beschaedigen — und weil die
 * Anleitung ohnehin "ein Wort oder eine Zahl" verlangt, geht dabei nichts
 * Gewolltes verloren.
 */
function zeilenGrenze(text: string, ab: number): number {
  const i = text.indexOf("\n", ab);
  return i;
}

/**
 * Darf hier eine Auszeichnung BEGINNEN?
 *
 * Nur, wenn direkt danach etwas Sichtbares steht. "a ** fett ** b" ist keine
 * Auszeichnung, sondern Text mit Sternchen — dieselbe Regel wie in jedem
 * gaengigen Markdown, und genau die Regel, die das Modell im Kopf hat.
 */
function istOeffner(text: string, nach: number): boolean {
  const c = text[nach];
  return c !== undefined && !/\s/.test(c);
}

/**
 * Darf hier eine Auszeichnung ENDEN?
 *
 * Nur, wenn direkt davor etwas Sichtbares steht. DAS IST DIE WICHTIGE HAELFTE:
 * ohne sie paart sich ein vergessener Schliesser mit dem OEFFNER DER NAECHSTEN
 * ZEILE. Aus
 *
 *     - **Longrun: 90 Min
 *     - **Recovery: 30 Min
 *
 * wurde "- <b>Longrun: 90 Min\n- </b>Recovery: 30 Min": eine ganze Zeile
 * faelschlich fett, beide Sternchenpaare spurlos verschwunden, und die
 * eigentlich gemeinte Auszeichnung weg. Der Athlet sieht dabei keinen
 * Tippfehler, sondern eine stumme Falschauszeichnung — genau das, was die
 * Partner-Pruefung verhindern soll. Mit dieser Regel bleiben beide Zeilen
 * woertlich stehen, weil vor dem zweiten Marker ein Leerzeichen steht.
 */
function istSchliesser(text: string, i: number): boolean {
  const c = text[i - 1];
  return c !== undefined && !/\s/.test(c);
}

/**
 * Gibt es zu einem oeffnenden Marker ueberhaupt einen Partner?
 *
 * Ohne diese Pruefung frisst ein einzelnes, versehentlich getipptes "**" den
 * gesamten Resttext — er waere ab dort fett und die beiden Sternchen
 * verschwaenden spurlos. Ein Marker ohne Partner bleibt deshalb woertlich
 * stehen; das ist sichtbar und damit ehrlich.
 *
 * Geprueft werden ALLE Kandidaten, nicht nur der erste: sonst reicht ein
 * verirrtes Paar davor, um eine korrekt geschriebene Auszeichnung dahinter zu
 * zerreissen ("**   ** danach **wirklich fett**").
 *
 * Die ZEILENGRENZE ist die zweite Sicherung — siehe dort.
 */
function findeSchliesser(text: string, ab: number, zeichen: string): number {
  const doppelt = zeichen + zeichen;
  const grenze = zeilenGrenze(text, ab);
  for (let p = text.indexOf(doppelt, ab); p >= 0; p = text.indexOf(doppelt, p + 1)) {
    if (grenze >= 0 && p > grenze) return -1;
    if (!istSchliesser(text, p)) continue;
    // "****" oder "**   **" — nichts Sichtbares dazwischen. Das ist keine
    // Auszeichnung, sondern Text.
    if (!text.slice(ab, p).trim()) continue;
    return p;
  }
  return -1;
}

function verschmelze(teile: Abschnitt[]): Abschnitt[] {
  const out: Abschnitt[] = [];
  for (const t of teile) {
    const letzter = out[out.length - 1];
    if (
      letzter &&
      letzter.fett === t.fett &&
      letzter.kursiv === t.kursiv &&
      letzter.unterstrichen === t.unterstrichen
    ) {
      letzter.text += t.text;
    } else {
      out.push({ ...t });
    }
  }
  return out;
}

/**
 * Zerlegt den Text in Abschnitte mit einheitlicher Auszeichnung.
 *
 * Das ist der GEMEINSAME Kern aller drei Ausgaben — Telegram, WhatsApp und
 * die Web-Oberflaeche gehen durch dieselbe Zerlegung und koennen deshalb
 * nicht auseinanderlaufen.
 *
 * Bewusst KEINE drei nacheinander laufenden Ersetzungen (erst alle **, dann
 * alle __, dann alle ~~): das sieht einfacher aus, kommt aber bei
 * Verschachtelung und bei halb offenen Markern durcheinander. Der Durchlauf
 * hier fuehrt stattdessen mit, was gerade offen ist.
 *
 * Die offenen Stile sind eine MENGE, kein Stapel: "**a __b** c__" schliesst
 * fett, waehrend kursiv noch offen ist. Ein strenger Stapel wuerde das als
 * Fehler behandeln, obwohl klar ist, was gemeint war.
 */
export function leseFormat(inhalt: string): Abschnitt[] {
  if (!inhalt) return [];
  const teile: Abschnitt[] = [];
  const offen: StilName[] = [];
  let puffer = "";

  const stilJetzt = (): Stil => ({
    fett: offen.includes("fett"),
    kursiv: offen.includes("kursiv"),
    unterstrichen: offen.includes("unterstrichen"),
  });
  const abschliessen = () => {
    if (!puffer) return;
    teile.push({ ...stilJetzt(), text: puffer });
    puffer = "";
  };

  for (let i = 0; i < inhalt.length; ) {
    const stil = MARKER_ZEICHEN[inhalt[i]];
    if (stil) {
      // GANZE LAUFLAENGE, nicht stur zwei Zeichen. "***wichtig***" ist die
      // uebliche Markdown-Schreibweise fuer fett+kursiv, und Modelle liefern
      // sie auch dann, wenn der Prompt nur ** verlangt. Wer nur zwei Zeichen
      // wegnimmt, laesst das dritte IM ausgezeichneten Text stehen — heraus
      // kam "<b>*wichtig</b>*". Jetzt wird der ganze Lauf verbraucht.
      const lauf = laufLaenge(inhalt, i);
      if (lauf >= 2) {
        const index = offen.lastIndexOf(stil);
        if (index >= 0 && istSchliesser(inhalt, i)) {
          abschliessen();
          offen.splice(index, 1);
          i += lauf;
          continue;
        }
        if (index < 0 && istOeffner(inhalt, i + lauf) && findeSchliesser(inhalt, i + lauf, inhalt[i]) >= 0) {
          abschliessen();
          offen.push(stil);
          i += lauf;
          continue;
        }
      }
      // Kein Partner, falsch umschlossen oder einzelnes Zeichen: das ist Text.
    }
    puffer += inhalt[i];
    i += 1;
  }
  abschliessen();
  return verschmelze(teile);
}

/** Nur der reine Text, ohne jede Auszeichnung. */
export function entferneFormat(inhalt: string): string {
  return leseFormat(inhalt)
    .map((a) => a.text)
    .join("");
}

const HTML_ERSATZ: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;" };

/**
 * Fuer Telegram: HTML statt MarkdownV2.
 *
 * WARUM HTML. MarkdownV2 verlangt, dass JEDES der Zeichen _*[]()~`>#+-=|{}.!
 * ausserhalb einer Auszeichnung mit Backslash geschuetzt wird — auch der
 * Punkt am Satzende und der Bindestrich einer Aufzaehlung. Ein einziges
 * vergessenes Zeichen ist kein Schoenheitsfehler, sondern ein HTTP 400: die
 * Nachricht kommt dann GAR NICHT an. Genau diese Fehlerklasse (stiller
 * Totalausfall einer Nachricht) hat dieses Projekt schon mehrfach
 * beschaeftigt.
 *
 * Im HTML-Modus sind es drei Zeichen (& < >), und die werden hier
 * ausnahmslos ersetzt — der Textinhalt kann per Konstruktion kein Markup
 * werden. "HRV < Baseline" bleibt damit lesbar, statt die Nachricht zu
 * zerstoeren.
 */
export function zuTelegramHtml(inhalt: string): string {
  return leseFormat(inhalt)
    .map((a) => {
      let t = a.text.replace(/[&<>]/g, (c) => HTML_ERSATZ[c]);
      if (a.unterstrichen) t = `<u>${t}</u>`;
      if (a.kursiv) t = `<i>${t}</i>`;
      if (a.fett) t = `<b>${t}</b>`;
      return t;
    })
    .join("");
}

/**
 * Fuer WhatsApp: dieselben drei Auszeichnungen mit je EINEM Zeichen.
 *
 * EHRLICHE EINSCHRAENKUNG: WhatsApp kennt keine Unterstreichung. `~text~` ist
 * dort DURCHGESTRICHEN. Die Zuordnung ist so gewuenscht ("einfach immer nur
 * je 1 Symbol") und bleibt hier woertlich umgesetzt — wer sie aendern will,
 * aendert genau diese eine Zeile.
 *
 * Die Marker duerfen nicht an einem Leerzeichen kleben: WhatsApp formatiert
 * "* text *" nicht. Vor- und nachlaufende Leerzeichen wandern deshalb nach
 * aussen.
 */
export function zuWhatsApp(inhalt: string): string {
  return leseFormat(inhalt)
    .map((a) => {
      if (!a.fett && !a.kursiv && !a.unterstrichen) return a.text;
      const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(a.text);
      const vor = m?.[1] ?? "";
      const kern = m?.[2] ?? "";
      const nach = m?.[3] ?? "";
      if (!kern) return a.text;
      let t = kern;
      if (a.fett) t = `*${t}*`;
      if (a.kursiv) t = `_${t}_`;
      if (a.unterstrichen) t = `~${t}~`;
      return vor + t + nach;
    })
    .join("");
}

/**
 * Teilt einen langen Text in sendbare Stuecke.
 *
 * WICHTIG FUER TELEGRAM: geschnitten wird der ROHE Text, und erst danach wird
 * jedes Stueck fuer sich nach HTML uebersetzt. Wuerde man umgekehrt vorgehen
 * und das fertige HTML schneiden, koennte der Schnitt mitten in einem <b>
 * landen — Telegram antwortet auf unbalanciertes Markup mit einem 400, und
 * die Nachricht kaeme gar nicht an.
 *
 * Geschnitten wird bevorzugt an einem Zeilenumbruch, damit kein Satz mitten
 * im Wort endet.
 */
export function teileText(inhalt: string, maxRoh: number): string[] {
  // Ganzzahlig und mindestens 1 — sonst laeuft die Schleife bei einem
  // gebrochenen Wert (0 < max < 1) endlos, weil kein Stueck kuerzer wird.
  const max = Math.max(1, Math.floor(maxRoh));
  if (inhalt.length <= max) return [inhalt];
  const stuecke: string[] = [];
  let rest = inhalt;
  while (rest.length > max) {
    const fenster = rest.slice(0, max);
    // JEDER Schnitt an einem Zeilenumbruch ist unbedenklich, seit eine
    // Auszeichnung ohnehin am Zeilenende endet (siehe zeilenGrenze) — er kann
    // also kein Markerpaar zerreissen. Die Leerzeile wird nur deshalb
    // bevorzugt, weil die Teilnachrichten dann an einem Gedankenwechsel
    // trennen statt mitten in einer Aufzaehlung.
    // 1. Leerzeile, 2. Zeilenumbruch, 3. zur Not hart.
    let schnitt = -1;
    const absatz = fenster.lastIndexOf("\n\n");
    if (absatz > max * 0.4) schnitt = absatz + 2;
    if (schnitt < 0) {
      const umbruch = fenster.lastIndexOf("\n");
      if (umbruch > max * 0.5) schnitt = umbruch + 1;
    }
    if (schnitt < 0) schnitt = max;
    // NIE mitten durch ein Zeichen aus zwei Code-Einheiten. Emoji stehen in
    // rund einem Viertel der Coach-Nachrichten; eine halbierte Ersatzhaelfte
    // ist kein Zeichen mehr und kann die Nachricht beim Anbieter kippen.
    if (schnitt > 1 && istHoheHalbe(rest.charCodeAt(schnitt - 1))) schnitt -= 1;
    stuecke.push(rest.slice(0, schnitt));
    rest = rest.slice(schnitt);
  }
  if (rest) stuecke.push(rest);
  return stuecke;
}

function istHoheHalbe(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff;
}

/**
 * Die Anleitung fuer das Modell — bewusst kurz, sie liegt im gecachten Teil
 * des System-Prompts und wird bei jeder Nachricht mitbezahlt.
 */
export const FORMAT_ANLEITUNG = `## Formatierung

Drei Auszeichnungen, in JEDEM Kanal identisch — schreib sie genau so, die Oberflaeche uebersetzt sie selbst:

**fett** · __kursiv__ · ~~unterstrichen~~

Kombinierbar (**__so__**). Immer DOPPELTE Zeichen: einfache gelten nicht als Auszeichnung, damit "6x400m" und "Zone_2" nicht zerrissen werden.

Sparsam — ein Wort oder eine Zahl hervorheben, nie einen ganzen Satz und hoechstens zwei Stellen pro Nachricht. Sonst nichts: keine Ueberschriften, keine Tabellen, keine Links in Klammern. Eine Aufzaehlung beginnt mit "- " am Zeilenanfang.

NUR IN DEM, WAS DU DEM ATHLETEN SCHREIBST. In Werkzeug-Feldern (Trainingsbeschreibungen, Gedaechtnis-Eintraege, Wettkampfnamen, Notizen) schreibst du reinen Text ohne diese Zeichen — der landet in der Datenbank, auf der Uhr und im Kalender, wo ihn niemand uebersetzt und die Sternchen woertlich stehenblieben.`;

/** Einzeiler fuer die Messenger-Suffixe, wo der volle Block zu viel waere. */
export const FORMAT_KURZ =
  "Auszeichnung nur mit **fett**, __kursiv__, ~~unterstrichen~~ und hoechstens zwei Stellen — keine Ueberschriften, keine Tabellen.";

// ── IST DAS UEBERHAUPT EIN TEXT FUER DEN ATHLETEN? ──────────────────────────
//
// Am 19.09.2026 bekam ein Athlet nach seinem 20-Minuten-Feldtest als
// Rueckmeldung woertlich das hier per Telegram:
//
//   </arg_key><arg_value>["activity_details"]</arg_value></tool_call>
//
// Derselbe Text stand danach als coach_note an der Aktivitaet. Es war das
// Erste, was er nach dem Test sah — kein Wunder, dass er fragte, ob die App
// noch laeuft.
//
// Entstanden ist er nicht durch einen Fehler in unserer Werkzeug-Schleife:
// das Modell hat einen Werkzeug-AUFRUF als gewoehnlichen Text ausgegeben,
// statt ihn als tool_use-Block zu liefern. Fuer den Code war das eine ganz
// normale Antwort — ein Textblock mit 297 Tokens, nicht leer, also
// verschickt. Die bestehende Leer-Pruefung konnte das per Konstruktion nicht
// fangen.
//
// BEWUSST NICHT BEREINIGT, SONDERN VERWORFEN. Naheliegend waere, die Tags
// herauszuschneiden und den Rest zu schicken. Was dann bleibt, ist aber der
// Rumpf eines Werkzeug-Aufrufs, keine Nachricht: im Beispiel oben bliebe
// `["activity_details"]` stehen. Ein Fragment ist fuer den Athleten nicht
// besser als das Original, und es wuerde zusaetzlich verschleiern, dass der
// Aufruf nie stattgefunden hat. Die Aufrufer behandeln eine verworfene
// Antwort wie eine leere — und dafuer gibt es an jeder Stelle bereits eine
// erprobte Reaktion (Morgengruss wiederholt, die anderen senden nichts).
//
// Die Muster sind ABSICHTLICH eng: sie treffen nur Schreibweisen, die in
// einer echten Coach-Nachricht nicht vorkommen koennen. "<tool" allein waere
// zu breit — ein Athlet kann ueber "<3" oder eine Zeitangabe "<30 min"
// schreiben, und eine geloeschte Nachricht waere schlimmer als eine mit
// einem Sonderzeichen.
const WERKZEUG_ARTEFAKTE = [
  /<\/?tool_call>/i,
  /<\/?arg_key>/i,
  /<\/?arg_value>/i,
  /<\/?function_calls>/i,
  /<\/?invoke\b/i,
  /<\/?antml:/i,
  /<\/?[\s|\uFF5C]*DSML/i,
  /"tool_uses?"\s*:/i,
  // 15.11.2026, Morgengruss an einen Athleten: der ganze Aufruf samt Ergebnis vor dem
  // Text — "extern#tool# get_weather {…}#result#{…}extern Guten Morgen …".
  /#tool#/i,
  /#result#/i,
];

/**
 * Die Schreibweise des Chat-Modells fuer einen Aufruf: "<｜DSML｜tool_calls>", manchmal ohne die breiten Striche:
 * "<DSML invoke name=…>". Ab dort ist alles Aufruf, oder es baut auf ein Ergebnis, das es nie gab. In der
 * Gespraechsprobe vom 29.12.2026 bestand eine ganze Antwort daraus und kam durch jede Pruefung.
 */
const AB_DSML = /<\/?[\s|\uFF5C]*DSML[\s\S]*$/i;

/**
 * Ein Werkzeugaufruf als TEXT ("extern#tool# get_weather {…}#result#{…}extern Guten
 * Morgen …"): das Modell hat den Aufruf hingeschrieben, statt ihn zu machen, und das
 * «Ergebnis» selbst erfunden. Was daneben steht, kann darauf bauen (das Wetter im
 * Morgengruss vom 15.11.2026). Deshalb faellt die GANZE Antwort weg, und jeder Aufrufer
 * reagiert wie auf eine leere — der Morgengruss mit seinem zweiten Versuch.
 * Bis zum Pruefer vom 16.11.2026 strich eine Regex nur den Block: sie lief bei langen
 * Ausgaben fast kubisch (13.6k Zeichen 9.6 s) und nahm zwischen zwei Aufrufen die Prosa
 * mit. `includes` ist linear.
 */
function enthaeltTextAufruf(text: string): boolean {
  const klein = text.toLowerCase();
  return klein.includes("#tool#") || klein.includes("#result#");
}

/** Wahr, wenn irgendwo im Text Reste einer Werkzeug-Syntax stehen. */
export function istModellArtefakt(text: string): boolean {
  if (!text) return false;
  return WERKZEUG_ARTEFAKTE.some((m) => m.test(text));
}

/**
 * So viel Prosa muss nach dem Bereinigen uebrig bleiben, damit der Rest als
 * Nachricht durchgeht.
 *
 * Die Zahl ist eine Setzung, keine Messung — aber sie trennt die beiden
 * echten Faelle sauber: `["activity_details"]` (21 Zeichen) faellt durch,
 * die Morgennachricht vom 01.09.2026 (1065 Zeichen nach dem Abschneiden)
 * kommt durch. Im Zweifel ist Verwerfen die sichere Richtung, weil jeder
 * Aufrufer dafuer eine erprobte Reaktion hat.
 */
const MIN_PROSA_ZEICHEN = 80;

/**
 * Entfernt Werkzeug-Syntax aus einer Modellantwort.
 *
 * ZWEI FAELLE, UND SIE BRAUCHEN VERSCHIEDENE ANTWORTEN — beide sind in
 * Produktion aufgetreten:
 *
 *  - 19.09.2026: die Antwort WAR der Rest eines Werkzeug-Aufrufs, 65 Zeichen,
 *    keine Prosa. Sie ging als Post-Workout-Rueckmeldung per Telegram raus
 *    und zusaetzlich als coach_note in die Datenbank. Hier ist Verwerfen
 *    richtig: was uebrig bliebe, waere `["activity_details"]`.
 *
 *  - 01.09.2026: eine vollstaendige Morgennachricht (1095 Zeichen, Nacht,
 *    Werte, Frage am Ende) mit `</arg_value></tool_call>` hinten angeklebt.
 *    Die zu verwerfen waere der teurere Fehler gewesen — der Athlet haette
 *    statt einer guten Nachricht gar keine bekommen.
 *
 * Deshalb wird erst bereinigt und dann gemessen, was bleibt. Ein Text ohne
 * Artefakte laeuft unveraendert durch (der Normalfall — die Regex greifen
 * nur auf Schreibweisen, die in einer Coach-Nachricht nicht vorkommen).
 */
export function ohneWerkzeugReste(text: string): { text: string; verworfen: boolean } {
  if (!text || !istModellArtefakt(text)) return { text, verworfen: false };
  // Ein Aufruf als Text mit erfundenem Ergebnis: alles weg (enthaeltTextAufruf).
  if (enthaeltTextAufruf(text)) return { text: "", verworfen: true };
  const ohneBloecke = text.replace(AB_DSML, "");
  let rest = ohneBloecke;
  for (const m of WERKZEUG_ARTEFAKTE) rest = rest.replace(new RegExp(m.source, "gi"), " ");
  // Was zwischen den Tags stand, ist Werkzeug-Nutzlast und keine Prosa:
  // JSON-Fragmente, Feldnamen, Klammern. Sie zaehlen nicht als Text.
  rest = rest
    .replace(/[[\]{}"]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (rest.length < MIN_PROSA_ZEICHEN) return { text: "", verworfen: true };
  // Die BEREINIGTE Fassung des Originals zurueckgeben, nicht die entkernte:
  // oben wurden Klammern und Anfuehrungszeichen entfernt, um Prosa zu
  // MESSEN — verschickt wird der Text mit seiner Zeichensetzung.
  let sauber = ohneBloecke;
  for (const m of WERKZEUG_ARTEFAKTE) sauber = sauber.replace(new RegExp(m.source, "gi"), "");
  return { text: sauber.trim(), verworfen: false };
}
