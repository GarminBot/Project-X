// Alle Messwerte einer Einheit als Text: Schrittfrequenz, Laufdynamik, Atmung,
// Leistung, Pedalwerte, Schwimmzuege, Gehpausen ... Gelesen werden sie in
// lib/fitWerte.ts (Uhr-Datei) und lib/healthkit (Apple Health, Health Connect).
//
// ── WER WAS BEKOMMT (Fynn, 24.12.2026) ─────────────────────────────────────
// "der coach soll alles sehen ... bzw der coach soll es holen koennen, wenn ich
// nachfrage oder wenn der coach selber denkt, er muss nachsehen."
//
//   Nachricht nach dem Training   alles (werteZeilen): dort kann er nichts nachsehen.
//   Chat                          eine kurze Zeile zur neuesten Einheit (werteKurz),
//                                 denn die bezahlt jede Nachricht. Den Rest holt er
//                                 mit dem Werkzeug: jede Einheit, je Runde, im
//                                 Verlauf und ueber Wochen (lib/garminLesen.ts).
//
// Messwerte, kein Urteil. Ausser der Kadenz (lib/execution.ts) belegt das
// Dokument fuer keinen dieser Werte ein Soll. Deshalb steht OHNE_SOLL dabei, und
// der Massstab sind seine eigenen Einheiten (vergleichText, entwicklungText).
//
// Rein.

import type { GarminActivityDetail, GarminKraftSatz, GarminRunde, GarminRundeMehr, WorkoutVerlauf } from "@/db/schema";
import { formatTempo } from "./analyticsShaping";
import { frequenzName, frequenzText } from "./einheitDetail";
import { hmBereich } from "./hoehenmeter";
import { istPistentag } from "./pistentag";
import { STARTWERTE } from "./startwerte";
import { classifySport } from "./trainingLoad";
import { wetterDerEinheit } from "./wetterPlausibel";

export type WerteEinheit = {
  type: string;
  /** Tag und Titel braucht nur das Wetter: unter Dach gilt keines. */
  date?: string | null;
  title?: string | null;
  calories?: number | null;
  avgWatts?: number | null;
  normalizedWatts?: number | null;
  maxWatts?: number | null;
  /** false = Strava hat die Watt geschaetzt, es gab keinen Leistungsmesser. */
  deviceWatts?: boolean | null;
  elevationGainM?: number | null;
  elevationLossM?: number | null;
  garminDetail?: GarminActivityDetail | null;
};

/** Eine Einheit, die sich mit anderen vergleichen laesst. */
export type VergleichsEinheit = WerteEinheit & { date: string; distanceKm: number; durationMin: number; avgHr?: number | null; avgPaceMinPerKm?: number | null };

export const OHNE_SOLL =
  "Für Bodenkontakt, Schrittlänge, vertikale Bewegung, Links-rechts-Verteilung und Atmung gibt es kein Soll: nenn sie, wenn sie etwas erklären, und vergleich sie nur mit seinen eigenen, ähnlich schnellen Einheiten.";

const runde = (v: number, stellen: number): number => Math.round(v * 10 ** stellen) / 10 ** stellen;
const summe = (werte: number[]): number => werte.reduce((s, x) => s + x, 0);

/** Der Schnitt, gerundet. Nichts, wenn nicht die meisten den Wert tragen. */
function schnitt(werte: (number | null | undefined)[], stellen = 0): number | undefined {
  const da = werte.filter((x): x is number => x != null);
  return da.length * 2 > werte.length ? runde(summe(da) / da.length, stellen) : undefined;
}

/** 65 -> "1:05", 3725 -> "1:02:05". */
export function dauerText(sekunden: number): string {
  const s = Math.round(sekunden);
  const zwei = (n: number) => String(n).padStart(2, "0");
  return s >= 3600 ? `${Math.floor(s / 3600)}:${zwei(Math.floor((s % 3600) / 60))}:${zwei(s % 60)}` : `${Math.floor(s / 60)}:${zwei(s % 60)}`;
}

