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
import {
  entscheideNachAbfrage as entscheideNachAbfrageAllgemein,
  entscheideVorab as entscheideVorabAllgemein,
  type Lage,
} from "./registrierungsEntscheid";

/** Zeile in engine_settings, in der der Registrierungs-Stand liegt. */
export const TELEGRAM_SETTINGS_ID = "telegram";

/**
 * Was Telegram uns schicken soll: Nachrichten und — seit dem 25.09.2026 —
 * Tipps auf die Knoepfe unter unseren Nachrichten (lib/telegramTasten.ts).
 *
 * EINE Liste fuer alle drei Registrierungen (Selbstheilung, Adresspruefung,
 * Knopf auf /admin). Und sie steht mit im gemerkten Stand: aendert sie sich,
 * gilt die Registrierung als unbestaetigt und der naechste Takt setzt sie neu.
 * Ohne das bliebe eine reine Code-Aenderung wirkungslos — die Pruefung
 * verglich nur die Adresse, und die war ja dieselbe.
 */
export const TELEGRAM_UPDATES = ["message", "callback_query"] as const;
const UPDATES_KENNUNG = TELEGRAM_UPDATES.join(",");

/**
 * Deckt das, was Telegram gemeldet hat, alle unsere Arten ab? Fehlt die
 * Angabe oder ist sie leer, gilt Telegrams Vorgabe: alles ausser
 * chat_member und Reaktionen — also auch callback_query.
 */
export function abonniertAlles(liste: readonly string[] | undefined): boolean {
  if (!liste || liste.length === 0) return true;
  return TELEGRAM_UPDATES.every((t) => liste.includes(t));
}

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
  /**
   * Die Adresse, die zuletzt bei Telegram registriert wurde.
   *
   * Damit laesst sich ein Domainwechsel ohne einen einzigen Netzaufruf
   * erkennen: passt sie noch zu publicAppUrl(), ist nichts zu tun.
   */
  registrierteUrl?: string;
  /**
   * Welche Update-Arten mit dieser Adresse registriert wurden
   * (TELEGRAM_UPDATES, mit Komma verbunden). Fehlt die Angabe oder weicht sie
   * ab, gilt die Adresse als unbestaetigt — siehe TELEGRAM_UPDATES.
   */
  registrierteUpdates?: string;
  /** Zeitpunkt der letzten Abfrage bei Telegram (ms seit Epoche). */
  letzteAbfrage?: number;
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

export async function merkeWebhookGesichert(fingerabdruck?: string, registrierteUrl?: string): Promise<void> {
  await schreibeZustand({
    gesichert: true,
    ...(fingerabdruck ? { fingerabdruck } : {}),
    // Jede Registrierung hier setzt TELEGRAM_UPDATES — also gehoert die
    // Kennung zur Adresse dazu.
    ...(registrierteUrl ? { registrierteUrl, registrierteUpdates: UPDATES_KENNUNG } : {}),
  });
}

/** Die Adresse, unter der Telegram uns erreichen soll. An EINER Stelle. */
export async function webhookAdresse(): Promise<string> {
  const { publicAppUrl } = await import("./appUrl");
  return `${publicAppUrl()}/api/telegram/webhook`;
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
    body: JSON.stringify({ url, secret_token: geheimnis, allowed_updates: [...TELEGRAM_UPDATES] }),
    signal: AbortSignal.timeout(10_000),
  });
  const j = (await res.json()) as { ok?: boolean; description?: string };
  if (!j.ok) throw new Error(j.description ?? "Telegram hat abgelehnt");
  // Die Adresse mitschreiben, nicht nur den Zeitstempel: nur so erkennt
  // pruefeWebhookAdresse() spaeter einen Domainwechsel, ohne Telegram zu
  // fragen.
  await schreibeZustand({ registrierteUrl: url, registrierteUpdates: UPDATES_KENNUNG });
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

// ── WAS TELEGRAM WIRKLICH HAT ──────────────────────────────────────────────
//
// Der Zustand oben sagt nur, was WIR zuletzt getan haben. Was Telegram
// tatsaechlich gespeichert hat, weiss nur Telegram — und genau diese Luecke
// hat einen Ausfall verdeckt: nach dem Wechsel auf eine eigene Domain zeigte
// die registrierte Adresse weiter auf die alte, Vercel antwortete dort mit
// einer 308-Weiterleitung, und Telegram folgt bei einem Webhook keiner
// Weiterleitung. Auf /admin stand die ganze Zeit "gesichert ✓".

/** Was getWebhookInfo liefert — nur die Felder, die hier gebraucht werden. */
export type WebhookInfo = {
  url: string;
  pending_update_count: number;
  /** Die abonnierten Update-Arten — fehlt, wenn Telegrams Vorgabe gilt. */
  allowed_updates?: string[];
  last_error_date?: number;
  last_error_message?: string;
};

/**
 * Fragt Telegram, welche Adresse dort registriert ist.
 *
 * Gibt `null` zurueck, wenn kein Token gesetzt ist oder Telegram nicht
 * antwortet — der Aufrufer soll daran nicht scheitern, das hier ist eine
 * Diagnose.
 */
