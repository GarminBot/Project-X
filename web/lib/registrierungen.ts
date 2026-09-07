// Registrierungen, die beim Anbieter liegen und auf eine Adresse von uns zeigen.
//
// ── DIE REGEL ──────────────────────────────────────────────────────────────
//
// Jede Registrierung dieser Art gehoert AUS DEM HINTERGRUND-TAKT geprueft,
// nicht aus einem eingehenden Request. Der Grund ist beim Telegram-Ausfall
// nach dem Domainwechsel sichtbar geworden: alle Selbstheilungs-Pfade hingen
// an einem eingehenden Update — und genau das kam nicht mehr an, weil die
// registrierte Adresse ins Leere zeigte. Eine Pruefung, die auf den Anlass
// wartet, den sie heilen soll, kommt nie.
//
// Strava hatte bis hierher nur einen Knopf auf /verbindungen. Wer nicht
// klickte, erfuhr von einer toten Subscription nichts — die App holte
// Aktivitaeten dann eben erst im naechsten Hintergrund-Durchlauf, und der
// Unterschied ("sofort" gegen "in bis zu 10 Minuten") faellt niemandem auf.
//
// Neue Registrierung dieser Art? Hier eintragen. tests/registrierungen.test.mjs
// prueft, dass der Takt genau diese Liste abarbeitet.
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { engineSettings } from "@/db/schema";
import { lageText, type Lage } from "./registrierungsEntscheid";
import { pruefeStravaRegistrierung } from "./stravaRegistrierung";
import { pruefeWebhookAdresse, webhookAdresse } from "./telegramWebhook";
import { stravaCallbackUrl } from "./stravaWebhook";

export type RegistrierungsId = "telegram" | "strava";

export type Registrierung = {
  id: RegistrierungsId;
  name: string;
  /** Die Adresse, die beim Anbieter stehen soll. */
  erwartet: () => Promise<string>;
  /** Prueft und heilt — jede Registrierung mit ihrer eigenen Drossel. */
  pruefe: () => Promise<Lage>;
};

export const REGISTRIERUNGEN: readonly Registrierung[] = [
  {
    id: "telegram",
    name: "Telegram-Webhook",
    erwartet: webhookAdresse,
    pruefe: pruefeWebhookAdresse,
  },
  {
    id: "strava",
    name: "Strava-Push (Subscription)",
    erwartet: async () => stravaCallbackUrl(),
    pruefe: () => pruefeStravaRegistrierung(),
  },
];

/** Zeile in engine_settings, in der der letzte Befund je Registrierung liegt. */
export const REGISTRIERUNGEN_SETTINGS_ID = "registrierungen";

export type Befund = { at: string; art: Lage["art"]; text: string };
type BefundZeile = Partial<Record<RegistrierungsId, Befund>>;

async function leseBefunde(): Promise<BefundZeile> {
  try {
    const [row] = await db
      .select()
      .from(engineSettings)
      .where(eq(engineSettings.id, REGISTRIERUNGEN_SETTINGS_ID))
      .limit(1);
    return (row?.settings as BefundZeile | undefined) ?? {};
  } catch {
    return {};
  }
}

async function schreibeBefunde(patch: BefundZeile): Promise<void> {
  const neu = { ...(await leseBefunde()), ...patch };
  await db
    .insert(engineSettings)
    .values({ id: REGISTRIERUNGEN_SETTINGS_ID, settings: neu as never, updatedAt: new Date() })
    .onConflictDoUpdate({ target: engineSettings.id, set: { settings: neu as never, updatedAt: new Date() } });
}

/**
 * Prueft alle Registrierungen — aus dem Hintergrund-Takt.
 *
 * Eine Diagnose darf den Takt nie aufhalten: jeder Fehler wird zum Befund,
 * nichts wirft. Der Befund je Registrierung wird festgehalten, damit /admin
 * zeigen kann, was der letzte Lauf gesehen hat — auch dann, wenn der
 * Anbieter gerade nicht antwortet.
 */
export async function pruefeRegistrierungen(
  liste: readonly Registrierung[] = REGISTRIERUNGEN,
): Promise<Record<string, Lage>> {
  const ergebnis: Record<string, Lage> = {};
  const befunde: BefundZeile = {};
  for (const r of liste) {
    let lage: Lage;
    try {
      lage = await r.pruefe();
    } catch (err) {
      lage = { art: "fehlgeschlagen", grund: err instanceof Error ? err.message : "unbekannt" };
    }
    ergebnis[r.id] = lage;
    if (lage.art === "neu-registriert" || lage.art === "fehlgeschlagen") {
      console.warn(`Registrierung ${r.name}:`, JSON.stringify(lage));
    }
    // "unveraendert" ist der Normalfall in jedem 10-Minuten-Tick und sagt
    // nichts Neues — der letzte AUSSAGEKRAEFTIGE Befund bleibt stehen.
    if (lage.art !== "unveraendert") {
      befunde[r.id] = { at: new Date().toISOString(), art: lage.art, text: lageText(lage) };
    }
  }
  if (Object.keys(befunde).length > 0) {
    try {
      await schreibeBefunde(befunde);
    } catch (err) {
      console.error("Registrierungs-Befunde konnten nicht gemerkt werden:", err);
    }
  }
  return ergebnis;
}

/** Fuer /admin: je Registrierung die erwartete Adresse und der letzte Befund. */
export async function registrierungsLage(): Promise<
  { id: RegistrierungsId; name: string; erwartet: string; befund: Befund | null }[]
> {
  const befunde = await leseBefunde();
  return Promise.all(
    REGISTRIERUNGEN.map(async (r) => ({
      id: r.id,
      name: r.name,
      erwartet: await r.erwartet(),
      befund: befunde[r.id] ?? null,
    })),
  );
}
