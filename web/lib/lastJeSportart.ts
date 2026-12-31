// Die Last je Sportart: wie viel eine Woche in EINER Sportart mit Stossbelastung tragen darf (R-128).
//
// ── DER ANLASS (R-128, Auftrag «Stabilisierung nach Audit», 22.12.2026) ─────
// Die Grenze fuer den Wochenumfang (lib/wochenumfang.ts) zaehlt alle Minuten zusammen. Wer weniger
// Rad faehrt und dafuer mehr laeuft, bleibt darunter — fuer Sehnen und Knochen ist es trotzdem ein
// Sprung. So stiegen die Laufkilometer ueber Wochen um rund die Haelfte, ohne dass etwas anschlug.
//
// Die Regel: fuer jede Sportart mit Stossbelastung (STOSS_FAMILIEN) zaehlen ihre eigenen Minuten,
// hoechstens zehn Prozent ueber dem Schnitt seiner letzten normalen Wochen. Nie werden Sportarten
// zusammengezaehlt, und Minuten statt Kilometer, weil eine Planzeile ihre Dauer kennt und ihre
// Strecke nicht.
//
// ── WAS DAZUKOMMT, WEIL ZEHN PROZENT VON WENIG FAST NICHTS SIND ─────────────
// Bei 40 Minuten Laufen je Woche waeren zehn Prozent vier Minuten. Deshalb drei Startwerte
// (STARTWERTE.lastJeSportart): je Woche gehen immer 15 Minuten mehr; bis 90 Minuten je Woche,
// dreimal eine lockere halbe Stunde, gibt es keine Grenze; und wer nach Wochen ohne Laufen
// zurueckkommt, darf bei 60 % seines Schnitts von davor beginnen, wie nach jeder Pause (R-07). Die
// Zehn-Prozent-Regel selbst ist schwach belegt (Trainingsgrundlagen 5.4.1): sie ist ein Gelaender.
// Die einzelne zu lange Einheit haelt lib/gelaendeRegeln.ts auf, der besser belegte Schutz.
//
// ── NACH EINER VERLETZUNG (R-162, Fynn, 31.12.2026) ─────────────────────────
// Bis dahin war die Sportart im Wiederaufbau und acht Wochen danach ausgenommen: der Stufenplan sagte, wie
// lang EIN Lauf hoechstens ist, aber niemand, wie viel eine Woche. Jetzt hat sie ihren eigenen Weg zurueck,
// ab der Woche, in der sie wieder erlaubt ist: 60 % der Minuten von davor, und nach jeder Woche, in der er
// seine Stufe schafft, zehn Prozent oder 15 Minuten mehr. Bis er wieder dort ist, gilt nur dieser Weg, auch
// wenn der Schnitt mehr hergaebe: nach einer kurzen Verletzung enthaelt der noch die gesunden Wochen. Wer
// davor hoechstens 90 Minuten machte, braucht keinen (Sockel).
//
// Zum Schnitt zaehlen dieselben Wochen wie beim ganzen Wochenumfang (lib/wochenumfang.ts, NORMALE
// WOCHEN) — auch mit null Laufminuten: wer drei Wochen nur Rad fuhr, hat drei Wochen lang nicht
// gelaufen. Ferien, Lager, Entlastungs-, Krankheits- und Ausfallwochen zaehlen nicht, und nach einer
// Krankheit kommt auch das Laufen in denselben Stufen zurueck. Mit weniger als zwei Wochen gibt es
// keine Grenze.
//
// ── WAS WEICHT ──────────────────────────────────────────────────────────────
// Zuerst der Umfang (lockere Einheit, lange Einheit), dann die Dichte, zuletzt die Intensitaet.
// Steht eine Woche allein durch Trainiertes, Termine und Vereinbartes darueber (Vereinstraining),
// ist es ein Hinweis: kein zweiter Versuch kann es aendern.
//
// Reine Rechnung, ohne Datenbank.

