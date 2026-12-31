// R-60 / R-65 — Wettkampf-Segment-Diagnostik (16.5.1, 16.6).
//
// ── WAS HIER GERECHNET WIRD UND WAS NICHT ────────────────────────────────────
// Das Dokument beschreibt eine Kette: Splits -> Perzentile -> "Wo liegt die
// Zeit" -> Zeitbudget aus Komponenten-Zielen mit Massnahme -> fokussierter
// Plan. Die ersten drei Schritte sind Rechnung (sortieren, schwellen,
// summieren) und stehen hier. Die Massnahmen selbst ("−5:45 Stationen ueber
// Kniebeuge/Wall Balls") sind Trainingsentscheidungen — die trifft der Coach
// im Gespraech, und pruefeZeitbudget prueft nur, ob die Summe aufgeht.
//
// ── DIE SCHWELLEN ────────────────────────────────────────────────────────────
// 16.5.1 nennt als Referenz "Laufen Top 22,5 % vs. Stationen Top 66,7 %" und
// leitet daraus "Kraftplan mit Laufanteil" ab. Eine feste Grenze steht nicht
// im Dokument; STAERKE_BIS (Top-Drittel) und SCHWAECHE_AB (untere Haelfte)
// sind unsere Operationalisierung dieser zwei Beispielwerte — bewusst mit
// einer Grauzone dazwischen, damit ein Perzentil von 40 weder Staerke noch
// Schwaeche heisst.
//
// ── PERZENTIL-KONVENTION ─────────────────────────────────────────────────────
// Wie in der Ergebnisliste: 22.5 heisst "Top 22,5 % des Feldes", also KLEINER
// ist BESSER. Das Werkzeug sagt das dem Modell ausdruecklich.

import type { Sport } from "./framework";
import type { RennSegment, WettkampfDaten } from "@/db/schema";

/** Perzentil bis hierher (inkl.) gilt als Staerke — Erhaltungsdosis (R-43). */
export const STAERKE_BIS = 33;
/** Perzentil ab hier gilt als Schwaeche — Trainingsfokus. */
export const SCHWAECHE_AB = 50;

/**
 * 16.6, die Sportart-Tabelle: welche Segmente ein Wettkampf liefert, woran
 * sich das Feld messen laesst, und was daraus folgt. null = keine sauberen
 * oeffentlichen Segmente, es bleibt beim internen Monitoring.
 */
export const SEGMENT_SPORTARTEN: Partial<Record<Sport, { segmente: string; benchmark: string; taktik: string } | null>> = {
  hyrox: {
    segmente: "8 Laeufe, 8 Stationen, Roxzone",
    benchmark: "Perzentile aus der Ergebnisliste",
    taktik: "vollstaendig (16.5.1-16.5.5): Zeitbudget, Pacing-Korridor, Satzplaene, Penalty-Technikregeln, Transition",
  },
  triathlon: {
    segmente: "Swim / T1 / Bike / T2 / Run",
    benchmark: "Perzentile aus der Ergebnisliste — noch sauberer als Hyrox",
    taktik: "Limiter-Disziplin (R-43) direkt aus dem Rennen; Wechselzonen-Training analog Roxzone; Zeitbudget je Disziplin",
  },
  mx: {
    segmente: "Startphase (Position Runde 1 vs. Ziel), Rundenzeiten (Transponder), Lap Decay",
    benchmark: "Gap zur Klassenspitze / Top-10-Rundenzeiten — keine Perzentile, aber echter Feldvergleich",
    taktik: "Start-Schwaeche -> MX06-Fokus; Decay-Gap -> MX09/aerobe Basis; ergaenzt das Limiter-Profil (16.4.9)",
  },
  laufsport: {
    segmente: "km-Splits, Halbzeiten, Pacing-Spreizung",
    benchmark: "Negativ-/Positiv-Split-Vergleich, Alters-/Geschlechtsklassen-Perzentile wo verfuegbar",
    taktik: "Pacing-Korridor (7.3) aus realem Rennverhalten kalibrieren statt nur aus dem GAP-Modell",
  },
  fussball: null,
  ski: null,
};

/** Gibt es fuer diese Sportart eine Segment-Diagnostik? */
export function segmentDiagnostikFuer(sport: Sport): { segmente: string; benchmark: string; taktik: string } | null {
  const e = SEGMENT_SPORTARTEN[sport];
  return e ?? null;
}

