// Die Lastpruefung (R-128; Auftrag «Stabilisierung nach Audit» R-115, Szenarien S-20 und S-21): EIN
// Urteil fuer alle Stellen, die Ausnahme fuer den grossen geplanten Tag, und was eine Massnahme am
// Plan aendert. Reine Rechnung; der Ablauf am gespeicherten Plan steht in lastpruefungAblauf.test.mjs.
import assert from "node:assert/strict";
import { test } from "node:test";
import "./hook.mjs";

const { detectOverload, urteileUeberlastung } = await import("../lib/overload.ts");
const G = await import("../lib/grosserTag.ts");
const K = await import("../lib/lastKuerzung.ts");
const { eineWiederholungWeniger, nimmUmfang } = await import("../lib/kuerzen.ts");
const { shiftIsoDate } = await import("../lib/time.ts");

// ── S-20: DER GROSSE, GEPLANTE TAG ──────────────────────────────────────────

const HEUTE = "2026-10-08"; // Donnerstag
const tag = (n) => shiftIsoDate(HEUTE, n);
const fahrt = (n, min, mehr = {}) => ({ date: tag(n), type: "Ride", title: "Rad", durationMin: min, avgHr: 145, distanceKm: min / 2, rpe: null, ...mehr });
/** Zehn gleichmaessige Wochen, darin EIN grosser Tag. */
const mitGrossemTag = (n, min = 360) =>
  [fahrt(n, min, { title: "Langer Tag" }), ...Array.from({ length: 10 }, (_, w) => [-2, -4, -6, -8].map((d) => fahrt(d - 7 * w, 75))).flat().filter((a) => a.date !== tag(n))].sort((a, b) =>
    b.date.localeCompare(a.date),
  );
const nacht = (i, mehr = {}) => ({ date: tag(-i), hrv: i % 2 ? 61 : 59, restingHr: 48, restingHrMethod: "device", sleepHours: 8, ...mehr });
const RUHIG = Array.from({ length: 60 }, (_, i) => nacht(i));
const urteil = (activities, geplant, healthDays = RUHIG) =>
  urteileUeberlastung({ activities, healthDays, performanceSettings: { lthrRide: 165, lthrRun: 170 }, today: HEUTE, sex: null, geplant });

test("S-20: ein einzelner grosser, geplanter Tag bei guter Erholung kuerzt nichts, er gibt einen Hinweis", () => {
  const u = urteil(mitGrossemTag(-1), [{ date: tag(-1), minuten: 360 }]);
  assert.equal(u.level, "beobachten");
  assert.deepEqual(u.grosserTag, { datum: tag(-1), minuten: 360, hinweis: true });
  assert.equal(u.grund, null, "ohne Kuerzung kein Grund fuer eine");
  assert.match(u.action, /360 Minuten/);
  assert.match(u.action, /kuerzt, streichst und verschiebst du nichts/);
  assert.match(u.action, /Sag ihm EINMAL/);
  // Drei Tage spaeter steht er noch in der Last, ist aber kein Thema mehr.
  const spaeter = urteil(mitGrossemTag(-3), [{ date: tag(-3), minuten: 360 }]);
  assert.deepEqual([spaeter.level, spaeter.grosserTag?.hinweis], ["beobachten", false]);
  assert.doesNotMatch(spaeter.action, /Sag ihm EINMAL/);
  // Danach noch eine Runde Golf (R-161): sie macht aus dem geplanten Tag keinen ungeplanten.
  const mitGolf = urteil([fahrt(-1, 300, { type: "golf", title: "Golf" }), ...mitGrossemTag(-1)], [{ date: tag(-1), minuten: 360 }]);
  assert.deepEqual([mitGolf.level, mitGolf.grosserTag?.minuten], ["beobachten", 360]);
});

