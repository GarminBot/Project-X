// Die Aufnahme neuer Athleten: neun Pflichtfelder, und was gilt, solange eines fehlt.
//
// ── DER ANLASS (Auftrag «Stabilisierung nach Audit», Phase 3, 26.12.2026) ───
// Bis hierher begann der erste Plan mit dem, was gerade da war: ob die Zweitsportart ernst gemeint
// ist, ob jemand Watt sieht, wie viel er zuletzt trainiert hat und ob er verletzt war, riet das
// Modell oder es stand nirgends. Der Plan sah aus, als waere das alles bekannt.
//
// ── DIE REGEL ───────────────────────────────────────────────────────────────
//   fehlt                       bis dahin gilt
//   Sportarten mit Rolle        kein Plan
//   Verfuegbarkeit              kein Plan
//   Geraete und Messgroessen    Vorgaben nach Anstrengung und Puls, keine Watt, kein Tempo
//   Ziel                        «Fitness erhalten», das Zielgespraech in der ersten Woche
//   Trainer                     geplant wird ohne einen
//   Beschwerden (6 Monate)      keine Spruenge
//   Umfang (4 Wochen)           Beginn am unteren Ende, Steigerung nach R-128
//   Schwellen                   «geschaetzt», Vorgaben nach Anstrengung und Puls; der Test liefert sie
//   Vorlieben fuer den Text     kurz
// Das sind Regeln fuer den Code, nicht fuer den Prompt: das Tor steht in lib/plan.ts und
// lib/wochenplanung.ts, die Zahlen in lib/planPruefKontext.ts, die Spruenge in lib/beschwerden.ts,
// Watt und Tempo in lib/messbar.ts, die Laenge in lib/coachStil.ts.
//
// ── WEN ES BETRIFFT ─────────────────────────────────────────────────────────
// Nur Konten mit `aufnahme.ab`: der Abschluss der Einrichtung setzt es, seit es die Pflichtfelder gibt
// (lib/einrichtenActions.ts). Wer vorher eingerichtet war, hat es nicht und bekommt weder Tor noch
// Einschraenkung noch Frage. Eine Marke am Konto statt eines Datums im Code: sie haengt nicht daran,
// wann ein Deploy durch war. Und das Tor schliesst nur VOR dem ersten Plan. Kommt spaeter eine
// Zweitsportart dazu, wird gefragt, aber der Plan steht weiter.
//
// Rein, ohne Datenbank.

import type { AufnahmeEintrag, PerformanceSettings } from "@/db/schema";
import { SPORTS } from "./framework";
import type { MessLage } from "./messbar";
import { zweitsportAus } from "./sportProfil";
import { STARTWERTE } from "./startwerte";
import { shiftIsoDate, zurichDayKey } from "./time";

const S = STARTWERTE.aufnahme;

export const AUFNAHME_FELDER = ["sportarten", "verfuegbarkeit", "beschwerden", "ziel", "umfang", "geraete", "trainer", "vorlieben", "schwellen"] as const;
export type AufnahmeFeld = (typeof AUFNAHME_FELDER)[number];

export type AufnahmeProfil = {
  sport?: string | null;
  secondarySports?: readonly string[] | null;
  goal?: string | null;
  level?: string | null;
  weeklyGoalHours?: number | null;
  performanceSettings?: PerformanceSettings | null;
  planPhaseLabel?: string | null;
  planLastRegeneratedAt?: Date | null;
  aufnahme?: AufnahmeEintrag | null;
};

/** Was nicht im Profil steht: seine Aufzeichnungen und Wettkaempfe. */
export type AufnahmeDaten = {
  hatWettkampf: boolean;
  /** lib/messbar.ts messLage aus seinen Aufzeichnungen und Angaben. */
  messLage: MessLage;
  /** Laesst sich der Umfang der letzten vier Wochen aus Aufzeichnungen rechnen (lib/wochenumfang.ts)? */
  umfangAusDaten: boolean;
};

