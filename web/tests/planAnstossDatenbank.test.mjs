// deferPlanRegeneration gegen die lokale Datenbank (30.11.2026, lib/planAnstoss.ts): Anstoesse
// derselben Anfrage fahren zusammen, ein spaeterer geht nie verloren, der fremde bleibt begrenzt.
// after() fuehrt der Test selbst aus (tests/hook.mjs: globalThis.__nachAntwort), fetch faengt er ab.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");

async function konto(werte = {}) {
  const { db } = await import("../db/index.ts");
  const { users, athleteProfiles } = await import("../db/schema.ts");
  const id = randomUUID();
  await db.insert(users).values({ id, email: `anstoss-${id}@test.invalid`, name: "Anstoss" });
  await db.insert(athleteProfiles).values({ userId: id, coachIntroCompleted: true, ...werte });
  return id;
}
async function weg(id) {
  const { db } = await import("../db/index.ts");
  const { users } = await import("../db/schema.ts");
  const { eq } = await import("drizzle-orm");
  await db.delete(users).where(eq(users.id, id));
}

/** Faengt die Anstoesse an die interne Route ab und fuehrt die after()-Rueckrufe auf Wunsch aus. */
function abfangen() {
  const aufrufe = [];
  const fetchAlt = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    aufrufe.push({ url: String(url), body: JSON.parse(String(init?.body ?? "{}")) });
    return new Response("{}");
  };
  globalThis.__nachAntwort = [];
  return {
    aufrufe,
    async antworten() {
      for (const f of globalThis.__nachAntwort.splice(0)) await f();
    },
    zurueck() {
      globalThis.fetch = fetchAlt;
      globalThis.__nachAntwort = undefined;
    },
  };
}

test("zwei Anstoesse derselben Anfrage: ein Dispatch mit beiden Gruenden, der Freigabe und dem spaeteren Zeitpunkt", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { deferPlanRegeneration } = await import("../lib/plan.ts");
  const { db } = await import("../db/index.ts");
  const { athleteProfiles } = await import("../db/schema.ts");
  const { eq } = await import("drizzle-orm");
  const id = await konto();
  const f = abfangen();
  try {
    const vorher = Date.now();
    deferPlanRegeneration(id, "Sportarten geändert: Radsport neu", false);
    await new Promise((r) => setTimeout(r, 5));
    deferPlanRegeneration(id, "vom Coach im Gespräch angepasst", true);
    assert.equal(globalThis.__nachAntwort.length, 2, "der zweite faehrt mit und hat trotzdem sein eigenes after()");
    await f.antworten();
    assert.equal(f.aufrufe.length, 1, "abgeschickt wird einmal");
    assert.match(f.aufrufe[0].url, /\/api\/internal\/plan-regenerate$/);
    const b = f.aufrufe[0].body;
    assert.equal(b.userId, id);
    assert.equal(b.source, "Sportarten geändert: Radsport neu + vom Coach im Gespräch angepasst");
    assert.equal(b.forcePush, true, "die Freigabe des Chats geht nicht verloren");
    assert.ok(b.angestossenUm >= vorher + 5, "der Zeitpunkt des spaeteren Anstosses");
    const [p] = await db.select({ at: athleteProfiles.planLastAttemptAt }).from(athleteProfiles).where(eq(athleteProfiles.userId, id));
    assert.ok(p.at && Date.now() - p.at.getTime() < 10_000, "der Versuch ist vermerkt (/plan: laeuft gerade)");

    // Nach dem Abschicken beginnt ein neuer Anstoss einen eigenen — auch Sekunden spaeter, keine 90-s-Sperre mehr.
    deferPlanRegeneration(id, "Sportarten geändert: Laufsport neu", false);
    assert.equal(globalThis.__nachAntwort.length, 1);
    await f.antworten();
    assert.equal(f.aufrufe.length, 2);
    assert.equal(f.aufrufe[1].body.source, "Sportarten geändert: Laufsport neu");
  } finally {
    f.zurueck();
    await weg(id);
  }
});

