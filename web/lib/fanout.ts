// Fan-out: eine Invocation je Athlet statt einer Schleife fuer alle.
//
// ── DAS GEMESSENE PROBLEM ──────────────────────────────────────────────────
//
// Aus der Puls-Spur der Produktion am 25.08.:
//   lauf-activity-check   angesehen=2 vertagt=2 fehler=0 dauer=41s reserve=34s
//
// Bei VIER Athleten schafft die Schleife zwei pro Tick. Sichtbare Folge: zwei
// Konten zuletzt vor 5 Minuten bearbeitet, zwei vor 25 — exakt jeder zweite
// Tick. Die 25-Minuten-Zusage (lib/proactive.ts MAX_SYNC_GAP_MS) steht damit
// heute schon auf der Kippe.
//
// lib/cronBudget.ts sagt den Weg selbst voraus: "Der richtige Hebel bei mehr
// Konten ist deshalb nicht die Reserve, sondern erst Beobachtbarkeit und dann
// ggf. Fan-out". Die Beobachtbarkeit steht (merkeLauf, kontingent-strava).
//
// ── WAS FAN-OUT NICHT IST ──────────────────────────────────────────────────
//
// Der Weg zu 1000 Athleten. Er hebt den Durchsatz von 2 auf rund 16 pro Tick;
// die 25-Minuten-Zusage haelt damit bis etwa 40 Athleten. Darueber ist nicht
// die Invocation die Grenze, sondern die Runde — und dann sind zuerst der
// Strava-Webhook und eine vorgefilterte Kandidatenliste dran, nicht mehr
// Bahnen.
import { verbindungsArt } from "@/db";
import { BEDARF_SYNC_MS } from "@/lib/cronBudget";

// ── WARUM NUR EIN VIERTEL DER KAPAZITAET ───────────────────────────────────
//
// Neben dem Hintergrund-Takt laufen Seitenaufrufe, Webhooks und interne
// Routen ueber dieselbe Datenbank. Und es gibt bereits heute Stellen, die
// mehrere Verbindungen gleichzeitig halten (lib/calendar/sync.ts faehrt die
// Kalender eines Athleten in Promise.all). Die drei Verbindungen je Invocation
// (db/index.ts, max: 3) sind also kein Sicherheitspuffer, sondern ein
// erreichbarer Wert.
const FANOUT_ANTEIL = 0.25;

// ── UND WARUM NOCH EINMAL HALBIERT ─────────────────────────────────────────
//
// Ein Arbeiter kann selbst eine WEITERE Invocation anstossen: der proaktive
// Lauf ruft dispatchWatchSync bzw. dispatchInternal (Uhr-Push, Plan-Rueckfall)
// gegen /api/internal/plan-regenerate. Der ausloesende fetch wird nach
// Sekunden abgebrochen, das Kind laeuft aber mit eigenem Pool weiter. Wer nur
// die Arbeiter zaehlt, unterschaetzt die Verbindungen um den Faktor zwei.
//
// EHRLICHE GRENZE: 1 ist eine Obergrenze aus der Code-Struktur (drei
// Anstoss-Stellen, aber dispatchWatchSync hat eine 20-Sekunden-Sperre und der
// Plan-Rueckfall greift nur bei laufendem Batch), keine Messung.
const KINDER_JE_ARBEITER = 1;

/** Deckel unabhaengig von der Datenbank — gegen einen Rechenfehler oben. */
const FANOUT_OBERGRENZE = 16;

/** Wie lange der Verteiler hoechstens auf EINEN Arbeiter wartet. */
export const WORKER_FRIST_MS = 30_000;

/** Wieviele Athleten pro Tick hoechstens einen Strava-Sync bekommen. */
export const STRAVA_MAX_PRO_TICK = 20;

