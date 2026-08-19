// Produktions-Weg für Telegram: Telegram ruft diese URL bei jeder Nachricht
// auf (kein Dauerprozess nötig, funktioniert auf jedem Next.js-Host inkl.
// Vercel). Einmalig nach dem Hosten registrieren:
//   curl "https://api.telegram.org/bot<TOKEN>/setWebhook?url=<APP_URL>/api/telegram/webhook"

import { after } from "next/server";
import { handleTelegramUpdate, sendMessage, type TgUpdate } from "@/lib/telegram";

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
export const maxDuration = 120;

/**
 * Telegrams eigener Webhook-Schutz.
 *
 * WARUM DAS NOETIG IST: Diese Route war vollstaendig ungeschuetzt. Wer die
 * Adresse kennt, konnte eine Nachricht im Namen eines verknuepften Athleten
 * faelschen — und der Coach fuehrt daraufhin WERKZEUGE aus: Trainings aendern
 * oder loeschen (edit_planned_workouts), Gedaechtnis-Eintraege loeschen
 * (manage_memory), Mahlzeiten erfassen. Dazu kostet jeder gefaelschte Aufruf
 * einen bezahlten Modellaufruf. Die Chat-ID ist eine Zahl, kein Geheimnis.
 *
 * Telegram sieht dafuer `secret_token` bei setWebhook vor und schickt den Wert
 * danach bei JEDEM Aufruf im Header `X-Telegram-Bot-Api-Secret-Token`.
 *
 * BEWUSST NICHT ERZWUNGEN, solange die Variable fehlt: sonst waere Telegram
 * ab dem naechsten Deploy sofort tot, bis der Webhook neu registriert ist.
 * Ist sie gesetzt, wird streng geprueft. Einrichtung siehe DEPLOYMENT.md.
 */
function istEchterTelegramAufruf(req: Request): boolean {
  const erwartet = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!erwartet) {
    console.warn(
      "Telegram-Webhook OHNE Geheimnis erreichbar — TELEGRAM_WEBHOOK_SECRET setzen und setWebhook mit secret_token erneut aufrufen (siehe DEPLOYMENT.md).",
    );
    return true;
  }
  return req.headers.get("x-telegram-bot-api-secret-token") === erwartet;
}

export async function POST(req: Request) {
  if (!istEchterTelegramAufruf(req)) {
    // Bewusst 401 und keine Antwort an irgendeinen Chat: ein gefaelschter
    // Aufruf darf weder etwas ausloesen noch dem Absender verraten, ob eine
    // Chat-ID existiert.
    return new Response("unauthorized", { status: 401 });
  }
  const update = (await req.json()) as TgUpdate;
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
      const chatId = update.message?.chat.id;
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
