// Probezeit — die eine Quelle der Wahrheit fuer "Tag X von 30" (Punkte 3-5
// der Datenmodell-Session, 07.09.2026).
//
// ── WAS AUF DEM SPIEL STEHT ────────────────────────────────────────────────
// setup_completed_at wurde beim Abschluss gesetzt und nirgends gelesen. D3a
// (nach Tag 30: Modellaufrufe aus, Sync 14 Tage weiter, Lesen bleibt) und D4a
// (Restlaufzeit ab Tag 23) standen als Entscheidung fest, nicht im Code.
//
// Die wichtigste Zusage hier ist die NEGATIVE: ohne COACH_PROBEZEIT_AKTIV=1
// darf NICHTS wirken — die vier Bestandskonten tragen ihr Anmeldedatum als
// Anker und waeren laengst "abgelaufen". Ein Schalter, der versehentlich
// greift, sperrt sie alle in einem Deploy aus.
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
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
delete process.env.COACH_PROBEZEIT_AKTIV;

const {
  PROBEZEIT_TAGE,
  HINWEIS_AB_TAG,
  SYNC_NACHLAUF_TAGE,
  PROBEZEIT_SPERRTEXT,
  probezeitLage,
  probezeitAktiv,
  modellRuht,
  syncRuht,
  hinweisAnzeigen,
  probezeitText,
  probezeitFuer,
  probezeitSperre,
  syncRuhtFuer,
  probezeitCacheLeeren,
} = await import("../lib/probezeit.ts");

const ohne = (p) =>
  readFileSync(new URL(p, import.meta.url), "utf8")
    .split("\n")
    .filter((l) => !l.trimStart().startsWith("//") && !l.trimStart().startsWith("*"))
    .join("\n");

const AN = { COACH_PROBEZEIT_AKTIV: "1" };
const AUS = {};

// Abschluss am 1. September, 09:00 Zuerich.
const ANKER = { setupCompletedAt: new Date("2026-09-01T07:00:00Z"), timezone: "Europe/Zurich" };
const tag = (n) => {
  const d = new Date(Date.UTC(2026, 8, 1 + (n - 1)));
  return d.toISOString().slice(0, 10);
};

test("die Lage — Kalendertage in der Zone des Athleten", async (t) => {
  await t.test("Konstanten wie beschlossen (E5, D3a, D4a)", () => {
    assert.equal(PROBEZEIT_TAGE, 30);
    assert.equal(HINWEIS_AB_TAG, 23);
    assert.equal(SYNC_NACHLAUF_TAGE, 14);
  });

  await t.test("Tag 1 ist der Tag des Abschlusses, Tag 22 ohne Hinweis", () => {
    const l1 = probezeitLage({ ...ANKER, heute: tag(1) });
    assert.equal(l1.status, "laeuft");
    assert.equal(l1.tag, 1);
    assert.equal(l1.verbleibend, 29);
    assert.equal(l1.hinweis, false);
    assert.equal(l1.endetAm, tag(30));
    assert.equal(probezeitLage({ ...ANKER, heute: tag(22) }).hinweis, false);
  });

  await t.test("ab Tag 23 der Hinweis mit 'noch 7 Tage', am letzten Tag 0", () => {
    const l23 = probezeitLage({ ...ANKER, heute: tag(23) });
    assert.equal(l23.status, "laeuft");
    assert.equal(l23.hinweis, true);
    assert.equal(l23.verbleibend, 7);
    assert.match(probezeitText(l23), /Noch 7 Tage Probezeit \(Tag 23 von 30\)/);
    const l30 = probezeitLage({ ...ANKER, heute: tag(30) });
    assert.equal(l30.status, "laeuft");
    assert.equal(l30.verbleibend, 0);
    assert.match(probezeitText(l30), /letzte Tag/);
  });

  await t.test("Tag 31 ist abgelaufen, der Sync laeuft noch 14 Tage", () => {
    const l31 = probezeitLage({ ...ANKER, heute: tag(31) });
    assert.equal(l31.status, "abgelaufen");
    assert.equal(l31.seitTagen, 1);
    assert.equal(l31.syncLaeuft, true);
    assert.equal(l31.syncBis, tag(44));
    assert.equal(probezeitLage({ ...ANKER, heute: tag(44) }).syncLaeuft, true, "Tag 44 ist der letzte Sync-Tag");
    const l45 = probezeitLage({ ...ANKER, heute: tag(45) });
    assert.equal(l45.status, "abgelaufen");
    assert.equal(l45.syncLaeuft, false);
    assert.match(probezeitText(l45), /der Sync ruht/);
    assert.match(probezeitText(l31), /Sync laeuft noch bis/);
  });

  await t.test("ohne Abschluss laufen keine Probetage; ein Abo hat keine", () => {
    assert.equal(probezeitLage({ setupCompletedAt: null, heute: tag(5) }).status, "keine-einrichtung");
    assert.equal(probezeitLage({ setupCompletedAt: "kein datum", heute: tag(5) }).status, "keine-einrichtung");
    assert.equal(probezeitLage({ ...ANKER, heute: tag(40), aboAktiv: true }).status, "abo");
  });

  await t.test("die Zeitzone entscheidet ueber Tag 1 — nicht UTC", () => {
    // 22:30 UTC am 1.9. ist in Zuerich schon der 2.9.
    const spaet = new Date("2026-09-01T22:30:00Z");
    assert.equal(probezeitLage({ setupCompletedAt: spaet, timezone: "Europe/Zurich", heute: "2026-09-02" }).tag, 1);
    assert.equal(probezeitLage({ setupCompletedAt: spaet, timezone: "UTC", heute: "2026-09-02" }).tag, 2);
  });

  await t.test("ein Abschluss in der Zukunft (Uhr-Schiefstand) ist Tag 1, nicht Tag 0", () => {
    assert.equal(probezeitLage({ ...ANKER, heute: "2026-08-30" }).tag, 1);
  });

  await t.test("ISO-Strings aus der Datenbank werden wie Date gelesen", () => {
    assert.equal(probezeitLage({ setupCompletedAt: "2026-09-01T07:00:00.000Z", timezone: "Europe/Zurich", heute: tag(10) }).tag, 10);
  });
});

