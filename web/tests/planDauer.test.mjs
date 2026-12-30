// Die geplante Dauer kommt aus dem Ablauf in der Beschreibung (R-135, 29.12.2026, lib/planDauer.ts).
//
// Der Anlass: kurze Intervalle auf dem Rad, vom Coach im Chat gesetzt. Einrollen, drei Serien und Ausrollen dauern
// zusammen 53 Minuten, in der Planzeile und im Text standen 33. Die Uhr nahm jeden richtigen Ablauf als zu lang und
// zeigte am Ende einen einzigen Block. Auf der Uhr gilt seither der Text, hier stimmt auch die Zahl daneben.
//
// Alle Einheiten sind erfunden. Rein, ohne Datenbank; die Schreibwege stehen in planDauerWege.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";

const { ablaufDauer, gleichLange, mitGesamtdauer, mitStimmigerDauer, nurDauerGeaendert } = await import("../lib/planDauer.ts");
const { dauerAblehnung, dauerHinweis, mitDauerAusAblauf } = await import("../lib/planDauerOperation.ts");
const { bauePlan } = await import("../lib/uhr/bauplan.ts");

/** 10 + 3 × 12 + 2 × 4 + 8 = 62 Minuten. */
const SERIEN = "10 Min einrollen, 3 Serien à 12×30/30 s, zwischen den Serien 4 Min locker, 8 Min ausrollen.";
/** 15 + 3 × 8 + 2 × 3 + 10 = 55 Minuten, mit der letzten Pause 58. */
const SCHWELLE = "15 Min einlaufen, 3×8 Min an der Schwelle, 3 Min Trab, 10 Min auslaufen.";
const rad = (detail, durationMin, mehr = {}) => ({ title: "Kurze Intervalle", detail, durationMin, sessionTyp: "hit", watchSport: "cycling", ...mehr });
const lauf = (detail, durationMin, mehr = {}) => ({ title: "Dauerlauf", detail, durationMin, sessionTyp: "z1z2", watchSport: "running", ...mehr });

// ── DIE DAUER DER GANZEN EINHEIT ────────────────────────────────────────────

test("Der gemeldete Fall: 40 Minuten geplant, der Ablauf dauert 62", () => {
  const n = mitStimmigerDauer(rad(`${SERIEN} Ca. 40 Min.`, 40));
  assert.equal(n.durationMin, 62);
  assert.equal(n.detail, `${SERIEN} Ca. 62 Min.`, "die falsche Gesamtdauer im Text geht mit");
  assert.equal(n.title, "Kurze Intervalle");
});

test("Die falsche Gesamtdauer geht in jeder Schreibweise mit, und sonst keine Zahl", () => {
  for (const [vorher, nachher] of [
    [`${SERIEN} Insgesamt ca. 40 Minuten.`, `${SERIEN} Insgesamt ca. 62 Minuten.`],
    [`${SERIEN} Rund 38–42 Min.`, `${SERIEN} Rund 62 Min.`],
    [`${SERIEN} Das sind 40 Min.`, `${SERIEN} Das sind 62 Min.`],
    [`40 Min Rad: ${SERIEN}`, `62 Min Rad: ${SERIEN}`],
    [`40 Min Schwelle: ${SERIEN}`, `62 Min Schwelle: ${SERIEN}`],
    // Dieselbe Zahl meint hier etwas anderes.
    [`${SERIEN} Nach 40 Min umdrehen.`, `${SERIEN} Nach 40 Min umdrehen.`],
    [`${SERIEN} Alle 40 Min etwas trinken.`, `${SERIEN} Alle 40 Min etwas trinken.`],
  ]) {
    const n = mitStimmigerDauer(rad(vorher, 40));
    assert.equal(n.durationMin, 62, vorher);
    assert.equal(n.detail, nachher);
  }
  assert.equal(mitStimmigerDauer(rad(SERIEN, 40, { title: "Kurze Intervalle (40 Min)" })).title, "Kurze Intervalle (62 Min)");
  // 20 Minuten geplant, und das Einlaufen dauert auch 20: es bleibt.
  const teil = "20 Min einlaufen, 3×8 Min an der Schwelle, 3 Min Trab, 10 Min auslaufen.";
  assert.equal(mitStimmigerDauer(lauf(teil, 20)).detail, teil);
  assert.ok(mitStimmigerDauer(lauf(teil, 20)).durationMin >= 60);
});

