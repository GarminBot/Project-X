// Was der Coach als Minuten einer Woche nennt, hat der Code gerechnet (28.12.2026; lib/engines/wochenMinuten.ts,
// lib/wochenStand.ts wochenZahlen). Alle Saetze und Zahlen sind erfunden.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "./hook.mjs";

const { pruefeWochenMinuten, wochenSummenIm } = await import("../lib/engines/wochenMinuten.ts");
const { wochenZahlen } = await import("../lib/wochenStand.ts");
const { aussagenHinweis, ohneAussagen } = await import("../lib/engines/aussagen.ts");
const { lastJeSportart } = await import("../lib/lastJeSportart.ts");
const { aufzeichnungsTage, vergangeneMinutenJeTag, wochenSchnitt } = await import("../lib/wochenumfang.ts");
const { shiftIsoDate } = await import("../lib/time.ts");

const zahlen = (text) => wochenSummenIm(text).map((k) => k.minuten);

// ── WAS EINE WOCHENSUMME IST ────────────────────────────────────────────────

test("Eine Summe der Woche wird erkannt, so wie der Coach sie schreibt", () => {
  for (const [text, soll] of [
    ["Die Woche liegt damit bei 205 Minuten.", [205]],
    ["Volumen: mit den 40 Min läuft die Woche auf **241 Min**, verträglich sind höchstens 212.", [241]],
    ["Nur passt die Woche so nicht: mit 40 Min Intervallen läuft sie auf **241 Min**, verträglich sind höchstens 212.", [241]],
    ["Konkret: Diese Woche stehen **230 von 235 Min**, der Spielraum sind fünf Minuten.", [230]],
    ["Der Plan nimmt es nicht an: 455 Min stehen gegen einen Deckel von **290 Min** für diese Woche.", [455]],
    ["Mit 230 Min bist du diese Woche schon dort.", [230]],
    ["Die Woche liegt mit dem Rad bei 195 Min.", [195]],
    ["Nächste Woche stehen ohnehin **310 Min** an.", [310]],
    ["Damit liegst du diese Woche bei rund 6:30 h.", [390]],
    ["Damit kommst du diese Woche auf genau 9 h.", [540]],
    ["Das passt, damit stehen 4.8 Std diese Woche.", [288]],
    ["- Do und Fr je 6 Min kürzer, dann bleibt die Woche bei 212 Min", [212]],
    // Die Einheit steht erst hinter der zweiten Zahl.
    ["Mit dem längeren Rückweg steht die Woche bei 236 statt 212 Minuten, das ist mir zu viel.", [236]],
    ["Damit kommst du diese Woche auf rund 240 statt der 212 Min.", [240]],
    ["Zum Wochenumfang: Intervalle statt Kraft, dann 171 statt 186 Min.", [171]],
    // Ohne «Woche» im Satz, aber die Nachricht handelt vom Umfang.
    ["Die Woche verträgt nicht mehr viel.\n- Intervalle am Dienstag statt der leichten Kraft — dann 171 Min, und der harte Reiz sitzt.", [171]],
    ["Mehr Umfang nächste Woche? Dienstag von 65 auf **95 Min**, Mittwoch von 25 auf 40 — macht 325 Min statt 280.", [325]],
    ["Zum Wochenumfang:\n- Intervalle ganz, dafür Do und Fr je 8 Min kürzer (22 und 25 Min) → 212 Min, der harte Reiz bleibt.", [212]],
    ["Deine Grenze ist erreicht.\n- **7 h (420 Min)** als Mittelweg: Di 150, Mi 50, Do 65, Sa 95, So 60.", [420]],
    ["Der Deckel gilt:\n- **290 Min**, das ist der Deckel: Di 60 → 75 Min, der Rest bleibt.", [290]],
  ]) assert.deepEqual(zahlen(text), soll, text);
  assert.equal(wochenSummenIm("Die Woche hat mit Do 40, Sa 60 und So 50 Min schon **150 von 155 Min** Laufen ausgeschöpft.")[0].laufen, true);
  assert.equal(wochenSummenIm("Die Woche liegt damit bei 205 Minuten.")[0].laufen, false);
});