import { familienDerZeile, istSchonendeZeile } from "./beschwerden";
import { STOSS_FAMILIEN } from "./beschwerdeRueckkehr";
import { standDerWoche, type BestaetigteWoche } from "./bestaetigteWoche";
import type { Rueckkehr } from "./krankheit";
import { aufDauer, nimmUmfang } from "./kuerzen";
import { istLastfrei, istLastfreiTitel } from "./lastfrei";
import type { SportFamilie } from "./sportFamilie";
import { disziplinDerEinheit } from "./sportreihe";
import { STARTWERTE } from "./startwerte";
import { shiftIsoDate, wochenMontag } from "./time";
import {
  aufzeichnungsTage,
  bezugsMontag,
  imAufbau,
  minutenImAufbau,
  SCHNITT_WOCHEN,
  schnittUeber,
  schritteBis,
  stufeNachVerletzung,
  UMFANG_SPIEL_MIN,
  umfangsVerstoesse,
  vergangeneMinutenJeTag,
  WIEDEREINSTIEG_START_ANTEIL,
  wochenSchnitt,
  type UmfangEinheit,
  type UmfangKontext,
  type UmfangPlanZeile,
  type WegZurueck,
  type WochenSchnitt,
} from "./wochenumfang";
import { profilDerStossFamilie, steigerungAnteilDerFamilie } from "./sportProfil";

const S = STARTWERTE.lastJeSportart;

/** «210 Min Laufen» — fuer jede Sportart mit Stossbelastung das Wort, mit dem man sie zaehlt. */
export function stossWort(familie: SportFamilie): string {
  const p = profilDerStossFamilie(familie);
  return p ? (p.uebertragbarkeit.disziplinen[0]?.name ?? p.name) : familie;
}

export type LastPlanZeile = UmfangPlanZeile & { detail?: string | null; watchSport?: string | null };

/** Die Minuten EINER Sportart: bis heute je Tag, und ihr Schnitt vor einer Woche. */
export type SportLast = {
  familie: SportFamilie;
  proTag: ReadonlyMap<string, number>;
  schnittVor: (montag: string) => WochenSchnitt;
  /** Wochen, in denen eine andere Regel gilt (Lager, Rennserie). */
  ausgenommenAm?: (montag: string) => boolean;
  /** Der Weg zurueck in dieser Sportart nach einer Verletzung (Dateikopf). */
  nachVerletzung?: WegZurueck | null;
  /** Die Stufen nach einer Krankheit (lib/krankheit.ts). */
  rueckkehr?: readonly Rueckkehr[];
  /** Was die Woche in dieser Sportart traegt, wenn er sie nach der Rueckfrage so wollte (lib/bestaetigteWoche.ts), sonst null. */
  bestaetigt?: (montag: string) => number | null;
};
export type LastJeSportart = { hauptsport: string | null; sportarten: SportLast[] };

/** Die Sportarten einer Planzeile. Hyrox mischt Laufen mit Stationen: seine Laufminuten kennt niemand, auch die Uhr nicht. */
function sportartenDerZeile(z: LastPlanZeile, hauptsport: string | null): Set<SportFamilie> {
  if (z.sessionTyp === "ruhe" || z.outcome === "ausgefallen" || istLastfreiTitel(z.title) || istSchonendeZeile(z)) return new Set();
  // Ein Wettkampf ist das Ziel der Vorbereitung, kein Trainingsumfang: seine Woche regelt der Taper.
  if (z.sessionTyp === "wettkampf" || /hyrox/i.test(z.title)) return new Set();
  return familienDerZeile(z, hauptsport).familien;
}

/** Die Minuten dieser Sportart in einer Planzeile. Traegt sie zwei Sportarten («Rad + Lauf»), zaehlt ihr Anteil. */
export function minutenDerSportart(z: LastPlanZeile, familie: SportFamilie, hauptsport: string | null): number {
  const familien = sportartenDerZeile(z, hauptsport);
  return familien.has(familie) ? Math.round(Math.max(0, z.durationMin ?? 0) / familien.size) : 0;
}

const einmal = <T>(rechne: (montag: string) => T): ((montag: string) => T) => {
  const da = new Map<string, T>();
  return (montag) => {
    if (!da.has(montag)) da.set(montag, rechne(montag));
    return da.get(montag)!;
  };
};

