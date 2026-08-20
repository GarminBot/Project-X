// Die Form-Reihe im Athletenkontext muss 28 Tage weit zurueckreichen.
//
// Sie hiess `eightDaysAgo` und war acht Tage lang. Fuer alles, was sie bisher
// speiste, reicht das: computeRampRate greift `series[length - 8]`, tsbTrend
// sechs Tage zurueck, detectOverload `slice(-(TSB_NEGATIVE_DAYS + 1))` — alle
// drei zaehlen vom ENDE.
//
// Abschnitt 6.1 des Referenzdokuments verlangt fuer das erste
// Energieverfuegbarkeits-Signal ein Fenster von "> 2 Wochen". Mit acht Werten
// waere es dauerhaft "nicht beurteilbar" gewesen — und zwar lautlos: das Signal
// haette gemeldet "keine Aussage moeglich", ohne dass irgendwo ein Fehler
// sichtbar wird.
//
// Diese Kopplung ist unsichtbar (ein Zahlenargument in coach.ts, ausgewertet in
// reds.ts) und bricht beim naechsten Umbau lautlos wieder. Deshalb wird sie
// hier festgenagelt — an der echten Verdrahtung, nicht an einer Nachbildung.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { computeLoadSeries, computeRampRate } from "../lib/trainingLoad.ts";
import { tsbTrend } from "../lib/gating.ts";

const quelle = readFileSync(new URL("../lib/coach.ts", import.meta.url), "utf8");
const code = quelle
  .split("\n")
  .filter((l) => !l.trimStart().startsWith("//"))
  .join("\n");

/** Eine Tageslast-Karte ueber n Tage rueckwaerts ab dem Stichtag. */
function lastKarte(bis, tage, minuten) {
  const m = new Map();
  const d = new Date(`${bis}T00:00:00Z`);
  for (let i = 0; i < tage; i++) {
    m.set(d.toISOString().slice(0, 10), minuten);
    d.setUTCDate(d.getUTCDate() - 1);
  }
  return m;
}

test("Form-Reihe im Athletenkontext", async (t) => {
  await t.test("coach.ts spannt das Fenster auf 28 Tage", () => {
    assert.ok(
      /LAST_FENSTER_TAGE = 27/.test(code),
      "das Fenster ist nicht mehr 28 Tage breit — Signal 1 aus Abschnitt 6.1 ist damit blind",
    );
    assert.ok(!/eightDaysAgo/.test(code), "die alte 8-Tage-Variable ist zurueck");
  });

  await t.test("und benutzt es mit vollem Anlauf", () => {
    // ── DIESE ZUSAGE HAT SICH GEAENDERT, BEWUSST ────────────────────────────
    //
    // Hier stand: der Anlauf ist auf 63 Tage FESTGENAGELT, damit ein
    // breiteres Ausgabefenster keine Zahl als Nebenwirkung veraendert. Das
    // war beim Verbreitern die richtige Vorsicht — es hat den Unterschied zu
    // /analytics (ab -120) aber festgeschrieben: derselbe Athlet sah zwei
    // verschiedene Formwerte, je nachdem, wen er fragte.
    //
    // Am 20.08. entschieden und an allen vier Konten gemessen: alle vier
    // Stellen rechnen jetzt mit der VOLLEN Historie. Kein Konto kreuzt dabei
    // eine Gate-Schwelle (-30 im Aufbau, -5 im Taper).
    //
    // Was der Test WEITERHIN sichert, ist der urspruengliche Zweck: der
    // Anlauf muss EXPLIZIT dastehen. Ohne Angabe griffe die Vorgabe von 56
    // Tagen relativ zum Fenster — und dann veraendert jede Fensteraenderung
    // wieder stillschweigend jeden Wert.
    assert.ok(
      /computeLoadSeries\(dailyLoadByDate, lastReihenStart, today, "voll"\)/.test(code),
      "die Reihe wird nicht mit explizitem vollen Anlauf gebaut",
    );
    assert.ok(!/LAST_ANLAUF_TAGE/.test(code), "der alte feste Anlaufpunkt ist zurueck");
  });

  await t.test("das ergibt tatsaechlich 28 Werte", () => {
    const karte = lastKarte("2026-08-19", 90, 60);
    const reihe = computeLoadSeries(karte, "2026-07-23", "2026-08-19", 36);
    assert.equal(reihe.length, 28, `die Reihe hat ${reihe.length} statt 28 Werte`);
    assert.equal(reihe[reihe.length - 1].date, "2026-08-19", "der letzte Wert ist nicht heute");
  });

  await t.test("und KEIN Wert aendert sich dadurch (die eigentliche Zusage)", () => {
    // Der Anlauf bleibt bei heute-63, nur die Ausgabe wird breiter.
    const karte = lastKarte("2026-08-19", 200, 60);
    const alt = computeLoadSeries(karte, "2026-08-12", "2026-08-19");          // 7 + 56
    const neu = computeLoadSeries(karte, "2026-07-23", "2026-08-19", 36);      // 27 + 36

    assert.deepEqual(
      neu.filter((d) => d.date >= "2026-08-12"),
      alt,
      "die ueberlappenden Tage unterscheiden sich",
    );
    assert.equal(computeRampRate(alt), computeRampRate(neu), "die Ramp-Rate hat sich geaendert");
    assert.deepEqual(
      tsbTrend([...alt].reverse().map((d) => d.tsb)),
      tsbTrend([...neu].reverse().map((d) => d.tsb)),
      "der Form-Trend hat sich geaendert",
    );
  });

  await t.test("ohne expliziten Anlauf waere genau das NICHT so (der Grund fuer den Parameter)", () => {
    // Festgehalten, damit niemand den Parameter fuer Zierrat haelt: laesst man
    // ihn weg, verschiebt sich der Startpunkt der Akkumulation um 20 Tage und
    // alle Werte kippen.
    const karte = lastKarte("2026-08-19", 200, 60);
    const alt = computeLoadSeries(karte, "2026-08-12", "2026-08-19");
    const ohneAnlauf = computeLoadSeries(karte, "2026-07-23", "2026-08-19");
    assert.notEqual(
      ohneAnlauf[ohneAnlauf.length - 1].ctl,
      alt[alt.length - 1].ctl,
      "ohne Anlaufparameter aendert sich nichts — dann ist der Parameter ueberfluessig",
    );
  });
});
