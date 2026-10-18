// Saat-Eintraege folgen der Saat im Code (lib/marketing/wissen.ts
// bereinigeWissen, Entscheid des Inhabers 18.10.2026).
//
// Der Fall: Produktion trug am 18.10. noch „Vorbereitet: WHOOP, Oura, Polar“
// und „kein WhatsApp in der Werbung“ — wortgleich mit der Saat vom 09.10.,
// alle 31 Saat-Zeilen gleich wie der Code. Nachgefuehrt wurde nur, was die
// Trainingsgrundlagen nannte; eine geaenderte Saat erreichte die Datenbank
// nie. Die Zeilen unten sind den Produktionszeilen nachgebaut.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test schreibt Marketing-Zeilen — nur gegen eine lokale Datenbank.");
}
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { db } = await import("../db/index.ts");
const { marketingWissen } = await import("../db/schema.ts");
const { eq, inArray } = await import("drizzle-orm");
const { bereinigeWissen, saatEintraege, INTERNE_GRUNDLAGEN_TITEL } = await import("../lib/marketing/wissen.ts");
const { marketingExklusiv } = await import("./marketingSperre.mjs");

// Die Texte, wie sie am 18.10.2026 in Produktion standen (nur lesend geholt).
const ALT_GERAETE =
  "Im Einsatz: Garmin, Strava, Apple Health (über die Sync-App), Kalender, Telegram, Intervals.icu. Vorbereitet: WHOOP, Oura, Polar. Nichts anderes behaupten (kein Suunto, kein Wahoo, kein WhatsApp in der Werbung).";
const ALT_KANAELE = "Im Browser und auf Telegram, per Text, Sprachnachricht oder Foto.";

const MARKER = `SN-${randomUUID().slice(0, 8)}`;
const angelegt = [];
let sperreFrei = null;
let vorgabeVorher = null;

before(async () => {
  sperreFrei = await marketingExklusiv();
  // bereinigeWissen traegt die Grundlagen-Vorgabe nach, wenn sie fehlt — fehlte
  // sie schon vorher, raeumt after() sie wieder weg.
  [vorgabeVorher] = await db.select({ id: marketingWissen.id }).from(marketingWissen).where(eq(marketingWissen.titel, INTERNE_GRUNDLAGEN_TITEL)).limit(1);
});

after(async () => {
  if (angelegt.length) await db.delete(marketingWissen).where(inArray(marketingWissen.id, angelegt));
  if (!vorgabeVorher) await db.delete(marketingWissen).where(eq(marketingWissen.titel, INTERNE_GRUNDLAGEN_TITEL));
  await sperreFrei?.();
});

async function zeile(w) {
  const [r] = await db.insert(marketingWissen).values({ aktiv: true, ...w }).returning({ id: marketingWissen.id });
  angelegt.push(r.id);
  return r.id;
}
const lies = async (id) => (await db.select().from(marketingWissen).where(eq(marketingWissen.id, id)))[0];

// Alle top-level awaits stehen VOR dem ersten test() (siehe tests/morgenVonHand).

let geraeteId = null;

test("ein aktiver Saat-Eintrag bekommt den Text der Saat — ausgeblendete, eigene und verwaiste bleiben, wie sie sind", async () => {
  geraeteId = await zeile({ art: "aussage", von: "saat", titel: "Geräte", text: ALT_GERAETE, quelle: "site/content/start/geraete.md, Verbotsliste" });
  const aus = await zeile({ art: "aussage", von: "saat", titel: "Coach-Kanäle", text: ALT_KANAELE, quelle: "site/content/start/funktionen.md", aktiv: false });
  const eigen = await zeile({ art: "marke", von: "du", titel: "Kernsatz", text: `Mein eigener Kernsatz ${MARKER}`, quelle: "Inhaber" });
  const verwaist = await zeile({ art: "aussage", von: "saat", titel: `Nicht mehr in der Saat ${MARKER}`, text: "Ein Satz, den es im Code nicht mehr gibt." });
  const vorher = { aus: await lies(aus), eigen: await lies(eigen), verwaist: await lies(verwaist) };

  const n = await bereinigeWissen();
  assert.ok(n >= 1, "nichts nachgefuehrt");

  const g = await lies(geraeteId);
  const soll = saatEintraege().find((e) => e.titel === "Geräte");
  assert.equal(g.text, soll.text, "der Saat-Eintrag traegt noch den alten Text");
  assert.equal(g.quelle, soll.quelle);
  assert.equal(g.aktiv, true);
  assert.match(g.text, /WhatsApp/);
  assert.doesNotMatch(g.text, /kein WhatsApp/);

  assert.deepEqual(await lies(aus), vorher.aus, "du hast ihn ausgeblendet — er bleibt aus und unveraendert");
  assert.deepEqual(await lies(eigen), vorher.eigen, "einen eigenen Eintrag fasst die Saat nie an, auch nicht bei gleichem Titel");
  assert.deepEqual(await lies(verwaist), vorher.verwaist, "ein Saat-Eintrag ohne Gegenstueck im Code bleibt, wie er ist");
});

test("ein zweiter Lauf schreibt den nachgefuehrten Eintrag nicht noch einmal", async () => {
  assert.ok(geraeteId, "der erste Test lief nicht");
  const vorher = await lies(geraeteId);
  await bereinigeWissen();
  assert.deepEqual(await lies(geraeteId), vorher, "schon nachgefuehrt — ein zweiter Schreibzugriff haette updatedAt verschoben");
});
