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
import { and, count, desc, eq, gte, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { athleteProfiles, empfehlungen, inviteCodes, marketingInhalte, marketingWissen, runclubMitglieder, runclubs } from "@/db/schema";
import { aktionenFuer, type KatalogEintrag } from "./aktionen";
import { schlageVor, type Geldlage, type ZweiteMeinung } from "./aktionenRepo";
import { vorlagenText } from "./bilder";
import type { MarketingEinstellungen, Motor } from "./einstellungen";
import { chf, kanalTabelle, prozent, SICHERHEIT_TEXT } from "./kennzahlen";
import { ladeRohdaten } from "./kennzahlenLaden";
import { KANAL_NAMEN, type Kanal } from "./herkunft";
import { modellRappenJeMonat } from "./einstellungen";
import { ROLLEN_IDS, type RolleId } from "./rollen";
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

const trichterLesen: Werkzeug = {
  definition: {
    name: "trichter_lesen",
    description: "Der Weg von der Registrierung zum Abo — wie viele Konten wo stehen (ohne Betreiber- und Testkonten). Nur Anzahlen.",
    input_schema: obj({}),
  },
  ausfuehren: async (_e, k) => {
    const kunden = and(eq(athleteProfiles.probezeitFreiDauerhaft, false));
    const n = async (bed: ReturnType<typeof and>) => Number((await db.select({ n: count() }).from(athleteProfiles).where(and(kunden, bed)))[0]?.n ?? 0);
    const tag = (d: number) => new Date(k.jetzt.getTime() - d * 86_400_000);
    const [alle, ohneEinrichtung, laeuft, endetBald, abgelaufen, abos, kuendigt] = await Promise.all([
      n(undefined),
      n(and(isNull(athleteProfiles.setupCompletedAt))),
      n(and(isNotNull(athleteProfiles.setupCompletedAt), gte(athleteProfiles.setupCompletedAt, tag(30)), isNull(athleteProfiles.aboStatus))),
      n(and(isNotNull(athleteProfiles.setupCompletedAt), gte(athleteProfiles.setupCompletedAt, tag(30)), sql`${athleteProfiles.setupCompletedAt} < ${tag(23)}`, isNull(athleteProfiles.aboStatus))),
      n(and(isNotNull(athleteProfiles.setupCompletedAt), sql`${athleteProfiles.setupCompletedAt} < ${tag(30)}`, isNull(athleteProfiles.aboStatus), sql`coalesce(${athleteProfiles.probezeitFreiBis}, '1970-01-01') < ${k.jetzt}`)),
      n(and(sql`${athleteProfiles.aboStatus} in ('active','trialing','past_due')`)),
      n(and(eq(athleteProfiles.aboKuendigt, true))),
    ]);
    return [
      `Konten (Kunden, ohne Betreiber/Familie): ${alle}`,
      `- registriert, Einrichtung nicht abgeschlossen: ${ohneEinrichtung}`,
      `- in der Probezeit (Einrichtung in den letzten 30 Tagen, kein Abo): ${laeuft}, davon endet sie in den nächsten 7 Tagen bei ${endetBald}`,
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
  ausfuehren: async (_e, k) => vorlagenText(k.motor === "abo"),
};

const regelnLesen: Werkzeug = {
  definition: {
    name: "regeln_lesen",
    description: "Das sportwissenschaftliche Referenzdokument von Sniixx: ohne Angaben das Register aller Regeln (R-Nummern), mit suche die passenden Regeln, mit abschnitt den Text eines Abschnitts.",
    input_schema: obj({ suche: { type: "string" }, abschnitt: { type: "integer", minimum: 1, maximum: 40 } }),
  },
  ausfuehren: async (e, k) => {
    const { fullFrameworkDoc, frameworkSection, frameworkTableOfContents } = await import("../frameworkDoc");
    k.lesungen = (k.lesungen ?? 0) + 1;
    if (k.lesungen > MAX_LESUNGEN) return `Genug gelesen (${MAX_LESUNGEN} Abschnitte in diesem Lauf) — arbeite mit dem, was du hast.`;
    if (e.abschnitt) {
      const s = frameworkSection(Number(e.abschnitt));
      // inhalt beginnt selbst mit der Ueberschrift — sie stand frueher doppelt da.
      return s ? s.inhalt.slice(0, 6000) : "Diesen Abschnitt gibt es nicht.";
    }
    const register = fullFrameworkDoc()
      .split("\n")
      .filter((z) => /^\| R-\d{2} \|/.test(z));
    const suche = text(e.suche, 80).toLowerCase();
    const treffer = suche ? register.filter((z) => z.toLowerCase().includes(suche)) : register;
    return [`Inhalt:\n${frameworkTableOfContents()}`, "", `Regeln${suche ? ` mit „${suche}“` : ""} (${treffer.length}):`, ...treffer.slice(0, 60).map((z) => z.slice(0, 300))].join("\n");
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
    if (!v.google.verbunden) return "Search Console ist nicht verbunden (Google-Zugang fehlt). Arbeite mit dem Referenzdokument und den Keyword-Ideen, sobald verfügbar.";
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
    const [codes] = await db.select({ n: count() }).from(inviteCodes);
    const eingeloest = await db.select({ n: count() }).from(inviteCodes).where(isNotNull(inviteCodes.usedAt));
    const status = await db.select({ status: empfehlungen.status, n: count() }).from(empfehlungen).groupBy(empfehlungen.status);
    return [`Codes ausgegeben: ${codes?.n ?? 0}, eingelöst: ${eingeloest[0]?.n ?? 0}`, `Empfehlungen nach Status: ${status.map((s) => `${s.status} ${s.n}`).join(", ") || "keine"}`].join("\n");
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
      "Bildvarianten für Social oder Meta vorschlagen (je Variante: vorlage, titel, text, bild). Sie liegen danach für die anderen Rollen bereit. Eine eigene, hochgeladene Folie: vorlage eigen, bild = Bild-ID.",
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
    const varianten = Array.isArray(e.varianten) ? (e.varianten as { vorlage?: unknown; bild?: unknown }[]) : [];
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
};

/** Die Werkzeuge einer Rolle. Auf Stufe 0 (Beobachten) gibt es keine Vorschlaege. */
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
    return { text: (await w.ausfuehren(e, k)).slice(0, 12_000), fehler: false };
  } catch (err) {
    return { text: `Fehler: ${err instanceof Error ? err.message : String(err)}`.slice(0, 1500), fehler: true };
  }
}
