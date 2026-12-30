// Die Last je Sportart (R-128; Auftrag «Stabilisierung nach Audit» R-115, Validator 29, Szenario S-21).
import assert from "node:assert/strict";
import { test } from "node:test";
import "./hook.mjs";

const { alleUmfangsVerstoesse, erlaubteSportMinuten, kuerzeAufGrenze, lastJeSportart, lastJeSportartAuftrag, minutenDerSportart, sportGrenzeFuer, sportLastVerstoesse, sportSchnitte } =
  await import("../lib/lastJeSportart.ts");
const { aufDauer } = await import("../lib/kuerzen.ts");
const { wiederaufbauZeiten } = await import("../lib/beschwerdeRueckkehr.ts");
const { vergangeneMinutenJeTag, aufzeichnungsTage, wochenSchnitt } = await import("../lib/wochenumfang.ts");
const { shiftIsoDate, wochenMontag } = await import("../lib/time.ts");

// Montag, 5. Oktober 2026: die Woche davor ist gelaufen, die laufende noch ganz geplant.
const HEUTE = "2026-10-05";
const vor = (wochen, tag = 0) => shiftIsoDate(HEUTE, -7 * wochen + tag);
const lauf = (date, durationMin) => ({ date, type: "Run", title: "Lauf", durationMin });
const rad = (date, durationMin) => ({ date, type: "Ride", title: "Rad", durationMin });
/** Je Woche davor so viele Laufminuten (die aelteste zuerst), auf zwei Laeufe verteilt. */
const laufWochen = (...min) => min.flatMap((m, i) => [lauf(vor(min.length - i, 1), m / 2), lauf(vor(min.length - i, 4), m / 2)]);
const zeile = (tag, titel, min, extra = {}) => ({ date: shiftIsoDate(HEUTE, tag), title: titel, detail: "", sessionTyp: "z1z2", durationMin: min, ...extra });
const ruhe = (tag) => zeile(tag, "Ruhetag", 0, { sessionTyp: "ruhe" });
const last = (einheiten, extra = {}) => lastJeSportart({ einheiten, vergangen: [], heute: HEUTE, hauptsport: "laufsport", ...extra });

