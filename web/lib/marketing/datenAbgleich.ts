// Der Abgleich im Takt — ohne Modell: Werbekosten holen, Rueckmeldungen an
// die Plattformen senden, die Leistung veroeffentlichter Beitraege nachtragen.
//
// Jeder Schritt laeuft nur, wenn seine Verbindung steht, und faengt seine
// Fehler selbst: ein ausgefallenes Meta darf den Google-Abgleich nicht
// mitreissen. Was schiefging, steht im Ergebnis (und damit auf der Seite).

import { and, eq, gte, inArray, isNotNull, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { marketingHerkunft, marketingInhalte, marketingKosten, marketingRueckmeldungen } from "@/db/schema";
import { fbcAus, type Kontakt } from "./herkunft";
import type { MarketingEinstellungen } from "./einstellungen";
import { verbindungen } from "./zugaenge";

const TAG_MS = 86_400_000;
const isoTag = (d: Date) => d.toISOString().slice(0, 10);

export type Abgleich = { schritt: string; ok: boolean; text: string };

/** Kosten der letzten Tage holen und in marketing_kosten schreiben (ueberschreibt — Plattformen korrigieren nach). */
export async function kostenAbgleich(e: MarketingEinstellungen, jetzt = new Date(), tage = 3): Promise<Abgleich[]> {
  const raus: Abgleich[] = [];
  const v = await verbindungen();
  const von = isoTag(new Date(jetzt.getTime() - tage * TAG_MS));
  const bis = isoTag(jetzt);
  const schreibe = async (plattform: string, zeilen: { datum: string; kampagneId: string; kampagneName: string; kostenRappen: number; klicks: number; impressionen: number; conversions: number }[]) => {
    for (const z of zeilen) {
      await db
        .insert(marketingKosten)
        .values({ ...z, plattform, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: [marketingKosten.datum, marketingKosten.plattform, marketingKosten.kampagneId],
          set: { kampagneName: z.kampagneName, kostenRappen: z.kostenRappen, klicks: z.klicks, impressionen: z.impressionen, conversions: z.conversions, updatedAt: new Date() },
        });
    }
  };
  if (v.google.verbunden && e.konten.googleAdsKunde) {
    try {
      const { googleKostenTage } = await import("./plattformen/google");
      const z = await googleKostenTage(e, von, bis);
      await schreibe("google", z);
      raus.push({ schritt: "Kosten Google", ok: true, text: `${z.length} Zeilen (${von} bis ${bis})` });
    } catch (err) {
      raus.push({ schritt: "Kosten Google", ok: false, text: err instanceof Error ? err.message : String(err) });
    }
  }
  if (v.meta.verbunden && e.konten.metaWerbekonto) {
    try {
      const { metaKostenTage } = await import("./plattformen/meta");
      const z = await metaKostenTage(e, von, bis);
      await schreibe("meta", z);
      raus.push({ schritt: "Kosten Meta", ok: true, text: `${z.length} Zeilen (${von} bis ${bis})` });
    } catch (err) {
      raus.push({ schritt: "Kosten Meta", ok: false, text: err instanceof Error ? err.message : String(err) });
    }
  }
  return raus;
}

const META_NAMEN = { registrierung: "Lead", einrichtung: "CompleteRegistration", abo: "Subscribe" } as const;

/**
 * Sendet vorgemerkte Rueckmeldungen. Nur, was eine Einwilligung hat (sonst
 * gaebe es die Zeile gar nicht — lib/marketing/herkunftRepo.ts), und nur an
 * eine verbundene Plattform. Meta nimmt Website-Ereignisse nur bis 7 Tage
 * alt: aelteres wird nicht gesendet, sondern als „uebersprungen“ vermerkt.
 */
export async function rueckmeldungenSenden(e: MarketingEinstellungen, jetzt = new Date()): Promise<Abgleich[]> {
  const raus: Abgleich[] = [];
  const v = await verbindungen();
  const offen = await db
    .select({
      schluessel: marketingRueckmeldungen.schluessel,
      plattform: marketingRueckmeldungen.plattform,
      ereignis: marketingRueckmeldungen.ereignis,
      wertRappen: marketingRueckmeldungen.wertRappen,
      ereignisAm: marketingRueckmeldungen.ereignisAm,
      versuche: marketingRueckmeldungen.versuche,
      letzter: marketingHerkunft.letzter,
      erster: marketingHerkunft.erster,
      userAgent: marketingHerkunft.userAgent,
      ja: marketingHerkunft.werbeEinwilligung,
    })
    .from(marketingRueckmeldungen)
    .innerJoin(marketingHerkunft, eq(marketingHerkunft.userId, marketingRueckmeldungen.userId))
    .where(and(eq(marketingRueckmeldungen.status, "wartet"), lt(marketingRueckmeldungen.versuche, 5)))
    .limit(200);
  const markiere = async (schluessel: string[], status: string, antwort: string) => {
    if (!schluessel.length) return;
    await db
      .update(marketingRueckmeldungen)
      .set({ status, antwort: antwort.slice(0, 500), versuche: sql`${marketingRueckmeldungen.versuche} + 1`, ...(status === "gesendet" ? { gesendetAm: jetzt } : {}) })
      .where(inArray(marketingRueckmeldungen.schluessel, schluessel));
  };
  const kontaktMit = (z: (typeof offen)[number], feld: "gclid" | "gbraid" | "wbraid" | "fbclid"): Kontakt | null => {
    for (const k of [z.letzter, z.erster] as (Kontakt | null)[]) if (k?.[feld]) return k;
    return null;
  };

  const google = offen.filter((z) => z.plattform === "google" && z.ja);
  if (google.length && v.google.verbunden && e.konten.googleAdsKunde) {
    const aktion = { registrierung: e.konten.googleAdsConversionRegistrierung, einrichtung: e.konten.googleAdsConversionEinrichtung, abo: e.konten.googleAdsConversionAbo };
    const liste = google
      .map((z) => {
        const ca = aktion[z.ereignis as keyof typeof aktion];
        const k = kontaktMit(z, "gclid") ?? kontaktMit(z, "gbraid") ?? kontaktMit(z, "wbraid");
        if (!ca || !k) return null;
        return {
          schluessel: z.schluessel,
          gclid: k.gclid,
          gbraid: k.gclid ? undefined : k.gbraid,
          wbraid: k.gclid || k.gbraid ? undefined : k.wbraid,
          aktion: ca,
          zeit: z.ereignisAm,
          ...(z.wertRappen ? { wertChf: z.wertRappen / 100 } : {}),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
    const ohneAktion = google.filter((z) => !liste.some((l) => l.schluessel === z.schluessel)).map((z) => z.schluessel);
    await markiere(ohneAktion, "uebersprungen", "keine Conversion-Aktion für dieses Ereignis eingestellt oder keine Google-Klick-ID");
    if (liste.length) {
      try {
        const { googleConversionsHochladen } = await import("./plattformen/google");
        const r = await googleConversionsHochladen(e, liste);
        const ok = [...r.entries()].filter(([, f]) => f === null).map(([k]) => k);
        const fehler = [...r.entries()].filter(([, f]) => f !== null);
        await markiere(ok, "gesendet", "angenommen");
        for (const [k, f] of fehler) await markiere([k], "fehler", f ?? "abgelehnt");
        raus.push({ schritt: "Rückmeldung Google", ok: fehler.length === 0, text: `${ok.length} angenommen, ${fehler.length} abgelehnt` });
      } catch (err) {
        await db
          .update(marketingRueckmeldungen)
          .set({ versuche: sql`${marketingRueckmeldungen.versuche} + 1`, antwort: (err instanceof Error ? err.message : String(err)).slice(0, 500) })
          .where(inArray(marketingRueckmeldungen.schluessel, liste.map((l) => l.schluessel)));
        raus.push({ schritt: "Rückmeldung Google", ok: false, text: err instanceof Error ? err.message : String(err) });
      }
    }
  }

  const meta = offen.filter((z) => z.plattform === "meta" && z.ja);
  if (meta.length && v.meta.verbunden && e.konten.metaPixel) {
    const zuAlt = meta.filter((z) => jetzt.getTime() - z.ereignisAm.getTime() > 7 * TAG_MS).map((z) => z.schluessel);
    await markiere(zuAlt, "uebersprungen", "älter als 7 Tage — Meta nimmt Website-Ereignisse nur 7 Tage lang an");
    const liste = meta
      .filter((z) => !zuAlt.includes(z.schluessel))
      .map((z) => {
        const k = kontaktMit(z, "fbclid");
        const fbc = k ? fbcAus(k) : null;
        if (!fbc || !z.userAgent) return null;
        return { schluessel: z.schluessel, name: META_NAMEN[z.ereignis as keyof typeof META_NAMEN] ?? "Lead", zeit: z.ereignisAm, fbc, userAgent: z.userAgent, ...(z.wertRappen ? { wertChf: z.wertRappen / 100 } : {}) };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
    const unvollstaendig = meta.filter((z) => !zuAlt.includes(z.schluessel) && !liste.some((l) => l.schluessel === z.schluessel)).map((z) => z.schluessel);
    await markiere(unvollstaendig, "uebersprungen", "keine Meta-Klick-Kennung oder kein User-Agent");
    if (liste.length) {
      try {
        const { metaEreignisseSenden } = await import("./plattformen/meta");
        const r = await metaEreignisseSenden(e, liste as never);
        await markiere(liste.map((l) => l.schluessel), "gesendet", `${r.angenommen} angenommen`);
        raus.push({ schritt: "Rückmeldung Meta", ok: true, text: `${r.angenommen} von ${liste.length} angenommen` });
      } catch (err) {
        await db
          .update(marketingRueckmeldungen)
          .set({ versuche: sql`${marketingRueckmeldungen.versuche} + 1`, antwort: (err instanceof Error ? err.message : String(err)).slice(0, 500) })
          .where(inArray(marketingRueckmeldungen.schluessel, liste.map((l) => l.schluessel)));
        raus.push({ schritt: "Rückmeldung Meta", ok: false, text: err instanceof Error ? err.message : String(err) });
      }
    }
  }
  return raus;
}

/** Reichweite & Co. der Instagram-Beitraege der letzten 30 Tage nachtragen (einmal am Tag reicht). */
export async function leistungAbgleich(jetzt = new Date()): Promise<Abgleich[]> {
  const v = await verbindungen();
  if (!v.meta.verbunden) return [];
  const beitraege = await db
    .select({ id: marketingInhalte.id, externeId: marketingInhalte.externeId })
    .from(marketingInhalte)
    .where(
      and(
        inArray(marketingInhalte.art, ["instagram-beitrag", "instagram-karussell"]),
        isNotNull(marketingInhalte.externeId),
        gte(marketingInhalte.veroeffentlichtAm, new Date(jetzt.getTime() - 30 * TAG_MS)),
      ),
    )
    .limit(40);
  if (!beitraege.length) return [];
  const { instagramEinsichten } = await import("./plattformen/meta");
  let ok = 0;
  let fehler = "";
  for (const b of beitraege) {
    try {
      const werte = await instagramEinsichten(b.externeId as string);
      await db.update(marketingInhalte).set({ leistung: { ...werte, am: jetzt.toISOString() }, updatedAt: jetzt }).where(eq(marketingInhalte.id, b.id));
      ok++;
    } catch (err) {
      fehler = err instanceof Error ? err.message : String(err);
    }
  }
  return [{ schritt: "Leistung Instagram", ok: !fehler, text: `${ok} von ${beitraege.length} Beiträgen nachgetragen${fehler ? ` — ${fehler}` : ""}` }];
}