/**
 * Wie viele Bahnen gleichzeitig laufen duerfen.
 *
 * Abgeleitet aus der TATSAECHLICHEN Datenbankverbindung, nicht eingetragen:
 * eine falsch gesetzte Umgebungsvariable soll keinen Ausfall ausloesen
 * koennen. Steht dort der Session-Pooler (Port 5432, rund fuenf gleichzeitige
 * Invocations), bremst sich der Fan-out von selbst auf 1, statt die Datenbank
 * umzuwerfen.
 *
 * @param admin Wert aus den Engine-Einstellungen. 0 heisst "ableiten". Er darf
 *   nur SENKEN — ein zu hoher Wert im Formular ueberstimmt die Ableitung nicht.
 * @param verbindung Nur fuer Tests. verbindungsArt() liest die Adresse beim
 *   Import des Moduls, laesst sich also nicht pro Fall variieren — ohne diesen
 *   Parameter waere von fuenf Verbindungsarten genau eine pruefbar.
 */
export function gleichzeitigkeit(
  admin?: number | null,
  verbindung?: { art: string; maxInvocations: number | null },
): { k: number; grund: string } {
  const v = verbindung ?? verbindungsArt();
  if (v.maxInvocations == null) {
    // lokal, unbekannt, oder der String war nicht lesbar. Der Ausfallmodus ist
    // der Status quo, nie null.
    return { k: 1, grund: `${v.art}: Kapazität unbekannt — sequenziell wie bisher` };
  }
  const abgeleitet = Math.min(
    Math.floor((v.maxInvocations * FANOUT_ANTEIL) / (1 + KINDER_JE_ARBEITER)),
    FANOUT_OBERGRENZE,
  );
  const k = Math.max(1, admin != null && admin > 0 ? Math.min(admin, abgeleitet) : abgeleitet);
  const grund =
    admin != null && admin > 0 && admin < abgeleitet
      ? `${v.art}: ${abgeleitet} möglich, auf ${k} begrenzt (Einstellung)`
      : `${v.art} (${v.maxInvocations} Invocations): ${k} Bahnen`;
  return { k, grund };
}

/**
 * Den gemessenen Stand aus der Puls-Notiz lesen.
 *
 * Gemeinsam mit der Anzeige auf /admin, damit Anzeige und Bremse nicht
 * auseinanderlaufen — sie lesen dieselbe Zeile, die merkeKontingent schreibt
 * (Format: "lesen/tag 164/2000 (8 %)").
 */
export function kontingentProzent(note: string | null | undefined): number | null {
  const t = note?.match(/\((\d+) %\)/)?.[1];
  const n = t == null ? NaN : Number(t);
  return Number.isFinite(n) ? n : null;
}

/**
 * Wie viele Athleten in DIESEM Tick einen Strava-Sync bekommen duerfen.
 *
 * ── WARUM EINE OBERGRENZE UND KEINE INTERVALLFORMEL ────────────────────────
 *
 * Stravas Kontingent gehoert der ganzen Anwendung (gemessen am 25.08.:
 * 200/2000 lesen, Stand 164/2000 bei vier Athleten und halbem Durchsatz). Der
 * naheliegende Weg waere, daraus einen Mindestabstand je Athlet zu rechnen.
 * Genau das ist im Entwurf schiefgegangen — die Formel war um den Faktor zwei
 * daneben und haette den Abstand bei vier Athleten von 4 auf 17 Minuten
 * vervierfacht, ohne dass es jemandem aufgefallen waere.
 *
 * Eine Obergrenze pro Tick braucht keine Rechnung. Weil die Athletenliste
 * ohnehin nach lastBackgroundCheckAt rotiert, verteilt sie sich von selbst
 * gleichmaessig: bei 100 Athleten und C = 8 bekommt jeder alle rund fuenf
 * Ticks Strava, ohne dass irgendwo eine Zahl gepflegt wird.
 *
 * Und sie wirkt auch dann, wenn der gemessene Stand gar nicht lesbar ist.
 */
