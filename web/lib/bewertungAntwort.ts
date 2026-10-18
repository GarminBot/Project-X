// Die Antwort auf die Bewertungsfrage aufnehmen — fuer BEIDE Chat-Wege: den
// Messenger (lib/chatbot.ts, Telegram und WhatsApp) und den Web-Chat
// (app/api/coach/route.ts). Ein Tipp auf einen Knopf kommt in allen drei
// Kanaelen als Text an, genau wie eine getippte Zahl (lib/bewertung.ts) —
// deshalb gibt es nur diesen einen Weg.
//
// Ohne Modell und ohne Kosten. Beide Seiten landen im Verlauf, wie bei der
// Schnellantwort: der Web-Chat zeigt denselben Faden, und der Coach weiss
// spaeter, was passiert ist.
//
// IMPORTKREIS: diese Datei laedt lib/chatbot.ts. Was zu Telegram fuehrt (die
// Meldung an den Inhaber), wird deshalb erst im Ablauf nachgeladen — lib/
// telegram.ts laedt lib/chatbot.ts, ein statischer Import hier schloesse den
// Kreis (CLAUDE.md, „Was ein Werkzeug laedt …“).

import { addCoachMessage, getCoachMessages } from "./repo";
import { ohneSprachMarker } from "./telegramDatei";
import { fragtNach } from "./engines/quickReply";
import {
  ERGAENZEN_ZU_SPAET,
  OFFEN_TAGE,
  TEXT_FENSTER_MIN,
  TEXT_MAX,
  bewertungsSchritt,
  dankText,
  dankTextTeam,
  ergaenztText,
  istOhneText,
  leseBewertung,
  leseErgaenzung,
  leseZustimmung,
  textFrage,
  unklarText,
  zustimmungsFrage,
  type Schritt,
} from "./bewertung";
import { coachNachrichtenUm, ergaenzeBewertung, istTeamKonto, offeneBewertung, speichereText, speichereWert, speichereZustimmung } from "./bewertungRepo";

export type BewertungsAntwort = { text: string; art: "wert" | "unklar" | "text" | "ohne-text" | "zustimmung" | "team" | "ergaenzung" | "zu-spaet" };

/**
 * Team und Familie (nur auf Wunsch des Inhabers gefragt, lib/bewertung.ts
 * istInsider): statt der Frage nach der Zustimmung gleich der Abschluss. Ihre
 * Bewertung erscheint nie und zaehlt nie — „nein“ ist dafuer der ehrliche
 * Stand, und die Meldung an den Inhaber kommt ohne Knoepfe.
 */
async function teamAbschluss(id: string, userId: string, jetzt: Date): Promise<BewertungsAntwort> {
  await speichereZustimmung(id, userId, "nein", jetzt);
  return { text: dankTextTeam(), art: "team" };
}

/**
 * Kam nach der letzten Frage nach dem Wert nur, was nichts fragt? Dann gilt
 * eine blanke „4“ weiter der Bewertung — abends kommt nach der Frage fast
 * immer die Rueckmeldung zum Training (gemessen am 18.10.2026), und eine
 * Rueckmeldung ohne Frage macht die Zahl nicht mehrdeutig. Fragt eine
 * spaetere Nachricht etwas (die Skala nach dem Training, die Morgen-Karte,
 * ein „?“), gehoert die Zahl zu ihr (lib/engines/quickReply.ts fragtNach).
 */
function wertFrageNochOffen(coach: { content: string }[]): boolean {
  let i = -1;
  coach.forEach((m, k) => {
    if (bewertungsSchritt(m.content) === "wert") i = k;
  });
  return i >= 0 && coach.slice(i + 1).every((m) => !fragtNach(m.content));
}

/**
 * Nimmt diese Nachricht als Antwort auf die Bewertungsfrage — oder gibt null
 * zurueck, dann laeuft alles wie bisher (Schnellantwort, Modell). Wirft nicht
 * absichtlich; der Aufrufer faengt trotzdem, denn im Zweifel ist der normale
 * Weg besser als gar keine Antwort.
 *
 * `schritt`: die Antwort kam als Tipp auf einen Knopf unter einer Nachricht
 * der Bewertung (bewertungsKnopf unten) — dann sagt der Knopf, wozu sie
 * gehoert, egal was seither geschrieben wurde.
 */
