// Der Renntag in der Planung (R-155, lib/renntagPlan.ts): im Plan steht EINE Zeile, das Rennen, mit dem
// Aufwaermen am Anfang ihres Textes. Was das Modell auch liefert, der Code bringt es darauf.
import { test } from "node:test";
import assert from "node:assert/strict";
import { normalisierePlan } from "../lib/planNormalize.ts";
import { nurAusfuehrung } from "../lib/nurAusfuehrung.ts";
import { planSystemRahmen } from "../lib/phasePlan.ts";
import { aufwaermen, einlaufenAusText, renntagFuerZeile } from "../lib/renntag.ts";
import { ordneRenntag, renntagAuftrag } from "../lib/renntagPlan.ts";
import { skelettAbgleich } from "../lib/skeleton.ts";
import { umfangsVerstoesse } from "../lib/wochenumfang.ts";

const MI = "2026-12-30";
const DO = "2026-12-31";
const FR = "2027-01-01";
const SEE = { name: "Gippingen Stauseelauf", date: DO, sport: "laufsport", priority: "A", note: "Ziel 4:00/km" };
const AMATEUR = { level: "amateur", sport: "laufsport" };
const SATZ = "12 Min locker einlaufen, dann 3 Steigerungen über 20 Sek mit 1 Min Trabpause. Rund 10 Min vor dem Start fertig sein.";

const zeile = (date, extra = {}) => ({ date, day: "", title: "Grundlage", detail: "Locker.", durationMin: 60, sessionTyp: "z1z2", slot: "ganztags", watchEligible: true, watchSport: "running", ...extra });
const plane = (zeilen, { rennen = [SEE], athlet = AMATEUR, ...opts } = {}) => {
  const { workouts, bericht } = normalisierePlan([zeile(MI), ...zeilen, zeile(FR)], {
    von: MI,
    tage: 3,
    wettkampfTage: new Map(rennen.map((r) => [r.date, r.name])),
    renntage: { rennen, athlet },
    ...opts,
  });
  return { am: workouts.filter((w) => w.date === DO), workouts, bericht };
};

test("ein leerer Renntag wird die Rennzeile, mit dem Einlaufen im Text und auf der Uhr", () => {
  const { am, bericht } = plane([]);
  assert.equal(am.length, 1);
  const [r] = am;
  assert.equal(r.title, "Gippingen Stauseelauf");
  assert.equal(r.sessionTyp, "wettkampf");
  assert.equal(r.detail, SATZ);
  assert.equal(r.slot, "ganztags");
  assert.equal(r.day, "Do");
  assert.equal(r.watchEligible, true);
  assert.equal(r.watchSport, "running");
  // Distanz unbekannt: die Schaetzung wie beim festen Termin.
  assert.equal(r.durationMin, 90);
  assert.deepEqual(bericht.wettkampfErgaenzt, [DO]);
  assert.deepEqual(bericht.renntagGeordnet, []);
});

test("mit Distanz und Zielpace zaehlt die Dauer Einlaufen und Rennen zusammen", () => {
  const { am } = plane([], { rennen: [{ ...SEE, eckdaten: { distanzKm: 7.53 } }] });
  // 12 Min + 3 × 1:20 Min + 7,53 km × 4:00.
  assert.equal(am[0].durationMin, 16 + 30);
});

test("Einlaufen, Rennen und Auslaufen als drei Zeilen werden eine", () => {
  const { am, bericht } = plane([
    zeile(DO, { title: "Einlaufen", detail: "20 Min locker einlaufen, 4 Steigerungen.", durationMin: 20 }),
    zeile(DO, { title: "Gippingen Stauseelauf 7.53 km", detail: "Erste 2 km kontrolliert in 4:02, dann 4:00/km halten.", sessionTyp: "hit", durationMin: 30 }),
    zeile(DO, { title: "Auslaufen", detail: "Ganz locker.", durationMin: 10 }),
  ]);
  assert.equal(am.length, 1);
  assert.equal(am[0].title, "Gippingen Stauseelauf 7.53 km");
  assert.equal(am[0].sessionTyp, "wettkampf");
  // Der Text des Coachs gilt, nicht der Satz aus der Regel: hat er 20 Min hingeschrieben, sind es 20.
  assert.equal(am[0].detail, "20 Min locker einlaufen, 4 Steigerungen. Erste 2 km kontrolliert in 4:02, dann 4:00/km halten. Danach 10 Min locker auslaufen.");
  // 7,53 km aus dem Titel × 4:00 aus der Notiz + 20 Min + 4 × 1:20 Min.
  assert.equal(am[0].durationMin, 30 + 25);
  assert.deepEqual(bericht.renntagGeordnet, [DO]);
});

