// Einladungen mit 15 Tagen und der Spezialcode (28.11.2026, Fynn: „im moment
// bekommen beide parteien 30 tage. das auf 15 tage kürzen. zusätzlich nur für
// kjetil: … wenn er jemand bringen kann und diese person dann auch ein abo
// abschliesst, bekommt er 30 tage und die andere person normal 15. er soll ein
// spezialcode erhalten: kjetil_250“).
//
// Die Regeln, die über Probetage und Geld entscheiden, werden AUSGEFÜHRT,
// gegen die lokale Datenbank: Registrierung, Einlösen, Auszahlung samt
// Jahresdeckel, Beenden.
import { test, after } from "node:test";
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
// Ohne Stripe parkt die Auszahlung das Guthaben — genau das wird hier gemessen.
delete process.env.STRIPE_SECRET_KEY;

// Alle Importe vor dem ersten Test (Import-Wettlauf mit DB-Tests).
const E = await import("../lib/empfehlungen.ts");
const I = await import("../lib/invites.ts");
const { pruefeCode } = await import("../lib/codeEinloesen.ts");
const { PREISE, LEERES_ABO } = await import("../lib/abo.ts");
const { db } = await import("../db/index.ts");
const { users, athleteProfiles, inviteCodes, empfehlungen, marketingZahlungen } = await import("../db/schema.ts");
const { eq, inArray } = await import("drizzle-orm");

const TAG = 86_400_000;
const angelegt = { konten: [], codes: [], zahlungen: [] };

async function konto(abo = {}) {
  const [u] = await db.insert(users).values({ email: `spezial-${randomUUID()}@example.invalid`, name: "Kjetil Test" }).returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, ...abo });
  angelegt.konten.push(u.id);
  return u.id;
}
const zahlt = () => ({ aboStatus: "active", aboBis: new Date(Date.now() + 20 * TAG) });
const profil = async (id) => (await db.select().from(athleteProfiles).where(eq(athleteProfiles.userId, id)))[0];
const empfehlungVon = async (geworbenerId) =>
  (await db.select().from(empfehlungen).where(eq(empfehlungen.geworbenerId, geworbenerId)))[0];
/** Ein eigener Code je Lauf: gleichzeitige Läufe kommen sich nicht in die Quere. */
const eigenerCode = () => `kjetil_${randomUUID().replace(/-/g, "").slice(0, 10)}`;

after(async () => {
  if (angelegt.zahlungen.length > 0) await db.delete(marketingZahlungen).where(inArray(marketingZahlungen.id, angelegt.zahlungen));
  const codes = angelegt.codes.map((c) => I.normalisiereCode(c));
  if (codes.length > 0) {
    await db.delete(empfehlungen).where(inArray(empfehlungen.code, codes));
    await db.delete(inviteCodes).where(inArray(inviteCodes.code, codes));
  }
  if (angelegt.konten.length > 0) {
    await db.delete(empfehlungen).where(inArray(empfehlungen.werberId, angelegt.konten));
    await db.delete(users).where(inArray(users.id, angelegt.konten));
  }
});

// ── DIE ZAHLEN ─────────────────────────────────────────────────────────────

test("15 Tage für beide Seiten, 30 für den Werber eines Spezialcodes — als Teil des Monatspreises", () => {
  assert.equal(E.BONUS_TAGE, 15);
  assert.equal(E.WERBER_TAGE, 15);
  assert.equal(E.SPEZIAL_WERBER_TAGE, 30);
  assert.equal(PREISE.monat.chf, 29, "der Preis hat sich geändert — die Beträge unten folgen ihm");
  assert.equal(E.BELOHNUNG_RAPPEN, 1450, "15 Tage sind ein halber Monatspreis");
  assert.equal(E.SPEZIAL_BELOHNUNG_RAPPEN, 2900, "30 Tage sind ein ganzer");
  assert.equal(E.belohnungRappen(30), PREISE.monat.chf * 100);
  assert.equal(E.chfText(1450), "14.50");
  assert.equal(E.chfText(2900), "29");
  // Die Invariante: nie mehr ausschütten, als die Zahlung bringt, die es auslöst.
  assert.ok(E.SPEZIAL_BELOHNUNG_RAPPEN <= PREISE.monat.chf * 100);
});

// ── EINE GEWÖHNLICHE EINLADUNG ─────────────────────────────────────────────

