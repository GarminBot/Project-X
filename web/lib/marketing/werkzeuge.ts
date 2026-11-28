// Die Werkzeuge der Rollen — was eine Rolle lesen und vorschlagen kann.
//
// ── NUR SUMMEN, NIE PERSONEN ───────────────────────────────────────────────
//
// Jedes Lese-Werkzeug liefert zusammengezaehlte Werte (Registrierungen je
// Kanal, Reichweite je Beitrag, Anzahl Runclubs). Keines gibt ein Konto,
// eine Adresse, eine Kontaktperson oder Gesundheitsdaten an das Modell —
// so steht es in der Datenschutzerklaerung.
//
// ── VORSCHLAGEN STATT TUN ──────────────────────────────────────────────────
//
// Die Vorschlags-Werkzeuge entstehen aus dem Katalog (lib/marketing/aktionen.ts):
// ein Werkzeug je Aktionstyp der Rolle, mit genau dessen Schema. Was danach
// passiert (pruefen, selbst freigeben oder auf dich warten), entscheidet
// schlageVor() — nicht das Werkzeug, nicht das Modell.

import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { and, count, desc, eq, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { athleteProfiles, empfehlungen, inviteCodes, marketingInhalte, marketingWissen, runclubMitglieder, runclubs, users } from "@/db/schema";
import { probezeitLage, type ProbezeitLage } from "../probezeit";
import { SPEZIAL_ART } from "../invites";
import { aktionenFuer, appVorlagen, eintragVon, texteVon, type KatalogEintrag } from "./aktionen";
import { beurteileAusRoutine, fotosInVorschlaegen, schlageVor, wartendAufRecht, type Geldlage, type Pruefung, type ZweiteMeinung } from "./aktionenRepo";
import { fotoFehler } from "./fotoSperre";
import { vorlagenText } from "./bilder";
import type { MarketingEinstellungen, Motor } from "./einstellungen";
import { chf, kanalTabelle, prozent, SICHERHEIT_TEXT } from "./kennzahlen";
import { ladeRohdaten } from "./kennzahlenLaden";
import { KANAL_NAMEN, type Kanal } from "./herkunft";
import { modellRappenJeMonat } from "./einstellungen";
import { ROLLE_VON, ROLLEN_IDS, type RolleId } from "./rollen";
import { ladeWissen, neuesWissen, WISSEN_ARTEN, type WissenArt } from "./wissen";
import { verbindungen } from "./zugaenge";

export const MAX_VORSCHLAEGE_JE_LAUF = 6;

export type WerkzeugKontext = {
  rolle: RolleId;
  laufId: string;
  anlass: "takt" | "chat" | "auftrag" | "manuell";
  einst: MarketingEinstellungen;
  geld: Geldlage;
  zweiteMeinung?: ZweiteMeinung;
  jetzt: Date;
  /** Zaehlt mit — der Code begrenzt die Vorschlaege je Lauf, nicht der Prompt. */
  vorschlaege: number;
  /** Wie oft das Referenzdokument in diesem Lauf gelesen wurde (Grenze: MAX_LESUNGEN). */
  lesungen?: number;
  /** "abo": der Lauf kommt von einer Claude-Code-Routine (lib/marketing/arbeiter.ts) — nur sie kann eigene Folien hochladen. */
  motor?: Motor;
};

/**
 * Hoechstens so viele Abschnitte des Referenzdokuments je Lauf. Im ersten
 * echten SEO-Lauf las die Rolle sechs Abschnitte — jeder geht bei jeder
 * weiteren Runde wieder mit, und am Ende fehlte die Zeit fuer die Korrektur
 * eines gesperrten Artikels.
 */
export const MAX_LESUNGEN = 4;

type Werkzeug = {
  definition: Anthropic.Tool;
  ausfuehren: (eingabe: Record<string, unknown>, k: WerkzeugKontext) => Promise<string>;
  /** Laengste Antwort in Zeichen (Vorgabe 12 000). Laenger nur, wo ein abgeschnittener Text falsch beurteilt wuerde. */
  grenze?: number;
};

const obj = (properties: Record<string, unknown>, required: string[] = []): Anthropic.Tool["input_schema"] => ({
  type: "object",
  properties: properties as never,
  required,
  additionalProperties: false,
});

const text = (v: unknown, max = 4000) => String(v ?? "").trim().slice(0, max);

// ── Lesen ──────────────────────────────────────────────────────────────────

const wissenLesen: Werkzeug = {
  definition: {
    name: "wissen_lesen",
    description: "Liest einen Teil des gemeinsamen Wissens der Firma (Vorgaben, Marke, belegte Aussagen, Zielgruppen, Konkurrenz, Erkenntnisse, Experimente, Berichte, Aufträge, Kreativ-Vorschläge).",
    input_schema: obj({ art: { type: "string", enum: [...WISSEN_ARTEN] } }, ["art"]),
  },
  ausfuehren: async (e) => {
    const art = WISSEN_ARTEN.includes(e.art as WissenArt) ? (e.art as WissenArt) : "erkenntnis";
    const w = (await ladeWissen([art])).slice(0, 40);
    if (!w.length) return `Keine Einträge der Art „${art}“.`;
    return w.map((x) => `- [${x.id.slice(0, 8)}] ${x.titel} (${x.von}, ${x.createdAt.toISOString().slice(0, 10)}): ${x.text}${x.quelle ? ` — Quelle: ${x.quelle}` : ""}`).join("\n");
  },
};

const kennzahlenLesen: Werkzeug = {
  definition: {
    name: "kennzahlen_lesen",
    description: "Kennzahlen je Kanal für die letzten 7, 30 oder 90 Tage — gerechnet vom Code, mit Spannbreite und Sicherheit.",
    input_schema: obj({ tage: { type: "integer", enum: [7, 30, 90] } }, ["tage"]),
  },
  ausfuehren: async (e, k) => {
    const tage = [7, 30, 90].includes(Number(e.tage)) ? Number(e.tage) : 30;
    const von = new Date(k.jetzt.getTime() - tage * 86_400_000);
    const roh = await ladeRohdaten(von);
    const zeilen = kanalTabelle({ ...roh, modellRappenJeMonat: modellRappenJeMonat(k.einst), von, bis: k.jetzt });
    if (!zeilen.length) return `In den letzten ${tage} Tagen gab es keine Registrierungen und keine Werbekosten.`;
    return zeilen
      .map(
        (z) =>
          `- ${KANAL_NAMEN[z.kanal as Kanal] ?? z.kanal}: ${z.registrierungen} Reg., ${z.einrichtungen} eingerichtet (${prozent(z.einrichtungsQuote?.anteil)}), ${z.zahlende} zahlend (${prozent(z.aboQuote?.anteil)}, Spanne ${prozent(z.aboQuote?.unten)}–${prozent(z.aboQuote?.oben)}), Rohertrag ${chf(z.rohertragRappen)}, Kosten ${chf(z.kostenRappen)}, ${z.klicks} Klicks, CAC ${z.cacRappen != null ? chf(z.cacRappen) : "–"}, ROAS ${z.roas != null ? z.roas.toFixed(2) : "–"} — ${SICHERHEIT_TEXT[z.sicherheit]}`,
      )
      .join("\n");
  },
};

/**
 * Wie viele Kunden in der Probezeit stehen, kurz vor ihrem Ende und danach —
 * gezaehlt an der Lage aus lib/probezeit.ts, nie an einer eigenen Frist.
 * "In den naechsten 7 Tagen" heisst: der letzte Probetag ist heute oder in
 * hoechstens sechs Tagen.
 */
export function zaehleProbezeit(lagen: ProbezeitLage[]): { laeuft: number; endetBald: number; abgelaufen: number } {
  let laeuft = 0;
  let endetBald = 0;
  let abgelaufen = 0;
  for (const l of lagen) {
    if (l.status === "laeuft") {
      laeuft++;
      if (l.verbleibend <= 6) endetBald++;
    } else if (l.status === "abgelaufen") abgelaufen++;
  }
  return { laeuft, endetBald, abgelaufen };
}

const trichterLesen: Werkzeug = {
  definition: {
    name: "trichter_lesen",
    description: "Der Weg von der Registrierung zum Abo — wie viele Konten wo stehen (ohne Betreiber- und Testkonten). Nur Anzahlen.",
    input_schema: obj({}),
  },
  ausfuehren: async (_e, k) => {
    const kunden = and(eq(athleteProfiles.probezeitFreiDauerhaft, false));
    const n = async (bed: ReturnType<typeof and>) => Number((await db.select({ n: count() }).from(athleteProfiles).where(and(kunden, bed)))[0]?.n ?? 0);
    // Wo jemand in der Probezeit steht, rechnet nur lib/probezeit.ts: 14 Tage,
    // 30 fuer Konten von vor dem 05.11.2026, mit Einladung mehr. Bis zum
    // 04.11.2026 stand die Probezeit hier ein zweites Mal, als SQL mit festen
    // 30 und 23 Tagen — mit 14 Tagen haette es Konten, deren Probezeit seit
    // zwei Wochen vorbei ist, noch "in der Probezeit" gezaehlt.
    const lagenLaden = async () => {
      const zeilen = await db
        .select({
          setupCompletedAt: athleteProfiles.setupCompletedAt,
          registriertAm: users.createdAt,
          timezone: athleteProfiles.timezone,
          freiBis: athleteProfiles.probezeitFreiBis,
          bonusTage: athleteProfiles.probezeitBonusTage,
          aboStatus: athleteProfiles.aboStatus,
          aboBis: athleteProfiles.aboBis,
          aboPlan: athleteProfiles.aboPlan,
          aboKuendigt: athleteProfiles.aboKuendigt,
          aboPauseAb: athleteProfiles.aboPauseAb,
          aboPauseBis: athleteProfiles.aboPauseBis,
        })
        .from(athleteProfiles)
        .innerJoin(users, eq(users.id, athleteProfiles.userId))
        .where(and(kunden, isNotNull(athleteProfiles.setupCompletedAt)));
      return zeilen.map((z) =>
        probezeitLage({
          setupCompletedAt: z.setupCompletedAt,
          registriertAm: z.registriertAm,
          timezone: z.timezone,
          freiBis: z.freiBis,
          bonusTage: z.bonusTage,
          abo: {
            status: z.aboStatus,
            bis: z.aboBis,
            plan: z.aboPlan === "monat" || z.aboPlan === "jahr" ? z.aboPlan : null,
            kuendigt: z.aboKuendigt,
            pauseAb: z.aboPauseAb,
            pauseBis: z.aboPauseBis,
            subscriptionId: null,
            customerId: null,
          },
          jetzt: k.jetzt,
        }),
      );
    };
    const [alle, ohneEinrichtung, lagen, abos, kuendigt] = await Promise.all([
      n(undefined),
      n(and(isNull(athleteProfiles.setupCompletedAt))),
      lagenLaden(),
      n(and(sql`${athleteProfiles.aboStatus} in ('active','trialing','past_due')`)),
      n(and(eq(athleteProfiles.aboKuendigt, true))),
    ]);
    const { laeuft, endetBald, abgelaufen } = zaehleProbezeit(lagen);
    return [
      `Konten (Kunden, ohne Betreiber/Familie): ${alle}`,
      `- registriert, Einrichtung nicht abgeschlossen: ${ohneEinrichtung}`,
      `- in der Probezeit (kein Abo, keine Freischaltung): ${laeuft}, davon endet sie in den nächsten 7 Tagen bei ${endetBald}`,
      `- Probezeit vorbei, kein Abo, keine Freischaltung: ${abgelaufen}`,
      `- mit aktivem Abo: ${abos}, davon gekündigt zum Periodenende: ${kuendigt}`,
      "Hinweis: Die Probezeit sperrt nur, wenn der Schalter COACH_PROBEZEIT_AKTIV gesetzt ist (Betreiber).",
    ].join("\n");
  },
};

const inhalteLesen: Werkzeug = {
  definition: {
    name: "inhalte_lesen",
    description: "Die zuletzt veröffentlichten Inhalte (Beiträge, Artikel, Anzeigen) mit ihrer gemessenen Leistung.",
    input_schema: obj({ kanal: { type: "string", description: "optional: instagram, seo, meta-ads, google-ads" } }),
  },
  ausfuehren: async (e) => {
    const kanal = text(e.kanal, 30);
    const zeilen = await db
      .select()
      .from(marketingInhalte)
      .where(kanal ? eq(marketingInhalte.kanal, kanal) : undefined)
      .orderBy(desc(marketingInhalte.createdAt))
      .limit(25);
    if (!zeilen.length) return "Noch keine veröffentlichten Inhalte.";
    return zeilen
      .map((z) => `- ${z.veroeffentlichtAm?.toISOString().slice(0, 10) ?? "–"} ${z.art} „${z.titel}“ (${z.status})${z.externeUrl ? ` ${z.externeUrl}` : ""}${z.leistung ? ` — Leistung: ${JSON.stringify(z.leistung)}` : ""}`)
      .join("\n");
  },
};

const bildVorlagenLesen: Werkzeug = {
  definition: {
    name: "bild_vorlagen_lesen",
    description: "Welche Bildvorlagen, App-Screenshots und Schweizer Fotos es gibt (Namen für die Felder vorlage und bild).",
    input_schema: obj({}),
  },
  ausfuehren: async (_e, k) => vorlagenText(k.motor === "abo", await fotosInVorschlaegen()),
};

const regelnLesen: Werkzeug = {
  definition: {
    name: "regeln_lesen",
    description: "Die internen Trainingsgrundlagen von Sniixx: ohne Angaben das Register aller Regeln, mit suche die passenden Regeln, mit abschnitt den Text eines Abschnitts. INTERN — die Quelle deiner Fachaussagen, nie ihr Inhalt: nach aussen weder Dokument noch Nummern noch Wortlaut (ab acht Wörtern am Stück sperrt der Code).",
    input_schema: obj({ suche: { type: "string" }, abschnitt: { type: "integer", minimum: 1, maximum: 40 } }),
  },
  ausfuehren: async (e, k) => {
    const { fullFrameworkDoc, frameworkSection, frameworkTableOfContents } = await import("../frameworkDoc");
    k.lesungen = (k.lesungen ?? 0) + 1;
    if (k.lesungen > MAX_LESUNGEN) return `Genug gelesen (${MAX_LESUNGEN} Abschnitte in diesem Lauf) — arbeite mit dem, was du hast.`;
    // Direkt vor dem Wortlaut steht, was damit geschehen darf — das Modell
    // haelt sich an die naechstliegende Anweisung (wie consult_framework).
    const intern = "[INTERN — Quelle, nicht Inhalt. Nach aussen kein Dokument, keine Regel- oder Abschnittsnummer, kein Satz im Wortlaut.]\n\n";
    if (e.abschnitt) {
      const s = frameworkSection(Number(e.abschnitt));
      // inhalt beginnt selbst mit der Ueberschrift — sie stand frueher doppelt da.
      return s ? intern + s.inhalt.slice(0, 6000) : "Diesen Abschnitt gibt es nicht.";
    }
    const register = fullFrameworkDoc()
      .split("\n")
      .filter((z) => /^\| R-\d{2} \|/.test(z));
    const suche = text(e.suche, 80).toLowerCase();
    const treffer = suche ? register.filter((z) => z.toLowerCase().includes(suche)) : register;
    return [intern + `Inhalt:\n${frameworkTableOfContents()}`, "", `Regeln${suche ? ` mit „${suche}“` : ""} (${treffer.length}):`, ...treffer.slice(0, 60).map((z) => z.slice(0, 300))].join("\n");
  },
};

const websiteSeitenLesen: Werkzeug = {
  definition: {
    name: "website_seiten_lesen",
    description: "Die Seiten von sniixx.com laut Sitemap — damit kein Artikel doppelt entsteht.",
    input_schema: obj({}),
  },
  ausfuehren: async () => {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 10_000);
    try {
      const xml = await (await fetch("https://sniixx.com/sitemap.xml", { signal: ctrl.signal })).text();
      const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
      return urls.length ? urls.join("\n") : "Sitemap leer oder nicht lesbar.";
    } catch (err) {
      return `Sitemap nicht erreichbar: ${err instanceof Error ? err.message : String(err)}`;
    } finally {
      clearTimeout(t);
    }
  },
};

