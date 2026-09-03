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
// DARSTELLUNG in der Klartext-Sprache der Analyse: Zellen mit grosser Zahl
// und Beschriftung statt Schluessel-Wert-Zeilen, die Bestleistungen als
// Raster nach Sportart statt als Fliesstext, die Ausruestung mit Balken
// gegen die 600-km-Schwelle. Kein Wert ohne Herkunft und Datum.

import type { GarminBestleistung, GarminSnapshot } from "@/lib/garminMetrics";
import { formatDauer } from "@/lib/garminMetrics";
import { SCHUH_WARNSCHWELLE_KM, istSchuh } from "@/lib/garminWeekly";
import type { GeraeteWert, Vo2Aktuell } from "@/lib/geraeteWerte";
import { statusText } from "@/lib/garminStatus";
import { Kennzahlen, type Kennzahl } from "@/components/analytics/klartext/Rahmen";
import { datumPunkt } from "@/lib/svgChart";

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
  9: "Meiste Höhenmeter",
  10: "20-Min-Leistung",
  11: "40 km",
  12: "Schritte, Tag",
  13: "Schritte, Woche",
  14: "Schritte, Monat",
  15: "Schrittziel-Serie",
};

function rekordGruppe(pr: GarminBestleistung): "Laufen" | "Rad" | "Alltag" | "Weitere" {
  const t = pr.typeId ?? -1;
  if (t >= 1 && t <= 7) return "Laufen";
  if (t >= 8 && t <= 11) return "Rad";
  if (t >= 12 && t <= 15) return "Alltag";
  return "Weitere";
}

