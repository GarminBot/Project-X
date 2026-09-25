// Produktions-Weg für Telegram: Telegram ruft diese URL bei jeder Nachricht
// auf (kein Dauerprozess nötig, funktioniert auf jedem Next.js-Host inkl.
// Vercel). Einmalig nach dem Hosten registrieren:
//   curl "https://api.telegram.org/bot<TOKEN>/setWebhook?url=<APP_URL>/api/telegram/webhook"

import { after } from "next/server";
import { handleTelegramUpdate, sendMessage, type TgUpdate } from "@/lib/telegram";
// Die Pruefung liegt in lib/telegramWebhook.ts — sie braucht die Datenbank
// (Registrierungs-Stand) und wird auch von der Admin-Aktion genutzt.
import { istEchterTelegramAufruf } from "@/lib/telegramWebhook";
import { beanspruecheUpdate } from "@/lib/repo";

export const runtime = "nodejs";
// ── 120 STATT 60, UND DIE ANTWORT GEHT VORHER RAUS ──────────────────────────
//
// Gemessen: erfolgreiche Chat-Aufrufe brauchen 17.3–24.9 s, die tatsaechliche
// Frist lag aber bei (60_000 − 8_000) / 2 ≈ 25 s — also mitten in der normalen
// Antwortdauer. 15 von 25 Aufrufen liefen deshalb in den Abbruch, und der
// Athlet las statt einer Antwort eine Entschuldigung. An OPENROUTER_FRIST_MS zu
// drehen half nicht: fristMs nimmt das Minimum aus beidem, und die 25 s waren
// die kleinere Zahl.
//
// Mehr Gesamtzeit allein waere allerdings gefaehrlich gewesen: Telegram
// wiederholt ein Update, solange die Antwort ausbleibt — bei 120 s Bearbeitung
// waere dieselbe Nachricht mehrfach verarbeitet worden, und `update_id` wird
// nirgends zur Entdopplung genutzt. Deshalb geht die 200 jetzt SOFORT raus und
// die Arbeit laeuft in after(). Telegram sieht eine schnelle Antwort, der
// Athlet bekommt die volle Zeit.
export const maxDuration = 300;

export async function POST(req: Request) {
  if (!(await istEchterTelegramAufruf(req))) {
    // Bewusst 401 und keine Antwort an irgendeinen Chat: ein gefaelschter
    // Aufruf darf weder etwas ausloesen noch dem Absender verraten, ob eine
    // Chat-ID existiert.
    return new Response("unauthorized", { status: 401 });
  }
  const update = (await req.json()) as TgUpdate;

  // ── ENTDOPPLUNG ─────────────────────────────────────────────────────────
  //
  // Der Kommentar oben nennt genau diese Luecke: `update_id` wird nirgends
  // zur Entdopplung genutzt. Seit die Arbeit in after() laeuft, ist das
  // Fenster klein, aber nicht null — ein Cold Start oder ein Netzabbruch
  // nach dem Handler-Start reicht. Wiederholt Telegram dann, wird DIESELBE
  // Nachricht ein zweites Mal voll verarbeitet: zweiter bezahlter
  // Modellaufruf, zweite Antwort im Chat, und schreibende Werkzeuge feuern
  // doppelt (log_meal traegt die Mahlzeit zweimal ein).
  //
  // VOR after(), nicht darin: die Reservierung muss stehen, bevor der
  // Handler ueberhaupt anlaeuft.
  if (update.update_id != null && !(await beanspruecheUpdate("telegram", update.update_id))) {
    console.warn(`Telegram-Update ${update.update_id} war schon verarbeitet — uebersprungen.`);
    return new Response("ok");
  }
  // Die Verarbeitung laeuft NACH der Antwort: sie darf bis zu zwei
  // Modellaufrufe dauern, und solange Telegram wartet, wiederholt es das
  // Update. Die Antwort selbst haengt von nichts davon ab — sie war schon
  // vorher immer "ok".
  after(async () => {
    try {
      await handleTelegramUpdate(update);
    } catch (err) {
      console.error("Telegram-Webhook-Fehler:", err);
      // Nicht schweigend abbrechen: sonst bekaeme der Athlet bei einem Fehler
      // GAR KEINE Antwort und muesste raten, ob seine Nachricht angekommen ist
      // (live genau so passiert). Eine kurze Rückmeldung ist ehrlicher als
      // Stille — der eigentliche Fehler steht im Log.
      // Auch bei einem Tipp auf einen Knopf: der Chat steht dann an der Nachricht mit den Knoepfen.
      const chatId = update.message?.chat.id ?? update.callback_query?.message?.chat.id;
      if (chatId != null) {
        try {
          await sendMessage(chatId, "Da ist bei mir gerade etwas schiefgelaufen — deine Nachricht ist angekommen, aber ich konnte sie nicht verarbeiten. Schick sie mir bitte nochmal.");
        } catch (sendErr) {
          console.error("Telegram-Webhook: Fehlermeldung konnte nicht zugestellt werden:", sendErr);
        }
      }
    }
  });
  // Immer 200 zurückgeben, sonst wiederholt Telegram das Update endlos.
  return new Response("ok");
}