/** Was der Athlet in jeder Sportart mit Stossbelastung bis heute gemacht hat. */
export function lastJeSportart(a: {
  einheiten: readonly UmfangEinheit[];
  vergangen: readonly LastPlanZeile[];
  heute: string;
  hauptsport: string | null;
  /** Wochen, die nicht zum Schnitt zaehlen (Trainingslager, Entlastungswoche). */
  ausserhalb?: (montag: string) => boolean;
  /** War er an diesem Tag krank oder erst im Wiedereinstieg? */
  krank?: (tag: string) => boolean;
  /** Bis dahin hat er trainiert, nur nicht alles aufgezeichnet (profile.fundament). */
  ohnePauseBis?: string | null;
  rueckkehr?: readonly Rueckkehr[];
  ausgenommenAm?: (montag: string, familie: SportFamilie) => boolean;
  /** Der Weg zurueck nach einer Verletzung in dieser Sportart; `schnittVor` ist ihr Schnitt vor einer Woche. */
  nachVerletzung?: (familie: SportFamilie, schnittVor: (montag: string) => number | null) => WegZurueck | null;
  /** Was ein neues Konto fuer diese Sportart nennt (lib/aufnahme.ts); gilt, solange die Aufzeichnungen keinen Schnitt hergeben. */
  genannt?: (familie: SportFamilie) => number | null;
  /** Die Woche, die er nach der Rueckfrage so wollte; null ohne sein Ja und im Aufbau nach einer Krankheit. */
  bestaetigteWoche?: (montag: string) => BestaetigteWoche | null;
}): LastJeSportart {
  const aufgezeichnet = aufzeichnungsTage(a.einheiten);
  // Dieselben Wochen wie fuer den ganzen Umfang. Je Woche einmal gerechnet: eine Pruefung fragt oft.
  const alles = vergangeneMinutenJeTag(a.einheiten, a.vergangen, a.heute);
  const gesamt = einmal((montag) => wochenSchnitt(alles, montag, { ausserhalb: a.ausserhalb, aufgezeichnet, krank: a.krank, ohnePauseBis: a.ohnePauseBis }));
  const sportarten: SportLast[] = [];
  for (const familie of STOSS_FAMILIEN) {
    const proTag = vergangeneMinutenJeTag(
      a.einheiten.filter((e) => !istLastfrei(e.type, e.title ?? "") && disziplinDerEinheit(e) === familie),
      // Ein Vereinstraining ohne Uhr ist trotzdem Training (wie beim Wochenumfang).
      a.vergangen.filter((z) => z.sessionTyp === "fix").map((z) => ({ ...z, durationMin: minutenDerSportart(z, familie, a.hauptsport) })),
      a.heute,
    );
    const schnittVor = einmal((montag) => {
      const s = schnittUeber(proTag, gesamt(montag));
      const genannt = s.minuten == null ? (a.genannt?.(familie) ?? null) : null;
      return genannt == null ? s : { ...s, minuten: genannt, quelle: "angabe" as const };
    });
    sportarten.push({
      familie,
      proTag,
      schnittVor,
      ausgenommenAm: a.ausgenommenAm ? (montag) => a.ausgenommenAm!(montag, familie) : undefined,
      nachVerletzung: a.nachVerletzung?.(familie, (montag) => schnittVor(montag).minuten) ?? null,
      rueckkehr: a.rueckkehr,
      bestaetigt: (montag) => {
        const w = a.bestaetigteWoche?.(montag);
        return w ? standDerWoche(w, w.jeSportart[stossWort(familie)] ?? 0, proTag, a.heute, (z) => minutenDerSportart(z, familie, a.hauptsport)) : null;
      },
    });
  }
  return { hauptsport: a.hauptsport, sportarten };
}

/**
 * Der Schnitt je Sportart, wie ihn die Analyse-Seite zeigt: dieselbe Zahl, an der die Grenze der
 * laufenden Woche haengt und die der Coach beim Kuerzen nennt. Ohne Sportarten, die er nicht macht.
 */
