// "84 % locker" war eine Behauptung, keine Messung.
//
// renderZonenZeile rechnete Z1+Z2 als lockeren Anteil und gab ihn als Prozent
// aus. Zwei Kommentare im Code begruendeten das damit, die Zeile mache "die
// 80/20-Regel aus dem Referenzdokument pruefbar" — dazu ein dritter in
// lib/coach.ts und zwei Katalogtexte auf /admin.
//
// Die Gleichsetzung traegt nicht:
//
//   - Garmins Zonennummern kommen aus der Einteilung auf dem GERAET des
//     Athleten. Gespeichert war davon nur die Nummer und die Minuten — die
//     Grenzen standen NIRGENDS.
//   - Unser eigenes Zonenmodell rechnet in Prozent der LTHR
//     (components/analytics/klartext/ZonenHeute.tsx, PCT_LTHR z2 = 0.89).
//   - Die 80/20-Regel meint "unterhalb der ersten Schwelle". Ob Garmins
//     Z2/Z3-Grenze dort liegt, weiss niemand.
//
// Der Schaden waere gerichtet gewesen: ein zu niedrig gemeldeter Locker-Anteil
// fordert einen korrekt polarisiert trainierenden Athleten auf, noch lockerer
// zu laufen. Jetzt stehen Minuten und Grenzen da — Fakten — und kein Urteil.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { renderZonenZeile } from "../lib/garminActivityDetail.ts";

const zeile = (zonen) => renderZonenZeile({ zonenMinuten: zonen }, "Longrun", "2026-08-18");

test("Zonen-Zeile", async (t) => {
  await t.test("kein abgeleiteter Locker-Anteil mehr", () => {
    const t1 = zeile([
      { zone: 1, minuten: 12, von: 100, bis: 114, einheit: "bpm" },
      { zone: 2, minuten: 41, von: 114, bis: 130, einheit: "bpm" },
      { zone: 3, minuten: 8, von: 130, bis: 146, einheit: "bpm" },
    ]);
    assert.ok(!/% locker/.test(t1), `die Behauptung ist zurueck: ${t1}`);
    assert.ok(!/\d+%/.test(t1), `es steht wieder ein Prozentwert drin: ${t1}`);
  });

  await t.test("aber die Minuten bleiben — das sind Fakten", () => {
    const t1 = zeile([
      { zone: 1, minuten: 12, von: 100, bis: 114, einheit: "bpm" },
      { zone: 2, minuten: 41, von: 114, bis: 130, einheit: "bpm" },
    ]);
    assert.match(t1, /Z1 100-114 12/);
    assert.match(t1, /Z2 114-130 41/);
  });

  await t.test("die Einheit steht dabei — dieselbe Struktur traegt auch Watt", () => {
    // Ein Feld namens "vonBpm" enthielte bei Leistungszonen Watt — dieselbe
    // Fehlerklasse wie "Verhaeltnis 29.00" aus acwrPercent.
    const puls = zeile([{ zone: 1, minuten: 30, von: 100, bis: 120, einheit: "bpm" }]);
    const watt = zeile([{ zone: 1, minuten: 30, von: 150, bis: 200, einheit: "watt" }]);
    assert.match(puls, /bpm/);
    assert.match(watt, /watt/);
    assert.ok(!/bpm/.test(watt), "Leistungszonen werden als bpm ausgegeben");
  });

  await t.test("die Zeile sagt, dass es Garmins Einteilung ist", () => {
    const t1 = zeile([{ zone: 1, minuten: 30, von: 100, bis: 120, einheit: "bpm" }]);
    assert.match(t1, /Garmin/i, "die Herkunft der Zonen wird verschwiegen");
  });

  await t.test("Altbestand ohne Grenzen rendert weiterhin, aber mit Vorbehalt", () => {
    // Die vorhandenen Zeilen in der Datenbank haben kein von/bis.
    const t1 = zeile([
      { zone: 1, minuten: 12 },
      { zone: 2, minuten: 41 },
    ]);
    assert.match(t1, /Z1 12/);
    assert.match(t1, /Z2 41/);
    assert.match(t1, /nicht LIT\/HIT/, "ohne Grenzen fehlt der Vorbehalt");
    assert.ok(!/% locker/.test(t1));
  });

  await t.test("zu kurze Einheiten werden weiterhin uebersprungen (Regression)", () => {
    assert.equal(renderZonenZeile({ zonenMinuten: [{ zone: 1, minuten: 2 }] }), "");
    assert.equal(renderZonenZeile(null), "");
    assert.equal(renderZonenZeile({ zonenMinuten: [] }), "");
  });
});

test("die Falschbehauptung steht nirgends mehr im Code", async (t) => {
  const dateien = [
    "../lib/garminActivityDetail.ts",
    "../lib/coach.ts",
    "../lib/garminCatalog.ts",
  ];

  await t.test("keine Datei behauptet noch, die Zonen machten 80/20 pruefbar", () => {
    for (const d of dateien) {
      // Historische Notizen ausnehmen: eine Zeile, die sagt "hier stand
      // frueher X", behauptet X nicht — sie erklaert, warum es weg ist.
      // Ohne diese Ausnahme schlaegt der Test auf der eigenen Begruendung an.
      const text = readFileSync(new URL(d, import.meta.url), "utf8")
        .split("\n")
        .filter((l) => !/stand (hier )?frueher|frueher (hier )?stand|Hier stand/.test(l))
        .join("\n");
      // Die Wendungen, die den Fehler schriftlich festhielten.
      assert.ok(
        !/macht die 80\/20-Regel ueberhaupt pruefbar/.test(text),
        `${d} behauptet es wieder`,
      );
      assert.ok(
        !/80\/20-Regel aus dem\s*\*?\s*Referenzdokument\s*(ueberhaupt erst )?pruefbar/.test(text),
        `${d} behauptet es wieder (zweite Wendung)`,
      );
      assert.ok(
        !/entscheidende Kontrolle für die 80\/20-Regel/.test(text),
        `${d} behauptet es wieder (Katalogtext)`,
      );
    }
  });

  await t.test("und der Katalog sagt ausdruecklich, dass die Wochenauswertung NICHT geht", () => {
    // Er behauptete das Gegenteil: "mit den gespeicherten Daten moeglich".
    const katalog = readFileSync(new URL("../lib/garminCatalog.ts", import.meta.url), "utf8");
    assert.ok(
      !/80\/20-Auswertung ueber Wochen ist mit den gespeicherten Daten moeglich/.test(katalog),
      "der Katalog verspricht die Wochenauswertung wieder",
    );
    assert.match(katalog, /Training Load Focus/, "der vom Dokument benannte Ersatz fehlt im Katalogtext");
  });
});
