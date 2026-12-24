// Wiederkehrende geplante Nachrichten: was "taeglich" heisst und wann der
// naechste Termin ist.
//
// ── DER ANLASS (Sabrina, ab 12.10.2026) ────────────────────────────────────
// Sie wollte jeden Tag vor dem Mittag- und vor dem Abendessen erinnert werden
// (11:55 und 18:55). schedule_message kannte nur EINZELNE Nachrichten,
// hoechstens eine pro Tag. Am 12.10. kamen beide fuer den 13.10. trotzdem
// durch — zwei Aufrufe im selben Zug, gleichzeitig an der Tagesgrenze vorbei.
// Danach legte nur noch der Morgengruss eine Mittags-Erinnerung an, wenn das
// Modell daran dachte: an 6 von 17 Tagen, die fuers Abendessen nie. Ihre
// Bewertung lobte ausgerechnet "dass ich jeden Tag daran erinnert werde".
//
// Jetzt ist "taeglich" eine Regel im Code: eine Kette von Terminen, von denen
// immer nur der naechste offen ist (scheduled_messages.wiederholung). Den
// uebernaechsten legt lib/repo.ts an, sobald dieser zugestellt oder vom
// System uebernommen ist; 'storno' beendet die Kette.
//
// Diese Datei ist rein: sie rechnet nur.

import { WOCHENTAGE, type Wochentag } from "@/db/schema";
import { ortszeitZuDate, shiftIsoDate, weekdayShortZurich, zonenTeile } from "@/lib/time";

const NAMEN: Record<string, Wochentag> = {
  mo: "Mo", montag: "Mo",
  di: "Di", dienstag: "Di",
  mi: "Mi", mittwoch: "Mi",
  do: "Do", donnerstag: "Do",
  fr: "Fr", freitag: "Fr",
  sa: "Sa", samstag: "Sa",
  so: "So", sonntag: "So",
};

/** "montags" wie "Montag", "Mo." wie "Mo". */
function tagAus(wort: string): Wochentag | null {
  return NAMEN[wort] ?? (wort.endsWith("s") ? NAMEN[wort.slice(0, -1)] : undefined) ?? null;
}

const FUELLWORT = /^(?:und|jeden|jede|jeweils|immer|am|an|den|die|alle|ab|sofort)$/;

/**
 * Was das Modell als `wiederholen` schickt: "taeglich", "werktags",
 * "wochenende", Wochentage ("Mo,Mi,Fr", "dienstags und donnerstags",
 * ["Di","Do"]) oder ein Bereich ("Mo-Fr", "Montag bis Samstag"). Leer heisst
 * einmalig (null); was sich nicht lesen laesst, ist "ungueltig" — dann plant
 * das Werkzeug nichts, statt zu raten.
 */
export function leseWiederholung(eingabe: unknown): Wochentag[] | null | "ungueltig" {
  if (eingabe == null || eingabe === "" || eingabe === false) return null;
  const roh = Array.isArray(eingabe) ? eingabe.join(",") : String(eingabe);
  const woerter = roh
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/\s*[-–—]\s*/g, " bis ")
    .split(/[\s,;/+&]+/)
    .map((t) => t.replace(/\.$/, ""))
    .filter((t) => t && !FUELLWORT.test(t));
  if (woerter.length === 0) return null;
  const satz = woerter.join(" ");
  if (/^(?:taeglich|tag|tage|daily)$/.test(satz)) return [...WOCHENTAGE];
  if (/^(?:werktags?|wochentags?)$/.test(satz)) return ["Mo", "Di", "Mi", "Do", "Fr"];
  if (/^(?:wochenende|wochenenden)$/.test(satz)) return ["Sa", "So"];
  const tage = new Set<Wochentag>();
  for (let i = 0; i < woerter.length; i++) {
    const von = tagAus(woerter[i]);
    if (!von) return "ungueltig";
    if (woerter[i + 1] !== "bis") {
      tage.add(von);
      continue;
    }
    // Ein Bereich, auch ueber das Wochenende ("Fr bis Mo").
    const bis = tagAus(woerter[i + 2] ?? "");
    if (!bis) return "ungueltig";
    for (let k = WOCHENTAGE.indexOf(von); ; k = (k + 1) % 7) {
      tage.add(WOCHENTAGE[k]);
      if (WOCHENTAGE[k] === bis) break;
    }
    i += 2;
  }
  return WOCHENTAGE.filter((t) => tage.has(t));
}

/** "taeglich", "werktags", "am Wochenende" oder "Mo, Mi, Fr". */
export function beschreibeWiederholung(tage: readonly Wochentag[]): string {
  if (tage.length === 7) return "täglich";
  if (tage.length === 5 && ["Mo", "Di", "Mi", "Do", "Fr"].every((t) => tage.includes(t as Wochentag))) return "werktags";
  if (tage.length === 2 && tage.includes("Sa") && tage.includes("So")) return "am Wochenende";
  return WOCHENTAGE.filter((t) => tage.includes(t)).join(", ");
}

