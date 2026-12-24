// Unoffizielle Garmin-Connect-Anbindung über Benutzername/Passwort (reverse
// engineered, kein offizielles Developer-Program-Login).
//
// SEIT DEM 22.12.2026 DER ALTE WEG. Die offizielle Anbindung steht in
// lib/garmin.ts, lib/garminOffiziell.ts, lib/garminPush.ts und
// lib/garminTraining.ts; welchen Weg ein Konto benutzt, sagt lib/garminWeg.ts.
// Diese Datei gilt nur noch für Konten, die mit Passwort verbunden sind.
//
// Nutzt das npm-Paket garmin-connect-sdk, das genau für diesen Zweck eine
// austauschbare TokenStorage vorsieht (siehe DbTokenStorage unten) — es wird
// NIE das Garmin-Passwort gespeichert, nur die nach dem Login von Garmin
// ausgestellten Session-Tokens, verschlüsselt im bestehenden Vault
// (lib/vault.ts), genau wie bei Strava/Whoop/Oura.
//
// Konten mit aktivierter Zwei-Faktor-Authentisierung werden über einen
// zweiten Schritt unterstützt (Code-Eingabe auf /verbindungen, siehe
// garminAuth.ts für die technische Begründung/den genauen Handshake) — die
// frühere Einschränkung "2FA muss aus sein" gilt nicht mehr.
//
// UNGETESTET mit einem echten Garmin-Konto (kann von mir aus Sicherheits-
// gründen nicht selbst mit einem echten Passwort verifiziert werden) — Feld-
// Mapping (insb. HRV-Summary, Body-Battery-Tageswert) basiert auf den
// Zod-Schemas des SDK plus bekannten Garmin-API-Konventionen, nicht auf
// einem Live-Test. Sollte etwas nicht passen, zuerst hier ansetzen.

import { cookies } from "next/headers";
import {
  GarminConnectSDK,
  GarminAuthError,
  GarminBotChallengeError,
  GarminRateLimitError,
  GarminRequestError,
  GarminValidationError,
  GarminTimeoutError,
  type GarminTokens,
  type TokenStorage,
} from "garmin-connect-sdk";
import { ANBIETER_FRIST_MS, AnbieterTimeoutError, TOKEN_FRIST_MS, anbieterFetch, tokenFetch } from "./anbieterFetch";

/** Wie oft geprueft wird, ob eine fremde Refresh-Reservierung frei geworden ist. */
const REFRESH_POLL_MS = 250;
import { completeGarminMfa, startGarminLogin, type GarminMfaPending } from "./garminAuth";
import { bodyBatteryBerichtTage, bodyBatteryTageswerte } from "./garminBodyBattery";
import { syncGarminSnapshot } from "./garminMetrics";
import { garminOffiziellBereit } from "./garmin";
import { istOffiziell } from "./garminWeg";
import { parseSchlafDetail } from "./garminSleep";
import { RHR_DEVICE, RHR_ESTIMATED } from "./restingHrMethod";
import { decrypt, encrypt } from "./vault";
import {
  beanspruecheTokenRefresh,
  getConnection,
  getConnectionOhneToken,
  gibTokenRefreshFrei,
  upsertConnection,
  upsertActivities,
  upsertHealthMetrics,
  markConnectionSynced,
  getRestingHrMethods,
  countHealthDaysFromSource,
  getAbgeschlosseneGesundheitstage,
  merkeAnbieterSperre,
  leseAnbieterSperre,
  einmalJeTag,
} from "./repo";
import { shiftIsoDate, todayIsoIn, zeitzoneOderZurich } from "./time";
import { bodyBatteryAbschnitte, herzfrequenzWerte, hrvAusAntwort } from "./garminTageswerte";

const ACTIVITY_SYNC_LOOKBACK_DAYS = 90;
// getHeartRate()/getHrvStatus() erlauben nur Einzeltage (kein Zeitraum wie
// bei sleep/bodyBattery) — pro Tag je ein API-Aufruf. Bewusst kurz gehalten,
// um Garmins Rate-Limit nicht zu strapazieren; der 5-Min-Auto-Sync füllt
// fehlende Tage über die Zeit ohnehin auf.
const HEALTH_DAILY_LOOKBACK_DAYS = 7;
// EINMALIG tiefer, damit die 60-Tage-Baseline nicht zwei Monate braucht.
//
// Ueberlastungs-Erkennung (lib/overload.ts) und die Z-Wert-Trainings-
// bereitschaft (lib/analyticsReadiness.ts) vergleichen gegen 60 Tage. Mit dem
// Dauer-Rueckblick von 7 Tagen war ein frisch verbundenes Konto zwei Monate
// lang nicht auswertbar, obwohl Garmin die Historie hat. Der tiefe Lauf
// passiert genau einmal (danach liegen Tage vor), belastet das Rate-Limit
// also nicht dauerhaft — und die Schleife bricht bei einem Rate-Limit ohnehin
// sofort ab.
const HEALTH_ERSTSYNC_LOOKBACK_DAYS = 60;

export class DbTokenStorage implements TokenStorage {
  constructor(
    private userId: string,
    private email?: string,
  ) {}

  // OFFIZIELLE VERBINDUNGEN SIND HIER TABU (lib/garminWeg.ts). Beide Wege
  // teilen sich die Zeile. Laeuft eine alte Sitzung noch, waehrend der Athlet
  // offiziell verbindet, duerfte sie das neue Token weder lesen noch
  // ueberschreiben noch loeschen — das SDK ruft clear() schon dann, wenn es
  // ein Token nicht versteht.
  async load(): Promise<GarminTokens | null> {
    const conn = await getConnection(this.userId, "garmin");
    if (!conn?.accessTokenEnc || istOffiziell(conn)) return null;
    try {
      return JSON.parse(decrypt(conn.accessTokenEnc)) as GarminTokens;
    } catch {
      return null;
    }
  }

  async save(tokens: GarminTokens): Promise<void> {
    if (istOffiziell(await getConnectionOhneToken(this.userId, "garmin"))) return;
    await upsertConnection(this.userId, "garmin", {
      accessTokenEnc: encrypt(JSON.stringify(tokens)),
      expiresAt: tokens.accessTokenExpiresAt ? new Date(tokens.accessTokenExpiresAt) : null,
      ...(this.email ? { externalId: this.email } : {}),
    });
  }

  async clear(): Promise<void> {
    if (istOffiziell(await getConnectionOhneToken(this.userId, "garmin"))) return;
    await upsertConnection(this.userId, "garmin", { accessTokenEnc: null, expiresAt: null });
  }

