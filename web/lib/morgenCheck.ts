// R-59 / Abschnitt 5.8: die vier subjektiven Kurz-Items des Morgenberichts.
//
// WAS DAS DOKUMENT VERLANGT
// "Zusaetzlich zu den automatischen Werten fragt der Morgenbericht vier
// subjektive Kurz-Items ab (je 1-5): Muedigkeit, Muskelkater, Stress,
// Motivation. Stress speist den bestehenden Stress-Score (15.3), die uebrigen
// Items fliessen als Zusatzsignale in die Mehrsignal-Logik (5.2) ein — KEIN
// neuer eigener Gate-Mechanismus, derselbe Hebel."
//
// Der letzte Halbsatz bestimmt den ganzen Entwurf: hier entsteht kein
// zweites Tor neben lib/gating.ts. Die Items werden zu EINEM weiteren Signal
// in detectOverload, mehr nicht.
//
// IMPORTFREI, damit der Browser und die Tests es ohne Datenbank laden koennen
// — dieselbe Bauform wie lib/geschlecht.ts und lib/restingHrMethod.ts.

import type { MorgenCheck } from "@/db/schema";

/** Gueltiger Bereich aller vier Items. */
export const ITEM_MIN = 1;
export const ITEM_MAX = 5;

/**
 * Ab wann gilt ein Item als auffaellig?
 *
 * Die oberen zwei Stufen bei den Belastungs-Items, die unteren zwei bei der
 * Motivation. Das ist eine SETZUNG, keine Zahl aus dem Dokument — es nennt
 * die Skala, aber keine Schwelle. Gewaehlt, weil "die oberen zwei von fuenf"
 * die natuerlichste Lesart von auffaellig ist und weil es dem Muster der
 * bestehenden Signale folgt (lib/overload.ts arbeitet ueberall mit einer
 * festen Schwelle plus Wiederholung statt mit einer Punkteformel).
 */
export const BELASTUNG_AUFFAELLIG_AB = 4;
export const MOTIVATION_AUFFAELLIG_BIS = 2;

/**
 * Wie viele Tage in Folge, bevor das Signal traegt?
 *
 * Zwei — wie bei HRV, Ruhepuls und Stress. Muskelkater am Tag nach einer
 * harten Einheit ist der Normalfall und kein Warnzeichen; erst die
 * Wiederholung unterscheidet Ermuedung von Nachwirkung.
 */
export const TAGE_IN_FOLGE = 2;

export type ItemName = "muedigkeit" | "muskelkater" | "motivation";

export const ITEM_TEXT: Record<ItemName, string> = {
  muedigkeit: "Muedigkeit",
  muskelkater: "Muskelkater",
  motivation: "Motivation",
};

/** Liegt ueberhaupt eine Angabe vor? */
export function hatMorgenCheck(m: MorgenCheck | null | undefined): boolean {
  if (!m) return false;
  return (
    istItem(m.muedigkeit) ||
    istItem(m.muskelkater) ||
    istItem(m.motivation) ||
    typeof m.cmjCm === "number"
  );
}

/** Ganze Zahl im gueltigen Bereich? */
export function istItem(wert: unknown): wert is number {
  return (
    typeof wert === "number" &&
    Number.isFinite(wert) &&
    Number.isInteger(wert) &&
    wert >= ITEM_MIN &&
    wert <= ITEM_MAX
  );
}

/**
 * Ist dieses Item heute auffaellig?
 *
 * Die Gegenlaeufigkeit der Skalen (5 = schlecht bei Belastung, 5 = gut bei
 * Motivation) wird AUSSCHLIESSLICH hier aufgeloest. Wer anderswo direkt mit
 * den Zahlen rechnet, dreht frueher oder spaeter ein Signal um.
 */
export function itemAuffaellig(name: ItemName, wert: unknown): boolean {
  if (!istItem(wert)) return false;
  if (name === "motivation") return wert <= MOTIVATION_AUFFAELLIG_BIS;
  return wert >= BELASTUNG_AUFFAELLIG_AB;
}

