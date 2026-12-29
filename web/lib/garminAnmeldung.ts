/**
 * Die Anmeldung bei Garmin haengt am Konto, nicht am Browser.
 *
 * ── WARUM ──────────────────────────────────────────────────────────────────
 * Auf dem Handy kommt die Antwort von Garmin oft in einem ANDEREN Browser an als
 * dem, in dem jemand auf «Offiziell verbinden» getippt hat: angefangen im Browser
 * von Telegram oder in der App auf dem Startbildschirm, zurueck im Browser des
 * Geraets. Bis zum 29.12.2026 lagen state und PKCE-Geheimnis in zwei Cookies. Im
 * anderen Browser fehlten sie, und vom 24. bis 28.12. scheiterte bei allen vier
 * Konten, die verbinden wollten, der erste Versuch.
 *
 * ── WIE ────────────────────────────────────────────────────────────────────
 * Der state traegt seinen Zeitpunkt und eine Pruefsumme ueber Konto, Zeitpunkt
 * und Zufall. Das PKCE-Geheimnis wird aus Konto und state gerechnet. Beides kann
 * der Server in jedem Browser nachrechnen, in dem dasselbe Konto angemeldet ist.
 * Gespeichert wird nichts, also kann auch nichts fehlen oder liegenbleiben.
 *
 * ── WAS DAS WEITERHIN VERHINDERT ───────────────────────────────────────────
 * Wer mit dem eigenen Konto anfaengt und die Rueckleitung jemand anderem schickt,
 * haengt damit kein Garmin-Konto um: dort ist ein anderes Konto angemeldet, die
 * Pruefsumme stimmt nicht, und Garmin lehnte das Geheimnis ein zweites Mal ab.
 * Deshalb wird OHNE SITZUNG NIE VERBUNDEN, auch wenn der state echt ist: sonst
 * landeten die Gesundheitsdaten eines anderen im eigenen Konto. Wer im neuen
 * Browser nicht angemeldet ist, meldet sich an und kommt dann hierher zurueck
 * (GARMIN_RUECKKEHR, lib/anmeldeZiel.ts).
 *
 * Der Schluessel ist aus ENCRYPTION_KEY abgeleitet, mit eigenem Zweck-Text (wie
 * in lib/abmelden.ts). Importfrei bis auf node:crypto, damit der Test es direkt
 * ausfuehrt.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * So lange darf es vom Tippen bis zur Rueckkehr dauern. Grosszuegig, denn darin
 * steckt das Suchen des Garmin-Passworts und oft noch die Anmeldung bei uns.
 */
export const GARMIN_ANMELDUNG_MINUTEN = 30;

/** 8 Zeichen Sekunden und 8 Zeichen Zufall, dahinter 32 Zeichen Pruefsumme, alles Hex. */
const FORM = /^([0-9a-f]{16})([0-9a-f]{32})$/;

function rechne(zweck: "state" | "pkce", userId: string, wert: string): Buffer {
  const roh = process.env.ENCRYPTION_KEY?.trim();
  if (!roh) throw new Error("ENCRYPTION_KEY fehlt (siehe web/.env.local).");
  const schluessel = createHmac("sha256", roh).update("sniixx-garmin-anmeldung-v1").digest();
  return createHmac("sha256", schluessel).update(`${zweck}.${userId}.${wert}`).digest();
}

const pruefsumme = (userId: string, kopf: string) => rechne("state", userId, kopf).toString("hex").slice(0, 32);
const geheimnis = (userId: string, state: string) => rechne("pkce", userId, state).toString("base64url");

/** Was in die Adresse der Freigabeseite gehoert (garminAuthorizeUrl). Das Geheimnis selbst bleibt hier. */
export function beginneGarminAnmeldung(userId: string, jetzt = Date.now()): { state: string; challenge: string } {
  const kopf = Math.floor(jetzt / 1000).toString(16).padStart(8, "0") + randomBytes(4).toString("hex");
  const state = kopf + pruefsumme(userId, kopf);
  return { state, challenge: createHash("sha256").update(geheimnis(userId, state)).digest("base64url") };
}

export type GarminAnmeldung = { verifier: string } | { grund: "unlesbar" | "anderes Konto" | "abgelaufen" };

/**
 * Gehoert diese Rueckleitung zu einer Anmeldung, die DIESES Konto eben begonnen hat?
 *
 * "anderes Konto" heisst genau genommen: die Pruefsumme stimmt fuer dieses Konto
 * nicht. Bei einem state in der richtigen Form gibt es dafuer im Alltag nur einen
 * Grund, naemlich zwei Sniixx-Konten in zwei Browsern.
 */
export function pruefeGarminAnmeldung(userId: string, state: string | null, jetzt = Date.now()): GarminAnmeldung {
  const teile = FORM.exec(state ?? "");
  if (!teile) return { grund: "unlesbar" };
  const [ganz, kopf, summe] = teile;
  if (!timingSafeEqual(Buffer.from(summe), Buffer.from(pruefsumme(userId, kopf)))) return { grund: "anderes Konto" };
  const begonnen = Number.parseInt(kopf.slice(0, 8), 16) * 1000;
  if (jetzt - begonnen > GARMIN_ANMELDUNG_MINUTEN * 60_000) return { grund: "abgelaufen" };
  return { verifier: geheimnis(userId, ganz) };
}
