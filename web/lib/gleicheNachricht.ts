// Dieselbe Nachricht zweimal: kein zweiter Zug.
//
// ── DER ANLASS (Analyse aller Chats, 15.11.2026; Entscheid 17.11.2026 ueber die Koordination) ─
// Ein Athlet schickte am 05.11. im Web-Chat dreimal denselben Text (192 Zeichen, um 16:54:26,
// 16:55:12 und 16:56:18). Die zweite Nachricht kam, waehrend der erste Zug noch lief, und der
// Web-Chat kennt keine Warteschlange wie der Messenger (lib/chatZug.ts): zwei Zuege liefen
// gleichzeitig, jeder baute den Plan anders um, und am Ende las er vier Antworten mit drei
// verschiedenen Plaenen fuer denselben Mittwoch (40, 55 und 65 Minuten). Seit dem 01.08.
// standen in der Produktion 87 solche Paare, bei 12 Konten.
//
// ── DIE REGEL ───────────────────────────────────────────────────────────────
// Derselbe Text desselben Athleten innerhalb von GLEICH_FENSTER_MIN Minuten startet keinen
// zweiten Zug:
//   - laeuft der erste noch: nichts tun (Messenger), der Web-Chat wartet auf ihn und zeigt
//     dessen Antwort — dort erreicht der Strom des ersten Zugs den Athleten nicht mehr;
//   - ist er beantwortet: die gespeicherte Antwort ohne Modell nochmals senden;
//   - ist er gescheitert (Fehlertext, Sperre, Absturz): normal laufen.
//
// ── WAS NICHT ZAEHLT (an den 87 Paaren gemessen) ─────────────────────────────
//   - Fotos und Anhaenge: mehrere Bilder kommen mit demselben Text an (bis zu sechs in einer
//     Sekunde), jedes ist eine eigene Nachricht.
//   - kurze Texte unter GLEICH_MIN_ZEICHEN: «Gerne», «Passt so», «Training war oke, rpe 4/10»
//     sind Antworten auf eine NEUE Frage, auch wenn sie gleich lauten.
//   - eine Wiederholung nach einem Fehlertext: der Coach hat selbst «schick sie nochmal» gesagt.
//
// ── WARUM IN DER DATENBANK ──────────────────────────────────────────────────
// Jeder Webhook-Aufruf und jede Web-Anfrage laeuft in einer eigenen Invocation (CLAUDE.md,
// Regel 6). Der Merker ist eine Zeile in rate_limits (Vorgang "gleiche-nachricht", Schluessel
// Konto und Pruefsumme des Texts), wie die Warteschlange des Messengers, ohne Migration:
//   fenster_start  Ankunft des Zugs, dem die Zeile gehoert; nach seiner Antwort deren Zeitpunkt
//                  (so kommt nie ein Morgengruss, der waehrend des Zugs dazwischenkam, zurueck)
//   treffer        0 laeuft, 1 beantwortet, 2 gescheitert
//   gesperrt_bis   Ankunft + GLEICH_FENSTER_MIN
// Ein Zug, der nach LAEUFT_HOECHSTENS_S noch "laeuft", ist tot (Vercel-Zeitdeckel 300 s,
// umgeht jedes finally): der naechste uebernimmt.

import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db";

const VORGANG = "gleiche-nachricht";

/** So lange zaehlt derselbe Text als dieselbe Nachricht. */
export const GLEICH_FENSTER_MIN = 10;
/** Kuerzere Texte sind oft eine Antwort auf eine neue Frage («Gerne», «Passt so»). */
export const GLEICH_MIN_ZEICHEN = 40;
/** Laenger laeuft kein Zug (maxDuration 300 s und Spielraum). Danach gilt er als gescheitert. */
export const LAEUFT_HOECHSTENS_S = 330;
/** So lange wartet der Web-Chat auf den ersten Zug — wie der Messenger in seiner Warteschlange. */
export const WEB_WARTEN_MS = 120_000;

const STATUS = { laeuft: 0, beantwortet: 1, gescheitert: 2 } as const;

