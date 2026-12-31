// Was aus der Aufzeichnung EINER Einheit gelesen wird: ihre Kennung, die
// Selbsteinschaetzung auf der Uhr und die Zeilen fuer den Coach (Zonen, Runden,
// das Urteil der Uhr).
//
// Das Detail selbst (activities.garminDetail) schreiben andere: lib/garminFit.ts
// aus Garmins Aufzeichnung, lib/corosFit.ts und die Sync-App. Es aendert sich nach
// dem Training nie wieder, deshalb steht es an der Einheit und wird nie neu geholt.
//
// NICHT dabei: eine 80/20-Kontrolle. Die Zonenminuten tragen sie nicht: sie
// liegen nur je Zonennummer vor, und eine Aufteilung INNERHALB der Zone, die die
// Schwelle ueberspannt, ist daraus nicht rekonstruierbar.

import type { GarminActivityDetail, GarminRunde, GarminRundeMehr } from "@/db/schema";
import { formatTempo } from "./analyticsShaping";
import { frequenzText } from "./einheitDetail";
import { dauerText, rundenMass, rundeWerteText, schrittMittel, schrittText } from "./einheitWerte";
import { hoehenText } from "./hoehenmeter";
import { STARTWERTE } from "./startwerte";
import { classifySport } from "./trainingLoad";
import { temperaturDerEinheit } from "./wetterPlausibel";

const zahl = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/**
 * Garmins Aktivitaets-ID aus unserer externalId. Abgelegt wird sie als
 * `garmin-<id>` (lib/garminPushDaten.ts) — ohne das Praefix waere sie nicht
 * von einer Strava-ID unterscheidbar.
 */
export function garminAktivitaetsId(externalId: string | null | undefined): string | null {
  if (!externalId) return null;
  const roh = externalId.startsWith("garmin-") ? externalId.slice("garmin-".length) : externalId;
  return /^\d+$/.test(roh) ? roh : null;
}

/** Krafteinheit? */
export function istKraftEinheit(typ: string | null | undefined): boolean {
  const t = (typ ?? "").toLowerCase();
  return t.includes("strength") || t.includes("kraft") || t.includes("gym") || t.includes("weight");
}

/**
 * Selbsteinschaetzung von der Uhr.
 *
 * Nach einer Einheit fragt die Uhr optional "Wie war die Anstrengung?"
 * (Skala 1-10) und "Wie fuehltest du dich?" (fuenf Smileys). Bis zum 30.08. las
 * das niemand: RPE und Empfinden kamen ausschliesslich aus dem Chat
 * (log_training 'rate'). Dabei ist genau dieser Wert das dritte
 * Injury-Risk-Kriterium (Abschnitt 5.3) und speist den RPE-Trend in
 * lib/overload.ts.
 *
 * SKALEN: die Anstrengung kommt als 10-100 (angezeigte Skala x 10), das Gefuehl
 * als 0/25/50/75/100 fuer die fuenf Smileys. Ein Wert im Band 1-9 wird
 * unveraendert uebernommen. Fehlt die Eingabe, bleiben beide null — der
 * Normalfall.
 */
const GEFUEHL_LABELS: [number, string][] = [
  [88, "sehr stark"],
  [63, "stark"],
  [38, "normal"],
  [13, "schwach"],
  [0, "sehr schwach"],
];

export function leseSelbstEinschaetzung(roh: { rpe?: unknown; gefuehl?: unknown }): { rpe: number | null; gefuehl: string | null } {
  const rpeRoh = zahl(roh.rpe);
  let rpe: number | null = null;
  if (rpeRoh != null) {
    // 0 heisst "keine Angabe"; ab 10 ist es Garmins x10-Skala (10–100). Was danach
    // nicht in 1-10 liegt, ist ein fremdes Feld — lieber kein Wert als ein falscher.
    //
    // AB 10, NICHT UEBER 10: Garmins Rohwert 10 heisst RPE 1. Bis zum 15.11.2026
    // teilte die Zeile erst ueber 10, und ein "1" auf der Uhr wurde RPE 10 — bei acht
    // lockeren Einheiten in der Produktion (Puls 95–142). Der Coach hielt es den
    // Athleten als Fehleingabe vor ("10/10 passt nicht zu einem lockeren Tritt").
    // Eine 1–9 kommt von Garmin nie; als schon unskalierter Wert bleibt sie stehen.
    const skaliert = rpeRoh >= 10 ? rpeRoh / 10 : rpeRoh;
    if (skaliert >= 1 && skaliert <= 10) rpe = Math.round(skaliert);
  }
  const feelRoh = zahl(roh.gefuehl);
  let gefuehl: string | null = null;
  if (feelRoh != null && feelRoh >= 0 && feelRoh <= 100) {
    gefuehl = GEFUEHL_LABELS.find(([min]) => feelRoh >= min)?.[1] ?? null;
  }
  return { rpe, gefuehl };
}

