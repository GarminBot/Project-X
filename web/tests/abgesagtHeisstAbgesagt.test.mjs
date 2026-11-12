// "abgesagt soll auch abgesagt bedeuten" (Betreiber, 24.09.2026). Zwei Wege,
// auf denen Abgesagtes in den Plan zurueckkam, beide in der Produktion gelesen:
//
//   1. Das Spiel am 03.10. war in der Wettkampfliste abgesagt (19.09.), stand
//      aber weiter im Kalender — der Neuaufbau plante daraus einen MATCHTAG und
//      legte die Schwelle auf den Vortag.
//   2. Der Trainer sagte das Donnerstagstraining ab, der Coach setzte den Tag
//      auf Ruhetag. Der Neuaufbau plante korrekt "Ruhetag — vom Trainer
//      abgesagt" — und die Normalisierung haengte das Fussballtraining aus dem
//      Skelett wieder an (Morgen Ruhetag, Abend Fussball).
//
// Dazu: an einem Tag mit gemeinsamer Einheit ist ein Doppeltag erlaubt.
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

const { istAbgesagterWettkampf } = await import("../lib/calendar/kontext.ts");
const { normalisiereSkelett, mergeSkelett, mitAusfall, faelltAus, fixAusdruecklichAbgesagt, skelettAbgleich, renderSkelett } = await import(
  "../lib/skeleton.ts"
);
const { normalisierePlan, fehlenderFixTermin } = await import("../lib/planNormalize.ts");

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const ohneKommentare = (s) =>
  s
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !/^\s*(\/\/|\*)/.test(l))
    .join("\n");

const SKELETT = {
  eintraege: [
    { tag: "Di", rolle: "fix", sport: "fussball", hinweis: "Fussballtraining 19:30–21:00" },
    { tag: "Do", rolle: "fix", sport: "fussball", hinweis: "Fussballtraining 19:30–21:00" },
  ],
  gesetztAm: "2026-08-13T09:25:22.663Z",
  quelle: "chat",
};
const DO = "2026-09-24"; // ein Donnerstag
const mitDoAusfall = () => mitAusfall(normalisiereSkelett(SKELETT), { datum: DO, tag: "Do", grund: "vom Trainer abgesagt" });

test("Kalender: ein abgesagter Wettkampf lebt nicht im Kalender weiter", async (t) => {
  const abgesagt = [{ date: "2026-10-03", endDate: null, name: "FC Tägerig 1a (4.) - FC Mellingen 2 (4.)" }];
  await t.test("derselbe Termin wie in der Produktion: gleicher Titel, gleicher Tag", () => {
    assert.equal(istAbgesagterWettkampf({ startDate: "2026-10-03", title: "FC Tägerig 1a (4.) - FC Mellingen 2 (4.)" }, abgesagt), true);
  });
  await t.test("Umlaut ausgeschrieben und ein Zusatz im Titel", () => {
    assert.equal(istAbgesagterWettkampf({ startDate: "2026-10-03", title: "FC Taegerig 1a (4.) - FC Mellingen 2 (4.) Heimspiel" }, abgesagt), true);
  });
  await t.test("anderer Tag oder anderer Termin: bleibt", () => {
    assert.equal(istAbgesagterWettkampf({ startDate: "2026-10-04", title: "FC Tägerig 1a (4.) - FC Mellingen 2 (4.)" }, abgesagt), false);
    assert.equal(istAbgesagterWettkampf({ startDate: "2026-10-03", title: "Zahnarzt" }, abgesagt), false);
  });
  await t.test("ein kurzer Titel wird nicht von einem langen Namen geschluckt", () => {
    const cup = [{ date: "2026-10-03", name: "Fussball Cup Final Region" }];
    assert.equal(istAbgesagterWettkampf({ startDate: "2026-10-03", title: "Fussball" }, cup), false);
  });
  await t.test("Verdrahtung: der Kalender-Kontext filtert mit genau dieser Pruefung", () => {
    const s = ohneKommentare(lies("../lib/calendar/kontext.ts"));
    assert.match(s, /getRaces\(userId, \{ mitAbgesagten: true \}\)/);
    assert.match(s, /const termine = roh\.filter\(\(t\) => !istAbgesagterWettkampf\(t, abgesagte\)\);/);
  });
});