test("fehlt das Einlaufen im Text, kommt der Satz davor; steht es da, bleibt der Text", () => {
  const ohne = plane([zeile(DO, { title: "Stauseelauf Gippingen", detail: "Gleichmässig in 4:00/km.", sessionTyp: "wettkampf", durationMin: 35 })]);
  assert.equal(ohne.am[0].detail, `${SATZ} Gleichmässig in 4:00/km.`);
  assert.equal(ohne.am[0].durationMin, 35 + 16);
  const beginn = plane([zeile(DO, { title: "Stauseelauf Gippingen", detail: "Km 1 ruhig anlaufen, dann 4:00/km.", sessionTyp: "wettkampf", durationMin: 35 })]);
  assert.equal(beginn.am[0].detail, `${SATZ} Km 1 ruhig anlaufen, dann 4:00/km.`);

  const text = "12 Min locker einlaufen, 2–3 Steigerungen. Danach in 4:00/km.";
  const mit = plane([zeile(DO, { title: "Gippingen Stauseelauf 7.53 km", detail: text, sessionTyp: "wettkampf", durationMin: 50 })]);
  assert.equal(mit.am[0].detail, text);
  assert.equal(mit.am[0].durationMin, 50);
  assert.equal(mit.am[0].sessionTyp, "wettkampf");
});

test("steht nur ein Einlaufen da, wird daraus die Rennzeile", () => {
  for (const title of ["Einlaufen: Gippingen Stauseelauf", "Aktivierung am Morgen", "Kurzer Shakeout"]) {
    const { am } = plane([zeile(DO, { title, detail: "15 Min locker einlaufen.", durationMin: 15 })]);
    assert.equal(am.length, 1, title);
    assert.equal(am[0].title, "Gippingen Stauseelauf", title);
    assert.equal(am[0].detail, "15 Min locker einlaufen.", title);
    assert.equal(am[0].durationMin, 90, title);
  }
});

test("ein Ruhetag oder ein anderes Training am Renntag weicht dem Rennen", () => {
  for (const w of [zeile(DO, { title: "Ruhetag", detail: "Frei.", sessionTyp: "ruhe", durationMin: 0, watchEligible: false }), zeile(DO, { title: "Intervalle 5x1000 m", detail: "Hart.", sessionTyp: "hit" })]) {
    const { am } = plane([w]);
    assert.deepEqual(am.map((x) => [x.title, x.sessionTyp]), [["Gippingen Stauseelauf", "wettkampf"]], w.title);
  }
});

test("steht das Rennen im Plan, bleibt eine weitere Einheit daneben stehen", () => {
  const { am } = plane([
    zeile(DO, { title: "Gippingen Stauseelauf", detail: "In 4:00/km.", sessionTyp: "wettkampf", slot: "am" }),
    zeile(DO, { title: "Rad locker", detail: "Heimfahrt.", slot: "pm", watchSport: "cycling" }),
  ]);
  assert.deepEqual(am.map((w) => [w.title, w.slot]), [["Gippingen Stauseelauf", "am"], ["Rad locker", "pm"]]);
});

