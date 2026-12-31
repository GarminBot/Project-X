// Ein Konto ueber die offizielle Garmin-Anbindung: verbinden, den Verlauf
// holen, den Zugang am Leben halten, abmelden.
//
// Die Netzaufrufe stehen in lib/garmin.ts, der Empfang der Daten in
// lib/garminPush.ts, die Trainings auf der Uhr in lib/garminTraining.ts.
//
// ── WAS HIER NICHT PASSIERT ────────────────────────────────────────────────
// Kein Abruf von Aktivitaeten oder Schlaf. Garmin schickt sie, sobald die Uhr
// synchronisiert. Der regelmaessige Lauf (syncGarminOffiziell) macht nur, was
// ein Push nicht kann: das Token erneuern, die Freigaben nachsehen, den Verlauf
// weiter anfordern und liegengebliebene Pushes verarbeiten.

import { frischesToken } from "./anbieterZugang";
import {
  fordereVerlaufAn,
  GarminApiFehler,
  holeGarminNutzerId,
  holeGarminRechte,
  meldeNutzerAb,
  darfVerlauf,
  VERLAUF_ARTEN,
  type GarminTokenAntwort,
  type VerlaufArt,
} from "./garmin";
import { leereEingang } from "./garminEingang";
import { garminRechte, istOffiziell, type GarminRecht } from "./garminWeg";
import {
  einmalJeTag,
  getAthleteProfile,
  getConnection,
  getConnectionOhneToken,
  getGarminOffizielleNutzer,
  getPlannedWorkouts,
  leseAnbieterSperre,
  markConnectionSynced,
  merkeAnbieterSperre,
  merkeSyncSpur,
  setzeGarminMeta,
  setzeUhrFehlschlaegeZurueck,
  setzeUhrFelderZurueck,
  updateAthleteProfile,
  upsertConnection,
} from "./repo";
import { todayIsoZurich } from "./time";
import { encrypt } from "./vault";

const TAG_SEK = 86_400;

// ── DER VERLAUF ─────────────────────────────────────────────────────────────

/** Ein Auftrag umfasst nur einen begrenzten Zeitraum; 30 Tage passen immer hinein. */
const FENSTER_TAGE = 30;
/** 60 Tage: so weit vergleichen Ueberlastung und Trainingsbereitschaft zurueck. */
const FENSTER_ZAHL = 2;
/** So lange wird ein Auftrag wiederholt, den Garmin wegen Last ablehnt. */
const VERLAUF_GEDULD_MS = 3 * 24 * 60 * 60 * 1000;

export type VerlaufTeil = {
  /** offen: noch zu stellen. angefordert: Garmin schickt es. abgelehnt: kommt nicht. */
  stand: "offen" | "angefordert" | "abgelehnt";
  grund?: string;
};
export type GarminVerlauf = {
  /** Unix-Sekunden: bis hierhin reicht der Verlauf, danach kommen die Pushes. */
  bis: number;
  /** Schluessel "<art>:<fenster>", Fenster 1 sind die juengsten 30 Tage. */
  teile: Record<string, VerlaufTeil>;
};

/**
 * Alle Teile in der Reihenfolge, in der sie angefordert werden: zuerst die
 * juengsten 30 Tage, darin zuerst die Trainings. Aus dem gespeicherten Stand
 * laesst sie sich nicht ablesen — Postgres sortiert die Schluessel um.
 */
const TEILE: string[] = Array.from({ length: FENSTER_ZAHL }, (_, f) => VERLAUF_ARTEN.map((art) => `${art}:${f + 1}`)).flat();

export function neuerVerlauf(jetztMs = Date.now()): GarminVerlauf {
  return { bis: Math.floor(jetztMs / 1000), teile: Object.fromEntries(TEILE.map((k) => [k, { stand: "offen" as const }])) };
}

export function leseVerlauf(meta: unknown): GarminVerlauf | null {
  const v = (meta as { garminVerlauf?: GarminVerlauf } | null | undefined)?.garminVerlauf;
  return v && typeof v.bis === "number" && v.teile && typeof v.teile === "object" ? v : null;
}

