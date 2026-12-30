// Was diese Woche zum Ziel beitraegt (R-134: «danach einmal pro Woche eine Zeile zum Beitrag der
// Woche»; Auftrag vom 22.12.2026, Abschnitt 9: «Der Athlet sieht jederzeit, wohin der Plan fuehrt»).
//
// GESCHRIEBEN VOM CODE. Die Zeile nennt Wochentage aus dem Plan, und genau die verwechselt ein
// Modell. Zwei Orte lesen dieselbe Rechnung: der Kopf jeder Woche auf /plan (kurz) und die erste
// Morgennachricht der Woche (ganzer Satz, lib/wochenbeitragLaden.ts).
//
// WAS ZAEHLT: harte Einheiten mit genug Arbeitszeit (dieselbe Dosis wie im Wochenvertrag), die lange
// Einheit, Kraft, Fahrtage, Tests und Wettkaempfe. Lockere Einheiten stehen nur da, wenn die Woche
// sonst nichts traegt: dann sind sie der Beitrag.
//
// Rein, ohne Datenbank.

import { ersatzArt } from "./ersatzTitel";
import { falte } from "./falte";
import { istTestZeile } from "./beschwerden";
import { istMxEinheit } from "./mx";
import { planReizZaehlt } from "./reiz";
import { sportFamilie } from "./sportFamilie";
import { sportKennung } from "./sportProfil";
import { STARTWERTE } from "./startwerte";
import { shiftIsoDate } from "./time";
import { familieDerPlanzeile, istKraftZeile, type WochenAusnahme } from "./wochenvertrag";
import { zielmassAus } from "./ziellage";
import { zielwertVon, type Zielleiter } from "./zielleiter";

const W = STARTWERTE.wochenbeitrag;

export type BeitragZeile = {
  date: string;
  title: string;
  detail?: string | null;
  sessionTyp?: string | null;
  durationMin?: number | null;
  arbeitMin?: number | null;
  watchSport?: string | null;
  outcome?: string | null;
};

export type BeitragArt = "test" | "tempo" | "leistung" | "kondition" | "fahren" | "ausdauer" | "kraft" | "grundlage";

/** Eine Art Beitrag und ihre Tage, der Reihe nach. */
export type Beitrag = { art: BeitragArt; tage: string[]; /** «dem langen Lauf», «der langen Ausfahrt»: nur bei der langen Einheit. */ einheit?: string };

/** Was die Woche praegt, wenn sie keine Aufbauwoche ist. */
export type WochenArt = "aufbau" | "fundament" | "wiederaufbau" | "entlastung" | "taper" | "wettkampf" | "lager" | "abklingen" | "rennserie";

export type Wochenbeitrag = {
  montag: string;
  art: WochenArt;
  beitraege: Beitrag[];
  /** Der Wettkampf der Woche, oder der, auf den der Taper zielt. */
  rennen: { name: string; date: string } | null;
  /** Im Wiederaufbau: der erste Tag, an dem wieder hart trainiert wird. */
  hartAb: string | null;
};

const WORT: Record<BeitragArt, string> = {
  test: "Test",
  tempo: "Tempo",
  leistung: "Leistung",
  kondition: "Kondition",
  fahren: "Fahren",
  ausdauer: "Ausdauer",
  kraft: "Kraft",
  grundlage: "Grundlage",
};
const REIHENFOLGE = Object.keys(WORT) as BeitragArt[];

const LANG_IM_TITEL = /(?<![a-zäöüß])(?:long ?run|long ?ride|lange[rs]? (?:lauf|dauerlauf|ausfahrt|einheit|fahrt|tour)|longjog)/i;
const LANGE_EINHEIT: Record<string, string> = { lauf: "dem langen Lauf", rad: "der langen Ausfahrt" };

const imTempo = (familie: string | null): BeitragArt => (familie === "rad" ? "leistung" : familie === "lauf" || familie === "schwimmen" ? "tempo" : "kondition");

/**
 * Nennt der Titel eine Zweitsportart ohne eigenes Profil («Rudern», «Ruderergometer»)? Fuer sie gibt es
 * keine Familie, und ohne diese Frage zaehlten Ruder-Intervalle als Lauftempo.
 */
const andereSportart = (titel: string, sportarten: readonly string[]): boolean =>
  sportarten.some((s) => !sportKennung(s) && falte(titel).includes(falte(s).replace(/n$/, "")));

