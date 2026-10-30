// Eine eingeplante Nachfrage zu einer Einheit ("Wie war das Fussballtraining?
// RPE 1-10") ist ein RUECKFALL: sie soll fragen, falls bis dahin nichts kommt.
//
// ── DER VORFALL (29.10.2026, Fynn) ──────────────────────────────────────────
// Am Vortag plante der Coach fuer 21:15 "Wie war das Fussballtraining? RPE
// 1-10 …" ein (schedule_message, wie an jedem Trainingsabend seit Oktober).
// Um 21:05 kam die Garmin-Einheit, die Rueckmeldung nach dem Training fragte
// mit der Skala darunter nach dem Empfinden, und um 21:08 antwortete er "rpe
// 3". Um 21:20 ging die geplante Nachricht trotzdem raus — derselbe Satz wie
// am Vortag, als er das Training nicht aufgezeichnet hatte. Seine Antwort:
// "Hab dir ja sogar eine einheit hochgeladen diesmal vom fussballtraining."
// Die Rueckmeldung selbst schrieb dazu "Die RPE-Abfrage kommt in ein paar
// Minuten" — sie sah die geplante Nachricht im Kontext und kuendigte sie an.
//
// Der Text einer geplanten Nachricht steht seit dem Einplanen fest
// (lib/scheduleTool.ts) und wird beim Senden nicht neu geschrieben. Was sich
// bis dahin aendert, kann er nicht wissen. Deshalb entscheidet hier der Code,
// ob die Nachfrage noch etwas zu fragen hat:
//
//   - an der Rueckmeldung nach dem Training (lib/sync.ts): sie fragt jetzt
//     selbst, also nimmt sie die Nachfrage mit und die geplante entfaellt;
//   - beim Senden (lib/proactive.ts): ist die Einheit inzwischen da und
//     traegt sie ein Empfinden (Uhr, Skala, Chat), entfaellt sie ebenfalls.
//
// KEIN Import ausser dem Sportart-Abgleich: das Modul bleibt rein und von
// sync.ts, proactive.ts und den Tests gleichermassen ladbar.

import { passtZurEinheit, sportFamilie } from "./sportFamilie";

/**
 * Wie lange nach dem Ende einer Einheit eine Nachfrage noch zu ihr gehoert.
 *
 * Eingeplant wird sie kurz nach dem geplanten Ende (im Bestand 15 bis 30
 * Minuten). Drei Stunden fangen eine spaete Synchronisation auf, ohne an
 * einem Doppeltag die Lauf-Einheit vom Nachmittag fuer das Vereinstraining am
 * Abend zu halten: eine Nachfrage, die zu Unrecht entfaellt, ist schlimmer als
 * eine doppelte — die zweite sieht der Athlet, die erste niemand.
 */
export const NACHFRAGE_FENSTER_MIN = 180;

function normalisiere(s: string): string {
  return s.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss");
}

/**
 * Woerter, die eine Einheit benennen ("das Fussballtraining", "die Schwelle",
 * "das Heimspiel"). "Ablauf", "Verlauf" und "Anlauf" sind kein Lauf.
 */
const EINHEIT_WORT =
  "(?:training\\w*|\\w*training|einheit\\w*|\\w*einheit|(?!(?:ab|ver|an)lauf\\b)\\w*lauf\\w*|longrun|match\\w*|\\w*match|matchli|\\w*spiel|fussball\\w*|" +
  "rad\\w*|velo\\w*|ausfahrt|ride|session|intervall\\w*|schwelle\\w*|kraft\\w*|athletik|schwimm\\w*|rennen|wettkampf\\w*|backyard|\\w*test)";

/**
 * Die Formen, in denen der Coach nach einer Einheit fragt — aus allen 33
 * geplanten Nachrichten der Produktion (15.09.–30.10.2026) abgeleitet.
 * Bewusst eng: "Wie fuehlt sich die Wade jetzt an?" oder "Wie hat sich die
 * Woche angefuehlt?" sind keine Nachfrage zu EINER Einheit und gehen weiter.
 */
const NACHFRAGE_MUSTER: RegExp[] = [
  /\brpe\b/,
  new RegExp(`\\bwie (?:war|lief|ging|ist)\\b[^.?!\\n]{0,50}\\b${EINHEIT_WORT}\\b`),
  /\bwie fuehl\w* sich (?:die|deine) beine\b/,
  /\bbeine\b[^.?!\n]{0,30}\ban(?:ge)?fuehl/,
  /\bwie fuehlst du dich\b[^.?!\n]{0,30}\bnach (?:dem|der|deinem|deiner)\b/,
  new RegExp(`\\bhast du\\b[^.?!\\n]{0,60}\\b${EINHEIT_WORT}\\b[^.?!\\n]{0,40}\\b(?:gemacht|geschafft|absolviert|durchgezogen)\\b`),
];