test("Steht jeder Teil da, zaehlt die Summe auch nach unten", () => {
  assert.equal(mitStimmigerDauer(lauf("10 Min einlaufen, 30 Min locker, 10 Min auslaufen.", 70)).durationMin, 50);
  assert.equal(mitStimmigerDauer(lauf("60 Min locker, rund 10 km.", 45)).durationMin, 60);
  // «Hauptteil 40 Min» ist die Summe dessen, was dahinter steht, und zählt nicht noch einmal dazu.
  assert.equal(mitStimmigerDauer(lauf("10 Min einlaufen. Hauptteil 40 Min: 4×5 Min zügig, dazwischen 5 Min locker. 10 Min auslaufen.", 100)).durationMin, 60);
});

test("Ohne genannte Dauer bekommt die Einheit die ihres Ablaufs, aber nur, wenn er ganz dasteht", () => {
  assert.equal(mitStimmigerDauer(rad(SERIEN, null)).durationMin, 62);
  assert.equal(mitStimmigerDauer(rad(SERIEN, undefined)).durationMin, 62);
  for (const detail of ["10 Min einrollen, 3 Serien à 12×30/30 s, danach locker ausrollen.", "Locker nach Gefühl."]) {
    const z = rad(detail, null);
    assert.equal(mitStimmigerDauer(z), z, detail);
  }
});

test("Nennt der Text nur einen Teil, dauert die Einheit mindestens so lange", () => {
  const offen = "10 Min einrollen, 3 Serien à 12×30/30 s, zwischen den Serien 4 Min locker, danach locker ausrollen.";
  assert.ok(mitStimmigerDauer(rad(offen, 40)).durationMin >= 54, "schon die genannten Teile brauchen 54");
  const mehr = rad(offen, 80);
  assert.equal(mitStimmigerDauer(mehr), mehr, "der Rest darf laenger sein");
});

test("Was passt oder was der Text nicht hergibt, bleibt dieselbe Zeile", () => {
  for (const [z, warum] of [
    [rad(SERIEN, 62), "genau"],
    [rad(SERIEN, 57), "fuenf Minuten daneben ist gerundet"],
    [rad(SERIEN, 68), "zehn Prozent auch"],
    [lauf(SCHWELLE, 55), "ohne die letzte Pause gerechnet"],
    [rad(`${SERIEN} Danach 20 Min dehnen.`, 82), "das Dehnen ist mitgeplant"],
    [lauf("10 Min einlaufen, 30 Min locker, Rest auslaufen.", 70), "der Rest ist offen"],
    [lauf("10 Min einlaufen, 30 Min locker.", 70), "das Auslaufen fehlt vielleicht nur im Text"],
    [lauf("15 Min einlaufen, 6×800 m zügig, 400 m Trab, 10 Min auslaufen.", 45), "Strecken sagen keine Dauer"],
    [lauf("Locker nach Gefühl.", 45), "kein Ablauf"],
    [lauf("60 Min locker.", 0), "Dauer null heisst keine Einheit"],
    [{ title: "Kraft Beine", detail: "10 Min aufwärmen. Kniebeuge 4×6, 3 Min Pause. Rudern 3×10, Wadenheber 3×12 je Bein, Unterarmstütz 3×45 s.", durationMin: 25, sessionTyp: "z1z2", watchSport: "strength" }, "Saetze und Pausen sind geschaetzt"],
    [{ title: "Laufkraft im Zirkel", detail: "10 Min aufwärmen, 5×3 Min Zirkel, 1 Min Pause, 10 Min ausrollen.", durationMin: 60, sessionTyp: "kraft" }, "auch, wenn der Titel nach Laufen klingt"],
    [lauf(SCHWELLE, 90, { sessionTyp: "fix" }), "der Verein sagt, wie lange es dauert"],
    [lauf(SCHWELLE, 90, { sessionTyp: "wettkampf" }), "ein Rennen auch"],
    [lauf(SCHWELLE, 90, { sessionTyp: "ruhe" }), "ein Ruhetag auch"],
    [{ title: "Lauftreff im Verein", detail: "15 Min einlaufen, 45 Min locker, 10 Min auslaufen.", durationMin: 95 }, "fest nach dem Titel"],
    [{ title: "Lauf: Stadtlauf als Wettkampf", detail: "15 Min einlaufen, 45 Min Rennen, 10 Min auslaufen.", durationMin: 95 }, "ein Rennen nach dem Titel"],
    [lauf(null, 45), "ohne Text"],
    [lauf(SCHWELLE, 90, { title: undefined }), "ohne Titel"],
  ]) {
    assert.equal(mitStimmigerDauer(z), z, warum);
  }
});

