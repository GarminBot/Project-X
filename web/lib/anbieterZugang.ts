// Ein gueltiges Zugriffs-Token — die EINZIGE Stelle, an der das passiert.
//
// Genutzt vom Sync (lib/sync.ts) UND von den Live-Werkzeugen (lib/live/).
// Deshalb liegt die Datei hier und nicht unter lib/live/: sie gehoert
// keinem der beiden allein.
//
// ── WAS HIER ZUSAMMENGELEGT WURDE ──────────────────────────────────────────
//
// Der Tanz "Token entschluesseln, Ablauf pruefen, notfalls erneuern, dabei
// nicht mit einem zweiten Lauf kollidieren" stand fuenfmal fast wortgleich in
// lib/sync.ts, einmal je Anbieter, und ein sechstes Mal hier fuer die
// Live-Werkzeuge. Sechs Kopien heisst: ein Fehler wird fuenfmal nicht
// mitkorrigiert.
//
// Genau das war schon passiert. Diese Datei wartete 15 Sekunden im
// 500-ms-Takt auf einen fremden Refresh; sync.ts wartet 30 Sekunden im
// 250-ms-Takt — und der Kommentar dort erklaert, warum: mit einer zu kurzen
// Frist erschien auf /verbindungen ein roter Eintrag, obwohl nichts kaputt
// war und der andere Lauf gerade das Token beschaffte, das gebraucht wurde.
// Die gemeinsame Fassung uebernimmt die belegte Variante.
//
// ── WARUM ES UEBERHAUPT EINE SPERRE BRAUCHT ────────────────────────────────
//
// WHOOPs Refresh-Token ist einweg. Erneuern zwei Laeufe gleichzeitig, gewinnt
// einer und der andere haelt danach ein ungueltiges — der Athlet muesste neu
// verbinden. Die Sperre liegt in der DATENBANK, nicht im Arbeitsspeicher: auf
// Vercel hat jede Invocation ihren eigenen.

import { TOKEN_FRIST_MS } from "./anbieterFetch";
import { GARMIN_NEU_VERBINDEN, istOffiziell } from "./garminWeg";
import {
  beanspruecheTokenRefresh,
  getConnection,
  gibTokenRefreshFrei,
  ersetzeToken,
} from "./repo";

/** Anbieter mit OAuth-Token. Kalender und Messenger laufen anders. */
export type ZugangProvider = "strava" | "whoop" | "oura" | "polar" | "suunto" | "wahoo" | "zwift" | "coros" | "google_health" | "garmin";

/** Der Athlet hat den Anbieter nicht (mehr) verbunden. */
export class NichtVerbundenError extends Error {}

/** Der Anbieter hat den Zugang beendet — nur neu verbinden hilft. */
export class ZugangBeendetError extends Error {}
const GARMIN_BEENDET = "Garmin hat den Zugang beendet — bitte unter Verbindungen neu mit Garmin verbinden.";

/**
 * Wie der Anbieter im Klartext heisst.
 *
 * Diese Meldungen landen in der Sync-Spur auf /verbindungen, also vor den
 * Augen des Athleten. "whoop ist nicht verbunden" liest sich wie ein
 * Programmierfehler, "WHOOP ist nicht verbunden" wie eine Auskunft.
 */
const NAME: Record<ZugangProvider, string> = {
  strava: "Strava",
  whoop: "WHOOP",
  oura: "Oura",
  polar: "Polar",
  suunto: "Suunto",
  wahoo: "Wahoo",
  zwift: "Zwift",
  coros: "COROS",
  google_health: "Google Health",
  garmin: "Garmin",
};

/** Zwischen zwei Pruefungen, waehrend ein anderer Lauf erneuert. */
const REFRESH_POLL_MS = 250;

/**
 * Wie lange VOR dem Ablauf erneuert wird. Vorgabe eine Minute — genug fuer
 * Tokens, die Stunden leben. COROS-Tokens leben 30 Tage und werden durch die
 * Erneuerung nur VERLAENGERT: wer erst in der letzten Minute erneuert, hat
 * nach einem einzigen verpassten Sync-Tag ein abgelaufenes Token, und ob COROS
 * ein bereits abgelaufenes noch verlaengert, ist nicht belegt. Zwei Tage
 * Vorlauf heisst: irgendein Lauf in den letzten 48 Stunden reicht.
 */
