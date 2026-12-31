// Wochenminuten rechnet der Code, nicht der Coach (28.12.2026; lib/wochenStand.ts, lib/umfangVarianten.ts,
// lib/planAenderungNetz.ts rechneDurch).
//
// Der Anlass: der Coach bot einen Tausch mit einer selbst gerechneten Wochensumme an, der Athlet waehlte ihn,
// und das Werkzeug lehnte ihn ab, weil die richtige Summe ueber der Grenze lag.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import "./hook.mjs";

const { grundlageText, grundlageZahlen, hebtDarueber, nichtAusgeplant, NUR_GERECHNETE, offeneWoche, standText, vergleichText, wochenStand } = await import("../lib/wochenStand.ts");
const { umfangVarianten } = await import("../lib/umfangVarianten.ts");
const { alleUmfangsVerstoesse, lastJeSportart } = await import("../lib/lastJeSportart.ts");
const { aufzeichnungsTage, bezugsMontag, grundlageDerGrenze, UMFANG_SPIEL_MIN, vergangeneMinutenJeTag, wochenSchnitt } = await import("../lib/wochenumfang.ts");
const { ablehnungsText, rechnungsText, spieleDurch } = await import("../lib/planAenderung.ts");
const { shiftIsoDate, wochenMontag } = await import("../lib/time.ts");

const MONTAG = "2026-10-05";
const vor = (wochen, tag = 0) => shiftIsoDate(MONTAG, -7 * wochen + tag);
const lauf = (date, durationMin) => ({ date, type: "Run", title: "Lauf", durationMin });
const rad = (date, durationMin) => ({ date, type: "Ride", title: "Rad", durationMin });
const z = (tag, title, durationMin, mehr = {}) => ({ date: shiftIsoDate(MONTAG, tag), slot: "ganztags", title, detail: `${durationMin} Min locker.`, sessionTyp: "z1z2", durationMin, arbeitMin: null, pinned: false, outcome: null, ...mehr });
const ruhe = (tag) => z(tag, "Ruhetag", 0, { sessionTyp: "ruhe", detail: "Erholen." });
/** Vier gleiche Wochen davor, zwei Laeufe und (wenn gewuenscht) eine Radeinheit. */
const kontext = (laufMin, radMin = 0, mehr = {}) => {
  const einheiten = [1, 2, 3, 4].flatMap((w) => [lauf(vor(w, 1), laufMin / 2), lauf(vor(w, 4), laufMin / 2), ...(radMin ? [rad(vor(w, 2), radMin)] : [])]);
  return {
    heute: MONTAG,
    schnitt: wochenSchnitt(vergangeneMinutenJeTag(einheiten, [], MONTAG), MONTAG, { aufgezeichnet: aufzeichnungsTage(einheiten) }),
    vergangenProTag: new Map(),
    jeSportart: lastJeSportart({ einheiten, vergangen: [], heute: MONTAG, hauptsport: "laufsport" }),
    ...mehr,
  };
};

// ── DIE SUMME UND IHRE GRENZE ───────────────────────────────────────────────

test("Summe und Grenze sind dieselben wie in der Pruefung des Plans, in jeder Lage", () => {
  let geprueft = 0;
  for (const laufMin of [80, 150, 240, 320]) {
    for (const radMin of [0, 120]) {
      for (const mehr of [{}, { entlastungAm: () => true }, { ausgenommenAm: () => true }, { vorgabeMin: () => 200 }, { vorgabeMin: () => 0 }, { benanntEntlastung: MONTAG }, { wochenzielMin: 400 }]) {
        const k = kontext(laufMin, radMin, mehr);
        for (const [a, b, c] of [[30, 30, 30], [40, 60, 0], [60, 70, 90], [60, 130, 45], [90, 160, 120]]) {
          const woche = [z(0, "Lockerer Lauf", a), ruhe(1), z(2, "Longrun", b), ruhe(3), z(4, "Lockere Ausfahrt Rad", c), ruhe(5), ruhe(6)];
          const s = wochenStand(woche, k, MONTAG);
          assert.equal(s.minuten, a + b + c);
          // «Zu wenig» in einer Entlastungswoche ist eine untere Grenze.
          for (const v of alleUmfangsVerstoesse(woche, k).filter((x) => x.geplant > x.grenze)) {
            if (v.sport) {
              const sport = s.sportarten.find((x) => x.familie === v.sport);
              if (!s.vorgegeben) assert.deepEqual([sport?.minuten, sport?.grenze], [v.geplant, v.grenze], JSON.stringify({ laufMin, radMin, mehr: Object.keys(mehr), a, b, c }));
            } else assert.deepEqual([s.minuten, s.grenze], [v.geplant, v.grenze], JSON.stringify({ laufMin, radMin, mehr: Object.keys(mehr), a, b, c }));
            geprueft++;
          }
        }
      }
    }
  }
  assert.ok(geprueft > 100, `nur ${geprueft} Befunde verglichen`);
});

test("Was vor heute trainiert ist, zaehlt mit; eine nicht ausgeplante Woche hat keine Summe", () => {
  const k = { ...kontext(200), heute: shiftIsoDate(MONTAG, 2), vergangenProTag: new Map([[MONTAG, 42]]) };
  const rest = [z(2, "Lockerer Lauf", 40), ruhe(3), z(4, "Lockerer Lauf", 35), ruhe(5), ruhe(6)];
  const s = wochenStand(rest, k, MONTAG);
  assert.deepEqual([s.minuten, s.trainiert], [117, 42]);
  assert.equal(wochenStand(rest.slice(0, 3), k, MONTAG), null, "Samstag und Sonntag sind noch leer");
});

