// Datenschicht fuer Runclubs: Clubs, Bilder, Laeufe (Betreiber) und
// Mitgliedschaft, Eintrag, Absage (Athlet).
//
// Ein Club gehoert dem Betreiber; die Funktionen, die ihn aendern, werden nur
// von Admin-Aktionen aufgerufen (lib/runclubActions.ts prueft requireAdmin).
// Was dem Athleten gehoert, nimmt seine userId aus der Sitzung entgegen.
//
// EIN RUNCLUB IST KEIN FREUND. Die Mitgliedschaft ist Information: der Athlet
// sieht die Laeufe, sein Coach kennt sie. In den Plan kommt ein Lauf erst,
// wenn er sich dafuer EINTRAEGT — die ganze Regel ("jede Woche") oder einen
// einzelnen Tag — oder ihn mit dem Coach abmacht. Der Beitritt traegt nichts
// ein, ein neuer Lauf des Clubs auch nicht.

import { and, asc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  runclubAbsagen,
  runclubBilder,
  runclubLaeufe,
  runclubMitglieder,
  runclubTeilnahmen,
  runclubs,
  type Runclub,
  type RunclubLauf,
} from "@/db/schema";
import { loeseRunclubLaeufe, termineImZeitraum, verschiebeTag, type GemeinsamerTermin, type GemeinsamTyp } from "./partnerTermine";

/** Hoechstens so viele Bilder je Club — mehr liest niemand, und jedes liegt in der Datenbank. */
export const MAX_BILDER = 8;

export type RunclubMitBildern = Runclub & { bildIds: string[]; mitglieder: number };

export async function ladeRunclubs(opts?: { nurAktive?: boolean }): Promise<RunclubMitBildern[]> {
  const clubs = await db.select().from(runclubs).orderBy(asc(runclubs.name));
  const gefiltert = opts?.nurAktive ? clubs.filter((c) => c.aktiv) : clubs;
  if (gefiltert.length === 0) return [];
  const ids = gefiltert.map((c) => c.id);
  const [bilder, zaehler] = await Promise.all([
    db
      .select({ id: runclubBilder.id, runclubId: runclubBilder.runclubId })
      .from(runclubBilder)
      .where(inArray(runclubBilder.runclubId, ids))
      .orderBy(asc(runclubBilder.sortierung), asc(runclubBilder.createdAt)),
    db
      .select({ runclubId: runclubMitglieder.runclubId, n: sql<number>`count(*)` })
      .from(runclubMitglieder)
      .where(inArray(runclubMitglieder.runclubId, ids))
      .groupBy(runclubMitglieder.runclubId),
  ]);
  const bilderVon = new Map<string, string[]>();
  for (const b of bilder) bilderVon.set(b.runclubId, [...(bilderVon.get(b.runclubId) ?? []), b.id]);
  const nVon = new Map(zaehler.map((z) => [z.runclubId, Number(z.n)]));
  return gefiltert.map((c) => ({ ...c, bildIds: bilderVon.get(c.id) ?? [], mitglieder: nVon.get(c.id) ?? 0 }));
}

export async function ladeRunclub(id: string): Promise<(RunclubMitBildern & { laeufe: RunclubLauf[] }) | null> {
  const [club] = await ladeRunclubs().then((alle) => alle.filter((c) => c.id === id));
  if (!club) return null;
  const laeufe = await db.select().from(runclubLaeufe).where(eq(runclubLaeufe.runclubId, id)).orderBy(asc(runclubLaeufe.createdAt));
  return { ...club, laeufe };
}

// ── BETREIBER ───────────────────────────────────────────────────────────────

export type RunclubWerte = {
  name: string;
  beschreibung?: string;
  ort?: string;
  treffpunkt?: string;
  link?: string | null;
  instagram?: string;
  kontakt?: string;
  ansprechperson?: string;
  niveau?: string;
  kosten?: string;
  sport?: string;
  aktiv?: boolean;
};