/** Die Sportart der Einheit: aus dem Titel, sonst von der Uhr, sonst die Hauptsportart («Intervalle 5 x 3 Min»). */
function familie(z: BeitragZeile, sport: string | null | undefined, zweitsportarten: readonly string[]): string | null {
  const klar = (f: string | null) => (f && f !== "sonst" ? f : null);
  if (/ausfahrt/i.test(z.title)) return "rad";
  const ausTitel = klar(familieDerPlanzeile(z.title));
  if (!ausTitel && andereSportart(z.title, zweitsportarten)) return "sonst";
  return ausTitel ?? klar(z.watchSport ? sportFamilie(z.watchSport) : null) ?? klar(sport ? sportFamilie(sport) : null);
}

/** Was diese eine Planzeile beitraegt; null fuer Ruhe und Ausfall. */
function beitragDer(z: BeitragZeile, langAbMin: number | null | undefined, sport: string | null | undefined, zweitsportarten: readonly string[]): { art: BeitragArt; einheit?: string } | null {
  if (z.outcome === "ausgefallen" || z.sessionTyp === "ruhe" || z.sessionTyp === "wettkampf") return null;
  if (istTestZeile(z)) return { art: "test" };
  if (istKraftZeile(z)) return { art: "kraft" };
  if (istMxEinheit(z.title, z.detail)) return { art: "fahren" };
  const f = familie(z, sport, zweitsportarten);
  if (!ersatzArt(z.title) && planReizZaehlt(z)) return { art: imTempo(f) };
  if (z.sessionTyp !== "z1z2") return null;
  const ab = f === "lauf" ? (langAbMin ?? W.langAbMin.lauf) : f === "rad" ? W.langAbMin.rad : W.langAbMin.sonst;
  const lang = (z.durationMin ?? 0) >= ab || LANG_IM_TITEL.test(z.title);
  return lang ? { art: "ausdauer", einheit: LANGE_EINHEIT[f ?? ""] ?? "der langen Einheit" } : { art: "grundlage" };
}

const ARTEN: [WochenAusnahme["art"], WochenArt][] = [
  ["lager", "lager"],
  ["wettkampf", "wettkampf"],
  ["taper", "taper"],
  ["rennserie", "rennserie"],
  ["wiedereinstieg", "wiederaufbau"],
  ["deload", "entlastung"],
];

export function wochenbeitrag(a: {
  montag: string;
  sonntag: string;
  /** Die Planzeilen dieser Woche. */
  zeilen: readonly BeitragZeile[];
  /** Die Ausnahmen, die diese Woche betreffen (lib/planPruefKontext.ts soll). */
  ausnahmen: readonly WochenAusnahme[];
  /** Die Hauptsportart, fuer Titel ohne Sportart. */
  sport: string | null | undefined;
  /** Seine weiteren Sportarten: ein Titel mit einer davon meint nicht die Hauptsportart. */
  zweitsportarten: readonly string[];
  /** Kommende und laufende Wettkaempfe, ohne abgesagte. */
  rennen?: readonly { name: string; date: string; kind?: string | null }[];
  /** Ab so vielen Minuten ist ein Lauf lang (lib/langerLauf.ts); fehlt = der Startwert. */
  langAbMin?: number | null;
  /** Laeuft die Fundamentphase (lib/fundament.ts)? */
  fundament?: boolean;
  /** Nur Einheiten ab diesem Tag: eine Nachricht am Mittwoch zaehlt den Montag nicht mehr auf. */
  ab?: string;
}): Wochenbeitrag | null {
  const zeilen = a.zeilen.filter((z) => z.date >= (a.ab ?? a.montag) && z.date >= a.montag && z.date <= a.sonntag);
  // Krank: kein Beitrag zu einem Ziel. Was dann gilt, sagt die Krankheits-Sperre (lib/krankheitSperre.ts).
  if (a.ausnahmen.some((x) => x.art === "krank")) return null;

  const ausnahme = ARTEN.find(([x]) => a.ausnahmen.some((y) => y.art === x));
  const abklingen = ausnahme?.[0] === "lager" && a.ausnahmen.some((x) => x.art === "lager" && x.grund.startsWith("Abklingwoche"));
  const art: WochenArt = abklingen ? "abklingen" : (ausnahme?.[1] ?? (a.fundament ? "fundament" : "aufbau"));
  const rennen = (a.rennen ?? []).filter((r) => r.kind !== "trainingslager" && r.date >= a.montag).sort((x, y) => x.date.localeCompare(y.date));
  const ziel = art === "wettkampf" ? rennen.find((r) => r.date <= a.sonntag) : art === "taper" ? taperRennen(a.ausnahmen, rennen) : undefined;

  const jeArt = new Map<BeitragArt, Beitrag>();
  for (const z of [...zeilen].sort((x, y) => x.date.localeCompare(y.date))) {
    // «Frisch fuer den Dorflauf» gilt bis zum Start: der lange Lauf am Sonntag danach gehoert nicht dazu.
    if (ziel && z.date >= ziel.date) break;
    const b = beitragDer(z, a.langAbMin, a.sport, a.zweitsportarten);
    if (!b) continue;
    const bisher = jeArt.get(b.art);
    if (!bisher) jeArt.set(b.art, { art: b.art, tage: [z.date], ...(b.einheit ? { einheit: b.einheit } : {}) });
    else if (!bisher.tage.includes(z.date)) bisher.tage.push(z.date);
  }
  const tragend = REIHENFOLGE.filter((x) => x !== "grundlage" && x !== "kraft" && jeArt.has(x));
  if (tragend.length > 0) jeArt.delete("grundlage");
  const beitraege = REIHENFOLGE.flatMap((x) => jeArt.get(x) ?? []);

  if (beitraege.length === 0 && !ziel) return null;
  const wieder = a.ausnahmen.find((x) => x.art === "wiedereinstieg");
  return { montag: a.montag, art, beitraege, rennen: ziel ? { name: ziel.name, date: ziel.date } : null, hartAb: art === "wiederaufbau" && wieder ? shiftIsoDate(wieder.bis, 1) : null };
}