/** Mindestvorlauf eines Termins — dieselben 5 Minuten wie beim Einplanen. */
const VORLAUF_MS = 5 * 60_000;

/**
 * Der naechste Termin nach `letzter`: der naechste passende Wochentag, zur
 * selben ORTSZEIT (nicht 24 Stunden spaeter — sonst rutscht die Erinnerung
 * bei der Zeitumstellung um eine Stunde). Liegt er nicht mindestens fuenf
 * Minuten nach `nach`, der naechste danach. Null ohne Wochentage.
 */
export function naechsterTermin(letzter: Date, tage: readonly Wochentag[], zone: string, nach: Date = new Date()): Date | null {
  if (tage.length === 0) return null;
  const ort = zonenTeile(letzter, zone);
  const uhrzeit = `${String(ort.hour).padStart(2, "0")}:${String(ort.minute).padStart(2, "0")}`;
  for (let i = 1; i <= 400; i++) {
    const tag = shiftIsoDate(ort.iso, i);
    if (!tage.includes(weekdayShortZurich(tag) as Wochentag)) continue;
    const termin = ortszeitZuDate(`${tag}T${uhrzeit}`, zone);
    if (termin && termin.getTime() >= nach.getTime() + VORLAUF_MS) return termin;
  }
  return null;
}

/**
 * Der erste Termin einer neuen Kette: der genannte Zeitpunkt, wenn sein
 * Wochentag dazugehoert — sonst der naechste passende Tag zur selben Uhrzeit
 * ("jeden Mo und Do um 7", eingeplant an einem Dienstag).
 */
export function ersterTermin(zeitpunkt: Date, tage: readonly Wochentag[], zone: string): Date | null {
  const tag = weekdayShortZurich(zonenTeile(zeitpunkt, zone).iso) as Wochentag;
  return tage.includes(tag) ? zeitpunkt : naechsterTermin(zeitpunkt, tage, zone, zeitpunkt);
}

/**
 * Ab wann ein Termin einer Serie verpasst ist: "Gleich 12:00 — Zeit fuer dein
 * Mittagessen" um halb drei hilft niemandem. Er entfaellt dann, und der
 * naechste kommt (lib/proactive.ts). Eine einmalige Nachricht geht weiter
 * auch verspaetet raus — sie kommt sonst nie.
 */
export const VERPASST_NACH_MS = 2 * 3_600_000;

export function istVerpasst(n: { sendAt: Date; wiederholung?: { tage: readonly Wochentag[] } | null }, jetzt: Date = new Date()): boolean {
  return !!n.wiederholung && jetzt.getTime() - n.sendAt.getTime() > VERPASST_NACH_MS;
}

/**
 * Ab wann eine Nachricht als unzustellbar gilt: Sie steht seit dem ersten
 * Versuch im Chat, und einen Tag lang nahm sie kein Messenger an (Bot
 * blockiert). Das trifft auch eine einmalige. "Geht auch verspaetet raus"
 * (istVerpasst) meint die, die noch nie versucht wurde, etwa weil der
 * Hintergrundlauf stand.
 */
export const UNZUSTELLBAR_NACH_MS = 24 * 3_600_000;

export function istUnzustellbar(n: { sendAt: Date }, stehtImChat: boolean, jetzt: Date = new Date()): boolean {
  return stehtImChat && jetzt.getTime() - n.sendAt.getTime() > UNZUSTELLBAR_NACH_MS;
}

/** "HH:MM" in der Zone. */
export function ortsUhrzeit(d: Date, zone: string): string {
  const t = zonenTeile(d, zone);
  return `${String(t.hour).padStart(2, "0")}:${String(t.minute).padStart(2, "0")}`;
}

/**
 * Der Termin einer Serie an einem Tag (ISO, Ortszeit) — oder null, wenn sie an
 * dem Tag nicht kommt. `n` ist ihr offener Termin: davor kommt sie nicht mehr.
 */
export function terminAm(n: { sendAt: Date; wiederholung?: { tage: readonly Wochentag[] } | null }, tag: string, zone: string): Date | null {
  const w = n.wiederholung;
  if (!w) return null;
  const ab = zonenTeile(n.sendAt, zone).iso;
  if (tag < ab) return null;
  if (tag === ab) return n.sendAt;
  if (!w.tage.includes(weekdayShortZurich(tag) as Wochentag)) return null;
  return ortszeitZuDate(`${tag}T${ortsUhrzeit(n.sendAt, zone)}`, zone);
}