test("Der Satz nennt Summe, Grenze und die Sportart, die weniger Platz laesst", () => {
  const woche = [z(0, "Lockerer Lauf", 60), ruhe(1), z(2, "Lockerer Lauf", 70), ruhe(3), z(4, "Lockere Ausfahrt Rad", 60), ruhe(5), ruhe(6)];
  const k = kontext(100, 200);
  assert.equal(standText(wochenStand(woche, k, MONTAG)), "Woche ab 05.10.: 190 Min, höchstens 330 Min; davon 130 Min Laufen, höchstens 115 Min");
  const mehr = woche.map((x) => (x.title === "Lockere Ausfahrt Rad" ? { ...x, durationMin: 40 } : x));
  assert.equal(vergleichText(wochenStand(woche, k, MONTAG), wochenStand(mehr, k, MONTAG)), "Woche ab 05.10.: jetzt 190 Min, mit dieser Änderung 170 Min, höchstens 330 Min; davon jetzt 130, danach 130 Min Laufen, höchstens 115 Min");
  // Nur Laufen: eine Zahl genuegt. Ein paar Minuten darueber gehen durch, und das steht dabei.
  const dreiLaeufe = (min) => [z(0, "Lockerer Lauf", 110), ruhe(1), z(2, "Lockerer Lauf", 110), ruhe(3), z(4, "Lockerer Lauf", min - 220), ruhe(5), ruhe(6)];
  const nurLauf = kontext(300);
  assert.equal(UMFANG_SPIEL_MIN, 10);
  assert.equal(standText(wochenStand(dreiLaeufe(336), nurLauf, MONTAG)), "Woche ab 05.10.: 336 Min, höchstens 330 Min (bis 10 Min darüber geht es durch)");
  assert.equal(standText(wochenStand(dreiLaeufe(341), nurLauf, MONTAG)), "Woche ab 05.10.: 341 Min, höchstens 330 Min", "elf Minuten gehen nicht mehr durch");
  // Die ganze Woche liegt im Spielraum, das Laufen nicht: dann geht es nicht durch, und es steht auch nicht da.
  assert.equal(standText(wochenStand([z(0, "Lockerer Lauf", 60), ruhe(1), z(2, "Lockerer Lauf", 60), ruhe(3), z(4, "Lockerer Lauf", 66), ruhe(5), ruhe(6)], kontext(150), MONTAG)), "Woche ab 05.10.: 186 Min, höchstens 180 Min; davon 186 Min Laufen, höchstens 165 Min");
  assert.equal(standText(wochenStand(woche, kontext(150, 0, { vorgabeMin: () => 240 }), MONTAG)), "Woche ab 05.10.: 190 Min, vorgegeben 240 Min");
  // Im Lager gibt es keine Grenze, also nennt der Satz auch keine.
  assert.equal(standText(wochenStand(woche, { ...kontext(150), jeSportart: null, ausgenommenAm: () => true }, MONTAG)), "Woche ab 05.10.: 190 Min");
});

test("Ueber die Grenze gehoben hat nur, was die Woche groesser macht", () => {
  const k = kontext(300);
  const mit = (min) => wochenStand([z(0, "Lockerer Lauf", 110), ruhe(1), z(2, "Lockerer Lauf", 110), ruhe(3), z(4, "Lockerer Lauf", min - 220), ruhe(5), ruhe(6)], k, MONTAG);
  assert.equal(hebtDarueber(mit(320), mit(338)), 8);
  assert.equal(hebtDarueber(mit(320), mit(330)), 0);
  assert.equal(hebtDarueber(mit(338), mit(336)), 0, "sie lag schon darueber, und die Aenderung nimmt etwas weg");
  assert.equal(hebtDarueber(null, mit(336)), 6);
  // Die ganze Woche hat Platz, das Laufen nicht.
  const mitRad = (min) => wochenStand([z(0, "Lockerer Lauf", 60), ruhe(1), z(2, "Lockerer Lauf", min - 60), ruhe(3), z(4, "Lockere Ausfahrt Rad", 60), ruhe(5), ruhe(6)], kontext(100, 200), MONTAG);
  assert.equal(hebtDarueber(mitRad(110), mitRad(121)), 6);
  // Hat er die Stunden selbst vorgegeben, sind sie die Grenze, und ueber sie wacht die Vorgabe.
  assert.equal(hebtDarueber(null, { ...mit(336), vorgegeben: true }), 0);
  assert.equal(hebtDarueber(mit(320), null), 0);
});

// ── WORAUF DIE GRENZE BERUHT ────────────────────────────────────────────────
//
// 29.12.2026: das Werkzeug nannte nur die Grenze. Gefragt, von welcher Woche aus er rechnet, nahm der Coach
// die Erklaerung aus einer Notiz im Gedaechtnis, und die stimmte nicht.

/** Die Wochen vor MONTAG, die neuste zuerst, je Woche zwei Laeufe. */
const ausWochen = (minuten, mehr = {}, opts = {}) => {
  const einheiten = minuten.flatMap((min, i) => (min ? [lauf(vor(i + 1, 1), Math.round(min / 2)), lauf(vor(i + 1, 4), min - Math.round(min / 2))] : []));
  const proTag = vergangeneMinutenJeTag(einheiten, [], MONTAG);
  return { heute: MONTAG, schnitt: wochenSchnitt(proTag, MONTAG, { aufgezeichnet: aufzeichnungsTage(einheiten), ...opts }), vergangenProTag: new Map(), jeSportart: null, ...mehr };
};
/** Diese und die naechste Woche: ihre Grenzen, und der Satz dahinter ohne Anfang und Anweisung. */
const beruht = (k) => {
  const wochen = [MONTAG, shiftIsoDate(MONTAG, 7)].map((m) => offeneWoche(k, m));
  const text = grundlageText(wochen);
  return { grenzen: wochen.map((w) => w.grenze), warum: wochen.map((w) => w.warum), text: /^Worauf die Grenze beruht, in Minuten je Woche: (.*?)\. Fragt er danach/.exec(text)?.[1] ?? text };
};

