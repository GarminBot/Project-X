// Was das Rennen verlangt, gegen das, was trainiert wird
// (AUFTRAG-STRECKE-UND-HOEHENMETER.md, Phase 3).
//
// ── WOFUER ─────────────────────────────────────────────────────────────────
// Ab 16 Wochen vor einem A- oder B-Rennen mit bekannter Strecke sehen der
// Coach und die Planung beides nebeneinander: was die Strecke verlangt
// (Hoehenmeter pro km, der groesste Anstieg am Stueck, wie viel davon steil
// ist) und was der Athlet in den letzten vier und acht Wochen trainiert hat.
// Vorher stand die Strecke nur als Zeile in der Wettkampfliste, und ob 600 Hm
// pro Woche fuer 2'600 Hm am Renntag reichen, blieb dem Bauchgefuehl
// ueberlassen.
//
// ── NUR ZAHLEN ─────────────────────────────────────────────────────────────
// Kein "zu wenig", kein "reicht". Das Urteil faellt der Coach aus dem
// Abstand, ab Phase 4 nach den Regeln im Referenzdokument — nicht diese Datei.
//
// ── 16 WOCHEN ──────────────────────────────────────────────────────────────
// Die spezifische Vorbereitung dauert laut 10.1 sechs bis zehn Wochen, und
// die Hoehenmeter muessen vorher schon langsam steigen koennen (Vorschlag 4
// im Auftrag, bestaetigt am 23.09.2026).
//
// ── ZUSAMMENGEFUEHRT ───────────────────────────────────────────────────────
// Der Ist-Stand ist hoehenmeterLage (lib/hoehenmeter.ts) — gerechnet aus den
// Einheiten NACH mergeDuplicateActivities. Roh zaehlte jede an Strava
// weitergeleitete Garmin-Einheit doppelt. Rein und ohne Datenbank.

import type { WettkampfEckdaten } from "@/db/schema";
import type { Sport } from "./framework";
import { ANSTIEG_PROZENT, AM_STUECK_UNTERBRUCH_M, SEHR_STEIL_AB_PROZENT, STEIL_AB_PROZENT, type AmStueck, type SteilheitKm, type Streckenprofil } from "./gpx";
import { STRECKEN_SPORTARTEN, type HmBereich, type HmLage } from "./hoehenmeter";

/** Ab so vielen Tagen vor dem Rennen erscheint der Block. */
export const ANFORDERUNG_AB_TAGEN = 16 * 7;

export type AnforderungsRennen = {
  id?: string;
  name: string;
  date: string;
  priority: string;
  kind?: string | null;
  sport?: string | null;
  cancelledAt?: unknown;
  course?: Streckenprofil | null;
  eckdaten?: WettkampfEckdaten | null;
};

const TAG_MS = 86_400_000;

export function tageBis(datum: string, heute: string): number {
  return Math.round((Date.parse(`${datum}T00:00:00Z`) - Date.parse(`${heute}T00:00:00Z`)) / TAG_MS);
}

/**
 * Wofuer der Block gilt: Wettkampf (kein Trainingslager), A oder B, eine
 * Sportart mit Strecke, nicht abgesagt, heute bis in 16 Wochen. Dieselbe
 * Pruefung entscheidet, ob eine neu hinterlegte Strecke eine Neuplanung wert
 * ist (lib/streckenSucheAblauf.ts planeNachStreckeNeu).
 */
export function imAnforderungsfenster(r: AnforderungsRennen, heute: string, profilSport: string): boolean {
  if ((r.kind ?? "wettkampf") !== "wettkampf" || r.cancelledAt) return false;
  if (r.priority !== "A" && r.priority !== "B") return false;
  if (!STRECKEN_SPORTARTEN.has((r.sport ?? profilSport) as Sport)) return false;
  const tage = tageBis(r.date, heute);
  return tage >= 0 && tage <= ANFORDERUNG_AB_TAGEN;
}