test("Was keine Summe dieser oder einer kommenden Woche ist, bleibt unberuehrt", () => {
  for (const text of [
    // Vergangenes, Schnitt, Ziel, Grenze, Budget
    "Letzte Woche waren es 5.4 Std in 6 Einheiten.",
    "Dein Schnitt der letzten vier Wochen liegt bei 221 Min pro Woche.",
    "Verträglich sind diese Woche höchstens 212 Min.",
    "Dein Wochenziel sind 6.5 h, die Grenze liegt diese Woche bei 295 Min.",
    "Vor zwei Wochen lag die Woche noch bei 300 Min.",
    // Einheiten, Teile und Unterschiede
    "Diese Woche steht der lange Lauf mit 70 Min am Samstag.",
    "Di 45 → 35 Min, Do bleibt. Die Woche wird damit leichter.",
    "Den Lauf kürze ich von 60 auf 45 Min, die Woche bleibt sonst gleich.",
    "Die Kraft dauert 32 statt 40 Min, die Woche bleibt sonst gleich.",
    "Diese Woche sind es 120 Min Rad und dazu zwei Läufe.",
    "Das sind 30 Min mehr in der Woche.",
    "Die Woche liegt 40 Min über der Grenze.",
    "Die Woche liegt mit dem langen Lauf 15 Min drüber.",
    "Bisher 140 Min in dieser Woche, der Rest folgt am Wochenende.",
    "Diese Woche schläfst du im Schnitt 7.5 h.",
    // Nur eine Annahme
    "Wenn die Woche bei 320 Min landet, wird es zu viel.",
    "Es wird zu viel, falls die Woche auf 5 h kommt.",
    // Aufzeichnungen
    "52 Minuten, Ø 134 bpm, **45 davon in Z2**, die Blöcke haben den Puls nicht über den Deckel gezogen.",
    "70 Minuten, **31.5 km** und du bist den ganzen Ride im Deckel geblieben.",
  ]) assert.deepEqual(zahlen(text), [], text);
});

// ── DER VERGLEICH ───────────────────────────────────────────────────────────

const MONTAG = "2026-10-05";
const STAND = {
  wochen: [
    { montag: MONTAG, summen: [181, 212, 150, 31], laufen: [120, 95], einheiten: [35, 40, 45, 60, 75], laengsterTag: 75, grenzen: [224], text: "Woche ab 05.10.: 181 Min, höchstens 212 Min", satz: "Im Plan stehen für die Woche ab 05.10. 181 Minuten." },
    { montag: shiftIsoDate(MONTAG, 7), summen: [233], laufen: [], einheiten: [], laengsterTag: 0 },
  ],
  verlauf: [],
};
const pruefe = async (text, { von = "", gerechnet = [], imChat = true, stand = STAND } = {}) => {
  let geladen = 0;
  const falsch = await pruefeWochenMinuten(text, von, gerechnet, imChat, async () => (geladen++, stand));
  return { falsch, geladen };
};
const VORSCHLAG = "Die Woche hat noch Platz.\n- Intervalle am Dienstag statt der leichten Kraft — dann 171 Min, und der harte Reiz sitzt.";

test("Eine selbst gerechnete Summe faellt auf, und der Hinweis nennt die gerechnete und den Weg dahin", async () => {
  const { falsch } = await pruefe(VORSCHLAG);
  assert.equal(falsch?.length, 1);
  assert.equal(falsch[0].art, "umfang");
  assert.match(falsch[0].hinweis, /Minuten der Woche 171 .*Woche ab 05\.10\.: 181 Min, höchstens 212 Min\. .*nurPruefen: true/s);
  // Er darf danach die gerechnete Zahl nennen, das Verbot «ohne diese Behauptung» gilt hier nicht.
  assert.match(aussagenHinweis(falsch), /Schreib die Antwort danach neu\.$/);
  // Bleibt sie stehen, faellt nur die Zahl weg, der Vorschlag bleibt lesbar.
  const ohne = ohneAussagen(VORSCHLAG, falsch);
  assert.doesNotMatch(ohne, /171/);
  assert.match(ohne, /Intervalle am Dienstag statt der leichten Kraft/);
});

test("Von sich aus kann er nichts durchrechnen lassen: der Hinweis nennt dort kein Werkzeug", async () => {
  const { falsch } = await pruefe("Die Woche liegt damit bei 260 Minuten.", { imChat: false });
  assert.equal(falsch?.length, 1);
  assert.doesNotMatch(falsch[0].hinweis, /nurPruefen|edit_planned_workouts/);
  assert.equal(ohneAussagen("Die Woche liegt damit bei 260 Minuten.", falsch), "Im Plan stehen für die Woche ab 05.10. 181 Minuten.");
});

