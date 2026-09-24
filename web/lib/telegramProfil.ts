// Das Profil des Telegram-Bots: Anzeigename, Befehlsliste, Beschreibung und
// Kurztext.
//
// ── WARUM IM CODE ──────────────────────────────────────────────────────────
// Bis zum 24.09.2026 war im Code nur der Webhook gesetzt. Befehlsliste und
// Beschreibung haette jemand von Hand bei BotFather eintragen muessen — sie
// waren leer: wer den Bot oeffnete, sah keinen Satz dazu, was er tut, und
// beim Tippen von "/" keinen einzigen Befehl. Hier stehen die Texte
// versioniert neben dem Code, der die Befehle versteht (lib/telegram.ts), und
// der Hintergrund-Takt setzt sie, sobald sie sich aendern.
//
// Von Hand bei BotFather bleibt nur, was die Bot-API nicht kann: das
// Profilbild (/setuserpic) und Gruppen abschalten (/setjoingroups),
// RELEASE-CHECKLISTE.md, Abschnitt 4. Den Anzeigenamen setzt der Code seit
// dem 24.09.2026 selbst (Entscheid: „Sniixx Coach").
//
// ── WIE OFT ────────────────────────────────────────────────────────────────
// Der Normalfall ist EIN Lesezugriff auf engine_settings und ein Vergleich
// von Fingerabdruecken — kein Netzaufruf. Nur wenn sich die Texte geaendert
// haben, gehen vier Aufrufe an Telegram; scheitert einer, wird hoechstens
// alle 30 Minuten neu versucht. Die Funktion wirft nie: das Profil darf den
// Takt nicht aufhalten.
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { engineSettings } from "@/db/schema";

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

/** Die Befehle, die lib/telegram.ts versteht — tests/telegramProfil.test.mjs haelt beide gleich. */
export const BOT_BEFEHLE: readonly { command: string; description: string }[] = [
  { command: "start", description: "Starten oder das Konto verknüpfen" },
  { command: "link", description: "Konto mit einem Code verknüpfen: /link CODE" },
  { command: "kalibrieren", description: "Referenzmass für Essensfotos zurücksetzen" },
];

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
      ["setMyCommands", { commands: BOT_BEFEHLE }],
      ["setMyDescription", { description: BOT_BESCHREIBUNG }],
      ["setMyShortDescription", { short_description: BOT_KURZBESCHREIBUNG }],
      // Zuletzt: Telegram drosselt Namensaenderungen strenger als die Texte.
      // Scheitert dieser Aufruf, sind die drei davor trotzdem gesetzt, und der
      // naechste Versuch nach 30 Minuten setzt sie ohne Schaden noch einmal.
      ["setMyName", { name: BOT_NAME }],
    ];
    for (const [methode, rumpf] of aufrufe) {
      let grund = "";
      try {
        const res = await fetch(`https://api.telegram.org/bot${token}/${methode}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(rumpf),
          signal: AbortSignal.timeout(10_000),
        });
        const daten = (await res.json().catch(() => null)) as { ok?: boolean; description?: string } | null;
        if (!daten?.ok) grund = daten?.description ?? `HTTP ${res.status}`;
      } catch (err) {
        grund = err instanceof Error ? err.message : "nicht erreichbar";
      }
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
