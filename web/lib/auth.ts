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

export type SessionPayload = {
  sub: string;
  email: string;
  name: string;
  ver?: number;
  /**
   * Woher diese Sitzung stammt.
   *
   * Waehrend der Umstellung laufen beide Wege nebeneinander: wer sich vor der
   * Umstellung angemeldet hat, traegt weiter das alte Cookie, neue Anmeldungen
   * bekommen eine Supabase-Sitzung. Der Unterschied ist an genau einer Stelle
   * wichtig — der Widerrufs-Pruefung in requireExistingUser: `token_version`
   * gibt es nur beim alten Weg.
   */
  quelle?: "cookie" | "supabase";
};

// Weiterhin von hier importierbar — die Umstellung soll keinen Aufrufer
// anfassen muessen. Die Umsetzung liegt in lib/passwort.ts, das ohne
// next/headers auskommt und damit ausserhalb einer Anfrage ladbar ist.
export { hashPassword, verifyPassword } from "./passwort";

export async function createSessionToken(payload: SessionPayload): Promise<string> {
  // `ver` traegt den Widerrufs-Stand mit. Fehlt er (Cookie von vor dieser
  // Aenderung), gilt 0 — genau der Ausgangswert in der Datenbank, bestehende
  // Sitzungen bleiben also gueltig statt alle auf einmal zu fliegen.
  return new SignJWT({ email: payload.email, name: payload.name, ver: payload.ver ?? 0 })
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
    return {
      sub: payload.sub,
      email: payload.email,
      name: typeof payload.name === "string" ? payload.name : "",
      ver: typeof payload.ver === "number" ? payload.ver : 0,
    };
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

/**
 * Die Supabase-Sitzung, falls eine vorliegt.
 *
 * `getClaims()` und NICHT `getSession()`: die Supabase-Doku ist an dieser
 * Stelle ausdruecklich — "Never trust supabase.auth.getSession() inside server
 * code such as Proxy. It isn't guaranteed to revalidate the Auth token."
 * `getClaims()` prueft die Signatur; solange das Projekt asymmetrisch signiert
 * (gemessen in Phase 0: ES256), passiert das lokal ohne Netzaufruf.
 *
 * Gelesen werden ausschliesslich `sub` und `email`. `user_metadata` ist vom
 * Athleten selbst beschreibbar und taugt deshalb NIE als Grundlage einer
 * Berechtigung — der Name daraus geht nur in die Menue-Anzeige. Die
 * Admin-Rolle kommt weiterhin aus `athlete_profiles`, siehe requireAdmin.
 */
async function supabaseSitzung(): Promise<SessionPayload | null> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    return null;
  }
  try {
    const { supabaseServer } = await import("./supabase/server");
    const supabase = await supabaseServer();
    const { data } = await supabase.auth.getClaims();
    const claims = data?.claims;
    if (!claims?.sub) return null;
    const metadaten = (claims.user_metadata ?? {}) as Record<string, unknown>;
    return {
      sub: String(claims.sub),
      email: typeof claims.email === "string" ? claims.email : "",
      name: typeof metadaten.name === "string" ? metadaten.name : "",
      quelle: "supabase",
    };
  } catch {
    // Kein gueltiges Token, abgelaufen, oder die Bibliothek konnte die
    // Signatur nicht pruefen. In allen Faellen: keine Sitzung — der Rueckfall
    // auf das alte Cookie entscheidet dann.
    return null;
  }
}

