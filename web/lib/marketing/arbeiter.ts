// Der Zugang fuer Claude-Code-Routinen — Rollen, die unter dem Abo des
// Inhabers arbeiten statt ueber OpenRouter (Wunsch vom 10.10.2026: Opus 5.5
// fuer Design, Texte und Strategie).
//
// ── DIE RICHTUNG ENTSCHEIDET ───────────────────────────────────────────────
//
// Die App ruft Claude NIE mit dem Abo auf. Anthropic verbietet, Anfragen ueber
// Free-/Pro-/Max-Zugaenge fuer die eigenen Nutzer zu leiten, und Produkte
// sollen einen API-Schluessel nutzen (code.claude.com/docs/en/legal-and-
// compliance, geprueft 10.10.2026). Hier laeuft es umgekehrt: eine Routine in
// Claude Code — Anthropics eigene App, unter seinem Login — holt sich den
// Auftrag, arbeitet und reicht Vorschlaege ein. Die App sieht nur Ergebnisse.
// Der Coach der Athleten laeuft nie so.
//
// ── DIESELBEN GRENZEN WIE IN DER APP ───────────────────────────────────────
//
// Die Routine bekommt genau die Werkzeuge der Rolle (werkzeugeFuer) auf
// derselben Stufe. Jeder Vorschlag laeuft durch schlageVor: Katalog,
// Leitplanken, Marke & Recht im Code UND die zweite Meinung — die bleibt in
// der App, damit nicht prueft, wer geschrieben hat. Eine Routine kann nicht
// ausfuehren, keine Einstellung aendern und keine Person sehen (die Werkzeuge
// liefern nur Summen). Ihr Schluessel taugt nur fuer /api/marketing/arbeiter.
//
// ── ZUSTAND ────────────────────────────────────────────────────────────────
//
// Alles in der Datenbank: der Lauf (marketing_laeufe, anlass "abo") traegt die
// Schritte, die Vorschlaege haengen an seiner id, die Bilder liegen in
// marketing_bilder. Jede Anfrage ist eine eigene Vercel-Invocation; gezaehlt
// wird deshalb aus der Datenbank, nicht aus dem Speicher.

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { and, count, eq, gt, sql } from "drizzle-orm";
import { db } from "@/db";
import { engineSettings, marketingAktionen, marketingBilder, marketingLaeufe } from "@/db/schema";
import { EIGEN, FORMATE, type Format } from "./bilder";
import { ladeEinstellungen, type MarketingEinstellungen } from "./einstellungen";
import { ladeLagebild, sperrgrund } from "./lauf";
import { anlassText, baueSystem } from "./prompt";
import { zweiteMeinungFuer } from "./rechtMeinung";
import { istRolle, ROLLE_VON, type RolleId } from "./rollen";
import { MAX_LESUNGEN, MAX_VORSCHLAEGE_JE_LAUF, fuehreWerkzeugAus, werkzeugeFuer, type WerkzeugKontext } from "./werkzeuge";
import { ladeWissen } from "./wissen";

export const ARBEITER_SETTINGS_ID = "marketing-arbeiter";
/** Ein Lauf darf so lange offen sein — Opus mit hoher Denkstufe und Ultracode braucht Zeit, aber nicht ewig. */
export const LAUF_HOECHSTENS_MS = 3 * 3_600_000;
export const MAX_SCHRITTE_JE_LAUF = 80;
export const MAX_BILDER_JE_LAUF = 20;
/** Vercel nimmt hoechstens 4.5 MB Rumpf — darunter bleiben, sonst kommt die Anfrage gar nicht an. */
export const MAX_BILD_BYTES = 4 * 1024 * 1024;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Ein Fehler mit HTTP-Status — die Route gibt ihn so weiter. */
export class ArbeiterFehler extends Error {
  status: number;
  constructor(status: number, text: string) {
    super(text);
    this.name = "ArbeiterFehler";
    this.status = status;
  }
}