const kmText = (m: number) => (m >= 950 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m)} m`);
/** "links 49.6 %, rechts 50.4 %" */
const seiten = (links: number) => `links ${links} %, rechts ${runde(100 - links, 1)} %`;

// ── EIN WERT, EIN NAME ──────────────────────────────────────────────────────
//
// Dieselben Groessen stehen in der ganzen Einheit, je Runde, im Verlauf und in
// der Entwicklung ueber Wochen. Hier heissen sie ueberall gleich.

type Schritt = Pick<GarminRundeMehr, "bodenkontaktMs" | "bodenkontaktLinksPct" | "schrittlaengeM" | "vertikaleBewegungCm" | "vertikalesVerhaeltnisPct">;

export function schrittText(w: Schritt): string {
  return [
    w.bodenkontaktMs != null ? `Bodenkontakt ${w.bodenkontaktMs} ms${w.bodenkontaktLinksPct != null ? ` (${seiten(w.bodenkontaktLinksPct)})` : ""}` : "",
    w.schrittlaengeM != null ? `Schrittlänge ${w.schrittlaengeM.toFixed(2)} m` : "",
    w.vertikaleBewegungCm != null
      ? `vertikale Bewegung ${w.vertikaleBewegungCm} cm${w.vertikalesVerhaeltnisPct != null ? ` (${w.vertikalesVerhaeltnisPct} % der Schrittlänge)` : ""}`
      : "",
  ]
    .filter(Boolean)
    .join(", ");
}

/** Die Schrittwerte mehrerer Runden oder Einheiten im Schnitt. */
export function schrittMittel(liste: (Schritt | null | undefined)[]): Schritt {
  return {
    bodenkontaktMs: schnitt(liste.map((x) => x?.bodenkontaktMs)),
    bodenkontaktLinksPct: schnitt(liste.map((x) => x?.bodenkontaktLinksPct), 1),
    schrittlaengeM: schnitt(liste.map((x) => x?.schrittlaengeM), 2),
    vertikaleBewegungCm: schnitt(liste.map((x) => x?.vertikaleBewegungCm), 1),
    vertikalesVerhaeltnisPct: schnitt(liste.map((x) => x?.vertikalesVerhaeltnisPct), 1),
  };
}

/** Was eine Runde ausser Strecke, Zeit, Tempo, Puls und Frequenz traegt. */
export function rundeWerteText(w: GarminRundeMehr | undefined, typ: string): string {
  if (!w) return "";
  const rad = classifySport(typ) === "ride";
  return [
    w.maxPuls != null ? `max. ${w.maxPuls} bpm` : "",
    w.bestesTempoMinProKm != null ? `schnellstes ${formatTempo(w.bestesTempoMinProKm, typ)}` : "",
    rad && w.normWatt != null ? `normalisiert ${w.normWatt} W` : "",
    rad && w.maxWatt != null ? `max. ${w.maxWatt} W` : "",
    w.balanceLinksPct != null ? `Leistung ${seiten(w.balanceLinksPct)}` : "",
    schrittText(w),
    w.atmung != null ? `Atmung ${w.atmung}/min` : "",
    w.hmAuf || w.hmAb ? `+${w.hmAuf ?? 0}/-${w.hmAb ?? 0} Hm` : "",
    w.bahnen != null ? `${w.bahnen} Bahnen` : "",
    w.zuegeJeBahn != null ? `${w.zuegeJeBahn} Züge je Bahn` : "",
    w.swolf != null ? `SWOLF ${w.swolf}` : "",
  ]
    .filter(Boolean)
    .join(", ");
}

/** "bench press 8x 60 kg in 0:40, 8x 60 kg in 0:42; plank 1:00": gleiche Uebungen hintereinander zusammen. */
function saetzeText(saetze: GarminKraftSatz[]): string {
  const gruppen: { name: string; teile: string[] }[] = [];
  for (const s of saetze) {
    const name = s.uebung ?? "Übung ohne Namen";
    const dauer = s.dauerSek ? dauerText(s.dauerSek) : "";
    const text = s.wiederholungen ? `${s.wiederholungen}x${s.gewichtKg ? ` ${s.gewichtKg} kg` : ""}${dauer && ` in ${dauer}`}` : dauer || "1 Satz";
    const letzte = gruppen[gruppen.length - 1];
    if (letzte?.name === name) letzte.teile.push(text);
    else gruppen.push({ name, teile: [text] });
  }
  return gruppen.map((g) => `${g.name} ${g.teile.join(", ")}`).join("; ");
}

// ── DIE GANZE EINHEIT ───────────────────────────────────────────────────────

/**
 * Alle Messwerte, je Zeile ein Thema ("Schrittfrequenz: Ø 177 Schritte/min, ...").
 *
 * Strecke, Dauer, Schnittpuls, Tempo, Pulszonen und Runden nennt der Aufrufer.
 * `anfrage` gibt auch heraus, was in der Nachricht nach dem Training schon
 * dasteht (Maximalpuls, Kalorien, Trainingseffekt), und was dort ungefragt mit
 * unserer eigenen Rechnung verwechselt wuerde: TSS und Intensitaet rechnet die
 * Uhr mit der Schwelle, die auf ihr eingestellt ist.
 */
export function werteZeilen(a: WerteEinheit, { anfrage = false }: { anfrage?: boolean } = {}): string[] {
  const d = a.garminDetail ?? {};
  const typ = a.type;
  const rad = classifySport(typ) === "ride";
  const zuFuss = hmBereich(typ) === "fuss";
  const zeile = (name: string, teile: (string | false | null | undefined)[]): string[] => {
    const text = teile.filter(Boolean).join(", ");
    return text ? [`${name}: ${text}`] : [];
  };
  const wert = <T extends number | string>(v: T | null | undefined, text: (v: T) => string) => (v != null ? text(v) : "");

  const wetter = wetterDerEinheit({ date: a.date, type: typ, title: a.title, garminDetail: a.garminDetail });
  const auf = a.elevationGainM ?? d.hoehenmeter;
  const ab = a.elevationLossM ?? d.hoehenmeterAb;
  const kcal = a.calories ?? d.kalorien;
  const pausen = (d.kraftSaetze ?? []).flatMap((s) => (s.pauseSek ? [s.pauseSek] : []));
  return [
    ...zeile("Zeit", [
      // Nur, wenn es mehr als ein kurzer Halt war.
      d.bewegtSek != null && d.gesamtSek != null && d.gesamtSek - d.bewegtSek >= 60 && `${dauerText(d.bewegtSek)} in Bewegung, mit Stopps ${dauerText(d.gesamtSek)}`,
    ]),
    ...zeile("Aufgeteilt", [
      d.phasen
        ?.map((p) =>
          [
            `${p.art}${p.anzahl && p.anzahl > 1 ? ` ${p.anzahl}-mal` : ""}`,
            wert(p.sekunden, dauerText),
            wert(p.distanzM, kmText),
            wert(p.puls, (v) => `Ø ${v} bpm`),
            p.hmAuf || p.hmAb ? `+${p.hmAuf ?? 0}/-${p.hmAb ?? 0} Hm` : "",
          ]
            .filter(Boolean)
            .join(" "),
        )
        .join("; "),
    ]),
    ...zeile(rad ? "Höchstes Tempo" : "Schnellstes Tempo", [wert(d.bestesTempoMinProKm, (v) => formatTempo(v, typ))]),
    ...zeile("Puls", [anfrage && wert(d.maxHr, (v) => `höchster ${v} bpm`), wert(d.minHr, (v) => `tiefster ${v} bpm`)]),
    ...zeile(frequenzName(typ), [
      wert(d.trittfrequenz, (v) => `Ø ${frequenzText(v, typ)}`),
      wert(d.frequenzMax, (v) => `höchste ${v}`),
      wert(d.schritte, (v) => `zusammen ${v} Schritte`),
    ]),
    // Mit «Ø»: am 24.12.2026 gab der Coach diese Werte als die der schnellen Runden aus.
    ...zeile(`${classifySport(typ) === "run" ? "Laufdynamik" : "Schritt"} (Ø der ganzen Einheit)`, [schrittText(d)]),
    ...zeile(rad ? "Leistung" : "Laufleistung (nicht mit Radwatt vergleichbar)", [
      (rad || zuFuss) && wert(a.avgWatts || null, (v) => `Ø ${Math.round(v)} W`),
      (rad || zuFuss) && wert(a.normalizedWatts || null, (v) => `normalisiert ${Math.round(v)} W`),
      (rad || zuFuss) && wert(a.maxWatts || null, (v) => `höchste ${Math.round(v)} W`),
      rad && Boolean(a.avgWatts) && a.deviceWatts === false && "geschätzt, ohne Leistungsmesser",
      wert(d.arbeitKj, (v) => `Arbeit ${v} kJ`),
    ]),
    ...zeile("Zeit je Leistungszone", [
      d.leistungsZonenMinuten
        ?.filter((z) => z.minuten > 0)
        .map((z) => `Z${z.zone}${z.von != null ? (z.bis != null ? ` (${z.von}-${z.bis} W)` : ` (ab ${z.von} W)`) : ""} ${z.minuten} Min`)
        .join(", "),
    ]),
    ...zeile("Tritt", [
      wert(d.balanceLinksPct, seiten),
      wert(d.drehmomentLinksPct, (l) => `Drehmoment-Wirksamkeit links ${l} %${d.drehmomentRechtsPct != null ? `, rechts ${d.drehmomentRechtsPct} %` : ""}`),
      wert(d.trittruheLinksPct, (l) => `Gleichmässigkeit links ${l} %${d.trittruheRechtsPct != null ? `, rechts ${d.trittruheRechtsPct} %` : ""}`),
      wert(d.stehendSek, (v) => `im Stehen ${dauerText(v)}${d.stehendAnzahl ? ` (${d.stehendAnzahl}-mal)` : ""}`),
    ]),
    ...zeile("Kraftsätze", [saetzeText(d.kraftSaetze ?? []), pausen.length > 0 && `Pausen Ø ${dauerText(summe(pausen) / pausen.length)}`]),
    ...zeile("Höhe", [
      auf != null && auf > 0 && `${Math.round(auf)} m bergauf${istPistentag(a) ? " mit dem Lift" : ""}`,
      ab != null && ab > 0 && `${Math.round(ab)} m bergab`,
      d.hoeheMinM != null && d.hoeheMaxM != null && d.hoeheMaxM - d.hoeheMinM >= 10 && `zwischen ${d.hoeheMinM} und ${d.hoeheMaxM} m ü. M.`,
    ]),
    ...zeile("Gelände", [wert(d.grit, (v) => `Grit ${v}`), wert(d.flow, (v) => `Flow ${v}`), wert(d.spruenge, (v) => `${v} Sprünge`)]),
    ...zeile("Atmung", [wert(d.atmungAvg, (v) => `Ø ${v}/min`), d.atmungMin != null && d.atmungMax != null && `${d.atmungMin} bis ${d.atmungMax}/min`]),
    ...zeile("Im Wasser", [
      wert(d.bahnen, (v) => `${v} Bahnen${d.beckenM ? ` zu ${d.beckenM} m` : ""}`),
      wert(d.zuege, (v) => `${v} Züge`),
      wert(d.zuegeJeBahn, (v) => `${v} je Bahn`),
      wert(d.swolf, (v) => `SWOLF ${v} (Sekunden plus Züge je Bahn)`),
      wert(d.schwimmstil, (v) => v),
    ]),
    ...zeile("Körper", [
      wert(d.stressAvg, (v) => `Stress Ø ${v}/100`),
      wert(d.spo2Avg, (v) => `Sauerstoffsättigung Ø ${v} %`),
      wert(d.hrvMs, (v) => `HRV ${v} ms`),
      wert(d.kerntemperaturC, (v) => `Körperkerntemperatur Ø ${v} °C`),
      anfrage && kcal != null && kcal > 0 && `${Math.round(kcal)} kcal`,
    ]),
    ...zeile("Wetter", [
      wert(wetter?.tempC, (v) => `${Math.round(v)} °C`),
      wert(wetter?.gefuehltC, (v) => `gefühlt ${Math.round(v)} °C`),
      wert(wetter?.wind, (v) => `Wind ${v}`),
      wert(wetter?.feuchte, (v) => `${Math.round(v)} % Luftfeuchte`),
    ]),
    ...zeile("Rechnung der Uhr", [
      // 0 heisst "nicht bewertet", nicht "keine Wirkung".
      anfrage && Boolean(d.trainingseffektAerob) && `Trainingseffekt aerob ${d.trainingseffektAerob}/5`,
      anfrage && Boolean(d.trainingseffektAnaerob) && `anaerob ${d.trainingseffektAnaerob}/5`,
      wert(d.trainingslastUhr, (v) => `Trainingslast ${v} (Skala der Uhr, nicht die Belastung aus dem Kontext)`),
      wert(d.vo2max, (v) => `VO2max ${v}`),
      wert(d.anstrengungGeschaetzt, (v) => `geschätzte Anstrengung ${v}/10 (nicht seine eigene Angabe)`),
      anfrage && wert(d.tssUhr, (v) => `TSS ${v} nach der Schwelle auf der Uhr`),
      anfrage && wert(d.intensitaetUhr, (v) => `Intensität ${v} nach der Schwelle auf der Uhr`),
    ]),
    ...zeile("Angeschlossene Sensoren", [d.sensoren?.join(", ")]),
  ];
}

/** Traegt die Einheit Werte, fuer die es kein Soll gibt? Dann gehoert OHNE_SOLL daneben. */
export const brauchtOhneSoll = (d: GarminActivityDetail | null | undefined): boolean =>
  Boolean(d && (d.bodenkontaktMs ?? d.schrittlaengeM ?? d.vertikaleBewegungCm ?? d.balanceLinksPct ?? d.atmungAvg) != null);

/**
 * Das Wichtigste in EINER Zeile fuer den staendigen Kontext, "" ohne solche Werte.
 * Frequenz und Technik: danach fragt der Athlet, und das stand bisher nirgends.
 */
export function werteKurz(a: WerteEinheit): string {
  const d = a.garminDetail ?? {};
  return [
    d.trittfrequenz != null ? `${frequenzName(a.type)} Ø ${frequenzText(d.trittfrequenz, a.type)}` : "",
    schrittText(d),
    d.balanceLinksPct != null ? `Leistung ${seiten(d.balanceLinksPct)}` : "",
    d.swolf != null ? `SWOLF ${d.swolf}` : "",
    d.atmungAvg != null ? `Atmung Ø ${d.atmungAvg}/min` : "",
  ]
    .filter(Boolean)
    .join(", ");
}

// ── DER VERLAUF INNERHALB EINER EINHEIT ─────────────────────────────────────

type MitVerlauf = { type: string; workoutSeries?: WorkoutVerlauf | null; garminDetail?: GarminActivityDetail | null };

/** Wie viele Messpunkte die Reihe hat und wie viele davon ein Abschnitt fasst. null ohne Messreihe. */
function abschnitte(v: WorkoutVerlauf | null | undefined): { n: number; teil: number } | null {
  const n = v ? Math.max(0, ...Object.values(v.reihen).map((r) => r.length)) : 0;
  return n < 10 ? null : { n, teil: Math.ceil(n / 10) };
}

/** Wie schnell eine Runde war: beim Rad mit Leistungsmesser die Watt, sonst das Tempo. 0 = stand oder ungemessen. */
export function rundenMass(runden: readonly GarminRunde[], typ: string): (r: GarminRunde) => number {
  const nachWatt = classifySport(typ) === "ride" && runden.every((r) => r.watt != null);
  return (r) => (nachWatt ? (r.watt ?? 0) : r.paceMinProKm ? 1 / r.paceMinProKm : 0);
}

/** Wechseln innert eines Abschnitts schnelle Runden und Pausen? Dann ist sein Schnitt weder das eine noch das andere. */
function mischtRunden(a: MitVerlauf, abschnittSek: number): boolean {
  const runden = (a.garminDetail?.runden ?? []).filter((r) => (r.sekunden ?? 0) >= 5);
  if (runden.length < 4 || runden.filter((r) => r.sekunden! < abschnittSek).length * 2 < runden.length) return false;
  const mass = rundenMass(runden, a.type);
  const wechsel = runden.slice(1).filter((r, i) => {
    const [tief, hoch] = [mass(runden[i]), mass(r)].sort((x, y) => x - y);
    return hoch > 0 && hoch >= tief * STARTWERTE.messen.wechselFaktor;
  });
  return wechsel.length * 2 >= runden.length - 1;
}

/**
 * Der Verlauf mit seiner Ueberschrift, "" ohne Messreihe. Die Ueberschrift sagt, wie lang ein
 * Abschnitt ist und dass er mittelt.
 *
 * Bei kurzen Intervallen stehen Tempo, Leistung, Frequenz und Technik gar nicht erst da: in jedem
 * Zehntel stecken schnelle Runden UND Pausen, und der Coach gab den Schnitt zweier Zehntel als die
 * Schrittfrequenz der schnellen Runden aus (24.12.2026). In der Probe danach tat er es auch mit
 * dem Hinweis in der Ueberschrift.
 */
export function verlaufText(a: MitVerlauf, trenner: "\n" | " | "): string {
  const mass = abschnitte(a.workoutSeries);
  if (!mass) return "";
  const sek = mass.teil * a.workoutSeries!.schrittSek;
  const mischt = mischtRunden(a, sek);
  const zeilen = verlaufZeilen(a, mischt);
  const kopf = mischt
    ? "nur mit Puls, Höhe und Atmung. Tempo, Leistung, Frequenz und Technik stehen hier absichtlich nicht: jeder Abschnitt mischt schnelle Runden und Pausen, sein Schnitt wäre keins von beidem. Was je Runde gemessen ist, steht bei den Runden"
    : "je ein Mittelwert (was kürzer war als ein Abschnitt, ist darin gemischt)";
  return `Verlauf in ${zeilen.length} Abschnitten zu ${dauerText(sek)}, ${kopf}:${trenner === "\n" ? "\n" : " "}${zeilen.join(trenner)}`;
}

/**
 * Auf zehn Abschnitte verdichtet: "0-10%: 140 bpm, 5:00/km, ...". [] ohne Messreihe.
 * `gemischt`: ohne alles, was zwischen schnellen Runden und Pausen springt.
 */
export function verlaufZeilen(a: MitVerlauf, gemischt = false): string[] {
  const v = a.workoutSeries;
  const mass = abschnitte(v);
  if (!v || !mass) return [];
  const { n, teil } = mass;
  const zeilen: string[] = [];
  for (let i = 0; i < n; i += teil) {
    const bis = Math.min(i + teil, n);
    const mittel = (reihe: (number | null)[] | undefined, von: number, ende: number, stellen = 0) => {
      const w = (reihe ?? []).slice(von, ende).filter((x): x is number => x != null);
      return w.length ? runde(summe(w) / w.length, stellen) : undefined;
    };
    const eigen = (name: string) => mittel(v.reihen[name], i, bis);
    // Die Zusatzwerte liegen in einem groeberen Raster.
    const raster = v.zusatz ? v.schrittSek / v.zusatz.schrittSek : 0;
    const zusatz = (name: string, stellen = 0) => mittel(v.zusatz?.reihen[name], Math.floor(i * raster), Math.ceil(bis * raster), stellen);
    // Tempo aus der zurueckgelegten Strecke des Abschnitts, nicht aus einem
    // Mittel der Augenblickswerte: eine Pause zaehlt so mit. Die Reihe nennt
    // die Meter JE Zeitscheibe (lib/corosFit.ts), also zusammenzaehlen.
    const meter = summe((v.reihen.distance ?? []).slice(i, bis).filter((x): x is number => x != null));
    const sek = (bis - i) * v.schrittSek;
    const [puls, watt, hoehe, frequenz] = [eigen("heartRate"), eigen("power"), eigen("altitude"), eigen("cadence")];
    const [atmung, links, stress, kern, schrittCm] = [zusatz("atmung"), zusatz("balanceLinksPct", 1), zusatz("stress"), zusatz("kerntemperaturC", 1), zusatz("schrittlaengeCm")];
    const teile = [
      puls != null && `${puls} bpm`,
      !gemischt && meter > 20 && formatTempo((sek / 60) * (1000 / meter), a.type),
      !gemischt && watt != null && `${watt} W`,
      hoehe != null && `${hoehe} m ü. M.`,
      !gemischt && frequenz && frequenzText(frequenz, a.type),
      !gemischt && schrittText({
        bodenkontaktMs: zusatz("bodenkontaktMs"),
        bodenkontaktLinksPct: zusatz("bodenkontaktLinksPct", 1),
        schrittlaengeM: schrittCm != null ? schrittCm / 100 : undefined,
        vertikaleBewegungCm: zusatz("vertikaleBewegungCm", 1),
        vertikalesVerhaeltnisPct: zusatz("vertikalesVerhaeltnisPct", 1),
      }),
      !gemischt && links != null && `Leistung ${seiten(links)}`,
      atmung != null && `Atmung ${atmung}/min`,
      stress != null && `Stress ${stress}/100`,
      kern != null && `Körperkern ${kern} °C`,
    ].filter(Boolean);
    zeilen.push(`${Math.round((i / n) * 100)}-${Math.round((bis / n) * 100)}%: ${teile.join(", ") || "keine Werte"}`);
  }
  return zeilen;
}

// ── GEGEN SEINE EIGENEN EINHEITEN ───────────────────────────────────────────

/** Das Tempo, das auch die App zeigt. Selbst gerechnet nur ohne eines: die Dauer ist auf Minuten gerundet. */
const tempoVon = (a: VergleichsEinheit): number | null =>
  a.distanceKm > 0 ? a.avgPaceMinPerKm || (a.durationMin > 0 ? a.durationMin / a.distanceKm : null) : null;

/** Mehrere Einheiten im Schnitt: "5:21/km, Ø Puls 148, 168 Schritte/min, Bodenkontakt 251 ms, ...". */
function mittelText(liste: VergleichsEinheit[]): string {
  const typ = liste[0].type;
  const mitWeg = liste.filter((x) => tempoVon(x) != null);
  const puls = schnitt(liste.map((x) => x.avgHr));
  const frequenz = schnitt(liste.map((x) => x.garminDetail?.trittfrequenz));
  const links = schnitt(liste.map((x) => x.garminDetail?.balanceLinksPct), 1);
  return [
    mitWeg.length > 0 ? formatTempo(summe(mitWeg.map((x) => (tempoVon(x) ?? 0) * x.distanceKm)) / summe(mitWeg.map((x) => x.distanceKm)), typ) : "",
    puls != null ? `Ø Puls ${puls}` : "",
    frequenz != null ? frequenzText(frequenz, typ) : "",
    schrittText(schrittMittel(liste.map((x) => x.garminDetail))),
    links != null ? `Leistung ${seiten(links)}` : "",
  ]
    .filter(Boolean)
    .join(", ");
}

/**
 * Seine eigenen Werte bei aehnlichem Tempo, sonst sagt "Bodenkontakt 240 ms" nichts.
 * "" ohne drei vergleichbare Einheiten. Nur zu Fuss, dort haengt die Technik am
 * Tempo, und nicht bei Intervallen: ihr Schnitt mischt schnelle und langsame Abschnitte.
 *
 * `andere` in der Reihenfolge der Datenbank, die neuesten zuerst.
 */
export function vergleichText(a: VergleichsEinheit, andere: readonly VergleichsEinheit[]): string {
  const tempo = tempoVon(a);
  const taugt = (x: VergleichsEinheit) => x.garminDetail?.trittfrequenz != null && !x.garminDetail.runden?.some((r) => r.art === "belastung");
  if (tempo == null || hmBereich(a.type) !== "fuss" || !taugt(a)) return "";
  const aehnlich = andere
    .filter((x) => x.type === a.type && x.date < a.date && taugt(x) && Math.abs((tempoVon(x) ?? 0) / tempo - 1) <= 0.05)
    .slice(0, 8);
  return aehnlich.length >= 3 ? `Seine letzten ${aehnlich.length} ähnlich schnellen Einheiten im Schnitt: ${mittelText(aehnlich)}` : "";
}

const EINZELN = 20;

/** Dieselben Werte ueber Wochen, je Einheit und je Monat. "" ohne Einheit mit solchen Werten. `einheiten`: die neuesten zuerst. */
export function entwicklungText(einheiten: readonly VergleichsEinheit[]): string {
  const mit = einheiten.filter((a) => werteKurz(a));
  if (mit.length === 0) return "";
  const monate = new Map<string, VergleichsEinheit[]>();
  for (const a of mit) {
    const name = `${a.date.slice(0, 7)} ${a.type}`;
    monate.set(name, [...(monate.get(name) ?? []), a]);
  }
  const zeile = (a: VergleichsEinheit) => {
    const tempo = tempoVon(a);
    const watt = classifySport(a.type) === "ride" && a.avgWatts ? `${Math.round(a.avgWatts)} W` : "";
    return `${a.date} ${a.type}: ${[a.distanceKm > 0 ? `${runde(a.distanceKm, 1)} km` : "", tempo != null ? formatTempo(tempo, a.type) : "", a.avgHr ? `Ø Puls ${a.avgHr}` : "", watt, werteKurz(a)].filter(Boolean).join(", ")}`;
  };
  return [
    `Messwerte je Einheit, neueste zuerst${mit.length > EINZELN ? ` (${EINZELN} von ${mit.length})` : ""}:`,
    ...mit.slice(0, EINZELN).map(zeile),
    ...(new Set(mit.map((a) => a.date.slice(0, 7))).size > 1 ? ["Schnitt je Monat:", ...[...monate].map(([name, liste]) => `${name} (${liste.length}): ${mittelText(liste)}`)] : []),
    "Frequenz und Schrittwerte ändern sich mit dem Tempo: vergleich nur ähnlich schnelle Einheiten.",
  ].join("\n");
}
