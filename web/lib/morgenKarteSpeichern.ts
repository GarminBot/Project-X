// Die Morgen-Items aus der Karte speichern — Telegram-Knopf und Web-Chat
// (26.09.2026). Derselbe Weg wie das Werkzeug des Coachs (lib/healthLogTool.ts,
// log_health_metric): geprueft von pruefeMorgenCheck, geschrieben von
// addManualHealthMetric in die Zeile "Manuell". Der Morgen-Check wird dort
// zusammengefuehrt (lib/repo.ts, upsertHealthMetrics: bestehend || neu) —
// deshalb darf die Karte Item fuer Item speichern, ohne ein frueheres zu
// ueberschreiben. Stress wird wie beim Werkzeug zum Stress-Wert 1-10.
import { addManualHealthMetric, getManualHealthMetricsFor } from "./repo";
import { MORGEN_KARTE, morgenStand, pruefeMorgenCheck, type MorgenKartenSchluessel, type MorgenStand } from "./morgenCheck";

export type MorgenSpeicherErgebnis = { ok: true } | { ok: false; fehler: string };

/** Ein Item eines Tages. */
export async function speichereMorgenItem(
  userId: string,
  datum: string,
  schluessel: MorgenKartenSchluessel,
  wert: number,
): Promise<MorgenSpeicherErgebnis> {
  if (!MORGEN_KARTE.some((k) => k.schluessel === schluessel)) return { ok: false, fehler: "Unbekannte Frage." };
  const p = pruefeMorgenCheck({ [schluessel]: wert });
  if (!p.ok) return { ok: false, fehler: p.fehler };
  await addManualHealthMetric(userId, {
    date: datum,
    ...(p.stressScore != null ? { stressScore: p.stressScore } : {}),
    ...(Object.keys(p.check).length > 0 ? { morgenCheck: p.check } : {}),
  });
  return { ok: true };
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
