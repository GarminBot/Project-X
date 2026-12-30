// Grundmodell nach Sportart (Fynns Delta vom 14.11.2026): Laufen, Triathlon, Langlauf, Rad und MTB
// planen kontinuierlich, ohne Blockwoche; Hyrox, MX, Fussball und Fitness behalten ihren Zyklus.
//
// Die Rechnung pruefen masters, deloadwoche, intensitaet, planPruefKontext, mehrsport und saison.
// Hier steht, was sonst niemand prueft: dass kein Text, den Modell oder Athlet lesen, die
// Blockwoche weiter verspricht, die es fuer diese Sportarten nicht mehr gibt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { grundmodell, mitAusdauerkern } from "../lib/grundmodell.ts";
import { LEVELS, getCocktail, mesocyclePhase } from "../lib/framework.ts";
import { schwellenFormatText } from "../lib/schwellenFormat.ts";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const KONTINUIERLICH = ["laufsport", "triathlon", "ski", "radsport", "mtb"];
const EIGEN = ["hyrox", "mx", "fussball", "fitness"];

test("die Zuordnung: fuenf Sportarten mit Ausdauerkern, vier mit eigenem Zyklus", () => {
  for (const s of KONTINUIERLICH) {
    assert.equal(grundmodell(s), "kontinuierlich", s);
    assert.equal(mitAusdauerkern(s), true, s);
  }
  for (const s of [...EIGEN, null, undefined, "golf"]) {
    assert.equal(grundmodell(s), "eigen", String(s));
    assert.equal(mitAusdauerkern(s), false, String(s));
  }
});

test("die Phase im Rueckfall: 'Aufbau' statt 'HIT-Block' und 'LIT' — in jeder Rotationswoche", () => {
  for (const s of KONTINUIERLICH) {
    for (const w of [1, 2, 3, 4]) {
      const p = mesocyclePhase(w, "amateur", null, s);
      assert.match(p.label, /^Aufbau/, `${s} Woche ${w}`);
      assert.doesNotMatch(`${p.label} ${p.focus}`, /HIT-Block|1 HIT-\/Schwelleneinheit|Block/, `${s} Woche ${w}`);
    }
  }
  assert.equal(mesocyclePhase(1, "amateur", null, "hyrox").label, "HIT-Block");
  assert.equal(mesocyclePhase(1, "einsteiger", null, "laufsport").label, "Lineare Progression");
});

test("die Level-Beschreibung auf /profil verspricht kein 3:1-Blockmodell", () => {
  for (const l of LEVELS) assert.doesNotMatch(l.description, /Blockmodell|3:1/, l.id);
  assert.match(LEVELS.find((l) => l.id === "amateur").description, /jede Woche Qualitätsreize nach deinen Wochenstunden/);
});

test("die Cocktails der Sportarten mit Ausdauerkern nennen keine Blockwoche", () => {
  for (const s of KONTINUIERLICH) {
    for (const l of ["amateur", "elite"]) {
      const c = getCocktail(s, l);
      assert.doesNotMatch(`${c.lit} ${c.hit}`, /Blockwoche|in der Blockwoche|1× Schwelle|1 Schwelleneinheit/, `${s}/${l}`);
    }
  }
});

test("die Planungsregeln: Schluessel-Tag, Saisonphase und Masters passen zum neuen Modell", () => {
  const plan = lies("../lib/phasePlan.ts");
  assert.match(plan, /"schluessel" fuellst du mit einem Qualitaetsreiz der Woche \(Schwelle, VO2max oder Wettkampftempo; in einer Blockwoche HIT\)/);
  assert.doesNotMatch(plan, /je nach Zykluswoche mit HIT \(Blockwoche\) oder Schwelle \(LIT-Woche\)/);
  assert.match(plan, /der Wochenrhythmus der Sportart \(Umfang, Entlastung, Test; bei Hyrox, MX, Fussball und Fitness auch die Blockwoche\)/);
  // Die Masters-Regel der Planung sagt dasselbe wie die Masters-Zeile im Kontext (seit dem 11.11.2026
  // hoechstens 14 Tage zwischen zwei VO2max-Reizen). Bis zum 16.11. stand hier "alle 2-3 Wochen".
  assert.match(plan, /- MASTERS \(R-83, 1\.3\): [^\n]*mind\. alle 1-2 Wochen \(hoechstens 14 Tage Abstand\)/);
  assert.doesNotMatch(plan, /alle 2-3 Wochen ein echter VO2max-Reiz/);
  assert.match(lies("../lib/skeleton.ts"), /schluessel = ein Qualitaetsreiz der Woche \(Schwelle, VO2max oder Wettkampftempo; in einer Blockwoche HIT\)/);
});

