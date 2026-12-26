// Die Einrichtung eines neuen Athleten — das Schritt-Modell und die reinen
// Bausteine der Schritte.
//
// ── WARUM EIN ABLAUF IN CODE UND KEIN GESPRAECH ────────────────────────────
//
// Das Kennenlernen lief vom 01.08. bis zum 05.09.2026 im Chat: ein
// Fragenkatalog von rund 1'400 Woertern im System-Prompt, das Modell sollte
// elf Fragen der Reihe nach stellen, jede Antwort per Werkzeug speichern und
// am Ende ein Flag setzen. An allen vier Produktionskonten ist genau das
// gescheitert (AUFTRAG-ONBOARDING.md, Abschnitt 1): Spaltenvorgaben wurden
// als Fakten praesentiert ("du bist in Zuerich, Laufsport, Einsteiger"),
// Antworten gingen verloren, das Level wurde geraten statt gerechnet, und
// proaktive Nachrichten platzten mitten in die Fragen.
//
// Ein Fragebogen mit Reihenfolge, Pflichtfeldern und Abschluss ist eine
// Zustandsmaschine. Die gehoert in Code: sie kann keinen Schritt vergessen,
// keine Vorgabe fuer eine Angabe halten, kostet null Tokens, ist ohne Modell
// pruefbar und wiederaufnehmbar.
//
// ── WAS HIER STEHT ──────────────────────────────────────────────────────────
//
// Das Modell der Schritte (welche, in welcher Reihenfolge, wie aus dem
// gespeicherten Stand der naechste folgt) und die REINEN Teile der Schritte:
// Antwortoptionen, die Uebersetzung des Wochenrasters ins Skelett, die
// Pruefung einer Wettkampf-Eingabe, der Level-Satz. Bewusst OHNE Importe mit
// Laufzeit-Anteil, damit Seite, Server-Aktionen, Client-Komponenten und Tests
// dasselbe lesen, ohne die Datenbank zu beruehren.

import type { SkelettEintrag, TrainingSkeleton, Wochentag } from "@/db/schema";
import { FUNDAMENT_PAUSE_WOCHEN } from "./fundamentGrenzen";
import type { Level } from "./framework";
import type { LevelEingaben } from "./levelRule";

export const SCHRITTE = [
  {
    id: "geraete",
    titel: "Deine Geräte",
    satz: "Verbinde deine Uhr oder App — dann kennt dein Coach Schlaf, Puls und jede Einheit von selbst. Ohne geht es genauso, du musst ihm dann mehr erzählen.",
  },
  {
    id: "koerper",
    titel: "Über dich",
    satz: "Alter, Grösse, Gewicht und Geschlecht braucht dein Coach für den gerechneten Kalorienbedarf — und was du isst, für deinen Wochen-Ernährungsplan. Alles freiwillig.",
  },
  {
    id: "sport",
    titel: "Deine Sportarten",
    satz: "Eine Hauptsportart, dazu alles, was du daneben regelmässig machst.",
  },
  {
    id: "erfahrung",
    titel: "Deine Erfahrung",
    satz: "Ein paar Angaben zu deinem Training. Daraus wird dein Level gerechnet, und dein Plan beginnt dort, wo du stehst.",
  },
  {
    id: "ziel",
    titel: "Dein Ziel",
    satz: "Worauf arbeitest du hin? Ein Wettkampf mit Datum steuert den ganzen Aufbau.",
  },
  {
    id: "zeit",
    titel: "Zeit und feste Termine",
    satz: "Wie viele Stunden pro Woche, und welche Tage stehen schon fest?",
  },
  {
    id: "coach",
    titel: "Dein Coach",
    satz: "Wie soll dein Coach mit dir reden? Der Charakter ändert den Ton, nie die Trainingsentscheidung.",
  },
  {
    id: "gesundheit",
    titel: "Gesundheit und Sonstiges",
    satz: "Verletzungen, Einschränkungen, Vorlieben, Ausrüstung, dein Alltag — alles, was dein Coach wissen sollte.",
  },
  {
    id: "plan",
    titel: "Bestehender Plan",
    satz: "Trainierst du schon nach einem Plan? Dann führt dein Coach ihn weiter, statt von vorn zu beginnen.",
  },
  {
    id: "abschluss",
    titel: "Das habe ich verstanden",
    satz: "Prüfe, was dein Coach über dich weiss — dann geht es los.",
  },
] as const;

