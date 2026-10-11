// Der Lauf einer Rolle — die Werkzeug-Schleife.
//
// Vor dem ersten Modellaufruf prueft der Code, ob die Rolle ueberhaupt laufen
// darf: Gesamt-Aus, Rolle aus, Verbindung fehlt, Agenten-Budget aufgebraucht,
// Modell-Gesamtbudget ueber 80 % (der Coach der Athleten hat Vorrang), kein
// Betreiber-Konto fuer die Kostenbuchung. Jeder Grund steht im Lauf.
//
// Dann: hoechstens MAX_RUNDEN Modellaufrufe, hoechstens LAUF_FRIST_MS, jeder
// Aufruf in api_usage unter marketing:<rolle> gebucht.

import type Anthropic from "@anthropic-ai/sdk";
import { count, eq, and } from "drizzle-orm";
import { db } from "@/db";
import { connections, marketingLaeufe } from "@/db/schema";
import { gesamtlage } from "../budget";
import { chatAufruf, textAus } from "../llm/chatAufruf";
import { routeMarketing } from "../modelRouting";
import { protokolliereNutzung } from "../usage";
import { betreiberId } from "./betreiber";
import { ladeEinstellungen, type MarketingEinstellungen } from "./einstellungen";
import { agentenkostenUsd, ladeUebersicht, MARKETING_LABEL_PRAEFIX, monatsAnfang, type Uebersicht } from "./kennzahlenLaden";
import { kapazitaetErlaubtWachstum, werbebudget, type Budget } from "./leitplanken";
import { anlassText, baueSystem } from "./prompt";
import { zweiteMeinungFuer } from "./rechtMeinung";
import { ROLLE_VON, type RolleId } from "./rollen";
import { fuehreWerkzeugAus, werkzeugeFuer, type WerkzeugKontext } from "./werkzeuge";
import { verbindungen } from "./zugaenge";

export const MAX_RUNDEN = 8;
export const LAUF_FRIST_MS = 150_000;
/**
 * Nach so viel Zeit startet ein Lauf keine neue Runde mehr. Gemessen am
 * 09.10.2026 mit dem echten Modell: eine Runde auf DeepSeek V4 Pro dauerte bis
 * 108 s; der SEO-Experte schreibt einen ganzen Artikel in EINEM Werkzeugaufruf
 * und brauchte 273 s samt Rueckfall. Er bekommt deshalb mehr Zeit — der Takt
 * startet ihn nur, solange genug uebrig ist (TAKT_ROLLEN_FRIST_MS).
 */
export function laufFrist(rolle: RolleId): number {
  return rolle === "seo" ? 240_000 : LAUF_FRIST_MS;
}

export type Anlass = WerkzeugKontext["anlass"];

export type LaufErgebnis = {
  laufId: string | null;
  status: "fertig" | "fehler" | "uebersprungen";
  text: string;
  kostenUsd: number;
  vorschlaege: number;
};

/** Die Lage, die jeder Lauf braucht — einmal je Takt berechnet und geteilt. */
export type Lagebild = {
  einst: MarketingEinstellungen;
  uebersicht: Uebersicht;
  budget: Budget;
  kapazitaet: { ok: boolean; grund: string };
  modellAnteil: number;
};

export async function stravaPlaetzeFrei(): Promise<number | null> {
  const grenze = Number(process.env.STRAVA_KAPAZITAET ?? "10");
  if (!Number.isFinite(grenze) || grenze <= 0) return null;
  const [r] = await db.select({ n: count() }).from(connections).where(eq(connections.provider, "strava"));
  return Math.max(0, grenze - Number(r?.n ?? 0));
}

export async function ladeLagebild(jetzt = new Date(), einst?: MarketingEinstellungen): Promise<Lagebild> {
  const e = einst ?? (await ladeEinstellungen());
  const uebersicht = await ladeUebersicht(e, jetzt);
  const budget = werbebudget({ e, kohorten: uebersicht.kohortenZusammen, rohertragBezahlt90Rappen: uebersicht.rohertragBezahlt90Rappen, jetzt });
  let modellAnteil = 0;
  try {
    modellAnteil = (await gesamtlage()).anteil;
  } catch {
    modellAnteil = 0;
  }
  const kapazitaet = kapazitaetErlaubtWachstum({ stravaFrei: await stravaPlaetzeFrei().catch(() => null), modellAnteil });
  return { einst: e, uebersicht, budget, kapazitaet, modellAnteil };
}