type FeldRegel = {
  /** Fehlt es, entsteht kein Plan. */
  sperrtPlan: boolean;
  /** Was solange gilt, fuer Kontext und Neuaufbau. */
  solange: string | ((p: AufnahmeProfil, d: AufnahmeDaten) => string);
  gesetzt: (p: AufnahmeProfil, d: AufnahmeDaten) => boolean;
  /** Die eine Nachfrage. null: dieses Feld wird nicht erfragt. */
  frage: ((p: AufnahmeProfil, d: AufnahmeDaten) => string) | null;
};

const sportName = (id: string): string => SPORTS.find((s) => s.id === id)?.label.replace(/ \/ .*$/, "") ?? id;
const aufzaehlen = (w: readonly string[]): string => (w.length <= 1 ? (w[0] ?? "") : `${w.slice(0, -1).join(", ")} und ${w[w.length - 1]}`);
const zweit = (p: AufnahmeProfil): string[] => (p.secondarySports ?? []).filter((s) => s && s !== p.sport);

/** Faellt dieses Konto unter die Aufnahme? Bestandskonten nie. */
export const istNeuesKonto = (p: { aufnahme?: AufnahmeEintrag | null }): boolean => typeof p.aufnahme?.ab === "string";

/** Die Zweitsportarten, deren Rolle er noch nicht gesagt hat. */
export const ohneRolle = (p: AufnahmeProfil): string[] => zweit(p).filter((s) => !p.aufnahme?.rollen?.[s]);

/** In welchen seiner Sportarten koennte er Watt oder Tempo sehen? */
export function messSportarten(p: AufnahmeProfil): { rad: boolean; lauf: boolean } {
  const alle = [p.sport ?? "", ...zweit(p)];
  return { rad: alle.some((s) => ["radsport", "mtb", "triathlon"].includes(s)), lauf: alle.some((s) => ["laufsport", "triathlon", "hyrox"].includes(s)) };
}

/** Rad und Laufen, soweit er dort besser werden will: die Hauptsportart und was er «ernsthaft» nennt. */
export function zielSportarten(p: AufnahmeProfil): ("lauf" | "rad")[] {
  const ernst = [p.sport ?? "", ...zweit(p).filter((s) => p.aufnahme?.rollen?.[s] === "ernsthaft")];
  const m = messSportarten({ sport: ernst[0], secondarySports: ernst.slice(1) });
  const haupt = ["radsport", "mtb"].includes(p.sport ?? "") ? (["rad", "lauf"] as const) : (["lauf", "rad"] as const);
  return haupt.filter((s) => m[s]);
}

/** Hat die Schwelle dieser Sportart eine Quelle: ein Test mit Protokoll oder der Wert eines Geraets? */
export function schwelleBelegt(ps: PerformanceSettings | null | undefined, sport: "rad" | "lauf"): boolean {
  const feld = sport === "rad" ? "ftpWatts" : "thresholdPaceMinPerKm";
  const wert = ps?.[feld];
  if (wert == null) return false;
  if (ps?.__garmin?.[feld] === wert || ps?.__apple?.[feld] === wert) return true;
  // Das Protokoll gehoert zum Wert, den der Test ergab: ein spaeter getippter Wert ist nicht getestet.
  if ((sport === "rad" ? ps?.ftpProtokoll : ps?.paceProtokoll)?.wert === wert) return true;
  return (ps?.testVerlauf ?? []).some((t) => t.feld === feld && t.wert === wert);
}

/** Welche Groessen er je Sportart sieht, ist bekannt — auch «nichts». */
const geraetBekannt = (ps: PerformanceSettings | null | undefined, lage: MessLage, sport: "rad" | "lauf"): boolean =>
  (sport === "rad" ? lage.radWatt : lage.laufTempo) !== null || (ps?.geraete ?? []).some((g) => g.sport === sport && (g.misst?.length ?? 0) > 0);

const offeneGeraete = (p: AufnahmeProfil, d: AufnahmeDaten): ("lauf" | "rad")[] => {
  const m = messSportarten(p);
  return (["lauf", "rad"] as const).filter((s) => m[s] && !geraetBekannt(p.performanceSettings, d.messLage, s));
};

const ohneSchwelle = (p: AufnahmeProfil): ("lauf" | "rad")[] => {
  const m = messSportarten(p);
  return (["lauf", "rad"] as const).filter((s) => m[s] && !schwelleBelegt(p.performanceSettings, s));
};

