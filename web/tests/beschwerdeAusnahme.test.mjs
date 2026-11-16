// Eine gemeldete Beschwerde hebt Teile des Wochenvertrags auf (lib/planPruefKontext.ts
// beschwerdeAusnahme, 16.11.2026).
//
// Die Sperre (lib/beschwerden.ts) ersetzt gesperrte Einheiten, aber der Vertrag verlangte weiter
// seine Zahl: in einer Laufpause die Qualitaetsreize, die die Sperre gerade herausnimmt, und das
// Netz trug bei einem Bein, das schon im Alltag schmerzt, eine Krafteinheit mit Beinarbeit ein.
// Die Beschwerden kommen aus der echten Meldung (wendeMeldungAn), nicht aus einem Nachbau.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { ausnahmenAus, baueWochenKontext, beschwerdeAusnahme } = await import("../lib/planPruefKontext.ts");
const { pruefePlan } = await import("../lib/planSanity.ts");
const { wendeMeldungAn } = await import("../lib/beschwerden.ts");
const { shiftIsoDate } = await import("../lib/time.ts");

const HEUTE = "2026-11-16"; // ein Montag
const melde = (liste, e, heute = HEUTE) => {
  const r = wendeMeldungAn(liste, e, heute, new Date(`${heute}T08:00:00Z`), () => 0.42);
  assert.equal(r.ok, true, r.ok ? "" : r.grund);
  return r.liste;
};
// Wade, Pause, schon das Gehen schmerzt: die Bein-Sperre.
const WADE = () => melde(null, { action: "report", ort: "linke Wade", sportarten: ["lauf"], alltagSchmerzfrei: false, seit: "2026-11-12" });
// Knie, Pause, der Alltag ist schmerzfrei: nur das Laufen ist gesperrt.
const KNIE = () => melde(null, { action: "report", ort: "Knie rechts", sportarten: ["lauf"], schmerzBelastung: 4, alltagSchmerzfrei: true });
// Achillessehne, vom Coach strenger als «beobachten» auf «nur locker» gesetzt.
const ACHILLES = () =>
  melde(null, { action: "report", ort: "Achillessehne links", sportarten: ["lauf"], schmerzBelastung: 3, alltagSchmerzfrei: true, morgenDanach: "gleich", stufe: "locker" });
const WARNZEICHEN = () => melde(null, { action: "report", art: "warnzeichen", ort: "Atemnot bei Belastung" });

test("die Hauptsportart gesperrt (Pause oder nur locker): keine Qualitaetsvorgabe, die Kraft bleibt", () => {
  for (const [liste, stufe] of [[KNIE(), "pausiert"], [ACHILLES(), "nur locker"]]) {
    const a = beschwerdeAusnahme(liste, HEUTE, "laufsport");
    assert.deepEqual(a.gilt, ["qualitaet"], stufe);
    assert.match(a.grund, new RegExp(`Hauptsportart ${stufe}`));
  }
  // Hyrox und Fussball laufen: dieselbe Familie (lib/beschwerden.ts familieDerHauptsportart).
  assert.deepEqual(beschwerdeAusnahme(KNIE(), HEUTE, "hyrox").gilt, ["qualitaet"]);
  assert.deepEqual(beschwerdeAusnahme(KNIE(), HEUTE, "fussball").gilt, ["qualitaet"], "Laufen zieht Fussball mit");
});

test("ein Bein, das schon im Alltag schmerzt, oder ein Warnzeichen: auch keine Kraft — der Grund nennt die Stelle einmal", () => {
  const wade = beschwerdeAusnahme(WADE(), HEUTE, "laufsport");
  assert.deepEqual(wade.gilt, ["kraft", "qualitaet"]);
  assert.equal(wade.grund, "Beschwerde — linke Wade: Pause, schon der Alltag schmerzt");
  // Auch beim Radfahrer: die Wade arbeitet auf dem Rad mit.
  assert.deepEqual(beschwerdeAusnahme(WADE(), HEUTE, "radsport").gilt, ["kraft", "qualitaet"]);
  const w = beschwerdeAusnahme(WARNZEICHEN(), HEUTE, "radsport");
  assert.deepEqual(w.gilt, ["kraft", "qualitaet"]);
  assert.match(w.grund, /Warnzeichen \(Atemnot bei Belastung\)/);
});

test("nichts aufgehoben: andere Sportart, mehrere Ausdauersportarten, beobachten, abgeschlossen", () => {
  assert.equal(beschwerdeAusnahme(null, HEUTE, "laufsport"), null);
  assert.equal(beschwerdeAusnahme([], HEUTE, "laufsport"), null);
  // Ein Knie, das nur das Laufen sperrt, beim Radfahrer: der Reiz kommt auf dem Rad.
  assert.equal(beschwerdeAusnahme(KNIE(), HEUTE, "radsport"), null);
  // Triathlon traegt drei Disziplinen: die Reize wandern in die anderen.
  assert.equal(beschwerdeAusnahme(KNIE(), HEUTE, "triathlon"), null);
  const beobachten = melde(null, { action: "report", ort: "Achillessehne links", sportarten: ["lauf"], schmerzBelastung: 3, alltagSchmerzfrei: true, morgenDanach: "gleich" });
  assert.equal(beschwerdeAusnahme(beobachten, HEUTE, "laufsport"), null, "beobachten sperrt nichts");
  // Abgeschlossen, nur noch ein Test-Aufschub: der hebt nichts auf.
  const zu = KNIE().map((b) => ({ ...b, ende: HEUTE, endeGrund: "schmerzfrei", testAb: shiftIsoDate(HEUTE, 7) }));
  assert.equal(beschwerdeAusnahme(zu, HEUTE, "laufsport"), null);
});