export async function legeRunclubAn(w: RunclubWerte): Promise<string> {
  const [row] = await db
    .insert(runclubs)
    .values({
      name: w.name,
      beschreibung: w.beschreibung ?? "",
      ort: w.ort ?? "",
      treffpunkt: w.treffpunkt ?? "",
      link: w.link ?? null,
      instagram: w.instagram ?? "",
      kontakt: w.kontakt ?? "",
      ansprechperson: w.ansprechperson ?? "",
      niveau: w.niveau ?? "",
      kosten: w.kosten ?? "",
      sport: w.sport ?? "laufsport",
      aktiv: w.aktiv ?? true,
    })
    .returning({ id: runclubs.id });
  return row.id;
}

export async function aktualisiereRunclub(id: string, w: Partial<RunclubWerte>): Promise<boolean> {
  const rows = await db
    .update(runclubs)
    .set({
      ...(w.name === undefined ? {} : { name: w.name }),
      ...(w.beschreibung === undefined ? {} : { beschreibung: w.beschreibung }),
      ...(w.ort === undefined ? {} : { ort: w.ort }),
      ...(w.treffpunkt === undefined ? {} : { treffpunkt: w.treffpunkt }),
      ...(w.link === undefined ? {} : { link: w.link }),
      ...(w.instagram === undefined ? {} : { instagram: w.instagram }),
      ...(w.kontakt === undefined ? {} : { kontakt: w.kontakt }),
      ...(w.ansprechperson === undefined ? {} : { ansprechperson: w.ansprechperson }),
      ...(w.niveau === undefined ? {} : { niveau: w.niveau }),
      ...(w.kosten === undefined ? {} : { kosten: w.kosten }),
      ...(w.sport === undefined ? {} : { sport: w.sport }),
      ...(w.aktiv === undefined ? {} : { aktiv: w.aktiv }),
      updatedAt: new Date(),
    })
    .where(eq(runclubs.id, id))
    .returning({ id: runclubs.id });
  return rows.length > 0;
}

/** Loescht den Club samt Bildern, Laeufen, Mitgliedschaften (Cascade). */
export async function loescheRunclub(id: string): Promise<boolean> {
  const rows = await db.delete(runclubs).where(eq(runclubs.id, id)).returning({ id: runclubs.id });
  return rows.length > 0;
}

export async function zaehleBilder(runclubId: string): Promise<number> {
  const [r] = await db.select({ n: sql<number>`count(*)` }).from(runclubBilder).where(eq(runclubBilder.runclubId, runclubId));
  return Number(r?.n ?? 0);
}

export async function addRunclubBild(
  runclubId: string,
  bild: { mime: string; daten: Buffer; breite: number | null; hoehe: number | null },
): Promise<string> {
  const [r] = await db
    .select({ max: sql<number>`coalesce(max(${runclubBilder.sortierung}), -1)` })
    .from(runclubBilder)
    .where(eq(runclubBilder.runclubId, runclubId));
  const [row] = await db
    .insert(runclubBilder)
    .values({ runclubId, mime: bild.mime, daten: bild.daten, breite: bild.breite, hoehe: bild.hoehe, sortierung: Number(r?.max ?? -1) + 1 })
    .returning({ id: runclubBilder.id });
  return row.id;
}

export async function loescheRunclubBild(id: string): Promise<boolean> {
  const rows = await db.delete(runclubBilder).where(eq(runclubBilder.id, id)).returning({ id: runclubBilder.id });
  return rows.length > 0;
}

/** Die Bilddaten — fuer die Auslieferung ueber /api/runclubs/bild/[id]. */
export async function ladeRunclubBild(id: string): Promise<{ mime: string; daten: Buffer; createdAt: Date } | null> {
  const [row] = await db
    .select({ mime: runclubBilder.mime, daten: runclubBilder.daten, createdAt: runclubBilder.createdAt })
    .from(runclubBilder)
    .where(eq(runclubBilder.id, id))
    .limit(1);
  return row ?? null;
}

export type NeuerLauf = {
  titel: string;
  beschreibung?: string;
  datum?: string | null;
  weekdays?: number[] | null;
  startTime?: string | null;
  dauerMin?: number | null;
  typ: GemeinsamTyp;
  treffpunkt?: string | null;
  distanzKm?: number | null;
};