test("Fehlt eine der drei Bedingungen, bleibt es bei der Kuerzung", () => {
  const geplant = [{ date: tag(-1), minuten: 360 }];
  const faelle = {
    "nicht geplant": urteil(mitGrossemTag(-1), []),
    "nur kurz geplant": urteil(mitGrossemTag(-1), [{ date: tag(-1), minuten: 90 }]),
    "ohne Messung seit dem Tag": urteil(mitGrossemTag(-1), geplant, []),
    "letzte Messung vor dem Tag": urteil(mitGrossemTag(-1), geplant, RUHIG.slice(2)),
    "schlechte Nacht danach": urteil(mitGrossemTag(-1), geplant, [nacht(0, { sleepHours: 4 }), nacht(1, { sleepHours: 4 }), ...RUHIG.slice(2)]),
    "eine tiefe HRV danach": urteil(mitGrossemTag(-1), geplant, [nacht(0, { hrv: 35 }), ...RUHIG.slice(1)]),
  };
  for (const [name, u] of Object.entries(faelle)) {
    assert.equal(u.level, "reduzieren", name);
    assert.equal(u.grosserTag, undefined, name);
    assert.match(u.grund, /Load Ratio liegt bei \d\.\d+/, `${name}: der Grund nennt die Zahl`);
  }
  // Auch mit einem gewoehnlichen Tag an seiner Stelle zu viel: dann liegt es nicht an ihm.
  const volleWoche = [...mitGrossemTag(-1).filter((a) => a.date < tag(-3)), fahrt(-1, 360), fahrt(-2, 240), fahrt(-3, 240)].sort((a, b) => b.date.localeCompare(a.date));
  assert.equal(urteil(volleWoche, [-1, -2, -3].map((n) => ({ date: tag(n), minuten: null }))).level, "reduzieren");
});

test("Fuer heute sprechen nur die letzten zwei Naechte: alte Werte und eine Luecke dazwischen bestaetigen nichts", () => {
  const matt = (i) => nacht(i, { hrv: 35, restingHr: 60 });
  const auffaellig = (tage) => urteil(mitGrossemTag(-1, 75), [], tage).signals.filter((s) => s.active && ["hrv", "rhr"].includes(s.key)).map((s) => s.key);
  assert.deepEqual(auffaellig([matt(0), matt(1), ...RUHIG.slice(2)]), ["hrv", "rhr"]);
  assert.deepEqual(auffaellig([matt(3), matt(4), ...RUHIG.slice(5)]), [], "seit drei Tagen ohne Messung");
  assert.deepEqual(auffaellig([matt(0), matt(2), ...RUHIG.slice(3)]), [], "gestern fehlt");
});

test("Geplant ist, was im Plan stand und gemacht wurde, dazu Rennen und Lager; ein Platzhalter und ein Ausfall sind es nicht", () => {
  const tage = G.geplanteTage({
    heute: HEUTE,
    vergangen: [
      { date: tag(-1), outcome: "gemacht", geplanteMin: 240 },
      { date: tag(-2), outcome: "verpasst", geplanteMin: 90 },
      { date: tag(-3), outcome: "teilweise", geplanteMin: null },
      { date: tag(-4), outcome: "gemacht" },
    ],
    plan: [
      { date: HEUTE, durationMin: 60, sessionTyp: "z1z2", herkunft: "coach" },
      { date: HEUTE, durationMin: 45, sessionTyp: "z1z2", herkunft: "standard" },
      { date: HEUTE, durationMin: 0, sessionTyp: "ruhe", herkunft: "coach" },
      { date: tag(1), durationMin: 200, sessionTyp: "z1z2", herkunft: "coach" },
    ],
    races: [{ date: tag(-6), endDate: tag(-5) }, { date: tag(3) }],
  });
  assert.deepEqual(tage, [
    { date: tag(-1), minuten: 240 },
    { date: tag(-3), minuten: null },
    { date: HEUTE, minuten: 60 },
    { date: tag(-6), minuten: null },
    { date: tag(-5), minuten: null },
  ]);
  assert.equal(G.warGeplant(tag(-1), 300, tage), true, "240 von 300 Minuten sind so geplant");
  assert.equal(G.warGeplant(tag(-1), 360, tage), false, "240 von 360 nicht");
  assert.equal(G.warGeplant(tag(-5), 500, tage), true, "ein Rennen hat keine Dauer im Plan");
  assert.equal(G.warGeplant(tag(-2), 60, tage), false);
});

