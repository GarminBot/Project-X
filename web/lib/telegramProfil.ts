// Das Profil des Telegram-Bots: Anzeigename, Befehlsmenues, Beschreibung und
// Kurztext.
//
// ── WARUM IM CODE ──────────────────────────────────────────────────────────
// Bis zum 24.09.2026 war im Code nur der Webhook gesetzt. Befehlsliste und
// Beschreibung haette jemand von Hand bei BotFather eintragen muessen — sie
// waren leer: wer den Bot oeffnete, sah keinen Satz dazu, was er tut, und
// beim Tippen von "/" keinen einzigen Befehl. Hier stehen die Texte
// versioniert neben dem Code, der die Befehle versteht, und der
// Hintergrund-Takt setzt sie, sobald sie sich aendern.
//
// Von Hand bei BotFather bleibt nur, was die Bot-API nicht kann: das
// Profilbild (/setuserpic) und Gruppen abschalten (/setjoingroups),
// RELEASE-CHECKLISTE.md, Abschnitt 4. Den Anzeigenamen setzt der Code seit
// dem 24.09.2026 selbst (Entscheid: „Sniixx Coach").
//
// ── ZWEI MENUES (25.09.2026) ────────────────────────────────────────────────
// Telegram zeigt je Chat das Menue mit dem engsten Geltungsbereich. Das
// allgemeine (BOT_BEFEHLE) sieht, wer noch NICHT verknuepft ist: /start und
// /link. Ein verknuepfter Chat bekommt sein eigenes (ATHLETEN_BEFEHLE, aus
// derselben Liste, die lib/engines/quickReply.ts beantwortet) — gesetzt beim
// Verknuepfen, nachgezogen vom Takt, entfernt beim Trennen. Vorher sahen alle
// sechs verknuepften Athleten nur /start, /link und /kalibrieren; /plan,
// /status und /hilfe verstand der Bot, aber sie standen nirgends.
//
// ── WIE OFT ────────────────────────────────────────────────────────────────
// Der Normalfall ist je Takt ein Lesezugriff auf engine_settings, einer auf
// die Telegram-Verbindungen und ein Vergleich von Fingerabdruecken — kein
// Netzaufruf. Nur wenn sich etwas geaendert hat, geht es an Telegram;
// scheitert es, wird hoechstens alle 30 Minuten (Profil) bzw. alle sechs
// Stunden (ein einzelner Chat) neu versucht. Nichts hier wirft: das Profil
// darf den Takt nicht aufhalten.
import { createHash } from "node:crypto";
import { and, eq, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { connections, engineSettings } from "@/db/schema";
import { KURZBEFEHLE } from "./engines/quickReply";

/** Zeile in engine_settings mit dem zuletzt gesetzten Stand. */
export const BOT_PROFIL_SETTINGS_ID = "telegram-profil";

/** Hoechstens so oft ein neuer Versuch, wenn Telegram ablehnt. */
export const BOT_PROFIL_WIEDERHOLUNG_MS = 30 * 60 * 1000;

/**
 * Der Name ueber jedem Chat (Telegram: hoechstens 64 Zeichen). Derselbe Name
 * wie im Google-Branding und bei Stripe; „Sniixx" allein bleibt Domain und
 * Kurzname der App. Der Benutzername (@…) laesst sich nicht aendern.
 */
export const BOT_NAME = "Sniixx Coach";

/**
 * Das Menue VOR dem Verknuepfen — was lib/telegram.ts selbst beantwortet.
 * tests/telegramProfil.test.mjs haelt beide gleich.
 */
export const BOT_BEFEHLE: readonly { command: string; description: string }[] = [
  { command: "start", description: "Starten oder das Konto verknüpfen" },
  { command: "link", description: "Konto mit einem Code verknüpfen: /link CODE" },
];

/** Das Menue eines verknuepften Chats — die Kurzbefehle aus lib/engines/quickReply.ts. */
export const ATHLETEN_BEFEHLE: readonly { command: string; description: string }[] = KURZBEFEHLE.map((b) => ({
  command: b.befehl,
  description: b.menue,
}));

/** Steht im leeren Chat, bevor jemand etwas schreibt (Telegram: hoechstens 512 Zeichen). */
export const BOT_BESCHREIBUNG =
  "Hier schreibt dir dein Sniixx-Coach: die Morgennachricht, die Rückmeldung nach dem Training, Antworten zu Plan und Ernährung — gern auch als Sprachnachricht oder Foto. Verknüpfen: in der App den Coach-Chat öffnen → „Telegram verknüpfen“. Datenschutz: https://sniixx.com/datenschutz";

/** Steht im Profil des Bots (Telegram: hoechstens 120 Zeichen). */
export const BOT_KURZBESCHREIBUNG = "Dein Trainingscoach von Sniixx: Plan, Rückmeldung und Ernährung im Chat. sniixx.com";

export function botProfilFingerabdruck(): string {
  return createHash("sha256")
    .update(JSON.stringify([BOT_NAME, BOT_BEFEHLE, BOT_BESCHREIBUNG, BOT_KURZBESCHREIBUNG]))
    .digest("hex")
    .slice(0, 16);
}

/** Stand des Menues eines verknuepften Chats — steht in connections.meta.befehle. */
export function chatBefehleFingerabdruck(): string {
  return createHash("sha256").update(JSON.stringify(ATHLETEN_BEFEHLE)).digest("hex").slice(0, 16);
}

type Zustand = { fingerabdruck?: string; versuchtAm?: string; versuchtFuer?: string; fehler?: string };

export type ProfilLage =
  | { art: "uebersprungen"; grund: string }
  | { art: "unveraendert" }
  | { art: "gesetzt" }
  | { art: "fehlgeschlagen"; grund: string };

async function leseZustand(): Promise<Zustand | null> {
  try {
    const [row] = await db.select().from(engineSettings).where(eq(engineSettings.id, BOT_PROFIL_SETTINGS_ID)).limit(1);
    return (row?.settings as Zustand | undefined) ?? {};
  } catch {
    return null;
  }
}

async function schreibeZustand(z: Zustand): Promise<void> {
  await db
    .insert(engineSettings)
    // `as never` wie bei den anderen Zeilen: die Spalte ist auf
    // EngineSettings typisiert, haelt aber mehrere Zeilen mit eigenem Inhalt.
    .values({ id: BOT_PROFIL_SETTINGS_ID, settings: z as never, updatedAt: new Date() })
    .onConflictDoUpdate({ target: engineSettings.id, set: { settings: z as never, updatedAt: new Date() } });
}

/** Ein Aufruf an die Bot-API. Leer bei Erfolg, sonst der Grund. Wirft nie. */
async function telegramAufruf(token: string, methode: string, rumpf: unknown): Promise<string> {
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${methode}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(rumpf),
      signal: AbortSignal.timeout(10_000),
    });
    const daten = (await res.json().catch(() => null)) as { ok?: boolean; description?: string } | null;
    return daten?.ok ? "" : (daten?.description ?? `HTTP ${res.status}`);
  } catch (err) {
    return err instanceof Error ? err.message : "nicht erreichbar";
  }
}

