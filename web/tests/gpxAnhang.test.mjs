// Phase 9.3 aus AUFTRAG-DATENBANK-ALS-ZENTRUM.md: eine Streckendatei laesst
// sich ueber Telegram hinterlegen.
//
// Loeschen konnte der Coach eine Strecke schon, hochladen nicht: eine
// Marathon-GPX ist rund 3.5 MB und liegt an Vercels nicht konfigurierbarer
// Grenze fuer Anfragekoerper. Ueber Telegram gilt die nicht — dort laedt der
// SERVER die Datei bei Telegram herunter. Die Grenze wird also nicht
// umgangen, sie greift auf diesem Weg gar nicht.
//
// Wichtiger als der Upload ist, WELCHEM Wettkampf die Strecke zugeordnet
// wird. Geraten wird nicht: erst die Bildunterschrift, dann der einzige
// kuenftige Wettkampf, erst zuletzt der naechste — und dann wird es gesagt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
const ZIEL = process.env.DATABASE_URL ?? "";
if (!ZIEL.includes("@localhost") && !ZIEL.includes("@127.0.0.1")) {
  throw new Error("Dieser Test legt Zeilen an — er laeuft nur gegen eine lokale Datenbank.");
}

const { eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { athleteProfiles, users, races } = await import("../db/schema.ts");
const { verarbeiteGpxAnhang } = await import("../lib/gpxAnhang.ts");
const { dokumentArt } = await import("../lib/telegramDatei.ts");
const { getRaces } = await import("../lib/repo.ts");

/** Eine gerade Strecke mit sanfter Steigung — genug fuer ein echtes Profil. */
function gpx(punkte = 400) {
  const zeilen = [];
  for (let i = 0; i < punkte; i++) {
    // ~0.00009 Grad Breite entsprechen rund 10 m.
    const lat = (47.3 + i * 0.00009).toFixed(6);
    const ele = (400 + i * 0.5).toFixed(1);
    zeilen.push(`<trkpt lat="${lat}" lon="8.5"><ele>${ele}</ele></trkpt>`);
  }
  return `<?xml version="1.0"?><gpx version="1.1"><trk><trkseg>${zeilen.join("")}</trkseg></trk></gpx>`;
}

const inTagen = (n) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

async function konto() {
  const [u] = await db
    .insert(users)
    .values({ email: `gpx-${Date.now()}-${Math.floor(performance.now() * 1000)}@example.invalid`, passwordHash: "x", name: "Gpx" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur", coachIntroCompleted: true });
  return u.id;
}

test("Eine GPX-Datei wird als solche erkannt", () => {
  // Der DATEINAME entscheidet: Streckendateien kommen je nach Quelle als
  // application/gpx+xml, als text/xml oder — am haeufigsten — als
  // application/octet-stream an.
  assert.equal(dokumentArt("application/octet-stream", "Zuerich-Marathon.gpx"), "gpx");
  assert.equal(dokumentArt("application/gpx+xml", "strecke"), "gpx");
  assert.equal(dokumentArt("text/xml", "STRECKE.GPX"), "gpx");
  // Und die bestehenden Zweige bleiben, wie sie waren.
  assert.equal(dokumentArt("application/pdf", "plan.pdf"), "pdf");
  assert.equal(dokumentArt("image/jpeg", "foto.jpg"), "bild");
  assert.equal(dokumentArt("text/plain", "notizen.txt"), "unbekannt");
});

test("Die Strecke landet am richtigen Wettkampf", async (t) => {
  const userId = await konto();
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });

  await t.test("ohne kuenftigen Wettkampf wird nichts hinterlegt, aber erklaert", async () => {
    const e = await verarbeiteGpxAnhang(userId, "strecke.gpx", gpx(), "");
    assert.equal(e.ok, false);
    assert.match(e.text, /kein kuenftiger Wettkampf/i);
    // Die Datei wurde trotzdem gelesen — der Athlet erfaehrt, was drin steht.
    assert.match(e.text, /km/);
  });

  await db.insert(races).values([
    { userId, name: "Gippinger Stauseelauf", date: inTagen(20), priority: "B", sport: "laufsport" },
    { userId, name: "Zuerich Marathon", date: inTagen(60), priority: "A", sport: "laufsport" },
  ]);

  await t.test("die Bildunterschrift entscheidet, wenn sie einen Namen nennt", async () => {
    const e = await verarbeiteGpxAnhang(userId, "s.gpx", gpx(), "Das ist die Strecke fuer den Zuerich Marathon");
    assert.equal(e.ok, true);
    assert.match(e.text, /Zuerich Marathon/);
    const rennen = await getRaces(userId);
    assert.ok(rennen.find((r) => r.name === "Zuerich Marathon")?.course, "die Strecke haengt nicht am Marathon");
    assert.equal(rennen.find((r) => r.name.startsWith("Gippinger"))?.course ?? null, null);
  });

  await t.test("ohne Unterschrift der naechste — und das wird ausdruecklich gesagt", async () => {
    const e = await verarbeiteGpxAnhang(userId, "s.gpx", gpx(), "");
    assert.equal(e.ok, true);
    assert.match(e.text, /Gippinger/);
    assert.match(e.text, /schick sie nochmal/i, "der Hinweis auf die Korrektur fehlt");
  });

  await t.test("das Profil traegt echte Zahlen", async () => {
    const rennen = await getRaces(userId);
    const kurs = rennen.find((r) => r.name.startsWith("Gippinger"))?.course;
    assert.ok(kurs, "kein Profil hinterlegt");
    assert.ok(kurs.distanzM > 3000, `nur ${kurs.distanzM} m`);
    assert.equal(kurs.hatHoehen, true);
    assert.ok(kurs.hmAuf > 100, `nur ${kurs.hmAuf} Hm`);
    // Die Messparameter gehoeren mit: kumulierte Hoehenmeter sind ohne Angabe
    // der Skala nicht reproduzierbar.
    assert.ok(kurs.rasterM > 0 && kurs.schwelleM > 0);
  });
});

test("Bei einem einzigen Wettkampf entfaellt der Hinweis", async (t) => {
  const userId = await konto();
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });
  await db.insert(races).values({ userId, name: "Einziger Lauf", date: inTagen(30), priority: "A", sport: "laufsport" });

  const e = await verarbeiteGpxAnhang(userId, "s.gpx", gpx(), "");
  assert.equal(e.ok, true);
  assert.equal(/schick sie nochmal/i.test(e.text), false, "es gibt gar keine Alternative — der Hinweis waere Unsinn");
});