test("Gross ist ein Tag erst mit dem Anderthalbfachen der uebrigen Trainingstage, und nur mit genug davon", () => {
  const last = (n) => new Map([[tag(-2), n], ...[-4, -7, -9, -12].map((d) => [tag(d), 100])]);
  assert.equal(G.grossterTag(last(149), HEUTE), null);
  assert.deepEqual(G.grossterTag(last(150), HEUTE), { datum: tag(-2), last: 150, mittel: 100 });
  const wenige = new Map([...last(300)].slice(0, 4));
  assert.equal(G.grossterTag(wenige, HEUTE), null, "mit drei Vergleichstagen laesst sich das nicht sagen");
});

// ── DER GRUND ───────────────────────────────────────────────────────────────

test("Der Grund nennt hoechstens zwei Zahlen und passt samt Zusatz in eine Zeile des Protokolls", () => {
  // lib/planProtokoll.ts schneidet bei 300 Zeichen ab, und der Athlet liest den Satz.
  const ZUSAETZE = [
    " Darum nehme ich bis Mi 30.12. rund 120 Minuten lockeren Umfang heraus. Die harten Einheiten bleiben.",
    " Darum nehme ich bis Mi 30.12. rund 120 Minuten lockeren Umfang heraus. Keine Einheit fällt weg.",
    " Darum kommt die nächste harte Einheit später, dazwischen liegt mehr Erholung. Sie selbst bleibt gleich.",
    " Darum hat die nächste harte Einheit eine Wiederholung weniger. Das Tempo bleibt.",
  ];
  const schlecht = [nacht(0, { hrv: 35.4, restingHr: 62 }), nacht(1, { hrv: 34.6, restingHr: 63 }), ...RUHIG.slice(2)];
  const spitze = { art: "distanz", date: tag(-1), title: "Longrun am Samstag mit Endbeschleunigung", wert: 32.4, grenze: 24.2, bezug: 22 };
  let gekuerzt = 0;
  for (let i = 0; i < 64; i++) {
    const an = (bit) => (i & (1 << bit)) !== 0;
    const u = detectOverload({
      days: an(0) ? schlecht : RUHIG,
      acwr: an(1) ? 1.83 : 1,
      tsbSeries: an(2) ? [-31.2, -32.5, -33.1, -34.4, -36.2, -37.9, -38.1, -39.6] : [-5, -4, -3],
      weeklyVolumeJumpPct: an(3) ? 148 : 2,
      einheitenSpitze: an(4) ? spitze : null,
      recentRpe: an(5) ? [4, 5, 6, 7, 8] : [],
    });
    if (u.level !== "reduzieren") {
      assert.equal(u.grund, null);
      continue;
    }
    gekuerzt++;
    assert.match(u.grund, /^[A-ZÄÖÜ].*\d.*\.$/, u.grund);
    for (const zusatz of ZUSAETZE) assert.ok((u.grund + zusatz).length <= 300, `${(u.grund + zusatz).length} Zeichen: ${u.grund}${zusatz}`);
  }
  assert.ok(gekuerzt >= 20, `nur ${gekuerzt} Lagen geprueft`);
});

// ── WAS EINE MASSNAHME AENDERT ──────────────────────────────────────────────

const MO = "2026-10-12"; // Montag; geprueft wird am Sonntag davor
const am = (n) => shiftIsoDate(MO, n);
const zeile = (n, title, durationMin, mehr = {}) => ({ date: am(n), title, detail: `${durationMin} Min locker.`, sessionTyp: "z1z2", durationMin, ...mehr });
const hart = (n, mehr = {}) => zeile(n, "Schwelle", 60, { sessionTyp: "schwelle", detail: "5×6 Min an der Schwelle, 2 Min Trabpause.", ...mehr });
const ruhe = (n) => zeile(n, "Ruhetag", 0, { sessionTyp: "ruhe", detail: "Frei." });
const WOCHE = [zeile(0, "Lockerer Lauf", 60), hart(1), ruhe(2), zeile(3, "Lockerer Lauf", 50), ruhe(4), zeile(5, "Longrun", 120), ruhe(6)];
const rahmen = (mehr = {}) => ({ von: MO, bis: am(6), gemachtProTag: new Map(), istFest: () => false, ...mehr });
const dauern = (zeilen) => zeilen.map((z) => z.durationMin);