/** Zeitfenster eines Teils in Unix-Sekunden, ohne Ueberlappung zum naechsten. */
export function verlaufFenster(bis: number, fenster: number): { von: number; bis: number } {
  return { von: bis - fenster * FENSTER_TAGE * TAG_SEK, bis: bis - (fenster - 1) * FENSTER_TAGE * TAG_SEK - (fenster > 1 ? 1 : 0) };
}

/**
 * Stellt offene Auftraege — so viele, wie Garmin annimmt.
 *
 * Eine Absage beendet nie das Verbinden: der Verlauf ist eine Zugabe, die neuen
 * Daten kommen auch ohne ihn. Was dauerhaft abgelehnt ist (keine Freigabe,
 * Zeitraum nicht erlaubt), wird vermerkt und nicht wiederholt. Bei Last oder
 * einem Ausfall bleibt der Teil offen, und der naechste Lauf macht weiter.
 */
export async function holeVerlaufWeiter(userId: string, token: string, opts: { bisMs?: number } = {}): Promise<GarminVerlauf | null> {
  const conn = await getConnectionOhneToken(userId, "garmin");
  if (!istOffiziell(conn)) return null;
  const verlauf = leseVerlauf(conn!.meta);
  if (!verlauf) return null;
  const rechte = garminRechte(conn);
  let geaendert = false;
  const setze = (k: string, t: VerlaufTeil) => {
    verlauf.teile[k] = t;
    geaendert = true;
  };

  for (const k of TEILE) {
    if (verlauf.teile[k]?.stand !== "offen") continue;
    if (opts.bisMs != null && Date.now() > opts.bisMs) break;
    const [art, nr] = k.split(":") as [VerlaufArt, string];
    // Ohne Freigabe gar nicht erst fragen — der Teil bleibt OFFEN: kommt sie
    // spaeter (vom Athleten oder von Garmin), holt der naechste Lauf ihn nach.
    if (rechte && !darfVerlauf(rechte, art)) continue;
    const f = verlaufFenster(verlauf.bis, Number(nr));
    try {
      await fordereVerlaufAn(token, art, f.von, f.bis);
      setze(k, { stand: "angefordert" });
    } catch (err) {
      const status = err instanceof GarminApiFehler ? err.status : 0;
      const text = err instanceof Error ? err.message.slice(0, 200) : String(err);
      // Diese Absagen aendert kein Wiederholen: 400/404 Zeitraum oder Dienst
      // nicht erlaubt, 401/403 der Verlauf ist fuer unseren Zugang
      // nicht freigeschaltet, 412 Freigabe fehlt. Schaltet
      // der Athlet die Freigabe spaeter ein, oeffnet oeffneVerlaufNeu die
      // Teile wieder.
      if ([400, 401, 403, 404, 412].includes(status)) {
        setze(k, { stand: "abgelehnt", grund: text });
        continue;
      }
      // 429, 5xx, Zeitueberschreitung: aufhoeren und spaeter weitermachen.
      if (Date.now() - verlauf.bis * 1000 > VERLAUF_GEDULD_MS) setze(k, { stand: "abgelehnt", grund: text });
      else console.warn(`Garmin-Verlauf ${k} fuer ${userId} vertagt: ${text}`);
      break;
    }
  }
  if (geaendert) {
    await setzeGarminMeta(userId, { garminVerlauf: verlauf });
    const abgelehnt = Object.entries(verlauf.teile).filter(([, t]) => t.stand === "abgelehnt");
    if (abgelehnt.length > 0) {
      console.warn(`Garmin-Verlauf fuer ${userId}: abgelehnt ${abgelehnt.map(([k, t]) => `${k} (${t.grund ?? "ohne Grund"})`).join(", ")}`);
    }
  }
  return verlauf;
}

/**
 * Neue Freigaben uebernehmen — aus der taeglichen Nachfrage oder aus Garmins
 * Meldung. Was der Athlet NEU eingeschaltet hat, dessen abgelehnte
 * Verlauf-Teile werden wieder geoeffnet: abgelehnt waren sie nur, weil die
 * Freigabe fehlte.
 */
