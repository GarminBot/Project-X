// Abschnitt 4.1 (Fassung v5): Mehrsport-Koordination — R-41 und R-43.
//
// ── DIE LUECKE, DIE DAS DOKUMENT BENENNT ────────────────────────────────────
//
// Die Sport-Cocktails in Abschnitt 4 definieren HIT und LIT PRO SPORTART
// unabhaengig. Fuer einen Athleten mit einer Sportart reicht das. Fuer einen
// Mehrsport-Athleten fehlte eine Koordinationsregel, die verhindert, dass
// mehrere Disziplinen in derselben Woche unkoordiniert gleichzeitig auf HIT
// stehen.
//
// WARUM DAS NICHT SCHON DURCH DIE MSK-GEWICHTUNG (16.4) ERLEDIGT IST — das
// Dokument macht den Unterschied ausdruecklich: 16.4 behandelt die
// MUSKULOSKELETTALE Last (Rad schont die Beine gegenueber Laufen). HIT-Reize
// belasten zusaetzlich SYSTEMISCH (Nervensystem, Hormonhaushalt, Glykogen,
// allgemeine Erholungskapazitaet), unabhaengig von der Muskelgruppe. "Rad in
// Schwelle" ist muskuloskelettal schonender als "Laufen in Schwelle" — aber
// systemisch genauso fordernd. Deshalb braucht es eine eigene Regel.
//
// ── WAS HIER GERECHNET WIRD UND WAS NICHT ───────────────────────────────────
//
// GERECHNET: wieviele harte Einheiten die Woche traegt, ueber wieviele
// Disziplinen sie verteilt sind, und ob eine Disziplin komplett wegfaellt.
// Alles drei ist aus dem Plan ablesbar.
//
// NICHT GERECHNET: welche Disziplin der LIMITER ist. Das Dokument bestimmt ihn
// "im Vergleich zu Normwerten/Zieltempo" — solche Normtabellen hat dieses
// Projekt nicht, und eine erfundene Einstufung waere schlechter als keine. Die
// Regel steht deshalb im Prompt, und der Coach klaert den Limiter mit dem
// Athleten. Was wir sehr wohl pruefen: die Leitplanke aus R-43, dass eine
// starke Disziplin auf Erhaltungsdosis bleibt und nie ganz gestrichen wird.

import { hartBudget } from "./skeleton";
import { reizFenster, QUALITAET_SESSION_TYPEN } from "./intensitaet";
import { SPORTS, type Level, type Sport } from "./framework";
import { istMxEinheit } from "./mx";
import { SPORT_PROFILE, eigenesProfil } from "./sportProfil";

/** Session-Typen, die als "harte Einheit" im Sinne von R-41 zaehlen. */
const HART = QUALITAET_SESSION_TYPEN;

/**
 * Kraft zaehlt NICHT in dieses Kontingent.
 *
 * Woertlich: "Kraft-Sessions (Abschnitt 8) zaehlen dabei ueber ihre
 * TSS-Naeherung (R-20) mit in die GESAMTLAST, nicht separat." Also in die
 * Last (das tut activityLoad ueber den RPE-Pfad laengst), nicht in die
 * Zaehlung der Qualitaets-Slots.
 */
const ZAEHLT_NICHT: ReadonlySet<string> = new Set(["kraft", "ruhe", "fix", "wettkampf"]);

export type MehrsportTag = {
  date: string;
  title: string;
  sessionTyp?: string | null;
  /** running, cycling, swimming … aus dem Uhr-Plan. */
  watchSport?: string | null;
};

export type MehrsportBefund = {
  regel: "R-41" | "R-43";
  stufe: "hinweis" | "warnung";
  text: string;
};

/**
 * Triathlon ist die ausdrueckliche AUSNAHME von "eine fuehrende Disziplin".
 *
 * Begruendung im Dokument: dort sind alle drei Disziplinen im Wettkampf
 * gleichzeitig gefordert, "eine Disziplin fuehrt" waere zu starr. Stattdessen
 * gilt ein woechentliches Gesamt-Kontingent — was ohnehin schon die Regel fuer
 * alle ist, nur ohne die Ein-Disziplin-Schranke obendrauf.
 */
export function fuehrendeDisziplinPflicht(sport: Sport): boolean {
  return (eigenesProfil(sport)?.uebertragbarkeit.fuehrung ?? "hauptsport") !== "kontingent";
}