test("Umfang zuerst: die lockeren werden kuerzer, keine faellt weg, die harte und die lange bleiben", () => {
  const u = K.kuerzeUmfang(WOCHE, rahmen());
  // 290 Minuten, Ziel 15 % weniger: 45 Minuten in Schritten von fuenf, immer bei der laengsten.
  assert.deepEqual([u.lage, u.minuten], ["reicht", 45]);
  assert.deepEqual(dauern(u.zeilen), [30, 60, 0, 35, 0, 120, 0]);
  assert.deepEqual(u.zeilen[1], WOCHE[1]);
  assert.equal(u.zeilen[0].detail, "30 Min locker.", "der Text nennt die neue Dauer");
  assert.deepEqual(u.gekuerzt, [{ datum: MO, titel: "Lockerer Lauf", von: 60, auf: 30 }, { datum: am(3), titel: "Lockerer Lauf", von: 50, auf: 35 }]);
});

test("Erst wenn die lockeren nicht reichen, weicht die lange, und nie unter drei Viertel", () => {
  const woche = [zeile(0, "Lockerer Lauf", 40), hart(1), ruhe(2), zeile(3, "Lockerer Lauf", 40), ruhe(4), zeile(5, "Longrun", 120), ruhe(6)];
  const u = K.kuerzeUmfang(woche, rahmen());
  assert.deepEqual(dauern(u.zeilen), [30, 60, 0, 30, 0, 100, 0]);
  assert.equal(u.lage, "reicht");
  // Zehn Prozent genuegen: 15 waeren das Ziel, aber mehr gibt die Woche nicht her.
  const knapp = [zeile(0, "Lockerer Lauf", 30), hart(1), hart(3), zeile(5, "Longrun", 80)];
  const k = K.kuerzeUmfang(knapp, rahmen());
  assert.deepEqual([k.lage, k.minuten, dauern(k.zeilen)], ["zuWenig", 20, [30, 60, 60, 60]]);
  const genug = K.kuerzeUmfang([zeile(0, "Lockerer Lauf", 35), hart(1), hart(3), zeile(5, "Longrun", 80)], rahmen());
  assert.deepEqual([genug.lage, genug.minuten], ["reicht", 25], "25 von 235 Minuten: ueber zehn Prozent, unter fuenfzehn");
});

test("Liegt der Plan schon tiefer als die gleichen Tage davor, kuerzt niemand ein zweites Mal", () => {
  const davor = (minuten) => new Map([[am(-7), minuten / 2], [am(-2), minuten / 2]]);
  assert.equal(K.kuerzeUmfang(WOCHE, rahmen({ gemachtProTag: davor(400) })).lage, "schonWeniger");
  // 290 geplant nach 310 trainierten: gemessen wird am Groesseren, es fehlt weniger.
  assert.deepEqual([K.kuerzeUmfang(WOCHE, rahmen({ gemachtProTag: davor(310) })).minuten], [30]);
  // Eine Einheit ohne Dauer: die Summe ist zu klein, also laesst sich «schon weniger» nicht sagen.
  const ohneDauer = WOCHE.map((z, i) => (i === 5 ? { ...z, durationMin: null } : z));
  assert.notEqual(K.kuerzeUmfang(ohneDauer, rahmen({ gemachtProTag: davor(400) })).lage, "schonWeniger");
});