/**
 * Darf die Rolle jetzt laufen? null = ja, sonst der Grund.
 * ueberAbo: der Start kommt von einer Claude-Code-Routine (lib/marketing/arbeiter.ts).
 */
export async function sperrgrund(rolle: RolleId, l: Lagebild, jetzt: Date, opts: { ueberAbo?: boolean } = {}): Promise<string | null> {
  const e = l.einst;
  if (!e.aktiv) return "Die Marketing-Zentrale ist ausgeschaltet.";
  if (!e.rollenAktiv[rolle]) return "Diese Rolle ist ausgeschaltet.";
  // In der App ist Marke & Recht kein eigener Lauf, sondern die zweite
  // Meinung in schlageVor. Als Routine (Motor „abo“) holt sie sich, was auf
  // sie wartet (werkzeuge.ts pruefungen_lesen / urteil_abgeben).
  if (rolle === "recht" && !opts.ueberAbo) return "Marke & Recht läuft nur als Prüfung vor jeder Veröffentlichung.";
  const braucht = ROLLE_VON[rolle].braucht;
  if (braucht) {
    const v = await verbindungen();
    if (braucht === "google-ads" && !(v.google.verbunden && e.konten.googleAdsKunde)) return "Google Ads ist nicht verbunden.";
    if (braucht === "meta" && !(v.meta.verbunden && e.konten.metaWerbekonto)) return "Meta ist nicht verbunden.";
  }
  if (l.modellAnteil >= 0.8) return `Das Modell-Gesamtbudget ist zu ${Math.round(l.modellAnteil * 100)} % verbraucht — der Coach der Athleten hat Vorrang.`;
  const ausgegeben = await agentenkostenUsd(monatsAnfang(jetzt), jetzt);
  if (ausgegeben >= e.agentenBudgetUsd) return `Das Agenten-Budget (${e.agentenBudgetUsd} $/Monat) ist aufgebraucht (${ausgegeben.toFixed(2)} $).`;
  if (!(await betreiberId())) return "Kein Betreiber-Konto (Rolle admin) für die Kostenbuchung.";
  return null;
}

type ChatFn = typeof chatAufruf;