/**
 * Das Stress-Item (1-5) auf die bestehende Stress-Skala (1-10) abbilden.
 *
 * Verdoppeln. Damit trifft die Abbildung die Stufen aus 15.3 sauber:
 *   1 -> 2  (keine Wirkung, Stufe 1-3)
 *   2 -> 4  (leichte Volumenkuerzung, Stufe 4-6)
 *   3 -> 6  (dieselbe Stufe)
 *   4 -> 8  (eine Stufe runter, Stufe 7-8 — loest zugleich das 5.2-Signal aus,
 *            dessen Schwelle bei 7 liegt)
 *   5 -> 10 (Ruhetag anbieten, Stufe 9-10)
 *
 * Eine lineare Streckung auf den vollen Bereich (1 -> 1, 5 -> 10) waere
 * mathematisch naheliegender, traefe die Stufengrenzen aber schlechter: 2
 * laege dann bei 3.25 und damit noch in "keine Wirkung", obwohl der Athlet
 * die zweite von fuenf Stufen gewaehlt hat.
 */
export function stressAusItem(wert: unknown): number | null {
  if (!istItem(wert)) return null;
  return wert * 2;
}

export type MorgenCheckTag = { date: string; check: MorgenCheck | null | undefined };

export type MorgenCheckSignal = {
  /** Welche Items an genuegend Tagen in Folge auffaellig waren. */
  items: ItemName[];
  /** Fertiger Satz fuer den Kontext, leer wenn nichts auffaellig ist. */
  text: string;
};

/**
 * Das 5.2-Zusatzsignal aus den letzten Tagen.
 *
 * Geprueft wird JE ITEM auf Wiederholung, nicht die Summe aller drei: zwei
 * verschiedene Items an zwei Tagen sind zwei einzelne Tage, keine Tendenz.
 * Eine Summenformel waere ausserdem erfundene Wissenschaft — das Dokument
 * nennt die Items einzeln.
 *
 * Erwartet die Tage ABSTEIGEND (neuester zuerst), wie getHealthMetrics sie
 * liefert.
 */
export function morgenCheckSignal(tage: MorgenCheckTag[]): MorgenCheckSignal {
  const items: ItemName[] = [];

  for (const name of ["muedigkeit", "muskelkater", "motivation"] as ItemName[]) {
    let inFolge = 0;
    for (const tag of tage) {
      const wert = tag.check?.[name];
      // Ein Tag ohne Angabe unterbricht die Reihe nicht, er zaehlt nur nicht
      // mit: wer am Sonntag nicht antwortet, soll Samstag und Montag nicht
      // verlieren. Ein Tag MIT unauffaelliger Angabe beendet sie dagegen.
      if (!istItem(wert)) continue;
      if (itemAuffaellig(name, wert)) {
        inFolge++;
        if (inFolge >= TAGE_IN_FOLGE) { items.push(name); break; }
      } else break;
    }
  }

  if (items.length === 0) return { items, text: "" };

  const benannt = items.map((i) => ITEM_TEXT[i]).join(" und ");
  return {
    items,
    text: `${benannt} an ${TAGE_IN_FOLGE} Tagen in Folge auffaellig (eigene Angabe, Skala 1-5)`,
  };
}

/**
 * Die heutigen Werte als Kontext-Zeile — oder "" wenn nichts vorliegt.
 *
 * Der Rohwert gehoert in den Kontext, nicht nur das Urteil: 5.8 verlangt
 * ausdruecklich, dass der Athlet sieht, worauf sich die Einschaetzung
 * stuetzt (R-50). Dieselbe Regel gilt fuer das Modell.
 */
export function morgenCheckZeile(m: MorgenCheck | null | undefined): string {
  if (!hatMorgenCheck(m)) return "";
  const teile = selbstangaben({ morgenCheck: m });
  return teile.length > 0 ? `Eigene Einschaetzung heute Morgen: ${teile.join(", ")} (${SKALEN_RICHTUNG})` : "";
}

/** Steht fuer diese Angabe seine Bestaetigung noch aus (R-130, lib/morgenPruefung.ts)? */
export function angabeOffen(check: MorgenCheck | null | undefined, feld: MorgenKartenSchluessel): boolean {
  return check?.offen?.includes(feld) ?? false;
}

/** Die Leserichtung der Skalen, eindeutig: «Motivation umgekehrt» liess sich auch als «1 = viel Motivation» lesen. */
export const SKALEN_RICHTUNG = "bei Muedigkeit und Muskelkater ist 5 schlecht, bei Motivation ist 5 gut";

const UNBESTAETIGT = " (UNBESTÄTIGT: nichts daraus ableiten, nicht nochmals danach fragen)";

/**
 * Was er selbst angegeben hat, als Text fuer den Coach. Eine Angabe, deren Bestaetigung aussteht,
 * steht da, aber mit dem Zusatz, dass sie nichts begruendet.
 */
