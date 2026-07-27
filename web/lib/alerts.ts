// Alarmschwellen für Gesundheitsdaten — reine Rechnung, KEIN Modellaufruf.
//
// WARUM SO: Der Athlet wollte eine Warnung bei stark abweichenden Werten
// (Beispiel: deutlich zu hoher Ruhepuls), aber ausdrücklich NICHT für jede
// Messung einen KI-Aufruf bezahlen. Deshalb entscheidet Code, OB überhaupt
// etwas Ungewöhnliches vorliegt; erst wenn ja, formuliert das Modell EINE
// Nachricht. Ohne Auffälligkeit kostet die Prüfung nichts ausser einer
// Datenbankabfrage.
//
// Die Schwellen stammen aus Abschnitt 5 des Referenzdokuments (Adaptive
// Steuerung / Overreaching), nicht aus dem Bauch — dieselbe Grundlage, auf
// der auch lib/overload.ts arbeitet. Der Unterschied: overload.ts beurteilt
// den TRAININGSZUSTAND über Tage hinweg und fliesst in den Coach-Kontext ein;
// diese Datei sucht nach einem einzelnen Wert, der HEUTE aus dem Rahmen fällt
// und eine sofortige Rückmeldung rechtfertigt.

export type AlertLevel = "alarm" | "hinweis";

export type HealthAlert = {
  level: AlertLevel;
  /** Stabiler Schlüssel für die Entprellung — pro Tag höchstens einmal. */
  key: string;
  titel: string;
  /** Fertige Klartext-Zeile mit den echten Zahlen, geht so an das Modell. */
  detail: string;
};

export type AlertDay = {
  date: string;
  restingHr: number | null;
  hrv: number | null;
  sleepHours: number | null;
};

// Mindestens so viele Vergleichstage, sonst ist eine "Abweichung" bedeutungslos.
const MIN_BASELINE_DAYS = 7;
// Der aktuelle Tag darf nicht in seine eigene Vergleichsgrundlage einfliessen.
const BASELINE_SKIP_DAYS = 1;
const BASELINE_WINDOW_DAYS = 60;

// Abschnitt 5.2: Ruhepuls +5 bpm über der eigenen Norm ist ein Warnsignal.
// Als ALARM (also einer sofortigen Nachricht wert) gilt erst das Doppelte —
// darunter greift bereits die ruhigere Einordnung im Morgen-Briefing.
const RHR_HINWEIS_DELTA = 5;
const RHR_ALARM_DELTA = 10;
// Absolute Notbremse, unabhängig von der Baseline: ein Ruhepuls in dieser
// Höhe gehört angesprochen, auch wenn die Vergleichswerte fehlen.
const RHR_ABSOLUT_ALARM = 90;

// Abschnitt 5.2: HRV unterhalb Baseline minus 1.5 Standardabweichungen.
const HRV_HINWEIS_SD = 1.5;
const HRV_ALARM_SD = 2.5;

// Deutlich zu wenig Schlaf. Unter 4 Stunden ist keine Trainingsfrage mehr.
const SCHLAF_HINWEIS_H = 5;
const SCHLAF_ALARM_H = 4;

function mittel(werte: number[]): number {
  return werte.reduce((s, v) => s + v, 0) / werte.length;
}

function standardabweichung(werte: number[], m: number): number {
  if (werte.length < 2) return 0;
  return Math.sqrt(werte.reduce((s, v) => s + (v - m) ** 2, 0) / (werte.length - 1));
}

/**
 * Prüft den neuesten Tag gegen die eigene Norm der Vortage.
 * `days` erwartet den neuesten Tag zuerst.
 */
