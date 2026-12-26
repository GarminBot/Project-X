// Der Fortschrittspfad fuer ein Leistungsziel (R-91, Fynns Delta vom 14.11.2026): das Ziel lesen,
// die Tests vergleichen, die erwartete Verbesserung je Testzyklus.
//
// Anlass: ein Ziel wie «10 km unter 35 Min, kein Datum» erzeugte keinen Anspruch auf Fortschritt.
// Mit einem A-Wettkampf rechnet die Saison eine Trajektorie, ohne ihn nichts — und eine Stagnation
// fiel niemandem auf. Standort, Abstand und Stufen rechnet seit dem 26.12.2026 die Zielleiter
// (lib/zielleiter.ts, R-134), auch mit Wettkampfdatum und auch im Chat; dort stand der Pfad nie.
// Ablauf (gerechnet; das Modell ordnet ein und sagt es):
//   1. Ziel in einen Kennwert uebersetzen: Laufen die Schwellenpace (die Zielzeit auf eine Stunde
//      umgerechnet, Riegel mit 1.06), Rad die FTP.
//   2. Abstand vom letzten Test zum Kennwert.
//   3. Erwartete Verbesserung je Testzyklus als SPANNE nach Trainingsalter (Wiedereinsteiger mit
//      Vorgeschichte schneller, Mujika & Padilla 2000). Eine Heuristik, mit Athletendaten zu
//      kalibrieren: deshalb steht sie als Spanne da, nie als Datum.
//   4. Nach jedem Test: im Pfad oder darunter. Zweimal in Folge darunter: die Ursachen in fester
//      Reihenfolge pruefen (Umsetzung, Reizdosis, Erholung und Ernaehrung, erst dann das Ziel).
//
// Die Tests stehen im Verlauf der Leistungsschwellen (performance_settings.testVerlauf), den das
// Werkzeug fuer die Schwellen schreibt, wenn ein Wert aus einem Test mit Protokoll kommt.
//
// Reine Rechnung.

import type { PerformanceSettings } from "@/db/schema";
import type { Lauftest } from "./eigenePrognose";
import { STARTWERTE } from "./startwerte";

/** `faktor`: womit der 20-Minuten-Lauftest umgerechnet wurde. Fehlt er, sagt es das Datum (faktorDamals). */
export type TestEintrag = { datum: string; feld: "ftpWatts" | "thresholdPaceMinPerKm"; wert: number; protokoll: string; faktor?: number };
export const TEST_VERLAUF_MAX = 12;
/** Ein Testzyklus in Wochen (3:1-Rhythmus: Test in jeder vierten Woche). */
export const TESTZYKLUS_WOCHEN = 4;
/** Riegel-Exponent fuer trainierte Laeufer. */
const RIEGEL = 1.06;

/** Der Verlauf nach einem gespeicherten Testwert (null = kein Test mit Protokoll). Derselbe Tag ersetzt sich. */
export function testVerlaufNeu(
  bisher: readonly TestEintrag[] | null | undefined,
  patch: Partial<Pick<PerformanceSettings, "ftpWatts" | "thresholdPaceMinPerKm">>,
  protokoll: string | null,
  heute: string,
): TestEintrag[] | null {
  if (!protokoll) return null;
  const neu: TestEintrag[] = [];
  if (typeof patch.ftpWatts === "number") neu.push({ datum: heute, feld: "ftpWatts", wert: patch.ftpWatts, protokoll });
  if (typeof patch.thresholdPaceMinPerKm === "number") {
    neu.push({ datum: heute, feld: "thresholdPaceMinPerKm", wert: patch.thresholdPaceMinPerKm, protokoll, ...(protokoll === LAUF_20MIN ? { faktor: F.lauf20MinTempo } : {}) });
  }
  if (neu.length === 0) return null;
  const rest = (bisher ?? []).filter((e) => !neu.some((n) => n.feld === e.feld && n.datum === e.datum));
  return [...rest, ...neu].sort((a, b) => a.datum.localeCompare(b.datum)).slice(-TEST_VERLAUF_MAX);
}

// ── ALTE UND NEUE TESTS ─────────────────────────────────────────────────────
//
// Der Faktor des 20-Minuten-Lauftests hat sich am 23.12.2026 geaendert (0.98 auf 0.95 beim Tempo).
// Ein Vergleich der gespeicherten Schwellen machte aus demselben Testlauf eine Verschlechterung um
// drei Prozent: «unter dem Pfad», obwohl er gleich schnell war.