/** Der Taper zielt nicht immer auf das naechste Rennen: das richtige steht im Grund der Ausnahme. */
function taperRennen<R extends { name: string }>(ausnahmen: readonly WochenAusnahme[], rennen: readonly R[]): R | undefined {
  const grund = ausnahmen.find((x) => x.art === "taper")?.grund ?? "";
  return rennen.find((r) => grund === `Taper vor ${r.name}`) ?? rennen[0];
}

// ── Die Worte ────────────────────────────────────────────────────────────────

const WOCHENTAGE = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
const langTag = (iso: string) => WOCHENTAGE[new Date(`${iso}T00:00:00Z`).getUTCDay()];
const kurzTag = (iso: string) => langTag(iso).slice(0, 2);
const datum = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
const reihe = (x: string[]) => (x.length < 2 ? (x[0] ?? "") : `${x.slice(0, -1).join(", ")} und ${x[x.length - 1]}`);

const KURZ_VORNE: Partial<Record<WochenArt, string>> = {
  fundament: "Fundament",
  wiederaufbau: "Wiederaufbau",
  entlastung: "Entlastung",
  lager: "Trainingslager",
  abklingen: "Erholung nach dem Lager",
  rennserie: "Rennserie",
};

/** Fuer den Kopf der Woche: «Für 10 km in 44:00: Tempo (Di, Do), Ausdauer (So), Kraft (Fr)». `ziel` null = er hat keines. */
export function beitragKurz(b: Wochenbeitrag, ziel: string | null): string {
  const teile = b.beitraege.map((x) => `${WORT[x.art]} (${x.tage.map(kurzTag).join(", ")})`).join(", ");
  const vorne = b.rennen ? `${b.art === "taper" ? "Frisch werden für" : "Frisch für"} ${b.rennen.name}` : (KURZ_VORNE[b.art] ?? (ziel ? `Für ${ziel}` : "Schwerpunkte"));
  return teile ? `${vorne}: ${teile}` : vorne;
}

const beitragLang = (x: Beitrag) => `${WORT[x.art]} am ${reihe(x.tage.map(langTag))}${x.einheit ? ` mit ${x.einheit}` : ""}`;

/**
 * Der Satz fuer die erste Nachricht der Woche. `ziel`: so heisst das Ziel («10 km in 44:00», «dein
 * Ziel»). `hebel`: was bis dahin am meisten fehlt (lib/zielleiter.ts); fehlt es, sagt der Satz nichts dazu.
 */
