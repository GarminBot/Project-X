/**
 * Welche offenen Einheiten dieser Lauf NICHT auswertet — der Teil mit
 * Datenbank. Die Regeln stehen in lib/auswertungReif.ts und lib/einheitBeleg.ts:
 *   - es fehlt noch eine Quelle (R-132)
 *   - es steckt nichts zum Auswerten drin (R-153)
 *   - sie ist schon ausgewertet, ihre Zeile kam nur neu herein (R-153)
 *   - es ist Renntag, und bisher ist nur das Einlaufen da (R-155, lib/renntagAufzeichnung.ts)
 *
 * Keiner der vier Faelle setzt eine Notiz an die Zeile: kommt zum Stummel spaeter
 * die volle Aufzeichnung, wuerde sie die Notiz sonst erben und bliebe ohne
 * Rueckmeldung.
 *
 * Warten heisst: dieser Lauf laesst die Einheit liegen, ohne etwas zu
 * vermerken, und der naechste prueft neu. Damit es einen naechsten GIBT, fragt
 * syncAllProviders bei jedem Takt `wartetEineEinheit` — vorher lief die
 * Rueckmeldung nur nach einem tatsaechlichen Abruf, und der kommt bei Apple
 * Health gar nicht.
 *
 * Strava-Einheiten sieht dieser Ablauf nicht: die Abfragen stehen in lib/repo.ts
 * hinter der Grenze (lib/stravaGrenze.ts).
 */
import { groupLikelyDuplicateActivities, mergeDuplicateActivities } from "./analyticsShaping";
import { auswertungReif, EINHEITEN_ANBIETER, erwarteteAnbieter, hatGehalt, istTraining, type FruehereEinheit } from "./auswertungReif";
import { BELEG_ART, belegSchluessel, passendeBelege, startBeleg, type BelegEinheit } from "./einheitBeleg";
import { istRennen, renntagAthlet } from "./renntag";
import { renntagStand, wartetAufsRennen } from "./renntagAufzeichnung";
import { getAthleteProfile, getConnectionsOhneToken, getEinheitenFuerReife, getPlannedWorkoutsByDate, getRaces, offeneEinheitenSeit, vermerkeVersand, versandBelege } from "./repo";
import { sportFamilie } from "./sportFamilie";
import { STARTWERTE } from "./startwerte";
import { zeitzoneOderZurich, zonenTeile } from "./time";
import { istDrinnen } from "./wetterPlausibel";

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
  const zeilen = await getEinheitenFuerReife(userId, seit);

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
  const aufsRennen = await nurEingelaufen(userId, gruppen, new Set(pruefen.map((g) => g.activities[0].date)), jetzt);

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
    if (aufsRennen.has(g)) {
      stelleZurueck("gehoert zum Aufwaermen und wartet auf das Rennen");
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

type Gruppe = { activities: Awaited<ReturnType<typeof getEinheitenFuerReife>> };

/**
 * Am Renntag kommt zuerst das Einlaufen herein: seine Nachricht wartet auf das Rennen (R-155). Die Rennen werden nur
 * geladen, wenn etwas offen ist, Profil und Planzeile nur, wenn an dem Tag eines ist.
 */
async function nurEingelaufen<G extends Gruppe>(userId: string, gruppen: readonly G[], tage: ReadonlySet<string>, jetzt: Date): Promise<Set<G>> {
  const wartend = new Set<G>();
  const rennen = tage.size > 0 ? (await getRaces(userId)).filter((r) => tage.has(r.date) && istRennen(r)) : [];
  if (rennen.length === 0) return wartend;
  const profil = await getAthleteProfile(userId);
  const uhr = zonenTeile(jetzt, zeitzoneOderZurich(profil.timezone));
  for (const datum of new Set(rennen.map((r) => r.date))) {
    const amTag = gruppen.filter((g) => g.activities[0].date === datum && istTraining(g.activities));
    const einheiten = amTag.map((g) => mergeDuplicateActivities(g.activities)[0]);
    const stand = renntagStand({ datum, rennen, zeilen: await getPlannedWorkoutsByDate(userId, datum), athlet: renntagAthlet(profil), amTag: einheiten });
    amTag.forEach((g, i) => {
      if (stand && wartetAufsRennen(stand, einheiten[i], uhr)) wartend.add(g);
    });
  }
  return wartend;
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
 *
 * Nur am Renntag laenger: dort wartet das Einlaufen Stunden auf das Rennen (R-155).
 */
export async function wartetEineEinheit(userId: string, jetzt = new Date()): Promise<boolean> {
  const { nachlaufMin, nachlaufRenntagMin } = STARTWERTE.auswertung;
  const vor = (min: number) => new Date(jetzt.getTime() - min * 60_000);
  const offen = await offeneEinheitenSeit(userId, vor(nachlaufRenntagMin));
  if (offen.some((a) => a.createdAt >= vor(nachlaufMin))) return true;
  return offen.length > 0 && (await getRaces(userId)).some((r) => istRennen(r) && offen.some((a) => a.date === r.date));
}
