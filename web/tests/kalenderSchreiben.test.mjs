// Phase 9.2 aus AUFTRAG-DATENBANK-ALS-ZENTRUM.md: der Coach kann Termine in
// den Kalender des Athleten schreiben.
//
// Den Schreibweg gab es schon, aber nur als automatischen Plan-Spiegel. Neu
// ist das freie Anlegen/Aendern/Loeschen — und damit drei Grenzen, die
// wichtiger sind als die Funktion selbst:
//
//   1. Nur im ausdruecklich gesetzten Schreibziel (der Athlet setzt es selbst).
//   2. Nur Termine, die von UNS stammen. Ein fremder Eintrag wird nie
//      angefasst — auch dann nicht, wenn das Modell seine Kennung nennt.
//   3. Nur CalDAV. Google und Microsoft haben bewusst reinen Lese-Scope.
//
// Ein Kalender ist oft geteilt. Was hier hineingeschrieben wird, sehen unter
// Umstaenden Kollegen — deshalb wird jede dieser Grenzen einzeln geprueft,
// einschliesslich des Falls, in dem NICHTS passieren darf.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  const i = zeile.indexOf("=");
  if (i < 0) continue;
  const name = zeile.slice(0, i).trim();
  if (name === "DATABASE_URL" || name === "ENCRYPTION_KEY") {
    process.env[name] = zeile.slice(i + 1).trim().replace(/^"|"$/g, "");
  }
}
const ZIEL = process.env.DATABASE_URL ?? "";
if (!ZIEL.includes("@localhost") && !ZIEL.includes("@127.0.0.1")) {
  throw new Error("Dieser Test legt Zeilen an — er laeuft nur gegen eine lokale Datenbank.");
}

const { eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { athleteProfiles, users, connections, calendars } = await import("../db/schema.ts");
const { encrypt } = await import("../lib/vault.ts");
const { executeCalendarTool } = await import("../lib/calendarTool.ts");
const { COACH_TERMIN_PRAEFIX, istCoachTermin, terminKennung } = await import("../lib/calendar/write.ts");

const SERVER = "https://caldav.example.invalid";
const KALENDER = `${SERVER}/kalender/privat`;

// ── Das Netz wird abgefangen, nicht nachgebaut ─────────────────────────────
//
// Gestubbt wird global fetch, nicht eine unserer Funktionen: so laeuft der
// ECHTE Pfad durch — Ziel-Pruefung, Basic-Auth-Header, ICS-Bau, XML-Parser.
// Was hier ankommt, ist genau das, was ein CalDAV-Server saehe.
const echtesFetch = globalThis.fetch;
let anfragen = [];
let imKalender = [];

function antwort(status, text) {
  // ECHTE Response: sicherFetch liest den Body als Stream (leseBegrenzt).
  // Eine Attrappe mit text() hat keinen body — der Parser bekaeme einen
  // leeren String, und die Verweigerungs-Tests waeren gruen, ohne je einen
  // Termin gesehen zu haben.
  return new Response(status === 204 ? null : text, { status });
}

function stubbeNetz() {
  anfragen = [];
  globalThis.fetch = async (url, init = {}) => {
    const methode = init.method ?? "GET";
    anfragen.push({ url: String(url), methode, body: init.body ?? null });
    if (methode === "REPORT") {
      const crlf = String.fromCharCode(13, 10);
      const bloecke = imKalender.map((t) =>
        [
          "BEGIN:VCALENDAR",
          "BEGIN:VEVENT",
          `UID:${t.uid}`,
          `DTSTART;VALUE=DATE:${t.tag.replace(/-/g, "")}`,
          `DTEND;VALUE=DATE:${t.tag.replace(/-/g, "")}`,
          `SUMMARY:${t.titel}`,
          "END:VEVENT",
          "END:VCALENDAR",
        ].join(crlf),
      );
      return antwort(
        207,
        `<multistatus xmlns="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">` +
          bloecke.map((ics) => `<response><propstat><prop><c:calendar-data>${ics}</c:calendar-data></prop></propstat></response>`).join("") +
          `</multistatus>`,
      );
    }
    return antwort(methode === "PUT" ? 201 : 204, "");
  };
}

function stelleNetzWiederHer() {
  globalThis.fetch = echtesFetch;
  imKalender = [];
}

async function konto({ provider = "caldav", mitZiel = true } = {}) {
  const [u] = await db
    .insert(users)
    .values({ email: `kal-${Date.now()}-${Math.floor(performance.now() * 1000)}@example.invalid`, passwordHash: "x", name: "Kal" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur", coachIntroCompleted: true });
  const [conn] = await db
    .insert(connections)
    .values({
      userId: u.id,
      provider,
      accessTokenEnc: encrypt(JSON.stringify({ serverUrl: SERVER, benutzer: "a@b.c", passwort: "geheim" })),
    })
    .returning({ id: connections.id });
  if (mitZiel) {
    await db.insert(calendars).values({
      userId: u.id,
      connectionId: conn.id,
      provider,
      externalId: KALENDER,
      name: "Privat",
      readEnabled: true,
      writeTarget: true,
    });
  }
  return u.id;
}

const inTagen = (n) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

test("Ohne Freigabe des Athleten passiert nichts", async (t) => {
  stubbeNetz();
  t.after(stelleNetzWiederHer);

  await t.test("kein Schreibkalender gesetzt", async () => {
    const userId = await konto({ mitZiel: false });
    t.after(async () => {
      await db.delete(users).where(eq(users.id, userId));
    });
    const antw = await executeCalendarTool(userId, { action: "add", titel: "Physio", datum: inTagen(2) });
    assert.match(antw, /kein Schreibkalender/i);
    assert.equal(anfragen.length, 0, "es ging trotzdem etwas ans Netz");
  });

  await t.test("Google als Ziel wird abgelehnt — dort haben wir nur Leserecht", async () => {
    const userId = await konto({ provider: "google" });
    t.after(async () => {
      await db.delete(users).where(eq(users.id, userId));
    });
    anfragen = [];
    const antw = await executeCalendarTool(userId, { action: "add", titel: "Physio", datum: inTagen(2) });
    assert.match(antw, /Apple\/iCloud und CalDAV|nicht schreiben/i);
    assert.equal(anfragen.length, 0);
  });
});

test("Anlegen schreibt genau einen Termin unter unserer Kennung", async (t) => {
  stubbeNetz();
  const userId = await konto();
  t.after(async () => {
    stelleNetzWiederHer();
    await db.delete(users).where(eq(users.id, userId));
  });

  await t.test("ganztaegig, wenn keine Uhrzeit genannt ist", async () => {
    anfragen = [];
    const tag = inTagen(3);
    const antw = await executeCalendarTool(userId, { action: "add", titel: "Physio", datum: tag });
    assert.match(antw, /eingetragen/i);
    const puts = anfragen.filter((a) => a.methode === "PUT");
    assert.equal(puts.length, 1);
    assert.ok(puts[0].url.includes(COACH_TERMIN_PRAEFIX), "die Kennung fehlt in der Adresse");
    assert.match(puts[0].body, /SUMMARY:Physio/);
    assert.match(puts[0].body, new RegExp(`DTSTART;VALUE=DATE:${tag.replace(/-/g, "")}`));
    // Ganztags-Ende ist EXKLUSIV (RFC 5545) — der Folgetag muss drinstehen.
    assert.match(puts[0].body, new RegExp(`DTEND;VALUE=DATE:${inTagen(4).replace(/-/g, "")}`));
  });

  await t.test("mit Uhrzeit, Ende eine Stunde spaeter", async () => {
    anfragen = [];
    await executeCalendarTool(userId, { action: "add", titel: "Massage", datum: inTagen(3), von: "17:00" });
    const put = anfragen.find((a) => a.methode === "PUT");
    assert.match(put.body, /DTSTART:\d{8}T170000/);
    assert.match(put.body, /DTEND:\d{8}T180000/);
  });

  await t.test("zwei Termine bekommen zwei verschiedene Kennungen", async () => {
    anfragen = [];
    await executeCalendarTool(userId, { action: "add", titel: "A", datum: inTagen(5) });
    await executeCalendarTool(userId, { action: "add", titel: "B", datum: inTagen(5) });
    const puts = anfragen.filter((a) => a.methode === "PUT");
    assert.equal(puts.length, 2);
    assert.notEqual(puts[0].url, puts[1].url, "der zweite Termin haette den ersten ueberschrieben");
  });

  await t.test("unbrauchbare Eingaben gehen gar nicht erst ans Netz", async () => {
    for (const eingabe of [
      { action: "add", datum: inTagen(2) },
      { action: "add", titel: "X", datum: "morgen" },
      { action: "add", titel: "X", datum: inTagen(2), von: "25:00" },
      { action: "add", titel: "X", datum: inTagen(2), von: "18:00", bis: "17:00" },
    ]) {
      anfragen = [];
      const antw = await executeCalendarTool(userId, eingabe);
      assert.equal(anfragen.filter((a) => a.methode === "PUT").length, 0, `"${antw}" hat trotzdem geschrieben`);
    }
  });
});

test("VERWEIGERUNG: fremde Termine bleiben unangetastet", async (t) => {
  stubbeNetz();
  const userId = await konto();
  t.after(async () => {
    stelleNetzWiederHer();
    await db.delete(users).where(eq(users.id, userId));
  });

  // Im Kalender liegen ZWEI Termine: einer vom Athleten, einer von uns. Der
  // zweite ist die Gegenprobe — ohne ihn waere der Test auch dann gruen, wenn
  // der Parser ueberhaupt nichts liefert.
  const meiner = `${COACH_TERMIN_PRAEFIX}aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee`;
  imKalender = [
    { uid: "privater-arzttermin-4711", tag: inTagen(2), titel: "Zahnarzt" },
    { uid: meiner, tag: inTagen(2), titel: "Physio" },
  ];

  await t.test("loeschen wird abgelehnt, ohne dass etwas ans Netz geht", async () => {
    anfragen = [];
    const antw = await executeCalendarTool(userId, { action: "delete", id: "privater-arzttermin-4711" });
    assert.match(antw, /habe ich nicht angelegt/i);
    assert.equal(anfragen.filter((a) => a.methode === "DELETE").length, 0, "ein fremder Termin wurde geloescht");
  });

  await t.test("aendern ebenso", async () => {
    anfragen = [];
    const antw = await executeCalendarTool(userId, {
      action: "update",
      id: "privater-arzttermin-4711",
      titel: "Umbenannt",
    });
    assert.match(antw, /habe ich nicht angelegt/i);
    assert.equal(anfragen.filter((a) => a.methode === "PUT").length, 0, "ein fremder Termin wurde ueberschrieben");
  });

  await t.test("die Liste zeigt unseren, nicht seinen", async () => {
    const antw = await executeCalendarTool(userId, { action: "list" });
    assert.ok(antw.includes("Physio"), "der Parser hat gar nichts gelesen — der Test waere wertlos");
    assert.equal(antw.includes("Zahnarzt"), false, "ein fremder Termin steht in unserer Liste");
  });
});

test("Eigene Termine sind aenderbar und loeschbar", async (t) => {
  stubbeNetz();
  const userId = await konto();
  t.after(async () => {
    stelleNetzWiederHer();
    await db.delete(users).where(eq(users.id, userId));
  });

  const uid = `${COACH_TERMIN_PRAEFIX}11111111-2222-3333-4444-555555555555`;
  imKalender = [{ uid, tag: inTagen(2), titel: "Physio" }];

  await t.test("die Liste zeigt ihn mit Kennung", async () => {
    const antw = await executeCalendarTool(userId, { action: "list" });
    assert.ok(antw.includes(uid));
    assert.ok(antw.includes("Physio"));
  });

  await t.test("aendern schreibt auf DIESELBE Kennung", async () => {
    anfragen = [];
    await executeCalendarTool(userId, { action: "update", id: uid, titel: "Physio verschoben", datum: inTagen(4) });
    const put = anfragen.find((a) => a.methode === "PUT");
    assert.ok(put.url.includes(encodeURIComponent(uid)), "es wurde ein zweiter Termin angelegt statt geaendert");
    assert.match(put.body, /SUMMARY:Physio verschoben/);
  });

  await t.test("loeschen trifft genau ihn", async () => {
    anfragen = [];
    const antw = await executeCalendarTool(userId, { action: "delete", id: uid });
    assert.match(antw, /geloescht/i);
    const del = anfragen.find((a) => a.methode === "DELETE");
    assert.ok(del.url.includes(encodeURIComponent(uid)));
  });
});

test("Der Plan-Spiegel und die freien Termine kommen sich nicht in die Quere", () => {
  // Die Kennung des Spiegels ist "aicoach-" + HEX. Hex enthaelt kein "t" —
  // eine Kollision mit "aicoach-t-" ist damit ausgeschlossen, und der
  // naechste Spiegellauf loescht keinen frei angelegten Termin weg.
  for (const tag of ["2026-01-01", "2026-08-25", "2026-12-31"]) {
    for (const slot of [null, "am", "pm"]) {
      const k = terminKennung("11111111-1111-1111-1111-111111111111", tag, slot);
      assert.equal(istCoachTermin(k), false, `${k} wuerde als Coach-Termin gelten`);
    }
  }
  assert.equal(istCoachTermin(`${COACH_TERMIN_PRAEFIX}abc`), true);
});