export function sportSchnitte(last: LastJeSportart | null | undefined, heute: string): { wort: string; minuten: number }[] {
  return (last?.sportarten ?? []).flatMap((s) => {
    const minuten = s.schnittVor(bezugsMontag(heute)).minuten;
    return minuten ? [{ wort: stossWort(s.familie), minuten }] : [];
  });
}

export type SportGrenze = {
  grenze: number;
  schnitt: number;
  grund: "schnitt" | "sockel" | "rueckkehr" | "verletzung" | "krankheit" | "bestaetigt";
  /** Hoechstens der Schnitt selbst (lib/wochenumfang.ts WochenGrenze). */
  ohneSteigerung?: boolean;
  /** Nur auf dem Weg zurueck nach einer Verletzung: die Minuten je Woche davor. */
  vorher?: number;
};

/**
 * So viele Minuten traegt eine Woche, die `schritte` Wochen nach dem Schnitt liegt (0: direkt nach einer
 * Ausfallwoche, noch ohne Steigerung). `davor`: sein bester Schnitt der letzten Monate.
 */
export function erlaubteSportMinuten(schnitt: number, schritte: number, davor = 0, anteil: number = S.steigerungAnteil): SportGrenze {
  const nachBeginn = Math.max(0, schritte - 1);
  const stufen: [SportGrenze["grund"], number][] = [
    ["schnitt", Math.max(schnitt * (1 + anteil) ** schritte, schnitt + S.mindestSchrittMin * schritte)],
    ["sockel", S.sockelMin + S.mindestSchrittMin * nachBeginn],
    ["rueckkehr", davor * S.rueckkehrAnteil * (1 + anteil) ** nachBeginn],
  ];
  const [grund, grenze] = stufen.reduce((a, b) => (b[1] > a[1] ? b : a));
  return { grenze: Math.round(grenze), schnitt, grund, ...(schritte === 0 ? { ohneSteigerung: true } : {}) };
}

/** Die Grenze dieser Sportart fuer die Woche ab `montag` — null ohne Schnitt oder wo eine andere Regel gilt. */
export function sportGrenzeFuer(montag: string, s: SportLast, heute: string): SportGrenze | null {
  if (s.ausgenommenAm?.(montag) === true) return null;
  const bezug = bezugsMontag(heute);
  const vor = montag >= bezug ? bezug : montag;
  const { minuten, ausfall } = s.schnittVor(vor);
  const anteil = steigerungAnteilDerFamilie(s.familie);
  const weg = (s.nachVerletzung?.vorher ?? 0) > S.sockelMin ? stufeNachVerletzung(montag, s.nachVerletzung, { heute, vergangenProTag: s.proTag }, (min) => Math.max(min * (1 + anteil), min + S.mindestSchrittMin)) : null;
  if (minuten == null && weg == null) return null;
  const schnitt = minuten ?? 0;
  let davor = 0;
  for (let i = 1; i <= S.rueckkehrWochen - SCHNITT_WOCHEN; i++) davor = Math.max(davor, s.schnittVor(shiftIsoDate(vor, -7 * i)).minuten ?? 0);
  let g = erlaubteSportMinuten(schnitt, schritteBis(montag, heute, { ausfall, rueckkehr: s.rueckkehr }), davor, anteil);
  // Bis er wieder so viel macht wie vor der Verletzung, gilt nur der Weg dorthin; danach bleibt ihm mindestens das.
  if (weg && (!weg.zurueck || weg.grenze > g.grenze)) g = { grenze: Math.max(weg.grenze, S.sockelMin), schnitt, grund: "verletzung", vorher: s.nachVerletzung!.vorher };
  // Nach einer Krankheit dieselben Stufen wie der ganze Umfang; bis zum Sockel haelt die Grenze der Woche allein.
  const stufe = minutenImAufbau(montag, { heute, vergangenProTag: s.proTag, rueckkehr: s.rueckkehr }, schnitt);
  if (stufe != null && stufe < g.grenze) return { grenze: Math.min(g.grenze, Math.max(stufe, S.sockelMin)), schnitt, grund: "krankheit" };
  const seine = s.bestaetigt?.(montag);
  return seine != null && seine > g.grenze ? { grenze: seine, schnitt, grund: "bestaetigt" } : g;
}

