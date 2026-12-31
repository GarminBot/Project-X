// Die Frage am letzten Tag einer Sperre «kein Rad» (R-159): wer sie bekommt, was die Antwort bewirkt, und dass keine
// Antwort verloren geht. Gegen die lokale Datenbank, das Netz ist gestellt. Alle Saetze und Personen erfunden.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

for (const z of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  if (z.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = z.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!/@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "")) throw new Error("Dieser Test legt Zeilen an: nur gegen eine lokale Datenbank.");
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
process.env.INTERNAL_SECRET ??= "test-geheimnis-rad";
for (const k of ["ANTHROPIC_API_KEY", "TELEGRAM_BOT_TOKEN", "RESEND_API_KEY", "ENABLE_OPENROUTER", "COACH_PROBEZEIT_AKTIV"]) delete process.env[k];
const echtesFetch = globalThis.fetch;
globalThis.fetch = async (url) => {
  throw new Error(`unerwarteter Abruf: ${url}`);
};

const { eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const schema = await import("../db/schema.ts");
const repo = await import("../lib/repo.ts");
const { fuerAthleten } = await import("../lib/ausgabeFilter.ts");
const { leseMarker, ohneCodeMarker } = await import("../lib/chatMarker.ts");
const { geraetNachfassHinweis } = await import("../lib/engines/geraetFehlt.ts");
const N = await import("../lib/engines/nachfassen.ts");
const { fragtNach } = await import("../lib/engines/quickReply.ts");
const { normalisiereRegeln, regelText } = await import("../lib/festeRegeln.ts");
const { beantworteRadFrage } = await import("../lib/radAntwort.ts");
const F = await import("../lib/radFrage.ts");
const { pflegeRadFrage } = await import("../lib/radFragePflege.ts");
const { normalisiereSkelett } = await import("../lib/skeleton.ts");
const { shiftIsoDate, todayIsoZurich, weekdayShortZurich } = await import("../lib/time.ts");
const { whatsappFassung } = await import("../lib/whatsappFassung.ts");
after(async () => {
  globalThis.fetch = echtesFetch;
  await db.$client.end?.();
});

// ── Rein ────────────────────────────────────────────────────────────────────

const SO = "2027-02-07";
const d = (n) => shiftIsoDate(SO, n);
const regeln = (...o) => normalisiereRegeln(o.map((x) => ({ art: "fenster", einheit: "rad", wann: [], ab: d(-6), bis: SO, ...x })));
const endet = (...o) => F.endendeRadSperre(regeln(...o), SO)?.id ?? null;
const ID = `fenster-rad-bis-${SO}`;

test("Gefragt wird am letzten Tag einer Sperre fuers Rad, wenn ab morgen keine mehr gilt", () => {
  assert.equal(endet({}), `fenster-rad-bis-${SO}`);
  assert.equal(endet({ bis: d(1) }), null, "morgen ist auch noch einer");
  assert.equal(endet({ bis: d(-1) }), null, "vorbei");
  assert.equal(endet({ ab: d(3), bis: d(9) }), null, "sie beginnt erst noch");
  assert.equal(endet({ bis: undefined }), null, "ohne Ende");
  assert.equal(endet({ wann: [{ abUhr: "17:00" }] }), null, "ein Zeitfenster ist keine Sperre");
  for (const einheit of ["mx", "schwimmen", "lauf"]) assert.equal(endet({ einheit }), null, einheit);
  assert.equal(endet({ ausser: ["peloton"] }), null, "auf dem Peloton faehrt er ja");
  assert.equal(endet({ von: "trainer" }), null, "das Ende hat sein Trainer gesetzt");
  assert.equal(F.endendeRadSperre(null, SO), null);
});

test("Eine kurze Sperre endet, wie er es gesagt hat: danach fragt niemand", () => {
  assert.equal(endet({ ab: d(-1) }), null, "am Wochenende kein Rad");
  assert.equal(endet({ ab: d(-3) }), null, "vier Tage");
  assert.ok(endet({ ab: d(-4) }), "fuenf Tage");
  assert.equal(endet({ ab: undefined, am: d(-3) }), null, "ohne Beginn zaehlt der Tag, an dem er es sagte");
  assert.ok(endet({ ab: undefined, am: d(-4) }));
  assert.ok(endet({ ab: undefined }), "ist beides unbekannt, lieber einmal fragen");
});

test("Gilt daneben eine weitere, fragt er erst an deren Ende, und nach dem ganzen Rad vor der Rolle", () => {
  const weiter = { ab: d(1), bis: d(8) };
  assert.equal(endet({}, weiter), null, "die naechste Reise beginnt morgen");
  assert.equal(endet({ mit: ["rolle"] }, weiter), null);
  assert.equal(endet({}, { ...weiter, mit: ["rolle"] }), `fenster-rad-bis-${SO}`, "nur die Rolle fehlt weiter");
  assert.equal(endet({ mit: ["rolle"] }, { ...weiter, mit: ["peloton"] }), `fenster-rad-rolle-bis-${SO}`);
  assert.equal(endet({ mit: ["rolle"] }, {}), `fenster-rad-bis-${SO}`);
  assert.ok(endet({}, { ...weiter, ab: d(3) }), "dazwischen sind zwei Tage");
});

test("Der Text sagt, was ohne Antwort geschieht, und ueberall kommen nur Text und zwei Knoepfe an", () => {
  const [rad, rolle] = [{}, { mit: ["rolle"] }].map((o) => F.radFrageText(regeln(o)[0]));
  const text = "Heute ist der letzte Tag, an dem ich ohne Rad plane. Hast du ab morgen wieder eines? Wenn nicht, sag es mir, dann plane ich weiter ohne. Höre ich nichts, plane ich ab morgen wieder mit Rad.";
  const m = leseMarker(fuerAthleten(rad));
  assert.equal(m.text, text);
  assert.deepEqual(m.chips.map((c) => c.text), [...F.RAD_FRAGE_ANTWORTEN]);
  assert.match(rolle, /ohne Rolle plane\. Geht es damit ab morgen wieder\? .*wieder mit Rolle\./);
  const wa = whatsappFassung(rad, "https://app.example");
  assert.deepEqual([wa.stuecke, wa.antworten], [[text], { art: "knoepfe", optionen: [...F.RAD_FRAGE_ANTWORTEN] }]);
  assert.doesNotMatch(ohneCodeMarker(rad), /rad-frage/, "das Modell soll den Marker nicht nachahmen");
});

test("Offen ist die Frage, solange der Coach nichts anderes fragt, und direkt, solange gar nichts mehr von ihm kam", () => {
  const frage = { role: "assistant", content: F.radFrageText(regeln({})[0]) };
  const sagt = (content, role = "assistant") => ({ role, content });
  assert.equal(F.letzteRadFrage([sagt("Hast du wieder ein Rad?")]), null, "nur die aus dem Planlauf");
  assert.deepEqual(F.letzteRadFrage([sagt("Wie war der Lauf?"), frage]), { id: ID, offen: true, direkt: true });
  assert.deepEqual(F.letzteRadFrage([frage, sagt("Ok", "user"), sagt("Dein Lauf ist da: 40 Minuten.")]), { id: ID, offen: true, direkt: false });
  assert.deepEqual(F.letzteRadFrage([frage, sagt("Wie war der Lauf?")]), { id: ID, offen: false, direkt: false });
  // Endet am selben Tag auch eine nur fuer die Rolle, gehoert die Antwort zu der, nach der er gefragt hat.
  assert.equal(F.gefragteSperre(regeln({ mit: ["rolle"] }, {}), F.letzteRadFrage([frage]), SO)?.mit, undefined);
});

test("Ohne Modell gelten nur die Knoepfe und ein blankes Ja oder Nein, das direkt auf die Frage folgt", () => {
  for (const [t, da] of [["Ja, wieder da", true], ["ja wieder da!", true], ["Noch nicht", false], ["noch nicht 😕", false]])
    for (const direkt of [true, false]) assert.equal(F.leseRadAntwort(t, direkt), da, t);
  for (const [t, da] of [["Ja", true], ["Ja klar 👍", true], ["Nein", false], ["nein, leider nicht", false], ["Noch kein Rad", false]]) {
    assert.equal(F.leseRadAntwort(t, true), da, t);
    assert.equal(F.leseRadAntwort(t, false), null, `${t}: dazwischen schrieb der Coach etwas anderes`);
  }
  for (const t of ["Nein, erst am 12.", "Nein 12.1.", "Ja, aber erst ab Mittwoch", "Noch nicht, bin bis Freitag weg", "Soll ich heute laufen?", ""]) assert.equal(F.leseRadAntwort(t, true), null, t);
});

test("Eine Antwort in eigenen Worten: klingt sie nach «noch nicht»?", () => {
  for (const t of ["Nein, erst am 12. wieder", "bin noch bis Mittwoch weg", "Ab Freitag", "Ja, aber erst ab Mittwoch", "Das Velo ist noch in der Werkstatt", "Weiss ich noch nicht"]) assert.equal(F.klingtNachNochNicht(t), true, t);
  for (const t of ["Ja, bin wieder daheim", "Ja, hab noch ein altes gefunden", "Hab hier eins gemietet", "ab morgen wieder", "Klar, alles da", "Soll ich heute laufen?", "Wieder zu Hause"]) assert.equal(F.klingtNachNochNicht(t), false, t);
});

test("Schon besprochen (R-141): er hat es gesagt, oder der Coach hat heute gefragt und kein «noch nicht» gehoert", () => {
  const z = (role, content, n = 0) => ({ role, content, createdAt: `${d(n)}T09:00:00Z` });
  const besprochen = (...zeilen) => F.radBesprochen(zeilen, SO);
  for (const t of ["Bin zurück, ab morgen hab ich mein Velo wieder", "Das Rennvelo ist wieder da!", "Ab Montag habe ich die Rolle wieder"]) assert.equal(besprochen(z("user", t)), true, t);
  assert.equal(besprochen(z("user", "Das Rennvelo ist wieder da!", -1)), true, "gestern");
  assert.equal(besprochen(z("user", "Das Rennvelo ist wieder da!", -2)), false, "vor zwei Tagen: dann haette der Coach die Sperre aufgehoben");
  for (const t of [
    "Ab Mittwoch hab ich mein Velo wieder",
    "Ab dem 12. hab ich mein Velo wieder",
    "Ich hab das Velo noch nicht wieder",
    "Das Velo muss wieder in die Werkstatt",
    "Wann steht wieder Rad im Plan?",
    "Bin wieder zu Hause",
    "Schöne Tour auf dem Rad gestern im Fernsehen",
  ])
    assert.equal(besprochen(z("user", t)), false, t);

  const frage = z("assistant", "Guten Morgen! Hast du ab morgen wieder ein Rad?");
  assert.equal(besprochen(frage), true, "zweimal am selben Tag fragt er nicht");
  assert.equal(besprochen(frage, z("user", "Ja, bin dann daheim")), true);
  assert.equal(besprochen(frage, z("user", "Leider noch nicht")), false, "die Sperre endet trotzdem heute");
  assert.equal(besprochen(z("assistant", "Hast du ab morgen wieder ein Rad?", -1)), false, "gestern gefragt, nie beantwortet");
  assert.equal(besprochen(z("assistant", "Ab morgen steht wieder Rad im Plan.")), false, "keine Frage");
});

test("Verlaengert loest die neue Sperre die alte ab, mit demselben Beginn und Ort", () => {
  const neu = F.verlaengert(regeln({ ort: "in den Bergen", wortlaut: "hab hier kein Rad" })[0], SO);
  assert.deepEqual([neu.ab, neu.bis, neu.am, neu.ort, neu.wortlaut], [d(-6), d(7), SO, "in den Bergen", "hab hier kein Rad"]);
  assert.equal(weekdayShortZurich(neu.bis), "So");
  const danke = "Danke. Dann plane ich bis und mit So 14.02. weiter ohne Rad und frage dich dann wieder. Geht es schon vorher, schreib es mir.";
  assert.equal(F.nochNichtText(neu, "steht"), danke);
  assert.equal(F.nochNichtText(neu, "heute-abend"), `${danke} Die neue Woche plane ich heute Abend schon so.`);
  assert.match(F.nochNichtText(neu, "neu"), /in ein paar Minuten steht er unter «Plan»\.$/);
  assert.equal(F.wiederDaText(regeln({})[0], SO), "Gut, ab morgen plane ich wieder mit Rad.");
  assert.equal(F.wiederDaText(regeln({})[0], d(1)), "Gut, dann plane ich wieder mit Rad.");
  for (const t of [F.nochNichtText(neu, "neu"), F.nochNichtText(neu, "heute-abend"), F.wiederDaText(regeln({})[0], SO)]) {
    assert.equal(fragtNach(t), false, "danach ist nichts mehr offen");
    assert.equal(fuerAthleten(t), t);
  }
});

// ── Die Antwort in eigenen Worten: der Coach setzt die Regel, der Code sieht nach ───────────────

test("Nachfassen: er verneint in eigenen Worten, und niemand verlaengert die Sperre", async () => {
  const NEIN = "Nein, erst am 12. wieder";
  const pruefe = async (liste, { text = NEIN, frage = { id: liste[0].id, offen: true, direkt: true }, heute = SO } = {}) => {
    const stand = new Proxy({}, { get: (_, name) => async () => (name === "planUndRegeln" ? { heute, regeln: liste, plan: [] } : null) });
    const jetzt = new Date(`${heute}T12:00:00Z`);
    return (await N.pruefeSpeicherBehauptung("Alles klar, dann laufen wir weiter.", { athletenText: text, werkzeuge: [], beginn: jetzt, jetzt, radFrage: frage }, stand))?.geraet ?? null;
  };
  const luecke = await pruefe(regeln({}));
  assert.equal(luecke?.art, "frage");
  const hinweis = geraetNachfassHinweis(luecke);
  assert.match(hinweis, /mit Rad wieder geht\. .*«Nein, erst am 12\. wieder»/);
  assert.match(hinweis, new RegExp(`einheit:'rad', wann:\\[\\], ab:'${SO}', bis:'${d(7)}'`));
  assert.match(hinweis, /ist es der Tag davor\..*Geht es doch schon wieder oder meint er etwas anderes, stimmt die Antwort so\.$/);
  // Fehlt nur die Rolle, bleibt es bei ihr: das Rad faehrt draussen weiter.
  const rolle = await pruefe(regeln({ mit: ["rolle", "peloton"] }));
  assert.match(geraetNachfassHinweis(rolle), /mit rolle und peloton wieder geht\. .*einheit:'rad', wann:\[\], mit:\['rolle', 'peloton'\], ab:/);

  // Der Coach hat sie im selben Zug verlaengert: dieselbe Sperre mit neuem Ende, oder eine daneben, die morgen gilt.
  assert.equal(await pruefe(regeln({ bis: d(4) }), { frage: { id: ID, offen: true, direkt: true } }), null);
  assert.equal(await pruefe(regeln({}, { ab: d(1), bis: d(4) })), null);
  assert.equal(await pruefe(regeln({ mit: ["rolle"] }, { mit: ["rolle"], ab: d(1), bis: d(4) })), null);
  assert.equal((await pruefe(regeln({}, { mit: ["rolle"], ab: d(1), bis: d(4) })))?.art, "frage", "die fuer die Rolle haelt das Rad nicht auf");
  assert.equal(await pruefe(regeln({}), { text: "Ja, hab hier eins gemietet" }), null);
  // Zwei Tage gehoert die Antwort noch zur Frage. Schrieb der Coach dazwischen etwas anderes, muss sie das Rad nennen.
  assert.equal((await pruefe(regeln({}), { heute: d(2) }))?.art, "frage");
  assert.equal(await pruefe(regeln({}), { heute: d(3) }), null);
  const dazwischen = { id: ID, offen: false, direkt: false };
  assert.equal(await pruefe(regeln({}), { frage: dazwischen, text: "Nein, bin noch müde" }), null);
  assert.equal((await pruefe(regeln({}), { frage: dazwischen, text: "Hab noch kein Velo hier" }))?.art, "frage");
  assert.equal(await pruefe(regeln({}), { frage: null }), null, "gefragt hat niemand");
  // Ist der Stand nicht lesbar, behauptet die Pruefung nichts.
  const kaputt = { planUndRegeln: async () => Promise.reject(new Error("weg")) };
  assert.equal(await N.pruefeSpeicherBehauptung("Alles klar.", { athletenText: NEIN, werkzeuge: [], beginn: new Date(), radFrage: { id: ID, offen: true, direkt: true } }, kaputt), null);
});

// ── An der Datenbank ────────────────────────────────────────────────────────

const HEUTE = todayIsoZurich();
const tag = (n) => shiftIsoDate(HEUTE, n);
const um = (uhr, n = 0) => new Date(`${tag(n)}T${uhr}:00Z`);
const sperre = (o = {}) => normalisiereRegeln([{ art: "fenster", einheit: "rad", wann: [], ab: tag(-6), bis: HEUTE, ort: "in den Bergen", wortlaut: "hab hier kein Rad", ...o }]);
const skelett = (festeRegeln) => normalisiereSkelett({ eintraege: [], ausschluesse: [], festeRegeln, gesetztAm: "2026-06-01T00:00:00Z", quelle: "chat" });

async function konto(t, festeRegeln = sperre(), profil = {}) {
  const id = randomUUID();
  await db.insert(schema.users).values({ id, email: `rad-${id}@test.invalid`, name: "Test" });
  t.after(() => db.delete(schema.users).where(eq(schema.users.id, id)));
  await db.insert(schema.athleteProfiles).values({ userId: id, sport: "laufsport", secondarySports: ["radsport"], level: "amateur", coachIntroCompleted: true, setupCompletedAt: new Date(), trainingSkeleton: skelett(festeRegeln), ...profil });
  const lauf = async (o = {}) => pflegeRadFrage(id, { profil: await repo.getAthleteProfile(id), heute: HEUTE, krankheit: { zustand: "frei" }, jetztMs: um("11:30").getTime(), ...o });
  const chat = async () => (await repo.getCoachMessages(id, 5, 50)).map((m) => `${m.role}: ${m.content}`);
  const stand = async () => (await repo.getAthleteProfile(id)).trainingSkeleton;
  const lege = (n, title) =>
    repo.setPlannedWorkout(id, tag(n), { day: weekdayShortZurich(tag(n)), title, detail: `${title}, ruhig und gleichmässig.`, watchPlan: null, sessionTyp: "z1z2", durationMin: 45, slot: "ganztags", startTime: null, vereinbart: false }, "planer");
  return { id, lauf, chat, stand, lege };
}

test("Im Planlauf: einmal je Sperre, nur tagsueber, und nicht, wer krank ist", async (t) => {
  const { id, lauf, chat } = await konto(t);
  for (const uhr of ["05:30", "19:30"]) assert.equal(await lauf({ jetztMs: um(uhr).getTime() }), null, uhr);
  for (const zustand of ["krank", "einstieg"]) assert.equal(await lauf({ krankheit: { zustand } }), null, zustand);
  assert.equal((await chat()).length, 0);
  assert.match(await lauf(), /^Rad-Frage: «fenster-rad-bis-\d{4}-\d\d-\d\d» endet heute \((?:gesendet|nur-chat)\)$/);
  assert.match((await chat())[0], /^assistant: Heute ist der letzte Tag, an dem ich ohne Rad plane\. Hast du ab morgen wieder eines\?/);
  assert.equal(await lauf({ krankheit: null }), null);
  await db.delete(schema.coachMessages).where(eq(schema.coachMessages.userId, id));
  assert.equal(await lauf(), null, "auch ohne Antwort kein zweites Mal");
  const besprochen = await konto(t);
  await repo.addCoachMessage(besprochen.id, "user", "Mein Velo ist wieder da");
  assert.equal(await besprochen.lauf(), null);
  assert.equal(await (await konto(t, sperre({ bis: tag(1) }))).lauf(), null, "morgen ist auch noch einer");
});

test("Mit abgelaufener Probezeit schreibt er nicht von sich aus", async (t) => {
  const { lauf } = await konto(t, sperre(), { setupCompletedAt: new Date(Date.now() - 190 * 86_400_000) });
  const { probezeitCacheLeeren } = await import("../lib/probezeit.ts");
  const zurueck = () => {
    delete process.env.COACH_PROBEZEIT_AKTIV;
    probezeitCacheLeeren();
  };
  process.env.COACH_PROBEZEIT_AKTIV = "1";
  probezeitCacheLeeren();
  t.after(zurueck);
  assert.equal(await lauf(), null);
  zurueck();
  assert.match(await lauf(), /endet heute/);
});

test("«Noch nicht»: die Sperre laeuft weiter, der Plan folgt, und am neuen letzten Tag fragt er wieder", async (t) => {
  const { id, lauf, chat, stand, lege } = await konto(t, [...sperre(), ...normalisiereRegeln([{ art: "fenster", einheit: "rad", mit: ["rolle"], wann: [{ abUhr: "17:00" }] }])]);
  assert.equal(await beantworteRadFrage(id, "Noch nicht"), null, "ohne Frage gehoert das dem Coach");
  await lauf();
  assert.equal(await beantworteRadFrage(id, "Nein, erst am 12. wieder"), null, "in eigenen Worten auch");
  const vorher = await stand();
  await lege(2, "Lockerer Lauf");

  const r = await beantworteRadFrage(id, "Noch nicht", um("12:00"));
  assert.deepEqual(r, { art: "noch-nicht", text: F.nochNichtText({ mit: undefined, bis: tag(7) }, "steht") });
  const nachher = await stand();
  assert.deepEqual(nachher.festeRegeln.map((x) => x.id).sort(), ["fenster-rad-rolle", `fenster-rad-bis-${tag(7)}`].sort(), "sein Zeitfenster bleibt");
  assert.equal(regelText(nachher.festeRegeln.find((x) => x.bis)), `Keine Radfahrt (in den Bergen, ab ${tag(-6)} bis ${tag(7)})`);
  assert.equal(nachher.gesetztAm, vorher.gesetztAm, "sonst baut der Planlauf nachts noch einmal");
  assert.deepEqual((await chat()).slice(-2), ["user: Noch nicht", `assistant: ${r.text}`]);

  assert.equal(await beantworteRadFrage(id, "Noch nicht", um("12:05")), null, "die Frage ist beantwortet");
  assert.match(await lauf({ heute: tag(7), jetztMs: um("11:30", 7).getTime() }), new RegExp(`bis-${tag(7)}» endet heute`));
});

test("Steht schon wieder Rad im Plan, wird er neu gebaut: am Sonntag vor 18 Uhr macht das die Wochenplanung", async (t) => {
  const sonntag = [0, 1, 2, 3, 4, 5, 6].find((n) => weekdayShortZurich(tag(n)) === "So");
  for (const [n, uhr, satz] of [[sonntag, "12:00", /heute Abend schon so\.$/], [sonntag, "19:00", /in ein paar Minuten/], [sonntag + 1, "12:00", /in ein paar Minuten/]]) {
    const { id, lege } = await konto(t, sperre({ ab: tag(n - 6), bis: tag(n) }));
    await lege(n + 2, "Rad locker");
    await repo.addCoachMessage(id, "assistant", F.radFrageText(sperre({ ab: tag(n - 6), bis: tag(n) })[0]));
    assert.match((await beantworteRadFrage(id, "Noch nicht", um(uhr, n)))?.text ?? "", satz, `${uhr}, Tag ${n - sonntag}`);
  }
});

test("«Ja, wieder da» laesst die Sperre enden, und eine spaete Antwort gilt noch zwei Tage", async (t) => {
  const { id, lauf, stand } = await konto(t);
  await lauf();
  const vorher = await stand();
  assert.equal((await beantworteRadFrage(id, "Ja, wieder da", um("12:00")))?.text, "Gut, ab morgen plane ich wieder mit Rad.");
  assert.deepEqual(await stand(), vorher);

  const spaet = await konto(t);
  await spaet.lauf();
  assert.equal(await beantworteRadFrage(spaet.id, "Noch nicht", um("12:00", 3)), null, "nach drei Tagen liest sie der Coach");
  assert.match((await beantworteRadFrage(spaet.id, "nein", um("12:00", 1)))?.text ?? "", new RegExp(`bis und mit ${weekdayShortZurich(tag(8))} `));
  assert.deepEqual((await spaet.stand()).festeRegeln.map((r) => r.bis), [tag(8)], "die abgelaufene ist abgeloest");
});

test("Hat der Coach die Sperre seither geaendert oder etwas anderes gefragt, gehoert die Antwort ihm", async (t) => {
  const geaendert = await konto(t);
  await geaendert.lauf();
  await repo.updateAthleteProfile(geaendert.id, { trainingSkeleton: skelett(sperre({ bis: tag(4) })) });
  assert.equal(await beantworteRadFrage(geaendert.id, "Noch nicht"), null);
  assert.deepEqual((await geaendert.stand()).festeRegeln.map((r) => r.bis), [tag(4)]);

  const andere = await konto(t);
  await andere.lauf();
  await repo.addCoachMessage(andere.id, "assistant", "Wie war der Lauf?");
  assert.equal(await beantworteRadFrage(andere.id, "Noch nicht"), null);

  // Kam nur eine Auswertung dazwischen, gilt der Knopf weiter, ein blosses «nein» nicht.
  const dazwischen = await konto(t);
  await dazwischen.lauf();
  await repo.addCoachMessage(dazwischen.id, "assistant", "Dein Lauf ist da: 40 Minuten, ruhig gelaufen.");
  assert.equal(await beantworteRadFrage(dazwischen.id, "nein"), null);
  assert.equal((await beantworteRadFrage(dazwischen.id, "Noch nicht"))?.art, "noch-nicht");
});

test("Verdrahtet: im Planlauf vor den Fragen, die warten koennen, und in beiden Chat-Wegen vor dem Modell", () => {
  const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
  const route = lies("../app/api/cron/plan-review/route.ts");
  const [vor, hier, nach] = ["await ladeKrankheitsLage(", "await pflegeRadFrage(userId, { profil: planProfil, heute, krankheit })", "await pflegeStartzeitFrage("].map((s) => route.indexOf(s));
  assert.ok(vor > 0 && vor < hier && hier < nach);
  const wartet = [...route.matchAll(/andereMeldung: gingHinaus\(([^)]*)\)/g)];
  assert.ok(wartet.length > 0 && wartet.every((m) => m[1].split(", ").includes("radFrage")));
  for (const [pfad, aufruf] of [["../lib/chatbot.ts", "beantworteRadFrage(userId, userText)"], ["../app/api/coach/route.ts", "beantworteRadFrage(user.sub, lastUserMessage.content)"]]) {
    const s = lies(pfad);
    const [antwort, faden] = [s.indexOf(aufruf), s.indexOf("gespraechsFaden(rawHistory")];
    assert.ok(antwort > 0 && antwort < faden, pfad);
    assert.match(s, /await pruefeSpeicherBehauptung\(\s*rundenText,\s*\{[^}]*\bradFrage: letzteRadFrage\(rawHistory\)[^}]*\}/, pfad);
  }
});