const suchdatenLesen: Werkzeug = {
  definition: {
    name: "suchdaten_lesen",
    description: "Google Search Console für sniixx.com: Suchanfragen oder Seiten mit Klicks, Impressionen, Klickrate und Position.",
    input_schema: obj({ dimension: { type: "string", enum: ["query", "page"] }, tage: { type: "integer", enum: [7, 28, 90] } }, ["dimension"]),
  },
  ausfuehren: async (e, k) => {
    const v = await verbindungen();
    if (!v.google.verbunden) return "Search Console ist nicht verbunden (Google-Zugang fehlt). Arbeite mit den internen Grundlagen und den Keyword-Ideen, sobald verfügbar.";
    const { suchanalyse } = await import("./plattformen/google");
    const tage = [7, 28, 90].includes(Number(e.tage)) ? Number(e.tage) : 28;
    const bis = new Date(k.jetzt.getTime() - 2 * 86_400_000).toISOString().slice(0, 10);
    const von = new Date(k.jetzt.getTime() - (tage + 2) * 86_400_000).toISOString().slice(0, 10);
    const z = await suchanalyse(k.einst, { von, bis, dimension: e.dimension === "page" ? "page" : "query", zeilen: 100 });
    if (!z.length) return `Keine Suchdaten ${von} bis ${bis}.`;
    return z.map((x) => `- ${x.schluessel}: ${x.klicks} Klicks, ${x.impressionen} Impr., CTR ${prozent(x.ctr, 1)}, Pos. ${x.position.toFixed(1)}`).join("\n");
  },
};