test("Vereinbartes und feste Termine bleiben, wie sie sind", async (t) => {
  await t.test("eine vereinbarte Rennzeile behaelt ihren Text, das Einlaufen daneben geht in ihr auf", () => {
    const vereinbart = zeile(DO, { id: "v1", title: "Gippingen Stauseelauf", detail: "Nach Gefühl.", sessionTyp: "wettkampf", slot: "pm" });
    const { am } = plane([vereinbart, zeile(DO, { title: "Einlaufen", slot: "am", durationMin: 15 })]);
    assert.deepEqual(am.map((w) => [w.id, w.title, w.detail]), [["v1", "Gippingen Stauseelauf", "Nach Gefühl."]]);
  });

  await t.test("ist fuer den Tag etwas anderes vereinbart, kommt keine Rennzeile dazu", () => {
    const { am } = plane([zeile(DO, { id: "v1", title: "Longrun mit Anna", sessionTyp: "z1z2" })]);
    assert.deepEqual(am.map((w) => w.id), ["v1"]);
  });

  await t.test("neben einem festen Termin wird es ein Paar", () => {
    const { am } = plane([zeile(DO, { title: "Vereinstraining (fix)", sessionTyp: "fix", watchEligible: false })]);
    assert.deepEqual(am.map((w) => [w.title, w.slot]), [["Gippingen Stauseelauf", "am"], ["Vereinstraining (fix)", "pm"]]);
  });

  await t.test("«hoechstens eine Einheit»: das Rennen weicht auch einer Verabredung nicht", () => {
    const skelett = { eintraege: [], ausschluesse: [{ tag: "Do", art: "doppel" }] };
    const termin = { art: "partner", id: "t", datum: DO, startTime: "18:30", dauerMin: 60, typ: "locker", mit: "Anna", titel: "Locker", status: "offen", eingetragen: true, wiederkehrend: false };
    const { am } = plane([], { skelett, termine: [termin] });
    assert.ok(am.some((w) => w.title === "Gippingen Stauseelauf"), JSON.stringify(am));
  });

  await t.test("endet der Plan des Modells davor, bleibt der Renntag leer", () => {
    const { workouts } = normalisierePlan([zeile(MI)], { von: MI, tage: 3, fuelleBisTag: 1, renntage: { rennen: [SEE], athlet: AMATEUR } });
    assert.deepEqual(workouts.map((w) => w.date), [MI]);
  });
});

test("ein Spiel, ein Lager und ein abgesagtes Rennen ordnet der Code nicht", () => {
  const spiel = { ...SEE, name: "FC Aarau - FC Baden", sport: "fussball", note: null };
  const { am } = plane([], { rennen: [spiel], athlet: { level: "amateur", sport: "fussball" } });
  assert.deepEqual(am.map((w) => [w.title, w.sessionTyp]), [["FC Aarau - FC Baden", "fix"]]);
  assert.doesNotMatch(am[0].detail, /gehoert|zusaetzlich/);

  for (const extra of [{ kind: "trainingslager" }, { kind: "pflichttermin" }, { cancelledAt: new Date() }]) {
    const tag = [zeile(DO, { title: "Einlaufen" })];
    assert.equal(ordneRenntag(tag, DO, { rennen: [{ ...SEE, ...extra }], athlet: AMATEUR }, true), tag, JSON.stringify(extra));
  }
});

test("je Sportart: Text und Uhr der Rennzeile", () => {
  const faelle = [
    ["radsport", "Zeitfahren Thun", /20 Min locker einfahren, dann 3 Antritte/, "cycling"],
    ["radsport", "Alpenbrevet", /Kein eigenes Einfahren/, null],
    ["mtb", "Bike Cup Schaan", /15 Min locker einfahren/, "cycling"],
    ["triathlon", "Sprint-Triathlon Zug", /12 Min locker einlaufen/, "running"],
    ["triathlon", "Ironman Thun", /Schultern und Hüften mobilisieren/, null],
    ["hyrox", "HYROX Zürich", /10 Min locker einlaufen/, "running"],
    ["ski", "Engadin Skimarathon", /10 Min locker einlaufen/, null],
    ["mx", "SM Lauf 3", /Vor jedem Lauf 10 Min auf Velo oder Rudergerät/, null],
    ["fitness", "Silvesterlauf", /12 Min locker einlaufen/, "running"],
  ];
  for (const [sport, name, text, uhr] of faelle) {
    const { am } = plane([], { rennen: [{ name, date: DO, sport }], athlet: { level: "amateur", sport } });
    assert.equal(am.length, 1, name);
    assert.equal(am[0].sessionTyp, "wettkampf", name);
    assert.match(am[0].detail, text, name);
    assert.equal(am[0].watchEligible, uhr != null, name);
    assert.equal(am[0].watchSport ?? null, uhr, name);
  }
});

