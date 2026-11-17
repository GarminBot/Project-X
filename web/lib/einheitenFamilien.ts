// Die Einheitenfamilien je Sportart (Fynns Delta vom 14.11.2026, «Einheitenfamilien-Bibliothek»;
// die Nummer kommt mit dem Register).
//
// Bis dahin kannte die Planung zwei Familien mit Formen: die Grundlage (fuenf) und VO2max (vier,
// lib/sessionVarianten.ts), dazu die Schwelle als Rotation von drei Formaten (lib/schwellenFormat.ts).
// Es fehlten ganze Reizarten — Antritt und Sprint, Wettkampfspezifisches — und bei der Schwelle die
// Formen, die Laeufer und Radfahrer am haeufigsten trainieren. Das Prinzip bleibt: das Framework
// bestimmt den Slot (Zone, Dauer, Zweck), die Familie nur seinen Inhalt.
//
// Sechs Familien: 1 Grundlage, 2 Schwelle, 3 VO2max, 4 Antritt und Sprint, 5 Wettkampfspezifisch,
// 6 Kraft. Neu als Daten stehen hier die Schwellenformen je Sportart (sie kommen zur Rotation des
// Formats dazu), Antritt und Sprint, und das Wettkampfspezifische. Die Kraft bleibt die bestehende
// Steuerung nach Phasen: dort ist die Wiederholung derselben Uebung die Methode (steigende Last),
// keine Monotonie.
//
// GERECHNET, NICHT IM PROMPT ERBETEN (derselbe Grund wie bei der Grundlage und der Schwelle: ein
// Modell, das jede Woche neu und ohne Gedaechtnis plant, kann eine Regel ueber Wochen nicht halten):
//   - welche Form an welchem Datum dran ist: je Datum die naechste. Bei zwei oder drei Formen und
//     sieben Tagen bekommt derselbe Wochentag jede Woche eine andere;
//   - die Gewichtung nach der Saisonphase;
//   - der Reiz neben der Schwelle wechselt in der spezifischen Vorbereitung und der Wettkampfphase
//     wochenweise zwischen VO2max und Wettkampfspezifischem («Rotation ueber zwei Wochen»);
//   - ab 6 Stunden je Woche alle zwei Wochen die lange Einheit mit einem Block in der zweiten
//     Haelfte (Leistung unter Vorermuedung, Maunder 2021);
//   - jede Woche mindestens einmal Antritt und Sprint am Ende einer lockeren Einheit;
//   - keine Form dreimal in Folge am selben Wochentag (Pruefung auf /plan, nur ein Hinweis).
//
// Nur Laufen und Rad: die Beispiele des Deltas nennen nur diese beiden. Triathlon bekommt beide
// (ausser den Schwellenformen: die Rotation des Formats ist dort fuer beide Disziplinen dieselbe),
// Langlauf, Hyrox, MX, Fussball und Fitness behalten ihre eigene Steuerung.
//
// Reine Rechnung.

import type { Level, Sport } from "./framework";
import type { SaisonLage, SaisonPhase } from "./saison";
import type { SchwellenFormat } from "./schwellenFormat";
import { litVarianteAus, tagNummer, vo2maxVarianteAus } from "./sessionVarianten";
import { istErsatzTitel } from "./ersatzTitel";

export type Disziplin = "lauf" | "rad";

/** Eine Form einer Familie. `hart`: zaehlt als Qualitaetsreiz und harter Tag. */
export type FamilienForm = { id: string; name: string; format: string; zweck: string; hart: boolean };

export const FAMILIEN = [
  { nr: 1, name: "Grundlage" },
  { nr: 2, name: "Schwelle" },
  { nr: 3, name: "VO2max" },
  { nr: 4, name: "Antritt und Sprint" },
  { nr: 5, name: "Wettkampfspezifisch" },
  { nr: 6, name: "Kraft" },
] as const;

/** In welchen Disziplinen die Familien gelten. */
export function familienDisziplinen(sport: Sport | string | null | undefined, radZuerst = false): Disziplin[] {
  if (sport === "laufsport") return ["lauf"];
  if (sport === "radsport" || sport === "mtb") return ["rad"];
  if (sport === "triathlon") return radZuerst ? ["rad", "lauf"] : ["lauf", "rad"];
  return [];
}