test("Worauf die Grenze beruht: die Wochen hinter dem Schnitt, und der genannte Weg fuehrt zur genannten Grenze", () => {
  const klein = beruht(ausWochen([55, 135, 150, 140]));
  assert.equal(klein.text, "der Schnitt seiner letzten normalen Wochen, 142 (07.09. 140; 14.09. 150; 21.09. 135; 28.09. 55 zaehlt nicht, deutlich unter dem Ueblichen), dazu je Woche höchstens +30 Min");
  assert.deepEqual(klein.grenzen, [142, 142 + 30]);
  assert.match(klein.warum[0], /^noch ohne Steigerung/);
  const gross = beruht(ausWochen([400, 420, 380, 410]));
  assert.equal(gross.text, "der Schnitt seiner letzten normalen Wochen, 403 (07.09. 410; 14.09. 380; 21.09. 420; 28.09. 400), dazu je Woche höchstens +10 %");
  assert.deepEqual(gross.grenzen, [Math.round(403 * 1.1), Math.round(403 * 1.1 * 1.1)]);
  // Mehrere kranke Wochen: in Schritten zurueck, nicht vom Tiefpunkt aus.
  const zurueck = beruht(ausWochen([60, 50, 70, 300, 310, 290], {}, { krank: (t) => t >= vor(3) }));
  assert.match(zurueck.text, /^der Schnitt seiner letzten normalen Wochen, 300 \(.*28\.09\. 60 zaehlt nicht, krank\), zurück dorthin in Schritten von rund 30 % davon je Woche, danach je Woche höchstens \+10 %$/);
  assert.deepEqual(zurueck.grenzen, [180, 180 + 90]);
  assert.match(zurueck.warum[0], /^schrittweise zurück/);
});

test("Worauf die Grenze beruht: Pause, Krankheit, Entlastung und ein neues Konto haben ihre eigene Rechnung", () => {
  const pause = beruht(ausWochen([0, 0, 0, 0, 300, 300], { wiedereinstieg: { abMontag: MONTAG, vorher: 300 } }));
  assert.deepEqual(pause, { grenzen: [180, 198], warum: Array(2).fill("Wiedereinstieg nach der Pause"), text: "sein Umfang vor der Pause, 300, davon zu Beginn rund 60 %, dann je Woche +10 %" });
  const rueckkehr = [{ von: vor(1), ab: MONTAG, stufe2: shiftIsoDate(MONTAG, 7), ende: shiftIsoDate(MONTAG, 14), anteile: [0.6, 0.9], davor: 0 }];
  const krank = beruht(ausWochen([0, 420, 380, 400], { rueckkehr }, { krank: (t) => t >= vor(1) }));
  assert.deepEqual(krank.grenzen, [240, 360]);
  assert.match(krank.text, /^der Schnitt seiner letzten normalen Wochen, 400 \(.*\), nach der Krankheit bis und mit 11\.10\. rund 60 % seines Schnitts, bis und mit 18\.10\. rund 90 %, dann wieder die normale Steigerung$/);
  // Zwei Wege, ein Schnitt: der steht nur einmal da.
  const entlastung = beruht(ausWochen([400, 400, 400, 400], { entlastungAm: (m) => m === MONTAG }));
  assert.deepEqual([entlastung.grenzen, entlastung.warum], [[300, 484], ["Entlastungswoche", undefined]]);
  assert.match(entlastung.text, /^der Schnitt seiner letzten normalen Wochen, 400 \([^)]*\): Woche ab 05\.10\. davon in der Entlastungswoche höchstens 75 %; Woche ab 12\.10\. dazu je Woche höchstens \+10 %$/);
  const neu = (quelle) => beruht({ ...ausWochen([]), schnitt: { minuten: 120, wochen: [], mitDaten: 0, quelle } }).text;
  assert.equal(neu("angabe"), "seine eigene Angabe, zuletzt rund 120 (für einen Schnitt fehlen noch Aufzeichnungen), dazu je Woche höchstens +30 Min");
  assert.match(neu("start"), /^das untere Ende seiner Stufe, 120 \(wie viel er bisher trainierte, ist unbekannt\)/);
  assert.deepEqual(beruht(ausWochen([400, 420, 380, 410], { wochenzielMin: 420 })).warum, Array(2).fill("keine Steigerung über sein Wochenziel hinaus"));
});

test("Ohne eine gerechnete Grenze steht auch keine Begruendung da: Lager, Vorgabe, zu wenig Daten", () => {
  assert.deepEqual(beruht(ausWochen([400, 420, 380, 410], { ausgenommenAm: () => true })), { grenzen: [null, null], warum: [undefined, undefined], text: "" });
  const vorgabe = ausWochen([400, 420, 380, 410], { vorgabeMin: () => 500 });
  assert.deepEqual([beruht(vorgabe).text, grundlageDerGrenze({ grund: "vorgabe" }, MONTAG, vorgabe)], ["", null]);
  assert.equal(beruht(ausWochen([])).text, "");
  // Eine nicht ausgeplante Woche hat keine Summe, aber eine Grenze.
  assert.equal(nichtAusgeplant(offeneWoche(ausWochen([400, 400, 400, 400]), MONTAG)), "Woche ab 05.10.: noch nicht ausgeplant, ihre Summe steht noch nicht fest, höchstens 440 Min");
  assert.equal(nichtAusgeplant(offeneWoche(ausWochen([]), MONTAG)), "Woche ab 05.10.: noch nicht ausgeplant, ihre Summe steht noch nicht fest");
});

test("Hat eine Sportart ihre eigene Grenze, steht dahinter auch ihre Begruendung", () => {
  const woche = [z(0, "Lockerer Lauf", 60), ruhe(1), z(2, "Lockerer Lauf", 70), ruhe(3), z(4, "Lockere Ausfahrt Rad", 60), ruhe(5), ruhe(6)];
  const k = kontext(100, 200);
  const text = grundlageText([wochenStand(woche, k, MONTAG)]);
  assert.match(text, /^Worauf die Grenze beruht, in Minuten je Woche: der Schnitt seiner letzten normalen Wochen, 300 .*; Laufen allein: im Schnitt seiner letzten normalen Wochen waren es 100 Min Laufen je Woche, dazu /);
  // Jede Zahl dahinter darf der Coach nennen, wenn er sie erklaert (lib/engines/wochenMinuten.ts).
  for (const n of [300, 100]) assert.ok(grundlageZahlen(k).includes(n), `${n} fehlt`);
  assert.ok(grundlageZahlen({ ...k, wiedereinstieg: { abMontag: MONTAG, vorher: 260 } }).includes(260));
  assert.ok(!grundlageZahlen(ausWochen([0, 420, 380, 400])).includes(0));
});

