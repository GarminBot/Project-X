// Die zwei Entscheidungen hinter jeder Registrierung, die bei einem Anbieter
// liegt und auf eine Adresse von uns zeigt — rein, ohne Netz, ohne Datenbank.
//
// ── WARUM EINE GEMEINSAME STELLE ───────────────────────────────────────────
//
// Telegram (Webhook) und Strava (Push-Subscription) speichern beide beim
// Anbieter eine Adresse dieser App. Aendert sich die Adresse — Domainwechsel —,
// zeigen sie ins Leere, und der Anbieter sagt es niemandem. Beim Telegram-Fall
// war das Bittere nicht der Ausfall, sondern dass er sich nicht heilen konnte:
// alle Selbstheilungs-Pfade hingen an einem EINGEHENDEN Aufruf, und genau der
// kam nicht mehr. Deshalb wird aus dem Hintergrund-Takt geprueft
// (lib/registrierungen.ts), und die Entscheidung dazu steht hier EINMAL,
// damit Strava nicht eine zweite, leicht andere Fassung bekommt.
//
// Der Normalfall ("die gemerkte Adresse passt noch") kostet keinen einzigen
// Netzaufruf; alles Uebrige ist gedrosselt.

/** Mindestabstand zwischen zwei Abfragen beim Anbieter. */
export const ABFRAGE_ABSTAND_MS = 30 * 60 * 1000;

export type Vorab = { art: "uebersprungen"; grund: string } | { art: "unveraendert" } | { art: "fragen" };

/**
 * Die Entscheidung VOR dem Netzaufruf.
 *
 * `fehlt` benennt, was fuer diese Registrierung Voraussetzung ist und nicht
 * da ist (Bot-Token, Client-Zugang) — dann passiert gar nichts.
 */
export function entscheideVorab(a: {
  fehlt: string | null;
  erwartet: string;
  gemerkt?: string;
  letzteAbfrage?: number;
  jetzt: number;
}): Vorab {
  if (a.fehlt) return { art: "uebersprungen", grund: a.fehlt };
  // Eine lokale Adresse beim Anbieter zu registrieren wuerde den echten Bot
  // bzw. die echte Subscription auf einen Entwicklungsrechner zeigen lassen —
  // der Kanal waere danach fuer alle tot.
  if (a.erwartet.includes("localhost") || a.erwartet.includes("127.0.0.1")) {
    return { art: "uebersprungen", grund: "lokale Adresse" };
  }
  if (a.gemerkt === a.erwartet) return { art: "unveraendert" };
  if (a.jetzt - (a.letzteAbfrage ?? 0) < ABFRAGE_ABSTAND_MS) {
    return { art: "uebersprungen", grund: "gedrosselt" };
  }
  return { art: "fragen" };
}

export type NachAbfrage =
  | { art: "fehlgeschlagen"; grund: string }
  | { art: "bestaetigt" }
  | { art: "registrieren"; alt: string };

/**
 * Die Entscheidung NACH der Abfrage.
 *
 * `registriert` ist, was der Anbieter tatsaechlich hat — null, wenn er nicht
 * antwortete. Bei Strava koennen es mehrere Eintraege sein; der Aufrufer
 * reicht den passenden durch oder die Aufzaehlung der falschen als `alt`.
 */
export function entscheideNachAbfrage(
  erwartet: string,
  registriert: string | null,
  anbieter = "der Anbieter",
): NachAbfrage {
  if (registriert === null) return { art: "fehlgeschlagen", grund: `${anbieter} nicht erreichbar` };
  // Passt bereits — nur unser Gedaechtnis war leer (die Zeile stammt aus der
  // Zeit vor diesem Feld). Keine Neuregistrierung noetig.
  if (registriert === erwartet) return { art: "bestaetigt" };
  return { art: "registrieren", alt: registriert || "(keine)" };
}

/** Was eine Pruefung am Ende meldet — fuer Log, /admin und Tests dieselbe Form. */
export type Lage =
  | { art: "uebersprungen"; grund: string }
  | { art: "unveraendert" }
  | { art: "bestaetigt"; url: string }
  | { art: "neu-registriert"; alt: string; neu: string }
  | { art: "fehlgeschlagen"; grund: string };

/** Kurztext fuer /admin und das Log. */
export function lageText(l: Lage): string {
  switch (l.art) {
    case "uebersprungen":
      return `übersprungen (${l.grund})`;
    case "unveraendert":
      return "unverändert — gemerkte Adresse passt, kein Netzaufruf";
    case "bestaetigt":
      return `bestätigt: ${l.url}`;
    case "neu-registriert":
      return `neu registriert: ${l.alt} → ${l.neu}`;
    case "fehlgeschlagen":
      return `fehlgeschlagen: ${l.grund}`;
  }
}