test("Was der Code gerechnet hat, darf der Coach nennen: den Plan, seinen Rest, das Getane und die Grenze einer offenen Woche", async () => {
  for (const text of ["Die Woche liegt bei 181 Minuten.", "Die Woche liegt bei rund 3 h.", "Diese Woche stehen noch 150 Min an.", "Nächste Woche sind es 233 Min.", "Die Woche liegt bei 180 Min."])
    assert.equal((await pruefe(text)).falsch, null, text);
  assert.equal((await pruefe("Die Woche hat schon 95 von 130 Min Laufen.")).falsch, null);
  assert.equal((await pruefe("Die Woche liegt bei 150 Min Laufen.")).falsch?.length, 1, "Laufminuten werden an den Laufminuten gemessen");
});

test("Was das Werkzeug in diesem Zug gerechnet hat, gilt, ohne den Plan zu laden; seine Grenze belegt keinen Vorschlag", async () => {
  const gerechnet = ["Nichts geändert, nur durchgerechnet. Woche ab 05.10.: jetzt 181 Min, mit dieser Änderung 171 Min, höchstens 206 Min."];
  assert.deepEqual(await pruefe(VORSCHLAG, { gerechnet }), { falsch: null, geladen: 0 });
  assert.equal((await pruefe("Do und Fr je 6 Min kürzer, dann bleibt die Woche bei 206 Min.", { gerechnet })).falsch?.length, 1);
});

// Geplant 181, hoechstens 224. Dahinter vier Wochen mit 201, 188, 198 und 83, im Schnitt der normalen 196.
const MIT_GRUNDLAGE = { ...STAND, grundlage: [196, 201, 188, 198, 83] };

test("Die Grenze darf er nennen, ohne sie als «höchstens» zu bezeichnen: steht sie da als das, was drinliegt, ist sie keine Summe", async () => {
  for (const text of [
    "Diese Woche sind 224 Minuten drin — geplant sind aktuell 181.",
    "Diese Woche sind 224 Minuten das Maximum — geplant sind 181 in fünf Einheiten, du hättest also noch Luft.",
    "Zur Woche: 224 Minuten diese Woche — geplant sind bei dir 181, du hast also noch Luft.",
    "Diese Woche liegt bei 224 Minuten als Obergrenze — im Plan stehen 181.",
    "Diese Woche sind 224 Minuten möglich.",
    "Die Woche hat 224 Minuten als Grenze.",
  ]) assert.equal((await pruefe(text)).falsch, null, text);
  // Dieselbe Zahl als Summe hat niemand gerechnet, und eine falsche Grenze auch nicht.
  for (const text of [
    "Die Woche liegt bei 224 Minuten.",
    "Diese Woche stehen 224 Minuten im Plan.",
    "Diese Woche sind 240 Minuten drin — geplant sind 181.",
    "Zur Woche: Do und Fr je 6 Min kürzer, dann bleibt die Woche bei 224 Min, geplant sind 181.",
    "Mit dem längeren Sonntag liegt die Woche bei 224 Minuten, geplant sind heute 181.",
    "Zur Woche: Intervalle am Dienstag statt der leichten Kraft, das sind 224 Minuten, geplant sind 181.",
  ]) assert.equal((await pruefe(text)).falsch?.length, 1, text);
});

test("Worauf die Grenze beruht, darf er erklaeren: der Schnitt und die Wochen dahinter sind keine Summe dieser Woche", async () => {
  for (const text of [
    "Zur Woche: Gerechnet wird vom Schnitt deiner letzten normalen Wochen, das sind 196 Minuten.",
    "Die Woche mit 83 Minuten zählt bewusst nicht mit.",
    "Die Woche mit 83 Minuten fällt raus, weil sie deutlich unter deinem Üblichen lag.",
    "Deine Basis sind 196 Minuten in der Woche.",
    "Üblich sind bei dir 196 Minuten in der Woche.",
    "Du startest bei 196 Minuten in der Woche, das ist dein Schnitt.",
    "Die alten 300 sind weit weg, seither waren es 201, 188 und 198 Minuten in der Woche.",
  ]) {
    assert.equal((await pruefe(text, { stand: MIT_GRUNDLAGE })).falsch, null, text);
    assert.ok(zahlen(text).length > 0, `«${text}» prueft nichts`);
  }
  for (const text of [
    "Üblich sind bei dir 260 Minuten in der Woche.",
    "Die Woche liegt damit bei 201 Minuten, das ist dein normaler Umfang.",
    "Zur Woche: Dienstag 45 → 95 Min → 201 Min in der Woche, das ist dein Schnitt.",
    "Die Woche liegt bei 201 Minuten.",
  ]) assert.equal((await pruefe(text, { stand: MIT_GRUNDLAGE })).falsch?.length, 1, text);
});

