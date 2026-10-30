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
 * Die Warnung des Coachs: er hat vom TRENNEN gesprochen und dahinter gesagt,
 * dass dabei etwas geloescht wird. Drei Faelle, die das NICHT sind (aus der
 * unabhaengigen Pruefung vom 30.10.): "Die Strava-Einheit von gestern ist weg",
 * "Ich habe die doppelte Strava-Einheit geloescht. Deine Garmin-Verbindung
 * liefert jetzt alles" (kein Trennen, Loeschen in anderem Sinn) und
 * "verbinde Strava neu, dabei wird nichts geloescht" (verneint).
 */
const LOESCH_WORT = /\bloesch|\bgeloescht|\bnicht rueckgaengig|\bunwiderruflich|\bendgueltig/g;
/** So weit hinter dem "trenn…" darf die Warnung stehen (ein, zwei Saetze). */
const WARNUNG_FENSTER = 220;

function warntVorTrennen(c: string, name: RegExp): boolean {
  if (!name.test(c)) return false;
  for (const t of c.matchAll(/\btrenn/g)) {
    const fenster = c.slice(t.index, t.index + WARNUNG_FENSTER);
    for (const l of fenster.matchAll(LOESCH_WORT)) {
      const davor = fenster.slice(Math.max(0, l.index - 14), l.index);
      if (!/\b(?:nicht|nichts|kein\w*)\s*$/.test(davor)) return true;
    }
  }
  return false;
}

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

/**
 * Ein Nein, ein Vorbehalt oder ein Zoegern schlaegt jede Zustimmung: "Ok, ich
 * ueberlege es mir noch", "Ja, aber erst naechste Woche", "Gerne, wenn dabei
 * keine Daten verloren gehen" sind kein Ja zum Loeschen.
 */
const ABLEHNUNG = /\b(?:nein|nicht|nichts|kein\w*|lieber|doch nicht|stopp|stop|warte\w*|abbrechen|vergiss|aber|wenn|falls|erst|ueberleg\w*|vielleicht|spaeter|morgen|naechst\w*)\b/;

/** Eine Frage nach Rat ist kein Auftrag ("soll ich Strava trennen?"). */
const NUR_FRAGE = /^\s*(?:soll(?:te)? ich|muss ich|was passiert|warum|wieso|kann ich|darf ich)\b/;

/** Das Praefix einer Sprachnachricht (SPRACH_MARKER in lib/telegramDatei.ts). */
const PRAEFIX = /^\s*🎤\s*/u;

/**
 * Hat der Athlet das Trennen von `provider` in DIESER Nachricht verlangt oder
 * bestaetigt, nachdem der Coach vor dem Loeschen gewarnt hat?
 */
export function trennenVerlangt(provider: string, athletenText: string, vorigeCoachNachricht: string): boolean {
  const name = NAME[provider];
  if (!name) return false;
  const a = normalisiere(athletenText.replace(PRAEFIX, ""));
  const c = normalisiere(vorigeCoachNachricht);
  // Eine Frage ist nie die Bestaetigung — auch nicht mitten im Satz ("Und soll
  // ich Strava trennen?", "Was meinst du, soll ich …?").
  if (!a.trim() || a.includes("?") || ABLEHNUNG.test(a)) return false;
  // Ohne Warnung vorher nie — auch nicht auf ausdruecklichen Wunsch: dann soll
  // der Coach erst sagen, was verlorengeht.
  if (!warntVorTrennen(c, name)) return false;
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