// ── Familie 2: die Schwellenformen, die zur Rotation des Formats dazukommen ──

/**
 * Laufen: Tempodauerlauf und Cruise-Intervalle (Daniels). Rad: Sweet Spot und Over-Unders. Gleich
 * aufgebaut wie die drei Formate in lib/schwellenFormat.ts, damit die Rotation sie nimmt wie diese.
 */
export const SCHWELLE_ZUSATZ: Readonly<Record<Disziplin, readonly SchwellenFormat[]>> = {
  lauf: [
    {
      name: "Tempodauerlauf",
      struktur: "20-30 min am Stück",
      band: "an der Schwelle (95-100 % LT2)",
      pause: "keine",
      zweck: "Tempohärte über eine zusammenhängende Strecke — der Reiz ist die Dauer an der Schwelle",
    },
    {
      name: "Cruise-Intervalle",
      struktur: "3-5×6-10 min",
      band: "an der Schwelle (100 % LT2)",
      pause: "1 min je 5 min Belastung",
      zweck: "viel Zeit an der Schwelle mit kurzen Pausen — trainiert den Abbau von Laktat",
    },
  ],
  rad: [
    {
      name: "Sweet Spot",
      struktur: "2-3×15-20 min",
      band: "knapp unter der Schwelle (88-94 % FTP)",
      pause: "5 min",
      zweck: "lange Arbeitszeit knapp unter der Schwelle bei gut verkraftbarer Ermüdung",
    },
    {
      name: "Over-Unders",
      struktur: "3-4 Blöcke à 3×(2 min 95 % / 1 min 105 %)",
      band: "um die Schwelle (95 und 105 % FTP im Wechsel)",
      pause: "4-5 min zwischen den Blöcken",
      zweck: "Laktat abbauen, während die Belastung weiterläuft — für Rennen mit Tempowechseln",
    },
  ],
};

/** Die Schwellenformen einer Sportart, die zu den drei Formaten dazukommen (Triathlon: keine). */
export function schwellenZusatz(sport: Sport | string | null | undefined): readonly SchwellenFormat[] {
  if (sport === "laufsport") return SCHWELLE_ZUSATZ.lauf;
  if (sport === "radsport" || sport === "mtb") return SCHWELLE_ZUSATZ.rad;
  return [];
}

// ── Familie 4: Antritt und Sprint ──────────────────────────────────────────

export const ANTRITT_FORMEN: Readonly<Record<Disziplin, readonly FamilienForm[]>> = {
  lauf: [
    { id: "steigerung", name: "Steigerungsläufe", format: "6-8×20 s locker-schnell am Ende einer lockeren Einheit, volle Erholung dazwischen", zweck: "Antritt und Laufökonomie", hart: false },
    { id: "huegelsprint", name: "Hügelsprints", format: "6-10×8-10 s steil bergauf, 2 min Gehpause", zweck: "Kraft im Antritt, schonend für die Sehnen", hart: false },
    { id: "200m", name: "200-m-Wiederholungen", format: "6-8×200 m locker-schnell, 200 m Trabpause", zweck: "schnelle Schritte ohne Übersäuerung", hart: false },
  ],
  rad: [
    { id: "sprint", name: "Sprints", format: "6-10×10-15 s maximal, 3-5 min locker dazwischen", zweck: "Spitzenleistung und Antritt", hart: false },
    { id: "attacke", name: "Antritte aus dem Tempo", format: "6-8×15-20 s aus dem Tempo heraus, danach zurück ins Tempo", zweck: "auf eine Attacke reagieren können", hart: false },
    { id: "anaerob", name: "Anaerobe Kapazität", format: "6-8×30-60 s hart, 4-5 min Pause", zweck: "Leistung über eine bis zwei Minuten (Antritte am Berg, Finale)", hart: true },
  ],
};

/**
 * Die Formen, die als Zusatz am Ende einer lockeren Einheit rotieren — nur die kurzen: eine harte
 * Form (Anaerobe Kapazitaet) ist ein eigener Qualitaetsreiz, kein Zusatz. Einsteiger: nur die erste.
 */
export function antrittFormen(d: Disziplin, level: Level): FamilienForm[] {
  const kurz = ANTRITT_FORMEN[d].filter((f) => !f.hart);
  return level === "einsteiger" ? kurz.slice(0, 1) : kurz;
}

