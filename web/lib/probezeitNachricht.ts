// Die Vorwarnung und der Schluss der Probezeit auch im Messenger.
//
// ── WOHER ──────────────────────────────────────────────────────────────────
// Fynn, 27.11.2026: „das mail bei 7 oder 5 tagen soll auch per telegram bzw
// whatsapp kommen. nachdem es abgelaufen ist soll auch eine telegram
// nachricht kommen mit dem link um das abo zu verlängern“. Bis dahin kamen
// beide Anlaesse nur per Mail (lib/probezeitMail.ts) — und wer mit dem Coach
// ueber Telegram schreibt, dem beworbenen Normalfall, liest seine Mails
// womoeglich tagelang nicht.
//
// ── ZUSAETZLICH, NICHT STATT ───────────────────────────────────────────────
// Die Mail bleibt, wie sie ist. Die Nachricht kommt dazu, mit EIGENER
// Reservierung (PROBEZEIT_NACHRICHT_ART): scheitert der eine Weg, versucht
// der naechste Lauf nur ihn noch einmal, und keiner verdoppelt den anderen.
//
// ── WANN: DERSELBE ANLASS WIE DIE MAIL ─────────────────────────────────────
// Ob etwas faellig ist, sagt allein faelligeProbezeitMail: die Vorwarnung 3
// Tage vor dem Ende (Bestand 7, Freischaltung 7), der Schluss am ersten Tag
// danach bis drei Tage spaeter (der Schutz beim Scharfschalten gilt damit
// auch hier), nur von 8 bis 21 Uhr Ortszeit. Der Durchgang in
// lib/probezeitMail.ts rechnet es einmal und gibt es beiden Wegen. Ein
// zweiter Zeitplan liefe frueher oder spaeter auseinander.
//
// ── WIE SIE ANKOMMT ────────────────────────────────────────────────────────
// Ueber meldeAthleten (lib/athletenMeldung.ts): Telegram, sonst WhatsApp
// (nach einem stillen Tag ueber die Vorlage), immer im Chatverlauf — aber
// OHNE den Mail-Rueckfall, die Mail geht ja schon. Ohne Messenger steht die
// Nachricht nur im Chat; dort liest sie, wer nur die App benutzt.
// Der Weg zum Abo ist ein Verweis ([[link: …]], lib/chatMarker.ts): in
// Telegram ein Knopf, in WhatsApp die ausgeschriebene Adresse, im Web-Chat
// ein Link.
//
// Kein Modellaufruf, wie bei der Mail: die Texte stehen fest. Und nicht durch
// darfProaktiv — dort steht die Probezeit-Sperre an erster Stelle, die
// Schluss-Nachricht waere von der Bedingung blockiert, die sie ausloest.
//
// Dieses Modul importiert lib/probezeitMail.ts nur als Typ: der Durchgang
// dort ruft hierher, umgekehrt gibt es keinen Weg.

import { PREISE } from "./abo";
import { datumLang } from "./freischaltung";
import { SYNC_NACHLAUF_TAGE } from "./probezeit";
import type { FaelligeProbezeitMail } from "./probezeitMail";
import type { MeldungErgebnis } from "./athletenMeldung";
import { shiftIsoDate } from "./time";

/** Die Art in sent_notifications — getrennt von der Mail ("probezeit-warnung"/"-ende"). */
export const PROBEZEIT_NACHRICHT_ART = {
  warnung: "probezeit-warnung-nachricht",
  ende: "probezeit-ende-nachricht",
} as const;

/** Der Knopf unter der Nachricht: in Telegram ein Link-Knopf, sonst die Adresse. */
export const ABO_VERWEIS = "[[link: Abo abschliessen | /abo]]";

/** "6. Dezember 2026" — wie datumLang, ohne den Wochentag. */
function datumOhneWochentag(iso: string): string {
  return datumLang(iso).replace(/^[^,]+,\s*/, "");
}

/** Die Preise aus PREISE, als ein Satz — keine Zahl steht hier woertlich. */
function preisSatz(): string {
  return `Das Abo kostet ${PREISE.monat.chf} CHF im Monat oder ${PREISE.jahr.chf} CHF im Jahr, jederzeit kündbar zum Ende der Periode.`;
}

