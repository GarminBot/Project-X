// Wie belastbar ist der Schlafwert, den wir gerade sehen?
//
// ── DER FALL, DER DAS AUSGELOEST HAT ────────────────────────────────────────
// Die Uhr verliert die Verbindung zum Handy. Sie synchronisiert nicht mehr,
// und in Garmins Cloud steht ein TEIL-SCAN: 4 Stunden, obwohl es 10 waren.
// Unsere Naeherung ("der Wert hat sich seit 12 Minuten nicht bewegt") liest
// genau diesen Zustand falsch — er ist maximal stabil, weil gar nichts mehr
// nachkommt. Die Morgennachricht ging mit 4 h raus.
//
// ── WARUM `lastSyncedAt` DAS NICHT LOEST ────────────────────────────────────
// Naheliegend waere: "ist seit dem Nachtende ueberhaupt noch synchronisiert
// worden?" Das hilft hier NICHT. Unser Sync fragt Garmins CLOUD, nicht die
// Uhr — er laeuft erfolgreich durch und liefert denselben Teil-Scan zurueck.
// `lastSyncedAt` ist also frisch, obwohl die Uhr seit Stunden weg ist. Der
// Wert deckt nur den anderen Fall ab (unser eigener Sync steht still), und
// dafuer wird er auch benutzt — aber er ist nicht die Antwort auf den Teil-Scan.
//
// ── WAS TATSAECHLICH UNTERSCHEIDET ──────────────────────────────────────────
// Zwei Signale, beide an Produktionsdaten belegt:
//
//   1. GARMINS EIGENER STATUS. Ueber die gesamte Historie (05.07.-18.08.,
//      90 Naechte) kommen genau zwei Werte vor:
//        enhanced_confirmed_final   84x   fertig
//        enhanced_confirmed          6x   gewertet, aber nicht bestaetigt
//      `AUTO_TENTATIVE` kam NIE vor — die bisherige Vorlaeufig-Erkennung
//      (/TENTATIVE|PENDING/) hat fuer Garmin also kein einziges Mal gegriffen.
//      Der real riskante Zustand ist `enhanced_confirmed`, und der fiel bisher
//      durch beide Pruefungen in die Naeherung.
//
//   2. PLAUSIBILITAET GEGEN DIE EIGENE NORM. Ein Teil-Scan ist per Definition
//      zu KURZ, nie zu lang. Vier Stunden bei einem Athleten, der im Schnitt
//      acht schlaeft, sind zusammen mit einem nicht bestaetigten Status ein
//      starkes Signal — allein ist jedes der beiden zu schwach.

/**
 * Wie sicher ist die Zahl?
 *
 *  - `final`      Das Geraet sagt ausdruecklich "fertig gewertet".
 *  - `gewertet`   Gewertet, aber nicht bestaetigt (Garmin `enhanced_confirmed`).
 *                 Meistens richtig, kann sich aber noch aendern.
 *  - `vorlaeufig` Das Geraet sagt ausdruecklich "vorlaeufig" (WHOOP
 *                 `PENDING_SCORE`, Garmin `AUTO_TENTATIVE`).
 *  - `unbekannt`  Kein Status — die Quelle liefert keinen (Polar, Suunto,
 *                 Oura, Apple Health).
 */
export type SchlafGuete = "final" | "gewertet" | "vorlaeufig" | "unbekannt";

export function schlafGuete(status: string | null | undefined): SchlafGuete {
  const s = (status ?? "").trim();
  if (!s) return "unbekannt";
  if (/TENTATIVE|PENDING/i.test(s)) return "vorlaeufig";
  // Reihenfolge zaehlt: "enhanced_confirmed_final" enthaelt BEIDE Muster, und
  // nur die Endung entscheidet.
  if (/FINAL|SCORED|COMPLETE/i.test(s)) return "final";
  if (/CONFIRMED|ENHANCED/i.test(s)) return "gewertet";
  return "unbekannt";
}

/** Darf die Zahl als Tatsache genannt werden? */
export const istBestaetigt = (status: string | null | undefined): boolean => schlafGuete(status) === "final";

/**
 * Anteil der eigenen Norm, unter dem ein nicht bestaetigter Wert verdaechtig
 * wird. 0.6 = ein Athlet mit 8 h Schnitt wird ab unter 4.8 h geprueft.
 *
 * Bewusst grosszuegig: eine echte kurze Nacht (Schichtdienst, Reise, schlecht
 * geschlafen) soll NICHT dauernd blockiert werden. Verdaechtig wird es erst
 * zusammen mit einem nicht bestaetigten Status.
 */