test("Die Pause nach der letzten Wiederholung ist kein Widerspruch: beide Rechnungen gelten", () => {
  for (const [z, bleiben, falsch, soll] of [
    [lauf("5 Min locker einlaufen, 4×5 Min zügig, dazwischen jeweils 10 Min locker traben, zum Schluss 5 Min auslaufen.", 0), [60, 70], [35, null], 60],
    [rad("15 Min einfahren. 2×15 Min im Sweet Spot, dazwischen 8 Min locker. 13 Min ausfahren.", 0), [66, 74, 81], [40, null], 66],
    [rad("15 Min einfahren. 4×4 Min hart, dazwischen je 3 Min locker. 15 Min ausfahren.", 0), [58, 60, 61], [40], 58],
    [rad("20 Min einfahren. 5×1 Min hart, dazwischen je 6 Min locker. 10 Min ausfahren.", 0), [59, 65], [35], 65],
  ]) {
    for (const durationMin of bleiben) assert.equal(mitStimmigerDauer({ ...z, durationMin }).durationMin, durationMin, `${durationMin}: ${z.detail}`);
    for (const durationMin of falsch) assert.equal(mitStimmigerDauer({ ...z, durationMin }).durationMin, soll, `${durationMin}: ${z.detail}`);
  }
});

test("Eine Pause ohne Zahl macht keinen Widerspruch: niemand weiss, wie lange «locker zurueck» dauert", () => {
  const huegel = "15 Min einlaufen. 10×30 s bergauf hart, locker zurück. 10 Min auslaufen.";
  for (const durationMin of [25, 30, 40, 50, 60, 70, null]) assert.equal(mitStimmigerDauer(lauf(huegel, durationMin)).durationMin, durationMin);
});

test("«2 Teile» mit Pause dazwischen sind zwei Teile, Steigerungen am Ende des Einlaufens gehoeren zum Einlaufen", () => {
  const teile = "10 Min einlaufen. 2 Teile: 10 Min zügig, dazwischen 3 Min Trab. 10 Min auslaufen.";
  for (const [vorher, nachher] of [[30, 46], [37, 46], [60, 46], [45, 45]]) assert.equal(mitStimmigerDauer(lauf(teile, vorher)).durationMin, nachher, `${vorher}`);
  const steigerungen = "15 Min einlaufen, zum Schluss 3 Steigerungen à 20 s. 3×6 Min an der Schwelle, 2 Min Trab. 10 Min auslaufen.";
  for (const [vorher, nachher] of [[45, 45], [50, 50], [54, 54], [70, 53]]) assert.equal(mitStimmigerDauer(lauf(steigerungen, vorher)).durationMin, nachher, `${vorher}`);
});

