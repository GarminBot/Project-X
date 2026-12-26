// Betriebsmeldung an den Betreiber.
//
// Bis hierher gab es KEINEN einzigen Alarm an irgendjemanden: ein Ausfall wurde
// nur bemerkt, wenn jemand /admin oeffnete oder sich ein Athlet beschwerte.
//
// Bewusst OHNE Modellaufruf und OHNE lib/deliver.ts. Der Text steht fest, und
// deliver.ts wuerde bei fehlendem Messenger auf den Web-Chat zurueckfallen und
// die Meldung als Coach-Nachricht in `coach_messages` schreiben — der Coach, der
// dem Athleten "der Hintergrund-Takt ist tot" erzaehlt, ist die falsche Stimme.
import { claimNotification, confirmNotification, getBetreiberTelegramZiele, releaseNotification } from "./repo";
import { sendMessage } from "./telegram";
import { todayIsoZurich } from "./time";

/**
 * Schickt eine Betriebsmeldung an jedes Betreiber-Konto mit verknuepftem Telegram
 * (getBetreiberTelegramZiele) — nicht an einen Mitgruender (lib/rollen.ts).
 *
 * Hoechstens EINE pro Art und Tag — ueber dieselbe atomare Reservierung wie die
 * ungefragten Coach-Nachrichten. Ohne sie wuerden beide Ausloeser (Watchdog und
 * externer Tick) am selben Tag doppelt melden, und ein Dauerausfall wuerde
 * stuendlich schreiben, bis niemand mehr hinsieht.
 *
 * Gibt zurueck, ob tatsaechlich zugestellt wurde — der Aufrufer soll nicht
 * behaupten koennen, gemeldet zu haben, wenn kein Betreiber erreichbar war.
 */
export async function sendeOpsAlarm(art: string, text: string): Promise<boolean> {
  return anBetreiber(art, `${art}-${todayIsoZurich()}`, text);
}

/**
 * Ein Hinweis, der GENAU EINMAL kommt: der Schluessel traegt kein Datum, und bestaetigte Zeilen in
 * sent_notifications raeumt niemand weg. Fuer etwas, das man einmal wissen will und das kein Ausfall ist.
 */
export async function sendeOpsHinweis(schluessel: string, text: string): Promise<boolean> {
  return anBetreiber(schluessel, schluessel, text);
}

async function anBetreiber(art: string, schluessel: string, text: string): Promise<boolean> {
  const ziele = await getBetreiberTelegramZiele();
  if (ziele.length === 0) {
    // Kein Betreiber mit Telegram (oder kein Bot-Token): die Meldung bleibt im
    // /admin-Banner sichtbar, statt lautlos zu verpuffen.
    console.warn(`Ops-Alarm "${art}" konnte niemandem zugestellt werden — kein Betreiber-Konto mit Telegram.`);
    return false;
  }

  let zugestellt = false;
  for (const ziel of ziele) {
    if (!(await claimNotification(ziel.userId, "ops", schluessel))) continue;
    try {
      await sendMessage(ziel.chatId, text);
      await confirmNotification(ziel.userId, "ops", schluessel);
      zugestellt = true;
    } catch (err) {
      // Reservierung zurueckgeben: ein Zustellfehler darf den Tag nicht
      // verbrennen, sonst bleibt es beim einzigen gescheiterten Versuch.
      await releaseNotification(ziel.userId, "ops", schluessel);
      console.error(`Ops-Alarm "${art}" an ${ziel.userId} fehlgeschlagen:`, err);
    }
  }
  return zugestellt;
}

/** Fester Text — was tot ist, seit wann, was dadurch ausfaellt, wie man prueft. */
export function taktAlarmText(alterMin: number | null, letzterIso: string | null, pruefUrl: string): string {
  const wann = letzterIso ? `Letzter Tick: ${letzterIso} (vor ${alterMin} Min).` : "Es ist noch NIE ein Tick angekommen.";
  return [
    "⚠️ Der Hintergrund-Takt liefert nicht mehr.",
    "",
    wann,
    "",
    "Das faellt dadurch aus:",
    "• Rückmeldung nach dem Training",
    "• geplante Erinnerungen",
    "• Gesundheits-Alarme",
    "• Trainings auf die Uhr schieben",
    "• Abholen fertiger Trainingsplan-Aufträge",
    "",
    "Die Morgennachricht kommt weiterhin, aber nur über den Vercel-Tageslauf.",
    "",
    `Prüfen: ${pruefUrl}`,
    "Meist ist es der externe Cron-Dienst — Gratis-Tarife deaktivieren einen Job nach wiederholten Fehlschlägen von selbst.",
  ].join("\n");
}

