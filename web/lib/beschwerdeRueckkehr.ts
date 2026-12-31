// Was nach einer Beschwerde noch gilt: Rueckfall und Abklaerung, die Sperrliste der Region, der
// Wiederaufbau in Stufen.
//
// ── DER ANLASS (Auftrag «Stabilisierung nach Audit», 22.12.2026, R-123 und R-124) ─
// Bis zum 23.12.2026 endete eine Beschwerde mit dem Abschluss: danach war alles wieder erlaubt, und
// der Code wusste nichts mehr von ihr. Kam dieselbe Stelle innert weniger Wochen zum zweiten Mal
// zurueck, zaehlte das niemand, und im Kraftblock standen weiter Spruenge. Der Wiedereinstieg ins
// Laufen war eine Woche «hoechstens 45 Minuten»; danach fuellte der Plan kurze Laeufe mit Gehen auf
// eine Zieldauer auf.
//
// ── DIE REGELN ──────────────────────────────────────────────────────────────
//   - RUECKFALL: dieselbe Region kommt innert 8 Wochen zum zweiten Mal zurueck. Dann gibt es in den
//     betroffenen Sportarten keine Intensitaet, bis eine Fachperson die Stelle angesehen hat. Der
//     Belastungstest gibt die Sportart weiter frei, die Intensitaet nicht mehr. Verstrichene Zeit
//     hebt das nicht auf.
//   - SPERRLISTE: je Region gesperrte Bausteine (Wade: Spruenge, Sprints, Tempo bergab), solange sie
//     offen ist und 6 Wochen nach «frei».
//   - WIEDERAUFBAU: gibt der Belastungstest eine Sportart mit Stossbelastung wieder frei, ist sie
//     durchgehend locker, und die laengste Einheit waechst im Wochenschritt (30, 40, 50, 60 Minuten).
//     Wer vor der Verletzung kuerzer lief, hoert bei seinem Stand von damals auf.
//   - WEG ZURUECK (R-162, 31.12.2026): der Umfang misst sich an dem, was er vor der Verletzung trainierte,
//     nicht am Schnitt der verletzten Wochen. Hier stehen die Tage dazu (`rueckwegNach`), gerechnet wird in
//     lib/wochenumfang.ts (`stufeNachVerletzung`).
//
// «Frei» heisst fuer den Wiederaufbau der Tag, an dem die Sportart wieder erlaubt ist (Stufe
// «locker»), fuer die Sperrliste der Abschluss. Vom Abschluss an gerechnet liefe der erste Lauf der
// zweiten Woche kuerzer als der letzte der ersten.
//
// Alles ist aus der gespeicherten Liste gerechnet, auch fuer Eintraege von vor diesem Tag. Was mit
// der Zeit aus der Liste faellt (die Abklaerung), steht zusaetzlich am Eintrag (abklaerungOffenSeit).
//
// Rein, ohne Datenbank.

import type { Beschwerde } from "@/db/schema";
import { bausteineDerRegion, type Baustein } from "./bausteinSperre";
import { gleicheStelle } from "./koerperRegion";
import type { SportFamilie } from "./sportFamilie";
import { STARTWERTE } from "./startwerte";
import { stossFamilien } from "./sportProfil";

const S = STARTWERTE.beschwerde;

function shift(iso: string, tage: number): string {
  return new Date(Date.parse(`${iso}T12:00:00Z`) + tage * 86_400_000).toISOString().slice(0, 10);
}
const tageZwischen = (von: string, bis: string): number => Math.round((Date.parse(`${bis}T12:00:00Z`) - Date.parse(`${von}T12:00:00Z`)) / 86_400_000);

// ── DIESELBE STELLE ─────────────────────────────────────────────────────────

