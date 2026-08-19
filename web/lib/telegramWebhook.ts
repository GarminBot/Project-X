// Echtheitspruefung fuer den Telegram-Webhook.
//
// ── DAS LOCH ───────────────────────────────────────────────────────────────
// Die Pruefung fiel OFFEN aus, wenn TELEGRAM_WEBHOOK_SECRET nicht gesetzt war
// — und es war nicht gesetzt. Wer die Adresse kennt, konnte damit eine
// Nachricht im Namen eines verknuepften Athleten faelschen. Der Coach fuehrt
// daraufhin WERKZEUGE aus (Trainings aendern oder loeschen, Gedaechtnis
// loeschen, Mahlzeiten erfassen) und antwortet mit dem vollen
// Gesundheitskontext. Die Chat-ID ist eine Zahl, kein Geheimnis.
//
// Die Begruendung fuer die offene Vorgabe war nachvollziehbar: streng zu
// pruefen haette Telegram ab dem naechsten Deploy sofort tot gemacht, bis
// jemand setWebhook mit dem Geheimnis neu aufruft. Genau das loest diese Datei
// anders auf.
//
// ── DER WEG HIER ───────────────────────────────────────────────────────────
// 1. Das Geheimnis wird ABGELEITET, nicht konfiguriert: aus SESSION_SECRET,
//    das ohnehin gesetzt sein MUSS (sonst laeuft gar keine Anmeldung). Damit
//    gibt es immer eins, und niemand muss eine weitere Variable pflegen. Ein
//    ausdrueckliches TELEGRAM_WEBHOOK_SECRET gewinnt weiterhin, falls jemand
//    es lieber selbst setzt.
// 2. Streng geprueft wird erst, wenn der Webhook nachweislich MIT dem
//    Geheimnis registriert wurde — das vermerkt die Registrierung selbst
//    (lib/adminActions.ts, Knopf auf /admin). Bis dahin gilt der bisherige,
//    offene Zustand, aber sichtbar statt stillschweigend.
//
// So bricht nichts beim Deploy, und ein einziger Klick schliesst das Loch
// dauerhaft.
import { createHmac } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { engineSettings } from "@/db/schema";

/** Zeile in engine_settings, in der der Registrierungs-Stand liegt. */
export const TELEGRAM_SETTINGS_ID = "telegram";

export function telegramWebhookGeheimnis(): string {
  const ausdruecklich = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (ausdruecklich) return ausdruecklich;
  const basis = process.env.SESSION_SECRET;
  if (!basis) return "";
  // Telegram erlaubt 1-256 Zeichen aus A-Z, a-z, 0-9, _ und -.
  return createHmac("sha256", basis).update("telegram-webhook").digest("hex");
}

/** Wurde der Webhook schon mit dem Geheimnis registriert? */
export async function webhookIstGesichert(): Promise<boolean> {
  try {
    const [row] = await db.select().from(engineSettings).where(eq(engineSettings.id, TELEGRAM_SETTINGS_ID)).limit(1);
    return (row?.settings as { gesichert?: boolean } | undefined)?.gesichert === true;
  } catch {
    // Tabelle noch nicht migriert oder Datenbank kurz weg: dann gilt der
    // bisherige Zustand. Ein Datenbankproblem darf Telegram nicht abschalten.
    return false;
  }
}

export async function merkeWebhookGesichert(): Promise<void> {
  await db
    .insert(engineSettings)
    // `as never` wie bei der Modellwahl-Zeile: die Spalte ist auf
    // EngineSettings typisiert, haelt aber mehrere Zeilen mit
    // unterschiedlichem Inhalt (siehe MODELL_SETTINGS_ID).
    .values({ id: TELEGRAM_SETTINGS_ID, settings: { gesichert: true } as never, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: engineSettings.id,
      set: { settings: { gesichert: true } as never, updatedAt: new Date() },
    });
}

/**
 * Ist der Aufruf echt?
 *
 * Streng, sobald der Webhook mit Geheimnis registriert wurde. Vorher offen —
 * aber mit einer Logzeile, die sagt, was zu tun ist.
 */
export async function istEchterTelegramAufruf(req: Request): Promise<boolean> {
  const erwartet = telegramWebhookGeheimnis();
  const mitgeschickt = req.headers.get("x-telegram-bot-api-secret-token");
  if (erwartet && mitgeschickt === erwartet) return true;

  if (await webhookIstGesichert()) return false;

  console.warn(
    "Telegram-Webhook OHNE Geheimnis erreichbar — auf /admin einmal 'Telegram-Webhook sichern' klicken. " +
      "Bis dahin kann jeder, der die Adresse kennt, Nachrichten im Namen eines Athleten faelschen.",
  );
  return true;
}