test("Die Kurzform «13×30/15 s» zaehlt mit, auf der Bahn sagt sie keine Dauer", () => {
  for (const mitte of ["3 Serien à 13×30/15 s hart", "3 Serien 30/15 mit je 13 Wiederholungen"]) {
    const text = `12 Min einrollen, ${mitte}, 3 Min Serienpause, 10 Min ausrollen.`;
    for (const [vorher, nachher] of [[37, 57], [53, 53], [64, 57]]) assert.equal(mitStimmigerDauer(rad(text, vorher)).durationMin, nachher, `${vorher}: ${text}`);
  }
  const bahn = lauf("2 km einlaufen, 8×400/200 m zügig, 2 km auslaufen.", 30);
  assert.equal(mitStimmigerDauer(bahn), bahn);
  assert.equal(ablaufDauer(bahn), null);
});

test("Was die Gegenprobe beanstandet, sagt nichts ueber die Dauer", () => {
  const unklar = lauf("10 Min einlaufen, dann 5×2 Min zügig wie besprochen, 25 Min Fahrtspiel nach Gefühl, 7×3 Min ohne Uhr. 10 Min auslaufen.", 40);
  assert.equal(ablaufDauer(unklar), null);
  assert.equal(mitStimmigerDauer(unklar), unklar);
  assert.equal(mitStimmigerDauer(null), null, "eine geloeschte Einheit hat keine Dauer");
});

test("Die Sportart sagt die Zeile, ihre Uhr-Struktur oder der Titel", () => {
  const ohne = rad(SERIEN, 40, { watchSport: null });
  assert.equal(mitStimmigerDauer({ ...ohne, watchPlan: { sport: "cycling" } }).durationMin, 62);
  assert.equal(mitStimmigerDauer({ ...ohne, title: "Rad: kurze Intervalle" }).durationMin, 62);
  assert.equal(mitStimmigerDauer(ohne), ohne, "weder Lauf noch Rad: dann rechnet niemand");
});

test("Gerundet ist nicht falsch: fuenf Minuten oder zehn Prozent", () => {
  assert.ok(gleichLange(30, 35) && gleichLange(35, 30) && gleichLange(100, 110) && gleichLange(120, 108));
  assert.ok(!gleichLange(30, 36) && !gleichLange(33, 53) && !gleichLange(100, 112));
});

test("Baut der Erbauer den Ablauf mit der geplanten Dauer nicht, sagt er seine Summe: der Wortlaut ist abgemacht", () => {
  const offen = "10 Min einrollen, 3 Serien à 12×30/30 s, zwischen den Serien 4 Min locker, danach locker ausrollen.";
  for (const [z, minuten, ganz] of [[lauf("10 Min einlaufen, 30 Min locker, 10 Min auslaufen.", 70), 50, true], [rad(offen, 40), 57, false]]) {
    const b = bauePlan({ title: z.title, detail: z.detail, sport: z.watchSport, durationMin: z.durationMin, schwellen: null });
    assert.equal(b.ok, false, z.detail);
    assert.match(b.grund, /^Summe \d+ statt \d+ Min$/, z.detail);
    assert.deepEqual(ablaufDauer(z), { minuten, ganz });
  }
});

test("Eine Zahl im Text meint die ganze Einheit nur, wenn sie dafuer steht", () => {
  assert.equal(mitGesamtdauer("Ca. 40 Min.", 40, 62), "Ca. 62 Min.");
  assert.equal(mitGesamtdauer("Ca. 41 Min.", 40, 62), "Ca. 62 Min.", "gerundet");
  assert.equal(mitGesamtdauer("Ca. 45 Min.", 40, 62), "Ca. 45 Min.", "eine andere Zahl");
  assert.equal(mitGesamtdauer("3×8 Min zügig", 8, 20), "3×8 Min zügig");
  assert.equal(mitGesamtdauer("Schwelle 3x8 Min", 8, 20, true), "Schwelle 3x8 Min", "auch im Titel ist das eine Wiederholung");
  assert.equal(mitGesamtdauer("Lauf mit 5:40 min/km", 40, 62, true), "Lauf mit 5:40 min/km");
  assert.equal(mitGesamtdauer("Intervalle über 1:40 Min", 40, 62, true), "Intervalle über 1:40 Min");
});

