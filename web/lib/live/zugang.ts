// Phase 10 aus AUFTRAG-DATENBANK-ALS-ZENTRUM.md: ein gueltiger Zugang fuer
// die Live-Werkzeuge — bei jedem Anbieter auf dieselbe Weise.
//
// ── WARUM DAS HIER STEHT UND NICHT IN lib/sync.ts ──────────────────────────
//
// Der Tanz "Token entschluesseln, pruefen, notfalls erneuern" steht in sync.ts
// FUENFMAL fast wortgleich, einmal je Anbieter. Ihn ein sechstes Mal zu
// kopieren waere falsch; ihn dort auszubauen waere richtig, beruehrt aber eine
// Datei, an der gerade parallel gearbeitet wird. Deshalb entsteht er hier neu
// — aber MIT DENSELBEN SPERREN (beanspruecheTokenRefresh /
// warteAufFremdenRefresh-Muster), nicht daneben.
//
// Das ist keine Formsache: WHOOPs Refresh-Token ist einweg. Erneuern zwei
// Laeufe gleichzeitig, gewinnt einer und der andere haelt danach ein
// ungueltiges Token — der Athlet muesste neu verbinden. Die Sperre liegt in
// der Datenbank, wirkt also auch ueber Invocations hinweg (auf Vercel hat
// jede ihren eigenen Speicher).
//
// Offen und bewusst so: sync.ts behaelt vorerst seine Kopien. Sie zusammen zu
// legen ist ein eigener Schritt, kein Nebenprodukt dieser Phase.

import type { ConnectionProvider } from "../repo";
import {
  beanspruecheTokenRefresh,
  getConnection,
  gibTokenRefreshFrei,
  upsertConnection,
} from "../repo";

/** Der Athlet hat den Anbieter nicht (mehr) verbunden. */
export class NichtVerbundenError extends Error {}

/** Wie lange auf einen fremden Refresh gewartet wird, bevor abgebrochen wird. */
const WARTE_MS = 15_000;
const POLL_MS = 500;

type Erneuerung = { access: string; refresh: string; gueltigSekunden: number };

/**
 * Anbieter-spezifische Erneuerung.
 *
 * Bewusst als Tabelle und nicht als switch im Code unten: wer einen Anbieter
 * ergaenzt, traegt hier eine Zeile ein — und sieht dabei sofort, dass Polar
 * und Suunto Sonderfaelle sind.
 */
const ERNEUERN: Partial<Record<ConnectionProvider, (refreshToken: string) => Promise<Erneuerung>>> = {
  strava: async (rt) => {
    const { refreshStravaToken } = await import("../strava");
    const r = await refreshStravaToken(rt);
    return { access: r.access_token, refresh: r.refresh_token, gueltigSekunden: r.expires_at - Math.floor(Date.now() / 1000) };
  },
  whoop: async (rt) => {
    const { refreshWhoopToken } = await import("../whoop");
    const r = await refreshWhoopToken(rt);
    return { access: r.access_token, refresh: r.refresh_token, gueltigSekunden: r.expires_in };
  },
  oura: async (rt) => {
    const { refreshOuraToken } = await import("../oura");
    const r = await refreshOuraToken(rt);
    return { access: r.access_token, refresh: r.refresh_token, gueltigSekunden: r.expires_in };
  },
  suunto: async (rt) => {
    const { refreshSuuntoToken } = await import("../suunto");
    const r = await refreshSuuntoToken(rt);
    return { access: r.access_token, refresh: r.refresh_token ?? rt, gueltigSekunden: r.expires_in ?? 3600 };
  },
  // POLAR HAT KEINE ERNEUERUNG. Die AccessLink-Tokens laufen laut Spezifikation
  // nicht ab, und ein refresh_token gibt es gar nicht. Ein Eintrag hier waere
  // eine Erfindung.
};

/**
 * Gueltiges Zugriffs-Token fuer einen Anbieter.
 *
 * Wirft `NichtVerbundenError`, wenn der Athlet den Anbieter nicht verbunden
 * hat — das ist keine Stoerung, sondern eine Auskunft, und der Aufrufer soll
 * sie als solche weitergeben.
 */
export async function frischesToken(userId: string, provider: ConnectionProvider): Promise<string> {
  const { decrypt, encrypt } = await import("../vault");
  const conn = await getConnection(userId, provider);
  if (!conn?.accessTokenEnc) throw new NichtVerbundenError(`${provider} ist nicht verbunden.`);

  const gueltigBis = conn.expiresAt ? new Date(conn.expiresAt).getTime() : 0;
  const erneuern = ERNEUERN[provider];
  // Kein Ablauf hinterlegt (Polar) oder noch eine Minute Luft: so lassen.
  if (!erneuern || !conn.refreshTokenEnc || gueltigBis === 0 || gueltigBis > Date.now() + 60_000) {
    return decrypt(conn.accessTokenEnc);
  }

  if (!(await beanspruecheTokenRefresh(userId, provider))) {
    // Ein anderer Lauf ist dran. Warten statt selbst erneuern — sonst
    // entwertet der zweite Refresh den ersten.
    const bis = Date.now() + WARTE_MS;
    while (Date.now() < bis) {
      await new Promise((r) => setTimeout(r, POLL_MS));
      const frisch = await getConnection(userId, provider);
      const neuBis = frisch?.expiresAt ? new Date(frisch.expiresAt).getTime() : 0;
      if (frisch?.accessTokenEnc && neuBis >= Date.now()) return decrypt(frisch.accessTokenEnc);
    }
    throw new Error(`${provider}: der Zugang wird gerade erneuert — frag gleich nochmal.`);
  }

  try {
    const r = await erneuern(decrypt(conn.refreshTokenEnc));
    await upsertConnection(userId, provider, {
      accessTokenEnc: encrypt(r.access),
      refreshTokenEnc: encrypt(r.refresh),
      expiresAt: new Date(Date.now() + Math.max(60, r.gueltigSekunden) * 1000),
    });
    return r.access;
  } finally {
    await gibTokenRefreshFrei(userId, provider);
  }
}