/**
 * R-43 (Abschnitt 4.1): bei Triathlon und Hyrox verteilt der LIMITER die harten Einheiten — die
 * relativ schwaechste Disziplin/Station bekommt den groesseren Anteil. Bei Hyrox gehoert das Laufen
 * zum Wettkampf und ist oft der Limiter; "die Hauptsportart fuehrt, Laufen bleibt locker" waere dort
 * falsch (Review 30.11.2026). Fuer alle anderen fuehrt die Hauptsportart (R-41, mehrsportRegeln).
 */
export function limiterVerteilung(sport: Sport): boolean {
  return (eigenesProfil(sport)?.uebertragbarkeit.fuehrung ?? "hauptsport") !== "hauptsport";
}

/**
 * Sportart-Kennung (framework.ts) -> Disziplin-Kennung (wie im Uhr-Plan).
 *
 * Zwei Vokabulare, die es beide schon gibt: der Athlet waehlt "laufsport",
 * die geplante Einheit traegt "running". Ohne diese Bruecke liesse sich
 * "diese Disziplin ist ganz weggefallen" gar nicht pruefen — die Listen
 * haetten nie einen gemeinsamen Wert.
 *
 * Triathlon steht bewusst NICHT drin: er IST drei Disziplinen, und der Athlet
 * waehlt sie ueber die Zweitsportarten. Fuer Sportarten ohne eindeutige
 * Ausdauer-Disziplin (hyrox, fitness, fussball, ski) gibt es keinen
 * sinnvollen Uhr-Wert — sie fallen aus der Erhaltungsdosis-Pruefung heraus,
 * statt gegen einen geratenen Wert geprueft zu werden.
 *
 * MX STEHT DRIN, obwohl es keinen Uhr-Wert hat (WATCH_SPORTS kennt kein
 * Motocross): eine Moto-Serie ist am Titel erkennbar (istMxEinheit — dieselbe
 * Erkennung wie planSanity, R-44 und R-49), und `disziplin()` unten liefert
 * dafuer "mx". Ohne den Eintrag war die R-43-Erhaltungsdosis fuer den
 * MX-Athleten blind: "keine MX-Einheit diese Woche" konnte nie gemeldet
 * werden, und die Disziplinen-Zeile im Planungs-Prompt nannte bei
 * "mx + radsport" nur "cycling" — als waere Rad seine einzige Disziplin.
 */
const disziplinen = (sport: string) => eigenesProfil(sport)?.uebertragbarkeit.disziplinen ?? [];

export function disziplinFuerSport(sport: string): string | null {
  const d = disziplinen(sport);
  return d.length === 1 ? d[0].kennung : null;
}

/** Die Disziplinen in den Worten des Prompts. */
const DISZIPLIN_NAME: Record<string, string> = Object.fromEntries(Object.values(SPORT_PROFILE).flatMap((p) => p.uebertragbarkeit.disziplinen.map((d) => [d.kennung, d.name])));

/**
 * Die Disziplinen, die der Athlet betreibt — soweit maschinell vergleichbar.
 *
 * Triathlon ist ausdruecklich drei Disziplinen, auch ohne Zweitsportarten.
 */
// NULL-TOLERANT, und das ist kein Vorsichtsluxus. athlete_profiles
// .secondary_sports ist jsonb OHNE Default — in Produktion stand bei einem
// Konto mit abgeschlossenem Kennenlernen tatsaechlich null, und der Spread
// warf dort "secondary is not iterable". Getroffen haette das JEDEN
// Kontext-Aufbau dieses Athleten: Chat, Morgennachricht, Post-Workout.
// Gefunden vom Gleichheits-Test aus Phase 3, der den echten Kontext baut.
export function disziplinenVon(sport: Sport, secondary: string[] | null | undefined): string[] {
  if (disziplinen(sport).length > 1) return disziplinen(sport).map((d) => d.kennung);
  return [...new Set([sport, ...(secondary ?? [])].map(disziplinFuerSport).filter((d): d is string => d !== null))];
}

/**
 * Ist er ueberhaupt Mehrsport-Athlet?
 *
 * BEWUSST GETRENNT von disziplinenVon: die Koordinationsregel (Kontingent,
 * eine fuehrende Disziplin) gilt fuer JEDEN Mehrsport-Fall — auch fuer
 * "Fussball + Kraft", wo keine der beiden eine Uhr-Disziplin ist, die sich mit
 * dem Plan abgleichen liesse. Nur die Erhaltungsdosis-Pruefung braucht die
 * Abbildung; das Kontingent nicht.
 */