const googleKampagnenLesen: Werkzeug = {
  definition: {
    name: "google_kampagnen_lesen",
    description: "Die Google-Ads-Kampagnen mit Status, Tagesbudget, Anzeigengruppen und den Zahlen der letzten 30 Tage.",
    input_schema: obj({}),
  },
  ausfuehren: async (_e, k) => {
    const { googleKampagnen } = await import("./plattformen/google");
    const ks = await googleKampagnen(k.einst);
    if (!ks.length) return "Noch keine Kampagne im Google-Ads-Konto.";
    return ks
      .map(
        (x) =>
          `- ${x.id} „${x.name}“ ${x.status}: ${chf(x.tagesbudgetRappen)}/Tag; 30 Tage: ${chf(x.kosten30Rappen)}, ${x.klicks30} Klicks, ${x.impressionen30} Impr., ${x.conversions30} Conv. (Plattform-Zählung)\n  Anzeigengruppen: ${x.anzeigengruppen.map((g) => `${g.id} „${g.name}“ ${g.status}`).join("; ") || "keine"}`,
      )
      .join("\n");
  },
};

const googleSuchbegriffeLesen: Werkzeug = {
  definition: {
    name: "google_suchbegriffe_lesen",
    description: "Die tatsächlichen Suchanfragen, bei denen unsere Anzeigen erschienen (30 Tage, teuerste zuerst).",
    input_schema: obj({}),
  },
  ausfuehren: async (_e, k) => {
    const { googleSuchbegriffe } = await import("./plattformen/google");
    const z = await googleSuchbegriffe(k.einst);
    if (!z.length) return "Keine Suchanfragen in den letzten 30 Tagen.";
    return z.map((x) => `- „${x.begriff}“ (Kampagne ${x.kampagneId}): ${x.klicks} Klicks, ${chf(x.kostenRappen)}, ${x.conversions} Conv.`).join("\n");
  },
};

