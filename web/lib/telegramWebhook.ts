// Echtheitspruefung fuer den Telegram-Webhook.
//
// ── DAS LOCH ───────────────────────────────────────────────────────────────
// Die Pruefung fiel OFFEN aus, wenn TELEGRAM_WEBHOOK_SECRET nicht gesetzt war
// — und es war nicht gesetzt. Wer die Adresse kennt, konnte damit eine
// Nachricht im Namen eines verknuepften Athleten faelschen. Der Coach fuehrt
// daraufhin WERKZEUGE aus (Trainings aendern oder loeschen, Gedaechtnis
// loeschen) und antwortet mit dem vollen Gesundheitskontext. Die Chat-ID ist
// eine Zahl, kein Geheimnis.
//
// ── DER WEG HIER ───────────────────────────────────────────────────────────
// 1. Das Geheimnis wird ABGELEITET, nicht konfiguriert: aus SESSION_SECRET,
//    das ohnehin gesetzt sein MUSS. Ein ausdrueckliches
//    TELEGRAM_WEBHOOK_SECRET gewinnt weiterhin.
// 2. Scharf geschaltet wird von selbst, sobald das Geheimnis EINMAL korrekt
//    ankam — dann ist bewiesen, dass Telegram es kennt.
// 3. Solange das nicht der Fall ist, gilt der offene Zustand, und der Webhook
//    registriert sich selbst nach.
//
// ── UND DIE FALLE, DIE PUNKT 2 ZUERST EINGEBAUT HAT ────────────────────────
//
// Das automatische Scharfschalten hat einen Zustand geschaffen, den es vorher
// nur nach einem bewussten Klick gab — und damit eine Falle fuer JEDE
// Installation: aendert sich das Geheimnis spaeter (SESSION_SECRET rotiert,
// oder jemand setzt nachtraeglich ein ausdrueckliches
// TELEGRAM_WEBHOOK_SECRET), passt der Header nie wieder. Die strenge Pruefung
// stand VOR dem Selbstheilungs-Zweig, also war der unerreichbar: Telegram
// waere still und dauerhaft tot gewesen, mit 401 auf jedes Update und ohne
// Hinweis auf die Ursache.
//
// Deshalb merkt sich der Zustand jetzt einen FINGERABDRUCK des Geheimnisses.
// Passt er nicht mehr, wird nachregistriert — aber der Aufruf trotzdem
// ABGEWIESEN. Das ist der Unterschied zum offenen Zustand und der Grund,
// warum die Rotation kein Loch aufmacht: setWebhook ist idempotent, hat das
// Geheimnis nicht gewechselt, ist es ein No-op; hat es gewechselt, traegt der
// naechste Aufruf den neuen Header. Telegram wiederholt fehlgeschlagene
// Updates.
import { createHmac } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { engineSettings } from "@/db/schema";

/** Zeile in engine_settings, in der der Registrierungs-Stand liegt. */
export const TELEGRAM_SETTINGS_ID = "telegram";

/**
 * Mindestabstand zwischen zwei Selbst-Registrierungen.
 *
 * PERSISTIERT, nicht im Prozessspeicher: auf Vercel hat jede Invocation ihren
 * eigenen Speicher, eine Modul-Variable waere also wirkungslos. Ohne Drossel
 * loest JEDER unautorisierte Aufruf einen eigenen ausgehenden setWebhook aus —
 * ein Angreifer koennte damit Telegrams Drosselung ausloesen und die
 * Selbstheilung aktiv verhindern.
 */
const NACHREGISTRIER_ABSTAND_MS = 5 * 60 * 1000;

type TelegramZustand = {
  gesichert?: boolean;
  /** Fingerabdruck des Geheimnisses, mit dem registriert wurde. */
  fingerabdruck?: string;
  /** Zeitpunkt der letzten Selbst-Registrierung (ms seit Epoche). */
  letzterVersuch?: number;
};

