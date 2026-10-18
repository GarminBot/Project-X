// Bewertungen — die Datenbank (Tabelle `bewertungen`, Migration 0114).
//
// Jede Zustandsaenderung ist ein BEDINGTES Update: „nur wenn noch kein Wert“,
// „nur wenn noch nicht gemeldet“, „nur wenn noch nicht entschieden“. Zwei
// gleichzeitige Tipps (Telegram wiederholt, zwei Bots, zwei Tabs) wirken so
// genau einmal. Die Regeln selbst stehen in lib/bewertung.ts.

import { and, desc, eq, gte, inArray, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { athleteProfiles, bewertungen, coachMessages, engineSettings, users } from "@/db/schema";
import { MELDEN_SPAETESTENS_STUNDEN, OFFEN_TAGE, istInsider, type BewertungsZeile, type Zustimmung } from "./bewertung";
import { SPORTS } from "./framework";
import { vorname } from "./vorname";

export type BewertungRow = typeof bewertungen.$inferSelect;

export async function bewertungVon(userId: string): Promise<BewertungRow | null> {
  const [r] = await db.select().from(bewertungen).where(eq(bewertungen.userId, userId)).limit(1);
  return r ?? null;
}

/**
 * Vom Inhaber vorgemerkt: diese Konten werden im naechsten Lauf gefragt, auch
 * vor den 14 Tagen und auch Team und Familie (lib/bewertung.ts frageLage
 * `vorgemerkt`). Erster Fall 18.10.2026 („erich kannst du auch fragen, und noe
 * auch. und sabrina auch. und mich eigentlich auch“). Eine Liste in
 * engine_settings statt einer Spalte: sie haelt nur, was noch aussteht —
 * gestrichen wird beim Fragen (streicheVorgemerkt), danach ist die Zeile in
 * `bewertungen` die Reservierung.
 */
export const VORGEMERKT_SETTINGS_ID = "bewertungen-vorgemerkt";

export async function istVorgemerkt(userId: string): Promise<boolean> {
  const [r] = await db
    .select({ id: engineSettings.id })
    .from(engineSettings)
    .where(
      and(
        eq(engineSettings.id, VORGEMERKT_SETTINGS_ID),
        sql`coalesce(${engineSettings.settings}->'konten', '[]'::jsonb) @> jsonb_build_array(${userId}::text)`,
      ),
    )
    .limit(1);
  return r != null;
}

export async function streicheVorgemerkt(userId: string, jetzt = new Date()): Promise<void> {
  await db
    .update(engineSettings)
    .set({
      settings: sql`jsonb_set(${engineSettings.settings}, '{konten}', coalesce(${engineSettings.settings}->'konten', '[]'::jsonb) - ${userId}::text)`,
      updatedAt: jetzt,
    })
    .where(eq(engineSettings.id, VORGEMERKT_SETTINGS_ID));
}

/** Team oder Familie (lib/bewertung.ts istInsider) — fuer den Ablauf der Antwort. */
export async function istTeamKonto(userId: string): Promise<boolean> {
  const [r] = await db
    .select({ role: athleteProfiles.role, frei: athleteProfiles.probezeitFreiDauerhaft })
    .from(athleteProfiles)
    .where(eq(athleteProfiles.userId, userId))
    .limit(1);
  return r ? istInsider({ role: r.role, probezeitFreiDauerhaft: r.frei }) : false;
}

/**
 * Legt die Anfrage an — die Zeile IST die Reservierung (eindeutig je Konto).
 * Gibt die id zurueck, oder null, wenn dieses Konto schon gefragt wurde (auch
 * von einem gleichzeitigen Lauf).
 */
export async function legeAnfrageAn(userId: string, kanal: string, jetzt = new Date()): Promise<string | null> {
  const [r] = await db
    .insert(bewertungen)
    .values({ userId, anfrageKanal: kanal, angefragtAm: jetzt })
    .onConflictDoNothing({ target: bewertungen.userId })
    .returning({ id: bewertungen.id });
  return r?.id ?? null;
}

/**
 * Ist bei diesem Konto gerade etwas einzusammeln? Der Wert (offen bis
 * OFFEN_TAGE nach der Frage), der Satz oder die Zustimmung (offen bis zur
 * Meldung an den Inhaber). Eine Abfrage auf eine winzige Tabelle — sie laeuft
 * bei jeder eingehenden Nachricht.
 */
export async function offeneBewertung(userId: string, jetzt = new Date()): Promise<BewertungRow | null> {
  const r = await bewertungVon(userId);
  if (!r) return null;
  const wertOffen = r.wert == null && r.bewertetAm == null && jetzt.getTime() - r.angefragtAm.getTime() <= OFFEN_TAGE * 86_400_000;
  const restOffen = r.wert != null && r.gemeldetAm == null && (r.zustimmung == null || r.text == null);
  return wertOffen || restOffen ? r : null;
}

/** Der Wert (und der Satz, falls er gleich mitkam). Nur, solange noch keiner steht. */
export async function speichereWert(id: string, userId: string, wert: number, text: string | null, jetzt = new Date()): Promise<boolean> {
  const r = await db
    .update(bewertungen)
    .set({ wert, bewertetAm: jetzt, ...(text ? { text, textAm: jetzt } : {}) })
    .where(and(eq(bewertungen.id, id), eq(bewertungen.userId, userId), isNull(bewertungen.wert), isNull(bewertungen.bewertetAm)))
    .returning({ id: bewertungen.id });
  return r.length > 0;
}

/** Der Satz dazu — nur einmal und nur vor der Zustimmung. */
export async function speichereText(id: string, userId: string, text: string, jetzt = new Date()): Promise<boolean> {
  const r = await db
    .update(bewertungen)
    .set({ text, textAm: jetzt })
    .where(and(eq(bewertungen.id, id), eq(bewertungen.userId, userId), isNotNull(bewertungen.wert), isNull(bewertungen.text), isNull(bewertungen.zustimmung)))
    .returning({ id: bewertungen.id });
  return r.length > 0;
}

/** Die Zustimmung — die erste Antwort zaehlt; aendern geht im Profil. */
export async function speichereZustimmung(id: string, userId: string, z: Zustimmung, jetzt = new Date()): Promise<boolean> {
  const r = await db
    .update(bewertungen)
    .set({ zustimmung: z, zustimmungAm: jetzt })
    .where(and(eq(bewertungen.id, id), eq(bewertungen.userId, userId), isNotNull(bewertungen.wert), isNull(bewertungen.zustimmung)))
    .returning({ id: bewertungen.id });
  return r.length > 0;
}

/**
 * Ein Satz nach dem Abschluss (lib/bewertung.ts leseErgaenzung): angehaengt,
 * solange der Inhaber noch nicht entschieden hat. `gemeldet_am` geht zurueck
 * auf leer — er bekommt eine neue Meldung mit dem ganzen Text, die alte wird
 * dabei als ersetzt markiert (lib/bewertungFreigabe.ts meldeWennBereit).
 * null = keine abgeschlossene Bewertung; „zu-spaet“ = schon entschieden.
 */
export async function ergaenzeBewertung(userId: string, satz: string, jetzt = new Date()): Promise<{ status: "ergaenzt"; row: BewertungRow } | { status: "zu-spaet" } | null> {
  const b = await bewertungVon(userId);
  if (!b || b.wert == null || b.zustimmung == null) return null;
  if (b.freigabe != null) return { status: "zu-spaet" };
  const neu = (b.text ? `${b.text} ${satz}` : satz).slice(0, 600);
  const [r] = await db
    .update(bewertungen)
    .set({ text: neu, textAm: jetzt, gemeldetAm: null })
    .where(and(eq(bewertungen.id, b.id), isNull(bewertungen.freigabe), isNotNull(bewertungen.zustimmung)))
    .returning();
  return r ? { status: "ergaenzt", row: r } : { status: "zu-spaet" };
}

/** Die Meldung an den Inhaber beanspruchen — genau einmal je Bewertung. */
export async function beanspruecheMeldung(id: string, jetzt = new Date()): Promise<BewertungRow | null> {
  const [r] = await db
    .update(bewertungen)
    .set({ gemeldetAm: jetzt })
    .where(and(eq(bewertungen.id, id), isNull(bewertungen.gemeldetAm), isNotNull(bewertungen.wert)))
    .returning();
  return r ?? null;
}

/** Die Meldung ging nicht hinaus — beim naechsten Takt noch einmal. */
export async function gibMeldungFrei(id: string): Promise<void> {
  await db.update(bewertungen).set({ gemeldetAm: null }).where(eq(bewertungen.id, id));
}

export async function merkeMeldung(id: string, telegram: { chatId: number; messageId: number | null; bot: string }): Promise<void> {
  await db.update(bewertungen).set({ telegram }).where(eq(bewertungen.id, id));
}

/** Was der Takt melden muss: fertig beantwortet oder einen Tag ohne Antwort auf die Zustimmung. */
export async function meldeKandidaten(jetzt = new Date()): Promise<BewertungRow[]> {
  const grenze = new Date(jetzt.getTime() - MELDEN_SPAETESTENS_STUNDEN * 3_600_000);
  return db
    .select()
    .from(bewertungen)
    .where(and(isNull(bewertungen.gemeldetAm), isNotNull(bewertungen.wert), or(isNotNull(bewertungen.zustimmung), lt(bewertungen.bewertetAm, grenze))));
}

/**
 * Die Entscheidung des Inhabers ueber die einzelne Stimme. Nur einmal, und nur
 * wenn der Athlet zugestimmt hat — ohne Zustimmung gibt es nichts freizugeben.
 */
export async function entscheideFreigabe(id: string, entscheid: "frei" | "nicht", jetzt = new Date()): Promise<BewertungRow | null> {
  const [r] = await db
    .update(bewertungen)
    .set({ freigabe: entscheid, freigabeAm: jetzt })
    .where(and(eq(bewertungen.id, id), isNull(bewertungen.freigabe), inArray(bewertungen.zustimmung, ["vorname", "anonym"])))
    .returning();
  return r ?? null;
}

/**
 * Die gespeicherte Coach-Nachricht, die um `um` hinausging — fuer einen Tipp
 * auf einen Knopf: Telegram nennt die Sendezeit der Nachricht (ganze
 * Sekunden), WhatsApp traegt sie in der Kennung. Gespeichert wird VOR dem
 * Senden (lib/bewertungFrage.ts, lib/bewertungAntwort.ts), also liegt die
 * Zeile kurz davor; das Fenster deckt auch Wiederholungen beim Zustellen ab.
 */
export async function coachNachrichtenUm(userId: string, um: Date): Promise<{ content: string; createdAt: Date }[]> {
  return db
    .select({ content: coachMessages.content, createdAt: coachMessages.createdAt })
    .from(coachMessages)
    .where(
      and(
        eq(coachMessages.userId, userId),
        eq(coachMessages.role, "assistant"),
        gte(coachMessages.createdAt, new Date(um.getTime() - 60_000)),
        lte(coachMessages.createdAt, new Date(um.getTime() + 5_000)),
      ),
    )
    .orderBy(desc(coachMessages.createdAt));
}

export async function bewertungPerId(id: string): Promise<BewertungRow | null> {
  const [r] = await db.select().from(bewertungen).where(eq(bewertungen.id, id)).limit(1);
  return r ?? null;
}

const sportLabel = (id: string | null | undefined) => SPORTS.find((s) => s.id === id)?.label ?? null;

/** Wer bewertet hat — Vorname, Sportart, seit wann dabei, ob Team oder Familie. Fuer die Meldung an den Inhaber. */
export async function bewerterAngaben(userId: string): Promise<{ vorname: string; sportart: string | null; seit: Date | null; team: boolean }> {
  const [r] = await db
    .select({
      name: users.name,
      sport: athleteProfiles.sport,
      seit: athleteProfiles.setupCompletedAt,
      role: athleteProfiles.role,
      frei: athleteProfiles.probezeitFreiDauerhaft,
    })
    .from(users)
    .leftJoin(athleteProfiles, eq(athleteProfiles.userId, users.id))
    .where(eq(users.id, userId))
    .limit(1);
  return {
    vorname: vorname(r?.name),
    sportart: sportLabel(r?.sport),
    seit: r?.seit ?? null,
    team: istInsider({ role: r?.role, probezeitFreiDauerhaft: r?.frei }),
  };
}

/**
 * Alle beantworteten Bewertungen fuer die Website — ohne Betreiber und Familie
 * (lib/bewertung.ts istInsider). Vorname und Sportart werden hier gelesen und
 * erst in websiteStand nach der Zustimmung gefiltert.
 */
export async function bewertungenFuerWebsite(): Promise<BewertungsZeile[]> {
  const rows = await db
    .select({
      wert: bewertungen.wert,
      text: bewertungen.text,
      zustimmung: bewertungen.zustimmung,
      freigabe: bewertungen.freigabe,
      bewertetAm: bewertungen.bewertetAm,
      name: users.name,
      sport: athleteProfiles.sport,
      role: athleteProfiles.role,
      probezeitFreiDauerhaft: athleteProfiles.probezeitFreiDauerhaft,
    })
    .from(bewertungen)
    .innerJoin(users, eq(users.id, bewertungen.userId))
    .leftJoin(athleteProfiles, eq(athleteProfiles.userId, bewertungen.userId))
    .where(isNotNull(bewertungen.wert));
  return rows
    .filter((r) => !istInsider({ role: r.role, probezeitFreiDauerhaft: r.probezeitFreiDauerhaft }))
    .map((r) => ({
      wert: r.wert,
      text: r.text,
      zustimmung: r.zustimmung,
      freigabe: r.freigabe,
      bewertetAm: r.bewertetAm,
      vorname: vorname(r.name),
      sportart: sportLabel(r.sport),
    }));
}

/** Aus dem Profil: nicht mehr einzeln zeigen. Zaehlt weiter im Schnitt. */
export async function zieheZustimmungZurueck(userId: string, jetzt = new Date()): Promise<boolean> {
  const r = await db
    .update(bewertungen)
    .set({ zustimmung: "nein", zustimmungAm: jetzt })
    .where(and(eq(bewertungen.userId, userId), isNotNull(bewertungen.wert), sql`${bewertungen.zustimmung} is distinct from 'nein'`))
    .returning({ id: bewertungen.id });
  return r.length > 0;
}

/**
 * Aus dem Profil: die Bewertung loeschen. Die Zeile bleibt als „gefragt und
 * zurueckgezogen“ stehen (Wert, Text, Zustimmung leer, bewertet_am gesetzt) —
 * sonst fragte der naechste Lauf ein zweites Mal.
 */
export async function loescheBewertungInhalt(userId: string, jetzt = new Date()): Promise<boolean> {
  const r = await db
    .update(bewertungen)
    .set({ wert: null, text: null, textAm: null, zustimmung: null, zustimmungAm: null, freigabe: null, freigabeAm: null, bewertetAm: jetzt, gemeldetAm: jetzt })
    .where(eq(bewertungen.userId, userId))
    .returning({ id: bewertungen.id });
  return r.length > 0;
}