test("die Format-Rotation rotiert von Woche zu Woche, nicht 'ueber die Bloecke'", () => {
  const text = schwellenFormatText({
    gilt: true,
    format: { name: "Langintervalle", struktur: "3 x 10 Min", band: "an der Schwelle", pause: "2 Min", zweck: "Test" },
    blockwoche: 1,
    naechstes: "Kurzintervalle",
  });
  assert.match(text, /rotiert bewusst von Woche zu Woche \(naechste Woche: Kurzintervalle\)/);
  assert.doesNotMatch(text, /Blockwoche|Bloecke/);
});

test("feste Texte an Athleten versprechen keine Blockwoche", () => {
  for (const datei of ["../lib/zustandstexte.ts", "../lib/fundament.ts"]) {
    const ohneKommentare = lies(datei)
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .split("\n")
      .filter((l) => !/^\s*(\/\/|\*)/.test(l))
      .join("\n");
    assert.doesNotMatch(ohneKommentare, /Blockwoche/, datei);
  }
});

// ── Befunde des Pruefers vom 16.11.2026 ──────────────────────────────────────

const hartTag = (t) => t.sessionTyp === "hit" || t.sessionTyp === "schwelle";
const tageAuseinander = (a, b) => Math.abs(Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86_400_000;

test("Standardplan mit Skelett: harte Tage nie direkt nacheinander, auch nicht neben einem Match — und der VO2max-Reiz bleibt einer", async () => {
  const { generateWeekPlan } = await import("../lib/planner.ts");
  const { normalisiereSkelett } = await import("../lib/skeleton.ts");
  const sk = (eintraege) => normalisiereSkelett({ eintraege, gesetztAm: "2026-11-01T00:00:00.000Z", quelle: "chat" });
  const faelle = [
    [{ tag: "Mi", rolle: "fix", sport: "fussball", hinweis: "Matchli", freiwillig: true }, { tag: "So", rolle: "grundlage", hinweis: "Longrun" }],
    [{ tag: "So", rolle: "grundlage" }],
    [{ tag: "Do", rolle: "schluessel" }],
    [{ tag: "Sa", rolle: "fix", sport: "fussball", hinweis: "Match" }],
    [{ tag: "Di", rolle: "fix", sport: "fussball", hinweis: "Match" }, { tag: "Do", rolle: "fix", sport: "fussball", hinweis: "Training" }],
  ];
  let mitMatch = 0;
  for (const eintraege of faelle) {
    for (const sport of ["laufsport", "radsport"]) {
      for (const start of ["2026-11-16", "2026-11-19", "2026-11-22"]) {
        const p = generateWeekPlan(sport, "amateur", 2, start, sk(eintraege), false);
        const harte = [...new Set(p.filter(hartTag).map((t) => t.date))];
        const match = p.filter((t) => t.sessionTyp === "fix" && /Match/.test(`${t.title} ${t.detail}`)).map((t) => t.date);
        if (match.length > 0) mitMatch++;
        const alle = [...new Set([...harte, ...match])].sort();
        const dicht = alle.some((d, i) => i > 0 && tageAuseinander(d, alle[i - 1]) < 2);
        assert.equal(dicht, false, `${sport} ab ${start}, ${eintraege.map((e) => e.tag + " " + e.rolle).join(", ")}: ${p.map((t) => `${t.day}:${t.sessionTyp}`).join(" ")}`);
      }
    }
  }
  assert.ok(mitMatch >= 12, `das Match steht im Plan (${mitMatch})`);
  const p = generateWeekPlan("laufsport", "amateur", 2, "2026-11-16", sk([{ tag: "So", rolle: "grundlage" }]), false);
  assert.ok(p.some((t) => t.title === "VO2max oder Wettkampftempo" && t.sessionTyp === "hit"), p.map((t) => t.title).join(" | "));
  assert.ok(p.some((t) => t.title === "Schwelleneinheit" && t.sessionTyp === "schwelle"), p.map((t) => t.title).join(" | "));
});

test("Standardplan ueber die Wochengrenze: ein harter Tag direkt nach einem harten wird locker", async () => {
  const { standardplanMitAbstand } = await import("../lib/planner.ts");
  const z = (date, sessionTyp, title = sessionTyp) => ({ date, day: "", title, detail: "", sessionTyp, startTime: null, status: "geplant" });
  const tage = [z("2026-11-22", "schwelle"), z("2026-11-23", "hit", "VO2max oder Wettkampftempo"), z("2026-11-25", "schwelle")];
  const r = standardplanMitAbstand(tage, "laufsport");
  assert.deepEqual(r.map((t) => t.sessionTyp), ["schwelle", "z1z2", "schwelle"]);
  // Nur die Ausfuehrung (lib/nurAusfuehrung.ts, 23.11.2026): kein "zwischen zwei harten Tagen …".
  assert.equal(r[1].detail, "Locker im Grundlagenbereich.");
  assert.doesNotMatch(r[1].detail, /ß/);
  assert.equal(standardplanMitAbstand([z("2026-11-23", "hit")], "laufsport", ["2026-11-22"])[0].sessionTyp, "z1z2", "auch nach einer gespeicherten Zeile");
  assert.equal(standardplanMitAbstand([z("2026-11-24", "hit")], "laufsport", ["2026-11-22"])[0].sessionTyp, "hit", "48 h reichen");
  for (const sport of ["mx", "hyrox", "fussball"]) {
    assert.deepEqual(standardplanMitAbstand(tage, sport).map((t) => t.sessionTyp), ["schwelle", "hit", "schwelle"], sport);
  }
  // Saat und beide Rueckfaelle ohne Zeile rechnen EINE Funktion (lib/plan.ts standardplanBis):
  // Kalenderwochen ab Montag, Abstand auch zu gespeicherten harten Zeilen. Das Verhalten pruefen
  // tests/standardplanSaat ("der Inhalt ist derselbe wie vorher", "Die Rueckfaelle …"). Seit dem
  // 23.12.2026 geht jede der drei Stellen durch die Gesundheits-Sperren (mitGesundheitsSperren).
  const plan = lies("../lib/plan.ts");
  assert.match(plan, /for \(let start = wochenMontag\(von\); start <= bis; start = shiftDateStr\(start, 7\)\)/, "Kalenderwochen ab Montag");
  assert.match(plan, /const zuSaeen = \(await mitGesundheitsSperren\(userId, profile, standardplanBis\(profile, today, zielEnde, harteDatenAus\(vorhandene\), belegt\), today\)\)/, "die Saat");
  assert.match(plan, /plan: \(await mitGesundheitsSperren\(userId, profile, standardplanBis\(profile, today, genauBis, harteDatenAus\(custom\)\), today\)\)/, "der Rueckfall von getActivePlan");
  assert.match(plan, /: \(\(await mitGesundheitsSperren\(\s*userId,\s*profile,\s*standardplanBis\(profile, today, shiftDateStr\(roughStart, 6\), harteDatenAus\(custom\), new Set\(custom\.map\(\(w\) => w\.date\)\)\)/, "der Rueckfall der Vorschau");
  assert.equal(plan.match(/generateWeekPlan\(/g)?.length, 1, "generateWeekPlan nur noch in standardplanBis");
});

test("Neuaufbau: die Untergrenze nach Wochenstunden zaehlt im Zweitversuch, nur mit Platz und ohne Abmachung", async () => {
  const { katalogLuecke } = await import("../lib/wochenvertrag.ts");
  const q = (mehr = {}) => ({ min: 2, max: 3, ist: 1, tage: [], ausgenommen: null, minBeurteilbar: true, vereinbart: false, platz: ["2026-11-20"], ...mehr });
  const bilanz = (mehr) => ({ montag: "2026-11-16", sonntag: "2026-11-22", qualitaet: q(mehr) });
  assert.match(katalogLuecke(bilanz()), /1 harte Einheit \(Schwelle oder HIT\) geplant — die Untergrenze nach Wochenstunden ist 2\./);
  assert.match(katalogLuecke(bilanz({ ist: 0 })), /keine harte Einheit \(Schwelle oder HIT\) geplant/);
  assert.equal(katalogLuecke(bilanz({ ist: 2 })), null);
  assert.equal(katalogLuecke(bilanz({ platz: [] })), null, "ohne Platz mit Abstand verfaellt der Reiz");
  assert.equal(katalogLuecke(bilanz({ vereinbart: true })), null, "eine Abmachung meldet qualitaetBefund");
  assert.equal(katalogLuecke(bilanz({ ausgenommen: "Entlastungswoche (Zyklus)" })), null);
  assert.equal(katalogLuecke(bilanz({ minBeurteilbar: false })), null, "eine halbe Woche wird nicht beurteilt");
  assert.equal(katalogLuecke({ montag: "2026-11-16", sonntag: "2026-11-22", qualitaet: null }), null);
  assert.match(
    lies("../lib/plan.ts"),
    /qualitaetBefund\(b\)\?\.text \?\?\s*\(!o\.ohneKatalog && katalogAm\(kontext\.sport, b\.montag, kontext\.blockOption\) && !kontext\.fundament \? katalogLuecke\(b\) : null\)/,
    "nur mit Ausdauerkern, nicht in einer Woche der Blockphase und nicht in der Fundamentphase",
  );
  // Nur die Umplanung einer Woche darf eine harte Einheit verfallen lassen (R-158), und nur sie zaehlt ohne.
  assert.match(lies("../lib/plan.ts"), /o: \{ ohneKatalog\?: boolean \} = \{\},\n\): string\[\]/, "ohne Angabe zaehlt die Untergrenze");
  assert.ok(!/ohneKatalog: true/.test(lies("../lib/plan.ts")), "der Neuaufbau zaehlt immer mit");
});

test("Framework-Block: Fundamentphase und Masters ueber 10 h nennen keine Zahl, die anderswo nicht gilt", async () => {
  const { buildFrameworkContext } = await import("../lib/framework.ts");
  const { mastersRahmen } = await import("../lib/masters.ts");
  const fundament = (schwelleJeWoche) =>
    buildFrameworkContext("laufsport", "amateur", null, [], "2026-11-16", { zyklus: null, lager: null, fundament: { schwelleJeWoche } }, 8);
  const wieder = fundament(1);
  assert.match(wieder, /Intensitaet: Fundamentphase — genau 1 Schwelleneinheit je Woche, nichts ueber der Schwelle/);
  assert.doesNotMatch(wieder, /\d(-\d)? Qualitaetsreize je Woche/);
  assert.match(wieder, /\| HIT in der Fundamentphase nach ihrem Block \|/);
  assert.match(fundament(null), /Intensitaet: Fundamentphase der Einsteiger/);
  const ohne = buildFrameworkContext("laufsport", "amateur", null, [], "2026-11-16", { zyklus: null, lager: null, fundament: null }, 8);
  assert.match(ohne, /Bei 8 h\/Woche: 2-3 Qualitaetsreize je Woche/);

  const rahmen = mastersRahmen({ alter: 52, sport: "laufsport", level: "amateur", wochenstunden: 12 });
  assert.ok(rahmen);
  const m = buildFrameworkContext("laufsport", "amateur", null, [], "2026-11-16", undefined, 12, null, { rahmen });
  assert.match(m, /Bei 12 h\/Woche: 2 Qualitaetsreize je Woche/);
  assert.match(m, /Ab 45 hoechstens 2 harte Tage: ein weiterer Reiz hoechstens als kurzer Sub-Schwellen-Block/);
  assert.doesNotMatch(m, /3-4 Qualitaetsreize|: 3 Qualitaetsreize/);
  const unter10 = buildFrameworkContext("laufsport", "amateur", null, [], "2026-11-16", undefined, 8, null, {
    rahmen: mastersRahmen({ alter: 52, sport: "laufsport", level: "amateur", wochenstunden: 8 }),
  });
  assert.match(unter10, /Bei 8 h\/Woche: 2 Qualitaetsreize je Woche/);
  const elite = buildFrameworkContext("laufsport", "elite", null, [], "2026-11-16", undefined, 12, null);
  assert.match(elite, /Bei 12 h\/Woche: 3-4 Qualitaetsreize je Woche/);
  assert.match(elite, /Double-Threshold-Tag \(zwei Schwelleneinheiten am selben Tag\) nur mit mindestens drei Jahren Trainingsalter/);
  assert.doesNotMatch(elite, /Ab 45 hoechstens/);

  const coach = lies("../lib/coach.ts");
  assert.match(coach, /fundament: fundament\.steuerung\.laeuft \? \{ schwelleJeWoche: fundament\.steuerung\.schwelleJeWoche \} : null,/);
  // Mehrsport: in der Fundamentphase das Level des Zyklus, in der Entlastungswoche eine harte Einheit.
  assert.match(coach, /const entlastung = !serieAktiv && zyklusLage\(profile\.memberSince, today, zyklusLevel\)\.testwoche;/);
  assert.match(coach, /mehrsportRegeln\(\{\s*sport: profile\.sport,\s*level: zyklusLevel,/);
});

test("das Trainingsdokument fuehrt den neuen Zyklus selbst — Planung und Nachschlagen brauchen keinen Vorspann mehr", async () => {
  const { frameworkSection } = await import("../lib/frameworkDoc.ts");
  const eins = frameworkSection(1)?.inhalt ?? "";
  // Der Kasten zum Grundmodell steht VOR dem alten Wortlaut zur Blockwoche.
  const kasten = eins.indexOf("**Grundmodell nach Sportart (Übernahme aus dem Delta vom 14.11.2026, geht dem Rest dieses Abschnitts vor):**");
  assert.ok(kasten >= 0 && kasten < eins.indexOf("**Prinzip:**"), "der Kasten fehlt oder steht nach dem Blockmodell");
  assert.match(eins, /\| Laufen, Triathlon, Langlauf \| Kontinuierlich: Qualitätsreize jede Woche nach Wochenstunden/);
  assert.match(eins, /\| Hyrox, MX, Fussball, Fitness \| Blockmodell wie unten/);
  // 1.1: der Katalog statt der «Fundament-Schwelle».
  assert.match(eins, /\| unter 6 h \| 2 \|/);
  assert.match(eins, /\| 6–10 h \| 2–3 \|/);
  assert.match(eins, /\| über 10 h \| 3 \(\+1\) \|/);
  assert.doesNotMatch(eins, /Fundament-Schwelle/);
  assert.doesNotMatch(eins, /Bei aufeinanderfolgenden HIT-Blockwochen \(Abschnitt 1\)/);
  // 1.3: VO2max-Erhalt fuer alle, Masters mit dem Wochenstandard.
  assert.match(eins, /Erhaltungsmodus und Entwicklungsblock gelten seither für alle ausser Einsteigern/);
  // Abschnitt 4: keine Level-Tabellen der Ausdauersportarten mehr, Hyrox/MX/Fussball/Fitness bleiben.
  const vier = frameworkSection(4)?.inhalt ?? "";
  for (const alt of ["### Radsport", "### MTB", "### Laufsport", "### Triathlon", "### Skifahren"]) {
    assert.ok(!vier.includes(alt + "\n"), `${alt} steht noch als Level-Tabelle da`);
  }
  assert.match(vier, /### Ausdauersportarten \(Laufen, Triathlon, Langlauf, Rad, MTB\)/);
  for (const bleibt of ["### Hyrox", "### Fitness/Allgemein", "### Fußball", "### MX (Motocross)"]) assert.ok(vier.includes(bleibt), bleibt);
  // Register: R-01 nennt das Grundmodell, R-51 den Katalog.
  const register = frameworkSection(0)?.inhalt ?? "";
  assert.match(register, /\| R-01 \| Standard-Zykluslauf \| \*\*Grundmodell nach Sportart \(Übernahme 14\.11\.2026\):\*\*/);
  assert.match(register, /\| R-51 \|[^\n]*Reiz-Mindestkatalog 1\.1/);

  // Der Vorspann beim Nachschlagen und der Vorrang-Satz im Planungsprompt sind weg.
  const tool = await import("../lib/frameworkTool.ts");
  assert.equal(tool.ZYKLUS_STAND, undefined);
  const text = await tool.executeFrameworkTool("probe", { abschnitt: 1 });
  assert.doesNotMatch(text, /\[STAND 16\.11\.2026/);
  assert.match(text, /Grundmodell nach Sportart/);
  assert.doesNotMatch(lies("../lib/phasePlan.ts"), /Wo das Dokument und die Regeln hier voneinander abweichen/);
  // Die Einrichtung verspricht keine Blockzyklen mehr.
  for (const datei of ["../lib/einrichten.ts", "../lib/levelRule.ts"]) assert.doesNotMatch(lies(datei), /Blockzykl/, datei);
});
