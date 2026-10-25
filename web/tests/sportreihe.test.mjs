// Sportart-Grenze: eine Watt-Reihe und eine Schwelle gehoeren zu GENAU einer
// Sportart.
//
// Der Vorfall (07.09.2026): auf /analytics standen in der Rad-Leistungsreihe
// 64 Laeufe mit ~310 W (Stryd) "ueber der FTP im roten Bereich", weil der
// Filter nur "hat Watt" fragte. Dieselbe Klasse in lib/execution.ts: der
// Intensitaetsfaktor teilte JEDE Einheit durch die Rad-FTP (Lauf 310 W /
// FTP 180 W = 1.72), und der Oekonomie-Trend mischte W/Schlag aus Laufen
// (2.4) und Rad (1.1) in eine Reihe.
//
// Gespeichert war nichts falsch — avg_watts ist sportneutral. Deshalb sitzt
// die Zusicherung nicht an der Aufnahme, sondern dort, wo eine Reihe oder ein
// Massstab entsteht.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { schwellenleistungFuer, nurSportart, hauptSportBucket } from "../lib/sportreihe.ts";
import { berechneExecution, efTrend, renderEfTrend } from "../lib/execution.ts";

// Erichs echte Lage in Produktion (nur lesend abgefragt): Laufen mit Stryd,
// Rad mit Powermeter, FTP 180, Stryd-CP 373.
const settings = { ftpWatts: 180, strydCpWatts: 373, lthrRun: 160, lthrRide: 153 };
const lauf = { type: "Lauf", title: "Morning Run", durationMin: 55, distanceKm: 9.4, avgHr: 130, avgWatts: 310, normalizedWatts: 310, garminDetail: null };
const laufGarmin = { ...lauf, type: "running" };
const rad = { type: "Rad", title: "Abendradfahrt", durationMin: 95, distanceKm: 35, avgHr: 127, avgWatts: 120, normalizedWatts: 143, garminDetail: null };
const radGarmin = { ...rad, type: "cycling" };