// ── NUR DIE DAUER AENDERT SICH ──────────────────────────────────────────────

test("Ein einfacher Text geht mit der neuen Dauer mit", () => {
  assert.deepEqual(nurDauerGeaendert(lauf("Ca. 50 Min locker, rund 8 km.", 50), 40), { title: "Dauerlauf", detail: "Ca. 40 Min locker, rund 6.5 km." });
  assert.deepEqual(nurDauerGeaendert(lauf("Locker nach Gefühl.", 50, { title: "Dauerlauf 50 Min" }), 40), { title: "Dauerlauf 40 Min", detail: "Locker nach Gefühl." });
  assert.deepEqual(nurDauerGeaendert(lauf(`${SCHWELLE} Ca. 55 Min.`, 55), 57), { title: "Dauerlauf", detail: `${SCHWELLE} Ca. 57 Min.` });
});

test("Ein Ablauf, der laenger oder kuerzer dauert, macht die neue Dauer nicht mit", () => {
  assert.deepEqual(nurDauerGeaendert(lauf(SCHWELLE, 55), 40), { ablaufMin: 58 });
  assert.deepEqual(nurDauerGeaendert(lauf(SCHWELLE, 55), 75), { ablaufMin: 58 });
  assert.deepEqual(nurDauerGeaendert(lauf("90 Min locker, die letzten 20 Min zügig.", 90), 75), { ablaufMin: 90 });
});

test("Wo der Text nichts dagegen sagt, gilt die neue Dauer", () => {
  for (const [z, neu] of [
    [lauf(SCHWELLE, 45), 57],
    [lauf("15 Min einlaufen, 3×8 Min an der Schwelle, 3 Min Trab, dann locker auslaufen.", 55), 65],
    [lauf("15 Min einlaufen, 6×800 m zügig, 400 m Trab, 10 Min auslaufen.", 60), 45],
    [{ title: "Kraft Beine", detail: "3×8 Kniebeugen, 3×10 Rudern.", durationMin: 45, sessionTyp: "kraft" }, 30],
    // Aus 10 km duerfen neben einer kuerzeren Dauer nicht 9 werden: ein Rennen ist so lang, wie es ist.
    [lauf("10 km im Renntempo, rund 50 Min.", 50, { sessionTyp: "wettkampf" }), 45],
    [lauf(SCHWELLE, 55), 0],
  ]) assert.equal(nurDauerGeaendert(z, neu), null, `${z.detail} auf ${neu}`);
});

// ── EINE AENDERUNG AUS DEM CHAT ─────────────────────────────────────────────

const TAG = "2027-01-13";
const steht = (mehr = {}) => ({ id: "z", date: TAG, slot: "ganztags", title: "Schwelle", detail: SCHWELLE, durationMin: 55, arbeitMin: 24, sessionTyp: "schwelle", watchPlan: { sport: "running", steps: [] }, startTime: null, pinned: false, ...mehr });
const neu = (mehr = {}) => ({ action: "set", date: TAG, title: "Kurze Intervalle", detail: `${SERIEN} Ca. 40 Min.`, durationMin: 40, arbeitMin: 18, sessionTyp: "hit", watchSport: "cycling", ...mehr });

test("Eine neue Einheit bekommt ihre Dauer, und der Coach erfaehrt die Zahl", () => {
  for (const amTag of [[], [steht()]]) {
    const r = mitDauerAusAblauf(neu(), amTag);
    assert.deepEqual(r.op, neu({ durationMin: 62, detail: `${SERIEN} Ca. 62 Min.` }));
    assert.deepEqual(r.korrigiert, { min: 62, statt: 40 });
    assert.equal(r.passtNicht, undefined);
    assert.match(dauerHinweis(r, false), /^2027-01-13: der Ablauf in detail dauert 62 Min, nicht 40\. Im Plan stehen jetzt 62 Min, nenn ihm diese Zahl\. Sollen es 40 Min sein, .*'edit'/);
    assert.match(dauerHinweis(r, true), /Gerechnet ist mit 62 Min/);
    assert.equal(dauerAblehnung(r, false), null);
  }
});

