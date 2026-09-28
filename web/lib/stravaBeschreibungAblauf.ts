// Die Strava-Beschreibung nach dem Training — der Ablauf mit Datenbank und
// Strava. Was im Block steht und wie er in die Beschreibung kommt, regelt
// lib/stravaBeschreibung.ts (rein, ohne Netz).
//
// ── DREI WEGE HINEIN ─────────────────────────────────────────────────────────
//
//   automatisch   nach jedem Sync (Strava-Webhook und syncAllProviders):
//                 schreibeStravaBeschreibungen — nur neue Einheiten, nur mit
//                 Schalter an und erteiltem Schreibrecht
//   Aktivitaet    die Karte auf dem Dashboard (app/api/activities/[id]/strava)
//   Chat          das Werkzeug edit_strava_description (lib/stravaTextTool.ts)
//
// Alle drei gehen durch fuehreAus: reservieren, frisch lesen, nur unseren
// Block tauschen, vermerken. Zwei Laeufe fuer dieselbe Einheit (Webhook und
// Cron werden von derselben neuen Aktivitaet ausgeloest) schreiben dadurch nie
// zwei Bloecke.
//
// ── WAS DAS KONTINGENT KOSTET ────────────────────────────────────────────────
//
// Je Einheit ein Lesen und ein Schreiben. Stravas Kontingent gilt fuer die
// ganze Anwendung (StravaLimitError in lib/strava.ts); ein 429 bricht deshalb
// den ganzen Lauf ab und gibt die Reservierung zurueck — der naechste Takt
// holt es nach.

import type { StravaBeschreibungStand } from "@/db/schema";
import { groupLikelyDuplicateActivities } from "./analyticsShaping";
import { frischesToken } from "./anbieterZugang";
import { erfuellteEinheit } from "./plan";
import {
  getConnectionOhneToken,
  getStravaBeschreibungLage,
  getStravaOhneBeschreibung,
  getStravaZeile,
  getStravaZeilenAmTag,
  merkeStravaSchreibrechtFehlt,
  tauscheStravaBeschreibung,
  type StravaZeile,
} from "./repo";
import { holeStravaBeschreibung, schreibeStravaBeschreibungRoh, StravaLimitError, StravaSchreibrechtError } from "./strava";
import { baueBlock, hatSchreibrecht, oeffentlicherPlanTitel, pruefeZusatz, setzeBlock } from "./stravaBeschreibung";
import { stravaAktivitaetUrl } from "./stravaMarke";
import { shiftIsoDate, todayIsoIn } from "./time";

/** Heute und gestern (Ortszeit). Eine Einheit von vorgestern ist kein "nach dem Training" mehr. */
export const RUECKBLICK_TAGE = 2;
/** Hoechstens so viele Einheiten je Lauf — zwei Strava-Aufrufe je Einheit, gegen ein Kontingent, das allen gehoert. */
export const MAX_JE_LAUF = 3;
/** Nach so vielen Fehlschlaegen gibt der automatische Lauf eine Einheit auf. */
export const MAX_VERSUCHE = 3;
/** Eine Reservierung, die so alt ist, gilt als liegengeblieben (abgebrochene Function). */
export const RESERVIERUNG_FRIST_MS = 10 * 60 * 1000;

export type Auftrag =
  | { art: "automatisch" }
  /** Zusatz des Athleten setzen; null = nur die Signatur. */
  | { art: "setzen"; zusatz: string | null }
  | { art: "entfernen" };

export type Ergebnis =
  | { status: "geschrieben"; text: string }
  | { status: "entfernt" }
  /** "entfernen", aber unser Block stand nicht mehr da — der Athlet hat ihn auf Strava geaendert. */
  | { status: "nicht-gefunden" }
  | { status: "belegt" }
  | { status: "weg" }
  | { status: "limit" }
  | { status: "ohne-recht" }
  | { status: "fehler"; fehler: string };

/**
 * Darf dieser Stand jetzt reserviert werden?
 *
 * Automatisch: nur was nie bearbeitet wurde, eine liegengebliebene
 * Reservierung, oder ein Fehler mit weniger als MAX_VERSUCHE Versuchen (und
 * auch der erst nach der Frist, sonst haemmerte jeder Takt dagegen). NIE, was
 * geschrieben, entfernt oder bei Strava weg ist — "entfernt" ist eine
 * Entscheidung des Athleten, die der naechste Sync nicht umstossen darf.
 *
 * Von Hand (Karte, Chat): alles ausser einer frischen Reservierung.
 */
