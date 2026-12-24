// R-146, zweite Haelfte (Paket 6, 23.12.2026): «du hast gesagt» nur bei Werten, die vom Athleten
// stammen. Rein: der Stand kommt als Attrappe. Die Verdrahtung in beiden Chat-Schleifen und in der
// proaktiven Runde steht am Schluss.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const Z = await import("../lib/engines/zitatPruefung.ts");
const { ohneAussagen, richtigstellung } = await import("../lib/engines/aussagen.ts");
const { nachfassGrund, nachfassNotiz, UNVERAENDERT } = await import("../lib/engines/nachfassen.ts");

const coach = (content) => ({ role: "assistant", content });
const er = (content) => ({ role: "user", content });
const stand = (verlauf = [], werte = []) => async () => ({ verlauf, werte });
const pruefe = (text, verlauf, werte, athletenText = "ok") => Z.pruefeZitate(text, athletenText, stand(verlauf, werte));

test("der gemeldete Fall: eine geschätzte Schmerzzahl wird nicht als seine Angabe zitiert", async () => {
  const verlauf = [er("Die Hüfte zieht noch ein wenig beim Laufen"), coach("Hüfte notiert.")];
  for (const text of [
    "Du hast gestern bei der Hüfte 3/10 gemeldet. Heute nur locker.",
    "Laut dir lag der Schmerz bei 3 von 10.",
    "Deine Angabe zur Hüfte war 3/10, das ist noch zu viel für Tempo.",
    "Die 3/10, die du gemeldet hast, sind die Grenze.",
    "Du nanntest Schmerz 3, darum bleibt es locker.",
    "Bei der von dir angegebenen 3/10 bleibt es locker.",
    "Deine 3 von 10 an der Hüfte sind die Grenze.",
    "Dein Schmerz lag bei 3/10, das ist die Grenze.",
    "Dass du dabei Schmerz 3 meldest, nehme ich ernst.",
  ]) {
    const r = await pruefe(text, verlauf);
    assert.equal(r?.length, 1, text);
    assert.equal(r[0].art, "zitat", text);
    assert.ok(text.includes(r[0].satz), text);
  }
});

test("hat er die Zahl genannt, darf der Coach sie zitieren", async () => {
  const text = "Du hast gestern bei der Hüfte 3/10 gemeldet.";
  assert.equal(await pruefe(text, [er("Hüfte beim Laufen 3/10")]), null);
  assert.equal(await pruefe(text, [coach("Wie stark ist der Schmerz bei Belastung, 0 bis 10?"), er("3")]), null);
  assert.equal(await pruefe(text, [coach("Soll ich für die Hüfte 3/10 eintragen?"), er("Ja genau")]), null);
  assert.equal(await pruefe(text, [], [{ feld: "schmerz", wert: 3 }]), null, "gespeichert, Urheber Athlet");
  assert.equal((await pruefe(text, [], [{ feld: "rpe", wert: 3 }]))?.length, 1, "eine RPE-Zahl belegt keinen Schmerz");
  assert.equal(await pruefe("Du hast eben 3/10 gesagt.", [], [], "so 3 von 10"), null, "aus der Nachricht dieses Zugs");
  assert.equal(await pruefe("Deine 5/10 für den Longrun habe ich eingetragen.", [coach("Guten Morgen!"), er("5")]), null, "nur eine Zahl, ohne Frage davor");
});

test("RPE: Knopf und Uhr zählen, erfunden nicht", async () => {
  assert.equal(await pruefe("Du hast den Lauf mit einer 6 bewertet.", [], [{ feld: "rpe", wert: 6 }]), null);
  assert.equal(await pruefe("RPE 6 hattest du angegeben, das passt zum Puls.", [], [{ feld: "rpe", wert: 6 }]), null);
  assert.equal(await pruefe("Dein RPE 6 passt zum Puls.", [], [{ feld: "rpe", wert: 6 }]), null);
  assert.equal((await pruefe("Du hast den Lauf mit 9 bewertet, das war hart.", [er("war zäh")], [{ feld: "rpe", wert: 6 }]))?.length, 1);
  assert.equal((await pruefe("Nach deiner Einschätzung war es RPE 10.", [er("locker")]))?.length, 1);
  assert.equal((await pruefe("Mit RPE 9 hast du es als hart empfunden.", [er("locker")]))?.length, 1);
});

test("eine Spanne ist belegt, wenn eine Grenze stimmt", async () => {
  assert.equal(await pruefe("Du hast RPE 6-7/10 angegeben.", [], [{ feld: "rpe", wert: 7 }]), null);
  assert.equal((await pruefe("Du hast RPE 6-7/10 angegeben.", [], [{ feld: "rpe", wert: 2 }]))?.length, 1, "ein Satz, ein Befund");
});

