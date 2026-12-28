"use server";

// Die Server-Aktionen von /admin/einstellungen. Jede ruft zuerst requireAdmin()
// (Rolle UND zweiter Faktor, lib/auth.ts) — Server Actions laufen nicht
// zwingend durch den Proxy (CLAUDE.md), die Pruefung gehoert also hierher.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "../auth";
import { KONTEN_FELDER, ladeEinstellungen, speichereEinstellungen, type MarketingEinstellungen } from "./einstellungen";
import { speichereGeheimnis, trenne, type Plattform } from "./zugaenge";

const SEITE = "/admin/einstellungen";

function zurueck(meldung: string, art: "ok" | "fehler" = "ok"): never {
  revalidatePath(SEITE);
  revalidatePath("/admin/finanzen");
  redirect(`${SEITE}?${art === "ok" ? "meldung" : "fehler"}=${encodeURIComponent(meldung.slice(0, 400))}`);
}

const feld = (f: FormData, n: string) => String(f.get(n) ?? "").trim();

const zahl = (f: FormData, n: string, vorgabe: number) => {
  const roh = feld(f, n).replace(/'/g, "").replace(",", ".");
  const v = Number(roh);
  return roh && Number.isFinite(v) ? v : vorgabe;
};

export async function speichereEinstellungenAction(f: FormData): Promise<void> {
  const admin = await requireAdmin();
  const alt = await ladeEinstellungen();
  const konten: MarketingEinstellungen["konten"] = {};
  for (const n of KONTEN_FELDER) {
    const w = feld(f, n);
    if (w) konten[n] = w;
  }
  let fehler = false;
  try {
    await speichereEinstellungen({ usdChf: zahl(f, "usdChf", alt.usdChf), eurChf: zahl(f, "eurChf", alt.eurChf), konten }, admin.sub);
  } catch (err) {
    console.error("[Einstellungen] nicht gespeichert:", err);
    fehler = true;
  }
  if (fehler) zurueck("Die Einstellungen liessen sich nicht speichern.", "fehler");
  zurueck("Einstellungen gespeichert.");
}

export async function zugangAction(f: FormData): Promise<void> {
  const admin = await requireAdmin();
  const plattform = feld(f, "plattform") as Plattform;
  const geheim = feld(f, "geheimnis");
  if (!["meta", "github"].includes(plattform) || geheim.length < 20) zurueck("Der Zugang fehlt oder ist zu kurz.", "fehler");
  await speichereGeheimnis(plattform, geheim, admin.sub);
  // Gleich pruefen: ein falscher Schluessel soll HIER auffallen, nicht beim ersten Gebrauch.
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
    zurueck(`Nicht gespeichert — die Prüfung schlug fehl: ${err instanceof Error ? err.message : String(err)}`, "fehler");
  }
  zurueck(`${plattform === "meta" ? "Meta" : "GitHub"} verbunden und geprüft.`);
}

export async function trenneAction(f: FormData): Promise<void> {
  const admin = await requireAdmin();
  const plattform = feld(f, "plattform") as Plattform;
  if (!["google", "meta", "github"].includes(plattform)) zurueck("Unbekannte Plattform.", "fehler");
  await trenne(plattform, admin.sub);
  if (plattform === "google") (await import("./plattformen/google")).vergissGoogleToken();
  zurueck("Getrennt. Der Zugang ist gelöscht.");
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
  zurueck(r.text, r.ok ? "ok" : "fehler");
}

/** Testnachricht ueber den eigenen Bot an den Chat des Admins — ein 403 heisst: dort erst „Start“ druecken. */
export async function marketingBotTestAction(): Promise<void> {
  await requireAdmin();
  const { sendeMarketingTestnachricht } = await import("./telegramBotAblauf");
  const r = await sendeMarketingTestnachricht();
  zurueck(r.text, r.ok ? "ok" : "fehler");
}
