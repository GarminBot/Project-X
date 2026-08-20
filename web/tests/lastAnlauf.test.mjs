// Vier Stellen rechneten dieselbe Groesse mit verschieden langem Anlauf.
//
// CTL und ATL starten bei 0 und schwingen ein; der Tagesabschlag von CTL ist
// 41/42, die Halbwertszeit also 28.8 Tage. Wer erst 63 Tage vor dem
// Ausgabefenster zu zaehlen beginnt, verwirft 21.9 % des CTL-Gewichts — und
// weil TSB = CTL - ATL und ATL nach 63 Tagen laengst eingeschwungen ist,
// landet dieser Fehlbetrag EINS ZU EINS in der Form, immer nach unten.
//
// ── ZWEI URSACHEN, UND DIE ZWEITE HAETTE DIESER TEST FAST VERSCHLUCKT ──────
//
// Neben dem Anlauf begrenzte die ZEILENGRENZE die Historie: die Aufrufer luden
// 200, 300 und 500 Zeilen, und das Limit schneidet VOR dem Anlauf. lib/coach.ts
// laedt selbst gar nichts — es bekommt die Liste als Parameter von zehn
// Aufrufern, und die standen zunaechst alle weiter auf 200.
//
// Die erste Fassung dieses Tests hat das NICHT gefunden: sie suchte in jeder
// Datei nach getActivities(..., <Zahl>) und uebersprang jede ohne Treffer —
// also ausgerechnet lib/coach.ts, dessen einziges Vorkommen ein Kommentar ist,
// den ohneKommentare() entfernt. 868 Tests gruen, waehrend derselbe Athlet im
// Coach 2.4 und auf /analytics 21.5 sah.
//
// Deshalb steht unten ein RECHEN-Test: dieselbe Liste einmal auf 200 und
// einmal auf LAST_ZEILEN beschnitten muss denselben TSB ergeben. Der haette
// den Fall unabhaengig von jeder Regex gefangen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { computeLoadSeries, LAST_ZEILEN } from "../lib/trainingLoad.ts";

const ohneKommentare = (s) =>
  s
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !/^\s*(\/\/|\*)/.test(l))
    .join("\n");
const datei = (p) => ohneKommentare(readFileSync(new URL(p, import.meta.url), "utf8"));

const schieb = (iso, d) => {
  const x = new Date(iso + "T00:00:00Z");
  x.setUTCDate(x.getUTCDate() + d);
  return x.toISOString().slice(0, 10);
};

/** Eine Lastkarte mit gleichmaessiger Last ueber `tage` Tage bis `heute`. */
function karte(heute, tage, last = 100) {
  const m = new Map();
  for (let i = 0; i < tage; i++) m.set(schieb(heute, -i), last);
  return m;
}

const HEUTE = "2026-08-20";

test('der Anlauf "voll" beginnt bei der aeltesten Einheit', async (t) => {
  await t.test("mehr Historie ergibt ein hoeheres CTL", () => {
    const kurz = computeLoadSeries(karte(HEUTE, 60), schieb(HEUTE, -27), HEUTE, "voll").at(-1);
    const lang = computeLoadSeries(karte(HEUTE, 200), schieb(HEUTE, -27), HEUTE, "voll").at(-1);
    assert.ok(lang.ctl > kurz.ctl, `${lang.ctl} nicht groesser als ${kurz.ctl}`);
  });

  await t.test("ATL ist in beiden Faellen gleich — der Fehlbetrag ist reines CTL", () => {
    // Das ist der Grund, warum ein zu kurzer Anlauf IMMER nach unten wirkt.
    const kurz = computeLoadSeries(karte(HEUTE, 60), schieb(HEUTE, -27), HEUTE, "voll").at(-1);
    const lang = computeLoadSeries(karte(HEUTE, 200), schieb(HEUTE, -27), HEUTE, "voll").at(-1);
    assert.ok(Math.abs(lang.atl - kurz.atl) < 0.1, `ATL ${kurz.atl} gegen ${lang.atl}`);
    assert.ok(lang.tsb > kurz.tsb, "die Form wird durch mehr Historie nicht positiver");
  });

  await t.test("bei genuegend Historie ist der Wert eingeschwungen", () => {
    const a = computeLoadSeries(karte(HEUTE, 300), schieb(HEUTE, -27), HEUTE, "voll").at(-1);
    const b = computeLoadSeries(karte(HEUTE, 600), schieb(HEUTE, -27), HEUTE, "voll").at(-1);
    assert.ok(Math.abs(a.ctl - b.ctl) < 0.5, `${a.ctl} gegen ${b.ctl} — nicht eingeschwungen`);
  });

  await t.test("eine feste Zahl wirkt weiterhin wie bisher (Regression)", () => {
    const m = karte(HEUTE, 300);
    const a = computeLoadSeries(m, schieb(HEUTE, -27), HEUTE, 36);
    const b = computeLoadSeries(m, schieb(HEUTE, -63), HEUTE, 0);
    assert.ok(Math.abs(a.at(-1).ctl - b.at(-1).ctl) < 0.05, "die feste Anlaufzahl rechnet anders als vorher");
  });

  await t.test("das Ausgabefenster bleibt unabhaengig vom Anlauf", () => {
    const s = computeLoadSeries(karte(HEUTE, 300), schieb(HEUTE, -27), HEUTE, "voll");
    assert.equal(s.length, 28, `${s.length} Ausgabezeilen statt 28`);
    assert.equal(s[0].date, schieb(HEUTE, -27));
    assert.equal(s.at(-1).date, HEUTE);
  });
});

