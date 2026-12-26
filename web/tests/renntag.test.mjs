import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ablaufWorte,
  aufwaermen,
  aufwaermDauer,
  einlaufenAb,
  einlaufenAusText,
  geltendeWahl,
  istHuegelig,
  lesePace,
  leseStartzeit,
  moeglicheWahl,
  nenntEinlaufen,
  paceAusRennen,
  rennArt,
  rennenAm,
  rennenZurZeile,
  rennKm,
  renntagUhr,
} from "../lib/renntag.ts";
import { fullFrameworkDoc } from "../lib/frameworkDoc.ts";
import { rennstrecke, rennzielSek } from "../lib/zielleiter.ts";

const rennen = (name, mehr = {}) => ({ name, date: "2026-12-31", ...mehr });
const STAUSEE = rennen("Gippingen Stauseelauf 7.53 km", {
  sport: "laufsport",
  priority: "A",
  note: "Ziel Athlet: Durchschnitt 4:00/km (ca. 30:07)",
});
const STAUSEE_TEXT = "12 Min locker einlaufen, 2–3 Steigerungen. Ohne Verpflegung unterwegs, vorher die getestete Koffeinoption nur falls schon im Training ausprobiert.";
const mitWahl = (r, renntag) => ({ ...r, wettkampfDaten: { renntag: { gesetztAm: "2026-12-26", ...renntag } } });
const minuten = (plan) =>
  plan.steps.reduce((a, s) => a + (s.kind === "repeat" ? s.iterations * s.steps.reduce((b, k) => b + (k.durationMinutes ?? 0), 0) : (s.durationMinutes ?? 0)), 0);

// ── Welches Rennen ist es ───────────────────────────────────────────────────

test("rennArt: der Name geht vor die eingetragene Sportart, ausser im Langlauf", () => {
  const faelle = [
    ["Gippingen Stauseelauf 7.53 km", "laufsport", "lauf"],
    ["Silvesterlauf Zürich", "triathlon", "lauf"],
    ["Zürich Marathon", "fitness", "lauf"],
    ["Halbmarathon Luzern", "fussball", "lauf"],
    ["Engadin Skimarathon", "ski", "langlauf"],
    ["Gommerlauf", "ski", "langlauf"],
    ["HYROX Zürich", "laufsport", "hyrox"],
    ["Ironman 70.3 Rapperswil", "laufsport", "triathlon"],
    ["Zuger Triathlon", "radsport", "triathlon"],
    ["Alpenbrevet", "radsport", "rad"],
    ["Black Forest Bike Marathon", "mtb", "mtb"],
    ["Enduro Flims", "mtb", "mtb"],
    ["Motocross Frauenfeld", "mx", "mx"],
    ["SAM MX Open", "mx", "mx"],
    // Ein Durchgang einer Serie ist kein Laufrennen.
    ["SM Lauf 3", "mx", "mx"],
    ["3. SM-Lauf Wohlen", "mx", "mx"],
    ["Bike Cup, 3. Lauf", "mtb", "mtb"],
    ["Strassencup Lauf 2", "radsport", "rad"],
    ["Silvesterlauf", "mx", "lauf"],
    ["Dorflauf 2026", "radsport", "lauf"],
    ["Match gegen Aarau", "fussball", "fussball"],
    ["Stadtmeisterschaft", "fussball", "fussball"],
    ["Volksanlass", "fitness", "lauf"],
    ["CrossFit Throwdown", "fitness", "sonst"],
    ["Seeüberquerung schwimmen", "triathlon", "sonst"],
  ];
  for (const [name, sport, art] of faelle) assert.equal(rennArt({ name, sport }), art, name);
  assert.equal(rennArt({ name: "Klubmeisterschaft" }, "radsport"), "rad", "ohne Angabe gilt die Hauptsportart");
});

test("rennKm: Eckdaten vor Strecke vor Name vor Notiz, und keine Geschwindigkeit", () => {
  assert.equal(rennKm(STAUSEE), 7.53);
  assert.equal(rennKm(rennen("Stadtlauf", { eckdaten: { distanzKm: 9.8 }, note: "10 km" })), 9.8);
  assert.equal(rennKm(rennen("Stadtlauf", { course: { distanzM: 10_240 } })), 10.24);
  assert.equal(rennKm(rennen("Halbmarathon Luzern")), 21.1);
  assert.equal(rennKm(rennen("Zürich Marathon")), 42.2);
  assert.equal(rennKm(rennen("Stadtlauf", { note: "Rundkurs, 10 km, flach" })), 10);
  assert.equal(rennKm(rennen("Stadtlauf", { note: "Pace 4:00/km, mit 15 km/h" })), null);
  assert.equal(rennKm(rennen("Firmenlauf 5k")), 5);
});

