// R-146 (Paket 6, 23.12.2026): was der Athlet nicht genannt hat, kommt gar nicht erst beim Werkzeug
// an. Hier die reine Zuordnung je Werkzeug, der Weg durch den Dispatcher steht in wertHerkunft.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";

const { nurBelegteWerte } = await import("../lib/wertBelegWerkzeuge.ts");
const sagt = (aktuell, verlauf = [], mehr = {}) => ({ aktuell, verlauf, ...mehr });

test("log_training: das erfundene RPE fällt weg, der Rest bleibt", () => {
  const roh = { action: "add", title: "Fussballmatch", durationMin: 90, rpe: 8, feeling: "zäh" };
  const r = nurBelegteWerte("log_training", roh, sagt("Match war zäh heute"));
  assert.deepEqual(r.input, { action: "add", title: "Fussballmatch", durationMin: 90, feeling: "zäh" });
  assert.equal(r.leer, false, "die Einheit wird trotzdem angelegt");
  assert.equal(r.abgelehnt.length, 1);
  assert.match(r.abgelehnt[0], /^RPE 8 NICHT gespeichert: diese Zahl hat er nicht genannt\. Frag ihn: wie anstrengend war es von 1 \(sehr locker\) bis 10 \(am Limit\)\?/);
  assert.match(r.abgelehnt[0], /nenn die 8 nicht als seine Angabe/);
  assert.equal(roh.rpe, 8, "die Eingabe des Modells bleibt unverändert");

  const genannt = nurBelegteWerte("log_training", roh, sagt("Match war eine 8, zäh"));
  assert.deepEqual(genannt, { input: roh, abgelehnt: [], leer: false });
});

test("log_training: 'rate' ohne genannte Zahl läuft gar nicht, mit Empfinden schon", () => {
  const nurZahl = nurBelegteWerte("log_training", { action: "rate", date: "2026-12-20", rpe: 5 }, sagt("ging so"));
  assert.equal(nurZahl.leer, true);
  const mitGefuehl = nurBelegteWerte("log_training", { action: "rate", date: "2026-12-20", rpe: 5, feeling: "ging so" }, sagt("ging so"));
  assert.equal(mitGefuehl.leer, false);
  assert.deepEqual(mitGefuehl.input, { action: "rate", date: "2026-12-20", feeling: "ging so" });
});

test("log_training: steht das RPE schon an der Einheit, wird weder geschrieben noch gefragt", () => {
  const r = nurBelegteWerte("log_training", { action: "rate", activityId: "a", rpe: 6 }, sagt("war gut", [], { eingetragenesRpe: 6 }));
  assert.equal(r.leer, true);
  assert.deepEqual(r.abgelehnt, ["RPE 6 steht bei dieser Einheit schon, es braucht keinen Eintrag und keine Rückfrage."]);
  // Sagt er es dazu selbst, ist es seine Angabe und wird eingetragen.
  const selbst = nurBelegteWerte("log_training", { action: "rate", activityId: "a", rpe: 6 }, sagt("RPE 6", [], { eingetragenesRpe: 6 }));
  assert.deepEqual(selbst.abgelehnt, []);
  assert.equal(selbst.input.rpe, 6);
});

test("log_training: Löschen und Leeren brauchen keinen Beleg, Dauer und Distanz auch nicht", () => {
  for (const roh of [{ action: "delete", activityId: "a" }, { action: "rate", activityId: "a", clearFeedback: true }]) {
    assert.deepEqual(nurBelegteWerte("log_training", roh, sagt("mach weg")), { input: roh, abgelehnt: [], leer: false });
  }
  const roh = { action: "update", activityId: "a", distanceKm: 14, durationMin: 70 };
  assert.deepEqual(nurBelegteWerte("log_training", roh, sagt("Die Uhr hat zu früh gestoppt")).abgelehnt, []);
});

test("log_training: Motocross-Werte einzeln", () => {
  const r = nurBelegteWerte(
    "log_training",
    { action: "rate", date: "2026-12-20", mx: { gripLinksPre: 48, gripLinksPost: 41, armPumpRpe: 7, cardioRpe: 4 } },
    sagt("Griffkraft links 48 vorher und 41 danach, Arm-Pump 7"),
  );
  assert.deepEqual(r.input.mx, { gripLinksPre: 48, gripLinksPost: 41, armPumpRpe: 7 });
  assert.equal(r.abgelehnt.length, 1);
  assert.match(r.abgelehnt[0], /^Luft 4 NICHT gespeichert/);
  const alles = nurBelegteWerte("log_training", { action: "rate", date: "2026-12-20", mx: { armPumpRpe: 7 } }, sagt("Arme waren zu"));
  assert.equal(alles.leer, true);
  assert.equal("mx" in alles.input, false);
});

