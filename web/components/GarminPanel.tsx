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

import type { GarminSnapshot } from "@/lib/garminMetrics";
import { formatBestleistung, formatDauer } from "@/lib/garminMetrics";
import { SCHUH_WARNSCHWELLE_KM, istSchuh } from "@/lib/garminWeekly";
import type { GeraeteWert, Vo2Aktuell } from "@/lib/geraeteWerte";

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

// Garmins Status-Schluessel sind englische Konstanten (PRODUCTIVE_1,
// OVERREACHING_...). Ungemappte bleiben lesbar statt zu verschwinden.
const STATUS_TEXT: Record<string, string> = {
  PRODUCTIVE: "produktiv",
  MAINTAINING: "erhaltend",
  RECOVERY: "Erholung",
  UNPRODUCTIVE: "unproduktiv",
  DETRAINING: "Formverlust",
  OVERREACHING: "Überlastung",
  PEAKING: "Formhoch",
  NO_STATUS: "kein Urteil",
};

function statusText(roh: string): { text: string; ton: "gut" | "warn" | "schlecht" | "neutral" } {
  const schluessel = Object.keys(STATUS_TEXT).find((k) => roh.toUpperCase().includes(k));
  const text = schluessel ? STATUS_TEXT[schluessel] : roh.replace(/_/g, " ").toLowerCase();
  const ton =
    schluessel === "PRODUCTIVE" || schluessel === "PEAKING"
      ? "gut"
      : schluessel === "OVERREACHING" || schluessel === "UNPRODUCTIVE" || schluessel === "DETRAINING"
        ? "schlecht"
        : schluessel === "RECOVERY"
          ? "warn"
          : "neutral";
  return { text, ton };
}

function Wert({ k, v, ton }: { k: string; v: string; ton?: "gut" | "warn" | "schlecht" | "neutral" }) {
  const farbe =
    ton === "gut"
      ? "text-emerald-600 dark:text-emerald-400"
      : ton === "warn"
        ? "text-amber-600 dark:text-amber-400"
        : ton === "schlecht"
          ? "text-rose-600 dark:text-rose-400"
          : "";
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-surface-border py-1.5 text-sm last:border-0">
      <span className="text-muted">{k}</span>
      <span className={`text-right font-medium ${farbe}`}>{v}</span>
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
   * Readiness auslassen — sie steht dann bereits als Hauptkarte auf dem
   * Dashboard. Dieselbe Zahl zweimal auf einer Seite ist genau die Doppelung,
   * die hier vermieden werden soll.
   */
  /**
   * Pruefhinweis nach 5.13: Geraete-VO2max und eigener EF-Trend laufen
   * auseinander. Bewusst als fertiger Satz von aussen — die Divergenz wird
   * serverseitig gerechnet (lib/execution.ts vo2VsEfDivergenz).
   */
  pruefhinweis?: string | null;
  ohneReadiness?: boolean;
  /** Die VO2max steht auf dem Dashboard in der Belegzeile — hier dann weglassen. */
  ohneVo2max?: boolean;
  /** true = nur die drei wichtigsten Zeilen (Dashboard). */
  kompakt?: boolean;
  /**
   * Geraete-Werte aus health_metrics (lib/geraeteWerte.ts) — heute fuellt sie
   * der Apple-Health-Ingest. Damit rendert die Karte auch OHNE Garmin: vorher
   * verschwand sie komplett, obwohl VO2max und Schritte laengst in der
   * Datenbank standen. Mit Garmin-Schnappschuss ergaenzen sie nur, was der
   * Schnappschuss selbst nicht traegt, und die Quelle steht immer dabei.
   */
  alternativ?: { vo2max?: Vo2Aktuell | null; schritte?: GeraeteWert | null } | null;
};