/**
 * Meldet einen Lauf, in dem JEDER angefasste Athlet gescheitert ist.
 *
 * ── WARUM NICHT EINFACH HTTP 500 ZURUECKGEBEN ─────────────────────────────
 * Das waere der naheliegende Weg, und er ist hier falsch. Der externe
 * Cron-Dienst ist ein AUSLOESER, kein Ueberwacher — und Gratis-Tarife
 * deaktivieren einen Job nach wiederholten Fehlschlaegen von selbst. Ein 500
 * wuerde also genau den Takt abschalten, dessen Ausfall wir gerade erst
 * ueberwachbar gemacht haben: aus einem behebbaren Fehler wuerde ein
 * dauerhafter Stillstand.
 *
 * Deshalb bleibt der Statuscode 200, das Feld `ok` im Rumpf sagt die Wahrheit
 * (fuer Dienste mit Schluesselwort-Ueberwachung), und der Betreiber wird bei
 * einem TOTALausfall aktiv benachrichtigt.
 *
 * Nur bei einem Totalausfall: ein einzelner Athlet mit abgelaufenem Token
 * scheitert regelmaessig und ist kein Vorfall. Scheitern ALLE, ist etwas
 * Gemeinsames kaputt (Datenbank, Modell-Anbieter, ein Deploy).
 *
 * ── UND MINDESTENS ZWEI, SONST IST "ALLE" KEINE AUSSAGE ────────────────────
 * Das Zeitbudget arbeitet pro Tick oft nur einen einzigen Athleten ab
 * (gemessen: 1-2 bei vier Konten). Bei `checked === 1` waere "alle
 * gescheitert" also dasselbe wie "einer gescheitert" — ein abgelaufenes
 * Strava-Token wuerde taeglich Alarm ausloesen, und nach der dritten
 * ueberfluessigen Meldung liest sie niemand mehr. Genau so werden Alarme
 * wertlos.
 *
 * Mit vier Konten und rund 21 Minuten Rundenzeit erwischt ein echter
 * Totalausfall zuverlaessig einen Tick mit zwei Athleten.
 */
const MIN_FUER_TOTALAUSFALL = 2;

/**
 * Schlaegt an, wenn ein Lauf fuer KEINEN Athleten nachweislich funktioniert hat.
 *
 * ── WARUM "erfolgreich" UND NICHT "gescheitert" ────────────────────────────
 *
 * Frueher lautete die Bedingung `gescheitert < checked` — also "alle sind
 * gescheitert". Das setzt eine Welt mit GENAU ZWEI Ausgaengen voraus: jeder
 * Athlet traegt entweder einen Fehler bei oder nicht. Solange die Schleife im
 * selben Prozess laeuft, stimmt das.
 *
 * Sobald die Arbeit an eigene Invocations geht, gibt es einen dritten Ausgang:
 * der Arbeiter wurde angestossen und hat nie geantwortet. Er ist WEDER
 * gescheitert (wir wissen es nicht) NOCH erfolgreich. Mit der alten Bedingung
 * haette ein einziger solcher Athlet `gescheitert < checked` wahr gemacht und
 * den Alarm fuer den gesamten Lauf abgeschaltet — ausgerechnet in dem Fall, in
 * dem gar nichts mehr arbeitet.
 *
 * Die neue Frage ist unabhaengig von der Anzahl der Ausgaenge: "hat ueberhaupt
 * ein Athlet nachweislich funktioniert?" Damit sind fertig-mit-Fehler,
 * abgelehnt und unbeantwortet in einer Regel abgedeckt, und ein vierter
 * Ausgang koennte sie nicht wieder aushebeln.
 *
 * @param erfolgreich Athleten, die durchgelaufen sind UND keinen Fehler hatten.
 */
export async function meldeLaufLage(
  route: string,
  checked: number,
  erfolgreich: number,
  errors: string[],
): Promise<void> {
  if (checked < MIN_FUER_TOTALAUSFALL || erfolgreich > 0) return;
  try {
    await sendeOpsAlarm(
      `lauf-tot-${route}`,
      `⚠️ Der Hintergrund-Lauf "${route}" hat für KEINEN der ${checked} Athleten funktioniert.\n\n` +
        `Bei einem einzelnen Konto wäre das ein abgelaufenes Token — bei allen ist etwas Gemeinsames kaputt ` +
        `(Datenbank, Modell-Anbieter, letzter Deploy).\n\n` +
        `Erste Meldung:\n${errors[0] ?? "(keine)"}` +
        (errors.length > 1 ? `\n\n… und ${errors.length - 1} weitere.` : ""),
    );
  } catch (err) {
    // Diagnose darf den Lauf nie mitreissen.
    console.error(`meldeLaufLage(${route}) fehlgeschlagen:`, err);
  }
}
