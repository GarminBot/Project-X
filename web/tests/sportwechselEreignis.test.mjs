// Der Sportartwechsel als Ereignis (Fynns Delta vom 14.11.2026, seine Regel zum Sportartwechsel):
// "Kontingent und Wochenstruktur sofort neu ableiten, gespeicherte Struktur-Eintraege dem
// Athleten zur Bestaetigung vorlegen statt still weiterzufuehren."
//
// Fynn nahm am 10.11.2026 Fussball aus seinen Sportarten. Danach steuerten weiter: die
// Rahmenbedingungen ("Immer Dienstags und Donnerstags Fussballtraining"), Gedaechtnis-
// Eintraege zum Fussball — und /profil stiess keinen Neuaufbau an. Das Matchli im Skelett
// ist seit dem 16.11. eine offene Frage (tests/sportwechselSkelett.test.mjs); hier der Rest.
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

const S = await import("../lib/sportwechsel.ts");
const { normalisiereSkelett, mergeSkelett, renderSkelett, skelettNachSportwechsel, offeneWochenzahlen } = await import("../lib/skeleton.ts");

const AM = "2026-11-10T20:53:00.000Z";
const HEUTE = "2026-11-16";
const FUSSBALL = { id: "fussball", name: "Fussball", worte: ["fussball", "Fussball"] };
const WECHSEL = { am: AM, abgelegt: [{ id: "fussball", name: "Fussball" }], neu: [] };

test("das Ereignis: was wegfiel und was dazukam — eine neue Reihenfolge ist kein Wechsel", () => {
  assert.deepEqual(S.sportwechselEreignis(["laufsport", "fussball", "radsport"], ["laufsport", "radsport"], AM), WECHSEL);
  assert.deepEqual(S.sportwechselEreignis(["laufsport"], ["laufsport", "radsport"], AM), { am: AM, abgelegt: [], neu: [{ id: "radsport", name: "Radsport" }] });
  assert.equal(S.sportwechselEreignis(["laufsport", "radsport"], ["radsport", "laufsport"], AM), null);
  assert.equal(S.sportwechselGrund({ am: AM, abgelegt: [{ id: "fussball", name: "Fussball" }], neu: [{ id: "radsport", name: "Radsport" }] }), "Sportarten geändert: Fussball abgelegt, Radsport neu");
});

test("er laeuft 28 Tage, nach dem Zuercher Kalender", () => {
  assert.equal(S.sportwechselLaeuft(WECHSEL, "2026-11-10"), true);
  assert.equal(S.sportwechselLaeuft(WECHSEL, "2026-12-07"), true, "Tag 27");
  assert.equal(S.sportwechselLaeuft(WECHSEL, "2026-12-08"), false, "Tag 28");
  assert.equal(S.sportwechselLaeuft(null, HEUTE), false);
});