export async function fuehreRolleAus(a: {
  rolle: RolleId;
  anlass: Anlass;
  nachricht?: string;
  jetzt?: Date;
  lagebild?: Lagebild;
  /** Fuer Tests: der Modellaufruf. */
  chat?: ChatFn;
}): Promise<LaufErgebnis> {
  const jetzt = a.jetzt ?? new Date();
  const l = a.lagebild ?? (await ladeLagebild(jetzt));
  const grund = await sperrgrund(a.rolle, l, jetzt);
  if (grund) {
    const [lauf] = await db
      .insert(marketingLaeufe)
      .values({ rolle: a.rolle, anlass: a.anlass, status: "uebersprungen", zusammenfassung: grund, endeAm: jetzt })
      .returning({ id: marketingLaeufe.id });
    return { laufId: lauf.id, status: "uebersprungen", text: grund, kostenUsd: 0, vorschlaege: 0 };
  }
  const userId = (await betreiberId()) as string;
  const [lauf] = await db.insert(marketingLaeufe).values({ rolle: a.rolle, anlass: a.anlass, status: "laeuft" }).returning({ id: marketingLaeufe.id });
  const stufe = l.einst.autonomie[a.rolle] ?? 1;
  const werkzeuge = werkzeugeFuer(a.rolle, stufe, a.anlass);
  const kontext: WerkzeugKontext = {
    rolle: a.rolle,
    laufId: lauf.id,
    anlass: a.anlass,
    einst: l.einst,
    geld: { werbebudgetRappen: l.budget.budgetRappen, kapazitaet: l.kapazitaet },
    zweiteMeinung: zweiteMeinungFuer(l.einst),
    jetzt,
    vorschlaege: 0,
  };
  const r = routeMarketing(ROLLE_VON[a.rolle].modell, l.einst.modellStark);
  const label = `${MARKETING_LABEL_PRAEFIX}${a.rolle}`;
  const schritte: { werkzeug: string; eingabe: string; ergebnis: string }[] = [];
  let kosten = 0;
  let schluss = "";
  try {
    const system = await baueSystem({ rolle: a.rolle, anlass: a.anlass, einst: l.einst, uebersicht: l.uebersicht, budget: l.budget, kapazitaet: l.kapazitaet, jetzt });
    const messages: Anthropic.MessageParam[] = [{ role: "user", content: anlassText({ rolle: a.rolle, anlass: a.anlass, nachricht: a.nachricht, jetzt }) || "Dein Lauf." }];
    const chat = a.chat ?? chatAufruf;
    const start = Date.now();
    for (let runde = 0; runde < MAX_RUNDEN; runde++) {
      if (Date.now() - start > laufFrist(a.rolle)) {
        schluss = schluss || "Zeit für diesen Lauf abgelaufen.";
        break;
      }
      const letzte = runde === MAX_RUNDEN - 1;
      const t0 = Date.now();
      const antwort = await chat({
        model: r.model,
        userId,
        label,
        reasoning: r.reasoning,
        thinking: r.thinking,
        herkunft: r.grund,
        maxTokens: r.maxTokens,
        system,
        // In der letzten Runde keine Werkzeuge mehr: dann kommt der Schluss.
        tools: letzte ? undefined : werkzeuge.map((w) => w.definition),
        messages,
      });
      kosten += await protokolliereNutzung({ userId, model: antwort.model, label, usage: antwort.usage, provider: antwort.provider, durationMs: Date.now() - t0 }).catch(() => 0);
      const aufrufe = antwort.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
      const text = textAus(antwort.content).trim();
      if (text) schluss = text;
      if (aufrufe.length === 0) break;
      messages.push({ role: "assistant", content: antwort.content.filter((b) => b.type !== "text" || (b as Anthropic.TextBlock).text.trim()) as Anthropic.ContentBlockParam[] });
      const ergebnisse: Anthropic.ToolResultBlockParam[] = [];
      for (const auf of aufrufe.slice(0, 6)) {
        const e = await fuehreWerkzeugAus(werkzeuge, auf.name, auf.input, kontext);
        schritte.push({ werkzeug: auf.name, eingabe: JSON.stringify(auf.input).slice(0, 400), ergebnis: e.text.slice(0, 600) });
        ergebnisse.push({ type: "tool_result", tool_use_id: auf.id, content: e.text, ...(e.fehler ? { is_error: true } : {}) });
      }
      for (const auf of aufrufe.slice(6)) {
        ergebnisse.push({ type: "tool_result", tool_use_id: auf.id, content: "Höchstens 6 Werkzeuge pro Runde.", is_error: true });
      }
      messages.push({ role: "user", content: ergebnisse });
    }
    await db
      .update(marketingLaeufe)
      .set({ status: "fertig", zusammenfassung: schluss.slice(0, 4000) || "(ohne Schlusswort)", schritte: schritte as never, kostenUsd: kosten, endeAm: new Date() })
      .where(eq(marketingLaeufe.id, lauf.id));
    return { laufId: lauf.id, status: "fertig", text: schluss, kostenUsd: kosten, vorschlaege: kontext.vorschlaege };
  } catch (err) {
    const fehler = err instanceof Error ? err.message : String(err);
    console.error(`[Marketing] Lauf ${a.rolle} fehlgeschlagen:`, err);
    await db
      .update(marketingLaeufe)
      .set({ status: "fehler", fehler: fehler.slice(0, 2000), zusammenfassung: schluss.slice(0, 4000) || null, schritte: schritte as never, kostenUsd: kosten, endeAm: new Date() })
      .where(and(eq(marketingLaeufe.id, lauf.id)));
    return { laufId: lauf.id, status: "fehler", text: fehler, kostenUsd: kosten, vorschlaege: kontext.vorschlaege };
  }
}
