// OAuth fuer den MCP — die Datenbank-Seite. Die Regeln stehen in
// lib/mcp/oauth.ts; hier wird nur geschrieben und gelesen.
//
// Jeder Uebergang, der genau einmal passieren darf (Code einloesen,
// Erneuerungs-Token wechseln), ist ein bedingtes UPDATE in einer Transaktion:
// zwei gleichzeitige Anfragen koennen nicht beide gewinnen — dieselbe Lektion
// wie bei den Messenger-Updates (beanspruecheUpdate).

import { and, desc, eq, isNull, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { mcpClients, mcpCodes, mcpTokens, mcpVerbindungen } from "@/db/schema";
import { fehlerText } from "../fehlerText";
import {
  CODE_GUELTIG_MS,
  ERNEUERUNG_GUELTIG_TAGE,
  WIEDERVERWENDUNG_KULANZ_MS,
  ZUGANG_GUELTIG_S,
  gleich,
  hashe,
  neueClientId,
  neuesGeheimnis,
  normalisiereRessource,
  pkceStimmt,
  ressourcePasst,
  scopeListe,
  scopeText,
  type AuthMethode,
  type McpScope,
  type RegistrierungsAntrag,
} from "./oauth";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Fehlt eine MCP-Tabelle (Migration 0123 nicht angewendet)? Dann faellt nur der MCP aus. */
export function mcpTabellenFehlen(err: unknown): boolean {
  const code = (e: unknown) => (e && typeof e === "object" && "code" in e ? (e as { code?: unknown }).code : undefined);
  const cause = err && typeof err === "object" && "cause" in err ? (err as { cause?: unknown }).cause : undefined;
  return code(err) === "42P01" || code(cause) === "42P01";
}

// ── Clients ──────────────────────────────────────────────────────────────────

export type McpClient = typeof mcpClients.$inferSelect;

export async function registriereClient(
  antrag: RegistrierungsAntrag,
  jetzt = new Date(),
): Promise<{ clientId: string; secret: string | null; ausgestelltAm: Date }> {
  const clientId = neueClientId();
  const secret = antrag.authMethode === "none" ? null : neuesGeheimnis("sxs_");
  await db.insert(mcpClients).values({
    clientId,
    art: "dcr",
    name: antrag.name,
    redirectUris: antrag.redirectUris,
    authMethode: antrag.authMethode,
    secretHash: secret ? hashe(secret) : null,
    clientUri: antrag.clientUri,
    softwareId: antrag.softwareId,
    softwareVersion: antrag.softwareVersion,
    createdAt: jetzt,
  });
  return { clientId, secret, ausgestelltAm: jetzt };
}

export async function holeClient(clientId: string | null | undefined): Promise<McpClient | null> {
  if (!clientId || clientId.length > 200) return null;
  const [c] = await db.select().from(mcpClients).where(eq(mcpClients.clientId, clientId)).limit(1);
  return c ?? null;
}

/**
 * Darf dieser Client am Token-Endpunkt sprechen?
 *
 * Ein oeffentlicher Client (none) braucht kein Geheimnis — PKCE bindet den
 * Code an ihn. Ein vertraulicher muss sein Geheimnis zeigen, egal ob im
 * Basic-Kopf oder im Rumpf: die registrierte Methode ist eine Angabe der App,
 * kein Schloss, und eine App, die die andere Form schickt, waere sonst grundlos
 * draussen.
 */
export function clientDarf(client: Pick<McpClient, "authMethode" | "secretHash">, secret: string | null): boolean {
  if ((client.authMethode as AuthMethode) === "none" || !client.secretHash) return true;
  return secret != null && gleich(hashe(secret), client.secretHash);
}

// ── Codes ────────────────────────────────────────────────────────────────────

export async function legeCodeAn(
  p: { clientId: string; userId: string; redirectUri: string; codeChallenge: string; scopes: readonly McpScope[]; resource: string },
  jetzt = new Date(),
): Promise<string> {
  const code = neuesGeheimnis("sxc_");
  await db.insert(mcpCodes).values({
    codeHash: hashe(code),
    clientId: p.clientId,
    userId: p.userId,
    redirectUri: p.redirectUri,
    codeChallenge: p.codeChallenge,
    scope: scopeText(p.scopes),
    resource: p.resource,
    gueltigBis: new Date(jetzt.getTime() + CODE_GUELTIG_MS),
    createdAt: jetzt,
  });
  return code;
}

export type TokenPaar = { accessToken: string; refreshToken: string; expiresIn: number };

export type TokenErgebnis =
  | { ok: true; tokens: TokenPaar; scope: string; verbindungId: string; userId: string }
  | { ok: false; fehler: "invalid_grant" | "invalid_target" | "invalid_scope"; beschreibung: string };

async function gibTokensAus(tx: Tx, verbindungId: string, jetzt: Date): Promise<TokenPaar> {
  const accessToken = neuesGeheimnis("sxa_");
  const refreshToken = neuesGeheimnis("sxr_");
  await tx.insert(mcpTokens).values([
    { tokenHash: hashe(accessToken), verbindungId, art: "access", gueltigBis: new Date(jetzt.getTime() + ZUGANG_GUELTIG_S * 1000), createdAt: jetzt },
    {
      tokenHash: hashe(refreshToken),
      verbindungId,
      art: "refresh",
      gueltigBis: new Date(jetzt.getTime() + ERNEUERUNG_GUELTIG_TAGE * 86_400_000),
      createdAt: jetzt,
    },
  ]);
  return { accessToken, refreshToken, expiresIn: ZUGANG_GUELTIG_S };
}

async function widerrufeVerbindungTx(tx: Tx, verbindungId: string, grund: string, jetzt: Date): Promise<void> {
  await tx
    .update(mcpVerbindungen)
    .set({ widerrufenAm: jetzt, widerrufGrund: grund })
    .where(and(eq(mcpVerbindungen.id, verbindungId), isNull(mcpVerbindungen.widerrufenAm)));
  await tx.delete(mcpTokens).where(eq(mcpTokens.verbindungId, verbindungId));
}

const KEIN_CODE = { ok: false as const, fehler: "invalid_grant" as const, beschreibung: "Der Code gilt nicht (unbekannt, abgelaufen oder schon eingeloest)." };

/**
 * Einen Code gegen Tokens tauschen — genau einmal.
 *
 * Der Code wird ZUERST verbraucht, dann geprueft: ein Fremder mit einem
 * abgefangenen Code, aber ohne Verifier, verbraucht ihn damit — die echte App
 * muss neu anmelden, aber niemand kommt an Daten. Wird ein eingeloester Code
 * ein zweites Mal vorgelegt, faellt die Verbindung, die er erzeugt hat
 * (RFC 6749, 4.1.2: "SHOULD revoke all tokens previously issued").
 */
export async function loeseCodeEin(
  p: { code: string; clientId: string; redirectUri: string | null; codeVerifier: string | null; resource: string | null },
  jetzt = new Date(),
): Promise<TokenErgebnis> {
  const hash = hashe(p.code);
  return db.transaction(async (tx) => {
    const [zeile] = await tx
      .update(mcpCodes)
      .set({ eingeloestAm: jetzt })
      .where(and(eq(mcpCodes.codeHash, hash), isNull(mcpCodes.eingeloestAm)))
      .returning();
    if (!zeile) {
      const [alt] = await tx.select({ verbindungId: mcpCodes.verbindungId }).from(mcpCodes).where(eq(mcpCodes.codeHash, hash)).limit(1);
      if (alt?.verbindungId) await widerrufeVerbindungTx(tx, alt.verbindungId, "code-doppelt", jetzt);
      return KEIN_CODE;
    }
    if (zeile.gueltigBis.getTime() <= jetzt.getTime()) return KEIN_CODE;
    if (zeile.clientId !== p.clientId) return KEIN_CODE;
    // OAuth 2.1: war der Rueckweg in der Anfrage, muss er hier gleich sein.
    // Ohne Angabe bindet PKCE den Code an diese App.
    if (p.redirectUri != null && p.redirectUri !== zeile.redirectUri) {
      return { ok: false, fehler: "invalid_grant", beschreibung: "redirect_uri passt nicht zur Anfrage." };
    }
    if (!pkceStimmt(p.codeVerifier, zeile.codeChallenge)) {
      return { ok: false, fehler: "invalid_grant", beschreibung: "code_verifier passt nicht (PKCE)." };
    }
    if (!ressourcePasst(p.resource, zeile.resource)) {
      return { ok: false, fehler: "invalid_target", beschreibung: "resource passt nicht zur Anfrage." };
    }
    const [client] = await tx.select({ name: mcpClients.name }).from(mcpClients).where(eq(mcpClients.clientId, zeile.clientId)).limit(1);
    const [v] = await tx
      .insert(mcpVerbindungen)
      .values({ userId: zeile.userId, clientId: zeile.clientId, clientName: client?.name ?? "Unbenannte App", scope: zeile.scope, resource: zeile.resource, createdAt: jetzt })
      .returning({ id: mcpVerbindungen.id });
    await tx.update(mcpCodes).set({ verbindungId: v.id }).where(eq(mcpCodes.codeHash, hash));
    await tx.update(mcpClients).set({ zuletztGenutztAm: jetzt }).where(eq(mcpClients.clientId, zeile.clientId));
    const tokens = await gibTokensAus(tx, v.id, jetzt);
    return { ok: true, tokens, scope: zeile.scope, verbindungId: v.id, userId: zeile.userId };
  });
}

/**
 * Ein Erneuerungs-Token gegen ein neues Paar tauschen (Rotation).
 *
 * Ein schon gewechseltes Token heisst: entweder liefen zwei Erneuerungen
 * gleichzeitig (innert WIEDERVERWENDUNG_KULANZ_MS — die andere hat gewonnen,
 * diese bekommt `invalid_grant`), oder jemand hat ein altes Token. Dann faellt
 * die ganze Verbindung; die App muss neu anmelden.
 */
export async function erneuere(
  p: { refreshToken: string; clientId: string; scope: string | null; resource: string | null },
  jetzt = new Date(),
): Promise<TokenErgebnis> {
  const hash = hashe(p.refreshToken);
  return db.transaction(async (tx) => {
    const [t] = await tx
      .select({
        verbindungId: mcpTokens.verbindungId,
        gueltigBis: mcpTokens.gueltigBis,
        ersetztAm: mcpTokens.ersetztAm,
        clientId: mcpVerbindungen.clientId,
        userId: mcpVerbindungen.userId,
        scope: mcpVerbindungen.scope,
        resource: mcpVerbindungen.resource,
        widerrufenAm: mcpVerbindungen.widerrufenAm,
      })
      .from(mcpTokens)
      .innerJoin(mcpVerbindungen, eq(mcpVerbindungen.id, mcpTokens.verbindungId))
      .where(and(eq(mcpTokens.tokenHash, hash), eq(mcpTokens.art, "refresh")))
      .limit(1);
    const ungueltig = { ok: false as const, fehler: "invalid_grant" as const, beschreibung: "Das Erneuerungs-Token gilt nicht mehr — bitte neu verbinden." };
    if (!t || t.widerrufenAm || t.clientId !== p.clientId) return ungueltig;
    if (t.gueltigBis.getTime() <= jetzt.getTime()) return ungueltig;
    if (t.ersetztAm) {
      if (jetzt.getTime() - t.ersetztAm.getTime() > WIEDERVERWENDUNG_KULANZ_MS) {
        await widerrufeVerbindungTx(tx, t.verbindungId, "wiederverwendung", jetzt);
      }
      return ungueltig;
    }
    if (p.scope) {
      const erteilt = scopeListe(t.scope);
      const angefragt = p.scope.split(/\s+/).filter(Boolean);
      // Nur einengen, nie erweitern (RFC 6749, 6). Unbekannte Rechte zaehlen
      // wie bei der Autorisierung nicht.
      if (angefragt.some((s) => s.startsWith("mcp:") && !erteilt.includes(s as McpScope))) {
        return { ok: false, fehler: "invalid_scope", beschreibung: "Mehr Rechte als erteilt." };
      }
    }
    if (!ressourcePasst(p.resource, t.resource)) {
      return { ok: false, fehler: "invalid_target", beschreibung: "resource passt nicht zu dieser Verbindung." };
    }
    const [beansprucht] = await tx
      .update(mcpTokens)
      .set({ ersetztAm: jetzt })
      .where(and(eq(mcpTokens.tokenHash, hash), isNull(mcpTokens.ersetztAm)))
      .returning({ h: mcpTokens.tokenHash });
    if (!beansprucht) return ungueltig;
    // Abgelaufenes dieser Verbindung gleich mit weg; gewechselte, noch gueltige
    // Erneuerungs-Tokens bleiben, sonst waere ein Diebstahl nicht erkennbar.
    await tx.delete(mcpTokens).where(and(eq(mcpTokens.verbindungId, t.verbindungId), lt(mcpTokens.gueltigBis, jetzt)));
    const tokens = await gibTokensAus(tx, t.verbindungId, jetzt);
    return { ok: true, tokens, scope: t.scope, verbindungId: t.verbindungId, userId: t.userId };
  });
}

// ── Zugang am MCP-Endpunkt ───────────────────────────────────────────────────

export type McpZugangsToken = {
  userId: string;
  verbindungId: string;
  clientId: string;
  clientName: string;
  scopes: McpScope[];
};

/**
 * Wem gehoert dieses Zugangs-Token — und gilt es fuer UNSERE MCP-Adresse?
 *
 * null fuer alles, was nicht gilt: unbekannt, abgelaufen, widerrufen, oder fuer
 * eine andere Ressource ausgestellt (Spezifikation: "MUST validate that access
 * tokens were issued specifically for them"). Der Aufrufer antwortet dann 401.
 */
export async function pruefeZugangstoken(token: string, ressource: string, jetzt = new Date()): Promise<McpZugangsToken | null> {
  if (!token.startsWith("sxa_") || token.length > 100) return null;
  const [z] = await db
    .select({
      gueltigBis: mcpTokens.gueltigBis,
      verbindungId: mcpVerbindungen.id,
      userId: mcpVerbindungen.userId,
      clientId: mcpVerbindungen.clientId,
      clientName: mcpVerbindungen.clientName,
      scope: mcpVerbindungen.scope,
      resource: mcpVerbindungen.resource,
      widerrufenAm: mcpVerbindungen.widerrufenAm,
    })
    .from(mcpTokens)
    .innerJoin(mcpVerbindungen, eq(mcpVerbindungen.id, mcpTokens.verbindungId))
    .where(and(eq(mcpTokens.tokenHash, hashe(token)), eq(mcpTokens.art, "access")))
    .limit(1);
  if (!z || z.widerrufenAm || z.gueltigBis.getTime() <= jetzt.getTime()) return null;
  if (normalisiereRessource(z.resource) !== normalisiereRessource(ressource)) return null;
  return { userId: z.userId, verbindungId: z.verbindungId, clientId: z.clientId, clientName: z.clientName, scopes: scopeListe(z.scope) };
}

/** Ein Werkzeug-Aufruf ueber diese Verbindung — fuer "zuletzt genutzt" auf /ki. Wirft nie. */
export async function merkeNutzung(verbindungId: string, jetzt = new Date()): Promise<void> {
  try {
    await db
      .update(mcpVerbindungen)
      .set({ aufrufe: sql`${mcpVerbindungen.aufrufe} + 1`, zuletztGenutztAm: jetzt })
      .where(eq(mcpVerbindungen.id, verbindungId));
  } catch (err) {
    // Mit der Ursache zuerst (lib/fehlerText.ts): Drizzle schreibt sonst nur
    // "Failed query: update …", und was die Datenbank sagte, fehlte im Log.
    console.error("[MCP] Nutzung nicht vermerkt:", fehlerText(err));
  }
}

// ── Widerruf ─────────────────────────────────────────────────────────────────

/**
 * RFC 7009: ein Token widerrufen. Die ganze Verbindung faellt — beim
 * Erneuerungs-Token verlangt der Standard das fuer die Zugangs-Tokens mit, beim
 * Zugangs-Token ist es erlaubt, und eine App, die eines widerruft, meldet sich
 * ab. Gehoert das Token einer anderen App, passiert nichts (und die Antwort ist
 * trotzdem 200 — sonst liesse sich raten, welche Tokens es gibt).
 */
export async function widerrufeToken(token: string, clientId: string | null, jetzt = new Date()): Promise<boolean> {
  const [t] = await db
    .select({ verbindungId: mcpTokens.verbindungId, clientId: mcpVerbindungen.clientId })
    .from(mcpTokens)
    .innerJoin(mcpVerbindungen, eq(mcpVerbindungen.id, mcpTokens.verbindungId))
    .where(eq(mcpTokens.tokenHash, hashe(token)))
    .limit(1);
  if (!t || (clientId && t.clientId !== clientId)) return false;
  await db.transaction((tx) => widerrufeVerbindungTx(tx, t.verbindungId, "widerruf", jetzt));
  return true;
}

export type McpVerbindungAnzeige = {
  id: string;
  clientName: string;
  scopes: McpScope[];
  verbundenAm: Date;
  zuletztGenutztAm: Date | null;
  aufrufe: number;
};

/** Die aktiven Verbindungen eines Kontos — fuer /ki. */
export async function listeVerbindungen(userId: string): Promise<McpVerbindungAnzeige[]> {
  const rows = await db
    .select()
    .from(mcpVerbindungen)
    .where(and(eq(mcpVerbindungen.userId, userId), isNull(mcpVerbindungen.widerrufenAm)))
    .orderBy(desc(mcpVerbindungen.createdAt));
  return rows.map((r) => ({
    id: r.id,
    clientName: r.clientName,
    scopes: scopeListe(r.scope),
    verbundenAm: r.createdAt,
    zuletztGenutztAm: r.zuletztGenutztAm,
    aufrufe: r.aufrufe,
  }));
}

/** Der Athlet trennt eine Verbindung auf /ki. Nur seine eigene, nur einmal. */
export async function trenneVerbindung(userId: string, verbindungId: string, jetzt = new Date()): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [v] = await tx
      .update(mcpVerbindungen)
      .set({ widerrufenAm: jetzt, widerrufGrund: "athlet" })
      .where(and(eq(mcpVerbindungen.id, verbindungId), eq(mcpVerbindungen.userId, userId), isNull(mcpVerbindungen.widerrufenAm)))
      .returning({ id: mcpVerbindungen.id });
    if (!v) return false;
    await tx.delete(mcpTokens).where(eq(mcpTokens.verbindungId, verbindungId));
    return true;
  });
}