test("Vereinbartes, Termine und ausgenommene Wochen ruehrt die Massnahme nicht an", () => {
  const vereinbart = WOCHE.map((z, i) => (i === 0 ? { ...z, pinned: true } : z));
  assert.equal(dauern(K.kuerzeUmfang(vereinbart, rahmen()).zeilen)[0], 60);
  const termin = K.kuerzeUmfang(WOCHE, rahmen({ istFest: (z) => z.date === am(3) }));
  assert.equal(dauern(termin.zeilen)[3], 50);
  const lager = K.kuerzeUmfang(WOCHE, rahmen({ ausgenommenAm: () => true }));
  assert.deepEqual([lager.lage, lager.zeilen], ["leer", WOCHE]);
  // Ausserhalb der Tage bleibt alles, auch wenn die Woche dieselbe ist.
  assert.equal(dauern(K.kuerzeUmfang(WOCHE, rahmen({ von: am(1) })).zeilen)[0], 60);
});

test("Dichte: die naechste harte Einheit tauscht den Tag, einen spaeter, sonst zwei, nie ueber den Sonntag", () => {
  const ziele = (zeilen, k = rahmen()) => K.spaeterVersuche(zeilen, k).map((v) => [v.op.date, v.op.toDate]);
  assert.deepEqual(ziele(WOCHE), [[am(1), am(2)], [am(1), am(3)]]);
  assert.deepEqual(K.spaeterVersuche(WOCHE, rahmen())[0].op, { action: "swap", date: am(1), toDate: am(2), vereinbart: false });
  // Ein harter oder fester Tag nimmt sie nicht auf.
  assert.deepEqual(ziele([hart(1), hart(2), ruhe(3)]), [[am(1), am(3)]]);
  assert.deepEqual(ziele([hart(1), { ...ruhe(2), pinned: true }, zeile(3, "Fussballtraining", 90, { sessionTyp: "fix" })]), []);
  assert.deepEqual(ziele([hart(6), ruhe(7)], rahmen({ bis: am(9) })), [], "in der naechsten Woche waere sie verloren");
  assert.deepEqual(ziele([{ ...hart(1), pinned: true }, ruhe(2)]), [], "eine vereinbarte bleibt an ihrem Tag");
});

test("Intensitaet zuletzt: eine Wiederholung weniger, das Tempo bleibt, und nur wo der Text es sicher mitmacht", () => {
  const { zeile: alt, neu } = K.eineWenigerIn(WOCHE, rahmen());
  assert.equal(alt, WOCHE[1]);
  assert.deepEqual([neu.detail, neu.durationMin, neu.sessionTyp], ["4×6 Min an der Schwelle, 2 Min Trabpause.", 52, "schwelle"]);
  // Laesst die naechste es nicht zu, kommt die uebernaechste dran.
  const erste = hart(1, { detail: "2×15 Min an der Schwelle." });
  assert.equal(K.eineWenigerIn([erste, hart(3)], rahmen()).zeile.date, am(3));
  assert.equal(K.eineWenigerIn([erste], rahmen()), null);
});

test("Eine Wiederholung weniger: an echten Schreibweisen", () => {
  const eine = (detail, mehr = {}) => eineWiederholungWeniger({ title: "Intervalle", detail, durationMin: 60, ...mehr });
  assert.equal(eine("6 x 1000 m im 10-km-Tempo, 400 m Trabpause.", { arbeitMin: 24 }).detail, "5 x 1000 m im 10-km-Tempo, 400 m Trabpause.");
  assert.equal(eine("6 x 1000 m im 10-km-Tempo.", { arbeitMin: 24 }).arbeitMin, 20);
  assert.equal(eine("5×6 Min zügig, 2 Min Trabpause.").arbeitMin, 24, "auch wenn die Zeile keine nannte: sonst liesse die Vorpruefung sie aus");
  assert.equal(eine("4×8 Min zügig, danach 6×20 s Steigerungen.").detail, "3×8 Min zügig, danach 6×20 s Steigerungen.");
  // Titel und Text gehen zusammen.
  const beide = eineWiederholungWeniger({ title: "Schwelle 5×6 Min", detail: "15 Min einlaufen, 5×6 Min zügig, 10 Min auslaufen.", durationMin: 65 });
  assert.deepEqual([beide.title, beide.detail], ["Schwelle 4×6 Min", "15 Min einlaufen, 4×6 Min zügig, 10 Min auslaufen."]);
  for (const nicht of [
    "3×6 Min zügig, dann 4×3 Min hart.", // zwei Serien
    "2×20 Min an der Schwelle.", // aus zweien wuerde eine andere Einheit
    "5×6 Min zügig, also 30 Min Arbeit.", // rechnet zusammen
    "5×6 Min zügig, die vierte Wiederholung am schnellsten.", // zaehlt sie einzeln
    "20 Min am Stück an der Schwelle.", // keine Serie
    "6×1000 m im 10-km-Tempo.", // ohne Arbeitszeit laesst sich die neue Dauer nicht sagen
  ]) {
    assert.equal(eine(nicht), null, nicht);
  }
});

