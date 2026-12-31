// Das Aenderungsprotokoll des Plans (Tabelle plan_aenderungen): was sich an einer Einheit geaendert
// hat, wann, von wem und warum.
//
// ── DER ANLASS (Auftrag «Stabilisierung nach Audit», 22.12.2026) ────────────
// Der Plan wird an rund einem Dutzend Stellen geschrieben: Chat, Neuaufbau, Beschwerde, Krankheit,
// feste Regeln und die Netze der Nacht. Keine davon hinterliess eine Spur. Fragte jemand «warum
// steht da jetzt etwas anderes?», konnte der Coach nur raten — und tat es.
//
// ── WARUM VORHER/NACHHER STATT EINER ZEILE JE SCHREIBZUGRIFF ────────────────
// Eine Verschiebung sind mehrere Zugriffe, ein Neuaufbau loescht alles und fuegt es neu ein. Fuer
// den Athleten zaehlt, was danach anders ist. Deshalb: Stand vorher lesen, schreiben lassen, Stand
// nachher lesen, den Unterschied festhalten. Laeuft in einem Vorgang ein zweiter (der Neuaufbau
// ruft die Beschwerden-Sperre), wird der aeussere zuerst festgehalten: jede Aenderung steht beim
// richtigen Grund.
//
// NIEMAND KANN ES VERGESSEN: die Schreibfunktionen in lib/repo.ts protokollieren selbst, wenn kein
// Vorgang laeuft (imPlanProtokoll). Ein Fehler im Protokoll haelt nie eine Planaenderung auf.
//
// Zwei gleichzeitige Vorgaenge am selben Plan koennen sich eine Aenderung zuschreiben. Das ist
// selten (der Neuaufbau hat eine Sperre) und kostet nur die Zuordnung, keinen Inhalt.

import { AsyncLocalStorage } from "node:async_hooks";
import { and, asc, desc, eq, gte, inArray, isNull, like, lt, ne } from "drizzle-orm";
import { db } from "@/db";
import { planAenderungen } from "@/db/schema";
import { STUFE_DER_QUELLE, type AenderungsQuelle } from "./aenderungsQuelle";
import { wochenAusVermerken, type BestaetigteWoche } from "./bestaetigteWoche";
import { falte } from "./falte";
import { gleicherTitel } from "./planTitel";
import { sonntagDerWoche } from "./planFenster";
import { KONFLIKT_TRENNER, verfallTexte } from "./reizVerfall";
import { STARTWERTE } from "./startwerte";
import { shiftIsoDate, todayIsoZurich, wochenMontag } from "./time";

export type ProtokollZeile = {
  id?: string;
  date: string;
  slot: string;
  title: string;
  detail: string;
  sessionTyp: string | null;
  durationMin: number | null;
  arbeitMin: number | null;
  startTime: string | null;
  herkunft: string;
};
export type ProtokollInhalt = Omit<ProtokollZeile, "id">;
/** `neu` steht auf einem Tag, an dem nichts geplant war; `dazu` neben einer Einheit, die schon dastand. */
export type AenderungsArt = "neu" | "dazu" | "geaendert" | "verschoben" | "entfernt";
export type Unterschied = { art: AenderungsArt; vorher: ProtokollInhalt | null; nachher: ProtokollInhalt | null };

export type Vorgang = {
  quelle: AenderungsQuelle;
  /** Der Grund in einem Satz, wie man ihn dem Athleten sagen wuerde. */
  grund: string;
  /** Soll er davon erfahren, weil es ohne ihn geschah (lib/planMeldung.ts)? Im Gespraech sagt es ihm der Coach selbst. */
  melden?: boolean;
  /** Schreibt auch die Vorschau der naechsten Woche neu. Sie war nie eine Zusage: dort verfaellt kein Reiz. */
  neuaufbau?: true;
};

const FELDER = ["sessionTyp", "durationMin", "arbeitMin", "startTime"] as const;
const inhalt = (z: ProtokollZeile): ProtokollInhalt => ({
  date: z.date,
  slot: z.slot,
  title: z.title,
  detail: z.detail,
  sessionTyp: z.sessionTyp,
  durationMin: z.durationMin,
  arbeitMin: z.arbeitMin,
  startTime: z.startTime,
  herkunft: z.herkunft,
});
/** Nur eine andere Schreibweise («Huefte» → «Hüfte», lib/umlaute.ts) ist keine Aenderung am Plan. */
const gleich = (a: ProtokollZeile, b: ProtokollZeile) => gleicherTitel(a, b) && falte(a.detail) === falte(b.detail) && FELDER.every((f) => a[f] === b[f]);

