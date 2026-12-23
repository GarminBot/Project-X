// /tools: Rechner fuer alle neun Sportarten (15.09.2026).
//
// Zwei Zusagen: (1) jede Sportart bekommt mindestens vier Rechner und die
// Hauptsportart ist vorausgewaehlt; (2) jeder Rechner steht auf einer Stelle
// des Referenzdokuments — die Faktoren hier sind die des Dokuments, nicht
// erfundene.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const w = await import("../lib/werkzeuge.ts");
const { SPORTS } = await import("../lib/framework.ts");

test("jede Sportart hat mindestens vier Rechner, jede Kennung eine Komponente", () => {
  const seite = lies("app/tools/page.tsx");
  for (const s of SPORTS) {
    const ids = w.WERKZEUGE_JE_SPORT[s.id];
    assert.ok(Array.isArray(ids), `${s.id}: kein Eintrag im Katalog`);
    assert.ok(ids.length >= w.MIN_WERKZEUGE_JE_SPORT, `${s.id}: nur ${ids.length} Rechner`);
    assert.equal(new Set(ids).size, ids.length, `${s.id}: doppelte Kennung`);
    for (const id of ids) assert.ok(id in w.WERKZEUGE, `${s.id}: unbekannte Kennung ${id}`);
  }
  // Jede Kennung hat auf der Seite einen Fall — sonst rendert sie nichts.
  for (const id of Object.keys(w.WERKZEUGE)) {
    assert.match(seite, new RegExp(`case "${id}":`), `Seite ohne Fall fuer ${id}`);
  }
  // Der Katalog deckt genau die neun Sportarten ab, nicht mehr und nicht weniger.
  assert.deepEqual(Object.keys(w.WERKZEUGE_JE_SPORT).sort(), SPORTS.map((s) => s.id).sort());
});