test("Skelett: ein einmaliger Ausfall wird gespeichert und ueberlebt jede Aenderung", async (t) => {
  await t.test("normalisiert, entdoppelt, Ungueltiges faellt weg", () => {
    const s = normalisiereSkelett({
      ...SKELETT,
      ausfaelle: [
        { datum: DO, tag: "Do", grund: "Trainer" },
        { datum: DO, tag: "Do", grund: "doppelt" },
        { datum: "24.09.", tag: "Do" },
        { datum: "2026-09-29", tag: "Xx" },
      ],
    });
    assert.deepEqual(s.ausfaelle, [{ datum: DO, tag: "Do", grund: "Trainer" }]);
  });
  await t.test("mitAusfall aendert gesetztAm nicht — kein Neuaufbau-Ausloeser", () => {
    const s = mitDoAusfall();
    assert.equal(s.gesetztAm, SKELETT.gesetztAm);
    assert.equal(s.ausfaelle.length, 1);
  });
  await t.test("mergeSkelett (Skelett-Aenderung im Chat) nimmt die Ausfaelle mit", () => {
    const neu = mergeSkelett(mitDoAusfall(), [{ tag: "Sa", rolle: "schluessel" }]);
    assert.equal(neu.ausfaelle?.[0]?.datum, DO, "sonst kaeme das abgesagte Training mit der naechsten Skelett-Aenderung zurueck");
  });
  await t.test("faelltAus: nur der feste Termin, nur an dem Datum, Slot beachtet", () => {
    const s = mitDoAusfall();
    assert.equal(faelltAus(s, DO, { rolle: "fix" }), true);
    assert.equal(faelltAus(s, "2026-10-01", { rolle: "fix" }), false, "am naechsten Donnerstag gilt das Skelett wieder");
    assert.equal(faelltAus(s, DO, { rolle: "grundlage" }), false);
    const nurAbend = mitAusfall(normalisiereSkelett(SKELETT), { datum: DO, tag: "Do", slot: "pm" });
    assert.equal(faelltAus(nurAbend, DO, { rolle: "fix", slot: "am" }), false);
    assert.equal(faelltAus(nurAbend, DO, { rolle: "fix", slot: "pm" }), true);
  });
  await t.test("Abgleich meldet den Ausfall nicht als Abweichung", () => {
    const plan = [{ date: DO, day: "Do", sessionTyp: "ruhe", title: "Ruhetag" }];
    assert.equal(skelettAbgleich(normalisiereSkelett(SKELETT), plan, { blockwoche: false, taper: false, level: "amateur" }).length, 1);
    assert.equal(skelettAbgleich(mitDoAusfall(), plan, { blockwoche: false, taper: false, level: "amateur" }).length, 0);
  });
  await t.test("der Kontext nennt kommende Ausfaelle, vergangene nicht", () => {
    assert.match(renderSkelett(mitDoAusfall(), [], "2026-09-23"), /FAELLT AUS .*Do 2026-09-24 — vom Trainer abgesagt/);
    assert.doesNotMatch(renderSkelett(mitDoAusfall(), [], "2026-09-25"), /FAELLT AUS/);
  });
});

test("Normalisierung: ein abgesagter fester Termin kommt nicht zurueck", async (t) => {
  const ruhetag = { date: DO, day: "Do", title: "Ruhetag", detail: "Erholung.", watchEligible: false, sessionTyp: "ruhe", durationMin: 0 };

  await t.test("ohne Ausfall wie bisher: ein schlichter Ruhetag bekommt den Termin", () => {
    const { workouts, bericht } = normalisierePlan([ruhetag], { von: DO, tage: 1, skelett: normalisiereSkelett(SKELETT) });
    assert.deepEqual(bericht.fixErgaenzt, [DO]);
    // Seit dem 30.10.2026 ERSETZT der Termin den Ruhetag, statt mit ihm ein
    // Paar "morgens Ruhetag, abends Fussballtraining" zu bilden (Fynn, Mi 11.11.;
    // lib/planNormalize.ts, Regel 2).
    assert.equal(workouts.length, 1);
    assert.notEqual(workouts[0].sessionTyp, "ruhe");
  });
  await t.test("mit gespeichertem Ausfall: nur der Ruhetag", () => {
    const { workouts, bericht } = normalisierePlan([ruhetag], { von: DO, tage: 1, skelett: mitDoAusfall() });
    assert.deepEqual(bericht.fixErgaenzt, []);
    assert.deepEqual(workouts.map((w) => w.title), ["Ruhetag"]);
    assert.notEqual(workouts[0].slot, "am", "kein halbierter Tag");
  });
  await t.test("der Fall aus der Produktion ohne gespeicherten Ausfall: das Modell sagt es ausdruecklich", () => {
    const wieProduktion = {
      ...ruhetag,
      detail: "Ruhetag — Abweichung vom Skelett (Do fix Fussballtraining): vom Trainer abgesagt wegen deines Infekts.",
    };
    const { bericht } = normalisierePlan([wieProduktion], { von: DO, tage: 1, skelett: normalisiereSkelett(SKELETT) });
    assert.deepEqual(bericht.fixErgaenzt, []);
  });
  await t.test("das Netz ist streng: der Termin muss genannt sein UND abgesagt", () => {
    const fix = SKELETT.eintraege[1];
    assert.equal(fixAusdruecklichAbgesagt({ title: "Lockere Einheit", detail: "morgen ist Fussballmatch" }, fix), false);
    assert.equal(fixAusdruecklichAbgesagt({ title: "Ruhetag", detail: "Das Konzert wurde abgesagt." }, fix), false);
    assert.equal(fixAusdruecklichAbgesagt({ title: "Ruhetag", detail: "Fussballtraining fällt aus (Trainer)." }, fix), true);
  });
  await t.test("Einzeltag-Weg (ergaenzeFixenTermin) liest den Ausfall ueber das Datum", () => {
    const zeile = [{ title: "Ruhetag", detail: "Erholung.", sessionTyp: "ruhe" }];
    assert.ok(fehlenderFixTermin(zeile, mitDoAusfall(), "Do", []), "ohne Datum wie bisher");
    assert.equal(fehlenderFixTermin(zeile, mitDoAusfall(), "Do", [], DO), null);
    assert.ok(fehlenderFixTermin(zeile, mitDoAusfall(), "Do", [], "2026-10-01"), "eine Woche spaeter gilt das Skelett");
    assert.match(lies("../lib/planEditTool.ts"), /fehlenderFixTermin\(rows, skelett, weekdayShortZurich\(date\), termine, date\)/);
  });
});