// ── AUSWEGE ─────────────────────────────────────────────────────────────────

/** Wie das Werkzeug: durchspielen und mit derselben Umfangspruefung fragen, ob es geht. */
function lage(woche, ops, k) {
  const nachher = spieleDurch(woche, ops, MONTAG);
  const verstoesse = (zeilen) => alleUmfangsVerstoesse(zeilen, k).filter((v) => v.hart);
  const sperrt = verstoesse(nachher).map((v) => ({ stufe: "warnung", art: "umfang", text: v.text, datum: v.montag, minuten: v.geplant, hoechstens: v.grenze, ...(v.sport ? { sport: v.sport } : {}) }));
  return { nachher, sperrt, v: umfangVarianten({ ops, vorher: woche, nachher, heute: MONTAG, sperrt, hauptsport: "laufsport", gehtDurch: (o) => verstoesse(spieleDurch(woche, o, MONTAG)).length === 0 }) };
}
const summe = (woche, ops, k) => wochenStand(spieleDurch(woche, ops, MONTAG), k, MONTAG).minuten;

test("Intervalle statt Kraft, und die Woche wird zu lang: sein Wunsch bleibt, lockerer Umfang macht Platz", () => {
  const k = kontext(150);
  const woche = [z(0, "Kraft", 20, { sessionTyp: "kraft" }), z(1, "Lockerer Lauf", 40), ruhe(2), z(3, "Lockerer Lauf", 35), ruhe(4), z(5, "Langer Lauf", 75), ruhe(6)];
  const ops = [{ action: "clear", date: MONTAG }, { action: "set", date: MONTAG, title: "VO2max-Intervalle Rad", detail: "8x2 Min hart.", sessionTyp: "hit", durationMin: 45, arbeitMin: 16 }];
  const { sperrt, v } = lage(woche, ops, k);
  assert.deepEqual(sperrt.map((b) => [b.minuten, b.hoechstens]), [[195, 180]]);
  assert.equal(v.length, 2);
  assert.match(v[0].text, /^dazu «Lockerer Lauf» am Di 6\.10\. 30 statt 40 Minuten \(edit am 2026-10-06 mit durationMin 30, detail «30 Min locker\.»\) und «Lockerer Lauf» am Do 8\.10\. 30 statt 35 Minuten/);
  assert.match(v[1].text, /^dazu fällt «Lockerer Lauf» am Do 8\.10\. weg, 35 Minuten \(clear am 2026-10-08\)$/);
  for (const { ops: o } of v) {
    assert.deepEqual(o.slice(0, 2), ops, "seine Aenderung steht unveraendert darin");
    assert.ok(summe(woche, o, k) <= 180 + UMFANG_SPIEL_MIN);
  }
  assert.deepEqual(v.map((x) => summe(woche, x.ops, k)), [180, 160]);
});

test("Wer wegen des Umfangs kuerzer wird, bekommt den passenden Text mit, und nur, was sich aendert", () => {
  const k = kontext(150);
  const woche = [z(0, "Kraft", 20, { sessionTyp: "kraft" }), z(1, "Lockerer Lauf 40 Min", 40, { slot: "am", detail: "40 Min locker, Puls unter 145." }), ruhe(2), z(3, "Lauf nach Gefühl", 35, { detail: "Gemütlich, ohne Uhr." }), ruhe(4), z(5, "Langer Lauf", 75), ruhe(6)];
  const { v } = lage(woche, [{ action: "set", date: MONTAG, title: "VO2max-Intervalle Rad", detail: "8x2 Min hart.", sessionTyp: "hit", durationMin: 45, arbeitMin: 16 }], k);
  assert.ok(v[0].text.includes("(edit am 2026-10-06, slot am mit durationMin 30, title «Lockerer Lauf 30 Min», detail «30 Min locker, Puls unter 145.»)"), v[0].text);
  assert.deepEqual(v[0].ops[1], { action: "edit", date: shiftIsoDate(MONTAG, 1), slot: "am", durationMin: 30, title: "Lockerer Lauf 30 Min", detail: "30 Min locker, Puls unter 145." });
  const danach = spieleDurch(woche, v[0].ops, MONTAG).find((x) => x.date === shiftIsoDate(MONTAG, 1));
  assert.deepEqual([danach.title, danach.detail, danach.durationMin, danach.sessionTyp, danach.slot], ["Lockerer Lauf 30 Min", "30 Min locker, Puls unter 145.", 30, "z1z2", "am"]);
});