test("die Ausnahme reicht so weit, wie der Vertrag vorausschaut, und steht vor den anderen", () => {
  const a = ausnahmenAus({ memberSince: null, level: "amateur", races: [], heute: "2026-11-18", beschwerde: beschwerdeAusnahme(KNIE(), "2026-11-18", "laufsport") });
  const b = a.find((x) => x.art === "beschwerde");
  assert.equal(b.von, "2026-11-18");
  assert.equal(b.bis, "2026-12-13", "vier Wochen ab dem Montag der laufenden Woche");
  assert.deepEqual([...b.gilt], ["qualitaet"]);
  assert.equal(ausnahmenAus({ memberSince: null, level: "amateur", races: [], heute: "2026-11-18", beschwerde: null }).some((x) => x.art === "beschwerde"), false);
  assert.match(readFileSync(new URL("../lib/planPruefKontext.ts", import.meta.url), "utf8"), /const reihenfolge: WochenAusnahme\["art"\]\[\] = \["krank", "beschwerde",/);
});

test("Pruefung der Woche: ohne Beschwerde Hinweis und Warnung, mit Knie nur die Kraft, mit der Wade nichts", () => {
  const MEMBER = new Date("2026-01-05T00:00:00Z");
  const OHNE_HISTORIE = { tage: 0, einheiten: 0, minutenProWoche: 0, laengsteEinheitMin: 0, gruppen: [], hardware: { radPowermeter: false, laufLeistung: false } };
  // Eine ganze Woche ohne harte Einheit und ohne Kraft.
  const plan = [0, 1, 2, 3, 4, 5, 6].map((i) => ({
    date: shiftIsoDate(HEUTE, i),
    title: i === 6 ? "Ruhetag" : "Lockerer Lauf",
    detail: "Locker.",
    durationMin: i === 6 ? 0 : 45,
    sessionTyp: i === 6 ? "ruhe" : "z1z2",
  }));
  const befunde = (beschwerden) => {
    const k = baueWochenKontext({
      profile: { sport: "laufsport", level: "amateur", memberSince: MEMBER, birthYear: 1990, weeklyGoalHours: 8.5, trainingSkeleton: null, beschwerden },
      races: [],
      heute: HEUTE,
      aktivitaeten: [],
      krank: false,
      terminTage: [],
      rennserien: [],
    });
    const alle = pruefePlan(plan, OHNE_HISTORIE, k.kontext);
    return { quali: alle.filter((b) => /harte Einheit/.test(b.text)), kraft: alle.filter((b) => b.art === "kraft") };
  };
  const ohne = befunde(null);
  assert.equal(ohne.quali.length, 1, "ohne Beschwerde: die fehlende harte Einheit");
  assert.equal(ohne.kraft.length, 1, "ohne Beschwerde: die fehlende Kraft");
  const knie = befunde(KNIE());
  assert.deepEqual(knie.quali, [], "in der Laufpause verlangt der Vertrag keinen Reiz");
  assert.equal(knie.kraft.length, 1, "die Kraft bleibt — Praevention, der Coach passt die Uebungen an");
  const wade = befunde(WADE());
  assert.deepEqual([wade.quali, wade.kraft], [[], []], "schmerzt schon das Gehen, verlangt er auch keine Kraft");
});

test("Verdrahtung: jeder Aufrufer gibt die Beschwerden mit — im Chat ausdruecklich", () => {
  const coach = readFileSync(new URL("../lib/coach.ts", import.meta.url), "utf8");
  assert.match(coach, /baueWochenKontext\(\{\n\s*profile: \{[\s\S]{0,500}beschwerden: profile\.beschwerden \?\? null,/, "der Chat-Kontext laesst die Beschwerden weg");
  const kontext = readFileSync(new URL("../lib/planPruefKontext.ts", import.meta.url), "utf8");
  assert.match(kontext, /beschwerde: beschwerdeAusnahme\(profile\.beschwerden, heute, sport\),/);
  // Pflicht im Typ: eine Stelle ohne sie verlangte die Reize, die die Sperre herausnimmt.
  assert.match(kontext, /\n    beschwerden: unknown;\n/);
});

test("das Kraft-Netz liest dieselbe Bilanz: bei schmerzendem Bein traegt es keine Krafteinheit ein", async () => {
  const { wochenBilanzenFuer } = await import("../lib/planSanity.ts");
  const { kraftNetzTag } = await import("../lib/wochenvertrag.ts");
  const MEMBER = new Date("2026-01-05T00:00:00Z");
  const plan = [0, 1, 2, 3, 4, 5, 6].map((i) => ({
    date: shiftIsoDate(HEUTE, i),
    title: i === 6 ? "Ruhetag" : "Lockere Ausfahrt",
    detail: "Locker.",
    durationMin: i === 6 ? 0 : 45,
    sessionTyp: i === 6 ? "ruhe" : "z1z2",
  }));
  const kandidat = (beschwerden) => {
    const k = baueWochenKontext({
      profile: { sport: "laufsport", level: "amateur", memberSince: MEMBER, birthYear: 1990, weeklyGoalHours: 8.5, trainingSkeleton: null, beschwerden },
      races: [],
      heute: HEUTE,
      aktivitaeten: [],
      krank: false,
      terminTage: [],
      rennserien: [],
    });
    const b = wochenBilanzenFuer(plan, k.kontext).find((x) => x.montag === HEUTE);
    return kraftNetzTag(b);
  };
  assert.ok(kandidat(null), "ohne Beschwerde: das Netz traegt die Kraft ein");
  assert.ok(kandidat(KNIE()), "Knie in der Pause, Alltag schmerzfrei: die Kraft bleibt");
  assert.equal(kandidat(WADE()), null, "die Wade schmerzt schon beim Gehen: keine Krafteinheit vom Netz");
});
