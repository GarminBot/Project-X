// Der Fortschrittspfad fuer ein Leistungsziel ohne Wettkampfdatum (Fynns Delta vom 14.11.2026;
// die Nummer kommt mit dem Register).
//
// Anlass: ein Ziel wie «10 km unter 35 Min, kein Datum» erzeugte keinen Anspruch auf Fortschritt.
// Mit einem A-Wettkampf rechnet die Saison eine Trajektorie, ohne ihn nichts — und eine Stagnation
// fiel niemandem auf. Ablauf (gerechnet; das Modell ordnet ein und sagt es):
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

export type TestEintrag = { datum: string; feld: "ftpWatts" | "thresholdPaceMinPerKm"; wert: number; protokoll: string };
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
  if (typeof patch.thresholdPaceMinPerKm === "number") neu.push({ datum: heute, feld: "thresholdPaceMinPerKm", wert: patch.thresholdPaceMinPerKm, protokoll });
  if (neu.length === 0) return null;
  const rest = (bisher ?? []).filter((e) => !neu.some((n) => n.feld === e.feld && n.datum === e.datum));
  return [...rest, ...neu].sort((a, b) => a.datum.localeCompare(b.datum)).slice(-TEST_VERLAUF_MAX);
}

// ── 1. Das Ziel als Kennwert ───────────────────────────────────────────────

export type Leistungsziel = { art: "lauf"; km: number; zeitSek: number; label: string } | { art: "rad"; ftpWatt: number; label: string };

const DISTANZEN: { re: RegExp; km: number; label: string }[] = [
  { re: /halbmarathon|(?:^|[^\d])21[.,]1\s*km|(?<![a-zäöü])hm(?![a-zäöü])/i, km: 21.0975, label: "Halbmarathon" },
  { re: /(?<!halb)marathon|(?:^|[^\d])42[.,]2\s*km/i, km: 42.195, label: "Marathon" },
  { re: /(?:^|[^\d])10\s*-?\s*(?:km|k)(?![a-zäöü])/i, km: 10, label: "10 km" },
  { re: /(?:^|[^\d])5\s*-?\s*(?:km|k)(?![a-zäöü])/i, km: 5, label: "5 km" },
];

/** Die Zielzeit im Text, gelesen nach der Distanz (bei 5 und 10 km ist «35:00» eine Minutenangabe). */
function zeitAus(text: string, km: number): number | null {
  const hms = /(?:^|[^\d:])(\d{1,2}):(\d{2}):(\d{2})(?![\d:])/.exec(text);
  if (hms) return Number(hms[1]) * 3600 + Number(hms[2]) * 60 + Number(hms[3]);
  const hm = /(?:^|[^\d:])(\d{1,2}):(\d{2})(?![\d:])/.exec(text);
  if (hm) {
    const a = Number(hm[1]);
    const b = Number(hm[2]);
    // Bis 10 km ist «mm:ss» die Regel (ausser einer kleinen ersten Zahl), darueber «h:mm».
    return km <= 10 && a >= 12 ? a * 60 + b : a * 3600 + b * 60;
  }
  const hStd = /(\d)\s*h\s*(\d{1,2})?/i.exec(text);
  if (hStd && km > 10) return Number(hStd[1]) * 3600 + Number(hStd[2] ?? 0) * 60;
  const min = /(\d{2,3})\s*(?:min|minuten)(?![a-zäöü])/i.exec(text) ?? /(?:unter|sub|in)\s*(\d{2,3})(?![\d:])/i.exec(text);
  if (min) return Number(min[1]) * 60;
  return null;
}

