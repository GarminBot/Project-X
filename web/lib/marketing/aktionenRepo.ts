// Vorschlagen, pruefen, entscheiden, ausfuehren — der Weg jeder Aktion.
//
//   schlageVor()   Katalog → Leitplanken → Marke & Recht (Code, dann zweite
//                  Meinung) → Stufe: selbst freigegeben oder „wartet“ auf dich
//   entscheide()   dein Ja / Nein / „ändern: …“ — nur solange sie wartet
//   fuehreAus()    nur „freigegeben“, und nur EINMAL: der Uebergang
//                  freigegeben → ausfuehrung ist ein bedingtes UPDATE, wer ihn
//                  gewinnt, fuehrt aus (zwei Takte, ein Doppelklick auf
//                  Telegram — es gibt nur einen Gewinner)
//   verfalle()     Schweigen heisst Nein: nach freigabeStunden „verfallen“
//
// ── WAS DER CODE ENTSCHEIDET, NICHT DIE ROLLE ──────────────────────────────
//
// Ob die Aktion ueberhaupt existiert (Katalog), wie riskant sie ist (Stufe),
// ob Geld da ist (Leitplanken), ob der Text hinaus darf (pruefung.ts). Die
// Rolle bekommt bei jeder Ablehnung den Grund zurueck und kann es besser
// machen — aber nie um die Grenze herum.