// ── Der Schluessel ─────────────────────────────────────────────────────────
//
// Gespeichert wird nur der SHA-256 des Schluessels — wer die Datenbank liest,
// kann damit nichts anfangen. Der Schluessel selbst erscheint genau einmal
// auf /admin/marketing/einstellungen und geht von dort als „Network Secret“
// in die Cloud-Umgebung der Routine (dort sieht ihn nicht einmal Claude).

type Gespeichert = { hash: string; anfang: string; erstelltAm: string; zuletzt?: string | null };

const hash = (s: string) => createHash("sha256").update(s).digest("hex");

async function leseGespeichert(): Promise<Gespeichert | null> {
  const [r] = await db.select({ s: engineSettings.settings }).from(engineSettings).where(eq(engineSettings.id, ARBEITER_SETTINGS_ID)).limit(1);
  const g = r?.s as Partial<Gespeichert> | undefined;
  return g?.hash && typeof g.hash === "string" ? (g as Gespeichert) : null;
}

/** Ein neuer Schluessel — ersetzt den alten sofort. Rueckgabe: der Schluessel im Klartext, nur dieses eine Mal. */
export async function erzeugeSchluessel(von: string | null, jetzt = new Date()): Promise<string> {
  const schluessel = `sxm_${randomBytes(32).toString("base64url")}`;
  const g: Gespeichert = { hash: hash(schluessel), anfang: schluessel.slice(0, 8), erstelltAm: jetzt.toISOString(), zuletzt: null };
  await db
    .insert(engineSettings)
    .values({ id: ARBEITER_SETTINGS_ID, settings: g as never, updatedBy: von, updatedAt: jetzt })
    .onConflictDoUpdate({ target: engineSettings.id, set: { settings: g as never, updatedBy: von, updatedAt: jetzt } });
  return schluessel;
}

export async function widerrufeSchluessel(): Promise<void> {
  await db.delete(engineSettings).where(eq(engineSettings.id, ARBEITER_SETTINGS_ID));
}

export async function schluesselLage(): Promise<{ vorhanden: boolean; anfang: string | null; erstelltAm: string | null; zuletzt: string | null }> {
  const g = await leseGespeichert().catch(() => null);
  return { vorhanden: Boolean(g), anfang: g?.anfang ?? null, erstelltAm: g?.erstelltAm ?? null, zuletzt: g?.zuletzt ?? null };
}

/** Prueft "Authorization: Bearer <schluessel>" in konstanter Zeit. Merkt sich die letzte Nutzung (hoechstens alle 5 Minuten ein Schreibzugriff). */
export async function pruefeSchluessel(authorization: string | null, jetzt = new Date()): Promise<boolean> {
  const m = /^Bearer\s+(\S{20,200})$/.exec(authorization ?? "");
  if (!m) return false;
  const g = await leseGespeichert();
  if (!g) return false;
  const soll = Buffer.from(g.hash, "hex");
  const ist = Buffer.from(hash(m[1]), "hex");
  if (soll.length !== ist.length || !timingSafeEqual(soll, ist)) return false;
  if (!g.zuletzt || jetzt.getTime() - new Date(g.zuletzt).getTime() > 5 * 60_000) {
    await db
      .update(engineSettings)
      .set({ settings: sql`${engineSettings.settings} || jsonb_build_object('zuletzt', ${jetzt.toISOString()}::text)` })
      .where(eq(engineSettings.id, ARBEITER_SETTINGS_ID))
      .catch(() => null);
  }
  return true;
}

// ── Start ──────────────────────────────────────────────────────────────────