/** Setzt das Profil, wenn es sich seit dem letzten Mal geaendert hat. Wirft nie. */
export async function pflegeBotProfil(jetzt: Date = new Date()): Promise<ProfilLage> {
  try {
    const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
    if (!token) return { art: "uebersprungen", grund: "kein TELEGRAM_BOT_TOKEN" };
    const zustand = await leseZustand();
    if (zustand === null) return { art: "uebersprungen", grund: "Datenbank nicht erreichbar" };
    const soll = botProfilFingerabdruck();
    if (zustand.fingerabdruck === soll) return { art: "unveraendert" };
    if (
      zustand.versuchtFuer === soll &&
      zustand.versuchtAm &&
      jetzt.getTime() - Date.parse(zustand.versuchtAm) < BOT_PROFIL_WIEDERHOLUNG_MS
    ) {
      return { art: "uebersprungen", grund: `letzter Versuch vor weniger als 30 Minuten gescheitert (${zustand.fehler ?? "unbekannt"})` };
    }
    // Den Versuch VOR den Aufrufen festhalten: laufen zwei Takte gleichzeitig,
    // ruft trotzdem nur einer Telegram, statt beide.
    await schreibeZustand({ ...zustand, versuchtAm: jetzt.toISOString(), versuchtFuer: soll });

    const aufrufe: [string, unknown][] = [
      // Ohne Geltungsbereich: gilt fuer jeden Chat ohne eigenes Menue, also
      // fuer alle, die noch nicht verknuepft sind.
      ["setMyCommands", { commands: BOT_BEFEHLE }],
      ["setMyDescription", { description: BOT_BESCHREIBUNG }],
      ["setMyShortDescription", { short_description: BOT_KURZBESCHREIBUNG }],
      // Zuletzt: Telegram drosselt Namensaenderungen strenger als die Texte.
      // Scheitert dieser Aufruf, sind die drei davor trotzdem gesetzt, und der
      // naechste Versuch nach 30 Minuten setzt sie ohne Schaden noch einmal.
      ["setMyName", { name: BOT_NAME }],
    ];
    for (const [methode, rumpf] of aufrufe) {
      const grund = await telegramAufruf(token, methode, rumpf);
      if (grund) {
        await schreibeZustand({ ...zustand, versuchtAm: jetzt.toISOString(), versuchtFuer: soll, fehler: `${methode}: ${grund}` });
        return { art: "fehlgeschlagen", grund: `${methode}: ${grund}` };
      }
    }
    await schreibeZustand({ fingerabdruck: soll });
    return { art: "gesetzt" };
  } catch (err) {
    return { art: "fehlgeschlagen", grund: err instanceof Error ? err.message : "unbekannt" };
  }
}

// ── DAS MENUE EINES VERKNUEPFTEN CHATS ───────────────────────────────────────

