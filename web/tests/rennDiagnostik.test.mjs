// R-60 / R-65 (16.5.1, 16.6): Renn-Splits -> Perzentile -> Zeitbudget.
import { test } from "node:test";
import assert from "node:assert/strict";
import { diagnose, pruefeZeitbudget, renderRennDiagnostik, segmentDiagnostikFuer, fmtZeit, STAERKE_BIS, SCHWAECHE_AB } from "../lib/rennDiagnostik.ts";

// Das Referenzbeispiel aus 16.5.1: Laufen Top 22,5 %, Stationen Top 66,7 %.
const RESULTAT = {
  gesamtSek: 5400,
  erfasstAm: "2026-09-01T10:00:00Z",
  segmente: [
    { name: "Laufen total", sek: 2400, perzentil: 22.5 },
    { name: "Wall Balls", sek: 420, perzentil: 66.7, penaltySek: 30, technikregel: "Knie beruehrt den Boden, jedes Mal" },
    { name: "Sled Push", sek: 300, perzentil: 55 },
    { name: "Roxzone", sek: 600, perzentil: 40 },
    { name: "SkiErg", sek: 260 },
  ],
};

test("Diagnose: Rangliste schlechtestes Perzentil zuerst, Staerken/Schwaechen, Technikregel aus der Penalty", () => {
  const d = diagnose(RESULTAT);
  assert.deepEqual(d.rangliste.map((s) => s.name), ["Wall Balls", "Sled Push", "Roxzone", "Laufen total"]);
  assert.deepEqual(d.staerken.map((s) => s.name), ["Laufen total"]);
  assert.deepEqual(d.schwaechen.map((s) => s.name), ["Wall Balls", "Sled Push"]);
  // Die Grauzone dazwischen (40) ist weder Staerke noch Schwaeche.
  assert.ok(STAERKE_BIS < 40 && 40 < SCHWAECHE_AB);
  assert.equal(d.penaltySek, 30);
  assert.equal(d.technikregeln.length, 1);
  assert.match(d.technikregeln[0], /Knie beruehrt den Boden/);
  assert.match(d.technikregeln[0], /keine Tempoanweisung/);
  // Ohne Perzentil: keine Einstufung, kein Absturz.
  assert.deepEqual(diagnose({ ...RESULTAT, segmente: [{ name: "Bike", sek: 3600 }] }).rangliste, []);
});

test("Zeitbudget: Massnahme Pflicht, Summe muss aufgehen, Stretch unter Ziel", () => {
  const gut = { zielSek: 4980, stretchSek: 4900, erfasstAm: "x", komponenten: [{ name: "Stationen", deltaSek: 345, massnahme: "Kniebeuge + Wall-Ball-Satzplan" }, { name: "Roxzone", deltaSek: 52, massnahme: "Ablauf" }, { name: "Laufen", deltaSek: 25, massnahme: "halten" }] };
  assert.deepEqual(pruefeZeitbudget(gut, 5400), { ok: true });
  // 5400 - 422 = 4978, Ziel 4980: innerhalb der Toleranz. Ziel 4700: nicht.
  const daneben = pruefeZeitbudget({ ...gut, zielSek: 4700, stretchSek: undefined }, 5400);
  assert.equal(daneben.ok, false);
  assert.match(daneben.fehler.join(" "), /Summe geht nicht auf/);
  const ohneMassnahme = pruefeZeitbudget({ ...gut, komponenten: [{ name: "Stationen", deltaSek: 420, massnahme: "" }] }, 5400);
  assert.equal(ohneMassnahme.ok, false);
  assert.match(ohneMassnahme.fehler.join(" "), /Massnahme fehlt/);
  const stretch = pruefeZeitbudget({ ...gut, stretchSek: 5000 }, 5400);
  assert.equal(stretch.ok, false);
  // Ohne Resultat wird nur die Form geprueft.
  assert.deepEqual(pruefeZeitbudget(gut, null), { ok: true });
});

test("Render: Fokus, Erhaltungsdosis, Penalties, Zeitbudget als Spanne, Taktik, Sportart-Tabelle", () => {
  const text = renderRennDiagnostik({
    name: "Hyrox Zuerich",
    date: "2026-09-01",
    sport: "hyrox",
    wettkampfDaten: {
      resultat: RESULTAT,
      zeitbudget: { zielSek: 4980, stretchSek: 4900, erfasstAm: "2026-09-02T10:00:00Z", komponenten: [{ name: "Stationen", deltaSek: 345, massnahme: "Kniebeuge" }] },
      taktik: { fixiertAm: "2026-09-03T10:00:00Z", punkte: [{ art: "pacing", text: "4:28-4:35 alle 8 Runden, Run 1 gedeckelt" }] },
    },
  });
  assert.match(text, /## Renn-Diagnostik Hyrox Zuerich/);
  assert.match(text, /Resultat 1:30:00/);
  assert.match(text, /kleiner ist besser/);
  assert.match(text, /TRAININGSFOKUS.*Wall Balls, Sled Push/);
  assert.match(text, /ERHALTUNGSDOSIS.*Laufen total/);
  assert.match(text, /Ohne Feldvergleich: SkiErg 4:20/);
  assert.match(text, /30 s geschenkte Zeit/);
  assert.match(text, /ZEITBUDGET.*1:23:00 \(Stretch 1:21:40\) = -5:45 Stationen \(Kniebeuge\)/);
  assert.match(text, /RENNTAKTIK, vorab fixiert.*\[pacing\]/);
  assert.match(text, /nichts Neues/);
  assert.match(text, /Sportart-Tabelle 16\.6 \(hyrox\)/);
  // Eine Gesamtzeit ohne Segmente ist keine Diagnose.
  const nurZeit = { gesamtSek: 5400, segmente: [], erfasstAm: "2026-09-01T10:00:00Z" };
  const mit = (wettkampfDaten) => renderRennDiagnostik({ name: "x", date: "2026-09-01", sport: "hyrox", wettkampfDaten });
  assert.equal(mit({ resultat: nurZeit }), "");
  assert.match(mit({ resultat: nurZeit, zeitbudget: { zielSek: 4980, komponenten: [], erfasstAm: "2026-09-02T10:00:00Z" } }), /Offizielle Zeit 1:30:00, ohne Segmente\.\nZEITBUDGET/);
  // Ohne Daten kein Block; Fussball ohne Tabelle.
  assert.equal(renderRennDiagnostik({ name: "x", date: "2026-09-01", sport: "hyrox", wettkampfDaten: null }), "");
  assert.equal(segmentDiagnostikFuer("fussball"), null);
  assert.match(segmentDiagnostikFuer("triathlon").benchmark, /sauberer als Hyrox/);
  assert.equal(fmtZeit(-75), "-1:15");
});
