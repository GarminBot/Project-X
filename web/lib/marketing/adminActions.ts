"use server";

// Die Server-Aktionen von /admin/marketing. Jede ruft zuerst requireAdmin()
// (Rolle admin UND zweiter Faktor, lib/auth.ts) — Server Actions laufen nicht
// zwingend durch den Proxy (CLAUDE.md), die Pruefung gehoert also hierher.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { marketingAktionen, marketingKosten, marketingWissen } from "@/db/schema";
import { requireAdmin } from "../auth";
import { entscheideUndFuehreAus, machAktionRueckgaengig } from "./entscheiden";
import { ladeEinstellungen, NUR_APP, speichereEinstellungen, type MarketingEinstellungen, type Stufe } from "./einstellungen";
import { istRolle, ROLLEN_IDS } from "./rollen";
import { neuesWissen, type WissenArt } from "./wissen";
import { speichereGeheimnis, trenne, type Plattform } from "./zugaenge";

const zurueck = (pfad: string, meldung: string, art: "ok" | "fehler" = "ok"): never => {
  revalidatePath("/admin/marketing", "layout");
  redirect(`${pfad}?${art === "ok" ? "meldung" : "fehler"}=${encodeURIComponent(meldung.slice(0, 400))}`);
};

const feld = (f: FormData, n: string) => String(f.get(n) ?? "").trim();

export async function entscheideAction(f: FormData): Promise<void> {
  await requireAdmin();
  const id = feld(f, "id");
  const e = feld(f, "entscheid");
  if (!/^[0-9a-f-]{36}$/.test(id) || !["ja", "nein", "aendern"].includes(e)) zurueck("/admin/marketing/freigaben", "Ungültige Anfrage.", "fehler");
  if (e === "aendern" && !feld(f, "wunsch")) zurueck("/admin/marketing/freigaben", "Schreib dazu, was die Rolle ändern soll.", "fehler");
  const r = await entscheideUndFuehreAus(id, e as "ja" | "nein" | "aendern", feld(f, "wunsch"));
  zurueck("/admin/marketing/freigaben", r.kurz, r.ok ? "ok" : "fehler");
}

export async function rueckgaengigAction(f: FormData): Promise<void> {
  await requireAdmin();
  const r = await machAktionRueckgaengig(feld(f, "id"));
  zurueck("/admin/marketing/freigaben", r.text, r.ok ? "ok" : "fehler");
}

/** Ein fehlgeschlagener Beitrag oder Artikel, den du selbst gepostet bzw. hochgeladen hast. */
export async function vonHandErledigtAction(f: FormData): Promise<void> {
  await requireAdmin();
  const id = feld(f, "id");
  const r = await db
    .update(marketingAktionen)
    .set({ status: "ausgefuehrt", ausgefuehrtAm: new Date(), ergebnis: { vonHand: true }, updatedAt: new Date() })
    .where(and(eq(marketingAktionen.id, id), eq(marketingAktionen.status, "fehlgeschlagen")))
    .returning({ id: marketingAktionen.id });
  zurueck("/admin/marketing/freigaben", r.length ? "Als von Hand erledigt vermerkt." : "Nur fehlgeschlagene Aktionen lassen sich so abschliessen.", r.length ? "ok" : "fehler");
}