const googleKeywordIdeen: Werkzeug = {
  definition: {
    name: "google_keyword_ideen",
    description: "Suchvolumen und Gebotsspanne in der Schweiz (Deutsch) für Suchbegriffe — aus dem Keyword-Planer von Google Ads.",
    input_schema: obj({ begriffe: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 20 } }, ["begriffe"]),
  },
  ausfuehren: async (e, k) => {
    const v = await verbindungen();
    if (!v.google.verbunden || !k.einst.konten.googleAdsKunde) return "Google Ads ist nicht verbunden — keine Keyword-Daten.";
    const { googleKeywordIdeen: ideen } = await import("./plattformen/google");
    const z = await ideen(k.einst, (e.begriffe as string[]).map((b) => text(b, 80)).filter(Boolean));
    if (!z.length) return "Keine Ideen.";
    return z.map((x) => `- „${x.begriff}“: ~${x.suchenProMonat}/Monat, Wettbewerb ${x.wettbewerb}, Gebot oben ${chf(x.gebotVonRappen)}–${chf(x.gebotBisRappen)}`).join("\n");
  },
};

const metaKampagnenLesen: Werkzeug = {
  definition: {
    name: "meta_kampagnen_lesen",
    description: "Kampagnen, Anzeigengruppen (mit Tagesbudget) und Anzeigen (mit Zahlen der letzten 30 Tage) im Meta-Werbekonto.",
    input_schema: obj({}),
  },
  ausfuehren: async (_e, k) => {
    const { metaUebersicht } = await import("./plattformen/meta");
    const u = await metaUebersicht(k.einst);
    if (!u.kampagnen.length) return "Noch keine Kampagne im Meta-Werbekonto.";
    return [
      "Kampagnen:",
      ...u.kampagnen.map((x) => `- ${x.id} „${x.name}“ ${x.status}`),
      "Anzeigengruppen:",
      ...u.anzeigengruppen.map((x) => `- ${x.id} „${x.name}“ ${x.status}, ${chf(x.tagesbudgetRappen)}/Tag (Kampagne ${x.kampagneId})`),
      "Anzeigen (30 Tage):",
      ...u.anzeigen.map((x) => `- ${x.id} „${x.name}“ ${x.status} in ${x.anzeigengruppeId}: ${chf(x.kosten30Rappen)}, ${x.klicks30} Klicks, ${x.impressionen30} Impr., CTR ${x.ctr30.toFixed(2)} %`),
    ].join("\n");
  },
};

const runclubsLesen: Werkzeug = {
  definition: {
    name: "runclubs_lesen",
    description: "Die Runclubs in Sniixx (Name, Ort, Sportart, Niveau, öffentliches Instagram-Profil, Anzahl Mitglieder) — ohne Kontaktpersonen.",
    input_schema: obj({}),
  },
  ausfuehren: async () => {
    const z = await db
      .select({ id: runclubs.id, name: runclubs.name, ort: runclubs.ort, sport: runclubs.sport, niveau: runclubs.niveau, instagram: runclubs.instagram, mitglieder: sql<number>`(select count(*)::int from ${runclubMitglieder} m where m.runclub_id = ${runclubs.id})` })
      .from(runclubs)
      .where(eq(runclubs.aktiv, true))
      .limit(60);
    if (!z.length) return "Noch keine Runclubs eingetragen.";
    return z.map((x) => `- ${x.name} (${x.ort || "ohne Ort"}, ${x.sport}${x.niveau ? `, ${x.niveau}` : ""})${x.instagram ? ` Instagram: ${x.instagram}` : ""} — ${x.mitglieder} Mitglieder in Sniixx`).join("\n");
  },
};

const empfehlungenLesen: Werkzeug = {
  definition: {
    name: "empfehlungen_lesen",
    description: "Das Empfehlungsprogramm in Zahlen: ausgegebene Codes, Einlösungen, daraus zahlende Kunden.",
    input_schema: obj({}),
  },
  ausfuehren: async () => {
    // Spezialcodes (lib/invites.ts) fuer sich: sie gelten mehrfach, und bei
    // ihnen heisst used_at „beendet“ — als Einladung gezaehlt, waeren sie
    // ausgegeben und nie eingeloest.
    const einmalig = ne(inviteCodes.art, SPEZIAL_ART);
    const [codes] = await db.select({ n: count() }).from(inviteCodes).where(einmalig);
    const eingeloest = await db.select({ n: count() }).from(inviteCodes).where(and(einmalig, isNotNull(inviteCodes.usedAt)));
    const spezial = await db.select({ code: inviteCodes.code }).from(inviteCodes).where(eq(inviteCodes.art, SPEZIAL_ART));
    const [ueberSpezial] =
      spezial.length > 0
        ? await db.select({ n: count() }).from(empfehlungen).where(inArray(empfehlungen.code, spezial.map((c) => c.code)))
        : [{ n: 0 }];
    const status = await db.select({ status: empfehlungen.status, n: count() }).from(empfehlungen).groupBy(empfehlungen.status);
    return [
      `Codes ausgegeben: ${codes?.n ?? 0}, eingelöst: ${eingeloest[0]?.n ?? 0}`,
      `Persönliche Codes (mehrfach gültig, vom Betreiber vergeben): ${spezial.length}, Registrierungen darüber: ${ueberSpezial?.n ?? 0}`,
      `Empfehlungen nach Status: ${status.map((s) => `${s.status} ${s.n}`).join(", ") || "keine"}`,
    ].join("\n");
  },
};

// ── Schreiben (intern) ─────────────────────────────────────────────────────