export default function GarminPanel({
  snapshot,
  heute,
  stand,
  zeitzone,
  pruefhinweis = null,
  ohneReadiness = false,
  ohneVo2max = false,
  kompakt = false,
  alternativ = null,
}: GarminPanelProps) {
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
      <section className="rounded-2xl border border-surface-border bg-surface p-4">
        <div className="mb-2 flex items-baseline justify-between gap-3">
          <h2 className="text-xs font-medium uppercase tracking-wide text-muted">Laut {quelle}</h2>
          <span className="text-[11px] text-faint">{hinweisAlt ?? "heute"}</span>
        </div>
        {altVo2 ? <Wert k="VO2max" v={`${altVo2.wert} ml/kg/min`} /> : null}
        {altSchritte ? (
          // ZWISCHENSTAND: der Zaehler waechst ueber den Tag, und der Wert ist
          // so frisch wie der letzte Upload vom iPhone — nicht wie bei Garmin
          // alle 20 Minuten geholt.
          <Wert k="Schritte heute" v={`${altSchritte.wert.toLocaleString("de-CH")} (Stand des letzten Uploads)`} />
        ) : null}
        {!kompakt && (
          <p className="mt-2 text-[11px] text-faint">
            Vom Gerät gemeldet. Fitness, Ermüdung und Form daneben rechnen wir selbst aus deinen Einheiten.
          </p>
        )}
      </section>
    );
  }
  const s = snapshot;
  const standUhrzeit = uhrzeit(stand, zeitzone);

  const status = s.trainingStatus ? statusText(s.trainingStatus) : null;
  const prognosen = (
    [
      ["5 km", s.race5kSec],
      ["10 km", s.race10kSec],
      ["Halbmarathon", s.raceHalfSec],
      ["Marathon", s.raceMarathonSec],
    ] as [string, number | null][]
  )
    .map(([label, sek]) => {
      const t = formatDauer(sek);
      return t ? `${label} ${t}` : null;
    })
    .filter(Boolean);

  const zeilen: React.ReactNode[] = [];
  if (status) {
    zeilen.push(<Wert key="status" k="Trainingsstatus" v={status.text} ton={status.ton} />);
  }
  if (s.readinessScore != null && !ohneReadiness) {
    zeilen.push(
      <Wert
        key="readiness"
        k="Training Readiness"
        v={`${s.readinessScore}/100${s.recoveryTimeHours ? ` · noch ${s.recoveryTimeHours} h Erholung` : ""}`}
        ton={s.readinessScore >= 70 ? "gut" : s.readinessScore >= 40 ? "warn" : "schlecht"}
      />,
    );
  }
  const vo2 = [
    s.vo2maxRunning != null ? `Laufen ${s.vo2maxRunning}` : null,
    s.vo2maxCycling != null ? `Rad ${s.vo2maxCycling}` : null,
  ].filter(Boolean);
  // Auf dem Dashboard steht die VO2max seit dem 02.09. in der Belegzeile
  // neben Ruhepuls und HRV (ohneVo2max) — hier nur noch auf /analytics und
  // /admin, wo die Karte die ganze Liste traegt.
  if (!ohneVo2max) {
    if (vo2.length) zeilen.push(<Wert key="vo2" k="VO2max" v={vo2.join(" · ")} />);
    // Garmin ohne eigene VO2max, aber ein zweites Geraet liefert eine (Apple
    // "Cardio Fitness"): zeigen, mit Quelle — nie unter dem Garmin-Etikett.
    else if (altVo2) zeilen.push(<Wert key="vo2-alt" k={`VO2max (${altVo2.quelle})`} v={`${altVo2.wert} ml/kg/min`} />);
  }
  if (pruefhinweis) {
    zeilen.push(
      <p key="vo2-pruef" className="col-span-full text-xs text-amber-700 dark:text-amber-400">
        {pruefhinweis}
      </p>,
    );
  }

  if (!kompakt) {
    {
      // Garmin liefert das Fitnessalter mit voller Gleitkomma-Genauigkeit —
      // ungerundet stand auf der Seite "44.85482415530478 Jahre". Eine
      // Nachkommastelle ist alles, was diese Kennzahl hergibt.
      if (s.fitnessAge != null) {
        zeilen.push(<Wert key="age" k="Fitnessalter" v={`${(Math.round(s.fitnessAge * 10) / 10).toFixed(1)} Jahre`} />);
      }
    }
    if (s.acuteLoad != null || s.loadRatio != null) {
      zeilen.push(
        <Wert
          key="load"
          k="Akute Last (Garmin)"
          v={[s.acuteLoad != null ? Math.round(s.acuteLoad) : null, s.loadRatio != null ? `Verhältnis ${s.loadRatio.toFixed(2)}` : null]
            .filter((x) => x != null)
            .join(" · ")}
        />,
      );
    }
    if (prognosen.length) zeilen.push(<Wert key="race" k="Wettkampfprognose" v={prognosen.join(" · ")} />);
    const schwellen = [
      s.lactateThresholdHr != null ? `${s.lactateThresholdHr} bpm` : null,
      s.lactateThresholdPace != null ? `${Math.floor(s.lactateThresholdPace)}:${String(Math.round((s.lactateThresholdPace % 1) * 60)).padStart(2, "0")}/km` : null,
      s.ftpWatts != null ? `FTP ${s.ftpWatts} W` : null,
    ].filter(Boolean);
    if (schwellen.length) zeilen.push(<Wert key="thr" k="Schwellenwerte" v={schwellen.join(" · ")} />);
    const scores = [
      s.enduranceScore != null ? `Endurance ${s.enduranceScore}` : null,
      s.hillScore != null ? `Hill ${s.hillScore}` : null,
    ].filter(Boolean);
    if (scores.length) zeilen.push(<Wert key="scores" k="Weitere Scores" v={scores.join(" · ")} />);
    const tag = [
      s.steps != null ? `${s.steps.toLocaleString("de-CH")} Schritte` : null,
      s.intensityMinutes != null ? `${s.intensityMinutes} Intensitätsminuten` : null,
      s.averageStress != null ? `Stress ${s.averageStress}` : null,
    ].filter(Boolean);
    // ZWISCHENSTAND, kein Tageswert: diese Zaehler wachsen ueber den Tag.
    // "80 Schritte" um 14:51 neben abgeschlossenen Kennzahlen wie VO2max zu
    // stellen, ohne die Uhrzeit zu nennen, laedt zum Fehlschluss ein.
    if (tag.length) {
      zeilen.push(
        <Wert
          key="tag"
          k={`Heute bisher${standUhrzeit ? ` (Stand ${standUhrzeit})` : ""}`}
          v={tag.join(" · ")}
        />,
      );
    }
    // Die Einheit steht jetzt im Wert selbst (siehe GarminBestleistung) —
    // vorher wurde hier jeder Rekord als Zeit formatiert, auch ein
    // Distanzrekord. `?? []` faengt Schnappschuesse von vor der Umstellung ab.
    const pr = s.bestleistungen ?? [];
    if (pr.length) {
      zeilen.push(<Wert key="pr" k="Bestleistungen" v={pr.map(formatBestleistung).join(" · ")} />);
    }

    // Körper und Alltag — kommen seit dem Katalog-Ausbau mit. Das Gewicht ist
    // der wichtigste davon: daran hängen Kalorienbedarf, g/kg-Richtwerte und
    // das RED-S-Screening, und es war bis dahin schlicht nie befüllt.
    if (s.weightKg != null) zeilen.push(<Wert key="kg" k="Gewicht (Garmin-Waage)" v={`${s.weightKg} kg`} />);
    {
      // Belastungsverträglichkeit steht hier BEWUSST NICHT.
      //
      // Der Endpunkt ist undokumentiert, die Feldnamen sind geraten, und die
      // Einheit ist damit nicht bestimmbar (siehe Kommentar am Feld
      // runningToleranceKm in lib/garminMetrics.ts). Eine Zahl mit der
      // Beschriftung "km/Woche" zu zeigen, von der wir nicht wissen, ob sie
      // Kilometer oder eine Trainingslast ist, wäre eine Falschaussage —
      // dieselbe Klasse wie das frühere "Verhältnis 29.00".
      //
      // Sichtbar ist der Wert samt Rohschlüsseln auf /admin. Sobald der
      // richtige Feldname daraus belegt ist, kommt die Zeile hierher zurück.
    }
    if (s.hydrationMl != null) {
      zeilen.push(
        <Wert
          key="hydro"
          k="Getrunken heute"
          v={`${Math.round(s.hydrationMl)}${s.hydrationZielMl != null ? ` von ${Math.round(s.hydrationZielMl)}` : ""} ml`}
        />,
      );
    }

    const ausruestung = s.wochenblock?.schuhe ?? [];
    if (ausruestung.length) {
      zeilen.push(
        <Wert
          key="schuhe"
          k="Ausrüstung"
          // Ab rund 600 km verliert ein Laufschuh seine Dämpfung — deshalb rot,
          // nicht nur als Zahl. Dieselbe Schwelle wie im Coach-Kontext
          // (SCHUH_WARNSCHWELLE_KM in lib/garminWeekly.ts).
          //
          // Die Schwelle gilt NUR für Schuhe: Garmins Ausrüstungsliste enthält
          // auch Räder, und ein Rad mit 8'000 km ist kein Warnzeichen, sondern
          // ein gut gefahrenes Rad. Vorher färbte genau das die Zeile rot.
          ton={ausruestung.some((g) => istSchuh(g) && g.km != null && g.km >= SCHUH_WARNSCHWELLE_KM) ? "schlecht" : "neutral"}
          v={ausruestung.map((g) => `${g.name} ${g.km != null ? `${Math.round(g.km)} km` : "?"}`).join(" · ")}
        />,
      );
    }
    const geraete = s.wochenblock?.geraete ?? [];
    if (geraete.length) {
      zeilen.push(
        <Wert
          key="geraete"
          k="Geräte"
          v={geraete.map((g) => `${g.name}${g.zuletztGenutzt ? ` (zuletzt ${g.zuletztGenutzt.slice(0, 10)})` : ""}`).join(" · ")}
        />,
      );
    }
    const kalender = s.wochenblock?.geplanteWorkouts ?? [];
    if (kalender.length) {
      zeilen.push(
        <Wert
          key="kalender"
          k="In Garmin geplant"
          v={kalender.slice(0, 4).map((w) => `${w.datum.slice(5)} ${w.titel}`).join(" · ")}
        />,
      );
    }
    const plaene = s.wochenblock?.plaene ?? [];
    if (plaene.length) {
      zeilen.push(<Wert key="plaene" k="Garmin-Trainingsplan läuft" v={plaene.map((p) => p.name).join(" · ")} ton="warn" />);
    }
  }

  const hinweis = alterHinweis(s.date, heute);

  // Die kompakte Karte auf dem Dashboard zeigt nur, was sie hat. Bleibt
  // nichts (aeltere Uhr ohne Trainingsstatus und Readiness, VO2max steht
  // oben in der Belegzeile), entfaellt sie — eine leere Karte mit "Garmin
  // hat nichts geliefert" sah aus wie ein Fehler, und war keiner.
  if (kompakt && zeilen.length === 0) return null;

  return (
    <section className="rounded-2xl border border-surface-border bg-surface p-4">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 className="text-xs font-medium uppercase tracking-wide text-muted">Laut Garmin</h2>
        {/* Das Datum ist wichtig genug fuer die Ueberschrift: der Schnappschuss
            haelt pro Tag einen Stand, und ohne getragene Uhr ist der neueste
            Stand aelter als heute. Ohne diesen Hinweis laese sich ein zwei Tage
            alter Trainingsstatus wie das Urteil von heute. */}
        <span className="text-[11px] text-faint">{hinweis ?? "heute"}</span>
      </div>
      {zeilen.length === 0 ? (
        <p className="text-sm text-muted">
          Garmin hat für diesen Tag keine eigenen Kennzahlen geliefert
          {s.fehlgeschlagen.length > 0 ? ` (${s.fehlgeschlagen.length} Abfragen fehlgeschlagen)` : ""}.
        </p>
      ) : (
        <>
          {zeilen}
          {/* Garmins Begruendung ist meist ein interner Schluessel
              ("HIGH_RT_HIGHEST_SS_AVAILABLE") und kein Satz — so gezeigt sagt
              er dem Athleten nichts und sieht aus wie ein Fehler. Ihn zu
              uebersetzen hiesse raten, also wird er nur angezeigt, wenn Garmin
              wirklich Fliesstext liefert. */}
          {!kompakt && s.readinessFeedback && istFliesstext(s.readinessFeedback) && (
            <p className="mt-2 text-xs text-muted">Garmin dazu: {s.readinessFeedback}</p>
          )}
          {!kompakt && (
            <p className="mt-2 text-[11px] text-faint">
              Direkt von der Uhr gemessen. Fitness, Ermüdung und Form daneben rechnen wir selbst aus deinen Einheiten —
              andere Skala, deshalb bewusst getrennt.
            </p>
          )}
        </>
      )}
    </section>
  );
}
