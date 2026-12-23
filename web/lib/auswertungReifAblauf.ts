/**
 * Welche offenen Einheiten dieser Lauf NICHT auswertet — der Teil mit
 * Datenbank. Die Regeln stehen in lib/auswertungReif.ts und lib/einheitBeleg.ts:
 *   - es fehlt noch eine Quelle (R-132)
 *   - es steckt nichts zum Auswerten drin (R-153)
 *   - sie ist schon ausgewertet, ihre Zeile kam nur neu herein (R-153)
 *
 * Keiner der drei Faelle setzt eine Notiz an die Zeile: kommt zum Stummel spaeter
 * die volle Aufzeichnung, wuerde sie die Notiz sonst erben und bliebe ohne
 * Rueckmeldung.
 *
 * Warten heisst: dieser Lauf laesst die Einheit liegen, ohne etwas zu
 * vermerken, und der naechste prueft neu. Damit es einen naechsten GIBT, fragt
 * syncAllProviders bei jedem Takt `wartetEineEinheit` — vorher lief die
 * Rueckmeldung nur nach einem tatsaechlichen Abruf, und der kommt bei Strava
 * alle sechs Stunden und bei Apple Health gar nicht.
 */
import { and, desc, eq, gte, isNull, ne } from "drizzle-orm";
import { db } from "@/db";
import { activities } from "@/db/schema";
import { groupLikelyDuplicateActivities } from "./analyticsShaping";
import { auswertungReif, EINHEITEN_ANBIETER, erwarteteAnbieter, hatGehalt, type FruehereEinheit } from "./auswertungReif";
import { BELEG_ART, belegSchluessel, passendeBelege, startBeleg, type BelegEinheit } from "./einheitBeleg";
import { getConnectionsOhneToken, vermerkeVersand, versandBelege } from "./repo";
import { MANUAL_SOURCE } from "./sourcePriority";
import { sportFamilie } from "./sportFamilie";
import { STARTWERTE } from "./startwerte";
import { istDrinnen } from "./wetterPlausibel";

/** Schlank: ohne Detail, Verlauf und Strecke, die je Zeile mehrere Kilobyte wiegen. */
const SPALTEN = {
  id: activities.id,
  date: activities.date,
  title: activities.title,
  type: activities.type,
  distanceKm: activities.distanceKm,
  durationMin: activities.durationMin,
  avgHr: activities.avgHr,
  avgPaceMinPerKm: activities.avgPaceMinPerKm,
  source: activities.source,
  startedAt: activities.startedAt,
  createdAt: activities.createdAt,
  garminDetailAt: activities.garminDetailAt,
  coachNote: activities.coachNote,
};

/**
 * Die Ids der offenen Einheiten, die dieser Lauf liegen laesst.
 *
 * Eine Einheit, an der schon eine Notiz haengt, ist nie dabei: ihre
 * nachgetroepfelte Zeile erbt nur die Notiz.
 */