export function darfReservieren(
  vorher: StravaBeschreibungStand | null,
  jetztMs: number,
  art: "automatisch" | "hand",
): boolean {
  if (vorher == null) return true;
  const alt = jetztMs - new Date(vorher.am).getTime() > RESERVIERUNG_FRIST_MS || Number.isNaN(new Date(vorher.am).getTime());
  // Eine liegengebliebene Reservierung MIT Text stammt von einem Eingriff von
  // Hand an einem schon geschriebenen Block — womoeglich von einem "entfernen",
  // das nach dem Schreiben bei Strava abbrach. Die nimmt der automatische Lauf
  // nicht auf: er wuerde den Block sonst wieder hinschreiben. Wiederholen kann
  // es der Athlet selbst.
  if (vorher.stand === "laeuft") return alt && (art === "hand" || !vorher.text);
  if (art === "hand") return true;
  if (vorher.stand === "fehler") return alt && (vorher.versuche ?? 0) < MAX_VERSUCHE;
  return false;
}

/**
 * Der Block, der auf Strava stehen soll — oder null zum Entfernen.
 *
 * Der Titel kommt aus derselben Zuordnung wie der Soll-Ist-Abgleich
 * (erfuellteEinheit in lib/plan.ts), und nur, wenn er nichts Privates
 * verraet (oeffentlicherPlanTitel).
 */
async function blockFuer(userId: string, zeile: StravaZeile, zusatz: string | null): Promise<string> {
  const einheit = await erfuellteEinheit(userId, zeile);
  return baueBlock(oeffentlicherPlanTitel(einheit?.title), zusatz);
}

/**
 * EIN Schreibvorgang an EINER Strava-Aktivitaet — fuer alle drei Wege.
 *
 * Reihenfolge: reservieren (atomar), bei Strava FRISCH lesen, unseren Block
 * tauschen, nur bei einer echten Aenderung schreiben, vermerken. Das Lesen
 * direkt davor ist Absicht: andere Apps schreiben in denselben Minuten dazu.
 */
export async function fuehreAus(userId: string, zeile: StravaZeile, token: string, auftrag: Auftrag): Promise<Ergebnis> {
  if (!zeile.externalId) return { status: "weg" };
  const vorher = zeile.stravaBeschreibung ?? null;
  if (!darfReservieren(vorher, Date.now(), auftrag.art === "automatisch" ? "automatisch" : "hand")) return { status: "belegt" };
  const reserviert: StravaBeschreibungStand = { ...(vorher ?? {}), stand: "laeuft", am: new Date().toISOString() };
  if (!(await tauscheStravaBeschreibung(userId, zeile.id, vorher, reserviert))) return { status: "belegt" };

  // Was von uns WIRKLICH auf Strava steht. Nach "entfernt" oder "weg" nichts;
  // nach einem abgebrochenen Lauf ("laeuft") der letzte vermerkte Text — hat
  // der Abbruch nach dem Schreiben stattgefunden, faengt setzeBlock das ab
  // (der neue Block steht schon da, es kommt kein zweiter dazu).
  const alt = vorher && (vorher.stand === "geschrieben" || vorher.stand === "laeuft" || vorher.stand === "fehler") ? (vorher.text ?? null) : null;
  const zusatz = auftrag.art === "setzen" ? auftrag.zusatz : auftrag.art === "entfernen" ? null : (vorher?.zusatz ?? null);

  const vermerke = (nachher: StravaBeschreibungStand | null) => tauscheStravaBeschreibung(userId, zeile.id, reserviert, nachher);
  const jetzt = () => new Date().toISOString();

  try {
    const neu = auftrag.art === "entfernen" ? null : await blockFuer(userId, zeile, zusatz);
    const aktuell = await holeStravaBeschreibung(token, zeile.externalId);
    if (!aktuell) {
      await vermerke({ stand: "weg", text: null, zusatz: null, am: jetzt() });
      return { status: "weg" };
    }
    const r = setzeBlock(aktuell.beschreibung, alt, neu);
    if (!neu && !r.gefunden) {
      // Nichts zu entfernen: unser Block steht nicht mehr so da, wie wir ihn
      // geschrieben haben. Was dasteht, gehoert jetzt dem Athleten.
      await vermerke({ stand: "entfernt", text: null, zusatz: null, am: jetzt() });
      return { status: "nicht-gefunden" };
    }
    if (r.geaendert) {
      const w = await schreibeStravaBeschreibungRoh(token, zeile.externalId, r.text);
      if (w === "weg") {
        await vermerke({ stand: "weg", text: null, zusatz: null, am: jetzt() });
        return { status: "weg" };
      }
    }
    if (!neu) {
      await vermerke({ stand: "entfernt", text: null, zusatz: null, am: jetzt() });
      return { status: "entfernt" };
    }
    await vermerke({ stand: "geschrieben", text: neu, zusatz, am: jetzt() });
    return { status: "geschrieben", text: neu };
  } catch (err) {
    if (err instanceof StravaLimitError) {
      // Nichts geschrieben, nichts verbraucht: der Stand geht zurueck, der
      // naechste Takt versucht es neu (Stravas 429 zaehlt nicht gegen das Kontingent).
      await vermerke(vorher);
      return { status: "limit" };
    }
    if (err instanceof StravaSchreibrechtError) {
      // Auch hier zurueck: nach dem Neuverbinden soll genau diese Einheit
      // wieder drankommen koennen.
      await vermerke(vorher);
      await merkeStravaSchreibrechtFehlt(userId);
      return { status: "ohne-recht" };
    }
    const text = err instanceof Error ? err.message : String(err);
    if (auftrag.art === "automatisch") {
      await vermerke({ ...(vorher ?? {}), stand: "fehler", fehler: text.slice(0, 200), versuche: (vorher?.versuche ?? 0) + 1, am: jetzt() });
    } else {
      // Von Hand: der Athlet sieht den Fehler sofort und kann es nochmal
      // versuchen — der vorige Stand bleibt, wie er war.
      await vermerke(vorher);
    }
    return { status: "fehler", fehler: text };
  }
}

