// Eine Nachricht, eine Frage (R-140, Auftrag «Gespraech und Glaubwuerdigkeit», 23.12.2026).
//
// Gemessen: 38 von 246 Nachrichten nach dem Training fragten nach Anstrengung und Beschwerde zugleich,
// meist im selben Satz, und darunter stand die Skala fuer die Anstrengung. Eine Zahl als Antwort landete
// so im falschen Feld (F-05). Geprueft hier: was der Code als zwei Fragen erkennt, was er stehen laesst,
// welche Frage er nach dem Training waehlt, und wohin die Skala kommt.
import { test } from "node:test";
import assert from "node:assert/strict";

const { SKALA_FRAGE, SKALA_FRAGE_ALLEIN, feldDer, fragtNurNachEmpfinden, istNurSkala, mehrereZustandsfragen, mehrereZustandsfragenHinweis, mitSkala, nurEineFrage, stelltFrage, zuVieleFragen, zuVieleFragenHinweis } =
  await import("../lib/engines/fragen.ts");
const { schlussFrage } = await import("../lib/nachEinheitFrage.ts");
const { fragtNachZweiZahlen, gespraechsFaden, renderFaden } = await import("../lib/engines/gespraechsFaden.ts");
const { nachBeschwerdeGefragt, schnellAntwort } = await import("../lib/engines/quickReply.ts");

const EINHEIT = "33333333-3333-4333-8333-333333333333";
const skala = `[[rpe: ${EINHEIT}]]`;

test("zwei Fragen erkennt der Code auch im selben Satz", () => {
  for (const text of [
    "Wie hart war es von 1 bis 10, und hat die Wade gezwickt?",
    "Wie hat sich die Wade unterwegs angefühlt, und wie hart war es für dich?",
    "Wie lief die Kraft — und wie hat das Knie die Kniebeugen weggesteckt?",
    "Lief die Uhr nicht mit? Wie hat sich der Lauf angefühlt?",
    "Wie haben sich die Beine angefühlt, und spürst du die Hüfte noch?",
  ]) {
    assert.ok(zuVieleFragen(text), text);
  }
});

test("eine Frage bleibt eine: ein Thema, eine Auswahl, eine blosse Plauderei", () => {
  for (const text of [
    "Wie hat sich die Wade angefühlt?",
    "Wie hat sich die Wade angefühlt — gleich wie vorher oder stärker?",
    "Zieht die Wade noch? Auch auf der Treppe schmerzfrei?",
    "Wie haben sich Wade und Beine unter der Last angefühlt?",
    // Zwei Fragen, deren Antwort in keinen Zustand geschrieben wird.
    "Fliegst du morgen? Kommen die Laufschuhe mit?",
    // Ein Fragezeichen im Zitat fragt nichts.
    'Schlaf und Ruhepuls stehen auf "?", sobald du synchronisierst, sehe ich mehr. Wie hat es sich angefühlt?',
    "Stark gelaufen, morgen ist Ruhetag.",
  ]) {
    assert.equal(zuVieleFragen(text), null, text);
    assert.equal(nurEineFrage(text), text, "daran aendert sich nichts");
  }
});

test("bleibt es bei zwei Fragen, faellt eine weg: die zur Beschwerde bleibt, sonst die letzte mit einem Feld", () => {
  const faelle = [
    ["Sauber. Wie hart war es von 1 bis 10, und hat die Wade gezwickt?", "Sauber. Hat die Wade gezwickt?"],
    ["Wie hat sich die Wade unterwegs angefühlt, und wie hart war es für dich?", "Wie hat sich die Wade unterwegs angefühlt?"],
    ["Gut gemacht. Lief die Uhr nicht mit? Wie hat sich der Lauf angefühlt?", "Gut gemacht. Wie hat sich der Lauf angefühlt?"],
    ["Hat die Wade gehalten? Wie hart war der Lauf?\n\n[[rpe: x]]", "Hat die Wade gehalten?\n\n[[rpe: x]]"],
  ];
  for (const [vorher, nachher] of faelle) assert.equal(nurEineFrage(vorher), nachher);
  // Eine Frage, die der Coach gleich selbst beantwortet, bleibt stehen.
  const rhetorisch = "Was heisst das? Du bist frischer als letzte Woche. Wie hat sich der Lauf angefühlt?";
  assert.equal(nurEineFrage(rhetorisch), rhetorisch);
});

