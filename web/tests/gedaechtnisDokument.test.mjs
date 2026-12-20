// Ein eingelesenes Dokument im Chat (20.12.2026).
//
// Ein Athlet lud seinen Plan als PDF hoch. Gelesen wurde es (21 s, ohne
// Fehler), im Chat kam davon aber nur der Anfang an: jeder Gedaechtnis-Eintrag
// war dort auf 900 Zeichen gekuerzt, auch ein Dokument. Ein PDF mit 7'000
// Zeichen ging mit 925 in die Antwort auf den Upload, waehrend die Planung
// 12'000 bekam. Der Coach sollte den Plan uebernehmen und kannte nur Woche 1.
//
// Dazu stand dasselbe Dokument bei jedem Stichwort-Treffer ein zweites Mal im
// fluechtigen Block "Dazu passend aus dem Gedaechtnis", ungekuerzt.
import { test } from "node:test";
import assert from "node:assert/strict";

const { selectRelevantMemory, istDokumentEintrag } = await import("../lib/engines/memory.ts");
const { MEMORY_VOLL_OPTS, MEMORY_PLANUNG_OPTS, jetztBlock } = await import("../lib/coach.ts");

const TAG = 86_400_000;
const jetzt = Math.floor(Date.now() / TAG) * TAG;
const vor = (tage) => new Date(jetzt - tage * TAG + 8 * 3_600_000);
// Eigene Woerter je Eintrag, sonst fasst das Entdoppeln aehnliche zusammen.
const eigen = (i, k) => `merk${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + (Math.floor(i / 26) % 26))}${"xyzw"[k]}`;

/** Ein Dokument mit `laenge` Zeichen Inhalt und einer Schlusszeile, an der man sieht, ob es ganz ist. */
function dokument(id, tage, laenge, name = "plan.pdf") {
  const satz = `Woche ${eigen(tage, 0)}: drei Laeufe ${eigen(tage, 1)}, ein Longrun ${eigen(tage, 2)}. `;
  const ende = `Ende des Dokuments ${id}.`;
  const rumpf = satz.repeat(Math.ceil(laenge / satz.length)).slice(0, laenge - ende.length);
  return { id, source: `pdf:${name}`, createdAt: vor(tage), content: `${name}:\n${rumpf}${ende}` };
}

test("Chat bei voller Tiefe: ein PDF mit 7'000 Zeichen kommt ganz an, nicht mit 900", () => {
  const sel = selectRelevantMemory([dokument("a", 0, 7_000)], "", MEMORY_VOLL_OPTS);
  assert.ok(sel.text.includes("Ende des Dokuments a."), `nur ${sel.zeichen} Zeichen im Chat`);
  assert.ok(sel.zeichen > 7_000);
});

test("Chat: so viel vom Dokument wie die Planung — und darueber gekuerzt", () => {
  assert.equal(MEMORY_VOLL_OPTS.dokumentMaxZeichen, MEMORY_PLANUNG_OPTS.dokumentMaxZeichen, "Chat und Planung sehen dasselbe Dokument");
  const sel = selectRelevantMemory([dokument("lang", 0, 20_000)], "", MEMORY_VOLL_OPTS);
  assert.ok(!sel.text.includes("Ende des Dokuments lang."), "ein Dokument ueber der Grenze bleibt gekuerzt");
  assert.ok(sel.text.includes("…"), "mit Auslassungszeichen");
  assert.ok(sel.zeichen > MEMORY_VOLL_OPTS.dokumentMaxZeichen && sel.zeichen < MEMORY_VOLL_OPTS.dokumentMaxZeichen + 200, `${sel.zeichen} Zeichen`);
});

