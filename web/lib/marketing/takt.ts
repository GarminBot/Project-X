// Der Takt der Marketing-Zentrale — stuendlich (vercel.json, /api/cron/marketing).
//
// Reihenfolge und warum:
//   1. Aufraeumen (verfallen, haengende Ausfuehrungen) — vor allem anderen,
//      damit keine Rolle einen „wartet“ sieht, der laengst verfallen ist.
//      Danach, was zu lange auf die Routine von Marke & Recht wartete (nur
//      mit Motor „abo“, gezaehlt im Fenster der Routine, rechtFenster.ts).
//   2. Abgleich ohne Modell: Werbekosten holen.
//   3. Notbremsen — VOR jeder Rolle und ohne Modell. Eine Kampagne, die Geld
//      verbrennt, wird angehalten, bevor jemand darueber nachdenkt.
//   4. Rueckmeldungen an die Plattformen, Leistung der Beitraege. Laeuft
//      Marke & Recht (wieder) in der App: die zweite Meinung fuer
//      liegengebliebene Pruefungen nachholen.
//   5. Freigegebenes ausfuehren (auch geplante Beitraege, deren Zeit da ist).
//   6. Faellige Rollen laufen lassen (Analyst zuerst, CMO zuletzt).
//   7. Neue Freigaben per Telegram melden.
//
// Jeder Schritt faengt seine Fehler; das Ergebnis steht in engine_settings
// (marketing-takt) und damit auf /admin/marketing.