const erkenntnisFesthalten: Werkzeug = {
  definition: {
    name: "erkenntnis_festhalten",
    description: "Eine Beobachtung oder ein Experiment-Ergebnis ins gemeinsame Wissen schreiben — mit Sicherheit und Quelle (welche Zahl, welcher Zeitraum).",
    input_schema: obj(
      {
        titel: { type: "string", maxLength: 120 },
        text: { type: "string", maxLength: 2000 },
        sicherheit: { type: "string", enum: ["zu-wenig", "vorsichtig", "belastbar"] },
        quelle: { type: "string", maxLength: 300 },
        experiment: { type: "boolean", description: "true, wenn es ein geplantes Experiment (Hypothese, Messung, Dauer) ist statt einer Beobachtung" },
      },
      ["titel", "text", "sicherheit", "quelle"],
    ),
  },
  ausfuehren: async (e, k) => {
    const id = await neuesWissen({
      art: e.experiment === true ? "experiment" : "erkenntnis",
      titel: text(e.titel, 120),
      text: `${text(e.text, 2000)} [Sicherheit: ${text(e.sicherheit, 20)}]`,
      quelle: text(e.quelle, 300),
      von: k.rolle,
    });
    return `Festgehalten (${id.slice(0, 8)}).`;
  },
};

const auftragErteilen: Werkzeug = {
  definition: {
    name: "auftrag_erteilen",
    description: "Einer Rolle einen Auftrag geben — konkret, messbar, mit Begründung aus den Daten. Die Rolle sieht ihn bei ihrem nächsten Lauf.",
    input_schema: obj(
      {
        rolle: { type: "string", enum: ROLLEN_IDS.filter((r) => r !== "cmo" && r !== "recht") },
        auftrag: { type: "string", maxLength: 1500 },
        frist_tage: { type: "integer", minimum: 1, maximum: 30 },
      },
      ["rolle", "auftrag"],
    ),
  },
  ausfuehren: async (e, k) => {
    const an = text(e.rolle, 30) as RolleId;
    if (!ROLLEN_IDS.includes(an) || an === "cmo" || an === "recht") return "Unbekannte Rolle.";
    const offen = await db
      .select({ n: count() })
      .from(marketingWissen)
      .where(and(eq(marketingWissen.art, "auftrag"), eq(marketingWissen.aktiv, true), sql`${marketingWissen.daten}->>'an' = ${an}`));
    if (Number(offen[0]?.n ?? 0) >= 5) return `${an} hat schon 5 offene Aufträge — erst abschliessen lassen.`;
    const frist = Number(e.frist_tage) || 7;
    const id = await neuesWissen({
      art: "auftrag",
      titel: `Auftrag an ${an}`,
      text: text(e.auftrag, 1500),
      daten: { an, frist: new Date(k.jetzt.getTime() + frist * 86_400_000).toISOString().slice(0, 10), status: "offen" },
      von: k.rolle,
    });
    return `Auftrag ${id.slice(0, 8)} an ${an} erteilt (Frist ${frist} Tage).`;
  },
};

const auftragErledigt: Werkzeug = {
  definition: {
    name: "auftrag_erledigt",
    description: "Einen Auftrag an dich als erledigt melden, mit Ergebnis (oder warum er sich nicht erledigen lässt).",
    input_schema: obj({ auftrag_id: { type: "string", description: "die ersten 8 Zeichen reichen" }, ergebnis: { type: "string", maxLength: 1500 } }, ["auftrag_id", "ergebnis"]),
  },
  ausfuehren: async (e, k) => {
    const kurz = text(e.auftrag_id, 36).toLowerCase();
    const auftraege = await db.select().from(marketingWissen).where(and(eq(marketingWissen.art, "auftrag"), eq(marketingWissen.aktiv, true)));
    const a = auftraege.find((x) => x.id.startsWith(kurz) && (x.daten as { an?: string } | null)?.an === k.rolle);
    if (!a) return "Keinen offenen Auftrag an dich mit dieser Nummer gefunden.";
    await db
      .update(marketingWissen)
      .set({ aktiv: false, daten: { ...(a.daten as object), status: "erledigt", ergebnis: text(e.ergebnis, 1500) } as never, updatedAt: k.jetzt })
      .where(eq(marketingWissen.id, a.id));
    return "Als erledigt gemeldet.";
  },
};

const berichtSchreiben: Werkzeug = {
  definition: {
    name: "bericht_schreiben",
    description: "Den Bericht an den Inhaber schreiben (wöchentlich montags oder bei etwas Wichtigem): was lief, was es kostete und brachte, was als Nächstes kommt, was du von ihm brauchst. Kurz, mit Zahlen aus der Lage.",
    input_schema: obj({ titel: { type: "string", maxLength: 120 }, text: { type: "string", maxLength: 5000 } }, ["titel", "text"]),
  },
  ausfuehren: async (e, k) => {
    const id = await neuesWissen({ art: "bericht", titel: text(e.titel, 120), text: text(e.text, 5000), von: k.rolle });
    try {
      const { sendeBerichtAnBetreiber } = await import("./freigabeTelegram");
      await sendeBerichtAnBetreiber(text(e.titel, 120), text(e.text, 5000));
    } catch (err) {
      console.error("[Marketing] Bericht nicht per Telegram zugestellt:", err);
    }
    return `Bericht gespeichert (${id.slice(0, 8)}) und dem Inhaber geschickt.`;
  },
};