test("log_health_metric: Stress wird nicht mehr geschätzt, genannte Werte bleiben", () => {
  const r = nurBelegteWerte(
    "log_health_metric",
    { action: "add", sleepHours: 6.5, stressScore: 7, morgenCheck: { muedigkeit: 4, motivation: 2 } },
    sagt("6,5 Stunden geschlafen, viel los im Geschäft, Müdigkeit 4"),
  );
  assert.deepEqual(r.input, { action: "add", sleepHours: 6.5, morgenCheck: { muedigkeit: 4 } });
  assert.deepEqual(
    r.abgelehnt.map((a) => a.split(" NICHT")[0]),
    ["Stress 7", "Motivation 2"],
  );
  assert.equal(nurBelegteWerte("log_health_metric", { action: "add", stressScore: 7 }, sagt("viel los im Geschäft")).leer, true);
  // Krankheitszeichen sind Worte, keine Zahl.
  assert.deepEqual(nurBelegteWerte("log_health_metric", { action: "add", symptome: "Halsweh" }, sagt("Hals kratzt")).abgelehnt, []);
});

test("log_health_metric: eine Messreihe aus der vorigen Nachricht kommt durch, erfundene Tage nicht", () => {
  const verlauf = [
    { role: "user", content: "Gewicht:\n1.12. 72.4\n2.12. 72.1\n3.12. 71.9" },
    { role: "assistant", content: "Soll ich die Werte aufnehmen?" },
  ];
  const reihe = [
    { date: "2026-12-01", weightKg: 72.4 },
    { date: "2026-12-02", weightKg: 72.1 },
    { date: "2026-12-04", weightKg: 68.5 },
  ];
  const r = nurBelegteWerte("log_health_metric", { action: "add", reihe }, sagt("Ja bitte", verlauf));
  assert.deepEqual(r.input.reihe, reihe.slice(0, 2));
  assert.equal(r.abgelehnt.length, 1);
  assert.match(r.abgelehnt[0], /2026-12-04: weightKg 68\.5/);
  // Als JSON-Text ebenso, und mit Foto oder Dokument ohne Rückfrage.
  assert.deepEqual(nurBelegteWerte("log_health_metric", { action: "add", reihe: JSON.stringify(reihe) }, sagt("Ja bitte", verlauf)).input.reihe, reihe.slice(0, 2));
  assert.deepEqual(nurBelegteWerte("log_health_metric", { action: "add", reihe }, sagt("Ja bitte", verlauf, { anhang: true })).abgelehnt, []);
  // Kein JSON: die Absage dazu kommt vom Werkzeug.
  assert.equal(nurBelegteWerte("log_health_metric", { action: "add", reihe: "siehe oben" }, sagt("Ja bitte")).input.reihe, "siehe oben");
});

test("manage_injury: die Schmerzzahl nur, wenn er sie genannt hat, und mit Urheber", () => {
  const roh = { action: "report", bodyPart: "Hüfte", schmerzBelastung: 3 };
  const ohne = nurBelegteWerte("manage_injury", roh, sagt("Die Hüfte zieht noch ein wenig"));
  assert.equal("schmerzBelastung" in ohne.input, false);
  assert.equal("urheber" in ohne.input, false);
  assert.equal(ohne.leer, false, "das Werkzeug läuft weiter und sagt selbst, was noch fehlt");
  assert.match(ohne.abgelehnt[0], /^Schmerz bei Belastung 3 NICHT gespeichert/);

  const mit = nurBelegteWerte("manage_injury", roh, sagt("Die Hüfte zieht, so 3 von 10"));
  assert.equal(mit.input.schmerzBelastung, 3);
  assert.equal(mit.input.urheber, "athlet");
  // Den Urheber setzt nur der Code.
  assert.equal("urheber" in nurBelegteWerte("manage_injury", { action: "update", urheber: "athlet" }, sagt("Hüfte gut")).input, false);
});

test("manage_injury: der Belastungstest zählt nur, wenn von einem Test die Rede war", () => {
  const roh = { action: "update", bodyPart: "Wade", belastungstestSchmerzfrei: true };
  const ohne = nurBelegteWerte("manage_injury", roh, sagt("Wade ist gut heute"));
  assert.equal("belastungstestSchmerzfrei" in ohne.input, false);
  assert.match(ohne.abgelehnt[0], /^Belastungstest NICHT übernommen/);
  assert.equal(nurBelegteWerte("manage_injury", roh, sagt("Zehnmal gehüpft, nichts gemerkt")).input.belastungstestSchmerzfrei, true);
  // «Nicht schmerzfrei» bremst nur und braucht keinen Beleg.
  assert.equal(nurBelegteWerte("manage_injury", { ...roh, belastungstestSchmerzfrei: false }, sagt("Wade zieht")).input.belastungstestSchmerzfrei, false);
});

test("andere Werkzeuge und kaputte Eingaben bleiben unberührt", () => {
  assert.deepEqual(nurBelegteWerte("edit_plan", { date: "2026-12-24" }, sagt("")), { input: { date: "2026-12-24" }, abgelehnt: [], leer: false });
  assert.deepEqual(nurBelegteWerte("log_training", null, sagt("")), { input: {}, abgelehnt: [], leer: false });
});
