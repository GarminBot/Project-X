// Die Instagram-Beitraege auf sniixx.com: site/content/instagram.json und die
// Bilder unter site/public/instagram/, geschrieben ueber die GitHub-Verbindung
// der Marketing-Zentrale in EINEM Commit (lib/marketing/plattformen/github.ts
// instagramSchreiben). Die Website ist ein statischer Export — der Commit
// baut sniixx.com neu.
//
// Was in der Datei steht, entscheidet websiteStand (lib/instagram.ts): nur
// Freigegebenes mit Bild im Repo, keine Beschreibung, keine Kennung von
// Instagram. Die Bilder holt die App einmal, nach dem Ja — von der frischen
// Adresse einer neuen Suche (Instagrams Adressen laufen ab), ueber
// lib/fremdAbruf.ts und nur von Instagrams Bildservern. sharp verkleinert sie
// auf zwei Breiten und laesst alle Metadaten weg (ein Handyfoto traegt den
// Aufnahmeort im EXIF). Vor dem Ja liegt bei uns kein Bild.
//
// Geschrieben wird nur, wenn sich etwas geaendert hat (Pruefsumme in
// engine_settings „instagram-website“) — sonst gaebe jeder Takt einen Commit
// und einen Website-Bau. Zwei gleichzeitige Aufrufe (Knopf und Takt)
// beanspruchen die Zeile per bedingtem UPDATE; der zweite wartet auf den
// naechsten Takt.

import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { engineSettings } from "@/db/schema";
import { holeFremd } from "./fremdAbruf";
import { BILD_BREITEN, bildName, INSTAGRAM_MINDESTENS, websiteBild, websiteDatei, websiteStand, type WebsiteBild } from "./instagram";
import { merkeWebsite, zeilenFuerWebsite } from "./instagramRepo";
import type { InstagramAenderung } from "./marketing/plattformen/github";

export const WEBSITE_SETTINGS_ID = "instagram-website";
/** Laenger als ein Schreibversuch je dauern darf — danach gilt eine Beanspruchung als verwaist. */
const BEANSPRUCHT_MS = 5 * 60_000;
/** Groesser nimmt die App kein Bild an (Instagram liefert um 1080 px, also weit darunter). */
const BILD_MAX_BYTES = 8_000_000;
/** Nur Instagrams Bildserver — die Adresse kommt aus Metas Antwort, aber geprueft wird trotzdem. */
const BILD_HOSTS = /(^|\.)(cdninstagram\.com|fbcdn\.net)$/;

type Stand = { hash?: string; commit?: string; am?: string; anzahl?: number; konto?: string | null; laeuftSeit?: string | null };

async function leseStand(): Promise<Stand> {
  const [r] = await db.select({ s: engineSettings.settings }).from(engineSettings).where(eq(engineSettings.id, WEBSITE_SETTINGS_ID)).limit(1);
  return (r?.s as Stand | undefined) ?? {};
}

/** Beansprucht das Schreiben — false, wenn gerade ein anderer Aufruf schreibt. */
async function beanspruche(jetzt: Date): Promise<boolean> {
  await db
    .insert(engineSettings)
    // `as never` wie bei den anderen Zeilen: die Spalte ist auf EngineSettings typisiert, haelt aber mehrere Zeilen.
    .values({ id: WEBSITE_SETTINGS_ID, settings: {} as never, updatedAt: jetzt })
    .onConflictDoNothing();
  const grenze = new Date(jetzt.getTime() - BEANSPRUCHT_MS).toISOString();
  const r = await db
    .update(engineSettings)
    .set({ settings: sql`${engineSettings.settings} || jsonb_build_object('laeuftSeit', ${jetzt.toISOString()}::text)`, updatedAt: jetzt })
    .where(
      and(
        eq(engineSettings.id, WEBSITE_SETTINGS_ID),
        sql`(${engineSettings.settings}->>'laeuftSeit' is null or (${engineSettings.settings}->>'laeuftSeit')::timestamptz < ${grenze}::timestamptz)`,
      ),
    )
    .returning({ id: engineSettings.id });
  return r.length > 0;
}

async function schreibeStand(s: Stand, jetzt: Date): Promise<void> {
  await db
    .update(engineSettings)
    .set({ settings: { ...s, laeuftSeit: null } as never, updatedAt: jetzt })
    .where(eq(engineSettings.id, WEBSITE_SETTINGS_ID));
}

const pruefsumme = (s: string) => createHash("sha256").update(s).digest("hex");

// ── DIE BILDER ─────────────────────────────────────────────────────────────

export type BildAntwort = { ok: true; daten: Buffer } | { ok: false; grund: string };