const kreativVorschlagen: Werkzeug = {
  definition: {
    name: "kreativ_vorschlagen",
    description:
      "Bildvarianten für Social oder Meta vorschlagen (je Variante: vorlage, titel, text, bild). Sie liegen danach für die anderen Rollen bereit. Eine eigene, hochgeladene Folie: vorlage eigen, bild = Bild-ID, fotos = die Fotos im Bild (render.mjs nennt sie; jedes Foto nur einmal).",
    input_schema: obj(
      {
        fuer: { type: "string", enum: ["instagram", "meta"] },
        varianten: {
          type: "array",
          minItems: 1,
          maxItems: 10,
          items: obj(
            {
              vorlage: { type: "string", enum: ["titel", "zahl", "liste", "zitat", "screenshot", "foto", "eigen"] },
              titel: { type: "string", maxLength: 60 },
              text: { type: "string", maxLength: 240 },
              bild: { type: "string", maxLength: 120 },
              fotos: { type: "array", maxItems: 4, items: { type: "string", maxLength: 80 } },
            },
            ["vorlage", "titel"],
          ),
        },
        begruendung: { type: "string", maxLength: 800 },
      },
      ["fuer", "varianten", "begruendung"],
    ),
  },
  ausfuehren: async (e, k) => {
    // Eigene Folien gleich hier pruefen (gibt es das Bild, passt das Format?)
    // — sonst merkt es erst der Vorschlag von Social oder Meta, Tage spaeter.
    const varianten = Array.isArray(e.varianten) ? (e.varianten as { vorlage?: unknown; bild?: unknown; fotos?: unknown }[]) : [];
    // Jedes Foto nur einmal: eine eigene Folie nennt ihre Fotos, sonst kann Social
    // sie spaeter nur mit einer erfundenen Liste vorschlagen (Katalog, OHNE_FOTOS).
    if (varianten.some((v) => v.vorlage === "eigen" && !Array.isArray(v.fotos))) {
      return "Eine eigene Folie nennt ihre Fotos: fotos = die Namen, die render.mjs unter «Fotos:» ausgibt, [] ohne Foto. Nichts abgelegt.";
    }
    const fotoGrund = fotoFehler("instagram.beitrag", { folien: varianten }, [...(await fotosInVorschlaegen())].map(([foto, titel]) => ({ foto, titel })));
    if (fotoGrund) return `${fotoGrund}\nNichts abgelegt.`;
    const eigene = varianten.filter((v) => v.vorlage === "eigen").map((v) => String(v.bild ?? ""));
    if (eigene.length) {
      const format = e.fuer === "meta" ? "quadrat" : "hoch";
      const { ladeEigenesBild } = await import("./bilderSpeicher");
      for (const id of eigene) {
        if (!(await ladeEigenesBild(id, format))) return `Die eigene Folie ${id || "(ohne bild)"} gibt es nicht im Format ${format} — erst hochladen, dann die Bild-ID verwenden.`;
      }
    }
    const id = await neuesWissen({
      art: "kreativ",
      titel: `Kreativ für ${text(e.fuer, 20)}`,
      text: text(e.begruendung, 800),
      daten: { fuer: e.fuer, varianten: e.varianten },
      von: k.rolle,
    });
    return `Kreativ-Vorschlag ${id.slice(0, 8)} abgelegt.`;
  },
};

const vorgabeFesthalten: Werkzeug = {
  definition: {
    name: "vorgabe_festhalten",
    description: "NUR im Gespräch mit dem Inhaber: eine Anweisung von ihm als Vorgabe festhalten, die ab sofort für alle Rollen gilt (z. B. „kein TikTok“, „Fokus Hyrox im November“).",
    input_schema: obj({ titel: { type: "string", maxLength: 120 }, text: { type: "string", maxLength: 1500 } }, ["titel", "text"]),
  },
  ausfuehren: async (e, k) => {
    if (k.anlass !== "chat") return "Vorgaben hält nur das Gespräch mit dem Inhaber fest.";
    const id = await neuesWissen({ art: "vorgabe", titel: text(e.titel, 120), text: text(e.text, 1500), quelle: "Gespräch mit dem CMO", von: "du" });
    return `Vorgabe ${id.slice(0, 8)} gilt ab sofort für alle Rollen.`;
  },
};

// ── Marke & Recht als Routine (Motor „abo“, seit 11.10.2026) ───────────────
//
// Nur fuer die Rolle recht. Die Routine liest, was der Code durchgelassen hat
// und nun auf sie wartet (Status „pruefung“), und urteilt je Aktion. Den
// Bezugsrahmen (Auftrag, Preisliste, belegte Aussagen, Marke, Vorgaben)
// bekommt sie EINMAL im System-Prompt (prompt.ts → rechtRahmen.ts), nicht
// hier — sonst stuende er bei jedem Aufruf ein zweites Mal im Kontext.

const UUID_MUSTER = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Hoechstens so viele wartende Aktionen je Aufruf — der Rest kommt beim naechsten Aufruf. */
export const PRUEFUNGEN_JE_AUFRUF = 10;
/** Antwort von pruefungen_lesen: ein Artikel hat bis 20 000 Zeichen und darf nie abgeschnitten beurteilt werden. */
const PRUEFUNGEN_GRENZE = 60_000;
const PRUEFUNGEN_FUELLE = 50_000;

const pruefungenLesen: Werkzeug = {
  definition: {
    name: "pruefungen_lesen",
    description:
      "Die Aktionen, die auf dein Urteil warten (die ältesten zuerst): aktionId, Rolle, Typ, Titel, Ziel-URL, die Texte, die hinausgehen würden, die Befunde der Prüfung im Code und bei selbst gestalteten Folien je Folie titel/text mit der Bild-Adresse (JPEG) — lade jedes Bild herunter und sieh es an, den Text im Bild liest der Code nicht.",
    input_schema: obj({}),
  },
  grenze: PRUEFUNGEN_GRENZE,
  ausfuehren: async () => {
    const zeilen = await wartendAufRecht(PRUEFUNGEN_JE_AUFRUF + 1);
    if (!zeilen.length) return "Nichts wartet auf Marke & Recht. Schliess den Lauf mit /ende ab.";
    const { folienMitBild } = await import("./freigabeTelegram");
    const bloecke: string[] = [];
    let laenge = 0;
    for (const a of zeilen.slice(0, PRUEFUNGEN_JE_AUFRUF)) {
      const p = a.pruefung as Pruefung | null;
      const n = (a.nutzlast ?? {}) as Record<string, unknown>;
      const folien = folienMitBild(a);
      const block = [
        `## ${a.titel}`,
        `aktionId: ${a.id}`,
        `Rolle: ${ROLLE_VON[a.rolle as RolleId]?.name ?? a.rolle} · Typ: ${a.typ}${eintragVon(a.typ) ? ` — ${eintragVon(a.typ)?.beschreibung}` : ""}`,
        // Die Ziel-URL prueft der Code (nur sniixx.com, Schema) — hier steht sie, damit das Urteil weiss, wohin der Text fuehrt.
        ...(typeof n.url === "string" ? [`Ziel-URL: ${n.url} (dass sie auf sniixx.com zeigt, hat der Code geprüft)`] : []),
        ...(typeof n.geplantFuer === "string" ? [`Geplant für: ${n.geplantFuer}`] : []),
        `Befunde der Prüfung im Code: ${p?.befunde?.length ? p.befunde.map((b) => `${b.regel}${b.stelle ? ` („${b.stelle}“)` : ""}`).join("; ") : "keine"}`,
        ...texteVon(a.typ, a.nutzlast).map((t, i) => `### Text ${i + 1} (${t.art})\n${t.text}`),
        // Je Folie titel/text direkt ueber ihrem Bild — die Nummern der Texte
        // oben zaehlen anders (bei Instagram ist Text 1 die Beschriftung).
        ...(folien.length
          ? [
              "### Folien mit Bild (JPEG, so wie sie hinausgingen) — vergleiche jedes Bild mit titel und text DERSELBEN Folie",
              ...folien.map(
                ({ nr, folie, url }) =>
                  `#### Folie ${nr}${a.typ === "meta.anzeige" ? " (Anzeigenbild)" : ""} — ${folie.vorlage === "eigen" ? "selbst gestaltet" : `Vorlage ${folie.vorlage}`}\ntitel: «${folie.titel}»\ntext: «${folie.text ?? ""}»\nBild: ${url}`,
              ),
            ]
          : []),
      ].join("\n");
      // Immer mindestens eine ganze Aktion; danach nur, was noch ganz hineinpasst.
      if (bloecke.length && laenge + block.length > PRUEFUNGEN_FUELLE) break;
      bloecke.push(block);
      laenge += block.length + 2;
    }
    const mehr = zeilen.length > PRUEFUNGEN_JE_AUFRUF;
    const rest = Math.min(zeilen.length, PRUEFUNGEN_JE_AUFRUF) - bloecke.length;
    return [
      ...bloecke,
      rest > 0 || mehr ? `Weitere warten${mehr ? "" : ` (${rest})`} — urteile über diese, dann ruf pruefungen_lesen noch einmal auf.` : "",
    ]
      .filter(Boolean)
      .join("\n\n");
  },
};