test("Die Wochen hinter der Grenze stehen im Ergebnis des Werkzeugs und belegen trotzdem keine Summe", async () => {
  const gerechnet = [
    "Nichts geändert, nur durchgerechnet.\nWoche ab 05.10.: jetzt 181 Min, mit dieser Änderung 171 Min, höchstens 224 Min. Worauf die Grenze beruht, in Minuten je Woche: der Schnitt seiner letzten normalen Wochen, 196 (07.09. 201), dazu je Woche höchstens +10 %; Laufen allein: im Schnitt seiner letzten normalen Wochen waren es 166 Min Laufen je Woche.\nDas geht so. Biete es ihm mit diesen Zahlen an, 176 Min gehen auch.",
  ];
  assert.equal((await pruefe("Die Woche liegt damit bei 166 Minuten.", { gerechnet })).falsch?.length, 1);
  for (const n of [171, 176]) assert.equal((await pruefe(`Die Woche liegt damit bei ${n} Minuten.`, { gerechnet })).falsch, null, "davor und danach gilt");
});

test("Seine eigene Zahl und eine, die schon im Gespraech stand, darf der Coach wiederholen", async () => {
  assert.equal((await pruefe("Damit kommst du diese Woche auf 8 h.", { von: "Ich möchte diese Woche 8 h trainieren" })).falsch, null);
  const verlauf = [{ role: "assistant", content: "Die Woche liegt mit dem Rad bei 199 Min." }, { role: "user", content: "Lieber 240 min" }];
  assert.equal((await pruefe("Die Woche liegt dann bei 199 Minuten.", { stand: { ...STAND, verlauf } })).falsch, null);
  assert.equal((await pruefe("Die Woche liegt dann bei 240 Minuten.", { stand: { ...STAND, verlauf } })).falsch, null);
  assert.equal((await pruefe("Die Woche liegt dann bei 245 Minuten.", { stand: { ...STAND, verlauf } })).falsch?.length, 1);
});

test("Im Zweifel nichts: die Dauer einer Einheit, eine kleine Zahl, keine ausgeplante Woche", async () => {
  // «Dann 75 Min» ist der lange Lauf, nicht die Woche.
  assert.equal((await pruefe("Die Woche hat noch Platz: den langen Lauf verlängern, dann 75 Min.")).falsch, null);
  assert.equal((await pruefe("Die Woche hat noch Platz: den langen Lauf verlängern, dann 90 Min.")).falsch, null, "weit unter der Summe: gemeint ist eine Einheit");
  assert.equal((await pruefe("Diese Woche bleibt es bei 55 Minuten, mehr braucht der Mittwoch nicht.")).falsch, null, "nicht laenger als sein laengster Tag");
  const offen = { wochen: STAND.wochen.map((w) => ({ ...w, text: undefined, satz: undefined })), verlauf: [] };
  assert.equal((await pruefe("Die Woche liegt damit bei 260 Minuten.", { stand: offen })).falsch, null);
  assert.deepEqual(await pruefe("Heute locker 40 Minuten, morgen Pause."), { falsch: null, geladen: 0 });
});

test("Ein sehr langer Tag entschuldigt keine falsche Wochensumme, wenn der Satz die Woche selbst nennt", async () => {
  // Eine Bergtour von vier Stunden am Dienstag: fast jede Zahl ist kuerzer als dieser Tag.
  const stand = { ...STAND, wochen: [{ ...STAND.wochen[0], summen: [310, 330], einheiten: [35, 40, 45, 240], laengsterTag: 240, text: "Woche ab 05.10.: 310 Min, höchstens 330 Min", satz: "Im Plan stehen für die Woche ab 05.10. 310 Minuten." }, STAND.wochen[1]] };
  for (const text of [
    "Mit dem längeren Rückweg steht die Woche bei 236 statt 212 Minuten.",
    "Die Woche liegt damit bei 236 Minuten.",
    "Damit landest du diese Woche bei rund 3 h.",
    "Damit bleibt deine Woche bei 200 Min.",
  ]) assert.equal((await pruefe(text, { stand })).falsch?.length, 1, text);
  // Hier ist es eine Einheit, oder der Satz laesst es offen.
  for (const text of [
    "Der lange Lauf bleibt diese Woche bei 90 Min.",
    "Den langen Lauf setze ich diese Woche auf 90 Min.",
    "Den Samstag plane ich diese Woche mit 45 statt 60 Min.",
    "Diese Woche stehen 90 Min an, die du ganz locker nimmst.",
    "Die Woche liegt damit bei 310 Minuten.",
  ]) assert.equal((await pruefe(text, { stand })).falsch, null, text);
});

