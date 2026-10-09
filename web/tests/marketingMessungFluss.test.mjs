// Die Messung gegen die lokale Datenbank (lib/marketing/herkunftRepo.ts):
// Herkunft bei der Registrierung, Einwilligung, vorgemerkte Rueckmeldungen,
// Zahlungen und Erstattungen — und was nach einer Kontoloeschung bleibt.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}

// Alle Importe VOR dem ersten test() (CLAUDE.md, Morgennachricht 01.10.).
const { db } = await import("../db/index.ts");
const { users, marketingHerkunft, marketingRueckmeldungen, marketingZahlungen } = await import("../db/schema.ts");
const { eq, inArray } = await import("drizzle-orm");
const R = await import("../lib/marketing/herkunftRepo.ts");
const H = await import("../lib/marketing/herkunft.ts");
const { baueKontoExport } = await import("../lib/kontoExport.ts");

const konten = [];
async function neuesKonto() {
  const id = randomUUID();
  await db.insert(users).values({ id, email: `marketing-${id}@test.local`, name: "Test" });
  konten.push(id);
  return id;
}
const kontakt = (q, am = new Date()) => H.kontaktAus(new URLSearchParams(q), am);

after(async () => {
  await db.delete(marketingZahlungen).where(inArray(marketingZahlungen.id, ["in_fluss_1", "in_fluss_2", "erstattung:ch_fluss"]));
  if (konten.length) await db.delete(users).where(inArray(users.id, konten));
});

test("Registrierung ueber Google-Anzeige mit Einwilligung: Kanal, Kampagne, eine Rueckmeldung", async () => {
  const id = await neuesKonto();
  const k = kontakt("gclid=Cj0fluss&utm_campaign=hyrox-zuerich&h_seite=/preise");
  await R.legeHerkunftAn({ userId: id, herkunft: { erster: k, letzter: k }, selbstauskunft: "instagram", empfohlen: false, einwilligung: true });
  const [h] = await db.select().from(marketingHerkunft).where(eq(marketingHerkunft.userId, id));
  assert.deepEqual([h.kanal, h.kampagne, h.werbeEinwilligung, h.selbstauskunft], ["google-ads", "hyrox-zuerich", true, "instagram"]);
  assert.equal(h.letzter.seite, "/preise");
  const rm = await db.select().from(marketingRueckmeldungen).where(eq(marketingRueckmeldungen.userId, id));
  assert.deepEqual(rm.map((r) => r.schluessel), [`google:registrierung:${id}`]);
});

test("Ohne Haekchen geht nichts an die Plattform — auch nicht bei Einrichtung oder Abo", async () => {
  const id = await neuesKonto();
  const k = kontakt("gclid=Cj0ohne");
  await R.legeHerkunftAn({ userId: id, herkunft: { erster: k, letzter: k }, empfohlen: false, einwilligung: false });
  assert.equal(await R.vormerkeRueckmeldung(id, "einrichtung", null, new Date()), 0);
  await R.merkeZahlung({ id: "in_fluss_2", userId: id, art: "erst", plan: "monat", betragRappen: 3900, waehrung: "CHF", bezahltAm: new Date() });
  const rm = await db.select().from(marketingRueckmeldungen).where(eq(marketingRueckmeldungen.userId, id));
  assert.equal(rm.length, 0);
});

test("Ein Haekchen ohne Klick-ID zaehlt nicht — es gaebe nichts zurueckzumelden", async () => {
  const id = await neuesKonto();
  const k = kontakt("utm_source=instagram&utm_medium=social");
  await R.legeHerkunftAn({ userId: id, herkunft: { erster: k, letzter: k }, empfohlen: false, einwilligung: true });
  const [h] = await db.select().from(marketingHerkunft).where(eq(marketingHerkunft.userId, id));
  assert.equal(h.werbeEinwilligung, false);
  assert.equal(h.kanal, "instagram");
});

test("Unbekannte Selbstauskunft wird verworfen, Freitext nur bei „Anderes“ und begrenzt", async () => {
  const a = await neuesKonto();
  await R.legeHerkunftAn({ userId: a, herkunft: null, selbstauskunft: "<script>", selbstauskunftText: "x", empfohlen: false, einwilligung: false });
  const [ha] = await db.select().from(marketingHerkunft).where(eq(marketingHerkunft.userId, a));
  assert.deepEqual([ha.selbstauskunft, ha.selbstauskunftText, ha.kanal], [null, null, "unbekannt"]);
  const b = await neuesKonto();
  await R.legeHerkunftAn({ userId: b, herkunft: null, selbstauskunft: "anderes", selbstauskunftText: "Podcast\nvon " + "x".repeat(300), empfohlen: false, einwilligung: false });
  const [hb] = await db.select().from(marketingHerkunft).where(eq(marketingHerkunft.userId, b));
  assert.equal(hb.selbstauskunftText.length, 120);
  assert.ok(!hb.selbstauskunftText.includes("\n"));
});