test("Harte Einheiten, der lange Lauf, Abgemachtes, Erledigtes, Rennen und Termine machen keinen Platz", () => {
  const k = kontext(150);
  const ops = [{ action: "set", date: MONTAG, title: "Lockerer Lauf neu", detail: "60 Min locker.", sessionTyp: "z1z2", durationMin: 60 }];
  const fest = [ruhe(0), z(1, "Schwellenlauf", 50, { sessionTyp: "schwelle", arbeitMin: 20 }), z(2, "Lauf mit Anna", 45, { pinned: true }), z(3, "Lockerer Lauf", 40, { outcome: "erledigt" }), z(4, "Volkslauf", 40, { rennen: true }), ruhe(5), ruhe(6)];
  assert.deepEqual(lage(fest, ops, k).v, []);
  // Steht dort nur EINE lockere Einheit, ist sie die lange der Woche: sie wird hoechstens kuerzer.
  const eine = [ruhe(0), z(1, "Schwellenlauf", 45, { sessionTyp: "schwelle", arbeitMin: 20 }), ruhe(2), ruhe(3), ruhe(4), z(5, "Langer Lauf", 80), ruhe(6)];
  const { v } = lage(eine, ops, k);
  assert.deepEqual(v.map((x) => x.text), ["dazu «Langer Lauf» am Sa 10.10. 60 statt 80 Minuten (edit am 2026-10-10 mit durationMin 60, detail «60 Min locker.»)"]);
  const mitTermin = [ruhe(0), z(1, "Lockerer Lauf", 60), z(2, "Lockerer Lauf", 60), ruhe(3), ruhe(4), z(5, "Langer Lauf", 60), ruhe(6)];
  const nachher = spieleDurch(mitTermin, ops, MONTAG);
  const frei = umfangVarianten({ ops, vorher: mitTermin, nachher, heute: MONTAG, sperrt: [{ stufe: "warnung", art: "umfang", text: "x", datum: MONTAG, minuten: 240, hoechstens: 180 }], hauptsport: "laufsport", istFest: (x) => x.date === shiftIsoDate(MONTAG, 1), gehtDurch: () => true });
  assert.ok(frei.length > 0 && frei.every((x) => !/Di 6\.10\./.test(x.text)), "am Tag einer Verabredung bleibt alles");
  const mitAnna = mitTermin.map((x) => (x.date === shiftIsoDate(MONTAG, 1) ? { ...x, title: "Lauf mit Anna", pinned: true } : x));
  const abgemacht = umfangVarianten({ ops, vorher: mitAnna, nachher: spieleDurch(mitAnna, ops, MONTAG), heute: MONTAG, sperrt: [{ stufe: "warnung", art: "umfang", text: "x", datum: MONTAG, minuten: 240, hoechstens: 180 }], hauptsport: "laufsport", gehtDurch: () => true });
  assert.ok(abgemacht.length > 0 && abgemacht.every((x) => !/Anna/.test(x.text)), "Abgemachtes bleibt, auch wenn es reichen wuerde");
});

test("Ist nur eine Sportart zu viel, macht nur diese Platz", () => {
  const k = kontext(100, 200);
  const woche = [ruhe(0), z(1, "Lockerer Lauf", 45), z(2, "Lockere Ausfahrt Rad", 60), z(3, "Lockerer Lauf", 40), ruhe(4), z(5, "Langer Lauf", 50), ruhe(6)];
  const ops = [{ action: "edit", date: shiftIsoDate(MONTAG, 5), durationMin: 70 }];
  const { sperrt, v } = lage(woche, ops, k);
  assert.deepEqual(sperrt.map((b) => b.sport), ["lauf"]);
  assert.ok(v.length > 0);
  for (const x of v) assert.ok(!/Ausfahrt/.test(x.text), x.text);
});

test("Zwei Wochen auf einmal oder daneben ein anderer Konflikt: nichts wird geraten", () => {
  const woche = [z(0, "Lockerer Lauf", 60), ruhe(1), z(2, "Lockerer Lauf", 60), ruhe(3), z(4, "Lockerer Lauf", 60), ruhe(5), ruhe(6)];
  const basis = { ops: [], vorher: woche, nachher: woche, heute: MONTAG, hauptsport: "laufsport", gehtDurch: () => true };
  const umfang = { stufe: "warnung", art: "umfang", text: "x", datum: MONTAG, minuten: 180, hoechstens: 150 };
  assert.equal(umfangVarianten({ ...basis, sperrt: [umfang] }).length, 2);
  assert.deepEqual(umfangVarianten({ ...basis, sperrt: [umfang, { ...umfang, datum: shiftIsoDate(MONTAG, 7) }] }), []);
  assert.deepEqual(umfangVarianten({ ...basis, sperrt: [umfang, { stufe: "warnung", art: "intensitaet", text: "y", datum: MONTAG }] }), []);
  assert.deepEqual(umfangVarianten({ ...basis, sperrt: [] }), []);
  assert.deepEqual(umfangVarianten({ ...basis, sperrt: [umfang], gehtDurch: () => false }), [], "was selbst bricht, wird nicht angeboten");
});

// ── GEGEN DIE DATENBANK ─────────────────────────────────────────────────────

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");
const konten = [];
after(async () => {
  if (konten.length === 0) return;
  const { db } = await import("../db/index.ts");
  const { users } = await import("../db/schema.ts");
  const { inArray } = await import("drizzle-orm");
  await db.delete(users).where(inArray(users.id, konten));
});

/**
 * Vier Wochen mit je 150 Minuten auf dem Rad und zu Fuss, dazu eine ausgeplante naechste Woche zehn Minuten unter
 * ihrer Grenze. Die liegt je Woche 30 Minuten hoeher: am Sonntag ist die naechste Woche die erste, sonst die zweite.
 */
