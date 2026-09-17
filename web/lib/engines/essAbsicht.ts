// Erkennt zwei Dinge rund ums Essen, die der Code wissen muss, weil das Modell
// sie nachweislich uebergeht:
//
//   1. Der Athlet ERZAEHLT von einer Mahlzeit — dann muss log_meal laufen.
//   2. Der Athlet will etwas LOESCHEN oder ERSETZEN — nur dann darf es weg.
//
// ── DER ANLASS, an Produktionsdaten gemessen ────────────────────────────────
// Robin meldete am 17.09.2026, eine frueher erfasste Mahlzeit sei beim naechsten
// Eintrag "rausgeloescht" worden. Geloescht wurde nichts — sie wurde nie
// gespeichert. Zwei Faelle, beide belegt ueber die Abrechnung (ein Zug MIT
// Werkzeug erzeugt zwei Chat-Aufrufe, ein Zug ohne genau einen):
//
//   13.09. 17:35  "Cordom bleu, 3 stueck kuerbis, 2 kartoffel, bohnen"
//                 -> Antwort nach 6 s, EIN Aufruf, kein Werkzeug.
//                    "Erfasst mit dieser Schaetzung ... damit stehst du bei
//                    rund 2160 kcal" — echter Stand in der Datenbank: 1140.
//                 Um 18:31 kam der Marmorkuchen (Werkzeug lief), und die
//                 Tagessumme FIEL auf 1570. Eine Minute spaeter die Beschwerde:
//                 "Du hast mir mein Abendessen wieder rausgeloescht."
//
//   16.09. 14:00  Sprachnachricht ueber Carbonara und zwei Schuesseln Salat
//                 -> Antwort nach 8 s, EIN Aufruf, kein Werkzeug.
//                    "Erfasst! ... rund 2080 kcal" — echter Stand: 1100.
//
// Fuer den Athleten ist das ununterscheidbar von einer Loeschung: er sieht die
// vom Coach genannte Tagessumme steigen und danach wieder fallen.
//
// ── WARUM EINE REGEL UND NICHT NUR EINE PROMPT-ZEILE ────────────────────────
// Es gibt bereits eine Prompt-Regel ("erzaehlte Mahlzeiten mit log_meal"). Sie
// hat in beiden Faellen nicht gereicht. Dieselbe Klasse wie bei den
// Planaenderungen — und dort loeste erst eine Regel in Code das Problem
// (lib/engines/planAbsicht.ts). Diese Datei ist ihr Gegenstueck fuers Essen.
//
// Sie entscheidet NICHT, was zu tun ist. Was aus einer erkannten Absicht folgt,
// steht in den beiden Chat-Pfaden (Nachfassen) und in lib/mealTool.ts (Riegel).

/** Das Werkzeug, das Mahlzeiten tatsaechlich in den Speicher schreibt. */
export const ESS_WERKZEUG = "log_meal";

function normalisiere(s: string): string {
  return s.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss");
}

/**
 * Der Athlet erzaehlt, dass er etwas gegessen oder getrunken hat.
 *
 * Bewusst zweiteilig (Ess-Handlung UND Essens-Wort), weil ein Essens-Wort
 * allein staendig vorkommt, ohne dass etwas gegessen wurde: "was soll ich vor
 * dem Spiel essen?", "wieviel Protein brauche ich?", "Nudeln sind gut, oder?".
 */
const ESS_HANDLUNG = [
  /\bgegessen\b/,
  /\bgetrunken\b/,
  /\bhatte ich\b/,
  /\bhatte zum\b/,
  /\bhab ich\b/,
  /\bhabe ich\b/,
  /\bgabs\b/,
  /\bgab es\b/,
  // Der Auftrag an den Coach — hier ist die Handlung die Bitte selbst.
  /\berfass/,
  /\bnacherfass/,
  /\bnachtrag/,
  /\btrag\w*\b.{0,30}\bein\b/,
];

/**
 * Mahlzeiten-Woerter. Die Liste ist bewusst breit: sie loest fuer sich allein
 * nie aus, sondern nur zusammen mit einer Ess-Handlung.
 */