/**
 * Eine Zeile fuer den Coach-Kontext: die Zonen-Aufteilung der letzten Einheit.
 *
 * ── WAS SIE SAGT, UND WAS NICHT ─────────────────────────────────────────
 * Hier stand frueher, die Zeile mache die 80/20-Regel pruefbar, und sie gab
 * dafuer einen Prozentwert aus (Z1+Z2 = locker). Beides ist gestrichen.
 *
 * Garmins Zonennummern kommen aus der Einteilung auf dem GERAET des Athleten.
 * Wir speichern davon nur die Nummer und die Minuten — die Grenzen standen
 * nirgends. Ob Garmins Z2/Z3-Grenze mit der ersten Schwelle zusammenfaellt,
 * auf die sich die 80/20-Regel bezieht, ist damit unbekannt. Unser eigenes
 * Zonenmodell rechnet in Prozent der LTHR und kommt fast sicher woanders raus.
 *
 * Ein zu niedrig gemeldeter Locker-Anteil haette einen korrekt polarisiert
 * trainierenden Athleten aufgefordert, noch lockerer zu laufen. Deshalb
 * stehen jetzt die MINUTEN und die GRENZEN da — Fakten, aus denen der Coach
 * bei Bedarf selbst schliessen kann — und kein Urteil.
 *
 * Bewusst NUR diese eine Zeile aus dem ganzen Detail. Alles Uebrige gehoert
 * in die Datenbank, auf /analytics und ins Live-Werkzeug, nicht in einen
 * Prompt, der bei JEDER Nachricht bezahlt wird.
 */
export function renderZonenZeile(
  detail: GarminActivityDetail | null | undefined,
  titel?: string | null,
  datum?: string | null,
): string {
  const zonen = detail?.zonenMinuten;
  if (!zonen?.length) return "";
  const gesamt = zonen.reduce((s, z) => s + z.minuten, 0);
  if (gesamt < 5) return "";
  // Mit Grenzen, wo sie vorliegen: eine bpm-Angabe kann nicht als
  // physiologische Schwelle missverstanden werden, eine Zonennummer schon.
  // Altbestand ohne Grenzen rendert weiterhin nur die Minuten.
  const teile = zonen.map((z) => {
    const bereich =
      z.von != null && z.bis != null
        ? ` ${z.von}-${z.bis}`
        : z.von != null
          ? ` ab ${z.von}`
          : "";
    return `Z${z.zone}${bereich} ${z.minuten}`;
  });
  const einheit = zonen.find((z) => z.einheit)?.einheit;
  // Das DATUM gehoert dazu, nicht nur der Titel: gerendert wird die neueste
  // Einheit MIT Detail, und das muss nicht die neueste Einheit sein. Schlaegt
  // der Detailabruf der tatsaechlich letzten Einheit fehl, beschriebe die
  // Zeile sonst eine aeltere als "letzte" — acht Zeichen gegen eine falsche
  // Zuordnung sind ein guter Tausch.
  const kennung = [datum, titel].filter(Boolean).join(", ");
  // KEIN abgeleiteter Locker-Anteil mehr — siehe der Kommentar oben.
  const zusatz = einheit ? ` ${einheit} (Garmins Geraeteeinteilung)` : " Min (Garmins Geraeteeinteilung, nicht LIT/HIT nach Abschnitt 2)";
  return `- Garmin-Zonen${kennung ? ` (${kennung})` : ""}: ${teile.join(", ")}${zusatz}`;
}

