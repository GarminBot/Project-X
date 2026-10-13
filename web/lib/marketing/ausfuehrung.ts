// Die Ausfuehrung freigegebener Aktionen — die einzige Stelle, die Werbekonten,
// Instagram und die Website wirklich veraendert.
//
// Erreicht wird sie nur ueber fuehreFaelligeAus() (lib/marketing/aktionenRepo.ts):
// dort ist die Aktion schon geprueft, entschieden und gegen Doppelausfuehrung
// gesperrt. Was hier ankommt, darf ausgefuehrt werden.
//
// Aufgaben fuer dich (aufgabe.*) fuehrt der Code nicht aus — ein Ja heisst
// dort „ich kuemmere mich darum“, und so steht es danach im Protokoll.

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { engineSettings, marketingInhalte } from "@/db/schema";
import { publicAppUrl } from "../appUrl";
import { bildUrl, type Folie, type Format } from "./bilder";
import { ladeEinstellungen, type MarketingEinstellungen } from "./einstellungen";
import type { Ausfuehrer } from "./aktionenRepo";

export const VERTEILUNG_SETTINGS_ID = "marketing-verteilung";

export type Verteilung = { googleRappen: number; metaRappen: number; gesetztAm: string | null };

export async function ladeVerteilung(): Promise<Verteilung> {
  const [r] = await db.select().from(engineSettings).where(eq(engineSettings.id, VERTEILUNG_SETTINGS_ID)).limit(1);
  const s = (r?.settings ?? {}) as Partial<Verteilung>;
  return { googleRappen: Number(s.googleRappen) || 0, metaRappen: Number(s.metaRappen) || 0, gesetztAm: s.gesetztAm ?? null };
}

async function speichereVerteilung(v: Verteilung): Promise<void> {
  await db
    .insert(engineSettings)
    .values({ id: VERTEILUNG_SETTINGS_ID, settings: v as never, updatedAt: new Date() })
    .onConflictDoUpdate({ target: engineSettings.id, set: { settings: v as never, updatedAt: new Date() } });
}

type N = Record<string, unknown>;
const s = (v: unknown) => String(v ?? "");

/** Die Bilder einer Folienliste als signierte, oeffentliche Adressen. jpeg fuer Instagram (nimmt nur JPEG, lib/marketing/bilder.ts). */
export function folienUrls(folien: Folie[], format: Format, appUrl = publicAppUrl(), opts: { jpeg?: boolean } = {}): string[] {
  return folien.map((f) => bildUrl(appUrl, f, format, opts));
}