test("ohne Schalter wirkt NICHTS — auch nicht bei 'abgelaufen'", async (t) => {
  const abgelaufen = probezeitLage({ ...ANKER, heute: tag(60) });
  const kurzVorEnde = probezeitLage({ ...ANKER, heute: tag(25) });
  await t.test("Schalter aus", () => {
    assert.equal(probezeitAktiv(AUS), false);
    assert.equal(modellRuht(abgelaufen, AUS), false);
    assert.equal(syncRuht(abgelaufen, AUS), false);
    assert.equal(hinweisAnzeigen(abgelaufen, AUS), false);
    assert.equal(hinweisAnzeigen(kurzVorEnde, AUS), false);
  });
  await t.test("Schalter an", () => {
    assert.equal(probezeitAktiv(AN), true);
    assert.equal(modellRuht(abgelaufen, AN), true);
    assert.equal(syncRuht(abgelaufen, AN), true);
    assert.equal(syncRuht(probezeitLage({ ...ANKER, heute: tag(35) }), AN), false, "im Nachlauf laeuft der Sync");
    assert.equal(hinweisAnzeigen(abgelaufen, AN), true);
    assert.equal(hinweisAnzeigen(kurzVorEnde, AN), true);
    assert.equal(hinweisAnzeigen(probezeitLage({ ...ANKER, heute: tag(10) }), AN), false);
    assert.equal(modellRuht(probezeitLage({ ...ANKER, heute: tag(30) }), AN), false, "am letzten Tag laeuft alles");
  });
  await t.test("nur der Wert '1' schaltet ein", () => {
    assert.equal(probezeitAktiv({ COACH_PROBEZEIT_AKTIV: "true" }), false);
    assert.equal(probezeitAktiv({ COACH_PROBEZEIT_AKTIV: "0" }), false);
  });
});

// ── Die Gates ueber die echten Funktionen und die echte Datenbank ─────────

const { db } = await import("../db/index.ts");
const { users, athleteProfiles } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { darfChatten, darfProaktiv } = await import("../lib/budget.ts");

const vorTagen = (n) => new Date(Date.now() - n * 86_400_000);