test("Sportart-Grenze fuer Watt-Reihen und Schwellen", async (t) => {
  await t.test("die Rad-Reihe enthaelt keinen einzigen Lauf — der gemeldete Fall", () => {
    const alle = [lauf, rad, laufGarmin, radGarmin, { ...lauf, title: "Wildegg Hits" }, { ...rad, type: "road_biking" }, { ...rad, type: "E-Bike", avgWatts: 168, normalizedWatts: null }];
    const reihe = nurSportart(alle, "ride").filter((a) => (a.normalizedWatts ?? a.avgWatts) != null);
    assert.equal(reihe.length, 4);
    assert.ok(reihe.every((a) => !/lauf|run/i.test(a.type)), "ein Lauf in der Rad-Reihe: " + reihe.map((a) => a.type).join(","));
    assert.ok(reihe.some((a) => a.type === "E-Bike"), "E-Bike ist Rad (ob die Watt zaehlen, entscheidet deviceWatts, nicht die Reihe)");
    const laeufe = nurSportart(alle, "run");
    assert.equal(laeufe.length, 3);
    assert.ok(laeufe.every((a) => /lauf|run/i.test(a.type)));
  });

  await t.test("die Schwelle folgt der Sportart der Einheit, nicht dem Athleten", () => {
    assert.deepEqual(schwellenleistungFuer("Lauf", settings), { watt: 373, feld: "strydCpWatts", sport: "run" });
    assert.deepEqual(schwellenleistungFuer("running", settings), { watt: 373, feld: "strydCpWatts", sport: "run" });
    assert.deepEqual(schwellenleistungFuer("cycling", settings), { watt: 180, feld: "ftpWatts", sport: "ride" });
    assert.deepEqual(schwellenleistungFuer("Rad", settings), { watt: 180, feld: "ftpWatts", sport: "ride" });
    // Ohne Laufleistungsmesser gibt es fuer den Lauf KEINE Schwelle — nicht
    // die Rad-FTP als Ersatz.
    assert.deepEqual(schwellenleistungFuer("Lauf", { ftpWatts: 180 }), { watt: null, feld: "strydCpWatts", sport: "run" });
    // Kraft, Schwimmen, Fussball: keine Watt-Schwelle, egal was gesetzt ist.
    assert.equal(schwellenleistungFuer("Kraft", settings).watt, null);
    assert.equal(schwellenleistungFuer("Schwimmen", settings).watt, null);
    assert.equal(schwellenleistungFuer("Fussball", settings).feld, null);
    assert.equal(schwellenleistungFuer("Rad", null).watt, null);
  });

  await t.test("IF eines Laufs gegen die Stryd-CP, nicht gegen die Rad-FTP", () => {
    const l = berechneExecution(lauf, settings);
    assert.equal(l.intensityFactor, 0.83, "310/373");
    assert.ok(!l.hinweise.some((h) => /harte Einheit/.test(h)), "ein lockerer Lauf ist keine harte Einheit: " + l.hinweise.join(" | "));
    const r = berechneExecution(rad, settings);
    assert.equal(r.intensityFactor, 0.79, "143/180");
    // Vorher: 310/180 = 1.72 und der Hinweis "172 % der Schwellenleistung".
    const ohneStryd = berechneExecution(lauf, { ftpWatts: 180 });
    assert.equal(ohneStryd.intensityFactor, null, "ohne Laufschwelle keine Zahl statt einer gegen den falschen Massstab");
    // VI und EF haengen nicht an der Schwelle und bleiben.
    assert.equal(ohneStryd.variabilityIndex, 1);
    assert.equal(ohneStryd.efBasis, "watt");
  });

  await t.test("der Oekonomie-Trend laeuft ueber genau eine Sportart", () => {
    // Sechs Laeufe mit steigender Oekonomie, dazu sechs Radfahrten mit
    // FALLENDER — zusammen ergaebe das je nach Mischung irgendetwas.
    const e = (date, sport, ef) => ({ date, sport, efficiencyFactor: ef, efBasis: "watt", lockereEinheit: true });
    const laeufe = ["07-01", "07-08", "07-15", "08-01", "08-08", "08-15"].map((d, i) => e(`2026-${d}`, "run", 2.3 + i * 0.03));
    const raeder = ["07-03", "07-10", "07-17", "08-03", "08-10", "08-17"].map((d, i) => e(`2026-${d}`, "ride", 1.2 - i * 0.03));
    const gemischt = [...laeufe, ...raeder];
    const l = efTrend(gemischt, "run");
    assert.ok(l);
    assert.equal(l.sport, "run");
    assert.equal(l.richtung, "steigend");
    assert.equal(l.anzahl, 6);
    const r = efTrend(gemischt, "ride");
    assert.equal(r.sport, "ride");
    assert.equal(r.richtung, "fallend");
    // Ohne Vorgabe entscheidet die Mehrheit — nie beide.
    const mehr = efTrend([...gemischt, e("2026-08-20", "run", 2.5)]);
    assert.equal(mehr.sport, "run");
    assert.equal(mehr.anzahl, 7);
    // Eine bevorzugte Sportart ohne Einheiten faellt auf die Mehrheit zurueck.
    assert.equal(efTrend(gemischt, "swim").sport, "run");
    // Der Satz nennt die Sportart, damit der Coach ihn nicht uebertraegt.
    assert.match(renderEfTrend(r), /auf dem Rad/);
    assert.match(renderEfTrend(l), /beim Laufen/);
    // Regression: eine reine Reihe verhaelt sich wie vorher.
    assert.equal(efTrend(laeufe).aenderungPct, efTrend(laeufe, "run").aenderungPct);
  });

  await t.test("Hauptsportart des Profils → Reihe", () => {
    assert.equal(hauptSportBucket("laufsport"), "run");
    assert.equal(hauptSportBucket("radsport"), "ride");
    assert.equal(hauptSportBucket("mtb"), "ride");
    assert.equal(hauptSportBucket("triathlon"), "run");
    // Seit 25.10.2026 aus derselben Tabelle wie die Reihenfolge (Entscheid
    // Fynn): MX-Ausdauer ist die Rad-Grundlage, Fussball und Langlauf laufen.
    assert.equal(hauptSportBucket("mx"), "ride");
    assert.equal(hauptSportBucket("fussball"), "run");
    assert.equal(hauptSportBucket("ski"), "run");
    assert.equal(hauptSportBucket("fitness"), undefined, "Fitness ohne Zweitsportart — die Mehrheit entscheidet");
    assert.equal(hauptSportBucket(null), undefined);
  });

  // ── Waechter: die Verdrahtung darf nicht still zurueckfallen ─────────────
  await t.test("execution.ts liest die Rad-FTP nie direkt", () => {
    const src = readFileSync(new URL("../lib/execution.ts", import.meta.url), "utf8");
    assert.ok(!/settings\??\.ftpWatts/.test(src), "berechneExecution muss ueber schwellenleistungFuer gehen");
    assert.ok(src.includes("schwellenleistungFuer(a.type, settings)"));
  });

  await t.test("die Rad-Leistungsreihe auf /analytics geht durch nurSportart", () => {
    const src = readFileSync(new URL("../app/analytics/page.tsx", import.meta.url), "utf8");
    const i = src.indexOf("<Leistungsprofil");
    assert.ok(i > 0);
    const block = src.slice(i, src.indexOf("/>", i));
    assert.match(block, /nurSportart\(imFenster, "ride"\)/, "die Reihe MUSS auf Rad begrenzt sein");
    // Und niemand baut daneben eine zweite Watt-Reihe ohne Sportart.
    const roh = src.match(/\.filter\(\(a\) => \(a\.normalizedWatts \?\? a\.avgWatts\) != null\)/g) ?? [];
    assert.equal(roh.length, 1, "jede Watt-Reihe braucht davor nurSportart");
  });

  await t.test("jeder efTrend-Aufrufer gibt die Sportart je Einheit mit", () => {
    // Seit R-80 (24.09.2026) baut EINE Funktion die Reihe: efReihe. Die Zusage
    // ist dieselbe wie vorher — jede Einheit traegt ihre Sportart —, nur haelt
    // sie jetzt efReihe, und kein Aufrufer baut die Reihe mehr selbst.
    const exe = readFileSync(new URL("../lib/execution.ts", import.meta.url), "utf8");
    const i = exe.indexOf("export function efReihe(");
    assert.ok(i >= 0, "efReihe fehlt — Waechter ins Leere");
    const ende = exe.indexOf("\n}\n", i);
    assert.ok(ende > i, "Ende von efReihe nicht gefunden");
    assert.match(exe.slice(i, ende), /sport: classifySport\(a\.type\)/, "efReihe setzt die Sportart nicht");
    for (const f of ["../lib/coach.ts", "../app/analytics/page.tsx", "../lib/redsLage.ts"]) {
      const src = readFileSync(new URL(f, import.meta.url), "utf8");
      let from = 0;
      let n = 0;
      while ((from = src.indexOf("efTrend(", from)) >= 0) {
        n++;
        const danach = src.slice(from + "efTrend(".length).trimStart();
        // Entweder direkt efReihe(...) oder eine Variable, die in derselben
        // Datei aus efReihe(...) entsteht.
        const name = /^([A-Za-z_$][\w$]*)\s*[,)]/.exec(danach)?.[1];
        const ausEfReihe = name != null && new RegExp(`const ${name} = efReihe\\(`).test(src);
        assert.ok(danach.startsWith("efReihe(") || ausEfReihe, `${f}: efTrend bekommt eine selbst gebaute Reihe statt efReihe`);
        from += 8;
      }
      assert.ok(n > 0, `${f}: kein efTrend-Aufruf gefunden — Waechter ins Leere`);
    }
  });
});
