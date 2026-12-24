// Trainingspartner von Anfang bis Ende — gegen die lokale Datenbank:
// einladen, annehmen, vergleichen, verabreden, Overlay in BEIDEN Plansichten,
// derselbe Fakt bei Seite und Coach, Status mit Nachricht, rollenbasierter
// Export ohne die andere Person, entfernen (E6).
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
  throw new Error("Dieser Test legt Zeilen an — nur gegen eine lokale Datenbank.");
}

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, plannedWorkouts, coachMessages, inviteCodes, trainingspartner } = await import("../db/schema.ts");
const { and, eq, inArray, or } = await import("drizzle-orm");
const { eigenChecks, meinPartnerLink, nachEignung, nimmEinladungAn, vergleicheMitPartner, setzeStatus } = await import("../lib/partner.ts");
const { addVerfuegbarkeit, addVerabredung, beendePartnerschaft, deleteVerabredung, ersetzeVerfuegbarkeit, ladePartnerschaften, ladeGemeinsameTermine } =
  await import("../lib/partnerRepo.ts");
const { ladePlanSicht } = await import("../lib/plan.ts");
const { buildAthleteContext } = await import("../lib/coach.ts");
const { fehlenderFixTermin } = await import("../lib/planNormalize.ts");
const { baueKontoExport } = await import("../lib/kontoExport.ts");
const { todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");
const { wochentagIso } = await import("../lib/tagesbloecke.ts");

// Die Nachricht an den anderen geht erst hinaus, wenn die Seite des Klickenden steht (after,
// tests/hook.mjs): dort kann sie auf eine Antwort des Coachs warten (R-140).
globalThis.__nachAntwort = [];
const nachDerAntwort = async () => {
  for (const f of globalThis.__nachAntwort.splice(0)) await f();
};

const HEUTE = todayIsoZurich();
/** Der naechste Mittwoch, mindestens morgen. */
function naechsterMittwoch() {
  let d = shiftIsoDate(HEUTE, 1);
  while (wochentagIso(d) !== 3) d = shiftIsoDate(d, 1);
  return d;
}
const MI = naechsterMittwoch();

async function konto(name) {
  const [u] = await db.insert(users).values({ email: `partner-${randomUUID()}@example.invalid`, name }).returning({ id: users.id });
  await db.insert(athleteProfiles).values({
    userId: u.id,
    sport: "laufsport",
    level: "amateur",
    coachIntroCompleted: true,
    memberSince: new Date("2026-08-03T00:00:00Z"),
  });
  return u.id;
}

async function profil(userId) {
  return (await db.select().from(athleteProfiles).where(eq(athleteProfiles.userId, userId)))[0];
}

test("Trainingspartner: der ganze Weg", async (t) => {
  const anna = await konto("Anna Beispiel");
  const ben = await konto("Ben Muster");
  let code = null;
  t.after(async () => {
    await db.delete(users).where(eq(users.id, anna));
    await db.delete(users).where(eq(users.id, ben));
    if (code) await db.delete(inviteCodes).where(eq(inviteCodes.code, code));
  });

  // ── Einladen und annehmen ────────────────────────────────────────────────
  const link = await meinPartnerLink(anna);
  code = link.code;
  assert.equal(link.vonName, "Anna", "nur der Vorname");
  assert.equal((await meinPartnerLink(anna)).code, code, "derselbe offene Link, kein zweiter");

  await t.test("der eigene Link laesst sich nicht selbst annehmen", async () => {
    const r = await nimmEinladungAn(anna, code);
    assert.equal(r.ok, false);
    assert.match(r.fehler, /eigener Link/);
  });

  const annahme = await nimmEinladungAn(ben, code);
  assert.equal(annahme.ok, true, JSON.stringify(annahme));
  const pid = annahme.partnerschaftId;
  await nachDerAntwort();

  await t.test("der Code ist verbraucht, der Einladende hat eine Nachricht", async () => {
    const nochmal = await nimmEinladungAn(ben, code);
    assert.equal(nochmal.ok, false);
    const nachrichten = await db.select().from(coachMessages).where(eq(coachMessages.userId, anna));
    assert.ok(nachrichten.some((m) => /Ben hat deine Einladung angenommen/.test(m.content)), "E7: kurze Coach-Nachricht");
  });

  await t.test("beide sehen einander — mit Vornamen, sortiertes Paar", async () => {
    const a = await ladePartnerschaften(anna);
    const b = await ladePartnerschaften(ben);
    assert.equal(a.aktive.length, 1);
    assert.equal(a.aktive[0].partnerName, "Ben");
    assert.equal(b.aktive[0].partnerName, "Anna");
    const [row] = await db.select().from(trainingspartner).where(eq(trainingspartner.id, pid));
    assert.ok(row.aId < row.bId, "a_id < b_id — das Unique faengt beide Richtungen");
  });

  // ── Verfuegbarkeit und Vergleich (E4, E5 Fall A, E10) ────────────────────
  await t.test("ohne Angaben kein Vergleich — und der Grund steht dabei", async () => {
    const v = await vergleicheMitPartner(anna, pid);
    assert.equal(v.tage.length, 0);
    assert.match(v.grund, /Gib zuerst an/);
  });

  await addVerfuegbarkeit(anna, { weekdays: [1, 2, 3, 4, 5, 6, 7] });
  await addVerfuegbarkeit(ben, { weekdays: [3], startTime: "18:00", endTime: "20:00" });

  // Der erste Vergleich saet fuer beide den Standardplan (ladePlanSicht) —
  // fuer den Mittwoch soll aber eine BEKANNTE Lage gelten: die Saat dieses
  // Tages weg, eigene Zeilen hin. E10 ("kein Plan") ist damit nicht
  // erreichbar; das prueft tests/partnerMatch.test.mjs rein.
  await vergleicheMitPartner(anna, pid);
  await db.delete(plannedWorkouts).where(and(inArray(plannedWorkouts.userId, [anna, ben]), eq(plannedWorkouts.date, MI)));
  await db.insert(plannedWorkouts).values([
    { userId: anna, date: MI, day: "Mi", title: "Lockerer Dauerlauf", detail: "60 Min Z1/Z2", sessionTyp: "z1z2", durationMin: 60 },
    { userId: ben, date: MI, day: "Mi", title: "Intervalle 6x1000", detail: "hart", sessionTyp: "hit", durationMin: 60 },
  ]);

  await t.test("nur Tage, die BEIDE anbieten — locker gegen hart heisst Umplanung, ohne die fremde Einheit zu verraten", async () => {
    const v = await vergleicheMitPartner(anna, pid);
    assert.ok(v.tage.length >= 3 && v.tage.length <= 4, `Mittwoche in vier Wochen: ${v.tage.length} (${v.grund})`);
    for (const tag of v.tage) {
      assert.equal(wochentagIso(tag.datum), 3, "nur Mittwoch");
      assert.deepEqual(tag.fenster, { von: "18:00", bis: "20:00" });
      assert.equal(tag.startVorschlag, "18:00");
    }
    const tag = v.tage.find((x) => x.datum === MI);
    assert.ok(tag, "der Mittwoch mit Plaenen ist dabei");
    assert.equal(tag.urteil, "umplanen");
    assert.doesNotMatch(tag.satz, /Intervall|hart/i);
    assert.equal(tag.schonVerabredet, false);
  });

  await db.update(plannedWorkouts).set({ title: "Lockerer Lauf", sessionTyp: "z1z2", durationMin: 45 }).where(eq(plannedWorkouts.userId, ben));

  await t.test("locker gegen locker: passt", async () => {
    const v = await vergleicheMitPartner(ben, pid);
    assert.equal(v.tage.find((x) => x.datum === MI).urteil, "passt");
  });

  // ── Verabredung: Overlay in BEIDEN Plansichten, nichts kopiert (E2) ──────
  const vid = await addVerabredung(anna, pid, { datum: MI, startTime: "18:30", dauerMin: 60, typ: "locker" });
  assert.ok(vid);

  await t.test("beide Plansichten tragen den Termin — mit dem Namen des jeweils anderen", async () => {
    const sa = await ladePlanSicht(anna, await profil(anna));
    const sb = await ladePlanSicht(ben, await profil(ben));
    const ta = sa.tage.find((x) => x.date === MI);
    const tb = sb.tage.find((x) => x.date === MI);
    assert.equal(ta.gemeinsam.length, 1);
    assert.equal(ta.gemeinsam[0].mit, "Ben");
    assert.equal(tb.gemeinsam[0].mit, "Anna");
    assert.equal(ta.gemeinsam[0].startTime, "18:30");
    // KEINE Kopie: planned_workouts hat je Athlet weiterhin genau eine Zeile.
    const zeilenA = await db.select().from(plannedWorkouts).where(eq(plannedWorkouts.userId, anna));
    assert.equal(zeilenA.filter((z) => z.date === MI).length, 1);
    assert.equal((await ladeGemeinsameTermine(ben, MI, MI)).length, 1);
  });

  await t.test("Seite und Coach sagen dasselbe: der Kontext traegt den Termin an der Plan-Zeile", async () => {
    const p = await profil(anna);
    const sicht = await ladePlanSicht(anna, p);
    const kontext = buildAthleteContext({
      profile: p,
      memory: [],
      activities: [],
      healthDays: [],
      zyklusTage: [],
      races: [],
      plan: sicht.plan,
      roughPlan: sicht.roughPlan,
      macroOutlook: sicht.macroOutlook,
      planIsCustom: sicht.isCustom,
      planSource: sicht.source,
      planRoughIsCustom: sicht.roughIsCustom,
      planCoverageUntil: sicht.customCoverageUntil,
      currentPhase: sicht.currentPhase,
      compact: true,
    });
    const planBlock = kontext.slice(kontext.indexOf("## Trainingsplan"));
    assert.match(planBlock, /★ GEMEINSAM mit Ben \(um 18:30, locker, 60 Min\)/);
    assert.match(kontext, /## Gemeinsame Einheiten/);
    assert.match(kontext, /gleiche STRUKTUR, EIGENE Intensitaet/);
    assert.match(kontext, /Gemeinsame Einheit mit Ben/);
  });

  await t.test("die Planung erzwingt den Termin fuer den Athleten, dessen Plan ihn nicht traegt", async () => {
    const termine = await ladeGemeinsameTermine(ben, MI, MI);
    const fehlt = fehlenderFixTermin([{ title: "Lockerer Lauf", detail: "", startTime: null }], null, "Mi", termine);
    assert.ok(fehlt);
    assert.match(fehlt.titel, /Gemeinsame Einheit mit Anna/);
    // Traegt die Zeile den Namen, fehlt nichts.
    assert.equal(fehlenderFixTermin([{ title: "Lockerer Lauf mit Anna" }], null, "Mi", termine), null);
  });

  await t.test("Eigen-Check: die eigene Einheit wird erkannt, sobald sie den Termin traegt", async () => {
    const p = await profil(anna);
    const vorher = eigenChecks(await ladePlanSicht(anna, p), null, HEUTE).find((c) => c.termin.datum === MI);
    assert.ok(vorher?.check, "der Mittwoch liegt im Plan");
    assert.equal(vorher.eigeneEinheit, null, "'Lockerer Dauerlauf' traegt den Termin nicht — der Plan kennt ihn noch nicht");
    const wo = and(eq(plannedWorkouts.userId, anna), eq(plannedWorkouts.date, MI));
    try {
      // Review-Befund: gleiche Uhrzeit allein hiess schon "✓ In deinem Plan".
      await db.update(plannedWorkouts).set({ title: "Schwelle 4x8", startTime: "18:30" }).where(wo);
      const zufall = eigenChecks(await ladePlanSicht(anna, p), null, HEUTE).find((c) => c.termin.datum === MI);
      assert.equal(zufall.eigeneEinheit, null, "eine Schwelle um 18:30 traegt die Verabredung nicht");
      await db.update(plannedWorkouts).set({ title: "Locker mit Ben", startTime: null }).where(wo);
      const nachher = eigenChecks(await ladePlanSicht(anna, p), null, HEUTE).find((c) => c.termin.datum === MI);
      assert.equal(nachher.eigeneEinheit?.title, "Locker mit Ben", "nach der Neuplanung zeigt /freunde die Einheit");
    } finally {
      await db.update(plannedWorkouts).set({ title: "Lockerer Dauerlauf", startTime: null }).where(wo);
    }
  });

  await t.test("eine Verabredung hinter dem Planende ist trotzdem sichtbar — Plansicht, Planpflege, /freunde", async () => {
    // Ein Mittwoch hinter dem Planende (Tag 15-21), aber im Vergleich (28 Tage).
    const spaet = shiftIsoDate(MI, 14);
    const id = await addVerabredung(anna, pid, { datum: spaet, startTime: "18:30", dauerMin: 45, typ: "locker" });
    try {
      const sicht = await ladePlanSicht(anna, await profil(anna));
      assert.ok(!sicht.tage.some((x) => x.date === spaet), "der Tag hat keine Planzeile");
      const termin = sicht.gemeinsameTermine.find((x) => x.datum === spaet);
      assert.ok(termin, "die ganze Liste traegt ihn");
      assert.ok(termin.geaendertAm instanceof Date, "mit Zeitstempel fuer die Planpflege");
      const c = eigenChecks(sicht, null, HEUTE).find((x) => x.termin.datum === spaet);
      assert.ok(c, "/freunde sieht ihn — vorher fehlte er dort ganz");
      assert.equal(c.check, null, "kein Eigen-Check ohne Plan");
      // Review-Befund: der Vergleich las "schon verabredet" nur von den
      // Plantagen — dieser Tag galt als frei und wurde nochmals vorgeschlagen.
      const v = await vergleicheMitPartner(anna, pid);
      const tag = v.tage.find((x) => x.datum === spaet);
      assert.ok(tag, `der Mittwoch ${spaet} ist im Vergleich`);
      assert.equal(tag.schonVerabredet, true, "hinter dem Planende trotzdem als verabredet erkannt");
      assert.ok(!nachEignung(v.tage).filter((x) => !x.schonVerabredet).some((x) => x.datum === spaet), "und nicht mehr vorgeschlagen");
    } finally {
      assert.ok(await deleteVerabredung(anna, id), "Loeschen gibt die Zeile zurueck");
    }
  });

  await t.test("der Vergleich weiss, dass dieser Tag schon verabredet ist", async () => {
    const v = await vergleicheMitPartner(anna, pid);
    assert.equal(v.tage.find((x) => x.datum === MI)?.schonVerabredet, true);
  });

  // ── Status (E5 Fall B, Punkt 9): kurze Nachricht, ohne Grund ─────────────
  await t.test("Ben sagt ab — Anna erfaehrt nur den Status, das Overlay zeigt ihn", async () => {
    assert.equal(await setzeStatus(ben, pid, vid, MI, "abgesagt"), true);
    await nachDerAntwort();
    const nachrichten = await db.select().from(coachMessages).where(eq(coachMessages.userId, anna));
    const absage = nachrichten.find((m) => /Ben hat die gemeinsame Einheit am .* abgesagt/.test(m.content));
    assert.ok(absage, "die Absage-Nachricht fehlt");
    assert.doesNotMatch(absage.content, /Grund:/);
    const sa = await ladePlanSicht(anna, await profil(anna));
    assert.equal(sa.tage.find((x) => x.date === MI).gemeinsam[0].status, "abgesagt");
    // Abgesagt wird nicht mehr erzwungen.
    assert.equal(fehlenderFixTermin([], null, "Mi", await ladeGemeinsameTermine(ben, MI, MI)), null);
  });

  // ── Export: die eigene Seite, nie die andere Person ──────────────────────
  await t.test("der Export nennt den Freund nur als Nummer", async () => {
    const exp = await baueKontoExport(anna);
    const alles = JSON.stringify(exp);
    assert.equal(alles.includes(ben), false, "die id des Freundes steht im Export");
    assert.equal(exp.trainingspartner.freunde.length, 1);
    assert.equal(exp.trainingspartner.freunde[0].von_mir_eingeladen, true);
    assert.equal(exp.trainingspartner.freunde[0].nummer, "1");
    assert.equal(exp.trainingspartner.verabredungen.length, 1);
    assert.equal(exp.trainingspartner.verabredungen[0].status, "abgesagt");
    assert.equal(exp.trainingspartner.verabredungen[0].status_von_mir, false);
    assert.equal(exp.trainingspartner.verabredungen[0].von_mir_erstellt, true);
    assert.ok(Array.isArray(exp.tabellen.partner_verfuegbarkeit));
    assert.equal(exp.tabellen.partner_verfuegbarkeit.length, 1);
    assert.ok(exp.ausgelassen.some((a) => a.startsWith("trainingspartner.")));
  });

  // ── Der Vergleich zeigt auch, was NICHT passt — mit Grund ───────────────
  await t.test("ein Tag, an dem beide Ruhetag haben, steht als 'nein' mit Grund da statt zu fehlen", async () => {
    // 23.09.2026 in Produktion: beide Ruhetag am einzigen gemeinsamen Mittwoch
    // — die leere Liste liess das Feature kaputt aussehen.
    const MI2 = shiftIsoDate(MI, 7);
    await db.delete(plannedWorkouts).where(and(inArray(plannedWorkouts.userId, [anna, ben]), eq(plannedWorkouts.date, MI2)));
    await db.insert(plannedWorkouts).values([
      { userId: anna, date: MI2, day: "Mi", title: "Ruhetag", detail: "", sessionTyp: "ruhe", durationMin: 0 },
      { userId: ben, date: MI2, day: "Mi", title: "Ruhetag", detail: "", sessionTyp: "ruhe", durationMin: 0 },
    ]);
    const v = await vergleicheMitPartner(anna, pid);
    const tag = v.tage.find((x) => x.datum === MI2);
    assert.ok(tag, "der Tag steht in der Liste");
    assert.equal(tag.urteil, "nein");
    assert.match(tag.satz, /Ruhetag/);
    assert.equal(nachEignung(v.tage).some((x) => x.datum === MI2), false, "aber er wird nicht zum Verabreden angeboten");
    assert.equal(v.seineFenster.length, 1, "was der Freund anbietet, ist sichtbar");
    assert.deepEqual(v.seineFenster[0].weekdays, [3]);
    assert.ok(v.tage.length >= 3, `vier Wochen voraus: ${v.tage.length} Mittwoche`);
  });

  await t.test("Verfuegbarkeit ist EINE Angabe je Bereich — ersetzen, nicht anhaengen", async () => {
    await ersetzeVerfuegbarkeit(anna, null, { weekdays: [3, 6], startTime: "18:00", endTime: "20:00" });
    await ersetzeVerfuegbarkeit(anna, null, { weekdays: [3], startTime: null, endTime: null });
    const v = await vergleicheMitPartner(anna, pid);
    assert.equal(v.meineFenster.length, 1, "die zweite Angabe hat die erste ersetzt");
    assert.deepEqual(v.meineFenster[0].weekdays, [3]);
    // Fuer diesen Freund anders: ersetzt die allgemeine Angabe nur hier.
    await ersetzeVerfuegbarkeit(anna, pid, { weekdays: [3, 7], startTime: null, endTime: null });
    assert.deepEqual((await vergleicheMitPartner(anna, pid)).meineFenster[0].weekdays, [3, 7]);
    await ersetzeVerfuegbarkeit(anna, pid, null);
    assert.deepEqual((await vergleicheMitPartner(anna, pid)).meineFenster[0].weekdays, [3], "zurueckgesetzt: wieder die allgemeine");
    await ersetzeVerfuegbarkeit(anna, null, { weekdays: [1, 2, 3, 4, 5, 6, 7], startTime: null, endTime: null });
  });

  // ── Entfernen (E6) ───────────────────────────────────────────────────────
  await t.test("Anna entfernt Ben: fuer sie weg, fuer ihn 'nicht mehr verfuegbar', bis er wegklickt", async () => {
    assert.equal(await beendePartnerschaft(anna, pid), true);
    assert.equal((await ladePartnerschaften(anna)).aktive.length, 0);
    assert.equal((await ladePartnerschaften(anna)).beendete.length, 0, "was man selbst beendet hat, sieht man nicht als 'nicht mehr verfuegbar'");
    const b = await ladePartnerschaften(ben);
    assert.equal(b.aktive.length, 0);
    assert.equal(b.beendete.length, 1);
    assert.equal((await ladeGemeinsameTermine(ben, MI, MI)).length, 0, "kuenftige Verabredungen verfallen");
    assert.equal(await beendePartnerschaft(ben, pid), true);
    const rows = await db.select().from(trainingspartner).where(or(eq(trainingspartner.aId, anna), eq(trainingspartner.bId, anna)));
    assert.equal(rows.length, 0, "nach dem zweiten Klick ist die Zeile weg");
  });
});