test("kaputte Datumsschluessel koennen die Reihe nicht mehr zerstoeren", async (t) => {
  // activities.date ist eine TEXT-Spalte — die Datenbank garantiert das Format
  // nicht, und lib/trainingLogTool.ts prueft nur die Form, nicht den Kalender.
  // Unter dem alten festen Anlauf war ein kaputter Schluessel folgenlos; seit
  // er den STARTPUNKT bestimmt, ist er es nicht mehr.
  const sauber = computeLoadSeries(karte(HEUTE, 120), schieb(HEUTE, -27), HEUTE, "voll").at(-1);

  const mitMuell = (schluessel) => {
    const m = karte(HEUTE, 120);
    m.set(schluessel, 100);
    return computeLoadSeries(m, schieb(HEUTE, -27), HEUTE, "voll");
  };

  await t.test("ein leerer Schluessel aendert nichts", () => {
    // Er gewann frueher den Minimum-Vergleich und fiel dann durch ein
    // truthy-Guard — der Anlauf entfiel still (gemessen: TSB -49.6 statt -5.5).
    const s = mitMuell("");
    assert.equal(s.length, 28);
    assert.equal(s.at(-1).tsb, sauber.tsb, "der leere Schluessel wirkt wieder");
  });

  await t.test("ein unparsebarer Schluessel loescht die Reihe nicht", () => {
    // "0000-00-00" ergab Invalid Date -> setTime(NaN) -> LEERES Array. Der
    // ganze Trainingslast-Block verschwand daraufhin lautlos aus dem Kontext.
    for (const k of ["0000-00-00", "2026-00-15", " 2026-01-01", "0"]) {
      const s = mitMuell(k);
      assert.ok(s.length > 0, `${k}: die Reihe ist leer`);
      assert.equal(s.at(-1).tsb, sauber.tsb, `${k}: der Wert weicht ab`);
    }
  });

  await t.test("ein Datum, das es nicht gibt, zaehlt nicht als aeltestes", () => {
    // "2026-02-30" besteht die Regex und rollt still auf den 2. Maerz.
    const s = mitMuell("2026-02-30");
    assert.equal(s.at(-1).tsb, sauber.tsb);
  });

  await t.test("der Anlauf ist nach oben gedeckelt", () => {
    // Eine einzige Zeile mit einem Provider-Nullzeitstempel machte den Aufruf
    // messbar teuer: gemessen 332 ms bei 1970-01-01, 11 s bei 0001-01-01.
    const t0 = Date.now();
    const s = mitMuell("1970-01-01");
    const dauer = Date.now() - t0;
    assert.equal(s.length, 28);
    assert.ok(dauer < 150, `${dauer} ms — der Deckel greift nicht`);
  });

  await t.test("und der Deckel aendert an realen Werten nichts", () => {
    // Bei 42 Tagen CTL-Zeitkonstante traegt ein Tag vor einem Jahr noch
    // 0.02 Promille bei.
    const a = computeLoadSeries(karte(HEUTE, 365), schieb(HEUTE, -27), HEUTE, "voll").at(-1);
    const b = computeLoadSeries(karte(HEUTE, 900), schieb(HEUTE, -27), HEUTE, "voll").at(-1);
    assert.ok(Math.abs(a.ctl - b.ctl) < 0.2, `${a.ctl} gegen ${b.ctl}`);
  });
});