/** Gibt es ueberhaupt etwas, das die Strecke verlangt? Eine Datei oder belegte Eckdaten. */
export function hatStreckendaten(r: Pick<AnforderungsRennen, "course" | "eckdaten">): boolean {
  const e = r.eckdaten;
  return Boolean((r.course && r.course.distanzM > 0) || (e && (e.distanzKm != null || e.hmAuf != null)));
}

/**
 * Das Rennen fuer den Block: das naechste im Fenster, das Streckendaten hat.
 * Ein naeheres ohne Daten wird uebersprungen — ueber eine Strecke, die niemand
 * kennt, gibt es nichts zu vergleichen; dass die Suche nichts fand, steht
 * schon in der Wettkampfliste.
 */
export function anforderungsRennen<T extends AnforderungsRennen>(races: T[], heute: string, profilSport: string): T | null {
  return (
    races
      .filter((r) => imAnforderungsfenster(r, heute, profilSport) && hatStreckendaten(r))
      .sort((a, b) => a.date.localeCompare(b.date))[0] ?? null
  );
}

/**
 * Wo trainiert wird, was das Rennen verlangt. Triathlon: die Hoehenmeter
 * liegen meist auf dem Rad, gelaufen wird aber auch. Ski: Trockentraining zu
 * Fuss — Skitouren ordnet hmBereich (noch) nicht ein.
 */
export function bereicheFuer(sport: Sport): HmBereich[] {
  if (sport === "radsport" || sport === "mtb") return ["rad"];
  if (sport === "triathlon") return ["rad", "fuss"];
  return ["fuss"];
}

export type Anforderung = {
  name: string;
  date: string;
  tage: number;
  bereiche: HmBereich[];
  /** Belegte Zahlen des Veranstalters oder die, die der Athlet genannt hat. */
  offiziell: { distanzKm: number | null; hmAuf: number | null; hmAb: number | null; herkunft: "veranstalter" | "athlet" } | null;
  /** Aus der hinterlegten Datei gerechnet. */
  datei: { distanzKm: number; hmAuf: number | null; hmAb: number | null; unsicher: boolean } | null;
  hmProKm: number | null;
  hoechsterPunkt: { m: number; quelle: "offiziell" | "datei" } | null;
  steilheit: { auf: SteilheitKm; ab: SteilheitKm } | null;
  groessterAnstieg: AmStueck | null;
  groessteAbfahrt: AmStueck | null;
  /** Datei mit Hoehen, aber vor Phase 3 gebaut: Steilheit und Anstiege fehlen. */
  alteDatei: boolean;
};

export function streckenAnforderung(r: AnforderungsRennen, heute: string, profilSport: string): Anforderung {
  const e = r.eckdaten ?? null;
  const k = r.course && r.course.distanzM > 0 ? r.course : null;
  const offiziell =
    e && (e.distanzKm != null || e.hmAuf != null || e.hmAb != null)
      ? { distanzKm: e.distanzKm ?? null, hmAuf: e.hmAuf ?? null, hmAb: e.hmAb ?? null, herkunft: e.herkunft ?? ("veranstalter" as const) }
      : null;
  const datei = k
    ? {
        distanzKm: Math.round(k.distanzM / 100) / 10,
        hmAuf: k.hatHoehen ? k.hmAuf : null,
        hmAb: k.hatHoehen ? k.hmAb : null,
        unsicher: k.unsicher,
      }
    : null;
  // Hoehenmeter pro km aus EINER Quelle, nicht gemischt — und die offizielle
  // zuerst: die Datei zaehlt kleine Wellen bewusst nicht (Hysterese), der
  // Veranstalter schon (Swiss Canyon: 2632 gegen 1738, lib/streckenSuche.ts).
  const paar =
    offiziell?.distanzKm != null && offiziell.hmAuf != null
      ? { km: offiziell.distanzKm, hm: offiziell.hmAuf }
      : datei?.hmAuf != null && datei.distanzKm > 0
        ? { km: datei.distanzKm, hm: datei.hmAuf }
        : null;
  const hoechster =
    e?.hoechsterPunktM != null
      ? { m: e.hoechsterPunktM, quelle: "offiziell" as const }
      : k?.hatHoehen && k.hoeheMaxM != null
        ? { m: k.hoeheMaxM, quelle: "datei" as const }
        : null;
  return {
    name: r.name,
    date: r.date,
    tage: tageBis(r.date, heute),
    bereiche: bereicheFuer((r.sport ?? profilSport) as Sport),
    offiziell,
    datei,
    hmProKm: paar && paar.km > 0 ? Math.round(paar.hm / paar.km) : null,
    hoechsterPunkt: hoechster,
    steilheit: k?.hatHoehen ? (k.steilheit ?? null) : null,
    groessterAnstieg: k?.hatHoehen ? (k.groessterAnstieg ?? null) : null,
    groessteAbfahrt: k?.hatHoehen ? (k.groessteAbfahrt ?? null) : null,
    alteDatei: Boolean(k?.hatHoehen && k.steilheit === undefined),
  };
}