// ── Das Aufwaermen ──────────────────────────────────────────────────────────

test("aufwaermen: je kuerzer der Lauf, desto laenger das Einlaufen, im Marathon keines", () => {
  const min = (name, level) => {
    const a = aufwaermen(rennen(name, { sport: "laufsport" }), { level });
    return [a.minuten, a.steigerungen];
  };
  assert.deepEqual(min("Lauf 5 km", "einsteiger"), [10, 3]);
  assert.deepEqual(min("Lauf 5 km", "amateur"), [15, 4]);
  assert.deepEqual(min("Lauf 5 km", "elite"), [20, 5]);
  assert.deepEqual(min("Lauf 10 km", "amateur"), [12, 3]);
  assert.deepEqual(min("Halbmarathon Lauf", "amateur"), [10, 2]);
  assert.deepEqual(min("Halbmarathon Lauf", "einsteiger"), [10, 0]);
  assert.deepEqual(min("Marathon", "amateur"), [0, 0]);
  assert.deepEqual(min("Marathon", "elite"), [10, 0]);
  assert.deepEqual(min("Backyard Ultra Lauf", "amateur"), [0, 0]);
  assert.deepEqual(min("Stadtlauf", "amateur"), [12, 3], "ohne Distanz wie 10 km");
  const a = aufwaermen(STAUSEE, { level: "amateur" });
  assert.equal(a.satz, "12 Min locker einlaufen, dann 3 Steigerungen über 20 Sek mit 1 Min Trabpause. Rund 10 Min vor dem Start fertig sein.");
  assert.equal(a.uhr, "running");
  assert.match(aufwaermen(rennen("Marathon", { sport: "laufsport" })).satz, /^Kein eigenes Einlaufen: die ersten 1–2 km/);
});

test("aufwaermen: jede Sportart bekommt ihr eigenes, und nur Lauf und Rad kommen auf die Uhr", () => {
  const a = (name, sport, mehr = {}) => aufwaermen(rennen(name, { sport, ...mehr }), { level: "amateur" });
  assert.equal(a("Einzelzeitfahren Uster", "radsport").uhr, "cycling");
  assert.ok(aufwaermDauer(a("Kriterium Wetzikon", "radsport")) >= 20 && aufwaermDauer(a("Kriterium Wetzikon", "radsport")) <= 30);
  assert.equal(a("Alpenbrevet", "radsport").minuten, 0);
  assert.equal(a("Radmarathon Säntis", "radsport").minuten, 0);
  assert.equal(aufwaermDauer(a("Cross-Country Buchs", "mtb")), 19);
  assert.equal(a("Black Forest Bike Marathon", "mtb").minuten, 0);
  assert.equal(aufwaermDauer(a("Sprint-Triathlon Zug", "triathlon")), 16);
  assert.deepEqual([a("Ironman 70.3 Rapperswil", "triathlon").minuten, a("Ironman 70.3 Rapperswil", "triathlon").steigerungen], [10, 0]);
  assert.equal(a("Ironman Zürich", "triathlon").minuten, 0);
  assert.equal(a("Inferno", "triathlon", { note: "Langdistanz" }).minuten, 0);
  assert.equal(a("HYROX Zürich", "hyrox").uhr, "running");
  assert.match(a("HYROX Zürich", "hyrox").satz, /SkiErg/);
  for (const [name, sport] of [["Engadin Skimarathon", "ski"], ["Sprint Davos", "ski"], ["Motocross Frauenfeld", "mx"], ["Match", "fussball"]]) {
    assert.equal(a(name, sport).uhr, null, name);
  }
  assert.match(a("Motocross Frauenfeld", "mx").satz, /^Vor jedem Lauf 10 Min auf Velo oder Rudergerät/);
  assert.equal(a("Match", "fussball").satz, "", "beim Fussball macht das Team das Aufwaermen");
});