/**
 * Was ist danach anders? Zusammen gehoeren zwei Zeilen zuerst ueber die id (der Neuaufbau vergibt neue),
 * dann dieselbe Einheit am selben Tag, dann der Platz am Tag, dann der Tag allein, zuletzt dieselbe
 * Einheit an einem anderen Tag. Rein.
 *
 * Die Einheit geht vor dem Platz: rueckt die Kraft auf den Abend, weil am Morgen ein Lauf dazukommt,
 * stand sonst in der Nachricht «Lauf statt Kraft» und darunter «Kraft kommt am Abend dazu».
 */
export function planUnterschied(vorher: readonly ProtokollZeile[], nachher: readonly ProtokollZeile[]): Unterschied[] {
  const alt = new Set(vorher);
  const neu = new Set(nachher);
  const paare: [ProtokollZeile, ProtokollZeile][] = [];
  const ordneZu = (passt: (a: ProtokollZeile, b: ProtokollZeile) => boolean) => {
    for (const a of [...alt]) {
      const b = [...neu].find((x) => passt(a, x));
      if (!b) continue;
      paare.push([a, b]);
      alt.delete(a);
      neu.delete(b);
    }
  };
  ordneZu((a, b) => a.id != null && a.id === b.id);
  ordneZu((a, b) => a.date === b.date && a.slot === b.slot && gleicherTitel(a, b));
  ordneZu((a, b) => a.date === b.date && gleicherTitel(a, b));
  ordneZu((a, b) => a.date === b.date && a.slot === b.slot);
  ordneZu((a, b) => a.date === b.date);
  ordneZu((a, b) => a.sessionTyp !== "ruhe" && gleicherTitel(a, b) && a.sessionTyp === b.sessionTyp && a.durationMin === b.durationMin);
  const out: Unterschied[] = [];
  for (const [a, b] of paare) {
    if (a.date !== b.date) out.push({ art: "verschoben", vorher: inhalt(a), nachher: inhalt(b) });
    else if (!gleich(a, b) || a.slot !== b.slot) out.push({ art: "geaendert", vorher: inhalt(a), nachher: inhalt(b) });
  }
  for (const a of alt) out.push({ art: "entfernt", vorher: inhalt(a), nachher: null });
  const geplant = new Set(vorher.map((z) => z.date));
  for (const b of neu) out.push({ art: geplant.has(b.date) ? "dazu" : "neu", vorher: null, nachher: inhalt(b) });
  const tag = (u: Unterschied) => (u.nachher ?? u.vorher)!.date;
  return out.sort((x, y) => tag(x).localeCompare(tag(y)));
}

/**
 * Aenderungen, mit denen der Athlet innert `stunden` herstellt, was vor einer anderen da stand (Messgroesse
 * auf /admin/technik). Gleich heisst dasselbe wie im Protokoll, dazu Tag und Tagesabschnitt. Jede
 * Aenderung wird hoechstens einmal zurueckgedreht. Rein.
 */
export function zurueckgedreht<T extends { userId: string; createdAt: Date; quelle: string; vorher: ProtokollInhalt | null; nachher: ProtokollInhalt | null }>(zeilen: readonly T[], stunden = 24): T[] {
  const dasselbe = (a: ProtokollInhalt | null, b: ProtokollInhalt | null) => (a && b ? a.date === b.date && a.slot === b.slot && gleich(a, b) : a === b);
  const nachZeit = [...zeilen].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const erledigt = new Set<T>();
  return nachZeit.filter((b, i) => {
    if (b.quelle !== "athlet") return false;
    const a = nachZeit.slice(0, i).findLast(
      (x) =>
        x.userId === b.userId &&
        !erledigt.has(x) &&
        x.createdAt < b.createdAt &&
        b.createdAt.getTime() - x.createdAt.getTime() <= stunden * 3600_000 &&
        dasselbe(x.vorher, b.nachher) &&
        dasselbe(x.nachher, b.vorher),
    );
    if (a) erledigt.add(a).add(b);
    return a !== undefined;
  });
}