export function detectHealthAlerts(days: AlertDay[]): HealthAlert[] {
  const heute = days[0];
  if (!heute) return [];

  const basis = days.slice(BASELINE_SKIP_DAYS, BASELINE_SKIP_DAYS + BASELINE_WINDOW_DAYS);
  const alerts: HealthAlert[] = [];

  // ── Ruhepuls ────────────────────────────────────────────────────────────
  if (heute.restingHr != null) {
    if (heute.restingHr >= RHR_ABSOLUT_ALARM) {
      alerts.push({
        level: "alarm",
        key: `rhr-absolut-${heute.date}`,
        titel: "Ruhepuls sehr hoch",
        detail: `Ruhepuls heute ${heute.restingHr} bpm — das ist unabhängig von jeder Vergleichsgrundlage auffällig hoch.`,
      });
    } else {
      const werte = basis.map((d) => d.restingHr).filter((v): v is number => v != null);
      if (werte.length >= MIN_BASELINE_DAYS) {
        const norm = mittel(werte);
        const delta = heute.restingHr - norm;
        if (delta >= RHR_ALARM_DELTA) {
          alerts.push({
            level: "alarm",
            key: `rhr-${heute.date}`,
            titel: "Ruhepuls deutlich erhöht",
            detail: `Ruhepuls heute ${heute.restingHr} bpm gegenüber deiner Norm von ${Math.round(norm)} bpm (+${Math.round(delta)}).`,
          });
        } else if (delta >= RHR_HINWEIS_DELTA) {
          alerts.push({
            level: "hinweis",
            key: `rhr-${heute.date}`,
            titel: "Ruhepuls erhöht",
            detail: `Ruhepuls heute ${heute.restingHr} bpm, Norm ${Math.round(norm)} bpm (+${Math.round(delta)}).`,
          });
        }
      }
    }
  }

  // ── HRV ─────────────────────────────────────────────────────────────────
  if (heute.hrv != null) {
    const werte = basis.map((d) => d.hrv).filter((v): v is number => v != null);
    if (werte.length >= MIN_BASELINE_DAYS) {
      const norm = mittel(werte);
      const sd = standardabweichung(werte, norm);
      // Untergrenze für die Streuung: echte HRV schwankt von Nacht zu Nacht
      // immer um einige Millisekunden. Eine fast konstante Reihe (z.B. weil
      // das Gerät nur gerundete Werte liefert) würde sonst schon bei einer
      // Abweichung von 2 ms zweistellige Standardabweichungen ergeben — und
      // damit einen Alarm, der nichts bedeutet.
      const MIN_SD = 2;
      if (sd >= MIN_SD) {
        const abweichung = (norm - heute.hrv) / sd;
        if (abweichung >= HRV_ALARM_SD) {
          alerts.push({
            level: "alarm",
            key: `hrv-${heute.date}`,
            titel: "HRV stark unter der Norm",
            detail: `HRV heute ${Math.round(heute.hrv)} ms gegenüber deiner Norm von ${Math.round(norm)} ms — das sind ${abweichung.toFixed(1)} Standardabweichungen darunter.`,
          });
        } else if (abweichung >= HRV_HINWEIS_SD) {
          alerts.push({
            level: "hinweis",
            key: `hrv-${heute.date}`,
            titel: "HRV unter der Norm",
            detail: `HRV heute ${Math.round(heute.hrv)} ms, Norm ${Math.round(norm)} ms.`,
          });
        }
      }
    }
  }

  // ── Schlaf ──────────────────────────────────────────────────────────────
  if (heute.sleepHours != null) {
    if (heute.sleepHours < SCHLAF_ALARM_H) {
      alerts.push({
        level: "alarm",
        key: `schlaf-${heute.date}`,
        titel: "Sehr wenig Schlaf",
        detail: `Nur ${heute.sleepHours} Stunden Schlaf letzte Nacht.`,
      });
    } else if (heute.sleepHours < SCHLAF_HINWEIS_H) {
      alerts.push({
        level: "hinweis",
        key: `schlaf-${heute.date}`,
        titel: "Wenig Schlaf",
        detail: `${heute.sleepHours} Stunden Schlaf letzte Nacht.`,
      });
    }
  }

  return alerts;
}

/** Nur Alarme rechtfertigen eine ungefragte Nachricht (und damit Tokens). */
export function hatAlarm(alerts: HealthAlert[]): boolean {
  return alerts.some((a) => a.level === "alarm");
}
