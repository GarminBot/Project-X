// Die Kennzahlen aus der Datenbank — und die Lage als Text fuer die Rollen.
//
// ── KEIN PERSONENBEZUG NACH AUSSEN ─────────────────────────────────────────
//
// Was diese Datei an eine Rolle (und damit an ein Sprachmodell) gibt, sind
// SUMMEN: Registrierungen, Abos, Franken je Kanal. Nie ein Name, nie eine
// Adresse, nie eine Klick-ID, nie Trainings- oder Gesundheitsdaten. So steht
// es in der Datenschutzerklaerung („Woher du zu Sniixx kamst“), und
// tests/marketingLage.test.mjs prueft es am echten Text.
//
// Betreiber-, Familien- und Testkonten (probezeit_frei_dauerhaft) zaehlen
// nicht mit: sie sind keine Kunden, und ihr Kanal wuerde die Quoten
// verfaelschen.

import { and, eq, gte, like, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { apiUsage, athleteProfiles, marketingHerkunft, marketingKosten, marketingZahlungen, users } from "@/db/schema";
import { KANAL_NAMEN, type Kanal } from "./herkunft";
import {
  bilanz,
  chf,
  kanalTabelle,
  kohorten,
  prozent,
  SICHERHEIT_TEXT,
  type Bilanz,
  type KanalZeile,
  type Kohorte,
  type KostenZeile,
  type RegZeile,
  type ZahlZeile,
} from "./kennzahlen";
import { modellRappenJeMonat, type MarketingEinstellungen } from "./einstellungen";

/** Das Etikett in api_usage, unter dem jeder Modellaufruf des Teams gebucht wird. */
export const MARKETING_LABEL_PRAEFIX = "marketing:";

export type Rohdaten = { regs: RegZeile[]; zahlungen: ZahlZeile[]; kosten: KostenZeile[] };

export async function ladeRohdaten(seit: Date): Promise<Rohdaten> {
  const regsRoh = await db
    .select({
      userId: users.id,
      registriertAm: users.createdAt,
      eingerichtetAm: athleteProfiles.setupCompletedAt,
      frei: athleteProfiles.probezeitFreiDauerhaft,
      kanal: marketingHerkunft.kanal,
      kampagne: marketingHerkunft.kampagne,
    })
    .from(users)
    .leftJoin(athleteProfiles, eq(athleteProfiles.userId, users.id))
    .leftJoin(marketingHerkunft, eq(marketingHerkunft.userId, users.id))
    .where(gte(users.createdAt, seit));
  const regs: RegZeile[] = regsRoh
    .filter((r) => !r.frei)
    .map((r) => ({
      userId: r.userId,
      kanal: r.kanal ?? "unbekannt",
      kampagne: r.kampagne ?? null,
      registriertAm: r.registriertAm,
      eingerichtetAm: r.eingerichtetAm ?? null,
    }));
  const zahlungen: ZahlZeile[] = (await db.select().from(marketingZahlungen).where(gte(marketingZahlungen.bezahltAm, seit))).map((z) => ({
    userId: z.zahlerId,
    kanal: z.kanal,
    kampagne: z.kampagne,
    art: z.art,
    plan: z.plan,
    betragRappen: z.betragRappen,
    bezahltAm: z.bezahltAm,
    registriertAm: z.registriertAm,
  }));
  const seitIso = seit.toISOString().slice(0, 10);
  const kosten: KostenZeile[] = (await db.select().from(marketingKosten).where(gte(marketingKosten.datum, seitIso))).map((k) => ({
    datum: k.datum,
    plattform: k.plattform,
    kampagneId: k.kampagneId,
    kampagneName: k.kampagneName,
    kostenRappen: k.kostenRappen,
    klicks: k.klicks,
    impressionen: k.impressionen,
  }));
  return { regs, zahlungen, kosten };
}

/** Modellkosten des Teams im Zeitraum (alle Aufrufe mit dem Etikett marketing:…). */
export async function agentenkostenUsd(von: Date, bis: Date): Promise<number> {
  const [r] = await db
    .select({ usd: sql<number>`coalesce(sum(${apiUsage.costUsd}), 0)` })
    .from(apiUsage)
    .where(and(like(apiUsage.label, `${MARKETING_LABEL_PRAEFIX}%`), gte(apiUsage.createdAt, von), lt(apiUsage.createdAt, bis)));
  return Number(r?.usd ?? 0);
}

export function monatsAnfang(jetzt: Date): Date {
  return new Date(Date.UTC(jetzt.getUTCFullYear(), jetzt.getUTCMonth(), 1));
}

export type Uebersicht = {
  jetzt: Date;
  monat: { von: Date; bis: Date; bilanz: Bilanz; kanaele: KanalZeile[] };
  tage30: { von: Date; bis: Date; bilanz: Bilanz; kanaele: KanalZeile[] };
  /** Seit Beginn der Messung (bzw. 365 Tage). */
  gesamt: { kanaele: KanalZeile[] };
  kohorten: Kohorte[];
  /** Dieselben Kohorten mit allen bezahlten Kanaelen zusammen — die Grundlage der Budget-Regel. */
  kohortenZusammen: Kohorte[];
  /** Rohertrag aus geworbenen Abos der letzten 90 Tage — Grundlage der Budget-Regel. */
  rohertragBezahlt90Rappen: number;
  agentenMonatUsd: number;
};

export async function ladeUebersicht(e: MarketingEinstellungen, jetzt = new Date()): Promise<Uebersicht> {
  const seit = new Date(jetzt.getTime() - 365 * 86_400_000);
  const roh = await ladeRohdaten(seit);
  const modell = modellRappenJeMonat(e);
  const mVon = monatsAnfang(jetzt);
  const t30 = new Date(jetzt.getTime() - 30 * 86_400_000);
  const t90 = new Date(jetzt.getTime() - 90 * 86_400_000);
  const [agMonat, ag30] = await Promise.all([agentenkostenUsd(mVon, jetzt), agentenkostenUsd(t30, jetzt)]);
  const basis = { ...roh, modellRappenJeMonat: modell };
  const b90 = bilanz({ ...basis, von: t90, bis: jetzt, agentenkostenUsd: 0, usdChf: e.usdChf });
  return {
    jetzt,
    monat: {
      von: mVon,
      bis: jetzt,
      bilanz: bilanz({ ...basis, von: mVon, bis: jetzt, agentenkostenUsd: agMonat, usdChf: e.usdChf }),
      kanaele: kanalTabelle({ ...basis, von: mVon, bis: jetzt }),
    },
    tage30: {
      von: t30,
      bis: jetzt,
      bilanz: bilanz({ ...basis, von: t30, bis: jetzt, agentenkostenUsd: ag30, usdChf: e.usdChf }),
      kanaele: kanalTabelle({ ...basis, von: t30, bis: jetzt }),
    },
    gesamt: { kanaele: kanalTabelle({ ...basis, von: seit, bis: jetzt }) },
    kohorten: kohorten({ ...basis, jetzt }),
    kohortenZusammen: kohorten({ ...basis, jetzt, zusammen: true }),
    rohertragBezahlt90Rappen: b90.rohertragBezahltRappen,
    agentenMonatUsd: agMonat,
  };
}

const kanalName = (k: string) => KANAL_NAMEN[k as Kanal] ?? k;

function kanalZeileText(z: KanalZeile): string {
  const teile = [
    `${kanalName(z.kanal)}${z.bezahlt ? " (bezahlt)" : ""}: ${z.registrierungen} Registrierungen`,
    `${z.einrichtungen} eingerichtet${z.einrichtungsQuote ? ` (${prozent(z.einrichtungsQuote.anteil)}, Spanne ${prozent(z.einrichtungsQuote.unten)}–${prozent(z.einrichtungsQuote.oben)})` : ""}`,
    `${z.zahlende} zahlend${z.aboQuote ? ` (${prozent(z.aboQuote.anteil)}, Spanne ${prozent(z.aboQuote.unten)}–${prozent(z.aboQuote.oben)})` : ""}`,
  ];
  if (z.umsatzRappen) teile.push(`Umsatz ${chf(z.umsatzRappen)}, Rohertrag ${chf(z.rohertragRappen)}`);
  if (z.kostenRappen) {
    teile.push(`Kosten ${chf(z.kostenRappen)}, ${z.klicks} Klicks`);
    teile.push(`CAC ${z.cacRappen != null ? chf(z.cacRappen) : "– (noch kein Abo)"}, ROAS auf Rohertrag ${z.roas != null ? z.roas.toFixed(2) : "–"}`);
  }
  teile.push(`Sicherheit: ${SICHERHEIT_TEXT[z.sicherheit]}`);
  return `- ${teile.join("; ")}`;
}

/**
 * Die Lage als Text — der Teil des System-Prompts, aus dem jede Rolle ihre
 * Zahlen nimmt. Nur Summen (siehe Kopf dieser Datei).
 */
export function lageText(u: Uebersicht, e: MarketingEinstellungen, budget: { budgetRappen: number; grund: string }): string {
  const b = u.monat.bilanz;
  const zeilen: string[] = [];
  zeilen.push(`## Zahlen (gerechnet vom Code, Stand ${u.jetzt.toISOString().slice(0, 16).replace("T", " ")} UTC)`);
  zeilen.push(
    `Dieser Monat: ${b.registrierungen} Registrierungen, ${b.neueAbos} neue Abos, Umsatz ${chf(b.umsatzRappen)}, Rohertrag ${chf(b.rohertragRappen)} (davon aus bezahlter Werbung ${chf(b.rohertragBezahltRappen)}), Werbekosten ${chf(b.werbekostenRappen)}, Agentenkosten ${chf(b.agentenkostenRappen)}, Ergebnis der Werbung ${chf(b.ergebnisBezahltRappen)}.`,
  );
  zeilen.push(`Werbebudget nach den Leitplanken: ${chf(budget.budgetRappen)} pro Monat — ${budget.grund}. Bezahlte Werbung ist ${e.werbungFreigegeben ? "freigegeben" : "NICHT freigegeben (es darf kein Werbegeld ausgegeben werden)"}.`);
  zeilen.push("");
  zeilen.push("### Kanäle, letzte 30 Tage");
  zeilen.push(u.tage30.kanaele.length ? u.tage30.kanaele.map(kanalZeileText).join("\n") : "- noch keine Registrierungen und keine Kosten in diesem Zeitraum");
  zeilen.push("");
  zeilen.push("### Kanäle, seit Beginn der Messung (365 Tage)");
  zeilen.push(u.gesamt.kanaele.length ? u.gesamt.kanaele.map(kanalZeileText).join("\n") : "- noch keine Daten");
  const mitKosten = u.kohorten.filter((k) => k.kostenRappen > 0).slice(0, 6);
  if (mitKosten.length) {
    zeilen.push("");
    zeilen.push("### Kohorten der bezahlten Kanäle (Monat der Registrierung)");
    for (const k of mitKosten) {
      zeilen.push(
        `- ${k.monat} ${kanalName(k.kanal)}: Kosten ${chf(k.kostenRappen)}, ${k.registrierungen} Registrierungen, ROAS 7/30/90 Tage ${[k.roas7, k.roas30, k.roas90].map((x) => (x == null ? "–" : x.toFixed(2))).join(" / ")}${k.reif90 ? "" : " (90 Tage noch nicht vorbei)"}, zurückgezahlt ${k.rueckzahlTage != null ? `nach ${k.rueckzahlTage} Tagen` : "noch nicht"}`,
      );
    }
  }
  zeilen.push("");
  zeilen.push(
    "Regel: Nenne nur Zahlen, die hier stehen. Bei „zu wenig für einen Schluss“ ist jede Quote Zufall — dann sag das, statt eine Entwicklung zu behaupten.",
  );
  return zeilen.join("\n");
}