const VORLAUF_MS: Partial<Record<ZugangProvider, number>> = {
  coros: 2 * 24 * 60 * 60 * 1000,
  // Garmin will vor dem Ablauf erneuert werden, mit Abstand. Eine
  // Viertelstunde, weil ein Uhr-Push mehrere Aufrufe hintereinander macht und
  // das Token bis zum letzten gelten soll.
  garmin: 15 * 60 * 1000,
};

/**
 * `access` ist OPTIONAL: COROS gibt bei der Erneuerung KEIN neues Token aus,
 * sondern verlaengert das bestehende um 30 Tage (Kopf von lib/coros.ts). Fehlt
 * `access`, bleibt das alte Token gueltig und nur der Ablauf wird neu gesetzt.
 */
type Erneuerung = { access?: string; refresh?: string; gueltigBis: Date };

/**
 * Anbieter-spezifische Erneuerung.
 *
 * Als Tabelle und nicht als switch: wer einen Anbieter ergaenzt, traegt hier
 * eine Zeile ein — und sieht dabei sofort, dass Polar fehlt und warum.
 */
const ERNEUERN: Partial<Record<ZugangProvider, (refreshToken: string, aktuellesToken: string) => Promise<Erneuerung>>> = {
  strava: async (rt) => {
    const { refreshStravaToken } = await import("./strava");
    const r = await refreshStravaToken(rt);
    // Strava nennt einen absoluten Unix-Zeitpunkt, keine Restlaufzeit.
    return { access: r.access_token, refresh: r.refresh_token, gueltigBis: new Date(r.expires_at * 1000) };
  },
  whoop: async (rt) => {
    const { refreshWhoopToken } = await import("./whoop");
    const r = await refreshWhoopToken(rt);
    return { access: r.access_token, refresh: r.refresh_token, gueltigBis: new Date(Date.now() + r.expires_in * 1000) };
  },
  oura: async (rt) => {
    const { refreshOuraToken } = await import("./oura");
    const r = await refreshOuraToken(rt);
    return { access: r.access_token, refresh: r.refresh_token, gueltigBis: new Date(Date.now() + r.expires_in * 1000) };
  },
  suunto: async (rt) => {
    const { refreshSuuntoToken } = await import("./suunto");
    const r = await refreshSuuntoToken(rt);
    return {
      access: r.access_token,
      // Nur uebernehmen, wenn Suunto eines mitschickt — sonst bleibt das alte
      // gueltig. Bei Einweg-Tokens (wie bei WHOOP) waere die Verbindung sonst
      // beim uebernaechsten Ablauf tot.
      refresh: r.refresh_token,
      gueltigBis: new Date(Date.now() + (r.expires_in ?? 86_400) * 1000),
    };
  },
  wahoo: async (rt) => {
    const { refreshWahooToken, wahooGueltigBis } = await import("./wahoo");
    const r = await refreshWahooToken(rt);
    // ZWEI STUNDEN Lebensdauer — bei dieser Kuerze ist die Erneuerung Pflicht,
    // nicht Kuer: ohne sie waere die Verbindung zwoelfmal am Tag tot. Das
    // mitgelieferte Erneuerungs-Token wird immer uebernommen; ob Wahoos
    // Doorkeeper es rotiert, ist nicht dokumentiert, und ein rotiertes,
    // nicht gespeichertes Token hiesse: beim uebernaechsten Ablauf ist Schluss.
    return { access: r.access_token, refresh: r.refresh_token, gueltigBis: wahooGueltigBis(r) };
  },
  zwift: async (rt) => {
    const { refreshZwiftToken } = await import("./zwift");
    const r = await refreshZwiftToken(rt);
    // Ob Zwifts Keycloak-Realm Refresh-Tokens rotiert, ist UNBELEGT. Deshalb
    // wird das mitgelieferte immer uebernommen — dieselbe Vorsicht wie bei
    // WHOOP, wo es nachweislich einweg ist. Ein rotiertes und nicht
    // gespeichertes Token hiesse: die Verbindung ist beim uebernaechsten
    // Ablauf tot, und der Athlet muesste neu verbinden, ohne zu wissen warum.
    return { access: r.access_token, refresh: r.refresh_token, gueltigBis: new Date(Date.now() + r.expires_in * 1000) };
  },
  coros: async (rt) => {
    const { refreshCorosToken, COROS_TOKEN_LEBENSDAUER_SEK } = await import("./coros");
    // Verlaengert das BESTEHENDE Token — die Antwort ist nur {result:"0000"},
    // deshalb kein `access` hier. Das Refresh-Token laeuft laut Referenz nie
    // ab und wird nicht rotiert.
    await refreshCorosToken(rt);
    return { gueltigBis: new Date(Date.now() + COROS_TOKEN_LEBENSDAUER_SEK * 1000) };
  },
  google_health: async (rt) => {
    const { refreshGoogleHealthToken } = await import("./googleHealth");
    const r = await refreshGoogleHealthToken(rt);
    // Google rotiert das Refresh-Token NICHT — die Antwort traegt keines, das
    // alte bleibt gueltig. Kaeme wider Erwarten eines mit, wird es genommen.
    return { access: r.access_token, refresh: r.refresh_token, gueltigBis: new Date(Date.now() + r.expires_in * 1000) };
  },
  garmin: async (rt) => {
    const { GarminZugangBeendet, refreshGarminToken } = await import("./garmin");
    try {
      const r = await refreshGarminToken(rt);
      // Das Erneuerungs-Token wechselt bei JEDER Erneuerung (lib/garmin.ts).
      return { access: r.access_token, refresh: r.refresh_token, gueltigBis: new Date(Date.now() + r.expires_in * 1000) };
    } catch (err) {
      if (err instanceof GarminZugangBeendet) {
        console.warn(`Garmin-Zugang beendet: ${err.message}`);
        throw new ZugangBeendetError(GARMIN_BEENDET);
      }
      throw err;
    }
  },
  // POLAR HAT KEINE ERNEUERUNG. Die AccessLink-Tokens laufen laut
  // Spezifikation nicht ab, und ein refresh_token gibt es gar nicht. Ein
  // Eintrag hier waere eine Erfindung.
  //
  // MYWHOOSH EBENSO WENIG, aber aus einem anderen Grund: der Login GIBT ein
  // RefreshToken zurueck, nur ist nirgends ein Endpunkt dokumentiert oder
  // implementiert, um es einzuloesen (zwei unabhaengige Implementierungen
  // melden sich statt dessen mit Passwort neu an — was wir nicht tun, weil das
  // ein dauerhaft gespeichertes Passwort hiesse). Deshalb steht MyWhoosh gar
  // nicht erst in ZugangProvider; siehe lib/mywhoosh.ts.
};

