// Derselbe Hinweis hoechstens einmal pro Woche, die Lastpruefung nur zu einer Aenderung (R-151,
// lib/engines/hinweise.ts). Rein, ohne Datenbank. Ueber jeden Schreiber: tests/gespraechsStand.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { aendertPlan, gesperrteHinweise, hatWochenhinweis, hinweisErwuenscht, hinweiseIm, HINWEIS_WOERTER, ohneHinweise, schonGegeben } from "../lib/engines/hinweise.ts";
import { gespraechsFaden, renderFaden, renderFadenVonSichAus } from "../lib/engines/gespraechsFaden.ts";
import { detectOverload } from "../lib/overload.ts";
import { STARTWERTE } from "../lib/startwerte.ts";

const themen = (t) => [...new Set(hinweiseIm(t).map((h) => h.thema))].sort();
const sperre = (text, lage = {}) => [...gesperrteHinweise(text, { letzte: [], ...lage })].sort();
/** Was das Tor aus dieser Nachricht macht. */
const durchs = (text, lage = {}) => ohneHinweise(text, gesperrteHinweise(text, { letzte: [], ...lage })).text;
const BETT = "Heute früh ins Bett, das ist dein grösster Hebel.";

test("Ein Hinweis ist ein Rat aus der Liste, in jeder Formulierung", () => {
  for (const [t, erwartet] of [
    ["Geh heute früh ins Bett.", "schlaf"],
    ["Schlaf ist im Moment dein grösster Hebel.", "schlaf"],
    ["Rechtzeitig schlafen, dann bist du morgen frisch.", "schlaf"],
    ["Gönn dir heute eine lange Nacht.", "schlaf"],
    ["Pack heute nichts zusätzlich drauf.", "extra"],
    ["Nach dem Lauf nichts obendrauf setzen.", "extra"],
    // «Bankdrücken» ist kein Rücken: hier geht es nicht um eine Beschwerde.
    ["Nach dem Bankdrücken heute nichts zusätzlich draufpacken.", "extra"],
    ["Zieh dich eine Schicht wärmer an.", "kleidung"],
    ["Heute genug trinken.", "trinken"],
    ["Ich verschärfe morgen nichts.", "last"],
    ["Es gibt keinen Grund, etwas zurückzuschrauben.", "last"],
    ["Die Überlastungsprüfung ist unauffällig.", "pruefung"],
    ["Dein Load Ratio liegt bei 1.1.", "pruefung"],
  ]) assert.deepEqual(themen(t), [erwartet], t);
});

test("Kein Hinweis: ein Messwert, eine Uhrzeit, eine Frage, eine Menge, eine Anweisung bei Beschwerden", () => {
  for (const t of [
    "7.2 h Schlaf, das ist eine gute Nacht.",
    "Du bist gestern früher ins Bett gewesen, das sieht man.",
    "Morgen früh läufst du 45 Minuten locker.",
    "Gehst du heute früher ins Bett?",
    "Trink beim Lauf 500 ml pro Stunde.",
    "Trinken nicht vergessen: noch einen halben Liter bis zum Start.",
    "Bei 30 Grad heute viel trinken.",
    "Es ist glatt draussen, zieh dich warm an und nimm Schuhe mit Profil.",
    "Pack auf das Knie nichts drauf, solange es schmerzt.",
    "Diese Übung habe ich nicht drauf.",
    "Guten Morgen, schlaf gut heute.",
  ]) assert.deepEqual(themen(t), [], t);
});

test("Derselbe Hinweis hoechstens einmal pro Woche, ein anderer darf kommen", () => {
  const text = `Morgen läufst du 45 Minuten locker, der Puls bleibt unter der Grenze. ${BETT}`;
  assert.deepEqual(sperre(text), [], "das erste Mal steht er da");
  assert.deepEqual(sperre(text, { letzte: ["Mehr Schlaf hilft dir gerade am meisten."] }), ["schlaf"], "anders formuliert ist es derselbe");
  assert.deepEqual(sperre(text, { letzte: ["Zieh dich morgen wärmer an."] }), []);
  assert.deepEqual(sperre(text, { letzte: ["Du hast 7.2 h geschlafen."] }), [], "ein Messwert war kein Hinweis");
  assert.equal(durchs(text, { letzte: [BETT] }), "Morgen läufst du 45 Minuten locker, der Puls bleibt unter der Grenze.");
  assert.equal(durchs(text), text);
  assert.equal(STARTWERTE.gespraech.hinweisTage, 7);
});

