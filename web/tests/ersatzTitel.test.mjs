// Eine Ersatzzeile der Beschwerden-Sperre ist fuer jeden Leser, der am Titel entscheidet, das,
// was sie ist: eine lockere Einheit (lib/ersatzTitel.ts, seit dem 16.11.2026).
//
// In «…» steht der alte Titel, also die Einheit, die NICHT stattfindet. Vorher las man das
// Zitat: «Locker statt «Maximalkraft Beine + Intervalle»» galt als schwere Beinkraft (das
// Kraft-Abstands-Netz haette Beinarbeit daraus gemacht, waehrend ein Bein schmerzt), als
// Krafteinheit der Woche, ein Zitat mit «Motos» als Fahrtag und MX-Reiz, «Locker statt
// «Feldtest …»» als Leistungstest.
//
// Die Zeilen kommen zuerst aus der Sperre selbst (wendeSperreAn): aendert sie ihre Titel, wird
// dieser Test rot, bevor ein Leser den Ersatz wieder falsch liest.
import { test } from "node:test";
import assert from "node:assert/strict";

const { wendeSperreAn } = await import("../lib/beschwerden.ts");
const { ERSATZ_PRAEFIXE, ersatzArt, istErsatzTitel } = await import("../lib/ersatzTitel.ts");
const { istLeistungstest, testOhneZielwert } = await import("../lib/testOhneZiel.ts");
const { uhrTestOhneZiel } = await import("../lib/uhr/testZiel.ts");
const { istFahrtagTitel } = await import("../lib/rennserie.ts");
const { istMxEinheit } = await import("../lib/mx.ts");
const { istKraftZeile } = await import("../lib/wochenvertrag.ts");
const { istSchwereBeinkraft } = await import("../lib/kraftAbstand.ts");
const { harteTage } = await import("../lib/harteTage.ts");
const { istVo2maxReiz, planDosis } = await import("../lib/reiz.ts");

const HEUTE = "2026-11-16";

/** Liest jeder Leser die Zeile als das, was sie ist — locker, kein Test, nichts Hartes? */
function neutral(z, wer) {
  assert.equal(istErsatzTitel(z.title), true, `${wer}: als Ersatz erkannt`);
  assert.equal(istLeistungstest({ title: z.title, sessionTyp: z.sessionTyp }), false, `${wer}: kein Test`);
  assert.equal(testOhneZielwert({ title: z.title, detail: z.detail, sessionTyp: z.sessionTyp, watchSport: z.watchSport }), null, `${wer}: das Netz laesst ihn stehen`);
  assert.equal(istFahrtagTitel(z.title), false, `${wer}: kein Fahrtag`);
  assert.equal(istMxEinheit(z.title, z.detail), false, `${wer}: keine MX-Einheit`);
  assert.equal(istKraftZeile(z), false, `${wer}: keine Krafteinheit`);
  assert.equal(istSchwereBeinkraft(z), false, `${wer}: keine schwere Beinkraft`);
  assert.equal(istVo2maxReiz(z), false, `${wer}: kein VO2max-Reiz`);
  assert.equal(planDosis(z), null, `${wer}: kein Qualitaetsreiz`);
  const tage = [...harteTage([{ ...z, date: "2026-11-18" }], { heute: HEUTE }).values()];
  assert.ok(tage.every((t) => !t.gegeben && t.reize.length === 0), `${wer}: kein harter Tag`);
  const uhr = { sport: "running", steps: [{ kind: "single", stepType: "interval", durationMinutes: 40, target: { type: "heart_rate", min: 110, max: 140 } }] };
  assert.equal(uhrTestOhneZiel(uhr, z.title).plan, uhr, `${wer}: die Uhr behaelt die Obergrenze des Ersatzes`);
}

test("Die Ersatzzeilen, die die Sperre aus einem Feldtest baut, liest jeder Leser als lockere Einheit", () => {
  const grund = (stufe, art = "schmerz") => ({ stufe, ort: "Wade", id: `b-${stufe}-${art}`, seit: HEUTE, stufeSeit: HEUTE, art });
  const sperre = (familien, alle = null) => ({ familien: new Map(familien), alle, testAb: new Map(), leer: false });
  const feldtest = {
    date: "2026-11-18",
    title: "20-Minuten-Feldtest Lauf (Ankereinheit)",
    detail: "15 Min locker einlaufen mit vier Steigerungen, dann 20 Minuten Testblock, Zielbereich 4:30–4:35/km, danach 10 Min auslaufen.",
    sessionTyp: "schwelle",
    durationMin: 50,
    watchSport: "running",
    watchEligible: true,
  };
  const faelle = [
    ["locker", sperre([["lauf", grund("locker")], ["fussball", grund("locker")]]), "rad"],
    ["Pause, aufs Rad", sperre([["lauf", grund("pause")], ["fussball", grund("pause")]]), "rad"],
    ["Pause, ohne Rad", sperre([["lauf", grund("pause")], ["fussball", grund("pause")]]), "offen"],
    ["Warnzeichen", sperre([], grund("pause", "warnzeichen")), "rad"],
  ];
  const titel = new Set();
  for (const [name, s, ersatz] of faelle) {
    const r = wendeSperreAn([feldtest], s, { heute: HEUTE, hauptsport: "laufsport", ersatz });
    assert.equal(r.geaendert.length, 1, `${name}: die Sperre ersetzt den Test`);
    const e = r.geaendert[0].ersatz;
    titel.add(e.title);
    assert.notEqual(ersatzArt(e.title), null, `${name}: die Sperre erkennt ihre eigene Zeile streng`);
    neutral(e, `${name} «${e.title}»`);
  }
  assert.ok(titel.size >= 3, `mehrere Arten Ersatz geprueft: ${[...titel].join(" | ")}`);
});