/**
 * Garmins EIGENE Beurteilung der letzten Einheit, plus die zwei Zahlen, die
 * ein scheinbar schlechtes Tempo erklaeren.
 *
 * WARUM DAS DAZUGEHOERT: Der Trainingseffekt ist Garmins Urteil ueber genau
 * diese Einheit, gerechnet aus der Rohaufzeichnung der Uhr — dieselbe Klasse
 * wie der Trainingsstatus, den der System-Prompt bereits ueber unsere eigene
 * Schaetzung stellt. Er trennt ausserdem einen Intervall- von einem Dauerlauf
 * (anaerober Anteil), was aus Distanz und Dauer allein nicht hervorgeht.
 * Hoehenmeter und Hitze sind die haeufigsten Gruende, warum eine Einheit
 * langsamer war als geplant — ohne sie liest der Coach ein Formtief in etwas
 * hinein, das schlicht ein Berg bei 31 Grad war.
 *
 * Bewusst EINE Zeile und nur fuer die neueste Einheit: jede Zeile hier wird
 * bei jeder Nachricht bezahlt. Runden, Kalorien und Kraftsaetze bleiben
 * draussen — die holt das Live-Werkzeug auf Nachfrage.
 */
export function renderEinheitUrteil(
  detail: GarminActivityDetail | null | undefined,
  /** Datum, Typ und Titel, wo sie da sind: das Wetter gilt nicht unter Dach (lib/wetterPlausibel.ts). */
  einheit: { date?: string | null; type?: string | null; title?: string | null } = {},
): string {
  if (!detail) return "";
  const teile: string[] = [];
  const te = detail.trainingseffektAerob;
  const teAn = detail.trainingseffektAnaerob;
  // Garmins Skala ist 1.0-5.0; 0 heisst "nicht bewertet", nicht "keine Wirkung".
  if (te != null && te > 0) {
    teile.push(`Trainingseffekt aerob ${te.toFixed(1)}/5`);
    if (teAn != null && teAn > 0) teile.push(`anaerob ${teAn.toFixed(1)}/5`);
  }
  if (detail.maxHr != null) teile.push(`Max-Puls ${detail.maxHr} bpm`);
  const hoehe = hoehenText({ type: einheit.type ?? "", title: einheit.title, garminDetail: detail });
  if (hoehe) teile.push(hoehe);
  // Wetter nur, wenn es die Einheit wirklich beeinflusst hat.
  const t = temperaturDerEinheit({ ...einheit, garminDetail: detail });
  if (t != null && (t >= 25 || t <= 2)) teile.push(`${t}°C`);
  return teile.length ? `- Urteil der Uhr zur letzten Einheit: ${teile.join(", ")}` : "";
}

/**
 * Die Runden einer Einheit als EINE Prompt-Zeile — fuer die Bewertung nach
 * dem Training.
 *
 * Genau dafuer werden die Runden geholt ("der Soll-Ist-Abgleich einer
 * Intervall-Einheit", siehe fetchGarminActivityDetail), aber sie erreichten
 * bis zum 30.08. keinen einzigen Prompt: der Coach bewertete ein
 * Intervalltraining, ohne die Intervalle je zu sehen — ob die 6x800 getroffen
 * wurden, stand nur in der Datenbank.
 *
 * Tempo ueber formatTempo, weil die Einheit an der Sportart haengt (die
 * 55-km/h-Lehre: eine Rad-Pace in min/km liest niemand richtig). Eine
 * einzelne Runde traegt nichts (das ist die Gesamtzeit).
 *
 * Bis zum 24.12.2026 standen hier hoechstens 16 Runden und dahinter
 * "(+66 weitere)". Der Coach urteilte damit ueber ein Training mit 3x 13x 30/15
 * nach den ersten acht Wiederholungen ("zu schnell angezogen") und sah die
 * zweite und dritte Serie nicht. Bei einem Marathon endete sein Bild bei Kilometer 16.
 */
const RUNDEN_EINZELN = 30;
const RUNDENART = { aufwaermen: "Aufwärmen", belastung: "Belastung", pause: "Pause", cooldown: "Cool-down" } as const;
/** Wer ausdruecklich nach den Runden fragt, bekommt die ganze Liste, solange sie lesbar bleibt. */
export const RUNDEN_AUF_ANFRAGE = 100;