test("Einladung eines zahlenden Werbers: keine Probetage mehr, 15 Tage nach der ersten Zahlung, gespeichert sind 14.50 CHF Prämie", async () => {
  const werber = await konto(zahlt());
  const code = await I.erzeugeEinladung(werber, "Test", "empfehlung");
  angelegt.codes.push(code);
  const geworben = await konto();
  const r = await E.verarbeiteRegistrierung({ code, art: "empfehlung", werberId: werber, geworbenerId: geworben });
  assert.equal(r.vermerkt, true);
  assert.equal((await profil(geworben)).probezeitBonusTage, 0, "die Probezeit bleibt 14 (Fynn, 28.11.2026: erst beim Abo)");
  assert.deepEqual(await E.einladungsTage(geworben), { tage: 15, werberName: "Kjetil Test" });
  assert.equal((await empfehlungVon(geworben)).betragRappen, 1450);
});

test("Einladung eines Werbers ohne Abo: keine Tage — die Ketten-Sperre bleibt; eine Testphase NACH echter Zahlung zählt als zahlend", async () => {
  const werber = await konto();
  const code = await I.erzeugeEinladung(werber, "Test", "empfehlung");
  angelegt.codes.push(code);
  const geworben = await konto();
  await E.verarbeiteRegistrierung({ code, art: "empfehlung", werberId: werber, geworbenerId: geworben });
  assert.equal((await E.einladungsTage(geworben)).tage, 0);
  // In der Testphase ohne je bezahlt zu haben: weiter nichts.
  await db.update(athleteProfiles).set({ aboStatus: "trialing", aboBis: new Date(Date.now() + 10 * TAG) }).where(eq(athleteProfiles.userId, werber));
  assert.equal((await E.einladungsTage(geworben)).tage, 0, "eine Testphase vor der ersten Zahlung zählt nicht");
  // Dieselbe Testphase nach echtem Geld (seine eigenen Einladungstage oder eine Pause): zahlend.
  const id = `in_test_${randomUUID()}`;
  await db.insert(marketingZahlungen).values({ id, zahlerId: werber, kanal: "empfehlung", art: "erst", plan: "monat", betragRappen: 2900, waehrung: "chf", bezahltAm: new Date() });
  angelegt.zahlungen.push(id);
  assert.equal((await E.einladungsTage(geworben)).tage, 15);
});

test("nach der ersten Zahlung rückt die nächste um 15 Tage nach hinten — einmal, nie bei Kündigung oder Pause, nie kürzer", async () => {
  const jetzt = new Date();
  const werber = await konto(zahlt());
  const code = await I.erzeugeEinladung(werber, "Test", "empfehlung");
  angelegt.codes.push(code);
  const geworben = await konto();
  await E.verarbeiteRegistrierung({ code, art: "empfehlung", werberId: werber, geworbenerId: geworben });
  const aufrufe = [];
  const verschiebe = async (p) => {
    aufrufe.push(p);
  };
  const periodenEnde = new Date(jetzt.getTime() + 30 * TAG);
  const abo = { ...LEERES_ABO, status: "active", bis: periodenEnde, plan: "monat", subscriptionId: "sub_test", customerId: "cus_test" };

  // Vor der ersten Zahlung (Empfehlung offen): nichts.
  assert.match(await E.gewaehreEinladungsTage(geworben, abo, false, jetzt, verschiebe), /keine/);
  await E.merkeErsteZahlung(geworben, jetzt);
  assert.match(await E.gewaehreEinladungsTage(geworben, abo, false, jetzt, verschiebe), /15 Einladungstage angehängt/);
  assert.equal(aufrufe.length, 1);
  assert.equal(aufrufe[0].subscriptionId, "sub_test");
  assert.equal(aufrufe[0].tage, 15);
  assert.equal(aufrufe[0].neuerZahltag.toISOString(), new Date(periodenEnde.getTime() + 15 * TAG).toISOString(), "45 statt 30 Tage bis zur nächsten Zahlung");

  // Schon angehängt (Metadatum), gekündigt, Pause, ein Periodenende, das keine frisch bezahlte Periode ist: nichts.
  assert.match(await E.gewaehreEinladungsTage(geworben, abo, true, jetzt, verschiebe), /schon/);
  assert.match(await E.gewaehreEinladungsTage(geworben, { ...abo, kuendigt: true }, false, jetzt, verschiebe), /gekündigt/);
  const pause = { ...abo, status: "trialing", pauseAb: new Date(jetzt.getTime() + 5 * TAG), pauseBis: new Date(jetzt.getTime() + 20 * TAG) };
  assert.match(await E.gewaehreEinladungsTage(geworben, pause, false, jetzt, verschiebe), /Pause/);
  assert.match(await E.gewaehreEinladungsTage(geworben, { ...abo, bis: new Date(jetzt.getTime() + 3 * TAG) }, false, jetzt, verschiebe), /Periodenende/, "nie die bezahlte Zeit kürzen");
  // Eine spätere Verlängerung (die erste Zahlung liegt Wochen zurück): nichts.
  const spaeter = new Date(jetzt.getTime() + 31 * TAG);
  assert.match(await E.gewaehreEinladungsTage(geworben, { ...abo, bis: new Date(spaeter.getTime() + 30 * TAG) }, false, spaeter, verschiebe), /keine/);
  assert.equal(aufrufe.length, 1, "nur einmal verschoben");
});