test("der Hinweis fuer die zweite Fassung nennt die Fragen und verlangt eine", () => {
  const h = zuVieleFragenHinweis(zuVieleFragen("Wie hart war es von 1 bis 10, und hat die Wade gezwickt?"));
  assert.match(h, /«Wie hart war es von 1 bis 10, und hat die Wade gezwickt\?»/);
  assert.match(h, /genau EINER Frage, ganz am Schluss: der nach der Beschwerde/);
  assert.doesNotMatch(zuVieleFragenHinweis(zuVieleFragen("Lief die Uhr nicht mit? Wie hat sich der Lauf angefühlt?")), /Beschwerde/);
});

test("im Chat zaehlen auch zwei Fragen zur selben Stelle, wenn jede eine eigene Antwort hat", () => {
  const zwei = [
    "Wie stark ist der Schmerz beim Laufen, von 0 bis 10? Und ist Gehen im Alltag schmerzfrei?",
    "Zwickt das Knie beim Treppensteigen? Zwickt es auch in Ruhe?",
    "Wie hart war es von 1 bis 10, und hat das Knie gehalten?",
    "Hast du Fieber? Und wie hast du geschlafen?",
    "Kurz zum Einordnen:\n- Hast du Fieber?\n- Hustest du?",
  ];
  for (const t of zwei) assert.equal(mehrereZustandsfragen(t)?.length, 2, t);
  // Eine Frage mit ihren Antworten, zwei Fragen zum selben Empfinden, und Fragen, die er mit Worten beantwortet.
  const eine = [
    "Wie war das Knie gestern? Schmerzfrei, oder hat es gezwickt?",
    "Wie ist der Stand: Fieber? Husten? Oder nur die Nase?",
    "Wie war's, RPE 1-10, und wie haben sich die Beine angefühlt?",
    "Isst du alles, oder vegetarisch? Hast du Allergien? Wie viel Zeit hast du zum Kochen?",
    "Soll ich den Lauf auf Freitag legen? Und wie stark ist der Schmerz von 0 bis 10?",
    "Was hast du zum Frühstück gegessen? Und wie stark ist der Schmerz von 0 bis 10?",
    "Warum zwickt es danach? Weil die Wade müde ist. Wie stark ist es von 0 bis 10?",
    "Der Schmerz liegt bei 2, das Gehen ist schmerzfrei.",
  ];
  for (const t of eine) assert.equal(mehrereZustandsfragen(t), null, t);
  const h = mehrereZustandsfragenHinweis(mehrereZustandsfragen(zwei[0]));
  assert.match(h, /«Wie stark ist der Schmerz beim Laufen, von 0 bis 10\??» «(?:Und )?ist Gehen im Alltag schmerzfrei\??»/i);
  assert.match(h, /genau EINER davon/);
  assert.match(h, /Warnzeichen fragst du nicht ab/);
});

test("ein Krankheitszeichen gehoert nicht zur Beschwerde", () => {
  assert.match(feldDer("Ist der Husten weg?"), /Krankheitszeichen/);
  assert.match(feldDer("Hattest du Gliederschmerzen?"), /Krankheitszeichen/);
  assert.match(feldDer("Hattest du Atemnot?"), /Beschwerde/);
});

// ── Die Frage nach dem Training ────────────────────────────────────────────

