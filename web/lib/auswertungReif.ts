/**
 * Ist eine Einheit vollstaendig genug, um sie auszuwerten? (R-132, 23.12.2026)
 *
 * ── DER ANLASS ──────────────────────────────────────────────────────────────
 * Dieselbe Einheit kommt oft aus zwei Quellen, Minuten auseinander. Der Coach
 * schrieb, sobald die erste da war — ohne Runden, ohne Watt oder mit der Dauer
 * eines Stummels —, und die zweite bekam nur noch die Notiz der ersten.
 *
 * ── DIE REGEL ───────────────────────────────────────────────────────────────
 * Reif ist eine Einheit, wenn EINES davon gilt:
 *   vollstaendig  jede Quelle, die solche Einheiten bei diesem Athleten
 *                 ueblicherweise liefert, ist da
 *   ruhe          seit `ruheMin` kam nichts mehr zu ihr
 *   hoechstens    `hoechstensMin` seit der ersten Aufzeichnung sind um
 *   fenster       sie faellt sonst aus dem Rueckblick und bekaeme nie eine
 *                 Rueckmeldung
 *
 * "Ueblicherweise" sagt der Verlauf, nicht die Verbindung: ein WHOOP, das nur
 * den Schlaf liefert, oder ein Konto, das niemand mehr fuettert, haelt nichts
 * auf. Wer nur eine Quelle hat, wartet nie. Auf Strava wartet nie jemand: der
 * Coach sieht dessen Einheiten nicht (lib/stravaGrenze.ts).
 *
 * Rein, ohne Datenbank. Der Ablauf dazu: lib/auswertungReifAblauf.ts.
 */
import type { SportFamilie } from "./sportFamilie";
import { istZusatzQuelle, MANUAL_SOURCE } from "./sourcePriority";
import { STARTWERTE } from "./startwerte";

/** Anbieter (connections.provider), von denen Einheiten kommen koennen. Oura liefert nur Gesundheitswerte. */
export const EINHEITEN_ANBIETER: readonly string[] = [
  "garmin",
  "whoop",
  "polar",
  "suunto",
  "wahoo",
  "coros",
  "google_health",
  "zwift",
  "mywhoosh",
  "apple_health",
  "health_connect",
];

/** activities.source ("Apple Health") → connections.provider ("apple_health"). */
export function anbieterDerQuelle(quelle: string): string {
  return quelle.trim().toLowerCase().replace(/\s+/g, "_");
}

/** Eine Einheit aus der Vergangenheit, Dubletten schon zusammengefasst. */
export type FruehereEinheit = { familie: SportFamilie | null; drinnen: boolean; quellen: readonly string[] };

/**
 * Welche verbundenen Quellen bei einer solchen Einheit dabei sein sollten.
 *
 * Gemessen an den letzten Einheiten derselben Sportart, drinnen und draussen
 * getrennt: Zwift gehoert zur Rolle, nicht zur Ausfahrt. Gibt es davon zu wenige,
 * zaehlen alle Einheiten — ohne die Indoor-Plattformen, die von den uebrigen
 * nichts wissen. Ohne Verlauf wird nichts erwartet.
 *
 * @param verlauf juengste zuerst, ohne die Einheit, um die es geht.
 */
export function erwarteteAnbieter(p: {
  verbunden: readonly string[];
  familie: SportFamilie | null;
  drinnen: boolean;
  verlauf: readonly FruehereEinheit[];
}): string[] {
  const { gewohnheitEinheiten, gewohnheitMinEinheiten, gewohnheitAnteil } = STARTWERTE.auswertung;
  // Von Hand Eingetragenes sagt nichts darueber, was die Geraete liefern.
  const gemessen = p.verlauf.filter((e) => e.quellen.some((q) => q !== MANUAL_SOURCE));
  const gleiche = gemessen.filter((e) => e.familie === p.familie && e.drinnen === p.drinnen);
  const genug = gleiche.length >= gewohnheitMinEinheiten;
  const basis = (genug ? gleiche : gemessen).slice(0, gewohnheitEinheiten);
  if (basis.length < gewohnheitMinEinheiten) return [];
  return p.verbunden.filter((anbieter) => {
    const dabei = basis.filter((e) => e.quellen.some((q) => anbieterDerQuelle(q) === anbieter && (genug || !istZusatzQuelle(q))));
    return dabei.length / basis.length >= gewohnheitAnteil;
  });
}