test("keine Einladungstage zu Probetagen aus der Registrierung (bis zum 28.11.2026) und ohne Einladung", async () => {
  const werber = await konto(zahlt());
  const alt = await konto({ probezeitBonusTage: 15 });
  const code = await I.erzeugeEinladung(werber, "Test", "empfehlung");
  angelegt.codes.push(code);
  await E.verarbeiteRegistrierung({ code, art: "empfehlung", werberId: werber, geworbenerId: alt });
  assert.equal((await E.einladungsTage(alt)).tage, 0, "wer die Tage schon als Probetage bekam");
  assert.equal((await E.einladungsTage(await konto())).tage, 0, "ohne Einladung");
});

// ── DER SPEZIALCODE ────────────────────────────────────────────────────────

test("Spezialcode: so gespeichert, wie jedes Feld ihn liest — kjetil_250 wird KJETIL250", async () => {
  const kjetil = await konto();
  const eingabe = eigenerCode();
  angelegt.codes.push(eingabe);
  const r = await I.legeSpezialcodeAn(eingabe, kjetil, "Spezialcode von Kjetil");
  assert.deepEqual(r, { ok: true, code: I.normalisiereCode(eingabe) });
  assert.match(r.code, /^KJETIL[A-Z0-9]+$/);
  const [zeile] = await db.select().from(inviteCodes).where(eq(inviteCodes.code, r.code));
  assert.equal(zeile.art, I.SPEZIAL_ART);
  assert.equal(zeile.createdBy, kjetil, "der Code gehört Kjetil, nicht dem Betreiber");
  assert.equal(zeile.usedAt, null);

  // Zweimal derselbe Code, ein Aktionscode, zu kurz: abgelehnt mit Grund.
  assert.equal((await I.legeSpezialcodeAn(eingabe.toUpperCase(), kjetil, "")).ok, false);
  assert.match((await I.legeSpezialcodeAn("chlauslauf", kjetil, "")).fehler, /Aktionscode/);
  assert.match((await I.legeSpezialcodeAn("k_1", kjetil, "")).fehler, /4 bis 40/);
});

test("Spezialcode gilt mehrfach: zwei Registrierungen, beide mit 15 Tagen nach der ersten Zahlung, auch wenn Kjetil selbst nicht zahlt", async () => {
  const kjetil = await konto(); // kein Abo — beim Spezialcode egal
  const eingabe = eigenerCode();
  angelegt.codes.push(eingabe);
  const { code } = await I.legeSpezialcodeAn(eingabe, kjetil, "Spezialcode von Kjetil");

  for (const getippt of [eingabe, eingabe.toUpperCase().replace("_", " ")]) {
    const geprueft = await pruefeCode(getippt);
    assert.equal(geprueft.art, "einladung", `${getippt} wurde nicht als Einladung erkannt`);
    assert.equal(geprueft.daten.art, I.SPEZIAL_ART);
    assert.equal(geprueft.daten.createdBy, kjetil);
    const geworben = await konto();
    await I.merkeEinloeser(getippt, geworben);
    const r = await E.verarbeiteRegistrierung({ code: geprueft.daten.code, art: geprueft.daten.art, werberId: kjetil, geworbenerId: geworben });
    assert.equal(r.vermerkt, true);
    assert.equal((await profil(geworben)).probezeitBonusTage, 0, "keine Probetage — die Tage kommen nach der ersten Zahlung");
    assert.equal((await E.einladungsTage(geworben)).tage, 15, "die andere Person bekommt normal 15");
    const e = await empfehlungVon(geworben);
    assert.equal(e.werberId, kjetil);
    assert.equal(e.code, code);
    assert.equal(e.betragRappen, 2900, "Kjetil bekommt 30 Tage, einen ganzen Monatspreis");
  }
  // Nichts verbraucht, niemand eingetragen: der Code bleibt offen.
  const [zeile] = await db.select().from(inviteCodes).where(eq(inviteCodes.code, code));
  assert.equal(zeile.usedAt, null);
  assert.equal(zeile.usedBy, null);

  const stand = (await E.spezialcodeStand(kjetil)).find((s) => s.code === code);
  assert.equal(stand.anmeldungen, 2);
  assert.equal(stand.bezahlt, 0);
  assert.equal(stand.aktiv, true);
  assert.deepEqual((await E.uebersicht(kjetil)).spezialcodes.map((s) => s.code), [code]);
});