test("Zweiter Aufruf (Doppelklick) aendert nichts, eine Rueckmeldung entsteht genau einmal", async () => {
  const id = await neuesKonto();
  const k = kontakt("fbclid=IwARfluss&utm_source=meta&utm_medium=paid");
  const n = { userId: id, herkunft: { erster: k, letzter: k }, empfohlen: false, einwilligung: true };
  await R.legeHerkunftAn(n);
  await R.legeHerkunftAn({ ...n, selbstauskunft: "google" });
  const [h] = await db.select().from(marketingHerkunft).where(eq(marketingHerkunft.userId, id));
  assert.equal(h.kanal, "meta-ads");
  assert.equal(h.selbstauskunft, null, "der zweite Aufruf ueberschreibt nicht");
  assert.equal(await R.vormerkeRueckmeldung(id, "einrichtung", null, new Date()), 1);
  assert.equal(await R.vormerkeRueckmeldung(id, "einrichtung", null, new Date()), 0, "dasselbe Ereignis nie zweimal");
});

test("Zahlung: Kanal kopiert, Abo-Rueckmeldung mit Wert — und die Bilanz ueberlebt die Kontoloeschung", async () => {
  const id = await neuesKonto();
  const k = kontakt("gclid=Cj0zahlung&utm_campaign=marathon");
  await R.legeHerkunftAn({ userId: id, herkunft: { erster: k, letzter: k }, empfohlen: false, einwilligung: true });
  const bezahlt = new Date();
  await R.merkeZahlung({ id: "in_fluss_1", userId: id, art: "erst", plan: "jahr", betragRappen: 39900, waehrung: "CHF", bezahltAm: bezahlt });
  await R.merkeZahlung({ id: "in_fluss_1", userId: id, art: "erst", plan: "jahr", betragRappen: 39900, waehrung: "CHF", bezahltAm: bezahlt });
  const [z] = await db.select().from(marketingZahlungen).where(eq(marketingZahlungen.id, "in_fluss_1"));
  assert.deepEqual([z.kanal, z.kampagne, z.betragRappen, z.waehrung, z.plan], ["google-ads", "marathon", 39900, "chf", "jahr"]);
  assert.ok(z.registriertAm, "Kohorten-Anker gesetzt");
  const [abo] = await db.select().from(marketingRueckmeldungen).where(eq(marketingRueckmeldungen.schluessel, `google:abo:${id}`));
  assert.equal(abo.wertRappen, 39900);

  // Teilerstattungen: Stripe meldet die Summe — der Eintrag wird ueberschrieben, nicht addiert.
  await R.merkeZahlung({ id: "erstattung:ch_fluss", userId: id, art: "erstattung", plan: null, betragRappen: -1000, waehrung: "chf", bezahltAm: new Date() });
  await R.merkeZahlung({ id: "erstattung:ch_fluss", userId: id, art: "erstattung", plan: null, betragRappen: -2500, waehrung: "chf", bezahltAm: new Date() });
  const [e] = await db.select().from(marketingZahlungen).where(eq(marketingZahlungen.id, "erstattung:ch_fluss"));
  assert.equal(e.betragRappen, -2500);

  // Solange das Konto besteht, sind es seine Zahlungen — im Export, ueber den eigenen Abschnitt.
  const exp = await baueKontoExport(id);
  assert.deepEqual(exp.zahlungen.map((r) => r.id).sort(), ["erstattung:ch_fluss", "in_fluss_1"]);
  assert.equal(exp.zahlungen.find((r) => r.id === "in_fluss_1").kanal, "google-ads");
  assert.ok(!("marketing_zahlungen" in exp.tabellen), "nicht zusaetzlich roh");

  await db.delete(users).where(eq(users.id, id));
  const [nachher] = await db.select().from(marketingZahlungen).where(eq(marketingZahlungen.id, "in_fluss_1"));
  assert.equal(nachher.zahlerId, null, "kein Personenbezug mehr");
  assert.equal(nachher.kanal, "google-ads", "die Bilanz bleibt");
  assert.equal((await db.select().from(marketingHerkunft).where(eq(marketingHerkunft.userId, id))).length, 0, "Herkunft mit dem Konto weg");
  assert.equal((await db.select().from(marketingRueckmeldungen).where(eq(marketingRueckmeldungen.userId, id))).length, 0, "nach der Loeschung geht nichts mehr hinaus");
});