test("das Trainingsdokument (7.4) und der Code nennen dieselben Zahlen", () => {
  const kapitel = fullFrameworkDoc().split(/\n(?=#{2,4} )/).find((t) => t.startsWith("### 7.4 "));
  const tabelle = kapitel.split("\n").filter((z) => z.startsWith("| ")).slice(1).map((z) => z.split("|").map((x) => x.trim()).slice(1, -1));
  const beispiele = {
    "Laufen bis 7 km": [["Dorflauf 7 km", "laufsport"], ["Dorflauf 5 km", "fitness"]],
    "Laufen bis 12 km": [["Dorflauf 7.53 km", "laufsport"], ["Dorflauf 12 km", "laufsport"], ["Dorflauf", "laufsport"]],
    "Laufen bis 30 km": [["Dorflauf 12.5 km", "laufsport"], ["Halbmarathon", "laufsport"], ["Dorflauf 30 km", "laufsport"]],
    "Marathon und länger": [["Marathon", "laufsport"], ["Ultra-Trail", "laufsport"]],
    "Rad: Zeitfahren": [["Einzelzeitfahren", "radsport"], ["Kriterium", "radsport"], ["Rundstrecke 60 km", "radsport"]],
    "Mountainbike Cross-Country": [["Cross-Country", "mtb"], ["Bikerennen 40 km", "mtb"]],
    "Rad- und Mountainbike-Marathon": [["Radmarathon", "radsport"], ["Rundstrecke 61 km", "radsport"], ["Bike Marathon", "mtb"], ["Bikerennen 41 km", "mtb"]],
    "Triathlon Sprint und Olympisch": [["Sprint-Triathlon", "triathlon"], ["Triathlon, olympische Distanz", "triathlon"]],
    "Triathlon Halbdistanz": [["Ironman 70.3", "triathlon"]],
    "Triathlon Langdistanz": [["Ironman", "triathlon"]],
    Hyrox: [["HYROX", "hyrox"]],
    "Langlauf bis 40 km": [["Langlaufrennen 15 km", "ski"]],
    "Langlauf ab 40 km": [["Langlaufrennen 40 km", "ski"], ["Skimarathon", "ski"]],
    Motocross: [["Motocross", "mx"]],
    Fussball: [["Match", "fussball"]],
  };
  assert.equal(tabelle.length, Object.keys(beispiele).length, "jede Zeile hat ein Beispiel");
  for (const [rennenWort, ...spalten] of tabelle) {
    const zeile = Object.entries(beispiele).filter(([k]) => rennenWort.startsWith(k));
    assert.equal(zeile.length, 1, rennenWort);
    ["einsteiger", "amateur", "elite"].forEach((level, i) => {
      const zelle = spalten[i] === "gleich" ? spalten[0] : spalten[i];
      const zahl = (muster) => Number(muster.exec(zelle)?.[1] ?? 0);
      const soll = [zahl(/^(\d+) Min/), zahl(/(\d+) (?:Steigerungen|Antritte)/)];
      for (const [name, sport] of zeile[0][1]) {
        const a = aufwaermen(rennen(name, { sport }), { sport, level });
        assert.deepEqual([a.minuten, a.steigerungen], soll, `${rennenWort}, ${level}: ${name}`);
        assert.match(a.satz, soll[0] ? new RegExp(`${soll[0]} Min`) : /^(?:Kein |$)/, name);
      }
    });
  }
});

// ── Lesen, was im Plan steht ────────────────────────────────────────────────

test("einlaufenAusText: liest Minuten und Steigerungen, wie Menschen und Modelle sie schreiben", () => {
  const lies = (t) => {
    const e = einlaufenAusText(t);
    return e && [e.minuten, e.steigerungen, e.sekunden, e.meter];
  };
  assert.deepEqual(lies(STAUSEE_TEXT), [12, 3, null, null]);
  assert.deepEqual(lies("12 Min locker einlaufen, dann 3 Steigerungen über 20 Sek mit 1 Min Trabpause. Rund 10 Min vor dem Start fertig sein."), [12, 3, 20, null]);
  assert.deepEqual(lies("15 Min einlaufen mit 4x80 m Steigerungen, dann Start um 10:15 Uhr."), [15, 4, null, 80]);
  assert.deepEqual(lies("Einlaufen 10-15 Min. locker, 3 Steigerungen à 20 Sek."), [15, 3, 20, null]);
  assert.deepEqual(lies("30 Min vor dem Start 10 Min locker einlaufen und 3 x 20 Sek Steigerung."), [10, 3, 20, null]);
  assert.deepEqual(lies("Aufwärmen: 20 Min locker laufen. Vier kurze Strides. Dann das Rennen: 5 km ruhig, danach 3:55/km."), [20, 4, null, null]);
  assert.deepEqual(lies("Aufwärmen:\n- 12 Min locker\n- 3 Steigerungen à 80 m\nRennen:\n- erste 2 km in 4:05"), [12, 3, null, 80]);
  assert.deepEqual(lies("Warm-up 10 Min, dann an den Start."), [10, 0, null, null]);
  assert.deepEqual(lies("Kurz einlaufen, ein paar Steigerungen."), [null, 3, null, null]);
  assert.deepEqual(lies("20 Min einrollen, dann 3 Antritte über 20 Sek mit 1 Min locker dazwischen."), [20, 3, 20, null]);
  assert.deepEqual(lies("20 Min locker einfahren, dann 3 Antritte über 20 Sek mit 1 Min locker dazwischen."), [20, 3, 20, null]);
  assert.deepEqual(lies("Kein eigenes Einlaufen: die ersten 1–2 km ruhig anlaufen."), [0, 0, null, null]);
  assert.equal(lies("Erste 5 km in 4:30, dann nach Gefühl. Alle 20 Min ein Gel."), null);
  // «anlaufen» ist am Renntag der Beginn des Rennens.
  assert.equal(lies("Die ersten 10 Min ruhig anlaufen, dann Renntempo."), null);
  assert.deepEqual(lies("Ruhig anlaufen, ab km 5 Druck. Vorher 15 Min einlaufen, 3 Steigerungen."), [15, 3, null, null]);
  assert.equal(lies(""), null);
  assert.equal(lies(null), null);
});

test("nenntEinlaufen: auch die ausdrueckliche Absage zaehlt als genannt", () => {
  assert.equal(nenntEinlaufen("Kein eigenes Einlaufen: ruhig anlaufen."), true);
  assert.equal(nenntEinlaufen("Aufwärmen mit dem Team."), true);
  assert.equal(nenntEinlaufen("Erste 5 km in 4:30, dann nach Gefühl."), false);
  assert.equal(nenntEinlaufen("Die erste Runde ruhig anrollen, dann im Feld bleiben."), false);
});

// ── Zielpace und Startzeit ──────────────────────────────────────────────────

test("lesePace: ein Wert wird ein Band von zwei Prozent, eine Spanne bleibt", () => {
  assert.deepEqual(lesePace("4:00"), { vonSek: 235, bisSek: 245 });
  assert.deepEqual(lesePace("4:00/km"), { vonSek: 235, bisSek: 245 });
  assert.deepEqual(lesePace("5:00 min/km"), { vonSek: 295, bisSek: 305 });
  assert.deepEqual(lesePace("3:55-4:05"), { vonSek: 235, bisSek: 245 });
  assert.deepEqual(lesePace("4:10 – 4:02 /km"), { vonSek: 242, bisSek: 250 });
  assert.equal(lesePace("schnell"), null);
  assert.equal(lesePace("1:45"), null, "keine Pace, eine Zielzeit");
  assert.equal(lesePace("12:30"), null);
});

test("paceAusRennen: aus der Notiz, sonst Zielzeit durch Distanz", () => {
  assert.equal(paceAusRennen(STAUSEE), 240);
  assert.equal(paceAusRennen(rennen("Stauseelauf 7.53 km", { note: "Ziel ca. 30:07" })), 240);
  assert.equal(paceAusRennen(rennen("Halbmarathon Luzern", { note: "Zielzeit 1:45" })), 299);
  assert.equal(paceAusRennen(rennen("Stadtlauf 10 km", { note: "unter 40 Min" })), 240);
  assert.equal(paceAusRennen(rennen("Zürich Marathon", { wettkampfDaten: { zeitbudget: { zielSek: 3 * 3600, komponenten: [], erfasstAm: "2026-12-01" } } })), 256);
  assert.equal(paceAusRennen(rennen("Ultra 100 km", { note: "Start 6:00, Ziel ankommen" })), null, "die Startzeit ist keine Zielzeit");
  assert.equal(paceAusRennen(rennen("Stadtlauf 10 km", { note: "Start um 09:30 Uhr" })), null);
  assert.equal(paceAusRennen(rennen("Stadtlauf", { note: "Zielzeit 40:00" })), null, "ohne Distanz keine Pace");
});

test("die Zielpace auf der Uhr ist die aus der Renneinteilung, nicht eine zweite Leseart", () => {
  const faelle = [
    ["Halbmarathon Luzern", "Ziel unter 1:45, Vorjahr 5:10/km", null],
    ["Stadtlauf 10 km", "Bestzeit 41:30, Ziel 40:00", null],
    ["Stauseelauf 7.53 km", "Ziel Athlet: Durchschnitt 4:00/km (ca. 30:07)", null],
    ["Stadtlauf 10 km", null, "10 km unter 45 Minuten"],
  ];
  for (const [name, note, goal] of faelle) {
    const r = rennen(name, { sport: "laufsport", note });
    const strecke = rennstrecke(r);
    const sek = rennzielSek(r, strecke, goal);
    assert.ok(sek, name);
    assert.equal(paceAusRennen(r, { goal }), Math.round(sek / strecke.km), `${name}: ${note ?? goal}`);
  }
  assert.equal(paceAusRennen(rennen("Halbmarathon Luzern", { note: "Ziel unter 1:45, Vorjahr 5:10/km" })), 299);
  // Sein Zieltext gilt nur fuer dieselbe Strecke, die Notiz geht vor, und das Zeitbudget kommt zuletzt.
  assert.equal(paceAusRennen(rennen("Stadtlauf 5 km"), { goal: "10 km unter 45 Minuten" }), null);
  assert.equal(paceAusRennen(rennen("Stadtlauf 10 km", { note: "Ziel 43:00" }), { goal: "10 km unter 45 Minuten" }), 258);
  const budget = { wettkampfDaten: { zeitbudget: { zielSek: 2400, komponenten: [], erfasstAm: "2026-12-01" } } };
  assert.equal(paceAusRennen(rennen("Stadtlauf 10 km", { note: "Ziel 43:00", ...budget })), 258);
  assert.equal(paceAusRennen(rennen("Stadtlauf 10 km", budget)), 240);
  // Ohne bekannte Distanz gilt das Tempo aus der Notiz, und nur beim Laufen gibt es eine Pace.
  assert.equal(paceAusRennen(rennen("Silvesterlauf", { note: "Ziel 4:10/km" })), 250);
  assert.equal(paceAusRennen(rennen("Zeitfahren Biel", { sport: "radsport", eckdaten: { distanzKm: 20 }, note: "Ziel unter 55 Min" })), null);
  assert.equal(paceAusRennen(rennen("HYROX Zürich", { sport: "hyrox", eckdaten: { distanzKm: 8 }, wettkampfDaten: { zeitbudget: { zielSek: 4200, komponenten: [], erfasstAm: "2026-12-01" } } })), null, "darin stecken die Stationen");
});

test("leseStartzeit und einlaufenAb", () => {
  assert.equal(leseStartzeit("11:20"), "11:20");
  assert.equal(leseStartzeit("9.05"), "09:05");
  assert.equal(leseStartzeit("11 Uhr"), "11:00");
  assert.equal(leseStartzeit("11:20 Uhr"), "11:20");
  for (const falsch of ["", "25:00", "mittags", "11:75"]) assert.equal(leseStartzeit(falsch), null, falsch);
  assert.equal(einlaufenAb("11:20", aufwaermDauer({ minuten: 12, steigerungen: 3 })), "10:50");
  assert.equal(einlaufenAb("00:10", 16), null);
});

test("ablaufWorte: Start und Aufwaermen mit den Zahlen aus dem Plan, damit der Coach keine eigenen nennt", () => {
  const um = (r, startzeit) => mitWahl(r, { startzeit });
  const lauf = { level: "amateur", sport: "laufsport" };
  assert.equal(ablaufWorte(um(STAUSEE, "11:20"), "12 Min locker einlaufen, dann 3 Steigerungen über 20 Sek.", lauf), "Start 11:20, Einlaufen ab 10:50 (12 Min locker, dann 3 Steigerungen über 20 Sek).");
  assert.equal(ablaufWorte(um(STAUSEE, "11:20"), "20 Min einlaufen, dann eine Steigerung über 100 m.", lauf), "Start 11:20, Einlaufen ab 10:45 (20 Min locker, dann 1 Steigerung über 100 m).");
  assert.equal(ablaufWorte(STAUSEE, "15 Min locker einlaufen.", lauf), "Einlaufen: 15 Min locker.", "ohne Startzeit");
  assert.equal(ablaufWorte(rennen("Kriterium Basel", { sport: "radsport" }), "", { level: "amateur" }), "Einfahren: 20 Min locker, dann 3 Antritte über 20 Sek.");
  // Wo es kein Einlaufen gibt oder der Plantext etwas anderes beschreibt, steht hoechstens die Zeit.
  assert.equal(ablaufWorte(um(rennen("Zürich Marathon", { sport: "laufsport" }), "08:30"), "", lauf), "Start 08:30.");
  assert.equal(ablaufWorte(um(rennen("SM Lauf 3", { sport: "mx" }), "13:00"), "", { sport: "mx" }), "Start 13:00, Aufwärmen ab 12:40.");
  assert.equal(ablaufWorte(rennen("Zürich Marathon", { sport: "laufsport" }), "", lauf), "");
  assert.equal(ablaufWorte(rennen("Match gegen Aarau", { sport: "fussball" }), "", { sport: "fussball" }), "");
});

// ── Was auf die Uhr kommt ───────────────────────────────────────────────────

test("Stauseelauf: auf der Uhr ist nur das Einlaufen, nicht 35 Min «Locker» fuer das Rennen", () => {
  const u = renntagUhr(STAUSEE, { title: STAUSEE.name, detail: STAUSEE_TEXT }, { level: "amateur", sport: "laufsport" });
  assert.equal(u.auf, true);
  assert.equal(u.plan.renntag, "einlaufen");
  assert.equal(u.plan.titel, "Einlaufen: Gippingen Stauseelauf 7.53 km");
  assert.equal(minuten(u.plan), 16);
  assert.deepEqual(u.plan.steps, [
    { kind: "single", stepType: "warmup", description: "Locker einlaufen", durationMinutes: 12 },
    {
      kind: "repeat",
      description: "Steigerungen",
      iterations: 3,
      steps: [
        { kind: "single", stepType: "interval", description: "Steigerung", durationMinutes: 20 / 60 },
        { kind: "single", stepType: "recovery", description: "Locker traben", durationMinutes: 1 },
      ],
    },
  ]);
  assert.ok(!JSON.stringify(u.plan.steps).includes("target"), "beim Einlaufen piepst keine Vorgabe");
  assert.equal(u.plan.nurRahmen, true, "der Text der Einheit bleibt sichtbar");
});

test("Einlaufen: der Plantext geht vor die Regel, und ohne Text gilt die Regel", () => {
  const plan = (detail, r = STAUSEE) => renntagUhr(r, { title: r.name, detail }, { level: "amateur" }).plan;
  assert.equal(plan("20 Min locker einlaufen, 4x80 m Steigerungen.").steps[0].durationMinutes, 20);
  assert.deepEqual(plan("20 Min locker einlaufen, 4x80 m Steigerungen.").steps[1].steps[0].distanceMeters, 80);
  assert.equal(plan("Vorne nicht überziehen.").steps[0].durationMinutes, 12);
  assert.equal(plan("Vorne nicht überziehen.").steps[1].iterations, 3);
  assert.equal(plan("Kurz einlaufen, 1 Steigerung.").steps.length, 3, "eine einzelne Steigerung ist kein Block");
  assert.deepEqual(renntagUhr(STAUSEE, { title: "x", detail: "Kein Einlaufen, direkt an den Start." }).auf, false);
});

test("wo die Regel kein Einlaufen vorsieht, kommt es auf die Uhr, sobald es im Plan steht", () => {
  const uhr = (name, sport, detail) => renntagUhr(rennen(name, { sport }), { title: name, detail }, { level: "amateur", sport });
  for (const [name, sport, detail, wort, min] of [
    ["Zürich Marathon", "laufsport", "10 Min locker einlaufen.", "Einlaufen", 10],
    ["Radmarathon Säntis", "radsport", "15 Min locker einfahren.", "Einfahren", 15],
    ["Ironman Zürich", "triathlon", "5 Min locker einlaufen.", "Einlaufen", 5],
  ]) {
    assert.deepEqual([uhr(name, sport, detail).plan.titel, minuten(uhr(name, sport, detail).plan)], [`${wort}: ${name}`, min]);
    assert.equal(uhr(name, sport, "").grund, `Vor diesem Rennen gibt es kein eigenes ${wort}, deshalb steht nichts auf der Uhr.`);
  }
  assert.equal(uhr("Engadin Skimarathon", "ski", "10 Min locker einlaufen.").auf, false, "auf Ski nie");
  assert.equal(uhr("Zürich Marathon", "laufsport", "Die ersten 10 Min ruhig anlaufen.").auf, false, "das ist der Beginn des Rennens");
});

test("Zielpace: das Rennen ist ein offener Schritt mit Band, das Einlaufen steht nur im Text", () => {
  const r = mitWahl(STAUSEE, { uhr: "zielpace", zielPace: { vonSek: 235, bisSek: 245 } });
  const u = renntagUhr(r, { title: r.name, detail: STAUSEE_TEXT }, { level: "amateur" });
  assert.equal(u.plan.renntag, "zielpace");
  assert.equal(u.plan.titel, "Rennen: Gippingen Stauseelauf 7.53 km");
  assert.equal(u.plan.steps.length, 1);
  const [s] = u.plan.steps;
  assert.equal(s.offen, true);
  assert.equal(s.target.type, "pace");
  assert.ok(Math.abs(s.target.min - 235 / 60) < 1e-9 && Math.abs(s.target.max - 245 / 60) < 1e-9);
  assert.equal(s.distanceMeters, 8000, "Ersatz fuer Geraete ohne offene Schritte: fuenf Prozent mehr als die Strecke");
  assert.match(u.plan.kurz, /3:55–4:05\/km/);

  // Steht die Distanz nur im Titel der Planzeile, gilt sie von dort.
  const ohneKm = { ...r, name: "Gippingen Stauseelauf" };
  assert.equal(renntagUhr(ohneKm, { title: STAUSEE.name, detail: STAUSEE_TEXT }).plan.steps[0].distanceMeters, 8000);
  assert.equal(renntagUhr(ohneKm, { title: ohneKm.name, detail: STAUSEE_TEXT }).plan.steps[0].distanceMeters, undefined);
});

test("Alles in einem: Einlaufen, warten auf den Startschuss, Rennen als letzter Schritt", () => {
  const r = mitWahl(STAUSEE, { uhr: "ganz", zielPace: { vonSek: 235, bisSek: 245 } });
  const { plan } = renntagUhr(r, { title: r.name, detail: STAUSEE_TEXT }, { level: "amateur" });
  assert.deepEqual(plan.steps.map((s) => (s.kind === "repeat" ? "repeat" : s.stepType)), ["warmup", "repeat", "rest", "interval"]);
  assert.equal(plan.steps[2].offen, true);
  assert.match(plan.steps[2].description, /Lap-Taste/);
  assert.equal(plan.steps[3].description, "Rennen");
  // Im Marathon gibt es kein Einlaufen: dann bleibt das Rennen allein, ohne Warteschritt davor.
  const m = mitWahl(rennen("Zürich Marathon", { sport: "laufsport" }), { uhr: "ganz", zielPace: { vonSek: 250, bisSek: 260 } });
  assert.equal(renntagUhr(m, { title: m.name, detail: "" }).plan.steps.length, 1);
});

test("Nichts auf die Uhr, und Rennen, zu denen nichts gehoert", () => {
  const nichts = renntagUhr(mitWahl(STAUSEE, { uhr: "nichts" }), { title: "x", detail: STAUSEE_TEXT });
  assert.equal(nichts.auf, false);
  assert.match(nichts.grund, /so hast du es mit dem Coach abgemacht/);
  for (const [name, sport] of [["Match gegen Aarau", "fussball"], ["Motocross Frauenfeld", "mx"], ["Engadin Skimarathon", "ski"], ["Zürich Marathon", "laufsport"], ["Alpenbrevet", "radsport"], ["Ironman Zürich", "triathlon"]]) {
    const u = renntagUhr(rennen(name, { sport }), { title: name, detail: "" }, { level: "amateur" });
    assert.equal(u.auf, false, name);
    assert.ok(!/abgemacht/.test(u.grund), `${name}: nichts behaupten, was er nie gesagt hat`);
  }
});

test("HYROX: auf Wunsch acht Laeufe und acht Stationen, weiter mit der Lap-Taste", () => {
  const r = mitWahl(rennen("HYROX Zürich", { sport: "hyrox" }), { uhr: "ganz" });
  const { plan } = renntagUhr(r, { title: r.name, detail: "" }, { sex: "male", hyroxDivision: "open" });
  assert.equal(plan.steps.length, 16);
  assert.ok(plan.steps.every((s) => s.kind === "single" && s.offen === true && !s.distanceMeters && !s.durationMinutes));
  assert.deepEqual(plan.steps.slice(0, 4).map((s) => s.description), ["Lauf 1 von 8: 1 km", "SkiErg 1000 m", "Lauf 2 von 8: 1 km", "Sled Push 50 m, 152 kg"]);
  assert.equal(plan.steps[11].description, "Farmers Carry 200 m, 2x24 kg");
  assert.equal(plan.steps[15].description, "Wall Balls 100 Wdh., 6 kg");
  const ohne = renntagUhr(r, { title: r.name, detail: "" }, {}).plan;
  assert.equal(ohne.steps[3].description, "Sled Push 50 m", "ohne Geschlecht kein geratenes Gewicht");
  assert.equal(renntagUhr(rennen("HYROX Zürich", { sport: "hyrox" }), { title: "x", detail: "" }).plan.renntag, "einlaufen");
});

test("Welche Wahl es gibt: Zielpace nur flach und nur beim Laufen", () => {
  assert.deepEqual(moeglicheWahl(STAUSEE), ["einlaufen", "zielpace", "ganz", "nichts"]);
  const berg = rennen("Stadtlauf 10 km", { sport: "laufsport", eckdaten: { hmAuf: 300 } });
  assert.equal(istHuegelig(berg), true);
  assert.deepEqual(moeglicheWahl(berg), ["einlaufen", "nichts"]);
  assert.deepEqual(moeglicheWahl(rennen("Zermatt Trail 12 km", { sport: "laufsport" })), ["einlaufen", "nichts"]);
  assert.deepEqual(moeglicheWahl(rennen("HYROX Zürich", { sport: "hyrox" })), ["einlaufen", "ganz", "nichts"]);
  assert.deepEqual(moeglicheWahl(rennen("Kriterium", { sport: "radsport" })), ["einlaufen", "nichts"]);
  assert.deepEqual(moeglicheWahl(rennen("Match", { sport: "fussball" })), ["nichts"]);
  // Der Marathon hat kein Einlaufen, die Zielpace geht trotzdem.
  assert.ok(moeglicheWahl(rennen("Zürich Marathon", { sport: "laufsport" })).includes("zielpace"));
});

test("geltendeWahl: eine Wahl, die hier nicht geht, faellt auf den Normalfall zurueck", () => {
  assert.equal(geltendeWahl(STAUSEE), "einlaufen");
  assert.equal(geltendeWahl(mitWahl(STAUSEE, { uhr: "zielpace" })), "zielpace", "die Pace steht als Ziel am Rennen");
  assert.equal(geltendeWahl(mitWahl({ ...STAUSEE, note: null }, { uhr: "zielpace" })), "einlaufen", "ohne Pace keine Zielpace");
  assert.equal(geltendeWahl(mitWahl({ ...STAUSEE, note: null }, { uhr: "ganz" })), "einlaufen");
  assert.equal(geltendeWahl(mitWahl(STAUSEE, { startzeit: "11:20" })), "einlaufen");
  const huegelig = mitWahl({ ...STAUSEE, eckdaten: { hmAuf: 400 } }, { uhr: "zielpace", zielPace: { vonSek: 235, bisSek: 245 } });
  assert.equal(geltendeWahl(huegelig), "einlaufen");
});

// ── Welche Planzeile gehoert zum Rennen ─────────────────────────────────────

test("rennenZurZeile: nur echte Rennzeilen, und nur Rennen, die stattfinden", () => {
  const zeile = { date: "2026-12-31", title: STAUSEE.name, sessionTyp: "wettkampf" };
  assert.equal(rennenZurZeile(zeile, [STAUSEE]), STAUSEE);
  assert.equal(rennenZurZeile({ ...zeile, sessionTyp: "z1z2", title: "Shakeout" }, [STAUSEE]), null);
  assert.equal(rennenZurZeile({ ...zeile, sessionTyp: "fix" }, [STAUSEE]), STAUSEE);
  assert.equal(rennenZurZeile({ ...zeile, sessionTyp: "fix", title: "Fussballtraining (fix)" }, [STAUSEE]), null);
  // Fehlt der Kalendereintrag, bleibt es eine Rennzeile: sonst fuellte die Uhr wieder 35 Min «Locker» ein.
  assert.equal(rennenZurZeile(zeile, []).name, STAUSEE.name);
  assert.equal(rennenAm([{ ...STAUSEE, cancelledAt: new Date() }], "2026-12-31"), null);
  for (const kind of ["trainingslager", "rennserie", "pflichttermin"]) assert.equal(rennenAm([{ ...STAUSEE, kind }], "2026-12-31"), null, kind);
});

test("rennenAm: bei zwei Rennen am Tag gilt der Name im Titel, sonst die Prioritaet", () => {
  const b = rennen("Kinderlauf", { priority: "C" });
  assert.equal(rennenAm([b, STAUSEE], "2026-12-31"), STAUSEE);
  assert.equal(rennenAm([STAUSEE, b], "2026-12-31", "Kinderlauf begleiten"), b);
});