export const FELD_REGELN: Record<AufnahmeFeld, FeldRegel> = {
  sportarten: {
    sperrtPlan: true,
    // Mit einem Plan geht der weiter: das Tor haelt nur den ersten auf (torOffen).
    solange: (p) =>
      hatteSchonPlan(p)
        ? `der Plan läuft weiter; offen ist, ob er ${aufzaehlen(ohneRolle(p).map(sportName))} ernsthaft trainiert oder zum Ausgleich`
        : "kein Plan, bis er sagt, ob er die Zweitsportart ernsthaft trainiert oder zum Ausgleich",
    gesetzt: (p) => Boolean(p.sport) && ohneRolle(p).length === 0,
    frage: (p) => {
      const offen = ohneRolle(p);
      const dort = aufzaehlen(offen.map(sportName));
      return p.planPhaseLabel == null
        ? `Bevor ich deinen Plan baue: Willst du in ${dort} besser werden, oder ist es für dich ein Ausgleich zu ${sportName(p.sport ?? "")}?`
        : `Du machst auch ${dort}. Willst du dort besser werden, oder ist es ein Ausgleich zu ${sportName(p.sport ?? "")}?`;
    },
  },
  verfuegbarkeit: {
    sperrtPlan: true,
    solange: (p) => (hatteSchonPlan(p) ? "der Plan läuft weiter; offen sind seine Wochenstunden" : "kein Plan, bis die Wochenstunden bekannt sind"),
    // 0 heisst «Bestimm du das» und ist eine Antwort.
    gesetzt: (p) => p.weeklyGoalHours != null,
    frage: () => "Bevor ich deinen Plan baue: Wie viele Stunden pro Woche hast du fürs Training, und an welchen Tagen geht es nicht?",
  },
  beschwerden: {
    sperrtPlan: false,
    solange: "keine Sprünge",
    gesetzt: (p) => {
      const b = p.aufnahme?.beschwerden;
      return b?.antwort === "nein" || (b?.antwort === "ja" && typeof b.springen === "boolean");
    },
    frage: (p) =>
      p.aufnahme?.beschwerden?.antwort === "ja"
        ? "Du hattest in den letzten Monaten Beschwerden. Kannst du heute ohne Schmerzen springen und schnell laufen? Bis ich das weiss, plane ich keine Sprünge."
        : "Hattest du in den letzten sechs Monaten Beschwerden, oder warst du länger krank? Bis ich das weiss, plane ich keine Sprünge.",
  },
  ziel: {
    sperrtPlan: false,
    solange: "der Plan hält die Fitness, das Zielgespräch kommt in der ersten Woche",
    gesetzt: (p, d) => Boolean(p.goal?.trim()) || d.hatWettkampf,
    frage: () => "Worauf willst du hin trainieren? Ein Wettkampf, eine Zeit oder einfach fitter werden: Bis ich das weiss, hält dein Plan die Form.",
  },
  umfang: {
    sperrtPlan: false,
    solange: "der Umfang beginnt am unteren Ende und steigt Woche für Woche. Sagt er nur, wie oft er trainiert, frag nach den Stunden: es zählen die Minuten",
    gesetzt: (p, d) => d.umfangAusDaten || Object.keys(p.aufnahme?.umfang?.minuten ?? {}).length > 0,
    // Nicht «beginne ich mit wenig»: die Frage kommt, wenn der erste Plan schon steht.
    frage: () => "Wie viele Stunden pro Woche hast du in den letzten vier Wochen etwa trainiert? Bis ich das weiss, plane ich vorsichtig.",
  },
  geraete: {
    sperrtPlan: false,
    // Nur dort, wo es fehlt: wer auf dem Rad Watt sieht und laeuft, behaelt sie auf dem Rad.
    solange: (p, d) => `${aufzaehlen(offeneGeraete(p, d).map((s) => (s === "rad" ? "auf dem Rad keine Watt" : "beim Laufen kein Tempo")))}, dort Vorgaben nach Puls und Anstrengung`,
    gesetzt: (p, d) => offeneGeraete(p, d).length === 0,
    frage: (p, d) =>
      offeneGeraete(p, d)[0] === "rad"
        ? "Was siehst du auf dem Rad: Watt, Puls oder nichts davon? Bis ich das weiss, steuerst du nach Gefühl."
        : "Was siehst du beim Laufen auf der Uhr: Tempo, Puls oder nichts davon? Bis ich das weiss, steuerst du nach Gefühl.",
  },
  trainer: {
    sperrtPlan: false,
    solange: "geplant wird ohne Trainer",
    gesetzt: (p) => p.aufnahme?.trainer != null,
    frage: () => "Hast du daneben einen Trainer oder einen Plan, an den ich mich halten soll?",
  },
  vorlieben: {
    sperrtPlan: false,
    solange: "kurze Antworten",
    gesetzt: (p) => p.aufnahme?.vorliebenAm != null,
    frage: () => "Soll ich eher kurz schreiben oder mehr erklären? Bis du etwas sagst, bleibe ich kurz.",
  },
  schwellen: {
    sperrtPlan: false,
    // Der Test in der zweiten Woche kommt nur dort, wo er besser werden will (lib/kalibrierung.ts).
    solange: (p) => {
      const offen = ohneSchwelle(p);
      const test = offen.some((s) => zielSportarten(p).includes(s)) ? "der Test in der zweiten Woche klärt es" : "bis ein Test sie belegt";
      return `die Schwelle ${aufzaehlen(offen.map((s) => (s === "rad" ? "auf dem Rad" : "beim Laufen")))} gilt als geschätzt, dort Vorgaben nach Puls und Anstrengung, ${test}`;
    },
    gesetzt: (p) => ohneSchwelle(p).length === 0,
    // Eine Zahl, die er schaetzt, hilft nicht: der Test der Kalibrierphase beantwortet das.
    frage: null,
  },
};