  /**
   * Prozessuebergreifende Sperre um den Token-Refresh.
   *
   * ── WARUM DAS NOETIG IST ────────────────────────────────────────────────
   * Das SDK-Interface fuehrt diese Methode als optional und sagt im eigenen
   * Kommentar, was ohne sie passiert: "AuthService will fall back to an
   * in-process lock, which protects one SDK instance but cannot coordinate
   * separate SDK instances or processes that share token state."
   *
   * Genau das ist unsere Lage. Jede Vercel-Invocation baut ihre eigene
   * SDK-Instanz, und Garmin wird aus mehreren Richtungen gleichzeitig
   * angefasst: dem 10-Minuten-Cron, dem Nachhol-Lauf beim App-Besuch, dem
   * Strava-Webhook und den Knoepfen auf /verbindungen. Die eingebaute Sperre
   * schuetzt zwischen diesen NICHTS.
   *
   * Der Schaden waere nicht bloss ein doppelter Aufruf: #refreshTokens
   * benutzt das Refresh-Token aus dem Arbeitsspeicher SEINER Instanz. Loest
   * ein zweiter Lauf ein bereits verbrauchtes Token ein, antwortet Garmin mit
   * 401 — und das SDK ruft daraufhin logout(). Die Verbindung waere dauerhaft
   * tot, der Athlet muesste Benutzername und Passwort neu eingeben.
   *
   * ── WARUM DIE OPERATION TROTZDEM IMMER LAEUFT ───────────────────────────
   * Das SDK loest den Rest selbst, sofern die Sperre wirklich serialisiert:
   * die Operation liest den Speicher INNERHALB der Sperre neu und ueberspringt
   * den Refresh, wenn der Token inzwischen frisch ist (AuthService #refresh,
   * skipIfFresh). Wir muessen sie also nicht umgehen — nur dafuer sorgen, dass
   * immer nur einer drin ist.
   *
   * Laeuft die Wartezeit ab, wird die Operation trotzdem ausgefuehrt: sie
   * liest dann den frischen Stand und macht nichts weiter. Abzubrechen waere
   * schlechter, denn der Aufrufer braucht ein gueltiges Token.
   *
   * Dieselbe Reservierung wie bei Strava, Whoop, Oura und Suunto
   * (beanspruecheTokenRefresh) — Garmin war der einzige Anbieter ohne.
   */
  async withRefreshLock<T>(operation: () => Promise<T>): Promise<T> {
    const bis = Date.now() + TOKEN_FRIST_MS;
    let selbst = await beanspruecheTokenRefresh(this.userId, "garmin");
    while (!selbst && Date.now() < bis) {
      await new Promise((r) => setTimeout(r, REFRESH_POLL_MS));
      selbst = await beanspruecheTokenRefresh(this.userId, "garmin");
    }
    try {
      return await operation();
    } finally {
      if (selbst) await gibTokenRefreshFrei(this.userId, "garmin");
    }
  }
}

export type GarminLoginResult =
  | { ok: true }
  | { ok: false; error: string }
  | { ok: false; mfaRequired: true; pending: GarminMfaPending };
export type GarminMfaConfirmResult = { ok: true } | { ok: false; error: string };

function mapGarminLoginError(err: unknown, context: "login" | "mfa"): string {
  if (err instanceof GarminBotChallengeError) {
    return "Garmin verlangt eine manuelle Sicherheitsprüfung. Bitte kurz direkt auf connect.garmin.com einloggen (dort eine evtl. Prüfung bestätigen) und es hier danach erneut versuchen.";
  }
  if (err instanceof GarminAuthError) {
    return context === "mfa"
      ? "Der eingegebene Code war ungültig oder abgelaufen — bitte erneut versuchen."
      : "Login fehlgeschlagen — bitte Benutzername/Passwort prüfen.";
  }
  if (err instanceof GarminRateLimitError) {
    return "Garmin hat zu viele Versuche kurz hintereinander blockiert — bitte einige Minuten warten und erneut versuchen.";
  }
  return err instanceof Error ? err.message : "Login fehlgeschlagen.";
}

/** Neu verbunden wird offiziell, sobald es den Zugang gibt: ein Passwortfeld hat /verbindungen dann nicht mehr. */
const neuVerbinden = () => (garminOffiziellBereit() ? "neu mit Garmin verbinden" : "neu mit Benutzername/Passwort verbinden");

/** Der alte Login auf einem Konto, das schon offiziell verbunden ist. */
const SCHON_OFFIZIELL =
  "Garmin ist bereits offiziell verbunden — ein Passwort braucht es dafür nicht. Willst du ein anderes Garmin-Konto, trenne zuerst die bestehende Verbindung.";

export async function connectGarminForUser(userId: string, email: string, password: string): Promise<GarminLoginResult> {
  if (istOffiziell(await getConnectionOhneToken(userId, "garmin"))) return { ok: false, error: SCHON_OFFIZIELL };
  try {
    const result = await startGarminLogin(email, password);
    if (result.status === "mfa_required") {
      return { ok: false, mfaRequired: true, pending: result.pending };
    }
    await new DbTokenStorage(userId, email).save(result.tokens);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: mapGarminLoginError(err, "login") };
  }
}

// Zweiter Schritt bei aktivierter 2FA — der auf /verbindungen eingegebene
// Code, zusammen mit dem in Schritt 1 aufbewahrten Zwischenzustand (siehe
// getPendingGarminMfa unten).
export async function confirmGarminMfaForUser(
  userId: string,
  email: string,
  pending: GarminMfaPending,
  code: string,
): Promise<GarminMfaConfirmResult> {
  if (istOffiziell(await getConnectionOhneToken(userId, "garmin"))) return { ok: false, error: SCHON_OFFIZIELL };
  try {
    const tokens = await completeGarminMfa(pending, code);
    await new DbTokenStorage(userId, email).save(tokens);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: mapGarminLoginError(err, "mfa") };
  }
}

const GARMIN_MFA_COOKIE = "garmin_mfa_pending";
// 10 Minuten, wie die bestehenden garmin_oauth_state/garmin_pkce_verifier-
// Cookies der (aktuell ungenutzten) offiziellen OAuth-Variante — genug Zeit,
// um den Code von einem zweiten Gerät/einer E-Mail abzulesen.
const GARMIN_MFA_COOKIE_MAX_AGE_SECONDS = 600;

type StoredGarminMfaPending = GarminMfaPending & { userId: string; email: string };

// Zwischenzustand zwischen "Passwort abschicken" und "Code eingeben" — zwei
// unabhängige Server-Action-Aufrufe ohne gemeinsamen Prozessspeicher (siehe
// garminAuth.ts). Das darin enthaltene Garmin-Session-Cookie ist für die
// kurze Lebensdauer dieses Cookies faktisch ein Zugangsmittel zum laufenden
// Login-Versuch — deshalb verschlüsselt wie alle anderen Tokens im Vault,
// nicht im Klartext, und an die userId gebunden (siehe getPendingGarminMfa).
export async function setPendingGarminMfa(userId: string, email: string, pending: GarminMfaPending): Promise<void> {
  const store = await cookies();
  const payload: StoredGarminMfaPending = { userId, email, ...pending };
  store.set(GARMIN_MFA_COOKIE, encrypt(JSON.stringify(payload)), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: GARMIN_MFA_COOKIE_MAX_AGE_SECONDS,
  });
}

export async function getPendingGarminMfa(userId: string): Promise<StoredGarminMfaPending | null> {
  const store = await cookies();
  const raw = store.get(GARMIN_MFA_COOKIE)?.value;
  if (!raw) return null;
  try {
    const payload = JSON.parse(decrypt(raw)) as StoredGarminMfaPending;
    if (payload.userId !== userId || !payload.cookies || !payload.email) return null;
    return payload;
  } catch {
    return null;
  }
}