/** Fuer den Vergleich zweier Ortsangaben: klein, ohne Akzente, ß als ss. */
function falte(s: string): string {
  return s
    .toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// Woerter, die keinen Ort unterscheiden ("linke Wade" und "Wade" sind dieselbe Stelle).
const ORT_FUELLWORT = /^(links|rechts|linke|linker|linkes|rechte|rechter|rechtes|li|re|der|die|das|am|im|an|in|beim|bei|und|oben|unten|aussen|innen|vorne|hinten|leicht|etwas)$/;

/** Die Wortstaemme eines Orts (die ersten vier Buchstaben jedes Worts, das ihn bezeichnet). */
function ortStaemme(ort: string): Set<string> {
  return new Set(
    falte(ort)
      .split(" ")
      .filter((w) => w.length >= 3 && !ORT_FUELLWORT.test(w))
      .map((w) => w.slice(0, 4)),
  );
}

/** Meinen zwei Ortsangaben dieselbe Stelle? "Wade" und "linke Wadenmuskulatur" ja, "Knie" und "Wade" nein. */
export function gleicherOrt(a: string, b: string): boolean {
  const fa = falte(a);
  const fb = falte(b);
  if (!fa || !fb) return false;
  if (fa === fb) return true;
  // Kennen wir beide Stellen, entscheidet die Tabelle; der Wortstamm nur, wo sie nichts sagt.
  const bekannt = gleicheStelle(a, b);
  if (bekannt != null) return bekannt;
  if (fa.includes(fb) || fb.includes(fa)) return true;
  const sb = ortStaemme(b);
  return [...ortStaemme(a)].some((s) => sb.has(s));
}

function seite(ort: string): "links" | "rechts" | null {
  const w = falte(ort).split(" ");
  const links = w.some((x) => /^(links|linke[rsn]?|li)$/.test(x));
  const rechts = w.some((x) => /^(rechts|rechte[rsn]?|re)$/.test(x));
  return links === rechts ? null : links ? "links" : "rechts";
}

/** Dieselbe Region fuer den Rueckfall: gleiche Stelle, und nicht ausdruecklich die andere Seite. */
export function gleicheRegion(a: string, b: string): boolean {
  if (!gleicherOrt(a, b)) return false;
  const sa = seite(a);
  const sb = seite(b);
  return !sa || !sb || sa === sb;
}

// ── RUECKFALL UND ABKLAERUNG ────────────────────────────────────────────────

/** Die Beschwerden dieser Region bis und mit dieser, aelteste zuerst. */
function kette(b: Beschwerde, liste: readonly Beschwerde[]): Beschwerde[] {
  return [...liste.filter((p) => p.id !== b.id && p.art === "schmerz" && p.ende != null && p.seit <= b.seit && gleicheRegion(p.ort, b.ort)), b].sort((x, y) =>
    x.seit < y.seit ? -1 : x.seit > y.seit ? 1 : 0,
  );
}

/**
 * Die Tage, an denen diese Stelle zurueckkam: aus «locker» wieder Pause, oder neu gemeldet innert
 * 8 Wochen nach dem letzten Abschluss. Bis und mit dieser Beschwerde, aelteste zuerst.
 */
export function rueckfallTage(b: Beschwerde, liste: readonly Beschwerde[]): string[] {
  if (b.art !== "schmerz") return [];
  const folge = kette(b, liste);
  const tage: string[] = [];
  folge.forEach((x, i) => {
    const davor = i > 0 ? folge[i - 1].ende : undefined;
    if (davor && tageZwischen(davor, x.seit) <= S.rueckfallFensterTage) tage.push(x.seit);
    x.verlauf.forEach((m, j) => {
      if (m.stufe === "pause" && x.verlauf[j - 1]?.stufe === "locker") tage.push(m.am);
    });
  });
  return tage.sort();
}

/** Der letzte Tag, an dem eine Abklaerung dieser Region bestaetigt wurde — sie gilt fuer die ganze Kette. */
function letzteAbklaerung(b: Beschwerde, liste: readonly Beschwerde[]): string | null {
  const tage = [b, ...liste].filter((p) => p.abgeklaertAm && (p.id === b.id || gleicheRegion(p.ort, b.ort))).map((p) => p.abgeklaertAm!);
  return tage.sort().at(-1) ?? null;
}

/**
 * Seit wann die Intensitaet auf eine Abklaerung wartet, oder null. Eine bestaetigte Abklaerung
 * setzt den Zaehler zurueck: der naechste Rueckfall ist wieder der erste.
 */
export function abklaerungOffenSeit(b: Beschwerde, liste: readonly Beschwerde[]): string | null {
  if (b.art !== "schmerz") return null;
  // Kam die Stelle spaeter noch einmal zurueck, traegt der juengste Eintrag die Bedingung.
  if (liste.some((p) => p.id !== b.id && p.art === "schmerz" && p.seit > b.seit && gleicheRegion(p.ort, b.ort))) return null;
  const geklaert = letzteAbklaerung(b, liste);
  for (const p of kette(b, liste)) if (p.abklaerungOffenSeit && (!geklaert || geklaert < p.abklaerungOffenSeit)) return p.abklaerungOffenSeit;
  const tage = rueckfallTage(b, liste).filter((t) => !geklaert || t > geklaert);
  const n = S.rueckfaelleBisAbklaerung;
  for (let i = n - 1; i < tage.length; i++) {
    if (tageZwischen(tage[i - (n - 1)], tage[i]) <= S.rueckfallFensterTage) return tage[i];
  }
  return null;
}

/**
 * Die Tage, an denen die Stelle zurueckkam und deretwegen die Abklaerung aussteht. Sie stehen in
 * jedem Text dazu: ohne sie erfand der Coach am 24.12.2026 eine neue Meldung, als ein Athlet nach
 * dem Grund fragte. Zuerst die beiden, die die Bedingung ausloesten, danach jeder weitere. [], wenn
 * die frueheren Eintraege nicht mehr in der Liste sind.
 */
export function abklaerungTage(b: Beschwerde, liste: readonly Beschwerde[]): string[] {
  const seit = abklaerungOffenSeit(b, liste);
  if (!seit) return [];
  const geklaert = letzteAbklaerung(b, liste);
  const tage = rueckfallTage(b, liste).filter((t) => (!geklaert || t > geklaert) && (t > seit || tageZwischen(t, seit) <= S.rueckfallFensterTage));
  return tage.filter((t) => t <= seit).length >= S.rueckfaelleBisAbklaerung ? tage : [];
}

/** Die Sportarten der Stelle — nennt der Eintrag keine, die der frueheren Beschwerden dieser Region. */
export function betroffeneSportarten(b: Beschwerde, liste: readonly Beschwerde[]): SportFamilie[] {
  if (b.sportarten.length > 0) return b.sportarten as SportFamilie[];
  return [...new Set(kette(b, liste).flatMap((p) => p.sportarten as SportFamilie[]))];
}

// ── WIEDERAUFBAU ────────────────────────────────────────────────────────────

/** Sportarten, bei denen jeder Schritt ein Aufprall ist. */
export const STOSS_FAMILIEN: ReadonlySet<SportFamilie> = stossFamilien();

export type Aufbau = {
  /** Der Tag, an dem die Sportart wieder erlaubt war. */
  ab: string;
  /** Die laengste erlaubte Einheit je Woche, in Minuten. */
  stufenMin: number[];
  /** Ab diesem Tag gilt keine Stufe mehr. */
  bis: string;
};

/**
 * Der Stufenplan einer Beschwerde, deren Sportart wieder erlaubt ist, oder null. Er gehoert zur
 * Stufe «locker» und laeuft nach dem Abschluss weiter (der Abschluss laesst Stufe und Datum stehen).
 */
export function aufbauAus(b: Beschwerde): Aufbau | null {
  if (b.art !== "schmerz" || b.stufe !== "locker") return null;
  const basis: readonly number[] = S.wiederaufbauStufenMin;
  const vorher = b.laengsteVorherMin != null && b.laengsteVorherMin > 0 ? Math.max(S.kuerzesteStufeMin, Math.round(b.laengsteVorherMin)) : null;
  // Nie laenger als vor der Verletzung: wer hoechstens 45 Minuten lief, ist nach 30, 40, 45 zurueck.
  const stufenMin = vorher == null || vorher >= basis[basis.length - 1] ? [...basis] : [...basis.filter((s) => s < vorher), vorher];
  return { ab: b.stufeSeit, stufenMin, bis: shift(b.stufeSeit, stufenMin.length * 7) };
}

/** Wie lang eine Einheit an diesem Tag hoechstens sein darf, oder null nach der letzten Stufe. */
export function aufbauMin(a: Aufbau, tag: string): number | null {
  const woche = Math.max(0, Math.floor(tageZwischen(a.ab, tag) / 7));
  return a.stufenMin[woche] ?? null;
}

// ── DER WEG ZURUECK IM UMFANG ───────────────────────────────────────────────

type Einschraenkung = { b: Beschwerde; von: string; bis: string | null };

/** Durfte er wegen dieser Beschwerde nicht oder nur locker trainieren? Vom ersten solchen Tag bis zum Abschluss, null solange sie offen ist. */
function einschraenkung(b: Beschwerde): Einschraenkung | null {
  if (b.art !== "schmerz") return null;
  const jetzt = b.stufe !== "beobachten";
  const erste = b.verlauf.find((m) => m.stufe === "pause" || m.stufe === "locker")?.am ?? (jetzt ? b.stufeSeit : null);
  return erste ? { b, von: erste, bis: b.ende ?? (jetzt ? null : b.stufeSeit) } : null;
}

/** Der Tag, ab dem der Umfang zurueckkommt, und die Tage, vor denen er noch ohne diese Verletzung trainierte. */
export type Rueckweg = { ab: string; davor: string[] };

/**
 * Der Weg zurueck nach der letzten Verletzung, oder null, wenn keiner ansteht. Ohne `familie` geht es um
 * den ganzen Umfang: er beginnt, wenn keine Beschwerde mehr etwas einschraenkt. Mit `familie` geht es um
 * diese Sportart: sie beginnt an dem Tag, an dem sie wieder erlaubt ist, wie der Wiederaufbau oben.
 *
 * Kommt innert 8 Wochen die naechste Verletzung (dieselbe Stelle oder eine andere), gehoeren beide zusammen:
 * dazwischen war er noch nicht zurueck, und «davor» heisst vor der ersten. Wie viel es damals war, weiss der
 * Aufrufer: es zaehlt der hoechste Schnitt vor einem dieser Tage.
 */
export function rueckwegNach(liste: readonly Beschwerde[], familie: SportFamilie | null = null): Rueckweg | null {
  const alle = liste
    .filter((b) => familie == null || betroffeneSportarten(b, liste).includes(familie))
    .flatMap((b) => einschraenkung(b) ?? [])
    .sort((x, y) => (x.von < y.von ? -1 : x.von > y.von ? 1 : 0));
  const enden = familie == null ? alle.map((x) => x.bis) : alle.filter((x) => x.b.stufe === "locker" || x.bis == null).map((x) => aufbauAus(x.b)?.ab ?? null);
  if (enden.length === 0 || enden.includes(null)) return null;
  const ab = (enden as string[]).reduce((a, b) => (a > b ? a : b));

  // Rueckwaerts von der juengsten: was hoechstens acht Wochen vor dem Beginn der naechsten endete, gehoert dazu.
  const kettenglieder = [alle[alle.length - 1]];
  let frueh = kettenglieder[0].von;
  for (let i = alle.length - 2; i >= 0; i--) {
    const x = alle[i];
    if (x.bis != null && tageZwischen(x.bis, frueh) > S.rueckfallFensterTage) continue;
    kettenglieder.push(x);
    frueh = x.von;
  }
  // Meldete er es erst nach ein paar ruhigeren Wochen, zaehlt auch der Tag, an dem es begann. Was laenger
  // zurueckliegt («seit drei Jahren»), sagt nichts mehr darueber, was er vor der Pause trainierte.
  const zuAlt = shift(ab, -7 * STARTWERTE.umfang.davorHoechstensWochen);
  return { ab, davor: [...new Set(kettenglieder.flatMap((x) => [x.b.seit, x.von]))].filter((t) => t >= zuAlt).sort() };
}

// ── SPERRLISTE ──────────────────────────────────────────────────────────────

export type BausteinSperre = {
  id: string;
  ort: string;
  bausteine: ReadonlySet<Baustein>;
  /** Die Sportarten, die die Stelle belastet; Kraft gehoert immer dazu. */
  sportarten: SportFamilie[];
  /** Ab diesem Tag wieder erlaubt; null, solange die Beschwerde offen ist. */
  bis: string | null;
};

/** Die gesperrten Bausteine dieser Beschwerde heute — null, wenn sie nichts (mehr) sperrt. */
export function bausteinSperreAus(b: Beschwerde, liste: readonly Beschwerde[], heute: string): BausteinSperre | null {
  if (b.art !== "schmerz") return null;
  const bausteine = bausteineDerRegion(b.ort);
  if (bausteine.size === 0) return null;
  // Wer eine Stelle nur beobachtet, hat nichts gesperrt — ausser sie kommt zurueck.
  const gesperrt = b.stufe !== "beobachten" || b.verlauf.some((m) => m.stufe === "pause" || m.stufe === "locker") || rueckfallTage(b, liste).length > 0;
  if (!gesperrt) return null;
  const basis = { id: b.id, ort: b.ort, bausteine, sportarten: betroffeneSportarten(b, liste) };
  if (!b.ende) return { ...basis, bis: null };
  const bis = shift(b.ende, S.sperrlisteTage);
  return bis > heute ? { ...basis, bis } : null;
}