export function istMehrsport(sport: Sport, secondary: string[] | null | undefined): boolean {
  return disziplinen(sport).length > 1 || (secondary?.length ?? 0) > 0;
}

/**
 * Wieviele harte Einheiten die Woche traegt — ueber ALLE Disziplinen.
 *
 * Basis ist hartBudget aus lib/skeleton.ts (Blockwoche 3, sonst 1) — dieselbe
 * Zahl, die schon die Einzelsportart-Planung begrenzt. R-41 erfindet keinen
 * neuen Wert, es sagt nur, dass diese Zahl fuer die SUMME gilt statt pro
 * Sportart.
 *
 * Einsteiger sind gesondert gedeckelt: R-03 nimmt ihnen den Block-Zyklus ganz
 * ("lineare Progression, max. +10 %/Woche"). Zwei harte Einheiten in einer
 * Woche waeren dort auch dann zuviel, wenn der Zyklus formal eine Blockwoche
 * anzeigt.
 */
export function kontingent(
  level: Level,
  blockwoche: boolean,
  wochenstunden: number | null | undefined,
  sport: Sport | string | null | undefined,
  /** Masters (R-83): hoechstens zwei harte Tage — dieselbe Zahl wie die Masters-Zeile im Kontext. */
  hartTageMax?: number,
  /** Rad/MTB in einer vereinbarten Blockphase (lib/grundmodell.ts blockmodellAm): dann das Zyklus-Budget. */
  blockmodell?: boolean,
): number {
  if (level === "einsteiger") return 1;
  // R-51 kann die Zahl ANHEBEN (lib/intensitaet.ts, reizFenster). Ohne das
  // meldete diese Funktion einem Athleten mit 4 h/Woche "2 harte Einheiten —
  // die Woche traegt 1" als Warnung — gegen genau die Anzahl, die R-51 fuer
  // ihn vorschreibt. Seit dem Mindestkatalog (16.11.2026) traegt eine Woche mit
  // Ausdauerkern bis zu drei; ohne den Masters-Deckel stuende hier "3", zwei Zeilen
  // ueber "hoechstens 2" in der Masters-Zeile.
  return reizFenster(wochenstunden, level, hartBudget(blockwoche), { sport, hartTageMax, blockmodell }).max;
}

/** Die Disziplin einer geplanten Einheit, so grob wie noetig. */
function disziplin(tag: MehrsportTag): string {
  // VOR dem Uhr-Wert: eine Moto-Serie traegt watchSport "other" (WATCH_SPORTS
  // kennt kein Motocross) — ueber den Uhr-Wert liefe sie als "other" und die
  // MX-Disziplin bliebe unsichtbar. Dieselbe Erkennung wie planSanity/R-44/
  // R-49, damit die Stellen nicht auseinanderlaufen.
  if (istMxEinheit(tag.title)) return "mx";
  const s = (tag.watchSport ?? "").toLowerCase();
  if (s) return s;
  const t = tag.title.toLowerCase();
  if (/rad|bike|cycl|velo|mtb/.test(t)) return "cycling";
  if (/schwimm|swim/.test(t)) return "swimming";
  if (/lauf|run|jog/.test(t)) return "running";
  return "unbekannt";
}

/**
 * Eine Woche gegen R-41 und die R-43-Leitplanke pruefen.
 *
 * `disziplinen` ist die Liste, die der Athlet tatsaechlich betreibt
 * (Hauptsportart + Zweitsportarten). Ohne sie laesst sich "eine Disziplin ist
 * ganz weggefallen" nicht von "die gibt es bei ihm gar nicht" unterscheiden.
 */