export type Diagnose = {
  /** Nach Perzentil sortiert, schlechtestes zuerst — "wo liegt die Zeit". */
  rangliste: RennSegment[];
  staerken: RennSegment[];
  schwaechen: RennSegment[];
  /** Aus Penalties abgeleitete Technikregeln (16.5.1 Punkt 4). */
  technikregeln: string[];
  /** Summe der Penalties in Sekunden — "geschenkte Zeit". */
  penaltySek: number;
};

export function diagnose(resultat: NonNullable<WettkampfDaten["resultat"]>): Diagnose {
  const mitPerzentil = resultat.segmente.filter((s) => typeof s.perzentil === "number");
  const rangliste = [...mitPerzentil].sort((a, b) => (b.perzentil ?? 0) - (a.perzentil ?? 0));
  const staerken = mitPerzentil.filter((s) => (s.perzentil ?? 100) <= STAERKE_BIS);
  const schwaechen = mitPerzentil.filter((s) => (s.perzentil ?? 0) >= SCHWAECHE_AB);
  const technikregeln = resultat.segmente
    .filter((s) => (s.penaltySek ?? 0) > 0)
    .map(
      (s) =>
        `${s.name}: ${s.penaltySek} s Penalty — Technikregel fuer JEDE Trainingswiederholung: ${
          s.technikregel?.trim() || "die Ausfuehrung, die die Penalty ausgeloest hat, sauber und ohne Ausnahme"
        } (keine Tempoanweisung).`,
    );
  const penaltySek = resultat.segmente.reduce((a, s) => a + (s.penaltySek ?? 0), 0);
  return { rangliste, staerken, schwaechen, technikregeln, penaltySek };
}

/** Toleranz beim Aufgehen des Zeitbudgets: Sekunden, die als Rundung durchgehen. */
export const ZEITBUDGET_TOLERANZ_SEK = 60;

/**
 * Geht das Zeitbudget auf? 16.5.1 Punkt 3: Zielzeit = Summe der
 * Komponenten-Ziele, jede mit Massnahme. Ohne Massnahme ist eine Komponente
 * ein Wunsch, kein Budget; und ohne aufgehende Summe ist die Zielzeit
 * behauptet, nicht hergeleitet.
 */
export function pruefeZeitbudget(
  zb: NonNullable<WettkampfDaten["zeitbudget"]>,
  resultatSek?: number | null,
): { ok: true } | { ok: false; fehler: string[] } {
  const fehler: string[] = [];
  if (!(zb.zielSek > 0)) fehler.push("zielSek fehlt oder ist nicht positiv.");
  if (zb.stretchSek != null && zb.stretchSek >= zb.zielSek) fehler.push("stretchSek muss unter zielSek liegen (Stretch ist das ehrgeizigere Ziel).");
  if (!zb.komponenten?.length) fehler.push("Mindestens eine Komponente mit Massnahme — sonst ist es ein Wunsch, kein Budget.");
  for (const k of zb.komponenten ?? []) {
    if (!k.massnahme?.trim()) fehler.push(`Komponente "${k.name}": Massnahme fehlt ("Woher kommt die Zeit?").`);
  }
  if (resultatSek != null && resultatSek > 0 && zb.komponenten?.length) {
    const summe = zb.komponenten.reduce((a, k) => a + k.deltaSek, 0);
    const erwartet = resultatSek - summe;
    if (Math.abs(erwartet - zb.zielSek) > ZEITBUDGET_TOLERANZ_SEK) {
      fehler.push(
        `Die Komponenten ergeben ${fmtZeit(erwartet)} (Resultat ${fmtZeit(resultatSek)} minus ${fmtZeit(summe)}), das Ziel ist ${fmtZeit(zb.zielSek)} — die Summe geht nicht auf.`,
      );
    }
  }
  return fehler.length ? { ok: false, fehler } : { ok: true };
}

export function fmtZeit(sek: number): string {
  const s = Math.round(Math.abs(sek));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const vorzeichen = sek < 0 ? "-" : "";
  return h > 0 ? `${vorzeichen}${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${vorzeichen}${m}:${String(r).padStart(2, "0")}`;
}

