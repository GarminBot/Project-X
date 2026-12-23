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

import { gleicheRhrMethode } from "./restingHrMethod";
import { schlafGuete } from "./engines/schlafGuete";
import type { TagesDetail } from "@/db/schema";
import { EREIGNIS_ALARM_NAMEN } from "./healthkit/typen";
import { FIEBER_AB_C, UNTERHALB_NAMEN } from "./krankheit";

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
  /**
   * Wie dieser Ruhepuls zustande kam (lib/restingHrMethod.ts).
   *
   * Ohne diese Angabe verglich die Pruefung unten Garmins eigenen Ruhepuls
   * von heute gegen eine Norm aus unserer 4-6 bpm zu tiefen Naeherung — an
   * echten Produktionsdaten ergab das ein Delta von 4.67 bpm bei einer
   * Hinweis-Schwelle von 5. Der Athlet stand damit 0.33 bpm vor einer
   * Telegram-Nachricht "Ruhepuls erhoeht", die ausschliesslich ein
   * Definitionsunterschied gewesen waere.
   */
  restingHrMethod?: string | null;
  hrv: number | null;
  sleepHours: number | null;
  /**
   * Urteil des Geraets, ob die Nacht fertig gewertet ist (Garmin
   * "AUTO_TENTATIVE", WHOOP "PENDING_SCORE" = wird noch korrigiert).
   *
   * Ohne diese Angabe konnte ein Schlaf-Alarm ueber einen halb geschriebenen
   * Wert urteilen — genau der urspruenglich gemeldete Fehler ("nur 3 Stunden
   * Schlaf" um 05:04, endgueltig waren es 4.6 h), nur in einem spaeteren
   * Zeitfenster: die Aufwach-Schranke laesst einen vorlaeufigen Wert durch,
   * sobald die Wartezeit abgelaufen ist. Der Morgengruss sagt dem Modell in
   * dem Fall ausdruecklich, dass der Wert vorlaeufig ist — der Alarm hatte
   * diese Absicherung nicht und verbraucht danach den Tages-Schluessel, eine
   * Korrektur kommt also nie.
   */
  sleepStatus?: string | null;
  /** Apple-Tageswerte ohne Spalte: Ereignisse der Uhr, Koerpertemperatur, Symptome. */
  tagesDetail?: TagesDetail | null;
  /** Handgelenktemperatur der Nacht (sleep_detail.handgelenkTempC) — Abweichung von der eigenen Norm. */
  handgelenkTempC?: number | null;
  /** Dieselbe Abweichung, fertig gerechnet von der Uhr (Garmin). Zaehlt nur ohne eigene Rechnung. */
  hautAbweichungC?: number | null;
};

// Mindestens so viele Vergleichstage, sonst ist eine "Abweichung" bedeutungslos.
const MIN_BASELINE_DAYS = 7;
// Der aktuelle Tag darf nicht in seine eigene Vergleichsgrundlage einfliessen.
const BASELINE_SKIP_DAYS = 1;
const BASELINE_WINDOW_DAYS = 60;

/**
 * Die Schwellen. Vorgaben aus Abschnitt 5.2 des Referenzdokuments:
 * Ruhepuls +5 bpm über der eigenen Norm ist ein Warnsignal, HRV unterhalb
 * Baseline minus 1.5 Standardabweichungen ebenso. Als ALARM (einer sofortigen
 * Nachricht wert) gilt jeweils erst der deutlich stärkere Ausschlag.
 *
 * Überschreibbar über /admin (lib/engines/settings.ts) — die Zahlen hier sind
 * die Rückfallebene, nicht die einzige Wahrheit.
 */
export type Schwellen = {
  rhrHinweisDelta: number;
  rhrAlarmDelta: number;
  rhrAbsolutAlarm: number;
  hrvHinweisSd: number;
  hrvAlarmSd: number;
  schlafHinweisH: number;
  schlafAlarmH: number;
  /** Koerpertemperatur, ab der Fieber gilt (11.2). */
  fieberAlarmC: number;
  /** Handgelenktemperatur ueber der eigenen Norm der letzten Naechte, ab der ein Hinweis kommt. */
  handgelenkHinweisC: number;
};

