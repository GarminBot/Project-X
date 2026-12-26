// Einzelne Bausteine einer Einheit sperren (lib/bausteinSperre.ts, 23.12.2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { istBeinOrt } from "../lib/koerperRegion.ts";
import { bausteineIn, bausteineDerRegion, mitGehenAufgefuellt, ohneBausteine } from "../lib/bausteinSperre.ts";

const in_ = (title, detail = "", sessionTyp = "z1z2") => [...bausteineIn({ title, detail, sessionTyp })].sort();

test("erkannt werden Sprünge, Sprints, Bergab-Tempo und schwere Kraft", () => {
  assert.deepEqual(in_("Kraft Beine", "Goblet Squats 3x12, Box Jumps 3x5, Rumpf", "kraft"), ["schwereKraft", "sprung"].filter((b) => in_("Kraft Beine", "Goblet Squats 3x12, Box Jumps 3x5, Rumpf", "kraft").includes(b)));
  assert.ok(in_("Kraft", "Seilspringen 3x30 s", "kraft").includes("sprung"));
  assert.ok(in_("Kraft", "Strecksprünge 3x5", "kraft").includes("sprung"));
  assert.ok(in_("Kraft", "Pogo Hops 3x20", "kraft").includes("sprung"));
  assert.deepEqual(in_("Lockerer Lauf", "45 Min locker, am Ende 6x20 s Steigerungen"), ["sprint"]);
  assert.deepEqual(in_("Lockerer Lauf", "45 Min locker, am Ende 5 Strides"), ["sprint"]);
  assert.deepEqual(in_("Grundlage Rad", "90 Min, darin 5 Antritte à 15 s"), ["sprint"]);
  assert.deepEqual(in_("Hügelsprints", "8x10 s steil bergauf"), ["sprint"]);
  assert.deepEqual(in_("Bergab-Intervalle", "6x2 Min"), ["bergab"]);
  assert.deepEqual(in_("Trail", "zügig bergab laufen, bergauf gehen"), ["bergab"]);
  assert.ok(in_("Maximalkraft Beine", "Kniebeuge 4x4 bei 85 %", "kraft").includes("schwereKraft"));
});

test("nicht erkannt wird, was nur so klingt oder verneint ist", () => {
  assert.deepEqual(in_("Kraft leicht", "Mobilität für Hüfte und Sprunggelenk", "kraft"), []);
  assert.deepEqual(in_("Lockerer Lauf", "45 Min locker, ohne Antritte und ohne Steigerungen"), []);
  assert.deepEqual(in_("Lockerer Lauf", "45 Min, keine Sprünge, Sprints oder Antritte"), []);
  assert.deepEqual(in_("Koppeltraining für die Sprintdistanz", "40 Min Rad, 15 Min Lauf"), []);
  assert.deepEqual(in_("Trail", "locker bergab gehen"), []);
  assert.deepEqual(in_("Grundlage", "jede Woche fünf Minuten länger, die Steigerung kommt von allein"), [], "die Steigerung des Umfangs ist kein Steigerungslauf");
});

const ersatz = (z) => ({ ...z, title: "ERSATZ", detail: "Ersatz-Einheit, locker." });

test("nur der Baustein faellt weg, der Rest der Einheit bleibt", () => {
  const kraft = { title: "Kraft und Stabilität", detail: "Goblet Squat 3x12, Box Jumps 3x5, Unterarmstütz 3x40 s. Pause 90 s.", sessionTyp: "kraft" };
  const ohne = ohneBausteine(kraft, new Set(["sprung"]), ersatz);
  assert.equal(ohne.detail, "Goblet Squat 3x12, Unterarmstütz 3x40 s. Pause 90 s.");
  assert.equal(ohne.title, kraft.title);

  const lauf = { title: "Lockerer Lauf mit Steigerungen", detail: "45 Min locker bei Puls 135-145. Am Ende 6x20 s Steigerungen, dazwischen gehen.", sessionTyp: "z1z2" };
  const locker = ohneBausteine(lauf, new Set(["sprint"]), ersatz);
  assert.equal(locker.title, "Lockerer Lauf");
  assert.match(locker.detail, /^45 Min locker bei Puls 135-145\./);
  assert.doesNotMatch(locker.detail, /Steigerung/);
});

