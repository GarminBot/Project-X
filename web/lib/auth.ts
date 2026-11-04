// Wer ist angemeldet — und darf diese Person, was sie gerade tut?
//
// ── DER ALTE WEG IST WEG ───────────────────────────────────────────────────
// Bis zur Umstellung auf Supabase Auth lag hier ein selbst signiertes JWT in
// einem eigenen Cookie, dazu ein Widerrufs-Zaehler (`users.token_version`) und
// bcrypt-Hashes in `public.users`. Alle vier Konten sind uebertragen (gemessen:
// die Hashes waren byte-identisch), deshalb faellt dieser Weg jetzt weg.
//
// Was davon UEBRIG BLEIBT und warum:
//   - SESSION_COOKIE: nur noch, um ein eventuell liegengebliebenes Alt-Cookie
//     beim Abmelden zu entfernen. Erzeugt wird keines mehr.
//   - SESSION_SECRET (Umgebungsvariable): FASSE SIE NICHT AN. Aus ihr wird das
//     Telegram-Webhook-Geheimnis abgeleitet (lib/telegramWebhook.ts). Wer sie
//     mit dem alten Anmeldeweg zusammen entfernt, legt Telegram still lahm.
import { cache } from "react";
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { users } from "@/db/schema";
import { hatAdminZugang } from "./rollen";

/**
 * Der Name des alten Sitzungs-Cookies.
 *
 * Bleibt nur bestehen, damit `clearSessionCookie` beim Abmelden auch einen
 * Rest von frueher entfernt. Ein neues wird nirgends mehr gesetzt.
 */
export const SESSION_COOKIE = "aicoach_session";

export type SessionPayload = { sub: string; email: string; name: string };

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
 * (gemessen: ES256), passiert das lokal ohne Netzaufruf.
 *
 * Gelesen werden ausschliesslich `sub` und `email`. `user_metadata` ist vom
 * Athleten selbst beschreibbar und taugt deshalb NIE als Grundlage einer
 * Berechtigung — der Name daraus geht nur in die Menue-Anzeige. Die
 * Admin-Rolle kommt weiterhin aus `athlete_profiles`, siehe requireAdmin.
 */
// ── EINMAL JE ANFRAGE (15.09.2026) ──────────────────────────────────────────
//
// Jede angemeldete Seite fragte die Sitzung DREIMAL ab: das Layout
// (getCurrentUser), die Seite (requireExistingUser → requireUser →
// getCurrentUser) und istAdmin/requireAdmin — jedes Mal ein Supabase-Client,
// ein JWT-Check und beim Auffrischen ein Netzaufruf. React.cache() merkt sich
// das Ergebnis fuer die Dauer EINER Anfrage (Server Components, Route Handler,
// Server Actions); ausserhalb eines React-Kontexts (Tests, Skripte) ruft es die
// Funktion einfach durch. Kein Zustand ueber Anfragen hinweg — genau der
// Unterschied zu einem Modul-Cache, der hier falsch waere.
//
// Nur die Sitzung und die Konto-Existenz werden gemerkt, NICHT das Profil:
// eine Server Action aendert das Profil und liest es im selben Aufruf wieder —
// ein Memo dort haette den alten Stand zurueckgegeben.
const sitzungMemo = cache(leseSitzung);

export async function getCurrentUser(): Promise<SessionPayload | null> {
  return sitzungMemo();
}

async function leseSitzung(): Promise<SessionPayload | null> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    // ── OHNE KONFIGURATION TROTZDEM DYNAMISCH ─────────────────────────────
    //
    // Der Rueckgabewert waere hier auch ohne diese Zeile `null` — der Punkt
    // ist ein anderer: WANN die Seite gerendert wird. Der Zweig unten liest
    // Cookies, eine Request-Zeit-API, und genau daran erkennt Next, dass die
    // Seite nicht vorab gerendert werden darf. Kehren wir vorher zurueck,
    // faellt dieses Signal weg, Next haelt die Seite fuer statisch und
    // rendert sie beim BAUEN — wo requireUser() dann "Nicht angemeldet."
    // wirft und den Build abbricht. Getroffen hat es /admin: die einzige
    // geschuetzte Seite, die wirft statt weiterzuleiten.
    //
    // Damit haette der Render-Modus einer Seite an einer Umgebungsvariablen
    // gehangen — eine Vorschau-Bereitstellung ohne die beiden
    // NEXT_PUBLIC_SUPABASE_*-Werte war deshalb nicht baubar, waehrend
    // dieselbe Fassung mit ihnen sauber durchlief (gemessen, 71/71 Seiten).
    //
    // connection() sagt genau das, was gemeint ist: hier wird eine Anfrage
    // gebraucht. Zur Laufzeit kostet es nichts, beim Vorab-Rendern haelt es
    // an. In Produktion laeuft dieser Zweig ohnehin nie — dort sind die
    // Variablen gesetzt.
    const { connection } = await import("next/server");
    await connection();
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
    };
  } catch (err) {
    // ── ERST DURCHREICHEN, DANN SCHLUCKEN ─────────────────────────────────
    //
    // supabaseServer() liest cookies(), und das ist eine Request-Zeit-API:
    // beim Vorab-Rendern wirft sie einen framework-eigenen Fehler, der die
    // Seite als dynamisch markiert. Wer ihn hier verschluckt, bekommt statt
    // dessen `null` zurueck — die Seite gilt als statisch, requireUser wirft
    // "Nicht angemeldet.", und der BUILD bricht ab. Genau so ist es beim
    // ersten Build nach der Umstellung passiert (/admin).
    //
    // Dasselbe gilt fuer redirect() und notFound(): beide arbeiten ueber eine
    // Ausnahme. Die Doku nennt unstable_rethrow ausdruecklich fuer diesen
    // Fall — "at the top of the catch block".
    const { unstable_rethrow } = await import("next/navigation");
    unstable_rethrow(err);
    // Alles Uebrige ist ein echter Fehlschlag: kein gueltiges Token,
    // abgelaufen, oder die Signatur liess sich nicht pruefen.
    return null;
  }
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
 * Wie requireAdmin, aber ohne 404 — fuer Server Actions, die eine saubere
 * Meldung zurueckgeben statt in eine Fehlerseite zu laufen.
 *
 * Wirft NICHT bei fehlender Rolle: der Aufrufer entscheidet, was er meldet.
 */