type Lauf = {
  userId: string;
  vorgang: Vorgang;
  konflikt: string | null;
  /** Datum → warum ein Reiz an diesem Tag keinen anderen Platz fand (vermerkeVerfall). */
  verfall: Map<string, string>;
  stand: ProtokollZeile[] | null;
};
const laeufe = new AsyncLocalStorage<Lauf>();
/**
 * `grund`: warum neu geplant wird, wenn ein Werkzeug es genauer weiss als der Name des Anstosses (lib/planAusloeser.ts).
 * `angestossen`: ein Neuaufbau ist unterwegs (lib/plan.ts deferPlanRegeneration).
 */
type Gespraech = { grund: string | null; angestossen: boolean };
const gespraech = new AsyncLocalStorage<Gespraech>();

/** Alles darin geschieht in einer Antwort an ihn: der Coach sagt es selbst, keine zweite Nachricht. Verschachtelt bleibt es dieselbe Antwort. */
export const imGespraech = <T>(fn: () => Promise<T>): Promise<T> => (gespraech.getStore() ? fn() : gespraech.run({ grund: null, angestossen: false }, fn));

/** Die Antwort, in der das hier geschieht, oder null. Was sie nur anstoesst (ein Neuaufbau), kann sie ihm noch nicht sagen. */
export const laufendesGespraech = (): Gespraech | null => gespraech.getStore() ?? null;

async function liesStand(userId: string): Promise<ProtokollZeile[] | null> {
  try {
    // Die Plan-Tabelle liest nur lib/repo.ts; dynamisch, weil repo.ts dieses Modul laedt.
    const { getPlanStandAb } = await import("./repo");
    return await getPlanStandAb(userId, shiftIsoDate(todayIsoZurich(), -1));
  } catch (err) {
    console.error(`Planprotokoll ${userId}: Stand nicht lesbar:`, err);
    return null;
  }
}

/** Haelt fest, was sich seit dem letzten Stand geaendert hat, und macht den neuen zum Ausgangspunkt. */
async function halteFest(lauf: Lauf): Promise<void> {
  if (lauf.stand == null) return;
  const jetzt = await liesStand(lauf.userId);
  if (jetzt == null) return;
  const unterschied = planUnterschied(lauf.stand, jetzt);
  lauf.stand = jetzt;
  if (unterschied.length === 0) return;
  const { quelle, grund, melden, neuaufbau } = lauf.vorgang;
  const erfaehrtEs = laufendesGespraech() != null || melden !== true;
  const heute = todayIsoZurich();
  const verfall = verfallTexte(unterschied, { ab: heute, ...(neuaufbau ? { bis: sonntagDerWoche(heute) } : {}) });
  // Wer selbst keinen Platz fand, kennt den Grund genauer als die Rechnung: sein Satz steht statt ihrem.
  for (const [datum, text] of [...lauf.verfall]) {
    const amTag = unterschied.filter((u) => u.nachher?.date === datum);
    const u = amTag.find((x) => x.nachher!.sessionTyp === "z1z2") ?? amTag[0];
    if (!u) continue;
    verfall.set(u, text);
    lauf.verfall.delete(datum);
  }
  try {
    await db.insert(planAenderungen).values(
      unterschied.map((u) => ({
        userId: lauf.userId,
        quelle,
        stufe: STUFE_DER_QUELLE[quelle],
        grund: grund.slice(0, 300),
        konflikt: [verfall.get(u), lauf.konflikt].filter(Boolean).join(KONFLIKT_TRENNER).slice(0, 1000) || null,
        art: u.art,
        datum: (u.nachher ?? u.vorher)!.date,
        slot: (u.nachher ?? u.vorher)!.slot,
        vorher: u.vorher,
        nachher: u.nachher,
        // Eine neue Einheit auf einem leeren Tag ist Planung, keine Aenderung.
        gemeldetAm: erfaehrtEs || u.art === "neu" ? new Date() : null,
      })),
    );
  } catch (err) {
    console.error(`Planprotokoll ${lauf.userId}: Eintrag nicht geschrieben (${unterschied.length} Aenderungen, ${quelle}):`, err);
  }
}

/** Fuehrt `fn` als einen Vorgang aus und schreibt danach, was sich am Plan geaendert hat. */
export async function mitPlanProtokoll<T>(userId: string, vorgang: Vorgang, fn: () => Promise<T>): Promise<T> {
  const aussen = laeufe.getStore();
  const verschachtelt = aussen?.userId === userId ? aussen : null;
  if (verschachtelt) await halteFest(verschachtelt);
  const lauf: Lauf = { userId, vorgang, konflikt: null, verfall: new Map(), stand: await liesStand(userId) };
  try {
    return await laeufe.run(lauf, fn);
  } finally {
    await halteFest(lauf);
    if (verschachtelt && lauf.stand) verschachtelt.stand = lauf.stand;
  }
}

