// Schlafdetails aus Garmins dailySleepData lesen — Phasen, nicht nur die Summe.
//
// WARUM ES DIESE DATEI GIBT: Der Sync holte bisher aus derselben Antwort nur
// `sleepTimeSeconds` heraus. Garmin liefert im selben `dailySleepDTO` aber auch
// Tiefschlaf, Leichtschlaf, REM, Wachzeit und den Schlafscore — die lagen also
// jedes Mal vor und wurden weggeworfen. Der Athlet fragte "wie lang in welcher
// Phase?" und bekam "kommt nur die Gesamtsumme raus"; der Coach griff daraufhin
// zum Live-Werkzeug, das dieselbe Luecke hatte, und verbrauchte dafuer eine
// zusaetzliche Modell-Runde mit vollem Kontext.
//
// TOLERANT GELESEN, nicht per Schema validiert — dieselbe Lehre wie beim
// Garmin-SDK (Session 16): ein zu strenges Schema liess Schlaf und HRV an
// ALLEN Tagen scheitern, weil Garmin fuer fehlende Werte ein explizites `null`
// schickt. Hier fuehrt ein fehlendes Feld zu "kein Wert", nie zu einem Fehler.

export type SchlafDetail = {
  /** Minuten je Phase. Null heisst: Garmin hat dazu nichts geliefert. */
  tiefMin: number | null;
  leichtMin: number | null;
  remMin: number | null;
  wachMin: number | null;
  /** Garmins eigener Schlafscore (0-100) und sein Label. */
  score: number | null;
  scoreLabel: string | null;
  /** Weitere Nachtwerte, die im selben Datensatz stehen. */
  atmungProMin: number | null;
  spo2Prozent: number | null;
  stressSchnitt: number | null;
  unruhigeMomente: number | null;
  /**
   * Handgelenktemperatur waehrend der Nacht in °C (Apple Watch ab Series 8,
   * Oura). Optional, weil Garmin, WHOOP und Polar das Feld nicht fuellen und
   * ihre Konstruktionen sonst brechen wuerden. Der Absolutwert (rund 35-36 °C)
   * sagt fuer sich wenig — die Aussage ist die Abweichung von der eigenen Norm
   * (lib/alerts.ts, Handgelenk-Hinweis). Geschrieben seit der Sync-App, gelesen
   * bis zum 08.09.2026 nirgends: das Rendern fehlte.
   */
  handgelenkTempC?: number | null;
  /** Apples "Atmungsstoerungen" je Nacht (Watch Series 10, Schlafapnoe-Screening). */
  atemstoerungen?: number | null;
};

type Obj = Record<string, unknown>;
const istObj = (v: unknown): v is Obj => Boolean(v) && typeof v === "object" && !Array.isArray(v);

