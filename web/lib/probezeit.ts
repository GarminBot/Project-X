// Probezeit — die EINE Quelle der Wahrheit fuer "Tag X von 30".
//
// ── WOHER DIE 30 TAGE KOMMEN ───────────────────────────────────────────────
//
// AUFTRAG-ONBOARDING.md, Abschnitt 5 (E5, D2a): 30 Tage alles kostenlos, ab
// dem ABSCHLUSS der Einrichtung (setup_completed_at), nicht ab der
// Registrierung — wer die Einrichtung liegen laesst, verbraucht keine Probetage
// und kostet nichts. Bis zum 07.09.2026 wurde der Anker gesetzt, aber nirgends
// gelesen: "Tag 23", "abgelaufen", "Sync laeuft 14 Tage weiter" gab es nur als
// Entscheidung (D3a, D4a), nicht im Code.
//
// ── DER SCHALTER ───────────────────────────────────────────────────────────
//
// Alles, was WIRKT (Sperren, Sync-Ende, Hinweis auf dem Dashboard), haengt an
// COACH_PROBEZEIT_AKTIV=1 — standardmaessig AUS. Solange es keine
// Bezahlschranke gibt (Stripe, /abo, Abo-Zustand in der Datenbank), darf nichts
// scharf werden: die vier Bestandskonten haben setup_completed_at = Anmeldedatum
// und waeren alle laengst "abgelaufen". Die LAGE selbst (probezeitLage) rechnet
// unabhaengig vom Schalter, damit /admin sie schon heute zeigen kann.
//
// Bewusst eine Umgebungsvariable und kein /admin-Schalter: das Scharfschalten
// ist ein Deploy-Ereignis, das mit dem Abo-Zustand zusammen kommen muss — ein
// Klick auf einer Seite waere zu leicht versehentlich.
//
// ── WAS SPAETER DAZUKOMMT (Infrastruktur Phase 5) ──────────────────────────
//
// Ein Abo-Zustand aus Stripe. `aboAktiv` ist dafuer der Haken: ein Konto mit
// aktivem Abo hat keine Probezeit-Lage mehr. Heute setzt ihn niemand.

import { shiftIsoDate, todayIsoIn, zonenTeile } from "./time";

/** D2a/E5: Laenge der Probezeit in Kalendertagen (Tag 1 = Abschluss der Einrichtung). */
export const PROBEZEIT_TAGE = 30;
/** D4a: ab diesem Tag zeigt das Dashboard die Restlaufzeit ("noch 7 Tage"). */
export const HINWEIS_AB_TAG = 23;
/** D3a: so lange laeuft der Sync nach dem Ende weiter — ein spaeter Abschluss hat dann keine Luecke. */
export const SYNC_NACHLAUF_TAGE = 14;

export type ProbezeitLage =
  /** setup_completed_at ist leer — die Einrichtung ist nicht abgeschlossen, es laufen keine Probetage. */
  | { status: "keine-einrichtung" }
  /** Abo aktiv (Phase 5) — die Probezeit ist ohne Bedeutung. */
  | { status: "abo" }
  | {
      status: "laeuft";
      /** 1-basiert, in der Zeitzone des Athleten. */
      tag: number;
      /** Tage NACH heute bis zum Ende: an Tag 23 sind es 7, am letzten Tag 0. */
      verbleibend: number;
      /** Letzter Tag der Probezeit (ISO). */
      endetAm: string;
      /** D4a: Restlaufzeit anzeigen? */
      hinweis: boolean;
    }
  | {
      status: "abgelaufen";
      tag: number;
      /** Wie viele Tage seit dem Ende (1 = erster Tag danach). */
      seitTagen: number;
      endetAm: string;
      /** Letzter Tag, an dem der Sync noch laeuft (D3a). */
      syncBis: string;
      syncLaeuft: boolean;
    };

/** Der Schalter. Gelesen bei jedem Aufruf, damit Tests ihn umlegen koennen. */
export function probezeitAktiv(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.COACH_PROBEZEIT_AKTIV === "1";
}