export type SchrittId = (typeof SCHRITTE)[number]["id"];

export const ERSTER_SCHRITT: SchrittId = SCHRITTE[0].id;
export const LETZTER_SCHRITT: SchrittId = SCHRITTE[SCHRITTE.length - 1].id;

export function istSchrittId(v: unknown): v is SchrittId {
  return typeof v === "string" && SCHRITTE.some((s) => s.id === v);
}

export function schrittIndex(id: SchrittId): number {
  return SCHRITTE.findIndex((s) => s.id === id);
}

export function schrittInfo(id: SchrittId) {
  return SCHRITTE[schrittIndex(id)];
}

/**
 * Der Schritt, der nach dem zuletzt ABGESCHLOSSENEN kommt.
 *
 * null oder ein unbekannter Wert (Altbestand, Tippfehler) heisst: von vorn.
 * Nach dem letzten Schritt bleibt es der letzte — er hat keinen Nachfolger,
 * sein Abschluss setzt das Flag (lib/einrichtenActions.ts).
 */
export function naechsterSchritt(letzterAbgeschlossen: string | null | undefined): SchrittId {
  if (!istSchrittId(letzterAbgeschlossen)) return ERSTER_SCHRITT;
  const i = schrittIndex(letzterAbgeschlossen);
  return SCHRITTE[Math.min(i + 1, SCHRITTE.length - 1)].id;
}

export function vorherigerSchritt(id: SchrittId): SchrittId | null {
  const i = schrittIndex(id);
  return i > 0 ? SCHRITTE[i - 1].id : null;
}

/**
 * Welcher Schritt angezeigt wird, wenn der Athlet ?schritt=… mitgibt.
 *
 * Zurueck zu einem bereits erledigten Schritt ist erlaubt (Angabe
 * korrigieren). Nach vorn springen ueber den naechsten offenen hinaus nicht —
 * sonst liesse sich per Adresse der Abschluss erreichen, ohne dass Sportart
 * oder Ziel je gefragt wurden. Genau die Luecke, die das Chat-Onboarding
 * hatte (introCompleted nach Frage 3 von 11).
 */
export function aktuellerSchritt(gespeichert: string | null | undefined, gewuenscht: string | null | undefined): SchrittId {
  const naechster = naechsterSchritt(gespeichert);
  if (istSchrittId(gewuenscht) && schrittIndex(gewuenscht) <= schrittIndex(naechster)) return gewuenscht;
  return naechster;
}

/**
 * Was beim Weiterklicken gespeichert wird: nur Fortschritt, nie Rueckschritt.
 * Wer von Schritt 7 zu Schritt 3 zurueckgeht und dort "Weiter" drueckt,
 * verliert nicht die Schritte 4 bis 7.
 */
export function neuerStand(gespeichert: string | null | undefined, erledigt: SchrittId): SchrittId {
  if (istSchrittId(gespeichert) && schrittIndex(gespeichert) >= schrittIndex(erledigt)) return gespeichert;
  return erledigt;
}

/**
 * Der Trichter auf /admin: wie weit ein Konto in der Einrichtung gekommen ist.
 * "Schritt 4 von 10 erledigt" — die Zahl, an der man vor dem Oeffnen der
 * Registrierung sieht, wo Fremde aussteigen (AUFTRAG-ONBOARDING, Abschnitt 5).
 */
export function einrichtungsStand(gespeichert: string | null | undefined): string {
  if (!istSchrittId(gespeichert)) return "noch nicht begonnen";
  return `Schritt ${schrittIndex(gespeichert) + 1} von ${SCHRITTE.length} erledigt`;
}

