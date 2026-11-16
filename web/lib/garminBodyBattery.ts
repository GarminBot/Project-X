/**
 * Garmins Body Battery als Tageswert — rein, ohne SDK und ohne Datenbank.
 *
 * Bis zum 16.11.2026 stand bei keinem einzigen Garmin-Tag eine Body Battery in der
 * Datenbank (0 von 787 Tagen seit Juli): der Sync las das Datum aus `calendarDate`,
 * Garmin liefert es in diesem Bericht aber als `date` (dazu `startTimestampLocal`).
 * Jeder Lauf meldete deshalb "keine verwertbaren Punkte", bei jedem Konto, und die
 * Tagesform rechnete ohne den Anteil, der ihr ein Viertel geben soll.
 *
 * Gespeichert wird der HOECHSTE Wert des Tages: so voll ist die Batterie nach der
 * Nacht. Die Tagesform (lib/readiness.ts, "Signale der letzten Nacht") meint genau
 * das. Der letzte Wert des Tages waere am Abend der leerste, und die Tagesform
 * fiele ueber den Tag, obwohl die Nacht dieselbe bleibt. Im Lauf des Tages steigt der
 * Hoechstwert nur noch (ein Nickerchen ueber dem Morgenwert), er sinkt nie.
 */
export type BodyBatteryPunkt = {
  calendarDate?: unknown;
  date?: unknown;
  startTimestampLocal?: unknown;
  bodyBatteryValuesArray?: unknown;
};

/** Das Datum eines Tagesberichts: `calendarDate`, sonst `date`, sonst der Beginn in Ortszeit. */
function datumDes(p: BodyBatteryPunkt): string | null {
  for (const roh of [p.calendarDate, p.date, typeof p.startTimestampLocal === "string" ? p.startTimestampLocal.slice(0, 10) : null]) {
    if (typeof roh === "string" && /^\d{4}-\d{2}-\d{2}$/.test(roh.slice(0, 10))) return roh.slice(0, 10);
  }
  return null;
}

/**
 * Wie viele Tagesberichte ein lesbares Datum tragen. Kommen Berichte, aber keiner mit
 * Datum, hat Garmin das Format geaendert — das gehoert ins Fehlerprotokoll. Berichte
 * mit Datum, aber ohne Messwert, sind kein Fehler: die Uhr misst keine Body Battery
 * oder wurde nicht getragen.
 */
export function bodyBatteryBerichtTage(antwort: unknown): { berichte: number; mitDatum: number } {
  const punkte: unknown[] = Array.isArray(antwort) ? antwort : antwort ? [antwort] : [];
  let mitDatum = 0;
  for (const roh of punkte) if (roh && typeof roh === "object" && datumDes(roh as BodyBatteryPunkt)) mitDatum++;
  return { berichte: punkte.length, mitDatum };
}

/**
 * Je Tag der hoechste gemessene Wert (0 bis 100). Ein Tag ohne Messwert fehlt in der
 * Karte — er bekommt keine Null. Die Paare sind [Zeitstempel, Wert]; ein Wert null
 * heisst "nicht gemessen" (Uhr nicht getragen).
 */
export function bodyBatteryTageswerte(antwort: unknown): Map<string, number> {
  const punkte: unknown[] = Array.isArray(antwort) ? antwort : antwort ? [antwort] : [];
  const out = new Map<string, number>();
  for (const roh of punkte) {
    if (!roh || typeof roh !== "object") continue;
    const p = roh as BodyBatteryPunkt;
    const datum = datumDes(p);
    if (!datum || !Array.isArray(p.bodyBatteryValuesArray)) continue;
    for (const paar of p.bodyBatteryValuesArray) {
      if (!Array.isArray(paar)) continue;
      const v = paar[1];
      if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 100) continue;
      const alt = out.get(datum);
      if (alt == null || v > alt) out.set(datum, Math.round(v));
    }
  }
  return out;
}
