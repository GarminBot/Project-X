// Wer den MCP nutzen darf — die EINE Regel (16.11.2026).
//
// Fynn: „bau den mcp als eigenes produkt. mach es praktisch gleich wie athlete
// data.“ Bei athletedata ist der MCP ein eigenes, guenstiges Abo und im
// Coaching inbegriffen. Hier dasselbe:
//
//   1. Im Coach inbegriffen: laufendes Coach-Abo, laufende Coach-Probezeit
//      oder eine Freischaltung des Betreibers.
//   2. Ein eigenes MCP-Abo (MCP_PREISE), gelesen aus mcp_konten — nie aus den
//      Abo-Spalten des Coachs, die schalten den Coach frei.
//   3. Eine MCP-Probezeit von MCP_PROBE_TAGE Tagen ohne Karte, ab der ersten
//      Zustimmung auf /ki/verbinden.
//
// VORLAEUFIG (Entscheid Fynn offen, die Fragen gingen beim Neustart der
// Sitzung verloren): 9/69 CHF, 7 Tage, im Coach inbegriffen. Jede dieser drei
// Angaben steht genau einmal hier.
//
// Wie jede Sperre der Bezahlschranke haengt auch diese am Schalter
// COACH_PROBEZEIT_AKTIV (lib/probezeit.ts): aus = offen fuer alle.
//
// Rein bis auf ladeMcpZugang/starteMcpProbe unten — die Tests rechnen die Lage
// Fall fuer Fall.

import { aboAktiv, datumText, type AboPlan } from "../abo";
import { probezeitAktiv, type ProbezeitLage } from "../probezeit";
import { shiftIsoDate, zonenTeile } from "../time";

/** Wie lange der MCP ohne Abo laeuft — ab der ersten Zustimmung. */
export const MCP_PROBE_TAGE = 7;

/** Die zwei MCP-Abos. Stripe rechnet mit den Preis-IDs aus STRIPE_PRICE_MCP_MONAT/_JAHR. */
export const MCP_PREISE: Record<AboPlan, { chf: number; name: string; laufzeit: string }> = {
  monat: { chf: 9, name: "KI-Apps monatlich", laufzeit: "pro Monat" },
  jahr: { chf: 69, name: "KI-Apps jährlich", laufzeit: "pro Jahr" },
};

/** Was mcp_konten ueber ein Konto weiss. */
export type McpKonto = {
  probeAb: Date | string | null;
  aboStatus: string | null;
  aboBis: Date | string | null;
  aboPlan: string | null;
  aboKuendigt: boolean;
};

export type McpZugangLage =
  /** Die Bezahlschranke ist aus — der MCP ist fuer alle offen. */
  | { status: "offen"; text: string }
  /**
   * Im Coach inbegriffen (Abo, Probezeit oder Freischaltung). `doppelt`: daneben
   * laeuft noch ein eigenes Abo fuer KI-Apps, das nichts mehr bringt (doppeltBezahlt).
   */
  | { status: "coach"; text: string; doppelt: boolean }
  | { status: "abo"; plan: AboPlan | null; bis: string | null; kuendigt: boolean; text: string }
  /** Die Probezeit laeuft. Tag 1 ist der Tag der ersten Zustimmung. */
  | { status: "probe"; tag: number; verbleibend: number; endetAm: string; text: string }
  /** Noch nie verbunden — die Probezeit beginnt mit der ersten Zustimmung. */
  | { status: "neu"; text: string }
  | { status: "abgelaufen"; endetAm: string; text: string };

function alsDatum(w: Date | string | null | undefined): Date | null {
  if (w == null) return null;
  const d = w instanceof Date ? w : new Date(w);
  return Number.isFinite(d.getTime()) ? d : null;
}

function tageZwischen(von: string, bis: string): number {
  const [a, b, c] = von.split("-").map(Number);
  const [x, y, z] = bis.split("-").map(Number);
  return Math.round((Date.UTC(x, y - 1, z) - Date.UTC(a, b - 1, c)) / 86_400_000);
}

/** Ist der MCP im Coach inbegriffen? Nur, solange der Coach selbst arbeiten darf. */
export function coachSchliesstEin(coach: ProbezeitLage | null): boolean {
  if (!coach) return false;
  return coach.status === "abo" || coach.status === "laeuft" || coach.status === "freigeschaltet";
}