function zahl(quelle: Obj, keys: string[]): number | null {
  for (const k of keys) {
    const v = quelle[k];
    if (typeof v === "number" && Number.isFinite(v)) return v;
    if (typeof v === "string") {
      const n = Number(v);
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
}

const minuten = (sekunden: number | null): number | null =>
  sekunden == null ? null : Math.round(sekunden / 60);

/**
 * Liest den `dailySleepDTO`-Teil einer Garmin-Schlafantwort.
 * Gibt null zurueck, wenn ueberhaupt kein verwertbarer Wert dabei ist.
 */
export function parseSchlafDetail(payload: unknown): SchlafDetail | null {
  const dto = istObj(payload) ? payload.dailySleepDTO : null;
  if (!istObj(dto)) return null;

  // Der Score sitzt eine Ebene tiefer und heisst je nach Garmin-Version anders.
  const scores = istObj(dto.sleepScores) ? dto.sleepScores : null;
  const overall = scores && istObj(scores.overall) ? scores.overall : null;

  const detail: SchlafDetail = {
    tiefMin: minuten(zahl(dto, ["deepSleepSeconds"])),
    leichtMin: minuten(zahl(dto, ["lightSleepSeconds"])),
    remMin: minuten(zahl(dto, ["remSleepSeconds"])),
    wachMin: minuten(zahl(dto, ["awakeSleepSeconds", "awakeCountSeconds"])),
    score: overall ? zahl(overall, ["value", "score"]) : zahl(dto, ["sleepScore", "overallSleepScore"]),
    scoreLabel:
      overall && typeof overall.qualifierKey === "string"
        ? overall.qualifierKey
        : typeof dto.sleepQualityTypePK === "string"
          ? dto.sleepQualityTypePK
          : null,
    atmungProMin: zahl(dto, ["averageRespirationValue", "avgSleepRespirationValue"]),
    spo2Prozent: zahl(dto, ["averageSpO2Value", "averageSpO2"]),
    stressSchnitt: zahl(dto, ["avgSleepStress"]),
    unruhigeMomente: zahl(dto, ["restlessMomentsCount"]),
  };

  const hatWert = Object.values(detail).some((v) => v != null);
  if (!hatWert) {
    // Nichts erkannt: die tatsaechlich vorhandenen Feldnamen protokollieren,
    // damit sich das Mapping ohne Raten korrigieren laesst — genau so wurde
    // seinerzeit das HRV-Mapping gefunden.
    console.warn(`parseSchlafDetail: keine bekannten Felder. Vorhanden: ${Object.keys(dto).slice(0, 25).join(", ")}`);
    return null;
  }
  return detail;
}

/** Eine Zeile fuer den Coach-Kontext bzw. die Werkzeug-Antwort. */
/**
 * Der Schlafscore aus einem gespeicherten sleep_detail.
 *
 * WICHTIG — ZWEI FORMEN, UND NUR EINE STEHT IN DER DATENBANK.
 *
 * parseSchlafDetail() erwartet die ROHE Anbieter-Antwort
 * (dailySleepDTO.sleepScores.overall.value). Gespeichert wird aber das
 * ERGEBNIS dieses Parsers — in Produktion nachgesehen:
 *   {"score":92,"remMin":172,"tiefMin":112,"scoreLabel":"EXCELLENT",...}
 *
 * parseSchlafDetail auf diese Form loszulassen ergibt null: sie sucht
 * `sleepScore`/`overallSleepScore`, nicht `score`. Genau dieser Fehler war
 * schon einmal drin, und er faellt nicht auf — es fehlt einfach eine Zeile
 * im Bericht, ohne Fehlermeldung.
 *
 * Deshalb hier die gespeicherte Form ZUERST, die rohe als Rueckfall.
 */
export function schlafScoreAus(detail: unknown): { score: number; label: string | null } | null {
  if (!detail || typeof detail !== "object") return null;
  const d = detail as Record<string, unknown>;
  if (typeof d.score === "number" && Number.isFinite(d.score)) {
    return { score: Math.round(d.score), label: typeof d.scoreLabel === "string" ? d.scoreLabel : null };
  }
  // Rueckfall: eine rohe Anbieter-Antwort, falls sie doch einmal so
  // durchgereicht wird.
  const geparst = parseSchlafDetail(detail);
  if (geparst?.score != null) return { score: Math.round(geparst.score), label: geparst.scoreLabel };
  return null;
}

export function renderSchlafDetail(d: SchlafDetail | null): string {
  if (!d) return "";
  const teile: string[] = [];
  if (d.tiefMin != null) teile.push(`Tief ${d.tiefMin} Min`);
  if (d.remMin != null) teile.push(`REM ${d.remMin} Min`);
  if (d.leichtMin != null) teile.push(`Leicht ${d.leichtMin} Min`);
  if (d.wachMin != null) teile.push(`Wach ${d.wachMin} Min`);
  if (d.score != null) teile.push(`Score ${d.score}${d.scoreLabel ? ` (${d.scoreLabel.toLowerCase()})` : ""}`);
  if (d.atmungProMin != null) teile.push(`Atmung ${d.atmungProMin}/min`);
  if (d.spo2Prozent != null) teile.push(`SpO2 ${d.spo2Prozent}%`);
  if (d.unruhigeMomente != null) teile.push(`${d.unruhigeMomente} unruhige Momente`);
  if (d.handgelenkTempC != null) teile.push(`Handgelenk ${d.handgelenkTempC.toFixed(2)} °C`);
  if (d.atemstoerungen != null) teile.push(`${d.atemstoerungen} Atmungsstoerungen`);
  return teile.join(", ");
}

/**
 * Den GESPEICHERTEN Wert aus health_metrics.sleepDetail lesen.
 *
 * Nicht zu verwechseln mit parseSchlafDetail: das liest Garmins ROHE Antwort.
 * Hier steht schon eine SchlafDetail-Struktur in der jsonb-Spalte — geschrieben
 * von Garmin, WHOOP, Polar und Apple Health, alle mit denselben Feldnamen.
 *
 * Trotzdem geprueft statt gecastet: in einer jsonb-Spalte kann alles stehen,
 * auch Altbestand aus einer frueheren Fassung. Ein einzelnes unerwartetes Feld
 * darf hoechstens sich selbst kosten, nie die ganze Nacht — dieselbe Regel wie
 * beim Parser darueber.
 */
export function leseSchlafDetail(gespeichert: unknown): SchlafDetail | null {
  if (!istObj(gespeichert)) return null;
  const z = (k: string): number | null => {
    const v = gespeichert[k];
    return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
  };
  const d: SchlafDetail = {
    tiefMin: z("tiefMin"),
    leichtMin: z("leichtMin"),
    remMin: z("remMin"),
    wachMin: z("wachMin"),
    score: z("score"),
    scoreLabel: typeof gespeichert.scoreLabel === "string" ? gespeichert.scoreLabel : null,
    atmungProMin: z("atmungProMin"),
    spo2Prozent: z("spo2Prozent"),
    stressSchnitt: z("stressSchnitt"),
    unruhigeMomente: z("unruhigeMomente"),
  };
  // Nur ablegen, wenn vorhanden — die Nicht-Apple-Quellen kennen das Feld
  // nicht, und ein ausdrueckliches `null` saehe fuer sie wie ein Wert aus.
  const hand = z("handgelenkTempC");
  if (hand != null) d.handgelenkTempC = hand;
  const atem = z("atemstoerungen");
  if (atem != null) d.atemstoerungen = atem;
  // Ein Objekt, in dem KEIN einziges Feld lesbar war, ist kein Detail — sonst
  // stuende in der Anzeige eine Zeile mit lauter Gedankenstrichen.
  return Object.values(d).some((v) => v != null) ? d : null;
}