const STANDARD: Schwellen = {
  rhrHinweisDelta: 5,
  rhrAlarmDelta: 10,
  // Absolute Notbremse, unabhängig von der Baseline: ein Ruhepuls in dieser
  // Höhe gehört angesprochen, auch wenn die Vergleichswerte fehlen.
  rhrAbsolutAlarm: 90,
  hrvHinweisSd: 1.5,
  hrvAlarmSd: 2.5,
  // Deutlich zu wenig Schlaf. Unter 4 Stunden ist keine Trainingsfrage mehr.
  schlafHinweisH: 5,
  schlafAlarmH: 4,
  fieberAlarmC: FIEBER_AB_C,
  // Apple selbst meldet Abweichungen ab etwa 0.3-0.5 °C; 0.5 ist die
  // vorsichtige Seite — die Nacht-Temperatur schwankt mit Raumklima und Decke.
  handgelenkHinweisC: 0.5,
};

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
export function detectHealthAlerts(days: AlertDay[], opts: Partial<Schwellen> = {}): HealthAlert[] {
  const S = { ...STANDARD, ...opts };
  const heute = days[0];
  if (!heute) return [];

  const basis = days.slice(BASELINE_SKIP_DAYS, BASELINE_SKIP_DAYS + BASELINE_WINDOW_DAYS);
  const alerts: HealthAlert[] = [];

  // ── Ruhepuls ────────────────────────────────────────────────────────────
  if (heute.restingHr != null) {
    if (heute.restingHr >= S.rhrAbsolutAlarm) {
      alerts.push({
        level: "alarm",
        key: `rhr-absolut-${heute.date}`,
        titel: "Ruhepuls sehr hoch",
        detail: `Ruhepuls heute ${heute.restingHr} bpm — das ist unabhängig von jeder Vergleichsgrundlage auffällig hoch.`,
      });
    } else {
      // NUR Vergleichstage DERSELBEN Methode — siehe AlertDay.restingHrMethod.
      const werte = basis
        .filter((d) => d.restingHr != null && gleicheRhrMethode(d.restingHrMethod, heute.restingHrMethod))
        .map((d) => d.restingHr as number);
      if (werte.length >= MIN_BASELINE_DAYS) {
        const norm = mittel(werte);
        const delta = heute.restingHr - norm;
        if (delta >= S.rhrAlarmDelta) {
          alerts.push({
            level: "alarm",
            key: `rhr-${heute.date}`,
            titel: "Ruhepuls deutlich erhöht",
            detail: `Ruhepuls heute ${heute.restingHr} bpm gegenüber deiner Norm von ${Math.round(norm)} bpm (+${Math.round(delta)}).`,
          });
        } else if (delta >= S.rhrHinweisDelta) {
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
        if (abweichung >= S.hrvAlarmSd) {
          alerts.push({
            level: "alarm",
            key: `hrv-${heute.date}`,
            titel: "HRV stark unter der Norm",
            detail: `HRV heute ${Math.round(heute.hrv)} ms gegenüber deiner Norm von ${Math.round(norm)} ms — das sind ${abweichung.toFixed(1)} Standardabweichungen darunter.`,
          });
        } else if (abweichung >= S.hrvHinweisSd) {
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
  // Ein noch vorlaeufiger Wert taugt nicht fuer einen Alarm: er waechst
  // typischerweise noch deutlich (live belegt: 4.1 h vorlaeufig wurden 10.3 h).
  // GEAENDERT AM 18.08.: geprueft wird jetzt auf BESTAETIGT, nicht auf
  // "nicht vorlaeufig". Das alte Muster (/TENTATIVE|PENDING/) hat bei Garmin
  // ueber 90 Naechte kein einziges Mal gegriffen — ein Teil-Scan mit Status
  // `enhanced_confirmed` lief also ungebremst in den Alarm. Und ein Alarm ist
  // der schlimmste Ort dafuer: "Nur 4 Stunden Schlaf" ist alarmierend
  // formuliert und schlicht falsch, wenn es 10 waren.
  //
  // Ein Wert ohne Status (Polar, Suunto, Oura, Apple Health) zaehlt weiterhin —
  // dort gibt es keine Bestaetigung, und ohne diese Ausnahme koennte fuer diese
  // Quellen nie ein Schlaf-Alarm entstehen.
  const g = schlafGuete(heute.sleepStatus);
  const schlafBelastbar = g === "final" || g === "unbekannt";
  if (heute.sleepHours != null && schlafBelastbar) {
    if (heute.sleepHours < S.schlafAlarmH) {
      alerts.push({
        level: "alarm",
        key: `schlaf-${heute.date}`,
        titel: "Sehr wenig Schlaf",
        detail: `Nur ${heute.sleepHours} Stunden Schlaf letzte Nacht.`,
      });
    } else if (heute.sleepHours < S.schlafHinweisH) {
      alerts.push({
        level: "hinweis",
        key: `schlaf-${heute.date}`,
        titel: "Wenig Schlaf",
        detail: `${heute.sleepHours} Stunden Schlaf letzte Nacht.`,
      });
    }
  }

  // ── Ereignisse der Uhr (Apple) ─────────────────────────────────────────
  //
  // Unregelmaessiger Herzrhythmus, hoher Ruhepuls-Alarm und Schlafapnoe-Hinweis
  // sind Apples EIGENE Warnungen — die Uhr hat sie dem Athleten schon
  // gezeigt. Hier zaehlen sie als Alarm, weil sie in die Trainingsentscheidung
  // gehoeren (kein hartes Training an so einem Tag), nicht als Diagnose.
  const ereignisse = (heute.tagesDetail?.ereignisse ?? []).filter((e) => EREIGNIS_ALARM_NAMEN.some((n) => e.startsWith(n)));
  if (ereignisse.length > 0) {
    alerts.push({
      level: "alarm",
      key: `ereignis-${heute.date}`,
      titel: "Warnung der Uhr",
      detail: `Deine Uhr hat gemeldet: ${ereignisse.join(", ")}. Heute nichts Hartes — und wenn sich das wiederholt, aerztlich abklaeren lassen.`,
    });
  }

  // ── Fieber und Krankheitszeichen (11.2) ────────────────────────────────
  const temp = heute.tagesDetail?.koerpertempC;
  if (temp != null && temp >= S.fieberAlarmC) {
    alerts.push({
      level: "alarm",
      key: `fieber-${heute.date}`,
      titel: "Fieber",
      detail: `Koerpertemperatur ${temp.toFixed(1)} °C — Trainingsstopp, bis 48 h fieberfrei (Abschnitt 11.2).`,
    });
  }
  const symptome = Object.keys(heute.tagesDetail?.symptome ?? {}).filter((n) => UNTERHALB_NAMEN.has(n));
  if (symptome.length > 0) {
    // Hinweis, kein Alarm: die Athletin hat es selbst eingetragen und weiss
    // es. Die Konsequenz zieht das Tages-Gate (lib/krankheit.ts), nicht eine
    // weitere Nachricht.
    alerts.push({
      level: "hinweis",
      key: `symptome-${heute.date}`,
      titel: "Krankheitszeichen eingetragen",
      detail: `${symptome.join(", ")} — unterhalb des Halses, also Trainingsstopp bis 48 h symptomfrei (Abschnitt 11.2).`,
    });
  }

  // ── Handgelenktemperatur ───────────────────────────────────────────────
  //
  // Nur gegen die EIGENE Norm der letzten 14 Naechte, nie absolut: der Wert
  // liegt geraeteabhaengig ein bis zwei Grad unter der Kerntemperatur. Und nur
  // ein Hinweis — bei Athletinnen ist ein Anstieg um 0.3-0.5 °C in der
  // Lutealphase erwartbar (RF-01), die Formulierung sagt das dazu.
  const naechte = basis
    .slice(0, 14)
    .map((d) => d.handgelenkTempC)
    .filter((v): v is number => v != null);
  const abweichung = heute.handgelenkTempC != null && naechte.length >= MIN_BASELINE_DAYS ? heute.handgelenkTempC - mittel(naechte) : heute.hautAbweichungC;
  if (abweichung != null && abweichung >= S.handgelenkHinweisC) {
    alerts.push({
      level: "hinweis",
      key: `handgelenk-${heute.date}`,
      titel: "Handgelenktemperatur erhoeht",
      detail: `+${abweichung.toFixed(1)} °C ueber deiner Norm der letzten Naechte — oft ein fruehes Zeichen eines Infekts, bei Athletinnen auch der zweiten Zyklushaelfte.`,
    });
  }

  return alerts;
}

/** Nur Alarme rechtfertigen eine ungefragte Nachricht (und damit Tokens). */
export function hatAlarm(alerts: HealthAlert[]): boolean {
  return alerts.some((a) => a.level === "alarm");
}
