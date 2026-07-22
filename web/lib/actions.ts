"use server";

import { randomBytes, createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "./auth";
import { db } from "@/db";
import { linkCodes } from "@/db/schema";
import { LEVELS, SPORTS, type Level, type Sport } from "./framework";
import {
  deleteActivitiesBySource,
  deleteConnection,
  deleteHealthMetricsBySource,
  getAthleteProfile,
  getConnection,
  type ConnectionProvider,
  resetCoachKnowledge,
  updateAthleteProfile,
  upsertActivities,
  upsertConnection,
  upsertHealthMetrics,
} from "./repo";
import { fetchStravaActivities, refreshStravaToken } from "./strava";
import { fetchWhoopDailyMetrics, refreshWhoopToken } from "./whoop";
import { fetchOuraDailyMetrics, refreshOuraToken } from "./oura";
import { extractTrainingHistoryFromPdf } from "./trainingHistory";
import { decrypt, encrypt } from "./vault";

export async function updateProfile(formData: FormData) {
  const user = await requireUser();

  const sportValue = formData.get("sport")?.toString();
  const levelValue = formData.get("level")?.toString();
  const sport = SPORTS.find((s) => s.id === sportValue)?.id;
  const level = LEVELS.find((l) => l.id === levelValue)?.id;
  if (!sport || !level) {
    throw new Error("Ungültige Sportart oder Level.");
  }

  await updateAthleteProfile(user.sub, {
    sport: sport as Sport,
    level: level as Level,
    goal: formData.get("goal")?.toString().trim() ?? "",
    city: formData.get("city")?.toString().trim() || "Zürich",
    weeklyGoalKm: Number(formData.get("weeklyGoalKm")) || 20,
    constraints: formData.get("constraints")?.toString().trim() ?? "",
    preferences: formData.get("preferences")?.toString().trim() ?? "",
    onboardingCompleted: true,
  });

  revalidatePath("/");
  revalidatePath("/plan");
  revalidatePath("/profil");
}

// Generiert einen kurzlebigen Code, mit dem der Nutzer seinen Telegram- oder
// WhatsApp-Chat mit seinem Account verknüpft (siehe lib/telegram.ts /
// lib/whatsapp.ts für die Gegenseite).
export async function generateLinkCode(channel: "telegram" | "whatsapp") {
  const user = await requireUser();
  const code = randomBytes(4).toString("hex").toUpperCase();
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
  await db.insert(linkCodes).values({ userId: user.sub, channel, code, expiresAt });
  redirect(`/verbindungen?linked=${channel}&code=${code}`);
}

// provider -> source-Label in activities/health_metrics, damit beim Trennen
// auch importierte Daten dieser Quelle gelöscht werden (Datenhoheit,
// KONZEPT.md §3.2 — bei Strava zusätzlich sauberer, weil deren API Agreement
// keine unbegrenzte Aufbewahrung nach Verbindungstrennung vorsieht).
const SOURCE_BY_PROVIDER: Partial<Record<ConnectionProvider, string>> = {
  strava: "Strava",
  garmin: "Garmin",
  whoop: "Whoop",
  oura: "Oura",
  apple_health: "Apple Health",
};

export async function disconnectProviderAction(provider: ConnectionProvider) {
  const user = await requireUser();
  await deleteConnection(user.sub, provider);
  const source = SOURCE_BY_PROVIDER[provider];
  if (source) {
    await deleteActivitiesBySource(user.sub, source);
    await deleteHealthMetricsBySource(user.sub, source);
  }
  revalidatePath("/");
  revalidatePath("/plan");
  revalidatePath("/verbindungen");
}

export async function syncStravaAction() {
  const user = await requireUser();
  const connection = await getConnection(user.sub, "strava");
  if (!connection?.accessTokenEnc || !connection.refreshTokenEnc) {
    throw new Error("Strava ist nicht verbunden.");
  }

  let accessToken = decrypt(connection.accessTokenEnc);
  const expiresAt = connection.expiresAt ? new Date(connection.expiresAt).getTime() : 0;

  if (expiresAt < Date.now() + 60_000) {
    const refreshed = await refreshStravaToken(decrypt(connection.refreshTokenEnc));
    accessToken = refreshed.access_token;
    await upsertConnection(user.sub, "strava", {
      accessTokenEnc: encrypt(refreshed.access_token),
      refreshTokenEnc: encrypt(refreshed.refresh_token),
      expiresAt: new Date(refreshed.expires_at * 1000),
    });
  }

  const afterUnix = Math.floor(Date.now() / 1000) - 90 * 86_400; // letzte 90 Tage
  const items = await fetchStravaActivities(accessToken, afterUnix);
  await upsertActivities(user.sub, items);

  revalidatePath("/");
  revalidatePath("/plan");
  revalidatePath("/verbindungen");
}

const HEALTH_SYNC_LOOKBACK_DAYS = 25;

export async function syncWhoopAction() {
  const user = await requireUser();
  const connection = await getConnection(user.sub, "whoop");
  if (!connection?.accessTokenEnc || !connection.refreshTokenEnc) {
    throw new Error("WHOOP ist nicht verbunden.");
  }

  let accessToken = decrypt(connection.accessTokenEnc);
  const expiresAt = connection.expiresAt ? new Date(connection.expiresAt).getTime() : 0;
  if (expiresAt < Date.now() + 60_000) {
    const refreshed = await refreshWhoopToken(decrypt(connection.refreshTokenEnc));
    accessToken = refreshed.access_token;
    await upsertConnection(user.sub, "whoop", {
      accessTokenEnc: encrypt(refreshed.access_token),
      refreshTokenEnc: encrypt(refreshed.refresh_token),
      expiresAt: new Date(Date.now() + refreshed.expires_in * 1000),
    });
  }

  const since = new Date();
  since.setDate(since.getDate() - HEALTH_SYNC_LOOKBACK_DAYS);
  const items = await fetchWhoopDailyMetrics(accessToken, since.toISOString().slice(0, 10));
  await upsertHealthMetrics(user.sub, "Whoop", items);

  revalidatePath("/");
  revalidatePath("/verbindungen");
}

export async function syncOuraAction() {
  const user = await requireUser();
  const connection = await getConnection(user.sub, "oura");
  if (!connection?.accessTokenEnc || !connection.refreshTokenEnc) {
    throw new Error("Oura ist nicht verbunden.");
  }

  let accessToken = decrypt(connection.accessTokenEnc);
  const expiresAt = connection.expiresAt ? new Date(connection.expiresAt).getTime() : 0;
  if (expiresAt < Date.now() + 60_000) {
    const refreshed = await refreshOuraToken(decrypt(connection.refreshTokenEnc));
    accessToken = refreshed.access_token;
    await upsertConnection(user.sub, "oura", {
      accessTokenEnc: encrypt(refreshed.access_token),
      refreshTokenEnc: encrypt(refreshed.refresh_token),
      expiresAt: new Date(Date.now() + refreshed.expires_in * 1000),
    });
  }

  const since = new Date();
  since.setDate(since.getDate() - HEALTH_SYNC_LOOKBACK_DAYS);
  const items = await fetchOuraDailyMetrics(accessToken, since.toISOString().slice(0, 10));
  await upsertHealthMetrics(user.sub, "Oura", items);

  revalidatePath("/");
  revalidatePath("/verbindungen");
}

// Apple Health hat keine Web-OAuth-API (HealthKit ist rein auf dem Gerät) —
// stattdessen erzeugt der Nutzer hier ein persönliches Zugriffstoken für eine
// iOS-Kurzbefehle-Automatisierung, die Gesundheitsdaten an unseren Ingest-
// Endpunkt schickt (app/api/connections/apple-health/ingest). Nur der
// SHA-256-Hash des Tokens wird gespeichert (in externalId, wie bei anderen
// Providern) — das Klartext-Token wird nur einmal bei der Erzeugung gezeigt,
// wie ein API-Key.
export async function connectAppleHealthAction(
  _prevState: { token: string; ingestUrl: string } | null,
): Promise<{ token: string; ingestUrl: string }> {
  const user = await requireUser();
  const token = randomBytes(24).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  await upsertConnection(user.sub, "apple_health", { externalId: tokenHash });
  revalidatePath("/verbindungen");
  return { token, ingestUrl: `${process.env.APP_URL ?? "http://localhost:3000"}/api/connections/apple-health/ingest` };
}

// Kennenlernphase (KONZEPT.md/CLAUDE.md: Coach generiert erst Inhalte, wenn
// er den Athleten kennt). Wird einmalig über /kennenlernen aufgerufen und
// danach jederzeit über /profil, um Wissen nachzutragen — neue Angaben werden
// datiert angehängt statt Vorheriges zu überschreiben, damit nichts verloren
// geht. PDF-Upload ist optional (siehe lib/trainingHistory.ts), Freitext auch.
export async function updateTrainingHistoryAction(formData: FormData) {
  const user = await requireUser();
  const profile = await getAthleteProfile(user.sub);

  const methodologyPreference =
    formData.get("methodologyPreference")?.toString().trim() ?? profile.methodologyPreference;
  const pastedText = formData.get("trainingHistoryText")?.toString().trim() ?? "";

  let extracted = "";
  const file = formData.get("historyFile");
  if (file instanceof File && file.size > 0) {
    if (file.type !== "application/pdf") {
      throw new Error("Nur PDF-Dateien werden unterstützt.");
    }
    const buffer = Buffer.from(await file.arrayBuffer());
    extracted = await extractTrainingHistoryFromPdf(buffer.toString("base64"));
  }

  const addition = [pastedText, extracted].filter(Boolean).join("\n\n");
  const today = new Date().toISOString().slice(0, 10);
  const trainingHistoryNotes = addition
    ? [profile.trainingHistoryNotes, `[${today}]\n${addition}`].filter(Boolean).join("\n\n---\n\n")
    : profile.trainingHistoryNotes;

  await updateAthleteProfile(user.sub, {
    trainingHistoryNotes,
    methodologyPreference,
    coachIntroCompleted: true,
  });

  revalidatePath("/");
  revalidatePath("/plan");
  revalidatePath("/profil");
  revalidatePath("/kennenlernen");
  revalidatePath("/coach");
}

// Bestätigung liegt beim Client (components/ResetCoachButton.tsx, window.confirm)
// — die Aktion selbst löscht sofort, ohne Rückfrage.
export async function resetCoachKnowledgeAction() {
  const user = await requireUser();
  await resetCoachKnowledge(user.sub);
  revalidatePath("/");
  revalidatePath("/plan");
  revalidatePath("/profil");
  revalidatePath("/coach");
  redirect("/kennenlernen");
}

export async function updateMorningBriefingAction(formData: FormData) {
  const user = await requireUser();
  const enabled = formData.get("morningBriefingEnabled") === "on";
  const time = formData.get("morningBriefingTime")?.toString().trim() || "07:00";
  await updateAthleteProfile(user.sub, { morningBriefingEnabled: enabled, morningBriefingTime: time });
  revalidatePath("/profil");
  revalidatePath("/verbindungen");
}