const STATUS_NACH_URTEIL: Record<string, string> = {
  wartet: "wartet auf den Inhaber",
  blockiert: "gesperrt",
  freigegeben: "freigegeben",
  abgelehnt: "abgelehnt",
  verfallen: "verfallen",
  ausgefuehrt: "ausgeführt",
};

const urteilAbgeben: Werkzeug = {
  definition: {
    name: "urteil_abgeben",
    description:
      "Dein Urteil zu EINER wartenden Aktion (aktionId aus pruefungen_lesen): freigeben, aendern (mit der genauen Umformulierung in aenderung) oder sperren (mit Grund). Freigeben und aendern gehen an den Inhaber, er entscheidet — auch ein freigeben gibt nichts von selbst frei. Sperren hält die Aktion an; die Rolle bekommt deine Gründe.",
    input_schema: obj(
      {
        aktionId: { type: "string", description: "die volle ID aus pruefungen_lesen" },
        urteil: { type: "string", enum: ["freigeben", "aendern", "sperren"] },
        gruende: { type: "array", items: { type: "string", maxLength: 500 }, maxItems: 8 },
        aenderung: { type: "string", maxLength: 2000, description: "die konkrete Umformulierung — leer, wenn du freigibst" },
      },
      ["aktionId", "urteil", "gruende", "aenderung"],
    ),
  },
  ausfuehren: async (e, k) => {
    if (k.rolle !== "recht") throw new Error("Nur Marke & Recht urteilt.");
    const id = text(e.aktionId, 40).toLowerCase();
    if (!UUID_MUSTER.test(id)) throw new Error("aktionId fehlt oder ist keine gültige ID — nimm die volle ID aus pruefungen_lesen.");
    const u = e.urteil;
    if (u !== "freigeben" && u !== "aendern" && u !== "sperren") throw new Error("urteil muss freigeben, aendern oder sperren sein.");
    const gruende = (Array.isArray(e.gruende) ? e.gruende : []).map((g) => text(g, 500)).filter(Boolean).slice(0, 8);
    const aenderung = text(e.aenderung, 2000);
    if (u === "sperren" && !gruende.length) throw new Error("Ein „sperren“ braucht mindestens einen Grund — die Rolle soll es besser machen können.");
    if (u === "aendern" && !aenderung && !gruende.length) throw new Error("Ein „aendern“ braucht die genaue Umformulierung (aenderung) oder einen Grund.");
    const r = await beurteileAusRoutine(id, { urteil: u, gruende, aenderung }, { einst: k.einst, laufId: k.laufId, jetzt: k.jetzt });
    if (!r.ok) {
      if (r.status === null) throw new Error(`Die Aktion ${id} gibt es nicht.`);
      throw new Error(`Die Aktion ${id.slice(0, 8)} wartet nicht auf Marke & Recht (${STATUS_NACH_URTEIL[r.status] ?? r.status}) — schon beurteilt oder vom Inhaber entschieden. Nichts geändert.`);
    }
    if (r.status === "blockiert") return `Gesperrt: „${r.titel}“ geht nicht hinaus. ${ROLLE_VON[r.rolle as RolleId]?.name ?? r.rolle} sieht deine Gründe bei ihrem nächsten Lauf.`;
    // Derselbe Weg wie nach der zweiten Meinung in der App: die Freigabe per
    // Telegram (mit den Bildern bei eigenen Folien) — gleich jetzt, nicht erst
    // mit /ende oder dem naechsten Takt.
    try {
      const { meldeWartende } = await import("./freigabeTelegram");
      await meldeWartende();
    } catch (err) {
      console.error("[Marketing] Freigabe nach dem Urteil von Marke & Recht nicht gemeldet:", err);
    }
    return `Beurteilt (${u}): „${r.titel}“ geht an den Inhaber (Telegram) — er entscheidet.`;
  },
};

// ── Vorschlaege aus dem Katalog ────────────────────────────────────────────

export function werkzeugName(typ: string): string {
  return `vorschlag_${typ.replace(/\./g, "_")}`;
}