/** Laeuft ein eigenes Abo fuer KI-Apps, das noch nicht gekuendigt ist? */
export function mcpAboLaeuftWeiter(k: McpKonto | null, jetzt = new Date()): boolean {
  return !!k && !k.aboKuendigt && aboAktiv({ status: k.aboStatus, bis: k.aboBis }, jetzt);
}

/**
 * Zahlt der Athlet doppelt? Das eigene Abo fuer KI-Apps laeuft weiter, obwohl
 * der Coach es dauerhaft einschliesst: ein laufendes, nicht gekuendigtes
 * Coach-Abo oder eine dauerhafte Freischaltung. Nicht in der Coach-Probezeit
 * und nicht bei einer Freischaltung auf Zeit — danach braucht er das kleine Abo
 * vielleicht wieder, und der Rat zu kuendigen waere falsch. Gelesen von /abo
 * und /ki, die dann aufs Kundenportal zeigen; gekuendigt wird nie von selbst.
 */
export function doppeltBezahlt(coach: ProbezeitLage | null, konto: McpKonto | null, jetzt = new Date()): boolean {
  if (!coach) return false;
  const dauerhaft = (coach.status === "abo" && !coach.abo.kuendigt) || (coach.status === "freigeschaltet" && coach.bis == null);
  return dauerhaft && mcpAboLaeuftWeiter(konto, jetzt);
}

/**
 * Die Lage — rein. `coach` ist die Lage aus lib/probezeit.ts (probezeitLage),
 * `konto` die Zeile aus mcp_konten (oder null), `heute` der Tag in der Zone
 * des Athleten.
 */
export function mcpZugangLage(p: {
  coach: ProbezeitLage | null;
  konto: McpKonto | null;
  timezone?: string | null;
  heute?: string;
  jetzt?: Date;
  schalter?: boolean;
}): McpZugangLage {
  const jetzt = p.jetzt ?? new Date();
  const schalter = p.schalter ?? probezeitAktiv();
  if (!schalter) return { status: "offen", text: "Frei, ohne Abo." };
  if (coachSchliesstEin(p.coach)) return { status: "coach", text: "Im Sniixx-Coach inbegriffen.", doppelt: doppeltBezahlt(p.coach, p.konto, jetzt) };
  const k = p.konto;
  if (k && aboAktiv({ status: k.aboStatus, bis: k.aboBis }, jetzt)) {
    const plan = k.aboPlan === "monat" || k.aboPlan === "jahr" ? k.aboPlan : null;
    const bisDatum = alsDatum(k.aboBis);
    const bis = bisDatum ? zonenTeile(bisDatum, p.timezone).iso : null;
    const name = plan ? `Abo ${MCP_PREISE[plan].name}` : "Abo für KI-Apps";
    return {
      status: "abo",
      plan,
      bis,
      kuendigt: k.aboKuendigt,
      text: k.aboKuendigt ? `${name} gekündigt — läuft bis ${datumText(bis)}.` : `${name} aktiv — verlängert sich am ${datumText(bis)}.`,
    };
  }
  const start = alsDatum(k?.probeAb ?? null);
  if (!start) return { status: "neu", text: `${MCP_PROBE_TAGE} Tage gratis ab der ersten Verbindung, ohne Karte.` };
  // Aus `jetzt`, nicht aus der Uhr des Servers: wer eine Zeit mitgibt, meint
  // auch ihren Tag (der Test mit fester Zeit kippte um Mitternacht in Zuerich).
  const heute = p.heute ?? zonenTeile(jetzt, p.timezone).iso;
  const startIso = zonenTeile(start, p.timezone).iso;
  const tag = Math.max(1, tageZwischen(startIso, heute) + 1);
  const endetAm = shiftIsoDate(startIso, MCP_PROBE_TAGE - 1);
  if (tag <= MCP_PROBE_TAGE) {
    const verbleibend = MCP_PROBE_TAGE - tag;
    return {
      status: "probe",
      tag,
      verbleibend,
      endetAm,
      text:
        verbleibend === 0
          ? `Heute ist der letzte Tag deiner Probezeit für KI-Apps (Tag ${tag} von ${MCP_PROBE_TAGE}).`
          : `Probezeit für KI-Apps: noch ${verbleibend} ${verbleibend === 1 ? "Tag" : "Tage"} (Tag ${tag} von ${MCP_PROBE_TAGE}).`,
    };
  }
  return { status: "abgelaufen", endetAm, text: `Deine Probezeit für KI-Apps endete am ${datumText(endetAm)}.` };
}