const ESS_WORT = [
  /\bzmorge\b/,
  /\bzmittag\b/,
  /\bznacht\b/,
  /\bznueni\b/,
  /\bzvieri\b/,
  /\bfruehstueck/,
  /\bmorgenessen\b/,
  /\bmittagessen\b/,
  /\babendessen\b/,
  /\bnachtessen\b/,
  /\bmahlzeit/,
  /\bsnack/,
  /\bdessert/,
  /\bteller\b/,
  /\bportion/,
  /\bschuessel/,
  /\bkcal\b/,
  /\bkalorien\b/,
  // Haeufige Speisen und Getraenke aus den echten Nachrichten des Athleten.
  /\bpasta\b/,
  /\bspaghetti\b/,
  /\bcarbonara\b/,
  /\bnudeln\b/,
  /\breis\b/,
  /\bpizza\b/,
  /\bbrot\b/,
  /\bsandwich\b/,
  /\bgipfeli\b/,
  /\bzopf\b/,
  /\bmuesli\b/,
  /\bjoghurt\b/,
  /\bquark\b/,
  /\bsalat\b/,
  /\bsuppe\b/,
  /\bfleisch\b/,
  /\bpoulet\b/,
  /\bkartoffel/,
  /\bgemuese\b/,
  /\bbanane\b/,
  /\bapfel\b/,
  /\bshake\b/,
  /\bprotein/,
  /\briegel\b/,
  /\bsaft\b/,
  /\bkaffee\b/,
  /\bkuchen\b/,
  /\bschoggi\b/,
  /\bschokolade\b/,
  /\bglace\b/,
  /\bberliner\b/,
  /\bduerum\b/,
  /\bdoener\b/,
  /\bburger\b/,
  /\bpommes\b/,
  /\bcordon bleu\b/,
  /\bcordom bleu\b/,
  /\bbratwurst\b/,
  /\bwurst\b/,
];

/** Reine Frage nach Ernaehrung — hier waere eine Erfassung falsch. */
const NUR_FRAGE = [
  /^\s*(was|wieviel|wie viel|wann|welche|soll|darf|kann|muss|brauche|braucht)\b/,
  /\bsoll ich\b/,
  /\bwas empfiehlst\b/,
  /\bwas waere\b/,
  /\bist das (gut|ok|okay|genug)\b/,
];

/**
 * Zukunft — "ich esse gleich noch Pasta" ist eine Ankuendigung, keine Mahlzeit.
 *
 * Eine geplante Mahlzeit zu erfassen waere ihrerseits ein Fehler: sie taucht in
 * der Tagesbilanz auf, obwohl sie noch nicht gegessen ist, und der abendliche
 * Naehrstoff-Check urteilt darauf.
 */
const ZUKUNFT = [
  /\bwerde ich\b/,
  /\bwerd ich\b/,
  /\bgleich\b/,
  /\bnachher\b/,
  /\bspaeter\b/,
  /\bwill ich\b/,
  // "habe vor" nur als Vorhaben, NICHT als Zeitangabe. An den echten
  // Nachrichten aufgefallen: "Ich habe vor dem Spiel noch eine Banane
  // gegessen" ist eine gegessene Mahlzeit und fiel durch ein blosses
  // /\bhabe vor\b/ heraus.
  /\bhabe vor\b(?!\s+(?:dem|der|den|einem|einer|ein|die|das))/,
  /\bplane ich\b/,
];

export type EssAbsicht = {
  /** Der Athlet hat eine bereits gegessene Mahlzeit erzaehlt. */
  erkannt: boolean;
  /** Kurz, was angeschlagen hat — fuer die Diagnose-Spur auf /admin. */
  grund: string | null;
};

/** Bittet der Athlet ausdruecklich darum, etwas einzutragen? */
function bittetUmEintrag(n: string): boolean {
  return /\berfass|\bnachtrag|\bnacherfass|\btrag\w*\b.{0,30}\bein\b/.test(n);
}

export function erkenneEssAbsicht(nachricht: string): EssAbsicht {
  const n = normalisiere(nachricht);
  if (n.length < 6) return { erkannt: false, grund: null };

  const handlung = ESS_HANDLUNG.find((r) => r.test(n));
  if (!handlung) return { erkannt: false, grund: null };
  const wort = ESS_WORT.find((r) => r.test(n));
  if (!wort) return { erkannt: false, grund: null };

  const bitte = bittetUmEintrag(n);
  // Eine reine Frage ist keine Meldung — ausser der Athlet bittet ausdruecklich
  // ums Eintragen ("kannst du mir das Mittagessen noch erfassen?").
  if (NUR_FRAGE.some((r) => r.test(n)) && !bitte) {
    return { erkannt: false, grund: null };
  }
  if (ZUKUNFT.some((r) => r.test(n)) && !bitte) {
    return { erkannt: false, grund: null };
  }

  return { erkannt: true, grund: `Mahlzeit erzaehlt (${handlung.source} + ${wort.source})` };
}

