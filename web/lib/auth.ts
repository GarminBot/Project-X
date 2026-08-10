import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { users } from "@/db/schema";

export const SESSION_COOKIE = "aicoach_session";
const SESSION_DURATION_SECONDS = 60 * 60 * 24 * 30; // 30 Tage

function secretKey(): Uint8Array {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    throw new Error("SESSION_SECRET ist nicht gesetzt (siehe web/.env.local).");
  }
  return new TextEncoder().encode(secret);
}

export type SessionPayload = { sub: string; email: string; name: string };

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function createSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({ email: payload.email, name: payload.name })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DURATION_SECONDS}s`)
    .sign(secretKey());
}

export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey());
    if (typeof payload.sub !== "string" || typeof payload.email !== "string") return null;
    return { sub: payload.sub, email: payload.email, name: typeof payload.name === "string" ? payload.name : "" };
  } catch {
    return null;
  }
}

// Nur in Route Handlers / Server Functions aufrufbar (setzt Cookies).
export async function setSessionCookie(token: string) {
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DURATION_SECONDS,
  });
}

export async function clearSessionCookie() {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}

// In Server Components, Route Handlers und Server Functions nutzbar (nur lesend).
export async function getCurrentUser(): Promise<SessionPayload | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

// Wirft, wenn niemand eingeloggt ist — für Routen/Server Functions, die
// zwingend einen Nutzer brauchen (Verteidigung zusätzlich zu proxy.ts, siehe
// dortiger Hinweis zu Server Functions).
export async function requireUser(): Promise<SessionPayload> {
  const user = await getCurrentUser();
  if (!user) throw new Error("Nicht angemeldet.");
  return user;
}

/**
 * Wie requireUser, prüft aber zusätzlich, ob das Konto noch existiert, und
 * meldet sonst sauber ab.
 *
 * WARUM: Das Session-Cookie ist ein signiertes JWT mit sieben Tagen Laufzeit.
 * Wird ein Konto gelöscht, bleibt das Cookie gültig — und jede Seite lief
 * danach in "Athletenprofil nicht gefunden" und einen 500er, ohne jeden Weg
 * zurück ausser dem Cookie von Hand zu löschen. Beim Testen mit Wegwerf-Konten
 * ist genau das passiert; bei zehn Testern ist es keine Randerscheinung mehr.
 */
/**
 * Wie requireExistingUser, verlangt aber die Admin-Rolle.
 *
 * Ein Admin-Konto unterscheidet sich inhaltlich von einem normalen: es sieht
 * unter /admin, was die Engines entscheiden, und kann deren Schwellen
 * anpassen. Alle anderen Konten sehen die Seite gar nicht — weder im Menü
 * noch über die direkte Adresse.
 */
export async function requireAdmin(): Promise<SessionPayload> {
  const user = await requireExistingUser();
  const { getAthleteProfile } = await import("./repo");
  const profile = await getAthleteProfile(user.sub);
  if (profile.role !== "admin") {
    // Bewusst 404 statt 403: wer keine Admin-Rechte hat, muss nicht einmal
    // erfahren, dass es diese Seite gibt.
    const { notFound } = await import("next/navigation");
    notFound();
  }
  return user;
}

export async function requireExistingUser(): Promise<SessionPayload> {
  const user = await requireUser();
  const [row] = await db.select({ id: users.id }).from(users).where(eq(users.id, user.sub)).limit(1);
  if (!row) {
    // NICHT clearSessionCookie() hier: das laeuft in einer Server Component,
    // und dort verbietet Next.js jede Cookie-Aenderung — der Aufruf warf, und
    // aus der sauberen Abmeldung wurde eine 500-Fehlerseite auf JEDER Seite.
    // Genau das Symptom, das diese Funktion beseitigen sollte. Das Loeschen
    // passiert deshalb im Route Handler, der es darf.
    redirect("/api/auth/logout");
  }
  return user;
}

export async function findUserByEmail(email: string) {
  const rows = await db.select().from(users).where(eq(users.email, email)).limit(1);
  return rows[0];
}