/** Darf ein Werkzeug laufen? "neu" ja — die Probezeit beginnt mit dem ersten Gebrauch. */
export function mcpErlaubt(lage: McpZugangLage): boolean {
  return lage.status !== "abgelaufen";
}

/**
 * Was die KI-App dem Athleten sagt, wenn der Zugang fehlt. Ein Werkzeug-
 * Ergebnis mit isError — die Verbindung bleibt, und sobald das Abo laeuft,
 * geht es ohne neue Anmeldung weiter.
 */
export function mcpSperrtext(lage: McpZugangLage, appUrl: string): string {
  const host = (() => {
    try {
      return new URL(appUrl).host;
    } catch {
      return appUrl;
    }
  })();
  const ende = lage.status === "abgelaufen" ? `Die Probezeit für Sniixx in KI-Apps endete am ${datumText(lage.endetAm)}.` : "Für diesen Zugang fehlt ein Abo.";
  return (
    `${ende} Sniixx im KI-Assistenten gibt es für ${MCP_PREISE.monat.chf} CHF im Monat oder ${MCP_PREISE.jahr.chf} CHF im Jahr, ` +
    `im Sniixx-Coach ist er inbegriffen. Abschliessen kannst du es unter ${host}/ki. Deine Daten und die Verbindung bleiben bestehen.`
  );
}

// ── Die Anbindung an die Datenbank ─────────────────────────────────────────

/** Die Lage eines Kontos. Fehlt mcp_konten (Migration nicht angewendet), zaehlt nur der Coach. */
export async function ladeMcpZugang(userId: string, jetzt = new Date(), env: NodeJS.ProcessEnv = process.env): Promise<McpZugangLage> {
  const [{ leseProbezeitAnker }, { probezeitLage }, { leseMcpKonto }] = await Promise.all([
    import("../repo"),
    import("../probezeit"),
    import("./kontoRepo"),
  ]);
  const anker = await leseProbezeitAnker(userId);
  // registriertAm ausdruecklich (14 oder 30 Probetage, tests/probezeit.test.mjs),
  // heute aus `jetzt` in der Zone des Athleten — nicht aus der Uhr des Servers.
  const coach = anker
    ? probezeitLage({ ...anker, registriertAm: anker.registriertAm, heute: zonenTeile(jetzt, anker.timezone).iso, jetzt })
    : null;
  const konto = await leseMcpKonto(userId);
  const timezone = anker?.timezone ?? null;
  return mcpZugangLage({ coach, konto, timezone, heute: zonenTeile(jetzt, timezone).iso, jetzt, schalter: probezeitAktiv(env) });
}

/**
 * Haelt der Zugang zu KI-Apps den Sync am Leben? Ein laufendes Abo oder die
 * Probezeit fuer KI-Apps: dafuer braucht der Athlet frische Daten. Nach der
 * Coach-Probezeit ruht der Sync sonst (lib/probezeit.ts syncRuht), und die
 * KI-App bekaeme nach 14 Tagen nur noch einen alten Stand (gefunden am
 * 16.11.2026, Fynns Frage nach 39 gegen 9 CHF).
 */
export function mcpBrauchtSync(lage: McpZugangLage): boolean {
  return lage.status === "abo" || lage.status === "probe";
}

/** Fuer syncRuhtFuer. Ist der Zugang nicht lesbar, ruht der Sync wie ohne KI-Apps. */
export async function mcpHaeltSyncWach(userId: string, env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
  try {
    return mcpBrauchtSync(await ladeMcpZugang(userId, new Date(), env));
  } catch (err) {
    console.error("[MCP] Zugang fuer den Sync nicht lesbar:", err instanceof Error ? err.message : err);
    return false;
  }
}