/**
 * Nach dem Sync: die neuen Strava-Einheiten beschreiben.
 *
 * Still, wenn etwas fehlt — Schalter aus, Einrichtung laeuft, kein Strava,
 * kein Schreibrecht. Jede dieser Lagen ist ein Normalzustand und kein Fehler;
 * wer sie sehen will, sieht sie auf /verbindungen.
 *
 * Wirft nie: eine Zeile auf Strava darf keinen Sync mitreissen.
 *
 * @returns wie viele Einheiten jetzt einen Block tragen
 */
export async function schreibeStravaBeschreibungen(userId: string): Promise<number> {
  try {
    const lage = await getStravaBeschreibungLage(userId);
    // Waehrend der Einrichtung nichts ungefragt nach draussen — dieselbe
    // Sperre wie bei der Rueckmeldung nach dem Training (lib/sync.ts).
    if (!lage || !lage.an || !lage.coachIntroCompleted) return 0;
    const conn = await getConnectionOhneToken(userId, "strava");
    if (!conn || !hatSchreibrecht(conn.meta as Record<string, unknown> | null)) return 0;

    const seit = shiftIsoDate(todayIsoIn(lage.timezone), -(RUECKBLICK_TAGE - 1));
    const kandidaten = await getStravaOhneBeschreibung(userId, seit, lage.setupCompletedAt, MAX_JE_LAUF * 2);
    const offen = kandidaten.filter((k) => darfReservieren(k.stravaBeschreibung ?? null, Date.now(), "automatisch")).slice(0, MAX_JE_LAUF);
    if (offen.length === 0) return 0;

    const token = await frischesToken(userId, "strava");
    let geschrieben = 0;
    for (const zeile of offen) {
      const r = await fuehreAus(userId, zeile, token, { art: "automatisch" });
      if (r.status === "geschrieben") geschrieben++;
      // Kontingent der ganzen Anwendung erschoepft, oder das Recht fehlt:
      // jede weitere Einheit bekaeme dieselbe Antwort.
      if (r.status === "limit" || r.status === "ohne-recht") break;
      if (r.status === "fehler") console.warn(`Strava-Beschreibung ${zeile.id}: ${r.fehler}`);
    }
    return geschrieben;
  } catch (err) {
    console.error(`Strava-Beschreibung fuer ${userId} fehlgeschlagen:`, err);
    return 0;
  }
}

// ── VON HAND: KARTE UND CHAT ──────────────────────────────────────────────────

/**
 * Die Strava-Aktivitaet zu einer Einheit.
 *
 * Auf dem Dashboard und im Kontext steht die zusammengefuehrte Einheit, bei
 * Garmin-Athleten also die Garmin-Zeile — die Strava-Kopie ist dort nur ein
 * Duplikat. Gefunden wird sie mit derselben Gruppierung, die die Duplikate
 * zusammenfuehrt (groupLikelyDuplicateActivities), sonst wuerde hier eine
 * andere Einheit beschrieben, als auf dem Dashboard zusammengefasst ist.
 */
export async function findeStravaZeile(userId: string, activityId: string): Promise<StravaZeile | null> {
  const zeile = await getStravaZeile(userId, activityId);
  if (!zeile) return null;
  if (zeile.source === "Strava") return zeile.externalId ? zeile : null;
  const amTag = await getStravaZeilenAmTag(userId, zeile.date);
  const gruppe = groupLikelyDuplicateActivities(amTag).find((g) => g.activities.some((a) => a.id === activityId));
  const strava = gruppe?.activities.find((a) => a.source === "Strava" && a.externalId);
  return strava ?? null;
}