import { and, desc, eq, inArray, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { marketingAktionen, marketingBilder } from "@/db/schema";
import { darfSelbst, eigeneBilder, lesePruefbar, type Kontext, type Pruefbare } from "./aktionen";
import { pruefeText, urteil, type Befund } from "./pruefung";
import type { MarketingEinstellungen } from "./einstellungen";
import type { RolleId } from "./rollen";

export type Pruefung = {
  urteil: "freigeben" | "aendern" | "sperren";
  befunde: Befund[];
  /** Die zweite Meinung der Rolle „Marke & Recht“ — fehlt, wenn schon der Code gesperrt hat oder nichts oeffentlich ist. */
  zweiteMeinung?: { urteil: "freigeben" | "aendern" | "sperren"; gruende: string[]; aenderung: string } | null;
  /** Wie viele Folien selbst gestaltet sind — deren Bild prueft der Code nicht, nur titel/text (Freigaben zeigt den Hinweis). */
  eigeneBilder?: number;
};

/** Die zweite Meinung — eingesteckt, damit Tests sie ersetzen koennen (lib/marketing/rechtMeinung.ts im Betrieb). */
export type ZweiteMeinung = (p: Pruefbare) => Promise<Pruefung["zweiteMeinung"]>;

/** Was eine Aktion ueber Geld und Kapazitaet wissen muss — vom Aufrufer aus der Lage gefuellt. */
export type Geldlage = {
  werbebudgetRappen: number;
  kapazitaet: { ok: boolean; grund: string };
};

export type Vorschlag = {
  rolle: RolleId;
  laufId: string | null;
  typ: string;
  nutzlast: unknown;
  begruendung: string;
  erwartung?: string;
  /** Fruehestens dann ausfuehren (geplante Beitraege). */
  ausfuehrenAb?: Date | null;
  einst: MarketingEinstellungen;
  kontext?: Partial<Kontext>;
  geld: Geldlage;
  zweiteMeinung?: ZweiteMeinung;
  jetzt?: Date;
};

export type VorschlagErgebnis =
  | { status: "ungueltig"; text: string }
  | { status: "blockiert"; id: string; text: string }
  | { status: "wartet"; id: string; text: string; stufe: number }
  | { status: "freigegeben"; id: string; text: string; stufe: number };

const WACHSTUM = new Set(["google.kampagne", "meta.kampagne"]);

function befundText(b: Befund[]): string {
  return b.map((x) => `- ${x.regel}${x.stelle ? ` („${x.stelle}“)` : ""}`).join("\n");
}

export async function schlageVor(v: Vorschlag): Promise<VorschlagErgebnis> {
  const jetzt = v.jetzt ?? new Date();
  const kontext: Kontext = { maxAenderung: v.einst.tagesAenderungMax, ...v.kontext };
  const gelesen = lesePruefbar(v.rolle, v.typ, v.nutzlast, kontext);
  if (!gelesen.ok) return { status: "ungueltig", text: gelesen.fehler };
  const p = gelesen.p;
  // Eigene Folien (Claude Code): das Bild muss es geben, im Format seines
  // Einsatzes. Ein erfundenes oder falsch geschnittenes Bild ist ein Fehler
  // der Rolle — keine Zeile, nur der Grund, damit sie es richtig hochlaedt.
  const eigene = eigeneBilder(p.eintrag.typ, p.nutzlast);
  if (eigene.length) {
    const da = await db
      .select({ id: marketingBilder.id, format: marketingBilder.format })
      .from(marketingBilder)
      .where(inArray(marketingBilder.id, [...new Set(eigene.map((b) => b.id))]));
    const format = new Map(da.map((b) => [b.id, b.format]));
    for (const b of eigene) {
      if (!format.has(b.id)) return { status: "ungueltig", text: `Das Bild ${b.id} gibt es nicht — erst hochladen (POST /api/marketing/arbeiter/bild), dann die Bild-ID verwenden.` };
      if (format.get(b.id) !== b.format) return { status: "ungueltig", text: `Das Bild ${b.id} ist im Format ${format.get(b.id)} hochgeladen, hier braucht es ${b.format}.` };
    }
  }
  const begruendung = String(v.begruendung ?? "").trim().slice(0, 2000) || "(keine Begründung)";
  const erwartung = v.erwartung ? String(v.erwartung).trim().slice(0, 1000) : null;

  const blockiere = async (grund: string, pruefung?: Pruefung): Promise<VorschlagErgebnis> => {
    const [row] = await db
      .insert(marketingAktionen)
      .values({
        rolle: v.rolle,
        laufId: v.laufId,
        typ: p.eintrag.typ,
        nutzlast: p.nutzlast,
        titel: p.titel,
        begruendung,
        erwartung,
        stufe: p.stufe,
        status: "blockiert",
        pruefung: pruefung ?? { urteil: "sperren", befunde: [{ stufe: "sperren", regel: grund, stelle: "" }] },
        entschiedenVon: "code",
        entschiedenAm: jetzt,
      })
      .returning({ id: marketingAktionen.id });
    return { status: "blockiert", id: row.id, text: grund };
  };

  // ── Leitplanken: Geld und Kapazitaet ────────────────────────────────────
  if (p.eintrag.kostetGeld) {
    if (!v.einst.werbungFreigegeben) {
      return blockiere("Bezahlte Werbung ist nicht freigegeben — der Inhaber schaltet sie in den Einstellungen ein, sobald Messung und Probezeit stehen.");
    }
    if (p.eintrag.typ === "budget.verteilen") {
      const summe = Math.round(((p.nutzlast.google as number) + (p.nutzlast.meta as number)) * 100);
      if (summe > v.geld.werbebudgetRappen) {
        return blockiere(`Die Verteilung (${(summe / 100).toFixed(2)} CHF) übersteigt das Werbebudget der Leitplanken (${(v.geld.werbebudgetRappen / 100).toFixed(2)} CHF pro Monat).`);
      }
    }
    // Eine neue Kampagne, deren Tagesbudget ueber einen Monat mehr kostet, als
    // die Werbung insgesamt haben darf, zoege sonst am naechsten Tag die
    // Notbremse — besser gar nicht erst anlegen.
    if ((p.eintrag.typ === "google.kampagne" || p.eintrag.typ === "meta.kampagne") && Math.round((p.nutzlast.tagesbudgetChf as number) * 100) * 30 > v.geld.werbebudgetRappen) {
      return blockiere(`${(p.nutzlast.tagesbudgetChf as number).toFixed(2)} CHF pro Tag sind über einen Monat mehr als das Werbebudget (${(v.geld.werbebudgetRappen / 100).toFixed(2)} CHF).`);
    }
    const waechst =
      WACHSTUM.has(p.eintrag.typ) ||
      ((p.eintrag.typ === "google.status" || p.eintrag.typ === "meta.status") && p.nutzlast.status === "einschalten") ||
      ((p.eintrag.typ === "google.budget" || p.eintrag.typ === "meta.budget") &&
        kontext.tagesbudgetAltRappen !== undefined &&
        Math.round((p.nutzlast.tagesbudgetChf as number) * 100) > kontext.tagesbudgetAltRappen);
    if (waechst && !v.geld.kapazitaet.ok) {
      return blockiere(`Kein Wachstum: ${v.geld.kapazitaet.grund}.`);
    }
  }

  // ── Marke & Recht ───────────────────────────────────────────────────────
  let pruefung: Pruefung | null = null;
  if (p.eintrag.oeffentlich) {
    const befunde = p.texte.flatMap((t) => pruefeText(t.text, { art: t.art, jetzt }));
    pruefung = { urteil: urteil(befunde), befunde, ...(eigene.length ? { eigeneBilder: eigene.length } : {}) };
    if (pruefung.urteil !== "freigeben") {
      const r = await blockiere("Marke & Recht (Prüfung im Code)", pruefung);
      return { ...r, text: `Marke & Recht hat den Vorschlag ${pruefung.urteil === "sperren" ? "gesperrt" : "zur Änderung zurückgegeben"}:\n${befundText(befunde)}\nÜberarbeite ihn und schlag ihn neu vor.` };
    }
    if (v.zweiteMeinung) {
      let zweite: Pruefung["zweiteMeinung"] = null;
      try {
        zweite = await v.zweiteMeinung(p);
      } catch (err) {
        // Ohne zweite Meinung geht nichts selbst hinaus: der Vorschlag wartet
        // dann auf dich, mit dem Vermerk, dass die Pruefung ausfiel.
        console.error("[Marketing] Zweite Meinung fehlgeschlagen:", err);
        zweite = { urteil: "aendern", gruende: ["Die Prüfung durch Marke & Recht ist ausgefallen — bitte selbst lesen."], aenderung: "" };
      }
      pruefung.zweiteMeinung = zweite;
      if (zweite?.urteil === "sperren") {
        const r = await blockiere("Marke & Recht (zweite Meinung)", pruefung);
        return { ...r, text: `Marke & Recht hat gesperrt:\n${zweite.gruende.map((g) => `- ${g}`).join("\n")}${zweite.aenderung ? `\nVorschlag: ${zweite.aenderung}` : ""}` };
      }
    }
  }

  // ── Stufe: selbst oder du ───────────────────────────────────────────────
  const autonomie = v.einst.autonomie[v.rolle] ?? 1;
  // Eine zweite Meinung mit „aendern“ nimmt der Rolle die Selbstfreigabe —
  // dann liest du es, egal welche Stufe eingestellt ist.
  // Ein selbst gestaltetes Bild kann der Code nicht lesen (nur titel/text) —
  // es geht deshalb nie ohne deinen Blick hinaus, egal welche Stufe.
  const selbst = darfSelbst(p.stufe, autonomie) && pruefung?.zweiteMeinung?.urteil !== "aendern" && eigene.length === 0;
  const status = selbst ? "freigegeben" : "wartet";
  const [row] = await db
    .insert(marketingAktionen)
    .values({
      rolle: v.rolle,
      laufId: v.laufId,
      typ: p.eintrag.typ,
      nutzlast: p.nutzlast,
      titel: p.titel,
      begruendung,
      erwartung,
      stufe: p.stufe,
      status,
      pruefung,
      entschiedenVon: selbst ? `rolle:${v.rolle}` : null,
      entschiedenAm: selbst ? jetzt : null,
      faelligBis: selbst ? null : new Date(jetzt.getTime() + v.einst.freigabeStunden * 3_600_000),
      ausfuehrenAb: v.ausfuehrenAb ?? null,
    })
    .returning({ id: marketingAktionen.id });
  return selbst
    ? { status: "freigegeben", id: row.id, stufe: p.stufe, text: `Freigegeben im Rahmen deiner Stufe (${autonomie}) — wird ${v.ausfuehrenAb ? `ab ${v.ausfuehrenAb.toISOString().slice(0, 16)} UTC` : "im nächsten Schritt"} ausgeführt.` }
    : { status: "wartet", id: row.id, stufe: p.stufe, text: `Wartet auf das Ja des Inhabers (nötige Stufe ${p.stufe}, deine Stufe ${autonomie}). Ohne Antwort verfällt der Vorschlag nach ${v.einst.freigabeStunden} Stunden.` };
}

export type Entscheid = "ja" | "nein" | "aendern";

/**
 * Deine Entscheidung. Wirkt nur auf eine Aktion, die WARTET — eine schon
 * entschiedene, verfallene oder ausgefuehrte bleibt, wie sie ist (zweiter
 * Tipp auf Telegram, alter Tab).
 */
export async function entscheide(id: string, e: Entscheid, wunsch?: string, jetzt = new Date()): Promise<{ ok: boolean; status: string; titel?: string }> {
  const neu = e === "ja" ? "freigegeben" : e === "nein" ? "abgelehnt" : "abgelehnt";
  const r = await db
    .update(marketingAktionen)
    .set({
      status: neu,
      entschiedenVon: "du",
      entschiedenAm: jetzt,
      aenderungswunsch: e === "aendern" ? (wunsch ?? "").trim().slice(0, 2000) || "ändern" : null,
      updatedAt: jetzt,
    })
    .where(and(eq(marketingAktionen.id, id), eq(marketingAktionen.status, "wartet")))
    .returning({ status: marketingAktionen.status, titel: marketingAktionen.titel });
  if (r.length === 0) {
    const [jetzig] = await db.select({ status: marketingAktionen.status, titel: marketingAktionen.titel }).from(marketingAktionen).where(eq(marketingAktionen.id, id)).limit(1);
    return { ok: false, status: jetzig?.status ?? "unbekannt", titel: jetzig?.titel };
  }
  return { ok: true, status: r[0].status, titel: r[0].titel };
}

/** Schweigen heisst Nein: was ueber die Frist wartet, verfaellt. */
export async function verfalle(jetzt = new Date()): Promise<number> {
  const r = await db
    .update(marketingAktionen)
    .set({ status: "verfallen", entschiedenVon: "code", entschiedenAm: jetzt, updatedAt: jetzt })
    .where(and(eq(marketingAktionen.status, "wartet"), lt(marketingAktionen.faelligBis, jetzt)))
    .returning({ id: marketingAktionen.id });
  // Freigegeben, aber der Zugang kam nie: nach 14 Tagen weg, ein geplanter
  // Beitrag schon 2 Tage nach seinem Termin. Wer entschieden hat (du), bleibt
  // stehen — verfallen ist sie, weil die Verbindung fehlte, nicht dein Ja.
  const tag = 86_400_000;
  const w = await db
    .update(marketingAktionen)
    .set({
      status: "verfallen",
      ergebnis: sql`${marketingAktionen.ergebnis} || jsonb_build_object('verfallen', ${"Die Verbindung kam nicht rechtzeitig — nichts wurde veröffentlicht."}::text)`,
      updatedAt: jetzt,
    })
    .where(
      and(
        eq(marketingAktionen.status, "freigegeben"),
        sql`${marketingAktionen.ergebnis} ? 'wartetAuf'`,
        or(
          sql`(${marketingAktionen.ergebnis} ->> 'seit')::timestamptz < ${new Date(jetzt.getTime() - WARTEN_AUF_VERBINDUNG_TAGE * tag)}`,
          and(isNotNull(marketingAktionen.ausfuehrenAb), lt(marketingAktionen.ausfuehrenAb, new Date(jetzt.getTime() - GEPLANT_HOECHSTENS_SPAETER_TAGE * tag))),
        ),
      ),
    )
    .returning({ id: marketingAktionen.id });
  return r.length + w.length;
}

/**
 * Das Schloss: freigegeben → ausfuehrung, als EIN bedingtes UPDATE. Wer es
 * gewinnt, bekommt die Zeile; jeder weitere Versuch (zweiter Takt, Telegram-
 * Knopf waehrend des Takts) bekommt null — auch wenn er die Aktion vorher
 * noch als „freigegeben“ gelesen hat.
 */
export async function beanspruche(id: string, jetzt = new Date()) {
  const [a] = await db
    .update(marketingAktionen)
    .set({ status: "ausfuehrung", updatedAt: jetzt })
    .where(and(eq(marketingAktionen.id, id), eq(marketingAktionen.status, "freigegeben")))
    .returning();
  return a ?? null;
}

/** Die Ausfuehrung einer Aktion — eingesteckt (lib/marketing/ausfuehrung.ts im Betrieb, eine Attrappe im Test). */
export type Ausfuehrer = (a: { id: string; typ: string; nutzlast: Record<string, unknown>; rolle: string }) => Promise<{ ergebnis: unknown; rueckgaengig?: unknown }>;

/**
 * Fuehrt aus, was freigegeben und faellig ist — jede Aktion genau einmal.
 * Der Uebergang freigegeben → ausfuehrung ist das Schloss.
 */
export async function fuehreFaelligeAus(ausfuehrer: Ausfuehrer, opts: { jetzt?: Date; nurId?: string; max?: number } = {}): Promise<{ id: string; status: string; fehler?: string }[]> {
  const jetzt = opts.jetzt ?? new Date();
  const kandidaten = await db
    .select({ id: marketingAktionen.id })
    .from(marketingAktionen)
    .where(
      and(
        eq(marketingAktionen.status, "freigegeben"),
        or(isNull(marketingAktionen.ausfuehrenAb), lte(marketingAktionen.ausfuehrenAb, jetzt)),
        opts.nurId ? eq(marketingAktionen.id, opts.nurId) : undefined,
      ),
    )
    .orderBy(marketingAktionen.createdAt)
    .limit(opts.max ?? 10);
  const raus: { id: string; status: string; fehler?: string }[] = [];
  for (const k of kandidaten) {
    const a = await beanspruche(k.id, jetzt);
    if (!a) continue;
    try {
      const r = await ausfuehrer({ id: a.id, typ: a.typ, nutzlast: a.nutzlast as Record<string, unknown>, rolle: a.rolle });
      await db
        .update(marketingAktionen)
        .set({ status: "ausgefuehrt", ausgefuehrtAm: new Date(), ergebnis: (r.ergebnis ?? null) as never, rueckgaengig: (r.rueckgaengig ?? null) as never, updatedAt: new Date() })
        .where(eq(marketingAktionen.id, a.id));
      raus.push({ id: a.id, status: "ausgefuehrt" });
    } catch (err) {
      const fehler = err instanceof Error ? err.message : String(err);
      // OHNE VERBINDUNG IST NOCH NICHTS HINAUSGEGANGEN. Die Adapter werfen
      // NichtVerbunden (lib/marketing/zugaenge.ts), BEVOR sie die Plattform
      // ansprechen — ein zweiter Versuch ist also gefahrlos. Die Aktion bleibt
      // freigegeben und geht hinaus, sobald der Zugang steht. Vorher wurde sie
      // „fehlgeschlagen“, und dein Ja samt der Arbeit der Rolle war verloren,
      // nur weil du freigegeben hattest, bevor GitHub verbunden war
      // (10.10.2026, der erste Wissensartikel).
      const ohne = ohneVerbindung(err);
      if (ohne) {
        const vorher = a.ergebnis as WarteAufVerbindung | null;
        const ergebnis: WarteAufVerbindung = { wartetAuf: ohne, hinweis: fehler.slice(0, 500), seit: vorher?.wartetAuf && vorher.seit ? vorher.seit : jetzt.toISOString() };
        await db
          .update(marketingAktionen)
          .set({ status: "freigegeben", ergebnis: ergebnis as never, updatedAt: new Date() })
          .where(eq(marketingAktionen.id, a.id));
        raus.push({ id: a.id, status: "wartet-verbindung", fehler });
        continue;
      }
      await db
        .update(marketingAktionen)
        .set({ status: "fehlgeschlagen", ergebnis: { fehler: fehler.slice(0, 2000) } as never, updatedAt: new Date() })
        .where(eq(marketingAktionen.id, a.id));
      raus.push({ id: a.id, status: "fehlgeschlagen", fehler });
    }
  }
  return raus;
}

/** Was im Ergebnis einer freigegebenen Aktion steht, solange ihr Zugang fehlt. */
export type WarteAufVerbindung = { wartetAuf: string; hinweis: string; seit: string };

/**
 * Die Plattform, wenn der Fehler „nicht verbunden“ heisst — sonst null.
 * Am Namen erkannt statt mit instanceof: so muss dieses Modul den Tresor
 * (zugaenge.ts → vault.ts) nicht laden, und eine zweite Kopie der Klasse
 * (Bundler, Test-Lader) fiele nicht durch.
 */
export function ohneVerbindung(err: unknown): string | null {
  if (!(err instanceof Error) || err.name !== "NichtVerbunden") return null;
  const p = (err as Error & { plattform?: unknown }).plattform;
  return typeof p === "string" && p ? p : "Plattform";
}

/** Wie lange eine freigegebene Aktion auf ihren Zugang wartet, bevor sie verfaellt. */
export const WARTEN_AUF_VERBINDUNG_TAGE = 14;
/** Ein geplanter Beitrag verfaellt schon so lange nach seinem Termin — ein „Montags“-Post am Donnerstag waere schlimmer als keiner. */
export const GEPLANT_HOECHSTENS_SPAETER_TAGE = 2;

/** Der Text, mit dem NichtVerbunden endet (lib/marketing/zugaenge.ts) — nur fuer die Zeilen von vor dem 10.10.2026. */
const NICHT_VERBUNDEN_ENDE = " ist nicht verbunden — verbinden unter /admin/marketing/einstellungen";

/**
 * Holt zurueck, was vor dem 10.10.2026 an einer fehlenden Verbindung
 * „fehlgeschlagen“ ist: erkannt am woertlichen Ende der Meldung von
 * NichtVerbunden, nie ausgefuehrt. Danach wartet es wie jede neue Aktion.
 * Gefahrlos aus demselben Grund wie oben — bis zu dieser Meldung hatte der
 * Adapter die Plattform nicht angesprochen.
 */
export async function belebeOhneVerbindung(jetzt = new Date()): Promise<number> {
  const fehler = sql`${marketingAktionen.ergebnis} ->> 'fehler'`;
  const r = await db
    .update(marketingAktionen)
    .set({
      status: "freigegeben",
      ergebnis: sql`jsonb_build_object('wartetAuf', left(${fehler}, ${-NICHT_VERBUNDEN_ENDE.length}::int), 'hinweis', ${fehler}, 'seit', to_jsonb(${marketingAktionen.updatedAt}))`,
      updatedAt: jetzt,
    })
    .where(
      and(
        eq(marketingAktionen.status, "fehlgeschlagen"),
        isNull(marketingAktionen.ausgefuehrtAm),
        sql`right(${fehler}, ${NICHT_VERBUNDEN_ENDE.length}::int) = ${NICHT_VERBUNDEN_ENDE}`,
      ),
    )
    .returning({ id: marketingAktionen.id });
  return r.length;
}

/**
 * Eine haengengebliebene Ausfuehrung (Funktion beendet, bevor das Ergebnis
 * geschrieben war) wird nach 15 Minuten als fehlgeschlagen markiert — NICHT
 * wiederholt: ob die Plattform den Auftrag angenommen hat, weiss niemand,
 * und eine Anzeige zweimal ist schlimmer als keine.
 */
export async function raeumeHaengendeAuf(jetzt = new Date()): Promise<number> {
  const r = await db
    .update(marketingAktionen)
    .set({ status: "fehlgeschlagen", ergebnis: { fehler: "Ausführung abgebrochen — ob die Plattform den Auftrag angenommen hat, ist unbekannt. Bitte im Konto der Plattform nachsehen." } as never, updatedAt: jetzt })
    .where(and(eq(marketingAktionen.status, "ausfuehrung"), lt(marketingAktionen.updatedAt, new Date(jetzt.getTime() - 15 * 60_000))))
    .returning({ id: marketingAktionen.id });
  return r.length;
}

/** Die letzten Aktionen einer Rolle — fuer ihre Lage (was wurde aus meinen Vorschlaegen?). */
export async function letzteAktionen(rolle: RolleId, n = 12) {
  return db
    .select({
      id: marketingAktionen.id,
      typ: marketingAktionen.typ,
      titel: marketingAktionen.titel,
      status: marketingAktionen.status,
      aenderungswunsch: marketingAktionen.aenderungswunsch,
      pruefung: marketingAktionen.pruefung,
      ergebnis: marketingAktionen.ergebnis,
      createdAt: marketingAktionen.createdAt,
    })
    .from(marketingAktionen)
    .where(eq(marketingAktionen.rolle, rolle))
    .orderBy(desc(marketingAktionen.createdAt))
    .limit(n);
}

export async function wartende() {
  return db.select().from(marketingAktionen).where(eq(marketingAktionen.status, "wartet")).orderBy(desc(marketingAktionen.createdAt));
}

export async function aktionenMitStatus(status: string[], n = 50) {
  return db.select().from(marketingAktionen).where(inArray(marketingAktionen.status, status)).orderBy(desc(marketingAktionen.updatedAt)).limit(n);
}
