// Zugang zu den INTERNEN Routen (app/api/internal/*): Server-zu-Server, nie
// ein Browser, nie ein externer Dienst.
//
// Bis zum 05.09.2026 sicherte EIN Geheimnis (CRON_SECRET) zwei verschiedene
// Dinge: die Cron-Routen, die ein externer Dienst per URL aufruft — dort MUSS
// der Query-Parameter ?secret= erlaubt sein, sonst laesst sich von aussen
// nicht mehr feststellen, ob ein Aufruf ankommt oder abgewiesen wird —, und
// die internen Routen, die eine FREMDE userId entgegennehmen (plan-regenerate,
// athlete-tick, proactive). Der Query-Parameter landet in Vercel- und
// cron-job.org-Logs. Wer eines der Logs sieht, konnte damit fuer jeden
// Athleten Neuplanungen ausloesen — gedrosselt, aber unnoetig.
//
// Jetzt: eigenes INTERNAL_SECRET, NUR als Bearer-Header, NIE in der URL.
//
// RUECKFALL auf CRON_SECRET, solange INTERNAL_SECRET nicht gesetzt ist. Ohne
// den waere der Deploy vor dem Eintragen der Variable ein stiller Ausfall von
// Plan-Neuerstellung, proaktiven Nachrichten und Fan-out — genau die Klasse
// "Deploy ohne Env", die dieses Projekt mehrfach Tage gekostet hat. Der
// Rueckfall ist der ALTE Zustand, nicht schlechter; die Trennung wirkt, sobald
// die Variable steht (DEPLOYMENT.md, Umgebungsvariablen).
//
// VERGLEICH IN KONSTANTER ZEIT: ein `===` auf Strings bricht beim ersten
// abweichenden Byte ab und verraet ueber die Laufzeit, wie viele Zeichen
// stimmten. Ueber HTTPS und mit 32+ Byte Geheimnis ist das praktisch nicht
// ausnutzbar — aber timingSafeEqual kostet nichts (Vorbild:
// app/api/webhooks/wahoo/route.ts, wo der Token der EINZIGE Schutz ist).
import { timingSafeEqual } from "node:crypto";

/**
 * Das Geheimnis fuer interne Aufrufe — INTERNAL_SECRET, sonst CRON_SECRET.
 *
 * ── ZU ENTFERNEN, SOBALD INTERNAL_SECRET STEHT (Notiz vom 07.09.2026) ──────
 * Der Rueckfall auf CRON_SECRET bleibt absichtlich, bis INTERNAL_SECRET in
 * Vercel fuer Production UND Preview eingetragen ist (der Betreiber macht
 * das; /admin → Umgebungsvariablen zeigt, ob es gesetzt ist). Danach gehoert
 * die `|| process.env.CRON_SECRET`-Haelfte raus — sonst schuetzt ein
 * versehentlich geloeschtes INTERNAL_SECRET die internen Routen still wieder
 * mit dem Geheimnis, das per Bauart in URLs und Logs steht. Beim Entfernen:
 * die Querbezugs-Pruefung in lib/umgebung.ts (CRON_SECRET != INTERNAL_SECRET)
 * bleibt, tests/internalAuth.test.mjs anpassen.
 */
export function internesGeheimnis(): string | undefined {
  return process.env.INTERNAL_SECRET || process.env.CRON_SECRET || undefined;
}

/** Nur der Bearer-Header. Ein ?secret= in der URL zaehlt hier NIE. */
export function istInternerAufruf(req: Request): boolean {
  const erwartet = internesGeheimnis();
  if (!erwartet) return false;
  const header = req.headers.get("authorization") ?? "";
  return gleich(header, `Bearer ${erwartet}`);
}

/**
 * Der Header, den ein Aufrufer mitschickt — an EINER Stelle, damit Aufrufer
 * und Pruefer nie auseinanderlaufen koennen. Wer den Header von Hand aus
 * process.env baut, faellt in tests/internalAuth.test.mjs.
 */
export function internerAuthHeader(): Record<string, string> {
  return { authorization: `Bearer ${internesGeheimnis() ?? ""}` };
}

/** Stringvergleich in konstanter Zeit; ungleiche Laenge ist ohnehin falsch. */
export function gleich(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}
