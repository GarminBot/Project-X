// Laedt die Messgroessen aus Abschnitt 11 (lib/messgroessenBetrieb.ts) fuer /admin/technik: alle Konten,
// acht Wochen, dazu der Vergleich fuer den Modelltest. Nur auf Klick, wie die Karte daneben.

import { and, eq, gte, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { apiUsage, bewertungen, planAenderungen, sentNotifications, userModelSettings, users } from "@/db/schema";
import { groupLikelyDuplicateActivities } from "./analyticsShaping";
import { gespraechsGedaechtnis } from "./engines/gedaechtnisGespraech";
import { leseAussagen } from "./heartbeat";
import { messWochen } from "./messgroessen";
import { bereiteVor, betriebsZeilen, kostenJeMonat, type AufrufTag, type BetriebRoh, type BetriebZeile, type EinheitNotiz, type KostenMonat, type Seite } from "./messgroessenBetrieb";
import { PLANZAHL_ART, planZahlAus } from "./messgroessenPlan";
import { zurueckgedreht } from "./planProtokoll";
import { getMemoryEntries, getZeilenFuerMessgroessen } from "./repo";
import { shiftIsoDate, todayIsoIn, wochenMontag } from "./time";

const WOCHEN = 8;
/** Weiter zurueck geht auch ein Vergleich nicht: gelesen werden alle Nachrichten seither. */
const VERGLEICH_TAGE = 180;

/** Wer zaehlt: alle, die Konten mit eigenem Planungsmodell (die Testgruppe), oder alle uebrigen. */
export const GRUPPEN = { alle: "alle Konten", test: "Konten mit eigenem Modell für die Planung", rest: "alle übrigen Konten" } as const;
export type Gruppe = keyof typeof GRUPPEN;
export type VergleichSeite = { von: string; bis: string; gruppe: Gruppe };
export type Vergleich = readonly [VergleichSeite, VergleichSeite];

export type BetriebStand = {
  wochen: string[];
  zeilen: BetriebZeile[];
  vergleich: { seiten: Vergleich; konten: [number, number]; zeilen: BetriebZeile[] };
  kosten: KostenMonat[];
};

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const datum = (wert: string | undefined, sonst: string, heute: string): string => {
  if (!wert || !ISO.test(wert) || Number.isNaN(Date.parse(wert))) return sonst;
  const frueh = shiftIsoDate(heute, -VERGLEICH_TAGE);
  return wert < frueh ? frueh : wert > heute ? heute : wert;
};

/** Die Eingabe des Formulars. Ohne sie: die letzten zwei ganzen Wochen gegen die zwei davor, alle Konten. */
export function vergleichAus(q: Record<string, string | undefined>, heute: string): Vergleich {
  const montag = wochenMontag(heute);
  const seite = (n: "a" | "b", von: string, bis: string): VergleichSeite => {
    const [x, y] = [datum(q[`${n}von`], von, heute), datum(q[`${n}bis`], bis, heute)].sort();
    const g = q[`${n}wer`];
    return { von: x, bis: y, gruppe: g === "test" || g === "rest" ? g : "alle" };
  };
  return [seite("a", shiftIsoDate(montag, -28), shiftIsoDate(montag, -15)), seite("b", shiftIsoDate(montag, -14), shiftIsoDate(montag, -1))];
}

async function ladeRoh(ab: string): Promise<{ roh: BetriebRoh; aufrufeMonate: AufrufTag[]; testgruppe: Set<string>; konten: Set<string> }> {
  const seit = new Date(`${ab}T00:00:00Z`);
  const monate = `${shiftIsoDate(`${todayIsoIn(null).slice(0, 7)}-01`, -40).slice(0, 7)}-01`;
  const ortsTag = sql<string>`to_char(${apiUsage.createdAt} at time zone 'Europe/Zurich', 'YYYY-MM-DD')`;
  const [z, gezaehlt, aufrufe, plaene, aenderungen, sterne, wahl, konten] = await Promise.all([
    getZeilenFuerMessgroessen(seit),
    leseAussagen(),
    db
      .select({
        userId: apiUsage.userId,
        tag: ortsTag,
        etikett: apiUsage.label,
        aufrufe: sql<number>`count(*)::int`,
        // Ein gescheiterter Aufruf steht mit null Token da und zoege den Schnitt nach unten.
        mitEingabe: sql<number>`(count(*) filter (where ${apiUsage.inputTokens} + ${apiUsage.cacheReadTokens} + ${apiUsage.cacheWriteTokens} > 0))::int`,
        eingabe: sql<number>`coalesce(sum(${apiUsage.inputTokens} + ${apiUsage.cacheReadTokens} + ${apiUsage.cacheWriteTokens}), 0)::float8`,
        usd: sql<number>`coalesce(sum(${apiUsage.costUsd}), 0)::float8`,
      })
      .from(apiUsage)
      .where(gte(apiUsage.createdAt, new Date(`${ab < monate ? ab : monate}T00:00:00Z`)))
      .groupBy(apiUsage.userId, sql`2`, apiUsage.label),
    db
      .select({ userId: sentNotifications.userId, schluessel: sentNotifications.dedupKey })
      .from(sentNotifications)
      .where(and(eq(sentNotifications.kind, PLANZAHL_ART), gte(sentNotifications.createdAt, seit))),
    db.select().from(planAenderungen).where(gte(planAenderungen.createdAt, seit)),
    db
      .select({ userId: bewertungen.userId, am: bewertungen.bewertetAm, wert: bewertungen.wert })
      .from(bewertungen)
      .where(and(isNotNull(bewertungen.bewertetAm), isNotNull(bewertungen.wert), gte(bewertungen.bewertetAm, seit))),
    db.select({ userId: userModelSettings.userId }).from(userModelSettings).where(isNotNull(userModelSettings.planModel)),
    db.select({ id: users.id }).from(users),
  ]);

  const jeKonto = new Map<string, typeof z.einheiten>();
  for (const e of z.einheiten) (jeKonto.get(e.userId) ?? jeKonto.set(e.userId, []).get(e.userId)!).push(e);
  const einheiten = [...jeKonto].flatMap(([userId, liste]) =>
    groupLikelyDuplicateActivities(liste).map((g): EinheitNotiz => ({ userId, notizen: g.activities.flatMap((a) => (a.coachNote ? [a.coachNote] : [])) })),
  );
  const gedaechtnis = new Map<string, number>();
  // Der Reihe nach: ein Dutzend Konten, und der Pooler hat wenige Verbindungen.
  for (const k of konten) {
    const zeichen = gespraechsGedaechtnis(await getMemoryEntries(k.id)).text.length;
    if (zeichen > 0) gedaechtnis.set(k.id, zeichen);
  }
  return {
    roh: {
      nachrichten: z.nachrichten,
      einheiten,
      aufrufe,
      plaene: plaene.flatMap((p) => {
        const zahlen = planZahlAus(p.schluessel);
        return zahlen ? [{ userId: p.userId, ...zahlen }] : [];
      }),
      zurueckgedreht: zurueckgedreht(aenderungen).map((a) => ({ userId: a.userId, am: a.createdAt })),
      bewertungen: sterne.flatMap((b) => (b.am && b.wert != null ? [{ userId: b.userId, am: b.am, wert: b.wert }] : [])),
      gedaechtnis,
      gezaehlt,
    },
    aufrufeMonate: aufrufe.filter((a) => a.tag >= monate),
    testgruppe: new Set(wahl.map((w) => w.userId)),
    konten: new Set(konten.map((k) => k.id)),
  };
}

export async function ladeBetrieb(vergleich: Vergleich, jetzt = new Date(), heute = todayIsoIn(null)): Promise<BetriebStand> {
  const wochen = messWochen(heute, WOCHEN);
  const anfang = [wochen[0], ...vergleich.map((s) => s.von)].sort()[0];
  // Einen Tag mehr: was am Sonntag geaendert oder geschrieben wurde, kann am Montag beantwortet werden.
  const { roh, aufrufeMonate, testgruppe, konten } = await ladeRoh(shiftIsoDate(anfang, -1));
  const v = bereiteVor(roh, jetzt);
  const auswahl = (g: Gruppe): Set<string> | undefined => (g === "alle" ? undefined : new Set([...konten].filter((k) => testgruppe.has(k) === (g === "test"))));
  const seiten = vergleich.map((s): Seite => ({ von: s.von, bis: s.bis, konten: auswahl(s.gruppe) }));
  return {
    wochen,
    zeilen: betriebsZeilen(v, wochen.map((w) => ({ von: w, bis: shiftIsoDate(w, 6) }))),
    vergleich: { seiten: vergleich, konten: [(seiten[0].konten ?? konten).size, (seiten[1].konten ?? konten).size], zeilen: betriebsZeilen(v, seiten) },
    kosten: kostenJeMonat(aufrufeMonate),
  };
}
