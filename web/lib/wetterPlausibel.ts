/**
 * Das Wetter einer Einheit, so wie man es glauben darf — die EINE Stelle, ueber
 * die jeder Leser an activities.garmin_detail.wetter geht.
 *
 * ── DER ANLASS (23.12.2026) ─────────────────────────────────────────────────
 * Der Passwort-Weg zu Garmin (bis Januar 2027) lieferte die Temperatur immer in Fahrenheit.
 * Bis zum 23.12.2026 rechnete `celsius()` (lib/garminActivityDetail.ts) nur Werte
 * ueber 40 um (bis zum 19.09.2026 nur ueber 45). Im Sommer fiel das nicht auf:
 * was gespeichert wurde, war schon umgerechnet. Im Dezember liegen die Rohwerte
 * unter der Grenze, und in der Datenbank standen «26 bis 39 °C» fuer Einheiten
 * bei −3 bis +4 °C. Der Coach schob den hohen Puls auf die Hitze, und die
 * Trinkmenge rechnete mit einem Sommertag.
 *
 * Was dieser Weg danach noch schrieb, traegt die Marke `einheit: "C"`. Die
 * Zeilen davor bleiben, wie sie sind (nichts in Produktion ohne Auftrag); hier
 * werden sie beim Lesen gedeutet.
 *
 * ── WORAN MAN EINE ALTE ZEILE ERKENNT ───────────────────────────────────────
 * An der Startzeit im selben Detail: der alte Weg uebernahm Garmins
 * «2026-12-05T08:28:54.0», der offizielle schreibt unsere Ortszeit
 * «2026-12-05 08:28:54». Der offizielle Weg (lib/garminFit.ts) liefert echte °C
 * und wird nie angefasst — auch nicht, wenn jemand im Dezember bei 28 °C auf
 * Teneriffa trainiert. Eine Ausnahme mit Enddatum: kam zu einer alten Zeile
 * nachtraeglich die offizielle Datei ohne Wetter, blieb das alte Wetter neben der
 * neuen Startzeit stehen. Bis MISCHZEILEN_BIS wird deshalb auch dort aussortiert,
 * was im Monat nicht sein kann; seither bereinigt lib/garminPush.ts beim Schreiben
 * (`uebernommenesWetter`).
 *
 * In einer alten Zeile kann eine Zahl nur zweierlei sein: umgerechnete °C (dann
 * ist sie mindestens 5) oder ein roher Fahrenheit-Wert (dann hoechstens 45). Ist
 * sie als °C in diesem Monat unmoeglich, bleibt nur Fahrenheit, und sie wird
 * umgerechnet. Passt auch das nicht, gibt es keinen Wert: keiner ist ehrlicher
 * als ein geratener.
 *
 * Rein, ohne Datenbank: auch die Einheiten-Karte im Browser liest hierueber.
 */
import type { GarminActivityDetail, GarminWetter } from "@/db/schema";
import { STARTWERTE } from "./startwerte";

/** Was gespeichert ist. `einheit` traegt nur, wer sicher °C geschrieben hat. */
export type GespeichertesWetter = GarminWetter & { einheit?: "C" };

/** Kleiner kann ein von `celsius()` umgerechneter Wert nicht sein: 41 °F sind 5 °C. */
const KLEINSTER_UMGERECHNET = 5;

/** Garmins eigene Startzeit («2026-12-05T08:28:54.0»), ohne Zone — nur der alte Weg legte sie so ab. */
const ALTE_STARTZEIT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/;

/** Einheiten bis zu diesem Tag koennen altes Wetter neben einer offiziellen Startzeit tragen. */
const MISCHZEILEN_BIS = "2026-12-31";

export function fahrenheitZuCelsius(f: number): number {
  return Math.round(((f - 32) * 5) / 9);
}

/**
 * Einheit unter Dach? Dann sagt das Wetter draussen nichts ueber sie.
 *
 * Bis zum 23.12.2026 stand das Muster nur in lib/sync.ts und traf mit «halle»
 * auch «Challenge» und mit «rolle» auch «Rollerski».
 */
export function istDrinnen(...hinweise: (string | null | undefined)[]): boolean {
  const text = hinweise.filter(Boolean).join(" ");
  return /indoor|virtual|zwift|whoosh|laufband|treadmill|(?<!c)halle|(?<![a-zäöüß])(?:rolle|rolle?n?(?:trainer|training|fahrt|einheit|intervalle?))(?![a-zäöüß])/i.test(text);
}

function imMonat(tempC: number, datum: string): boolean {
  const monat = Number(datum.slice(5, 7));
  const band = STARTWERTE.auswertung.temperaturMonat[monat - 1];
  // Ohne lesbares Datum laesst sich nichts beurteilen: dann gilt die Zahl.
  return !band || (tempC >= band[0] && tempC <= band[1]);
}

const WINTER = [12, 1, 2];