const F = STARTWERTE.testfaktoren;
const LAUF_20MIN = "20min_lauf";

/** Der Faktor, mit dem dieser Testwert entstanden ist. */
function faktorDamals(e: TestEintrag): number {
  return e.faktor ?? (e.datum <= F.lauf20MinTempoAltBis ? F.lauf20MinTempoAlt : F.lauf20MinTempo);
}

const istLauf20 = (e: TestEintrag) => e.feld === "thresholdPaceMinPerKm" && e.protokoll === LAUF_20MIN;

/** Die Schwelle dieses Tests mit der heutigen Umrechnung: nur so sind zwei Tests vergleichbar. */
export function testwertHeute(e: TestEintrag): number {
  return istLauf20(e) ? Math.round(((e.wert * faktorDamals(e)) / F.lauf20MinTempo) * 100) / 100 : e.wert;
}

/**
 * Welche Leistung hinter einem Lauftest steht: so viele Minuten in diesem Tempo. Laktat- und
 * Stufentest liefern die Schwelle direkt, also das Tempo fuer rund eine Stunde; gelaufen hat er
 * diese Stunde nicht.
 */
const LAUFTESTS: Record<string, { label: string; minuten: number; gelaufen: boolean }> = {
  [LAUF_20MIN]: { label: "20-Minuten-Test", minuten: 20, gelaufen: true },
  "30min_lauf_letzte20": { label: "30-Minuten-Test", minuten: 30, gelaufen: true },
  laktat_stufentest: { label: "Laktattest", minuten: 60, gelaufen: false },
  rampentest: { label: "Stufentest", minuten: 60, gelaufen: false },
};

/** Die Lauftests als Leistungen, aelteste zuerst (fuer lib/eigenePrognose.ts). Ohne bekanntes Protokoll keine. */
export function lauftestsAus(verlauf: readonly TestEintrag[] | null | undefined): Lauftest[] {
  const out: Lauftest[] = [];
  for (const e of verlauf ?? []) {
    const p = e.feld === "thresholdPaceMinPerKm" && Object.prototype.hasOwnProperty.call(LAUFTESTS, e.protokoll) ? LAUFTESTS[e.protokoll] : null;
    if (!p || !(e.wert > 0)) continue;
    const tempo = istLauf20(e) ? e.wert * faktorDamals(e) : e.wert;
    out.push({ datum: e.datum, label: p.label, gelaufen: p.gelaufen, km: p.minuten / tempo, sek: p.minuten * 60, schwellePace: testwertHeute(e) });
  }
  return out.sort((a, b) => a.datum.localeCompare(b.datum));
}

// ── 1. Das Ziel als Kennwert ───────────────────────────────────────────────

export type Leistungsziel = { art: "lauf"; km: number; zeitSek: number; label: string } | { art: "rad"; ftpWatt: number; label: string };

const DISTANZEN: { re: RegExp; km: number; label: string }[] = [
  { re: /halbmarathon|(?:^|[^\d])21[.,]1\s*km|(?<![a-zäöü])hm(?![a-zäöü])/i, km: 21.0975, label: "Halbmarathon" },
  { re: /(?<!halb)marathon|(?:^|[^\d])42[.,]2\s*km/i, km: 42.195, label: "Marathon" },
  { re: /(?:^|[^\d])10\s*-?\s*(?:km|k)(?![a-zäöü])/i, km: 10, label: "10 km" },
  { re: /(?:^|[^\d])5\s*-?\s*(?:km|k)(?![a-zäöü])/i, km: 5, label: "5 km" },
];

/** Eine Zeitangabe im Text, noch ohne Distanz gedeutet. */
export type ZeitToken = { art: "hms"; h: number; m: number; s: number } | { art: "hm"; a: number; b: number } | { art: "h"; h: number; m: number } | { art: "min"; min: number };