async function konto(setupVorTagen) {
  const [u] = await db
    .insert(users)
    .values({ email: `probe-${randomUUID()}@test.local`, name: "Probe" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({
    userId: u.id,
    sport: "laufsport",
    level: "amateur",
    coachIntroCompleted: true,
    timezone: "Europe/Zurich",
    setupCompletedAt: setupVorTagen == null ? null : vorTagen(setupVorTagen),
  });
  return u.id;
}

test("die Gates: Chat, proaktiv, Sync — mit und ohne Schalter", async (t) => {
  const laengstVorbei = await konto(60);
  const imNachlauf = await konto(35);
  const mittendrin = await konto(10);
  const ohneEinrichtung = await konto(null);
  t.after(async () => {
    for (const uid of [laengstVorbei, imNachlauf, mittendrin, ohneEinrichtung]) {
      await db.delete(users).where(eq(users.id, uid));
    }
    delete process.env.COACH_PROBEZEIT_AKTIV;
    probezeitCacheLeeren();
  });

  await t.test("Schalter aus: alles erlaubt, keine Abfrage noetig", async () => {
    delete process.env.COACH_PROBEZEIT_AKTIV;
    probezeitCacheLeeren();
    assert.equal(await probezeitFuer(laengstVorbei), null, "ohne Schalter gibt es keine Lage — und keine Abfrage");
    assert.equal((await darfChatten(laengstVorbei)).erlaubt, true);
    assert.equal((await darfProaktiv(laengstVorbei, "briefing")).erlaubt, true);
    assert.equal(await syncRuhtFuer(laengstVorbei), false);
  });

  process.env.COACH_PROBEZEIT_AKTIV = "1";
  probezeitCacheLeeren();

  await t.test("Schalter an, 60 Tage vorbei: Chat und proaktiv gesperrt, Sync ruht", async () => {
    const chat = await darfChatten(laengstVorbei);
    assert.equal(chat.erlaubt, false);
    assert.equal(chat.nachricht, PROBEZEIT_SPERRTEXT);
    const pro = await darfProaktiv(laengstVorbei, "briefing");
    assert.equal(pro.erlaubt, false);
    assert.match(pro.nachricht, /Probezeit abgelaufen — briefing/);
    assert.equal(await syncRuhtFuer(laengstVorbei), true);
    assert.equal((await probezeitSperre(laengstVorbei))?.status, "abgelaufen");
  });

  await t.test("der Gesundheitsalarm bleibt erlaubt — Schweigen kann schaden", async () => {
    assert.equal((await darfProaktiv(laengstVorbei, "alert")).erlaubt, true);
  });

  await t.test("35 Tage: Modell gesperrt, Sync laeuft noch (D3a: 14 Tage Nachlauf)", async () => {
    assert.equal((await darfChatten(imNachlauf)).erlaubt, false);
    assert.equal(await syncRuhtFuer(imNachlauf), false);
  });

  await t.test("Tag 10: alles erlaubt", async () => {
    assert.equal((await darfChatten(mittendrin)).erlaubt, true);
    assert.equal((await darfProaktiv(mittendrin, "briefing")).erlaubt, true);
    assert.equal(await syncRuhtFuer(mittendrin), false);
    assert.equal((await probezeitFuer(mittendrin))?.status, "laeuft");
  });

  await t.test("ohne Abschluss laufen keine Probetage — nichts gesperrt", async () => {
    assert.equal((await darfChatten(ohneEinrichtung)).erlaubt, true);
    assert.equal((await probezeitFuer(ohneEinrichtung))?.status, "keine-einrichtung");
  });

  await t.test("ein unbekanntes Konto sperrt nichts", async () => {
    assert.equal(await probezeitFuer(randomUUID()), null);
  });
});

test("Verdrahtung (Waechter)", async (t) => {
  await t.test("beide Budget-Gates fragen die Probezeit — VOR der Budget-Entscheidung", () => {
    const b = ohne("../lib/budget.ts");
    assert.equal((b.match(/await probezeitSperre\(userId\)/g) ?? []).length, 2, "darfChatten und darfProaktiv");
    const geschuetzt = b.indexOf("if (istGeschuetzt(label)) return");
    const sperre = b.indexOf("await probezeitSperre(userId)", geschuetzt);
    assert.ok(geschuetzt >= 0 && sperre > geschuetzt, "der geschuetzte Alarm muss VOR der Probezeit-Sperre stehen");
  });
  await t.test("der Hintergrund-Sync fragt die Probezeit als Erstes", () => {
    const s = ohne("../lib/sync.ts");
    const kopf = s.indexOf("): Promise<SyncAllResult> {");
    const ruht = s.indexOf("await syncRuhtFuer(userId)", kopf);
    const verbindungen = s.indexOf("await getConnections(userId)", kopf);
    assert.ok(kopf >= 0 && ruht > kopf && ruht < verbindungen, "syncRuhtFuer steht nicht vor dem Laden der Verbindungen");
  });
  await t.test("das Dashboard zeigt die Restlaufzeit nur ueber hinweisAnzeigen", () => {
    const p = ohne("../app/page.tsx");
    assert.match(p, /hinweisAnzeigen\(probezeit\)/);
    assert.match(p, /probezeitText\(probezeit\)/);
  });
  await t.test("/admin zeigt die Lage und nennt den Schalterzustand", () => {
    const a = ohne("../app/admin/page.tsx");
    assert.match(a, /probezeitText\(pz\)/);
    assert.match(a, /probezeitAktiv\(\)/);
  });
  await t.test("DEPLOYMENT.md kennt den Schalter", () => {
    assert.match(readFileSync(new URL("../../DEPLOYMENT.md", import.meta.url), "utf8"), /COACH_PROBEZEIT_AKTIV/);
  });
});