test("die Hauptsportart ist vorausgewaehlt, die anderen stehen im Menue", () => {
  const seite = lies("app/tools/page.tsx");
  const menue = lies("components/tools/SportMenu.tsx");
  assert.match(seite, /standard=\{profile\.sport\}/, "das Menue bekommt nicht die Sportart des Athleten als Vorgabe");
  assert.match(seite, /eigene: s\.id === profile\.sport/, "die eigene Sportart ist nicht markiert");
  assert.match(seite, /SPORTS\.map\(/, "das Menue baut nicht alle Sportarten");
  // Alle Saetze bleiben im DOM (hidden), ein Wechsel verliert keine Eingabe.
  assert.match(menue, /hidden=\{s\.id !== aktiv\}/);
  assert.match(menue, /role="tablist"/);
});

test("Feldtest: die Faktoren aus 3.2", () => {
  // Seit dem 23.12.2026 getrennt: Tempo 0.95, Puls 0.98 (vorher 0.98 fuer beides).
  assert.equal(w.LAUF_20MIN_FAKTOR_TEMPO, 0.95);
  assert.equal(w.LAUF_20MIN_FAKTOR_PULS, 0.98);
  assert.equal(w.RAD_20MIN_FAKTOR, 0.95);
  // 30-Minuten-Variante: die letzten 20 Minuten SIND die Schwelle.
  assert.deepEqual(w.laufFeldtest("30", 285, 172), { schwellenpaceSek: 285, lthr: 172, variante: "30" });
  // 20-Minuten-Variante: Tempo mal 0.95 — die Pace wird LANGSAMER (geteilt), der Puls kleiner.
  const t = w.laufFeldtest("20", 285, 172);
  assert.equal(t.schwellenpaceSek, Math.round(285 / 0.95));
  assert.ok(t.schwellenpaceSek > 285, "die 20-Minuten-Pace muss langsamer werden, nicht schneller");
  assert.equal(t.lthr, Math.round(172 * 0.98));
  assert.equal(w.laufFeldtest("20", 285, null).lthr, null);
  assert.equal(w.radFeldtest(300), 285);
  // CSS: 400 m in 7:20, 200 m in 3:30 -> die zweiten 200 m in 230 s.
  const c = w.css(440, 210);
  assert.ok(c && Math.abs(c.mProSek - 200 / 230) < 1e-9);
  assert.ok(Math.abs(c.sekPro100 - 115) < 1e-9);
  assert.equal(w.css(200, 210), null, "400 m schneller als 200 m ist keine Messung");
});

test("Anstieg: Physik mit plausiblen Zahlen, Newton konvergiert", () => {
  // 300 W, 75 kg + 8 kg, 8 % ueber 5 km: rund 20 Minuten, rund 15 km/h, VAM um 1200.
  const a = w.anstieg({ watt: 300, fahrerKg: 75, radKg: 8, steigungPct: 8, laengeKm: 5, untergrund: "strasse" });
  assert.ok(a);
  assert.ok(a.sekunden > 17 * 60 && a.sekunden < 23 * 60, `Zeit ${a.sekunden}`);
  assert.ok(a.kmh > 13 && a.kmh < 18, `Tempo ${a.kmh}`);
  assert.ok(a.vam > 1000 && a.vam < 1400, `VAM ${a.vam}`);
  assert.equal(a.wProKg, 4);
  // Mehr Rollwiderstand (MTB) heisst langsamer, alles andere gleich.
  const m = w.anstieg({ watt: 300, fahrerKg: 75, radKg: 8, steigungPct: 8, laengeKm: 5, untergrund: "mtb" });
  assert.ok(m && m.sekunden > a.sekunden);
  // Im Flachen dominiert der Luftwiderstand: 300 W ergeben nicht 60 km/h.
  const f = w.anstieg({ watt: 300, fahrerKg: 75, radKg: 8, steigungPct: 0, laengeKm: 10, untergrund: "strasse" });
  assert.ok(f && f.kmh > 30 && f.kmh < 45, `flach ${f?.kmh}`);
  assert.equal(w.anstieg({ watt: 0, fahrerKg: 75, radKg: 8, steigungPct: 8, laengeKm: 5, untergrund: "strasse" }), null);
});

test("Session-RPE: Foster, MX-Rennen mit dem 16.4.3-Aufschlag", () => {
  assert.equal(w.sessionRpe({ rpe: 7, minuten: 60 }), 420);
  assert.equal(w.sessionRpe({ rpe: 7, minuten: 60, rennen: true }), Math.round(420 * 1.25));
  assert.equal(w.MX_RENNEN_FAKTOR.min, 1.2);
  assert.equal(w.MX_RENNEN_FAKTOR.max, 1.3);
  assert.equal(w.sessionRpe({ rpe: 11, minuten: 60 }), 0, "RPE ueber 10 zaehlt nicht");
  assert.equal(w.sessionRpeSumme([{ rpe: 8, minuten: 30 }, { rpe: 6, minuten: 30 }]), 420);
});

test("Wochenlast: dieselbe Rechnung wie unter Analyse", () => {
  const gleichmaessig = w.wochenlast([400, 400, 400, 400, 400, 400, 400]);
  assert.equal(gleichmaessig.wochenlast, 2800);
  assert.equal(gleichmaessig.monotonie, null, "ohne Streuung gibt es keine Monotonie-Zahl");
  const rhythmus = w.wochenlast([420, 0, 360, 0, 480, 600, 0]);
  assert.equal(rhythmus.wochenlast, 1860);
  assert.equal(rhythmus.tageMitLast, 4);
  assert.ok(rhythmus.monotonie != null && rhythmus.monotonie < w.MONOTONIE_WARNUNG);
  assert.equal(rhythmus.strain, Math.round(1860 * rhythmus.monotonie));
  // Jeden Tag fast gleich viel -> Monotonie ueber der Schwelle.
  const eintoenig = w.wochenlast([400, 410, 390, 400, 405, 395, 400]);
  assert.ok(eintoenig.monotonie != null && eintoenig.monotonie > w.MONOTONIE_WARNUNG);
  assert.equal(w.MONOTONIE_WARNUNG, 2);
});

test("1RM: Epley und Brzycki, Umkehrung fuer die Bereiche des Dokuments", () => {
  const r = w.einRm(80, 5);
  assert.ok(r);
  assert.ok(Math.abs(r.epley - 80 * (1 + 5 / 30)) < 1e-9);
  assert.ok(Math.abs(r.brzycki - (80 * 36) / 32) < 1e-9);
  assert.deepEqual(w.einRm(80, 1), { epley: 80, brzycki: 80, mittel: 80 });
  assert.equal(w.einRm(80, 11), null, "ueber 10 Wiederholungen laufen die Formeln auseinander");
  assert.equal(w.einRm(0, 5), null);
  // Die Last fuer 5 Wiederholungen aus dem 1RM ist die Umkehrung von Epley.
  assert.ok(Math.abs(w.lastFuerWdh(r.epley, 5) - 80) < 1e-9);
  assert.deepEqual(w.KRAFT_BEREICHE.map((b) => b.wdh), [[3, 6], [6, 8]]);
});

test("Sprints: Abfall ueber die Serie", () => {
  const s = w.sprintserie([4.2, 4.2, 4.2]);
  assert.ok(s && Math.abs(s.abfallPct) < 1e-9, "ohne Abfall null Prozent");
  const t = w.sprintserie([4.0, 4.4, 4.8]);
  assert.ok(t);
  assert.equal(t.beste, 4.0);
  assert.equal(t.letzte, 4.8);
  assert.ok(Math.abs(t.abfallPct - 10) < 1e-9, `${t.abfallPct}`);
  assert.equal(w.sprintserie([4.0, 4.4]), null, "unter drei Sprints ist es keine Serie");
});

test("Hyrox: Splits, Spreizung, Lesart (16.5.1, 16.5.5)", () => {
  const runs = [275, 280, 282, 288, 295, 302, 308, 315];
  const stationen = [250, 185, 280, 270, 260, 135, 310, 390];
  const d = w.hyroxDiagnose(runs, stationen, 330);
  assert.ok(d);
  assert.equal(d.laufenSek, 2345);
  assert.equal(d.stationenSek, 2080);
  assert.equal(d.gesamtSek, 2345 + 2080 + 330);
  assert.equal(d.runSpreizungSek, 40);
  assert.equal(d.schnellsteRun, 1);
  assert.equal(d.langsamsteRun, 8);
  assert.equal(d.groessteStationen[0].name, "Wall Balls");
  assert.equal(w.HYROX_RUN_SPREIZUNG_ZIEL_SEK, 7);
  // Laufen deutlich schwerer als Stationen -> Laufplan; umgekehrt Kraftplan.
  assert.match(w.hyroxDiagnose(runs.map((r) => r + 60), stationen, 330).lesart, /Laufen/);
  // +60 s je Station reicht NICHT (Anteile 45 zu 49 %, unter der 5-Punkte-Schwelle):
  // erst ein deutliches Uebergewicht macht aus dem Plan einen Kraftplan.
  assert.match(w.hyroxDiagnose(runs, stationen.map((s) => s + 60), 330).lesart, /ausgeglichen/);
  assert.match(w.hyroxDiagnose(runs, stationen.map((s) => s + 120), 330).lesart, /Kraftplan/);
  assert.equal(w.hyroxDiagnose(runs.slice(0, 7), stationen, 330), null);
  // Ueber-Renngewicht: 170-180 bei 152 sind +12-18 %.
  const u = w.ueberRenngewicht(175, 152);
  assert.ok(u && u.imKorridor);
  assert.ok(!w.ueberRenngewicht(152, 152).imKorridor);
});

test("Brick (15.4) und Segment-Trend (3.1)", () => {
  const b = w.brickLast(60, 90);
  assert.equal(b.metabolischMin, 150);
  assert.equal(b.mskMin, 60 + 45);
  assert.equal(b.mskMax, 60 + 63);
  assert.deepEqual(w.RAD_MSK_FAKTOR, { min: 0.5, max: 0.7 });
  const s = w.segmentTrend(760, 725, 5);
  assert.ok(s && s.pct < 0 && s.differenzSek === -35);
  assert.ok(Math.abs(s.kmhNeu - (5 / 725) * 3600) < 1e-9);
  assert.equal(w.segmentTrend(0, 725, null), null);
});

test("Energie: dieselbe MET-Tabelle wie der Tagesbedarf", () => {
  assert.equal(w.metFuer("fussball", null), 8);
  assert.equal(w.metFuer("kraft", null), 3.5);
  assert.equal(w.metFuer("zirkel", null), 6);
  assert.equal(w.metFuer("mx", null), 8);
  // Laufen aus dem Tempo (ACSM): 10 km/h sind 10.5 MET (6.5 nennt genau das).
  assert.ok(Math.abs(w.metFuer("laufen", 10) - 10.5) < 0.05);
  // Ohne brauchbares Tempo faellt Laufen auf den Richtwert zurueck.
  assert.equal(w.metFuer("laufen", null), 8.5);
  const e = w.energie(10, 70, 60);
  assert.equal(e.gesamt, 700);
  assert.equal(e.ueberRuhe, 630, "der Ruheumsatz der Stunde wird abgezogen (MET - 1)");
});

test("Zeit-Helfer", () => {
  assert.equal(w.parseZeit("47:30"), 2850);
  assert.equal(w.parseZeit("1:02:00"), 3720);
  assert.equal(w.parseZeit("abc"), null);
  assert.equal(w.fmtZeit(3720), "1:02:00");
  assert.equal(w.fmtZeit(285), "4:45");
  assert.equal(w.parsePace("4:45"), 285);
  assert.equal(w.parsePace("0:30"), null, "unter zwei Minuten je km ist keine Pace");
  assert.equal(w.parseDezimal("72,5"), 72.5);
});