/** Was die Routine zusaetzlich zum System-Prompt der Rolle wissen muss — EINE Quelle, die Routine liest sie bei jedem Start. */
export function aboHinweis(rolle: RolleId, mitBildern: boolean): string {
  return [
    "## So arbeitest du hier (Claude Code, über die Schnittstelle)",
    "- Werkzeuge rufst du über POST /api/marketing/arbeiter/werkzeug mit {laufId, name, eingabe} auf — dieselben Namen und Eingaben wie unten aufgeführt. Die Antwort ist {text, fehler}.",
    `- Höchstens ${MAX_VORSCHLAEGE_JE_LAUF} Vorschläge, ${MAX_LESUNGEN} Abschnitte des Referenzdokuments und ${MAX_SCHRITTE_JE_LAUF} Werkzeugaufrufe je Lauf. Ein Lauf schliesst sich nach ${LAUF_HOECHSTENS_MS / 3_600_000} Stunden.`,
    "- Du veröffentlichst nie selbst. Jeder Vorschlag geht durch Marke & Recht und wartet auf das Ja des Inhabers (Telegram).",
    ...(mitBildern
      ? [
          `- Eigene Folien: gestalte sie im Design Signalrot (design/ im Repo), rendere sie genau auf 1080×1350 (hoch, Instagram) oder 1080×1080 (quadrat, Meta-Anzeige) und lade sie mit POST /api/marketing/arbeiter/bild?laufId=…&format=hoch|quadrat hoch (Rumpf: das PNG). Die Antwort nennt die Bild-ID.`,
          `- Im Vorschlag ist eine eigene Folie {"vorlage": "${EIGEN}", "bild": "<Bild-ID>", "titel": …, "text": …}. titel und text tragen GENAU den Text, der im Bild steht — Marke & Recht liest nur diesen. Eine Aktion mit eigener Folie wartet immer auf das Ja des Inhabers.`,
        ]
      : []),
    "- Zum Schluss: POST /api/marketing/arbeiter/ende mit {laufId, zusammenfassung} — was du getan hast und warum, mit Zahlen. Ohne diesen Schritt zählt der Lauf nach drei Stunden als abgebrochen.",
    `- Rolle: ${ROLLE_VON[rolle].name}. Schreib Deutsch (Schweiz: „ss“ statt „ß“).`,
  ].join("\n");
}

export type StartAntwort =
  | {
      ok: true;
      laufId: string;
      rolle: RolleId;
      stufe: number;
      system: string;
      auftrag: string;
      werkzeuge: { name: string; description?: string; input_schema: unknown }[];
      hinweis: string;
    }
  | { ok: false; nichtsZuTun: true; grund: string };

/** Rollen, die eigene Bilder hochladen duerfen — wer Instagram-Beitraege oder Meta-Anzeigen vorschlaegt, und wer sie gestaltet. */
const MIT_BILDERN = new Set<RolleId>(["designer", "social", "meta"]);

async function offeneAuftraege(rolle: RolleId): Promise<number> {
  const a = await ladeWissen(["auftrag"]);
  return a.filter((w) => (w.daten as { an?: string } | null)?.an === rolle).length;
}