test("Unbrauchbare Dateien enden mit einer Erklaerung, nicht im Nichts", async (t) => {
  const userId = await konto();
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });
  await db.insert(races).values({ userId, name: "Lauf", date: inTagen(30), priority: "A", sport: "laufsport" });

  for (const [was, inhalt] of [
    ["leer", ""],
    ["kein GPX", "<html><body>Hallo</body></html>"],
    ["ohne Punkte", '<?xml version="1.0"?><gpx><trk><trkseg></trkseg></trk></gpx>'],
  ]) {
    const e = await verarbeiteGpxAnhang(userId, "kaputt.gpx", inhalt, "");
    assert.equal(e.ok, false, `${was} wurde akzeptiert`);
    assert.ok(e.text.length > 20, `${was}: die Absage erklaert nichts`);
    assert.equal((await getRaces(userId))[0].course ?? null, null, `${was} hat trotzdem etwas hinterlegt`);
  }
});

test("Ein vergangener Wettkampf bekommt keine Strecke mehr", async (t) => {
  const userId = await konto();
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });
  await db.insert(races).values({ userId, name: "Letztes Jahr", date: inTagen(-30), priority: "A", sport: "laufsport" });

  const e = await verarbeiteGpxAnhang(userId, "s.gpx", gpx(), "Letztes Jahr");
  assert.equal(e.ok, false, "eine Strecke fuer ein gelaufenes Rennen ist sinnlos");
  assert.equal((await getRaces(userId))[0].course ?? null, null);
});