test("Verwaiste gemeinsame Einheiten: abgesagt oder geloescht heisst nicht mehr im Plan", async (t) => {
  const { verwaisteGemeinsameEinheiten, verwaisteEinheitenAuftrag } = await import("../lib/partnerTermine.ts");
  const termin = (extra = {}) => ({
    art: "partner", id: "v1", regelId: null, quelleId: "p1", datum: "2026-09-30", startTime: "17:15", dauerMin: 60, typ: "locker",
    status: "offen", statusVon: null, wiederkehrend: false, mit: "Robin", titel: "", treffpunkt: null, eigeneAbsage: false, eingetragen: true, ...extra,
  });
  const zeile = { date: "2026-09-30", title: "Locker mit Robin", startTime: "17:15" };
  await t.test("der Termin steht: nichts verwaist", () => {
    assert.deepEqual(verwaisteGemeinsameEinheiten([zeile], [termin()], ["Robin"]), []);
  });
  await t.test("abgesagt: verwaist", () => {
    assert.deepEqual(verwaisteGemeinsameEinheiten([zeile], [termin({ status: "abgesagt" })], ["Robin"]), [{ date: "2026-09-30", title: "Locker mit Robin" }]);
  });
  await t.test("geloescht (kein Termin mehr): verwaist — der Fall aus dem echten Neuaufbau", () => {
    assert.equal(verwaisteGemeinsameEinheiten([{ date: "2026-09-30", title: "Locker mit Zweiter" }], [], ["Zweiter"]).length, 1);
  });
  await t.test("was nicht nach gemeinsam aussieht, bleibt unberuehrt", () => {
    assert.deepEqual(verwaisteGemeinsameEinheiten([{ date: "2026-09-30", title: "Lockere Einheit" }], [], ["Robin"]), []);
    assert.deepEqual(verwaisteGemeinsameEinheiten([{ date: "2026-09-30", title: "Robinson-Intervalle" }], [], ["Robin"]), [], "Name nur als ganzes Wort");
  });
  await t.test("der Block sagt es dem Planer, am Ende des Kontexts", () => {
    assert.match(verwaisteEinheitenAuftrag([{ date: "2026-09-30", title: "Locker mit Robin" }]), /NICHT uebernehmen[\s\S]*2026-09-30: "Locker mit Robin"/);
    assert.equal(verwaisteEinheitenAuftrag([]), "");
    // Seit Abschnitt 19 (24.09.2026) folgen noch die gerechneten Gelaende-
    // Grenzen, seit dem 26.10.2026 die festen Vereinbarungen aus dem Skelett —
    // der verwaiste Block steht weiter direkt nach den Terminen.
    // Seit dem 12.11.2026 im Fenster der Planung (lib/planFenster.ts), nicht ab heute.
    assert.match(
      ohneKommentare(lies("../lib/plan.ts")),
      /gemeinsameTermineAuftrag\(gemeinsameTermine, fenster\.von, fenster\.bis\) \+\s*verwaisteEinheitenAuftrag\(verwaist\)(\s*\+\s*gelaendeGrenzen)?(\s*\+\s*vereinbarungenAuftrag\([^;]*\))?(\s*\+\s*wochenAuftrag)?;/,
    );
  });
});