export async function starteLauf(rolleRoh: unknown, jetzt = new Date()): Promise<StartAntwort> {
  if (!istRolle(rolleRoh)) throw new ArbeiterFehler(400, "Unbekannte Rolle.");
  const rolle = rolleRoh;
  const einst = await ladeEinstellungen();
  if (einst.motor[rolle] !== "abo") {
    throw new ArbeiterFehler(409, `${ROLLE_VON[rolle].name} läuft in der App. Auf /admin/marketing/team den Motor auf „Claude Code“ stellen.`);
  }
  const l = await ladeLagebild(jetzt, einst);
  const grund = await sperrgrund(rolle, l, jetzt);
  const auftraege = await offeneAuftraege(rolle);
  const { PLAN } = await import("./takt");
  // Nur auf Auftrag (Designer): ohne offenen Auftrag gibt es nichts zu tun —
  // die Routine endet dann sofort und verbraucht kaum Kontingent.
  const nichts = !grund && PLAN[rolle].tage.length === 0 && auftraege === 0 ? `Kein offener Auftrag für ${ROLLE_VON[rolle].name}.` : null;
  if (grund || nichts) {
    await db.insert(marketingLaeufe).values({ rolle, anlass: "abo", status: "uebersprungen", zusammenfassung: grund ?? nichts, endeAm: jetzt });
    return { ok: false, nichtsZuTun: true, grund: (grund ?? nichts) as string };
  }
  const [laeuft] = await db
    .select({ id: marketingLaeufe.id })
    .from(marketingLaeufe)
    .where(and(eq(marketingLaeufe.rolle, rolle), eq(marketingLaeufe.anlass, "abo"), eq(marketingLaeufe.status, "laeuft"), gt(marketingLaeufe.startAm, new Date(jetzt.getTime() - LAUF_HOECHSTENS_MS))))
    .limit(1);
  if (laeuft) throw new ArbeiterFehler(409, `Für ${ROLLE_VON[rolle].name} läuft schon ein Lauf (${laeuft.id.slice(0, 8)}).`);

  const anlass = auftraege > 0 && PLAN[rolle].tage.length === 0 ? "auftrag" : "takt";
  const [lauf] = await db.insert(marketingLaeufe).values({ rolle, anlass: "abo", status: "laeuft", startAm: jetzt }).returning({ id: marketingLaeufe.id });
  const stufe = einst.autonomie[rolle] ?? 1;
  const system = await baueSystem({ rolle, anlass, einst, uebersicht: l.uebersicht, budget: l.budget, kapazitaet: l.kapazitaet, jetzt });
  return {
    ok: true,
    laufId: lauf.id,
    rolle,
    stufe,
    system,
    auftrag: anlassText({ rolle, anlass, jetzt }) || "Dein Lauf.",
    werkzeuge: werkzeugeFuer(rolle, stufe, anlass).map((w) => ({ name: w.definition.name, description: w.definition.description, input_schema: w.definition.input_schema })),
    hinweis: aboHinweis(rolle, MIT_BILDERN.has(rolle)),
  };
}

// ── Ein offener Lauf ───────────────────────────────────────────────────────

async function offenerLauf(laufIdRoh: unknown, jetzt: Date) {
  if (typeof laufIdRoh !== "string" || !UUID.test(laufIdRoh)) throw new ArbeiterFehler(400, "laufId fehlt oder ist keine gültige ID.");
  const [lauf] = await db.select().from(marketingLaeufe).where(eq(marketingLaeufe.id, laufIdRoh)).limit(1);
  if (!lauf || lauf.anlass !== "abo") throw new ArbeiterFehler(404, "Diesen Lauf gibt es nicht.");
  if (lauf.status !== "laeuft") throw new ArbeiterFehler(409, `Der Lauf ist ${lauf.status === "fertig" ? "schon beendet" : lauf.status}.`);
  if (jetzt.getTime() - lauf.startAm.getTime() > LAUF_HOECHSTENS_MS) throw new ArbeiterFehler(409, "Der Lauf ist abgelaufen (drei Stunden). Starte einen neuen.");
  if (!istRolle(lauf.rolle)) throw new ArbeiterFehler(500, "Lauf ohne gültige Rolle.");
  return { ...lauf, rolle: lauf.rolle as RolleId };
}

/** Haengt einen Schritt an — atomar in SQL, damit zwei gleichzeitige Aufrufe sich nicht ueberschreiben. */
async function merkeSchritt(laufId: string, s: { werkzeug: string; eingabe: string; ergebnis: string }) {
  await db
    .update(marketingLaeufe)
    .set({ schritte: sql`${marketingLaeufe.schritte} || ${JSON.stringify([s])}::jsonb` })
    .where(eq(marketingLaeufe.id, laufId));
}

/** Wach bleibt die Entscheidung: wird die Zentrale, die Rolle oder ihr Motor mitten im Lauf umgestellt, endet er beim naechsten Schritt. */
function nochErlaubt(rolle: RolleId, e: MarketingEinstellungen): void {
  if (!e.aktiv) throw new ArbeiterFehler(423, "Die Marketing-Zentrale ist ausgeschaltet.");
  if (!e.rollenAktiv[rolle]) throw new ArbeiterFehler(423, "Diese Rolle ist ausgeschaltet.");
  if (e.motor[rolle] !== "abo") throw new ArbeiterFehler(423, "Die Rolle läuft inzwischen wieder in der App.");
}