/**
 * Woran eine Antwort zu erkennen ist, die keine war: der Coach sagt darin selbst, der Athlet
 * solle die Nachricht nochmal schicken (lib/llm/rueckfall.ts athletenFehlertext, die
 * Ersatztexte am Ende von lib/chatbot.ts und app/api/coach/route.ts).
 */
const FEHLER_SAETZE = [
  "Das hat gerade zu lange gedauert. Schick die Frage nochmal",
  "Ich kann dir gerade nicht antworten. Versuch es in ein paar Minuten nochmal",
  // Bis zum 23.12.2026 — steht noch in gespeicherten Antworten.
  "Ich komme im Moment nicht an mein Modell ran",
  "Da ist bei mir gerade etwas schiefgelaufen",
];

export function istFehlerAntwort(text: string): boolean {
  return !text.trim() || FEHLER_SAETZE.some((s) => text.includes(s));
}

/** Zaehlt diese Nachricht fuer die Regel? Rein, ohne Datenbank. */
export function zaehltAlsGleich(text: string, mitAnhang: boolean): boolean {
  return !mitAnhang && text.trim().length >= GLEICH_MIN_ZEICHEN;
}

function schluesselFuer(userId: string, text: string): string {
  return `${userId}:${createHash("sha256").update(text.trim()).digest("hex").slice(0, 32)}`;
}

/** Wem die Zeile gehoert: die Ankunft des Zugs, auf die Mikrosekunde (als Text, nie als Date). */
export type GleichMarke = { schluessel: string; seit: string };

export type GleichLage =
  /** Der erste (oder er uebernimmt von einem gescheiterten): normal laufen, am Ende melden. */
  | { art: "laeuft-jetzt"; marke: GleichMarke }
  /** Der erste Zug laeuft noch. */
  | { art: "laeuft-schon" }
  /** Der erste ist beantwortet: diese Antwort nochmals senden, ohne Modell und ohne zu speichern. */
  | { art: "beantwortet"; antwort: string };

/**
 * Meldet eine Nachricht an. Wirft nie: scheitert die Datenbank, laeuft der Zug wie bisher
 * (null) — lieber eine doppelte Antwort als keine.
 */
export async function meldeAn(userId: string, text: string): Promise<GleichLage | null> {
  try {
    const schluessel = schluesselFuer(userId, text);
    // Neu, oder die Zeile uebernehmen: Fenster vorbei, der erste gescheitert, oder er "laeuft"
    // seit mehr als LAEUFT_HOECHSTENS_S (tot).
    const neu = await db.execute(sql`
      insert into rate_limits (bucket, schluessel, fenster_start, treffer, gesperrt_bis)
      values (${VORGANG}, ${schluessel}, clock_timestamp(), ${STATUS.laeuft}, clock_timestamp() + make_interval(mins => ${GLEICH_FENSTER_MIN}))
      on conflict (bucket, schluessel) do update
        set fenster_start = excluded.fenster_start, treffer = ${STATUS.laeuft}, gesperrt_bis = excluded.gesperrt_bis
        where rate_limits.gesperrt_bis is null
           or rate_limits.gesperrt_bis < clock_timestamp()
           or rate_limits.treffer = ${STATUS.gescheitert}
           or (rate_limits.treffer = ${STATUS.laeuft} and rate_limits.fenster_start < clock_timestamp() - make_interval(secs => ${LAEUFT_HOECHSTENS_S}))
      returning fenster_start::text as seit
    `);
    const zeile = (neu.rows as { seit: string }[])[0];
    if (zeile) return { art: "laeuft-jetzt", marke: { schluessel, seit: zeile.seit } };

    const da = await db.execute(sql`
      select fenster_start::text as seit, treffer from rate_limits where bucket = ${VORGANG} and schluessel = ${schluessel}
    `);
    const erst = (da.rows as { seit: string; treffer: number }[])[0];
    if (!erst) return null;
    if (Number(erst.treffer) === STATUS.laeuft) return { art: "laeuft-schon" };
    const antwort = Number(erst.treffer) === STATUS.beantwortet ? await gespeicherteAntwort(userId, erst.seit) : null;
    if (antwort) return { art: "beantwortet", antwort };
    // Beantwortet, aber keine gespeicherte Antwort (eine Absage, die nicht in den Verlauf
    // kommt, oder ein geloeschter Verlauf): diesen Zug normal laufen lassen und uebernehmen.
    const ueber = await db.execute(sql`
      update rate_limits set fenster_start = clock_timestamp(), treffer = ${STATUS.laeuft},
        gesperrt_bis = clock_timestamp() + make_interval(mins => ${GLEICH_FENSTER_MIN})
      where bucket = ${VORGANG} and schluessel = ${schluessel} and fenster_start = ${erst.seit}::timestamptz
      returning fenster_start::text as seit
    `);
    const z2 = (ueber.rows as { seit: string }[])[0];
    return z2 ? { art: "laeuft-jetzt", marke: { schluessel, seit: z2.seit } } : null;
  } catch (err) {
    console.error(`[gleiche-nachricht] Pruefung fuer ${userId} fehlgeschlagen — laeuft wie bisher:`, err);
    return null;
  }
}