export function stravaDeckel(prozent: number | null, gesperrt: boolean): number {
  if (gesperrt) return 0;
  if (prozent == null) return STRAVA_MAX_PRO_TICK;
  if (prozent >= 80) return 3;
  if (prozent >= 50) return 8;
  return STRAVA_MAX_PRO_TICK;
}

export type VerteilLage = {
  /** Wieviele Athleten tatsaechlich angestossen wurden. */
  gestartet: number;
  /** Aus Zeitgruenden gar nicht erst angestossen. */
  vertagt: number;
  /** Die laengste beobachtete Wartezeit — Grundlage fuer den naechsten Start. */
  wartezeitMaxMs: number;
};

/**
 * Athleten auf k Bahnen verteilen.
 *
 * ── WARUM EIN EIGENER ZEITPLAN STATT budget.miss() ─────────────────────────
 *
 * cronBudget misst die Dauer eines Durchgangs und verlangt vor jedem Start,
 * dass ein KOMPLETTER weiterer hineinpasst — mit dem MAXIMUM aller bisherigen
 * Dauern mal 1.4. Das ist fuer eine sequenzielle Schleife genau richtig.
 *
 * Fuer den Verteiler waere es falsch, und zwar auf eine Art, die sich selbst
 * verstaerkt: laeuft EIN Arbeiter in die Frist (30 s), ergaebe die Regel eine
 * Reserve von 42 s. Die liegt ueber dem nutzbaren Budget — ab diesem Moment
 * duerfte KEINE Bahn mehr starten, unabhaengig davon, wieviel Zeit noch da
 * ist. Ein einziger langsamer Athlet legte den ganzen Tick lahm.
 *
 * Der Grund fuer den Unterschied ist sachlich: der Verteiler misst nicht
 * Arbeit, sondern WARTEN auf eine Antwort. Bricht er ab, laeuft der Arbeiter
 * weiter — belegt in lib/plan.ts, wo eine angestossene Invocation nachweislich
 * 58 Sekunden weiterlief, lange nach dem Abbruch des ausloesenden fetch. Ein
 * zu optimistischer Verteiler verliert Buchhaltung, nicht Arbeit. Genau
 * umgekehrt als bei der Schleife, wo Optimismus den Rest des Laufs kostet.
 */
export async function verteile<T>(
  ids: readonly string[],
  k: number,
  endetUm: number,
  arbeite: (userId: string, index: number) => Promise<T>,
): Promise<{ ergebnisse: T[]; lage: VerteilLage }> {
  const ergebnisse: T[] = [];
  let naechster = 0;
  let vertagt = 0;
  let wartezeitMaxMs = 0;
  // Reserve fuer das, was nach der letzten Bahn noch passieren muss (Zaehler
  // schreiben, Alarm pruefen, antworten).
  const ABSCHLUSS_RESERVE_MS = 3_000;

  const erwarteteWartezeit = () =>
    Math.min(Math.max(wartezeitMaxMs, BEDARF_SYNC_MS), WORKER_FRIST_MS);

  async function bahn() {
    for (;;) {
      if (naechster >= ids.length) return;
      if (Date.now() + erwarteteWartezeit() + ABSCHLUSS_RESERVE_MS > endetUm) {
        // Alle uebrigen sind vertagt — einmal zaehlen, nicht je Bahn.
        vertagt = ids.length - naechster;
        naechster = ids.length;
        return;
      }
      const i = naechster++;
      const t0 = Date.now();
      try {
        ergebnisse.push(await arbeite(ids[i], i));
      } finally {
        // Auch ein fehlgeschlagener Versuch hat gewartet.
        wartezeitMaxMs = Math.max(wartezeitMaxMs, Date.now() - t0);
      }
    }
  }

  await Promise.all(Array.from({ length: Math.max(1, k) }, () => bahn()));
  return { ergebnisse, lage: { gestartet: ergebnisse.length, vertagt, wartezeitMaxMs } };
}