async function volleWoche() {
  const { db } = await import("../db/index.ts");
  const { activities, athleteProfiles, users } = await import("../db/schema.ts");
  const { setPlannedWorkout } = await import("../lib/repo.ts");
  const { todayIsoZurich } = await import("../lib/time.ts");
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `minuten-${id}@test.invalid`, name: "Minuten", createdAt: new Date("2026-01-05T00:00:00Z") });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "einsteiger", birthYear: 1995, coachIntroCompleted: true });
  const laufend = wochenMontag(todayIsoZurich());
  for (let w = 1; w <= 4; w++) {
    for (const [tag, type, durationMin] of [[1, "running", 40], [3, "cycling", 60], [5, "running", 50]]) {
      const d = shiftIsoDate(laufend, -7 * w + tag);
      await db.insert(activities).values({ userId: id, date: d, title: type, type, distanceKm: 8, durationMin, source: "Garmin", externalId: `minuten-${id}-${w}-${tag}`, startedAt: `${d} 07:00:00` });
    }
  }
  const montag = shiftIsoDate(laufend, 7);
  const grenze = 150 + 30 * (bezugsMontag(todayIsoZurich()) === montag ? 1 : 2);
  const T = (i) => shiftIsoDate(montag, i);
  const setze = (i, title, durationMin, mehr = {}) => setPlannedWorkout(id, T(i), { day: "x", title, detail: `${durationMin} Min locker.`, sessionTyp: "z1z2", durationMin, note: "Test", ...mehr });
  await setze(0, "Kraft", 20, { sessionTyp: "kraft", detail: "Ganzkoerper." });
  await setze(1, "Lockerer Lauf", 40);
  await setze(2, "Kraft", 20, { sessionTyp: "kraft", detail: "Ganzkoerper." });
  await setze(3, "Lockere Ausfahrt Rad", grenze - 10 - 135);
  await setze(4, "Ruhetag", 0, { sessionTyp: "ruhe", detail: "Erholen." });
  await setze(5, "Langer Lauf", 55);
  await setze(6, "Ruhetag", 0, { sessionTyp: "ruhe", detail: "Erholen." });
  return { id, grenze, T };
}
const planVon = async (id) => {
  const { getPlannedWorkouts } = await import("../lib/repo.ts");
  return (await getPlannedWorkouts(id)).map((w) => `${w.date} ${w.slot} ${w.title} ${w.durationMin} ${w.detail} ${w.pinned}`).sort();
};
const intervalle = (date) => ({ action: "set", date, title: "VO2max-Intervalle Rad", detail: "8x2 Min hart, dazwischen 2 Min locker.", sessionTyp: "hit", durationMin: 45, arbeitMin: 16 });

test("Der Fall vom 28.12.2026: Intervalle statt Kraft wird mit der richtigen Summe abgelehnt, und jeder genannte Ausweg geht durch", { skip: !LOKAL }, async () => {
  const { executePlanEditTool } = await import("../lib/planEditTool.ts");
  const { id, grenze, T } = await volleWoche();
  const vorher = await planVon(id);
  const nein = await executePlanEditTool(id, { operations: [intervalle(T(0))] });
  assert.match(nein, /^Nichts geändert — so gespeichert würde der Plan eine Grenze brechen/);
  assert.ok(nein.includes(`jetzt ${grenze - 10} Min, mit dieser Änderung ${grenze + 15} Min, höchstens ${grenze} Min`), nein);
  assert.ok(nein.includes(NUR_GERECHNETE));
  assert.match(nein, /\nA\) dazu «[^»]+» .* statt .* → Woche ab \d\d\.\d\d\.: \d+ Min, höchstens \d+ Min/);
  assert.match(nein, /\nB\) «VO2max-Intervalle Rad» .* aber 35 statt 45 Minuten → Woche ab /);
  assert.deepEqual(await planVon(id), vorher);

  // Er waehlt einen davon: die Aufrufe, die im Ausweg stehen, gehen ohne Rueckfrage durch.
  const zusatz = [...nein.matchAll(/\((edit|clear) am (\d{4}-\d\d-\d\d)(?: mit durationMin (\d+), detail «([^»]+)»)?\)/g)].map((m) => ({ action: m[1], date: m[2], ...(m[3] ? { durationMin: Number(m[3]), detail: m[4] } : {}) }));
  const zeileA = nein.split("\n").find((x) => x.startsWith("A)"));
  const ausA = zusatz.filter((o) => zeileA.includes(`${o.action} am ${o.date}`));
  const genannt = Number(/→ Woche ab \S+ (\d+) Min/.exec(zeileA)[1]);
  const ja = await executePlanEditTool(id, { operations: [intervalle(T(0)), ...ausA] });
  assert.match(ja, /^Direkt im Trainingsplan geändert/, ja);
  assert.ok(genannt <= grenze + UMFANG_SPIEL_MIN);
  assert.ok(ja.includes(`Gerechnet: Woche ab ${T(0).slice(8)}.${T(0).slice(5, 7)}.: ${genannt} Min, höchstens ${grenze} Min`), "nach dem Speichern steht dieselbe Summe da");
  const { getPlannedWorkoutsByDate } = await import("../lib/repo.ts");
  for (const o of ausA) {
    const [w] = await getPlannedWorkoutsByDate(id, o.date);
    assert.equal(w.durationMin, o.durationMin);
    assert.match(w.detail, new RegExp(`^${o.durationMin} Min locker`), "der Text macht die neue Dauer mit");
  }
});

test("nurPruefen rechnet und schreibt nichts, auch nicht, wenn es durchginge", { skip: !LOKAL }, async () => {
  const { executePlanEditTool } = await import("../lib/planEditTool.ts");
  const { id, grenze, T } = await volleWoche();
  const vorher = await planVon(id);
  const probe = async (operations, mehr = {}) => {
    const text = await executePlanEditTool(id, { operations, nurPruefen: true, ...mehr });
    assert.match(text, /^Nichts geändert, nur durchgerechnet/, text);
    assert.deepEqual(await planVon(id), vorher);
    return text;
  };
  const geht = await probe([{ action: "edit", date: T(1), durationMin: 30 }]);
  assert.ok(geht.includes(`jetzt ${grenze - 10} Min, mit dieser Änderung ${grenze - 20} Min, höchstens ${grenze} Min`), geht);
  assert.match(geht, /Das geht so\. Biete es ihm mit diesen Zahlen an/);
  // Ein paar Minuten zu viel gehen auf seinen Wunsch durch. Von sich aus bietet der Coach sie nicht an.
  const knapp = await probe([{ action: "edit", date: T(1), durationMin: 58 }]);
  assert.ok(knapp.includes(`mit dieser Änderung ${grenze + 8} Min, höchstens ${grenze} Min`), knapp);
  assert.match(knapp, /Das sind 8 Min mehr als das Höchste\. Biete es ihm 8 Min kürzer an, dann passt es genau\./);
  assert.doesNotMatch(knapp, /Das geht so|geht es durch/);
  const nicht = await probe([intervalle(T(0))]);
  assert.ok(nicht.includes(`mit dieser Änderung ${grenze + 15} Min, höchstens ${grenze} Min`), nicht);
  assert.match(nicht, /So nimmt es das Werkzeug nicht an:[\s\S]*Durchgerechnet und möglich:\nA\) /);
  assert.match(await probe([{ action: "edit", date: T(1), durationMin: 30 }], { nurPruefen: "true" }), /Das geht so/, "auch als Text");
  // Eine Operation, die nichts trifft, steht da: sonst gaelte die alte Summe fuer den neuen Vorschlag.
  const daneben = await probe([{ action: "clear", date: T(6), slot: "pm" }]);
  assert.match(daneben, /Ohne Wirkung blieb: clear am/);
  assert.ok(daneben.includes(`So steht es jetzt, ohne diese Änderung: Woche ab ${T(0).slice(8)}.${T(0).slice(5, 7)}.: ${grenze - 10} Min, höchstens ${grenze} Min`), daneben);
  assert.doesNotMatch(daneben, /Das geht so/);
  // Worauf die Grenze beruht, steht in jeder Antwort genau einmal.
  for (const t of [geht, knapp, nicht, daneben]) assert.equal(t.split("Worauf die Grenze beruht").length, 2, t);
});