function tageZwischen(vonIso: string, bisIso: string): number {
  const [y1, m1, d1] = vonIso.split("-").map(Number);
  const [y2, m2, d2] = bisIso.split("-").map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

export type ProbezeitAnker = {
  setupCompletedAt: Date | string | null | undefined;
  /** Zeitzone des Athleten — Tag 1 beginnt an SEINEM Kalendertag, nicht in UTC. */
  timezone?: string | null;
};

/**
 * Die Lage — reine Funktion, ohne Datenbank, ohne Schalter.
 *
 * `heute` als ISO-Tag in der Zeitzone des Athleten; fehlt es, gilt sein
 * heutiger Tag. Die Rechnung laeuft ueber Kalendertage (Date.UTC-Arithmetik
 * auf ISO-Daten), damit die Zeitumstellung keinen Tag verschluckt.
 */
export function probezeitLage(p: ProbezeitAnker & { heute?: string; aboAktiv?: boolean }): ProbezeitLage {
  if (p.aboAktiv) return { status: "abo" };
  if (p.setupCompletedAt == null) return { status: "keine-einrichtung" };
  const anker = p.setupCompletedAt instanceof Date ? p.setupCompletedAt : new Date(p.setupCompletedAt);
  if (!Number.isFinite(anker.getTime())) return { status: "keine-einrichtung" };

  const start = zonenTeile(anker, p.timezone).iso;
  const heute = p.heute ?? todayIsoIn(p.timezone);
  // Tag 1 ist der Kalendertag des Abschlusses. Ein Abschluss "in der Zukunft"
  // (Uhr-Schiefstand) zaehlt als Tag 1, nicht als Tag 0.
  const tag = Math.max(1, tageZwischen(start, heute) + 1);
  const endetAm = shiftIsoDate(start, PROBEZEIT_TAGE - 1);

  if (tag <= PROBEZEIT_TAGE) {
    return { status: "laeuft", tag, verbleibend: PROBEZEIT_TAGE - tag, endetAm, hinweis: tag >= HINWEIS_AB_TAG };
  }
  const syncBis = shiftIsoDate(endetAm, SYNC_NACHLAUF_TAGE);
  return {
    status: "abgelaufen",
    tag,
    seitTagen: tag - PROBEZEIT_TAGE,
    endetAm,
    syncBis,
    syncLaeuft: heute <= syncBis,
  };
}

/** D3a: Modellaufrufe ruhen — aber nur mit umgelegtem Schalter. */
export function modellRuht(lage: ProbezeitLage, env: NodeJS.ProcessEnv = process.env): boolean {
  return probezeitAktiv(env) && lage.status === "abgelaufen";
}

/** D3a: der Sync ruht erst SYNC_NACHLAUF_TAGE nach dem Ende — und nur mit Schalter. */
export function syncRuht(lage: ProbezeitLage, env: NodeJS.ProcessEnv = process.env): boolean {
  return probezeitAktiv(env) && lage.status === "abgelaufen" && !lage.syncLaeuft;
}

/** D4a: der Hinweis auf dem Dashboard — nur mit Schalter, sonst saehen die Bestandskonten "abgelaufen". */
export function hinweisAnzeigen(lage: ProbezeitLage, env: NodeJS.ProcessEnv = process.env): boolean {
  if (!probezeitAktiv(env)) return false;
  return (lage.status === "laeuft" && lage.hinweis) || lage.status === "abgelaufen";
}

/**
 * Der Satz, den ein Athlet liest, wenn der Coach wegen der Probezeit schweigt.
 * Einmal formuliert — er landet als Coach-Antwort im Verlauf (Chat) und im
 * Log (proaktiv). Bewusst ohne Link auf /abo: die Seite gibt es noch nicht.
 */
export const PROBEZEIT_SPERRTEXT =
  "Deine 30 Tage Probezeit sind vorbei. Dein Plan, deine Daten und die Auswertungen bleiben lesbar — der Coach pausiert, bis ein Abo aktiv ist.";

/** Text fuer den Dashboard-Hinweis (D4a) und die Admin-Zeile. */
export function probezeitText(lage: ProbezeitLage): string {
  switch (lage.status) {
    case "keine-einrichtung":
      return "Probezeit nicht gestartet — die Einrichtung ist nicht abgeschlossen.";
    case "abo":
      return "Abo aktiv.";
    case "laeuft":
      return lage.verbleibend === 0
        ? `Heute ist der letzte Tag deiner Probezeit (Tag ${lage.tag} von ${PROBEZEIT_TAGE}).`
        : `Noch ${lage.verbleibend} ${lage.verbleibend === 1 ? "Tag" : "Tage"} Probezeit (Tag ${lage.tag} von ${PROBEZEIT_TAGE}).`;
    case "abgelaufen":
      return `Probezeit seit ${lage.seitTagen} ${lage.seitTagen === 1 ? "Tag" : "Tagen"} abgelaufen — der Coach pausiert${lage.syncLaeuft ? `, der Sync laeuft noch bis ${lage.syncBis}` : ", der Sync ruht"}.`;
  }
}

// ── Die Anbindung an die Datenbank ─────────────────────────────────────────
//
// Zwischengespeichert wie istOhneLimit (60 s): die Frage kommt bei JEDER
// Chat-Nachricht und jedem proaktiven Lauf. Gespeichert wird der ANKER (zwei
// Profilspalten), nicht die Entscheidung — der Schalter wird jedes Mal frisch
// gelesen, und der Tag kippt nur einmal am Tag. Zustand ausserhalb der
// Datenbank ist hier begruendet: er verfaellt nach einer Minute und kann
// hoechstens einen Sperr-Beginn um eine Minute verzoegern.
//
// MIT SCHALTER AUS KOSTET DAS NICHTS: dann wird die Datenbank gar nicht erst
// gefragt. Genau das ist der Sinn des Standardwerts — kein einziger Aufruf
// mehr, solange die Bezahlschranke nicht existiert.

const ankerCache = new Map<string, { wert: { setupCompletedAt: Date | null; timezone: string | null } | null; bis: number }>();
const ANKER_CACHE_MS = 60_000;

export async function probezeitFuer(userId: string, env: NodeJS.ProcessEnv = process.env): Promise<ProbezeitLage | null> {
  if (!probezeitAktiv(env)) return null;
  const jetzt = Date.now();
  const c = ankerCache.get(userId);
  let anker = c && c.bis > jetzt ? c.wert : undefined;
  if (anker === undefined) {
    try {
      const { leseProbezeitAnker } = await import("./repo");
      anker = await leseProbezeitAnker(userId);
    } catch (err) {
      // Im Zweifel NICHT sperren: ein Datenbankproblem darf den Coach nicht
      // stillschweigend abschalten — dieselbe Regel wie beim Budget.
      console.error("[Probezeit] Anker nicht lesbar, keine Sperre:", err);
      return null;
    }
    ankerCache.set(userId, { wert: anker, bis: jetzt + ANKER_CACHE_MS });
  }
  if (!anker) return null;
  return probezeitLage(anker);
}

/** Nur fuer Tests: den Zwischenspeicher leeren. */
export function probezeitCacheLeeren(): void {
  ankerCache.clear();
}

/** Sperrt die Probezeit gerade Modellaufrufe fuer diesen Athleten? null = nein. */
export async function probezeitSperre(userId: string, env: NodeJS.ProcessEnv = process.env): Promise<ProbezeitLage | null> {
  const lage = await probezeitFuer(userId, env);
  return lage && modellRuht(lage, env) ? lage : null;
}

/** Ruht der Hintergrund-Sync fuer diesen Athleten (D3a, 14 Tage nach dem Ende)? */
export async function syncRuhtFuer(userId: string, env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
  const lage = await probezeitFuer(userId, env);
  return lage != null && syncRuht(lage, env);
}