test("Wochenzahlen beim Wechsel: die Sportart je Woche faellt mit ihr weg, das Kontingent geht zur Rueckfrage", () => {
  const vorher = normalisiereSkelett({
    eintraege: [{ tag: "So", rolle: "grundlage", hinweis: "Longrun", anker: true }],
    wochenregeln: [
      { typ: "qualitaet", max: 1, grund: "der Match ist der zweite harte Tag" },
      { typ: "sport", sport: "fussball", min: 1 },
      { typ: "sport", sport: "radsport", min: 1 },
    ],
    gesetztAm: "2026-10-30T10:00:00Z",
    quelle: "chat",
  });
  const nach = skelettNachSportwechsel(vorher, ["laufsport", "radsport"], [FUSSBALL], AM);
  assert.deepEqual(nach.wochenregeln.map((r) => `${r.typ}:${r.sport ?? ""}`), ["qualitaet:", "sport:radsport"], "Rad bleibt, Fussball geht");
  assert.deepEqual(nach.sportwechsel.entfernt, ["Wochenzahl «Fussball: mindestens 1 Einheit»"]);
  assert.deepEqual(nach.sportwechsel.regeln, ["qualitaet"]);
  assert.deepEqual(offeneWochenzahlen(nach), [{ typ: "qualitaet", text: "höchstens 1 harte Einheit" }]);
  const text = renderSkelett(nach);
  assert.match(text, /OFFEN seit dem Sportartwechsel am 2026-11-10: die Wochenzahl "höchstens 1 harte Einheit" stammt von vor dem Wechsel/);
  assert.match(text, /wochenregelnAufheben/);
  // Ist die Zahl nicht mehr gespeichert, ist sie auch keine offene Frage mehr.
  const ohneZahl = normalisiereSkelett({ ...nach, wochenregeln: nach.wochenregeln.filter((r) => r.typ !== "qualitaet") });
  assert.equal(ohneZahl.sportwechsel.regeln, undefined);
  assert.deepEqual(ohneZahl.sportwechsel.entfernt, ["Wochenzahl «Fussball: mindestens 1 Einheit»"], "das Entfernte bleibt genannt");
  // Die naechste Vereinbarung beantwortet es (dieselbe Regel wie beim Matchli).
  const bestaetigt = mergeSkelett(nach, [], [], { wochenregeln: [{ typ: "qualitaet", max: 1 }] });
  assert.deepEqual(offeneWochenzahlen(bestaetigt), []);
  assert.doesNotMatch(renderSkelett(bestaetigt), /OFFEN seit/);
});

test("auch eine NEUE Sportart legt das Kontingent zur Bestaetigung vor — ohne Kontingent bleibt alles, wie es war", () => {
  const mitZahl = normalisiereSkelett({ eintraege: [], wochenregeln: [{ typ: "qualitaet", min: 2 }], gesetztAm: AM, quelle: "chat" });
  const nach = skelettNachSportwechsel(mitZahl, ["laufsport", "radsport"], [], AM, { neu: [{ id: "radsport", name: "Radsport" }] });
  assert.deepEqual(nach.sportwechsel.regeln, ["qualitaet"]);
  assert.equal(
    skelettNachSportwechsel(mitZahl, ["laufsport", "radsport"], [], AM, { neu: [{ id: "radsport", name: "Radsport" }], kontingent: false }),
    mitZahl,
    "in der Einrichtung keine Rueckfrage",
  );
  const ohne = normalisiereSkelett({ eintraege: [{ tag: "So", rolle: "grundlage" }], gesetztAm: AM, quelle: "chat" });
  assert.equal(skelettNachSportwechsel(ohne, ["laufsport", "radsport"], [], AM, { neu: [{ id: "radsport", name: "Radsport" }] }), ohne);
  // Eine abgelaufene Zahl ist keine Frage.
  const alt = normalisiereSkelett({ eintraege: [{ tag: "So", rolle: "grundlage" }], wochenregeln: [{ typ: "qualitaet", min: 2, bis: "2026-11-01" }], gesetztAm: AM, quelle: "chat" });
  assert.equal(skelettNachSportwechsel(alt, ["laufsport", "radsport"], [], AM, { neu: [{ id: "radsport", name: "Radsport" }] }), alt);
});

test("was noch die abgelegte Sportart nennt — nur, was er nicht weiter betreibt", () => {
  const offen = normalisiereSkelett({
    eintraege: [{ tag: "Mi", rolle: "fix", hinweis: "Matchli (freiwillig)", freiwillig: true }],
    sportwechsel: { am: AM, offen: [{ tag: "Mi", sport: "fussball", name: "Fussball" }], entfernt: [] },
    gesetztAm: AM,
    quelle: "chat",
  });
  assert.deepEqual(S.abgelegteFamilien(WECHSEL, ["laufsport", "radsport"], offen), ["fussball"], "ein offener Termin haelt Fussball nicht am Leben");
  const bestaetigt = mergeSkelett(offen, [{ tag: "Mi", rolle: "fix", hinweis: "Matchli (freiwillig)" }]);
  assert.deepEqual(S.abgelegteFamilien(WECHSEL, ["laufsport", "radsport"], bestaetigt), [], "das bestaetigte Matchli ist weiter Fussball");
  assert.deepEqual(S.abgelegteFamilien(WECHSEL, ["laufsport", "radsport"], null), ["fussball"]);
  // Triathlon legt Familien ab, die keine andere Sportart betreibt.
  const tri = { am: AM, abgelegt: [{ id: "triathlon", name: "Triathlon" }], neu: [{ id: "laufsport", name: "Laufsport" }] };
  assert.deepEqual(S.abgelegteFamilien(tri, ["laufsport"], null).sort(), ["rad", "schwimmen"]);
});