export function telegramWebhookGeheimnis(): string {
  const ausdruecklich = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (ausdruecklich) return ausdruecklich;
  const basis = process.env.SESSION_SECRET;
  if (!basis) return "";
  // Telegram erlaubt 1-256 Zeichen aus A-Z, a-z, 0-9, _ und -.
  return createHmac("sha256", basis).update("telegram-webhook").digest("hex");
}

/**
 * Kurzer Fingerabdruck — NICHT das Geheimnis selbst.
 *
 * Er landet in der Datenbank; das Geheimnis soll dort nicht stehen, es ist aus
 * SESSION_SECRET ableitbar und damit so schuetzenswert wie dieses.
 */
export function geheimnisFingerabdruck(geheimnis: string): string {
  return createHmac("sha256", "telegram-fingerabdruck").update(geheimnis).digest("hex").slice(0, 16);
}

async function leseZustand(): Promise<TelegramZustand> {
  try {
    const [row] = await db.select().from(engineSettings).where(eq(engineSettings.id, TELEGRAM_SETTINGS_ID)).limit(1);
    return (row?.settings as TelegramZustand | undefined) ?? {};
  } catch {
    // Tabelle noch nicht migriert oder Datenbank kurz weg: dann gilt der
    // bisherige Zustand. Ein Datenbankproblem darf Telegram nicht abschalten.
    return {};
  }
}

async function schreibeZustand(patch: TelegramZustand): Promise<void> {
  const jetzt = await leseZustand();
  const neu = { ...jetzt, ...patch };
  await db
    .insert(engineSettings)
    // `as never` wie bei der Modellwahl-Zeile: die Spalte ist auf
    // EngineSettings typisiert, haelt aber mehrere Zeilen mit
    // unterschiedlichem Inhalt (siehe MODELL_SETTINGS_ID).
    .values({ id: TELEGRAM_SETTINGS_ID, settings: neu as never, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: engineSettings.id,
      set: { settings: neu as never, updatedAt: new Date() },
    });
}

/** Wurde der Webhook schon mit dem Geheimnis registriert? */
export async function webhookIstGesichert(): Promise<boolean> {
  return (await leseZustand()).gesichert === true;
}

export async function merkeWebhookGesichert(fingerabdruck?: string): Promise<void> {
  await schreibeZustand({ gesichert: true, ...(fingerabdruck ? { fingerabdruck } : {}) });
}

/**
 * Registriert den Webhook mit dem aktuellen Geheimnis — von selbst.
 *
 * setWebhook ist idempotent und wird mit DERSELBEN Adresse aufgerufen, die
 * ohnehin registriert ist; es kommt nur das Geheimnis dazu bzw. wird ersetzt.
 */
async function sichereWebhookSelbst(): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const geheimnis = telegramWebhookGeheimnis();
  if (!token || !geheimnis) return;
  const { publicAppUrl } = await import("./appUrl");
  const url = `${publicAppUrl()}/api/telegram/webhook`;
  if (url.includes("localhost") || url.includes("127.0.0.1")) return;

  // Drossel VOR dem Request und persistiert — siehe NACHREGISTRIER_ABSTAND_MS.
  // Der Zeitstempel wird auch dann geschrieben, wenn der Request scheitert:
  // sonst haemmert jeder folgende Aufruf erneut gegen einen Dienst, der gerade
  // nicht will.
  const zustand = await leseZustand();
  const letzter = zustand.letzterVersuch ?? 0;
  if (Date.now() - letzter < NACHREGISTRIER_ABSTAND_MS) return;
  await schreibeZustand({ letzterVersuch: Date.now() });

  const res = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ url, secret_token: geheimnis, allowed_updates: ["message"] }),
    signal: AbortSignal.timeout(10_000),
  });
  const j = (await res.json()) as { ok?: boolean; description?: string };
  if (!j.ok) throw new Error(j.description ?? "Telegram hat abgelehnt");
  console.warn(`Telegram-Webhook selbst nachregistriert (${url}) — ab dem naechsten Aufruf gilt das Geheimnis.`);
}