/** Woher die Grenze kommt, in einem Halbsatz. */
export function sportHerkunft(g: SportGrenze, familie: SportFamilie): string {
  const wort = stossWort(familie);
  if (g.grund === "verletzung")
    return `vor der Verletzung waren es ${g.vorher} Min ${wort} je Woche; danach beginnt er bei rund ${Math.round(WIEDEREINSTIEG_START_ANTEIL * 100)} % davon, und nach jeder Woche, die er schafft, kommen ${Math.round(steigerungAnteilDerFamilie(familie) * 100)} % oder ${S.mindestSchrittMin} Min dazu`;
  const war = `im Schnitt seiner letzten normalen Wochen waren es ${g.schnitt} Min ${wort} je Woche`;
  if (g.grund === "krankheit") return `${war}; nach der Krankheit kommt auch das in Stufen zurueck`;
  if (g.grund === "bestaetigt") return `${war}; so viel hat er nach der Rueckfrage bestaetigt, deswegen wird nichts kuerzer`;
  if (g.grund === "sockel") return `${war}; bis ${S.sockelMin} Min, dreimal eine lockere halbe Stunde, geht ohne Aufbau`;
  if (g.grund === "rueckkehr") return `${war}; nach Wochen mit wenig ${wort} beginnt er bei rund ${Math.round(S.rueckkehrAnteil * 100)} % dessen, was davor war`;
  if (g.ohneSteigerung) return `${war}; noch ohne Steigerung, weil die Woche davor deutlich unter dem Schnitt lag`;
  return `${war}, dazu kommen je Woche hoechstens ${Math.round(steigerungAnteilDerFamilie(familie) * 100)} % oder ${S.mindestSchrittMin} Min`;
}

type Teile = { vorbei: number; geplant: number; fest: number };

/** Die Woche dieser Sportart: vor heute trainiert, ab heute geplant, davon fest. Null, wenn ein Tag noch keine Zeile hat. */
function teileDerWoche(zeilen: readonly LastPlanZeile[], s: SportLast, k: { heute: string; hauptsport: string | null }, montag: string): Teile | null {
  const t: Teile = { vorbei: 0, geplant: 0, fest: 0 };
  for (let i = 0; i < 7; i++) {
    const d = shiftIsoDate(montag, i);
    if (d < k.heute) {
      t.vorbei += s.proTag.get(d) ?? 0;
      continue;
    }
    const amTag = zeilen.filter((z) => z.date === d);
    if (amTag.length === 0) return null;
    for (const z of amTag) {
      const min = minutenDerSportart(z, s.familie, k.hauptsport);
      t.geplant += min;
      if (z.fest === true || z.pinned === true || z.sessionTyp === "fix") t.fest += min;
    }
  }
  return { vorbei: Math.round(t.vorbei), geplant: t.geplant, fest: t.fest };
}

/** Die Minuten dieser Sportart in der Woche ab `montag`, trainiert und geplant — null, wenn sie nicht ausgeplant ist. */
export function sportMinutenDerWoche(zeilen: readonly LastPlanZeile[], last: LastJeSportart, familie: SportFamilie, heute: string, montag: string): number | null {
  const s = last.sportarten.find((x) => x.familie === familie);
  const t = s ? teileDerWoche(zeilen, s, { heute, hauptsport: last.hauptsport }, montag) : null;
  return t ? t.vorbei + t.geplant : null;
}

export type SportLastVerstoss = {
  montag: string;
  sport: SportFamilie;
  geplant: number;
  grenze: number;
  schnitt: number;
  grund: SportGrenze["grund"];
  vorher?: number;
  /** Laesst sich in der Planung kuerzen: zaehlt fuer den zweiten Versuch und haelt eine Aenderung auf. */
  hart: boolean;
  text: string;
};