/** `mitAllem`: je Runde auch Laufdynamik, Atmung, Maximalwerte ... (rundenMehr, lib/einheitWerte.ts). */
export function renderRunden(detail: GarminActivityDetail | null | undefined, typ?: string | null, einzelnBis = RUNDEN_EINZELN, mitAllem = false): string {
  const runden = detail?.runden ?? [];
  if (runden.length < 2) return "";
  const mehr = (mitAllem && detail?.rundenMehr) || [];
  const gerafft = runden.length > einzelnBis ? rundenGerafft(runden, typ ?? "", mehr) : null;
  if (gerafft) return `- Runden: ${gerafft}`;
  const rest = runden.length > einzelnBis ? ` (+${runden.length - einzelnBis} weitere, hier nicht gezeigt)` : "";
  const zeile = (r: GarminRunde, i: number) => {
    const dazu = rundeWerteText(mehr[i], typ ?? "");
    return `${i + 1}. ${rundeText(r, typ ?? "")}${dazu ? ` (${dazu})` : ""}`;
  };
  return `- Runden: ${runden.slice(0, einzelnBis).map(zeile).join(" | ")}${rest}`;
}

const gemessen = (x: number | null | undefined): x is number => x != null && x > 0;

function rundeText(r: GarminRunde, typ: string): string {
  return [
    r.art ? RUNDENART[r.art] : "",
    // Ab ~950 m als Kilometer: "1.00 km" liest sich besser als "1003 m",
    // waehrend ein 400er-Intervall als "400 m" stehen bleibt.
    gemessen(r.distanzM) ? (r.distanzM >= 950 ? `${(r.distanzM / 1000).toFixed(2)} km` : `${Math.round(r.distanzM)} m`) : "",
    gemessen(r.sekunden) ? dauerText(r.sekunden) : "",
    gemessen(r.paceMinProKm) ? formatTempo(r.paceMinProKm, typ) : "",
    gemessen(r.watt) && classifySport(typ) === "ride" ? `${Math.round(r.watt)} W` : "",
    gemessen(r.puls) ? `${Math.round(r.puls)} bpm` : "",
    gemessen(r.frequenz) ? frequenzText(r.frequenz, typ) : "",
  ]
    .filter(Boolean)
    .join(", ");
}

/** Der Schnitt mehrerer Runden, nach Zeit gewichtet. Eine Groesse zaehlt nur, wenn die meisten Runden sie tragen. */
function schnittText(runden: GarminRunde[], typ: string): string {
  const mittel = (wert: (r: GarminRunde) => number | undefined): number | undefined => {
    const paare = runden.flatMap((r) => {
      const w = wert(r);
      return gemessen(w) && gemessen(r.sekunden) ? [[w, r.sekunden]] : [];
    });
    if (paare.length * 2 <= runden.length) return undefined;
    return paare.reduce((s, [w, sek]) => s + w * sek, 0) / paare.reduce((s, [, sek]) => s + sek, 0);
  };
  const kmProMin = mittel((r) => (gemessen(r.paceMinProKm) ? 1 / r.paceMinProKm : undefined));
  return rundeText(
    { paceMinProKm: kmProMin && 1 / kmProMin, watt: mittel((r) => r.watt), puls: mittel((r) => r.puls), frequenz: mittel((r) => r.frequenz) },
    typ,
  );
}