// ── TEIL 2: HAT DER COACH EINE ERFASSUNG BEHAUPTET? ────────────────────────
//
// Der VERLAESSLICHERE der beiden Wege, und der Grund steht in den echten Daten:
// die Nachricht, mit der die Mahlzeit vom 13.09. verlorenging, lautete
// "Cordom bleu, 3 stueck kuerbis, 2 kartoffel, bohnen und peperoni" — eine
// Bildunterschrift ohne Verb. Kein Erkenner fuer Athleten-Text faengt das
// zuverlaessig, ohne bei jeder Essensfrage Fehlalarm zu schlagen.
//
// Die ANTWORT des Coachs ist dagegen eindeutig: "Erfasst mit dieser Schaetzung
// ... 520 kcal ... damit stehst du bei rund 2160 kcal". Das ist eine
// ueberpruefbare Behauptung ueber den Speicher. Lief kein log_meal, ist sie
// falsch — unabhaengig davon, wie die Frage formuliert war, ob sie aus einem
// Foto, einer Sprachnachricht oder einer Aufzaehlung kam.
//
// Gemessen an allen 36 Erfassungs-Antworten der letzten Woche: jede einzelne
// nennt Naehrwerte. Das macht sie als Merkmal verlaesslich.

// AUSSCHLIESSLICH abgeschlossene Formen. Die Zukunft ist hier kein Randfall,
// sondern der Normalfall: "Was es genau war, sagst du mir nachher — dann erfass
// ich's in deine Tagesbilanz" ist eine voellig richtige Antwort auf eine
// angekuendigte Mahlzeit, und ein /\berfass ich\b/ hat sie beim ersten Lauf
// gegen die echten Daten faelschlich als Behauptung gelesen.
const BEHAUPTUNG = [
  /\berfasst\b/,
  /\beingetragen\b/,
  /\bnachgetragen\b/,
  /\bist drin\b/,
  /\bsind drin\b/,
  /\bdrin!/,
  /\bhinzugefuegt\b/,
  /\bin (deiner|der) bilanz\b/,
  /\bin den speicher\b/,
  /\bnotiert\b/,
];

/** Naehrwerte in der Antwort — das Merkmal, das eine Essens-Behauptung ausmacht. */
const NAEHRWERT = [/\bkcal\b/, /\bkalorien\b/, /\bg kh\b/, /\bg protein\b/, /\bg fett\b/, /\bkohlenhydrat/];

/**
 * Behauptet diese Coach-Antwort, eine Mahlzeit sei im Speicher gelandet?
 *
 * Bewusst zweiteilig: das Wort allein reicht nicht ("den Lauf hab ich mit RPE 5
 * erfasst" ist eine Trainings-Erfassung und geht ueber log_training). Erst
 * zusammen mit Naehrwerten ist es eine Aussage ueber die Ernaehrungsbilanz.
 */
export function behauptetErfassung(antwort: string): boolean {
  const n = normalisiere(antwort);
  if (!BEHAUPTUNG.some((r) => r.test(n))) return false;
  return NAEHRWERT.some((r) => r.test(n));
}

/**
 * Die Entscheidung selbst, als reine Funktion — damit sie ausfuehrbar geprueft
 * werden kann und nicht nur als Bedingung mitten in den beiden Chat-Schleifen
 * steht, wo ein Test sie hoechstens im Quelltext suchen koennte.
 *
 * Nachgefasst wird, wenn log_meal NICHT gelaufen ist UND einer der beiden Wege
 * anschlaegt: der Athlet hat eine Mahlzeit erzaehlt, oder der Coach hat eine
 * Erfassung behauptet.
 */
export function mussEssenNachfassen(p: {
  /** Die Nachricht des Athleten, die diesen Zug ausgeloest hat. */
  athletenText: string;
  /** Der Text, den der Coach in dieser Runde geschrieben hat. */
  antwortText: string;
  /** Welche Werkzeuge in diesem Zug tatsaechlich gelaufen sind. */
  gelaufeneWerkzeuge: readonly string[];
}): boolean {
  if (p.gelaufeneWerkzeuge.includes(ESS_WERKZEUG)) return false;
  return erkenneEssAbsicht(p.athletenText).erkannt || behauptetErfassung(p.antwortText);
}