const kurz = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

/** Jede ausgeplante Woche ab der laufenden, in der eine Sportart mehr traegt, als sie darf (Validator 29). */
export function sportLastVerstoesse(zeilen: readonly LastPlanZeile[], last: LastJeSportart, heute: string): SportLastVerstoss[] {
  const montage = [...new Set(zeilen.filter((z) => z.date >= heute).map((z) => wochenMontag(z.date)))].sort();
  const out: SportLastVerstoss[] = [];
  for (const montag of montage) {
    for (const s of last.sportarten) {
      const g = sportGrenzeFuer(montag, s, heute);
      const t = g ? teileDerWoche(zeilen, s, { heute, hauptsport: last.hauptsport }, montag) : null;
      if (!g || !t || t.vorbei + t.geplant <= g.grenze + UMFANG_SPIEL_MIN) continue;
      const wort = stossWort(s.familie);
      const spielraum = Math.max(0, g.grenze - t.vorbei - t.fest);
      const hart = t.geplant - t.fest > spielraum + UMFANG_SPIEL_MIN;
      const fest = [t.vorbei > 0 ? `${t.vorbei} Min schon trainiert` : "", t.fest > 0 ? `${t.fest} Min Termine und Vereinbartes` : ""].filter(Boolean).join(", ");
      const kopf = `Woche ab ${kurz(montag)}: ${t.vorbei + t.geplant} Min ${wort}`;
      const grenze = `${g.grenze} Min (${sportHerkunft(g, s.familie)}; Radstunden zaehlen dafuer nicht)`;
      out.push({
        montag,
        sport: s.familie,
        geplant: t.vorbei + t.geplant,
        grenze: g.grenze,
        schnitt: g.schnitt,
        grund: g.grund,
        ...(g.vorher != null ? { vorher: g.vorher } : {}),
        hart,
        text: hart
          ? `${kopf} geplant — hoechstens ${grenze}.` +
            (t.vorbei > 0 ? ` Davon sind ${t.vorbei} Min schon trainiert, es bleiben hoechstens ${Math.max(0, g.grenze - t.vorbei)} Min.` : "") +
            ` Kuerze zuerst den Umfang (lockere Einheiten, dann die lange) oder leg eine lockere Einheit in eine Sportart ohne Stoss; reicht das nicht, die Dichte; harte Einheiten bleiben.`
          : `${kopf} — ueber ${grenze}, allein durch das, was feststeht (${fest}). Kein zweiter Versuch: plan daneben keine weitere Einheit mit Stossbelastung.`,
      });
    }
  }
  return out;
}

/**
 * Derselbe Verstoss als Satz fuer den Athleten, wenn der Code gekuerzt hat: seine Zahl, sein Schnitt
 * (wie auf der Analyse-Seite), was daraus folgt und was bleibt.
 */
export function grenzeInWorten(v: Pick<SportLastVerstoss, "montag" | "sport" | "geplant" | "schnitt" | "vorher"> & { grund?: SportGrenze["grund"] }, heute: string): string {
  const wort = stossWort(v.sport);
  const diese = wochenMontag(heute);
  const wann = v.montag === diese ? "Diese Woche" : v.montag === shiftIsoDate(diese, 7) ? "Nächste Woche" : `In der Woche ab ${kurz(v.montag)}`;
  // Der Schnitt der verletzten Wochen erklaert hier nichts: gemessen wird an der Zeit davor.
  if (v.grund === "verletzung") return `${wann} wären es ${v.geplant} Minuten ${wort}. Nach deiner Verletzung kommt das in Schritten zurück, bis du wieder bei den ${v.vorher} Minuten von davor bist. Darum sind die lockeren Einheiten kürzer.`;
  const zahlen = `${wann} wären es ${v.geplant} Minuten ${wort}, im Schnitt deiner letzten normalen Wochen waren es ${v.schnitt}.`;
  if (v.grund === "krankheit") return `${zahlen} Nach deiner Krankheit kommt der Umfang in Stufen zurück, darum sind die lockeren Einheiten kürzer.`;
  return `${zahlen} Das ist ein zu grosser Schritt auf einmal, darum sind die lockeren Einheiten kürzer. Die harten bleiben.`;
}

