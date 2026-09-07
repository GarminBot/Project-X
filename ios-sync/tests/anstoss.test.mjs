// Der Entpreller (src/anstoss.ts) mit einem Zeitgeber aus Papier.
import { test } from "node:test";
import assert from "node:assert/strict";

const { erzeugeAnstoss } = await import("../src/anstoss.ts");

/** Timer, der erst feuert, wenn man ihn anstoesst. */
function papierTimer() {
  const faellig = [];
  return {
    setTimeout: (fn, ms) => {
      const id = { fn, ms };
      faellig.push(id);
      return id;
    },
    clearTimeout: (id) => {
      const i = faellig.indexOf(id);
      if (i >= 0) faellig.splice(i, 1);
    },
    /** Alle wartenden Timer feuern. */
    async tick() {
      const jetzt = faellig.splice(0);
      for (const t of jetzt) t.fn();
      await new Promise((r) => setImmediate(r));
    },
    offen: () => faellig.length,
  };
}

test("190 Ereignisse in der Wartezeit ergeben genau EINEN Lauf, mit allen Typen", async () => {
  const timer = papierTimer();
  const laeufe = [];
  const a = erzeugeAnstoss({ starte: async (typen) => { laeufe.push(typen); }, verzoegerungMs: 1500, timer });
  for (let i = 0; i < 190; i++) a.melde(`Typ${i}`);
  assert.equal(timer.offen(), 1, "ein Timer, nicht 190");
  assert.equal(a.stand().gemeldet, 190);
  assert.equal(laeufe.length, 0, "vor Ablauf passiert nichts");
  await timer.tick();
  assert.equal(laeufe.length, 1);
  assert.equal(laeufe[0].length, 190);
  assert.equal(a.stand().wartet, false);
});

test("waehrend eines Laufs gemeldet: genau ein Nachlauf, nicht mehr", async () => {
  const timer = papierTimer();
  let freigeben;
  const laeufe = [];
  const a = erzeugeAnstoss({
    starte: (typen) => {
      laeufe.push(typen);
      // Der erste Lauf haengt, bis der Test ihn freigibt.
      return laeufe.length === 1 ? new Promise((r) => (freigeben = r)) : Promise.resolve();
    },
    verzoegerungMs: 100,
    timer,
  });
  a.melde("A");
  await timer.tick();
  assert.equal(laeufe.length, 1);
  assert.equal(a.stand().laeuft, true);
  a.melde("B");
  a.melde("C");
  assert.equal(timer.offen(), 0, "waehrend des Laufs kein neuer Timer");
  freigeben();
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  assert.equal(laeufe.length, 2, "ein Nachlauf");
  assert.deepEqual(laeufe[1].sort(), ["B", "C"], "der Nachlauf kennt die Typen, die hereinfielen");
  assert.equal(a.stand().laeuft, false);
});

test("darfNachlaufen=false: kein Nachlauf, auch wenn etwas hereinfiel", async () => {
  const timer = papierTimer();
  let freigeben;
  let laeufe = 0;
  const a = erzeugeAnstoss({
    starte: () => {
      laeufe++;
      return laeufe === 1 ? new Promise((r) => (freigeben = r)) : Promise.resolve();
    },
    verzoegerungMs: 100,
    darfNachlaufen: () => false,
    timer,
  });
  a.melde("A");
  await timer.tick();
  a.melde("B");
  freigeben();
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  assert.equal(laeufe, 1);
});

test("ein werfender Lauf blockiert nicht: danach geht es normal weiter", async () => {
  const timer = papierTimer();
  let n = 0;
  const a = erzeugeAnstoss({
    starte: async () => {
      n++;
      if (n === 1) throw new Error("kaputt");
    },
    verzoegerungMs: 100,
    timer,
  });
  a.melde("A");
  await timer.tick();
  assert.equal(a.stand().laeuft, false);
  a.melde("B");
  await timer.tick();
  assert.equal(n, 2);
});

test("abbrechen verwirft den wartenden Timer", async () => {
  const timer = papierTimer();
  let n = 0;
  const a = erzeugeAnstoss({ starte: async () => { n++; }, verzoegerungMs: 100, timer });
  a.melde("A");
  a.abbrechen();
  assert.equal(timer.offen(), 0);
  await timer.tick();
  assert.equal(n, 0);
  assert.equal(a.stand().wartet, false);
});