/**
 * Fragt diese geplante Nachricht nach einer Einheit (Empfinden, RPE, "wie war's")?
 *
 * Nur eine FRAGE: "Heute Abend Intervalle, bei RPE 8 aufhoeren" ist eine
 * Erinnerung vor der Einheit und nennt RPE nur (Pruefer-Befund 30.10.2026).
 * Jede der 21 echten Nachfragen enthaelt ein Fragezeichen.
 */
export function istEinheitNachfrage(n: { text: string; anlass: string | null }): boolean {
  if (!n.text.includes("?")) return false;
  const t = normalisiere(`${n.anlass ?? ""}\n${n.text}`);
  return NACHFRAGE_MUSTER.some((r) => r.test(t));
}

/**
 * Koerper und Krankheit: eine Nachfrage, die DANACH fragt, faellt nie von
 * selbst weg.
 *
 * Gemessen an den 38 geplanten Nachrichten der Produktion (30.10.2026): sechs
 * der 21 Nachfragen zu einer Einheit fragen noch etwas anderes — fuenfmal
 * Robins Wade nach der Kontusion ("ob die Wade über die volle Distanz ruhig
 * geblieben ist") und bei Fynn nach erhoehtem Ruhepuls "spürst du irgendwas
 * (Husten, Brustdruck, ungewöhnliche Müdigkeit)?". Die Rueckmeldung nach dem Training
 * fragt nach dem Empfinden, nicht nach der Wade. Eine doppelte RPE-Frage ist
 * aergerlich, eine verschluckte Frage nach Brustdruck ist es nicht.
 */
const GESUNDHEIT =
  /\b(?:wade\w*|knie(?!beug)\w*|schmerz\w*|verletz\w*|zerrung\w*|schwellung\w*|entzuend\w*|husten\w*|brust\w*|fieber\w*|krank\w*|erkaelt\w*|halsweh|uebel\w*|schwindel\w*|ruecken\w*|schulter\w*|huefte\w*|leiste\w*|achilles\w*|knoechel\w*|sprunggelenk\w*|sehne\w*|ruhepuls\w*|impf\w*)\b/;

export function fragtNachGesundheit(n: { text: string; anlass: string | null }): boolean {
  return GESUNDHEIT.test(normalisiere(`${n.anlass ?? ""}\n${n.text}`));
}

/** Darf eine Rueckmeldung oder der Versand diese Nachfrage ersetzen? Nur eine reine Nachfrage zur Einheit. */
export function nachfrageErsetzbar(n: { text: string; anlass: string | null }): boolean {
  return istEinheitNachfrage(n) && !fragtNachGesundheit(n);
}

export type NachfrageKandidat = {
  sendAt: Date;
  /** Wann sie eingeplant wurde. Eine Einheit von DAVOR kannte der Coach schon. */
  createdAt: Date;
  text: string;
  anlass: string | null;
};

export type EinheitFuerNachfrage = {
  date: string;
  /** Ortszeit in den Ziffern (Garmin "2026-10-29 19:31:21", Strava mit falschem "Z"). */
  startedAt: string | null;
  durationMin: number;
  type: string;
  title: string;
  /** Wann die Zeile angelegt wurde, also die Einheit beim Coach ankam. */
  createdAt: Date | string;
};

function ortstag(d: Date, zone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(d);
}

function ortsminute(d: Date, zone: string): number {
  const teile = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(d);
  const g = (t: string) => Number(teile.find((p) => p.type === t)?.value);
  return (g("hour") % 24) * 60 + g("minute");
}

/** Startminute aus den Ziffern des Stempels — nie ueber new Date() (siehe ortszeitAusStempel in lib/time.ts). */
function startMinute(roh: string | null): number | null {
  const m = /\d{4}-\d{2}-\d{2}[T ](\d{2}):(\d{2})/.exec(roh ?? "");
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h > 23 || min > 59 ? null : h * 60 + min;
}