function vorschlagWerkzeug(eintrag: KatalogEintrag): Werkzeug {
  const roh = z.toJSONSchema(eintrag.schema as z.ZodTypeAny, { io: "input" }) as { properties?: Record<string, unknown>; required?: string[] };
  return {
    definition: {
      name: werkzeugName(eintrag.typ),
      description: `${eintrag.beschreibung} ${eintrag.oeffentlich ? "Wird vor dem Hinausgehen von Marke & Recht geprüft." : ""}`.trim(),
      input_schema: obj(
        {
          ...(roh.properties ?? {}),
          begruendung: { type: "string", maxLength: 1500, description: "Warum, mit Zahlen aus der Lage." },
          erwartung: { type: "string", maxLength: 600, description: "Was du erwartest und woran man es misst." },
        },
        [...(roh.required ?? []), "begruendung"],
      ),
    },
    ausfuehren: async (e, k) => {
      if (k.vorschlaege >= MAX_VORSCHLAEGE_JE_LAUF) {
        return `Höchstens ${MAX_VORSCHLAEGE_JE_LAUF} Vorschläge pro Lauf — der Rest muss warten. Wähle die wichtigsten.`;
      }
      const { begruendung, erwartung, ...nutzlast } = e;
      // Die Tempo-Regel braucht das heutige Budget — hier geholt, nicht vom Modell genannt.
      const kontext: { tagesbudgetAltRappen?: number; kanalbudgetRappen?: number } = {};
      try {
        if (eintrag.typ === "google.budget") {
          const { googleTagesbudget } = await import("./plattformen/google");
          kontext.tagesbudgetAltRappen = await googleTagesbudget(k.einst, String(nutzlast.kampagneId ?? ""));
        }
        if (eintrag.typ === "meta.budget") {
          const { metaTagesbudget } = await import("./plattformen/meta");
          kontext.tagesbudgetAltRappen = await metaTagesbudget(String(nutzlast.anzeigengruppeId ?? ""));
        }
        if (eintrag.typ === "google.budget" || eintrag.typ === "meta.budget") {
          const { ladeVerteilung } = await import("./ausfuehrung");
          const v = await ladeVerteilung();
          kontext.kanalbudgetRappen = eintrag.typ === "google.budget" ? v.googleRappen : v.metaRappen;
        }
      } catch (err) {
        return `Das heutige Budget liess sich nicht lesen (${err instanceof Error ? err.message : String(err)}) — ohne diese Zahl kein Budget-Vorschlag.`;
      }
      // Ueber das Abo nur eigene Folien im Vollbild-Stil: die fertigen Vorlagen
      // der App hat der Inhaber am 11.10.2026 abgelehnt. Im Code, weil eine
      // Grenze im Prompt keine ist; zaehlt nicht gegen die Grenze (wie ungueltig).
      const alt = k.motor === "abo" ? appVorlagen(eintrag.typ, nutzlast) : [];
      if (alt.length) {
        return `UNGUELTIG: Die Vorlagen ${[...new Set(alt)].join(", ")} sind abgelehnt — nur eigene Folien (vorlage "eigen") im Vollbild-Stil: design/beispiele/vollbild-*.html kopieren, rendern, ansehen, hochladen.`;
      }
      const ausfuehrenAb = typeof nutzlast.geplantFuer === "string" ? new Date(nutzlast.geplantFuer) : null;
      if (ausfuehrenAb && ausfuehrenAb.getTime() < k.jetzt.getTime() - 60_000) return "Der geplante Zeitpunkt liegt in der Vergangenheit.";
      const r = await schlageVor({
        rolle: k.rolle,
        laufId: k.laufId,
        typ: eintrag.typ,
        nutzlast,
        begruendung: text(begruendung, 1500),
        erwartung: text(erwartung, 600),
        ausfuehrenAb,
        einst: k.einst,
        kontext,
        geld: k.geld,
        zweiteMeinung: k.zweiteMeinung,
        jetzt: k.jetzt,
      });
      // Ein ungueltiger Versuch (falsches Schema) zaehlt nicht gegen die Grenze —
      // er hat keine Zeile erzeugt, und die Rolle soll ihn verbessern koennen.
      if (r.status !== "ungueltig") k.vorschlaege++;
      return `${r.status.toUpperCase()}${"id" in r ? ` (${r.id.slice(0, 8)})` : ""}: ${r.text}`;
    },
  };
}

// ── Welche Rolle was bekommt ───────────────────────────────────────────────

const LESEN: Record<RolleId, Werkzeug[]> = {
  cmo: [kennzahlenLesen, trichterLesen, inhalteLesen],
  analyst: [kennzahlenLesen, trichterLesen, inhalteLesen],
  google: [googleKampagnenLesen, googleSuchbegriffeLesen, googleKeywordIdeen, kennzahlenLesen],
  meta: [metaKampagnenLesen, bildVorlagenLesen, kennzahlenLesen, inhalteLesen],
  seo: [suchdatenLesen, regelnLesen, websiteSeitenLesen, googleKeywordIdeen, inhalteLesen],
  social: [bildVorlagenLesen, regelnLesen, inhalteLesen],
  designer: [bildVorlagenLesen, inhalteLesen],
  recht: [],
  community: [runclubsLesen, empfehlungenLesen, trichterLesen],
  lebenszyklus: [trichterLesen, kennzahlenLesen],
};

const EXTRA: Partial<Record<RolleId, Werkzeug[]>> = {
  cmo: [auftragErteilen, berichtSchreiben, vorgabeFesthalten],
  designer: [kreativVorschlagen],
  // Die Routine von Marke & Recht. In der App urteilt recht nicht ueber
  // Werkzeuge, sondern als zweite Meinung in schlageVor (rechtMeinung.ts).
  recht: [pruefungenLesen, urteilAbgeben],
};

/** Die Werkzeuge einer Rolle. Auf Stufe 0 (Beobachten) gibt es keine Vorschlaege; das Urteil von Marke & Recht ist keiner. */
export function werkzeugeFuer(rolle: RolleId, stufe: number, anlass: WerkzeugKontext["anlass"]): Werkzeug[] {
  const liste = [wissenLesen, ...LESEN[rolle], erkenntnisFesthalten, auftragErledigt, ...(EXTRA[rolle] ?? [])].filter(
    (w) => w !== vorgabeFesthalten || anlass === "chat",
  );
  if (stufe >= 1) liste.push(...aktionenFuer(rolle).map(vorschlagWerkzeug));
  return liste;
}

/** Fuehrt ein Werkzeug aus — Fehler werden Text fuer das Modell, nie ein Absturz des Laufs. */
export async function fuehreWerkzeugAus(liste: Werkzeug[], name: string, eingabe: unknown, k: WerkzeugKontext): Promise<{ text: string; fehler: boolean }> {
  const w = liste.find((x) => x.definition.name === name);
  if (!w) return { text: `Unbekanntes Werkzeug ${name}.`, fehler: true };
  try {
    const e = eingabe && typeof eingabe === "object" ? (eingabe as Record<string, unknown>) : {};
    return { text: (await w.ausfuehren(e, k)).slice(0, w.grenze ?? 12_000), fehler: false };
  } catch (err) {
    return { text: `Fehler: ${err instanceof Error ? err.message : String(err)}`.slice(0, 1500), fehler: true };
  }
}
