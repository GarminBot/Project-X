// "Alle Geräte abmelden" war von genau der Partei aushebelbar, gegen die es
// gebaut ist.
//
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
// eben widerrufen hatte, ist draussen. Aus "Angreifer raus" wurde "Angreifer
// drin, Besitzer raus". Nach einem Passwortwechsel dasselbe — das neue
// Passwort wird auf diesem Weg gar nicht gebraucht.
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

test("die Widerrufs-Pruefung sitzt an den richtigen Stellen", async (t) => {
  const a = datei("../lib/actions.ts");

  await t.test("die Kontoverwaltung prueft die Version", () => {
    for (const name of ["wechslePasswortAction", "alleGeraeteAbmeldenAction"]) {
      const i = a.indexOf(`export async function ${name}`);
      assert.ok(i > 0, `${name} ist weg`);
      const block = a.slice(i, a.indexOf("\n}", i));
      assert.match(block, /requireExistingUser\(\)/, `${name}: prueft die Widerrufs-Version nicht`);
      assert.ok(!/await requireUser\(\)/.test(block), `${name}: benutzt wieder requireUser`);
    }
  });

  await t.test("die beiden Geld-Routen antworten 401 statt umzuleiten", () => {
    // requireExistingUser leitet um; der NEXT_REDIRECT laeuft durch mitSpur
    // hindurch, und der Chat-Client bekaeme {"ok":true} statt eines Streams —
    // also eine LEERE Antwortblase statt einer Fehlermeldung.
    for (const p of ["../app/api/coach/route.ts", "../app/api/meal/route.ts"]) {
      const s = datei(p);
      assert.match(s, /sitzungIstAktuell\(user\)/, `${p}: prueft die Version nicht`);
      assert.match(s, /status: 401/, `${p}: antwortet nicht mit 401`);
    }
  });

});

test("die Selbst-Wiederbelebung ist zu", { skip: !istLokal && "keine lokale DATABASE_URL" }, async (t) => {
  const { db } = await import("../db/index.ts");
  const { users, athleteProfiles } = await import("../db/schema.ts");
  const { eq } = await import("drizzle-orm");
  const { sitzungIstAktuell } = await import("../lib/auth.ts");

  const email = `widerruf-test-${Date.now()}@example.invalid`;
  const [u] = await db
    .insert(users)
    .values({ email, name: "Widerruf-Test", passwordHash: "x" })
    .returning({ id: users.id, ver: users.tokenVersion });
  await db.insert(athleteProfiles).values({ userId: u.id });

  const aufraeumen = async () => db.delete(users).where(eq(users.id, u.id));

  try {
    await t.test("ein Cookie mit passender Version gilt", async () => {
      assert.equal(await sitzungIstAktuell({ sub: u.id, email, name: "x", ver: u.ver }), true);
    });

    await t.test("ein Cookie mit ALTER Version gilt nicht", async () => {
      // Der Widerruf: die Version in der Datenbank zieht weiter.
      await db.update(users).set({ tokenVersion: u.ver + 1 }).where(eq(users.id, u.id));
      assert.equal(
        await sitzungIstAktuell({ sub: u.id, email, name: "x", ver: u.ver }),
        false,
        "das alte Cookie gilt weiterhin — der Widerruf wirkt nicht",
      );
      // Und das neue gilt.
      assert.equal(await sitzungIstAktuell({ sub: u.id, email, name: "x", ver: u.ver + 1 }), true);
    });

    await t.test("ein Cookie ohne Version zaehlt als 0 (Bestandsschutz)", async () => {
      await db.update(users).set({ tokenVersion: 0 }).where(eq(users.id, u.id));
      assert.equal(await sitzungIstAktuell({ sub: u.id, email, name: "x" }), true);
    });

    await t.test("ein geloeschtes Konto gilt nie", async () => {
      await aufraeumen();
      assert.equal(await sitzungIstAktuell({ sub: u.id, email, name: "x", ver: 0 }), false);
    });

    await t.test("requireExistingUser prueft dieselbe Bedingung", () => {
      // Nicht ausfuehrbar ohne Request-Kontext (cookies()), aber die Bedingung
      // muss dieselbe sein — sonst driften die beiden Wege auseinander.
      const s = datei("../lib/auth.ts");
      const i = s.indexOf("export async function requireExistingUser");
      const block = s.slice(i, s.indexOf("\n}\n", i));
      assert.match(block, /\(user\.ver \?\? 0\) !== row\.ver/, "die Versionspruefung fehlt");
      const j = s.indexOf("export async function sitzungIstAktuell");
      const schlank = s.slice(j, s.indexOf("\n}\n", j));
      assert.match(schlank, /\(user\.ver \?\? 0\) === row\.ver/, "die schlanke Variante prueft anders");
      assert.ok(!/redirect\(/.test(schlank), "die schlanke Variante leitet um — dann taugt sie nicht fuer Routen");
    });
  } finally {
    await aufraeumen();
  }
});

test("kein OAuth-Weg umgeht die Widerrufs-Pruefung", async (t) => {
  const { readdirSync } = await import("node:fs");
  const wurzel = new URL("../app/api/connections/", import.meta.url);
  const anbieter = readdirSync(wurzel, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name);

  await t.test("jede authorize- und callback-Route prueft die Version", () => {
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
          `${a}/${teil}: haengt ein Geraet an ein moeglicherweise widerrufenes Konto`,
        );
      }
    }
    assert.ok(geprueft >= 12, `nur ${geprueft} Routen geprueft — der Ausdruck greift nicht mehr`);
  });
});
