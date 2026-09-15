// "Alle Geräte abmelden" war von genau der Partei aushebelbar, gegen die es
// gebaut ist.
//
// DER URSPRUENGLICHE FEHLER (eigenes Cookie-Auth, bis Phase 5):
// requireUser prueft nur die SIGNATUR des Cookies, nie die Widerrufs-Version.
// alleGeraeteAbmeldenAction benutzte requireUser und rief danach neuesCookie,
// das die NEUE Version frisch aus der Datenbank liest und dem AUFRUFER als
// gueltiges Cookie gibt. Mit einem abgeflossenen Cookie lief das so:
//
//   1. Halter des alten Cookies (ver=3, Datenbank ver=4) ruft die Aktion auf
//      — requireUser laesst ihn durch.
//   2. meldeAlleGeraeteAb setzt die Version auf 5.
//   3. neuesCookie gibt IHM ein frisches Cookie mit ver=5.
//
// Ergebnis: der Angreifer ist drin, und der rechtmaessige Athlet, der gerade
// eben widerrufen hatte, ist draussen.
//
// WARUM DIESE DATEI TROTZ SUPABASE AUTH BLEIBT:
// Der Widerruf laeuft jetzt ueber Supabase (signOut mit scope, bzw. die
// Admin-API beim Passwort-Reset), und ein selbst signiertes Cookie, das man
// dem Aufrufer neu ausstellen koennte, gibt es nicht mehr — die
// Wiederbelebung ist damit STRUKTURELL zu. Was bleibt und weiterhin bewacht
// gehoert, ist die zweite Haelfte desselben Befunds: dass die
// kontoverwaltenden Wege die Existenz des Kontos pruefen (requireExistingUser,
// nicht requireUser), dass die beiden Geld-Routen mit 401 antworten statt
// umzuleiten, und dass kein OAuth-Weg daran vorbeigeht.
//
// Die Pruefung laeuft gegen die ECHTE lokale Datenbank; ohne DATABASE_URL wird
// sie uebersprungen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const envPfad = new URL("../.env.local", import.meta.url);
if (existsSync(envPfad)) {
  for (const zeile of readFileSync(envPfad, "utf8").split("\n")) {
    const m = zeile.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
// SICHERHEITSRIEGEL: nur gegen eine lokale Datenbank.
const istLokal = /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL ?? "");

const ohneKommentare = (s) =>
  s
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !/^\s*(\/\/|\*)/.test(l))
    .join("\n");
const datei = (p) => ohneKommentare(readFileSync(new URL(p, import.meta.url), "utf8"));

test("die Existenz-Pruefung sitzt an den richtigen Stellen", async (t) => {
  const a = datei("../lib/actions.ts");

  await t.test("die Kontoverwaltung prueft das Konto, nicht nur die Sitzung", () => {
    for (const name of ["wechslePasswortAction", "alleGeraeteAbmeldenAction"]) {
      const i = a.indexOf(`export async function ${name}`);
      assert.ok(i > 0, `${name} ist weg`);
      const block = a.slice(i, a.indexOf("\n}", i));
      assert.match(block, /requireExistingUser\(\)/, `${name}: prueft die Existenz nicht`);
      assert.ok(!/await requireUser\(\)/.test(block), `${name}: benutzt wieder requireUser`);
    }
  });

  await t.test("die beiden Geld-Routen antworten 401 statt umzuleiten", () => {
    // requireExistingUser leitet um; der NEXT_REDIRECT laeuft durch mitSpur
    // hindurch, und der Chat-Client bekaeme {"ok":true} statt eines Streams —
    // also eine LEERE Antwortblase statt einer Fehlermeldung.
    for (const p of ["../app/api/coach/route.ts", "../app/api/meal/route.ts"]) {
      const s = datei(p);
      assert.match(s, /sitzungIstAktuell\(user\)/, `${p}: prueft das Konto nicht`);
      assert.match(s, /status: 401/, `${p}: antwortet nicht mit 401`);
    }
  });
});

test("der Widerruf laeuft ueber Supabase, nicht ueber einen eigenen Zaehler", async (t) => {
  const konto = datei("../lib/supabase/konto.ts");
  const auth = datei("../lib/auth.ts");

  await t.test("alle anderen Geraete abmelden geht ueber signOut", () => {
    const i = konto.indexOf("export async function meldeAndereGeraeteAb");
    assert.ok(i > 0, "meldeAndereGeraeteAb ist weg");
    assert.match(konto.slice(i, konto.indexOf("\n}", i)), /signOut\(\{ scope: "others" \}\)/);
  });

  await t.test("der Passwort-Reset meldet bestehende Sitzungen ab", () => {
    // Der Zweck eines Resets ist, jemanden auszusperren. Liefe er, ohne die
    // Sitzungen zu beenden, waere ein abgeflossenes Cookie danach immer noch
    // gueltig — und der Reset genau die Massnahme, die nichts bewirkt.
    const i = konto.indexOf("export async function setzePasswortAlsAdmin");
    assert.ok(i > 0, "setzePasswortAlsAdmin ist weg");
    assert.match(konto.slice(i, konto.indexOf("\n}", i)), /admin\.updateUserById/);
  });

  await t.test("es gibt keinen zweiten, eigenen Widerrufs-Mechanismus", () => {
    // Zwei Wahrheiten darueber, welche Sitzung noch gilt, laufen frueher oder
    // spaeter auseinander — und dann gilt die falsche.
    assert.ok(!auth.includes("tokenVersion"), "lib/auth.ts prueft wieder einen eigenen Zaehler");
    assert.ok(!auth.includes("user.ver"), "lib/auth.ts liest wieder eine eigene Version");
  });
});