const zahl = (f: FormData, n: string, vorgabe: number) => {
  const roh = feld(f, n).replace(/'/g, "").replace(",", ".");
  const v = Number(roh);
  return roh && Number.isFinite(v) ? v : vorgabe;
};

export async function speichereEinstellungenAction(f: FormData): Promise<void> {
  const admin = await requireAdmin();
  const alt = await ladeEinstellungen();
  const neu: MarketingEinstellungen = {
    ...alt,
    aktiv: f.get("aktiv") === "on",
    werbungFreigegeben: f.get("werbungFreigegeben") === "on",
    startbudgetChf: zahl(f, "startbudgetChf", alt.startbudgetChf),
    reinvestQuote: zahl(f, "reinvestProzent", alt.reinvestQuote * 100) / 100,
    deckelMonatChf: zahl(f, "deckelMonatChf", alt.deckelMonatChf),
    rueckzahlTage: zahl(f, "rueckzahlTage", alt.rueckzahlTage),
    zielCacChf: zahl(f, "zielCacChf", alt.zielCacChf),
    tagesAenderungMax: zahl(f, "tagesAenderungProzent", alt.tagesAenderungMax * 100) / 100,
    notbremseFaktor: zahl(f, "notbremseFaktor", alt.notbremseFaktor),
    agentenBudgetUsd: zahl(f, "agentenBudgetUsd", alt.agentenBudgetUsd),
    usdChf: zahl(f, "usdChf", alt.usdChf),
    eurChf: zahl(f, "eurChf", alt.eurChf),
    modellUsdJeAthletMonat: zahl(f, "modellUsdJeAthletMonat", alt.modellUsdJeAthletMonat),
    freigabeStunden: zahl(f, "freigabeStunden", alt.freigabeStunden),
    modellStark: feld(f, "modellStark") || null,
    konten: {
      ...alt.konten,
      googleAdsKunde: feld(f, "googleAdsKunde") || undefined,
      googleAdsManager: feld(f, "googleAdsManager") || undefined,
      googleAdsConversionRegistrierung: feld(f, "googleAdsConversionRegistrierung") || undefined,
      googleAdsConversionEinrichtung: feld(f, "googleAdsConversionEinrichtung") || undefined,
      googleAdsConversionAbo: feld(f, "googleAdsConversionAbo") || undefined,
      metaWerbekonto: feld(f, "metaWerbekonto") || undefined,
      metaPixel: feld(f, "metaPixel") || undefined,
      metaSeite: feld(f, "metaSeite") || undefined,
      instagramKonto: feld(f, "instagramKonto") || undefined,
      searchConsoleSeite: feld(f, "searchConsoleSeite") || undefined,
      githubRepo: feld(f, "githubRepo") || undefined,
      githubZweig: feld(f, "githubZweig") || undefined,
    },
  };
  await speichereEinstellungen(neu, admin.sub);
  zurueck("/admin/marketing/einstellungen", "Einstellungen gespeichert.");
}

export async function setzeRolleAction(f: FormData): Promise<void> {
  const admin = await requireAdmin();
  const rolle = feld(f, "rolle");
  if (!istRolle(rolle)) zurueck("/admin/marketing/team", "Unbekannte Rolle.", "fehler");
  // Marke & Recht hat keine Stufe (sie schlaegt nichts vor) — ihr Formular
  // schickt das Feld nicht, und Number("") waere 0.
  const stufeRoh = feld(f, "stufe");
  const stufe = stufeRoh ? Number(stufeRoh) : NaN;
  const e = await ladeEinstellungen();
  const motor = feld(f, "motor");
  const neu = {
    ...e,
    autonomie: { ...e.autonomie, ...(stufe >= 0 && stufe <= 3 ? { [rolle]: stufe as Stufe } : {}) },
    rollenAktiv: { ...e.rollenAktiv, [rolle]: f.get("aktiv") === "on" },
    motor: { ...e.motor, ...((motor === "abo" || motor === "app") && !NUR_APP.includes(rolle as (typeof ROLLEN_IDS)[number]) ? { [rolle]: motor } : {}) },
  };
  await speichereEinstellungen(neu, admin.sub);
  zurueck("/admin/marketing/team", "Gespeichert.");
}

export async function rolleJetztAction(f: FormData): Promise<void> {
  await requireAdmin();
  const rolle = feld(f, "rolle");
  if (!istRolle(rolle)) zurueck("/admin/marketing/team", "Unbekannte Rolle.", "fehler");
  if ((await ladeEinstellungen()).motor[rolle as (typeof ROLLEN_IDS)[number]] === "abo") {
    zurueck("/admin/marketing/team", "Diese Rolle läuft über deine Claude-Code-Routine — starte sie dort mit „Run now“ (claude.ai/code/routines).", "fehler");
  }
  if (rolle === "recht") zurueck("/admin/marketing/team", "Marke & Recht läuft in der App nur als Prüfung vor jeder Veröffentlichung — kein eigener Lauf.", "fehler");
  const { fuehreRolleAus } = await import("./lauf");
  const r = await fuehreRolleAus({ rolle: rolle as (typeof ROLLEN_IDS)[number], anlass: "manuell" });
  const { meldeWartende } = await import("./freigabeTelegram");
  await meldeWartende().catch(() => null);
  zurueck("/admin/marketing/team", `${rolle}: ${r.status} — ${r.text.slice(0, 300)}`, r.status === "fehler" ? "fehler" : "ok");
}

export async function taktJetztAction(): Promise<void> {
  await requireAdmin();
  const { marketingTakt } = await import("./takt");
  const r = await marketingTakt({ mitRollen: false });
  zurueck("/admin/marketing", `Takt ohne Rollen gelaufen (${Math.round(r.dauerMs / 1000)} s): ${r.schritte.map((s) => `${s.schritt} ${s.ok ? "ok" : "FEHLER"}`).join(", ") || "nichts zu tun"}.`);
}

const WISSEN_VON_DIR: WissenArt[] = ["vorgabe", "marke", "aussage", "zielgruppe", "konkurrenz"];

export async function wissenNeuAction(f: FormData): Promise<void> {
  await requireAdmin();
  const art = feld(f, "art") as WissenArt;
  if (!WISSEN_VON_DIR.includes(art)) zurueck("/admin/marketing/wissen", "Diese Art legen nur die Rollen an.", "fehler");
  const titel = feld(f, "titel");
  const text = feld(f, "text");
  if (!titel || !text) zurueck("/admin/marketing/wissen", "Titel und Text fehlen.", "fehler");
  await neuesWissen({ art, titel, text, quelle: feld(f, "quelle") || "Inhaber", von: "du" });
  zurueck(`/admin/marketing/wissen`, "Gespeichert — gilt ab dem nächsten Lauf für alle Rollen.");
}

export async function wissenAusAction(f: FormData): Promise<void> {
  await requireAdmin();
  await db.update(marketingWissen).set({ aktiv: false, updatedAt: new Date() }).where(eq(marketingWissen.id, feld(f, "id")));
  zurueck("/admin/marketing/wissen", "Ausgeblendet — die Rollen sehen den Eintrag nicht mehr.");
}

export async function cmoFrageAction(f: FormData): Promise<void> {
  await requireAdmin();
  const text = feld(f, "text").slice(0, 3000);
  if (!text) zurueck("/admin/marketing/cmo", "Schreib eine Frage oder Anweisung.", "fehler");
  // Mit Motor „abo“ ruft die App kein Modell: die Frage wartet auf den
  // naechsten Lauf der CMO-Routine (lib/marketing/cmoFrage.ts).
  const { frageDenCmo } = await import("./cmoFrage");
  const r = await frageDenCmo(text);
  if (r.ueberAbo) {
    zurueck("/admin/marketing/cmo", "Abgelegt. Die CMO-Routine antwortet bei ihrem nächsten Lauf hier — sofort: Routine öffnen → „Run now“.");
  }
  revalidatePath("/admin/marketing/cmo");
  redirect("/admin/marketing/cmo#ende");
}

export async function zugangAction(f: FormData): Promise<void> {
  const admin = await requireAdmin();
  const plattform = feld(f, "plattform") as Plattform;
  const geheim = feld(f, "geheimnis");
  if (!["meta", "github"].includes(plattform) || geheim.length < 20) zurueck("/admin/marketing/einstellungen", "Der Zugang fehlt oder ist zu kurz.", "fehler");
  await speichereGeheimnis(plattform, geheim, admin.sub);
  // Gleich pruefen: ein falscher Schluessel soll HIER auffallen, nicht beim ersten Beitrag.
  try {
    if (plattform === "meta") {
      const { metaIch } = await import("./plattformen/meta");
      const ich = await metaIch();
      await speichereGeheimnis("meta", geheim, admin.sub, `System-Benutzer ${ich.name} (${ich.id})`);
    } else {
      const e = await ladeEinstellungen();
      if (!e.konten.githubRepo) throw new Error("Zuerst das Repo (besitzer/name) in den Konten eintragen und speichern.");
      const r = await fetch(`https://api.github.com/repos/${e.konten.githubRepo}`, { headers: { authorization: `Bearer ${geheim}`, accept: "application/vnd.github+json", "user-agent": "sniixx-marketing" } });
      if (!r.ok) throw new Error(`GitHub antwortet ${r.status} für ${e.konten.githubRepo}`);
      await speichereGeheimnis("github", geheim, admin.sub, `Repo ${e.konten.githubRepo}`);
    }
  } catch (err) {
    await trenne(plattform, admin.sub);
    zurueck("/admin/marketing/einstellungen", `Nicht gespeichert — die Prüfung schlug fehl: ${err instanceof Error ? err.message : String(err)}`, "fehler");
  }
  zurueck("/admin/marketing/einstellungen", `${plattform === "meta" ? "Meta" : "GitHub"} verbunden und geprüft.`);
}

export async function trenneAction(f: FormData): Promise<void> {
  const admin = await requireAdmin();
  const plattform = feld(f, "plattform") as Plattform;
  if (!["google", "meta", "github"].includes(plattform)) zurueck("/admin/marketing/einstellungen", "Unbekannte Plattform.", "fehler");
  await trenne(plattform, admin.sub);
  if (plattform === "google") (await import("./plattformen/google")).vergissGoogleToken();
  zurueck("/admin/marketing/einstellungen", "Getrennt. Der Zugang ist gelöscht.");
}

/**
 * Der eigene Telegram-Bot: Webhook mit Geheimnis setzen. Die Meldung geht als
 * Adresse zurueck (?meldung=…) — sie enthaelt nie den Schluessel
 * (telegramBotAblauf.ts bereinigt jeden Fehlertext).
 */
export async function marketingBotVerbindenAction(): Promise<void> {
  await requireAdmin();
  const { verbindeMarketingBot } = await import("./telegramBotAblauf");
  const r = await verbindeMarketingBot();
  zurueck("/admin/marketing/einstellungen", r.text, r.ok ? "ok" : "fehler");
}

/** Testnachricht ueber den eigenen Bot an den Chat des Admins — ein 403 heisst: dort erst „Start“ druecken. */
export async function marketingBotTestAction(): Promise<void> {
  await requireAdmin();
  const { sendeMarketingTestnachricht } = await import("./telegramBotAblauf");
  const r = await sendeMarketingTestnachricht();
  zurueck("/admin/marketing/einstellungen", r.text, r.ok ? "ok" : "fehler");
}

/** Kosten ausserhalb der Plattformen (z. B. eine Zahlung an einen Creator) — zaehlen fuer die Bilanz wie Werbung. */
export async function kostenManuellAction(f: FormData): Promise<void> {
  await requireAdmin();
  const datum = feld(f, "datum");
  const chf = zahl(f, "chf", NaN);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datum) || !Number.isFinite(chf) || chf <= 0) zurueck("/admin/marketing/einstellungen", "Datum und Betrag fehlen.", "fehler");
  const notiz = feld(f, "notiz").slice(0, 200);
  await db
    .insert(marketingKosten)
    .values({ datum, plattform: "manuell", kampagneId: `manuell-${Date.now()}`, kampagneName: notiz || "von Hand", kostenRappen: Math.round(chf * 100), notiz })
    .onConflictDoNothing();
  zurueck("/admin/marketing/einstellungen", `${chf.toFixed(2)} CHF am ${datum} eingetragen.`);
}

/**
 * Ein neuer Schluessel fuer die Claude-Code-Routinen. Der Schluessel geht als
 * Rueckgabewert an die Seite (useActionState) — nie in eine Adresse, ein
 * Cookie oder ein Protokoll. Gespeichert ist danach nur sein SHA-256.
 */
export async function schluesselErzeugenAction(): Promise<{ schluessel: string } | { fehler: string }> {
  const admin = await requireAdmin();
  try {
    const { erzeugeSchluessel } = await import("./arbeiter");
    const schluessel = await erzeugeSchluessel(admin.sub);
    revalidatePath("/admin/marketing/einstellungen");
    return { schluessel };
  } catch (err) {
    console.error("[Marketing] Schluessel nicht erzeugt:", err);
    return { fehler: "Der Schlüssel liess sich nicht erzeugen." };
  }
}

export async function schluesselWiderrufenAction(): Promise<void> {
  await requireAdmin();
  const { widerrufeSchluessel } = await import("./arbeiter");
  await widerrufeSchluessel();
  zurueck("/admin/marketing/einstellungen", "Schlüssel widerrufen — keine Routine kommt mehr herein, bis du einen neuen erzeugst.");
}