export type Eingetroffen = {
  quelle: string;
  /** Wann die Zeile bei uns angelegt wurde (activities.created_at — ein Update setzt es nie neu). */
  eingetroffen: Date;
  /** Wann zuletzt etwas dazukam, etwa die Aufzeichnung zur Garmin-Einheit (garmin_detail_at). */
  ergaenzt?: Date | null;
};

export type Reife = {
  reif: boolean;
  grund: "vollstaendig" | "ruhe" | "hoechstens" | "fenster" | "wartet";
  /** Anbieter, auf die noch gewartet wird. */
  fehlt: string[];
};

/**
 * Steckt in der Aufzeichnung ueberhaupt etwas zum Auswerten? (R-153, 23.12.2026)
 *
 * Der Anlass: zu einer Aufzeichnung mit 0 km und 0 Minuten schrieb der Coach eine
 * Rueckmeldung, als waere trainiert worden. Unter `mindestMin` Minuten, oder ohne
 * Distanz UND ohne Puls, kommt keine Nachricht. Gefragt wird die ganze Einheit:
 * der Stummel aus der einen Quelle zaehlt, sobald die andere ihn fuellt.
 */
export function hatGehalt(gruppe: readonly { durationMin: number; distanceKm: number; avgHr: number | null }[]): boolean {
  return istTraining(gruppe) && gruppe.some((a) => a.distanceKm > 0 || (a.avgHr ?? 0) > 0);
}

/**
 * Fand hier ueberhaupt ein Training statt? Dafuer reicht die Dauer: eine von Hand eingetragene
 * Krafteinheit hat weder Weg noch Puls und ist trotzdem die geplante Kraft. Mit `hatGehalt`
 * stand sie bis zum 23.12.2026 in der Tageszuordnung als «Noch ohne Aufzeichnung».
 */
export function istTraining(gruppe: readonly { durationMin: number }[]): boolean {
  return gruppe.some((a) => a.durationMin >= STARTWERTE.auswertung.mindestMin);
}

/** Der Hintergrund-Lauf kommt alle 10 Minuten; so viel muss bis zum Fensterrand bleiben. */
const TAKT_MIN = 10;

export function auswertungReif(p: {
  gruppe: readonly Eingetroffen[];
  erwartet: readonly string[];
  /** Ortstag der Einheit, "YYYY-MM-DD". */
  datum: string;
  /** So viele Tage schaut die Rueckmeldung zurueck (getUncoachedRecentActivities). */
  fensterTage: number;
  jetzt: Date;
}): Reife {
  const { ruheMin, hoechstensMin } = STARTWERTE.auswertung;
  const da = new Set(p.gruppe.map((a) => anbieterDerQuelle(a.quelle)));
  const fehlt = p.erwartet.filter((anbieter) => !da.has(anbieter));
  if (fehlt.length === 0) return { reif: true, grund: "vollstaendig", fehlt };

  const jetzt = p.jetzt.getTime();
  const angelegt = p.gruppe.map((a) => a.eingetroffen.getTime());
  const zuletzt = Math.max(...angelegt, ...p.gruppe.map((a) => a.ergaenzt?.getTime() ?? 0));
  if (jetzt - zuletzt >= ruheMin * 60_000) return { reif: true, grund: "ruhe", fehlt };
  if (jetzt - Math.min(...angelegt) >= hoechstensMin * 60_000) return { reif: true, grund: "hoechstens", fehlt };

  // Der Rueckblick rechnet in UTC-Tagen. Kurz vor dem Rand wird nicht mehr
  // gewartet: um Mitternacht waere die Einheit weg.
  const spaetestens = new Date(jetzt + (hoechstensMin + TAKT_MIN) * 60_000);
  spaetestens.setUTCDate(spaetestens.getUTCDate() - p.fensterTage);
  if (p.datum < spaetestens.toISOString().slice(0, 10)) return { reif: true, grund: "fenster", fehlt };

  return { reif: false, grund: "wartet", fehlt };
}
