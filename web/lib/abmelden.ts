/**
 * Abbestellen mit einem Klick (RFC 8058) — fuer Mails, die regelmaessig
 * kommen, ohne dass jemand sie einzeln anstoesst. Heute ist das genau eine:
 * der Wochen-Ernaehrungsplan (lib/essplanVersand.ts). Bestaetigungen,
 * Passwort-Links und Hinweise zum Abo bekommen KEINEN Abmeldekopf: wer die
 * abbestellt, verliert den Zugang zu seinem Konto, nicht eine Werbung.
 *
 * WARUM: Gmail und Yahoo verlangen fuer regelmaessige Mails den Kopf
 * List-Unsubscribe samt List-Unsubscribe-Post und zeigen daraus neben dem
 * Absender einen "Abbestellen"-Knopf. Fehlt er, bleibt dem Empfaenger nur
 * "Spam melden", und jede solche Meldung kostet die Zustellung aller
 * Sniixx-Mails, auch der Passwort-Links. Das Schweizer UWG (Art. 3 lit. o)
 * verlangt fuer Massenwerbung ebenfalls einen einfachen Weg hinaus.
 *
 * DER LINK: /api/abmelden?u=<userId>&z=<zweck>&t=<Token>. Das Token ist ein
 * HMAC ueber Zweck und Konto — erraten laesst es sich nicht, und ein Token
 * fuer den Essplan bestellt nichts anderes ab. Es laeuft nicht ab: ein
 * Abmeldelink in einer alten Mail muss auch nach Monaten noch wirken.
 * Der Schluessel ist aus ENCRYPTION_KEY abgeleitet (eigener Zweck-Text,
 * damit das Token nie etwas anderes bedeutet als "abbestellen"); ohne
 * Schluessel gibt es keinen Link statt eines unsicheren.
 *
 * Importfrei bis auf node:crypto, damit der Test es direkt ausfuehrt.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export const ABMELDE_ZWECKE = ["essplan"] as const;
export type AbmeldeZweck = (typeof ABMELDE_ZWECKE)[number];

export function istAbmeldeZweck(z: unknown): z is AbmeldeZweck {
  return typeof z === "string" && (ABMELDE_ZWECKE as readonly string[]).includes(z);
}

function schluessel(): Buffer | null {
  const roh = process.env.ENCRYPTION_KEY?.trim();
  if (!roh) return null;
  return createHmac("sha256", roh).update("sniixx-abmelden-v1").digest();
}

export function abmeldeToken(userId: string, zweck: AbmeldeZweck): string | null {
  const k = schluessel();
  if (!k) return null;
  return createHmac("sha256", k).update(`${zweck}.${userId}`).digest("base64url");
}

export function pruefeAbmeldeToken(userId: string, zweck: string, token: string): boolean {
  if (!istAbmeldeZweck(zweck) || !userId || !token) return false;
  const erwartet = abmeldeToken(userId, zweck);
  if (!erwartet) return false;
  const a = Buffer.from(token);
  const b = Buffer.from(erwartet);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Die Adresse, die im Kopf und im Fuss der Mail steht — oder null ohne Schluessel. */
export function abmeldeLink(basis: string, userId: string, zweck: AbmeldeZweck): string | null {
  const t = abmeldeToken(userId, zweck);
  if (!t) return null;
  const q = new URLSearchParams({ u: userId, z: zweck, t });
  return `${basis.replace(/\/+$/, "")}/api/abmelden?${q.toString()}`;
}

/**
 * Die zwei Kopfzeilen fuer RFC 8058. Nur https, kein mailto: eine Abmeldung
 * per Mail muesste jemand von Hand erledigen, und genau das faellt aus.
 */
export function abmeldeKopf(link: string | null): Record<string, string> | undefined {
  if (!link) return undefined;
  return { "List-Unsubscribe": `<${link}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" };
}