test("Schreibt er davon, fragt er nach Rat oder dem Grund, oder geht es ihm schlecht, bleibt der Hinweis im Chat", () => {
  const text = `Morgen läufst du 45 Minuten locker, der Puls bleibt unter der Grenze. ${BETT}`;
  const lage = (aktuell) => sperre(text, { letzte: [BETT], aktuell });
  for (const er of ["Ich habe wieder schlecht geschlafen", "Was kann ich für die Erholung tun, hast du einen Tipp?", "Warum bin ich so müde?", "Ich habe Fieber und bleibe heute daheim", "Mir geht es heute gar nicht gut", "Ja"]) assert.deepEqual(lage(er), [], er);
  for (const er of ["Was steht morgen auf dem Programm?", "Kannst du den Lauf bitte auf den Abend legen?"]) assert.deepEqual(lage(er), ["schlaf"], er);
  assert.equal(hinweisErwuenscht("kleidung", "Wie wird das Wetter morgen beim Lauf?"), true);
  assert.equal(hinweisErwuenscht("trinken", "Wie wird das Wetter morgen beim Lauf?"), false);
});

test("Ist er krank, ist der Rat die Antwort und faellt nie weg", () => {
  const krank = "Mit der Erkältung bleibt heute Pause. Viel trinken, warm anziehen und früh ins Bett.";
  assert.deepEqual(sperre(krank, { letzte: [BETT, "Genug trinken.", "Zieh dich wärmer an."] }), []);
});

test("Die Lastpruefung steht nur da, wenn sich am Plan etwas aendert", () => {
  const bleibt = "Morgen bleibt die Schwelle, wie sie im Plan steht, 4 mal 6 Minuten. Die Überlastungsprüfung ist unauffällig, ich verschärfe nichts.";
  assert.deepEqual(sperre(bleibt), ["last", "pruefung"], "schon beim ersten Mal");
  assert.equal(durchs(bleibt), "Morgen bleibt die Schwelle, wie sie im Plan steht, 4 mal 6 Minuten.");

  const kuerzer = "Die Überlastungsprüfung zeigt zwei Signale, darum habe ich die Schwelle auf 3 mal 6 Minuten gekürzt und verschärfe diese Woche nichts.";
  assert.deepEqual(sperre(kuerzer), [], "der Grund gehoert zur Aenderung");
  assert.deepEqual(sperre("Die Überlastungsprüfung zeigt zwei Signale. Soll ich die Schwelle morgen kürzen?"), [], "auch zum Angebot");
  assert.deepEqual(sperre(bleibt, { geaendert: true }), [], "das Planwerkzeug lief in dieser Antwort");
});

test("Eine Lage, die nur begruendet, dass alles bleibt, faellt als ganzer Satz weg", () => {
  const PLAN = "Heute stehen 45 Minuten lockerer Lauf an, flach und ruhig.";
  for (const s of [
    "Form -8 mit steigender Richtung, Belastung unauffällig — heute wird nichts gekürzt.",
    "Dass deine Form gerade im Minus liegt, ist im Aufbau normal und kein Grund, an der Einheit zu drehen — die bleibt, wie sie ist.",
    "Der Tag steht auf Grün — an der Last gibt es nichts zu drehen, also laufen beide Einheiten wie geplant.",
    "Aus den Zahlen spricht nichts dagegen: die Form liegt bei 6, der Plan bleibt heute, wie er ist.",
  ]) {
    assert.deepEqual(sperre(`${PLAN} ${s}`), ["last"], s);
    assert.equal(durchs(`${PLAN} ${s}`), PLAN, s);
  }
  for (const [s, was] of [
    ["Bei Form 6 spricht nichts gegen den vollen Tag: um 19:30 das freiwillige Spiel, davor läufst du wie geplant ein.", "nennt, was zu tun ist"],
    ["Die Einheit ist genau wie geplant gelaufen, die Belastung passt.", "ein Lob"],
    ["Steigt der Puls gegen Ende, ist das Ermüdung und kein Grund, langsamer zu treten.", "Ausfuehrung"],
    ["Die Form ist stabil — der Test zeigt deshalb deinen heutigen Stand, das ist normal und kein Grund zur Sorge.", "Beruhigung"],
    ["Die Form ist leicht negativ, also bleibt die Einheit stehen — und gleichmässig pro Wiederholung ist heute das Kunststück.", "sagt noch etwas anderes"],
  ]) assert.deepEqual(sperre(`${PLAN} ${s}`), [], `${was}: ${s}`);
  assert.deepEqual(sperre("Ich habe den Longrun auf 80 Minuten gekürzt. Die Form liegt bei -20 und fällt, der Rest bleibt wie geplant."), [], "der Grund gehoert zur Aenderung");
});