/** Hoechstens so viele Chats je Takt — der Rest folgt im naechsten. */
export const CHAT_BEFEHLE_JE_TAKT = 20;

/** Ein Chat, bei dem Telegram abgelehnt hat (z.B. Bot blockiert), wird erst nach so langer Pause wieder versucht. */
export const CHAT_BEFEHLE_WIEDERHOLUNG_MS = 6 * 60 * 60 * 1000;

type ChatMeta = { befehle?: string; befehleVersuch?: { fuer: string; am: string; fehler: string } };

/** Nur dieser eine Chat: das Menue des verknuepften Athleten. Leer bei Erfolg, sonst der Grund. Wirft nie. */
export async function setzeChatBefehle(chatId: string | number): Promise<string> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) return "kein TELEGRAM_BOT_TOKEN";
  return telegramAufruf(token, "setMyCommands", { commands: ATHLETEN_BEFEHLE, scope: { type: "chat", chat_id: Number(chatId) } });
}

/** Beim Trennen: das eigene Menue weg — der Chat sieht wieder /start und /link. Wirft nie. */
export async function entferneChatBefehle(chatId: string | number): Promise<string> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) return "kein TELEGRAM_BOT_TOKEN";
  return telegramAufruf(token, "deleteMyCommands", { scope: { type: "chat", chat_id: Number(chatId) } });
}

/** Einen Teil in connections.meta ergaenzen, ohne den Rest (chatId) anzufassen. */
async function ergaenzeMeta(verbindungId: string, teil: ChatMeta): Promise<void> {
  await db
    .update(connections)
    .set({ meta: sql`coalesce(${connections.meta}, '{}'::jsonb) || ${JSON.stringify(teil)}::jsonb` })
    .where(eq(connections.id, verbindungId));
}

/**
 * Setzt das Menue gleich nach dem Verknuepfen und merkt sich den Stand, damit
 * der Takt es nicht noch einmal setzt. Scheitert es, holt der Takt es nach.
 */
export async function chatBefehleNachVerknuepfen(userId: string, chatId: string | number): Promise<void> {
  try {
    const grund = await setzeChatBefehle(chatId);
    if (grund) return;
    const [v] = await db
      .select({ id: connections.id })
      .from(connections)
      .where(and(eq(connections.userId, userId), eq(connections.provider, "telegram"), eq(connections.externalId, String(chatId))))
      .limit(1);
    if (v) await ergaenzeMeta(v.id, { befehle: chatBefehleFingerabdruck() });
  } catch (err) {
    console.warn("Telegram-Menue nach dem Verknuepfen nicht gesetzt:", err instanceof Error ? err.message : err);
  }
}

/** `grund` nur, wenn der Durchgang selbst scheiterte (Datenbank) — nicht bei einzelnen Chats. */
export type ChatBefehleLage = { gesetzt: number; fehlgeschlagen: number; offen: number; grund?: string };

/**
 * Bringt das Menue jedes verknuepften Telegram-Chats auf den Stand von
 * ATHLETEN_BEFEHLE — auch die Chats, die schon vor dem 25.09.2026 verknuepft
 * waren. Der Normalfall ist eine Abfrage ohne Netzaufruf. Wirft nie.
 */
export async function pflegeChatBefehle(jetzt: Date = new Date()): Promise<ChatBefehleLage> {
  try {
    // Ohne Token (lokal) gibt es nichts zu tun — und nichts zu melden.
    if (!process.env.TELEGRAM_BOT_TOKEN?.trim()) return { gesetzt: 0, fehlgeschlagen: 0, offen: 0 };
    const soll = chatBefehleFingerabdruck();
    const zeilen = await db
      .select({ id: connections.id, externalId: connections.externalId, meta: connections.meta })
      .from(connections)
      .where(and(eq(connections.provider, "telegram"), isNotNull(connections.externalId)));
    const faellig = zeilen.filter((z) => {
      const m = (z.meta ?? {}) as ChatMeta;
      if (m.befehle === soll) return false;
      const v = m.befehleVersuch;
      return !(v && v.fuer === soll && jetzt.getTime() - Date.parse(v.am) < CHAT_BEFEHLE_WIEDERHOLUNG_MS);
    });
    let gesetzt = 0;
    let fehlgeschlagen = 0;
    for (const z of faellig.slice(0, CHAT_BEFEHLE_JE_TAKT)) {
      const grund = await setzeChatBefehle(z.externalId!);
      if (grund) {
        fehlgeschlagen++;
        await ergaenzeMeta(z.id, { befehleVersuch: { fuer: soll, am: jetzt.toISOString(), fehler: grund.slice(0, 200) } });
      } else {
        gesetzt++;
        await ergaenzeMeta(z.id, { befehle: soll });
      }
    }
    return { gesetzt, fehlgeschlagen, offen: Math.max(0, faellig.length - CHAT_BEFEHLE_JE_TAKT) };
  } catch (err) {
    return { gesetzt: 0, fehlgeschlagen: 0, offen: 0, grund: err instanceof Error ? err.message : "unbekannt" };
  }
}