export async function rufeWerkzeug(
  a: { laufId: unknown; name: unknown; eingabe: unknown },
  jetzt = new Date(),
  /** Fuer Tests: die zweite Meinung von Marke & Recht (im Betrieb ein Modellaufruf in der App). */
  deps: { zweiteMeinung?: WerkzeugKontext["zweiteMeinung"] } = {},
): Promise<{ text: string; fehler: boolean }> {
  const lauf = await offenerLauf(a.laufId, jetzt);
  if (typeof a.name !== "string" || !/^[a-z0-9_]{2,80}$/.test(a.name)) throw new ArbeiterFehler(400, "name fehlt oder ist ungültig.");
  const schritte = Array.isArray(lauf.schritte) ? (lauf.schritte as { werkzeug?: string }[]) : [];
  if (schritte.length >= MAX_SCHRITTE_JE_LAUF) throw new ArbeiterFehler(429, `Höchstens ${MAX_SCHRITTE_JE_LAUF} Werkzeugaufrufe je Lauf — schliess den Lauf mit /ende ab.`);
  const einst = await ladeEinstellungen();
  nochErlaubt(lauf.rolle, einst);
  const stufe = einst.autonomie[lauf.rolle] ?? 1;
  const werkzeuge = werkzeugeFuer(lauf.rolle, stufe, "takt");
  // Die Grenzen zaehlen aus der Datenbank, nicht aus dem Speicher: jede
  // Anfrage ist eine eigene Invocation.
  const [{ n: vorschlaege }] = await db.select({ n: count() }).from(marketingAktionen).where(eq(marketingAktionen.laufId, lauf.id));
  // Das Werbebudget und die Kapazitaet braucht nur ein Vorschlag — das
  // Lagebild ist teuer (mehrere Abfragen), fuer ein Lese-Werkzeug unnoetig.
  const brauchtGeld = a.name.startsWith("vorschlag_");
  const l = brauchtGeld ? await ladeLagebild(jetzt, einst) : null;
  const kontext: WerkzeugKontext = {
    rolle: lauf.rolle,
    laufId: lauf.id,
    anlass: "takt",
    einst,
    geld: { werbebudgetRappen: l?.budget.budgetRappen ?? 0, kapazitaet: l?.kapazitaet ?? { ok: false, grund: "nicht gelesen" } },
    zweiteMeinung: deps.zweiteMeinung ?? zweiteMeinungFuer(einst),
    jetzt,
    vorschlaege: Number(vorschlaege),
    lesungen: schritte.filter((s) => s.werkzeug === "regeln_lesen").length,
    motor: "abo",
  };
  const e = await fuehreWerkzeugAus(werkzeuge, a.name, a.eingabe, kontext);
  await merkeSchritt(lauf.id, { werkzeug: a.name, eingabe: JSON.stringify(a.eingabe ?? {}).slice(0, 400), ergebnis: e.text.slice(0, 600) });
  return e;
}

// ── Bilder ─────────────────────────────────────────────────────────────────