test("die Sätze zum Aufwaermen ueberleben den Filter fuer Beschreibungen und lassen sich wieder lesen", () => {
  const rennen = [
    ["laufsport", ["5 km Zofingen", "10 km Bern", "Halbmarathon Basel", "Marathon Zürich", "Stadtlauf"]],
    ["radsport", ["Zeitfahren Thun", "Alpenbrevet"]],
    ["mtb", ["Bike Cup", "Bike Marathon"]],
    ["triathlon", ["Sprint-Triathlon", "70.3 Rapperswil", "Ironman Thun"]],
    ["hyrox", ["HYROX Zürich"]],
    ["ski", ["Sprintrennen", "Engadin Skimarathon"]],
    ["mx", ["MX Wohlen"]],
  ];
  for (const level of ["einsteiger", "amateur", "elite"]) {
    for (const [sport, namen] of rennen) {
      for (const name of namen) {
        const r = { name, date: DO, sport };
        const a = aufwaermen(r, { level, sport });
        assert.equal(nurAusfuehrung(a.satz), a.satz, `${level} ${name}`);
        if (a.minuten > 0 && sport !== "mx") {
          const gelesen = einlaufenAusText(a.satz);
          assert.equal(gelesen.minuten, a.minuten, `${level} ${name}`);
          if (sport !== "hyrox") assert.equal(gelesen.steigerungen, a.steigerungen, `${level} ${name}`);
        }
      }
    }
  }
});

test("die geordnete Zeile ergibt auf der Uhr das Einlaufen, nicht das Rennen", () => {
  const { am } = plane([]);
  const uhr = renntagFuerZeile(am[0], [SEE], AMATEUR);
  assert.equal(uhr.auf, true);
  assert.equal(uhr.plan.titel, "Einlaufen: Gippingen Stauseelauf");
  assert.deepEqual(uhr.plan.steps.map((s) => s.description), ["Locker einlaufen", "Steigerungen"]);
});

test("der Auftrag an das Modell nennt nur die Rennen im Fenster, mit ihrem Satz", () => {
  const rennen = [SEE, { ...SEE, name: "Frühlingslauf", date: "2027-03-20" }, { ...SEE, name: "Abgesagt", cancelledAt: new Date() }, { name: "FC A - FC B", date: MI, sport: "fussball" }];
  const text = renntagAuftrag({ rennen, athlet: AMATEUR }, MI, FR);
  assert.match(text, /## Renntage in dieser Planung/);
  assert.ok(text.includes(`- 2026-12-31 (Do), Gippingen Stauseelauf: das detail beginnt mit "${SATZ}"`));
  assert.doesNotMatch(text, /Frühlingslauf|Abgesagt|FC A/);
  assert.match(text, /genau EINE Zeile: sessionTyp "wettkampf"/);
  assert.equal(renntagAuftrag({ rennen: [], athlet: AMATEUR }, MI, FR), "");
  assert.equal(renntagAuftrag({ rennen, athlet: AMATEUR }, "2027-02-01", "2027-02-07"), "");
  // Und die Regel steht auch im festen Teil des Prompts, fuer jeden Planlauf.
  assert.match(planSystemRahmen(null), /Ein Renntag ist genau EINE Zeile mit sessionTyp "wettkampf"/);
});

test("ein Rennen ist kein Verstoss gegen das Wochenskelett und laesst sich nicht kuerzen", () => {
  const s = { eintraege: [{ tag: "Do", rolle: "fix", hinweis: "Fussballtraining 19:30-21:00" }, { tag: "Fr", rolle: "ruhe" }] };
  const ctx = { blockwoche: false, taper: false, level: "amateur" };
  const tag = (day, date, sessionTyp) => ({ day, date, title: "Rennen", sessionTyp });
  assert.deepEqual(skelettAbgleich(s, [tag("Do", DO, "wettkampf"), tag("Fr", FR, "wettkampf")], ctx), []);
  assert.equal(skelettAbgleich(s, [tag("Do", DO, "z1z2"), tag("Fr", FR, "z1z2")], ctx).length, 2);

  // Eine Woche, die nur durch das Rennen zu voll ist, verlangt keinen zweiten Versuch.
  const woche = ["2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08", "2027-01-09"].map((d) => zeile(d, { title: "Ruhetag", sessionTyp: "ruhe", durationMin: 0 }));
  const k = { heute: "2027-01-04", vergangenProTag: new Map(), schnitt: { minuten: 200, wochen: [], mitDaten: 4 }, wochenzielMin: null };
  const mit = (sessionTyp) => umfangsVerstoesse([...woche, zeile("2027-01-10", { title: "Marathon", sessionTyp, durationMin: 300 })], k).map((v) => v.hart);
  assert.deepEqual(mit("z1z2"), [true]);
  assert.deepEqual(mit("wettkampf"), [false]);
});