export async function zurueckgestellteEinheiten(
  userId: string,
  offene: readonly { id: string }[],
  fensterTage: number,
  jetzt = new Date(),
): Promise<Set<string>> {
  const zurueck = new Set<string>();
  const verbunden = (await getConnectionsOhneToken(userId)).map((c) => c.provider).filter((p) => EINHEITEN_ANBIETER.includes(p));
  // Der Verlauf sagt nur, auf welche ZWEITE Quelle zu warten ist. Ohne eine reicht
  // das Fenster der Rueckmeldung, einen Tag breiter fuer die Dubletten.
  const wartet = verbunden.length >= 2;
  const tage = wartet ? STARTWERTE.auswertung.gewohnheitTage : fensterTage + 1;
  const seit = new Date(jetzt.getTime() - tage * 86_400_000).toISOString().slice(0, 10);
  const zeilen = await db
    .select(SPALTEN)
    .from(activities)
    .where(and(eq(activities.userId, userId), gte(activities.date, seit)))
    .orderBy(desc(activities.date), desc(activities.createdAt));

  const offen = new Set(offene.map((a) => a.id));
  const gruppen = groupLikelyDuplicateActivities(zeilen).map((g) => ({
    ...g,
    offen: g.activities.some((a) => offen.has(a.id)),
    familie: sportFamilie(...g.activities.map((a) => a.type)) ?? sportFamilie(...g.activities.map((a) => a.title)),
    drinnen: g.activities.some((a) => istDrinnen(a.type, a.title)),
  }));
  const verlauf: FruehereEinheit[] = gruppen
    .filter((g) => !g.offen)
    .map((g) => ({ familie: g.familie, drinnen: g.drinnen, quellen: g.sources }));

  const pruefen = gruppen.filter((g) => g.offen && !g.activities.some((a) => a.coachNote != null));
  const belege = await versandBelege(userId, BELEG_ART, pruefen.flatMap((g) => g.activities.flatMap((a) => passendeBelege(userId, a))));
  // Steht die damals ausgewertete Zeile noch da, kam nichts neu herein: dann ist das hier eine
  // andere Einheit mit fast gleichem Start (Fehlstart nach zwei Minuten beendet, neu gestartet).
  // Eine Kopie derselben Einheit steht schon in der Gruppe der ausgewerteten Zeile. Das gilt nur
  // mit Startzeit: ohne sie muessen alle Werte uebereinstimmen, und dann ist es dieselbe Einheit.
  for (const a of zeilen) {
    const schluessel = a.coachNote != null ? startBeleg(userId, a) : null;
    if (schluessel) belege.delete(schluessel);
  }

  for (const g of pruefen) {
    const stelleZurueck = (grund: string) => {
      console.log(`Post-Workout für ${userId}: Einheit vom ${g.activities[0].date} ${grund}.`);
      for (const a of g.activities) if (offen.has(a.id)) zurueck.add(a.id);
    };
    if (g.activities.some((a) => passendeBelege(userId, a).some((b) => belege.has(b)))) {
      stelleZurueck("ist schon ausgewertet und kam nur neu herein");
      continue;
    }
    if (!hatGehalt(g.activities)) {
      stelleZurueck("hat nichts zum Auswerten (zu kurz oder ohne Distanz und Puls)");
      continue;
    }
    if (!wartet) continue;
    const reife = auswertungReif({
      gruppe: g.activities.map((a) => ({ quelle: a.source, eingetroffen: a.createdAt, ergaenzt: a.garminDetailAt })),
      erwartet: erwarteteAnbieter({ verbunden, familie: g.familie, drinnen: g.drinnen, verlauf }),
      datum: g.activities[0].date,
      fensterTage,
      jetzt,
    });
    if (!reife.reif) stelleZurueck(`wartet noch auf ${reife.fehlt.join(", ")}`);
  }
  return zurueck;
}

/** Haelt fest, dass es zu dieser Einheit eine Rueckmeldung gab. Wirft nie: der Beleg darf keine Nachricht kosten. */
export async function merkeAusgewertet(userId: string, gruppe: readonly BelegEinheit[]): Promise<void> {
  try {
    const schluessel = gruppe.map((a) => belegSchluessel(userId, a)).filter((s) => s != null);
    await vermerkeVersand(userId, BELEG_ART, schluessel);
  } catch (err) {
    console.error(`Beleg zur Rueckmeldung fuer ${userId} nicht gespeichert:`, err);
  }
}

/**
 * Liegt eine frische Einheit da, die noch niemand auszuwerten versucht hat?
 *
 * Eng gefasst: nur die letzten Stunden und nur ohne Reservierung. Was an einem
 * fehlenden Kanal oder am Budget haengt, soll nicht zwei Tage lang jeden Takt
 * eine Pruefung ausloesen — das holt wie bisher der naechste Abruf nach.
 */
export async function wartetEineEinheit(userId: string, jetzt = new Date()): Promise<boolean> {
  const [zeile] = await db
    .select({ id: activities.id })
    .from(activities)
    .where(
      and(
        eq(activities.userId, userId),
        isNull(activities.coachNote),
        isNull(activities.coachNoteClaimedAt),
        ne(activities.source, MANUAL_SOURCE),
        gte(activities.createdAt, new Date(jetzt.getTime() - STARTWERTE.auswertung.nachlaufMin * 60_000)),
      ),
    )
    .limit(1);
  return zeile != null;
}