test("Die Notiz im Kontext gibt die Floskel nicht vor", () => {
  // Zwei Tage tiefe HRV, sonst alles ruhig: Stufe «beobachten», der Plan bleibt.
  const days = Array.from({ length: 62 }, (_, i) => ({ date: `2026-06-${String((i % 28) + 1).padStart(2, "0")}`, hrv: i < 2 ? 40 : 60 + (i % 3), restingHr: 48 + (i % 2), restingHrMethod: "RHR_DEVICE", sleepHours: 7.5, sleepStatus: null }));
  const v = detectOverload({ days, acwr: 1.0, tsbSeries: [-5, -4, -3], weeklyVolumeJumpPct: 2, zweitsignalPflicht: false });
  assert.equal(v.level, "beobachten");
  assert.deepEqual(hinweiseIm(v.action), [], v.action);
  assert.match(v.action, /kein Thema fuer ihn/);
});

test("Fragt er nach der Last, bekommt er im Chat die Antwort", () => {
  const text = "Die Überlastungsprüfung ist unauffällig, dein Load Ratio liegt bei 1.1. Ich verschärfe diese Woche trotzdem nichts.";
  assert.deepEqual(sperre(text, { aktuell: "Trainiere ich zu viel im Moment?" }), []);
  assert.deepEqual(sperre(text, { aktuell: "Wo finde ich in der App die Karte vom Lauf?" }), [], "eine Frage: im Zweifel bleibt es");
  assert.deepEqual(sperre(text, { aktuell: "Danke dir, bis morgen dann" }), ["last"], "die gerechnete Zahl bleibt, die Floskel nicht");
});

test("Was eine Aenderung ist: berichtet oder angeboten, nicht verneint und nicht bedingt", () => {
  for (const t of ["Ich habe den Longrun auf 80 Minuten gekürzt.", "Ich habe die Schwelle gekürzt und lege nichts nach.", "Die Schwelle ist jetzt ein lockerer Lauf.", "Morgen nehme ich die Intervalle raus.", "Soll ich den Lauf auf Freitag verschieben?"]) assert.equal(aendertPlan(t), true, t);
  for (const t of ["Der Plan bleibt, wie er ist.", "Ich habe nichts gekürzt.", "Kommt morgen ein Signal dazu, kürze ich die Schwelle.", "Wenn es zwickt, streiche ich die Sprünge.", "Wie hat sich der Lauf angefühlt?"]) assert.equal(aendertPlan(t), false, t);
});

test("Herausgeschnitten wird nur der Hinweis, der Rest bleibt ein ganzer Satz", () => {
  const weg = (t, ...s) => ohneHinweise(t, new Set(s)).text;
  const PLAN = "Der lange Lauf am Sonntag bleibt bei 90 Minuten im lockeren Bereich.";
  assert.equal(weg(`${PLAN} Morgen 45 Minuten locker, und heute früh ins Bett.`, "schlaf"), `${PLAN} Morgen 45 Minuten locker.`);
  assert.equal(weg(`${PLAN} Heute früh ins Bett — morgen steht die Schwelle an.`, "schlaf"), `${PLAN} Morgen steht die Schwelle an.`);
  assert.equal(weg(`${PLAN} Heute früh ins Bett, das zählt mehr als jede Zusatzminute.`, "schlaf"), PLAN, "was am Hinweis haengt, geht mit");
  assert.equal(weg("Morgen läufst du 45 Minuten locker — heute früh ins Bett — das zählt mehr als jede Zusatzminute.", "schlaf"), "Morgen läufst du 45 Minuten locker.");
  assert.equal(weg(`${PLAN} Fürs Spiel: warm anziehen, etwas Salz dazu, danach eine Portion mit Protein.`, "kleidung"), `${PLAN} Fürs Spiel: etwas Salz dazu, danach eine Portion mit Protein.`);
  assert.equal(weg(`${PLAN}\n\n${BETT}\n\nWie war der Lauf?`, "schlaf"), `${PLAN}\n\nWie war der Lauf?`, "kein leerer Absatz bleibt zurück");
  assert.equal(weg(`${PLAN} ${BETT}\n\n[[rpe: 12]]`, "schlaf"), `${PLAN}\n\n[[rpe: 12]]`, "der Knopf bleibt");
});