/** Ist ein Schritt laut gespeichertem Stand schon erledigt? */
export function schrittErledigt(gespeichert: string | null | undefined, id: SchrittId): boolean {
  return istSchrittId(gespeichert) && schrittIndex(gespeichert) >= schrittIndex(id);
}

// ── SCHRITT 4: ERFAHRUNG ─────────────────────────────────────────────────────
//
// Nicht nach dem Level fragen, sondern nach Fakten — und daraus rechnen
// (lib/levelRule.ts). Die Optionen sind Bereiche, gespeichert wird ein
// repraesentativer Wert: die Regel kennt Schwellen (unter 1 Jahr, unter 2
// Einheiten, unter 5 km), keine exakten Zahlen.

export const ERFAHRUNG_JAHRE = [
  { id: "0", label: "Fange gerade erst an", jahre: 0 },
  { id: "1", label: "Seit etwa einem Jahr", jahre: 1 },
  { id: "3", label: "2 bis 4 Jahre", jahre: 3 },
  { id: "7", label: "5 bis 10 Jahre", jahre: 7 },
  { id: "12", label: "Über 10 Jahre", jahre: 12 },
] as const;

/**
 * Steigt er gerade nach einer langen Pause wieder ein? Ab 12 Wochen beginnt mit der
 * Einrichtung eine Fundamentphase der Art "wiedereinstieg" (lib/fundament.ts,
 * Entscheid 2 vom 11.11.2026). Eine kuerzere Pause vor dem Konto sehen die Daten nicht.
 */
export const PAUSE_OPTIONEN = [
  { id: "0", label: "Nein, ich trainiere durchgehend", wochen: 0 },
  { id: "16", label: "Ja, nach 3 bis 6 Monaten", wochen: 16 },
  { id: "39", label: "Ja, nach 6 bis 12 Monaten", wochen: 39 },
  { id: "60", label: "Ja, nach mehr als einem Jahr", wochen: 60 },
] as const;

export const EINHEITEN_PRO_WOCHE = [
  { id: "1", label: "Eine oder weniger", wert: 1 },
  { id: "2", label: "Zwei", wert: 2 },
  { id: "3.5", label: "Drei bis vier", wert: 3.5 },
  { id: "5", label: "Fünf oder mehr", wert: 5 },
] as const;

/**
 * Laengste Distanz, die sicher geht — sportabhaengig. Fuer Sportarten ohne
 * Distanzbegriff (Motocross, Ski, Fitness) entfaellt die Frage; die Regel
 * rechnet dann ohne longestKm.
 */
export function distanzOptionenFuer(sport: string | null | undefined): { id: string; label: string; km: number }[] {
  if (sport === "radsport" || sport === "mtb") {
    return [
      { id: "15", label: "Bis 20 km", km: 15 },
      { id: "40", label: "Etwa 40 km", km: 40 },
      { id: "70", label: "60 bis 80 km", km: 70 },
      { id: "100", label: "Um 100 km", km: 100 },
      { id: "150", label: "Mehr als 120 km", km: 150 },
    ];
  }
  if (sport === "laufsport" || sport === "triathlon" || sport === "hyrox" || sport === "fussball") {
    return [
      { id: "3", label: "Bis 3 km", km: 3 },
      { id: "5", label: "Etwa 5 km", km: 5 },
      { id: "10", label: "Etwa 10 km", km: 10 },
      { id: "15", label: "12 bis 18 km", km: 15 },
      { id: "21", label: "Halbmarathon", km: 21 },
      { id: "30", label: "Mehr als 25 km", km: 30 },
    ];
  }
  return [];
}

/**
 * Nebensaetze hinter "weil" aufzaehlen: Komma, und ein "und" vor dem letzten.
 * Folgt ein Satz mit "du" auf einen mit "du", faellt das zweite "du" weg
 * ("weil du A trainierst, auf B kommst und C … sind"); ein Satz mit eigenem
 * Subjekt behaelt es. Vorher: "weil du A und du B und C".
 */
