// Was der Athlet an seinem Geraet ueberhaupt SIEHT — und was deshalb als Vorgabe taugt.
//
// ── DER ANLASS (Auftrag «Stabilisierung nach Audit», 22.12.2026, R-125) ─
// Bis zum 23.12.2026 galt eine eingetragene FTP als Beleg fuer einen Leistungsmesser. Garmin und
// Apple schaetzen eine FTP aber auch ohne, und getippt ist sie schnell: bei einem Konto stand in
// jeder Radeinheit eine Wattzahl, und keine einzige seiner Fahrten hatte je Leistung gemessen.
// Umgekehrt zeigt ein Heimtrainer oft weniger als der Leistungsmesser am Rad. Wer deshalb die FTP
// senkt, trainiert draussen zu leicht: das ist ein Versatz DIESES Geraets, keine neue Schwelle.
//
// ── DIE REGEL ───────────────────────────────────────────────────────────────
// 1. Was er selbst sagt, gilt (`performanceSettings.geraete`, gesetzt mit update_performance_settings).
// 2. Sonst entscheiden die Aufzeichnungen: gemessene Leistung in einer der letzten Fahrten heisst
//    «sieht Watt»; mehrere Fahrten ohne eine einzige Messung heisst «sieht keine». Dazwischen ist es
//    unbekannt, und es bleibt bei der Schwelle, die da ist.
// 3. Reihenfolge der Vorgabe: Watt oder Tempo, sonst Puls, sonst Anstrengung (RPE).
//
// Rein, ohne Datenbank.

import type { Geraet, PerformanceSettings } from "@/db/schema";
import { ohneZahlen, type AufnahmeProfil } from "./aufnahme";
import { classifySport } from "./trainingLoad";
import { schwelleInKlaerung } from "./schwellenPruefung";
import { schwellenWidersprueche, type WiderspruchEinheit } from "./schwellenWiderspruch";
import { STARTWERTE } from "./startwerte";
import { shiftIsoDate } from "./time";

export const MESSGROESSEN = ["watt", "tempo", "puls_brustgurt", "puls_handgelenk", "kadenz", "nichts"] as const;
export type Messgroesse = (typeof MESSGROESSEN)[number];

export type MessEinheit = {
  date: string;
  type: string;
  avgWatts?: number | null;
  /** true = gemessen, false = vom Anbieter geschaetzt, null = keine Angabe. */
  deviceWatts?: boolean | null;
  distanceKm?: number | null;
  garminDetail?: { trittfrequenz?: number | null } | null;
};

/** Kommt die Tritt- bzw. Schrittfrequenz bei ihm an? Je Sportart. */
export type KadenzLage = { rad: boolean; lauf: boolean };

export type MessLage = {
  /** Sieht er am Rad Watt? null = unbekannt. */
  radWatt: boolean | null;
  /** Sieht er beim Laufen ein Tempo? null = unbekannt. */
  laufTempo: boolean | null;
  /** Woran das liegt, fuer Kontext und Befund. */
  radGrund: string | null;
  laufGrund: string | null;
};

const imFenster = (e: Pick<MessEinheit, "date">, heute: string) => e.date <= heute && e.date > shiftIsoDate(heute, -STARTWERTE.messen.fensterTage);

/** Was seine eigenen Angaben zu einer Sportart sagen: true, sobald EIN Geraet die Groesse zeigt. */
function angabe(geraete: readonly Geraet[] | undefined, sport: "rad" | "lauf", groesse: Messgroesse): boolean | null {
  // «Meine Rolle zeigt die Trittfrequenz» sagt nichts darueber, ob sie auch Watt zeigt.
  const passend = (geraete ?? []).filter((g) => g.sport === sport && (g.misst ?? []).some((m) => m !== "kadenz"));
  if (passend.length === 0) return null;
  if (passend.some((g) => g.misst!.includes(groesse))) return true;
  // Kennen wir nur die Rolle zuhause, sagt das nichts ueber das Rad draussen.
  return passend.some((g) => g.ort == null) || new Set(passend.map((g) => g.ort)).size > 1 ? false : null;
}