test("vom gestrichenen Baustein bleibt kein Satzrest (26.12.2026)", () => {
  const ohne = (title, detail, was = "sprung") => {
    const z = ohneBausteine({ title, detail, sessionTyp: was === "sprung" ? "kraft" : "z1z2" }, new Set([was]), ersatz);
    return `${z.title} | ${z.detail}`;
  };
  // Eine Klammer bleibt ganz, der Anschluss faellt mit, die Ueberschrift und der Anker bleiben.
  assert.equal(
    ohne("Kraft Beine mit Plyometrie (Ankereinheit)", "Kraft Beine: zu Beginn Plyometrie Stufe 1 mit 30 Bodenkontakten (beidbeinige Landungen, Sprungseil), dann Kniebeuge 3×6, Kreuzheben 2×5 und Rumpf, ca. 50 Min."),
    "Kraft Beine (Ankereinheit) | Kraft Beine: Kniebeuge 3×6, Kreuzheben 2×5 und Rumpf, ca. 50 Min.",
  );
  // Nach «ca.» endet kein Satz, und was nur die Sprünge beschreibt, faellt mit ihnen.
  assert.equal(
    ohne("Kraft: Grundlagen + Plyometrie Stufe 1", "Stufe 1, 40 Bodenkontakte, ganz am Anfang frisch: 4×10 Absprünge vom Block (ca. 20 cm), weich und ruhig landen, harte Untergründe meiden. Volle Erholung zwischen den Blöcken. Danach Ganzkörper: Kniebeuge 3×10 (moderate Last), Wadenheber 3×15."),
    "Kraft: Grundlagen | Ganzkörper: Kniebeuge 3×10 (moderate Last), Wadenheber 3×15.",
  );
  // Steht der Sprung nur in der Klammer oder hinter «mit», bleibt der Rest des Teils.
  assert.equal(
    ohne("Athletik (Plyometrie + Mobilität)", "10 Min aufwärmen (Seilspringen, Mobilisation). Ausfallschritte mit Sprung-Variante, 3 Runden. Rumpf: Side Plank 3×30 s, Bird Dog 2×10."),
    "Athletik (Mobilität) | 10 Min aufwärmen. Ausfallschritte, 3 Runden. Rumpf: Side Plank 3×30 s, Bird Dog 2×10.",
  );
  // Antritte: «dazwischen» und «je 90 s Pause» haengen an ihnen, das Auslaufen nicht.
  assert.equal(
    ohne("Lockerer Lauf: Antritte am Ende (Ankereinheit)", "40 Min locker, Kadenz 170–180 Schritte/min. Zum Schluss 4×20 s Steigerungsläufe mit 60 s Trabpause: aufrecht beschleunigen, kurze schnelle Schritte, je 60 s Pause; danach 5 Min auslaufen. Dazwischen locker austraben.", "sprint"),
    "Lockerer Lauf (Ankereinheit) | 40 Min locker, Kadenz 170–180 Schritte/min. 5 Min auslaufen. Dazwischen locker austraben.",
  );
});

test("Je eine Regel beim Kuerzen: Klammer, Abkuerzung, Anschluss, Zusatz mit Zahl, Beschreibung davor", () => {
  const rest = (detail) => ohneBausteine({ title: "Kraft", detail, sessionTyp: "kraft" }, new Set(["sprung"]), ersatz).detail;
  assert.equal(rest("Kniebeuge 3×6, Box Jumps 3×5 (niedrig. Weich landen), Rumpf 3×30 s."), "Kniebeuge 3×6, Rumpf 3×30 s.");
  assert.equal(rest("Plyometrie mit max. 30 Bodenkontakten, dann Kniebeuge ca. halbe Tiefe 3×6."), "Kniebeuge ca. halbe Tiefe 3×6.");
  assert.equal(rest("Box Jumps 3×5. Dann Kniebeuge 3×6, Sprungseil 2×30 s."), "Kniebeuge 3×6.");
  assert.equal(rest("Kniebeuge 3×6, Sprungseil, auf 2-3 Sätze verteilt, Rumpf 3×30 s."), "Kniebeuge 3×6, Rumpf 3×30 s.");
  assert.equal(rest("Weicher Untergrund, Box Jumps 3×5, Kniebeuge 3×6."), "Kniebeuge 3×6.");
});