/**
 * Ein Lauf des Clubs — Regel oder Einzeltermin. Traegt NIEMANDEN ein: der
 * Club informiert, der Athlet entscheidet je Lauf (setzeTeilnahme).
 */
export async function addRunclubLauf(runclubId: string, l: NeuerLauf): Promise<string> {
  const [row] = await db
    .insert(runclubLaeufe)
    .values({
      runclubId,
      titel: l.titel,
      beschreibung: l.beschreibung ?? "",
      datum: l.datum ?? null,
      weekdays: l.weekdays ?? null,
      startTime: l.startTime ?? null,
      dauerMin: l.dauerMin ?? null,
      typ: l.typ,
      treffpunkt: l.treffpunkt ?? null,
      distanzKm: l.distanzKm ?? null,
    })
    .returning({ id: runclubLaeufe.id });
  return row.id;
}

export async function loescheRunclubLauf(id: string): Promise<boolean> {
  const rows = await db.delete(runclubLaeufe).where(eq(runclubLaeufe.id, id)).returning({ id: runclubLaeufe.id });
  return rows.length > 0;
}

/**
 * Club-Ausnahme zu einer Regel an EINEM Tag: faellt aus, oder andere Zeit /
 * anderer Titel. Ersetzt eine bestehende Ausnahme desselben Tages.
 */
export async function setzeLaufAusnahme(
  regelId: string,
  datum: string,
  werte: { entfaellt: true } | { entfaellt?: false; titel?: string; startTime?: string | null; dauerMin?: number | null; treffpunkt?: string | null },
): Promise<boolean> {
  const [regel] = await db.select().from(runclubLaeufe).where(eq(runclubLaeufe.id, regelId)).limit(1);
  if (!regel || !regel.weekdays || regel.weekdays.length === 0) return false;
  await db.delete(runclubLaeufe).where(and(eq(runclubLaeufe.regelId, regelId), eq(runclubLaeufe.datum, datum)));
  await db.insert(runclubLaeufe).values({
    runclubId: regel.runclubId,
    titel: werte.entfaellt ? regel.titel : (werte.titel ?? regel.titel),
    beschreibung: regel.beschreibung,
    datum,
    regelId,
    entfaellt: werte.entfaellt === true,
    startTime: werte.entfaellt ? regel.startTime : (werte.startTime ?? regel.startTime),
    dauerMin: werte.entfaellt ? regel.dauerMin : (werte.dauerMin ?? regel.dauerMin),
    typ: regel.typ,
    treffpunkt: werte.entfaellt ? regel.treffpunkt : (werte.treffpunkt ?? regel.treffpunkt),
    distanzKm: regel.distanzKm,
  });
  return true;
}

// ── ATHLET ──────────────────────────────────────────────────────────────────

export async function ladeMitgliedschaften(userId: string): Promise<string[]> {
  const rows = await db
    .select({ runclubId: runclubMitglieder.runclubId })
    .from(runclubMitglieder)
    .where(eq(runclubMitglieder.userId, userId));
  return rows.map((r) => r.runclubId);
}

/**
 * Wofuer der Athlet eingetragen ist — als Schluessel: "laufId" (ganze Regel
 * bzw. Einzellauf) und "laufId|datum" (ein Tag einer Regel). Dieselbe Form
 * liest loeseRunclubLaeufe (lib/partnerTermine.ts).
 */
export async function ladeTeilnahmen(userId: string): Promise<Set<string>> {
  const rows = await db
    .select({ laufId: runclubTeilnahmen.laufId, datum: runclubTeilnahmen.datum })
    .from(runclubTeilnahmen)
    .where(eq(runclubTeilnahmen.userId, userId));
  return new Set(rows.map((r) => (r.datum ? `${r.laufId}|${r.datum}` : r.laufId)));
}

export async function ladeAbsagen(userId: string): Promise<Set<string>> {
  const rows = await db
    .select({ laufId: runclubAbsagen.laufId, datum: runclubAbsagen.datum })
    .from(runclubAbsagen)
    .where(eq(runclubAbsagen.userId, userId));
  return new Set(rows.map((r) => `${r.laufId}|${r.datum}`));
}