export async function istAdmin(): Promise<boolean> {
  const user = await requireExistingUser();
  const { getAthleteProfile } = await import("./repo");
  const profile = await getAthleteProfile(user.sub);
  return hatAdminZugang(profile.role);
}

/**
 * Wie requireExistingUser, verlangt aber Zugang zum Admin-Bereich.
 *
 * Ein Admin-Konto unterscheidet sich inhaltlich von einem normalen: es sieht
 * unter /admin, was die Engines entscheiden, und kann deren Schwellen
 * anpassen. Alle anderen Konten sehen die Seite gar nicht — weder im Menü
 * noch über die direkte Adresse.
 *
 * Zugang hat der Betreiber UND ein Mitgruender (lib/rollen.ts, seit
 * 03.11.2026) — beide mit demselben zweiten Faktor. Wer Betreiber ist, spielt
 * hier keine Rolle, nur fuer Telegram und das Kostenkonto des Marketings.
 */
export async function requireAdmin(): Promise<SessionPayload> {
  const user = await requireExistingUser();
  const { getAthleteProfile } = await import("./repo");
  const profile = await getAthleteProfile(user.sub);
  if (!hatAdminZugang(profile.role)) {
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
  // Wer sich trotzdem aussperrt (Geraet verloren): scripts/mfa-zuruecksetzen.mjs
  // laeuft mit dem geheimen Schluessel und braucht keine Anmeldung.
  const { mfaLage } = await import("./supabase/mfa");
  if (!(await mfaLage()).aktiv) redirect("/profil?mfa=pflicht");

  return user;
}

/**
 * Wie requireUser, prüft aber zusätzlich, ob das Konto noch existiert — und
 * meldet sonst sauber ab.
 *
 * WARUM: Ein Zugangs-Token gilt bis zu seinem Ablauf. Wird ein Konto gelöscht,
 * lief danach jede Seite in "Athletenprofil nicht gefunden" und einen 500er,
 * ohne jeden Weg zurück ausser das Cookie von Hand zu löschen. Beim Testen mit
 * Wegwerf-Konten ist genau das passiert.
 */
const kontoMemo = cache(pruefeKontoUndCode);

export async function requireExistingUser(): Promise<SessionPayload> {
  return kontoMemo();
}

async function pruefeKontoUndCode(): Promise<SessionPayload> {
  const user = await requireUser();
  const [row] = await db.select({ id: users.id }).from(users).where(eq(users.id, user.sub)).limit(1);

  // ── ZWEITER FAKTOR ──────────────────────────────────────────────────────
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
  const { fehltDerCode } = await import("./supabase/mfa");
  if (await fehltDerCode()) redirect("/login?schritt=code");

  if (!row) {
    // ── SITZUNG OHNE KONTO = OAUTH-NEULING ────────────────────────────────
    //
    // Nach einer Google-Anmeldung besteht eine gueltige Sitzung, aber es gibt
    // noch keine Zeile bei uns — der Einladungscode fehlt. Diese Person
    // abzumelden waere die falsche Antwort: sie muesste den ganzen Weg ueber
    // Google erneut gehen, nur weil sie auf einen anderen Link geklickt hat.
    //
    // Ein GELOESCHTES Konto landet hier nicht: loescheKontoUeberall raeumt
    // beide Seiten ab, danach gibt es auch keine Sitzung mehr.
    redirect("/willkommen");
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
  const [row] = await db.select({ id: users.id }).from(users).where(eq(users.id, user.sub)).limit(1);
  return Boolean(row);
}

export async function findUserByEmail(email: string) {
  const rows = await db.select().from(users).where(eq(users.email, email)).limit(1);
  return rows[0];
}