export function selbstangaben(tag: { stressScore?: number | null; morgenCheck?: MorgenCheck | null }): string[] {
  const c = tag.morgenCheck;
  const zusatz = (feld: MorgenKartenSchluessel) => (angabeOffen(c, feld) ? UNBESTAETIGT : "");
  const teile: string[] = [];
  if (tag.stressScore != null) teile.push(`Stress ${tag.stressScore}/10${zusatz("stress")}`);
  if (istItem(c?.muedigkeit)) teile.push(`Muedigkeit ${c!.muedigkeit}/5${zusatz("muedigkeit")}`);
  if (istItem(c?.muskelkater)) teile.push(`Muskelkater ${c!.muskelkater}/5${zusatz("muskelkater")}`);
  if (istItem(c?.motivation)) teile.push(`Motivation ${c!.motivation}/5${zusatz("motivation")}`);
  if (typeof c?.cmjCm === "number" && Number.isFinite(c.cmjCm)) teile.push(`Sprunghoehe ${Math.round(c.cmjCm * 10) / 10} cm`);
  return teile;
}

/** Plausibler Bereich der Sprunghoehe in cm. */
export const CMJ_MIN_CM = 10;
export const CMJ_MAX_CM = 120;

export type MorgenCheckEingabe = {
  muedigkeit?: number;
  muskelkater?: number;
  stress?: number;
  motivation?: number;
  cmjCm?: number;
};

export type MorgenCheckPruefung =
  | { ok: true; check: MorgenCheck; stressScore: number | null }
  | { ok: false; fehler: string };

/**
 * Eine Eingabe pruefen und in das aufteilen, was gespeichert wird.
 *
 * Zwei Ergebnisse, weil die Werte an ZWEI Orte gehen: die drei Items und der
 * Sprung nach health_metrics.morgen_check, der Stress in die bestehende
 * Spalte stress_score (auf 1-10 gestreckt). Siehe stressAusItem.
 *
 * LEHNT AB statt still zu verwerfen: im Gespraech ist die Rueckfrage
 * moeglich, und ein verschluckter Wert ist fuer den Athleten von einem
 * Fehler nicht zu unterscheiden — dieselbe Regel wie in healthLogTool.
 */
export function pruefeMorgenCheck(e: MorgenCheckEingabe): MorgenCheckPruefung {
  const items: Array<[string, number | undefined]> = [
    ["Muedigkeit", e.muedigkeit],
    ["Muskelkater", e.muskelkater],
    ["Stress", e.stress],
    ["Motivation", e.motivation],
  ];
  for (const [name, wert] of items) {
    if (wert == null) continue;
    if (!istItem(wert)) {
      return {
        ok: false,
        fehler: `${wert} fuer ${name} passt nicht auf die Skala (erwartet eine ganze Zahl von ${ITEM_MIN} bis ${ITEM_MAX}). Frag nochmal nach, bevor ich das eintrage.`,
      };
    }
  }
  if (e.cmjCm != null) {
    const c = e.cmjCm;
    if (typeof c !== "number" || !Number.isFinite(c) || c < CMJ_MIN_CM || c > CMJ_MAX_CM) {
      return {
        ok: false,
        fehler: `${e.cmjCm} cm Sprunghoehe ist unplausibel (erwartet ${CMJ_MIN_CM} bis ${CMJ_MAX_CM} cm). Frag nochmal nach.`,
      };
    }
  }

  const check: MorgenCheck = {};
  if (istItem(e.muedigkeit)) check.muedigkeit = e.muedigkeit;
  if (istItem(e.muskelkater)) check.muskelkater = e.muskelkater;
  if (istItem(e.motivation)) check.motivation = e.motivation;
  if (e.cmjCm != null) check.cmjCm = e.cmjCm;

  return { ok: true, check, stressScore: stressAusItem(e.stress) };
}

/** Mindestzahl Vergleichstage, bevor eine Sprunghoehen-Norm etwas aussagt. */
export const CMJ_MIN_TAGE = 5;

/**
 * Sprunghoehe gegen die eigene Norm — Abweichung in Prozent.
 *
 * OHNE Schwelle, absichtlich: "Keine universelle X-Prozent-Grenze ohne eigene
 * Validierung" (16.4.6). Der Wert wird berichtet, damit der Coach ihn
 * einordnen kann; er loest von sich aus nichts aus.
 */