import { and, desc, eq, gte, inArray, lt, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { engineSettings, marketingAktionen, marketingLaeufe } from "@/db/schema";
import { belebeOhneVerbindung, fuehreFaelligeAus, pruefeWartendeInApp, raeumeHaengendeAuf, rechtAusfall, RECHT_AUSFALL_STUNDEN, verfalle, type ZweiteMeinung } from "./aktionenRepo";
import { LAUF_HOECHSTENS_MS } from "./arbeiter";
import { standardAusfuehrer } from "./ausfuehrung";
import { kostenAbgleich, leistungAbgleich, rueckmeldungenSenden, type Abgleich } from "./datenAbgleich";
import { ladeEinstellungen, speichereEinstellungen, type MarketingEinstellungen } from "./einstellungen";
import { meldeWartende, schliesseNachricht, sendeBerichtAnBetreiber } from "./freigabeTelegram";
import { ladeRohdaten } from "./kennzahlenLaden";
import { fuehreRolleAus, ladeLagebild, type LaufErgebnis } from "./lauf";
import { notbremsen, type Notbremse } from "./leitplanken";
import { wochentagZuerich } from "./prompt";
import { ROLLEN_IDS, type RolleId } from "./rollen";
import { bereinigeWissen, ladeWissen, saeeWissen } from "./wissen";

export const TAKT_SETTINGS_ID = "marketing-takt";
/**
 * Nach so viel Zeit startet der Takt keine neue Rolle mehr. Die Route hat 800 s;
 * eine Rolle darf bis 240 s Runden starten, und die letzte Runde kann samt
 * Rueckfall noch einmal bis 240 s dauern: 300 + 240 + 240 = 780 s. Was nicht
 * mehr hineinpasst, laeuft im naechsten Takt eine Stunde spaeter.
 */
export const TAKT_ROLLEN_FRIST_MS = 300_000;

/** Stunde in Zuerich (0–23). */
export function stundeZuerich(jetzt: Date): number {
  // formatToParts statt format(): de-CH setzt bei einer reinen Stunde „06 Uhr“,
  // und Number("06 Uhr") ist NaN — dann waere jede Uhrzeit-Regel still falsch.
  const teil = new Intl.DateTimeFormat("de-CH", { timeZone: "Europe/Zurich", hour: "2-digit", hourCycle: "h23" }).formatToParts(jetzt).find((p) => p.type === "hour");
  return Number(teil?.value ?? "0");
}

/** Mitternacht in Zuerich als Zeitpunkt — „heute schon gelaufen“ zaehlt ab da. */
export function tagesbeginnZuerich(jetzt: Date): Date {
  const iso = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit" }).format(jetzt);
  const versatz = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Zurich", timeZoneName: "longOffset" }).formatToParts(jetzt).find((p) => p.type === "timeZoneName")?.value.replace("GMT", "") || "+00:00";
  return new Date(`${iso}T00:00:00${versatz}`);
}

/**
 * Wann eine Rolle von selbst laeuft (Zuerich): die Wochentage und die
 * frueheste Stunde. Rein — getestet in tests/marketingTakt.test.mjs.
 */
export const PLAN: Record<RolleId, { tage: number[]; abStunde: number }> = {
  analyst: { tage: [0, 1, 2, 3, 4, 5, 6], abStunde: 6 },
  google: { tage: [0, 1, 2, 3, 4, 5, 6], abStunde: 6 },
  meta: { tage: [0, 1, 2, 3, 4, 5, 6], abStunde: 6 },
  seo: { tage: [1, 4], abStunde: 6 },
  social: { tage: [1, 3, 5], abStunde: 6 },
  community: { tage: [2], abStunde: 6 },
  lebenszyklus: { tage: [3], abStunde: 6 },
  designer: { tage: [], abStunde: 6 },
  cmo: { tage: [0, 1, 2, 3, 4, 5, 6], abStunde: 7 },
  recht: { tage: [], abStunde: 24 },
};

/** Die Reihenfolge: wer liefert, laeuft vor dem, der entscheidet. */
export const REIHENFOLGE: RolleId[] = ["analyst", "google", "meta", "seo", "social", "designer", "community", "lebenszyklus", "cmo"];

export function faelligeRollen(a: {
  jetzt: Date;
  heuteGelaufen: Set<RolleId>;
  mitAuftrag: Set<RolleId>;
  analystHeuteFertig: boolean;
  /** Rollen, die ueber eine Claude-Code-Routine laufen (Motor "abo") — die startet ihr eigener Zeitplan, nicht der Takt. */
  ueberAbo?: ReadonlySet<RolleId>;
}): { rolle: RolleId; anlass: "takt" | "auftrag" }[] {
  const tag = wochentagZuerich(a.jetzt);
  const stunde = stundeZuerich(a.jetzt);
  const raus: { rolle: RolleId; anlass: "takt" | "auftrag" }[] = [];
  for (const rolle of REIHENFOLGE) {
    if (a.heuteGelaufen.has(rolle)) continue;
    if (a.ueberAbo?.has(rolle)) continue;
    const p = PLAN[rolle];
    if (stunde < p.abStunde || stunde >= 22) continue;
    // Der CMO wartet auf die Lage des Analysten — spaetestens ab 10 Uhr laeuft er trotzdem.
    if (rolle === "cmo" && !a.analystHeuteFertig && stunde < 10) continue;
    if (p.tage.includes(tag)) raus.push({ rolle, anlass: "takt" });
    else if (a.mitAuftrag.has(rolle)) raus.push({ rolle, anlass: "auftrag" });
  }
  return raus;
}

/**
 * Welche Rollen heute (Zuercher Tag) schon gelaufen sind — auch ueber eine
 * Claude-Code-Routine (anlass "abo"). Ohne die Routinen-Laeufe liefe eine
 * Rolle, die heute ueber das Abo lief und danach zurueck in die App gestellt
 * wurde, am selben Tag ein zweites Mal (Pruefung vom 10.10.2026).
 */
export async function heuteGelaufen(jetzt: Date): Promise<{ rolle: string; status: string }[]> {
  return db
    .select({ rolle: marketingLaeufe.rolle, status: marketingLaeufe.status })
    .from(marketingLaeufe)
    .where(and(gte(marketingLaeufe.startAm, tagesbeginnZuerich(jetzt)), inArray(marketingLaeufe.anlass, ["takt", "auftrag", "abo"])));
}

export type TaktErgebnis = {
  am: string;
  aus?: string;
  schritte: Abgleich[];
  notbremsen: string[];
  ausgefuehrt: { id: string; status: string; fehler?: string }[];
  laeufe: { rolle: string; status: string; text: string; kostenUsd: number }[];
  freigaben: { gesendet: number; offen: number };
  dauerMs: number;
};

async function merkeTakt(e: TaktErgebnis): Promise<void> {
  await db
    .insert(engineSettings)
    .values({ id: TAKT_SETTINGS_ID, settings: e as never, updatedAt: new Date() })
    .onConflictDoUpdate({ target: engineSettings.id, set: { settings: e as never, updatedAt: new Date() } })
    .catch((err) => console.error("[Marketing] Takt-Ergebnis nicht gespeichert:", err));
}

export async function letzterTakt(): Promise<TaktErgebnis | null> {
  const [r] = await db.select().from(engineSettings).where(eq(engineSettings.id, TAKT_SETTINGS_ID)).limit(1);
  return (r?.settings as TaktErgebnis | undefined) ?? null;
}

/** Fuehrt eine Notbremse aus — ohne Modell, mit Protokollzeile und Telegram. */
async function zieheNotbremse(n: Notbremse, e: MarketingEinstellungen, jetzt: Date): Promise<string> {
  const titel = n.art === "alles" ? "Notbremse: alle Kampagnen angehalten" : `Notbremse: ${n.plattform}-Kampagne ${n.kampagneId} pausiert`;
  // Eine Kampagne nicht jede Stunde neu anhalten: ist sie in den letzten 3 Tagen
  // schon von der Notbremse pausiert worden, bleibt es dabei.
  const schon = await db
    .select({ id: marketingAktionen.id })
    .from(marketingAktionen)
    .where(and(eq(marketingAktionen.rolle, "notbremse"), eq(marketingAktionen.titel, titel), gte(marketingAktionen.createdAt, new Date(jetzt.getTime() - 3 * 86_400_000))))
    .limit(1);
  if (schon.length) return `${titel} (bereits gezogen)`;
  const ergebnis: Record<string, unknown> = { grund: n.grund };
  try {
    if (n.art === "kampagne") {
      if (n.plattform === "google") {
        const { googleStatusSetzen } = await import("./plattformen/google");
        ergebnis.r = (await googleStatusSetzen(e, n.kampagneId, "PAUSED")).ergebnis;
      } else if (n.plattform === "meta") {
        const { metaStatusSetzen } = await import("./plattformen/meta");
        ergebnis.r = (await metaStatusSetzen(n.kampagneId, "PAUSED")).ergebnis;
      }
    } else {
      // Alles anhalten: die bezahlte Werbung ausschalten — keine Rolle kann
      // danach etwas vorschlagen, das Geld kostet — und jede aktive Kampagne
      // pausieren, die wir kennen.
      await speichereEinstellungen({ ...e, werbungFreigegeben: false }, null);
      const pausiert: string[] = [];
      if (e.konten.googleAdsKunde) {
        const g = await import("./plattformen/google");
        for (const k of (await g.googleKampagnen(e).catch(() => [])).filter((x) => x.status === "ENABLED")) {
          await g.googleStatusSetzen(e, k.id, "PAUSED").then(() => pausiert.push(`google ${k.id}`)).catch(() => {});
        }
      }
      if (e.konten.metaWerbekonto) {
        const m = await import("./plattformen/meta");
        for (const k of (await m.metaUebersicht(e).catch(() => ({ kampagnen: [] as { id: string; status: string }[] }))).kampagnen.filter((x) => x.status === "ACTIVE")) {
          await m.metaStatusSetzen(k.id, "PAUSED").then(() => pausiert.push(`meta ${k.id}`)).catch(() => {});
        }
      }
      ergebnis.pausiert = pausiert;
    }
  } catch (err) {
    ergebnis.fehler = err instanceof Error ? err.message : String(err);
  }
  await db.insert(marketingAktionen).values({
    rolle: "notbremse",
    typ: n.art === "alles" ? "notbremse.alles" : `${n.plattform}.status`,
    nutzlast: n as never,
    titel,
    begruendung: n.grund,
    stufe: 0,
    status: ergebnis.fehler ? "fehlgeschlagen" : "ausgefuehrt",
    entschiedenVon: "code",
    entschiedenAm: jetzt,
    ausgefuehrtAm: jetzt,
    ergebnis: ergebnis as never,
  });
  await sendeBerichtAnBetreiber(`⚠️ ${titel}`, `${n.grund}${ergebnis.fehler ? `\n\nFehler beim Anhalten: ${ergebnis.fehler} — bitte im Werbekonto selbst prüfen.` : ""}${n.art === "alles" ? "\n\nBezahlte Werbung ist jetzt AUS. Einschalten nur von dir, in den Einstellungen." : ""}`).catch(() => false);
  return titel;
}

export async function marketingTakt(
  opts: {
    jetzt?: Date;
    mitRollen?: boolean;
    /** Fuer Tests: die zweite Meinung von Marke & Recht (im Betrieb ein Modellaufruf, rechtMeinung.ts). */
    zweiteMeinung?: ZweiteMeinung;
  } = {},
): Promise<TaktErgebnis> {
  const jetzt = opts.jetzt ?? new Date();
  const t0 = Date.now();
  const ergebnis: TaktErgebnis = { am: jetzt.toISOString(), schritte: [], notbremsen: [], ausgefuehrt: [], laeufe: [], freigaben: { gesendet: 0, offen: 0 }, dauerMs: 0 };
  const einst = await ladeEinstellungen();
  if (!einst.aktiv) {
    ergebnis.aus = "Die Marketing-Zentrale ist ausgeschaltet.";
    ergebnis.dauerMs = Date.now() - t0;
    await merkeTakt(ergebnis);
    return ergebnis;
  }
  const schritt = async (name: string, f: () => Promise<string | void>) => {
    try {
      const t = await f();
      if (t) ergebnis.schritte.push({ schritt: name, ok: true, text: t });
    } catch (err) {
      ergebnis.schritte.push({ schritt: name, ok: false, text: err instanceof Error ? err.message : String(err) });
    }
  };

  await schritt("Wissen säen", async () => {
    const n = await saeeWissen();
    // Nach der Saat nachfuehren (lib/marketing/wissen.ts bereinigeWissen):
    // Saat-Eintraege auf die Saat im Code, und was die internen
    // Trainingsgrundlagen nennt — sonst lesen die Rollen einen alten Stand
    // und schlagen vor, was die Pruefung dann sperrt.
    const b = await bereinigeWissen();
    const teile = [n ? `${n} Einträge angelegt` : "", b ? `${b} nachgeführt` : ""].filter(Boolean);
    return teile.length ? teile.join(", ") : undefined;
  });
  await schritt("Aufräumen", async () => {
    const b = await belebeOhneVerbindung(jetzt);
    const v = await verfalle(jetzt);
    const { raeumeBilderAuf } = await import("./bilderSpeicher");
    const bilder = await raeumeBilderAuf(jetzt);
    const h = await raeumeHaengendeAuf(jetzt);
    // Ein Lauf, den Vercel mitten in der Arbeit beendet hat, bliebe sonst fuer
    // immer „laeuft“ — und zaehlte als „heute gelaufen“, ohne etwas zu sagen.
    const l = await db
      .update(marketingLaeufe)
      .set({ status: "fehler", fehler: "Abgebrochen (Zeitlimit der Funktion) — der nächste Takt holt nach, was fehlt.", endeAm: jetzt })
      .where(and(eq(marketingLaeufe.status, "laeuft"), ne(marketingLaeufe.anlass, "abo"), lt(marketingLaeufe.startAm, new Date(jetzt.getTime() - 20 * 60_000))))
      .returning({ id: marketingLaeufe.id });
    // Eine Claude-Code-Routine arbeitet laenger (Opus, hohe Denkstufe) — ihr
    // Lauf gilt erst nach drei Stunden ohne /ende als abgebrochen.
    const abo = await db
      .update(marketingLaeufe)
      .set({ status: "fehler", fehler: "Die Claude-Code-Routine hat den Lauf nicht abgeschlossen (/ende fehlt nach drei Stunden) — im Protokoll der Routine auf claude.ai/code nachsehen.", endeAm: jetzt })
      .where(and(eq(marketingLaeufe.status, "laeuft"), eq(marketingLaeufe.anlass, "abo"), lt(marketingLaeufe.startAm, new Date(jetzt.getTime() - LAUF_HOECHSTENS_MS))))
      .returning({ id: marketingLaeufe.id });
    l.push(...abo);
    return b || v || h || l.length || bilder ? `${b} zurück zur Verbindung, ${v} verfallen, ${h} hängende Ausführungen, ${l.length} abgebrochene Läufe, ${bilder} alte Bilder` : undefined;
  });
  // Marke & Recht als Routine: kam sie RECHT_AUSFALL_STUNDEN in ihrem Fenster
  // (07:45–21:45) nicht, geht die Aktion trotzdem an dich (wie ein „aendern“,
  // mit Vermerk) — „Freigaben melden“ am Ende dieses Takts schickt sie per
  // Telegram. Laeuft recht inzwischen wieder in der App, holt der Schritt
  // „Marke & Recht (App)“ unten die zweite Meinung nach — nach den
  // Notbremsen, weil er ein Modell ruft.
  if (einst.motor.recht === "abo") {
    await schritt("Marke & Recht", async () => {
      const n = await rechtAusfall(einst, jetzt);
      return n ? `${n} ${n === 1 ? "Vorschlag" : "Vorschläge"} nach ${RECHT_AUSFALL_STUNDEN} h im Fenster der Routine ohne Prüfung an dich (Routine lief nicht)` : undefined;
    });
  }
  ergebnis.schritte.push(...(await kostenAbgleich(einst, jetzt).catch((err) => [{ schritt: "Kosten", ok: false, text: String(err) }])));

  await schritt("Notbremsen", async () => {
    const roh = await ladeRohdaten(new Date(jetzt.getTime() - 5 * 86_400_000));
    if (!roh.kosten.length) return;
    const lage = await ladeLagebild(jetzt, einst);
    const liste = notbremsen({ kosten: roh.kosten, regs: roh.regs, e: einst, budgetRappen: lage.budget.budgetRappen, jetzt });
    for (const n of liste) ergebnis.notbremsen.push(await zieheNotbremse(n, einst, jetzt));
    return liste.length ? `${liste.length} gezogen` : "keine";
  });

  ergebnis.schritte.push(...(await rueckmeldungenSenden(einst, jetzt).catch((err) => [{ schritt: "Rückmeldungen", ok: false, text: String(err) }])));
  if (stundeZuerich(jetzt) === 6) ergebnis.schritte.push(...(await leistungAbgleich(jetzt).catch((err) => [{ schritt: "Leistung", ok: false, text: String(err) }])));

  // Marke & Recht laeuft in der App, aber vom Abo-Weg warten noch Aktionen
  // („pruefung“): die zweite Meinung der App nachholen, wie schlageVor sie
  // geholt haette — vor „Ausführen“, damit ein Vorschlag im Rahmen der Stufe
  // in diesem Takt hinausgeht wie sonst auch.
  if (einst.motor.recht === "app") {
    await schritt("Marke & Recht (App)", async () => {
      const zweite = opts.zweiteMeinung ?? (await import("./rechtMeinung")).zweiteMeinungFuer(einst);
      const r = await pruefeWartendeInApp(einst, zweite, jetzt);
      return r.beurteilt ? `${r.beurteilt} liegengebliebene ${r.beurteilt === 1 ? "Prüfung" : "Prüfungen"} der Routine nachgeholt (${r.selbst} selbst freigegeben, ${r.gesperrt} gesperrt)` : undefined;
    });
  }

  await schritt("Ausführen", async () => {
    ergebnis.ausgefuehrt = await fuehreFaelligeAus(standardAusfuehrer(einst), { jetzt, max: 10 });
    // Was der Takt ausfuehrt, hattest du frueher freigegeben (geplanter
    // Zeitpunkt, oder es wartete auf eine Verbindung) — die Telegram-Nachricht
    // sagt sonst fuer immer „geht am … hinaus“ bzw. „wartet“. Ein weiteres
    // „wartet“ schreibt sie nicht um: das waere jede Stunde dieselbe Nachricht.
    for (const x of ergebnis.ausgefuehrt) {
      if (x.status === "ausgefuehrt") await schliesseNachricht(x.id, "✓ Ausgeführt.");
      else if (x.status === "fehlgeschlagen") await schliesseNachricht(x.id, `✗ Fehlgeschlagen: ${(x.fehler ?? "").slice(0, 300)}`);
    }
    return ergebnis.ausgefuehrt.length ? `${ergebnis.ausgefuehrt.length} Aktionen` : undefined;
  });

  if (opts.mitRollen !== false) {
    await schritt("Rollen", async () => {
      const gelaufen = await heuteGelaufen(jetzt);
      const auftraege = (await ladeWissen(["auftrag"])).map((w) => (w.daten as { an?: string } | null)?.an).filter(Boolean) as RolleId[];
      const faellig = faelligeRollen({
        jetzt,
        heuteGelaufen: new Set(gelaufen.map((g) => g.rolle as RolleId)),
        mitAuftrag: new Set(auftraege),
        analystHeuteFertig: gelaufen.some((g) => g.rolle === "analyst" && g.status !== "laeuft"),
        ueberAbo: new Set(ROLLEN_IDS.filter((r) => einst.motor[r] === "abo")),
      });
      if (!faellig.length) return;
      let lage = await ladeLagebild(jetzt, einst);
      for (const f of faellig) {
        if (Date.now() - t0 > TAKT_ROLLEN_FRIST_MS) break;
        const r: LaufErgebnis = await fuehreRolleAus({ rolle: f.rolle, anlass: f.anlass, jetzt: new Date(), lagebild: lage });
        ergebnis.laeufe.push({ rolle: f.rolle, status: r.status, text: r.text.slice(0, 300), kostenUsd: r.kostenUsd });
        // Nach einem Lauf mit Vorschlaegen kann sich die Lage (Budget-Verteilung) geaendert haben.
        if (r.vorschlaege > 0) lage = await ladeLagebild(new Date(), einst);
      }
      return `${ergebnis.laeufe.length} von ${faellig.length} fälligen Rollen gelaufen`;
    });
  }

  await schritt("Freigaben melden", async () => {
    ergebnis.freigaben = await meldeWartende();
    return ergebnis.freigaben.offen ? `${ergebnis.freigaben.gesendet} gesendet, ${ergebnis.freigaben.offen} offen` : undefined;
  });
  ergebnis.dauerMs = Date.now() - t0;
  await merkeTakt(ergebnis);
  return ergebnis;
}

/** Die letzten Laeufe je Rolle — fuer die Team-Seite. */
export async function letzteLaeufe(n = 60) {
  return db.select().from(marketingLaeufe).orderBy(desc(marketingLaeufe.startAm)).limit(n);
}

export const ALLE_ROLLEN = ROLLEN_IDS;
void sql;