export function pruefeMehrsportWoche(
  tage: MehrsportTag[],
  a: {
    sport: Sport;
    level: Level;
    blockwoche: boolean;
    mehrsport: boolean;
    disziplinen: string[];
    /** Fuer R-51: hebt das Kontingent bei niedrigem Volumen an. */
    wochenstunden?: number | null;
    /** Masters (R-83): hoechstens zwei harte Tage. */
    hartTageMax?: number;
    /** Rad/MTB in einer vereinbarten Blockphase (lib/grundmodell.ts blockmodellAm). */
    blockmodell?: boolean;
    /**
     * Eine gemeldete Beschwerde sperrt die Hauptsportart (lib/planPruefKontext.ts
     * beschwerdeAusnahme): dann darf der Reiz in eine andere Sportart, und Teil 3 schweigt.
     */
    hauptsportGesperrt?: boolean;
    /** MX ausserhalb einer Rennserie: dann urteilt der Wochenvertrag, Teil 2 und 3 schweigen (MxFenster). */
    mxFenster?: MxFenster | null;
  },
): MehrsportBefund[] {
  const befunde: MehrsportBefund[] = [];
  // Ein Athlet mit EINER Sportart braucht keine Koordination.
  if (!a.mehrsport) return befunde;

  // Eine MX-Einheit ist ein Qualitaetsreiz, unabhaengig vom getippten
  // sessionTyp (16.4.4; in Produktion liegen Moto-Serien als hit, schwelle UND
  // z1z2 nebeneinander) — dieselbe Regel wie in lib/planSanity.ts. Sonst
  // saehe R-41 Teil 2 bei "zwei Motos als z1z2 plus eine Rad-Schwelle" nur
  // EINE Disziplin mit hartem Reiz und schwiege.
  const harte = tage.filter(
    (t) => (HART.has(t.sessionTyp ?? "") || istMxEinheit(t.title)) && !ZAEHLT_NICHT.has(t.sessionTyp ?? ""),
  );
  const budget = kontingent(a.level, a.blockwoche, a.wochenstunden, a.sport, a.hartTageMax, a.blockmodell);

  // ── R-41, Teil 1: das Gesamt-Kontingent — HIER NICHT MEHR ────────────────
  //
  // Das Kontingent prueft seit R-51 `pruefeQualitaetsreize` (lib/planSanity.ts)
  // fuer ALLE Athleten, nicht nur fuer Mehrsport. Zwei Pruefungen derselben
  // Regel sind eine zuviel — und sie haben sich in Produktion widersprochen:
  //
  //   Konto noe, Woche ab 24.08.: hier "2 harte Einheiten, die Woche traegt 1",
  //   auf /plan gar nichts.
  //
  // Der Grund war eine unterschiedliche Ausnahme fuer denselben Wettkampf.
  // Diese Datei nimmt ihn nur aus der ZAEHLUNG (ZAEHLT_NICHT), prueft die
  // Woche aber weiter; `pruefeQualitaetsreize` ueberspringt eine
  // Wettkampfwoche GANZ — weil ein Rennen der maximale Qualitaetsreiz ist und
  // drumherum Taper und Erholung stehen, auf die weder Unter- noch Obergrenze
  // einer normalen Woche passen (10.2/10.3 steuert dort, nicht der Zyklus).
  //
  // Die zweite Ausnahme ist die richtige. Statt sie hier zu kopieren — und
  // damit dieselbe Drift erneut anzulegen — faellt die Zaehlung hier weg. Was
  // dieser Datei bleibt, ist das, was `pruefeQualitaetsreize` NICHT kann:
  // ueber wieviele Disziplinen die harten Einheiten verteilt sind (Teil 2)
  // und ob eine Disziplin ganz wegfaellt (R-43).
  //
  // `budget` wird weiterhin gerechnet — `mehrsportRegeln` nennt die Zahl im
  // Kontext, damit der Coach sie beim Planen kennt.
  void budget;

  // ── R-41, Teil 2: nur EINE fuehrende Disziplin (ausser Triathlon) ─────────
  //
  // Nicht bei MX ausserhalb einer Rennserie (28.12.2026): mit einem Fahrtag gehoert ein harter Reiz im
  // Rad oder Lauf dazu, ohne Fahrtag liegen alle dort (R-109). Was zu viel ist, prueft der Wochenvertrag
  // je Kalenderwoche an den Fahrtagen (lib/planSanity.ts); hier sind es die naechsten sieben Tage, und
  // zwei Fahrtage aus zwei Wochen saehen aus wie zwei in einer.
  if (fuehrendeDisziplinPflicht(a.sport) && !a.mxFenster) {
    const mitHart = [...new Set(harte.map(disziplin))].filter((d) => d !== "unbekannt");
    if (mitHart.length > 1) {
      befunde.push({
        regel: "R-41",
        stufe: "warnung",
        text: `Harte Einheiten in ${mitHart.length} Disziplinen gleichzeitig (${mitHart.join(", ")}). Pro Zyklus-Woche traegt nur EINE Disziplin den Reiz, die anderen bleiben auf LIT/Erhaltung — HIT belastet systemisch, unabhaengig von der Muskelgruppe.`,
      });
    }

    // ── R-41, Teil 3: die fuehrende Disziplin ist die Hauptsportart (30.11.2026) ──
    //
    // Konto 9bb8c1ed, Laufsport mit Radsport dazu: der Neuaufbau legte Rad-Schwelle, Rad-VO2max
    // und einen langen Ride mit Schwelle-Block in dieselbe Woche, ohne einen harten Lauf. Der
    // Block unten verlangte bis dahin, die "schwaechste Disziplin" zu fuehren — eine Regel, die
    // das Trainingsdokument nur fuer Triathlon und Hyrox kennt (4.1, R-43).
    // Nur Disziplinen, die er betreibt: eine harte Einheit mit unbestimmter Uhr-Sportart ("other")
    // ist kein Beleg fuer eine falsche Fuehrung.
    const haupt = disziplinFuerSport(a.sport);
    const neben = mitHart.filter((d) => d !== haupt && a.disziplinen.includes(d));
    // Nicht bei Hyrox: dort fuehrt der Limiter (limiterVerteilung) — Hyrox hat heute ohnehin keine Disziplin.
    if (haupt && !a.hauptsportGesperrt && !limiterVerteilung(a.sport) && neben.length > 0 && !mitHart.includes(haupt)) {
      befunde.push({
        regel: "R-41",
        stufe: "warnung",
        text: `Die harten Einheiten dieser Woche liegen nur in ${neben.join(", ")}, keine in der Hauptsportart (${haupt}). Fuehrend ist die Hauptsportart; die weiteren Sportarten ersetzen lockere Umfaenge.`,
      });
    }
  }

  // ── R-43-Leitplanke: keine Disziplin faellt ganz weg ──────────────────────
  //
  // "Starke Disziplinen werden nicht vernachlaessigt, sondern auf
  // Erhaltungsdosis gehalten (mind. 1 Session/Woche, nie komplett gestrichen)
  // — sonst baut die Staerke ab, waehrend der Limiter aufgebaut wird, was den
  // Nettoeffekt zunichtemacht."
  const vorhanden = new Set(tage.filter((t) => !ZAEHLT_NICHT.has(t.sessionTyp ?? "")).map(disziplin));
  const fehlend = a.disziplinen.filter((d) => !vorhanden.has(d));
  if (fehlend.length > 0 && vorhanden.size > 0) {
    befunde.push({
      regel: "R-43",
      stufe: "hinweis",
      text: fuehrendeDisziplinPflicht(a.sport)
        ? `Keine Einheit fuer ${fehlend.join(", ")} in dieser Woche. Erhaltungsdosis ist mind. 1x/Woche — eine Sportart, die er betreibt, faellt nie ganz weg.`
        : `Keine Einheit fuer ${fehlend.join(", ")} in dieser Woche. Erhaltungsdosis ist mind. 1x/Woche — eine Disziplin ganz zu streichen baut die Staerke ab, waehrend der Limiter aufgebaut wird.`,
    });
  }

  return befunde;
}