test("Beenden: keine neue Registrierung mehr, zurückziehen geht nie, und eine gescheiterte Registrierung holt ihn nicht zurück", async () => {
  const kjetil = await konto();
  const eingabe = eigenerCode();
  angelegt.codes.push(eingabe);
  const { code } = await I.legeSpezialcodeAn(eingabe, kjetil, "");

  assert.equal(await I.widerrufeEinladung(code), false, "ein Spezialcode wird beendet, nicht gelöscht");
  assert.ok(await I.loeseEinladungEin(eingabe));
  assert.equal(await I.beendeSpezialcode(eingabe), true);
  assert.equal(await I.beendeSpezialcode(eingabe), false, "schon beendet");
  assert.equal(await I.loeseEinladungEin(eingabe), null);
  assert.equal((await pruefeCode(eingabe)).art, "ungueltig");
  // Eine Registrierung, die den Code vor dem Beenden geprüft hat und danach scheitert:
  await I.gibEinladungZurueck(eingabe);
  assert.equal(await I.loeseEinladungEin(eingabe), null, "der beendete Code ist wieder offen");
  assert.equal((await E.spezialcodeStand()).find((s) => s.code === code)?.aktiv, false);
  assert.deepEqual((await E.uebersicht(kjetil)).spezialcodes, [], "auf /abo steht kein beendeter Code");
});

test("ein Spezialcode, dessen Konto gelöscht ist, gilt nicht mehr — niemand bekäme die Empfehlung", async () => {
  const kjetil = await konto();
  const eingabe = eigenerCode();
  angelegt.codes.push(eingabe);
  await I.legeSpezialcodeAn(eingabe, kjetil, "");
  await db.delete(users).where(eq(users.id, kjetil));
  assert.equal(await I.loeseEinladungEin(eingabe), null);
});

// ── DIE AUSZAHLUNG ─────────────────────────────────────────────────────────