test("die Bezuege: Rahmen, Gedaechtnis von VOR dem Wechsel, kommende Wettkaempfe, Serien — und kein Lauf im 'Verlauf'", () => {
  const b = S.sportBezuege({
    ereignis: WECHSEL,
    familien: ["fussball"],
    heute: HEUTE,
    rahmen: "Arbeite 80 %. Immer Dienstags und Donnerstags Fussballtraining, Kalender-Abo FC Tägerig.",
    vorlieben: "Lieber morgens.",
    anweisungen: "Rad nur optional als Erhaltung.",
    gedaechtnis: [
      { id: "m1", content: "Nach JEDER Fussballeinheit nach RPE fragen.", createdAt: new Date("2026-10-13T08:00:00Z") },
      { id: "m2", content: "Spielt das Matchli am Mittwoch weiter.", createdAt: new Date("2026-11-12T08:00:00Z") },
      { id: "m3", content: "Verlauf der Wade: besser.", createdAt: new Date("2026-11-01T08:00:00Z") },
    ],
    rennen: [
      { id: "r1", name: "Meisterschaftsmatch", date: "2026-11-22" },
      { id: "r2", name: "Cup", date: "2026-11-29", sport: "fussball" },
      { id: "r3", name: "Derby", date: "2026-11-08", sport: "fussball" },
      { id: "r4", name: "Gippingen", date: "2026-12-31", sport: "laufsport" },
    ],
    serien: [
      { text: "Wie war das Fussballtraining? RPE 1-10", wiederholung: { tage: ["Di", "Do"] } },
      { text: "Wie war der Match?", wiederholung: null },
    ],
  });
  assert.deepEqual(
    b.map((x) => `${x.wo}:${x.id ?? ""}`),
    ["rahmen:", "gedaechtnis:m1", "wettkampf:r1", "wettkampf:r2", "serie:"],
  );
  assert.equal(b[0].auszug, "Immer Dienstags und Donnerstags Fussballtraining, Kalender-Abo FC Tägerig.");
  assert.equal(b[1].datum, "2026-10-13");
  assert.equal(S.nenntFamilie("Tagesablauf und Kreislauf", ["lauf"]), null);
  assert.equal(S.nenntFamilie("Lockerer Lauf am Morgen", ["lauf"]), "lauf");
  assert.deepEqual(S.sportBezuege({ ereignis: WECHSEL, familien: [], heute: HEUTE, rahmen: "Fussball Di/Do" }), [], "ohne abgelegte Familie nichts");
});