export function beitragSatz(b: Wochenbeitrag, ziel: string, hebel: Zielleiter["hebel"] = null): string {
  const test = b.beitraege.find((x) => x.art === "test");
  const rest = b.beitraege.filter((x) => x.art !== "test");
  const liste = reihe(rest.map(beitragLang));
  const testSatz = test ? ` Der Test am ${langTag(test.tage[0])} zeigt, wo du stehst.` : "";
  const dazu = liste ? ` Im Plan: ${liste}.` : "";
  if (b.art === "wettkampf" && b.rennen) return `Diese Woche zählt ${b.rennen.name} am ${langTag(b.rennen.date)}. Alles davor hält dich frisch.`;
  if (b.art === "taper" && b.rennen) return `Diese Woche bringt dich frisch an den Start von ${b.rennen.name}: weniger Umfang, die Intensität bleibt.${dazu}`;
  if (b.art === "rennserie") return `Diese Woche folgt dem Rhythmus der Rennserie.${dazu}`;
  if (b.art === "lager") return `Diese Woche ist Trainingslager.${dazu}`;
  if (b.art === "abklingen") return `Diese Woche verarbeitest du das Trainingslager: weniger Umfang.${dazu}${testSatz}`;
  if (b.art === "entlastung") return `Diese Woche ist Entlastung für ${ziel}: weniger Umfang, damit dein Körper den Aufbau der letzten Wochen verarbeitet.${dazu}${testSatz}`;
  if (b.art === "wiederaufbau") return `Diese Woche baust du für ${ziel} wieder auf.${b.hartAb ? ` Harte Einheiten kommen ab ${langTag(b.hartAb)}, ${datum(b.hartAb)}, wieder dazu.` : ""}${dazu}${testSatz}`;
  if (b.art === "fundament") return `Diese Woche legt das Fundament für ${ziel}${liste ? `: ${liste}` : ""}.${testSatz}`;
  return `Diese Woche für ${ziel}${liste ? `: ${liste}` : ""}.${hebelSatz(b, hebel)}${testSatz}`;
}

/** «Bis dahin fehlt dir vor allem Tempo, darum zählt der Dienstag am meisten.» Nur, wenn die Woche etwas dafuer hat. */
function hebelSatz(b: Wochenbeitrag, hebel: Zielleiter["hebel"]): string {
  if (hebel === "tempo") {
    const tage = b.beitraege.find((x) => x.art === "tempo" || x.art === "leistung")?.tage.map(langTag) ?? [];
    if (tage.length === 0) return "";
    const was = b.beitraege.some((x) => x.art === "tempo") ? "Tempo" : "Leistung";
    return tage.length === 1 ? ` Bis dahin fehlt dir vor allem ${was}, darum zählt der ${tage[0]} am meisten.` : ` Bis dahin fehlt dir vor allem ${was}, darum zählen ${reihe(tage)} am meisten.`;
  }
  const lang = b.beitraege.find((x) => x.art === "ausdauer");
  return hebel === "ausdauer" && lang ? ` Bis dahin fehlt dir vor allem Ausdauer, darum zählt der ${langTag(lang.tage[lang.tage.length - 1])} am meisten.` : "";
}

/**
 * Wie das Ziel in der Zeile heisst: die Zahl aus dem Zieltext, sonst der naechste A-Wettkampf, sonst
 * «dein Ziel». null, wenn weder ein Zieltext noch ein Wettkampf da ist. Der Zieltext selbst steht
 * nie im Satz: er ist seine Notiz («Fitter werden und …») und passt in keinen Satzbau.
 */
export function zielName(a: { goal: string | null | undefined; sport: string | null | undefined; heute: string; rennen: readonly { name: string; date: string; priority?: string | null; kind?: string | null }[] }): string | null {
  const { art, mass } = zielmassAus(a.goal, a.sport);
  if (mass && zielwertVon(mass) != null) return mass.label;
  const kommend = a.rennen.filter((r) => r.kind !== "trainingslager" && r.date >= a.heute).sort((x, y) => x.date.localeCompare(y.date));
  const rennen = kommend.find((r) => r.priority === "A") ?? (art === "leer" ? kommend[0] : undefined);
  // Ohne Punkt am Schluss: der Name steht mitten im Satz und an seinem Ende.
  if (rennen) return rennen.name;
  return art === "leer" ? null : art === "strecke" && mass ? `dein Ziel über ${mass.label}` : "dein Ziel";
}