test("S-21: Laufminuten steigen ueber Wochen um rund die Haelfte — die Woche liegt ueber der Grenze", () => {
  const l = last(laufWochen(200, 220, 250, 280));
  const woche = [zeile(0, "Lockerer Lauf", 60), zeile(1, "Schwelle Lauf 4×8 Min", 60, { sessionTyp: "schwelle" }), ruhe(2), zeile(3, "Lockerer Lauf", 60), ruhe(4), zeile(5, "Longrun locker", 130), ruhe(6)];
  const [v, ...mehr] = sportLastVerstoesse(woche, l, HEUTE);
  assert.equal(mehr.length, 0);
  assert.deepEqual([v.sport, v.geplant, v.schnitt, v.grenze, v.hart], ["lauf", 310, 238, 262, true]);
  assert.match(v.text, /310 Min Laufen geplant — hoechstens 262 Min \(im Schnitt seiner letzten normalen Wochen waren es 238 Min/);
  // Die Reihenfolge steht im Satz: Umfang, dann Dichte, harte Einheiten bleiben.
  assert.ok(v.text.indexOf("Umfang") < v.text.indexOf("Dichte") && v.text.indexOf("Dichte") < v.text.indexOf("harte Einheiten bleiben"));
});

test("Seite, Coach und Grenze nennen denselben Schnitt, auch wenn jede Woche anders war", () => {
  const l = last(laufWochen(200, 220, 250, 280));
  assert.deepEqual(sportSchnitte(l, HEUTE), [{ wort: "Laufen", minuten: 238 }]);
  assert.match(lastJeSportartAuftrag(l, HEUTE, HEUTE, shiftIsoDate(HEUTE, 6)), /Laufen \(Schnitt 238 Min je Woche\)/);
  assert.equal(sportGrenzeFuer(HEUTE, l.sportarten[0], HEUTE).schnitt, 238);
});

test("S-21: das Netz kuerzt den Umfang, die Qualitaet bleibt", () => {
  const l = last(laufWochen(200, 220, 250, 280));
  const schwelle = zeile(1, "Schwelle Lauf", 60, { sessionTyp: "schwelle", detail: "4×8 Min Schwelle, dazwischen 2 Min traben." });
  const woche = [
    zeile(0, "Lockerer Lauf", 60, { detail: "60 Min locker, rund 10 km." }),
    schwelle,
    ruhe(2),
    zeile(3, "Lockerer Lauf", 50, { detail: "50 Min locker." }),
    ruhe(4),
    zeile(5, "Longrun locker", 130, { detail: "130 Min gleichmässig, höchstens 22 km." }),
    ruhe(6),
  ];
  const { zeilen, gekuerzt } = kuerzeAufGrenze(woche, l, HEUTE);
  assert.deepEqual(zeilen[1], schwelle);
  assert.equal(sportLastVerstoesse(zeilen, l, HEUTE).length, 0);
  // Zuerst die lockeren, die lange erst danach — hier reichten die lockeren.
  assert.deepEqual(gekuerzt.map((x) => [x.datum, x.von, x.auf]), [[HEUTE, 60, 35], [shiftIsoDate(HEUTE, 3), 50, 35]]);
  assert.equal(zeilen[0].detail, "35 Min locker, rund 6 km.");
  assert.equal(zeilen[5].durationMin, 130);
});

test("Reichen die lockeren nicht, weicht die lange um hoechstens ein Viertel — der Rest bleibt ein Befund", () => {
  const l = last(laufWochen(100, 100, 100, 100));
  const woche = [zeile(0, "Lockerer Lauf", 40), ruhe(1), zeile(2, "Lockerer Lauf", 40), ruhe(3), ruhe(4), zeile(5, "Longrun", 120), ruhe(6)];
  const { zeilen } = kuerzeAufGrenze(woche, l, HEUTE);
  assert.deepEqual([zeilen[0], zeilen[2], zeilen[5]].map((z) => z.durationMin), [30, 30, 90]);
  assert.equal(sportLastVerstoesse(zeilen, l, HEUTE)[0].geplant, 150);
});

test("Vereinbartes, Termine und feste Einheiten kuerzt das Netz nie", () => {
  const l = last(laufWochen(100, 100, 100, 100));
  const woche = [zeile(0, "Lockerer Lauf", 70, { pinned: true }), zeile(1, "Lauftreff", 80, { sessionTyp: "fix" }), ruhe(2), zeile(3, "Lauf mit Kai", 60), ruhe(4), ruhe(5), ruhe(6)];
  const { zeilen, gekuerzt } = kuerzeAufGrenze(woche, l, HEUTE, (z) => z.title === "Lauf mit Kai");
  assert.deepEqual(zeilen, woche);
  assert.deepEqual(gekuerzt, []);
});

test("Radstunden tragen keine Laufminuten: wer vom Rad auf Laufen wechselt, bleibt insgesamt darunter und trotzdem ueber der Grenze", () => {
  const einheiten = [1, 2, 3, 4].flatMap((w) => [lauf(vor(w, 1), 100), rad(vor(w, 3), 200)]);
  const l = last(einheiten);
  const tage = aufzeichnungsTage(einheiten);
  const schnitt = wochenSchnitt(vergangeneMinutenJeTag(einheiten, [], HEUTE), HEUTE, { aufgezeichnet: tage });
  const k = { heute: HEUTE, schnitt, vergangenProTag: new Map(), jeSportart: l };
  const woche = [zeile(0, "Lockerer Lauf", 80), ruhe(1), zeile(2, "Lockerer Lauf", 80), ruhe(3), zeile(4, "Rad locker", 90), ruhe(5), ruhe(6)];
  assert.deepEqual(alleUmfangsVerstoesse(woche, k).map((v) => [v.sport, v.geplant]), [["lauf", 160]]);
  // Dieselben 160 Minuten auf dem Rad sind keine Last fuers Laufen.
  const aufsRad = woche.map((z) => ({ ...z, title: z.title.replace("Lockerer Lauf", "Lockere Ausfahrt") }));
  assert.deepEqual(alleUmfangsVerstoesse(aufsRad, k), []);
});

test("In einer Woche mit vorgegebenem Umfang ist die Grenze je Sportart nur ein Hinweis (R-127)", () => {
  const einheiten = [...laufWochen(100, 100, 100, 100), ...[1, 2, 3, 4].map((w) => rad(vor(w, 2), 240))];
  const schnitt = wochenSchnitt(vergangeneMinutenJeTag(einheiten, [], HEUTE), HEUTE, { aufgezeichnet: aufzeichnungsTage(einheiten) });
  const k = { heute: HEUTE, schnitt, vergangenProTag: new Map(), jeSportart: last(einheiten) };
  const woche = [zeile(0, "Lockerer Lauf", 80), ruhe(1), zeile(2, "Lockerer Lauf", 80), ruhe(3), zeile(4, "Rad locker", 90), ruhe(5), ruhe(6)];
  const hart = (mehr) => alleUmfangsVerstoesse(woche, { ...k, ...mehr }).map((v) => [v.sport, v.hart]);
  assert.deepEqual([hart({}), hart({ vorgabeMin: () => 300 }), hart({ vorgabeMin: () => null })], [[["lauf", true]], [["lauf", false]], [["lauf", true]]]);
});

test("Wer nur laeuft, liest die Grenze einmal", () => {
  const einheiten = laufWochen(300, 300, 300, 300);
  const schnitt = wochenSchnitt(vergangeneMinutenJeTag(einheiten, [], HEUTE), HEUTE, { aufgezeichnet: aufzeichnungsTage(einheiten) });
  const woche = [0, 1, 2, 3, 4, 5].map((t) => zeile(t, "Lockerer Lauf", 65)).concat(ruhe(6));
  const v = alleUmfangsVerstoesse(woche, { heute: HEUTE, schnitt, vergangenProTag: new Map(), jeSportart: last(einheiten) });
  assert.equal(v.length, 1);
  assert.equal(v[0].sport, undefined);
});

test("Wenig Umfang, Rueckkehr und Steigerung ueber mehrere Wochen", () => {
  // Zehn Prozent von 40 Minuten waeren vier: 15 Minuten je Woche gehen immer, und 90 Minuten sind frei.
  assert.deepEqual([erlaubteSportMinuten(40, 1).grenze, erlaubteSportMinuten(100, 1).grenze, erlaubteSportMinuten(100, 2).grenze], [90, 115, 130]);
  assert.equal(erlaubteSportMinuten(300, 2).grenze, 363);
  // Vier Wochen nur Rad, davor 300 Minuten Laufen: 60 % davon, nicht 90 und nicht 300.
  const einheiten = [...[5, 6, 7, 8].flatMap((w) => [lauf(vor(w, 1), 150), lauf(vor(w, 4), 150)]), ...[1, 2, 3, 4].map((w) => rad(vor(w, 2), 120))];
  const g = sportGrenzeFuer(HEUTE, last(einheiten).sportarten[0], HEUTE);
  assert.deepEqual([g.schnitt, g.grenze, g.grund], [0, 180, "rueckkehr"]);
});

test("Eine Woche ohne Aufzeichnung und eine Entlastungswoche zaehlen nicht zum Schnitt, eine Radwoche mit null Laufminuten schon", () => {
  const ohneFerien = last(laufWochen(200, 0, 200, 200).filter((e) => e.durationMin > 0));
  assert.equal(ohneFerien.sportarten[0].schnittVor(HEUTE).minuten, 200);
  const mitRad = last([...laufWochen(200, 0, 200, 200).filter((e) => e.durationMin > 0), rad(vor(3, 2), 180)]);
  assert.equal(mitRad.sportarten[0].schnittVor(HEUTE).minuten, 150);
  // Eine kurze Ausfahrt in einer sonst leeren Woche ist keine Radwoche, die Woche liegt weit unter dem Ueblichen.
  const fastLeer = last([...laufWochen(200, 0, 200, 200).filter((e) => e.durationMin > 0), rad(vor(3, 2), 60)]);
  assert.equal(fastLeer.sportarten[0].schnittVor(HEUTE).minuten, 200);
  const entlastung = last(laufWochen(200, 200, 200, 100), { ausserhalb: (m) => m === wochenMontag(vor(1)) });
  assert.equal(entlastung.sportarten[0].schnittVor(HEUTE).minuten, 200);
});

test("Zu wenig Daten, eine ausgenommene oder eine nicht ausgeplante Woche: keine Grenze", () => {
  const woche = [0, 1, 2, 3, 4, 5, 6].map((t) => zeile(t, "Lockerer Lauf", 60));
  assert.deepEqual(sportLastVerstoesse(woche, last(laufWochen(100)), HEUTE), []);
  assert.deepEqual(sportLastVerstoesse(woche, last(laufWochen(100, 100, 100), { ausgenommenAm: (m, f) => f === "lauf" }), HEUTE), []);
  assert.deepEqual(sportLastVerstoesse(woche.slice(0, 5), last(laufWochen(100, 100, 100)), HEUTE), []);
  assert.equal(sportLastVerstoesse(woche, last(laufWochen(100, 100, 100)), HEUTE).length, 1);
});

test("Nur Trainiertes und Termine darueber: ein Hinweis ohne zweiten Versuch", () => {
  const l = lastJeSportart({ einheiten: laufWochen(100, 100, 100), vergangen: [], heute: HEUTE, hauptsport: "laufsport" });
  const [v] = sportLastVerstoesse([zeile(0, "Lauftreff", 150, { sessionTyp: "fix" }), ...[1, 2, 3, 4, 5, 6].map(ruhe)], l, HEUTE);
  assert.equal(v.hart, false);
  assert.match(v.text, /allein durch das, was feststeht/);
});

test("Was zaehlt: der Wettkampf und Hyrox nicht, eine gemischte Einheit zur Haelfte, eine namenlose nach der Hauptsportart", () => {
  const min = (titel, extra, haupt = "laufsport") => minutenDerSportart(zeile(0, titel, 60, extra), "lauf", haupt);
  assert.equal(min("Lockerer Lauf"), 60);
  assert.equal(min("Rad + Lauf"), 30);
  assert.equal(min("Halbmarathon", { sessionTyp: "wettkampf" }), 0);
  assert.equal(min("Hyrox Simulation", {}, "hyrox"), 0);
  assert.equal(min("Grundlage Z2"), 60);
  assert.equal(min("Grundlage Z2", {}, "radsport"), 0);
  assert.equal(min("Lockerer Lauf", { outcome: "ausgefallen" }), 0);
});

test("Ein Vereinstraining ohne Uhr zaehlt als Fussball, eine Aufzeichnung deckt es", () => {
  const training = [1, 2, 3, 4].map((w) => ({ date: vor(w, 1), title: "Fussballtraining", sessionTyp: "fix", durationMin: 90 }));
  const einheiten = [1, 2, 3, 4].map((w) => rad(vor(w, 3), 60)).concat({ date: vor(1, 1), type: "Soccer", title: "Fussball", durationMin: 80 });
  const fussball = last(einheiten, { vergangen: training }).sportarten.find((s) => s.familie === "fussball");
  assert.equal(fussball.schnittVor(HEUTE).minuten, 90);
});

test("Der Auftrag nennt je Woche die Grenze jeder Sportart, die er macht — und sonst nichts", () => {
  const t = lastJeSportartAuftrag(last(laufWochen(200, 200, 200, 200)), HEUTE, HEUTE, shiftIsoDate(HEUTE, 13));
  assert.match(t, /Laufen \(Schnitt 200 Min je Woche\): Woche ab 05\.10\. hoechstens 220 Min, Woche ab 12\.10\. hoechstens 242 Min/);
  assert.doesNotMatch(t, /Fussball/);
  assert.equal(lastJeSportartAuftrag(last([1, 2, 3, 4].map((w) => rad(vor(w, 2), 120))), HEUTE, HEUTE, shiftIsoDate(HEUTE, 13)), "");
});

test("Nach einer Verletzung gilt der Stufenplan, bis die lange Einheit nachgeholt ist", () => {
  const b = { id: "b", art: "schmerz", ort: "Wade", stufe: "locker", stufeSeit: "2026-08-03", sportarten: ["lauf"], verlauf: [], laengsteVorherMin: null, ende: null };
  const [z] = wiederaufbauZeiten([b]);
  assert.deepEqual([z.sportarten, z.von, z.bis], [["lauf"], "2026-08-03", "2026-10-26"]);
  assert.deepEqual(wiederaufbauZeiten([{ ...b, stufe: "pause" }]), []);
});

// ── lib/kuerzen.ts ──────────────────────────────────────────────────────────

const kurz = (title, detail, alt, neu) => {
  const z = aufDauer({ title, detail, durationMin: alt }, neu);
  return z && [z.title, z.detail, z.durationMin];
};

test("Kuerzen: nennt der Text nur die ganze Dauer, geht sie samt geschaetzter Strecke mit", () => {
  assert.deepEqual(kurz("Lockere Laufeinheit", "Gleichmässig: ca. 50 Min locker bei 5:47-6:32/km, Kadenz 170-180 Schritte/min.", 50, 35), [
    "Lockere Laufeinheit",
    "Gleichmässig: ca. 35 Min locker bei 5:47-6:32/km, Kadenz 170-180 Schritte/min.",
    35,
  ]);
  assert.deepEqual(kurz("Geh-Lauf-Mix, 40 Min", "Ca. 40 Min, rund 4,0 km, dann heim.", 40, 30), ["Geh-Lauf-Mix, 30 Min", "Ca. 30 Min, rund 3 km, dann heim.", 30]);
  // Eine Obergrenze stimmt weiter, die Steigerungen (Sekunden) auch.
  assert.equal(kurz("Longrun locker", "Ca. 85 Min locker, höchstens 15,3 km. Am Ende 6×20 s Steigerungsläufe.", 85, 65)?.[1], "Ca. 65 Min locker, höchstens 15,3 km. Am Ende 6×20 s Steigerungsläufe.");
  assert.equal(kurz("Longrun locker", "Ca. 78–80 Min locker, höchstens 13,8 km.", 80, 60)?.[1], "Ca. 60 Min locker, höchstens 13,8 km.");
  // «3×10 mässig» sind keine zehn Meter (lib/umlaute.ts: beide Schreibweisen lesen sich gleich).
  for (const wort of ["mässig", "maessig"]) assert.equal(kurz("Lockerer Lauf", `50 Min locker, danach Liegestütze 3×10 ${wort} schnell.`, 50, 35)?.[1], `35 Min locker, danach Liegestütze 3×10 ${wort} schnell.`);
  // Zwei Stellen nach dem Komma: die ganze Zahl wird kleiner, nicht ihr Rest.
  assert.equal(kurz("Lockerer Lauf", "60 Min locker, rund 10.89 km.", 60, 40)?.[1], "40 Min locker, rund 7.5 km.");
});

test("Kuerzen: Abschnitte werden zur gleichmaessigen lockeren Einheit, ihre Form verliert auch der Titel", () => {
  assert.deepEqual(kurz("Lockerer Dauerlauf: Kadenz-Blöcke", "10 Min einlaufen, danach 3×6 Min mit 170-180 Schritten/min, dazwischen je 3 Min locker.", 55, 40), [
    "Lockerer Dauerlauf",
    "40 Min locker im Grundlagenbereich, gleichmässig und im Gesprächstempo.",
    40,
  ]);
  assert.deepEqual(kurz("Lockerer Dauerlauf (Negative Split)", "Erste Hälfte ruhig, zweite Hälfte zügiger, 50 Min.", 50, 35)?.[0], "Lockerer Dauerlauf");
  // Steigerungen gehoeren jede Woche dazu: sie bleiben auch hier.
  assert.equal(
    kurz("Lauf locker — 200-m-Wiederholungen", "8 Min einlaufen, dann 6×200 m Steigerungen, 5 Min ausschwingen.", 45, 30)?.[1],
    "30 Min locker im Grundlagenbereich, gleichmässig und im Gesprächstempo. Am Ende 4 bis 6 Steigerungen über 15 bis 20 Sekunden, dazwischen voll erholen.",
  );
  // Eine Angabe, die der Code nicht liest, bleibt nie mit der alten Zahl stehen.
  assert.equal(kurz("Lockerer Lauf", "37.5 Min locker.", 38, 30)?.[1], "30 Min locker im Grundlagenbereich, gleichmässig und im Gesprächstempo.");
});

test("Kuerzen: Gehpausen und eine Stelle, die schmerzt, faellt nie weg — dann bleibt die Einheit", () => {
  assert.equal(kurz("Lauf locker", "5 Min gehen, dann 6×4 Min laufen mit je 1 Min Gehpause.", 40, 30), null);
  assert.equal(kurz("Lockerer Lauf", "10 Min einlaufen, dann 30 Min ruhig. Zieht die Wade, brich ab.", 40, 30), null);
  assert.equal(kurz("Lockerer Lauf", "40 Min locker.", 40, 45), null);
});