test("ein zweiter Anstoss Millisekunden spaeter (andere Anfrage) haengt nicht am after() des ersten", async (t) => {
  // Vorher kehrte er innert 30 s ohne eigenes after() zurueck: kam er aus einer anderen Anfrage,
  // wartete er auf deren Ende (eine lange Chat-Antwort), und lief jenes after() nie, war er weg.
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { deferPlanRegeneration } = await import("../lib/plan.ts");
  const id = await konto();
  const f = abfangen();
  try {
    deferPlanRegeneration(id, "vom Coach im Gespräch angepasst", true);
    await new Promise((r) => setTimeout(r, 5));
    deferPlanRegeneration(id, "Sportarten geändert: Radsport neu", false);
    const [erstes, zweites] = globalThis.__nachAntwort.splice(0);
    await zweites();
    assert.equal(f.aufrufe.length, 1, "die zweite Anfrage ist fertig: sie schickt beide ab");
    assert.equal(f.aufrufe[0].body.source, "vom Coach im Gespräch angepasst + Sportarten geändert: Radsport neu");
    assert.equal(f.aufrufe[0].body.forcePush, true);
    await erstes();
    assert.equal(f.aufrufe.length, 1, "das spaetere Ende der ersten schickt nichts mehr");
  } finally {
    f.zurueck();
    await weg(id);
  }
});

test("waehrend des Kennenlernens wird nicht angestossen", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { deferPlanRegeneration } = await import("../lib/plan.ts");
  const id = await konto({ coachIntroCompleted: false });
  const f = abfangen();
  try {
    deferPlanRegeneration(id, "vom Coach im Gespräch angepasst (Einstellungen)", true);
    await f.antworten();
    assert.equal(f.aufrufe.length, 0);
  } finally {
    f.zurueck();
    await weg(id);
  }
});

test("der fremde Anstoss (Trainingspartner) bleibt begrenzt: hoechstens einer je Abstand", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { deferPlanRegeneration, FREMD_ANSTOSS_MINDESTABSTAND_MS } = await import("../lib/plan.ts");
  const id = await konto();
  const f = abfangen();
  try {
    deferPlanRegeneration(id, "Verabredung (vom Trainingspartner)", false, false, FREMD_ANSTOSS_MINDESTABSTAND_MS);
    deferPlanRegeneration(id, "Verabredung geändert (vom Trainingspartner)", false, false, FREMD_ANSTOSS_MINDESTABSTAND_MS);
    assert.equal(globalThis.__nachAntwort.length, 1, "der zweite fremde wird verworfen");
    await f.antworten();
    assert.equal(f.aufrufe.length, 1);
    assert.equal(f.aufrufe[0].body.forcePush, false);
  } finally {
    f.zurueck();
    await weg(id);
  }
});

test("ein Anstoss mehr als 30 s spaeter in derselben langen Antwort: zusammengefuehrt, die Freigabe des ersten bleibt, EIN Nachlauf", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { deferPlanRegeneration } = await import("../lib/plan.ts");
  const id = await konto();
  const f = abfangen();
  const echt = Date.now;
  try {
    deferPlanRegeneration(id, "vom Coach im Gespräch angepasst", true);
    Date.now = () => echt() + 31_000;
    deferPlanRegeneration(id, "Sportarten geändert: Radsport neu", false);
    assert.equal(globalThis.__nachAntwort.length, 2, "ein zweites after() als Netz, falls das erste nie laeuft");
    await f.antworten();
    // Review 30.11.2026: beide liefen — vorher schickten beide ab (zwei Nachlaeufe, nach "erledigt"
    // ein zweiter Abgleich mit der Uhr). Das zweite findet nichts Offenes mehr und schweigt.
    assert.equal(f.aufrufe.length, 1, "genau ein Nachlauf");
    assert.equal(f.aufrufe[0].body.source, "vom Coach im Gespräch angepasst + Sportarten geändert: Radsport neu");
    assert.equal(f.aufrufe[0].body.forcePush, true, "die Freigabe des ersten geht nicht verloren");
  } finally {
    Date.now = echt;
    f.zurueck();
    await weg(id);
  }
});

test("laeuft das erste after() nie, schickt das zweite den zusammengefuehrten Anstoss ab", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { deferPlanRegeneration } = await import("../lib/plan.ts");
  const id = await konto();
  const f = abfangen();
  const echt = Date.now;
  try {
    deferPlanRegeneration(id, "vom Coach im Gespräch angepasst", true);
    Date.now = () => echt() + 31_000;
    deferPlanRegeneration(id, "Sportarten geändert: Radsport neu", false);
    const [, zweites] = globalThis.__nachAntwort.splice(0);
    await zweites();
    assert.equal(f.aufrufe.length, 1);
    assert.equal(f.aufrufe[0].body.source, "vom Coach im Gespräch angepasst + Sportarten geändert: Radsport neu");
    assert.equal(f.aufrufe[0].body.forcePush, true);
  } finally {
    Date.now = echt;
    f.zurueck();
    await weg(id);
  }
});