export type AufnahmeStand = {
  /** false = Bestandskonto: nichts fehlt, nichts ist eingeschraenkt. */
  neu: boolean;
  /** In der Reihenfolge der Wichtigkeit. */
  fehlt: AufnahmeFeld[];
  vollstaendig: boolean;
  darfPlanen: boolean;
  /** Was solange gilt, je fehlendes Feld. */
  einschraenkungen: { feld: AufnahmeFeld; solange: string }[];
};

export function aufnahmeStand(p: AufnahmeProfil, d: AufnahmeDaten): AufnahmeStand {
  if (!istNeuesKonto(p)) return { neu: false, fehlt: [], vollstaendig: true, darfPlanen: true, einschraenkungen: [] };
  const fehlt = AUFNAHME_FELDER.filter((f) => !FELD_REGELN[f].gesetzt(p, d));
  return {
    neu: true,
    fehlt,
    vollstaendig: fehlt.length === 0,
    darfPlanen: torOffen(p),
    einschraenkungen: fehlt.map((feld) => {
      const { solange } = FELD_REGELN[feld];
      return { feld, solange: typeof solange === "string" ? solange : solange(p, d) };
    }),
  };
}

// ── DAS TOR VOR DEM ERSTEN PLAN ─────────────────────────────────────────────

const KEINE_DATEN: AufnahmeDaten = { hatWettkampf: false, messLage: { radWatt: null, laufTempo: null, radGrund: null, laufGrund: null }, umfangAusDaten: false };

/** Was fuer den ersten Plan fehlt, unabhaengig davon, ob das Konto neu ist — so fragt der Abschluss der Einrichtung. */
export const fehltFuerPlan = (p: AufnahmeProfil): AufnahmeFeld[] => AUFNAHME_FELDER.filter((f) => FELD_REGELN[f].sperrtPlan && !FELD_REGELN[f].gesetzt(p, KEINE_DATEN));

/** Auch wer zum Standardplan zurueckgekehrt ist, hatte schon einen. */
const hatteSchonPlan = (p: AufnahmeProfil): boolean => p.planPhaseLabel != null || p.planLastRegeneratedAt != null;

/** Darf fuer dieses Konto geplant werden? Nur der ERSTE Plan eines neuen Kontos kann warten. */
export const torOffen = (p: AufnahmeProfil): boolean => !istNeuesKonto(p) || hatteSchonPlan(p) || fehltFuerPlan(p).length === 0;

