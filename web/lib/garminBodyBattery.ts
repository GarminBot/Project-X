/**
 * Garmins Body Battery als Tageswert — rein, ohne SDK und ohne Datenbank.
 *
 * Bis zum 16.11.2026 stand bei keinem einzigen Garmin-Tag eine Body Battery in der
 * Datenbank (0 von 787 Tagen seit Juli): der Sync las das Datum aus `calendarDate`,
 * Garmin liefert es in diesem Bericht aber als `date` (dazu `startTimestampLocal`).
 * Jeder Lauf meldete deshalb "keine verwertbaren Punkte", bei jedem Konto, und die
 * Tagesform rechnete ohne den Anteil, der ihr ein Viertel geben soll.
 *
 * Gespeichert wird der HOECHSTE Wert des MORGENS (bis MORGEN_BIS_STUNDE Ortszeit): so voll
 * ist die Batterie nach der Nacht. Die Tagesform (lib/readiness.ts, "Signale der letzten
 * Nacht") meint genau das, und fuer das Modell heisst der Wert so. Der letzte Wert des Tages
 * waere am Abend der leerste. Der Hoechstwert des GANZEN Kalendertags enthielte auch das
 * Aufladen der naechsten Nacht vor Mitternacht und ein Nickerchen: nach einer schlechten Nacht
 * (34 beim Aufwachen, um 20:30 ins Bett, um 23:55 schon 48) stuende 48 da, also gerade an den
 * Tagen ein zu guter Wert, an denen er zaehlt (Pruefer, 16.11.2026).
 */
export type BodyBatteryPunkt = {
  calendarDate?: unknown;
  date?: unknown;
  startTimestampLocal?: unknown;
  startTimestampGMT?: unknown;
  endTimestampLocal?: unknown;
  endTimestampGMT?: unknown;
  bodyBatteryValuesArray?: unknown;
};

/** Bis zu dieser Ortszeit (Stunde, ausschliesslich) gilt ein Wert als "nach der Nacht". */
export const MORGEN_BIS_STUNDE = 12;

const TAG = /^\d{4}-\d{2}-\d{2}$/;

/** Das Datum eines Tagesberichts: `calendarDate`, sonst `date`, sonst der Beginn in Ortszeit. */
function datumDes(p: BodyBatteryPunkt): string | null {
  for (const roh of [p.calendarDate, p.date, typeof p.startTimestampLocal === "string" ? p.startTimestampLocal.slice(0, 10) : null]) {
    if (typeof roh === "string" && TAG.test(roh.slice(0, 10))) return roh.slice(0, 10);
  }
  return null;
}

/**
 * Wie weit die Ortszeit dieses Berichts der Weltzeit voraus ist, in Millisekunden: Ortszeit
 * minus GMT eines Zeitpunkts des Berichts. Gemessen am ENDE des Tages (der naechsten
 * Mitternacht), sonst am Beginn: die Zeitumstellung liegt in der Nacht, der Versatz am Ende
 * gilt also fuer den ganzen Morgen. Mit dem Versatz vom Beginn verschob sich an den zwei
 * Umstellungstagen die 12-Uhr-Grenze um eine Stunde (Pruefer, 16.11.2026). Garmin rechnet den
 * Tag in der Zone der Uhr, auch auf Reisen. null, wenn kein Paar lesbar ist.
 */
function ortsVersatzMs(p: BodyBatteryPunkt): number | null {
  const versatz = (lokal: unknown, gmt: unknown): number | null => {
    if (typeof lokal !== "string" || typeof gmt !== "string") return null;
    const l = Date.parse(`${lokal.slice(0, 19)}Z`);
    const g = Date.parse(`${gmt.slice(0, 19)}Z`);
    return Number.isFinite(l) && Number.isFinite(g) ? l - g : null;
  };
  return versatz(p.endTimestampLocal, p.endTimestampGMT) ?? versatz(p.startTimestampLocal, p.startTimestampGMT);
}

const istWert = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100;

/**
 * Was die Antwort enthaelt — fuer das Fehlerprotokoll. Ein Fehler ist nur ein unbekanntes
 * Format: Berichte ohne lesbares Datum, ohne Messreihe (Schluessel umbenannt) oder mit Werten,
 * die keine Zahl von 0 bis 100 sind. Berichte mit Reihe, aber nur `null`, liefert eine Uhr
 * ohne Body Battery oder eine, die nicht getragen wurde: das ist kein Fehler.
 */
export function bodyBatteryBerichtTage(antwort: unknown): { berichte: number; mitDatum: number; mitReihe: number; ungueltig: number } {
  const punkte: unknown[] = Array.isArray(antwort) ? antwort : antwort ? [antwort] : [];
  let mitDatum = 0;
  let mitReihe = 0;
  let ungueltig = 0;
  for (const roh of punkte) {
    if (!roh || typeof roh !== "object") continue;
    const p = roh as BodyBatteryPunkt;
    if (datumDes(p)) mitDatum++;
    if (!Array.isArray(p.bodyBatteryValuesArray)) continue;
    mitReihe++;
    for (const paar of p.bodyBatteryValuesArray) {
      const v = Array.isArray(paar) ? paar[1] : paar;
      if (v != null && !istWert(v)) ungueltig++;
    }
  }
  return { berichte: punkte.length, mitDatum, mitReihe, ungueltig };
}

/**
 * Je Tag der hoechste gemessene Wert des Morgens (0 bis 100). Ein Tag ohne Messwert am
 * Morgen fehlt in der Karte — er bekommt keine Null und keinen Wert vom Abend. Die Paare
 * sind [Zeitstempel in ms, Wert]; ein Wert null heisst "nicht gemessen". Fehlt die
 * Zeitangabe des Berichts (Versatz unbekannt), zaehlt der ganze Tag.
 */
export function bodyBatteryTageswerte(antwort: unknown): Map<string, number> {
  const punkte: unknown[] = Array.isArray(antwort) ? antwort : antwort ? [antwort] : [];
  const out = new Map<string, number>();
  for (const roh of punkte) {
    if (!roh || typeof roh !== "object") continue;
    const p = roh as BodyBatteryPunkt;
    const datum = datumDes(p);
    if (!datum || !Array.isArray(p.bodyBatteryValuesArray)) continue;
    const versatz = ortsVersatzMs(p);
    for (const paar of p.bodyBatteryValuesArray) {
      if (!Array.isArray(paar)) continue;
      const v = paar[1];
      if (!istWert(v)) continue;
      if (versatz != null) {
        const ts = paar[0];
        if (typeof ts !== "number" || !Number.isFinite(ts)) continue;
        const ort = new Date(ts + versatz);
        // Nur der Morgen DIESES Tages: nicht der Abend davor, nicht der Nachmittag.
        if (ort.toISOString().slice(0, 10) !== datum || ort.getUTCHours() >= MORGEN_BIS_STUNDE) continue;
      }
      const alt = out.get(datum);
      if (alt == null || v > alt) out.set(datum, Math.round(v));
    }
  }
  return out;
}