/**
 * MX ausserhalb einer Rennserie: das Fenster der harten Tage je Zahl der Fahrtage — dieselbe Funktion wie
 * im Wochenvertrag (lib/planPruefKontext.ts mxFensterFuer). Hereingereicht, damit es EINE Zahl gibt.
 */
export type MxFenster = (fahrtage: number) => { min: number; max: number };

const MISCHUNG =
  `Die MISCHUNG haelt: jede weitere Sportart behaelt mind. 1 Einheit pro Woche (Erhaltungsdosis, nie ganz gestrichen) — wie viele genau, sagt eine vereinbarte Wochenzahl im Wochenvertrag. Die Rollen wechseln nicht von Woche zu Woche und nicht von einem Neuaufbau zum naechsten; der bisherige Plan ist dafuer kein Vorbild, wenn er sie verletzt.`;

/**
 * Die Zeilen fuer MX ausserhalb einer Rennserie (R-109, 28.12.2026).
 *
 * Bis dahin stand hier auch fuer MX «Kontingent 1» und «kein harter Reiz im Rad oder Lauf», waehrend
 * Wochenvertrag und MX_WOCHE_AUFTRAG (lib/mx.ts) in derselben Anfrage das Gegenteil sagten: die Fahrtage
 * zaehlen zuerst, und ohne Fahrtag uebernehmen Rad und Lauf die harten Einheiten. Wer im Winter nicht
 * faehrt, bekam so zu hoeren, seine Rad-Einheiten gehoerten nicht dorthin.
 */