export function leistungszielAus(goal: string | null | undefined): Leistungsziel | null {
  const t = (goal ?? "").trim();
  if (!t) return null;
  const ftp = /ftp\s*(?:von|auf|über|ueber|>)?\s*(\d{3})\s*(?:w|watt)(?![a-zäöü])/i.exec(t) ?? /(\d{3})\s*(?:w|watt)\s*ftp/i.exec(t);
  if (ftp) return { art: "rad", ftpWatt: Number(ftp[1]), label: `FTP ${ftp[1]} W` };
  const d = DISTANZEN.find((x) => x.re.test(t));
  if (!d) return null;
  const zeit = zeitAus(t.replace(d.re, " "), d.km);
  if (zeit == null || zeit < d.km * 120 || zeit > d.km * 600) return null; // 2:00 bis 10:00 je km
  return { art: "lauf", km: d.km, zeitSek: zeit, label: `${d.label} in ${zeitText(zeit)}` };
}

const zeitText = (sek: number) => {
  const h = Math.floor(sek / 3600);
  const m = Math.floor((sek % 3600) / 60);
  const s = Math.round(sek % 60);
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
};
const paceText = (minProKm: number) => {
  const sek = Math.round(minProKm * 60);
  return `${Math.floor(sek / 60)}:${String(sek % 60).padStart(2, "0")}/km`;
};

/** Die Schwellenpace (min/km), die zur Zielzeit passt: die Zielzeit auf eine Stunde umgerechnet. */
export function zielSchwellenpace(z: { km: number; zeitSek: number }): number {
  const kmInEinerStunde = z.km * Math.pow(3600 / z.zeitSek, 1 / RIEGEL);
  return 60 / kmInEinerStunde;
}

// ── 3. Die erwartete Spanne je Testzyklus ──────────────────────────────────

export function spanneJeZyklus(a: { trainingAgeYears: number | null | undefined; wiedereinstieg: boolean }): [number, number] {
  if (a.wiedereinstieg) return [2, 4];
  if (a.trainingAgeYears == null) return [1, 2.5];
  if (a.trainingAgeYears < 2) return [2, 4];
  if (a.trainingAgeYears < 5) return [1, 2.5];
  return [0.5, 1.5];
}

// ── 2. und 4. Abstand und Status ───────────────────────────────────────────

export type Fortschrittspfad = {
  ziel: Leistungsziel;
  feld: TestEintrag["feld"];
  zielWert: number;
  istWert: number;
  /** Prozent bis zum Ziel; 0 oder weniger = erreicht. */
  abstandProzent: number;
  spanne: [number, number];
  zyklen: [number, number] | null;
  /** Die Tests desselben Feldes, aelteste zuerst. */
  tests: TestEintrag[];
  /** Je Test seit dem zweiten: Verbesserung in Prozent und ob im Pfad; null = Protokoll gewechselt. */
  schritte: { datum: string; prozent: number; imPfad: boolean | null }[];
  /** Zweimal in Folge unter dem Pfad. */
  ursachenPruefen: boolean;
};

export function fortschrittspfadAus(a: {
  goal: string | null | undefined;
  performanceSettings: PerformanceSettings | null | undefined;
  trainingAgeYears: number | null | undefined;
  wiedereinstieg: boolean;
}): Fortschrittspfad | null {
  const ziel = leistungszielAus(a.goal);
  if (!ziel) return null;
  const s = a.performanceSettings;
  const feld: TestEintrag["feld"] = ziel.art === "rad" ? "ftpWatts" : "thresholdPaceMinPerKm";
  const istWert = s?.[feld];
  if (typeof istWert !== "number" || istWert <= 0) return null;
  const zielWert = ziel.art === "rad" ? ziel.ftpWatt : zielSchwellenpace(ziel);
  // Beim Laufen ist kleiner schneller.
  const abstandProzent = ziel.art === "rad" ? ((zielWert - istWert) / istWert) * 100 : ((istWert - zielWert) / zielWert) * 100;
  const spanne = spanneJeZyklus(a);
  const zyklen: [number, number] | null = abstandProzent > 0 ? [Math.max(1, Math.ceil(abstandProzent / spanne[1])), Math.max(1, Math.ceil(abstandProzent / spanne[0]))] : null;
  const verlauf = ((s as { testVerlauf?: TestEintrag[] } | null | undefined)?.testVerlauf ?? []).filter((e) => e.feld === feld);
  const schritte = verlauf.slice(1).map((e, i) => {
    const vorher = verlauf[i];
    const prozent = feld === "ftpWatts" ? ((e.wert - vorher.wert) / vorher.wert) * 100 : ((vorher.wert - e.wert) / vorher.wert) * 100;
    return { datum: e.datum, prozent, imPfad: e.protokoll === vorher.protokoll ? prozent >= spanne[0] : null };
  });
  const letzte = schritte.slice(-2);
  const ursachenPruefen = abstandProzent > 0 && letzte.length === 2 && letzte.every((x) => x.imPfad === false);
  return { ziel, feld, zielWert, istWert, abstandProzent, spanne, zyklen, tests: verlauf, schritte, ursachenPruefen };
}