test("Ein langes Dokument verdraengt keine Abmachung: die Auswahl ist dieselbe wie mit kurzen Dokumenten", () => {
  const memory = [];
  // Rauschen aus einer harten Kategorie, das das Budget fuellt (wie in gedaechtnisHunderte).
  for (let i = 0; i < 360; i++) {
    memory.push({ id: `n${i}`, source: i % 3 ? "coach-memo" : "chat", createdAt: vor(1 + (i % 40)), content: `Ernaehrung ${eigen(i, 0)} ${eigen(i, 1)} ${eigen(i, 2)}: ${"Kohlenhydrate und kcal am Trainingstag beobachtet ".repeat(6)}${eigen(i, 3)}` });
  }
  const abmachungen = ["doppel", "ruhe", "samstag", "arzt"];
  memory.push({ id: "doppel", source: "coach-memo", createdAt: vor(90), content: "Feste Doppeltage-Abmachung: Di und Do sind Doppeleinheiten — morgens Lauf, abends Kraft." });
  memory.push({ id: "ruhe", source: "manual", createdAt: vor(95), content: "Mo und Fr Ruhetag." });
  memory.push({ id: "samstag", source: "coach-memo", createdAt: vor(85), content: "Fix: Samstag ist der Longrun-Tag mit dem Verein." });
  memory.push({ id: "arzt", source: "arzt", createdAt: vor(120), content: "Aerztlich: keine Spruenge bis zur Kontrolle." });
  // Ein echter Plan nennt Wochentage und zaehlt damit wie eine Abmachung
  // (kategorisiere: "termin"), kommt also auch hier sicher in die Auswahl.
  const woche = "Montag: Ruhetag. Dienstag: 6x1000 m Intervalle. Mittwoch: 45 min locker. Samstag: Longrun 18 km. ";
  memory.push({ id: "frisch", source: "pdf:kjetil.pdf", createdAt: vor(0), content: `kjetil.pdf:\n${woche.repeat(110)}Ende des Dokuments frisch.` });
  memory.sort((a, b) => b.createdAt - a.createdAt);

  const neu = selectRelevantMemory(memory, "", MEMORY_VOLL_OPTS);
  // Der Stand vor dem 20.12.: jedes Dokument mit maxZeichen wie jeder Eintrag.
  const alt = selectRelevantMemory(memory, "", { ...MEMORY_VOLL_OPTS, dokumentMaxZeichen: undefined, dokumentZusatzZeichen: undefined });

  assert.deepEqual(neu.eintraege.map((e) => e.id), alt.eintraege.map((e) => e.id), "dieselben Eintraege wie vorher");
  for (const id of abmachungen) assert.ok(neu.eintraege.some((e) => e.id === id), `${id} fehlt`);
  assert.ok(neu.eintraege.some((e) => e.id === "frisch"), "der frisch hochgeladene Plan ist dabei");
  assert.ok(neu.text.includes("Ende des Dokuments frisch."), "und zwar ganz");
  assert.ok(!alt.text.includes("Ende des Dokuments frisch."), "vorher nur sein Anfang");
  assert.ok(
    neu.zeichen <= MEMORY_VOLL_OPTS.budgetZeichen + MEMORY_VOLL_OPTS.dokumentZusatzZeichen + 2 * MEMORY_VOLL_OPTS.maxZeichen,
    `${neu.zeichen} Zeichen`,
  );
});

test("Mehrere Dokumente: die neuesten ganz, was nicht mehr passt, kurz — keines faellt heraus", () => {
  const memory = [
    dokument("d1", 1, 11_000, "eins.pdf"),
    dokument("d2", 2, 11_000, "zwei.pdf"),
    dokument("d3", 3, 11_000, "drei.pdf"),
    dokument("d4", 4, 11_000, "vier.pdf"),
    { id: "notiz", source: "coach-memo", createdAt: vor(5), content: "Mo und Fr Ruhetag." },
  ];
  const sel = selectRelevantMemory(memory, "", MEMORY_VOLL_OPTS);
  assert.deepEqual(sel.eintraege.map((e) => e.id), ["d1", "d2", "d3", "d4", "notiz"], "alle vier Dokumente und die Notiz sind dabei");
  for (const id of ["d1", "d2", "d3"]) assert.ok(sel.text.includes(`Ende des Dokuments ${id}.`), `${id} sollte ganz sein`);
  assert.ok(!sel.text.includes("Ende des Dokuments d4."), "das aelteste passt nicht mehr ganz");
  assert.ok(sel.zeichen <= MEMORY_VOLL_OPTS.budgetZeichen + MEMORY_VOLL_OPTS.dokumentZusatzZeichen, `${sel.zeichen} Zeichen`);
});

test("Planung unveraendert: ohne dokumentZusatzZeichen zaehlt das Dokument schon in der Auswahl lang", () => {
  assert.equal(MEMORY_PLANUNG_OPTS.dokumentZusatzZeichen, undefined);
  const sel = selectRelevantMemory([dokument("p", 3, 9_000)], "", MEMORY_PLANUNG_OPTS);
  assert.ok(sel.text.includes("Ende des Dokuments p."));
});

test("Dazu passend aus dem Gedaechtnis: kein Dokument mehr, auch nicht bei einem Stichwort-Treffer", () => {
  const memory = [dokument("treffer", 0, 7_000)];
  for (let i = 0; i < 15; i++) {
    memory.push({ id: `n${i}`, source: "coach-memo", createdAt: vor(i + 1), content: `Notiz ${eigen(i, 0)} Krafttraining Beobachtung ${"mit eigenem Inhalt ".repeat(20)}` });
  }
  const engine = { memoryBasisAnzahl: 10, memoryTrefferAnzahl: 6, memoryMaxZeichen: 400, memoryBudgetZeichen: 2000 };
  const frage = `Kannst du den Longrun ${eigen(0, 2)} aus Woche ${eigen(0, 0)} uebernehmen?`;
  const block = jetztBlock({ timezone: "Europe/Zurich", city: "Bern" }, null, { memory, frage, engineSettings: engine });
  assert.ok(!block.includes("Ende des Dokuments treffer."), "das Dokument steht im Gedaechtnis-Block, nicht ein zweites Mal hier");
  assert.ok(!block.includes("plan.pdf:"), "auch nicht gekuerzt");
});

test("istDokumentEintrag erkennt PDF, Fremdplan und Phasenplan an der Herkunft", () => {
  for (const source of ["pdf:plan.pdf", "plan:alt", "phaseplan:2026"]) assert.equal(istDokumentEintrag({ source }), true, source);
  for (const source of ["coach-memo", "manual", "chat", "arzt", null]) assert.equal(istDokumentEintrag({ source }), false, String(source));
});