test("Vertippte Steigerungsläufe bleiben Antritte", () => {
  for (const wort of ["Steigerungslaefen", "Steigerungslaufen", "Steigerungsläufe", "Steigerungen"]) assert.deepEqual(in_("Lockerer Lauf", `40 Min locker mit ${wort}`), ["sprint"], wort);
});

test("«Wood Chops» und ein Workshop sind keine Sprünge", () => {
  assert.deepEqual(in_("Kraft Rumpf", "Wood Chops 3×10 je Seite, Workshop Technik"), []);
  assert.deepEqual(in_("Kraft", "Box Hops 3×5"), ["sprung"]);
  assert.deepEqual(in_("Kraft", "Bunnyhops 3×5"), ["sprung"]);
});

test("bleibt nichts Brauchbares, kommt der Ersatz; ohne Treffer dieselbe Zeile", () => {
  assert.equal(ohneBausteine({ title: "Hügelsprints", detail: "8x10 s Hügelsprints", sessionTyp: "z1z2" }, new Set(["sprint"]), ersatz).title, "ERSATZ");
  assert.equal(ohneBausteine({ title: "Maximalkraft", detail: "Kniebeuge 4x4 bei 85 %", sessionTyp: "kraft" }, new Set(["schwereKraft"]), ersatz).title, "ERSATZ");
  const z = { title: "Lockerer Lauf", detail: "45 Min locker", sessionTyp: "z1z2" };
  assert.equal(ohneBausteine(z, new Set(["sprint", "sprung"]), ersatz), z);
  assert.equal(ohneBausteine({ ...z, detail: "45 Min mit 5 Strides" }, new Set(), ersatz).detail, "45 Min mit 5 Strides");
});

test("die Sperrliste folgt aus der Region", () => {
  for (const ort of ["linke Wade", "Achillessehne", "rechter Fuss", "Sprunggelenk"]) assert.deepEqual([...bausteineDerRegion(ort)], ["sprung", "sprint", "bergab"], ort);
  assert.ok(bausteineDerRegion("Knie links").has("sprung"));
  assert.ok(!bausteineDerRegion("Knie links").has("sprint"));
  assert.equal(bausteineDerRegion("Schulter").size, 0);
});

test("jede Stelle an den Beinen sperrt mindestens die Sprünge, auch in den Worten des Athleten", () => {
  // Pruefung vom 23.12.2026: «Kreuzband» galt als Bein, die Sperrliste kannte es nicht, und zwei Tage
  // nach dem Abschluss standen wieder Box Jumps im Plan.
  for (const ort of ["Kreuzband links", "Soleus", "Unterschenkel", "Peroneus", "Tibialis", "Innenband Knie", "Quadrizeps", "IT-Band", "Hüftbeuger", "Psoas", "Gesäss", "Schambein", "linkes Bein"]) {
    assert.equal(istBeinOrt(ort), true, ort);
    assert.ok(bausteineDerRegion(ort).has("sprung"), ort);
  }
  for (const ort of ["Daumen, Innenband", "Ellbogen aussen", "Unterer Rücken", "Nacken", "Schlüsselbein"]) assert.equal(bausteineDerRegion(ort).size, 0, ort);
  assert.deepEqual([...bausteineDerRegion("Soleus")], [...bausteineDerRegion("Wade")], "der Soleus ist die Wade");
});

test("mit Gehen aufgefuellt: nur das Auffuellen, nicht die Gehpause", () => {
  assert.ok(mitGehenAufgefuellt("30 Min locker laufen, danach 20 Min gehen"));
  assert.ok(mitGehenAufgefuellt("30 Min laufen, den Rest auf 60 Min gehen"));
  assert.ok(mitGehenAufgefuellt("30 Min laufen, dann Spazieren bis 60 Min"));
  assert.ok(!mitGehenAufgefuellt("40 Min durchgehend locker laufen"));
  assert.ok(!mitGehenAufgefuellt("40 Min locker. Wird es steil, geh."));
});
