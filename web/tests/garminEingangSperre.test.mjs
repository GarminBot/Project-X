// Ein Griff in die Warteschlange (nimmNaechste, lib/garminEingang.ts) nimmt genau
// EINE Zeile, welchen Weg Postgres auch immer waehlt.
//
// Bis zum 23.12.2026 stand dort "id in (select … limit 1 for update skip
// locked)". Ist die Tabelle klein, wertet Postgres so eine Auswahl fuer jede
// Zeile neu aus und ueberspringt dabei die gerade gesperrten: alle Zeilen waren
// reserviert, verarbeitet wurde eine. In den Tests fiel es nur manchmal auf, weil
// der Weg von der Statistik der Tabelle abhaengt. Hier wird er erzwungen.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split("\n")) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Zeilen an — er laeuft nur gegen eine lokale Datenbank.");
}
process.env.PGOPTIONS = ["hashjoin", "mergejoin", "hashagg", "sort", "material"].map((x) => `-c enable_${x}=off`).join(" ");

const { eq, sql } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { garminPushEingang, users } = await import("../db/schema.ts");
const { legeInEingang, nimmNaechste } = await import("../lib/garminEingang.ts");
after(() => db.$client.end?.());

test("fuenf Zeilen warten: jeder Griff reserviert eine, und nach fuenf sind alle durch", async (t) => {
  const { rows } = await db.execute(sql`show enable_sort`);
  assert.equal(rows[0].enable_sort, "off", "die Einstellung kommt nicht an, der Test prueft nichts");
  const [u] = await db.insert(users).values({ email: `sperre-${Date.now()}-${process.pid}@example.invalid`, name: "S" }).returning({ id: users.id });
  t.after(() => db.delete(users).where(eq(users.id, u.id)));
  for (let i = 0; i < 5; i++) await legeInEingang([{ userId: u.id, art: "dailies", inhalt: [{ nr: i }] }]);
  const reserviert = async () => (await db.select().from(garminPushEingang).where(eq(garminPushEingang.userId, u.id))).filter((z) => z.beanspruchtAm).length;
  const geholt = [];
  for (let i = 1; i <= 5; i++) {
    geholt.push((await nimmNaechste(u.id))?.inhalt[0].nr);
    assert.equal(await reserviert(), i);
  }
  assert.deepEqual(geholt, [0, 1, 2, 3, 4], "in der Reihenfolge des Eintreffens");
  assert.equal(await nimmNaechste(u.id), null);
});