export async function setzeGarminRechte(userId: string, rechte: GarminRecht[]): Promise<void> {
  const conn = await getConnectionOhneToken(userId, "garmin");
  if (!conn || !istOffiziell(conn)) return;
  const vorher = garminRechte(conn);
  const werte: Record<string, unknown> = { garminRechte: rechte };
  const verlauf = leseVerlauf(conn.meta);
  if (verlauf && vorher) {
    let offen = false;
    // Ueber alle Teile, nicht nur die gespeicherten: wer frueher verbunden hat,
    // kennt Arten nicht, die seither dazukamen.
    for (const k of TEILE) {
      const art = k.split(":")[0] as VerlaufArt;
      if (verlauf.teile[k]?.stand !== "angefordert" && darfVerlauf(rechte, art) && !darfVerlauf(vorher, art)) {
        verlauf.teile[k] = { stand: "offen" };
        offen = true;
      }
    }
    if (offen) werte.garminVerlauf = verlauf;
  }
  await setzeGarminMeta(userId, werte);
  // Trainings auf die Uhr sind jetzt erlaubt: was daran gescheitert ist,
  // bekommt neue Versuche, statt nach fuenf Absagen liegenzubleiben.
  if (vorher && !vorher.includes("WORKOUT_IMPORT") && rechte.includes("WORKOUT_IMPORT")) await setzeUhrFehlschlaegeZurueck(userId);
}

// ── VERBINDEN ───────────────────────────────────────────────────────────────

/** Hoechstens so lange wird beim Wechsel die alte Uhr geraeumt. */
const ALTE_UHR_FRIST_MS = 20_000;

/**
 * Beim Wechsel auf ein anderes Garmin-Konto: unsere Trainings dort abraeumen,
 * solange der Zugang noch gilt.
 *
 * Danach legt der naechste Lauf dieselben Trainings neu an. Ohne das Raeumen
 * stuende jede Einheit der Woche doppelt auf der Uhr. Gibt zurueck, wie viele
 * Eintraege stehenblieben: die muss der Athlet von Hand loeschen, und das
 * erfaehrt er. Bei einer Zeile aus der Zeit des Passwort-Logins sind das alle
 * kommenden: in jenes Konto kommen wir nicht mehr.
 */
async function raeumeAlteUhr(userId: string): Promise<number> {
  let reste = 0;
  try {
    const heute = todayIsoZurich();
    const zeilen = (await getPlannedWorkouts(userId)).filter((z) => (z.garminWorkoutId || z.garminScheduleId) && z.date >= heute);
    if (zeilen.length > 0) {
      const { removeStaleWatchEntries } = await import("./garminWorkouts");
      await removeStaleWatchEntries(userId, zeilen, { bisMs: Date.now() + ALTE_UHR_FRIST_MS });
    }
    const offen = (await getAthleteProfile(userId)).watchOrphans;
    reste = Array.isArray(offen) ? offen.length : 0;
  } catch (err) {
    console.warn(`Garmin-Wechsel: Uhr des bisherigen Kontos fuer ${userId} nicht geraeumt:`, err);
  }
  // Wie beim Trennen: die Kennungen des bisherigen Kontos sind danach wertlos.
  await updateAthleteProfile(userId, { watchOrphans: null });
  await setzeUhrFelderZurueck(userId);
  return reste;
}

export type VerbindErgebnis = {
  /** Trainings aus der bisherigen Verbindung, die wir nicht von der Uhr nehmen konnten. */
  uhrReste: number;
  /** Was der Athlet NICHT freigegeben hat; null = Garmin sagte es nicht. */
  fehlendeRechte: GarminRecht[] | null;
};

const GEBRAUCHT: GarminRecht[] = ["ACTIVITY_EXPORT", "HEALTH_EXPORT", "WORKOUT_IMPORT"];