/**
 * Der Text der Nachricht — in der ersten Person, wie jede Meldung des Coachs
 * (lib/athletenMeldung.ts). Eine Freischaltung heisst nie „Probezeit“, wie in
 * der Mail.
 */
export function probezeitNachrichtText(f: Pick<FaelligeProbezeitMail, "art" | "letzterTag" | "verbleibend" | "quelle" | "tage">): string {
  const probezeit = f.quelle === "probezeit";
  const was = probezeit ? "Deine Probezeit" : "Dein freier Zugang";
  const datum = `**${datumLang(f.letzterTag)}**`;

  if (f.art === "warnung") {
    const wann =
      f.verbleibend <= 0
        ? `${was} endet heute, am ${datum}.`
        : f.verbleibend === 1
          ? `${was} endet morgen, am ${datum}.`
          : `${was} läuft noch bis ${datum}, also noch ${f.verbleibend} Tage.`;
    // Die restlichen Tage zaehlen nur bei der Probezeit (lib/aboActions.ts gibt
    // sie Stripe als Testphase). Bei einer Freischaltung beginnt das Abo sofort.
    const vorher = probezeit ? " Schliesst du vorher ab, zählen die restlichen Tage trotzdem." : "";
    return [
      wann,
      `Danach pausiere ich, bis ein Abo läuft. Dein Plan, deine Trainings und alle Auswertungen bleiben, und deine Geräte werden noch ${SYNC_NACHLAUF_TAGE} Tage weiter ausgelesen.`,
      `${preisSatz()}${vorher} Und ohne Abo musst du nichts tun: abgebucht wird nichts.`,
      ABO_VERWEIS,
    ].join("\n\n");
  }

  // Der Schluss: seit dem Tag NACH dem letzten freien Tag pausiert der Coach.
  // Das Datum statt „seit heute“ — der Durchgang darf bis drei Tage danach senden.
  const seit = `**${datumLang(shiftIsoDate(f.letzterTag, 1))}**`;
  const syncBis = datumOhneWochentag(shiftIsoDate(f.letzterTag, SYNC_NACHLAUF_TAGE));
  const kopf = probezeit
    ? f.tage
      ? `Deine ${f.tage} Tage Probezeit sind vorbei. Seit ${seit} pausiere ich.`
      : `Deine Probezeit ist vorbei. Seit ${seit} pausiere ich.`
    : `Dein freier Zugang ist abgelaufen. Seit ${seit} pausiere ich.`;
  return [
    `${kopf} Dein Plan, deine Trainings und alle Auswertungen bleiben, und deine Geräte werden noch bis zum ${syncBis} ausgelesen.`,
    `Mit einem Abo geht es genau da weiter, wo wir aufgehört haben, mit deiner ganzen Historie. ${preisSatz()}`,
    ABO_VERWEIS,
  ].join("\n\n");
}

/**
 * Schickt die Nachricht zu einem faelligen Anlass — einmal je Art und letztem
 * freien Tag (derselbe Schluessel wie die Mail: verlaengert der Betreiber
 * eine Freischaltung, kommt zu Recht eine neue Vorwarnung). Wirft nie.
 */
export async function sendeProbezeitNachricht(userId: string, f: FaelligeProbezeitMail): Promise<MeldungErgebnis> {
  try {
    // Dynamisch: meldeAthleten zieht Telegram und WhatsApp mit — und ueber
    // lib/telegram den Werkzeug-Graphen (REGELN.md, „Was ein Werkzeug laedt“).
    const { meldeAthleten } = await import("./athletenMeldung");
    return await meldeAthleten(userId, {
      kind: PROBEZEIT_NACHRICHT_ART[f.art],
      dedupKey: f.letzterTag,
      text: probezeitNachrichtText(f),
    });
  } catch (err) {
    const grund = err instanceof Error ? err.message : String(err);
    console.error(`[Probezeit-Nachricht] ${f.art} an ${userId.slice(0, 8)} fehlgeschlagen:`, err);
    return { status: "fehler", kanal: null, grund };
  }
}