function mxZeilen(fenster: MxFenster, hartTageMax: number | undefined): string[] {
  const kraft = `Krafteinheiten zaehlen nicht mit hinein; ihre Last steckt bereits in der Gesamtlast.`;
  const grund = `Grund fuer die Grenze: ein HIT-Reiz belastet systemisch (Nervensystem, Hormone, Glykogen), unabhaengig davon, welche Muskeln arbeiten.`;
  // Die Entlastungswoche tippt die Intensitaet nur kurz an, wie bei allen Sportarten.
  if (hartTageMax === 1) return [`Harte Tage: hoechstens 1 in dieser Entlastungswoche, ueber ALLE Sportarten zusammen — Fahrtag, Rad oder Lauf. ${kraft} ${grund}`, MISCHUNG];
  return [
    `Harte Tage: bei Motocross zaehlen die Fahrtage zuerst, hoechstens ${fenster(7).max} je Woche ueber ALLE Sportarten zusammen. ${kraft}`,
    `Ab 2 Fahrtagen in der Woche bleiben Rad und Lauf Grundlage. ` +
      (fenster(1).max > 1 ? `Bei 1 Fahrtag kommt eine harte Einheit im Rad oder Lauf dazu. ` : `Bei 1 Fahrtag bleibt es bei diesem harten Tag. `) +
      `Ohne Fahrtag (Winter, Bike-Pause, abgesagt) uebernehmen Rad und Lauf die harten Einheiten, hoechstens ${fenster(0).max} in der Woche. ` +
      `Eine vereinbarte Zahl im Wochenvertrag geht vor. ${grund}`,
    MISCHUNG,
  ];
}

/**
 * Der Regelblock fuer den Planungs-Prompt. Leer bei einer Sportart.
 *
 * Bewusst KEIN Limiter-Vorschlag: den kann diese Datei nicht berechnen (siehe
 * Kopfkommentar). Was sie liefert, ist die Regel und die Frage — die Antwort
 * kommt aus dem Gespraech.
 */