/** Alle Zeitangaben eines Textstuecks, in ihrer Reihenfolge. */
export function zeitTokens(text: string): ZeitToken[] {
  const re = /(?:^|[^\d:])(\d{1,2}):(\d{2}):(\d{2})(?![\d:])|(?:^|[^\d:])(\d{1,2}):(\d{2})(?![\d:])|(?:^|[^\d])(\d)\s*h\s*(\d{1,2})?(?![a-zäöü\d])|(\d{2,3})\s*(?:min|minuten)(?![a-zäöü])|(?:unter|sub|in)\s*(\d{2,3})(?![\d:.,])/gi;
  const out: ZeitToken[] = [];
  for (const m of text.matchAll(re)) {
    if (m[1] != null) out.push({ art: "hms", h: Number(m[1]), m: Number(m[2]), s: Number(m[3]) });
    else if (m[4] != null) out.push({ art: "hm", a: Number(m[4]), b: Number(m[5]) });
    else if (m[6] != null) out.push({ art: "h", h: Number(m[6]), m: Number(m[7] ?? 0) });
    else out.push({ art: "min", min: Number(m[8] ?? m[9]) });
  }
  return out;
}

/** Die Zeit in Sekunden, gedeutet nach der Distanz: bis 10 km ist «35:00» eine Minutenangabe. */
export function sekundenFuer(t: ZeitToken, km: number): number | null {
  if (t.art === "hms") return t.h * 3600 + t.m * 60 + t.s;
  if (t.art === "hm") return km <= 10 && t.a >= 12 ? t.a * 60 + t.b : t.a * 3600 + t.b * 60;
  if (t.art === "h") return km > 10 ? t.h * 3600 + t.m * 60 : null;
  return t.min * 60;
}

/** Die zuerst genannte Laufdistanz eines Texts (Klammern zaehlen nicht), z. B. im Namen eines Wettkampfs. */
export function distanzAus(text: string | null | undefined): { km: number; label: string } | null {
  const ohneKlammern = (text ?? "").replace(/\([^)]*\)/g, " ");
  const treffer = DISTANZEN.flatMap((d) => [...ohneKlammern.matchAll(new RegExp(d.re.source, "gi"))].map((m) => ({ d, index: m.index ?? 0 }))).sort(
    (a, b) => a.index - b.index,
  );
  return treffer[0] ? { km: treffer[0].d.km, label: treffer[0].d.label } : null;
}

/**
 * Das Ziel als Kennwert. Was in Klammern steht, ist Kontext (Vorgeschichte, eine Prognose) und
 * zaehlt nicht: «10 km unter 35 Minuten (… 2:36 Marathon …)» ist ein 10-km-Ziel. Es gilt die zuerst
 * genannte Distanz mit der Zeit aus ihrem eigenen Satzstueck; steht dort keine, werden Zeiten und
 * Distanzen der Reihe nach gepaart («5 km / 10 km Richtung 21:53 / 49:19» heisst 5 km in 21:53).
 */
export function leistungszielAus(goal: string | null | undefined): Leistungsziel | null {
  const t = (goal ?? "").trim();
  if (!t) return null;
  const ftp = /ftp\s*(?:von|auf|über|ueber|>)?\s*(\d{3})\s*(?:w|watt)(?![a-zäöü])/i.exec(t) ?? /(\d{3})\s*(?:w|watt)\s*ftp/i.exec(t);
  if (ftp) return { art: "rad", ftpWatt: Number(ftp[1]), label: `FTP ${ftp[1]} W` };
  const ohneKlammern = t.replace(/\([^)]*\)/g, " ");
  const treffer = DISTANZEN.flatMap((d) =>
    [...ohneKlammern.matchAll(new RegExp(d.re.source, "gi"))].map((m) => ({ d, index: m.index ?? 0, ende: (m.index ?? 0) + m[0].length })),
  ).sort((a, b) => a.index - b.index);
  if (treffer.length === 0) return null;
  const erste = treffer[0];
  const naechste = treffer.find((x) => x.index >= erste.ende);
  const eigene = zeitTokens(ohneKlammern.slice(erste.ende, naechste ? naechste.index : undefined));
  const token = eigene[0] ?? zeitTokens(ohneKlammern.slice(treffer[treffer.length - 1].ende))[0];
  const zeit = token ? sekundenFuer(token, erste.d.km) : null;
  if (zeit == null || zeit < erste.d.km * 120 || zeit > erste.d.km * 600) return null; // 2:00 bis 10:00 je km
  return { art: "lauf", km: erste.d.km, zeitSek: zeit, label: `${erste.d.label} in ${zeitText(zeit)}` };
}

const zeitText = (sek: number) => {
  const h = Math.floor(sek / 3600);
  const m = Math.floor((sek % 3600) / 60);
  const s = Math.round(sek % 60);
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
};

