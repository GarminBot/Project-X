// Kostenprotokoll: jeder API-Aufruf wird mit seinem echten `usage` erfasst.
//
// PRINZIP: geschrieben wird IMMER, auch wenn der Aufruf danach fehlschlaegt.
// Ein Aufruf, der Tokens verbraucht hat, kostet Geld — ob der Athlet die
// Antwort je gesehen hat, spielt fuer die Rechnung keine Rolle. Genau daran
// ist Session 19 gescheitert: ein Retry-Sturm verbrannte tagelang Geld, und
// weil nur die erfolgreichen Nachrichten sichtbar waren, sah alles normal aus.

import { and, desc, eq, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import { apiUsage } from "@/db/schema";
import { vormonatsStart } from "./adminUebersicht";
import { kosten, leseVerbrauch, type Verbrauch } from "./pricing";
import { dayRangeZurich, todayIsoZurich } from "./time";

/** Ein einzelner Aufruf, der mehr kostet als das, wird geloggt. */
export const WARNUNG_PRO_AUFRUF_USD = 0.1;
/** Ein Athlet, der an einem Tag mehr verbraucht, wird geloggt. */
export const WARNUNG_PRO_TAG_USD = 0.25;

export type NutzungsEintrag = {
  userId: string;
  model: string;
  label: string;
  usage: unknown;
  cacheTtl?: "5m" | "1h";
  batch?: boolean;
  /** Wer bedient hat: "anthropic" oder der OpenRouter-Anbieter-Slug. */
  provider?: string | null;
  /** Dauer des Aufrufs in Millisekunden, falls der Aufrufer sie gestoppt hat. */
  durationMs?: number | null;
  /** Urspruenglich geroutetes Modell, falls gewechselt wurde. NULL = kein Rueckfall. */
  fallbackFrom?: string | null;
  /** Warum: sperre | provider_fehler | timeout. */
  fallbackGrund?: string | null;
};

/**
 * Verbucht einen Aufruf. Wirft nie — ein Fehler beim Protokollieren darf die
 * eigentliche Antwort nicht kippen (dieselbe Regel wie bei der Sync-Spur).
 */
export async function protokolliereNutzung(e: NutzungsEintrag): Promise<number> {
  const v = leseVerbrauch(e.usage);
  const betrag = kosten(e.model, v, { cacheTtl: e.cacheTtl, batch: e.batch });
  try {
    await db.insert(apiUsage).values({
      userId: e.userId,
      model: e.model,
      label: e.label,
      inputTokens: v.ein,
      cacheReadTokens: v.cacheGelesen,
      cacheWriteTokens: v.cacheGeschrieben,
      outputTokens: v.aus,
      costUsd: betrag,
      batch: e.batch ?? false,
      // ── EINE SCHREIBWEISE, SONST ZERFAELLT JEDE AUSWERTUNG ──────────────
      //
      // Der Name kommt roh aus OpenRouters Antwort und schwankt dort in der
      // Schreibweise: "DeepInfra" und "deepinfra" tauchen beide auf, dazu
      // Namen mit Leerzeichen ("Sail Research"). Ein `group by provider`
      // zerfaellt damit in mehrere Zeilen fuer denselben Anbieter — und genau
      // solche Abfragen sind die Grundlage der offenen Messungen (an welchem
      // Anbieter haengen die Timeouts?). Normalisiert wird HIER, an der
      // einzigen Schreibstelle: dann kann kein Aufrufer es vergessen.
      //
      // Nur klein und getrimmt, nicht weiter vereinheitlicht: aus
      // "Sail Research" ein "sail-research" zu machen waere eine Annahme
      // ueber OpenRouters Benennung, die niemand geprueft hat.
      provider: e.provider?.trim().toLowerCase() || null,
      durationMs: e.durationMs ?? null,
      reasoningTokens: v.denken ?? null,
      fallbackFrom: e.fallbackFrom ?? null,
      fallbackGrund: e.fallbackGrund ?? null,
    });
    if (betrag > WARNUNG_PRO_AUFRUF_USD) {
      console.warn(
        `[Kosten] Einzelner Aufruf ueber ${WARNUNG_PRO_AUFRUF_USD} $: ${betrag.toFixed(4)} $ ` +
          `(${e.model}, ${e.label}, ein=${v.ein} cacheR=${v.cacheGelesen} cacheW=${v.cacheGeschrieben} aus=${v.aus}, User ${e.userId})`,
      );
    }
  } catch (err) {
    console.error("protokolliereNutzung fehlgeschlagen:", err);
  }
  return betrag;
}

/**
 * Ein fester Betrag ohne Tokens — heute eine bezahlte WhatsApp-Vorlage
 * (lib/whatsappKosten.ts). Dieselbe Tabelle wie die Modellaufrufe, damit
 * Budget, Notbremse und /admin sie ohne eigenen Weg mitzaehlen. Wirft nie.
 */
export async function protokolliereFestbetrag(e: { userId: string; model: string; label: string; costUsd: number; provider?: string }): Promise<void> {
  try {
    await db.insert(apiUsage).values({ userId: e.userId, model: e.model, label: e.label, costUsd: e.costUsd, provider: e.provider ?? null });
  } catch (err) {
    console.error("protokolliereFestbetrag fehlgeschlagen:", err);
  }
}

/**
 * Der Schnitt, ab dem "dieser Monat" zaehlt — fuer Budget, Notbremse und
 * /admin derselbe. Exportiert, weil das Dashboard seine Hochrechnung durch
 * genau diese Zeitspanne teilt (lib/adminUebersicht.ts).
 */
export function monatsStart(): Date {
  const heute = todayIsoZurich();
  return new Date(`${heute.slice(0, 7)}-01T00:00:00Z`);
}

export type Kostenlage = {
  monatUsd: number;
  tagUsd: number;
  /** Verarbeitete Athleten-Nachrichten heute (fuer das Tages-Soft-Limit). */
  chatHeute: number;
};

/**
 * Ausgaben der GESAMTEN Installation im laufenden Monat.
 *
 * Bis hierher gab es nur ein Budget PRO Athlet. Zweihundert Konten unter je
 * 5 $ ergeben 1000 $, ohne dass irgendwo eine Zahl rot wird — die Kosten
 * wachsen linear mit jedem, der sich anmeldet, und niemand faengt das auf.
 *
 * Bewusst EINE Abfrage ueber alle Nutzer statt einer Summe ueber die
 * Einzelstaende: sie erfasst auch Zeilen ohne Nutzerbezug und kann nicht
 * auseinanderlaufen.
 */
export async function leseGesamtkosten(): Promise<number> {
  const [r] = await db
    .select({ s: sql<number>`coalesce(sum(${apiUsage.costUsd}), 0)` })
    .from(apiUsage)
    .where(gte(apiUsage.createdAt, monatsStart()));
  return Number(r?.s ?? 0);
}

/**
 * Konten, deren Monatsverbrauch eine Grenze erreicht hat — fuer den
 * Betreiber-Alarm im Waechter (app/api/cron/watchdog).
 *
 * Bis zum 15.09.2026 griff die Notbremse je Athlet still: der Athlet las
 * einen Satz, der Betreiber erfuhr es erst auf /admin. Eine Notbremse, die
 * greift, heisst aber fast immer "ein Skript, ein gestohlenes Cookie oder eine
 * Schleife im eigenen Code" — genau das will man am selben Tag wissen.
 *
 * EINE Abfrage ueber alle Konten (group by), nicht eine je Athlet.
 */
export async function leseKontenUeberGrenze(grenzeUsd: number): Promise<{ userId: string; monatUsd: number }[]> {
  if (!(grenzeUsd > 0)) return [];
  const rows = await db
    .select({ userId: apiUsage.userId, s: sql<number>`sum(${apiUsage.costUsd})` })
    .from(apiUsage)
    .where(gte(apiUsage.createdAt, monatsStart()))
    .groupBy(apiUsage.userId)
    .having(sql`sum(${apiUsage.costUsd}) >= ${grenzeUsd}`);
  return rows
    .filter((r): r is { userId: string; s: number } => typeof r.userId === "string" && r.userId.length > 0)
    .map((r) => ({ userId: r.userId, monatUsd: Number(r.s) }));
}

/**
 * Was jedes Konto im laufenden Monat gekostet hat — die Liste auf dem
 * Dashboard (/admin).
 *
 * Bis zum 24.09.2026 gab es die Kosten nur fuer EINEN Athleten (den oben
 * gewaehlten), eine Uebersicht ueber alle Konten fehlte. EINE Abfrage mit
 * group by, derselbe Monatsschnitt wie leseGesamtkosten: da `user_id` NOT
 * NULL ist, summieren sich die Zeilen genau zur Gesamtzahl darueber.
 */
export async function leseKostenJeKonto(): Promise<Map<string, { usd: number; aufrufe: number; chatUsd: number }>> {
  const rows = await db
    .select({
      userId: apiUsage.userId,
      usd: sql<number>`coalesce(sum(${apiUsage.costUsd}), 0)`,
      aufrufe: sql<number>`count(*)`,
      chatUsd: sql<number>`coalesce(sum(${apiUsage.costUsd}) filter (where ${apiUsage.label} = 'chat'), 0)`,
    })
    .from(apiUsage)
    .where(gte(apiUsage.createdAt, monatsStart()))
    .groupBy(apiUsage.userId);
  return new Map(rows.map((r) => [r.userId, { usd: Number(r.usd), aufrufe: Number(r.aufrufe), chatUsd: Number(r.chatUsd) }]));
}

/** Die Summe des Vormonats — derselbe Schnitt wie monatsStart, einen Monat frueher. */
export async function leseVormonatsKosten(): Promise<number> {
  const bis = monatsStart();
  const von = vormonatsStart(bis);
  const [r] = await db
    .select({ s: sql<number>`coalesce(sum(${apiUsage.costUsd}), 0)` })
    .from(apiUsage)
    .where(and(gte(apiUsage.createdAt, von), sql`${apiUsage.createdAt} < ${bis}`));
  return Number(r?.s ?? 0);
}

export async function leseKostenlage(userId: string): Promise<Kostenlage> {
  const { start, end } = dayRangeZurich(todayIsoZurich());
  const [monat] = await db
    .select({ s: sql<number>`coalesce(sum(${apiUsage.costUsd}), 0)` })
    .from(apiUsage)
    .where(and(eq(apiUsage.userId, userId), gte(apiUsage.createdAt, monatsStart())));
  const [tag] = await db
    .select({
      s: sql<number>`coalesce(sum(${apiUsage.costUsd}), 0)`,
      chat: sql<number>`count(*) filter (where ${apiUsage.label} = 'chat')`,
    })
    .from(apiUsage)
    .where(
      and(
        eq(apiUsage.userId, userId),
        gte(apiUsage.createdAt, start),
        sql`${apiUsage.createdAt} < ${end}`,
      ),
    );
  const tagUsd = Number(tag?.s ?? 0);
  if (tagUsd > WARNUNG_PRO_TAG_USD) {
    console.warn(`[Kosten] User ${userId} liegt heute bei ${tagUsd.toFixed(3)} $ (Warnschwelle ${WARNUNG_PRO_TAG_USD} $).`);
  }
  return {
    monatUsd: Number(monat?.s ?? 0),
    tagUsd,
    // Eine Chat-NACHRICHT kann zwei Aufrufe erzeugen (Werkzeug-Runde). Fuer
    // das Soft-Limit zaehlen Nachrichten, nicht Aufrufe — sonst haette ein
    // Athlet, dessen Fragen Werkzeuge ausloesen, nur das halbe Kontingent.
    chatHeute: Math.ceil(Number(tag?.chat ?? 0) / 2),
  };
}

/** Kompakte Auswertung fuer /admin. */
export type NutzungsReport = {
  monatUsd: number;
  tagUsd: number;
  aufrufe: number;
  proModell: { model: string; aufrufe: number; usd: number }[];
  proEtikett: { label: string; aufrufe: number; usd: number }[];
  cacheTrefferQuote: number | null;
  tokensProAufruf: number | null;
  /**
   * Wie oft auf einen anderen Anbieter gewechselt wurde, nach Grund.
   *
   * Der Zaehler, den Phase 4 verlangt: ein Rueckfall soll die AUSNAHME sein.
   * Steht hier eine hohe Zahl, laeuft etwas dauerhaft schief — und man sieht
   * es, ohne in Logs zu suchen.
   */
  rueckfaelle: { von: string; nach: string; grund: string; anzahl: number; usd: number }[];
  letzte: { at: Date; model: string; label: string; usd: number; ein: number; cacheR: number; cacheW: number; aus: number }[];
};

export async function leseNutzungsReport(userId: string): Promise<NutzungsReport> {
  const seit = monatsStart();
  const zeilen = await db
    .select()
    .from(apiUsage)
    .where(and(eq(apiUsage.userId, userId), gte(apiUsage.createdAt, seit)))
    .orderBy(desc(apiUsage.createdAt));
  const { start } = dayRangeZurich(todayIsoZurich());
  const proModell = new Map<string, { aufrufe: number; usd: number }>();
  const proEtikett = new Map<string, { aufrufe: number; usd: number }>();
  let monatUsd = 0;
  let tagUsd = 0;
  let gelesen = 0;
  let cachefaehig = 0;
  let tokens = 0;
  const rueck = new Map<string, { von: string; nach: string; grund: string; anzahl: number; usd: number }>();
  for (const z of zeilen) {
    monatUsd += z.costUsd;
    if (z.createdAt >= start) tagUsd += z.costUsd;
    const m = proModell.get(z.model) ?? { aufrufe: 0, usd: 0 };
    proModell.set(z.model, { aufrufe: m.aufrufe + 1, usd: m.usd + z.costUsd });
    const e = proEtikett.get(z.label) ?? { aufrufe: 0, usd: 0 };
    proEtikett.set(z.label, { aufrufe: e.aufrufe + 1, usd: e.usd + z.costUsd });
    gelesen += z.cacheReadTokens;
    // Nenner der Trefferquote ist alles, was gecacht SEIN KOENNTE — gelesen
    // plus frisch plus gerade geschrieben. Nur "gelesen/gesamt" waere
    // irrefuehrend: eine Anfrage, die den Cache erst anlegt, ist kein
    // Fehlschlag, aber auch kein Treffer.
    cachefaehig += z.cacheReadTokens + z.inputTokens + z.cacheWriteTokens;
    tokens += z.inputTokens + z.cacheReadTokens + z.cacheWriteTokens + z.outputTokens;
    if (z.fallbackFrom) {
      // Das ZIEL kommt aus der Zeile selbst (z.model), nicht aus der heutigen
      // Rueckfall-Regel — im selben Monatsfenster liegen Altzeilen mit echten
      // Claude-Rueckfaellen NEBEN neuen Kreuz-Rueckfaellen (Phase 4), und das
      // Ziel gehoert deshalb auch in den Schluessel, sonst mischen sie sich
      // unter einer Zeile (Review-Befund Phase 5).
      const k = `${z.fallbackFrom}|${z.model}|${z.fallbackGrund ?? "?"}`;
      const v = rueck.get(k) ?? { von: z.fallbackFrom, nach: z.model, grund: z.fallbackGrund ?? "?", anzahl: 0, usd: 0 };
      rueck.set(k, { ...v, anzahl: v.anzahl + 1, usd: v.usd + z.costUsd });
    }
  }
  const sortiert = <T extends { usd: number }>(m: Map<string, T>, key: string) =>
    [...m.entries()].map(([k, v]) => ({ [key]: k, ...v }) as never).sort((a, b) => (b as { usd: number }).usd - (a as { usd: number }).usd);
  return {
    monatUsd,
    tagUsd,
    aufrufe: zeilen.length,
    proModell: sortiert(proModell, "model"),
    proEtikett: sortiert(proEtikett, "label"),
    cacheTrefferQuote: cachefaehig > 0 ? gelesen / cachefaehig : null,
    tokensProAufruf: zeilen.length > 0 ? tokens / zeilen.length : null,
    rueckfaelle: [...rueck.values()].sort((a, b) => b.anzahl - a.anzahl),
    letzte: zeilen.slice(0, 15).map((z) => ({
      at: z.createdAt,
      model: z.model,
      label: z.label,
      usd: z.costUsd,
      ein: z.inputTokens,
      cacheR: z.cacheReadTokens,
      cacheW: z.cacheWriteTokens,
      aus: z.outputTokens,
    })),
  };
}

export type { Verbrauch };