test("Fehlt die Dauer, steht sie im Ablauf", () => {
  const r = mitDauerAusAblauf(neu({ detail: SERIEN, durationMin: undefined }), []);
  assert.equal(r.op.durationMin, 62);
  assert.match(dauerHinweis(r, false), /dauert 62 Min, so steht es im Plan\.$/);
  assert.match(dauerHinweis(r, true), /dauert 62 Min, damit ist gerechnet\.$/);
});

test("Ein neuer Ablauf fuer dieselbe Einheit: die alte Dauer gilt nicht weiter", () => {
  const detail = "15 Min einlaufen, 5×8 Min an der Schwelle, 3 Min Trab, 10 Min auslaufen.";
  const r = mitDauerAusAblauf({ action: "edit", date: TAG, detail, arbeitMin: 40 }, [steht()]);
  assert.ok(r.op.durationMin >= 77, String(r.op.durationMin));
  assert.equal(r.korrigiert.statt, 55);
  assert.equal(r.op.title, undefined, "ein Titel, den niemand genannt hat, kaeme als Wunsch daher");
});

test("Nur eine andere Dauer: der einfache Text geht mit, der Ablauf haelt sie auf", () => {
  const locker = steht({ title: "Dauerlauf", detail: "Ca. 50 Min locker, rund 8 km.", durationMin: 50, arbeitMin: null, sessionTyp: "z1z2" });
  assert.deepEqual(mitDauerAusAblauf({ action: "edit", date: TAG, durationMin: 40 }, [locker]), { op: { action: "edit", date: TAG, durationMin: 40, detail: "Ca. 40 Min locker, rund 6.5 km.", arbeitMin: undefined } });

  // Auch, wenn das Modell den alten Text noch einmal mitschickt, mit 'set' oder mit 'edit'.
  for (const op of [
    { action: "edit", date: TAG, durationMin: 40 },
    { action: "edit", date: TAG, durationMin: 40, detail: SCHWELLE },
    { action: "set", date: TAG, title: "Schwelle", detail: SCHWELLE, durationMin: 40, arbeitMin: 24, sessionTyp: "schwelle", watchSport: "running" },
  ]) {
    const r = mitDauerAusAblauf(op, [steht()]);
    assert.equal(r.op, op, "die Operation bleibt");
    assert.equal(r.korrigiert, undefined);
    assert.match(dauerAblehnung(r, false), /^Nichts geändert für 2027-01-13: "Schwelle" beschreibt einen Ablauf von 58 Min, gewünscht sind 40\. Schick 'edit' .*detail.*arbeitMin\.$/);
    assert.match(dauerAblehnung(r, true), /^2027-01-13: "Schwelle" .* Sagt er Ja, schick .*detail.*arbeitMin\.$/);
    assert.equal(dauerHinweis(r, false), null);
  }
  const ohneArbeit = mitDauerAusAblauf({ action: "edit", date: TAG, durationMin: 75 }, [steht({ title: "Langer Lauf", detail: "90 Min locker, die letzten 20 Min zügig.", durationMin: 90, arbeitMin: null, sessionTyp: "z1z2" })]);
  assert.doesNotMatch(dauerAblehnung(ohneArbeit, false), /arbeitMin/);
});

