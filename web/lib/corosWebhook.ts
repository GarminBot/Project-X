// Echtheitspruefung und Lesen der COROS-Pushes (Abschnitte 5.3 und 5.5).
//
// ── WIE COROS SICH AUSWEIST ────────────────────────────────────────────────
//
// Beide Pushes tragen `client` und `secret` — zwei Werte, die COROS beim
// Freischalten des Push-Dienstes vergibt (1.2: "COROS will assign the client
// and secret used for verification"). Beim Workout-Push stehen sie laut 5.3.3
// im HEADER; beim Tagesdaten-Push nennt 5.5.3 sie in der Parametertabelle
// neben signature/nonce/timestamp, die "in the URL of the push request"
// stehen. Gelesen wird deshalb an beiden Stellen, Header zuerst.
//
// Das ist ein GETEILTES GEHEIMNIS, kein HMAC ueber den Rumpf wie bei WHOOP.
// Wer es kennt, kann einen Push nachbauen. Deshalb gilt hier dieselbe Regel
// wie beim Wahoo- und Strava-Webhook: die Nutzlast ist nur der AUSLOESER
// (welche openId, welcher Tag) — gespeichert wird, was der anschliessende
// Abruf mit dem eigenen Athleten-Token holt. Mit einem geleakten Geheimnis
// laesst sich damit hoechstens ein Sync anstossen, kein Training erfinden.
//
// ── WAS NICHT GEPRUEFT WERDEN KANN, UND WARUM DAS HIER STEHT ───────────────
//
// 5.5.1 verlangt zusaetzlich, "the signature information: signature, nonce,
// and timestamp" zu pruefen — sagt aber NIRGENDS in V2.1.1, wie die Signatur
// gebildet wird (kein Algorithmus, keine Feldreihenfolge, kein Schluessel).
// Eine geratene HMAC-Formel wuerde entweder jeden echten Push abweisen oder,
// schlimmer, gruen bleiben und nichts messen. Geprueft wird deshalb, was
// belegt ist: client/secret in konstanter Zeit, und der Zeitstempel gegen
// Wiedereinspielung, sobald er lesbar ist. Liefert COROS den Algorithmus
// nach, kommt er in `pruefeSignatur` — an genau eine Stelle.

import { timingSafeEqual } from "node:crypto";

/** Zeitstempel aelter oder juenger als das gilt als Wiedereinspielung. */
export const COROS_ZEIT_TOLERANZ_MS = 10 * 60 * 1000;

export type PushPruefung = { ok: true } | { ok: false; status: 401 | 503; grund: string };