export type Kuerzung = { datum: string; titel: string; von: number; auf: number };
type KuerzbareZeile = LastPlanZeile & { detail: string };

const mitFest = <T extends LastPlanZeile>(zeilen: readonly T[], istFest: (z: T) => boolean) => zeilen.map((z) => (istFest(z) ? { ...z, fest: true } : z));

/** Nimmt aus jeder Woche von `zuViel` lockeren Umfang heraus; `passt`: darf diese Zeile dafuer kuerzer werden? */
function kuerzeWochen<T extends KuerzbareZeile, V extends { montag: string; geplant: number; grenze: number }>(
  zeilen: readonly T[],
  zuViel: readonly V[],
  heute: string,
  istFest: (z: T) => boolean,
  passt: (z: T, v: V) => boolean,
): { zeilen: T[]; gekuerzt: Kuerzung[] } {
  let stand = [...zeilen];
  const dauer = (i: number) => stand[i].durationMin ?? 0;
  const vorher = new Map<number, number>();
  for (const v of zuViel) {
    const kandidaten = stand
      .map((z, i) => ({ z, i }))
      .filter(({ z }) => z.date >= heute && wochenMontag(z.date) === v.montag && z.sessionTyp === "z1z2" && !istFest(z) && z.pinned !== true && z.fest !== true)
      .filter(({ z, i }) => passt(z, v) && dauer(i) > S.kuerzesteLockereMin && aufDauer(z, S.kuerzesteLockereMin) != null)
      .map(({ i }) => i);
    if (kandidaten.length === 0) continue;
    const lang = kandidaten.length > 1 ? kandidaten.reduce((a, b) => (dauer(b) > dauer(a) ? b : a)) : null;
    const k = nimmUmfang(stand, kandidaten, new Set(lang != null ? [lang] : []), v.geplant - v.grenze);
    stand = k.zeilen;
    for (const [i, von] of k.gekuerzt) if (!vorher.has(i)) vorher.set(i, von);
  }
  return { zeilen: stand, gekuerzt: [...vorher].map(([i, von]) => ({ datum: stand[i].date, titel: zeilen[i].title, von, auf: dauer(i) })) };
}

/**
 * Das letzte Netz: was nach dem Auftrag und dem zweiten Versuch noch ueber der Grenze einer Sportart
 * liegt, kuerzt der Code in der Reihenfolge der Regel (lib/kuerzen.ts nimmUmfang): zuerst die
 * lockeren Einheiten, dann die laengste. Harte Einheiten, Vereinbartes, Termine und gemischte
 * Einheiten bleiben. Reicht das nicht, bleibt der Rest als Befund stehen: eine Einheit zu streichen
 * entscheidet der Coach.
 */
export function kuerzeAufGrenze<T extends KuerzbareZeile>(
  zeilen: readonly T[],
  last: LastJeSportart,
  heute: string,
  istFest: (z: T) => boolean = () => false,
): { zeilen: T[]; gekuerzt: Kuerzung[] } {
  const zuViel = sportLastVerstoesse(mitFest(zeilen, istFest), last, heute).filter((v) => v.hart);
  return kuerzeWochen(zeilen, zuViel, heute, istFest, (z, v) => sportartenDerZeile(z, last.hauptsport).size === 1 && minutenDerSportart(z, v.sport, last.hauptsport) > 0);
}

/**
 * Dasselbe fuer die ganze Woche, aber nur im Aufbau nach einer Krankheit (Fynn, 28.12.2026). Sonst ist der
 * Umfang ueber alle Sportarten ein Auftrag an die Planung und danach ein Befund. Hier geht es um die
 * Gesundheit: was der Auftrag nicht erreicht hat, nimmt der Code heraus.
 */