test("Die strengen Anfaenge der Sperre liest auch jeder andere Leser als Ersatz", () => {
  for (const [art, praefix] of Object.entries(ERSATZ_PRAEFIXE)) {
    const titel = `${praefix}Feldtest 20 Min»`;
    assert.equal(ersatzArt(titel), art, titel);
    assert.equal(istErsatzTitel(titel), true, `locker gelesen: ${titel}`);
  }
  // Streng heisst: genau der Anfang der Sperre. Ein Titel des Modells ist fuer sie kein eigener Ersatz.
  assert.equal(ersatzArt("Locker statt Intervalle"), null);
  assert.equal(ersatzArt("locker statt «Feldtest»"), null);
  assert.equal(istErsatzTitel("Locker statt Intervalle"), true, "fuer die anderen Leser aber locker");
});

test("Ein Zitat mit Kraft, Motos oder VO2max im alten Titel macht den Ersatz nicht hart", () => {
  // So schreibt die Sperre eine harte Einheit in «nur locker» oder bei einer Stelle am Bein:
  // «Locker statt «<alter Titel>»», z1z2, gleiche Dauer, ohne Arbeitszeit.
  for (const alt of [
    "Maximalkraft Beine + Intervalle",
    "Kraft + Schwelle 3x10 Min",
    "Technik und Sprünge, danach Motos 3x15 Min",
    "Strecke Frauenfeld: 4x Motos à 15 Min",
    "VO2max 5x3 Min auf dem Peloton",
    "Feldtest Stetten–Mellingen — 20-Min-Zeitfahren",
  ]) {
    neutral({ title: `Locker statt «${alt}»`, detail: "45 Min locker im Grundlagenbereich, ohne Antritte und ohne Steigerungen.", sessionTyp: "z1z2", arbeitMin: null, durationMin: 45, watchSport: null }, alt);
  }
  // Die echten Einheiten bleiben, was sie sind.
  assert.equal(istSchwereBeinkraft({ title: "Maximalkraft Beine + Intervalle", detail: "", sessionTyp: "hit" }), true);
  assert.equal(istKraftZeile({ title: "Kraft + Schwelle 3x10 Min", sessionTyp: "schwelle" }), true);
  assert.equal(istFahrtagTitel("Strecke Frauenfeld: 4x Motos à 15 Min"), true);
  assert.equal(istMxEinheit("Motocross Training", ""), true);
  assert.equal(istLeistungstest({ title: "Feldtest Stetten–Mellingen — 20-Min-Zeitfahren" }), true);
});

test("die Sperre liest ihre eigenen Zeilen mit derselben Funktion — keine zweite Liste der Anfaenge", async () => {
  const { readFileSync } = await import("node:fs");
  const quelle = readFileSync(new URL("../lib/beschwerden.ts", import.meta.url), "utf8");
  // Seit dem 17.11.2026 kommen aus derselben Datei auch die Titel der Kraft-Ersatzzeilen (KRAFT_ERSATZ_PRAEFIXE).
  assert.match(quelle, /import \{[^}]*\bersatzArt\b[^}]*\} from "\.\/ersatzTitel";/, "lib/beschwerden.ts liest ersatzArt nicht aus lib/ersatzTitel.ts");
  assert.doesNotMatch(quelle, /function ersatzArt\(|const ERSATZ_TITEL\b/, "lib/beschwerden.ts hat wieder eine eigene Fassung der Titelanfaenge");
  // Jeder Anfang, den die Sperre schreibt, steht in ERSATZ_PRAEFIXE (sonst laese sie ihn nicht als Ersatz).
  for (const vorlage of quelle.matchAll(/title: `([^`$]*)\$\{/g)) {
    const anfang = vorlage[1];
    if (!/statt|ohne|Pause/.test(anfang)) continue;
    assert.ok(Object.values(ERSATZ_PRAEFIXE).some((p) => anfang.startsWith(p)), `«${anfang}» fehlt in ERSATZ_PRAEFIXE`);
  }
});