/** Speichert eine frisch erteilte Freigabe. Wirft, wenn Garmin die Nutzer-ID nicht nennt. */
export async function verbindeOffiziell(userId: string, token: GarminTokenAntwort): Promise<VerbindErgebnis> {
  // Ohne die Nutzer-ID liesse sich kein einziger Push zuordnen — dann lieber
  // gar nicht verbinden und es sagen.
  const nutzerId = await holeGarminNutzerId(token.access_token);
  let rechte: GarminRecht[] | null = null;
  try {
    rechte = await holeGarminRechte(token.access_token);
  } catch (err) {
    console.warn(`Garmin-Freigaben fuer ${userId} beim Verbinden nicht gelesen:`, err instanceof Error ? err.message : err);
  }

  const alt = await getConnection(userId, "garmin");
  const wechsel = Boolean(alt) && !istOffiziell(alt);
  // Offiziell verbunden, aber mit einem ANDEREN Garmin-Konto: dort liegen noch
  // unsere Trainings, Garmin schickte weiter Daten eines fremden Kontos, und
  // was im Eingang wartet, gehoert nicht zu dem neuen.
  const anderesKonto = Boolean(alt?.externalId) && istOffiziell(alt) && alt!.externalId !== nutzerId;
  const uhrReste = wechsel || anderesKonto ? await raeumeAlteUhr(userId) : 0;
  if (anderesKonto) {
    await meldeOffiziellAb(userId);
    await leereEingang(userId);
  }

  // Vom alten Stand bleibt nur, was der Athlet eingestellt hat, und wann
  // zuletzt etwas kam. Sperren und Fehlermeldungen gehoeren zum alten Zugang.
  const altMeta = (alt?.meta as Record<string, unknown> | null) ?? {};
  const meta: Record<string, unknown> = { weg: "offiziell" };
  for (const k of ["autoPushWorkouts", "letzteLieferung"]) if (altMeta[k] !== undefined) meta[k] = altMeta[k];
  if (rechte) meta.garminRechte = rechte;
  // Derselbe Garmin-Nutzer hat neu verbunden: der Verlauf ist schon
  // angefordert, ein zweites Mal lehnt Garmin ab.
  const verlaufAlt = !wechsel && alt?.externalId === nutzerId ? leseVerlauf(altMeta) : null;
  meta.garminVerlauf = verlaufAlt ?? neuerVerlauf();

  // Token, Nutzer-ID und Marke in EINER Anweisung: stuende das Token auch nur
  // kurz ohne Marke da, gaelte die Zeile als alte, und der Aufraeumlauf
  // (app/api/cron/watchdog) naehme ihr das frische Token wieder weg.
  await upsertConnection(userId, "garmin", {
    accessTokenEnc: encrypt(token.access_token),
    refreshTokenEnc: encrypt(token.refresh_token),
    expiresAt: new Date(Date.now() + token.expires_in * 1000),
    externalId: nutzerId,
    meta,
  });
  return { uhrReste, fehlendeRechte: rechte ? GEBRAUCHT.filter((r) => !rechte!.includes(r)) : null };
}

/** Der erste Schub Verlauf gleich nach dem Verbinden. Wirft nie. */
export async function starteVerlauf(userId: string): Promise<void> {
  try {
    await holeVerlaufWeiter(userId, await frischesToken(userId, "garmin"), { bisMs: Date.now() + 40_000 });
  } catch (err) {
    console.warn(`Garmin-Verlauf fuer ${userId} nicht gestartet:`, err instanceof Error ? err.message : err);
  }
}

// ── DER REGELMAESSIGE LAUF ──────────────────────────────────────────────────

const RECHT_NAME: Partial<Record<GarminRecht, string>> = {
  ACTIVITY_EXPORT: "Aktivitäten",
  HEALTH_EXPORT: "Gesundheitsdaten",
  WORKOUT_IMPORT: "Trainings auf die Uhr",
};

/** "Aktivitäten und Trainings auf die Uhr" — fuer Meldungen an den Athleten. */
export function rechteText(rechte: GarminRecht[]): string {
  const n = rechte.map((r) => RECHT_NAME[r] ?? r);
  return n.length <= 1 ? (n[0] ?? "") : `${n.slice(0, -1).join(", ")} und ${n[n.length - 1]}`;
}

/** Freigaben, die der Athlet bei Garmin ausgeschaltet hat und die wir brauchen. */
export function fehlendeRechte(conn: { meta?: unknown } | null | undefined): GarminRecht[] {
  const r = garminRechte(conn);
  return r ? GEBRAUCHT.filter((x) => !r.includes(x)) : [];
}