export function kuerzeImAufbau<T extends KuerzbareZeile>(zeilen: readonly T[], k: UmfangKontext, istFest: (z: T) => boolean = () => false): { zeilen: T[]; gekuerzt: Kuerzung[] } {
  const zuViel = umfangsVerstoesse(mitFest(zeilen, istFest), k).filter((v) => v.hart && imAufbau(v.montag, k.rueckkehr).length > 0);
  return kuerzeWochen(zeilen, zuViel, k.heute, istFest, () => true);
}

/**
 * Alles, was eine Woche zu viel traegt: zusammen (lib/wochenumfang.ts) und je Sportart. Jeder, der den
 * Umfang prueft (Validator, Zweitversuch, Netz, Edit-Werkzeug), fragt hier, damit keiner eines vergisst.
 *
 * Wer nur laeuft, liest nicht zweimal dasselbe: liegt die Grenze der ganzen Woche nicht hoeher als die
 * der Sportart, ist mit ihr auch die der Sportart eingehalten, und der eine Befund genuegt.
 */
export function alleUmfangsVerstoesse(
  zeilen: readonly LastPlanZeile[],
  k: UmfangKontext,
  benanntEntlastung?: string | null,
): { montag: string; geplant: number; grenze: number; hart: boolean; text: string; sport?: SportFamilie }[] {
  const zusammen = umfangsVerstoesse(zeilen, k, benanntEntlastung);
  // In einer vorgegebenen Woche (Trainer, Athlet) nur ein Hinweis: seine Vorgabe steht ueber der Last, aber nie ueber der Krankheit.
  const vorgegeben = (montag: string) => k.vorgabeMin?.(montag) != null && imAufbau(montag, k.rueckkehr).length === 0;
  const einzeln = (k.jeSportart ? sportLastVerstoesse(zeilen, k.jeSportart, k.heute) : []).map((v) => (vorgegeben(v.montag) ? { ...v, hart: false } : v));
  return [...zusammen, ...einzeln.filter((v) => !zusammen.some((z) => z.montag === v.montag && z.art !== "zuWenigEntlastung" && z.grenze <= v.grenze))];
}

/**
 * Der Auftrag fuer den Neuaufbau: je Woche die Grenze jeder Sportart mit Stossbelastung, die er in
 * seinen letzten normalen Wochen gemacht hat. Leer fuer alle, die nicht laufen und nicht Fussball spielen.
 */
export function lastJeSportartAuftrag(last: LastJeSportart, heute: string, von: string, bis: string): string {
  const zeilen: string[] = [];
  for (const s of last.sportarten) {
    const schnitt = s.schnittVor(bezugsMontag(heute)).minuten;
    const wochen: string[] = [];
    let vorher: number | undefined;
    for (let montag = wochenMontag(von); montag <= bis; montag = shiftIsoDate(montag, 7)) {
      const g = sportGrenzeFuer(montag, s, heute);
      vorher ??= g?.vorher;
      if (g) wochen.push(`Woche ab ${kurz(montag)} hoechstens ${g.grenze} Min`);
    }
    // Wer die Sportart zuletzt nicht machte, bekommt keine Zeile — ausser er kommt aus einer Verletzung zurueck: gerade dann zaehlt sie.
    if (wochen.length === 0 || (!schnitt && vorher == null)) continue;
    const wovon = vorher != null ? `vor der Verletzung ${vorher} Min je Woche, seither im Schnitt ${schnitt ?? 0}: in Schritten zurueck` : `Schnitt ${schnitt} Min je Woche`;
    zeilen.push(`- ${stossWort(s.familie)} (${wovon}): ${wochen.join(", ")}`);
  }
  if (zeilen.length === 0) return "";
  return (
    `\n\n## Last je Sportart (gerechnet)\n` +
    `Sehnen und Knochen gewoehnen sich an jede Sportart mit Stossbelastung einzeln: Radstunden zaehlen dafuer nicht.\n` +
    `${zeilen.join("\n")}\n` +
    `Wird es zu viel, weicht zuerst der Umfang (lockere Einheiten, dann die lange), danach die Dichte, zuletzt die Intensitaet. Mehr Ausdauer geht aufs Rad oder ins Wasser.`
  );
}