export async function beantworteBewertung(
  userId: string,
  eingang: string,
  jetzt = new Date(),
  opts: { schritt?: Schritt } = {},
): Promise<BewertungsAntwort | null> {
  const text = ohneSprachMarker(eingang).trim();
  // Kurzbefehle (/heute, /woche …) gehoeren nie zur Bewertung.
  if (!text || text.startsWith("/")) return null;

  // Ein Satz NACH dem Abschluss („… bitte auch noch zur Bewertung hinzufuegen“,
  // „Zur Bewertung: …“). Hier statt beim Modell: das hatte bei der ersten
  // echten Bewertung (18.10.2026) bestaetigt, der Satz stehe jetzt drin —
  // gespeichert war nichts.
  const satz = leseErgaenzung(text);
  if (satz) {
    const e = await ergaenzeBewertung(userId, satz, jetzt);
    if (e) {
      const antwort: BewertungsAntwort =
        e.status === "ergaenzt"
          ? { text: ergaenztText(e.row.text ?? satz, e.row.zustimmung, await istTeamKonto(userId)), art: "ergaenzung" }
          : { text: ERGAENZEN_ZU_SPAET, art: "zu-spaet" };
      await addCoachMessage(userId, "user", eingang);
      await addCoachMessage(userId, "assistant", antwort.text);
      if (e.status === "ergaenzt") {
        try {
          const { meldeWennBereit } = await import("./bewertungFreigabe");
          await meldeWennBereit(e.row.id, jetzt);
        } catch (err) {
          console.error(`Bewertung ${e.row.id}: neue Meldung nach der Ergänzung fehlgeschlagen — der Takt holt sie nach:`, err);
        }
      }
      return antwort;
    }
  }

  const b = await offeneBewertung(userId, jetzt);
  if (!b) return null;

  // Welche Frage stand zuletzt? Der Marker steht im gespeicherten Verlauf.
  const coach = (await getCoachMessages(userId, OFFEN_TAGE + 1, 40)).filter((m) => m.role === "assistant");
  const letzte = coach.at(-1);
  const schritt = opts.schritt ?? bewertungsSchritt(letzte?.content);

  let antwort: BewertungsAntwort | null = null;
  if (b.wert == null) {
    const l = leseBewertung(text, { direkt: schritt === "wert" || wertFrageNochOffen(coach) });
    if (!l) return null;
    if (l.art === "unklar") antwort = { text: unklarText(l), art: "unklar" };
    else {
      if (!(await speichereWert(b.id, userId, l.wert, l.text, jetzt))) return null;
      // Mit Text gleich die Zustimmung (Team und Familie: der Abschluss); ohne
      // Text zuerst die Frage nach dem Satz.
      if (!l.text) antwort = { text: textFrage(l.wert), art: "wert" };
      else antwort = (await istTeamKonto(userId)) ? await teamAbschluss(b.id, userId, jetzt) : { text: zustimmungsFrage(true), art: "wert" };
    }
  } else if (
    schritt === "text" &&
    b.text == null &&
    b.zustimmung == null &&
    // Ein Tipp auf „Ohne Text“ gilt immer; ein getippter Satz nur im Fenster nach der Frage.
    (opts.schritt === "text" || (letzte != null && jetzt.getTime() - new Date(letzte.createdAt).getTime() <= TEXT_FENSTER_MIN * 60_000))
  ) {
    if (istOhneText(text)) {
      antwort = (await istTeamKonto(userId)) ? await teamAbschluss(b.id, userId, jetzt) : { text: zustimmungsFrage(false), art: "ohne-text" };
    }
    // Eine Frage an den Coach ist kein Bewertungstext — sie geht an den Coach,
    // und die Frage nach dem Satz bleibt offen.
    else if (/\?\s*$/.test(text) || !/[a-zäöüß]{2}/i.test(text)) return null;
    else {
      if (!(await speichereText(b.id, userId, text.slice(0, TEXT_MAX), jetzt))) return null;
      antwort = (await istTeamKonto(userId)) ? await teamAbschluss(b.id, userId, jetzt) : { text: zustimmungsFrage(true), art: "text" };
    }
  } else if (schritt === "zustimmung" && b.zustimmung == null) {
    const z = leseZustimmung(text);
    if (!z) return null;
    if (!(await speichereZustimmung(b.id, userId, z, jetzt))) return null;
    antwort = { text: dankText(z), art: "zustimmung" };
  } else {
    return null;
  }

  await addCoachMessage(userId, "user", eingang);
  await addCoachMessage(userId, "assistant", antwort.text);

  // Fertig beantwortet: den Inhaber gleich informieren (sonst holt es der
  // stuendliche Takt nach). Nachgeladen — siehe IMPORTKREIS oben.
  if (antwort.art === "zustimmung" || antwort.art === "team") {
    try {
      const { meldeWennBereit } = await import("./bewertungFreigabe");
      await meldeWennBereit(b.id, jetzt);
    } catch (err) {
      console.error(`Bewertung ${b.id}: Meldung an den Inhaber fehlgeschlagen — der Takt holt sie nach:`, err);
    }
  }
  return antwort;
}

/**
 * Ein Tipp auf einen Knopf unter einer Nachricht der Bewertung — Telegram
 * (lib/telegram.ts handleKnopf) und WhatsApp (lib/whatsapp.ts handleTipp)
 * fragen das VOR ihrer Regel „ein Knopf gilt nur fuer die juengste Frage“.
 *
 * Warum: abends kommt nach der Frage fast immer die Rueckmeldung zum Training,
 * oft mit der Skala 1–10 (gemessen am 18.10.2026 bei allen vier Gefragten).
 * Ohne diesen Weg lehnte Telegram den Tipp auf „4“ als ueberholt ab, und eine
 * danach getippte „4“ landete als Empfinden der Einheit statt als Bewertung.
 *
 * Welche Nachricht getippt wurde, sagt ihre Sendezeit (Telegram: message.date,
 * WhatsApp: die Sekunden in der Kennung). null = die Nachricht gehoert nicht
 * zur Bewertung oder die Bewertung ist erledigt — dann laeuft alles wie bisher.
 */
export async function bewertungsKnopf(userId: string, antwort: string, gesendetUm: Date, jetzt = new Date()): Promise<BewertungsAntwort | null> {
  const schritt = (await coachNachrichtenUm(userId, gesendetUm)).map((m) => bewertungsSchritt(m.content)).find((s): s is Schritt => s != null);
  if (!schritt) return null;
  return beantworteBewertung(userId, antwort, jetzt, { schritt });
}