/**
 * Ist der Aufruf echt?
 *
 * Drei Faelle, und der mittlere ist der Grund fuer den Fingerabdruck.
 */
export async function istEchterTelegramAufruf(req: Request): Promise<boolean> {
  const erwartet = telegramWebhookGeheimnis();
  const mitgeschickt = req.headers.get("x-telegram-bot-api-secret-token");
  const abdruck = erwartet ? geheimnisFingerabdruck(erwartet) : "";
  const zustand = await leseZustand();

  // ── 1. HEADER STIMMT ────────────────────────────────────────────────────
  if (erwartet && mitgeschickt === erwartet) {
    // Damit ist bewiesen, dass Telegram genau DIESES Geheimnis kennt. Der
    // Fingerabdruck wird mitgeschrieben, auch wenn der Zustand schon
    // "gesichert" war: eine Zeile ohne Fingerabdruck stammt aus der Zeit vor
    // dieser Aenderung und kann eine spaetere Rotation sonst nicht erkennen.
    //
    // Ohne await: die Antwort an Telegram darf nicht auf einen Schreibvorgang
    // warten (Telegram wiederholt nach 2 s).
    if (zustand.gesichert !== true || zustand.fingerabdruck !== abdruck) {
      void merkeWebhookGesichert(abdruck)
        .then(() => console.warn("Telegram-Webhook scharf geschaltet: das Geheimnis kam korrekt an."))
        .catch((err) => console.error("Webhook-Zustand konnte nicht gemerkt werden:", err));
    }
    return true;
  }

  // ── 2. GESICHERT, ABER DER HEADER PASST NICHT ───────────────────────────
  if (zustand.gesichert === true) {
    // ABWEISEN — immer. Das ist der Sinn des gesicherten Zustands.
    //
    // Passt zusaetzlich der Fingerabdruck nicht mehr (oder fehlt er, weil die
    // Zeile aus der Zeit davor stammt), hat sich das Geheimnis moeglicherweise
    // geaendert. Dann wird im Hintergrund nachregistriert, OHNE den Aufruf
    // durchzulassen: Telegram wiederholt das Update, und die Wiederholung
    // traegt dann den neuen Header. Genau das war vorher unmoeglich — der
    // Kanal waere nach einer Rotation dauerhaft tot geblieben.
    if (abdruck && zustand.fingerabdruck !== abdruck) {
      console.warn(
        "Telegram-Webhook: Geheimnis passt nicht zum registrierten Stand — wird im Hintergrund nachregistriert.",
      );
      void sichereWebhookSelbst().catch((err) => console.error("Webhook-Nachregistrierung fehlgeschlagen:", err));
    }
    return false;
  }

  // ── 3. NOCH NIE GESICHERT ───────────────────────────────────────────────
  //
  // Der Webhook ist ohne Geheimnis registriert. Hier wird durchgelassen, sonst
  // waere Telegram bei einer frischen Installation tot, bis jemand eingreift —
  // und genau dieses Risiko war der Grund fuer die offene Vorgabe.
  //
  // EHRLICH ZUR FENSTERBREITE: das ist nicht "der eine Aufruf dazwischen".
  // Offen bleibt es, bis ein ECHTES Telegram-Update eintrifft und den Zustand
  // ueber Fall 1 scharf schaltet — nachts koennen das Stunden sein. Die
  // Drossel in sichereWebhookSelbst begrenzt dabei nur die ausgehenden
  // Requests, nicht die Fensterbreite.
  console.warn(
    "Telegram-Webhook OHNE Geheimnis erreichbar — er wird nachregistriert. Bis das naechste echte Update " +
      "eintrifft, kann jeder, der die Adresse kennt, Nachrichten im Namen eines Athleten faelschen.",
  );
  void sichereWebhookSelbst().catch((err) => console.error("Webhook-Nachregistrierung fehlgeschlagen:", err));
  return true;
}