test("Aendert sich im Text nur die Gesamtdauer, gilt die Arbeitszeit der harten Einheit weiter", () => {
  // Ohne sie fragte das Werkzeug danach (R-84): der Aufbau im Text ist ja nicht mehr Wort fuer Wort derselbe.
  const r = mitDauerAusAblauf({ action: "edit", date: TAG, durationMin: 57 }, [steht({ detail: `${SCHWELLE} Ca. 55 Min.` })]);
  assert.equal(r.op.detail, `${SCHWELLE} Ca. 57 Min.`);
  assert.equal(r.op.arbeitMin, 24);
  const falsch = mitDauerAusAblauf({ action: "edit", date: TAG, title: "Schwelle am Fluss" }, [steht({ detail: `${SCHWELLE} Ca. 40 Min.`, durationMin: 40 })]);
  assert.deepEqual([falsch.op.durationMin, falsch.op.detail, falsch.op.arbeitMin], [58, `${SCHWELLE} Ca. 58 Min.`, 24]);
});

test("Was keine Dauer aendert oder keinen Ablauf nennt, geht unveraendert durch", () => {
  for (const op of [
    { action: "move", date: TAG, toDate: "2027-01-14" },
    { action: "clear", date: TAG },
    // Was wegfaellt, braucht keine richtige Dauer, auch wenn das Modell die Einheit dazuschreibt.
    { action: "clear", date: TAG, title: "Kurze Intervalle", detail: SERIEN, durationMin: 40, watchSport: "cycling" },
    { action: "mark", date: TAG, outcome: "erledigt" },
    { action: "edit", date: TAG, startTime: "18:00" },
    { action: "edit", date: "2027-01-14", durationMin: 40 },
    { action: "edit", date: TAG },
    { action: "set", date: TAG, title: "Ruhetag", detail: "Kein Training.", durationMin: 0, sessionTyp: "ruhe" },
    { action: "set", date: TAG, title: "Kurze Intervalle" },
    neu({ durationMin: 62, detail: SERIEN }),
  ]) {
    const r = mitDauerAusAblauf(op, op.date === TAG ? [steht()] : []);
    assert.equal(r.op, op, JSON.stringify(op));
    assert.deepEqual([r.korrigiert, r.passtNicht], [undefined, undefined], JSON.stringify(op));
  }
});

test("Raeumt erst dieselbe Nachricht den Tag, zaehlt, was die Operation selbst sagt", () => {
  // Zwei Einheiten am Tag, keine Tageshaelfte genannt: welche weicht, ist hier noch offen, die Dauer nicht.
  const r = mitDauerAusAblauf(neu(), [steht({ slot: "am" }), steht({ id: "y", slot: "pm", title: "Dauerlauf", detail: "30 Min locker.", durationMin: 30, arbeitMin: null, sessionTyp: "z1z2" })]);
  assert.equal(r.op.durationMin, 62);
});

test("Was der Code selbst schreibt, passt schon: Standardplan, Tests und Ersatz bleiben, wie sie sind", async () => {
  const { generateWeekPlan } = await import("../lib/planner.ts");
  const { LEVELS, SPORTS } = await import("../lib/framework.ts");
  const { testInhalt } = await import("../lib/kalibrierung.ts");
  const { leichteKraftStatt, lockerStattHart } = await import("../lib/ersatzEinheit.ts");
  const zeilen = [];
  for (const { id: sport } of SPORTS)
    for (const { id: level } of LEVELS)
      for (const woche of [1, 2, 3, 4])
        for (const testwoche of [false, true])
          for (const block of [false, true]) zeilen.push(...generateWeekPlan(sport, level, woche, "2027-01-11", null, testwoche, level, block));
  for (const sport of ["lauf", "rad"]) for (const { id: level } of LEVELS) for (const min of [null, 30, 45, 90]) zeilen.push(testInhalt(sport, level, min));
  for (const durationMin of [20, 45, 90])
    zeilen.push(lockerStattHart(rad(SERIEN, durationMin)), lockerStattHart(lauf(SCHWELLE, durationMin)), leichteKraftStatt({ title: "Kraft Beine", detail: "Kniebeuge 4×5.", durationMin }, { art: "vorReiz" }));
  assert.ok(zeilen.length > 2000, `nur ${zeilen.length} Einheiten geprueft`);
  for (const z of zeilen) assert.equal(mitStimmigerDauer(z), z, `${z.title}: ${z.durationMin} Min, ${z.detail}`);
});