// ── TEIL 3: DARF ETWAS WEG? ────────────────────────────────────────────────
//
// Der ausdrueckliche Wunsch des Betreibers (17.09.2026): eine erfasste Mahlzeit
// darf NUR verschwinden, wenn der Athlet es sagt. Das Werkzeug kann loeschen
// und ueberschreiben, und beides entscheidet heute allein das Modell.
//
// Die Regel steht hier und nicht im Prompt, weil eine Prompt-Regel genau das
// ist, was in den beiden Faellen oben nicht gereicht hat.

const LOESCH_WUNSCH = [
  /\bloesch/,
  /\bentfern/,
  /\bweg damit\b/,
  /\bnimm\b.{0,25}\braus\b/,
  /\braus damit\b/,
  /\bstreich/,
  /\bstorniere/,
  /\brueckgaengig\b/,
  // Korrektur: der Athlet sagt, etwas stimmt nicht.
  /\bfalsch\b/,
  /\bstimmt nicht\b/,
  /\bstimmt so nicht\b/,
  /\bnicht richtig\b/,
  /\bwar doch nicht\b/,
  /\bdoch nicht\b/,
  /\bkorrigier/,
  /\baender/,
  /\bpasst nicht\b/,
  /\bdoppelt\b/,
  /\bzweimal\b/,
  /\bzwei mal\b/,
  /\bdupli/,
  /\bzu viel\b/,
  /\bzu wenig\b/,
  /\bwar kleiner\b/,
  /\bwar groesser\b/,
  /\bwar nur\b/,
  /\bnur die haelfte\b/,
];

/**
 * Hat der Athlet in dieser Nachricht verlangt, dass etwas geloescht oder
 * ersetzt wird?
 */
export function willLoeschen(nachricht: string): boolean {
  const n = normalisiere(nachricht);
  return LOESCH_WUNSCH.some((r) => r.test(n));
}

/**
 * Wie lange eine gerade erst angelegte Mahlzeit ohne ausdrueckliche Bitte noch
 * korrigiert werden darf.
 *
 * WARUM ES DIESE AUSNAHME GIBT: am 11.09. hatte der Coach dasselbe Fruehstueck
 * zweimal erfasst (einmal mit 640, einmal mit 1030 kcal) und das Duplikat kurz
 * darauf selbst aufgeraeumt — das war richtig. Ein harter Riegel ohne Ausnahme
 * haette ihm genau das verboten und den Athleten mit einer doppelten
 * Tagesbilanz sitzen lassen.
 *
 * 15 Minuten trennen die beiden Faelle sauber: eine gerade entstandene
 * Doppelerfassung liegt Sekunden zurueck, Robins Abendessen lag eine Stunde
 * zurueck.
 */
export const FRISCH_MINUTEN = 15;

export function istFrisch(angelegtAm: Date | string | null | undefined, jetzt = new Date()): boolean {
  if (!angelegtAm) return false;
  const t = new Date(angelegtAm).getTime();
  if (!Number.isFinite(t)) return false;
  const alter = jetzt.getTime() - t;
  return alter >= 0 && alter <= FRISCH_MINUTEN * 60_000;
}

/**
 * Der Nachsatz fuer die zusaetzliche Runde.
 *
 * Bewusst knapp und ohne Vorwurf: er geht als Systemhinweis mit, nicht an den
 * Athleten. Der zweite Satz ist der wichtigere — die erfundene Tagessumme war
 * das, woran der Athlet den Verlust festgemacht hat.
 */
export const ESS_NACHFASSEN =
  "[System] Der Athlet hat gerade eine Mahlzeit erzaehlt, und du hast noch kein Werkzeug aufgerufen. " +
  "Die Ernaehrungsbilanz aendert sich AUSSCHLIESSLICH durch einen log_meal-Aufruf — eine Aufzaehlung " +
  "im Text speichert nichts. Rufe jetzt log_meal mit action add auf. Die Tagessumme nennst du " +
  "danach NUR so, wie das Werkzeug sie zurueckgibt; rechne sie nie selbst hoch. " +
  "Ist wirklich nichts zu erfassen (eine Frage, eine geplante Mahlzeit), antworte normal weiter.";