export async function clearPendingGarminMfa(): Promise<void> {
  const store = await cookies();
  store.delete(GARMIN_MFA_COOKIE);
}

// Garmins Datumsfelder (startTimeLocal, calendarDate) sind bereits
// lokale "YYYY-MM-DD..."-Strings — direkt slicen statt über new Date()/
// toISOString() zu gehen, das würde durch die UTC-Konvertierung den Tag
// verschieben können.
function toIsoDate(value: string | undefined | null): string | null {
  if (!value) return null;
  const m = value.match(/^\d{4}-\d{2}-\d{2}/);
  return m ? m[0] : null;
}

// Bewusst NICHT über sdk.sleep.getDailySleep()/sdk.health.getHrvStatus():
// deren Zod-Schemas markieren dailySleepDTO/hrvSummary als .optional(), aber
// NICHT als .nullable() (node_modules/garmin-connect-sdk/dist/index.js,
// dailySleepSchema/hrvStatusSchema) — Garmin liefert für Tage ohne Schlaf-/
// HRV-Messung aber oft ein explizites `null` statt des fehlenden Felds, was
// die Validierung wirft (GarminValidationError). Genau das deckt sich mit
// dem in einer früheren Session dokumentierten Befund: Schlaf UND HRV
// schlagen an ALLEN 7 Tagen fehl, Ruhepuls (identisches SDK-Muster, aber
// praktisch immer vorhanden) funktioniert. Diese Helper macht denselben
// authentifizierten Request wie das SDK (Pfade/Header aus dist/index.js
// gelesen), liest die 1-2 benötigten Felder aber selbst und tolerant statt
// über Zod zu validieren — ein fehlendes/null-Feld wird zu "keine Daten",
// nicht zu einem Fehler. Muss NACH restoreGarminSession() aufgerufen werden
// (das aktualisiert bei Bedarf den Token und speichert ihn zurück).
// Wie garminRawGet, gibt aber AUCH Arrays zurueck. Mehrere Garmin-Endpunkte
// antworten mit einer Liste (z.B. trainingreadiness) — die verwarf die
// Objekt-Variante still als null. Getrennte Funktion statt Signaturaenderung,
// damit die bestehenden Aufrufer (Schlaf/HRV) unveraendert typsicher bleiben.
export async function garminRawGetAny(
  userId: string,
  path: string,
  query?: Record<string, string>,
): Promise<unknown> {
  const tokens = await new DbTokenStorage(userId).load();
  if (!tokens?.accessToken) return null;
  const url = new URL(`https://connectapi.garmin.com${path}`);
  if (query) for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  const res = await anbieterFetch(url, {
    headers: { authorization: `Bearer ${tokens.accessToken}`, accept: "application/json" },
  });
  if (res.status === 429) {
    // Sperre HIER, an der Netzgrenze: die zwoelf Fangstellen weiter oben
    // koennen es einzeln vergessen, diese eine nicht.
    void merkeAnbieterSperre(userId, "garmin", pauseAus(res));
    throw new GarminRateLimitError({ message: "Garmin rate limit exceeded.", statusCode: 429, endpoint: path });
  }
  // 404 heisst bei Garmin regelmaessig "fuer diesen Tag/diese Metrik liegt
  // nichts vor" (z.B. kein Trainingsstatus ohne getragenes Geraet) — das ist
  // kein Fehler, sondern eine leere Antwort.
  if (res.status === 404 || res.status === 204) return null;
  if (!res.ok) {
    throw new GarminRequestError({ message: `Garmin request failed (${res.status}).`, statusCode: res.status, endpoint: path });
  }
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function garminRawGet(
  userId: string,
  path: string,
  query?: Record<string, string>,
): Promise<Record<string, unknown> | null> {
  const tokens = await new DbTokenStorage(userId).load();
  if (!tokens?.accessToken) return null;
  const url = new URL(`https://connectapi.garmin.com${path}`);
  if (query) for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  const res = await anbieterFetch(url, {
    headers: { authorization: `Bearer ${tokens.accessToken}`, accept: "application/json" },
  });
  if (res.status === 429) {
    // Sperre HIER, an der Netzgrenze: die zwoelf Fangstellen weiter oben
    // koennen es einzeln vergessen, diese eine nicht.
    void merkeAnbieterSperre(userId, "garmin", pauseAus(res));
    throw new GarminRateLimitError({ message: "Garmin rate limit exceeded.", statusCode: 429, endpoint: path });
  }
  if (!res.ok) {
    throw new GarminRequestError({ message: `Garmin request failed (${res.status}).`, statusCode: res.status, endpoint: path });
  }
  const text = await res.text();
  if (!text) return null;
  try {
    const payload = JSON.parse(text);
    return payload && typeof payload === "object" && !Array.isArray(payload) ? (payload as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

// Gemeinsamer Session-Restore für alle Garmin-Aufrufer (Sync UND Watch-Push,
// siehe lib/garminWorkouts.ts) — ein abgelaufenes Token liefert überall
// dieselbe verständliche Fehlermeldung statt einer rohen SDK-Exception.
// Der Token-Pfad des SDK, mit LANGER Frist und einem Fehlertyp, den das SDK
// selbst kennt.
//
// Warum die SDK-eigene Klasse und nicht unser AnbieterTimeoutError: das SDK
// wiederholt nach `defaultShouldRetry` (dist/index.js:126), und dort faellt
// ein FREMDER Fehler auf `return true` durch — er wuerde also 4x gefeuert.
// `GarminTimeoutError` erbt dagegen von `GarminRequestError` mit
// `statusCode: undefined`, und `isRetryableStatus(undefined)` ist false.
// Live nachgeprueft, nicht aus der Doku uebernommen.
async function garminTokenFetch(url: Parameters<typeof fetch>[0], init?: RequestInit): Promise<Response> {
  try {
    return await tokenFetch(url as string | URL, init ?? {});
  } catch (err) {
    if (err instanceof AnbieterTimeoutError) {
      throw new GarminTimeoutError({ message: err.message, endpoint: String(url) });
    }
    throw err;
  }
}

/** Was Garmin ueber die offizielle Anbindung nicht zum Abruf anbietet. */
export const NUR_ALTER_WEG =
  "Garmin ist offiziell verbunden: neue Daten schickt Garmin von selbst, ein Live-Abruf ist über diesen Weg nicht möglich.";

/** Wie lange pausieren — Garmins eigene Angabe, sonst die Vorgabe. */
function pauseAus(res: Response): number | undefined {
  const roh = res.headers.get("retry-after");
  if (!roh) return undefined;
  const sekunden = Number(roh);
  return Number.isFinite(sekunden) && sekunden > 0 ? sekunden * 1000 : undefined;
}

/**
 * Sitzung wiederherstellen — und DAS EINE TOR zu Garmin.
 *
 * ── WARUM DIE SPERRE HIER GEPRUEFT WIRD ────────────────────────────────────
 *
 * Alle drei Verbraucher gehen hier durch: der Sync (syncGarminForUser), der
 * Uhr-Push (lib/garminWorkouts.ts, 13 Aufrufstellen) und das Live-Werkzeug
 * (lib/liveGarminTool.ts). Die beiden letzten laufen an mitSyncSperre und
 * damit an JEDER bestehenden Drossel vorbei — und sind zugleich die
 * burst-staerksten Pfade (der Uhr-Push macht 10-20 sequenzielle Requests,
 * `get_live_garmin_data` mit category "all" rund 17).
 *
 * Eine Pruefung in mitSyncSperre haette sie also gar nicht erreicht — und
 * haette zwei neue Fehler eingebaut: der "Jetzt synchronisieren"-Knopf haette
 * waehrend der Sperre weiterhin "Abruf erfolgreich" gemeldet (er wertet den
 * Rueckgabewert nicht aus), und die Warteschleife dort haette 20 Sekunden
 * Leerlauf pro Aufruf verbrannt. Beides entfaellt hier: der Fehler geht ueber
 * denselben Weg nach draussen wie eine abgelaufene Sitzung, den jeder der 13
 * Aufrufer bereits behandelt und anzeigt.
 */
export async function restoreGarminSession(userId: string): Promise<{ sdk: GarminConnectSDK } | { error: string }> {
  // Die offizielle Verbindung kennt keine solche Sitzung. Wer hier landet, hat
  // die Weiche verpasst — die Meldung darf den Athleten dann nicht zu einem
  // Login mit Passwort schicken, den er gar nicht braucht.
  if (istOffiziell(await getConnectionOhneToken(userId, "garmin"))) return { error: NUR_ALTER_WEG };

  const gesperrtBis = await leseAnbieterSperre(userId, "garmin");
  if (gesperrtBis) {
    const uhrzeit = gesperrtBis.toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit" });
    return {
      error: `Garmin hat zu viele Abrufe blockiert — ich pausiere bis ${uhrzeit} Uhr, damit dein Konto nicht gesperrt wird. Danach laeuft es von selbst weiter.`,
    };
  }

  const sdk = new GarminConnectSDK({
    storage: new DbTokenStorage(userId),
    // ── FRIST FUER ALLE SDK-DATENENDPUNKTE ────────────────────────────────
    //
    // Ohne timeoutMs setzt das SDK gar keinen AbortController: `if (!timeoutMs)
    // return this.#fetch(url, options);` (dist/index.js:1570). Alle Abrufe ueber
    // sdk.activities/sdk.health/sdk.user liefen also unbegrenzt.
    timeoutMs: ANBIETER_FRIST_MS,
    // Der AuthService (Token-Erneuerung beim restoreSession) geht NICHT ueber
    // den HttpClient und bekommt deshalb kein timeoutMs — er landet direkt hier.
    // Erkennbar daran, dass ihm kein signal mitgegeben wird.
    // ── DIE DRITTE NETZGRENZE ──────────────────────────────────────────────
    //
    // Die beiden Roh-Helfer (garminRawGet/garminRawGetAny) decken nur unsere
    // eigenen Abrufe ab. Alles, was ueber das SDK laeuft — Aktivitaeten,
    // Schlaf, Herzfrequenz, Workouts, Kalender — geht durch diese Funktion.
    // Ohne die Pruefung hier bliebe genau der Verkehr ungesehen, der die
    // meisten Requests macht.
    //
    // Der SDK wiederholt einen 429 von sich aus bis zu dreimal
    // (dist/index.js maxRetries: 3), wir sehen also mehrere — das ist
    // harmlos: dasselbe Ende, derselbe Schluessel, und es wird nicht
    // abgewartet.
    fetch: async (url, init) => {
      const res = init?.signal
        ? await fetch(url, init) // HttpClient — hat schon seine eigene Frist
        : await garminTokenFetch(url, init);
      if (res.status === 429) void merkeAnbieterSperre(userId, "garmin", pauseAus(res));
      return res;
    },
  });
  let restored: boolean;
  try {
    restored = await sdk.restoreSession();
  } catch (err) {
    // Der SDK WIRFT bei kaputten oder fehlenden Tokens (GarminSessionExpiredError,
    // belegt am 01.08.2026), statt false zu liefern. Fuer jeden Aufrufer ist das
    // dieselbe Lage wie "nicht wiederhergestellt" — als Klartext an der Zeile
    // statt als Ausnahme, die je nach Pfad Einheiten stumm auf pending liess.
    const grund = err instanceof Error ? err.message.slice(0, 120) : String(err);
    console.warn(`restoreGarminSession(${userId}): ${grund}`);
    return {
      error: `Garmin-Sitzung liess sich nicht wiederherstellen (${grund}) — bitte auf /verbindungen ${neuVerbinden()}.`,
    };
  }
  if (!restored) {
    return { error: `Garmin-Sitzung abgelaufen — bitte auf /verbindungen ${neuVerbinden()}.` };
  }
  return { sdk };
}

// Ø-Pace in min/km aus Rohdistanz (Meter) und Rohdauer (Sekunden).
function paceFrom(distanceMeters: number | null | undefined, durationSeconds: number | null | undefined): number | null {
  if (!distanceMeters || !durationSeconds || distanceMeters <= 0 || durationSeconds <= 0) return null;
  return Math.round((durationSeconds / 60 / (distanceMeters / 1000)) * 100) / 100;
}

// Aktivitäten synchronisieren — OHNE Gesundheitsdaten. Getrennt nutzbar, weil
// der Strava-Webhook nur die Trainings braucht: dort ist Tempo wichtig und
// jeder zusätzliche Garmin-Zugriff (Schlaf/HRV/Stress, Tag für Tag) wäre
// unnötige Last auf einer inoffiziellen Schnittstelle.
export async function syncGarminActivitiesForUser(userId: string): Promise<number> {
  const restoredSession = await restoreGarminSession(userId);
  if ("error" in restoredSession) {
    throw new Error(restoredSession.error);
  }
  const gespeichert = await syncGarminActivities(userId, restoredSession.sdk);

  // Direkt hier das Detail der NEUEN Einheit nachziehen, statt bis zum
  // nächsten regulären Sync zu warten. Zwei Gründe:
  //
  //  1. Ohne diesen Schritt hätte die Einheit hier keinen Ø-Puls (der kommt
  //     seit dieser Runde aus dem Detailabruf) — ausgerechnet auf dem Pfad,
  //     der unmittelbar danach die Post-Workout-Nachricht auslöst.
  //  2. Sonst entwertet dieselbe Einheit den Prompt-Cache ZWEIMAL: einmal
  //     beim Erscheinen und ein zweites Mal bis zu zehn Minuten später, wenn
  //     das Detail nachrückt.
  //
  // Limit 1: der Webhook feuert pro neuer Einheit, ein Rückstand gehört nicht
  // hierher (den trägt der reguläre Sync ab). Fehler bleiben folgenlos — die
  // Aktivität selbst ist bereits gespeichert.
  try {
    const { verarbeiteOffeneAktivitaeten } = await import("./garminActivityDetail");
    await verarbeiteOffeneAktivitaeten(userId, { sessionBereit: true, limit: 1 });
  } catch (err) {
    console.warn(`syncGarminActivitiesForUser: Detail der neuen Einheit nicht abrufbar für User ${userId}:`, err);
  }
  return gespeichert;
}

async function syncGarminActivities(userId: string, sdk: GarminConnectSDK): Promise<number> {
  const since = new Date();
  since.setDate(since.getDate() - ACTIVITY_SYNC_LOOKBACK_DAYS);
  const activities = await sdk.activities.listAll({ startDate: since, endDate: new Date() });

  const mapped = activities
    .map((a) => {
      const date = toIsoDate(a.startTimeLocal);
      if (!date) return null;
      return {
        activityId: a.activityId,
        externalId: `garmin-${a.activityId}`,
        date,
        // Aus DERSELBEN Zeichenkette wie das Datum. Bisher kam die Startzeit
        // nur ueber den Detail-Abruf (garmin_detail.startZeit), und der ist
        // auf wenige Einheiten pro Lauf gedeckelt — eine frische Einheit hatte
        // also stundenlang keine, obwohl der Wert in der Liste stand.
        startedAt: a.startTimeLocal ? String(a.startTimeLocal) : null,
        title: a.activityName ?? "Garmin-Aktivität",
        type: a.activityType?.typeKey ?? "other",
        distanceKm: a.distance ? Math.round((a.distance / 1000) * 100) / 100 : 0,
        durationMin: a.duration ? Math.round(a.duration / 60) : 0,
        avgHr: null as number | null,
        // Pace IMMER selbst rechnen statt nur beim Detail-Abruf: sie steckt
        // vollständig in Distanz und Dauer, es braucht dafür keinen einzigen
        // zusätzlichen Netzwerk-Aufruf. Vorher wurde sie nur in dem Zweig
        // gesetzt, der die Details nachlädt — bei 35 von 36 Garmin-Einheiten
        // blieb sie deshalb leer, und /analytics zeigte "Keine Pace-Daten für
        // Läufe", obwohl jede Zeile Distanz und Dauer hatte.
        avgPaceMinPerKm: paceFrom(a.distance, a.duration),
        source: "Garmin",
      };
    })
    .filter((a): a is NonNullable<typeof a> => a !== null)
    .sort((a, b) => b.date.localeCompare(a.date));

  // Der Ø-Puls wird hier NICHT MEHR einzeln nachgeladen.
  //
  // Er kam über sdk.activities.get(id) — und das ist derselbe Endpunkt
  // (/activity-service/activity/{id}), den lib/garminActivityDetail.ts für
  // jede neue Einheit ohnehin abruft. Bei jeder frisch erfassten Einheit
  // wurde er also ZWEIMAL im selben Sync geholt, wenige Sekunden auseinander.
  // Gegen eine inoffizielle Schnittstelle, deren Anti-Bot-System hier schon
  // nach zwei schnellen Versuchen zugeschlagen hat, ist das der teuerste
  // denkbare Weg zu einem Wert, den wir gleich danach kostenlos bekommen.
  //
  // Stattdessen liefert fetchGarminActivityDetail den Ø-Puls mit und
  // setActivityGarminDetail schreibt ihn in activities.avgHr — inhaltlich
  // identisch, aber ohne zweite Anfrage. Ein bereits gespeicherter Wert kann
  // dabei nicht verloren gehen: upsertActivities überschreibt avgHr nur per
  // COALESCE, ein null aus dieser Liste löscht also nichts.
  await upsertActivities(
    userId,
    mapped.map(({ activityId: _activityId, ...rest }) => rest),
  );
  return mapped.length;
}

export async function syncGarminForUser(userId: string): Promise<number> {
  const restoredSession = await restoreGarminSession(userId);
  if ("error" in restoredSession) {
    throw new Error(restoredSession.error);
  }
  const { sdk } = restoredSession;

  let gespeichert = await syncGarminActivities(userId, sdk);

  // Pro Einheit GENAU EINMAL: Maximalpuls, Kalorien, Hoehenmeter, Trittfrequenz,
  // Zonen-Minuten, Runden, Wetter, Kraftsaetze. Diese Werte aendern sich nach
  // dem Training nicht mehr — deshalb einmal holen, speichern, nie wieder.
  // Hoechstens 3 offene Einheiten pro Sync, sequenziell (Rate-Limit).
  //
  // Darf den Sync NIE zum Scheitern bringen: es sind Zusatzwerte, die
  // Aktivitaeten selbst liegen laengst in der DB. Deshalb try/catch und KEIN
  // Eintrag in healthErrors (das wuerde einen roten Banner auf /verbindungen
  // erzeugen, obwohl alles Wesentliche synchronisiert ist).
  try {
    const { verarbeiteOffeneAktivitaeten } = await import("./garminActivityDetail");
    const { getAthleteProfile } = await import("./repo");
    const profil = await getAthleteProfile(userId);
    const lauf = await verarbeiteOffeneAktivitaeten(userId, {
      sessionBereit: true,
      ftpBekannt: profil.performanceSettings?.ftpWatts != null,
    });
    if (lauf.fehler.length > 0) {
      console.warn(`syncGarminForUser: Aktivitaets-Details teilweise fehlgeschlagen für User ${userId}: ${lauf.fehler.join(" | ")}`);
    }
  } catch (err) {
    console.error(`syncGarminForUser: Aktivitaets-Details fehlgeschlagen für User ${userId}:`, err);
  }

  // Erst-Sync erkennen: liegen noch (fast) keine Garmin-Gesundheitstage vor,
  // wird EINMALIG tiefer zurueckgeschaut. Ueberlastungs-Erkennung und
  // Z-Wert-Trainingsbereitschaft vergleichen gegen 60 Tage — mit dem
  // Dauer-Rueckblick von 7 Tagen war ein frisch verbundenes Konto zwei Monate
  // lang nicht auswertbar, obwohl Garmin die Historie hat.
  const vorhandeneTage = await countHealthDaysFromSource(userId, "Garmin");
  const lookbackTage =
    vorhandeneTage < HEALTH_DAILY_LOOKBACK_DAYS ? HEALTH_ERSTSYNC_LOOKBACK_DAYS : HEALTH_DAILY_LOOKBACK_DAYS;
  const healthSince = new Date();
  healthSince.setDate(healthSince.getDate() - lookbackTage);

  // Die Tagesliste in der Zeitzone des ATHLETEN, nicht in UTC.
  //
  // Vorher lief sie ueber `new Date().toISOString().slice(0,10)`: der Server
  // laeuft auf UTC, zwischen Mitternacht und 02 Uhr Sommerzeit war "heute"
  // deshalb der Vortag. Der heutige Tag wurde in diesem Fenster gar nicht
  // abgefragt — und genau in dieses Fenster faellt das Aufwachen, an dem die
  // Morgennachricht haengt.
  const zeitzone = zeitzoneOderZurich(
    (await (await import("./repo")).getAthleteProfile(userId)).timezone,
  );
  const heuteIso = todayIsoIn(zeitzone);
  const healthTage = Array.from({ length: lookbackTage }, (_, i) => shiftIsoDate(heuteIso, -i));

  // Bereits abgeschlossene Tage ueberspringen — Schlaf und HRV erlauben keinen
  // Zeitraum, jeder Tag kostet also zwei eigene Anfragen. In der Praxis aendern
  // sich nur heute und gestern (vorlaeufige Nacht wird final, spaeter Sync der
  // Uhr); die Tage davor sind fest.
  //
  // Heute und gestern werden IMMER neu geholt, egal was dasteht. Alles Aeltere
  // nur, wenn dort noch nichts Endgueltiges liegt — ein Tag ganz ohne Zeile
  // bleibt damit offen und wird weiter nachgefuellt (Geraet ein paar Tage nicht
  // getragen). Genau deshalb wird das Fenster NICHT verkleinert.
  const immerNeu = new Set([heuteIso, shiftIsoDate(heuteIso, -1)]);
  const abgeschlossen = await getAbgeschlosseneGesundheitstage(
    userId,
    "Garmin",
    healthTage[healthTage.length - 1] ?? heuteIso,
  );
  const brauchtAbruf = (iso: string) => immerNeu.has(iso) || !abgeschlossen.has(iso);
  const uebersprungeneTage = healthTage.filter((iso) => !brauchtAbruf(iso)).length;

  const byDate = new Map<
    string,
    { sleepHours?: number | null; sleepStatus?: string | null; sleepDetail?: Record<string, unknown> | null; sleepEndAt?: Date | null; restingHr?: number | null; restingHrMethod?: string | null; hrv?: number | null; bodyBattery?: number | null; weightKg?: number | null }
  >();
  function entry(date: string) {
    let e = byDate.get(date);
    if (!e) {
      e = {};
      byDate.set(date, e);
    }
    return e;
  }

  // Echte Fehler (nicht "keine Daten für diesen Tag", das ist normal) werden
  // gesammelt und am Ende als eine Fehlermeldung geworfen — sichtbar über
  // syncGarminAction (/verbindungen-Fehlerbanner), nicht nur in Server-Logs,
  // die der Nutzer nicht einsehen kann.
  const healthErrors: string[] = [];

  // Tag für Tag einzeln (statt sdk.sleep.getSleepRange(), das intern EINEN
  // Promise.all über alle Tage aufruft — ein einzelner Tag ohne valide Daten
  // hätte sonst die komplette Serie verworfen), UND über garminRawGet()
  // statt sdk.sleep.getDailySleep() (siehe Kommentar dort — vermeidet die
  // ansonsten an praktisch allen Tagen auftretende GarminValidationError).
  const displayName = await sdk.user.getDisplayName();
  // ── ABBRUCH BEI RATE-LIMIT ──────────────────────────────────────────────
  //
  // Diese Schleife war die EINZIGE der drei Gesundheits-Schleifen ohne
  // Abbruch: ihr catch schrieb nur nach healthErrors und lief weiter. Weist
  // Garmin gerade ab, feuerte sie also stur alle Resttage nach — bis zu 7 im
  // Normalbetrieb und bis zu 60 beim Erst-Sync (HEALTH_ERSTSYNC_LOOKBACK_DAYS),
  // jeweils Sekunden nach dem ersten 429. Genau dieses Weiterklopfen laesst ein
  // Anti-Bot-System von "Limit erreicht" zu "Konto gesperrt" eskalieren, und
  // ein gesperrtes Garmin-Konto ist hier der schlimmste Ausgang.
  //
  // Die Variable steht bewusst schon hier und nicht erst vor der HF-Schleife
  // weiter unten: so gilt EIN Limit fuer alle drei Schleifen.
  let rateLimited = false;
  for (const iso of healthTage) {
    if (rateLimited) break;
    if (!brauchtAbruf(iso)) continue;
    try {
      const payload = await garminRawGet(userId, `/wellness-service/wellness/dailySleepData/${displayName}`, {
        date: iso,
        nonSleepBufferMinutes: "60",
      });
      const dto = payload?.dailySleepDTO;
      if (dto && typeof dto === "object" && !Array.isArray(dto)) {
        const dtoObj = dto as Record<string, unknown>;
        const date = toIsoDate(typeof dtoObj.calendarDate === "string" ? dtoObj.calendarDate : undefined) ?? iso;
        const seconds = dtoObj.sleepTimeSeconds;
        if (typeof seconds === "number") entry(date).sleepHours = Math.round((seconds / 3600) * 10) / 10;
        // Phasen aus DERSELBEN Antwort — sie lagen bisher jedes Mal vor und
        // wurden weggeworfen. Ohne sie konnte der Coach "wie lang in welcher
        // Phase?" nur mit einem zusaetzlichen Live-Abruf beantworten, was eine
        // ganze Modell-Runde mit vollem Kontext kostete.
        const detail = parseSchlafDetail(payload);
        if (detail) entry(date).sleepDetail = detail as unknown as Record<string, unknown>;
        // Garmin markiert eine noch nicht abgeschlossene Nacht selbst als
        // vorlaeufig. Belegt am eigenen Konto: 4.1 h "AUTO_TENTATIVE" wurden
        // spaeter zu 10.3 h korrigiert — ohne dieses Feld urteilte der Coach
        // dauerhaft ueber den Zwischenstand. Tolerant gelesen: das Feld heisst
        // je nach Garmin-Version anders, fehlt es, gilt der Wert als endgueltig.
        const status =
          dtoObj.sleepWindowConfirmationType ?? dtoObj.sleepWindowConfirmed ?? dtoObj.confirmationType ?? null;
        if (typeof status === "string") entry(date).sleepStatus = status;
        else if (status === false) entry(date).sleepStatus = "AUTO_TENTATIVE";
        // Wann die Nacht ENDETE — das "seit wann wach"-Signal für die
        // Morgennachricht (lib/engines/wake.ts): jetzt minus dieser Zeitpunkt
        // = Minuten wach. GMT-Zeitstempel in Millisekunden; tolerant gelesen,
        // weil das DTO nicht typisiert ist (gleiches Muster wie beim Status).
        const ende = dtoObj.sleepEndTimestampGMT;
        const endeMs = typeof ende === "number" ? ende : typeof ende === "string" ? Date.parse(ende) : NaN;
        if (Number.isFinite(endeMs) && endeMs > 0) entry(date).sleepEndAt = new Date(endeMs);
      }
    } catch (err) {
      if (err instanceof GarminRateLimitError) {
        rateLimited = true;
        healthErrors.push(`Schlaf ${iso}: Garmin-Rate-Limit — weitere Tage übersprungen.`);
        break;
      }
      healthErrors.push(`Schlaf ${iso}: ${err instanceof Error ? err.message : String(err)}`);
      console.error(`syncGarminForUser: Schlafdaten fehlgeschlagen für User ${userId} (${iso}):`, err);
    }
  }

  try {
    // In Abschnitten von hoechstens 28 Tagen: ueber 60 Tage (Erst-Sync)
    // antwortete Garmin mit 400, und die ganze Historie fehlte. Die Teile
    // werden der Reihe nach geholt und zusammengefuegt; das Format bleibt das
    // von Garmin (eine Liste von Tagesberichten).
    // Je Abschnitt ein eigenes try: scheitert einer, bleiben die gelungenen,
    // und der Fehler wird unten EINMAL gemeldet (der erste). Ein Rate-Limit
    // bricht ab, wie in den Tagesschleifen.
    const teile: unknown[] = [];
    let abschnittFehler: unknown = null;
    for (const abschnitt of bodyBatteryAbschnitte(healthSince, new Date())) {
      try {
        const r = await sdk.health.getBodyBattery(abschnitt);
        if (Array.isArray(r)) teile.push(...r);
        else if (r) teile.push(r);
      } catch (err) {
        abschnittFehler ??= err;
        if (err instanceof GarminRateLimitError) {
          rateLimited = true;
          break;
        }
      }
    }
    if (abschnittFehler) meldeBodyBatteryFehler(abschnittFehler);
    const bodyBattery: unknown = teile;
    // Je Tag der Hoechstwert des Morgens — so voll ist die Batterie nach der Nacht
    // (lib/garminBodyBattery.ts). Bis zum 16.11.2026 las diese Stelle nur `calendarDate`,
    // Garmin schickt `date`: gespeichert wurde nie ein Wert, und jeder Lauf meldete einen Fehler.
    const tageswerte = bodyBatteryTageswerte(bodyBattery);
    for (const [date, wert] of tageswerte) entry(date).bodyBattery = wert;
    // Ein Fehler ist nur ein unbekanntes Format: kein lesbares Datum, keine Messreihe
    // (Schluessel umbenannt) oder Werte, die keine Zahl von 0 bis 100 sind. Reihen mit nur
    // `null` liefert eine Uhr ohne Body Battery (oder nicht getragen): das ist keiner.
    const bericht = bodyBatteryBerichtTage(bodyBattery);
    if (tageswerte.size === 0 && bericht.berichte > 0 && (bericht.mitDatum === 0 || bericht.mitReihe === 0 || bericht.ungueltig > 0)) {
      console.error(
        `syncGarminForUser: Body-Battery in unbekanntem Format für User ${userId}. Rohantwort (erste 500 Zeichen): ${JSON.stringify(bodyBattery).slice(0, 500)}`,
      );
    }
  } catch (err) {
    meldeBodyBatteryFehler(err);
  }
  function meldeBodyBatteryFehler(err: unknown): void {
    if (err instanceof GarminValidationError) {
      console.error(`syncGarminForUser: Body-Battery-Validierung fehlgeschlagen für User ${userId}: ${err.issues.join(", ")}`);
    } else {
      healthErrors.push(`Body Battery: ${err instanceof Error ? err.message : String(err)}`);
      console.error(`syncGarminForUser: Body-Battery fehlgeschlagen für User ${userId}:`, err);
    }
  }

  // Herzfrequenz (→ Ruhepuls-Näherung: Tagesminimum) und HRV-Status nur pro
  // Einzeltag abrufbar — bricht bei einem Rate-Limit sofort komplett ab,
  // statt stur alle restlichen Tage ebenfalls anzufragen.
  //
  // BUDGET: Die Naeherung wird nur noch fuer Tage geholt, die NICHT schon
  // Garmins eigenen Ruhepuls tragen. Sobald die 60-Tage-Reihe (Wochenblock)
  // einmal durchgelaufen ist, verwirft das UPDATE-Statement in repo.ts jeden
  // dieser Werte ohnehin — die Anfragen waren dann reine Verschwendung
  // gegenueber einer inoffiziellen Schnittstelle, deren Anti-Bot-Systeme in
  // diesem Projekt schon zugeschlagen haben. Eine DB-Abfrage ersetzt bis zu
  // sieben Garmin-Anfragen pro Sync-Tick.
  const bekannteMethoden = await getRestingHrMethods(
    userId,
    "Garmin",
    healthTage[healthTage.length - 1] ?? heuteIso,
  );
  // rateLimited ist bewusst schon oben deklariert (vor der Schlaf-Schleife) —
  // ein Limit, das dort auftrat, gilt hier weiter.
  let hrvUnbekannt: { iso: string; felder: string[] } | null = null;
  let hrUebersprungen = 0;
  for (const iso of healthTage) {
    if (rateLimited) break;
    if (!brauchtAbruf(iso)) continue;

    try {
      // Liegt fuer den Tag bereits Garmins eigener Wert vor, waere die
      // Naeherung ohnehin zum Verwerfen bestimmt — Anfrage gespart.
      // Ueber garminRawGet statt sdk.health.getHeartRate: fuer einen Tag ohne
      // Messung schickt Garmin `heartRateValues: null`, das Schema des SDK
      // kennt nur "fehlt", und jeder Takt schrieb einen Validierungsfehler ins
      // Log (rund 2'100 in 7 Tagen bei 6 Konten). Derselbe Pfad wie im SDK.
      const hr =
        bekannteMethoden.get(iso) === RHR_DEVICE
          ? (hrUebersprungen++, null)
          : await garminRawGet(userId, `/wellness-service/wellness/dailyHeartRate/${displayName}`, { date: iso });
      const values = herzfrequenzWerte(hr);
      if (values.length > 0) {
        // AUSDRUECKLICH als Naeherung gekennzeichnet — und damit nur noch ein
        // LUECKENFUELLER. Das Tagesminimum der Herzfrequenzkurve ist kein
        // Ruhepuls: ein einzelner Ausreisser nach unten druckt es, und an
        // echten Produktionsdaten liegt es 4-6 bpm unter Garmins eigenem Wert.
        //
        // upsertHealthMetrics laesst diesen Wert seit der Kennzeichnung NICHT
        // mehr ueber einen bereits gespeicherten Geraetewert schreiben (die
        // Pruefung steht im UPDATE-Statement, siehe lib/repo.ts). Vorher lief
        // genau das bei JEDEM Sync: Garmins eigener Ruhepuls kam vom
        // Schnappschuss, diese Schleife schrieb ihn Minuten spaeter zurueck,
        // und die Baseline blieb dauerhaft gemischt.
        const e = entry(iso);
        e.restingHr = Math.min(...values);
        e.restingHrMethod = RHR_ESTIMATED;
      }
    } catch (err) {
      if (err instanceof GarminRateLimitError) rateLimited = true;
      else if (err instanceof GarminValidationError) {
        console.error(`syncGarminForUser: Herzfrequenz-Validierung fehlgeschlagen für User ${userId} (${iso}): ${err.issues.join(", ")}`);
      } else {
        healthErrors.push(`Herzfrequenz ${iso}: ${err instanceof Error ? err.message : String(err)}`);
        console.error(`syncGarminForUser: Herzfrequenz fehlgeschlagen für User ${userId} (${iso}):`, err);
      }
    }
    if (rateLimited) break;

    try {
      // Über garminRawGet() statt sdk.health.getHrvStatus() — siehe
      // Kommentar bei garminRawGet (identisches Validierungsproblem wie bei
      // Schlaf: hrvSummary ist im SDK-Schema .optional(), nicht .nullable()).
      const payload = await garminRawGet(userId, `/hrv-service/hrv/${iso}`);
      // Eine Uhr ohne HRV liefert keine Zusammenfassung: das ist kein Fehler.
      // Nur eine Zusammenfassung OHNE bekanntes Feld ist ein unbekanntes Format
      // (hrvAusAntwort, lib/garminTageswerte.ts) — gemeldet unten, einmal am Tag.
      const lage = hrvAusAntwort(payload);
      if (lage.art === "wert") {
        entry(iso).hrv = lage.wert;
      } else if (lage.art === "unbekannt") {
        hrvUnbekannt ??= { iso, felder: lage.felder };
      }
    } catch (err) {
      if (err instanceof GarminRateLimitError) rateLimited = true;
      else {
        healthErrors.push(`HRV ${iso}: ${err instanceof Error ? err.message : String(err)}`);
        console.error(`syncGarminForUser: HRV fehlgeschlagen für User ${userId} (${iso}):`, err);
      }
    }
  }
  // Bis zum 01.12.2026 stand hier bei JEDEM Takt "keine einzige HRV-Messung"
  // als Fehler, auch fuer Uhren ohne HRV. Jetzt nur ein unbekanntes Format, und
  // hoechstens einmal je Konto und Tag (einmalJeTag, connections.meta).
  if (hrvUnbekannt && (await einmalJeTag(userId, "garmin", "hrvFormatGemeldet", heuteIso))) {
    console.error(
      `syncGarminForUser: HRV-Summary ohne bekanntes Feld für User ${userId} (${hrvUnbekannt.iso}). Vorhandene Keys: ${hrvUnbekannt.felder.join(", ")}`,
    );
  }
  if (hrUebersprungen > 0) {
    console.log(
      `syncGarminForUser: ${hrUebersprungen} von ${healthTage.length} Herzfrequenz-Abfragen gespart (Garmins eigener Ruhepuls liegt bereits vor) für User ${userId}.`,
    );
  }
  if (uebersprungeneTage > 0) {
    console.log(
      `syncGarminForUser: ${uebersprungeneTage} von ${healthTage.length} Tagen übersprungen (bereits abgeschlossen) — spart ${uebersprungeneTage * 2} Anfragen für User ${userId}.`,
    );
  }

  // Garmins EIGENE Trainingsanalyse — laeuft bei JEDEM Sync mit, damit der
  // Coach VO2max, Trainingsstatus, Readiness, Prognosen und Schwellenwerte
  // immer im Kontext hat, ohne dass jemand ein Werkzeug aufrufen muss.
  // Fehler hier zaehlen NICHT zu healthErrors: es sind Zusatzkennzahlen, und
  // ein nicht unterstuetztes Geraet (kein Hill Score, keine Readiness) darf
  // keinen roten Banner erzeugen.
  //
  // VOR dem Schreiben der Gesundheitsdaten, weil der Schnappschuss GARMINS
  // EIGENEN Ruhepuls mitbringt — und der ist besser als unsere Naeherung
  // (Tagesminimum der Herzfrequenz-Zeitreihe, oben). Liegt er vor, gewinnt er.
  let snapshot: Awaited<ReturnType<typeof syncGarminSnapshot>> = null;
  try {
    // NUR wenn Garmin nicht ohnehin schon abgewiesen hat. Die drei
    // Gesundheits-Schleifen darueber brechen bei einem 429 ab (`if
    // (rateLimited) break;`), dieser Aufruf lief bis hierher trotzdem —
    // eine weitere Anfrage gegen eine Schnittstelle, die gerade erst
    // gesagt hat, es sei genug. Bei einer INOFFIZIELLEN API ist das die
    // Anfrage, die man sich nicht leisten sollte.
    if (!rateLimited) snapshot = await syncGarminSnapshot(userId);
  } catch (err) {
    console.error(`syncGarminForUser: Kennzahlen-Schnappschuss fehlgeschlagen für User ${userId}:`, err);
  }
  // ZWEI Endpunkte liefern denselben Namen: der HEUTIGE Wert kommt aus der
  // Tagesuebersicht (/usersummary-service/…), die Historie aus der Reihe
  // (/userstats-service/…, Wochenblock). Dass beide dieselbe Zahl meinen, ist
  // NICHT belegt — und beide traegen danach das Etikett "device". Waeren sie
  // systematisch verschieden, waere der urspruengliche Messreihen-Bruch exakt
  // reproduziert, nur besser getarnt.
  //
  // Deshalb: liefert die REIHE einen Wert fuer denselben Tag, gewinnt sie
  // (eine Definition fuer alle Tage). Eine Abweichung wird protokolliert —
  // damit die offene Frage beim ersten echten Sync mit Zahlen beantwortet
  // wird statt weiter offen zu bleiben.
  const reiheHeute =
    snapshot?.wochenblock?.ruhepuls?.find((p) => p.datum === snapshot.date)?.bpm ?? null;
  if (reiheHeute != null && snapshot?.restingHr != null && reiheHeute !== snapshot.restingHr) {
    console.warn(
      `syncGarminForUser: Ruhepuls-Endpunkte weichen ab für User ${userId} (${snapshot.date}): Tagesuebersicht ${snapshot.restingHr}, Reihe ${reiheHeute} — die Reihe gewinnt.`,
    );
  }
  const rhrHeute = reiheHeute ?? (snapshot?.restingHr != null && snapshot.restingHr > 0 ? snapshot.restingHr : null);
  if (rhrHeute != null && snapshot) {
    // Garmins EIGENER, gerechneter Wert — als solcher gekennzeichnet, damit
    // die Naeherung oben ihn nicht mehr ueberschreibt und die Baseline-
    // Rechnungen ihn von ihr unterscheiden koennen.
    const ziel = byDate.get(snapshot.date);
    if (ziel) {
      ziel.restingHr = rhrHeute;
      ziel.restingHrMethod = RHR_DEVICE;
    } else {
      byDate.set(snapshot.date, { restingHr: rhrHeute, restingHrMethod: RHR_DEVICE });
    }
  }
  // Das Koerpergewicht: die groesste einzelne Luecke, die dieser Ausbau
  // schliesst. Die Spalte health_metrics.weight_kg existiert seit Langem und
  // wird im Coach-Kontext gerendert (lib/coach.ts gewichtsZeile), wurde von
  // Garmin aber NIE befuellt — deshalb behaupteten alle Ernaehrungs-Prompts,
  // das Gewicht sei unbekannt, obwohl Garmin es hat. Daran haengen
  // Kalorienbedarf, g/kg-Richtwerte und das RED-S-Screening.
  if (snapshot?.weightKg != null && snapshot.weightKg > 0) {
    const ziel = byDate.get(snapshot.date);
    if (ziel) ziel.weightKg = snapshot.weightKg;
    else byDate.set(snapshot.date, { weightKg: snapshot.weightKg });
  }

  const gesundheitsZeilen = Array.from(byDate.entries()).map(([date, v]) => ({ date, ...v }));
  await upsertHealthMetrics(userId, "Garmin", gesundheitsZeilen);
  gespeichert += gesundheitsZeilen.length;

  await markConnectionSynced(userId, "garmin");

  // Aktivitäten sind trotzdem gespeichert (oben) — nur die Gesundheitsdaten-
  // Fehler werden hier sichtbar gemacht, damit sie nicht nur in Server-Logs
  // verschwinden, die der Nutzer nicht einsehen kann.
  if (healthErrors.length > 0) {
    throw new Error(`Aktivitäten synchronisiert, aber Gesundheitsdaten teilweise fehlgeschlagen: ${healthErrors.join(" | ")}`);
  }
  return gespeichert;
}