const beschwerde = (teil = {}) => ({ id: "b1", art: "schmerz", ort: "linke Wade", sportarten: ["lauf"], stufe: "beobachten", seit: "2026-12-01", verlauf: [], ...teil });
const frage = (einheit, beschwerden, empfindenDa = false) => schlussFrage({ einheit, beschwerden, empfindenDa });
const LAUF = { type: "Lauf", title: "Lockerer Lauf" };

test("nach dem Training waehlt der Code die eine Frage", () => {
  const ohne = frage(LAUF, []);
  assert.equal(ohne.art, "empfinden");
  assert.match(ohne.auftrag, /genau EINE Frage, sonst keine: wie es sich angefühlt hat/);

  const mit = frage(LAUF, [beschwerde()]);
  assert.equal(mit.art, "beschwerde");
  assert.match(mit.auftrag, /«linke Wade»/);
  assert.match(mit.auftrag, /eigene Nachricht mit der Skala 1–10: erwähne das nicht/);
  assert.doesNotMatch(mit.auftrag, /log_training/);

  // Von der Uhr ist die Anstrengung schon da: dann fragt niemand danach.
  assert.equal(frage(LAUF, [], true).art, "keine");
  assert.match(frage(LAUF, [], true).auftrag, /keine Frage nach dem Empfinden/);
  const beides = frage(LAUF, [beschwerde()], true);
  assert.equal(beides.art, "beschwerde");
  assert.doesNotMatch(beides.auftrag, /eigene Nachricht/, "es kommt keine Skala");
});

test("gefragt wird nach der Stelle nur, wenn die Einheit sie belastet haben kann", () => {
  assert.equal(frage({ type: "Rad", title: "Grundlage Rad" }, [beschwerde()]).art, "empfinden", "die Wade ist nur im Laufen gemeldet");
  assert.equal(frage({ type: "Kraft", title: "Krafttraining" }, [beschwerde()]).art, "beschwerde", "Kraft kann jede Stelle treffen");
  assert.equal(frage({ type: "Yoga", title: "Yoga" }, [beschwerde()]).art, "beschwerde", "unbekannte Sportart: lieber fragen");
  assert.equal(frage({ type: "Rad", title: "Rad" }, [beschwerde({ sportarten: [] })]).art, "beschwerde", "ohne Sportart gemeldet");
  assert.equal(frage({ type: "Rad", title: "Rad" }, [beschwerde({ art: "warnzeichen", ort: "Atemnot", sportarten: [] })]).art, "beschwerde");
  assert.equal(frage(LAUF, [beschwerde({ ende: "2026-12-10" })]).art, "empfinden", "abgeschlossen");
  // Zwei offene Eintraege: das Warnzeichen geht vor, auch wenn die Wade zuerst gemeldet wurde.
  const beide = [beschwerde(), beschwerde({ id: "b2", art: "warnzeichen", ort: "Atemnot", sportarten: [] })];
  assert.match(frage(LAUF, beide).auftrag, /«Atemnot»/);
});

