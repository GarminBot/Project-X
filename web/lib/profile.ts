// Liest/schreibt die vom Nutzer gewählte Sportart & Level als Cookies.
// Nur in Next.js-Kontexten (Server Components, Route Handlers, Server
// Functions) nutzbar — der Telegram-Bot läuft ausserhalb von Next.js und
// verwendet stattdessen direkt die Defaults aus lib/mockdata.ts.

import { cookies } from "next/headers";
import { LEVELS, SPORTS, type Level, type Sport } from "./framework";
import { athleteProfile } from "./mockdata";

export const SPORT_COOKIE = "aicoach_sport";
export const LEVEL_COOKIE = "aicoach_level";
const ONE_YEAR = 60 * 60 * 24 * 365;

export async function getProfile(): Promise<{ sport: Sport; level: Level }> {
  const store = await cookies();
  const sportCookie = store.get(SPORT_COOKIE)?.value;
  const levelCookie = store.get(LEVEL_COOKIE)?.value;

  const sport = SPORTS.some((s) => s.id === sportCookie) ? (sportCookie as Sport) : athleteProfile.sport;
  const level = LEVELS.some((l) => l.id === levelCookie) ? (levelCookie as Level) : athleteProfile.level;

  return { sport, level };
}

export async function setProfileCookies(sport: Sport, level: Level) {
  const store = await cookies();
  store.set(SPORT_COOKIE, sport, { path: "/", maxAge: ONE_YEAR });
  store.set(LEVEL_COOKIE, level, { path: "/", maxAge: ONE_YEAR });
}
