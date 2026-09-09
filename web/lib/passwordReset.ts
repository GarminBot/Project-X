// Passwort zuruecksetzen — Erzeugen, Einloesen, Aufraeumen.
//
// ── WAS HIER BEWUSST NOCH FEHLT ────────────────────────────────────────────
// Die ZUSTELLUNG. Ohne eigene Domain gibt es keinen Mailversand, also entsteht
// der Link heute auf /admin und wird von Hand weitergegeben (Telegram,
// persoenlich). Der Mechanismus selbst ist davon unberuehrt: kommt spaeter ein
// Mailversand dazu, ruft er `erzeugeReset` genauso auf und verschickt das
// Ergebnis. Deshalb steht hier eine Funktion und keine halbe Route.
//
// ── WARUM NUR DER HASH GESPEICHERT WIRD ────────────────────────────────────
// Ein Reset-Token ist bis zu seinem Ablauf ein vollwertiger Kontozugang. Wer
// die Datenbank liest — ein Backup, ein zu weit gefasster Admin-Blick, ein
// Leck — bekaeme mit Klartext-Tokens sofort Zugriff auf jedes Konto, fuer das
// gerade eines offen ist. Mit dem Hash bekommt er nichts. Dasselbe Prinzip wie
// beim Apple-Health-Zugriffstoken.
import { createHash, randomBytes } from "node:crypto";
import { and, eq, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { passwordResetTokens, users } from "@/db/schema";
import { pruefePasswort } from "./passwortRegeln";

/**
 * Eine Stunde. Kurz genug, dass ein liegengebliebener Link nicht monatelang
 * gilt, lang genug fuer den Weg ueber einen anderen Kanal.
 */
export const RESET_GUELTIG_MINUTEN = 60;

// Die Passwortregel liegt seit dem 09.09.2026 in lib/passwortRegeln.ts —
// derselben Datei, die auch die Live-Ansicht im Browser rendert. Vorher stand
// eine blosse Mindestlaenge an vier Stellen (hier, Signup-Route, zwei
// Formulare), und keine davon konnte dem Athleten sagen, WAS fehlt.
export { PASSWORT_MIN_LAENGE } from "./passwortRegeln";

function hashe(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Erzeugt ein Reset-Token und gibt es GENAU EINMAL im Klartext zurueck.
 *
 * Bestehende offene Tokens desselben Kontos werden dabei entwertet: sonst
 * haetten mehrere Anlaeufe mehrere gueltige Zugaenge hinterlassen, und der
 * aelteste waere am laengsten unbemerkt gueltig.
 */
export async function erzeugeReset(userId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db.delete(passwordResetTokens).where(eq(passwordResetTokens.userId, userId));
  await db.insert(passwordResetTokens).values({
    tokenHash: hashe(token),
    userId,
    expiresAt: new Date(Date.now() + RESET_GUELTIG_MINUTEN * 60_000),
  });
  return token;
}

export type ResetErgebnis = { ok: true } | { ok: false; fehler: string };

/**
 * Loest ein Token ein und setzt das neue Passwort.
 *
 * KEINE TRANSAKTION — zwei Schritte in zwei Systemen:
 *  1. Das Token wird mit einem BEDINGTEN UPDATE (usedAt IS NULL) verbraucht.
 *     Das ist der einzige atomare Schritt: zwei gleichzeitige Einloesungen
 *     desselben Links, genau eine gewinnt.
 *  2. Das Passwort setzt die Supabase-Admin-API (setzePasswortAlsAdmin); sie
 *     meldet dabei die bestehenden Sitzungen ab — der eigentliche Sinn eines
 *     Resets "weil jemand anders drin war".
 *
 * Eine Datenbank-Transaktion kann Schritt 2 nicht umfassen (fremdes System),
 * und den frueheren Zaehler users.token_version gibt es nicht mehr (Spalte am
 * 05.09.2026 gedroppt; die Sitzungen leben bei Supabase). Scheitert Schritt 2,
 * ist das Token schon verbraucht — der Athlet braucht einen neuen Link. Das
 * ist die richtige Richtung: ein Token, das nach einem Fehlschlag noch einmal
 * gilt, waere das gefaehrlichere Verhalten.
 *
 * ── DIE PASSWORTPRUEFUNG LIEGT VOR DEM VERBRAUCHEN ─────────────────────────
 * Und zwar VOLLSTAENDIG, inklusive der Punkte, die den Namen des Athleten
 * brauchen. Sonst verbrennt ein zu schwaches Passwort den Link, und der
 * naechste Versuch scheitert nicht mehr am Passwort, sondern an einem
 * "ungueltigen" Link — der Athlet suchte den Fehler dann garantiert an der
 * falschen Stelle.
 */
export async function loeseResetEin(token: string, neuesPasswort: string): Promise<ResetErgebnis> {
  const roh = token.trim();
  if (!roh) return { ok: false, fehler: "Der Link ist unvollständig." };
  // Erst ohne Kontext: was schon hieran scheitert, braucht keinen Datenbank-
  // Zugriff und laesst den Link garantiert unangetastet.
  const grob = pruefePasswort(neuesPasswort);
  if (!grob.ok) return { ok: false, fehler: grob.fehler as string };

  const [zeile] = await db
    .select()
    .from(passwordResetTokens)
    .where(eq(passwordResetTokens.tokenHash, hashe(roh)))
    .limit(1);

  // Bewusst EINE Meldung fuer "gibt es nicht", "schon benutzt" und
  // "abgelaufen": die Unterscheidung hilft nur jemandem, der Tokens raet.
  const ungueltig = { ok: false as const, fehler: "Dieser Link ist ungültig oder abgelaufen. Lass dir einen neuen geben." };
  if (!zeile || zeile.usedAt || zeile.expiresAt.getTime() < Date.now()) return ungueltig;

  // Jetzt mit Kontext. Die Seite /passwort-neu ist oeffentlich und kennt
  // weder Name noch Adresse — sie kann diesen Punkt also gar nicht anzeigen
  // (sie kuendigt ihn stattdessen als Satz an). Geprueft wird er hier.
  const [inhaber] = await db
    .select({ email: users.email, name: users.name })
    .from(users)
    .where(eq(users.id, zeile.userId))
    .limit(1);
  const genau = pruefePasswort(neuesPasswort, inhaber);
  if (!genau.ok) return { ok: false, fehler: genau.fehler as string };

  // Das Verbrauchen ist die Bedingung: zwei gleichzeitige Einloesungen
  // desselben Links duerfen nicht beide das Passwort setzen.
  const verbraucht = await db
    .update(passwordResetTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(passwordResetTokens.tokenHash, zeile.tokenHash), isNull(passwordResetTokens.usedAt)))
    .returning({ h: passwordResetTokens.tokenHash });
  if (verbraucht.length === 0) return ungueltig;

  // Ueber die Admin-API, weil hier keine Sitzung des Athleten vorliegt.
  // Gemessen: dieser Weg meldet bestehende Sitzungen ab — genau das muss ein
  // Reset leisten, sein Zweck ist ja, jemanden auszusperren.
  const { setzePasswortAlsAdmin } = await import("./supabase/konto");
  const geschrieben = await setzePasswortAlsAdmin(zeile.userId, neuesPasswort);
  if (!geschrieben.ok) return { ok: false, fehler: geschrieben.fehler };
  return { ok: true };
}

/**
 * Raeumt abgelaufene und verbrauchte Tokens weg.
 *
 * Ohne das waechst die Tabelle unbegrenzt — und ein verbrauchtes Token ist
 * nichts, was man aufheben will. Laeuft beim Erzeugen des naechsten Tokens
 * mit, also ohne eigenen Zeitplan.
 */
export async function raeumeResetTokens(): Promise<void> {
  try {
    await db
      .delete(passwordResetTokens)
      .where(or(lt(passwordResetTokens.expiresAt, new Date()), sql`${passwordResetTokens.usedAt} is not null`));
  } catch (err) {
    console.warn("raeumeResetTokens fehlgeschlagen:", err);
  }
}

/**
 * Passwortwechsel durch den angemeldeten Athleten selbst.
 *
 * Das alte Passwort wird verlangt — sonst koennte jemand, der ein fremdes
 * offenes Geraet erwischt, das Konto uebernehmen, ohne das Passwort zu kennen.
 * Der Vergleich laeuft ueber bcrypt und ist damit von sich aus zeitkonstant.
 */
export async function wechslePasswort(
  userId: string,
  altesPasswort: string,
  neuesPasswort: string,
): Promise<ResetErgebnis> {
  if (altesPasswort === neuesPasswort) {
    return { ok: false, fehler: "Das neue Passwort ist dasselbe wie das alte." };
  }
  // Das alte Passwort wird gegen SUPABASE geprueft — dort liegen die
  // Zugangsdaten. Diese Pruefung bleibt bewusst bestehen, obwohl Supabase
  // einen Wechsel innerhalb von 24 Stunden nach der Anmeldung auch ohne
  // Nachweis zuliesse: wer ein fremdes offenes Geraet erwischt, soll das Konto
  // nicht uebernehmen koennen, ohne das Passwort zu kennen.
  const [u] = await db
    .select({ email: users.email, name: users.name })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  // Das NEUE Passwort zuerst: die Pruefung ist kostenlos, und ein
  // Netzwerkaufruf gegen Supabase fuer einen Versuch, der ohnehin scheitert,
  // waere verschwendet.
  const neu = pruefePasswort(neuesPasswort, u);
  if (!neu.ok) return { ok: false, fehler: neu.fehler as string };
  const { passwortStimmt } = await import("./supabase/konto");
  if (!u || !(await passwortStimmt(u.email, altesPasswort))) {
    return { ok: false, fehler: "Das aktuelle Passwort stimmt nicht." };
  }
  // Der Schreibvorgang liegt in lib/supabase/konto.ts, damit auth.users und
  // public.users nie auseinanderlaufen. Wuerde hier nur public.users
  // beschrieben, gaelte nach der Umstellung weiterhin das ALTE Passwort und
  // das neue nie — die Oberflaeche meldete trotzdem Erfolg.
  const { wechsleEigenesPasswort } = await import("./supabase/konto");
  const geschrieben = await wechsleEigenesPasswort(userId, neuesPasswort);
  if (!geschrieben.ok) return { ok: false, fehler: geschrieben.fehler };
  return { ok: true };
}

/**
 * Meldet die ANDEREN Geraete ab — das gerade benutzte bleibt angemeldet.
 *
 * Laeuft ueber Supabases signOut mit scope "others" (siehe unten). Gibt nichts
 * zurueck: ein frisches Cookie braucht es nicht, weil diese Sitzung gar nicht
 * angefasst wird — sonst wuerde sich der Athlet mit diesem Knopf als Erstes
 * selbst hinauswerfen. Der Name stammt noch aus der Zeit des Zaehlers
 * users.token_version, der alle Sitzungen auf einmal entwertete.
 */
export async function meldeAlleGeraeteAb(userId: string): Promise<void> {
  // signOut mit scope "others": gemessen meldet das die anderen Geraete ab und
  // laesst dieses angemeldet. Der frueher genutzte Zaehler users.token_version
  // hat bei einer Supabase-Sitzung keine Wirkung und ist entfallen.
  const { meldeAndereGeraeteAb } = await import("./supabase/konto");
  await meldeAndereGeraeteAb(userId);
}