test("Eine Wiederholung weniger: nie unter die Mindestdosis, sonst waere es kein Reiz der Woche mehr", () => {
  const eine = (detail, sessionTyp, arbeitMin) => eineWiederholungWeniger({ title: "Intervalle", detail, durationMin: 60, sessionTyp, arbeitMin });
  assert.equal(eine("4×6 Min an der Schwelle.", "schwelle", 24).arbeitMin, 18);
  assert.equal(eine("3×6 Min an der Schwelle.", "schwelle", 18), null, "12 Minuten sind zu wenig");
  assert.equal(eine("5×3 Min hart.", "hit", 15).arbeitMin, 12, "ueber der Schwelle genuegen 12");
  assert.equal(eine("4×3 Min hart.", "hit", 12), null);
  // Zaehlte sie schon vorher nicht als Reiz, geht auch keiner verloren.
  assert.equal(eine("3×4 Min an der Schwelle.", "schwelle", 12).arbeitMin, 8);
});

test("nimmUmfang gibt nie mehr her, als die Regel erlaubt", () => {
  const zeilen = [zeile(0, "Lockerer Lauf", 45), zeile(3, "Lockerer Lauf", 30), zeile(5, "Longrun", 100)];
  const r = nimmUmfang(zeilen, [0, 1, 2], new Set([2]), 500);
  assert.deepEqual(dauern(r.zeilen), [30, 30, 75]);
  assert.equal(r.minuten, 40);
  assert.deepEqual([...r.gekuerzt], [[0, 45], [2, 100]]);
});

test("Nochmals herausnehmen heisst kuerzer, leichter oder weniger, nicht verschoben oder ersetzt", () => {
  const nochmals = (nachher) => K.nimmtNochmalsHeraus(WOCHE, nachher, MO, am(6));
  const mit = (i, mehr) => WOCHE.map((z, j) => (i === j ? { ...z, ...mehr } : z));
  assert.equal(nochmals(mit(0, { durationMin: 45 })), true, "kuerzer");
  assert.equal(nochmals(mit(1, { sessionTyp: "z1z2" })), true, "locker statt hart");
  assert.equal(nochmals(mit(3, { sessionTyp: "ruhe", durationMin: 0 })), true, "gestrichen");
  assert.equal(nochmals(mit(0, { date: am(2) })), false, "verschoben");
  assert.equal(nochmals(mit(0, { title: "Lockere Radfahrt" })), false, "gleich lang ersetzt");
  assert.equal(nochmals(mit(0, { durationMin: 75 })), false, "laenger");
  assert.equal(nochmals(mit(0, { durationMin: 57 })), false, "drei Minuten sind keine Kuerzung");
  assert.equal(nochmals(mit(0, { durationMin: null })), false, "ohne Dauer zaehlt nur, ob etwas wegfaellt");
  assert.equal(nochmals(mit(0, { date: am(7) })), true, "aus den Tagen der Massnahme hinaus");
  assert.equal(K.nimmtNochmalsHeraus(WOCHE, mit(5, { durationMin: 60 }), MO, am(4)), false, "danach gilt sie nicht mehr");
});