function rekordZelle(pr: GarminBestleistung): Kennzahl {
  const label = pr.typeId != null ? (REKORD_KURZ[pr.typeId] ?? pr.label ?? `Rekord ${pr.typeId}`) : (pr.label ?? "Rekord");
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

function Block({ titel, meta, children }: { titel: string; meta?: string | null; children: React.ReactNode }) {
  return (
    <div className="border-t border-hairline pt-3">
      <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
        <span className="text-[12.5px] font-medium text-ink">{titel}</span>
        {meta ? <span className="text-[11.5px] text-faint">{meta}</span> : null}
      </div>
      {children}
    </div>
  );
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
};

export default function GarminPanel({ snapshot, heute, stand, zeitzone, pruefhinweis = null, alternativ = null }: GarminPanelProps) {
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
      <section className="border-t border-hairline pt-4">
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h2 className="text-[11px] font-medium uppercase tracking-[0.11em] text-faint">Laut {quelle}</h2>
          <span className="text-[11px] text-faint">{hinweisAlt ?? "heute"}</span>
        </div>
        <Kennzahlen
          zellen={[
            ...(altVo2 ? [{ label: "VO2max", wert: String(altVo2.wert), einheit: "ml/kg/min", notiz: altVo2.quelle }] : []),
            // ZWISCHENSTAND: der Zaehler waechst ueber den Tag, und der Wert ist
            // so frisch wie der letzte Upload vom iPhone.
            ...(altSchritte ? [{ label: "Schritte heute", wert: altSchritte.wert.toLocaleString("de-CH"), notiz: "Stand des letzten Uploads" }] : []),
          ]}
        />
        <p className="mt-3 text-[11px] text-faint">Vom Gerät gemeldet. Fitness, Ermüdung und Form daneben rechnen wir selbst aus deinen Einheiten.</p>
      </section>
    );
  }
  const s = snapshot;
  const standUhrzeit = uhrzeit(stand, zeitzone);
  const status = s.trainingStatus ? statusText(s.trainingStatus) : null;

  // ── Die Hauptzellen ──────────────────────────────────────────────────────
  const haupt: Kennzahl[] = [];
  if (status) haupt.push({ label: "Trainingsstatus", wert: status.text, art: "wort", ton: status.ton === "neutral" ? null : status.ton, notiz: "Garmins Urteil" });
  if (s.readinessScore != null) {
    haupt.push({
      label: "Training Readiness",
      wert: String(s.readinessScore),
      einheit: "von 100",
      ton: s.readinessScore >= 70 ? "gut" : s.readinessScore >= 40 ? "warn" : "schlecht",
      notiz: [s.readinessLevel ? s.readinessLevel.toLowerCase() : null, s.recoveryTimeHours ? `noch ${Math.round(s.recoveryTimeHours)} h Erholung` : null].filter(Boolean).join(" · ") || null,
    });
  }
  if (s.vo2maxRunning != null) haupt.push({ label: "VO2max Laufen", wert: String(s.vo2maxRunning), einheit: "ml/kg/min", notiz: null });
  if (s.vo2maxCycling != null) haupt.push({ label: "VO2max Rad", wert: String(s.vo2maxCycling), einheit: "ml/kg/min", notiz: null });
  // Garmin ohne eigene VO2max, aber ein zweites Geraet liefert eine (Apple
  // "Cardio Fitness"): zeigen, mit Quelle — nie unter dem Garmin-Etikett.
  if (s.vo2maxRunning == null && s.vo2maxCycling == null && altVo2) haupt.push({ label: `VO2max (${altVo2.quelle})`, wert: String(altVo2.wert), einheit: "ml/kg/min", notiz: null });
  // Garmin liefert das Fitnessalter mit voller Gleitkomma-Genauigkeit —
  // ungerundet stand auf der Seite "44.85482415530478 Jahre".
  if (s.fitnessAge != null) haupt.push({ label: "Fitnessalter", wert: (Math.round(s.fitnessAge * 10) / 10).toFixed(1), einheit: "Jahre", notiz: null });
  if (s.acuteLoad != null) haupt.push({ label: "Akute Last", wert: String(Math.round(s.acuteLoad)), notiz: s.loadRatio != null ? `Verhältnis ${s.loadRatio.toFixed(2)} · Garmins Skala` : "Garmins Skala, nicht unsere" });
  if (s.enduranceScore != null) haupt.push({ label: "Endurance Score", wert: String(s.enduranceScore), notiz: null });
  if (s.hillScore != null) haupt.push({ label: "Hill Score", wert: String(s.hillScore), notiz: null });

  // ── Heute bisher — Zwischenstaende eines laufenden Tages ─────────────────
  const tag: Kennzahl[] = [];
  if (s.steps != null) tag.push({ label: "Schritte", wert: s.steps.toLocaleString("de-CH"), notiz: null });
  if (s.intensityMinutes != null) tag.push({ label: "Intensitätsminuten", wert: String(s.intensityMinutes), notiz: "kräftige zählen doppelt" });
  if (s.averageStress != null) tag.push({ label: "Stress", wert: String(s.averageStress), einheit: "von 100", ton: s.averageStress >= 50 ? "warn" : null, notiz: null });
  if (s.hydrationMl != null) tag.push({ label: "Getrunken", wert: (Math.round(s.hydrationMl / 100) / 10).toFixed(1), einheit: "l", notiz: s.hydrationZielMl != null ? `Ziel ${(Math.round(s.hydrationZielMl / 100) / 10).toFixed(1)} l` : null });
  if (s.weightKg != null) tag.push({ label: "Gewicht", wert: String(s.weightKg), einheit: "kg", notiz: "Garmin-Waage" });

  // ── Schwellen und Prognosen ──────────────────────────────────────────────
  const schwellen: Kennzahl[] = [];
  if (s.lactateThresholdHr != null) schwellen.push({ label: "Schwellenpuls", wert: String(s.lactateThresholdHr), einheit: "bpm", notiz: "Laktatschwelle" });
  if (s.lactateThresholdPace != null) schwellen.push({ label: "Schwellentempo", wert: pace(s.lactateThresholdPace), einheit: "min/km", notiz: "Laktatschwelle" });
  if (s.ftpWatts != null) schwellen.push({ label: "FTP", wert: String(s.ftpWatts), einheit: "W", notiz: null });
  const prognosen: Kennzahl[] = (
    [
      ["5 km", s.race5kSec],
      ["10 km", s.race10kSec],
      ["Halbmarathon", s.raceHalfSec],
      ["Marathon", s.raceMarathonSec],
    ] as [string, number | null][]
  )
    .map(([label, sek]) => {
      const t = formatDauer(sek);
      return t ? ({ label, wert: t, notiz: "Prognose" } as Kennzahl) : null;
    })
    .filter((k): k is Kennzahl => k != null);

  // ── Bestleistungen, nach Sportart ────────────────────────────────────────
  // `?? []` faengt Schnappschuesse von vor der Umstellung ab.
  const pr = s.bestleistungen ?? [];
  const gruppen = (["Laufen", "Rad", "Alltag", "Weitere"] as const)
    .map((g) => ({ name: g, zellen: pr.filter((p) => rekordGruppe(p) === g).sort((a, b) => (a.typeId ?? 99) - (b.typeId ?? 99)).map(rekordZelle) }))
    .filter((g) => g.zellen.length > 0);

  const ausruestung = s.wochenblock?.schuhe ?? [];
  const radMax = Math.max(1, ...ausruestung.filter((g) => !istSchuh(g)).map((g) => g.km ?? 0));
  const geraete = s.wochenblock?.geraete ?? [];
  const kalender = s.wochenblock?.geplanteWorkouts ?? [];
  const plaene = s.wochenblock?.plaene ?? [];
  const hinweis = alterHinweis(s.date, heute);
  const nichts = haupt.length === 0 && tag.length === 0 && schwellen.length === 0 && prognosen.length === 0 && gruppen.length === 0 && ausruestung.length === 0 && geraete.length === 0 && kalender.length === 0;

  return (
    <section className="border-t border-hairline pt-4">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="text-[11px] font-medium uppercase tracking-[0.11em] text-faint">Laut Garmin</h2>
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
        <div className="space-y-5">
          {haupt.length > 0 ? <Kennzahlen zellen={haupt} /> : null}
          {/* Garmins Begruendung ist meist ein interner Schluessel
              ("HIGH_RT_HIGHEST_SS_AVAILABLE") und kein Satz — so gezeigt sagt
              er dem Athleten nichts. Nur, wenn Garmin wirklich Fliesstext liefert. */}
          {s.readinessFeedback && istFliesstext(s.readinessFeedback) ? <p className="text-[12.5px] text-muted">Garmin dazu: {s.readinessFeedback}</p> : null}
          {pruefhinweis ? <p className="text-[12.5px] text-amber-600 dark:text-amber-400">{pruefhinweis}</p> : null}

          {tag.length > 0 ? (
            // ZWISCHENSTAND, kein Tageswert: diese Zaehler wachsen ueber den
            // Tag. "80 Schritte" um 14:51 neben abgeschlossenen Kennzahlen zu
            // stellen, ohne die Uhrzeit zu nennen, laedt zum Fehlschluss ein.
            <Block titel="Heute bisher" meta={standUhrzeit ? `Stand ${standUhrzeit}` : "Zwischenstand"}>
              {/* Drei bis fuenf Zellen ueber 1600 px verteilt liest niemand
                  als Reihe — deshalb gedeckelt, links buendig. */}
              <div className="max-w-[56rem]">
                <Kennzahlen klein zellen={tag} />
              </div>
            </Block>
          ) : null}

          {schwellen.length > 0 || prognosen.length > 0 ? (
            <Block titel="Schwellen und Prognosen" meta="von Garmin gerechnet">
              <Kennzahlen klein zellen={[...schwellen, ...prognosen]} />
            </Block>
          ) : null}

          {gruppen.length > 0 ? (
            <Block titel="Bestleistungen" meta="Garmins Bestenliste">
              <div className={`grid gap-x-8 gap-y-5 ${gruppen.length >= 2 ? "md:grid-cols-2" : ""} ${gruppen.length >= 3 ? "xl:grid-cols-3" : ""}`}>
                {gruppen.map((g) => (
                  <div key={g.name}>
                    <p className="mb-2 text-[11px] font-medium uppercase tracking-[0.08em] text-faint">{g.name}</p>
                    <Kennzahlen klein zellen={g.zellen} />
                  </div>
                ))}
              </div>
            </Block>
          ) : null}

          {ausruestung.length > 0 ? (
            <Block titel="Ausrüstung" meta={`Schuhe gegen ${SCHUH_WARNSCHWELLE_KM} km`}>
              <ul className="space-y-2">
                {ausruestung.map((g) => {
                  const schuh = istSchuh(g);
                  // Ab rund 600 km verliert ein Laufschuh seine Daempfung —
                  // deshalb rot. Die Schwelle gilt NUR fuer Schuhe: ein Rad mit
                  // 8'000 km ist kein Warnzeichen, sondern ein gut gefahrenes Rad.
                  const warn = schuh && g.km != null && g.km >= SCHUH_WARNSCHWELLE_KM;
                  const anteil = g.km == null ? 0 : schuh ? Math.min(1, g.km / SCHUH_WARNSCHWELLE_KM) : Math.min(1, g.km / radMax);
                  return (
                    <li key={g.uuid ?? g.name} className="grid grid-cols-[minmax(0,1fr)_minmax(6rem,12rem)_4.5rem] items-center gap-x-3 text-[12.5px]">
                      <span className="min-w-0">
                        <span className="block truncate text-ink">{g.name}</span>
                        <span className="block text-[11px] text-faint">{schuh ? "Schuh" : "Rad"}</span>
                      </span>
                      <span className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                        <span className={`block h-full rounded-full ${warn ? "bg-rose-500/80" : "bg-brand"}`} style={{ width: `${Math.max(g.km ? 2 : 0, Math.round(anteil * 100))}%` }} />
                      </span>
                      <span className={`tnum text-right font-mono text-[11px] ${warn ? "text-rose-600 dark:text-rose-400" : "text-muted"}`}>{g.km != null ? `${Math.round(g.km)} km` : "keine Angabe"}</span>
                    </li>
                  );
                })}
              </ul>
            </Block>
          ) : null}

          {geraete.length > 0 || kalender.length > 0 || plaene.length > 0 ? (
            <Block titel="Geräte und Kalender">
              {geraete.length > 0 ? (
                <p className="flex flex-wrap gap-1.5">
                  {geraete.map((g) => (
                    <span key={g.name} className="inline-flex items-baseline gap-1.5 rounded-full border border-hairline px-2.5 py-1 text-[12px] text-ink">
                      {g.name}
                      {g.zuletztGenutzt ? <span className="text-[10.5px] text-faint">zuletzt {datumPunkt(g.zuletztGenutzt.slice(0, 10))}</span> : null}
                    </span>
                  ))}
                </p>
              ) : null}
              {kalender.length > 0 ? (
                <div className={geraete.length > 0 ? "mt-3" : ""}>
                  <p className="mb-1 text-[12px] text-muted">In Garmin geplant</p>
                  <ol className="divide-y divide-hairline border-t border-hairline">
                    {kalender.slice(0, 6).map((w, i) => (
                      <li key={`${w.datum}-${i}`} className="grid grid-cols-[3.4rem_minmax(0,1fr)] gap-x-3 py-1.5 text-[12.5px]">
                        <span className="tnum font-mono text-[11px] text-faint">{datumPunkt(w.datum.slice(0, 10))}</span>
                        <span className="truncate text-ink">{w.titel}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              ) : null}
              {plaene.length > 0 ? <p className="mt-2 text-[12.5px] text-amber-600 dark:text-amber-400">Garmin-Trainingsplan läuft: {plaene.map((p) => p.name).join(" · ")} — der Coach sieht ihn nicht.</p> : null}
            </Block>
          ) : null}

          <p className="text-[11px] text-faint">Direkt von der Uhr gemessen. Fitness, Ermüdung und Form oben rechnen wir selbst aus deinen Einheiten — andere Skala, deshalb bewusst getrennt.</p>
        </div>
      )}
    </section>
  );
}