export function standardAusfuehrer(einstVorgabe?: MarketingEinstellungen): Ausfuehrer {
  return async (a) => {
    const e = einstVorgabe ?? (await ladeEinstellungen());
    const n = a.nutzlast as N;
    switch (a.typ) {
      case "aufgabe.nachricht":
      case "aufgabe.produkt":
      case "aufgabe.tiktok":
        return { ergebnis: { erledigtVon: "du", hinweis: "Aufgabe für den Inhaber — der Code führt nichts aus." } };

      case "budget.verteilen": {
        const alt = await ladeVerteilung();
        const neu = { googleRappen: Math.round(Number(n.google) * 100), metaRappen: Math.round(Number(n.meta) * 100), gesetztAm: new Date().toISOString() };
        await speichereVerteilung(neu);
        return { ergebnis: neu, rueckgaengig: { typ: "budget.verteilen", ...alt } };
      }

      case "instagram.beitrag": {
        const { instagramVeroeffentlichen } = await import("./plattformen/meta");
        const folien = n.folien as Folie[];
        const urls = folienUrls(folien, "hoch", undefined, { jpeg: true });
        const r = await instagramVeroeffentlichen(e, urls, s(n.beschriftung));
        await db.insert(marketingInhalte).values({
          rolle: a.rolle,
          art: folien.length > 1 ? "instagram-karussell" : "instagram-beitrag",
          kanal: "instagram",
          titel: folien[0]?.titel ?? "Beitrag",
          text: s(n.beschriftung),
          daten: { folien, aktionId: a.id },
          status: "veroeffentlicht",
          veroeffentlichtAm: new Date(),
          externeId: r.mediaId,
          externeUrl: r.permalink,
        });
        return { ergebnis: r };
      }

      case "website.artikel": {
        const { artikelDatei, artikelSchreiben } = await import("./plattformen/github");
        const datum = new Date().toISOString().slice(0, 10);
        const datei = artikelDatei({
          titel: s(n.titel),
          beschreibung: s(n.beschreibung),
          suchbegriff: s(n.suchbegriff),
          regeln: (n.regeln as string[]) ?? [],
          markdown: s(n.markdown),
          datum,
          bild: typeof n.bild === "string" ? n.bild : undefined,
          appBild: typeof n.appBild === "string" ? n.appBild : undefined,
        });
        const r = await artikelSchreiben(e, s(n.slug), datei, `Wissen: ${s(n.titel)} (Marketing-Zentrale, SEO)`);
        const url = `https://sniixx.com/wissen/${s(n.slug)}`;
        await db.insert(marketingInhalte).values({
          rolle: a.rolle,
          art: "artikel",
          kanal: "seo",
          titel: s(n.titel),
          text: s(n.beschreibung),
          daten: { slug: n.slug, suchbegriff: n.suchbegriff, regeln: n.regeln, bild: n.bild ?? null, appBild: n.appBild ?? null, commit: r.commit, aktionId: a.id },
          status: "veroeffentlicht",
          veroeffentlichtAm: new Date(),
          externeId: r.commit,
          externeUrl: url,
        });
        return { ergebnis: { ...r, url } };
      }

      case "google.kampagne": {
        const g = await import("./plattformen/google");
        return g.googleKampagneAnlegen(e, n as never);
      }
      case "google.budget": {
        const g = await import("./plattformen/google");
        return g.googleBudgetSetzen(e, s(n.kampagneId), Math.round(Number(n.tagesbudgetChf) * 100));
      }
      case "google.status": {
        const g = await import("./plattformen/google");
        return g.googleStatusSetzen(e, s(n.kampagneId), n.status === "pausieren" ? "PAUSED" : "ENABLED");
      }
      case "google.ausschluss": {
        const g = await import("./plattformen/google");
        return g.googleAusschluesse(e, s(n.kampagneId), n.begriffe as string[]);
      }
      case "google.suchbegriffe": {
        const g = await import("./plattformen/google");
        return g.googleSuchbegriffeHinzufuegen(e, s(n.anzeigengruppeId), n.begriffe as { text: string; art: string }[]);
      }
      case "google.anzeige": {
        const g = await import("./plattformen/google");
        return g.googleAnzeigeAnlegen(e, s(n.anzeigengruppeId), n.titel as string[], n.beschreibungen as string[], s(n.url));
      }

      case "meta.kampagne": {
        const m = await import("./plattformen/meta");
        return m.metaKampagneAnlegen(e, n as never);
      }
      case "meta.budget": {
        const m = await import("./plattformen/meta");
        return m.metaBudgetSetzen(s(n.anzeigengruppeId), Math.round(Number(n.tagesbudgetChf) * 100));
      }
      case "meta.status": {
        const m = await import("./plattformen/meta");
        return m.metaStatusSetzen(s(n.objektId), n.status === "pausieren" ? "PAUSED" : "ACTIVE");
      }
      case "meta.anzeige": {
        const m = await import("./plattformen/meta");
        const bild = n.bild as Folie;
        const [url] = folienUrls([bild], "quadrat");
        const antwort = await fetch(url);
        if (!antwort.ok) throw new Error(`Bild der Anzeige liess sich nicht rendern (HTTP ${antwort.status})`);
        const hash = await m.metaBildHochladen(e, new Uint8Array(await antwort.arrayBuffer()), `${s(n.name)}.png`);
        const r = await m.metaAnzeigeAnlegen(e, { anzeigengruppeId: s(n.anzeigengruppeId), name: s(n.name), bildHash: hash, haupttext: s(n.haupttext), titel: s(n.titel), url: s(n.url) });
        await db.insert(marketingInhalte).values({
          rolle: a.rolle,
          art: "meta-anzeige",
          kanal: "meta-ads",
          titel: s(n.titel),
          text: s(n.haupttext),
          daten: { bild, aktionId: a.id, ...r.ergebnis },
          status: "veroeffentlicht",
          veroeffentlichtAm: new Date(),
          externeId: r.ergebnis.anzeigeId,
        });
        return r;
      }
      default:
        throw new Error(`Für ${a.typ} gibt es keine Ausführung`);
    }
  };
}

/**
 * Rueckgaengig — nur fuer das, was die Ausfuehrung als umkehrbar vermerkt hat.
 * Ein Beitrag oder ein Artikel ist veroeffentlicht und laesst sich hier nicht
 * zurueckholen (das stuende im Protokoll als „nicht umkehrbar“).
 */
export async function machRueckgaengig(r: Record<string, unknown>, e?: MarketingEinstellungen): Promise<void> {
  const einst = e ?? (await ladeEinstellungen());
  switch (r.typ) {
    case "budget.verteilen":
      await speichereVerteilung({ googleRappen: Number(r.googleRappen) || 0, metaRappen: Number(r.metaRappen) || 0, gesetztAm: new Date().toISOString() });
      return;
    case "google.budget": {
      const g = await import("./plattformen/google");
      await g.googleBudgetSetzen(einst, s(r.kampagneId), Number(r.rappen));
      return;
    }
    case "google.status": {
      const g = await import("./plattformen/google");
      await g.googleStatusSetzen(einst, s(r.kampagneId), r.status === "PAUSED" ? "PAUSED" : "ENABLED");
      return;
    }
    case "google.kriterien-entfernen": {
      const g = await import("./plattformen/google");
      await g.googleEntfernen(einst, "campaignCriteria", r.ressourcen as string[]);
      return;
    }
    case "google.anzeigengruppen-kriterien-entfernen": {
      const g = await import("./plattformen/google");
      await g.googleEntfernen(einst, "adGroupCriteria", r.ressourcen as string[]);
      return;
    }
    case "google.anzeige-pausieren": {
      const g = await import("./plattformen/google");
      await g.googleAnzeigeStatus(einst, s(r.ressource), "PAUSED");
      return;
    }
    case "meta.budget": {
      const m = await import("./plattformen/meta");
      await m.metaBudgetSetzen(s(r.anzeigengruppeId), Number(r.rappen));
      return;
    }
    case "meta.status": {
      const m = await import("./plattformen/meta");
      await m.metaStatusSetzen(s(r.objektId), r.status === "PAUSED" ? "PAUSED" : "ACTIVE");
      return;
    }
    default:
      throw new Error("Diese Aktion lässt sich nicht rückgängig machen.");
  }
}
