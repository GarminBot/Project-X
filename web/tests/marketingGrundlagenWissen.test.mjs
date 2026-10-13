// Das Wissen der Marketing-Rollen wird nachgefuehrt, wo es die internen
// Trainingsgrundlagen nennt (lib/marketing/wissen.ts bereinigeWissen).
//
// Der Fall: die Saat greift nur bei leerer Tabelle. In Produktion lagen am
// 13.10.2026 deshalb noch "Regeln als Dokument" (81 nummerierte Regeln),
// "Organisch zuerst" (SEO aus dem Referenzdokument), der Kernsatz mit "Regeln,
// die du nachlesen kannst" und fuenf Notizen mit Abschnitts- und Regelnummern.
// Die Faelle unten sind diesen Zeilen nachgebaut.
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
const { nenntGrundlagen } = await import("../lib/internesWissen.ts");
const { marketingExklusiv } = await import("./marketingSperre.mjs");

const MARKER = `IW-${randomUUID().slice(0, 8)}`;
const angelegt = [];
let sperreFrei = null;
let vorgabeVorher = null;

before(async () => {
  sperreFrei = await marketingExklusiv();
  [vorgabeVorher] = await db.select().from(marketingWissen).where(eq(marketingWissen.titel, INTERNE_GRUNDLAGEN_TITEL));
  // Die Vorgabe fehlt in Produktion — hier auch, damit das Nachtragen geprueft wird.
  if (vorgabeVorher) await db.delete(marketingWissen).where(eq(marketingWissen.id, vorgabeVorher.id));
});

after(async () => {
  if (angelegt.length) await db.delete(marketingWissen).where(inArray(marketingWissen.id, angelegt));
  await db.delete(marketingWissen).where(eq(marketingWissen.titel, INTERNE_GRUNDLAGEN_TITEL));
  if (vorgabeVorher) await db.insert(marketingWissen).values(vorgabeVorher);
  await sperreFrei?.();
});

async function zeile(w) {
  const [r] = await db.insert(marketingWissen).values({ aktiv: true, ...w }).returning({ id: marketingWissen.id });
  angelegt.push(r.id);
  return r.id;
}
const lies = async (id) => (await db.select().from(marketingWissen).where(eq(marketingWissen.id, id)))[0];

// Alle top-level awaits stehen VOR dem ersten test() (siehe tests/morgenVonHand).

test("die Saat, Notizen und die Vorgabe werden nachgefuehrt", async () => {
  const saat = await zeile({
    art: "aussage",
    von: "saat",
    titel: "Regeln als Dokument",
    text: "Hinter Sniixx liegt ein sportwissenschaftliches Referenzdokument mit 81 nummerierten Regeln (Periodisierung, Zonen, Tapering, Erholung, Ernährung), jede mit Begründung.",
  });
  const notiz = await zeile({
    art: "erkenntnis",
    von: "social",
    titel: `Woche 1 geplant ${MARKER}`,
    text: "353c7bc3 Tapering-Karussell aus Abschnitt 7 (Do 15.10. 18:30), 5e8a6ffe Erholungslogik aus Abschnitt 5 / R-10 bis R-14 (So 18.10. 08:30). Alle mit eigenen Folien.",
  });
  const auftrag = await zeile({
    art: "auftrag",
    von: "cmo",
    titel: `Auftrag an social ${MARKER}`,
    text: "Ziel: der erste Beitrag am Di 20.10. um 18:30, mit Aussagen aus „Trainingsplan“ und der Preisliste, ohne Zahl und ohne R-Nummer aus dem Referenzdokument.",
  });
  const unheilbar = await zeile({ art: "erkenntnis", von: "seo", titel: `Werkzeug ${MARKER}`, text: "Vor jedem Artikel zuerst regeln_lesen aufrufen." });
  const sauber = await zeile({ art: "erkenntnis", von: "analyst", titel: `Sauber ${MARKER}`, text: "Instagram bringt bisher keine Registrierung." });
  const sauberVorher = await lies(sauber);

  const n = await bereinigeWissen();
  assert.ok(n >= 5, `nur ${n} nachgefuehrt`);

  const s = await lies(saat);
  const neu = saatEintraege().find((e) => e.titel === "Regeln im Code");
  assert.equal(s.titel, "Regeln im Code", "der alte Saat-Titel nennt das Dokument");
  assert.equal(s.text, neu.text);
  assert.equal(s.aktiv, true);

  const no = await lies(notiz);
  assert.equal(no.aktiv, true, "gefiltert, nicht abgeschaltet");
  assert.equal(nenntGrundlagen(no.text), null, no.text);
  assert.match(no.text, /Tapering-Karussell \(Do 15\.10\. 18:30\)/);
  assert.match(no.text, /Erholungslogik \(So 18\.10\. 08:30\)/);

  const au = await lies(auftrag);
  assert.equal(au.aktiv, true);
  assert.equal(nenntGrundlagen(au.text), null, au.text);
  assert.match(au.text, /ohne Zahl aus der Trainingslehre\./);

  assert.equal((await lies(unheilbar)).aktiv, false, "was der Filter nicht heilt, wird abgeschaltet — nicht geloescht");

  const sa = await lies(sauber);
  assert.deepEqual(sa, sauberVorher, "eine Notiz ohne Verweis bleibt byte-gleich");

  const vorgaben = await db.select().from(marketingWissen).where(eq(marketingWissen.titel, INTERNE_GRUNDLAGEN_TITEL));
  assert.equal(vorgaben.length, 1, "die Vorgabe wird nachgetragen");
  assert.equal(vorgaben[0].aktiv, true);
  assert.equal(nenntGrundlagen(vorgaben[0].text), null, "die Vorgabe selbst darf ihre eigene Sperre nicht ausloesen");
});

test("ein zweiter Lauf aendert nichts mehr — und eine abgeschaltete Vorgabe kommt nicht zurueck", async () => {
  const [v] = await db.select().from(marketingWissen).where(eq(marketingWissen.titel, INTERNE_GRUNDLAGEN_TITEL));
  await db.update(marketingWissen).set({ aktiv: false }).where(eq(marketingWissen.id, v.id));
  const vorher = await db.select({ id: marketingWissen.id }).from(marketingWissen).where(eq(marketingWissen.aktiv, true));
  await bereinigeWissen();
  const nachher = await db.select({ id: marketingWissen.id }).from(marketingWissen).where(eq(marketingWissen.aktiv, true));
  assert.equal(nachher.length, vorher.length);
  const vorgaben = await db.select().from(marketingWissen).where(eq(marketingWissen.titel, INTERNE_GRUNDLAGEN_TITEL));
  assert.equal(vorgaben.length, 1);
  assert.equal(vorgaben[0].aktiv, false, "du hast sie abgeschaltet — sie bleibt aus");
});