const pct = (x: number) => `${Number(x.toFixed(1))} %`;
const datumKurz = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

/** Der Block im vollen Kontext — nur ohne kommenden A-Wettkampf (sonst rechnet die Saison). */
export function fortschrittspfadBlock(p: Fortschrittspfad | null): string {
  if (!p) return "";
  const wert = (v: number) => (p.feld === "ftpWatts" ? `${Math.round(v)} W` : paceText(v));
  const kopf =
    `Ziel: ${p.ziel.label} → ${p.feld === "ftpWatts" ? "FTP" : "Schwelle bei rund"} ${wert(p.zielWert)} (gerechnet). ` +
    `Heute: ${wert(p.istWert)}${p.tests.length > 0 ? ` (Test vom ${datumKurz(p.tests[p.tests.length - 1].datum)})` : ""}.`;
  if (p.abstandProzent <= 0) {
    return `## Fortschrittspfad (Ziel ohne Wettkampfdatum)\n${kopf} Der Kennwert ist erreicht: sag es ihm, und frag, ob er das Ziel höher setzen oder mit einem Wettkampf bestätigen will.`;
  }
  const zeilen = [
    "## Fortschrittspfad (Ziel ohne Wettkampfdatum)",
    `${kopf} Abstand ${pct(p.abstandProzent)}.`,
    `Erwartet je Testzyklus (rund ${TESTZYKLUS_WOCHEN} Wochen): ${pct(p.spanne[0])} bis ${pct(p.spanne[1])}` +
      (p.zyklen ? ` — realistisch in ${p.zyklen[0]} bis ${p.zyklen[1]} Zyklen, etwa ${Math.round((p.zyklen[0] * TESTZYKLUS_WOCHEN) / 4.35)} bis ${Math.round((p.zyklen[1] * TESTZYKLUS_WOCHEN) / 4.35)} Monate.` : "."),
  ];
  const letzter = p.schritte[p.schritte.length - 1];
  if (letzter) {
    zeilen.push(
      letzter.imPfad === null
        ? `Letzter Test (${datumKurz(letzter.datum)}) mit einem anderen Protokoll als der davor: nur bedingt vergleichbar, kein Urteil.`
        : `Letzter Test (${datumKurz(letzter.datum)}): ${letzter.prozent >= 0 ? "+" : ""}${pct(letzter.prozent)} gegenüber dem vorherigen — ${letzter.imPfad ? "im Pfad" : "unter dem Pfad"}.`,
    );
  }
  if (p.ursachenPruefen) {
    zeilen.push(
      "Zweimal in Folge unter dem Pfad: prüf die Ursachen in dieser Reihenfolge und sprich sie an — 1. Umsetzung (wurden die Einheiten gemacht?), " +
        "2. Reizdosis (Qualitätsreize je Woche mit Mindestdosis, VO2max-Erhalt), 3. Erholung und Ernährung, 4. erst dann Ziel oder Zeitrahmen offen anpassen.",
    );
  }
  zeilen.push("Sag es als Spanne («du liegst im Plan» / «unter dem Plan», realistisch in … Monaten), nie als Datum. Die Spanne ist eine Faustregel aus seinem Trainingsalter.");
  return zeilen.join("\n");
}