test("kein Befund ohne Zuschreibung, ohne Skalenzahl, in Fragen und Bedingungen", async () => {
  let gelesen = 0;
  const lade = async () => (gelesen++, { verlauf: [], werte: [] });
  for (const text of [
    "Der Schmerz lag bei 3/10.",
    "Heute 3/10 ist die Grenze: darüber hörst du auf.",
    "Du hast geschrieben, dass du am Donnerstag 5 Intervalle laufen willst.",
    "Du hast gesagt, die Hüfte zieht nach 3 km.",
    "Hattest du 3/10 gesagt?",
    "Wenn du 7/10 angibst, kürzen wir.",
    "Falls du aus Versehen 8/10 eingetragen hast, tipp die richtige Zahl an.",
    "Sag mir, ob es eher 3/10 oder 5/10 ist.",
    "Du hast heute 12 km in 58 Minuten geschafft.",
    "Du hast um 7 gesagt, dass du los willst.",
    "Dein Schlaf-Score war 81, du hast gut geschlafen.",
    "Bleib bei deinem Schmerz unter 3/10.",
    "Hör auf, sobald du 4/10 meldest.",
    "Dein Plan: 3 Blöcke, danach 10 Minuten locker.",
  ]) {
    assert.equal(await Z.pruefeZitate(text, "ok", lade), null, text);
  }
  assert.equal(gelesen, 0, "der Stand wird nur gelesen, wenn der Text etwas zuschreibt");
});

test("ist der Stand nicht lesbar, wird nichts behauptet", async () => {
  assert.equal(await Z.pruefeZitate("Du hast 3/10 gemeldet.", "ok", async () => Promise.reject(new Error("weg"))), null);
});

test("die Nachfass-Notiz verlangt eine neue Antwort und lässt kein «unverändert» zu", async () => {
  const aussagen = await pruefe("Du hast 3/10 gemeldet.", []);
  const notiz = nachfassNotiz({ planOffen: null, essGrund: null, aussagen });
  assert.match(notiz, /«Du hast 3\/10 gemeldet\.»/);
  assert.match(notiz, /Diese Zahl hat er nie genannt/);
  assert.match(notiz, /Schreib die Antwort neu, ohne diese Behauptung/);
  assert.ok(!notiz.includes(UNVERAENDERT), "die falsche Zuschreibung darf nicht stehen bleiben");
  assert.equal(nachfassGrund({ planOffen: null, essGrund: null, aussagen }), "aussage-zitat");
  // Ohne Befund bleibt der Schluss, wie er war.
  assert.ok(nachfassNotiz({ planOffen: true, essGrund: null }).includes(UNVERAENDERT));
});

test("bleibt sie in der zweiten Fassung, fällt nur dieser Satz weg", async () => {
  const text = "Guten Morgen!\n\nDu hast gestern bei der Hüfte 3/10 gemeldet. Heute nur 30 Minuten locker.\n- Aufwärmen\n- Laufen\n\n[[rpe: abc]]";
  assert.equal(ohneAussagen(text, await pruefe(text, [])), "Guten Morgen!\n\nHeute nur 30 Minuten locker.\n- Aufwärmen\n- Laufen\n\n[[rpe: abc]]");
  // Bleibt nichts uebrig, sagt der Coach, dass er keine Zahl hat: nie eine leere Nachricht.
  const nur = "Du hast gestern 3/10 gemeldet.";
  assert.equal(ohneAussagen(nur, await pruefe(nur, [])), Z.KEINE_ZAHL_VON_IHM);
  assert.equal(ohneAussagen(`${nur}\n\n[[rpe: abc]]`, await pruefe(nur, [])), `${Z.KEINE_ZAHL_VON_IHM}\n\n[[rpe: abc]]`);
});

test("Wächter: beide Chat-Schleifen und die proaktive Runde prüfen und streichen", () => {
  const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  for (const datei of ["lib/chatbot.ts", "app/api/coach/route.ts"]) {
    const q = lies(datei);
    assert.match(q, /const aussagen = nachgefasst \? null : await pruefeAussagen\(/, `${datei}: prüft die Antwort`);
    assert.match(q, /nachfassNotiz\(\{[^}]*\baussagen\b[^}]*\}\)/, `${datei}: fasst nach`);
    assert.match(q, /if \(falsch\) \w+ = ohneAussagen\(/, `${datei}: streicht, was übrig bleibt`);
  }
  assert.match(lies("lib/proaktivRunde.ts"), /ohneAussagen\(text, uebrig\)/);
  // Im Web sind Rueckfall und Abschluss schon gestreamt: dort folgt eine Richtigstellung, auch im Verlauf.
  assert.match(lies("app/api/coach/route.ts"), /fullReply \+= berichtigt;\s+controller\.enqueue\(encoder\.encode\(berichtigt\)\);/);
});

test("was der Athlet schon gelesen hat, bekommt eine Richtigstellung mit der wahren Angabe", () => {
  const falsch = (ersatz) => ({ art: "serie", satz: "x", hinweis: "h", ersatz });
  assert.equal(richtigstellung([falsch("Es waren 4 Tage.")]), "\n\nKorrektur: Es waren 4 Tage.");
  assert.equal(richtigstellung([falsch("Es waren 4 Tage."), falsch("Es waren 4 Tage.")]), "\n\nKorrektur: Es waren 4 Tage.", "einmal");
});