/**
 * Beitritt: NUR die Mitgliedschaft. Damit sieht der Athlet die Laeufe des
 * Clubs (auf /runclubs, im Plan als Info) und sein Coach kennt sie — mehr
 * nicht. Ein deaktivierter Club nimmt niemanden mehr auf.
 */
export async function tritteBei(userId: string, runclubId: string): Promise<boolean> {
  const [club] = await db.select({ aktiv: runclubs.aktiv }).from(runclubs).where(eq(runclubs.id, runclubId)).limit(1);
  if (!club || !club.aktiv) return false;
  await db.insert(runclubMitglieder).values({ userId, runclubId }).onConflictDoNothing();
  return true;
}

/** Austritt: Mitgliedschaft, Eintraege und Absagen dieses Clubs sind weg. */
export async function verlasse(userId: string, runclubId: string): Promise<boolean> {
  const laufIds = (
    await db.select({ id: runclubLaeufe.id }).from(runclubLaeufe).where(eq(runclubLaeufe.runclubId, runclubId))
  ).map((r) => r.id);
  if (laufIds.length > 0) {
    await db.delete(runclubTeilnahmen).where(and(eq(runclubTeilnahmen.userId, userId), inArray(runclubTeilnahmen.laufId, laufIds)));
    await db.delete(runclubAbsagen).where(and(eq(runclubAbsagen.userId, userId), inArray(runclubAbsagen.laufId, laufIds)));
  }
  const rows = await db
    .delete(runclubMitglieder)
    .where(and(eq(runclubMitglieder.userId, userId), eq(runclubMitglieder.runclubId, runclubId)))
    .returning({ id: runclubMitglieder.id });
  return rows.length > 0;
}

async function istMitglied(userId: string, runclubId: string): Promise<boolean> {
  const [m] = await db
    .select({ id: runclubMitglieder.id })
    .from(runclubMitglieder)
    .where(and(eq(runclubMitglieder.userId, userId), eq(runclubMitglieder.runclubId, runclubId)))
    .limit(1);
  return Boolean(m);
}

/**
 * "Fuer diesen Lauf trage ich mich ein" an/aus — nur als Mitglied.
 *
 * Ohne \`datum\`: die ganze Regel ("jede Woche dabei") bzw. der Einzellauf.
 * Mit \`datum\`: nur dieser eine Tag einer Regel. Ein Datum fuer einen
 * Einzellauf ist sinnlos und wird abgelehnt.
 */
/** Wann ein Lauf stattfindet — Einzeltermin (datum) oder Regel (weekdays). */
export async function laufTermin(laufId: string): Promise<{ datum: string | null; weekdays: number[] | null } | null> {
  const [lauf] = await db
    .select({ datum: runclubLaeufe.datum, weekdays: runclubLaeufe.weekdays })
    .from(runclubLaeufe)
    .where(eq(runclubLaeufe.id, laufId))
    .limit(1);
  return lauf ?? null;
}

export async function setzeTeilnahme(userId: string, laufId: string, dabei: boolean, datum = ""): Promise<boolean> {
  const [lauf] = await db
    .select({ runclubId: runclubLaeufe.runclubId, regelId: runclubLaeufe.regelId, weekdays: runclubLaeufe.weekdays })
    .from(runclubLaeufe)
    .where(eq(runclubLaeufe.id, laufId))
    .limit(1);
  if (!lauf || lauf.regelId) return false;
  if (datum && !(lauf.weekdays && lauf.weekdays.length > 0)) return false;
  if (datum && !/^\d{4}-\d{2}-\d{2}$/.test(datum)) return false;
  if (!(await istMitglied(userId, lauf.runclubId))) return false;
  if (dabei) {
    await db.insert(runclubTeilnahmen).values({ userId, laufId, datum }).onConflictDoNothing();
  } else {
    await db
      .delete(runclubTeilnahmen)
      .where(and(eq(runclubTeilnahmen.userId, userId), eq(runclubTeilnahmen.laufId, laufId), eq(runclubTeilnahmen.datum, datum)));
  }
  return true;
}