/** Die Schwellenpace (min/km), die zur Zielzeit passt: die Zielzeit auf eine Stunde umgerechnet. */
export function zielSchwellenpace(z: { km: number; zeitSek: number }): number {
  const kmInEinerStunde = z.km * Math.pow(3600 / z.zeitSek, 1 / RIEGEL);
  return 60 / kmInEinerStunde;
}

// ── 3. Die erwartete Spanne je Testzyklus ──────────────────────────────────

/** Ab so viel Abstand geht es am Anfang schneller (weit unter dem eigenen Niveau). */
export const GROSSER_ABSTAND_PROZENT = 15;

export function spanneJeZyklus(a: { trainingAgeYears: number | null | undefined; wiedereinstieg: boolean; abstandProzent?: number }): [number, number] {
  const basis: [number, number] = a.wiedereinstieg
    ? [2, 4]
    : a.trainingAgeYears == null
      ? [1, 2.5]
      : a.trainingAgeYears < 2
        ? [2, 4]
        : a.trainingAgeYears < 5
          ? [1, 2.5]
          : [0.5, 1.5];
  // «abhaengig von Trainingsalter UND Abstand»: weit unter dem eigenen Niveau geht es am Anfang
  // schneller, aber nie ueber 5 % je Zyklus.
  if ((a.abstandProzent ?? 0) >= GROSSER_ABSTAND_PROZENT) return [Math.min(basis[0] + 0.5, 4), Math.min(basis[1] + 1, 5)];
  return basis;
}

// ── 4. Nach jedem Test: im Pfad oder darunter ──────────────────────────────

export type TestPfad = {
  /** Je Test seit dem zweiten: Verbesserung in Prozent und ob im Pfad; null = Protokoll gewechselt. */
  schritte: { datum: string; prozent: number; imPfad: boolean | null }[];
  /** Zweimal in Folge unter dem Pfad. */
  ursachenPruefen: boolean;
};

/** Die Tests eines Feldes gegen die erwartete Spanne je Testzyklus. */
export function testPfad(a: { feld: TestEintrag["feld"]; verlauf: readonly TestEintrag[]; spanne: [number, number] }): TestPfad {
  const verlauf = a.verlauf.filter((e) => e.feld === a.feld).sort((x, y) => x.datum.localeCompare(y.datum));
  const schritte = verlauf.slice(1).map((e, i) => {
    const vorher = verlauf[i];
    const [neu, alt] = [testwertHeute(e), testwertHeute(vorher)];
    // Beim Laufen ist kleiner schneller.
    const prozent = a.feld === "ftpWatts" ? ((neu - alt) / alt) * 100 : ((alt - neu) / alt) * 100;
    return { datum: e.datum, prozent, imPfad: e.protokoll === vorher.protokoll ? prozent >= a.spanne[0] : null };
  });
  const letzte = schritte.slice(-2);
  return { schritte, ursachenPruefen: letzte.length === 2 && letzte.every((x) => x.imPfad === false) };
}

const datumKurz = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

/** Was der Coach dazu wissen muss. Ist das Ziel erreicht, gibt es nichts zu suchen. */
export function testPfadSaetze(p: TestPfad, o: { erreicht: boolean }): string[] {
  const letzter = p.schritte[p.schritte.length - 1];
  if (!letzter || o.erreicht) return [];
  const prozent = `${letzter.prozent >= 0 ? "+" : ""}${Number(letzter.prozent.toFixed(1))} %`;
  const saetze = [
    letzter.imPfad === null
      ? `Letzter Test (${datumKurz(letzter.datum)}) mit einem anderen Protokoll als der davor: nur bedingt vergleichbar, kein Urteil.`
      : `Letzter Test (${datumKurz(letzter.datum)}): ${prozent} gegenüber dem vorherigen, ${letzter.imPfad ? "im Pfad" : "unter dem Pfad"}.`,
  ];
  if (p.ursachenPruefen) {
    saetze.push(
      "Zweimal in Folge unter dem Pfad: prüf die Ursachen in dieser Reihenfolge und sprich sie an: 1. Umsetzung (wurden die Einheiten gemacht?), " +
        "2. Reizdosis (Qualitätsreize je Woche mit Mindestdosis, VO2max-Erhalt), 3. Erholung und Ernährung, 4. erst dann Ziel oder Zeitrahmen offen anpassen.",
    );
  }
  return saetze;
}