export function weilAufzaehlung(saetze: readonly string[]): string {
  const teile = saetze.map((t, i) => (i > 0 && t.startsWith("du ") && saetze[i - 1].startsWith("du ") ? t.slice(3) : t));
  if (teile.length <= 1) return teile.join("");
  return `${teile.slice(0, -1).join(", ")} und ${teile[teile.length - 1]}`;
}

/**
 * Der Satz zur Einstufung, wie er dem Athleten angezeigt wird.
 *
 * lib/levelRule.ts liefert eine Begruendung fuer den COACH (erste Person,
 * transliterierte Umlaute fuer den Prompt). Hier spricht die App, und sie
 * sagt "wir" — die Einstufung ist eine Regel, kein Urteil einer Person.
 */
export function levelSatz(level: Level, e: LevelEingaben): string {
  if (level === "elite") {
    return "Wir führen dich als Elite — du trainierst nach Laktatwerten aus einem Stufentest. Das ist die Steuerung, die für diese Stufe vorgesehen ist.";
  }
  if (level === "einsteiger") {
    // Nebensaetze, denn sie stehen hinter "weil" — bis zum 01.12.2026 standen hier
    // Hauptsaetze ("weil du trainierst seit …"), und jeder Neue las den Fehler.
    const gruende: string[] = [];
    if (e.jahre != null && e.jahre < 1) gruende.push("du seit weniger als einem Jahr regelmässig trainierst");
    if (e.einheitenProWoche != null && e.einheitenProWoche < 2) gruende.push("du auf unter zwei Einheiten pro Woche kommst");
    if (e.longestKm != null && e.longestKm < 5) gruende.push("längere Strecken als 5 km noch neu für dich sind");
    const weil = gruende.length > 0 ? `, weil ${weilAufzaehlung(gruende)}` : "";
    return `Wir führen dich als Einsteiger${weil}. Das heisst: eine gleichmässige Steigerung mit lockeren Einheiten und ab und zu einem Tempo, und Steuerung nach Gefühl statt nach Pace.`;
  }
  if (e.jahre != null && e.jahre >= 1 && (e.pauseWochen ?? 0) >= FUNDAMENT_PAUSE_WOCHEN) {
    return `Wir führen dich als Amateur — ${e.jahre >= 10 ? "über 10 Jahre Training zählen" : e.jahre === 1 ? "1 Jahr Training zählt" : `${e.jahre} Jahre Training zählen`}. Nach der Pause beginnst du mit einer Fundamentphase: zwei Wochen locker, dann eine Schwelleneinheit pro Woche und ein ruhiger Aufbau, bis du wieder sicher im Training stehst. Danach gilt das normale Training.`;
  }
  const belege: string[] = [];
  if (e.jahre != null && e.jahre >= 1) belege.push(e.jahre >= 10 ? "über 10 Jahre regelmässiges Training" : `${e.jahre} ${e.jahre === 1 ? "Jahr" : "Jahre"} regelmässiges Training`);
  if (e.longestKm != null && e.longestKm >= 5) belege.push(`${e.longestKm} km schaffst du sicher`);
  if (e.einheitenProWoche != null && e.einheitenProWoche >= 2) belege.push(`rund ${e.einheitenProWoche} Einheiten pro Woche`);
  return belege.length > 0
    ? `Wir führen dich als Amateur — ${belege.join(", ")}. Damit bekommst du gezielte harte Einheiten und Steuerung nach Puls und Pace statt nur nach Gefühl.`
    : "Wir führen dich als Amateur. Das ist die Vorgabe, solange nichts für Einsteiger spricht.";
}

// ── SCHRITT 5: ZIEL ──────────────────────────────────────────────────────────