/** Ein Bild von Instagrams Bildservern holen — mit Zeit- und Groessenlimit, ohne Umweg ins eigene Netz. */
export async function holeBild(url: string): Promise<BildAntwort> {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return { ok: false, grund: "keine Adresse" };
  }
  if (u.protocol !== "https:" || !BILD_HOSTS.test(u.hostname)) return { ok: false, grund: `kein Bildserver von Instagram (${u.hostname})` };
  const r = await holeFremd(url, { maxBytes: BILD_MAX_BYTES, zeitMs: 15_000 });
  if (!r.ok) return { ok: false, grund: `${r.fehler}: ${r.text}` };
  if (r.contentType && !/^image\//i.test(r.contentType)) return { ok: false, grund: `kein Bild (${r.contentType})` };
  return { ok: true, daten: r.daten };
}

/**
 * Die Fassungen fuer die Website: WebP in jeder Breite aus BILD_BREITEN,
 * quadratisch aus der Mitte (wie object-cover auf der Seite schneidet), nie
 * vergroessert, gedreht nach der EXIF-Lage und OHNE Metadaten (sharp schreibt
 * keine, solange niemand withMetadata ruft). Masse der groessten Fassung,
 * damit die Seite beim Laden nicht springt. Wirft bei allem, was kein Bild ist.
 *
 * Die Seite des Quadrats wird vorher gerechnet statt `withoutEnlargement` zu
 * nehmen: zusammen mit `fit: cover` liesse sharp ein kleineres Bild sonst
 * ungeschnitten durch — dann waere es kein Quadrat.
 */
export async function bildFassungen(daten: Buffer): Promise<{ breite: number; hoehe: number; fassungen: { breite: number; daten: Buffer }[] }> {
  const sharp = (await import("sharp")).default;
  const meta = await sharp(daten, { failOn: "error" }).metadata();
  if (!meta.width || !meta.height) throw new Error("Bild ohne Masse");
  const kurzeSeite = Math.min(meta.width, meta.height);
  if (kurzeSeite < 150) throw new Error(`Bild zu klein (${meta.width}×${meta.height})`);
  const fassungen: { breite: number; daten: Buffer }[] = [];
  let gross = { breite: 0, hoehe: 0 };
  for (const b of [...BILD_BREITEN].sort((x, y) => x - y)) {
    const seite = Math.min(b, kurzeSeite);
    const { data, info } = await sharp(daten, { failOn: "error" })
      .rotate()
      .resize({ width: seite, height: seite, fit: "cover", position: "centre" })
      .webp({ quality: 74 })
      .toBuffer({ resolveWithObject: true });
    fassungen.push({ breite: b, daten: data });
    gross = { breite: info.width, hoehe: info.height };
  }
  return { ...gross, fassungen };
}

// ── DER WEG INS REPO ───────────────────────────────────────────────────────

export type Schreiber = (a: InstagramAenderung, nachricht: string) => Promise<{ commit: string }>;

/** Der echte Weg: die GitHub-Verbindung der Marketing-Zentrale. Wirft NichtVerbunden, wenn sie fehlt. */
async function githubSchreiber(a: InstagramAenderung, nachricht: string): Promise<{ commit: string }> {
  const { ladeEinstellungen } = await import("./marketing/einstellungen");
  const { instagramSchreiben } = await import("./marketing/plattformen/github");
  return instagramSchreiben(await ladeEinstellungen(), a, nachricht);
}

/** Frische Bildadressen: eine neue Suche (die Adressen von gestern sind womoeglich abgelaufen). Ohne Meta: keine. */
async function frischeBildUrls(): Promise<Map<string, string>> {
  const { ladeEinstellungen } = await import("./marketing/einstellungen");
  const { instagramMarkierungen } = await import("./marketing/plattformen/meta");
  const { beitraege } = await instagramMarkierungen(await ladeEinstellungen());
  return new Map(beitraege.filter((b) => b.bildUrl).map((b) => [b.mediaId, b.bildUrl as string]));
}

/** Der Instagram-Name von Sniixx fuer „folgen“ — fehlt Meta, bleibt der letzte bekannte. */
async function kontoName(): Promise<string | null> {
  const { ladeEinstellungen } = await import("./marketing/einstellungen");
  const { instagramKontoName } = await import("./marketing/plattformen/meta");
  return instagramKontoName(await ladeEinstellungen());
}

export type VeroeffentlichenOpts = {
  jetzt?: Date;
  schreiber?: Schreiber;
  /** Bildadressen, die der Aufrufer schon hat (der Takt aus seiner Suche) — sonst sucht diese Funktion selbst. */
  bildUrls?: () => Promise<Map<string, string>>;
  bildHoler?: (url: string) => Promise<BildAntwort>;
  konto?: () => Promise<string | null>;
};

/**
 * Schreibt den aktuellen Stand auf die Website, wenn er sich geaendert hat:
 * neue Bilder fuer frisch Freigegebenes, weg mit den Bildern von allem, was
 * nicht mehr frei ist, und die Datei. Gibt einen Satz fuer Protokoll und
 * Nachricht zurueck. Wirft nur bei einem unerwarteten Fehler; „nicht
 * verbunden“ ist ein Satz, kein Fehler.
 */