export const TEILSCAN_ANTEIL = 0.6;

/** Unter diesem Absolutwert ist es unabhaengig von der Norm auffaellig. */
export const TEILSCAN_ABSOLUT_H = 4;

/** Wie viele Naechte es braucht, damit die Norm ueberhaupt etwas aussagt. */
export const NORM_MIN_NAECHTE = 10;

/**
 * Der Median der letzten Naechte — als Norm robuster als der Mittelwert.
 *
 * Eine einzige Nacht mit einem Teil-Scan (oder eine durchgemachte Nacht) zieht
 * den Mittelwert spuerbar nach unten und wuerde damit ausgerechnet die Schwelle
 * senken, an der der naechste Teil-Scan auffallen soll.
 */
export function schlafNorm(werte: (number | null | undefined)[]): number | null {
  const zahlen = werte.filter((w): w is number => typeof w === "number" && Number.isFinite(w) && w > 0).sort((a, b) => a - b);
  if (zahlen.length < NORM_MIN_NAECHTE) return null;
  const m = Math.floor(zahlen.length / 2);
  return zahlen.length % 2 ? zahlen[m] : (zahlen[m - 1] + zahlen[m]) / 2;
}

export type TeilscanBefund = { verdacht: boolean; grund: string };

/**
 * Sieht das nach einem Teil-Scan aus?
 *
 * BEIDE Bedingungen muessen zusammenkommen. Ein kurzer Wert allein ist eine
 * kurze Nacht — die gibt es wirklich, und sie ist gerade dann wichtig, wenn
 * der Coach etwas dazu sagen soll. Ein nicht bestaetigter Status allein ist
 * der Normalfall bei 6 von 90 Naechten und meistens korrekt.
 */
export function teilscanVerdacht(p: {
  stunden: number | null;
  status: string | null | undefined;
  /** Median der bisherigen Naechte, oder null wenn zu wenig Historie. */
  norm: number | null;
}): TeilscanBefund {
  if (p.stunden == null) return { verdacht: false, grund: "Kein Wert." };
  const guete = schlafGuete(p.status);
  if (guete === "final") return { verdacht: false, grund: "Geraet meldet die Nacht als abgeschlossen." };

  const zuKurzFuerNorm = p.norm != null && p.stunden < p.norm * TEILSCAN_ANTEIL;
  const absolutKurz = p.stunden < TEILSCAN_ABSOLUT_H;
  if (!zuKurzFuerNorm && !absolutKurz) {
    return { verdacht: false, grund: `${p.stunden} h ist plausibel${p.norm != null ? ` (Norm ${p.norm} h)` : ""}.` };
  }
  return {
    verdacht: true,
    grund: zuKurzFuerNorm
      ? `${p.stunden} h liegt weit unter der eigenen Norm (${p.norm} h) und das Geraet hat die Nacht nicht bestaetigt — sieht nach einem Teil-Scan aus.`
      : `${p.stunden} h und das Geraet hat die Nacht nicht bestaetigt — sieht nach einem Teil-Scan aus.`,
  };
}

/**
 * Ab welchem Unterschied eine Korrektur verschickt wird, in Stunden.
 *
 * EINE STUNDE, absolut. Der Schaden ist nicht die Zahl, sondern die
 * Empfehlung, die daraus folgt: bei 4 h sagt der Coach "nimm es heute locker",
 * bei 10 h nicht. Genau dieser Kippunkt liegt in der Groessenordnung einer
 * Stunde. Darunter aendert sich an keiner Trainingsaussage etwas, und eine
 * Nachricht dafuer waere Rauschen.
 *
 * Bewusst absolut statt relativ: die Zahl steht in einer Nachricht an einen
 * Menschen. "Ueber eine Stunde mehr" versteht er sofort, "27 % Abweichung"
 * nicht.
 */
export const KORREKTUR_SCHWELLE_H = 1;

export function brauchtKorrektur(gemeldet: number | null | undefined, jetzt: number | null | undefined): boolean {
  if (typeof gemeldet !== "number" || typeof jetzt !== "number") return false;
  return Math.abs(jetzt - gemeldet) >= KORREKTUR_SCHWELLE_H;
}