export function mehrsportRegeln(a: {
  sport: Sport;
  level: Level;
  disziplinen: string[];
  mehrsport: boolean;
  blockwoche: boolean;
  /** Fuer R-51: hebt das Kontingent bei niedrigem Volumen an. */
  wochenstunden?: number | null;
  /** Masters (R-83): hoechstens zwei harte Tage. */
  hartTageMax?: number;
  /** Rad/MTB in einer vereinbarten Blockphase (lib/grundmodell.ts blockmodellAm). */
  blockmodell?: boolean;
  /** MX ausserhalb einer Rennserie: die Fahrtage zaehlen zuerst (mxZeilen). */
  mxFenster?: MxFenster | null;
}): string {
  if (!a.mehrsport) return "";
  const kopf = [`## Mehrsport (Abschnitt 4.1)`, ...(a.disziplinen.length > 0 ? [`Disziplinen: ${a.disziplinen.join(", ")}.`] : [])];
  if (a.mxFenster) return [...kopf, ...mxZeilen(a.mxFenster, a.hartTageMax)].join("\n");
  const budget = kontingent(a.level, a.blockwoche, a.wochenstunden, a.sport, a.hartTageMax, a.blockmodell);
  const zeilen = [
    ...kopf,
    `Kontingent harte Einheiten: ${budget} in dieser Woche — ueber ALLE Disziplinen zusammen, nicht pro Sportart (R-41). Krafteinheiten zaehlen nicht mit hinein; ihre Last steckt bereits in der Gesamtlast.`,
  ];
  if (fuehrendeDisziplinPflicht(a.sport) && !limiterVerteilung(a.sport)) {
    // ── DIE HAUPTSPORTART FUEHRT (30.11.2026) ──────────────────────────────
    //
    // Hier stand fuer JEDEN Mehrsport-Athleten "Verteilung nach LIMITER: die schwaechste
    // Disziplin bekommt den groesseren Anteil", mit "frag den Athleten" — was ein Neuaufbau
    // nicht kann. Das Trainingsdokument kennt den Limiter nur bei Triathlon und Hyrox (4.1,
    // R-43; 16.4.9 nennt ihn "bisher nur Triathlon/Hyrox"), fuer MX gilt die Hauptsportart
    // (R-42), und der Planungsprompt (HYBRID) wie /profil sagen: die Hauptsportart traegt die
    // Schluesseleinheiten, die weiteren ersetzen lockere Umfaenge. Zwei Regeln gegeneinander:
    // jeder Neuaufbau entschied neu, welche Sportart fuehrt — beim Konto 9bb8c1ed einmal alle
    // harten Einheiten aufs Velo, obwohl Laufen die Hauptsportart war.
    const haupt = SPORTS.find((s) => s.id === a.sport)?.label ?? a.sport;
    const hauptDisziplin = disziplinFuerSport(a.sport);
    const weitere = a.disziplinen.filter((d) => d !== hauptDisziplin).map((d) => DISZIPLIN_NAME[d] ?? d);
    zeilen.push(
      `Nur EINE Disziplin traegt den harten Reiz dieser Woche — die HAUPTSPORTART (${haupt}): Schwelle, VO2max und Wettkampftempo gehoeren dorthin.` +
        (weitere.length > 0 ? ` Die weiteren (${weitere.join(", ")}) bleiben auf LIT/Erhaltung und ersetzen lockere Umfaenge` : ` Die weiteren bleiben auf LIT/Erhaltung und ersetzen lockere Umfaenge`) +
        ` — kein harter Reiz dort, ausser er hat es so vereinbart (Wochenskelett, Anweisungen) oder eine gemeldete Beschwerde sperrt die Hauptsportart (dann gilt ihr Auftrag). Grund: ein HIT-Reiz belastet systemisch (Nervensystem, Hormone, Glykogen), unabhaengig davon, welche Muskeln arbeiten — "Rad-Schwelle" ist muskuloskelettal schonender als "Lauf-Schwelle", systemisch aber genauso fordernd. Und die Hauptsportart ist die, in der er besser werden will.`,
      MISCHUNG,
    );
  } else if (fuehrendeDisziplinPflicht(a.sport)) {
    // Hyrox: eine fuehrende Disziplin je Woche (R-41), welche, sagt der Limiter (R-43) — der Wortlaut
    // von vor dem 30.11.2026.
    zeilen.push(
      `Nur EINE Disziplin traegt den harten Reiz dieser Woche, die anderen bleiben auf LIT/Erhaltung. Grund: ein HIT-Reiz belastet systemisch (Nervensystem, Hormone, Glykogen), unabhaengig davon, welche Muskeln arbeiten — "Rad-Schwelle" ist muskuloskelettal schonender als "Lauf-Schwelle", systemisch aber genauso fordernd.`,
      `Verteilung nach LIMITER (R-43): die schwaechste Disziplin bekommt den groesseren Anteil der Qualitaets-Slots, nicht die ohnehin starke. Welche das ist, weisst du aus den Testergebnissen und den realen Trainingsdaten — steht dort nichts Eindeutiges, frag den Athleten, statt gleichmaessig zu verteilen.`,
      `Jede Disziplin behaelt mind. 1 Einheit pro Woche (Erhaltungsdosis). Keine wird ganz gestrichen, auch die starke nicht.`,
    );
  } else {
    zeilen.push(
      `Triathlon ist die Ausnahme von "eine fuehrende Disziplin" — verteil das Kontingent ueber die drei Disziplinen, aber ueberschreite es nicht.`,
      `Verteilung nach LIMITER (R-43): die schwaechste Disziplin bekommt den groesseren Anteil der Qualitaets-Slots, nicht die ohnehin starke. Welche das ist, weisst du aus den Testergebnissen und den realen Trainingsdaten — steht dort nichts Eindeutiges, frag den Athleten, statt gleichmaessig zu verteilen.`,
      `Jede Disziplin behaelt mind. 1 Einheit pro Woche (Erhaltungsdosis). Keine wird ganz gestrichen, auch die starke nicht.`,
    );
  }
  return zeilen.join("\n");
}