// ── Familie 5: Wettkampfspezifisch ─────────────────────────────────────────

export const SPEZIFISCH_FORMEN: Readonly<Record<Disziplin, readonly FamilienForm[]>> = {
  lauf: [
    { id: "zieltempo", name: "Intervalle im Wettkampftempo", format: "z. B. 5-8×1 km im Zieltempo des Rennens, 1-2 min Trabpause", zweck: "das Tempo des Rennens einüben", hart: true },
    { id: "progression", name: "Progressionslauf", format: "40-60 min, das letzte Drittel bis ans Wettkampftempo steigern", zweck: "schnell werden, wenn die Beine schon müde sind", hart: true },
    { id: "lang-tempo", name: "Langer Lauf mit Blöcken im Wettkampftempo", format: "im letzten Drittel 2-3 Blöcke à 10-15 min im Zieltempo", zweck: "das Renntempo unter Vorermüdung halten", hart: true },
  ],
  rad: [
    { id: "zeitfahr", name: "Zeitfahr-Tempo-Blöcke", format: "2-3×15-20 min im Renntempo, 5 min locker", zweck: "das Tempo des Rennens gleichmässig halten", hart: true },
    { id: "rennsim", name: "Rennsimulation", format: "Grundlage mit 4-6 Attacken und einem Sprint im Finale", zweck: "der Ablauf eines Rennens", hart: true },
    { id: "kriterium", name: "Kriterium-Simulation", format: "10-15 Antritte aus der Kurve à 20-30 s, dazwischen Tempo", zweck: "wiederholte Antritte unter Last", hart: true },
  ],
};

// ── Rotation je Datum ─────────────────────────────────────────────────────

const rotiert = <T>(liste: readonly T[], iso: string): T => liste[((tagNummer(iso) % liste.length) + liste.length) % liste.length];

/** Welche Form von Antritt und Sprint ist an diesem Datum dran? */
export function antrittFormAm(iso: string, d: Disziplin, level: Level): FamilienForm {
  return rotiert(antrittFormen(d, level), iso);
}

/** Welche wettkampfspezifische Form ist an diesem Datum dran? */
export function spezifischFormAm(iso: string, d: Disziplin): FamilienForm {
  return rotiert(SPEZIFISCH_FORMEN[d], iso);
}

/** Die Kalenderwoche als fortlaufende Zahl (Nullpunkt wie bei den Session-Varianten). */
export function wochenIndex(iso: string): number {
  return Math.floor(tagNummer(iso) / 7);
}

// ── Gewichtung nach der Saisonphase ────────────────────────────────────────

export type FamilienGewichtung = { label: string; text: string; spezifisch: boolean };

/**
 * Allgemeine Vorbereitung: Grundlage, Schwelle und Kraft betont, VO2max auf Erhalt, Antritt und
 * Sprint als Steigerungen. Spezifische Vorbereitung: Schwelle, VO2max und Wettkampfspezifisches.
 * Wettkampfphase: Wettkampfspezifisches, Schwelle und VO2max auf Erhalt, Kraft auf Erhalt. Ohne
 * Saisonziel gilt die allgemeine Vorbereitung. Taper, Wettkampftag, Transition und Uebergang
 * haben ihre eigenen Regeln: dort keine Gewichtung.
 */
export function familienGewichtung(phase: SaisonPhase | null): FamilienGewichtung | null {
  switch (phase) {
    case null:
    case "vor-saison":
    case "vorbereitung-allgemein":
      return {
        label: phase === "vorbereitung-allgemein" ? "allgemeine Vorbereitung" : "ohne nahes Saisonziel",
        text: "Grundlage, Schwelle und Kraft betont; VO2max auf Erhalt (spätestens alle 14 Tage); Antritt und Sprint als Steigerungen und kurze Sprints; Wettkampfspezifisches noch nicht.",
        spezifisch: false,
      };
    case "vorbereitung-spezifisch":
      return {
        label: "spezifische Vorbereitung",
        text: "Schwelle, VO2max und Wettkampfspezifisches betont; der Reiz neben der Schwelle wechselt wochenweise zwischen VO2max und Wettkampfspezifischem.",
        spezifisch: true,
      };
    case "wettkampfperiode":
    case "pre-taper":
      return {
        label: "Wettkampfphase",
        text: "Wettkampfspezifisches betont; Schwelle und VO2max auf Erhalt; Kraft auf Erhalt.",
        spezifisch: true,
      };
    default:
      return null;
  }
}