export async function veroeffentlicheInstagram(opts: VeroeffentlichenOpts = {}): Promise<string> {
  const jetzt = opts.jetzt ?? new Date();
  const zeilen = await zeilenFuerWebsite();
  const vorher = await leseStand();
  const ohneBild = zeilen.filter((z) => z.status === "frei" && !websiteBild(z.website));
  const wegZeilen = zeilen.filter((z) => z.status !== "frei" && websiteBild(z.website));

  // Der Name des Kontos aendert sich fast nie; fehlt Meta, gilt der letzte bekannte.
  let konto = vorher.konto ?? null;
  try {
    konto = (await (opts.konto ?? kontoName)()) ?? konto;
  } catch {
    // bleibt beim letzten
  }

  // Nichts zu holen und nichts wegzunehmen: die Pruefsumme entscheidet ohne Sperre.
  if (!ohneBild.length && !wegZeilen.length) {
    const stand = websiteStand(zeilen, konto);
    if (stand.beitraege.length === 0 && !vorher.hash) return "nichts zu veröffentlichen";
    if (vorher.hash === pruefsumme(websiteDatei(stand))) return "unverändert";
  }
  if (!(await beanspruche(jetzt))) return "ein anderer Aufruf schreibt gerade";
  try {
    const bilder: InstagramAenderung["bilder"] = [];
    const neu = new Map<string, WebsiteBild>();
    let ohne = 0;
    if (ohneBild.length) {
      let urls = new Map<string, string>();
      try {
        urls = await (opts.bildUrls ?? frischeBildUrls)();
      } catch (err) {
        console.warn("[Instagram] Keine frischen Bildadressen:", err instanceof Error ? err.message : err);
      }
      for (const z of ohneBild) {
        const url = urls.get(z.mediaId);
        const r = url ? await (opts.bildHoler ?? holeBild)(url) : ({ ok: false, grund: "in der Suche nicht gefunden" } as const);
        if (!r.ok) {
          console.warn(`[Instagram] Bild fuer ${z.id} nicht geholt: ${r.grund}`);
          ohne++;
          continue;
        }
        try {
          const f = await bildFassungen(r.daten);
          for (const v of f.fassungen) bilder.push({ name: bildName(z.id, v.breite), daten: v.daten });
          neu.set(z.id, { bild: z.id, breite: f.breite, hoehe: f.hoehe });
        } catch (err) {
          console.warn(`[Instagram] Bild fuer ${z.id} nicht lesbar:`, err instanceof Error ? err.message : err);
          ohne++;
        }
      }
    }
    const nachher = zeilen.map((z) => (neu.has(z.id) ? { ...z, website: neu.get(z.id) } : z));
    // Was nach dem Commit im Ordner liegen soll, ausser den neuen Bildern: die
    // Bilder alles Freigegebenen. Den Rest nimmt der Adapter heraus — auch
    // Bilder, deren Zeile es nicht mehr gibt.
    const behalten = nachher
      .filter((z) => z.status === "frei" && !neu.has(z.id))
      .flatMap((z) => {
        const w = websiteBild(z.website);
        return w ? BILD_BREITEN.map((b) => bildName(w.bild, b)) : [];
      });
    const stand = websiteStand(nachher, konto);
    const datei = websiteDatei(stand);
    const hash = pruefsumme(datei);
    const folgt = ohne ? `, ${ohne === 1 ? "ein Bild folgt" : `${ohne} Bilder folgen`} mit dem nächsten Takt` : "";
    if (!bilder.length && !wegZeilen.length && (vorher.hash === hash || (stand.beitraege.length === 0 && !vorher.hash))) {
      await schreibeStand(vorher, jetzt);
      return `unverändert${folgt}`;
    }
    const r = await (opts.schreiber ?? githubSchreiber)({ json: datei, bilder, behalten }, `Instagram: ${stand.beitraege.length} ${stand.beitraege.length === 1 ? "Beitrag" : "Beiträge"} auf der Website (aus der App)`);
    for (const [id, w] of neu) await merkeWebsite(id, { ...w, commit: r.commit });
    for (const z of wegZeilen) await merkeWebsite(z.id, null);
    await schreibeStand({ hash, commit: r.commit, am: jetzt.toISOString(), anzahl: stand.beitraege.length, konto }, jetzt);
    const n = stand.beitraege.length;
    const sichtbar =
      n >= INSTAGRAM_MINDESTENS
        ? `auf der Website (${n} Beiträge) — sniixx.com baut neu`
        : `in der Datei der Website (${n} von ${INSTAGRAM_MINDESTENS}) — die Reihe erscheint ab ${INSTAGRAM_MINDESTENS} Beiträgen`;
    return `${sichtbar}${folgt}`;
  } catch (err) {
    // Freigeben, damit der naechste Takt es wieder versucht.
    await schreibeStand(vorher, jetzt).catch(() => {});
    const name = err instanceof Error ? err.name : "";
    const text = err instanceof Error ? err.message : String(err);
    if (name === "NichtVerbunden" || /nicht verbunden/i.test(text)) return `wartet auf die GitHub-Verbindung (${text})`;
    throw err;
  }
}