const FEHLT_WORT: Partial<Record<AufnahmeFeld, string>> = { sportarten: "die Rolle deiner Zweitsportart", verfuegbarkeit: "deine Zeit pro Woche" };

/** «Für deinen Plan fehlt noch …» — fuer /plan, den Abschluss und die Absage des Neuaufbaus. */
export function torText(p: AufnahmeProfil): string {
  return `Für deinen Plan fehlt noch: ${aufzaehlen(fehltFuerPlan(p).map((f) => FEHLT_WORT[f] ?? f))}.`;
}

// ── WAS DIE EINZELNEN REGELN WISSEN MUESSEN ─────────────────────────────────

/** Keine Spruenge: neu, und er hat noch nicht gesagt, dass nichts war oder dass er wieder springen kann. */
export function ohneSpruenge(p: AufnahmeProfil): boolean {
  if (!istNeuesKonto(p)) return false;
  const b = p.aufnahme?.beschwerden;
  return !(b?.antwort === "nein" || (b?.antwort === "ja" && b.springen === true));
}

/**
 * Warum ein neues Konto in einer Sportart keine Watt oder kein Tempo als Vorgabe bekommt, zusaetzlich zu
 * lib/messbar.ts: er hat nie gesagt, was er sieht, oder die Schwelle ist nur geschaetzt.
 */
export function ohneZahlen(p: AufnahmeProfil, lage: MessLage): { rad?: string; lauf?: string } {
  if (!istNeuesKonto(p)) return {};
  const m = messSportarten(p);
  const grund = (sport: "rad" | "lauf"): string | undefined => {
    if (!m[sport]) return undefined;
    if (!geraetBekannt(p.performanceSettings, lage, sport)) return "es ist noch nicht bekannt, was sein Gerät zeigt";
    if (!schwelleBelegt(p.performanceSettings, sport)) return "noch kein Test, die Schwelle ist höchstens geschätzt";
    return undefined;
  };
  const [rad, lauf] = [grund("rad"), grund("lauf")];
  return { ...(rad ? { rad } : {}), ...(lauf ? { lauf } : {}) };
}

/**
 * Der Umfang, mit dem ein neues Konto beginnt, solange die Aufzeichnungen keinen Schnitt hergeben: was
 * er genannt hat, sonst das untere Ende seiner Stufe. null fuer Bestandskonten.
 * Wer «gar nichts» sagt, beginnt ebenfalls am unteren Ende: null Minuten kann man nicht steigern.
 */
export function startUmfang(p: AufnahmeProfil): { minuten: number; quelle: "angabe" | "start" } | null {
  if (!istNeuesKonto(p)) return null;
  const genannt = Object.values(p.aufnahme?.umfang?.minuten ?? {}).reduce((s, m) => s + (Number.isFinite(m) && m > 0 ? m : 0), 0);
  const unten = S.startMinuten[(p.level ?? "amateur") as keyof typeof S.startMinuten] ?? S.startMinuten.amateur;
  if (genannt > 0) return { minuten: Math.round(genannt), quelle: "angabe" };
  const ziel = p.weeklyGoalHours != null && p.weeklyGoalHours > 0 ? Math.round(p.weeklyGoalHours * 60) : null;
  return { minuten: ziel == null ? unten : Math.min(unten, ziel), quelle: p.aufnahme?.umfang ? "angabe" : "start" };
}

/** Die genannten Minuten EINER Sportart mit Stossbelastung (lib/lastJeSportart.ts). null = nicht gefragt. */
export function genannteMinuten(p: AufnahmeProfil, familie: string): number | null {
  if (!istNeuesKonto(p)) return null;
  const je: Record<string, string> = { lauf: "laufsport", fussball: "fussball" };
  const m = p.aufnahme?.umfang?.minuten?.[je[familie] ?? ""];
  return typeof m === "number" && Number.isFinite(m) && m >= 0 ? m : null;
}

/** Ohne Ziel haelt der Plan die Form: der Umfang steigt nicht. */
export const nurErhalten = (p: AufnahmeProfil, hatWettkampf: boolean): boolean => istNeuesKonto(p) && !p.goal?.trim() && !hatWettkampf;