// In Server Components, Route Handlers und Server Functions nutzbar (nur lesend).
export async function getCurrentUser(): Promise<SessionPayload | null> {
  // Reihenfolge ist Absicht: der neue Weg gewinnt. Meldet sich jemand neu an,
  // gilt sofort die Supabase-Sitzung, auch wenn daneben noch ein altes Cookie
  // liegt.
  const ausSupabase = await supabaseSitzung();
  if (ausSupabase) return ausSupabase;

  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const alt = await verifySessionToken(token);
  return alt ? { ...alt, quelle: "cookie" } : null;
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
 * Wie requireExistingUser, verlangt aber die Admin-Rolle.
 *
 * Ein Admin-Konto unterscheidet sich inhaltlich von einem normalen: es sieht
 * unter /admin, was die Engines entscheiden, und kann deren Schwellen
 * anpassen. Alle anderen Konten sehen die Seite gar nicht — weder im Menü
 * noch über die direkte Adresse.
 */
/**
 * Wie requireAdmin, aber ohne 404 — fuer Server Actions, die eine saubere
 * Meldung zurueckgeben statt in eine Fehlerseite zu laufen.
 *
 * Wirft NICHT bei fehlender Rolle: der Aufrufer entscheidet, was er meldet.
 */
export async function istAdmin(): Promise<boolean> {
  const user = await requireExistingUser();
  const { getAthleteProfile } = await import("./repo");
  return (await getAthleteProfile(user.sub)).role === "admin";
}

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

  // ── ADMIN BRAUCHT EINEN ZWEITEN FAKTOR ──────────────────────────────────
  //
  // Dieses Konto steuert die Engines ALLER Athleten und kann jedes Konto
  // loeschen. Ein Passwort allein ist dafuer zu wenig.
  //
  // requireExistingUser hat oben bereits geprueft, ob ein VORHANDENER Faktor
  // auch benutzt wurde. Hier geht es um den anderen Fall: gar keiner
  // eingerichtet. Dann fuehrt der Weg auf /profil — mit Erklaerung, nicht in
  // eine Sackgasse. Sperrt niemanden aus: /profil bleibt erreichbar, und die
  // Einrichtung dauert zwei Minuten.
  //
  // Wer sich trotzdem aussperrt (Geraet verloren): DEPLOYMENT.md beschreibt
  // den Weg ueber den geheimen Schluessel, den nur der Betreiber hat.
  if (user.quelle === "supabase") {
    const { mfaLage } = await import("./supabase/mfa");
    if (!(await mfaLage()).aktiv) redirect("/profil?mfa=pflicht");
  }
  return user;
}

/**
 * Wie requireUser, prüft aber zusätzlich, ob das Konto noch existiert und ob
 * die Sitzung nicht widerrufen wurde — und meldet sonst sauber ab.
 *
 * (Dieser Block stand verwaist über requireAdmin und beschrieb damit die
 * falsche Funktion.)
 *
 * WARUM: Das Session-Cookie ist ein signiertes JWT mit 30 Tagen Laufzeit.
 * Wird ein Konto gelöscht, bleibt das Cookie gültig — und jede Seite lief
 * danach in "Athletenprofil nicht gefunden" und einen 500er, ohne jeden Weg
 * zurück ausser dem Cookie von Hand zu löschen. Beim Testen mit Wegwerf-Konten
 * ist genau das passiert.
 */