export async function speichereBild(a: { laufId: unknown; format: unknown; daten: Uint8Array }, jetzt = new Date()): Promise<{ bildId: string; format: Format; bytes: number }> {
  const lauf = await offenerLauf(a.laufId, jetzt);
  nochErlaubt(lauf.rolle, await ladeEinstellungen());
  if (!MIT_BILDERN.has(lauf.rolle)) throw new ArbeiterFehler(403, `${ROLLE_VON[lauf.rolle].name} lädt keine Bilder hoch.`);
  if (a.format !== "hoch" && a.format !== "quadrat") throw new ArbeiterFehler(400, "format muss hoch oder quadrat sein.");
  const format = a.format as Format;
  if (a.daten.byteLength === 0) throw new ArbeiterFehler(400, "Kein Bild im Rumpf.");
  if (a.daten.byteLength > MAX_BILD_BYTES) throw new ArbeiterFehler(413, `Höchstens ${MAX_BILD_BYTES / 1024 / 1024} MB.`);
  const [{ n }] = await db.select({ n: count() }).from(marketingBilder).where(eq(marketingBilder.laufId, lauf.id));
  if (Number(n) >= MAX_BILDER_JE_LAUF) throw new ArbeiterFehler(429, `Höchstens ${MAX_BILDER_JE_LAUF} Bilder je Lauf.`);
  const sharp = (await import("sharp")).default;
  let meta: { format?: string; width?: number; height?: number };
  try {
    meta = await sharp(a.daten, { limitInputPixels: 4096 * 4096 }).metadata();
  } catch {
    throw new ArbeiterFehler(415, "Das ist kein lesbares Bild (PNG, JPEG oder WebP).");
  }
  if (!meta.format || !["png", "jpeg", "webp"].includes(meta.format)) throw new ArbeiterFehler(415, "Nur PNG, JPEG oder WebP.");
  const soll = FORMATE[format];
  if (meta.width !== soll.breite || meta.height !== soll.hoehe) {
    throw new ArbeiterFehler(422, `Das Bild ist ${meta.width}×${meta.height}, das Format ${format} braucht genau ${soll.breite}×${soll.hoehe}.`);
  }
  // Neu kodiert: ohne Metadaten (sharp nimmt sie ohne withMetadata nicht mit),
  // und Instagram bekommt immer ein sauberes PNG.
  const png = await sharp(a.daten).png({ compressionLevel: 9 }).toBuffer();
  const [b] = await db
    .insert(marketingBilder)
    .values({ laufId: lauf.id, rolle: lauf.rolle, format, png, bytes: png.byteLength, sha256: createHash("sha256").update(png).digest("hex"), createdAt: jetzt })
    .returning({ id: marketingBilder.id });
  await merkeSchritt(lauf.id, { werkzeug: "bild_hochladen", eingabe: `${format} ${a.daten.byteLength} Bytes`, ergebnis: b.id });
  return { bildId: b.id, format, bytes: png.byteLength };
}

/** Das PNG einer eigenen Folie (lib/marketing/bilderSpeicher.ts — schmal, damit die oeffentliche Bild-Route nicht den halben Coach laedt). */
export { ladeEigenesBild } from "./bilderSpeicher";

// ── Ende ───────────────────────────────────────────────────────────────────

export async function beendeLauf(a: { laufId: unknown; zusammenfassung: unknown; fehler?: unknown }, jetzt = new Date()): Promise<{ vorschlaege: number; gemeldet: number }> {
  const lauf = await offenerLauf(a.laufId, jetzt);
  const text = typeof a.zusammenfassung === "string" ? a.zusammenfassung.trim().slice(0, 4000) : "";
  const fehler = typeof a.fehler === "string" && a.fehler.trim() ? a.fehler.trim().slice(0, 2000) : null;
  await db
    .update(marketingLaeufe)
    .set({ status: fehler ? "fehler" : "fertig", zusammenfassung: text || "(ohne Schlusswort)", fehler, endeAm: jetzt })
    .where(and(eq(marketingLaeufe.id, lauf.id), eq(marketingLaeufe.status, "laeuft")));
  const [{ n }] = await db.select({ n: count() }).from(marketingAktionen).where(eq(marketingAktionen.laufId, lauf.id));
  // Die Freigaben gleich an Telegram — sonst warten sie bis zum naechsten Takt.
  const { meldeWartende } = await import("./freigabeTelegram");
  const m = await meldeWartende().catch(() => ({ gesendet: 0 }));
  return { vorschlaege: Number(n), gemeldet: m.gesendet };
}