// ── DER AUFTRAG AN DEN COACH ────────────────────────────────────────────────

/** Trainer und Rolle gehoeren in jeden Plan, auch wenn nichts fehlt. */
function bekanntes(p: AufnahmeProfil): string[] {
  const out: string[] = [];
  for (const s of zweit(p)) {
    const r = p.aufnahme?.rollen?.[s];
    if (r === "ernsthaft") out.push(`${sportName(s)}: will er ernsthaft trainieren, mit eigenem Fortschritt.`);
    if (r === "ausgleich") out.push(`${sportName(s)}: Ausgleich. Locker, kein eigener Aufbau, keine harten Einheiten nur dafür.`);
  }
  if (p.aufnahme?.trainer?.ja) out.push("Er hat einen Trainer: dessen Vorgaben gehen deinen vor. Fehlen sie dir, frag danach.");
  return out;
}

/** Der Block im Kontext des Coachs, bei Neuaufbau und Gespraech. "" fuer Bestandskonten. */
export function aufnahmeBlock(p: AufnahmeProfil, s: AufnahmeStand): string {
  if (!s.neu) return "";
  const zeilen = [...bekanntes(p), ...s.einschraenkungen.map((e) => `Fehlt noch (${e.feld}): ${e.solange}.`)];
  if (zeilen.length === 0) return "";
  return (
    `## Aufnahme (neues Konto)\n${zeilen.map((z) => `- ${z}`).join("\n")}\n` +
    (s.fehlt.length > 0
      ? "Was fehlt, setzt der Code durch. Behaupte nichts davon als bekannt. Nennt er es im Gespräch, trag es sofort ein (update_athlete_settings, aufnahme); frag von dir aus höchstens nach einem davon, und nicht, wenn heute schon eine Frage gestellt ist."
      : "")
  ).trim();
}

/** Ans Ende des Neuaufbaus: was der Plan wegen einer fehlenden Angabe tun muss. */
export function aufnahmeAuftrag(p: AufnahmeProfil, s: AufnahmeStand): string {
  if (!s.neu) return "";
  const saetze = bekanntes(p);
  if (s.fehlt.includes("ziel")) saetze.push("Kein Ziel bekannt: plan «Fitness erhalten», ohne Aufbau auf eine Leistung und ohne ein Ziel zu erfinden.");
  if (s.fehlt.includes("umfang")) saetze.push("Sein Umfang ist unbekannt: beginn am unteren Ende (Block «Wochenumfang»).");
  if (ohneSpruenge(p)) saetze.push("Keine Sprünge, kein Seilspringen und keine Plyometrie: er hat noch nicht gesagt, dass er das beschwerdefrei kann. Der Code ersetzt sie.");
  return saetze.length > 0 ? `\n\nAUFNAHME (neues Konto): ${saetze.join(" ")}` : "";
}

// ── DIE NACHFRAGEN ──────────────────────────────────────────────────────────

/**
 * Das wichtigste fehlende Feld, nach dem heute gefragt werden darf, oder null. Dieselbe Frage erst nach
 * STARTWERTE.aufnahme.frageWiederholenTage wieder und hoechstens frageHoechstens-mal; insgesamt eine am Tag.
 * Am Tag der Einrichtung selbst keine, ausser es fehlt etwas fuer den Plan.
 *
 * Steht der Plan schon, kommt der Umfang zuerst: solange er unbekannt ist, sind es zwei Stunden in der
 * Woche statt der sechs, die er genannt hat, und nur diese Frage sagt ihm, warum (26.12.2026).
 */
export function naechsteFrage(p: AufnahmeProfil, s: AufnahmeStand, heute: string): AufnahmeFeld | null {
  if (!s.neu || s.vollstaendig) return null;
  const fragen = p.aufnahme?.fragen ?? [];
  if (fragen.some((f) => f.am === heute)) return null;
  const amErstenTag = zurichDayKey(new Date(p.aufnahme!.ab!)) >= heute;
  const zuerst = hatteSchonPlan(p) ? s.fehlt.filter((f) => f === "umfang") : [];
  return (
    [...zuerst, ...s.fehlt].find((feld) => {
      if (FELD_REGELN[feld].frage == null || (amErstenTag && !FELD_REGELN[feld].sperrtPlan)) return false;
      const f = fragen.find((x) => x.feld === feld);
      return !f || (f.mal < S.frageHoechstens && f.am <= shiftIsoDate(heute, -S.frageWiederholenTage));
    }) ?? null
  );
}