export const ZIEL_ARTEN = [
  { id: "wettkampf", label: "Ein Wettkampf", vorlage: "" },
  // Die Vorlage der Bestzeit kommt je Sportart aus lib/sportBeispiele.ts (SchrittZiel).
  { id: "bestzeit", label: "Eine Bestzeit", vorlage: "" },
  { id: "fitter", label: "Fitter werden", vorlage: "Fitter werden, kein Wettkampf" },
  { id: "anderes", label: "Etwas anderes", vorlage: "" },
] as const;

export type WettkampfEingabe = { name: string; date: string; priority: string; note?: string };

/**
 * Prueft eine Wettkampf-Eingabe, bevor sie eine Zeile wird. Datum als
 * ISO-Tag, nicht in der Vergangenheit — ein vergangener Termin steuert
 * keinen Aufbau mehr, dafuer gibt es den Rueckblick.
 */
export function pruefeWettkampfEingabe(
  e: WettkampfEingabe,
  heute: string,
): { ok: true; wert: { name: string; date: string; priority: "A" | "B" | "C"; note?: string } } | { ok: false; text: string } {
  const name = e.name.trim();
  if (name.length < 2) return { ok: false, text: "Wie heisst der Wettkampf?" };
  if (name.length > 120) return { ok: false, text: "Der Name ist zu lang." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date) || Number.isNaN(Date.parse(`${e.date}T00:00:00Z`))) {
    return { ok: false, text: "Wann findet er statt? Bitte ein Datum wählen." };
  }
  if (e.date < heute) return { ok: false, text: "Das Datum liegt in der Vergangenheit." };
  const priority = (["A", "B", "C"] as const).find((p) => p === e.priority);
  if (!priority) return { ok: false, text: "Wie wichtig ist er dir? A, B oder C." };
  const note = e.note?.trim();
  return { ok: true, wert: { name, date: e.date, priority, ...(note ? { note: note.slice(0, 300) } : {}) } };
}

// ── SCHRITT 6: ZEIT ──────────────────────────────────────────────────────────
//
// Die Wochenstunden sind Bereiche, gespeichert wird ein Wert aus der Mitte —
// der Coach liest weeklyGoalHours als Budget, keine Kommastelle entscheidet
// dort etwas. 0 heisst "der Coach bestimmt" (lib/repo.ts: null waere "nie
// gefragt", und das kommt hier nicht vor).

// "Bis 3 Stunden" seit dem 01.12.2026: ein Einsteiger mit zwei Laeufen pro Woche
// fand sich nicht. 2.5 h liegt in derselben Zeile des Mindestkatalogs wie 4 h
// ("unter 6 h"), und die Umfang-Grenze endet am Wochenziel — beides gewollt.
export const STUNDEN_OPTIONEN = [
  { id: "2.5", label: "Bis 3 Stunden" },
  { id: "4", label: "3 bis 5 Stunden" },
  { id: "6.5", label: "5 bis 8 Stunden" },
  { id: "10", label: "8 bis 12 Stunden" },
  { id: "14", label: "Mehr als 12 Stunden" },
  { id: "0", label: "Bestimm du das" },
] as const;

/** Welche Option zu einem gespeicherten Wert gehoert — fuer die Anzeige beim Zurueckkommen. */
export function stundenOptionFuer(wert: number | null | undefined): string | null {
  if (wert == null) return null;
  if (wert <= 0) return "0";
  let beste: (typeof STUNDEN_OPTIONEN)[number] = STUNDEN_OPTIONEN[0];
  let abstand = Infinity;
  for (const o of STUNDEN_OPTIONEN) {
    const z = Number(o.id);
    if (z <= 0) continue;
    const d = Math.abs(z - wert);
    if (d < abstand) {
      abstand = d;
      beste = o;
    }
  }
  return beste.id;
}

/** Spiegel von WOCHENTAGE in db/schema.ts — ohne Laufzeit-Import, damit dieses Modul rein bleibt. */
export const TAGE = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"] as const;
export const TAG_NAMEN: Record<Wochentag, string> = {
  Mo: "Montag",
  Di: "Dienstag",
  Mi: "Mittwoch",
  Do: "Donnerstag",
  Fr: "Freitag",
  Sa: "Samstag",
  So: "Sonntag",
};