/** Was die Karte und der Coach ueber die Strava-Beschreibung einer Einheit wissen muessen. */
export type StravaSicht =
  | { lage: "keine-strava" }
  | { lage: "nicht-verbunden" }
  | {
      lage: "bereit" | "ohne-recht";
      stravaAktivitaetId: string;
      stravaUrl: string | null;
      /** Schalter "nach dem Training" auf /verbindungen. */
      automatisch: boolean;
      stand: StravaBeschreibungStand | null;
      /** Ein Lauf schreibt gerade (frische Reservierung) — hier gerechnet, damit die Karte keine Uhr braucht. */
      belegt: boolean;
    };

export async function stravaSicht(userId: string, activityId: string): Promise<StravaSicht> {
  const [zeile, conn, lage] = await Promise.all([
    findeStravaZeile(userId, activityId),
    getConnectionOhneToken(userId, "strava"),
    getStravaBeschreibungLage(userId),
  ]);
  if (!zeile) return { lage: "keine-strava" };
  if (!conn) return { lage: "nicht-verbunden" };
  return {
    lage: hatSchreibrecht(conn.meta as Record<string, unknown> | null) ? "bereit" : "ohne-recht",
    stravaAktivitaetId: zeile.id,
    stravaUrl: stravaAktivitaetUrl(zeile),
    automatisch: lage?.an ?? true,
    stand: zeile.stravaBeschreibung ?? null,
    belegt: zeile.stravaBeschreibung?.stand === "laeuft" && !darfReservieren(zeile.stravaBeschreibung, Date.now(), "hand"),
  };
}

/**
 * Von Hand schreiben, ergaenzen oder entfernen — fuer Karte und Chat.
 *
 * Unabhaengig vom Schalter: der schaltet nur das AUTOMATISCHE Schreiben. Wer
 * eine Einheit ausdruecklich beschreiben will, darf das auch mit Schalter aus.
 *
 * Gibt immer einen Satz fuer den Athleten zurueck, nie einen Wurf.
 */
export async function beschreibeVonHand(
  userId: string,
  activityId: string,
  auftrag: Exclude<Auftrag, { art: "automatisch" }>,
): Promise<{ ok: boolean; meldung: string; text?: string }> {
  if (auftrag.art === "setzen") {
    const z = pruefeZusatz(auftrag.zusatz);
    if (!z.ok) return { ok: false, meldung: z.grund };
    auftrag = { art: "setzen", zusatz: z.text };
  }
  const zeile = await findeStravaZeile(userId, activityId);
  if (!zeile) return { ok: false, meldung: "Diese Einheit liegt nicht auf Strava — dort gibt es nichts zu beschreiben." };
  const conn = await getConnectionOhneToken(userId, "strava");
  if (!conn) return { ok: false, meldung: "Strava ist nicht verbunden." };
  if (!hatSchreibrecht(conn.meta as Record<string, unknown> | null)) {
    return {
      ok: false,
      meldung: "Sniixx darf auf Strava noch nicht schreiben. Verbinde Strava auf /verbindungen einmal neu und erlaube dabei das Bearbeiten deiner Aktivitäten.",
    };
  }
  let token: string;
  try {
    token = await frischesToken(userId, "strava");
  } catch (err) {
    return { ok: false, meldung: err instanceof Error ? err.message : "Strava ist gerade nicht erreichbar." };
  }
  const r = await fuehreAus(userId, zeile, token, auftrag);
  switch (r.status) {
    case "geschrieben":
      return { ok: true, meldung: "Steht jetzt auf Strava.", text: r.text };
    case "entfernt":
      return { ok: true, meldung: "Aus der Strava-Beschreibung entfernt — für diese Einheit schreibt Sniixx auch nichts mehr von selbst." };
    case "nicht-gefunden":
      return {
        ok: true,
        meldung: "Unser Text stand dort nicht mehr so, wie wir ihn geschrieben haben — du hast ihn wohl auf Strava geändert. Ich habe nichts angefasst.",
      };
    case "belegt":
      return { ok: false, meldung: "Gerade schreibt schon ein anderer Lauf an dieser Einheit — in einer Minute nochmal versuchen." };
    case "weg":
      return { ok: false, meldung: "Diese Aktivität gibt es auf Strava nicht mehr." };
    case "limit":
      return { ok: false, meldung: "Stravas Kontingent ist für den Moment erschöpft — in einer Viertelstunde nochmal versuchen." };
    case "ohne-recht":
      return {
        ok: false,
        meldung: "Strava hat das Schreiben abgelehnt. Verbinde Strava auf /verbindungen einmal neu und erlaube dabei das Bearbeiten deiner Aktivitäten.",
      };
    case "fehler":
      return { ok: false, meldung: `Strava hat nicht mitgespielt (${r.fehler.slice(0, 120)}). Nochmal versuchen.` };
  }
}