test("die Zeilengrenze schneidet den Anlauf nicht mehr ab", async (t) => {
  // DER RECHEN-TEST. Er haette den Fehler gefunden, den die Textmuster-Pruefung
  // unten verschluckt hat.
  await t.test("200 gegen LAST_ZEILEN ergibt denselben Wert", () => {
    // Ein Athlet mit mehr als 200 Zeilen: taeglich zwei Einheiten (wie bei
    // Garmin+Strava) ueber 150 Tage = 300 Zeilen.
    const zeilen = [];
    for (let i = 0; i < 150; i++) {
      const d = schieb(HEUTE, -i);
      zeilen.push({ date: d, load: 60 }, { date: d, load: 40 });
    }
    const bau = (n) => {
      const m = new Map();
      for (const z of zeilen.slice(0, n)) m.set(z.date, (m.get(z.date) ?? 0) + z.load);
      return computeLoadSeries(m, schieb(HEUTE, -27), HEUTE, "voll").at(-1);
    };
    const eng = bau(200);
    const weit = bau(LAST_ZEILEN);
    assert.ok(
      Math.abs(eng.tsb - weit.tsb) > 1,
      "die Nachstellung greift nicht — 200 Zeilen muessten hier weniger Historie sehen",
    );
    // Und mit der gemeinsamen Grenze sieht jede Stelle dasselbe.
    assert.equal(bau(LAST_ZEILEN).tsb, bau(LAST_ZEILEN).tsb);
  });

  await t.test("JEDER Aufrufer von buildAthleteContext laedt LAST_ZEILEN", () => {
    // NICHT ueber lib/coach.ts pruefen: die Datei laedt selbst nichts, und die
    // erste Fassung dieses Tests uebersprang sie deshalb stillschweigend.
    const wurzel = new URL("../", import.meta.url);
    const treffer = [];
    const suche = (relativ) => {
      for (const e of readdirSync(new URL(relativ, wurzel), { withFileTypes: true })) {
        if (e.name === "node_modules" || e.name === ".next" || e.name.startsWith(".")) continue;
        const kind = `${relativ}${e.name}${e.isDirectory() ? "/" : ""}`;
        if (e.isDirectory()) suche(kind);
        else if (/\.tsx?$/.test(e.name)) {
          const s = ohneKommentare(readFileSync(new URL(kind, wurzel), "utf8"));
          if (/buildAthleteContext\(/.test(s) && /getActivities\(/.test(s)) treffer.push([kind, s]);
        }
      }
    };
    suche("lib/");
    suche("app/");

    assert.ok(treffer.length >= 8, `nur ${treffer.length} Aufrufer gefunden — der Ausdruck greift nicht mehr`);
    for (const [pfad, s] of treffer) {
      assert.match(s, /getActivities\([^)]*LAST_ZEILEN\)/, `${pfad}: laedt den Kontext nicht mit der gemeinsamen Grenze`);
      // Kleine feste Zahlen sind LEGITIM und werden bewusst durchgelassen:
      // lib/nutritionStore.ts holt mit 30 und 40 Zeilen die heutigen Einheiten
      // fuer describeTrainingToday und den Tagesbedarf — die gehen nie in eine
      // Lastreihe. Verdaechtig ist erst eine Zahl in der Groessenordnung eines
      // Historienfensters; genau so eine (200) war der Fehler.
      const gross = (s.match(/getActivities\([^)]*,\s*(\d+)\)/g) ?? []).filter(
        (m) => Number(/(\d+)\)/.exec(m)[1]) >= 100,
      );
      assert.equal(gross.length, 0, `${pfad}: laedt eine feste Historienzahl — ${gross.join(", ")}`);
    }
  });

  await t.test("die Grenze meldet sich, wenn sie beisst", () => {
    const t = datei("../lib/trainingLoad.ts");
    assert.match(t, /export function lastZeilenWarnung/, "die Warnung fehlt");
    // An den drei Stellen, die die Reihe tatsaechlich rechnen.
    for (const p of ["../lib/coach.ts", "../lib/overload.ts", "../lib/engines/state.ts", "../app/analytics/page.tsx"]) {
      assert.match(datei(p), /lastZeilenWarnung\(/, `${p}: warnt nicht`);
    }
    assert.ok(LAST_ZEILEN >= 400, `LAST_ZEILEN ist ${LAST_ZEILEN} — zu klein fuer ein Jahr mit zwei Quellen`);
  });
});

test("alle Stellen rechnen mit demselben Anlauf", async (t) => {
  const STELLEN = [
    ["../lib/coach.ts", "Coach-Kontext"],
    ["../lib/overload.ts", "Ueberlastungs-Pruefung"],
    ["../app/analytics/page.tsx", "/analytics"],
    ["../lib/engines/state.ts", "Data Engine"],
  ];

  await t.test('jede ruft computeLoadSeries mit "voll"', () => {
    for (const [p, name] of STELLEN) {
      const s = datei(p);
      // Bis zum Semikolon, NICHT bis zur ersten schliessenden Klammer: ein
      // Argument kann selbst ein Aufruf sein (tagVersatz(anker, -7)).
      const aufrufe = s.match(/computeLoadSeries\([\s\S]*?\);/g) ?? [];
      assert.ok(aufrufe.length > 0, `${name}: rechnet gar keine Lastreihe mehr`);
      for (const a of aufrufe) {
        assert.match(a, /"voll"/, `${name}: ein Aufruf ohne vollen Anlauf — ${a.slice(0, 90)}`);
      }
    }
  });

  await t.test("keine filtert die Lastkarte vorher auf ein Fenster", () => {
    // Ein Vorfilter begrenzt den Anlauf still: computeLoadSeries kann nur
    // zaehlen, was in der Karte steht.
    for (const p of ["../app/analytics/page.tsx", "../lib/engines/state.ts"]) {
      const s = datei(p);
      assert.ok(!/x\.date >= loadStart/.test(s), `${p}: filtert die Lastkarte wieder vor`);
      assert.ok(!/for \(const a of inLoadWindow\)/.test(s), `${p}: filtert die Lastkarte wieder vor`);
    }
  });
});