/**
 * Gueltiges Zugriffs-Token fuer einen Anbieter.
 *
 * VERBUNDEN heisst: es liegt ein Zugriffs-Token vor. Ob es erneuert werden
 * kann, ist erst dann eine Frage, wenn es abgelaufen IST — vorher ist ein
 * fehlendes Erneuerungs-Token folgenlos. (Bis hierhin verlangten Strava,
 * WHOOP und Oura es schon beim Einstieg und meldeten sonst "nicht verbunden",
 * obwohl das Token noch tagelang gueltig war. Suunto machte es bereits so.)
 *
 * Wirft `NichtVerbundenError`, wenn gar nichts hinterlegt ist — das ist keine
 * Stoerung, sondern eine Auskunft, und der Aufrufer soll sie so weitergeben.
 */
export async function frischesToken(userId: string, provider: ZugangProvider): Promise<string> {
  const { decrypt, encrypt } = await import("./vault");
  const conn = await getConnection(userId, provider);
  // Eine Garmin-Zeile aus der Zeit des Passwort-Logins (lib/garminWeg.ts): ihr
  // Zugang ist kein OAuth-Token, ein Aufruf damit waere einer mit fremden
  // Zugangsdaten. Zuerst geprueft, weil er dort auch schon geloescht sein kann.
  // Ohne Kennung war Garmin nie verbunden: frueher legte auch der Schalter fuer die Uhr eine Zeile an.
  if (provider === "garmin" && conn && !istOffiziell(conn)) {
    throw new NichtVerbundenError(conn.externalId ? GARMIN_NEU_VERBINDEN : `${NAME[provider]} ist nicht verbunden.`);
  }
  if (!conn?.accessTokenEnc) throw new NichtVerbundenError(`${NAME[provider]} ist nicht verbunden.`);
  // Garmin hat gemeldet, dass der Athlet uns dort getrennt hat, und es stimmte
  // (lib/garminPush.ts). Ein neues Verbinden loescht die Marke.
  if (provider === "garmin" && (conn.meta as { garminBeendetAm?: unknown } | null)?.garminBeendetAm) {
    throw new ZugangBeendetError(GARMIN_BEENDET);
  }

  /** Gilt dieses Token noch lange genug? Kein Ablauf hinterlegt (Polar) heisst ja. */
  const nochGut = (bis: Date | string | null | undefined): boolean => {
    const ms = bis ? new Date(bis).getTime() : 0;
    return ms === 0 || ms > Date.now() + (VORLAUF_MS[provider] ?? 60_000);
  };
  if (nochGut(conn.expiresAt)) return decrypt(conn.accessTokenEnc);

  const erneuern = ERNEUERN[provider];
  // Abgelaufen, aber der Anbieter kennt keine Erneuerung: mehr als das alte
  // Token gibt es nicht. Der Abruf laeuft dann in einen 401 mit der
  // anbietereigenen Meldung — ehrlicher als ein erfundener Fehler hier.
  if (!erneuern) return decrypt(conn.accessTokenEnc);

  if (!conn.refreshTokenEnc) {
    throw new Error(
      `${NAME[provider]}-Zugriff ist abgelaufen und es liegt kein Erneuerungs-Token vor — bitte unter Verbindungen neu verbinden.`,
    );
  }

  if (!(await beanspruecheTokenRefresh(userId, provider))) {
    // Ein anderer Lauf ist dran. Warten statt selbst erneuern — sonst
    // entwertet der zweite Refresh den ersten. Gedeckelt auf dieselbe Frist,
    // die der Gewinner fuer seinen Token-Aufruf hat.
    const bis = Date.now() + TOKEN_FRIST_MS;
    while (Date.now() < bis) {
      await new Promise((r) => setTimeout(r, REFRESH_POLL_MS));
      const frisch = await getConnection(userId, provider);
      const neuBis = frisch?.expiresAt ? new Date(frisch.expiresAt).getTime() : 0;
      if (frisch?.accessTokenEnc && neuBis >= Date.now()) return decrypt(frisch.accessTokenEnc);
    }
    throw new Error(
      `${NAME[provider]}: ein anderer Lauf erneuert gerade den Zugang — beim naechsten Durchgang klappt es wieder.`,
    );
  }

  try {
    // ── NOCHMAL LESEN, JETZT WO WIR DRIN SIND (22.12.2026) ─────────────────
    //
    // `conn` stammt von VOR der Sperre. Wurde ein anderer Lauf genau dazwischen
    // fertig, war die Sperre frei, und wir haetten mit einem Token erneuert,
    // das er gerade verbraucht hat. Bei einem Einweg-Token (WHOOP, Garmin)
    // waere die Verbindung danach tot.
    const jetzt = await getConnection(userId, provider);
    if (!jetzt?.accessTokenEnc) throw new NichtVerbundenError(`${NAME[provider]} ist nicht verbunden.`);
    const aktuell = decrypt(jetzt.accessTokenEnc);
    if (jetzt.accessTokenEnc !== conn.accessTokenEnc && nochGut(jetzt.expiresAt)) return aktuell;

    const r = await erneuern(decrypt(jetzt.refreshTokenEnc ?? conn.refreshTokenEnc), aktuell);
    // Kein neues Token (COROS): das alte bleibt, nur der Ablauf wandert.
    const access = r.access ?? aktuell;
    const neu = {
      accessTokenEnc: encrypt(access),
      ...(r.refresh ? { refreshTokenEnc: encrypt(r.refresh) } : {}),
      expiresAt: r.gueltigBis,
    };
    let gespeichert: boolean;
    try {
      gespeichert = await ersetzeToken(userId, provider, jetzt.accessTokenEnc, neu);
    } catch (err) {
      // Das alte Erneuerungs-Token ist beim Anbieter bereits verbraucht. Geht
      // das Speichern an einem kurzen Datenbankfehler verloren, muss der
      // Athlet neu verbinden. Deshalb ein zweiter Versuch, dann erst werfen.
      console.warn(`frischesToken(${provider}): Speichern fehlgeschlagen, zweiter Versuch:`, err instanceof Error ? err.message : err);
      await new Promise((ok) => setTimeout(ok, 1_000));
      gespeichert = await ersetzeToken(userId, provider, jetzt.accessTokenEnc, neu);
    }
    if (gespeichert) return access;
    // Waehrend der Erneuerung hat sich die Verbindung geaendert. Entweder ist
    // unser erster Versuch doch angekommen, oder der Athlet hat neu verbunden:
    // beides steht jetzt in der Zeile. Oder er hat getrennt.
    const nachher = await getConnection(userId, provider);
    if (!nachher?.accessTokenEnc) throw new NichtVerbundenError(`${NAME[provider]} ist nicht verbunden.`);
    return decrypt(nachher.accessTokenEnc);
  } finally {
    await gibTokenRefreshFrei(userId, provider);
  }
}
