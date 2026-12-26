// Was vom Trainingsdokument und den Planungsregeln der Neuaufbau bekommt (lib/planAuswahl.ts).
// Vorher ging an jeden Athleten alles, im Schnitt 120'000 Tokens, und seine Abmachungen gingen
// darin unter (22.12.2026). Zwei Richtungen: weg ist, was ihn nicht betrifft, und was ihn
// betrifft, fehlt nie.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { KAPITEL, REGELN_NUR_WENN, SPORT_LABELS, dokumentAuswahl, planAuswahlAus } = await import("../lib/planAuswahl.ts");
const { frameworkDocFuerPlanung, fullFrameworkDoc } = await import("../lib/frameworkDoc.ts");
const { planSystemRahmen } = await import("../lib/phasePlan.ts");
const { SPORTS } = await import("../lib/framework.ts");

const kontext = (sport, rest = "") => `## Athlet\nMuster, ${sport}/Amateur, Bern\nWochenbudget: 6 h\n\n## Gate\nBei Motocross und Hyrox gilt dasselbe.\n${rest}`;
const doc = (k) => frameworkDocFuerPlanung(planAuswahlAus(k));
const koepfe = (t) => t.split("\n").filter((l) => /^#{2,4} /.test(l));
const hat = (t, anfang) => koepfe(t).some((l) => l.startsWith(anfang));
const regel = (t, nr) => new RegExp(`^\\|\\s*${nr}\\s*\\|`, "m").test(t);

test("die Sportnamen sind dieselben wie im Framework", () => {
  assert.deepEqual([...SPORT_LABELS].sort(), SPORTS.map((s) => s.label).sort());
});

test("jedes Muster trifft wirklich ein Kapitel und eine Regel, sonst bliebe still alles stehen", () => {
  const alle = koepfe(fullFrameworkDoc());
  for (const k of KAPITEL) assert.ok(alle.some((l) => k.kopf.test(l)), `kein Kapitel zu ${k.kopf}`);
  const rahmen = planSystemRahmen().split("\n");
  for (const r of REGELN_NUR_WENN) assert.equal(rahmen.filter((l) => l.startsWith(r.anfang)).length, 1, r.anfang);
});

test("die Bloecke, an denen die Auswahl haengt, heissen im Code wirklich so", () => {
  const q = (f) => readFileSync(new URL(`../lib/${f}`, import.meta.url), "utf8");
  assert.match(q("coach.ts"), /const kontextText = `## Athlet\n/);
  assert.match(q("coach.ts"), /`## Wettkämpfe\\n/);
  assert.match(q("coach.ts"), /`## Anweisungen des Athleten\\n/);
  assert.match(q("coach.ts"), /`Ziel: \$\{profile\.goal\}`/);
  assert.match(q("skeleton.ts"), /"## Wochenskelett /);
  assert.match(q("gelaendeRegeln.ts"), /`## Gelaende-Regeln \(Abschnitt 19, gerechnet fuer /);
  assert.match(q("gelaendeRegeln.ts"), /## Gelaende-Grenzen fuer diese Planung/);
  assert.match(q("rennDiagnostik.ts"), /`## Renn-Diagnostik /);
  assert.match(q("armPump.ts"), /`## Arm-Pump-Protokoll /);
  assert.match(q("sessionVarianten.ts"), /"## Session-Varianten /);
  assert.match(q("plyometrie.ts"), /`## Plyometrie /);
  assert.match(q("framework.ts"), /`TRAININGSLAGER "/);
});

test("unlesbare Sportart: das ganze Dokument, nie weniger", () => {
  assert.equal(planAuswahlAus("## Athlet\nMuster, Curling/Amateur, Bern"), null);
  assert.equal(planAuswahlAus("Kontext"), null);
  assert.equal(doc("Kontext"), frameworkDocFuerPlanung());
  assert.equal(planSystemRahmen(planAuswahlAus("Kontext")), planSystemRahmen());
});

test("Laeufer ohne Rennen: kein Motocross, kein Hyrox, keine Quellen, vom Gelaende nur die Grenzen je Einheit", () => {
  const k = kontext("Laufsport", "\n## Gelaende-Regeln (Abschnitt 19)\n- hoechstens 400 Hm\n");
  const d = doc(k);
  for (const weg of ["### MX ", "### 16.4 ", "### 16.4.11 ", "### Hyrox", "#### 16.5.3 ", "### 16.3 ", "## 18. ", "### 5.12 ", "### 19.5 ", "### 6.5 ", "### 7.4 "]) assert.equal(hat(d, weg), false, weg);
  for (const da of ["## 1. ", "### 1.3 ", "### 4.2 ", "### 5.1 ", "### 5.4.1 ", "### 6.2 ", "## 7. ", "### 8.5 ", "### 8.7 ", "## 11. ", "### 13.4 ", "### 15.1 ", "#### 16.5.2 ", "### 16.6 ", "### 19.2 ", "### 19.7 "]) assert.equal(hat(d, da), true, da);
  assert.equal(regel(d, "R-85"), false, "Rennserie im Motocross");
  assert.equal(regel(d, "R-155"), false, "der Renntag steht als Auftrag da, wenn einer im Fenster liegt (lib/renntagPlan.ts)");
  assert.equal(regel(d, "R-61"), true, "die Streichreihenfolge gilt fuer jede Planung");
  assert.equal(regel(d, "R-66"), true);
  assert.ok(d.length < frameworkDocFuerPlanung().length * 0.7, `${d.length} von ${frameworkDocFuerPlanung().length}`);
});

test("Motocross: seine Kapitel und Regeln sind alle da, das Gelaende nicht", () => {
  const d = doc(kontext("Motocross"));
  for (const da of ["### MX ", "### 16.4 ", "### 16.4.4 ", "### 16.4.7 ", "### 16.4.10 ", "### 16.4.11 ", "### 9.3 Ausnahme"]) assert.equal(hat(d, da), true, da);
  for (const nr of ["R-42", "R-47", "R-48", "R-53", "R-54", "R-85", "R-103", "R-109", "R-111"]) assert.equal(regel(d, nr), true, nr);
  assert.match(d, /An einem Tag mit Motocross steht \*\*nie\*\* eine Krafteinheit/);
  assert.equal(hat(d, "## 19. "), false);
  assert.equal(regel(d, "R-72"), false);
});

test("eine zweite Sportart zaehlt, wo immer sie steht: hybrid, Wettkampf, Wochenskelett, Anweisungen", () => {
  for (const k of [
    kontext("Radsport + Motocross (hybrid)"),
    kontext("Radsport", "\n## Wettkämpfe\n- 2027-03-01 SM Motocross (Prio A)\n"),
    kontext("Radsport", "\n## Wochenskelett (fest vereinbart, gilt dauerhaft)\n- Sa: fix (MX Training)\n"),
    kontext("Radsport", "\n## Anweisungen des Athleten\nSamstags fahre ich Töff.\n"),
  ]) assert.equal(planAuswahlAus(k).mx, true, k);
  assert.equal(planAuswahlAus(kontext("Radsport")).mx, false, "der Regeltext im Gate-Block zaehlt nicht");
  const f = doc(kontext("Fussball"));
  assert.equal(regel(f, "R-103"), true, "zeigt auf Motocross-Kapitel, gilt aber auch fuer Fussball");
  assert.equal(regel(f, "R-111"), false);
});

test("Bergrennen und Trainingslager holen ihre Kapitel zurueck", () => {
  const berg = doc(kontext("Laufsport", "\n## Gelaende-Regeln (Abschnitt 19, gerechnet fuer Sierre-Zinal in 60 Tagen)\n- x\n"));
  for (const da of ["### 19.3 ", "### 19.5 ", "### 19.8 ", "### 19.12 "]) assert.equal(hat(berg, da), true, da);
  assert.equal(hat(doc(kontext("Laufsport", "\n## Wettkämpfe\n- 2027-02-01 Trainingslager Mallorca\n")), "### 16.1 "), true);
});

test("Regeln der Planung: nur zu Bloecken, die im Kontext stehen", () => {
  const ohne = planSystemRahmen(planAuswahlAus(kontext("Laufsport")));
  for (const weg of ["- HYROX (", "- MX (Motocross)", "- PLYOMETRIE (", "- ARM-PUMP (", "- GELAENDE ("]) assert.ok(!ohne.includes(`\n${weg}`), weg);
  for (const da of ["- WOCHENSKELETT (R-35)", "- RUHETAGE", "- KRAFT UEBER DIE SAISON", "- MASTERS (", "- FUELING (13.4)", "- watchEligible"]) assert.ok(ohne.includes(`\n${da}`), da);
  const mit = planSystemRahmen(planAuswahlAus(kontext("Hyrox", "\n## Plyometrie (R-67)\nStufe 2\n")));
  assert.ok(mit.includes("\n- HYROX (") && mit.includes("\n- PLYOMETRIE ("));
});

test("dokumentAuswahl laesst den Text der uebrigen Kapitel unveraendert", () => {
  const voll = frameworkDocFuerPlanung();
  const d = dokumentAuswahl(voll, planAuswahlAus(kontext("Laufsport")));
  for (const teil of d.split(/\n(?=#{2,4} )/).slice(1)) {
    if (/^### 0\./.test(teil)) continue; // Register: dort fallen Zeilen weg
    assert.ok(voll.includes(teil), teil.slice(0, 60));
  }
});
