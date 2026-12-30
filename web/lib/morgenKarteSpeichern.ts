// Die Morgen-Items aus der Karte speichern — Telegram-Knopf und Web-Chat
// (26.09.2026). Derselbe Weg wie das Werkzeug des Coachs (lib/healthLogTool.ts,
// log_health_metric): geprueft von pruefeMorgenCheck, geschrieben von
// addManualHealthMetric in die Zeile "Manuell". Der Morgen-Check wird dort
// zusammengefuehrt (lib/repo.ts, upsertHealthMetrics: bestehend || neu) —
// deshalb darf die Karte Item fuer Item speichern, ohne ein frueheres zu
// ueberschreiben. Stress wird wie beim Werkzeug zum Stress-Wert 1-10.
//
// Passt eine Angabe nicht zum Rest, wird sie hier als offen vermerkt und einmal
// nachgefragt; bis zur Antwort zaehlt sie nicht (R-130, lib/morgenPruefung.ts).
import { addManualHealthMetric, getActivities, getHealthMetrics, getManualHealthMetricsFor } from "./repo";
import { MORGEN_KARTE, morgenStand, pruefeMorgenCheck, type MorgenKartenSchluessel, type MorgenStand } from "./morgenCheck";
import { angabenPruefen, kuerzlichBestaetigt, unpassendeAngaben, type MorgenLage } from "./morgenPruefung";
import { istGolf } from "./lastfrei";
import { mitFertigerNacht } from "./nachtLage";
import { nachtGegenNorm } from "./overload";
import { STARTWERTE } from "./startwerte";
import { shiftIsoDate } from "./time";

export type MorgenSpeicherErgebnis =
  /** `stand`: alle Angaben des Tages; `stand.nachfrage` nennt die, die auf seine Bestaetigung warten. */
  { ok: true; stand: MorgenStand } | { ok: false; fehler: string };

/** Zwei Monate fuer seine Norm (lib/overload.ts), dazu die geprueften Tage. */
const NORM_TAGE = 62;

/** Was neben den Angaben dieses Tages bekannt ist: seine Nacht, das Training davor, Krankheit. */
async function ladeLage(userId: string, datum: string): Promise<{ lage: MorgenLage; tage: Awaited<ReturnType<typeof getHealthMetrics>> }> {
  const [roh, einheiten] = await Promise.all([
    getHealthMetrics(userId, NORM_TAGE, undefined, undefined, { bis: datum }),
    getActivities(userId, 12),
  ]);
  const { tage } = mitFertigerNacht(roh, datum);
  const gestern = shiftIsoDate(datum, -1);
  const { langerTagMin, harteEinheitRpe } = STARTWERTE.morgenPruefung;
  // Vier Stunden Golf erklaeren keine Muedigkeit: die Runde gilt wie ein Spaziergang (R-161).
  const davor = einheiten.filter((e) => (e.date === gestern || e.date === datum) && !istGolf(e));
  const krank = tage.some((t) => t.date >= gestern && Object.keys(t.tagesDetail?.symptome ?? {}).length > 0);
  return {
    tage,
    lage: {
      // Der neueste Tag ist dieser: seine Angabe steht schon in der Datenbank.
      nacht: nachtGegenNorm(tage),
      muedeMitGrund:
        krank || davor.reduce((s, e) => s + (e.durationMin ?? 0), 0) >= langerTagMin || davor.some((e) => (e.rpe ?? 0) >= harteEinheitRpe),
    },
  };
}

/**
 * Nach dem Eintragen: Passt etwas an den Angaben dieses Tages nicht zum Rest? Dann steht es als offen da
 * und zaehlt nicht. `beantwortet`: diese Zahlen sind seine Antwort auf die Rueckfrage und gelten, auch
 * wenn sie wieder nicht passen. Gibt den Stand des Tages zurueck, mit dem, was offen ist.
 *
 * Scheitert die Pruefung, bleibt die Angabe gespeichert und zaehlt wie jede andere.
 */
export async function pruefeAngabenDesTages(userId: string, datum: string, beantwortet: readonly MorgenKartenSchluessel[] = []): Promise<MorgenStand> {
  try {
    const [zeile] = await getManualHealthMetricsFor(userId, [datum]);
    if (!zeile) return {};
    const stand = morgenStand(zeile.morgenCheck, zeile.stressScore);
    const bestaetigt = { ...(zeile.morgenCheck?.bestaetigt ?? {}) };
    for (const feld of beantwortet) if (stand[feld] != null) bestaetigt[feld] = stand[feld];
    const vorher = zeile.morgenCheck?.offen ?? [];
    let offen: MorgenKartenSchluessel[] = [];
    if (angabenPruefen(stand)) {
      const { lage, tage } = await ladeLage(userId, datum);
      offen = unpassendeAngaben(stand, lage).filter((f) => bestaetigt[f] !== stand[f] && !kuerzlichBestaetigt(tage, datum, f, stand[f]));
    }
    if (offen.join() !== vorher.join() || beantwortet.length > 0) {
      await addManualHealthMetric(userId, { date: datum, morgenCheck: { offen, bestaetigt } });
    }
    return morgenStand({ ...zeile.morgenCheck, offen }, zeile.stressScore);
  } catch (err) {
    console.error(`Morgen-Angaben ${userId}: Pruefung fehlgeschlagen:`, err instanceof Error ? err.message : err);
    return {};
  }
}

/** Welche Angaben dieses Tages warten auf seine Bestaetigung? */
export async function offeneAngaben(userId: string, datum: string): Promise<MorgenKartenSchluessel[]> {
  const [zeile] = await getManualHealthMetricsFor(userId, [datum]);
  return zeile?.morgenCheck?.offen ?? [];
}

/** Ein Item eines Tages. `antwort`: er antwortet damit auf die Rueckfrage zu genau dieser Angabe. */
export async function speichereMorgenItem(
  userId: string,
  datum: string,
  schluessel: MorgenKartenSchluessel,
  wert: number,
  antwort = false,
): Promise<MorgenSpeicherErgebnis> {
  if (!MORGEN_KARTE.some((k) => k.schluessel === schluessel)) return { ok: false, fehler: "Unbekannte Frage." };
  const p = pruefeMorgenCheck({ [schluessel]: wert });
  if (!p.ok) return { ok: false, fehler: p.fehler };
  await addManualHealthMetric(userId, {
    date: datum,
    ...(p.stressScore != null ? { stressScore: p.stressScore } : {}),
    ...(Object.keys(p.check).length > 0 ? { morgenCheck: p.check } : {}),
  });
  return { ok: true, stand: { [schluessel]: wert, ...(await pruefeAngabenDesTages(userId, datum, antwort ? [schluessel] : [])) } };
}

/** Der Stand der Karte je Tag — aus der Zeile "Manuell", wo die Karte und der Coach schreiben. */
export async function ladeMorgenStand(userId: string, daten: string[]): Promise<Record<string, MorgenStand>> {
  if (daten.length === 0) return {};
  const zeilen = await getManualHealthMetricsFor(userId, daten);
  const stand: Record<string, MorgenStand> = {};
  for (const d of daten) stand[d] = {};
  for (const z of zeilen) stand[z.date] = morgenStand(z.morgenCheck, z.stressScore);
  return stand;
}