export async function requireExistingUser(): Promise<SessionPayload> {
  const user = await requireUser();
  const [row] = await db
    .select({ id: users.id, ver: users.tokenVersion })
    .from(users)
    .where(eq(users.id, user.sub))
    .limit(1);
  // ── WIDERRUFENE SITZUNG ──────────────────────────────────────────────────
  //
  // Das Cookie ist ein signiertes JWT mit 30 Tagen Laufzeit, und es gab bis
  // hierher keinen Weg, es vorzeitig zu entwerten: kein Passwortwechsel, kein
  // Abmelden anderer Geraete, kein Widerruf. Wer einmal eines hatte, kam einen
  // Monat lang hinein — auch NACH einem Passwortwechsel.
  //
  // Der Vergleich kostet nichts: diese Zeile wird ohnehin gelesen, es kommt
  // eine Spalte dazu. Ein Cookie von VOR dieser Aenderung traegt kein `ver`
  // und gilt damit als 0 — genau der Ausgangswert in der Datenbank, bestehende
  // Sitzungen fliegen also nicht auf einen Schlag.
  //
  // Bei einer SUPABASE-Sitzung gibt es kein `token_version`-Gegenstueck: dort
  // widerruft man ueber die Sitzungen selbst (signOut), nicht ueber einen
  // Zaehler in unserer Tabelle. Die Pruefung gilt deshalb nur fuer den alten
  // Weg — sonst wuerde jede Supabase-Sitzung sofort abgemeldet, weil `ver`
  // fehlt und 0 gegen einen erhoehten Stand in der Datenbank steht.
  // Die EXISTENZ-Pruefung darunter gilt weiterhin fuer beide.
  if (row && user.quelle !== "supabase" && (user.ver ?? 0) !== row.ver) {
    redirect("/api/auth/logout");
  }
  // ── ZWEITER FAKTOR ────────────────────────────────────────────────────
  //
  // Wer einen bestaetigten Faktor eingerichtet hat, muss ihn auch benutzen —
  // sonst waere die Einrichtung folgenlos. Nach dem Passwort ist die Sitzung
  // zunaechst nur aal1; hier faengt jede Seite den fehlenden zweiten Schritt
  // ab und schickt zur Code-Eingabe.
  //
  // BEWUSST EINE UMLEITUNG, KEIN 401: die Supabase-Doku weist ausdruecklich
  // darauf hin, dass eine niedrigere Stufe auf dem Server meist harmlose
  // Gruende hat (Tab beim MFA-Schritt geschlossen, Tab lange offen gelassen,
  // Geraet verloren und ratlos) — ein Fehlercode waere dort die falsche
  // Antwort.
  if (user.quelle === "supabase") {
    const { fehltDerCode } = await import("./supabase/mfa");
    if (await fehltDerCode()) redirect("/login?schritt=code");
  }

  if (!row) {
    // ── SUPABASE-SITZUNG OHNE KONTO = OAUTH-NEULING ────────────────────────
    //
    // Nach einer Google-Anmeldung besteht eine gueltige Sitzung, aber es gibt
    // noch keine Zeile bei uns — der Einladungscode fehlt. Diese Person
    // abzumelden waere die falsche Antwort: sie muesste den ganzen Weg ueber
    // Google erneut gehen, nur weil sie auf einen anderen Link geklickt hat.
    //
    // Ein GELOESCHTES Konto landet hier nicht: loescheKontoUeberall raeumt
    // beide Seiten ab, danach gibt es auch keine Supabase-Sitzung mehr.
    if (user.quelle === "supabase") redirect("/willkommen");

    // NICHT clearSessionCookie() hier: das laeuft in einer Server Component,
    // und dort verbietet Next.js jede Cookie-Aenderung — der Aufruf warf, und
    // aus der sauberen Abmeldung wurde eine 500-Fehlerseite auf JEDER Seite.
    // Genau das Symptom, das diese Funktion beseitigen sollte. Das Loeschen
    // passiert deshalb im Route Handler, der es darf.
    redirect("/api/auth/logout");
  }
  return user;
}

/**
 * Ist diese Sitzung noch gültig? Prüft dasselbe wie requireExistingUser,
 * LEITET ABER NICHT UM.
 *
 * Für Route Handler, deren Aufrufer kein Browser ist: der redirect aus
 * requireExistingUser läuft als NEXT_REDIRECT durch mitSpur hindurch, der
 * POST landet als 307 auf /api/auth/logout, und der Chat-Client bekommt
 * `{"ok":true}` statt eines Streams — also eine leere Antwortblase statt
 * einer Fehlermeldung. Hier lieber false und ein ehrlicher 401.
 */
export async function sitzungIstAktuell(user: SessionPayload): Promise<boolean> {
  const [row] = await db
    .select({ ver: users.tokenVersion })
    .from(users)
    .where(eq(users.id, user.sub))
    .limit(1);
  if (!row) return false;
  // Wie in requireExistingUser: der Widerrufs-Zaehler gehoert zum alten Weg.
  // Eine Supabase-Sitzung ist gueltig, solange das Konto existiert — ihr
  // Widerruf laeuft ueber signOut, nicht ueber diesen Zaehler.
  if (user.quelle === "supabase") return true;
  return (user.ver ?? 0) === row.ver;
}

export async function findUserByEmail(email: string) {
  const rows = await db.select().from(users).where(eq(users.email, email)).limit(1);
  return rows[0];
}