// ── DIE ZAHLEN ──────────────────────────────────────────────────────────────

test("Zu jeder Woche stehen alle Zahlen da, die der Coach im Kontext liest", () => {
  const MITTWOCH = shiftIsoDate(MONTAG, 2);
  const lauf = (date, durationMin) => ({ date, type: "running", title: "Lauf", durationMin });
  const rad = (date, durationMin) => ({ date, type: "cycling", title: "Rad", durationMin });
  const davor = [1, 2, 3, 4].flatMap((w) => [lauf(shiftIsoDate(MONTAG, -7 * w + 1), 60), lauf(shiftIsoDate(MONTAG, -7 * w + 4), 60), rad(shiftIsoDate(MONTAG, -7 * w + 2), 80)]);
  const einheiten = [...davor, lauf(MONTAG, 30), rad(shiftIsoDate(MONTAG, 1), 50)];
  const proTag = vergangeneMinutenJeTag(einheiten, [], MITTWOCH);
  const k = {
    heute: MITTWOCH,
    schnitt: wochenSchnitt(proTag, MONTAG, { aufgezeichnet: aufzeichnungsTage(einheiten) }),
    vergangenProTag: proTag,
    jeSportart: lastJeSportart({ einheiten, vergangen: [], heute: MITTWOCH, hauptsport: "laufsport" }),
  };
  const z = (tag, title, durationMin, mehr = {}) => ({ date: shiftIsoDate(MONTAG, tag), title, detail: "Locker.", sessionTyp: "z1z2", durationMin, ...mehr });
  const plan = [z(2, "Lockerer Lauf", 40), z(3, "Ruhetag", 0, { sessionTyp: "ruhe" }), z(4, "Lockere Ausfahrt Rad", 60), z(5, "Langer Lauf", 55), z(6, "Ruhetag", 0, { sessionTyp: "ruhe" })];
  const [w1, w2] = wochenZahlen({ heute: MITTWOCH, k, zeilen: plan, sicht: plan, einheiten });
  // 80 getan, 155 geplant: die ganze Woche, der Rest ab heute und das Getane.
  for (const n of [235, 155, 80]) assert.ok(w1.summen.includes(n), `${n} fehlt in ${w1.summen}`);
  for (const n of [125, 95, 30]) assert.ok(w1.laufen.includes(n), `${n} fehlt in ${w1.laufen}`);
  assert.equal(w1.laengsterTag, 60);
  assert.match(w1.text, /^Woche ab 05\.10\.: 235 Min, höchstens /);
  assert.equal(w1.satz, "Im Plan stehen für die Woche ab 05.10. 235 Minuten.");
  assert.deepEqual(w1.grenzen.slice(0, 1), [Number(/höchstens (\d+) Min/.exec(w1.text)[1])]);
  // Die naechste Woche ist noch nicht ausgeplant: es gibt keine Summe, nur, was sie tragen darf.
  assert.equal(w2.text, undefined);
  assert.equal(w2.grenzen, undefined);
  assert.equal(w2.summen.length, 1);
  assert.ok(w2.summen[0] > 200);
});

// ── WO ES LAEUFT ────────────────────────────────────────────────────────────

test("Jeder Text des Coachs geht hier durch, auch der von sich aus, und der bringt die Antworten seiner Werkzeuge mit", () => {
  const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  assert.match(lies("lib/aussagenPruefung.ts"), /still\("Wochenminuten", pruefeWochenMinuten\(text, athletenText, werkzeuge\?\.map\(\(w\) => w\.text\) \?\? gerechnet, werkzeuge != null, /);
  assert.match(lies("lib/proaktivRunde.ts"), /pruefeAussagen\(p\.userId, x, "", null, \{ gerechnet \}\)/);
});