/**
 * Gehoert die Nachfrage zu DIESER Einheit?
 *
 * Alle vier Bedingungen muessen gelten:
 *   1. derselbe Ortstag;
 *   2. die Einheit kam NACH dem Einplanen an — eine Nachfrage, die der Coach
 *      in Kenntnis der Einheit geplant hat ("frag heute Abend, wie die Beine
 *      sind"), ist kein Rueckfall, sondern Absicht;
 *   3. sie lag zeitlich davor: begonnen vor dem Versand und hoechstens
 *      NACHFRAGE_FENSTER_MIN vor ihm beendet. Ohne Startzeit (von Hand
 *      eingetragen, manche Anbieter) zaehlt die ANKUNFT als Ende — sonst hielte
 *      ein Morgenlauf ohne Uhrzeit die Nachfrage zum Abendtraining auf
 *      (Pruefer-Befund 30.10.2026);
 *   4. die Sportart widerspricht nicht ("Fussballtraining" gegen einen Lauf).
 */
export function nachfrageGehoertZu(n: NachfrageKandidat, a: EinheitFuerNachfrage, zone: string): boolean {
  if (ortstag(n.sendAt, zone) !== a.date) return false;
  const angekommen = new Date(a.createdAt);
  if (!Number.isFinite(angekommen.getTime()) || angekommen.getTime() <= n.createdAt.getTime()) return false;
  const versand = ortsminute(n.sendAt, zone);
  const start = startMinute(a.startedAt);
  const dauer = Math.max(0, a.durationMin);
  // Ohne Startzeit: die Einheit endete spaetestens, als sie ankam — und nur
  // wenn sie am selben Ortstag ankam, laesst sich das in Minuten vergleichen.
  const ende = start != null ? start + dauer : ortstag(angekommen, zone) === a.date ? ortsminute(angekommen, zone) : null;
  if (ende == null) return false;
  const beginn = start ?? ende - dauer;
  if (beginn > versand || versand - ende > NACHFRAGE_FENSTER_MIN) return false;
  return passtZurEinheit(sportFamilie(n.anlass, n.text), sportFamilie(a.title, a.type));
}

/**
 * Der Satz fuer die Rueckmeldung nach dem Training, wenn sie eine eingeplante
 * Nachfrage ersetzt.
 *
 * Ohne ihn sah das Modell die Nachfrage unter "GEPLANTE NACHRICHTEN" und
 * kuendigte sie an ("Die RPE-Abfrage kommt in ein paar Minuten"), obwohl es
 * im selben Atemzug selbst fragte. Der Text der Nachfrage kommt mit, weil sie
 * mehr fragen kann als das Empfinden ("… und die Wade?").
 */
export function nachfrageErsetztHinweis(nachfragen: { sendAt: Date; text: string }[], zone: string): string {
  if (nachfragen.length === 0) return "";
  const uhr = new Intl.DateTimeFormat("de-CH", { timeZone: zone, hour: "2-digit", minute: "2-digit" });
  const liste = nachfragen
    .map((n) => {
      const text = n.text.replace(/\s+/g, " ").trim();
      return `um ${uhr.format(n.sendAt)} «${text.length > 160 ? `${text.slice(0, 157)}…` : text}»`;
    })
    .join(" und ");
  return (
    `Fuer heute war eine Nachfrage zu dieser Einheit eingeplant: ${liste}. ` +
    "Sie entfaellt — diese Nachricht ersetzt sie. Kuendige sie nicht an; was sie fragen wollte, fragst du hier mit."
  );
}

/**
 * Hat die Nachfrage beim Senden noch etwas zu fragen?
 *
 * Erledigt ist sie nur, wenn BEIDES gilt: eine dazugehoerige Einheit traegt
 * ein Empfinden, und der Coach hat ihm nach ihrer Ankunft geschrieben
 * (`besprochen`) — die Rueckmeldung nach dem Training oder eine Antwort im Chat.
 *
 * Das Empfinden allein reicht nicht: die Uhr liefert es oft selbst, und bleibt
 * die Rueckmeldung aus (Nachtruhe, Budget, "unauffaellige Einheit"), ist die
 * Nachfrage das Einzige, was er an dem Abend vom Coach hoert (Pruefer-Befund
 * 30.10.2026). Und coachNote allein reicht auch nicht: sie steht auch an
 * Einheiten, zu denen keine Nachricht rausging ("Unauffaellige Einheit —
 * keine Nachricht noetig", lib/sync.ts). Wo die Rueckmeldung wirklich ankam,
 * hat sie die Nachfrage ohnehin schon selbst zurueckgenommen (lib/sync.ts).
 */
export function nachfrageErledigt(
  n: NachfrageKandidat,
  einheiten: (EinheitFuerNachfrage & { rpe: number | null; besprochen: boolean })[],
  zone: string,
): boolean {
  if (!nachfrageErsetzbar(n)) return false;
  return einheiten.some((a) => a.rpe != null && a.besprochen && nachfrageGehoertZu(n, a, zone));
}