/**
 * Der Kontext-Block fuer Coach und Planung. Leer, wenn keine Daten vorliegen.
 * Bewusst dicht: Rangliste, Staerken/Schwaechen mit der Folge (Fokus vs.
 * Erhaltungsdosis), Technikregeln, Zeitbudget als Spanne, Renntaktik.
 */
export function renderRennDiagnostik(race: { name: string; date: string; sport: Sport; wettkampfDaten?: WettkampfDaten | null }): string {
  const d = race.wettkampfDaten;
  if (!d || (!d.resultat?.segmente.length && !d.zeitbudget && !d.taktik)) return "";
  const zeilen: string[] = [`## Renn-Diagnostik ${race.name} (${race.date}, R-60/R-65, 16.5.1/16.6)`];

  if (d.resultat && d.resultat.segmente.length === 0) {
    zeilen.push(`Offizielle Zeit${d.resultat.gesamtSek ? ` ${fmtZeit(d.resultat.gesamtSek)}` : " offen"}, ohne Segmente.`);
  } else if (d.resultat) {
    const dg = diagnose(d.resultat);
    zeilen.push(
      `Resultat${d.resultat.gesamtSek ? ` ${fmtZeit(d.resultat.gesamtSek)}` : ""}, erfasst ${d.resultat.erfasstAm.slice(0, 10)}. Perzentil = Top-x % des Feldes, kleiner ist besser.`,
    );
    if (dg.rangliste.length) {
      zeilen.push(
        "Wo liegt die Zeit (schlechtestes Perzentil zuerst): " +
          dg.rangliste.map((s) => `${s.name} ${fmtZeit(s.sek)} (Top ${s.perzentil} %)`).join(", ") +
          ".",
      );
    }
    const ohne = d.resultat.segmente.filter((s) => typeof s.perzentil !== "number");
    if (ohne.length) zeilen.push("Ohne Feldvergleich: " + ohne.map((s) => `${s.name} ${fmtZeit(s.sek)}`).join(", ") + ".");
    if (dg.schwaechen.length) {
      zeilen.push(`TRAININGSFOKUS (Perzentil >= ${SCHWAECHE_AB}): ${dg.schwaechen.map((s) => s.name).join(", ")} — hier liegt die Zeit, hierhin geht das Volumen (R-43 limiter-gewichtet).`);
    }
    if (dg.staerken.length) {
      zeilen.push(
        `ERHALTUNGSDOSIS (Perzentil <= ${STAERKE_BIS}): ${dg.staerken.map((s) => s.name).join(", ")} — reduzierter Umfang, jede zusaetzliche Stunde dort ist verlorene Zeit.`,
      );
    }
    if (dg.technikregeln.length) {
      zeilen.push(`Penalties (${dg.penaltySek} s geschenkte Zeit, Folgekosten in der Laufrunde danach mitrechnen): ${dg.technikregeln.join(" ")}`);
    }
  }

  if (d.zeitbudget) {
    const zb = d.zeitbudget;
    const spanne = zb.stretchSek != null ? `${fmtZeit(zb.zielSek)} (Stretch ${fmtZeit(zb.stretchSek)})` : fmtZeit(zb.zielSek);
    zeilen.push(
      `ZEITBUDGET (Ziel als Spanne, nie als Versprechen): ${spanne} = ` +
        zb.komponenten.map((k) => `${k.deltaSek >= 0 ? "-" : "+"}${fmtZeit(Math.abs(k.deltaSek))} ${k.name} (${k.massnahme})`).join(", ") +
        ".",
    );
  }

  if (d.taktik) {
    zeilen.push(
      `RENNTAKTIK, vorab fixiert (${d.taktik.fixiertAm.slice(0, 10)}, R-64): ` +
        d.taktik.punkte.map((p) => `[${p.art}] ${p.text}`).join(" | ") +
        " — ab jetzt in jeder spezifischen Einheit ueben; in der Wettkampfwoche nichts Neues (keine neue Uebung, kein neues Gel, keine neuen Schuhe).",
    );
  }

  const tabelle = segmentDiagnostikFuer(race.sport);
  if (tabelle) zeilen.push(`Sportart-Tabelle 16.6 (${race.sport}): Segmente ${tabelle.segmente}; Benchmark ${tabelle.benchmark}; Ableitung ${tabelle.taktik}.`);
  return zeilen.join("\n");
}