test("Wie viel darf ich höchstens? Eine leere Liste zeigt, was diese und die naechste Woche tragen duerfen und warum", { skip: !LOKAL }, async () => {
  const { executePlanEditTool } = await import("../lib/planEditTool.ts");
  const { id, grenze, T } = await volleWoche();
  const vorher = await planVon(id);
  // In der Gespraechsprobe schickte das Modell die leere Liste fast immer ohne nurPruefen.
  for (const eingabe of [{ operations: [] }, { operations: "[]" }, { operations: [], nurPruefen: true }, { nurPruefen: true }]) {
    const t = await executePlanEditTool(id, eingabe);
    assert.match(t, /^Nichts geändert, nur durchgerechnet\.\nSo steht es jetzt: Woche ab /, JSON.stringify(eingabe));
    assert.ok(t.includes(`Woche ab ${T(0).slice(8)}.${T(0).slice(5, 7)}.: ${grenze - 10} Min, höchstens ${grenze} Min`), t);
    // Die laufende Woche ist hier nicht ausgeplant, und trotzdem steht da, was sie hoechstens tragen darf.
    const jetzt = shiftIsoDate(T(0), -7);
    assert.match(t, new RegExp(`So steht es jetzt: Woche ab ${jetzt.slice(8)}\\.${jetzt.slice(5, 7)}\\.: [^.]*höchstens \\d+ Min`));
    // Am Sonntag haengen die zwei Wochen an verschiedenen Schnitten, dann steht die Woche davor.
    assert.match(t, /Worauf die Grenze beruht, in Minuten je Woche: (?:Woche ab \d\d\.\d\d\.: )?der Schnitt seiner letzten normalen Wochen, 150 \(.*\), dazu je Woche höchstens \+30 Min.*\. Fragt er danach, sagst du genau das/);
    assert.ok(t.endsWith(NUR_GERECHNETE));
    assert.doesNotMatch(t, /Ohne Wirkung|Das geht so|mit dieser Änderung/);
  }
  // Unlesbar ist nicht leer: wer etwas aendern wollte, erfaehrt, dass nichts ankam.
  for (const eingabe of [{ operations: "verschieb den Lauf" }, { operations: ["x"], nurPruefen: true }, {}]) assert.equal(await executePlanEditTool(id, eingabe), "Keine Operationen angegeben — nichts unternommen.", JSON.stringify(eingabe));
  assert.deepEqual(await planVon(id), vorher);
});

test("Eine ungefragte Nachricht behaelt nurPruefen: aus der Rechnung wird kein Schreibzugriff", { skip: !LOKAL }, async () => {
  const { begrenzeProaktivePlanAenderung } = await import("../lib/massnahmeHorizont.ts");
  const { executePlanEditTool } = await import("../lib/planEditTool.ts");
  const { todayIsoZurich } = await import("../lib/time.ts");
  const { id, T } = await volleWoche();
  const vorher = await planVon(id);
  const { input, abgelehnt } = begrenzeProaktivePlanAenderung({ operations: [{ action: "edit", date: T(1), durationMin: 30 }], nurPruefen: true }, todayIsoZurich());
  assert.deepEqual([input.nurPruefen, input.operations.length, abgelehnt], [true, 1, []]);
  assert.match(await executePlanEditTool(id, input), /nur durchgerechnet/);
  assert.deepEqual(await planVon(id), vorher);
  assert.equal("nurPruefen" in begrenzeProaktivePlanAenderung({ operations: [{ action: "edit", date: T(1), durationMin: 30 }] }, todayIsoZurich()).input, false);
  assert.equal(begrenzeProaktivePlanAenderung({ operations: [] }, todayIsoZurich()).input.nurPruefen, true, "eine leere Liste fragt nur nach dem Stand");
});