/** Fuer die Schreibfunktionen selbst (lib/repo.ts): im laufenden Vorgang nichts Eigenes, sonst ein eigener. */
export async function imPlanProtokoll<T>(userId: string, vorgang: Vorgang, fn: () => Promise<T>): Promise<T> {
  return laeufe.getStore()?.userId === userId ? fn() : mitPlanProtokoll(userId, vorgang, fn);
}

/** Der Konflikt, der auf ausdruecklichen Wunsch oder aus Sicherheit in Kauf genommen wurde. */
export function vermerkeKonflikt(texte: readonly string[]): void {
  const lauf = laeufe.getStore();
  if (lauf && texte.length > 0) lauf.konflikt = texte.join(KONFLIKT_TRENNER).slice(0, 1000);
}

/** Ein Reiz an diesem Tag wird locker, weil die Woche keinen anderen Platz hat (lib/reizVerfall.ts verfallOhnePlatz). */
export function vermerkeVerfall(datum: string, text: string): void {
  laeufe.getStore()?.verfall.set(datum, text);
}

export type PlanAenderung = typeof planAenderungen.$inferSelect;

/** Was ohne ihn geschah und er noch nicht weiss, das Aelteste zuerst. */
export async function ungemeldeteAenderungen(userId: string): Promise<PlanAenderung[]> {
  return db
    .select()
    .from(planAenderungen)
    .where(and(eq(planAenderungen.userId, userId), isNull(planAenderungen.gemeldetAm)))
    .orderBy(asc(planAenderungen.createdAt), asc(planAenderungen.datum));
}

/** Was sich seit diesem Zeitpunkt an geplanten Tagen geaendert hat, das Neueste zuerst. */
export async function aenderungenSeit(userId: string, seit: Date, hoechstens = 60): Promise<PlanAenderung[]> {
  return db
    .select()
    .from(planAenderungen)
    .where(and(eq(planAenderungen.userId, userId), gte(planAenderungen.createdAt, seit), ne(planAenderungen.art, "neu")))
    .orderBy(desc(planAenderungen.createdAt), asc(planAenderungen.datum))
    .limit(hoechstens);
}

/**
 * Die Wochen ab der laufenden, die er nach der Rueckfrage mit mehr Minuten wollte, samt dem, was darin noch
 * im Plan steht (lib/bestaetigteWoche.ts). Fast immer leer: dann ist es eine einzige kleine Abfrage.
 */
export async function ladeBestaetigteWochen(userId: string, heute: string): Promise<BestaetigteWoche[]> {
  const vermerke = await db
    .select({ konflikt: planAenderungen.konflikt, datum: planAenderungen.datum })
    .from(planAenderungen)
    .where(
      and(
        eq(planAenderungen.userId, userId),
        gte(planAenderungen.datum, wochenMontag(heute)),
        // Nur, was er oder sein Trainer ausdruecklich wollte. Ein Rest im Neuaufbau ist keine Zusage.
        eq(planAenderungen.stufe, STUFE_DER_QUELLE.athlet),
        like(planAenderungen.konflikt, "%Woche ab %"),
      ),
    );
  const wochen = wochenAusVermerken(vermerke, heute);
  if (wochen.length === 0) return [];
  const { getPlannedWorkouts } = await import("./repo");
  const plan = (await getPlannedWorkouts(userId)).filter((w) => w.date >= heute && w.herkunft !== "standard");
  return wochen.map((w) => ({ ...w, zeilen: plan.filter((z) => wochenMontag(z.date) === w.montag).map((z) => ({ ...z, watchSport: z.watchPlan?.sport ?? null })) }));
}

export async function alsGemeldetMarkieren(userId: string, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  await db
    .update(planAenderungen)
    .set({ gemeldetAm: new Date() })
    .where(and(eq(planAenderungen.userId, userId), inArray(planAenderungen.id, [...ids])));
}

/** Aelter als die Aufbewahrung braucht niemand mehr (lib/startwerte.ts planProtokoll). */
export async function raeumePlanProtokollAuf(userId: string): Promise<void> {
  const vor = new Date(Date.now() - STARTWERTE.planProtokoll.aufbewahrenTage * 86_400_000);
  await db.delete(planAenderungen).where(and(eq(planAenderungen.userId, userId), lt(planAenderungen.createdAt, vor)));
}