export async function holeWebhookInfo(): Promise<WebhookInfo | null> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return null;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/getWebhookInfo`, {
      signal: AbortSignal.timeout(10_000),
    });
    const j = (await res.json()) as { ok?: boolean; result?: WebhookInfo };
    if (!j.ok || !j.result) return null;
    return j.result;
  } catch {
    return null;
  }
}

/** Mindestabstand zwischen zwei Abfragen bei Telegram. */
export { ABFRAGE_ABSTAND_MS } from "./registrierungsEntscheid";

export type AdressPruefung = Lage;

/**
 * Die Entscheidung VOR dem Netzaufruf — rein, damit sie pruefbar ist.
 *
 * Die eigentliche Regel steht seit dem 07.09.2026 EINMAL in
 * lib/registrierungsEntscheid.ts, weil Strava dieselbe braucht
 * (lib/stravaRegistrierung.ts). Hier bleibt nur die Telegram-Uebersetzung:
 * was fehlen kann, und wie es heisst.
 */
export function entscheideVorab(a: {
  token: boolean;
  geheimnis: boolean;
  erwartet: string;
  gemerkt?: string;
  letzteAbfrage?: number;
  jetzt: number;
}): { art: "uebersprungen"; grund: string } | { art: "unveraendert" } | { art: "fragen" } {
  return entscheideVorabAllgemein({
    fehlt: !a.token ? "kein TELEGRAM_BOT_TOKEN" : !a.geheimnis ? "kein Geheimnis ableitbar" : null,
    erwartet: a.erwartet,
    gemerkt: a.gemerkt,
    letzteAbfrage: a.letzteAbfrage,
    jetzt: a.jetzt,
  });
}

/** Die Entscheidung NACH der Abfrage — ebenfalls rein. */
export function entscheideNachAbfrage(
  erwartet: string,
  registriert: string | null,
): { art: "fehlgeschlagen"; grund: string } | { art: "bestaetigt" } | { art: "registrieren"; alt: string } {
  return entscheideNachAbfrageAllgemein(erwartet, registriert, "Telegram");
}

/**
 * Zieht die registrierte Adresse nach, wenn sich die eigene geaendert hat.
 *
 * ── WARUM DAS NICHT AM WEBHOOK HAENGEN DARF ──────────────────────────────
 *
 * Alle bisherigen Selbstheilungs-Pfade starten in istEchterTelegramAufruf(),
 * also bei einem EINGEHENDEN Update. Zeigt die registrierte Adresse ins Leere,
 * kommt nie eines an — und damit ist die Selbstheilung genau dann
 * unerreichbar, wenn sie gebraucht wird. Nach dem Wechsel auf eine eigene
 * Domain war der Kanal deshalb dauerhaft tot: Telegram schickte weiter an die
 * alte Adresse, Vercel antwortete dort mit einer 308-Weiterleitung, und
 * Telegram folgt bei einem Webhook keiner Weiterleitung.
 *
 * Diese Pruefung laeuft stattdessen im Hintergrund-Takt und braucht kein
 * eingehendes Update.
 */
export async function pruefeWebhookAdresse(): Promise<AdressPruefung> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const geheimnis = telegramWebhookGeheimnis();
  const erwartet = await webhookAdresse();
  const zustand = await leseZustand();

  const vorab = entscheideVorab({
    token: Boolean(token),
    geheimnis: Boolean(geheimnis),
    erwartet,
    // Die Adresse gilt nur als gemerkt, wenn sie mit UNSEREN Update-Arten
    // registriert wurde. Sonst wird gefragt — so kam callback_query nach dem
    // 25.09.2026 von selbst dazu, ohne dass jemand auf /admin klicken musste.
    gemerkt: zustand.registrierteUpdates === UPDATES_KENNUNG ? zustand.registrierteUrl : undefined,
    letzteAbfrage: zustand.letzteAbfrage,
    jetzt: Date.now(),
  });
  if (vorab.art !== "fragen") return vorab;

  // Den Zeitstempel VOR der Abfrage schreiben: sonst haemmert jeder folgende
  // Tick erneut gegen einen Dienst, der gerade nicht antwortet.
  await schreibeZustand({ letzteAbfrage: Date.now() });

  const info = await holeWebhookInfo();
  const danach = entscheideNachAbfrage(erwartet, info ? info.url : null);
  if (danach.art === "fehlgeschlagen") return danach;
  if (danach.art === "bestaetigt" && abonniertAlles(info?.allowed_updates)) {
    await schreibeZustand({ registrierteUrl: erwartet, registrierteUpdates: UPDATES_KENNUNG });
    return { art: "bestaetigt", url: erwartet };
  }
  // Richtige Adresse, aber ohne unsere Update-Arten: dieselbe Adresse neu setzen.
  const alt =
    danach.art === "registrieren" ? danach.alt : `${erwartet} (nur ${(info?.allowed_updates ?? []).join(", ") || "?"})`;

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: erwartet, secret_token: geheimnis, allowed_updates: [...TELEGRAM_UPDATES] }),
      signal: AbortSignal.timeout(10_000),
    });
    const j = (await res.json()) as { ok?: boolean; description?: string };
    if (!j.ok) return { art: "fehlgeschlagen", grund: j.description ?? "Telegram hat abgelehnt" };
    // Fingerabdruck mitschreiben: die Registrierung traegt das aktuelle
    // Geheimnis, also darf der gesicherte Zustand nicht auf einen alten
    // Abdruck zeigen und dauernd nachregistrieren wollen.
    await merkeWebhookGesichert(geheimnisFingerabdruck(geheimnis), erwartet);
    console.warn(`Telegram-Webhook neu registriert: ${alt} -> ${erwartet} (${UPDATES_KENNUNG})`);
    return { art: "neu-registriert", alt, neu: erwartet };
  } catch (err) {
    return { art: "fehlgeschlagen", grund: err instanceof Error ? err.message : "unbekannt" };
  }
}