test("Auszahlung: der Spezialcode hat keinen Jahresdeckel und zählt nicht gegen den der gewöhnlichen Einladungen", async () => {
  const jetzt = new Date();
  const kjetil = await konto(); // ohne Abo: die Prämie wird als Guthaben geparkt
  const eingabe = eigenerCode();
  angelegt.codes.push(eingabe);
  const { code } = await I.legeSpezialcodeAn(eingabe, kjetil, "");
  const normal = `NORMAL${randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase()}`;
  angelegt.codes.push(normal);

  // Fünf gewöhnliche Prämien im letzten Jahr: der Deckel ist voll.
  for (let i = 0; i < E.MAX_BELOHNUNGEN_PRO_JAHR; i++) {
    await db.insert(empfehlungen).values({
      werberId: kjetil,
      geworbenerId: null,
      code: normal,
      status: "ausgeschuettet",
      betragRappen: E.BELOHNUNG_RAPPEN,
      ausgeschuettetAm: new Date(jetzt.getTime() - 10 * TAG),
    });
  }
  const faellig = { status: "faellig", ersteZahlungAm: new Date(jetzt.getTime() - 31 * TAG), faelligAm: new Date(jetzt.getTime() - TAG) };
  // Sechs zahlende Geworbene über den Spezialcode — mehr als der Deckel.
  const ueberSpezial = [];
  for (let i = 0; i < E.MAX_BELOHNUNGEN_PRO_JAHR + 1; i++) {
    // Der erste steckt in seinen Einladungstagen: bezahlt, Abo auf "trialing" — er zählt.
    const g = await konto(i === 0 ? { aboStatus: "trialing", aboBis: new Date(Date.now() + 10 * TAG) } : zahlt());
    ueberSpezial.push(g);
    await db.insert(empfehlungen).values({ werberId: kjetil, geworbenerId: g, code, betragRappen: E.SPEZIAL_BELOHNUNG_RAPPEN, ...faellig });
  }
  // Und eine gewöhnliche Einladung, die jetzt fällig wird: sie stösst an den Deckel.
  const ueberNormal = await konto(zahlt());
  await db.insert(empfehlungen).values({ werberId: kjetil, geworbenerId: ueberNormal, code: normal, betragRappen: E.BELOHNUNG_RAPPEN, ...faellig });

  await E.schuetteFaelligeAus(jetzt);

  for (const g of ueberSpezial) {
    const e = await empfehlungVon(g);
    assert.equal(e.status, "ausgeschuettet", `Spezialcode-Prämie abgelehnt: ${e.grund}`);
  }
  const n = await empfehlungVon(ueberNormal);
  assert.equal(n.status, "abgelehnt");
  assert.match(n.grund, /Obergrenze/);
  assert.equal(
    (await profil(kjetil)).empfehlungsGuthabenRappen,
    (E.MAX_BELOHNUNGEN_PRO_JAHR + 1) * E.SPEZIAL_BELOHNUNG_RAPPEN,
    "sechsmal 30 Tage als Guthaben, verrechnet, sobald Kjetil ein Abo hat",
  );
  const stand = (await E.spezialcodeStand()).find((s) => s.code === code);
  assert.equal(stand.anmeldungen, E.MAX_BELOHNUNGEN_PRO_JAHR + 1);
  assert.equal(stand.bezahlt, E.MAX_BELOHNUNGEN_PRO_JAHR + 1);
  assert.equal(stand.gutgeschrieben, E.MAX_BELOHNUNGEN_PRO_JAHR + 1);
  // /abo zählt bei den gewöhnlichen Einladungen nur sie.
  const u = await E.uebersicht(kjetil);
  assert.equal(u.ausgeschuettet, E.MAX_BELOHNUNGEN_PRO_JAHR);
});

// ── DIE VERDRAHTUNG ────────────────────────────────────────────────────────

const quelle = (pfad) => readFileSync(new URL(`../${pfad}`, import.meta.url), "utf8");

test("/admin legt Spezialcodes an und beendet sie, /abo zeigt sie dem Konto", () => {
  const admin = quelle("app/admin/page.tsx");
  assert.match(admin, /action=\{erzeugeSpezialcodeAction\}/);
  assert.match(admin, /action=\{beendeSpezialcodeAction\}/);
  assert.match(admin, /e\.art !== SPEZIAL_ART/, "Spezialcodes stünden sonst bei den einmaligen Codes, mit „zurückziehen“");
  const aktionen = quelle("lib/adminActions.ts");
  for (const name of ["erzeugeSpezialcodeAction", "beendeSpezialcodeAction"]) {
    const i = aktionen.indexOf(`export async function ${name}`);
    assert.ok(i > 0, `${name} fehlt`);
    assert.match(aktionen.slice(i, i + 300), /await requireAdmin\(\)/, `${name} prüft nicht, ob ein Admin fragt`);
  }
  const abo = quelle("app/abo/page.tsx");
  assert.match(abo, /<SpezialcodeBlock codes=\{empfehlung\.spezialcodes\}/);
});

test("erst zahlen, dann 45 Tage: die Kasse rechnet nur Resttage, der Webhook hängt die Tage an, /abo nennt sie", () => {
  const kasse = quelle("lib/aboActions.ts");
  assert.match(kasse, /const trialTage = testphaseTage\(lage\);/);
  assert.doesNotMatch(kasse, /await (einladungsTage|gewaehreEinladungsTage)\(/, "die Tage einer Einladung gehören nicht an die Kasse");
  assert.match(quelle("app/api/webhooks/stripe/route.ts"), /gewaehreEinladungsTage: \(userId, abo, schonAngehaengt\) => gewaehreEinladungsTage\(userId, abo, schonAngehaengt\)/);
  assert.match(quelle("app/abo/page.tsx"), /await einladungsTage\(user\.sub\)/);
  // Die Registrierung setzt keine Probetage mehr.
  const reg = quelle("lib/empfehlungen.ts");
  const i = reg.indexOf("export async function verarbeiteRegistrierung");
  assert.ok(i > 0);
  assert.doesNotMatch(reg.slice(i, reg.indexOf("\n}\n", i)), /probezeitBonusTage/, "die Registrierung verlängert die Probezeit wieder");
});