/** Die Saisonphase an einem Datum aus der Lage von heute (der Wechsel steht in `naechstePhaseAb`). */
export function phaseAm(saison: SaisonLage | null, datum: string): SaisonPhase | null {
  if (!saison) return null;
  if (saison.naechstePhase && saison.naechstePhaseAb && datum >= saison.naechstePhaseAb) return saison.naechstePhase;
  return saison.phase;
}

/**
 * Der Reiz neben der Schwelle in dieser Woche: wo das Wettkampfspezifische betont ist, im Wechsel
 * mit VO2max (gerade Woche VO2max, ungerade wettkampfspezifisch — so faellt der VO2max-Reiz in
 * jede zweite Woche und haelt den Erhalt von 14 Tagen). Sonst keine Vorgabe (null).
 */
export function zweiterReizDerWoche(montag: string, phase: SaisonPhase | null): "vo2max" | "spezifisch" | null {
  if (!familienGewichtung(phase)?.spezifisch) return null;
  return ((wochenIndex(montag) % 2) + 2) % 2 === 0 ? "vo2max" : "spezifisch";
}

// ── Die lange Einheit mit Block (Ausdauer unter Vorermuedung) ───────────────

export const DURABILITY_AB_STUNDEN = 6;

/** Jede zweite Kalenderwoche — die mit geradem Index. */
export function durabilityWoche(montag: string): boolean {
  return ((wochenIndex(montag) % 2) + 2) % 2 === 0;
}

/**
 * «voll»: die letzten 20-30 Min an der Schwelle oder im Wettkampftempo — ein Qualitaetsreiz und
 * ein harter Tag. «knapp»: 15-20 Min knapp unter der Schwelle in einer lockeren Einheit, die nicht
 * als harter Tag zaehlt: fuer Masters (hoechstens zwei harte Tage) und wo die Woche keinen
 * weiteren Reiz zulaesst (vereinbarte Zahl unter drei).
 */
export type DurabilityArt = "voll" | "knapp";

export function durabilityFuer(a: {
  disziplinen: readonly Disziplin[];
  wochenstunden: number | null | undefined;
  level: Level;
  fundamentLaeuft: boolean;
  montag: string;
  /** Woche mit Ausnahme der Qualitaet (Entlastung, Test, Taper, Wettkampf, Lager, krank, Beschwerde, Wiedereinstieg) oder Blockwoche. */
  ausgenommen: boolean;
  masters: boolean;
  /** Die Obergrenze der Qualitaetsreize dieser Woche; null = unbekannt. */
  qualitaetMax: number | null;
}): DurabilityArt | null {
  if (a.disziplinen.length === 0) return null;
  if ((a.wochenstunden ?? 0) < DURABILITY_AB_STUNDEN) return null;
  if (a.level === "einsteiger" || a.fundamentLaeuft || a.ausgenommen) return null;
  if (!durabilityWoche(a.montag)) return null;
  return a.masters || a.qualitaetMax == null || a.qualitaetMax < 3 ? "knapp" : "voll";
}

// ── Auftrag an den Neuaufbau und Block fuer die Planung ────────────────────

export type FamilienWoche = {
  montag: string;
  zweiter: "vo2max" | "spezifisch" | null;
  durability: DurabilityArt | null;
  /** Mindestens einmal Antritt und Sprint in dieser Woche? */
  antritt: boolean;
};