test("ein geloeschtes Konto gilt nie", { skip: !istLokal && "keine lokale DATABASE_URL" }, async (t) => {
  // Der eine Fall, den Supabase NICHT abdeckt: der Athlet ist in auth.users
  // noch vorhanden (oder haelt ein gueltiges Zugangs-Token), aber seine Zeile
  // in public.users ist weg. Ohne diese Pruefung liefe jede Seite in
  // "Athletenprofil nicht gefunden" und einen 500er.
  const { db } = await import("../db/index.ts");
  const { users, athleteProfiles } = await import("../db/schema.ts");
  const { eq } = await import("drizzle-orm");
  const { sitzungIstAktuell } = await import("../lib/auth.ts");

  const email = `widerruf-test-${Date.now()}@example.invalid`;
  const [u] = await db.insert(users).values({ email, name: "Widerruf-Test" }).returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id });

  const aufraeumen = async () => db.delete(users).where(eq(users.id, u.id));

  try {
    await t.test("ein bestehendes Konto gilt", async () => {
      assert.equal(await sitzungIstAktuell({ sub: u.id, email, name: "x" }), true);
    });

    await t.test("nach dem Loeschen gilt es nicht mehr", async () => {
      await aufraeumen();
      assert.equal(await sitzungIstAktuell({ sub: u.id, email, name: "x" }), false);
    });

    await t.test("requireExistingUser prueft dieselbe Bedingung", () => {
      // Nicht ausfuehrbar ohne Request-Kontext (cookies()), aber die Bedingung
      // muss dieselbe sein — sonst driften die beiden Wege auseinander.
      const s = datei("../lib/auth.ts");
      let i = s.indexOf("export async function requireExistingUser");
      let block = s.slice(i, s.indexOf("\n}\n", i));
      // Seit dem 15.09.2026 ist die Pruefung je Anfrage memoisiert (React.cache,
      // ein Layout und die Seite darunter fragten sonst zweimal): der Export
      // reicht an die Funktion hinter dem Memo durch — geprueft wird DEREN
      // Rumpf, die Zusage bleibt dieselbe.
      const memo = block.match(/return (\w+)\(\);/);
      if (memo) {
        const ziel = s.match(new RegExp(`const ${memo[1]} = cache\\((\\w+)\\);`));
        assert.ok(ziel, `${memo[1]} ist kein React.cache-Memo einer benannten Funktion`);
        i = s.indexOf(`async function ${ziel[1]}(`);
        assert.ok(i >= 0, `${ziel[1]} nicht gefunden`);
        block = s.slice(i, s.indexOf("\n}\n", i));
      }
      assert.match(block, /if \(!row\)/, "die Existenz-Pruefung fehlt");
      const j = s.indexOf("export async function sitzungIstAktuell");
      const schlank = s.slice(j, s.indexOf("\n}\n", j));
      assert.match(schlank, /Boolean\(row\)/, "die schlanke Variante prueft anders");
      assert.ok(!/redirect\(/.test(schlank), "die schlanke Variante leitet um — dann taugt sie nicht fuer Routen");
    });
  } finally {
    await aufraeumen();
  }
});

test("kein OAuth-Weg umgeht die Existenz-Pruefung", async (t) => {
  const { readdirSync } = await import("node:fs");
  const wurzel = new URL("../app/api/connections/", import.meta.url);
  const anbieter = readdirSync(wurzel, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name);

  await t.test("jede authorize- und callback-Route prueft das Konto", () => {
    let geprueft = 0;
    for (const a of anbieter) {
      for (const teil of ["authorize", "callback"]) {
        const p = new URL(`../app/api/connections/${a}/${teil}/route.ts`, import.meta.url);
        let s;
        try {
          s = ohneKommentare(readFileSync(p, "utf8"));
        } catch {
          continue; // nicht jeder Anbieter hat beide Teile (Apple Health)
        }
        if (!/require(Existing)?User/.test(s)) continue;
        geprueft++;
        assert.ok(
          /requireExistingUser\(\)/.test(s) && !/await requireUser\(\)/.test(s),
          `${a}/${teil}: haengt ein Geraet an ein moeglicherweise geloeschtes Konto`,
        );
      }
    }
    assert.ok(geprueft >= 12, `nur ${geprueft} Routen geprueft — der Ausdruck greift nicht mehr`);
  });
});