/** "An diesem Tag nicht" an/aus — die eigene Absage zu einer Regel, fuer die man eingetragen ist. */
export async function setzeAbsage(userId: string, laufId: string, datum: string, abgesagt: boolean): Promise<boolean> {
  const teilnahmen = await ladeTeilnahmen(userId);
  if (!teilnahmen.has(laufId) && !teilnahmen.has(`${laufId}|${datum}`)) return false;
  if (abgesagt) await db.insert(runclubAbsagen).values({ userId, laufId, datum }).onConflictDoNothing();
  else await db.delete(runclubAbsagen).where(and(eq(runclubAbsagen.userId, userId), eq(runclubAbsagen.laufId, laufId), eq(runclubAbsagen.datum, datum)));
  return true;
}

/**
 * Die Clublaeufe eines Athleten in einem Zeitraum, aufgeloest — alle Laeufe
 * der Clubs, in denen er Mitglied ist: eingetragene als Termin, die uebrigen
 * als Information (eingetragen: false). Die Haelfte von
 * ladeGemeinsameTermine (lib/partnerRepo.ts).
 */
export async function ladeRunclubTermine(userId: string, vonIso: string, bisIso: string): Promise<GemeinsamerTermin[]> {
  const clubIds = await ladeMitgliedschaften(userId);
  if (clubIds.length === 0) return [];
  const [laeufe, clubs, teilnahmen, absagen] = await Promise.all([
    db.select().from(runclubLaeufe).where(inArray(runclubLaeufe.runclubId, clubIds)),
    db.select({ id: runclubs.id, name: runclubs.name }).from(runclubs).where(inArray(runclubs.id, clubIds)),
    ladeTeilnahmen(userId),
    ladeAbsagen(userId),
  ]);
  const clubNamen = new Map(clubs.map((c) => [c.id, c.name]));
  return termineImZeitraum((d) => loeseRunclubLaeufe(laeufe, d, { teilnahmen, absagen, clubNamen }), vonIso, bisIso);
}

/** Fuer /admin: die juengsten Clubs zuerst, mit Mitgliederzahl. */
export async function ladeRunclubsFuerAdmin(): Promise<RunclubMitBildern[]> {
  const alle = await ladeRunclubs();
  return alle.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

/**
 * Der naechste Lauf je Club ab `vonIso`, hoechstens `tage` Tage voraus — fuer
 * die Runclub-Kachel auf dem Dashboard (/admin).
 *
 * Dieselbe Aufloesung wie fuer die Athleten (loeseRunclubLaeufe), nur aus der
 * Sicht des Betreibers: ohne Eintragungen und Absagen, also jeder Lauf als
 * Information. Eine Abfrage fuer alle Clubs; ein Club ohne Lauf im Fenster
 * fehlt in der Map.
 */
export async function ladeNaechsteClubLaeufe(clubIds: string[], vonIso: string, tage = 14): Promise<Map<string, GemeinsamerTermin>> {
  if (clubIds.length === 0) return new Map();
  const laeufe = await db.select().from(runclubLaeufe).where(inArray(runclubLaeufe.runclubId, clubIds));
  const leer = new Set<string>();
  const termine = termineImZeitraum(
    (d) => loeseRunclubLaeufe(laeufe, d, { teilnahmen: leer, absagen: leer, clubNamen: new Map() }),
    vonIso,
    verschiebeTag(vonIso, tage),
  );
  const naechste = new Map<string, GemeinsamerTermin>();
  // termineImZeitraum liefert Tag fuer Tag; innerhalb eines Tages entscheidet die Uhrzeit.
  for (const t of [...termine].sort((a, b) => a.datum.localeCompare(b.datum) || (a.startTime ?? "").localeCompare(b.startTime ?? ""))) {
    if (!naechste.has(t.quelleId)) naechste.set(t.quelleId, t);
  }
  return naechste;
}

/** Regeln eines Clubs (fuer die Anzeige "jede Woche"), ohne Ausnahmen. */
export async function ladeRegeln(runclubId: string): Promise<RunclubLauf[]> {
  return db
    .select()
    .from(runclubLaeufe)
    .where(and(eq(runclubLaeufe.runclubId, runclubId), isNotNull(runclubLaeufe.weekdays), isNull(runclubLaeufe.regelId)))
    .orderBy(asc(runclubLaeufe.createdAt));
}