/** Der Vermerk nach dem Senden. */
export function mitFrage(a: AufnahmeEintrag, feld: AufnahmeFeld, heute: string): AufnahmeEintrag {
  const alt = (a.fragen ?? []).find((f) => f.feld === feld);
  return { ...a, fragen: [...(a.fragen ?? []).filter((f) => f.feld !== feld), { feld, am: heute, mal: (alt?.mal ?? 0) + 1 }] };
}

// ── DIE ANTWORTEN ───────────────────────────────────────────────────────────

export type AufnahmeAntworten = {
  rollen?: unknown;
  trainer?: unknown;
  beschwerden?: unknown;
  springen?: unknown;
  umfangMinuten?: unknown;
  vorliebenBestaetigt?: unknown;
};

const MAX_WOCHE_MIN = 40 * 60;

/** So, wie die Sportart in seinem Profil steht: «laufen» ist «laufsport», «rudern» ist «Rudern». null = sie steht nicht dort. */
export function sportImProfil(sport: string, sportarten: readonly string[]): string | null {
  if (sportarten.includes(sport)) return sport;
  const gesucht = (zweitsportAus(sport) ?? sport).trim().toLowerCase();
  return sportarten.find((s) => s.toLowerCase() === gesucht) ?? null;
}

/**
 * Antworten in die Aufnahme uebernehmen — aus der Einrichtung und aus dem Werkzeug, mit derselben
 * Pruefung. Nur ja, nein und Zahlen: einen Text zur Gesundheit nimmt diese Stelle nicht an. Gibt null
 * zurueck, wenn nichts Lesbares dabei war.
 */
export function mitAntworten(alt: AufnahmeEintrag, e: AufnahmeAntworten, sportarten: readonly string[], am: string): AufnahmeEintrag | null {
  const neu: AufnahmeEintrag = { ...alt };
  let geaendert = false;
  if (e.rollen && typeof e.rollen === "object") {
    for (const [genannt, rolle] of Object.entries(e.rollen as Record<string, unknown>)) {
      const sport = sportImProfil(genannt, sportarten);
      if (!sport || (rolle !== "ernsthaft" && rolle !== "ausgleich")) continue;
      neu.rollen = { ...neu.rollen, [sport]: rolle };
      geaendert = true;
    }
  }
  if (typeof e.trainer === "boolean") {
    neu.trainer = { ja: e.trainer, am };
    geaendert = true;
  }
  // «Nichts gehabt, aber springen geht nicht» heisst: keine Spruenge.
  if (e.beschwerden === "nein" && e.springen !== false) {
    neu.beschwerden = { antwort: "nein", am };
    geaendert = true;
  } else if (e.beschwerden === "ja" || typeof e.springen === "boolean") {
    // «Ja, aber springen geht» — die zweite Angabe allein heisst: es war etwas.
    const springen = typeof e.springen === "boolean" ? e.springen : alt.beschwerden?.antwort === "ja" ? alt.beschwerden.springen : undefined;
    neu.beschwerden = { antwort: "ja", ...(springen !== undefined ? { springen } : {}), am };
    geaendert = true;
  }
  if (e.umfangMinuten && typeof e.umfangMinuten === "object") {
    const minuten: Record<string, number> = { ...alt.umfang?.minuten };
    let lesbar = false;
    for (const [genannt, m] of Object.entries(e.umfangMinuten as Record<string, unknown>)) {
      const sport = sportImProfil(genannt, sportarten);
      if (!sport || typeof m !== "number" || !Number.isFinite(m) || m < 0 || m > MAX_WOCHE_MIN) continue;
      minuten[sport] = Math.round(m);
      lesbar = true;
    }
    if (lesbar) {
      neu.umfang = { minuten, am };
      geaendert = true;
    }
  }
  if (e.vorliebenBestaetigt === true) {
    neu.vorliebenAm = am;
    geaendert = true;
  }
  return geaendert ? neu : null;
}