// ── Text ────────────────────────────────────────────────────────────────────

const km1 = (m: number) => (Math.round(m / 100) / 10).toFixed(1);
const zahl1 = (x: number) => (Math.round(x * 10) / 10).toFixed(1);

function wann(tage: number): string {
  if (tage <= 0) return "heute";
  if (tage === 1) return "morgen";
  if (tage < 14) return `in ${tage} Tagen`;
  return `in ${Math.round(tage / 7)} Wochen`;
}

function dauer(min: number): string {
  return `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")} h`;
}

function hmPaar(auf: number | null, ab: number | null): string {
  if (auf == null && ab == null) return "";
  return `, ${auf != null ? `+${auf}` : "+?"}/${ab != null ? `-${ab}` : "-?"} Hm`;
}

function streckenZeile(a: Anforderung): string {
  const teile: string[] = [];
  if (a.offiziell) {
    const wer = a.offiziell.herkunft === "athlet" ? "laut Athlet" : "laut Veranstalter";
    const dist = a.offiziell.distanzKm != null ? `${a.offiziell.distanzKm} km` : "Distanz unbekannt";
    teile.push(`${wer} ${dist}${hmPaar(a.offiziell.hmAuf, a.offiziell.hmAb)}`);
  }
  if (a.datei) teile.push(`Datei ${zahl1(a.datei.distanzKm)} km${a.datei.hmAuf != null ? hmPaar(a.datei.hmAuf, a.datei.hmAb) : " (ohne Hoehen)"}`);
  const zusatz = [
    a.hmProKm != null ? `${a.hmProKm} Hm pro km` : null,
    a.hoechsterPunkt ? `höchster Punkt ${a.hoechsterPunkt.m} m${a.hoechsterPunkt.quelle === "datei" ? " (Datei)" : ""}` : null,
  ].filter(Boolean);
  return `Strecke ${teile.join("; ")}.${zusatz.length ? ` ${zusatz.join(", ")}.` : ""}`;
}