test("Doppeltag neben einer gemeinsamen Einheit ist erlaubt", () => {
  // Bis zum 12.11.2026 stand der Satz auch im Auftrag des rollenden Tags; seit der
  // Wochenplanung plant nur noch der Neuaufbau, und sein Auftrag kommt von hier.
  const texte = lies("../lib/partnerTermine.ts");
  assert.doesNotMatch(texte, /keine zweite (Einheit )?daneben/, "die gemeinsame Einheit verbot jede zweite Einheit");
  assert.match(texte, /Ein Doppeltag ist erlaubt/);
  assert.match(texte, /Ein DOPPELTAG ist erlaubt: eine zweite Einheit am selben Tag \(slot am\/pm/);
});

test("Coach-Werkzeug: fixFaelltAus speichert den Ausfall, die naechste Neuplanung respektiert ihn", async (t) => {
  if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
    t.skip("nur gegen eine lokale Datenbank");
    return;
  }
  const { db } = await import("../db/index.ts");
  const { users, athleteProfiles, plannedWorkouts } = await import("../db/schema.ts");
  const { eq, and } = await import("drizzle-orm");
  const { executePlanEditTool } = await import("../lib/planEditTool.ts");
  const { getAthleteProfile } = await import("../lib/repo.ts");
  const { todayIsoZurich, shiftIsoDate, weekdayShortZurich } = await import("../lib/time.ts");

  // Der naechste Donnerstag ab morgen — ein Tag mit festem Termin im Skelett.
  let tag = shiftIsoDate(todayIsoZurich(), 1);
  while (weekdayShortZurich(tag) !== "Do") tag = shiftIsoDate(tag, 1);
  const id = randomUUID();
  await db.insert(users).values({ id, email: `ausfall-${id}@test.invalid`, name: "Ausfall-Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, trainingSkeleton: SKELETT });
  const zeilen = () => db.select().from(plannedWorkouts).where(and(eq(plannedWorkouts.userId, id), eq(plannedWorkouts.date, tag)));
  try {
    await t.test("ohne Flag bleibt es wie bisher: der feste Termin wird dazugestellt", async () => {
      await executePlanEditTool(id, { operations: [{ action: "set", date: tag, slot: "am", title: "Lockerer Lauf", detail: "40 Min locker", durationMin: 40, sessionTyp: "z1z2" }] });
      const z = await zeilen();
      assert.ok(z.some((w) => /fussball/i.test(w.title)), "Fussballtraining steht daneben");
    });
    await t.test("mit fixFaelltAus: gespeichert, und der Tag bleibt ohne Training", async () => {
      const antwort = await executePlanEditTool(id, {
        operations: [{ action: "set", date: tag, title: "Ruhetag", detail: "Trainer hat abgesagt.", durationMin: 0, sessionTyp: "ruhe", fixFaelltAus: true }],
      });
      assert.match(antwort, /fester Termin faellt aus — gespeichert/);
      const z = await zeilen();
      assert.deepEqual(z.map((w) => w.title), ["Ruhetag"], "kein Fussballtraining zurueckgehaengt");
      const p = await getAthleteProfile(id);
      assert.equal(p.trainingSkeleton?.ausfaelle?.[0]?.datum, tag);
      assert.equal(p.trainingSkeleton?.gesetztAm, SKELETT.gesetztAm, "kein Neuaufbau-Ausloeser");
      // Die naechste Neuplanung (Normalisierung mit dem gespeicherten Skelett):
      const { bericht } = normalisierePlan(
        [{ date: tag, day: "Do", title: "Lockere Einheit", detail: "30 Min", watchEligible: false, sessionTyp: "z1z2", durationMin: 30 }],
        { von: tag, tage: 1, skelett: p.trainingSkeleton },
      );
      assert.deepEqual(bericht.fixErgaenzt, [], "auch der Neuaufbau haengt es nicht wieder an");
    });
  } finally {
    await db.delete(users).where(eq(users.id, id));
  }
});

test("Coach-Regel: ein abgesagtes Vereinstraining geht mit fixFaelltAus", () => {
  const s = lies("../lib/coach.ts");
  assert.match(s, /FAELLT EIN FESTER TERMIN AUS DEM WOCHENSKELETT AUS/);
  assert.match(s, /fixFaelltAus: true/);
  const tool = ohneKommentare(lies("../lib/planEditTool.ts"));
  assert.match(tool, /fixFaelltAus: \{\s*type: "boolean",/);
  assert.equal((tool.match(/if \(op\.fixFaelltAus === true\) \{/g) ?? []).length, 2, "set UND clear");
});