/** Ein Tag im Raster des Schritts "Zeit". */
export type RasterTag = { tag: Wochentag; art: "frei" | "ruhe" | "fix"; hinweis?: string };

/**
 * Das Raster aus einem bestehenden Skelett — nur Ruhetage und feste Termine
 * sind hier bedienbar; was der Coach im Gespraech als Rolle gesetzt hat
 * (Schluesseleinheit, Grundlage, Athletik), bleibt unangetastet und gilt als
 * "frei" im Sinne dieses Rasters.
 */
export function rasterAusSkelett(s: TrainingSkeleton | null | undefined): RasterTag[] {
  return TAGE.map((tag) => {
    const e = s?.eintraege.find((x) => x.tag === tag && !x.slot && (x.rolle === "ruhe" || x.rolle === "fix"));
    if (!e) return { tag, art: "frei" };
    return { tag, art: e.rolle === "ruhe" ? "ruhe" : "fix", ...(e.hinweis ? { hinweis: e.hinweis } : {}) };
  });
}

/**
 * Was aus dem Raster ins Skelett geschrieben wird: Patch-Eintraege fuer
 * Ruhetage und feste Termine, und die Tage, an denen ein frueherer Eintrag
 * dieser beiden Rollen entfaellt. Andere Rollen bleiben, weil das Raster sie
 * gar nicht kennt.
 */
export function skelettPatchAusRaster(
  raster: RasterTag[],
  alt: TrainingSkeleton | null | undefined,
): { patch: SkelettEintrag[]; entfernen: { tag: Wochentag }[]; wortlaut: string } {
  const patch: SkelettEintrag[] = [];
  const entfernen: { tag: Wochentag }[] = [];
  const saetze: string[] = [];
  for (const r of raster) {
    if (!TAGE.includes(r.tag)) continue;
    const hinweis = r.hinweis?.trim().slice(0, 120);
    if (r.art === "ruhe") {
      patch.push({ tag: r.tag, rolle: "ruhe" });
      saetze.push(`${TAG_NAMEN[r.tag]} Ruhetag`);
    } else if (r.art === "fix") {
      patch.push({ tag: r.tag, rolle: "fix", ...(hinweis ? { hinweis } : {}) });
      saetze.push(`${TAG_NAMEN[r.tag]} fest${hinweis ? ` (${hinweis})` : ""}`);
    } else {
      const vorher = alt?.eintraege.find((x) => x.tag === r.tag && !x.slot && (x.rolle === "ruhe" || x.rolle === "fix"));
      if (vorher) entfernen.push({ tag: r.tag });
    }
  }
  return { patch, entfernen, wortlaut: saetze.join(", ") };
}

// ── SCHRITT 3: SPORT — VORBELEGUNG AUS DER HISTORIE ─────────────────────────

/**
 * Die haeufigste Sportart der Historie als Vorschlag — mit Anteil, damit die
 * Seite sagen kann "laut deiner Uhr" statt stillschweigend vorzuwaehlen.
 * Nur run/ride sind eindeutig; "swim" allein reicht nicht fuer Triathlon,
 * "other" sagt nichts.
 */
export function sportVorschlag(buckets: string[]): { sport: "laufsport" | "radsport"; anteil: number; anzahl: number } | null {
  if (buckets.length === 0) return null;
  const zaehl = { run: 0, ride: 0 };
  for (const b of buckets) {
    if (b === "run") zaehl.run++;
    else if (b === "ride") zaehl.ride++;
  }
  const beste = zaehl.run >= zaehl.ride ? ("laufsport" as const) : ("radsport" as const);
  const anzahl = beste === "laufsport" ? zaehl.run : zaehl.ride;
  if (anzahl < 3) return null;
  return { sport: beste, anteil: Math.round((anzahl / buckets.length) * 100), anzahl };
}
