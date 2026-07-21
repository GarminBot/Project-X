"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "./auth";
import { db } from "@/db";
import { linkCodes } from "@/db/schema";
import { LEVELS, SPORTS, type Level, type Sport } from "./framework";
import { deleteActivitiesBySource, deleteConnection, getConnection, type ConnectionProvider, updateAthleteProfile, upsertActivities, upsertConnection } from "./repo";
import { fetchStravaActivities, refreshStravaToken } from "./strava";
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

// provider -> source-Label in der activities-Tabelle (siehe lib/strava.ts /
// künftig lib/garmin.ts), damit beim Trennen auch die importierten
// Aktivitäten dieser Quelle gelöscht werden (Datenhoheit, KONZEPT.md §3.2 —
// bei Strava zusätzlich sauberer, weil deren API Agreement keine unbegrenzte
// Aufbewahrung nach Verbindungstrennung vorsieht).
const SOURCE_BY_PROVIDER: Partial<Record<ConnectionProvider, string>> = {
  strava: "Strava",
  garmin: "Garmin",
};

export async function disconnectProviderAction(provider: ConnectionProvider) {
  const user = await requireUser();
  await deleteConnection(user.sub, provider);
  const source = SOURCE_BY_PROVIDER[provider];
  if (source) await deleteActivitiesBySource(user.sub, source);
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
