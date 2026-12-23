// Garmins EIGENE Werte, klar getrennt von unserer Rechnung.
//
// WARUM GETRENNT UND NICHT ERSETZT: Mehrere Kennzahlen klingen gleich und sind
// es nicht. Unser CTL/ATL/TSB ist ein Banister-Modell aus geschaetztem hrTSS,
// Garmins akute Last ist seine eigene EPOC-basierte Groesse mit anderer Skala.
// Unsere Readiness besteht zu 85 % aus Erholungssignalen der Nacht, Garmins
// Training Readiness ist deutlich last-getrieben — nach einer harten Einheit
// faellt Garmin auf 20-30, waehrend unsere Formel bei guter Nacht bei ~70
// bleibt. Beide unter EIN Etikett zu legen wuerde bei jedem fehlenden
// Garmin-Tag einen Sprung von dreissig Punkten erzeugen, den es physiologisch
// nie gab. Deshalb: nebeneinander, jede Zahl ihrer Quelle zugeordnet.
//
// ERSETZT wird nur dort, wo es nachweislich dieselbe Groesse ist — der
// Ruhepuls (Garmins eigener statt unserer Tagesminimum-Naeherung) und die
// Schwellenwerte. Das passiert im Sync, nicht hier.
//
// DARSTELLUNG: kompakt. Kleine Zellen in einem dichten Raster (bis acht je
// Reihe), die Bestleistungen in derselben Dichte mit der Sportart als
// Vorsatz, die Ausruestung als eine Zeile. Geraete und Garmins Kalender
// stehen nicht mehr hier — "braucht es nicht". Kein Wert ohne Herkunft und
// Datum.

import type { CSSProperties } from "react";
import { spaltenAufteilung } from "@/lib/belegAuswahl";
import type { GarminBestleistung, GarminSnapshot } from "@/lib/garminMetrics";
import { formatDauer, garminVo2maxZellen, rekordDisziplin } from "@/lib/garminMetrics";
import { SCHUH_WARNSCHWELLE_KM, istSchuh } from "@/lib/garminWeekly";
import { nickerchenMinuten } from "@/lib/garminTag";
import type { GeraeteWert, Vo2Aktuell } from "@/lib/geraeteWerte";
import { statusText } from "@/lib/garminStatus";
import { tonKlasse, type Ton } from "@/components/analytics/klartext/Rahmen";
import { MitErklaerung, type ErklaerungText } from "@/components/Erklaerung";
import { datumPunkt } from "@/lib/svgChart";
import { disziplinReihenfolge, laufRadFolge, ordneNachDisziplin, type Disziplin } from "@/lib/sportreihe";