export function messLage(ps: PerformanceSettings | null | undefined, einheiten: readonly MessEinheit[], heute: string): MessLage {
  const g = STARTWERTE.messen;
  const letzte = einheiten.filter((e) => imFenster(e, heute));

  const radAngabe = angabe(ps?.geraete, "rad", "watt");
  const fahrten = letzte.filter((e) => classifySport(e.type) === "ride");
  const gemessen = fahrten.some((e) => e.deviceWatts === true && (e.avgWatts ?? 0) > 0);
  // Eine Leistung ohne Angabe, woher sie stammt, zaehlt weder dafuer noch dagegen.
  const ohne = fahrten.filter((e) => e.deviceWatts === false || !((e.avgWatts ?? 0) > 0)).length;
  const radWatt = radAngabe ?? (gemessen ? true : ohne >= g.mindestEinheiten && ohne === fahrten.length ? false : null);

  const laufAngabe = angabe(ps?.geraete, "lauf", "tempo");
  const laeufe = letzte.filter((e) => classifySport(e.type) === "run");
  const mitStrecke = laeufe.some((e) => (e.distanceKm ?? 0) > 0);
  const laufTempo = laufAngabe ?? (mitStrecke ? true : laeufe.length >= g.mindestEinheiten ? false : null);

  return {
    radWatt,
    laufTempo,
    radGrund:
      radWatt !== false ? null : radAngabe === false ? "nach seiner Angabe zeigt sein Gerät keine Watt" : `kein Leistungsmesser: keine seiner ${fahrten.length} Fahrten der letzten ${g.fensterTage} Tage hat gemessene Watt`,
    laufGrund:
      laufTempo !== false ? null : laufAngabe === false ? "nach seiner Angabe zeigt sein Gerät kein Tempo" : `keiner seiner ${laeufe.length} Läufe der letzten ${g.fensterTage} Tage hat eine Strecke`,
  };
}

/**
 * Darf im Plan eine Kadenz-Zahl stehen (R-150)? Ja, wenn er sagt, dass er sie sieht, oder wenn eine
 * einzige Aufzeichnung im Fenster sie traegt. Alles andere heisst nein, auch «noch keine Daten»: eine
 * Zahl, die niemand sieht, ist keine Vorgabe, und das Gefuehl dazu ist nie falsch (lib/kadenz.ts).
 */
export function kadenzLage(ps: PerformanceSettings | null | undefined, einheiten: readonly Pick<MessEinheit, "date" | "type" | "garminDetail">[], heute: string): KadenzLage {
  const sieht = (sport: "rad" | "lauf", art: "ride" | "run") =>
    (ps?.geraete ?? []).some((g) => g.sport === sport && g.misst?.includes("kadenz")) ||
    einheiten.some((e) => imFenster(e, heute) && classifySport(e.type) === art && (e.garminDetail?.trittfrequenz ?? 0) > 0);
  return { rad: sieht("rad", "ride"), lauf: sieht("lauf", "run") };
}

/**
 * Die EINE Antwort auf «warum gibt es in dieser Sportart keine Zahlen» fuer lib/zielBaender.ts:
 * er sieht die Groesse nicht (hier), oder die Schwelle ist in Klaerung (lib/schwellenPruefung.ts).
 */
export function ohneZielwerte(ps: PerformanceSettings | null | undefined, lage: MessLage, widersprochen: readonly string[] = []): { rad?: string; lauf?: string } {
  const klaerung = schwelleInKlaerung(ps, widersprochen);
  const rad = lage.radGrund ?? klaerung.rad;
  const lauf = lage.laufGrund ?? klaerung.lauf;
  return { ...(rad ? { rad } : {}), ...(lauf ? { lauf } : {}) };
}

/**
 * Dasselbe aus dem, was jeder Aufrufer hat: Kontext (lib/coach.ts), Pruefung (lib/planPruefKontext.ts)
 * und Uhr (lib/uhr/struktur.ts) duerfen sich hier nie widersprechen.
 */
export function ohneZielwerteFuer(
  ps: PerformanceSettings | null | undefined,
  einheiten: readonly (MessEinheit & WiderspruchEinheit)[],
  heute: string,
  /** Das Profil: bei einem neuen Konto reicht «unbekannt» oder «nur geschaetzt» fuer keine Zahl (lib/aufnahme.ts). */
  konto?: AufnahmeProfil | null,
): { rad?: string; lauf?: string } {
  const lage = messLage(ps, einheiten, heute);
  return { ...(konto ? ohneZahlen({ ...konto, performanceSettings: ps }, lage) : {}), ...ohneZielwerte(ps, lage, widersprocheneFelder(ps, einheiten, heute)) };
}

const widersprocheneFelder = (ps: PerformanceSettings | null | undefined, einheiten: readonly WiderspruchEinheit[], heute: string) =>
  schwellenWidersprueche(ps, einheiten.filter((e) => e.date >= shiftIsoDate(heute, -60))).map((w) => w.feld);

/** Nur, welche Schwelle in Klaerung ist: solange gilt keine Einheit dieser Sportart als «zu hart» (lib/massstab.ts). */
export function zweifelAnSchwelle(ps: PerformanceSettings | null | undefined, einheiten: readonly WiderspruchEinheit[], heute: string): { rad?: string; lauf?: string } {
  return schwelleInKlaerung(ps, widersprocheneFelder(ps, einheiten, heute));
}