const KURZ = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const kurz = (iso: string) => `${KURZ[(new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7]} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
const plus = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Der Auftrag am Kontextende: je Kalenderwoche des Fensters, was die Familien verlangen. */
export function familienAuftrag(wochen: readonly FamilienWoche[]): string {
  const zeilen = wochen
    .filter((w) => w.zweiter || w.durability || w.antritt)
    .map((w) => {
      const teile: string[] = [];
      if (w.zweiter === "vo2max") teile.push("der Reiz neben der Schwelle ist VO2max");
      if (w.zweiter === "spezifisch") teile.push("der Reiz neben der Schwelle ist wettkampfspezifisch (Form nach «## Einheitenfamilien»)");
      if (w.durability === "voll")
        teile.push(
          "die lange Einheit traegt in der zweiten Haelfte einen Block: die letzten 20-30 Min an der Schwelle oder im Wettkampftempo " +
            '(sessionTyp "schwelle", arbeitMin = Minuten im Block). Sie zaehlt als Qualitaetsreiz und ersetzt hoechstens die zweite Schwelleneinheit, nie die einzige',
        );
      if (w.durability === "knapp")
        teile.push('die lange Einheit traegt in der zweiten Haelfte 15-20 Min knapp unter der Schwelle (90-95 %, «Sub-Schwelle» im Text), bleibt eine lockere Einheit (sessionTyp "z1z2") und zaehlt nicht als harter Tag');
      if (w.antritt) teile.push("mindestens eine lockere Einheit mit Antritt und Sprint am Ende (Form nach «## Einheitenfamilien», kein harter Tag)");
      return `- Woche ab ${kurz(w.montag)}: ${teile.join("; ")}.`;
    });
  if (zeilen.length === 0) return "";
  return (
    `\n\nEINHEITENFAMILIEN JE WOCHE:\n${zeilen.join("\n")}\n` +
    "Keine Form dreimal in Folge am selben Wochentag. Die lange Einheit mit Block bekommt die Verpflegung jeder langen Einheit."
  );
}

const DISZIPLIN_NAME: Record<Disziplin, string> = { lauf: "Laufen", rad: "Rad" };

/**
 * Der Block fuer die Planung (nur im vollen Kontext, wie die Session-Varianten): je Datum die
 * Form von Antritt und Sprint und, wo es betont ist, die wettkampfspezifische Form; dazu, wie sie
 * aussehen, und die Gewichtung der Phase.
 */
export function familienBlock(a: {
  heute: string;
  sport: Sport | string | null | undefined;
  level: Level;
  saison: SaisonLage | null;
  /** Fundamentphase (Wiedereinstieg): nichts ueber der Schwelle — kein Wettkampfspezifisches, keine harte Form. */
  ohneUeberSchwelle?: boolean;
  tage?: number;
  radZuerst?: boolean;
}): string {
  const disziplinen = familienDisziplinen(a.sport, a.radZuerst);
  if (disziplinen.length === 0) return "";
  const tage = a.tage ?? 14;
  const daten = Array.from({ length: tage }, (_, i) => plus(a.heute, i));
  const gewichtung = familienGewichtung(phaseAm(a.saison, a.heute));
  const spezifischDaten = a.ohneUeberSchwelle ? [] : daten.filter((d) => familienGewichtung(phaseAm(a.saison, d))?.spezifisch);
  const zeilen: string[] = [
    "## Einheitenfamilien (Antritt und Sprint, Wettkampfspezifisch)",
    "Wie bei den Session-Varianten: das Framework bestimmt den Slot, die Familie nur seinen Inhalt. Grundlage und VO2max stehen bei den Session-Varianten, die Schwelle beim Schwellen-Format, die Kraft bei der Kraftphase.",
  ];
  for (const d of disziplinen) {
    zeilen.push(
      `Antritt und Sprint ${DISZIPLIN_NAME[d]} (am Ende einer lockeren Einheit, kein harter Tag) an diesem Datum: ` +
        daten.map((x) => `${kurz(x)} ${antrittFormAm(x, d, a.level).name}`).join(" · "),
    );
  }
  if (spezifischDaten.length > 0) {
    for (const d of disziplinen) {
      zeilen.push(`Wettkampfspezifische Einheit ${DISZIPLIN_NAME[d]} an diesem Datum: ` + spezifischDaten.map((x) => `${kurz(x)} ${spezifischFormAm(x, d).name}`).join(" · "));
    }
  }
  zeilen.push("So sehen sie aus:");
  for (const d of disziplinen) {
    for (const f of ANTRITT_FORMEN[d]) {
      if (f.hart && (a.ohneUeberSchwelle || a.level === "einsteiger")) continue;
      if (!f.hart && !antrittFormen(d, a.level).some((x) => x.id === f.id)) continue;
      zeilen.push(`- ${f.name} (${DISZIPLIN_NAME[d]}): ${f.format} — ${f.zweck}${f.hart ? ". Harte Einheit: ein Qualitaetsreiz, kein Zusatz — nur in der spezifischen Vorbereitung und der Wettkampfphase" : ""}.`);
    }
    if (spezifischDaten.length > 0) for (const f of SPEZIFISCH_FORMEN[d]) zeilen.push(`- ${f.name} (${DISZIPLIN_NAME[d]}): ${f.format} — ${f.zweck}. Ein Qualitaetsreiz.`);
  }
  if (gewichtung) zeilen.push(`Gewichtung (${gewichtung.label}): ${gewichtung.text}`);
  if (a.ohneUeberSchwelle) zeilen.push("Waehrend der Fundamentphase (Wiedereinstieg): nur die Steigerungen am Ende, nichts Wettkampfspezifisches.");
  zeilen.push("Nenn die Form am Anfang des detail beim Namen und sag in einem Satz, wofuer sie heute dran ist. Keine Form dreimal in Folge am selben Wochentag.");
  return zeilen.join("\n");
}

// ── Erkennung im Plantext (lib/planSanity.ts) ──────────────────────────────

/**
 * Ein verneintes Wort («keine Antritte», «ohne Sprints», «nicht sprinten»): gerade eine schonende
 * Einheit nennt sie so (Produktionsprobe 17.11.2026, eine lockere Radeinheit wegen der Wade).
 */
const VERNEINT = /(?:kein(?:e|en|er)?|ohne|nicht|keinerlei)\s+(?:[a-zäöüß-]+\s+){0,2}?(?:antritt|sprint|steigerung|strides|attacke|h(?:ü|ue)gelsprint|bergsprint)[a-zäöüß]*/gi;

/** Nennt der Text Antritt und Sprint? Die Sprintdistanz eines Triathlons ist keiner, ein verneintes Wort auch nicht. */
export function antrittFormAus(text: string): string | null {
  const t = text.replace(/sprint-?\s*(?:distanz|triathlon)|sprinttriathlon/gi, " ").replace(VERNEINT, " ");
  if (/h(?:ü|ue)gelsprint|bergsprint/i.test(t)) return "huegelsprint";
  if (/\d+\s*[x×]\s*200\s*m\b|200-?m-?wiederholung/i.test(t)) return "200m";
  if (/anaerobe?\s*kapazit/i.test(t)) return "anaerob";
  if (/attacke|antritte?\s+aus\s+dem\s+tempo/i.test(t)) return "attacke";
  if (/\bsprints?\b/i.test(t)) return "sprint";
  if (/steigerung|strides|antritt/i.test(t)) return "steigerung";
  return null;
}

/** Welche wettkampfspezifische Form nennt der Text? */
export function spezifischFormAus(text: string): string | null {
  if (/rennsimulation|race-?\s*sim/i.test(text)) return "rennsim";
  if (/kriterium/i.test(text)) return "kriterium";
  if (/zeitfahr-?\s*tempo/i.test(text)) return "zeitfahr";
  if (/progressionslauf|progressiv(?:er)?\s+(?:dauer)?lauf/i.test(text)) return "progression";
  const tempo = /wettkampftempo|zieltempo|renntempo|marathontempo|halbmarathontempo|\d+\s*-?\s*km-?\s*(?:tempo|pace)/i;
  if (/(?:langer?\s+lauf|long\s*run)/i.test(text) && tempo.test(text)) return "lang-tempo";
  if (tempo.test(text)) return "zieltempo";
  return null;
}

/** Welche Schwellenform nennt der Text (die drei Formate und die Formen je Sportart)? */
export function schwellenFormAus(text: string): string | null {
  if (/cruise/i.test(text)) return "cruise";
  if (/sweet\s*-?\s*spot/i.test(text)) return "sweetspot";
  if (/over-?\s*unders?/i.test(text)) return "overunder";
  if (/tempodauerlauf/i.test(text)) return "tempodauer";
  if (/bakken|(?:^|[^\d])5\s*[x×]\s*6\s*min/i.test(text)) return "bakken";
  if (/mikrointervall|(?:ü|ue)ber-?\s*schwell|(?:^|[^\d])30\s*\/\s*30|(?:^|[^\d])(?:8|10)(?:\s*-\s*10)?\s*[x×]\s*3\s*min/i.test(text)) return "mikro";
  if (/sub-?\s*schwell|(?:^|[^\d])[23](?:\s*-\s*3)?\s*[x×]\s*1[2-5](?:\s*-\s*15)?\s*min/i.test(text)) return "sub";
  return null;
}

export type FamilienZeile = { date: string; title: string; detail?: string | null; sessionTyp?: string | null; outcome?: string | null };

/**
 * Je Familie die erkannte Form einer Zeile — eine Zeile kann zwei tragen (lockerer Lauf mit
 * Steigerungen). Eine Ersatzzeile der Beschwerden-Sperre (lib/ersatzTitel.ts) traegt keine: in ihr
 * steht die Einheit, die ausfaellt.
 */
export function formenDerZeile(z: FamilienZeile): { familie: string; form: string }[] {
  if (z.outcome === "ausgefallen" || z.sessionTyp === "ruhe" || istErsatzTitel(z.title)) return [];
  const text = `${z.title} ${z.detail ?? ""}`;
  const out: { familie: string; form: string }[] = [];
  const antritt = antrittFormAus(text);
  if (antritt) out.push({ familie: "antritt", form: antritt });
  if (z.sessionTyp === "z1z2") {
    const lit = litVarianteAus(text);
    if (lit && lit !== "V3") out.push({ familie: "grundlage", form: lit });
  }
  if (z.sessionTyp === "schwelle") {
    const s = spezifischFormAus(text) ? null : schwellenFormAus(text);
    if (s) out.push({ familie: "schwelle", form: s });
  }
  if (z.sessionTyp === "hit") {
    const v = vo2maxVarianteAus(text);
    if (v) out.push({ familie: "vo2max", form: v });
  }
  const spez = z.sessionTyp === "z1z2" ? null : spezifischFormAus(text);
  if (spez) out.push({ familie: "spezifisch", form: spez });
  return out;
}

const FAMILIEN_NAME: Record<string, string> = {
  grundlage: "die lockere Einheit",
  schwelle: "die Schwelleneinheit",
  vo2max: "die VO2max-Einheit",
  antritt: "die Einheit mit Antritt und Sprint",
  spezifisch: "die wettkampfspezifische Einheit",
};

/**
 * Dreimal in Folge dieselbe Form am selben Wochentag (der Slot im Wochenskelett) — gezaehlt ueber
 * die vergangenen Zeilen und den Plan, gemeldet nur, wenn das dritte Mal ab `ab` liegt.
 */
export function monotonieBefunde(zeilen: readonly FamilienZeile[], ab: string): { datum: string; text: string; athletenText: string }[] {
  const je = new Map<string, { date: string; form: string }[]>();
  for (const z of zeilen) {
    for (const f of formenDerZeile(z)) {
      const schluessel = `${f.familie}|${kurz(z.date).slice(0, 2)}`;
      const liste = je.get(schluessel) ?? [];
      if (!liste.some((x) => x.date === z.date && x.form === f.form)) liste.push({ date: z.date, form: f.form });
      je.set(schluessel, liste);
    }
  }
  const out: { datum: string; text: string; athletenText: string }[] = [];
  for (const [schluessel, liste] of je) {
    const familie = schluessel.split("|")[0];
    const sortiert = [...liste].sort((x, y) => x.date.localeCompare(y.date));
    let folge = 1;
    for (let i = 1; i < sortiert.length; i++) {
      const vorher = sortiert[i - 1];
      const jetzt = sortiert[i];
      folge = plus(vorher.date, 7) === jetzt.date && vorher.form === jetzt.form ? folge + 1 : 1;
      if (folge === 3 && jetzt.date >= ab) {
        out.push({
          datum: jetzt.date,
          text: `${kurz(jetzt.date)}: ${FAMILIEN_NAME[familie]} hat zum dritten Mal in Folge an diesem Wochentag dieselbe Form — die Form rotiert («## Einheitenfamilien», Session-Varianten, Schwellen-Format), damit sich der Reiz nicht abnutzt. Slot, Zone und Dauer bleiben.`,
          athletenText: `Am ${kurz(jetzt.date)} steht zum dritten Mal in Folge dieselbe Form wie an den Wochentagen davor. Eine andere Form hält den Reiz frisch — sag es dem Coach, wenn du wechseln möchtest.`,
        });
      }
    }
  }
  return out.sort((x, y) => x.datum.localeCompare(y.datum));
}