/** Runden gleicher Dauer oder Strecke zusammen (39x 0:30, 38x 0:15), mit Verlauf. null, wenn kein Muster da ist. */
function rundenGerafft(alle: GarminRunde[], typ: string, mehr: GarminRundeMehr[] = []): string | null {
  // Von Hand gedrueckt oder per GPS gemessen sitzt keine Runde ganz genau.
  const gleich = (a: number | undefined, b: number | undefined, spiel: number) =>
    gemessen(a) && gemessen(b) && Math.abs(a - b) <= Math.max(spiel, a * 0.02);
  // Unter fuenf Sekunden war es ein doppelter Druck auf die Rundentaste.
  let offen = alle.map((r, i) => ({ r, nr: i + 1 })).filter(({ r }) => !gemessen(r.sekunden) || r.sekunden >= 5);
  const gruppen: { mass: number | null; text: (name: string) => string }[] = [];
  const mass = rundenMass(alle, typ);
  let zusammen = 0;
  while (gruppen.length < 4) {
    let beste: typeof offen = [];
    let feld: "sekunden" | "distanzM" = "sekunden";
    for (const { r } of offen) {
      const zeit = offen.filter((x) => gleich(r.sekunden, x.r.sekunden, 1));
      const weg = offen.filter((x) => gleich(r.distanzM, x.r.distanzM, 2));
      if (zeit.length > beste.length) [beste, feld] = [zeit, "sekunden"];
      if (weg.length > beste.length) [beste, feld] = [weg, "distanzM"];
    }
    if (beste.length < 3) break;
    const gruppe = beste.map((x) => x.r);
    const laenge = gruppe.map((r) => r[feld] ?? 0).sort((a, b) => a - b)[Math.floor(gruppe.length / 2)];
    const schnitt = schnittText(gruppe, typ);
    const art = gruppe.every((r) => r.art === gruppe[0].art) ? gruppe[0].art : undefined;
    const technik = (g: typeof beste) => schrittText(schrittMittel(g.map((x) => mehr[x.nr - 1])));
    const drittel = Math.round(gruppe.length / 3);
    const verlauf = [beste.slice(0, drittel), beste.slice(drittel, -drittel), beste.slice(-drittel)].map((g) =>
      [schnittText(g.map((x) => x.r), typ), technik(g)].filter(Boolean).join(", "),
    );
    const kopf = `${gruppe.length}x ${rundeText({ art, [feld]: laenge }, typ)}`;
    const rest =
      (schnitt ? `: Ø ${schnitt}${spanne(gruppe, typ)}` : "") +
      (technik(beste) ? `, ${technik(beste)}` : "") +
      (schnitt && gruppe.length >= 6 ? `, erstes bis letztes Drittel ${verlauf.join(" → ")}` : "");
    gruppen.push({ mass: art ? null : gruppe.reduce((s, r) => s + mass(r), 0) / gruppe.length, text: (name) => kopf + name + rest });
    zusammen += gruppe.length;
    offen = offen.filter((x) => !beste.includes(x));
  }
  if (zusammen * 2 < alle.length) return null;
  // Ohne Kennzeichnung der Uhr zaehlte das Modell die Pausen zu den schnellen Runden (Probe vom 24.12.2026).
  const schnellste = Math.max(0, ...gruppen.map((x) => x.mass ?? 0));
  const schnell = (m: number) => m * STARTWERTE.messen.wechselFaktor > schnellste;
  const beides = schnellste > 0 && gruppen.some((x) => x.mass != null && !schnell(x.mass));
  const teile = gruppen.map((x) => x.text(!beides || x.mass == null ? "" : schnell(x.mass) ? " (die schnellen)" : " (die langsamen dazwischen)"));
  const lange = new Set([...offen].sort((a, b) => (b.r.sekunden ?? 0) - (a.r.sekunden ?? 0)).slice(0, 6));
  if (offen.length) {
    const rest = offen.length > lange.size ? `; dazu ${offen.length - lange.size} kürzere` : "";
    teile.push(`einzeln: ${offen.filter((x) => lange.has(x)).map((x) => `Nr. ${x.nr} ${rundeText(x.r, typ)}`).join("; ")}${rest}`);
  }
  return `${alle.length}, gleich lange zusammengefasst: ${teile.join(" | ")}`;
}

/** Die schnellste und die langsamste Runde einer Gruppe, beim Rad mit Leistungsmesser die Watt. */
function spanne(runden: GarminRunde[], typ: string): string {
  for (const feld of ["watt", "paceMinProKm"] as const) {
    const werte = runden.map((r) => r[feld]).filter(gemessen);
    if (werte.length < 2) continue;
    const [von, bis] = [Math.min(...werte), Math.max(...werte)].map((w) => rundeText({ [feld]: w }, typ));
    if (von && von !== bis) return ` (${von} bis ${bis})`;
  }
  return "";
}