/** Dieselben Schwellen ohne die, aus denen keine Vorgabe entstehen darf — fuer die Zielwerte auf der Uhr. */
export function vorgabeSchwellen<T extends { ftpWatts?: number; thresholdPaceMinPerKm?: number }>(s: T, ohne: { rad?: string; lauf?: string }): T {
  return { ...s, ...(ohne.rad ? { ftpWatts: undefined } : {}), ...(ohne.lauf ? { thresholdPaceMinPerKm: undefined } : {}) };
}

// ── GERAETE MIT VERSATZ ─────────────────────────────────────────────────────

const DRINNEN = /(?<![a-zäöüß])(drinnen|indoor|rolle|rolle?n?(?:trainer|training|fahrt|einheit|intervalle?)|heimtrainer|hometrainer|ergometer|spinning|laufband|zwift|mywhoosh)(?![a-zäöüß])/i;
const DRAUSSEN = /(?<![a-zäöüß])(draussen|outdoor|strasse|gravel|trail)(?![a-zäöüß])/i;

const flach = (t: string) => t.toLowerCase().normalize("NFKC").trim();

/** Fuer welches Geraet diese Einheit geschrieben ist: der Name im Text, sonst der Ort. */
export function geraetImText(text: string, sport: "rad" | "lauf", geraete: readonly Geraet[] | undefined): Geraet | null {
  const passend = (geraete ?? []).filter((g) => g.sport === sport);
  const t = flach(text);
  // Als ganzes Wort: «Rolle» steckt in «Kontrolle».
  const nachName = passend.find((g) => {
    if (!g.name) return false;
    const n = flach(g.name);
    for (let i = t.indexOf(n); i >= 0; i = t.indexOf(n, i + 1)) {
      if (!/[a-zäöüß0-9]/.test(t[i - 1] ?? "") && !/[a-zäöüß0-9]/.test(t[i + n.length] ?? "")) return true;
    }
    return false;
  });
  if (nachName) return nachName;
  const ort = DRINNEN.test(text) ? "drinnen" : DRAUSSEN.test(text) ? "draussen" : null;
  return ort ? (passend.find((g) => g.ort === ort) ?? null) : null;
}

/** Die Schwelle, wie DIESES Geraet sie anzeigt: −8 % heisst, 250 W am Rad sind 230 W auf der Rolle. */
export function schwelleAmGeraet(ftpWatts: number, g: Geraet): number {
  return Math.round(ftpWatts * (1 + (g.versatzProzent ?? 0) / 100));
}

/** Mehr als das ist kein Versatz mehr, sondern ein Geraet, dem man nicht folgen kann. */
export const VERSATZ_MAX_PROZENT = STARTWERTE.messen.versatzMaxProzent;

/** Dasselbe Geraet wird ersetzt, ein neues kommt dazu; hoechstens acht. */
export function mitGeraet(bisher: readonly Geraet[] | undefined, neu: Geraet): Geraet[] {
  const gleich = (g: Geraet) => g.sport === neu.sport && (neu.name && g.name ? flach(g.name) === flach(neu.name) : (g.ort ?? null) === (neu.ort ?? null) && !(neu.name && g.name));
  const alt = (bisher ?? []).find(gleich);
  const zusammen: Geraet = { ...alt, ...Object.fromEntries(Object.entries(neu).filter(([, v]) => v !== undefined)) } as Geraet;
  // Die Kadenz kommt zu dem dazu, was er schon genannt hat, und geht nicht verloren, wenn er spaeter nur Watt nennt.
  if (neu.misst && alt?.misst && !neu.misst.includes("nichts")) {
    if (neu.misst.every((m) => m === "kadenz")) zusammen.misst = [...new Set([...alt.misst.filter((m) => m !== "nichts"), "kadenz" as const])];
    else if (alt.misst.includes("kadenz")) zusammen.misst = [...new Set([...neu.misst, "kadenz" as const])];
  }
  return [...(bisher ?? []).filter((g) => !gleich(g)), zusammen].slice(-8);
}

const GROESSE_TEXT: Record<Messgroesse, string> = {
  watt: "Watt",
  tempo: "Tempo",
  puls_brustgurt: "Puls mit Brustgurt",
  puls_handgelenk: "Puls am Handgelenk",
  kadenz: "Tritt- oder Schrittfrequenz",
  nichts: "nichts",
};

export function geraetText(g: Geraet): string {
  const name = g.name ?? (g.ort ? (g.sport === "rad" ? `Rad ${g.ort}` : `Laufen ${g.ort}`) : g.sport === "rad" ? "Rad" : "Laufen");
  const teile = [
    g.misst?.length ? `zeigt ${g.misst.map((m) => GROESSE_TEXT[m]).join(", ")}` : null,
    g.versatzProzent ? `zeigt ${Math.abs(g.versatzProzent)} % ${g.versatzProzent < 0 ? "weniger" : "mehr"} als sein Leistungsmesser` : null,
  ].filter(Boolean);
  return `${name}${g.name && g.ort ? ` (${g.ort})` : ""}${teile.length ? `: ${teile.join("; ")}` : ""}`;
}