test("Die fertige Antwort: eine erfundene Summe faellt auf, die gerechnete und die aus dem Werkzeug nicht, auch von sich aus", { skip: !LOKAL }, async () => {
  const { pruefeAussagen, umfangStandFuer } = await import("../lib/aussagenPruefung.ts");
  const { proaktiveWerkzeugRunde } = await import("../lib/proaktivRunde.ts");
  const { id, grenze, T } = await volleWoche();
  const summe = grenze - 10;
  const { wochen, grundlage } = await umfangStandFuer(id);
  const w = wochen.find((x) => x.montag === T(0));
  assert.ok(grundlage.includes(150), "der Schnitt hinter der Grenze gehoert dazu");
  assert.deepEqual(w.grenzen.slice(0, 1), [grenze]);
  assert.match(w.text, new RegExp(`: ${summe} Min, höchstens ${grenze} Min`));
  assert.ok(w.summen.includes(summe));

  const umfang = async (text, werkzeuge = []) => ((await pruefeAussagen(id, text, "", werkzeuge)) ?? []).filter((f) => f.art === "umfang");
  const falsch = "Die Woche liegt damit nächste Woche bei 171 Minuten.";
  assert.deepEqual(await umfang(`Nächste Woche liegt die Woche bei ${summe} Minuten.`), []);
  assert.equal((await umfang(falsch)).length, 1);
  assert.deepEqual(await umfang(falsch, [{ name: "get_plan_probe", text: "Nichts geändert, nur durchgerechnet. Mit dieser Änderung 171 Min." }]), []);

  // Von sich aus: ohne Werkzeug wird einmal neu geschrieben, mit der Rechnung eines Werkzeugs nicht.
  const lauf = async (mitWerkzeug) => {
    let n = 0;
    const r = await proaktiveWerkzeugRunde({
      userId: id, label: "test", model: "m", maxTokens: 500, system: "s", messages: [{ role: "user", content: "schreib" }],
      frageTor: async (text) => ({ text, gestrichen: [] }),
      hinweisTor: async (text) => ({ text }),
      dispatch: async () => "Nichts geändert, nur durchgerechnet. Mit dieser Änderung 171 Min.",
      aufruf: async () => {
        n++;
        const content = mitWerkzeug && n === 1 ? [{ type: "tool_use", id: "t1", name: "edit_planned_workouts", input: { operations: [], nurPruefen: true } }] : [{ type: "text", text: `Guten Morgen, heute ist der lockere Lauf dran. ${falsch}` }];
        return { content, stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 }, model: "m" };
      },
    });
    return { aufrufe: n, text: r.text };
  };
  const ohne = await lauf(false);
  assert.equal(ohne.aufrufe, 2, "einmal neu");
  assert.doesNotMatch(ohne.text, /171/, "bleibt sie stehen, faellt der Satz weg");
  assert.match(ohne.text, /lockere Lauf/);
  const mit = await lauf(true);
  assert.equal(mit.aufrufe, 2, "Werkzeug und Abschluss, kein dritter Aufruf");
  assert.match(mit.text, /171/);
});

test("Eine Rechnung zaehlt im Zug als Nachsehen, nicht als Planaenderung", async () => {
  const { nameImZug } = await import("../lib/coachTools.ts");
  const { planNachfassGrund, PLAN_WERKZEUGE } = await import("../lib/engines/planAbsicht.ts");
  const probe = nameImZug({ name: "edit_planned_workouts", input: { nurPruefen: true, operations: [] } });
  assert.match(probe, /^get_/);
  assert.ok(!PLAN_WERKZEUGE.includes(probe));
  assert.equal(nameImZug({ name: "edit_planned_workouts", input: { operations: [] } }), probe, "eine leere Liste aendert nichts");
  assert.equal(nameImZug({ name: "edit_planned_workouts", input: { operations: [{ action: "clear", date: MONTAG }] } }), "edit_planned_workouts");
  assert.equal(nameImZug({ name: "get_weather", input: { nurPruefen: true } }), "get_weather");
  const antwort = "Erledigt, ich habe den Lauf am Dienstag auf 30 Minuten gekürzt.";
  const grund = (name) => planNachfassGrund({ absicht: { erkannt: false }, antwortText: antwort, gelaufeneWerkzeuge: [name] });
  assert.deepEqual([grund(probe), grund("edit_planned_workouts")], ["behauptet", null], "wer nur gerechnet hat, darf keine Aenderung melden");
});

test("Der Text der Ablehnung: Rechnung, Auswege und woher die Zahlen kommen, auch wenn der Coach von sich aus aendert", () => {
  const e = { sperrt: [{ stufe: "warnung", art: "umfang", text: "Woche zu voll.", datum: MONTAG }], genannt: [] };
  const minuten = { gerechnet: ["Woche ab 05.10.: 195 Min, höchstens 180 Min"], nur: NUR_GERECHNETE };
  for (const ungefragt of [false, true]) {
    const t = ablehnungsText(e, ["dazu fällt «Lauf» weg"], ungefragt, minuten);
    assert.match(t, /^Nichts geändert[\s\S]*\nGerechnet: Woche ab 05\.10\.: 195 Min, höchstens 180 Min\.\nDurchgerechnet und möglich:\nA\) dazu fällt «Lauf» weg/);
    assert.ok(t.endsWith(NUR_GERECHNETE));
  }
  assert.ok(!ablehnungsText(e, [], false).includes("Gerechnet"), "ohne Umfang bleibt der Text, wie er war");
  const regel = { stufe: "warnung", art: "struktur", text: "Montags nie.", datum: MONTAG, festeRegel: true };
  const probe = rechnungsText({ gerechnet: ["Woche ab 05.10.: 160 Min, höchstens 180 Min"], e: { sperrt: [], genannt: [] }, regeln: [regel], vorschlaege: [], ohneWirkung: [], nur: NUR_GERECHNETE });
  assert.match(probe, /So nimmt es das Werkzeug nicht an:[\s\S]*Montags nie\.[\s\S]*Biete es ihm so nicht an/, "eine feste Regel haelt auch den Vorschlag auf");
});

test("Bei einem Paar am selben Tag sagt der Ausweg, welche Haelfte gemeint ist", () => {
  const k = kontext(150);
  const woche = [ruhe(0), z(1, "Lockerer Lauf", 45, { slot: "am" }), z(1, "Kraft", 30, { slot: "pm", sessionTyp: "kraft" }), ruhe(2), z(3, "Lockerer Lauf", 40), ruhe(4), z(5, "Langer Lauf", 50), ruhe(6)];
  const { v } = lage(woche, [{ action: "set", date: MONTAG, title: "Lauf neu", detail: "60 Min locker.", sessionTyp: "z1z2", durationMin: 60 }], k);
  assert.match(v[0].text, /edit am 2026-10-06, slot am mit durationMin 30/);
  assert.ok(v[0].ops.some((o) => o.action === "edit" && o.slot === "am"));
});