/**
 * Die Antwort des ersten Zugs. Beim Abschluss merkt sich die Zeile ihren Zeitpunkt
 * (`meldeErgebnis` setzt `fenster_start` auf die juengste Coach-Nachricht seit der Ankunft):
 * "die erste Coach-Nachricht nach der Frage" waere ein Morgengruss oder eine Rueckmeldung
 * nach dem Training gewesen, wenn sie waehrend des Zugs dazwischenkam.
 */
async function gespeicherteAntwort(userId: string, seit: string): Promise<string | null> {
  const r = await db.execute(sql`
    select content from coach_messages
    where user_id = ${userId} and role = 'assistant' and created_at = ${seit}::timestamptz
    limit 1
  `);
  return (r.rows as { content: string }[])[0]?.content ?? null;
}

/**
 * Der Zug ist fertig. Nur die eigene Zeile (seit), sonst gehoert sie laengst einem anderen.
 * Beantwortet: `fenster_start` wird der Zeitpunkt seiner Antwort, der juengsten Coach-Nachricht
 * seit der Ankunft (beide Chat-Wege speichern sie unmittelbar davor). Steht keine da (eine
 * Absage, die nicht in den Verlauf kommt), bleibt die Ankunft, und die naechste gleiche
 * Nachricht laeuft normal. Wirft nie.
 */
export async function meldeErgebnis(marke: GleichMarke | null | undefined, antwort: string | null): Promise<void> {
  if (!marke) return;
  const beantwortet = antwort != null && !istFehlerAntwort(antwort);
  const userId = marke.schluessel.split(":")[0];
  try {
    await db.execute(
      beantwortet
        ? sql`
          update rate_limits r set treffer = ${STATUS.beantwortet},
            fenster_start = coalesce((
              select max(m.created_at) from coach_messages m
              where m.user_id = ${userId} and m.role = 'assistant' and m.created_at >= r.fenster_start
            ), r.fenster_start)
          where r.bucket = ${VORGANG} and r.schluessel = ${marke.schluessel} and r.fenster_start = ${marke.seit}::timestamptz
        `
        : sql`
          update rate_limits set treffer = ${STATUS.gescheitert}
          where bucket = ${VORGANG} and schluessel = ${marke.schluessel} and fenster_start = ${marke.seit}::timestamptz
        `,
    );
  } catch (err) {
    console.error(`[gleiche-nachricht] Ergebnis nicht gespeichert:`, err);
  }
}

/**
 * Fuer den Web-Chat: laeuft der erste Zug noch, auf ihn warten. Liefert dann seine Antwort,
 * oder — ist er gescheitert oder dauert es zu lange — die Uebernahme fuer einen eigenen Zug.
 */
export async function meldeAnUndWarte(
  userId: string,
  text: string,
  opt: { maxMs?: number; pauseMs?: number } = {},
): Promise<GleichLage | null> {
  const bis = Date.now() + (opt.maxMs ?? WEB_WARTEN_MS);
  for (;;) {
    const lage = await meldeAn(userId, text);
    if (lage?.art !== "laeuft-schon") return lage;
    if (Date.now() >= bis) {
      console.warn(`[gleiche-nachricht] ${userId}: der erste Zug laeuft noch — dieser laeuft trotzdem.`);
      return null;
    }
    await new Promise((r) => setTimeout(r, opt.pauseMs ?? 2_000));
  }
}
