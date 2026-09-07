// Zeigt die bei Strava hinterlegte Push-Subscription noch auf uns?
//
// Bis hierher gab es dafuer nur den Knopf auf /verbindungen (Betreiber-Teil
// der Strava-Karte). Nach einem Domainwechsel meldete Strava still an die
// alte Adresse — und weil nie ein Event mehr ankam, konnte auch nichts von
// einem eingehenden Aufruf aus heilen. Diese Pruefung laeuft deshalb im
// Hintergrund-Takt (lib/registrierungen.ts), nach demselben Muster wie die
// Telegram-Adresspruefung: Normalfall ohne Netzaufruf, Abfrage gedrosselt,
// Neuregistrierung nur, wenn Strava nachweislich woandershin zeigt.
//
// Eine Subscription gilt fuer die ANWENDUNG, nicht pro Athlet — es gibt genau
// eine, und `ensureStravaSubscription` ersetzt eine falsche (lib/stravaWebhook.ts).
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { engineSettings } from "@/db/schema";
import { ensureStravaSubscription, listStravaSubscriptions, stravaCallbackUrl, stravaZugangVorhanden } from "./stravaWebhook";
import { entscheideNachAbfrage, entscheideVorab, type Lage } from "./registrierungsEntscheid";

/** Zeile in engine_settings, in der der Registrierungs-Stand liegt. */
export const STRAVA_SETTINGS_ID = "strava";

export type StravaZustand = {
  /** Die Adresse, die zuletzt nachweislich bei Strava hinterlegt war. */
  registrierteUrl?: string;
  /** Zeitpunkt der letzten Abfrage bei Strava (ms seit Epoche). */
  letzteAbfrage?: number;
};

export async function leseStravaZustand(): Promise<StravaZustand> {
  try {
    const [row] = await db.select().from(engineSettings).where(eq(engineSettings.id, STRAVA_SETTINGS_ID)).limit(1);
    return (row?.settings as StravaZustand | undefined) ?? {};
  } catch {
    // Datenbank kurz weg: dann gilt der bisherige Zustand. Eine Diagnose darf
    // den Hintergrund-Takt nicht aufhalten.
    return {};
  }
}

async function schreibeZustand(patch: StravaZustand): Promise<void> {
  const jetzt = await leseStravaZustand();
  const neu = { ...jetzt, ...patch };
  await db
    .insert(engineSettings)
    // `as never` wie bei der Telegram-Zeile: die Spalte ist auf EngineSettings
    // typisiert, haelt aber mehrere Zeilen mit unterschiedlichem Inhalt.
    .values({ id: STRAVA_SETTINGS_ID, settings: neu as never, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: engineSettings.id,
      set: { settings: neu as never, updatedAt: new Date() },
    });
}

/**
 * Ein- und Ausgabe austauschbar — die Tests reichen Attrappen fuer Strava
 * durch und pruefen, WANN die Pruefung ueberhaupt zum Netz greift.
 */
export type StravaIo = {
  liste: () => Promise<{ id: number; callback_url?: string }[]>;
  anlegen: () => Promise<{ id: number; callbackUrl: string; recreated: boolean }>;
  jetzt: () => number;
};

const ECHT: StravaIo = { liste: listStravaSubscriptions, anlegen: ensureStravaSubscription, jetzt: Date.now };

export async function pruefeStravaRegistrierung(io: StravaIo = ECHT): Promise<Lage> {
  const erwartet = stravaCallbackUrl();
  const zustand = await leseStravaZustand();

  const vorab = entscheideVorab({
    fehlt: stravaZugangVorhanden() ? null : "STRAVA_CLIENT_ID/STRAVA_CLIENT_SECRET fehlen",
    erwartet,
    gemerkt: zustand.registrierteUrl,
    letzteAbfrage: zustand.letzteAbfrage,
    jetzt: io.jetzt(),
  });
  if (vorab.art !== "fragen") return vorab;

  // Den Zeitstempel VOR der Abfrage schreiben: sonst haemmert jeder folgende
  // Tick erneut gegen einen Dienst, der gerade nicht antwortet.
  await schreibeZustand({ letzteAbfrage: io.jetzt() });

  let subs: { id: number; callback_url?: string }[];
  try {
    subs = await io.liste();
  } catch (err) {
    return { art: "fehlgeschlagen", grund: err instanceof Error ? err.message : "Strava nicht erreichbar" };
  }

  const passend = subs.find((s) => s.callback_url === erwartet);
  const danach = entscheideNachAbfrage(
    erwartet,
    passend ? erwartet : subs.map((s) => s.callback_url ?? "?").join(", "),
    "Strava",
  );
  if (danach.art === "fehlgeschlagen") return danach;
  if (danach.art === "bestaetigt") {
    await schreibeZustand({ registrierteUrl: erwartet });
    return { art: "bestaetigt", url: erwartet };
  }

  // Strava zeigt woandershin (oder nirgendwohin). ensureStravaSubscription
  // loescht die falschen Eintraege und legt die richtige an — Strava ruft die
  // neue Adresse dabei synchron auf, deshalb geht das nur in Produktion.
  try {
    const { callbackUrl } = await io.anlegen();
    await schreibeZustand({ registrierteUrl: callbackUrl });
    console.warn(`Strava-Subscription umgezogen: ${danach.alt} -> ${callbackUrl}`);
    return { art: "neu-registriert", alt: danach.alt, neu: callbackUrl };
  } catch (err) {
    return { art: "fehlgeschlagen", grund: err instanceof Error ? err.message : "unbekannt" };
  }
}
