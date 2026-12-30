// Der Wochenumfang aus dem Ist (lib/wochenumfang.ts).
//
// Geplant wird nie mehr als der reale Schnitt seiner letzten normalen Wochen plus
// 10 % je Woche (unter vier Stunden plus 30 Minuten je Woche), und eine
// Entlastungswoche liegt 30 bis 35 % darunter — auch eine, die nur so heisst.
//
// Alle Daten erfunden. Heute ist Mittwoch, 07.10.2026; die laufende Woche beginnt am
// Montag, 05.10., die vier Wochen davor ab dem 07.09.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ENTLASTUNG_HOECHSTENS,
  UMFANG_SPIEL_MIN,
  aufzeichnungsTage,
  bezugsMontag,
  erlaubteMinuten,
  grenzeFuer,
  nenntEntlastung,
  schritteBis,
  umfangAuftrag,
  umfangsVerstoesse,
  vergangeneMinutenJeTag,
  wochenMinuten,
  wochenSchnitt,
} from "../lib/wochenumfang.ts";

const HEUTE = "2026-10-07";
const MO = "2026-10-05";
const DI = "2026-10-06";
const MO2 = "2026-10-12";
const MO3 = "2026-10-19";
const VORWOCHEN = ["2026-09-07", "2026-09-14", "2026-09-21", "2026-09-28"];
const tage = (montag) => Array.from({ length: 7 }, (_, i) => new Date(Date.parse(`${montag}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10));

/** Eine Woche Aufzeichnung: je Tag eine Einheit mit `min` Minuten (0 = nichts). */
const aufzeichnung = (montag, minProTag, extra = {}) => tage(montag).flatMap((d, i) => (minProTag[i] ? [{ date: d, type: "running", title: "Lauf", durationMin: minProTag[i], ...extra }] : []));
/** Ein Plan ab heute bis zum Sonntag einer Woche: je Tag eine Zeile. */
const plan = (montag, minProTag, typ = "z1z2") => tage(montag).map((d, i) => ({ date: d, title: minProTag[i] ? "Lockerer Dauerlauf" : "Ruhetag", sessionTyp: minProTag[i] ? typ : "ruhe", durationMin: minProTag[i] }));

const schnittAus = (wochenMin) => {
  const einheiten = VORWOCHEN.flatMap((m, i) => aufzeichnung(m, [wochenMin[i], 0, 0, 0, 0, 0, 0]));
  return wochenSchnitt(vergangeneMinutenJeTag(einheiten, [], HEUTE), HEUTE);
};
const kontext = (wochenMin, extra = {}) => {
  const einheiten = VORWOCHEN.flatMap((m, i) => aufzeichnung(m, [wochenMin[i], 0, 0, 0, 0, 0, 0]));
  const proTag = vergangeneMinutenJeTag([...einheiten, ...(extra.dieseWoche ?? [])], extra.vergangen ?? [], HEUTE);
  return { heute: HEUTE, schnitt: wochenSchnitt(proTag, HEUTE), vergangenProTag: proTag, ...extra };
};

test("Der Schnitt: vier ganze Wochen vor der laufenden, Wochen ohne Training zaehlen nicht", () => {
  const s = schnittAus([300, 320, 280, 300]);
  assert.equal(s.minuten, 300);
  assert.deepEqual(s.wochen.map((w) => w.montag), VORWOCHEN);
  assert.equal(s.mitDaten, 4);
  // Ferien: zwei leere Wochen ziehen den Schnitt nicht herunter.
  assert.equal(schnittAus([0, 300, 0, 280]).minuten, 290);
  // Mit nur einer Woche mit Daten gibt es keinen Schnitt.
  assert.equal(schnittAus([0, 0, 0, 280]).minuten, null);
  // Die laufende Woche zaehlt nicht zum Schnitt.
  const einheiten = [...VORWOCHEN.flatMap((m) => aufzeichnung(m, [300, 0, 0, 0, 0, 0, 0])), ...aufzeichnung(MO, [600, 0, 0, 0, 0, 0, 0])];
  assert.equal(wochenSchnitt(vergangeneMinutenJeTag(einheiten, [], HEUTE), HEUTE).minuten, 300);
});

test("Gezaehlt wird Training: Stretching und Spaziergang nicht, ein fester Termin ohne Uhr schon", () => {
  const einheiten = [
    { date: "2026-09-29", type: "running", title: "Lauf", durationMin: 60 },
    { date: "2026-09-29", type: "flexibility", title: "Stretching", durationMin: 30 },
    { date: "2026-09-30", type: "walking", title: "Spaziergang", durationMin: 45 },
  ];
  const vergangen = [
    // Fussball ohne Aufzeichnung: zaehlt mit der geplanten Dauer.
    { date: "2026-10-01", title: "Fussballtraining (fix)", sessionTyp: "fix", durationMin: 90 },
    // Aufgezeichnet: nicht doppelt.
    { date: "2026-10-02", title: "Matchli (fix)", sessionTyp: "fix", durationMin: 90 },
    // Ausgefallen: zaehlt nicht.
    { date: "2026-10-03", title: "Fussballtraining (fix)", sessionTyp: "fix", durationMin: 90, outcome: "ausgefallen" },
    // Eine gewoehnliche Planzeile ohne Aufzeichnung: nicht trainiert.
    { date: "2026-10-03", title: "Lockerer Dauerlauf", sessionTyp: "z1z2", durationMin: 50 },
  ];
  const mitSpiel = [...einheiten, { date: "2026-10-02", type: "soccer", title: "Fussball", durationMin: 95 }];
  const proTag = vergangeneMinutenJeTag(mitSpiel, vergangen, HEUTE);
  assert.equal(proTag.get("2026-09-29"), 60);
  assert.equal(proTag.get("2026-09-30") ?? 0, 0);
  assert.equal(proTag.get("2026-10-01"), 90);
  assert.equal(proTag.get("2026-10-02"), 95);
  assert.equal(proTag.get("2026-10-03") ?? 0, 0);
});

test("Die Rampe: +10 % je Woche ab vier Stunden, darunter +30 Minuten", () => {
  assert.equal(schritteBis(MO, HEUTE), 1, "die laufende Woche ist der erste Schritt");
  assert.equal(schritteBis(MO2, HEUTE), 2);
  assert.equal(schritteBis(MO3, HEUTE), 3);
  assert.equal(erlaubteMinuten(300, 1), 330);
  assert.equal(erlaubteMinuten(300, 2), 363);
  assert.equal(erlaubteMinuten(200, 1), 230);
  assert.equal(erlaubteMinuten(200, 2), 260);
});

test("Zu viel: die Woche liegt ueber der Rampe — ein Verstoss fuer den zweiten Versuch", () => {
  const k = kontext([300, 300, 300, 300]);
  // Naechste Woche: hoechstens 363.
  const gut = umfangsVerstoesse(plan(MO2, [60, 60, 0, 60, 60, 0, 120]), k);
  assert.deepEqual(gut, []);
  const zuViel = umfangsVerstoesse(plan(MO2, [90, 90, 0, 90, 60, 0, 150]), k);
  assert.equal(zuViel.length, 1);
  assert.equal(zuViel[0].art, "zuViel");
  assert.equal(zuViel[0].geplant, 480);
  assert.equal(zuViel[0].grenze, 363);
  assert.equal(zuViel[0].hart, true);
  assert.match(zuViel[0].text, /Woche ab 12\.10\.: 480 Min geplant — hoechstens 363 Min \(realer Schnitt seiner letzten normalen Wochen 300 Min, \+10 % je Woche\)/);
  // Das Spiel: knapp darueber ist kein Verstoss.
  assert.deepEqual(umfangsVerstoesse(plan(MO2, [60, 60, 0, 60, 60, 0, 120 + 363 - 360 + UMFANG_SPIEL_MIN]), k), []);
  // Unter vier Stunden: +30 Min je Woche.
  const klein = umfangsVerstoesse(plan(MO2, [60, 0, 60, 0, 60, 0, 120]), kontext([200, 200, 200, 200]));
  assert.equal(klein.length, 1);
  assert.match(klein[0].text, /hoechstens 260 Min \(realer Schnitt seiner letzten normalen Wochen 200 Min, \+30 Min je Woche\)/);
});

test("Die laufende Woche: vor heute zaehlt, was trainiert wurde, ab heute der Plan", () => {
  const dieseWoche = aufzeichnung(MO, [120, 120, 0, 0, 0, 0, 0]);
  const k = kontext([300, 300, 300, 300], { dieseWoche });
  // Mo 120 + Di 120 aufgezeichnet, ab Mi geplant 0+0+60+0+60 = 120 -> 360 > 330 + 10.
  const zeilen = plan(MO, [0, 0, 0, 0, 60, 0, 60]).filter((z) => z.date >= HEUTE);
  assert.equal(wochenMinuten(zeilen, k, MO), 360);
  assert.equal(umfangsVerstoesse(zeilen, k)[0]?.art, "zuViel");
  // Vergangene Planzeilen der laufenden Woche zaehlen nicht ein zweites Mal.
  const mitVergangenen = [...plan(MO, [90, 90, 0, 0, 0, 0, 0]).filter((z) => z.date < HEUTE), ...zeilen];
  assert.equal(wochenMinuten(mitVergangenen, k, MO), 360);
  // Eine Woche, die nicht ab heute ganz geplant ist, wird nicht geprueft.
  assert.equal(wochenMinuten(zeilen.filter((z) => z.date !== "2026-10-09"), k, MO), null);
});

test("Entlastung: 30–35 % unter dem Schnitt — ob der Zyklus sie setzt oder der Plan sie so nennt", () => {
  const zyklus = kontext([300, 300, 300, 300], { entlastungAm: (m) => m === MO2 });
  // 200 Min = 67 %: richtig.
  assert.deepEqual(umfangsVerstoesse(plan(MO2, [40, 40, 0, 40, 40, 0, 40]), zyklus), []);
  // 300 Min: keine Entlastung — ein Verstoss.
  const keine = umfangsVerstoesse(plan(MO2, [60, 60, 0, 60, 60, 0, 60]), zyklus);
  assert.equal(keine.length, 1);
  assert.equal(keine[0].art, "keineEntlastung");
  assert.equal(keine[0].grenze, Math.round(300 * ENTLASTUNG_HOECHSTENS));
  assert.match(keine[0].text, /Entlastungswoche des Zyklus\): 300 Min geplant — eine Entlastungswoche liegt 30–35 % unter dem realen Schnitt von 300 Min, also bei 195–210 Min/);
  // Zu viel weggenommen (unter 55 %): ein Hinweis, kein Verstoss fuer den zweiten Versuch.
  const zuWenig = umfangsVerstoesse(plan(MO2, [30, 0, 0, 30, 0, 0, 60]), zyklus);
  assert.equal(zuWenig[0].art, "zuWenigEntlastung");
  assert.equal(zuWenig[0].hart, false);
  // Nur so genannt: dieselbe Pruefung.
  const benannt = umfangsVerstoesse(plan(MO2, [60, 60, 0, 60, 60, 0, 60]), kontext([300, 300, 300, 300]), MO2);
  assert.equal(benannt[0].art, "keineEntlastung");
  assert.match(benannt[0].text, /der Plan nennt sie Entlastung/);
  assert.ok(nenntEntlastung("Regenerationswoche nach dem Block"));
  assert.ok(nenntEntlastung("Entlastung (Deload)"));
  assert.ok(nenntEntlastung("Woche 4: Deload"));
  assert.equal(nenntEntlastung("Aufbau Woche 2"), false);
  // Nur erwaehnt, nicht gemeint: eine andere Woche (Pruefer-Befund 16.11.2026).
  assert.equal(nenntEntlastung("Aufbauwoche (nach der Entlastung)"), false);
  assert.equal(nenntEntlastung("Block 2, danach Deload"), false);
  assert.equal(nenntEntlastung("Blockwoche (Konsolidierung nach Test)"), false);
});

test("Ohne Schnitt, in Lager und Rennserie, ohne Plan: kein Befund", () => {
  assert.deepEqual(umfangsVerstoesse(plan(MO2, [200, 200, 200, 200, 200, 200, 200]), kontext([0, 0, 0, 300])), []);
  assert.deepEqual(umfangsVerstoesse(plan(MO2, [200, 200, 200, 200, 200, 200, 200]), kontext([300, 300, 300, 300], { ausgenommenAm: (m) => m === MO2 })), []);
  assert.deepEqual(umfangsVerstoesse([], kontext([300, 300, 300, 300])), []);
});

test("Der Auftrag nennt Schnitt, Grenze je Woche und die Entlastung", () => {
  const k = kontext([300, 300, 300, 300], { entlastungAm: (m) => m === MO3 });
  const text = umfangAuftrag(k, MO2, "2026-10-25", 8);
  assert.match(text, /## Wochenumfang \(gerechnet\)/);
  assert.match(text, /Realer Schnitt seiner letzten normalen Wochen: 300 Min je Woche/);
  assert.match(text, /Woche ab 12\.10\.: hoechstens 363 Min/);
  assert.match(text, /Woche ab 19\.10\.: Entlastungswoche — 195–210 Min/);
  assert.match(text, /Das Wochenziel von 8 h ist die Zielgroesse: bis dorthin steigt der Umfang Schritt fuer Schritt, darueber nicht/);
  // In der laufenden Woche: was schon trainiert ist, und was bleibt.
  const laufend = umfangAuftrag(kontext([300, 300, 300, 300], { dieseWoche: aufzeichnung(MO, [100, 60, 0, 0, 0, 0, 0]) }), MO, "2026-10-11");
  assert.match(laufend, /Woche ab 05\.10\.: hoechstens 330 Min, davon schon trainiert 160 Min — fuer den Rest der Woche bleiben hoechstens 170 Min/);
  assert.equal(umfangAuftrag(kontext([0, 0, 0, 300]), MO2, "2026-10-25"), "", "ohne Schnitt kein Auftrag");
});

test("Ueber der Grenze mit dem, was schon trainiert ist: der Rest der Woche bleibt bei Ruhe und Terminen", () => {
  // Heute Mittwoch: Mo und Di zusammen schon 400 Min (Grenze der laufenden Woche: 330).
  // Bis zum 16.11.2026 galt die Woche dann als erledigt, und der Rest war unbegrenzt.
  const dieseWoche = aufzeichnung(MO, [200, 200, 0, 0, 0, 0, 0]);
  const k = kontext([300, 300, 300, 300], { dieseWoche });
  const rest = plan(MO, [0, 0, 40, 0, 40, 0, 40]).filter((z) => z.date >= HEUTE);
  assert.equal(wochenMinuten(rest, k, MO), 520);
  const v = umfangsVerstoesse(rest, k);
  assert.equal(v[0]?.art, "zuViel");
  assert.equal(v[0]?.hart, true, "die lockeren Einheiten lassen sich streichen");
  assert.match(v[0].text, /Davon sind 400 Min schon trainiert, es bleiben hoechstens 0 Min/);
  // Steht im Rest nur Ruhe und ein fester Termin, kann kein zweiter Versuch etwas aendern.
  const nurTermin = plan(MO, [0, 0, 0, 0, 0, 0, 0])
    .filter((z) => z.date >= HEUTE)
    .map((z) => (z.date === "2026-10-08" ? { ...z, title: "Vereinstraining", sessionTyp: "fix", durationMin: 90 } : z));
  const t = umfangsVerstoesse(nurTermin, k);
  assert.equal(t[0]?.hart, false);
  assert.match(t[0].text, /allein durch das, was feststeht \(400 Min schon trainiert, 90 Min Termine und Vereinbartes\)/);
  // Liegt das Gelaufene darunter und erst der Plan darueber, ist es wie immer ein Verstoss.
  const k2 = kontext([300, 300, 300, 300], { dieseWoche: aufzeichnung(MO, [100, 100, 0, 0, 0, 0, 0]) });
  assert.equal(umfangsVerstoesse(plan(MO, [0, 0, 60, 0, 60, 0, 60]).filter((z) => z.date >= HEUTE), k2)[0]?.art, "zuViel");
  // Dasselbe fuer eine Entlastungswoche.
  const k3 = kontext([300, 300, 300, 300], { dieseWoche, entlastungAm: (m) => m === MO });
  assert.equal(umfangsVerstoesse(rest, k3)[0]?.art, "keineEntlastung");
});

test("Was feststeht, kuerzt kein zweiter Versuch: Termine und Vereinbartes allein ueber der Grenze sind ein Befund, kein Verstoss", () => {
  const k = kontext([200, 200, 200, 200]);
  // Zwei feste Fahrtage zu 150 Min und sonst Ruhe: 300 > 260 — aber nichts laesst sich kuerzen.
  const fahrtage = plan(MO2, [0, 150, 0, 0, 0, 150, 0]).map((z) => (z.durationMin ? { ...z, title: "MX-Training", sessionTyp: "fix" } : z));
  const v = umfangsVerstoesse(fahrtage, k);
  assert.equal(v.length, 1);
  assert.equal(v[0].hart, false);
  // Mit einer lockeren Einheit dazu, die ueber den Rest hinausgeht: hart.
  const mitLauf = fahrtage.map((z) => (z.date === "2026-10-14" ? { ...z, title: "Lockerer Dauerlauf", sessionTyp: "z1z2", durationMin: 60 } : z));
  assert.equal(umfangsVerstoesse(mitLauf, k)[0].hart, true);
  // Vereinbart (Pin) zaehlt wie ein Termin.
  const vereinbart = plan(MO2, [0, 150, 0, 0, 0, 150, 0]).map((z) => (z.durationMin ? { ...z, pinned: true } : z));
  assert.equal(umfangsVerstoesse(vereinbart, k)[0].hart, false);
});

test("Die Bezugswoche: am Sonntag gilt fuer die naechste Woche dieselbe Grenze wie am Montag", () => {
  // Bis zum 16.11.2026 bekam die Wochenplanung am Sonntagabend zwei Rampenschritte auf den
  // alten Schnitt, und derselbe Plan war am Montag "zu viel" (Pruefer-Befund).
  const SO = "2026-10-11";
  assert.equal(bezugsMontag(SO), MO2);
  assert.equal(bezugsMontag(MO2), MO2);
  assert.equal(bezugsMontag(HEUTE), MO);
  const einheiten = [...VORWOCHEN.slice(1).flatMap((m) => aufzeichnung(m, [300, 0, 0, 0, 0, 0, 0])), ...aufzeichnung(MO, [200, 0, 0, 0, 0, 0, 130])];
  const amSonntag = (() => {
    const proTag = vergangeneMinutenJeTag(einheiten, [], SO);
    return { heute: SO, schnitt: wochenSchnitt(proTag, bezugsMontag(SO)), vergangenProTag: proTag };
  })();
  const amMontag = (() => {
    const proTag = vergangeneMinutenJeTag(einheiten, [], MO2);
    return { heute: MO2, schnitt: wochenSchnitt(proTag, bezugsMontag(MO2)), vergangenProTag: proTag };
  })();
  assert.equal(amSonntag.schnitt.minuten, 308, "die laufende Woche (330, mit dem Lauf von heute) zaehlt schon mit");
  assert.equal(grenzeFuer(MO2, amSonntag).grenze, grenzeFuer(MO2, amMontag).grenze);
  assert.equal(grenzeFuer(MO2, amSonntag).grenze, erlaubteMinuten(308, 1));
  // Die laufende Woche am Sonntag haengt weiter am Schnitt davor.
  const mitVor = { ...amSonntag, schnittVor: (m) => wochenSchnitt(amSonntag.vergangenProTag, m) };
  assert.equal(grenzeFuer(MO, mitVor).grenze, erlaubteMinuten(300, 1));
});

test("Bis zum Wochenziel und nicht darueber", () => {
  const ziel = (wochenMin, wochenzielMin) => kontext(wochenMin, { wochenzielMin });
  // Schnitt 400 ueber dem Ziel von 360: keine Rampe mehr.
  assert.deepEqual(grenzeFuer(MO2, ziel([400, 400, 400, 400], 360)), { grenze: 400, schnitt: 400, grund: "ziel" });
  // Schnitt 340 unter dem Ziel: die Rampe endet beim Ziel.
  assert.equal(grenzeFuer(MO, ziel([340, 340, 340, 340], 360)).grenze, 360);
  // Ohne Ziel oder weit darunter: die Rampe.
  assert.equal(grenzeFuer(MO, ziel([300, 300, 300, 300], 600)).grenze, 330);
  assert.equal(grenzeFuer(MO, ziel([300, 300, 300, 300], null)).grenze, 330);
  const v = umfangsVerstoesse(plan(MO2, [90, 90, 0, 90, 90, 0, 90]), ziel([400, 400, 400, 400], 360));
  assert.match(v[0].text, /bis zum Wochenziel von 360 Min und nicht darueber/);
});

test("Im Wiedereinstieg: 60 % des Umfangs vor der Pause, +10 % je Woche — die strengere Grenze gilt", () => {
  const k = kontext([0, 0, 420, 400], { wiedereinstieg: { abMontag: MO2, vorher: 400 } });
  assert.deepEqual(grenzeFuer(MO2, k), { grenze: 240, schnitt: 410, grund: "wiedereinstieg" });
  assert.equal(grenzeFuer(MO3, k).grenze, 264);
  assert.equal(grenzeFuer(MO, k).grund, "rampe", "vor dem Wiedereinstieg gilt die Rampe");
  // Ohne eigenen Schnitt (lange Pause): nur die Grenze des Wiedereinstiegs.
  const lang = kontext([0, 0, 0, 0], { wiedereinstieg: { abMontag: MO2, vorher: 400 } });
  assert.equal(grenzeFuer(MO2, lang).grenze, 240);
  assert.match(umfangAuftrag(lang, MO2, "2026-10-18"), /Woche ab 12\.10\.: hoechstens 240 Min \(Wiedereinstieg\)/);
});

test("Was zum Schnitt zaehlt: nur Wochen mit Aufzeichnung, ohne Entlastungswoche und Lager", () => {
  // Eine Woche ohne Aufzeichnung mit zwei geplanten Krafteinheiten (Sync ausgefallen) zaehlt nicht.
  const einheiten = [...aufzeichnung(VORWOCHEN[0], [400, 0, 0, 0, 0, 0, 0]), ...aufzeichnung(VORWOCHEN[1], [420, 0, 0, 0, 0, 0, 0])];
  const vergangen = [VORWOCHEN[2], VORWOCHEN[3]].flatMap((m) => [
    { date: m, title: "Kraft", sessionTyp: "kraft", durationMin: 130 },
    { date: tage(m)[3], title: "Kraft", sessionTyp: "kraft", durationMin: 130 },
  ]);
  const proTag = vergangeneMinutenJeTag(einheiten, vergangen, HEUTE);
  assert.equal(wochenSchnitt(proTag, HEUTE).minuten, Math.round((400 + 420 + 260 + 260) / 4), "ohne Angabe zaehlt jede Woche mit Minuten");
  const s = wochenSchnitt(proTag, HEUTE, { aufgezeichnet: aufzeichnungsTage(einheiten) });
  assert.equal(s.minuten, 410);
  assert.deepEqual(s.wochen.map((w) => w.zaehlt), [true, true, false, false]);
  assert.deepEqual(s.wochen.map((w) => w.grund), [undefined, undefined, "ohne", "ohne"]);
  // Eine Entlastungswoche des Zyklus zaehlt nicht: sonst laege jede dritte Aufbauwoche darueber.
  const block = [...aufzeichnung(VORWOCHEN[0], [440]), ...aufzeichnung(VORWOCHEN[1], [484]), ...aufzeichnung(VORWOCHEN[2], [280]), ...aufzeichnung(VORWOCHEN[3], [420])];
  const proBlock = vergangeneMinutenJeTag(block, [], HEUTE);
  assert.equal(wochenSchnitt(proBlock, HEUTE, { ausserhalb: (m) => m === VORWOCHEN[2] }).minuten, Math.round((440 + 484 + 420) / 3));
});

test("Ein Termin ist gedeckt, soweit eine Aufzeichnung ihn deckt: Fahrzeit, Spaziergang, fremde Einheit", () => {
  const vergangen = [
    { date: "2026-10-01", title: "MX-Training (4 Motos)", sessionTyp: "fix", durationMin: 150 },
    { date: "2026-10-02", title: "Vereinstraining", sessionTyp: "fix", durationMin: 90 },
    { date: "2026-10-03", title: "Vereinstraining", sessionTyp: "fix", durationMin: 90 },
    { date: "2026-10-04", title: "Kraft (Basis)", sessionTyp: "kraft", durationMin: 30, herkunft: "standard" },
  ];
  const einheiten = [
    // Vier Motos zu 20 Min: der Fahrtag zaehlt trotzdem mit seiner Dauer.
    ...[1, 2, 3, 4].map(() => ({ date: "2026-10-01", type: "motocross", title: "Motocross", durationMin: 20 })),
    // Der Weg zum Training deckt es nicht.
    { date: "2026-10-02", type: "walking", title: "Spaziergang", durationMin: 40 },
    // Ein kurzer Lauf am Morgen deckt das Vereinstraining am Abend nicht.
    { date: "2026-10-03", type: "running", title: "Lauf", durationMin: 40 },
  ];
  const proTag = vergangeneMinutenJeTag(einheiten, vergangen, HEUTE);
  assert.equal(proTag.get("2026-10-01"), 150);
  assert.equal(proTag.get("2026-10-02"), 90);
  assert.equal(proTag.get("2026-10-03"), 130);
  assert.equal(proTag.get("2026-10-04") ?? 0, 0, "ein Platzhalter des Standardplans ist kein Training");
});

test("Geplante Kraft ohne Uhr zaehlt wie ein fester Termin — eine Ausdauereinheit ohne Aufzeichnung nicht", () => {
  const vergangen = [
    { date: "2026-10-01", title: "Athletik: Ganzkörper Eigengewicht", sessionTyp: "kraft", durationMin: 30 },
    { date: "2026-10-02", title: "Krafttraining: Maximalkraft", sessionTyp: "kraft", durationMin: 40 },
    { date: "2026-10-03", title: "Kraft leicht", sessionTyp: "kraft", durationMin: 30, outcome: "ausgefallen" },
    { date: "2026-10-04", title: "Lockerer Dauerlauf", sessionTyp: "z1z2", durationMin: 50 },
  ];
  // Am 02.10. ist die Kraft aufgezeichnet: nicht doppelt.
  const einheiten = [{ date: "2026-10-02", type: "strength_training", title: "Krafttraining", durationMin: 45 }];
  const proTag = vergangeneMinutenJeTag(einheiten, vergangen, HEUTE);
  assert.equal(proTag.get("2026-10-01"), 30, "ohne Uhr: die geplante Dauer");
  assert.equal(proTag.get("2026-10-02"), 45, "aufgezeichnet: die Aufzeichnung");
  assert.equal(proTag.get("2026-10-03") ?? 0, 0, "ausgefallen");
  assert.equal(proTag.get("2026-10-04") ?? 0, 0, "ein Lauf ohne Aufzeichnung ist meist ausgefallen");
});