test("Traegt die Nachricht ohne den Hinweis nichts mehr, geht sie ganz raus", () => {
  const text = `Guten Morgen! ${BETT}`;
  assert.deepEqual(ohneHinweise(text, new Set(["schlaf"])), { text, gestrichen: [] });
  assert.equal(ohneHinweise(`Guten Morgen, heute ist Ruhetag. ${BETT}`, new Set(["schlaf"])).text, "Guten Morgen, heute ist Ruhetag.", "ein kurzer Satz genuegt");
});

test("Der Verlauf wird nur geladen, wenn ein Wochen-Hinweis im Text steht, und der grobe Filter kennt jeden", () => {
  assert.equal(hatWochenhinweis(BETT), true);
  assert.equal(hatWochenhinweis("Ich verschärfe morgen nichts."), false, "die Lastpruefung braucht keinen Verlauf");
  assert.equal(hatWochenhinweis("Morgen 45 Minuten locker."), false);
  const filter = new RegExp(HINWEIS_WOERTER, "i");
  for (const t of [BETT, "Rechtzeitig hinlegen heute.", "Gönn dir zwei ruhige Nächte.", "Nichts obendrauf heute.", "Heute nichts Zusätzliches.", "Zieh dich wärmer an.", "Nimm eine Jacke mit.", "Genug trinken heute."]) {
    assert.equal(hatWochenhinweis(t), true, t);
    assert.match(t, filter, "sonst findet die Abfrage die fruehere Nachricht nicht");
  }
});

test("Das Modell liest vorher, was er schon hatte", () => {
  const jetzt = new Date("2026-12-24T12:00:00Z");
  const vor = (tage, content, role = "assistant") => ({ role, content, createdAt: new Date(jetzt.getTime() - tage * 86_400_000) });
  assert.deepEqual(schonGegeben([vor(8, "Zieh dich wärmer an."), vor(3, BETT), vor(2, "Ich verschärfe nichts."), vor(1, "Ich sollte genug trinken", "user")], jetzt), ["frueher ins Bett, Schlaf als wichtigster Hebel"]);
  // Aus der Datenbank kommt die Zeit je nach Weg als Text.
  assert.equal(schonGegeben([{ role: "assistant", content: BETT, createdAt: vor(3, "").createdAt.toISOString() }], jetzt).length, 1);
  const faden = gespraechsFaden([vor(1, "Morgen 45 Minuten locker.")], jetzt);
  assert.match(renderFaden(faden, jetzt, "Europe/Zurich", [], [], ["frueher ins Bett"]), /Diese Hinweise hatte er in den letzten Tagen schon\. .*\(ausser seine Nachricht unten handelt davon\): frueher ins Bett\./);
  assert.doesNotMatch(renderFaden(faden, jetzt, "Europe/Zurich"), /Diese Hinweise/);
  // In einer Nachricht von sich aus gibt es keine Nachricht unten.
  const allein = renderFadenVonSichAus({ gefragt: [], angebot: null }, jetzt, "Europe/Zurich", { hinweise: ["waermer anziehen", "genug trinken"] });
  assert.match(allein, /^<gespraechsfaden>\nDiese Hinweise .* eine Massnahme dazu steht: waermer anziehen; genug trinken\.\n<\/gespraechsfaden>$/);
  assert.equal(renderFadenVonSichAus({ gefragt: [], angebot: null }, jetzt, "Europe/Zurich"), "");
});