/**
 * Aufraeumen, einmal am Tag: abgelaufene Codes und Tokens, und Apps, die sich
 * registriert, aber nie verbunden haben. Claude registriert sich bei jeder
 * neuen Verbindung neu (Anthropic: "can result in very large numbers of
 * registered clients") — ohne das wuechse die Tabelle unbegrenzt.
 */
export async function raeumeMcpAuf(jetzt = new Date()): Promise<{ codes: number; tokens: number; clients: number }> {
  const gestern = new Date(jetzt.getTime() - 86_400_000);
  const vorWoche = new Date(jetzt.getTime() - 7 * 86_400_000);
  const codes = await db.delete(mcpCodes).where(lt(mcpCodes.gueltigBis, gestern)).returning({ h: mcpCodes.codeHash });
  const tokens = await db.delete(mcpTokens).where(lt(mcpTokens.gueltigBis, gestern)).returning({ h: mcpTokens.tokenHash });
  const clients = await db
    .delete(mcpClients)
    .where(
      and(
        lt(mcpClients.createdAt, vorWoche),
        sql`not exists (select 1 from ${mcpVerbindungen} where ${mcpVerbindungen.clientId} = ${mcpClients.clientId})`,
        sql`not exists (select 1 from ${mcpCodes} where ${mcpCodes.clientId} = ${mcpClients.clientId})`,
      ),
    )
    .returning({ id: mcpClients.clientId });
  return { codes: codes.length, tokens: tokens.length, clients: clients.length };
}
