// Darf der Coach eine Verbindung trennen?
//
// Trennen LOESCHT alle Aktivitaeten und Gesundheitswerte dieser Quelle (lib/
// verbindungTrennen.ts), unwiderruflich. Die Werkzeug-Beschreibung verlangt
// deshalb seit jeher "vorher ausdruecklich bestaetigen lassen" — eine Bitte im
// Prompt, keine Grenze. Am 26.09.2026 bat Noe nur darum, den Dienstagnachmittag
// als freien Slot zu vermerken; im selben Zug trennte der Coach Strava, und
// die Strava-Aktivitaeten und Werte waren weg ("im selben Zug habe ich
// versehentlich deine Strava-Verbindung getrennt"). Noe merkte es drei Wochen
// spaeter, als er nach seinen Strava-FTP-Werten fragte.
//
// Jetzt entscheidet der Code, wie beim Loeschen von Mahlzeiten
// (lib/engines/essAbsicht.ts, willLoeschen): getrennt wird nur, wenn der Coach
// in seiner vorigen Nachricht vor dem Loeschen gewarnt hat UND der Athlet jetzt
// zustimmt — oder es selbst ausdruecklich verlangt.

function normalisiere(s: string): string {
  return s.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss");
}

/** Wie der Athlet die Quelle nennt. */
const NAME: Record<string, RegExp> = {
  strava: /\bstrava\b/,
  garmin: /\bgarmin\b/,
  whoop: /\bwhoop\b/,
  oura: /\boura\b/,
  polar: /\bpolar\b/,
  suunto: /\bsuunto\b/,
  wahoo: /\bwahoo\b/,
  coros: /\bcoros\b/,
  zwift: /\bzwift\b/,
  mywhoosh: /\bmy\s*whoosh\b/,
  apple_health: /\bapple\b|\bhealth\s*app\b|\bsync-?app\b/,
  google_health: /\bgoogle\b/,
  telegram: /\btelegram\b/,
  whatsapp: /\bwhats\s*app\b/,
};

/**
 * Die Warnung des Coachs: er hat vom TRENNEN gesprochen und gesagt, dass dabei
 * etwas geloescht wird. "Weg" oder "verloren" allein reichen nicht — "die
 * Strava-Einheit von gestern ist weg" ist keine Warnung vor dem Trennen.
 */
const WARNUNG_TRENNEN = /\btrenn|\bverbindung/;
const WARNUNG_LOESCHEN = /\bloesch|\bgeloescht|\bnicht rueckgaengig|\bunwiderruflich|\bendgueltig/;

/** Der Athlet verlangt das Trennen selbst. */
const TRENN_WUNSCH = [
  /\btrenn(?:e|en|st)?\b/,
  /\bentkoppel/,
  /\babkoppel/,
  /\babmelden\b/,
  /\bdisconnect/,
  /\bdeaktivier/,
  /\bverbindung\b.{0,40}\b(?:loesch|entfern|aufheb|beend)/,
  /\b(?:loesch|entfern)\w*\b.{0,40}\bverbindung\b/,
];

/** Eine Zustimmung auf die Frage des Coachs. */
// Das Daumen-hoch steht ausserhalb der Wortgrenze: hinter einem Emoji gibt es
// kein \b, und "👍" allein fiel durch.
const ZUSTIMMUNG = /^\s*(?:(?:ja|jap|jawohl|ok|okay|oki|mach(?: das| es|'s)?|bitte|genau|passt|einverstanden|klar|gerne|sicher)(?![a-z])|👍)/u;

/** Ein Nein oder ein Zoegern schlaegt jede Zustimmung. */
const ABLEHNUNG = /\b(?:nein|nicht|nichts|lieber|doch nicht|stopp|stop|warte|abbrechen|vergiss)\b/;

/** Eine Frage nach Rat ist kein Auftrag ("soll ich Strava trennen?"). */
const NUR_FRAGE = /^\s*(?:soll(?:te)? ich|muss ich|was passiert|warum|wieso|kann ich|darf ich)\b/;

/**
 * Hat der Athlet das Trennen von `provider` in DIESER Nachricht verlangt oder
 * bestaetigt, nachdem der Coach vor dem Loeschen gewarnt hat?
 */
export function trennenVerlangt(provider: string, athletenText: string, vorigeCoachNachricht: string): boolean {
  const name = NAME[provider];
  if (!name) return false;
  const a = normalisiere(athletenText);
  const c = normalisiere(vorigeCoachNachricht);
  if (!a.trim() || ABLEHNUNG.test(a)) return false;
  // Ohne Warnung vorher nie — auch nicht auf ausdruecklichen Wunsch: dann soll
  // der Coach erst sagen, was verlorengeht.
  const gewarnt = name.test(c) && WARNUNG_TRENNEN.test(c) && WARNUNG_LOESCHEN.test(c);
  if (!gewarnt) return false;
  if (ZUSTIMMUNG.test(a)) return true;
  return !NUR_FRAGE.test(a) && name.test(a) && TRENN_WUNSCH.some((r) => r.test(a));
}

/** Rueckmeldung an das Modell, wenn das Trennen abgelehnt wurde. */
export function trennenAbgelehnt(provider: string): string {
  return (
    `verbindungTrennen (${provider}) ABGELEHNT — nichts getrennt. Trennen loescht alle Aktivitaeten und Gesundheitswerte ` +
    `aus dieser Quelle, unwiderruflich. Getrennt wird nur, wenn du ihm das VORHER gesagt hast und er es danach bestaetigt. ` +
    `Hat er nicht ausdruecklich ums Trennen gebeten, frag nicht danach und trenn nichts.`
  );
}