test("die Skala steht nur unter einer Frage nach dem Empfinden, sonst ist sie eine eigene Nachricht", () => {
  const s = { activityId: EINHEIT };
  assert.deepEqual(mitSkala("Stark. Wie hat es sich angefühlt?", s), [`Stark. Wie hat es sich angefühlt?\n\n${skala}`]);
  assert.deepEqual(mitSkala("Stark. Wie war es?", s), [`Stark. Wie war es?\n\n${skala}`]);
  assert.deepEqual(mitSkala("Stark. Was macht die Wade?", s), ["Stark. Was macht die Wade?", `${SKALA_FRAGE}\n\n${skala}`]);
  assert.deepEqual(mitSkala("Stark. Hast du früher aufgehört?", s), ["Stark. Hast du früher aufgehört?", `${SKALA_FRAGE}\n\n${skala}`]);
  // Fragt der Text nichts, steht die Frage zu den Zahlen dabei: in Telegram tragen die Knoepfe nur Ziffern.
  assert.deepEqual(mitSkala("Stark, morgen ist Ruhetag.", s), [`Stark, morgen ist Ruhetag.\n\n${SKALA_FRAGE_ALLEIN}\n\n${skala}`]);
  assert.deepEqual(mitSkala("Stark. Was macht die Wade?", null), ["Stark. Was macht die Wade?"]);
  // Die Rueckfrage zu einer unpassenden Zahl ist selbst eine Frage.
  const r = { activityId: EINHEIT, rueckfrage: "Eingetragen ist 10 von 10. Stimmt die Zahl?" };
  assert.deepEqual(mitSkala("Stark gelaufen.", r), [`Stark gelaufen.\n\n${r.rueckfrage}\n\n${skala}`]);
  assert.deepEqual(mitSkala("Was macht die Wade?", r), ["Was macht die Wade?", `${r.rueckfrage}\n\n${skala}`]);
  assert.equal(stelltFrage("Stark gelaufen."), false);
  assert.equal(fragtNurNachEmpfinden("Wie hat sich die Wade angefühlt?"), false);
});

// ── Zwei Nachrichten, eine Antwort ─────────────────────────────────────────

const vor = (min) => new Date(Date.now() - min * 60_000);
const coach = (min, content) => ({ role: "assistant", content, createdAt: vor(min) });
const paar = [{ role: "user", content: "Hallo", createdAt: vor(300) }, coach(10, "Stark. Was macht die Wade?"), coach(10, `${SKALA_FRAGE}\n\n${skala}`)];

test("im Faden steht die Nachricht mit dem Inhalt, nicht die blosse Skala darunter", () => {
  const f = gespraechsFaden(paar, new Date());
  assert.equal(istNurSkala(paar[2].content), true);
  assert.equal(f.letzte.text, "Stark. Was macht die Wade?");
  assert.equal(f.frage.satz, SKALA_FRAGE);
  assert.ok(f.mehrdeutig, "beide Fragen stehen offen");
  const text = renderFaden(f, new Date(), "Europe/Zurich");
  assert.match(text, /ACHTUNG: Zwei Fragen von dir stehen offen/);
  // Steht die Skala allein da, ist sie die letzte Nachricht.
  assert.equal(gespraechsFaden([paar[0], paar[2]], new Date()).letzte.text, SKALA_FRAGE);
});

test("hat er die Skala angetippt, gehoert eine Zahl zur Beschwerde", () => {
  const stand = { rpe: new Map([[EINHEIT, 6]]) };
  const texte = paar.slice(1).map((z) => z.content);
  assert.ok(fragtNachZweiZahlen(texte));
  assert.equal(fragtNachZweiZahlen(texte, stand), null);
  assert.equal(gespraechsFaden(paar, new Date(), stand).mehrdeutig, null);

  const heute = new Date().toISOString().slice(0, 10);
  const zustand = (rpe) => ({ activities: [{ id: EINHEIT, date: heute, title: "Lauf", rpe }] });
  const zusatz = { wartet: true, beschwerdeOffen: nachBeschwerdeGefragt(paar) };
  assert.equal(zusatz.beschwerdeOffen, true);
  // Noch nichts getippt: die blanke Zahl antwortet auf die letzte Frage, die Skala.
  assert.equal(schnellAntwort("7", zustand(null), paar[2].content, zusatz)?.rpe?.wert, 7);
  // Schon getippt: sie ueberschreibt das Empfinden nicht, der Coach liest sie zur Wade.
  assert.equal(schnellAntwort("2", zustand(6), paar[2].content, zusatz), null);
  // Ohne die Frage zur Wade korrigiert eine Zahl den Wert wie bisher.
  assert.equal(schnellAntwort("5", zustand(6), paar[2].content, { wartet: true, beschwerdeOffen: false })?.rpe?.wert, 5);
});