export function cmjAbweichung(
  heute: number | null | undefined,
  vortage: Array<number | null | undefined>,
): { abweichungPct: number; normCm: number } | null {
  if (typeof heute !== "number" || !Number.isFinite(heute) || heute <= 0) return null;
  const werte = vortage.filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0,
  );
  if (werte.length < CMJ_MIN_TAGE) return null;
  const norm = werte.reduce((a, b) => a + b, 0) / werte.length;
  if (norm <= 0) return null;
  return {
    abweichungPct: Math.round(((heute - norm) / norm) * 1000) / 10,
    normCm: Math.round(norm * 10) / 10,
  };
}

// ── DIE KARTE ZUM ANTIPPEN (26.09.2026) ─────────────────────────────────────
//
// Die vier Items als Karte unter der Morgennachricht: in Telegram Schritt
// fuer Schritt (lib/telegramTasten.ts), im Web-Chat vier Zeilen
// (components/coach/MorgenKarte.tsx). Vorher fragte der Coach sie in einem
// Satz ab, und man musste tippen — 57 Mal in 30 Tagen gefragt, an 6 Tagen
// beantwortet. Die Enden der Skala stehen dabei, weil die Richtung nicht
// ueberall dieselbe ist: bei Motivation ist 5 gut, bei den anderen schlecht.

export const MORGEN_KARTE = [
  { schluessel: "muedigkeit", name: "Müdigkeit", skala: "1 = ausgeruht · 5 = erschöpft" },
  { schluessel: "muskelkater", name: "Muskelkater", skala: "1 = keiner · 5 = stark" },
  { schluessel: "stress", name: "Stress", skala: "1 = entspannt · 5 = extrem" },
  { schluessel: "motivation", name: "Motivation", skala: "1 = keine Lust · 5 = brennt" },
] as const;

export type MorgenKartenSchluessel = (typeof MORGEN_KARTE)[number]["schluessel"];

/** Was auf der Karte schon gewaehlt ist, je Item 1-5. `nachfrage`: hier fehlt noch seine Bestaetigung (lib/morgenPruefung.ts). */
export type MorgenStand = Partial<Record<MorgenKartenSchluessel, number>> & { nachfrage?: MorgenKartenSchluessel[] };

/**
 * Der Stand eines Tages fuer die Karte. Stress steht nicht im Morgen-Check,
 * sondern als Stress-Wert 1-10 (stressAusItem) — fuer die Anzeige wird er
 * zurueckgerechnet, gerundet, falls er getippt und nicht angetippt wurde.
 */
export function morgenStand(check: MorgenCheck | null | undefined, stressScore: number | null | undefined): MorgenStand {
  const s: MorgenStand = {};
  const m = check?.muedigkeit;
  const k = check?.muskelkater;
  const mo = check?.motivation;
  if (istItem(m)) s.muedigkeit = m;
  if (istItem(k)) s.muskelkater = k;
  if (istItem(mo)) s.motivation = mo;
  if (typeof stressScore === "number" && Number.isFinite(stressScore)) {
    s.stress = Math.min(ITEM_MAX, Math.max(ITEM_MIN, Math.round(stressScore / 2)));
  }
  const nachfrage = MORGEN_KARTE.map((x) => x.schluessel).filter((x) => check?.offen?.includes(x) && s[x] != null);
  if (nachfrage.length > 0) s.nachfrage = nachfrage;
  return s;
}

/** So viele Tage zurueck laesst sich eine Karte noch beantworten (heute zaehlt als 0). */
export const MORGEN_KARTE_TAGE_ZURUECK = 2;

/**
 * Laesst sich die Karte fuer diesen Tag noch beantworten? Heute und die zwei
 * Tage davor, in der Zeitzone des Athleten (`heute`). Eine Karte von letzter
 * Woche waere eine Aussage ueber einen Morgen, an den sich niemand erinnert.
 * EINE Regel fuer Telegram und Web-Chat.
 */
export function morgenKarteOffen(datum: string, heute: string): boolean {
  const tag = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
  const abstand = (tag(heute) - tag(datum)) / 86_400_000;
  return Number.isFinite(abstand) && abstand >= 0 && abstand <= MORGEN_KARTE_TAGE_ZURUECK;
}

/** "Müdigkeit 2 · Muskelkater 3 · Stress 2 · Motivation 4" — nur Gewaehltes, in der Reihenfolge der Karte. */
export function morgenZusammenfassung(s: MorgenStand): string {
  return MORGEN_KARTE.filter((k) => s[k.schluessel] != null)
    .map((k) => `${k.name} ${s[k.schluessel]}${s.nachfrage?.includes(k.schluessel) ? " (offen)" : ""}`)
    .join(" · ");
}