function gleich(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Die erwarteten Werte. COROS_PUSH_CLIENT/SECRET sind die vom Push-Dienst
 * vergebenen; fehlen sie, gelten die OAuth-Zugangsdaten — die Referenz laesst
 * offen, ob es dieselben sind, und ein Betreiber, der nur eines eintraegt,
 * soll nicht raetseln, warum jeder Push mit 401 endet.
 */
export function corosPushZugangsdaten(): { client: string; secret: string } | null {
  const client = process.env.COROS_PUSH_CLIENT || process.env.COROS_CLIENT_ID;
  const secret = process.env.COROS_PUSH_SECRET || process.env.COROS_CLIENT_SECRET;
  return client && secret ? { client, secret } : null;
}

function wert(headers: Headers, url: URL, name: string): string | null {
  return headers.get(name) ?? url.searchParams.get(name);
}

/**
 * Gemeinsame Pruefung beider Push-Endpunkte.
 * `zeitPflicht`: beim Tagesdaten-Push kuendigt die Referenz einen Zeitstempel
 * an — ist er da, muss er passen; fehlt er, gilt client/secret allein.
 */
export function pruefeCorosPush(headers: Headers, url: URL, jetzt = Date.now()): PushPruefung {
  const erwartet = corosPushZugangsdaten();
  if (!erwartet) return { ok: false, status: 503, grund: "COROS_PUSH_CLIENT/COROS_PUSH_SECRET (oder COROS_CLIENT_ID/SECRET) sind nicht gesetzt." };

  const client = wert(headers, url, "client");
  const secret = wert(headers, url, "secret");
  if (!client || !secret) return { ok: false, status: 401, grund: "client oder secret fehlt." };
  if (!gleich(client, erwartet.client) || !gleich(secret, erwartet.secret)) {
    return { ok: false, status: 401, grund: "client/secret stimmen nicht." };
  }

  const ts = wert(headers, url, "timestamp");
  if (ts) {
    const roh = Number(ts);
    if (Number.isFinite(roh)) {
      // Sekunden oder Millisekunden — COROS nennt die Einheit nicht.
      const ms = roh < 1e11 ? roh * 1000 : roh;
      if (Math.abs(jetzt - ms) > COROS_ZEIT_TOLERANZ_MS) {
        return { ok: false, status: 401, grund: "Zeitstempel ausserhalb des Toleranzfensters." };
      }
    }
  }
  return pruefeSignatur();
}

/**
 * Platzhalter mit Absicht: die Referenz V2.1.1 dokumentiert keinen
 * Signatur-Algorithmus (siehe Kopfkommentar). Sobald er bekannt ist, bekommt
 * diese Funktion Header und URL und prueft `signature` gegen `nonce`,
 * `timestamp` und das Geheimnis; bis dahin ist die Signatur eine Angabe,
 * keine Pruefung — und das steht hier, statt still gruen zu sein.
 */
export function pruefeSignatur(): PushPruefung {
  return { ok: true };
}

// ── Nutzlast lesen ──────────────────────────────────────────────────────────

export type SportPush = { openId: string; labelId: string | null };

/** 5.3: {sportDataList:[{openId, labelId, ...}]} -> wer und welche Einheit. */
export function leseSportPush(body: unknown): SportPush[] {
  const liste = (body as { sportDataList?: unknown })?.sportDataList;
  if (!Array.isArray(liste)) return [];
  const out: SportPush[] = [];
  for (const e of liste) {
    if (!e || typeof e !== "object") continue;
    const r = e as Record<string, unknown>;
    const openId = typeof r.openId === "string" ? r.openId.trim() : "";
    if (!openId) continue;
    const labelId = r.labelId != null ? String(r.labelId) : null;
    out.push({ openId, labelId });
  }
  return out;
}

/** 5.5: {batchDailyList:[{openId, dailyList:[...]}]} -> openIds mit Tagen. */
export function leseDailyPush(body: unknown): { openId: string; tage: number }[] {
  const liste = (body as { batchDailyList?: unknown })?.batchDailyList;
  if (!Array.isArray(liste)) return [];
  const out: { openId: string; tage: number }[] = [];
  for (const e of liste) {
    if (!e || typeof e !== "object") continue;
    const r = e as Record<string, unknown>;
    const openId = typeof r.openId === "string" ? r.openId.trim() : "";
    if (!openId) continue;
    out.push({ openId, tage: Array.isArray(r.dailyList) ? r.dailyList.length : 0 });
  }
  return out;
}

/** Eindeutige openIds, Reihenfolge des ersten Auftretens. */
export function eindeutigeOpenIds(eintraege: { openId: string }[]): string[] {
  return [...new Set(eintraege.map((e) => e.openId))];
}

// ── Antworten ───────────────────────────────────────────────────────────────

/**
 * COROS liest den RUMPF, nicht den Statuscode: "0000 - success. All other
 * codes indicate failure. It will retry push." (5.3.4). Ein Erfolg muss also
 * exakt so aussehen; alles andere loest bis zu zwei Wiederholungen aus und
 * nach 24 Stunden eine Meldung an den Partner.
 */
export function corosOk(): Response {
  return Response.json({ result: "0000", message: "ok" }, { headers: { "cache-control": "no-store" } });
}

export function corosAbgelehnt(p: { status: 401 | 503; grund: string }): Response {
  return Response.json(
    { result: p.status === 503 ? "5030" : "4010", message: p.grund },
    { status: p.status, headers: { "cache-control": "no-store" } },
  );
}