export async function syncGarminOffiziell(userId: string): Promise<number> {
  const gesperrtBis = await leseAnbieterSperre(userId, "garmin");
  const { verarbeiteEingang } = await import("./garminPush");
  // Was schon bei uns liegt, braucht Garmin nicht — auch waehrend einer Pause.
  const { gespeichert } = await verarbeiteEingang({ userId });
  const teile: { name: string; ergebnis: string; fehler?: boolean }[] = [
    { name: "Empfang", ergebnis: gespeichert > 0 ? `${gespeichert} Datensätze` : "Garmin schickt neue Daten von selbst" },
  ];

  try {
    if (!gesperrtBis) {
      // Haelt den Zugang am Leben: das Erneuerungs-Token laeuft ab, und
      // wer nie ein Training auf die Uhr schickt, loeste sonst nie eine
      // Erneuerung aus. Wirft im Klartext, wenn Garmin den Zugang beendet hat.
      const token = await frischesToken(userId, "garmin");
      if (await einmalJeTag(userId, "garmin", "garminRechteAm", todayIsoZurich())) {
        await setzeGarminRechte(userId, await holeGarminRechte(token));
      }
      await holeVerlaufWeiter(userId, token, { bisMs: Date.now() + 15_000 });
    }
    const fehlt = fehlendeRechte(await getConnectionOhneToken(userId, "garmin"));
    if (fehlt.length > 0) {
      // Kein Fehler: das hat der Athlet selbst so eingestellt. Sagen muss man
      // es trotzdem, sonst sucht er den Grund bei uns.
      teile.push({ name: "Freigaben", ergebnis: `Bei Garmin ausgeschaltet: ${rechteText(fehlt)}` });
    }
  } catch (err) {
    if (err instanceof GarminApiFehler && err.status === 429) {
      await merkeAnbieterSperre(userId, "garmin", err.pauseMs);
      teile.push({ name: "Zugang", ergebnis: "Garmin bittet um eine Pause — ich mache später weiter." });
    } else if (err instanceof GarminApiFehler && err.status !== 401 && err.status !== 403) {
      // Ein Ausfall bei Garmin beendet nichts: die Pushes kommen trotzdem, und
      // der naechste Lauf fragt wieder.
      console.warn(`syncGarminOffiziell(${userId}): ${err.message}`);
    } else if (err instanceof GarminApiFehler) {
      console.warn(`syncGarminOffiziell(${userId}): ${err.message}`);
      throw new Error("Garmin lehnt den Zugang ab — bitte unter Verbindungen neu mit Garmin verbinden.");
    } else {
      throw err;
    }
  }
  await markConnectionSynced(userId, "garmin");
  await merkeSyncSpur(userId, "garmin", teile, gespeichert);
  return gespeichert;
}

// ── ABMELDEN ────────────────────────────────────────────────────────────────

/**
 * Bei Garmin abmelden — VOR dem Loeschen der Verbindung, danach ist das Token
 * weg. Wirft nie: der Athlet hat "Trennen" gedrueckt, und das wirkt in jedem
 * Fall.
 *
 * Haengt derselbe Garmin-Nutzer noch an einem zweiten sniixx-Konto, bleibt die
 * Anmeldung bestehen: Garmin kennt nur den Nutzer, nicht unsere Konten, und
 * das andere Konto bekaeme sonst keine Daten mehr.
 */
export async function meldeOffiziellAb(userId: string): Promise<void> {
  try {
    const conn = await getConnectionOhneToken(userId, "garmin");
    if (!conn || !istOffiziell(conn)) return;
    if (conn.externalId) {
      const andere = (await getGarminOffizielleNutzer(conn.externalId)).filter((u) => u !== userId);
      if (andere.length > 0) return;
    }
    const token = await frischesToken(userId, "garmin");
    try {
      await meldeNutzerAb(token);
    } catch {
      await new Promise((r) => setTimeout(r, 1_500));
      await meldeNutzerAb(token);
    }
  } catch (err) {
    console.warn(`Garmin-Abmeldung fuer ${userId} fehlgeschlagen:`, err instanceof Error ? err.message : err);
  }
}