function profilZeilen(a: Anforderung): string[] {
  if (!a.datei) return ["Ohne Streckendatei: Steilheit und Anstiege am Stück sind unbekannt."];
  if (a.datei.hmAuf == null) return ["Die Streckendatei hat keine Höhen: Steilheit und Anstiege am Stück sind unbekannt."];
  if (a.alteDatei) return ["Die Streckendatei ist älter als diese Auswertung: Steilheit und Anstiege am Stück fehlen — neu hochladen ergänzt sie."];
  const zeilen: string[] = [];
  const stueck = (s: AmStueck | null, art: "Anstieg" | "Abfahrt") =>
    s ? `${km1(s.laengeM)} km, ${art === "Anstieg" ? "+" : "-"}${s.hm} Hm (Ø ${s.steigungProzent} %)` : `keiner über ${AM_STUECK_UNTERBRUCH_M} Hm`;
  zeilen.push(`Grösster Anstieg am Stück: ${stueck(a.groessterAnstieg, "Anstieg")}; grösste Abfahrt am Stück: ${stueck(a.groessteAbfahrt, "Abfahrt")}.`);
  if (a.steilheit) {
    const { auf, ab } = a.steilheit;
    zeilen.push(
      `Steilheit bergauf: ${zahl1(auf.laufbar)} km laufbar (${ANSTIEG_PROZENT}–${STEIL_AB_PROZENT} %), ${zahl1(auf.steil)} km steil (${STEIL_AB_PROZENT}–${SEHR_STEIL_AB_PROZENT} %), ${zahl1(auf.sehrSteil)} km sehr steil (ab ${SEHR_STEIL_AB_PROZENT} %); bergab: ${zahl1(ab.laufbar)} / ${zahl1(ab.steil)} / ${zahl1(ab.sehrSteil)} km.` +
        (a.datei.unsicher ? " Das Höhenprofil der Datei ist verrauscht — diese Werte sind unsicher." : ""),
    );
  }
  return zeilen;
}

function standZeile(bereich: HmBereich, l: HmLage | undefined): string {
  const wo = bereich === "fuss" ? "zu Fuss" : "auf dem Rad";
  if (!l) return `Trainiert ${wo}: in den letzten 8 Wochen keine Einheit mit Höhenmetern.`;
  const teile: string[] = [];
  if (l.schnitt4 != null) teile.push(`Ø ${l.schnitt4} Hm/Woche (4 Wochen)`);
  if (l.schnitt8 != null) teile.push(`Ø ${l.schnitt8} (8 Wochen)`);
  if (teile.length === 0) teile.push("noch keine 4 Wochen Historie");
  if (l.abSchnitt4 != null || l.abSchnitt8 != null) {
    teile.push(
      `Abstieg Ø ${l.abSchnitt4 ?? "?"}/${l.abSchnitt8 ?? "?"}` + (l.mitAbstieg < l.einheiten ? ` (gemessen bei ${l.mitAbstieg} von ${l.einheiten} Einheiten)` : ""),
    );
  } else {
    teile.push("Abstieg nicht gemessen");
  }
  if (l.groesste) teile.push(`grösste Einheit ${l.groesste.hm} Hm (${l.groesste.date}, ${l.groesste.title})`);
  if (l.laengste) teile.push(`längste ${dauer(l.laengste.dauerMin)} (${l.laengste.date}, ${l.laengste.title})`);
  const luecke = l.ohneWert > 0 ? ` Bei ${l.ohneWert} von ${l.einheiten} Einheiten fehlt der Anstieg — der Schnitt liegt zu tief.` : "";
  return `Trainiert ${wo} (8 Wochen, ${l.einheiten} Einheiten): ${teile.join("; ")}.${luecke}`;
}

/**
 * Der Kontextblock. Drei bis fuenf Zeilen, nur Zahlen. Die letzte Zeile sagt
 * ehrlich, was fehlt: Anstiege am Stueck gibt es im Training nicht, weil je
 * Einheit nur Summen gespeichert sind.
 */
export function renderStreckenanforderung(a: Anforderung, lagen: HmLage[]): string {
  const zeilen = [
    `## Streckenanforderung ${a.name} (${wann(a.tage)}, ${a.date})`,
    streckenZeile(a),
    ...profilZeilen(a),
    ...a.bereiche.map((b) => standZeile(b, lagen.find((l) => l.bereich === b))),
    "Anstiege am Stück sind im Training nicht messbar — je Einheit gibt es nur Summen. Die Zahlen sind kein Urteil: wie gross der Abstand ist und was daraus fürs Training folgt, entscheidest du.",
  ];
  return zeilen.join("\n");
}