/**
 * Eine gespeicherte Temperatur in °C, oder null.
 *
 * herkunft "sicher" = geschrieben in °C, "alt" = alter Garmin-Weg ohne Marke,
 * "unbekannt" = nicht zu erkennen (dann nur aussortieren, nie umrechnen).
 */
export function deuteTemperatur(
  wert: number | null | undefined,
  datum: string,
  herkunft: "sicher" | "alt" | "unbekannt",
): number | null {
  if (typeof wert !== "number" || !Number.isFinite(wert)) return null;
  if (herkunft === "sicher") return wert;
  const istCelsiusMoeglich = imMonat(wert, datum) && (herkunft === "unbekannt" || wert >= KLEINSTER_UMGERECHNET);
  // Eine alte Zeile mit «14» aus dem Dezember ist ein sehr milder Tag oder −10 °C (14 °F). Beides
  // ist selten und nicht zu trennen, also kein Wert. Darunter ist der milde Tag viel wahrscheinlicher.
  const imWinter = WINTER.includes(Number(datum.slice(5, 7)));
  if (herkunft === "alt" && istCelsiusMoeglich && imWinter && wert >= STARTWERTE.auswertung.temperaturZweifelAb) return null;
  if (istCelsiusMoeglich) return wert;
  if (herkunft === "unbekannt") return null;
  const umgerechnet = fahrenheitZuCelsius(wert);
  return imMonat(umgerechnet, datum) ? umgerechnet : null;
}

export type EinheitMitWetter = {
  /** Ortstag "YYYY-MM-DD". Fehlt er, zaehlt der Tag der Startzeit im Detail. */
  date?: string | null;
  type?: string | null;
  title?: string | null;
  garminDetail?: Pick<GarminActivityDetail, "wetter" | "startZeit" | "quelle"> | null;
};

/**
 * Das Wetter der Einheit in °C. null: keines da, unter Dach oder nichts Glaubhaftes.
 * Faellt nur die Temperatur weg, bleiben Wind und Feuchte stehen.
 */
export function wetterDerEinheit(a: EinheitMitWetter): GarminWetter | null {
  const detail = a.garminDetail;
  const roh = detail?.wetter as GespeichertesWetter | null | undefined;
  if (!detail || !roh || istDrinnen(a.type, a.title)) return null;

  const start = detail.startZeit ?? "";
  const datum = a.date ?? start.slice(0, 10);
  const herkunft =
    roh.einheit === "C" || detail.quelle
      ? "sicher"
      : ALTE_STARTZEIT.test(start)
        ? "alt"
        : start && datum > MISCHZEILEN_BIS
          ? "sicher"
          : "unbekannt";

  const wetter: GarminWetter = {};
  const temp = deuteTemperatur(roh.tempC, datum, herkunft);
  if (temp != null) wetter.tempC = temp;
  const gefuehlt = deuteTemperatur(roh.gefuehltC, datum, herkunft);
  if (gefuehlt != null) wetter.gefuehltC = gefuehlt;
  if (roh.wind) wetter.wind = roh.wind;
  if (typeof roh.feuchte === "number" && Number.isFinite(roh.feuchte)) wetter.feuchte = roh.feuchte;
  return Object.keys(wetter).length > 0 ? wetter : null;
}

/**
 * Das Wetter einer bestehenden Zeile, wenn eine neue Aufzeichnung ohne eigenes
 * Wetter sie ueberschreibt: gedeutet, SOLANGE die alte Startzeit noch danebensteht,
 * und mit Marke, damit es danach niemand noch einmal deutet.
 */
export function uebernommenesWetter(a: { date?: string | null; garminDetail?: EinheitMitWetter["garminDetail"] }): GespeichertesWetter | undefined {
  const wetter = wetterDerEinheit({ date: a.date, garminDetail: a.garminDetail });
  return wetter ? { ...wetter, einheit: "C" } : undefined;
}

/** Nur die Temperatur, in °C. */
export function temperaturDerEinheit(a: EinheitMitWetter): number | null {
  return wetterDerEinheit(a)?.tempC ?? null;
}

/**
 * Die Temperatur der juengsten Einheit draussen — als Anhaltspunkt fuer die
 * naechste (Trinkmenge, lib/nutritionRules.ts).
 *
 * Hoechstens zwei Wochen zurueck: bis zum 23.12.2026 gab es keine Grenze, und
 * wer nach dem Sommer nur noch drinnen fuhr, bekam im Winter die Hitze vom August.
 */
export function letzteTemperatur(einheiten: (EinheitMitWetter & { date: string })[], heute: string): number | null {
  const grenze = Date.parse(`${heute}T00:00:00Z`) - STARTWERTE.auswertung.temperaturTage * 86_400_000;
  let beste: { date: string; temp: number } | null = null;
  for (const a of einheiten) {
    if (a.date > heute || Date.parse(`${a.date}T00:00:00Z`) < grenze) continue;
    if (beste && a.date <= beste.date) continue;
    const temp = temperaturDerEinheit(a);
    if (temp != null) beste = { date: a.date, temp };
  }
  return beste?.temp ?? null;
}
