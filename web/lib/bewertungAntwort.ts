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
import {
  OFFEN_TAGE,
  TEXT_FENSTER_MIN,
  TEXT_MAX,
  bewertungsSchritt,
  dankText,
  istOhneText,
  leseBewertung,
  leseZustimmung,
  textFrage,
  unklarText,
  zustimmungsFrage,
} from "./bewertung";
import { offeneBewertung, speichereText, speichereWert, speichereZustimmung } from "./bewertungRepo";

export type BewertungsAntwort = { text: string; art: "wert" | "unklar" | "text" | "ohne-text" | "zustimmung" };

/**
 * Nimmt diese Nachricht als Antwort auf die Bewertungsfrage — oder gibt null
 * zurueck, dann laeuft alles wie bisher (Schnellantwort, Modell). Wirft nicht
 * absichtlich; der Aufrufer faengt trotzdem, denn im Zweifel ist der normale
 * Weg besser als gar keine Antwort.
 */
export async function beantworteBewertung(userId: string, eingang: string, jetzt = new Date()): Promise<BewertungsAntwort | null> {
  const text = ohneSprachMarker(eingang).trim();
  // Kurzbefehle (/heute, /woche …) gehoeren nie zur Bewertung.
  if (!text || text.startsWith("/")) return null;
  const b = await offeneBewertung(userId, jetzt);
  if (!b) return null;

  // Welche Frage stand zuletzt? Der Marker steht im gespeicherten Verlauf.
  const letzte = (await getCoachMessages(userId, OFFEN_TAGE + 1, 20)).filter((m) => m.role === "assistant").at(-1);
  const schritt = bewertungsSchritt(letzte?.content);

  let antwort: BewertungsAntwort | null = null;
  if (b.wert == null) {
    const l = leseBewertung(text, { direkt: schritt === "wert" });
    if (!l) return null;
    if (l.art === "unklar") antwort = { text: unklarText(l), art: "unklar" };
    else {
      if (!(await speichereWert(b.id, userId, l.wert, l.text, jetzt))) return null;
      // Mit Text gleich die Zustimmung; ohne Text zuerst die Frage nach dem Satz.
      antwort = l.text ? { text: zustimmungsFrage(true), art: "wert" } : { text: textFrage(l.wert), art: "wert" };
    }
  } else if (
    schritt === "text" &&
    b.text == null &&
    b.zustimmung == null &&
    letzte &&
    jetzt.getTime() - new Date(letzte.createdAt).getTime() <= TEXT_FENSTER_MIN * 60_000
  ) {
    if (istOhneText(text)) antwort = { text: zustimmungsFrage(false), art: "ohne-text" };
    // Eine Frage an den Coach ist kein Bewertungstext — sie geht an den Coach,
    // und die Frage nach dem Satz bleibt offen.
    else if (/\?\s*$/.test(text) || !/[a-zäöüß]{2}/i.test(text)) return null;
    else {
      if (!(await speichereText(b.id, userId, text.slice(0, TEXT_MAX), jetzt))) return null;
      antwort = { text: zustimmungsFrage(true), art: "text" };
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
  if (antwort.art === "zustimmung") {
    try {
      const { meldeWennBereit } = await import("./bewertungFreigabe");
      await meldeWennBereit(b.id, jetzt);
    } catch (err) {
      console.error(`Bewertung ${b.id}: Meldung an den Inhaber fehlgeschlagen — der Takt holt sie nach:`, err);
    }
  }
  return antwort;
}