test("der Block fuer den Coach, der Auftrag an die Planung und die Saetze auf /profil", () => {
  const bezuege = S.sportBezuege({
    ereignis: WECHSEL,
    familien: ["fussball"],
    heute: HEUTE,
    rahmen: "Immer Dienstags und Donnerstags Fussballtraining.",
    gedaechtnis: [{ id: "m1", content: "Fussball Di/Do", createdAt: "2026-08-13T08:00:00Z" }],
  });
  const block = S.sportwechselBlock({ ereignis: WECHSEL, heute: HEUTE, familien: ["fussball"], bezuege });
  assert.match(block, /## Sportartwechsel \(gerechnet\)/);
  assert.match(block, /Am 10\.11\. hat er seine Sportarten geaendert: abgelegt Fussball\./);
  assert.match(block, /Fussball gehoert seither nicht mehr zu seinen Sportarten/);
  assert.match(block, /- Rahmenbedingungen: "Immer Dienstags und Donnerstags Fussballtraining\."/);
  assert.match(block, /- Gedaechtnis \(13\.08\.\): "Fussball Di\/Do" \[id m1\]/);
  assert.match(block, /manage_memory/);
  assert.equal(S.sportwechselBlock({ ereignis: WECHSEL, heute: "2026-12-08", familien: ["fussball"], bezuege }), "", "nach 28 Tagen nichts mehr");
  // Fynn: Fussball abgelegt, das Matchli bestaetigt — Fussball bleibt, nichts ist veraltet.
  const bleibt = S.sportwechselBlock({ ereignis: WECHSEL, heute: HEUTE, familien: [], bezuege: [] });
  assert.match(bleibt, /Fussball bleibt trotzdem in seiner Woche .* was dazu gespeichert ist, gilt weiter\./);
  assert.doesNotMatch(bleibt, /gehoert seither nicht mehr/);

  const auftrag = S.sportwechselAuftragFuer(
    { letzterSportwechsel: WECHSEL, sport: "laufsport", secondarySports: ["radsport"], trainingSkeleton: null },
    HEUTE,
  );
  assert.match(auftrag, /## Sportartwechsel — gilt fuer diese Planung \(gerechnet\)/);
  assert.match(auftrag, /Seit dem 10\.11\. gehoert Fussball nicht mehr zu seinen Sportarten\. Plane dazu keine Einheit und keinen Termin/);
  assert.match(auftrag, /Qualitaetskontingent/);
  assert.equal(S.sportwechselAuftragFuer({ letzterSportwechsel: null, sport: "laufsport" }, HEUTE), "");
  assert.equal(
    S.sportwechselAuftragFuer({ letzterSportwechsel: { am: AM, abgelegt: [{ id: "fussball", name: "Fussball" }], neu: [] }, sport: "fussball" }, HEUTE),
    "",
    "Fussball wieder als Hauptsportart: nichts abgelegt",
  );

  assert.deepEqual(S.sportwechselHinweise(bezuege), ["Deine Rahmenbedingungen nennen noch Fussball.", "Ein Eintrag im Gedächtnis nennt noch Fussball."]);
});

test("der Coach-Kontext traegt den Block, solange der Wechsel laeuft", async () => {
  const { buildAthleteContext } = await import("../lib/coach.ts");
  const vorZweiTagen = new Date(Date.now() - 2 * 86_400_000).toISOString();
  const kontext = (letzterSportwechsel) =>
    buildAthleteContext({
      profile: {
        userId: "test", sport: "laufsport", secondarySports: ["radsport"], level: "amateur", goal: null, city: null,
        weeklyGoalHours: null, constraints: "Immer Dienstags und Donnerstags Fussballtraining.", preferences: null,
        methodologyPreference: null, memberSince: new Date("2026-01-05T00:00:00Z"), coachIntroCompleted: true,
        performanceSettings: null, timezone: "Europe/Zurich", letzterSportwechsel,
      },
      memory: [{ id: "m1", content: "Nach jeder Fussballeinheit nach RPE fragen.", source: "chat", createdAt: new Date("2026-10-13T08:00:00Z") }],
      activities: [], healthDays: [], races: [], plan: [],
    });
  const mit = kontext({ am: vorZweiTagen, abgelegt: [{ id: "fussball", name: "Fussball" }], neu: [] });
  assert.match(mit, /## Sportartwechsel \(gerechnet\)/);
  assert.match(mit, /- Rahmenbedingungen: "Immer Dienstags und Donnerstags Fussballtraining\."/);
  assert.match(mit, /- Gedaechtnis \(13\.10\.\): "Nach jeder Fussballeinheit nach RPE fragen\." \[id m1\]/);
  assert.doesNotMatch(kontext(null), /## Sportartwechsel/);
});

test("ueber den einzigen Schreibweg: nach der Einrichtung ein Ereignis, davor keins", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { db } = await import("../db/index.ts");
  const { users, athleteProfiles } = await import("../db/schema.ts");
  const { eq } = await import("drizzle-orm");
  const { getAthleteProfile, updateAthleteProfile } = await import("../lib/repo.ts");
  const ids = [randomUUID(), randomUUID()];
  for (const [i, id] of ids.entries()) {
    await db.insert(users).values({ id, email: `sportwechsel-ereignis-${id}@test.invalid`, name: "Sportwechsel" });
    await db.insert(athleteProfiles).values({
      userId: id,
      sport: "laufsport",
      secondarySports: ["fussball", "radsport"],
      level: "amateur",
      coachIntroCompleted: true,
      ...(i === 0 ? { setupCompletedAt: new Date("2026-08-13T10:00:00Z") } : {}),
      trainingSkeleton: normalisiereSkelett({
        eintraege: [{ tag: "So", rolle: "grundlage", hinweis: "Longrun", anker: true }],
        wochenregeln: [{ typ: "qualitaet", max: 1 }],
        gesetztAm: "2026-10-30T10:00:00Z",
        quelle: "chat",
      }),
    });
  }
  try {
    const [eingerichtet, inEinrichtung] = ids;
    await updateAthleteProfile(eingerichtet, { secondarySports: ["radsport"] });
    const p = await getAthleteProfile(eingerichtet);
    assert.deepEqual(p.letzterSportwechsel.abgelegt, [{ id: "fussball", name: "Fussball" }]);
    assert.deepEqual(p.letzterSportwechsel.neu, []);
    assert.deepEqual(offeneWochenzahlen(p.trainingSkeleton), [{ typ: "qualitaet", text: "höchstens 1 harte Einheit" }]);
    // Dieselbe Menge in anderer Reihenfolge: kein neues Ereignis.
    const vorher = p.letzterSportwechsel.am;
    await updateAthleteProfile(eingerichtet, { secondarySports: ["radsport"] });
    assert.equal((await getAthleteProfile(eingerichtet)).letzterSportwechsel.am, vorher);

    await updateAthleteProfile(inEinrichtung, { secondarySports: ["radsport"] });
    const q = await getAthleteProfile(inEinrichtung);
    assert.equal(q.letzterSportwechsel, null, "in der Einrichtung ist die Wahl kein Wechsel");
    assert.equal(offeneWochenzahlen(q.trainingSkeleton).length, 0);
  } finally {
    for (const id of ids) await db.delete(users).where(eq(users.id, id));
  }
});

test("/profil plant nach einem Wechsel sofort neu, mit dem Wechsel als Grund", () => {
  const quelle = readFileSync(new URL("../lib/actions.ts", import.meta.url), "utf8");
  const fall = (feld) => {
    const ab = quelle.indexOf(`case "${feld}": {`);
    assert.ok(ab > 0, feld);
    return quelle.slice(ab, quelle.indexOf("break;", ab));
  };
  // Seit dem 30.11.2026 mit dem Ergebnis des einzigen Schreibwegs (lib/repo.ts ProfilSchreibErgebnis):
  // der Tausch von Haupt- und Zweitsportart (lib/sportwahl.ts) passiert dort, und auch er plant neu.
  assert.match(fall("sport"), /planeNachSportwechsel\(user\.sub, r\)/);
  assert.match(fall("secondarySports"), /planeNachSportwechsel\(user\.sub, r\)/);
  const fn = quelle.slice(quelle.indexOf("function planeNachSportwechsel"), quelle.indexOf("export async function patchProfil"));
  assert.match(fn, /if \(!r\.nachEinrichtung \|\| !r\.sportartenGeaendert\) return;/, "nicht in der Einrichtung, nur bei einer Aenderung");
  assert.match(fn, /const grund = r\.sportwechsel \? sportwechselGrund\(r\.sportwechsel\) : "Hauptsportart gewechselt";/);
  assert.match(fn, /deferPlanRegeneration\(userId, grund, false\)/, "ohne Uhr-Push");
  const plan = readFileSync(new URL("../lib/plan.ts", import.meta.url), "utf8");
  assert.match(plan, /sportwechselAuftragFuer\(profile, today\) \+/, "der Neuaufbau nennt den Wechsel am Kontextende");
});

test("das Kontingent neu abgeleitet und vorgelegt (Abnahme S-3): neben der alten Abmachung, sonst als Klartext", () => {
  const k = (abmachungen) => ({ min: 2, max: 3, sportName: "Laufsport", stunden: 6, abmachungen });
  const mitOffener = S.sportwechselBlock({ ereignis: WECHSEL, heute: HEUTE, familien: ["fussball"], bezuege: [], kontingent: k([{ text: "höchstens 1 harte Einheit", offen: true }]) });
  assert.match(mitOffener, /Kontingent neu abgeleitet fuer seine Sportarten von heute \(Laufsport, 6 h\/Woche\): 2 bis 3 harte Einheiten je Woche/);
  assert.match(mitOffener, /Vereinbart ist noch "höchstens 1 harte Einheit" von vor dem Wechsel: leg ihm beides vor und frag einmal, was gelten soll/);
  assert.match(S.sportwechselBlock({ ereignis: WECHSEL, heute: HEUTE, familien: [], bezuege: [], kontingent: k([]) }), /Sag es ihm einmal in Klartext; die Zahl gilt, solange er nichts anderes abmacht\./);
  assert.match(S.sportwechselBlock({ ereignis: WECHSEL, heute: HEUTE, familien: [], bezuege: [], kontingent: k([{ text: "mindestens 2 harte Einheiten", offen: false }]) }), /Es gilt seine Abmachung "mindestens 2 harte Einheiten", bis er sie aendert\./);
  assert.match(S.sportwechselBlock({ ereignis: WECHSEL, heute: HEUTE, familien: [], bezuege: [], kontingent: { ...k([]), min: 2, max: 2, stunden: 0 } }), /\(Laufsport, ohne Wochenziel\): 2 harte Einheiten je Woche/);
});

test("im Coach-Kontext: die Zahl kommt aus dem Wochenvertrag ohne die gespeicherte Abmachung", async () => {
  const { buildAthleteContext } = await import("../lib/coach.ts");
  const vorZweiTagen = new Date(Date.now() - 2 * 86_400_000).toISOString();
  const skelett = normalisiereSkelett({
    eintraege: [{ tag: "So", rolle: "grundlage", hinweis: "Longrun", anker: true }],
    wochenregeln: [{ typ: "qualitaet", max: 1, grund: "neben dem Match" }],
    sportwechsel: { am: vorZweiTagen, offen: [], entfernt: [], regeln: ["qualitaet"] },
    gesetztAm: "2026-10-30T10:00:00Z",
    quelle: "chat",
  });
  const t = buildAthleteContext({
    profile: {
      userId: "test", sport: "laufsport", secondarySports: ["radsport"], level: "amateur", goal: null, city: null,
      weeklyGoalHours: 6, constraints: null, preferences: null, methodologyPreference: null,
      memberSince: new Date("2026-06-01T00:00:00Z"), coachIntroCompleted: true, setupCompletedAt: new Date("2026-06-01T00:00:00Z"),
      performanceSettings: null, timezone: "Europe/Zurich", trainingSkeleton: skelett,
      letzterSportwechsel: { am: vorZweiTagen, abgelegt: [{ id: "fussball", name: "Fussball" }], neu: [] },
    },
    memory: [], activities: [], healthDays: [], races: [], plan: [], rennserien: [],
  });
  const m = /Kontingent neu abgeleitet fuer seine Sportarten von heute \(Laufsport, 6 h\/Woche\): (\d+)(?: bis (\d+))? harte Einheiten je Woche/.exec(t);
  assert.ok(m, "die Zeile fehlt");
  assert.ok(Number(m[1]) >= 2, `ohne die Abmachung «hoechstens 1» verlangt der Katalog mindestens zwei, nicht ${m[1]}`);
  assert.match(t, /Vereinbart ist noch "höchstens 1 harte Einheit" von vor dem Wechsel/);
});
