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

/** Eine Zeitangabe im Text, noch ohne Distanz gedeutet. */
type ZeitToken = { art: "hms"; h: number; m: number; s: number } | { art: "hm"; a: number; b: number } | { art: "h"; h: number; m: number } | { art: "min"; min: number };

/** Alle Zeitangaben eines Textstuecks, in ihrer Reihenfolge. */
function zeitTokens(text: string): ZeitToken[] {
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
function sekundenFuer(t: ZeitToken, km: number): number | null {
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

/** Das Ziel eines Wettkampfs: Distanz aus Name oder Notiz, Zielzeit in Minuten (lib/racePlan.ts zielzeitAusNotiz). */
export function wettkampfZiel(a: { name: string; note?: string | null; zielzeitMin: number | null }): Leistungsziel | null {
  const d = distanzAus(`${a.name} ${a.note ?? ""}`);
  if (!d || a.zielzeitMin == null) return null;
  const zeit = a.zielzeitMin * 60;
  if (zeit < d.km * 120 || zeit > d.km * 600) return null;
  return { art: "lauf", km: d.km, zeitSek: zeit, label: `${d.label} in ${zeitText(zeit)}` };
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
  /** Die Schwelle widerspricht den eigenen Aufzeichnungen (lib/schwellenWiderspruch.ts): kein Pfad aus ihr. */
  widersprochen: boolean;
};

export function fortschrittspfadAus(a: {
  goal: string | null | undefined;
  /** Ein schon bekanntes Ziel (A-Wettkampf mit Zielzeit) statt des Texts. */
  ziel?: Leistungsziel | null;
  /** Die SICHTBAREN Schwellen (lib/thresholds.ts sichtbareSchwellen): eine unplausible rechnet keinen Pfad. */
  performanceSettings: PerformanceSettings | null | undefined;
  trainingAgeYears: number | null | undefined;
  wiedereinstieg: boolean;
  /** Welche Schwellen den eigenen Aufzeichnungen widersprechen (lib/schwellenWiderspruch.ts, Feldnamen). */
  widersprocheneFelder?: readonly string[];
}): Fortschrittspfad | null {
  const ziel = a.ziel ?? leistungszielAus(a.goal);
  if (!ziel) return null;
  const s = a.performanceSettings;
  const feld: TestEintrag["feld"] = ziel.art === "rad" ? "ftpWatts" : "thresholdPaceMinPerKm";
  const istWert = s?.[feld];
  if (typeof istWert !== "number" || istWert <= 0) return null;
  const zielWert = ziel.art === "rad" ? ziel.ftpWatt : zielSchwellenpace(ziel);
  // Beim Laufen ist kleiner schneller.
  const abstandProzent = ziel.art === "rad" ? ((zielWert - istWert) / istWert) * 100 : ((istWert - zielWert) / zielWert) * 100;
  const spanne = spanneJeZyklus({ ...a, abstandProzent });
  const widersprochen = (a.widersprocheneFelder ?? []).includes(feld);
  const zyklen: [number, number] | null = abstandProzent > 0 ? [Math.max(1, Math.ceil(abstandProzent / spanne[1])), Math.max(1, Math.ceil(abstandProzent / spanne[0]))] : null;
  const verlauf = ((s as { testVerlauf?: TestEintrag[] } | null | undefined)?.testVerlauf ?? []).filter((e) => e.feld === feld);
  const schritte = verlauf.slice(1).map((e, i) => {
    const vorher = verlauf[i];
    const prozent = feld === "ftpWatts" ? ((e.wert - vorher.wert) / vorher.wert) * 100 : ((vorher.wert - e.wert) / vorher.wert) * 100;
    return { datum: e.datum, prozent, imPfad: e.protokoll === vorher.protokoll ? prozent >= spanne[0] : null };
  });
  const letzte = schritte.slice(-2);
  const ursachenPruefen = abstandProzent > 0 && letzte.length === 2 && letzte.every((x) => x.imPfad === false);
  return { ziel, feld, zielWert, istWert, abstandProzent, spanne, zyklen, tests: verlauf, schritte, ursachenPruefen, widersprochen };
}

/** Ab so vielen Zyklen (rund ein Jahr) schlaegt der Coach ein Zwischenziel vor. */
export const ZWISCHENZIEL_AB_ZYKLEN = 13;

const pct = (x: number) => `${Number(x.toFixed(1))} %`;
const datumKurz = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

/** Der Block im vollen Kontext — nur ohne kommenden A-Wettkampf (sonst rechnet die Saison). */
export function fortschrittspfadBlock(p: Fortschrittspfad | null): string {
  if (!p) return "";
  if (p.widersprochen) {
    return (
      `## Fortschrittspfad (Ziel ohne Wettkampfdatum)\nZiel: ${p.ziel.label}. Die Schwelle widerspricht seinen eigenen Aufzeichnungen (siehe «Schwellen prüfen»): ` +
      "aus ihr rechnet sich kein Pfad. Nenn bis zum nächsten Test keinen Abstand und keine Zeitspanne."
    );
  }
  const wert = (v: number) => (p.feld === "ftpWatts" ? `${Math.round(v)} W` : paceText(v));
  const kopf =
    `Ziel: ${p.ziel.label} → ${p.feld === "ftpWatts" ? "FTP" : "Schwelle bei rund"} ${wert(p.zielWert)} (gerechnet). ` +
    `Heute: ${wert(p.istWert)}${p.tests.length > 0 ? ` (Test vom ${datumKurz(p.tests[p.tests.length - 1].datum)})` : ""}.`;
  if (p.abstandProzent <= 0) {
    // Ab dem Halbmarathon beweist die Schwelle allein das Ziel nicht: die Umrechnung setzt voraus,
    // dass die Ausdauer das Tempo ueber die ganze Strecke traegt.
    const lang = p.ziel.art === "lauf" && p.ziel.km >= 21;
    return (
      `## Fortschrittspfad (Ziel ohne Wettkampfdatum)\n${kopf} Der Kennwert ist erreicht` +
      (lang
        ? ": die Schwelle reicht für das Ziel, über diese Strecke entscheidet jetzt die Ausdauer (langer Lauf, Verpflegung). Sag es ihm so, und frag, ob er es mit einem Wettkampf bestätigen will."
        : ": sag es ihm, und frag, ob er das Ziel höher setzen oder mit einem Wettkampf bestätigen will.")
    );
  }
  const zeilen = [
    "## Fortschrittspfad (Ziel ohne Wettkampfdatum)",
    `${kopf} Abstand ${pct(p.abstandProzent)}.`,
    `Erwartet je Testzyklus (rund ${TESTZYKLUS_WOCHEN} Wochen): ${pct(p.spanne[0])} bis ${pct(p.spanne[1])}` +
      (p.zyklen ? ` — realistisch in ${p.zyklen[0]} bis ${p.zyklen[1]} Zyklen, etwa ${Math.round((p.zyklen[0] * TESTZYKLUS_WOCHEN) / 4.35)} bis ${Math.round((p.zyklen[1] * TESTZYKLUS_WOCHEN) / 4.35)} Monate.` : "."),
  ];
  if (p.zyklen && p.zyklen[1] > ZWISCHENZIEL_AB_ZYKLEN) {
    zeilen.push(
      `Das reicht über ein Jahr hinaus: schlag ein Zwischenziel für die nächsten drei Testzyklen vor (rund ${pct(3 * p.spanne[0])} bis ${pct(3 * p.spanne[1])} besser als heute), ` +
        "und frag, ob Ziel und Zeitrahmen für ihn so stimmen.",
    );
  }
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
  const tempo = wettkampftempoZeile(p);
  if (tempo) zeilen.push(tempo);
  zeilen.push("Sag es als Spanne («du liegst im Plan» / «unter dem Plan», realistisch in … Monaten), nie als Datum. Die Spanne ist eine Faustregel aus seinem Trainingsalter.");
  return zeilen.join("\n");
}

// ── Wettkampftempo: das Zieltempo erst nah am Testniveau ─────────────────

/**
 * «Wettkampftempo aus der Zielzeit, frühestens wenn es innerhalb von 3 % des aktuellen Testniveaus
 * liegt» (Fynns Delta vom 14.11.2026, Ergaenzung zu den Laufbaendern). Weiter weg trainieren die
 * wettkampfspezifischen Einheiten im Tempo, das die heutige Schwelle fuer diese Strecke ergibt:
 * ein Zieltempo, das er heute nicht laufen kann, macht aus der Einheit einen Test, den er verliert.
 */
export const WETTKAMPFTEMPO_MAX_PROZENT = 3;

/** Das Tempo (min/km), das die heutige Schwelle fuer diese Strecke ergibt (Riegel, die Umkehrung von zielSchwellenpace). */
export function niveauTempo(km: number, schwellePaceMinPerKm: number): number {
  const kmInEinerStunde = 60 / schwellePaceMinPerKm;
  const sekunden = 3600 * Math.pow(km / kmInEinerStunde, RIEGEL);
  return sekunden / km / 60;
}

/** Die Zeile zum Wettkampftempo — nur fuer ein Laufziel, nie aus einer widersprochenen Schwelle. */
export function wettkampftempoZeile(p: Fortschrittspfad | null): string {
  if (!p || p.ziel.art !== "lauf" || p.widersprochen) return "";
  const ziel = p.ziel;
  const zielTempo = ziel.zeitSek / ziel.km / 60;
  const heute = niveauTempo(ziel.km, p.istWert);
  const strecke = ziel.label.replace(/ in .*$/, "");
  // Ein Ziel, das langsamer ist als das heutige Niveau (Produktionsprobe 17.11.2026: «innerhalb von
  // 3 %» stand bei einem Ziel 7 % unter dem Niveau): das Zieltempo ist frei, die Frage ist eine andere.
  if (p.abstandProzent <= 0) {
    return (
      `Wettkampftempo ${strecke}: das Zieltempo ${paceText(zielTempo)} ist langsamer als das, was die heutige Schwelle ergibt (rund ${paceText(heute)}) — ` +
      "wettkampfspezifische Einheiten dürfen es nutzen" +
      (ziel.km >= 21 ? "; über diese Strecke entscheidet die Ausdauer." : ".")
    );
  }
  if (p.abstandProzent <= WETTKAMPFTEMPO_MAX_PROZENT) {
    return `Wettkampftempo ${strecke}: das Zieltempo ${paceText(zielTempo)} liegt innerhalb von ${WETTKAMPFTEMPO_MAX_PROZENT} % des Testniveaus (heute rund ${paceText(heute)}) — wettkampfspezifische Einheiten dürfen es nutzen.`;
  }
  return (
    `Wettkampftempo ${strecke}: das Zieltempo ${paceText(zielTempo)} liegt mehr als ${WETTKAMPFTEMPO_MAX_PROZENT} % über dem Testniveau. ` +
    `Wettkampfspezifische Einheiten laufen im Tempo, das die heutige Schwelle ergibt (rund ${paceText(heute)}); das Zieltempo kommt erst, wenn der Abstand unter ${WETTKAMPFTEMPO_MAX_PROZENT} % liegt.`
  );
}