function uhrzeit(wert: Date | string | null | undefined, zeitzone: string | null | undefined): string | null {
  if (!wert) return null;
  const d = wert instanceof Date ? wert : new Date(wert);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("de-CH", {
    timeZone: zeitzone || "Europe/Zurich",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

/** Echter Satz oder Garmins interner Schluessel? Schluessel sind SCHREI_MIT_UNTERSTRICHEN. */
function istFliesstext(text: string): boolean {
  return /\s/.test(text) && /[a-zäöü]/.test(text);
}

function alterHinweis(datum: string, heute: string): string | null {
  if (datum === heute) return null;
  const tage = Math.round((Date.parse(`${heute}T12:00:00Z`) - Date.parse(`${datum}T12:00:00Z`)) / 86_400_000);
  if (tage === 1) return "Stand gestern";
  return `Stand ${new Date(`${datum}T12:00:00`).toLocaleDateString("de-CH", { day: "2-digit", month: "2-digit" })}`;
}

function pace(minProKm: number): string {
  return `${Math.floor(minProKm)}:${String(Math.round((minProKm % 1) * 60)).padStart(2, "0")}`;
}

/**
 * Eine dichte Zelle: Beschriftung klein, Wert in der Display-Schrift, Notiz
 * darunter. Dichter als die Kennzahlen der Seite (bis sechs je Reihe, keine
 * Trennlinien), aber gross genug zum Lesen — die erste kompakte Fassung mit
 * 15 px war dem Nutzer "extrem klein".
 */
type Dicht = {
  label: string;
  wert: string;
  einheit?: string;
  notiz?: string | null;
  ton?: Ton | null;
  /** Kein Wert da: der Strich steht blass, nicht wie eine Zahl. */
  leer?: boolean;
  /** Die Notiz bricht um statt abgeschnitten zu werden. */
  umbrechen?: boolean;
};

/**
 * Die Spaltenzahl folgt der Zellenzahl, nicht nur der Fensterbreite.
 *
 * Wie viele Zellen hier stehen, haengt davon ab, was Garmin geliefert hat —
 * und bei einem festen Raster landet dann irgendwann eine Zelle allein in
 * einer zweiten Reihe (fuenf Zellen auf vier Spalten). Die Obergrenzen sind
 * dieselben wie vorher, damit die Dichte gleich bleibt; gewaehlt wird nur
 * innerhalb davon.
 */
const GP_STUFEN = [2, 3, 4, 6] as const;

function DichtesRaster({ zellen }: { zellen: Dicht[] }) {
  const n = zellen.length;
  const auf = GP_STUFEN.map((max) => spaltenAufteilung(n, max));
  const vars = Object.fromEntries(
    auf.flatMap((a, i) => [
      [`--gp-${i}`, `repeat(${a.spalten}, minmax(0,1fr))`],
      [`--gpb-${i}`, a.ersteBreit ? "1 / -1" : "auto"],
    ]),
  ) as CSSProperties;
  return (
    <dl
      style={vars}
      className="grid gap-x-6 gap-y-4 [grid-template-columns:var(--gp-0)] [--gpb:var(--gpb-0)] sm:[grid-template-columns:var(--gp-1)] sm:[--gpb:var(--gpb-1)] lg:[grid-template-columns:var(--gp-2)] lg:[--gpb:var(--gpb-2)] xl:[grid-template-columns:var(--gp-3)] xl:[--gpb:var(--gpb-3)]"
    >
      {zellen.map((z, i) => (
        <div key={z.label} className={i === 0 ? "min-w-0 [grid-column:var(--gpb,auto)]" : "min-w-0"}>
          <dt className="truncate text-[12px] text-muted">{z.label}</dt>
          <dd className="leading-tight">
            <span className={`tnum font-[family-name:var(--font-display)] text-[20px] font-bold ${z.leer ? "text-faint" : tonKlasse(z.ton)}`}>{z.wert}</span>
            {z.einheit ? <span className="ml-1 text-[12px] text-muted">{z.einheit}</span> : null}
            {z.notiz ? <span className={`mt-0.5 block text-[11px] text-faint ${z.umbrechen ? "leading-snug" : "truncate"}`}>{z.notiz}</span> : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Block({ titel, meta, children }: { titel: string; meta?: string | null; children: React.ReactNode }) {
  return (
    <div className="border-t border-hairline pt-2.5">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
        <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-faint">{titel}</span>
        {meta ? <span className="text-[11px] text-faint">{meta}</span> : null}
      </div>
      {children}
    </div>
  );
}

/**
 * Kurze Beschriftungen fuer die Rekordzellen — die belegte Zuordnung steht
 * in lib/garminMetrics.ts (REKORD_ARTEN); hier nur, wie sie in einer Zelle
 * heissen. Unbekannte typeIds bleiben als "Rekord N" mit Rohwert stehen.
 */
const REKORD_KURZ: Record<number, string> = {
  1: "1 km",
  2: "1 Meile",
  3: "5 km",
  4: "10 km",
  5: "Halbmarathon",
  6: "Marathon",
  7: "Längster Lauf",
  8: "Längste Fahrt",
  9: "Höhenmeter",
  10: "20-Min-Leistung",
  11: "40 km",
  12: "Schritte, Tag",
  13: "Schritte, Woche",
  14: "Schritte, Monat",
  15: "Schrittziel-Serie",
};

function rekordGruppe(pr: GarminBestleistung): string {
  const t = pr.typeId ?? -1;
  if (t >= 1 && t <= 7) return "Lauf";
  if (t >= 8 && t <= 11) return "Rad";
  if (t >= 12 && t <= 15) return "Alltag";
  return "Weitere";
}

function rekordZelle(pr: GarminBestleistung): Dicht {
  const kurz = pr.typeId != null ? (REKORD_KURZ[pr.typeId] ?? pr.label ?? `Rekord ${pr.typeId}`) : (pr.label ?? "Rekord");
  const label = `${rekordGruppe(pr)} · ${kurz}`;
  const notiz = pr.datum ? datumPunkt(pr.datum) : null;
  switch (pr.einheit) {
    case "sekunden":
      return { label, wert: formatDauer(pr.wert) ?? String(pr.wert), notiz };
    case "meter":
      return { label, wert: (pr.wert / 1000).toFixed(pr.wert >= 10_000 ? 1 : 2), einheit: "km", notiz };
    case "hoehenmeter":
      return { label, wert: Math.round(pr.wert).toLocaleString("de-CH"), einheit: "Hm", notiz };
    case "watt":
      return { label, wert: String(Math.round(pr.wert)), einheit: "W", notiz };
    case "schritte":
      return { label, wert: Math.round(pr.wert).toLocaleString("de-CH"), notiz };
    case "tage":
      return { label, wert: String(Math.round(pr.wert)), einheit: "Tage", notiz };
    default:
      return { label, wert: String(pr.wert), notiz: [notiz, "Einheit unbestätigt"].filter(Boolean).join(" · ") };
  }
}

export type GarminPanelProps = {
  snapshot: GarminSnapshot | null;
  /** Heutiges Datum in der Zeitzone des Athleten (YYYY-MM-DD). */
  heute: string;
  /**
   * Wann dieser Schnappschuss geholt wurde (garmin_metrics.fetched_at).
   *
   * Braucht es fuer die Tageszaehler: Schritte, Intensitaetsminuten und Stress
   * sind ZWISCHENSTAENDE eines laufenden Tages. An echten Daten stand hier
   * "80 Schritte, Stress 6" — Stand 14:51, nicht der Tageswert. Ohne die
   * Uhrzeit daneben liest sich das wie ein abgeschlossener Tag.
   */
  stand?: Date | string | null;
  /** Zeitzone des Athleten fuer die Stand-Uhrzeit (IANA, Vorgabe Europe/Zurich). */
  zeitzone?: string | null;
  /**
   * Pruefhinweis nach 5.13: Geraete-VO2max und eigener EF-Trend laufen
   * auseinander. Bewusst als fertiger Satz von aussen — die Divergenz wird
   * serverseitig gerechnet (lib/execution.ts vo2VsEfDivergenz).
   */
  pruefhinweis?: string | null;
  /**
   * Geraete-Werte aus health_metrics (lib/geraeteWerte.ts) — heute fuellt sie
   * der Apple-Health-Ingest. Damit rendert die Karte auch OHNE Garmin: vorher
   * verschwand sie komplett, obwohl VO2max und Schritte laengst in der
   * Datenbank standen. Mit Garmin-Schnappschuss ergaenzen sie nur, was der
   * Schnappschuss selbst nicht traegt, und die Quelle steht immer dabei.
   */
  alternativ?: { vo2max?: Vo2Aktuell | null; schritte?: GeraeteWert | null } | null;
  /** RF-12: das Gewicht der Garmin-Waage nicht zeigen (lib/koerperkomposition.ts). */
  ohneGewicht?: boolean;
  /**
   * Das "i" am Titel: was die Uhr selbst rechnet und warum der Block getrennt
   * steht (ERKLAERUNG.uhrBlock). Stand bis zum 06.11.2026 als Satz darunter.
   */
  info?: ErklaerungText | null;
  /**
   * Die Folge der Sportarten des Athleten (lib/sportreihe.ts). Ordnet
   * VO2max, Schwellen, Bestleistungen und Ausruestung — fuer einen Radfahrer
   * zuerst die Rad-Werte. Ohne Angabe Laufen zuerst wie bisher.
   */
  reihenfolge?: readonly Disziplin[];
};

export default function GarminPanel({ snapshot, heute, stand, zeitzone, pruefhinweis = null, alternativ = null, ohneGewicht = false, info = null, reihenfolge = disziplinReihenfolge(null) }: GarminPanelProps) {
  const altVo2 = alternativ?.vo2max ?? null;
  const altSchritte = alternativ?.schritte ?? null;

  // Ohne Garmin, aber mit Geraete-Werten aus health_metrics: die Karte
  // erscheint trotzdem — reduziert und mit ehrlicher Quelle in der
  // Ueberschrift. Vorher verschwand sie komplett, und ein Apple-Athlet sah
  // seine VO2max nirgends, obwohl sie in der Datenbank stand.
  if (!snapshot) {
    if (!altVo2 && !altSchritte) return null;
    const quelle = altVo2?.quelle ?? altSchritte?.quelle ?? "deinem Gerät";
    const hinweisAlt = altVo2 ? alterHinweis(altVo2.datum, heute) : null;
    return (
      <section className="abschnitt">
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h2 className="abschnitt-titel">
            <MitErklaerung info={info} zu={`Laut ${quelle}`}>
              Laut {quelle}
            </MitErklaerung>
          </h2>
          <span className="text-[11px] text-faint">{hinweisAlt ?? "heute"}</span>
        </div>
        <DichtesRaster
          zellen={[
            ...(altVo2 ? [{ label: "VO2max", wert: String(altVo2.wert), einheit: "ml/kg/min", notiz: altVo2.quelle }] : []),
            // ZWISCHENSTAND: der Zaehler waechst ueber den Tag, und der Wert ist
            // so frisch wie der letzte Upload vom iPhone.
            ...(altSchritte ? [{ label: "Schritte heute", wert: altSchritte.wert.toLocaleString("de-CH"), notiz: "Stand des letzten Uploads" }] : []),
          ]}
        />
        {/* „Vom Gerät gemeldet …“ steht seit dem 06.11.2026 im "i" des
            Kapitels darueber (ERKLAERUNG.uhrBlock). */}
      </section>
    );
  }
  const s = snapshot;
  const standUhrzeit = uhrzeit(stand, zeitzone);
  const status = s.trainingStatus ? statusText(s.trainingStatus) : null;

  // ── Kennzahlen ───────────────────────────────────────────────────────────
  const haupt: Dicht[] = [];
  if (status) haupt.push({ label: "Trainingsstatus", wert: status.text, ton: status.ton === "neutral" ? null : status.ton, notiz: "Garmins Urteil" });
  if (s.readinessScore != null) {
    haupt.push({
      label: "Training Readiness",
      wert: String(s.readinessScore),
      einheit: "von 100",
      ton: s.readinessScore >= 70 ? "gut" : s.readinessScore >= 40 ? "warn" : "schlecht",
      notiz: [s.readinessLevel ? s.readinessLevel.toLowerCase() : null, s.recoveryTimeHours ? `noch ${Math.round(s.recoveryTimeHours)} h Erholung` : null].filter(Boolean).join(" · ") || null,
    });
  }
  // Beide VO2max, sobald Garmin eine liefert — die fehlende als "—" mit Grund
  // (garminVo2maxZellen in lib/garminMetrics.ts).
  const radZuerst = laufRadFolge(reihenfolge)[0] === "ride";
  for (const z of garminVo2maxZellen(s, radZuerst ? "ride" : "run")) {
    // Der Hinweis ("gleich wie Rad · letzter Lauf 23.08.") darf umbrechen:
    // abgeschnitten waere genau die zweite Tatsache weg.
    haupt.push(
      z.wert != null
        ? { label: z.label, wert: String(z.wert), einheit: "ml/kg/min", notiz: z.hinweis, umbrechen: z.hinweis != null }
        : { label: z.label, wert: "—", notiz: z.leerGrund, leer: true },
    );
  }
  // Garmin ohne eigene VO2max, aber ein zweites Geraet liefert eine (Apple
  // "Cardio Fitness"): zeigen, mit Quelle — nie unter dem Garmin-Etikett.
  if (s.vo2maxRunning == null && s.vo2maxCycling == null && altVo2) haupt.push({ label: `VO2max (${altVo2.quelle})`, wert: String(altVo2.wert), einheit: "ml/kg/min" });
  // Garmin liefert das Fitnessalter mit voller Gleitkomma-Genauigkeit —
  // ungerundet stand auf der Seite "44.85482415530478 Jahre".
  if (s.fitnessAge != null) haupt.push({ label: "Fitnessalter", wert: (Math.round(s.fitnessAge * 10) / 10).toFixed(1), einheit: "Jahre" });
  if (s.acuteLoad != null) haupt.push({ label: "Akute Last", wert: String(Math.round(s.acuteLoad)), notiz: s.loadRatio != null ? `Verhältnis ${s.loadRatio.toFixed(2)} · Garmins Skala` : "Garmins Skala, nicht unsere" });
  if (s.enduranceScore != null) haupt.push({ label: "Endurance Score", wert: String(s.enduranceScore) });
  if (s.hillScore != null) haupt.push({ label: "Hill Score", wert: String(s.hillScore) });
  // Garmins Laktatschwelle misst die Uhr beim Laufen — die Notiz sagt es,
  // damit sie neben der FTP nicht wie ein Rad-Wert aussieht. Fuer wen Rad
  // zuerst kommt, steht die FTP vorn.
  const laufSchwellen: Dicht[] = [];
  if (s.lactateThresholdHr != null) laufSchwellen.push({ label: "Schwellenpuls", wert: String(s.lactateThresholdHr), einheit: "bpm", notiz: "Laktatschwelle, Laufen" });
  if (s.lactateThresholdPace != null) laufSchwellen.push({ label: "Schwellentempo", wert: pace(s.lactateThresholdPace), einheit: "min/km", notiz: "Laktatschwelle" });
  const radSchwellen: Dicht[] = s.ftpWatts != null ? [{ label: "FTP", wert: String(s.ftpWatts), einheit: "W" }] : [];
  haupt.push(...(radZuerst ? [...radSchwellen, ...laufSchwellen] : [...laufSchwellen, ...radSchwellen]));
  // Die Prognosen gibt es nur fuers Laufen; sie stehen ohnehin am Ende.
  for (const [label, sek] of [
    ["Prognose 5 km", s.race5kSec],
    ["Prognose 10 km", s.race10kSec],
    ["Prognose Halbmarathon", s.raceHalfSec],
    ["Prognose Marathon", s.raceMarathonSec],
  ] as [string, number | null][]) {
    const t = formatDauer(sek);
    if (t) haupt.push({ label, wert: t });
  }

  // ── Heute bisher — Zwischenstaende eines laufenden Tages ─────────────────
  const tag: Dicht[] = [];
  const t = s.tag ?? {};
  const kg = (v: number) => (Math.round(v * 10) / 10).toFixed(1);
  if (s.steps != null) tag.push({ label: "Schritte", wert: s.steps.toLocaleString("de-CH"), notiz: t.schrittziel != null ? `Ziel ${t.schrittziel.toLocaleString("de-CH")}` : null });
  if (s.intensityMinutes != null) tag.push({ label: "Intensitätsminuten", wert: String(s.intensityMinutes), notiz: "kräftige zählen doppelt" });
  if (s.averageStress != null) tag.push({ label: "Stress", wert: String(s.averageStress), einheit: "von 100", ton: s.averageStress >= 50 ? "warn" : null, notiz: t.stressMax != null ? `höchster ${t.stressMax}` : null });
  if (t.batterieJetzt) tag.push({ label: "Body Battery", wert: String(t.batterieJetzt.wert), einheit: "von 100", notiz: `um ${t.batterieJetzt.um}` });
  const naps = nickerchenMinuten(t);
  if (naps > 0) tag.push({ label: "Nickerchen", wert: String(naps), einheit: "Min", notiz: t.nickerchen?.map((n) => n.um).join(", ") });
  if (t.hautAbweichungC != null) tag.push({ label: "Hauttemperatur", wert: `${t.hautAbweichungC > 0 ? "+" : ""}${t.hautAbweichungC}`, einheit: "°C", notiz: "Nacht, gegen deine Norm" });
  const druck = t.blutdruck?.at(-1);
  if (druck) tag.push({ label: "Blutdruck", wert: `${druck.sys}/${druck.dia}`, einheit: "mmHg", notiz: `um ${druck.um}` });
  // 0 heisst bei Garmin "nichts eingetragen", nicht "nichts getrunken" — dieselbe
  // Regel wie im Coach-Kontext (trinkmengeText in lib/garminMetrics.ts).
  if (s.hydrationMl != null && s.hydrationMl > 0) tag.push({ label: "Getrunken", wert: (Math.round(s.hydrationMl / 100) / 10).toFixed(1), einheit: "l", notiz: s.hydrationZielMl != null ? `Ziel ${(Math.round(s.hydrationZielMl / 100) / 10).toFixed(1)} l` : null });
  if (!ohneGewicht) {
    if (s.weightKg != null) tag.push({ label: "Gewicht", wert: String(s.weightKg), einheit: "kg", notiz: "Garmin-Waage" });
    if (s.muskelKg != null) tag.push({ label: "Muskelmasse", wert: kg(s.muskelKg), einheit: "kg", notiz: "Garmin-Waage" });
    if (s.knochenKg != null) tag.push({ label: "Knochenmasse", wert: kg(s.knochenKg), einheit: "kg", notiz: "Garmin-Waage" });
    if (s.wasserPct != null) tag.push({ label: "Körperwasser", wert: kg(s.wasserPct), einheit: "%", notiz: "Garmin-Waage" });
  }

  // ── Bestleistungen, dicht, mit der Sportart als Vorsatz ──────────────────
  // `?? []` faengt Schnappschuesse von vor der Umstellung ab.
  // Erst nach Sportart in der Folge des Athleten, darin nach Garmins typeId.
  const rekorde = ordneNachDisziplin(
    (s.bestleistungen ?? []).slice().sort((a, b) => (a.typeId ?? 99) - (b.typeId ?? 99)),
    rekordDisziplin,
    reihenfolge,
  ).map(rekordZelle);

  const ausruestung = ordneNachDisziplin(s.wochenblock?.schuhe ?? [], (g) => (istSchuh(g) ? "lauf" : "rad"), reihenfolge);
  const radMax = Math.max(1, ...ausruestung.filter((g) => !istSchuh(g)).map((g) => g.km ?? 0));
  const hinweis = alterHinweis(s.date, heute);
  const nichts = haupt.length === 0 && tag.length === 0 && rekorde.length === 0 && ausruestung.length === 0;

  return (
    <section className="abschnitt">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="abschnitt-titel">
          <MitErklaerung info={info} zu="Laut Garmin">
            Laut Garmin
          </MitErklaerung>
        </h2>
        {/* Das Datum ist wichtig genug fuer die Ueberschrift: der Schnappschuss
            haelt pro Tag einen Stand, und ohne getragene Uhr ist der neueste
            Stand aelter als heute. Ohne diesen Hinweis laese sich ein zwei Tage
            alter Trainingsstatus wie das Urteil von heute. */}
        <span className="text-[11px] text-faint">{hinweis ?? "heute"}</span>
      </div>
      {nichts ? (
        <p className="text-sm text-muted">
          Garmin hat für diesen Tag keine eigenen Kennzahlen geliefert
          {s.fehlgeschlagen.length > 0 ? ` (${s.fehlgeschlagen.length} Abfragen fehlgeschlagen)` : ""}.
        </p>
      ) : (
        <div className="space-y-3">
          {haupt.length > 0 ? <DichtesRaster zellen={haupt} /> : null}
          {/* Garmins Begruendung ist meist ein interner Schluessel
              ("HIGH_RT_HIGHEST_SS_AVAILABLE") und kein Satz — so gezeigt sagt
              er dem Athleten nichts. Nur, wenn Garmin wirklich Fliesstext liefert. */}
          {s.readinessFeedback && istFliesstext(s.readinessFeedback) ? <p className="text-[12px] text-muted">Garmin dazu: {s.readinessFeedback}</p> : null}
          {pruefhinweis ? <p className="text-[12px] text-amber-700 dark:text-amber-400">{pruefhinweis}</p> : null}

          {tag.length > 0 ? (
            // ZWISCHENSTAND, kein Tageswert: diese Zaehler wachsen ueber den
            // Tag. "80 Schritte" um 14:51 neben abgeschlossenen Kennzahlen zu
            // stellen, ohne die Uhrzeit zu nennen, laedt zum Fehlschluss ein.
            <Block titel="Heute bisher" meta={standUhrzeit ? `Stand ${standUhrzeit}` : "Zwischenstand"}>
              <DichtesRaster zellen={tag} />
            </Block>
          ) : null}

          {rekorde.length > 0 ? (
            <Block titel="Bestleistungen" meta="Garmins Bestenliste">
              <DichtesRaster zellen={rekorde} />
            </Block>
          ) : null}

          {ausruestung.length > 0 ? (
            // Das Balkendiagramm bleibt — "das war top": jeder Schuh gegen die
            // 600-km-Schwelle, jedes Rad relativ zum laengsten.
            <Block titel="Ausrüstung" meta={`Schuhe gegen ${SCHUH_WARNSCHWELLE_KM} km`}>
              <ul className="grid gap-x-10 gap-y-2 lg:grid-cols-2">
                {ausruestung.map((g) => {
                  const schuh = istSchuh(g);
                  // Ab rund 600 km verliert ein Laufschuh seine Daempfung —
                  // deshalb rot. Die Schwelle gilt NUR fuer Schuhe: ein Rad mit
                  // 8'000 km ist kein Warnzeichen, sondern ein gut gefahrenes Rad.
                  const warn = schuh && g.km != null && g.km >= SCHUH_WARNSCHWELLE_KM;
                  const anteil = g.km == null ? 0 : schuh ? Math.min(1, g.km / SCHUH_WARNSCHWELLE_KM) : Math.min(1, g.km / radMax);
                  return (
                    <li key={g.uuid ?? g.name} className="grid grid-cols-[minmax(0,1fr)_minmax(6rem,14rem)_4.5rem] items-center gap-x-3 text-[12.5px]">
                      <span className="min-w-0">
                        <span className="block truncate text-ink">{g.name}</span>
                        <span className="block text-[11px] text-faint">{schuh ? "Schuh" : "Rad"}</span>
                      </span>
                      <span className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                        <span className={`block h-full rounded-full ${warn ? "bg-rose-500/80" : "bg-ink"}`} style={{ width: `${Math.max(g.km ? 2 : 0, Math.round(anteil * 100))}%` }} />
                      </span>
                      <span className={`tnum text-right text-[11px] ${warn ? "text-rose-600 dark:text-rose-400" : "text-muted"}`}>{g.km != null ? `${Math.round(g.km).toLocaleString("de-CH")} km` : "keine Angabe"}</span>
                    </li>
                  );
                })}
              </ul>
            </Block>
          ) : null}

          {/* „Direkt von der Uhr gemessen …“ steht seit dem 06.11.2026 im "i"
              des Kapitels darueber (ERKLAERUNG.uhrBlock). */}
        </div>
      )}
    </section>
  );
}
