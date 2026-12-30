// Der Testlader (hook.mjs, register.mjs) und der Start (lauf.mjs, spuren.mjs).
//
// Daran haengt, was alle uebrigen Dateien pruefen. Greift ein Ersatz nicht mehr, trifft ein Test still die
// echte Datenbank oder das echte Garmin. Startet npm test die falschen Dateien, prueft niemand etwas.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spuren } from "./spuren.mjs";

const WEB = fileURLToPath(new URL("..", import.meta.url));
const lies = (datei) => readFileSync(path.join(WEB, datei), "utf8");
const DATABASE_URL = /^DATABASE_URL=(.*)$/m.exec(lies(".env.local"))[1].trim().replace(/^"|"$/g, "");
assert.match(DATABASE_URL, /@(localhost|127\.0\.0\.1)/, "nur gegen eine lokale Datenbank");

/** Startet wie npm test, mit einer Testdatei, die es nur fuer diesen Lauf gibt. Optionen stehen dahinter. */
function npmTest(quelle, ...optionen) {
  const ordner = mkdtempSync(path.join(tmpdir(), "sniixx-lauf-"));
  try {
    const datei = path.join(ordner, "probe.test.mjs").replaceAll("\\", "/");
    writeFileSync(datei, `import { test } from "node:test";\n${quelle}\n`);
    // Mit NODE_TEST_CONTEXT haelt sich der innere Lauf fuer ein Kind dieses Tests und startet nichts.
    const env = { ...process.env, DATABASE_URL };
    delete env.NODE_TEST_CONTEXT;
    return spawnSync(process.execPath, ["tests/lauf.mjs", datei, "--test-reporter=tap", ...optionen], {
      cwd: WEB,
      env,
      encoding: "utf8",
      timeout: 25_000,
    });
  } finally {
    rmSync(ordner, { recursive: true, force: true });
  }
}

test("eigene Module mit Ersatz: jeder Importweg trifft ihn", async () => {
  const usage = await import("@/lib/usage");
  assert.equal(await import("../lib/usage.ts"), usage);
  assert.equal(await import("../lib/usage"), usage);
  assert.deepEqual(await usage.leseKostenlage(), { monatUsd: 0, tagUsd: 0, chatHeute: 0 });

  globalThis.__angemeldet = { sub: "konto" };
  const { supabaseServer } = await import("@/lib/supabase/server");
  const { data } = await (await supabaseServer()).auth.getClaims();
  assert.deepEqual(data.claims, { sub: "konto" });

  const { restoreGarminSession } = await import("@/lib/garminConnect");
  assert.deepEqual(await restoreGarminSession("konto"), { error: "stub" });
});

test("Next-Module: der Ersatz fuer eigenen Code, das Original fuer Pakete", async () => {
  await import("server-only");
  const { revalidatePath } = await import("next/cache");
  assert.equal(revalidatePath("/plan"), undefined);

  globalThis.__nachAntwort = [];
  const { after } = await import("next/server");
  const spaeter = () => {};
  after(spaeter);
  assert.deepEqual(globalThis.__nachAntwort, [spaeter]);

  const { cookies } = await import("next/headers");
  assert.throws(cookies, /gibt es im Test nicht/);
  const { redirect, notFound } = await import("next/navigation");
  assert.throws(() => redirect("/plan"), /redirect\(\/plan\)/);
  assert.throws(notFound, /notFound\(\)/);

  // So laedt ein CommonJS-Paket: ueber require(), und das sehen die synchronen Hooks auch.
  const echt = createRequire(import.meta.url)("next/server");
  assert.equal(typeof echt.NextResponse.json, "function");
});

test("ein Modul, das es nicht gibt, scheitert laut", async () => {
  for (const weg of ["@/lib/gibtEsNicht", "../lib/gibtEsNicht.ts", "paket-gibtEsNicht"]) {
    await assert.rejects(import(weg), { code: "ERR_MODULE_NOT_FOUND", message: /gibtEsNicht/ }, weg);
  }
});

test("npm test: eine genannte Datei ersetzt die Suite, eine Option dahinter wirkt, Rot heisst Ausgang 1", () => {
  assert.equal(JSON.parse(lies("package.json")).scripts.test, "node tests/lauf.mjs");
  const quelle = `test("gut", () => {}); test("schlecht", () => { throw new Error("Absicht"); });`;

  const beide = npmTest(quelle);
  assert.match(beide.stdout, /^not ok \d+ - schlecht$/m, beide.stderr);
  assert.match(beide.stdout, /^# tests 2$/m);
  assert.equal(beide.status, 1);

  const nurGut = npmTest(quelle, "--test-name-pattern=gut");
  assert.match(nurGut.stdout, /^# tests 1$/m, nurGut.stderr);
  assert.equal(nurGut.status, 0);
});

test("nach dem letzten Test ist Schluss: die leerlaufende Datenbankverbindung haelt nichts auf", () => {
  // Zuerst ueber "@/db" geladen, denn so kommt sie bei gut 50 Dateien. Ohne allowExitOnIdle wartet der
  // Prozess danach 30 s (idleTimeoutMillis in db/index.ts), und npmTest bricht nach 25 ab.
  const r = npmTest(`const { db } = await import("@/db"); test("liest", async () => { await db.execute("select 1"); });`);
  assert.match(r.stdout, /^# pass 1$/m, r.stderr);
  assert.equal(r.status, 0, `Ausgang ${r.status}, Signal ${r.signal}`);
});

test("scheitert eine Abfrage erst nach dem letzten Test, ist der Lauf rot", () => {
  // Ein vergessenes await. --test-force-exit verschluckt genau das. Das then() braucht es hier: Drizzle schickt
  // eine Abfrage erst ab, wenn jemand ihr Ergebnis will.
  const r = npmTest(
    `const { db } = await import("@/db"); test("gruen", async () => { await db.execute("select 1");` +
      `db.execute("select pg_sleep(0.5), 1 / (random() * 0)::int").then(); });`,
  );
  assert.match(r.stdout, /^ok 1 - gruen$/m, r.stderr);
  assert.match(r.stdout, /^not ok \d+ - .*probe\.test\.mjs$/m);
  assert.equal(r.status, 1, `Ausgang ${r.status}, Signal ${r.signal}`);
});

test("so viele Prozesse nebeneinander, wie Kerne und freier Speicher tragen", () => {
  assert.equal(spuren(8, 16_000), 7);
  assert.equal(spuren(16, 16_000), 15);
  assert.equal(spuren(8, 1500), 4);
  assert.equal(spuren(8, 200), 3);
  assert.equal(spuren(2, 200), 1);
});
