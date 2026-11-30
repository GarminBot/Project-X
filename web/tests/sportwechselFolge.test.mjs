// Der Sportwechsel ist die NETTO-Aenderung einer Folge (lib/sportwechsel.ts sportwechselBuendeln,
// 30.11.2026).
//
// Konto 9bb8c1ed: zehn Aenderungen der Sportarten auf /profil in elf Minuten. Jede schrieb ihr
// eigenes Ereignis; das letzte («Radsport neu») stand danach 28 Tage lang im Auftrag jedes
// Neuaufbaus — obwohl Radsport vorher seine Hauptsportart war.
import { test } from "node:test";
import assert from "node:assert/strict";

const { sportwechselBuendeln, sportwechselAuftragFuer, sportwechselLaeuft, SPORTWECHSEL_FOLGE_MS } = await import("../lib/sportwechsel.ts");
const { sportartenNachWahl } = await import("../lib/sportwahl.ts");

const um = (min) => new Date(Date.UTC(2026, 10, 30, 16, 35) + min * 60_000).toISOString();
const ids = (liste) => liste.map((s) => s.id);

test("ab- und wieder ankreuzen innert der Folge: kein Wechsel", () => {
  const ab = sportwechselBuendeln({ vorher: ["laufsport", "radsport"], nachher: ["laufsport"], am: um(0), bisher: null });
  assert.equal(ab.folge, false);
  assert.deepEqual(ids(ab.ereignis.abgelegt), ["radsport"]);
  assert.deepEqual(ab.ereignis.basis, ["laufsport", "radsport"]);
  assert.equal(ab.ereignis.davor, null);

  const wieder = sportwechselBuendeln({ vorher: ["laufsport"], nachher: ["laufsport", "radsport"], am: um(1), bisher: ab.ereignis });
  assert.equal(wieder.folge, true);
  assert.equal(wieder.netto, null);
  assert.equal(wieder.ereignis, null, "netto nichts — und vor der Folge gab es keinen Wechsel");
});

test("ein frueherer Wechsel gilt wieder, wenn die Folge netto nichts aendert", () => {
  const fussball = { am: "2026-11-20T10:00:00.000Z", abgelegt: [{ id: "fussball", name: "Fussball" }], neu: [] };
  const ab = sportwechselBuendeln({ vorher: ["laufsport", "radsport"], nachher: ["laufsport"], am: um(0), bisher: fussball });
  assert.deepEqual(ab.ereignis.davor, fussball);
  const wieder = sportwechselBuendeln({ vorher: ["laufsport"], nachher: ["laufsport", "radsport"], am: um(2), bisher: ab.ereignis });
  assert.deepEqual(wieder.ereignis, fussball);
  // Er laeuft weiter nach seinem eigenen Datum.
  assert.equal(sportwechselLaeuft(wieder.ereignis, "2026-11-30"), true);
});

test("ein echter Wechsel bleibt, auch wenn dazwischen herumprobiert wurde", () => {
  const a = sportwechselBuendeln({ vorher: ["fussball", "laufsport"], nachher: ["laufsport"], am: um(0), bisher: null });
  const b = sportwechselBuendeln({ vorher: ["laufsport"], nachher: ["laufsport", "radsport"], am: um(3), bisher: a.ereignis });
  assert.equal(b.folge, true);
  assert.deepEqual(ids(b.ereignis.abgelegt), ["fussball"]);
  assert.deepEqual(ids(b.ereignis.neu), ["radsport"]);
  assert.deepEqual(b.ereignis.basis, ["fussball", "laufsport"], "gemessen an den Sportarten vor dem ersten Schritt");
  assert.equal(b.ereignis.am, um(3), "das Datum ist das des letzten Schritts");
});

test("nach der Folge beginnt eine neue — mit dem bisherigen Wechsel als Vorgaenger, ohne Verschachtelung", () => {
  const a = sportwechselBuendeln({ vorher: ["laufsport", "radsport"], nachher: ["laufsport"], am: um(0), bisher: null });
  const spaeter = um(SPORTWECHSEL_FOLGE_MS / 60_000 + 1);
  const b = sportwechselBuendeln({ vorher: ["laufsport"], nachher: ["laufsport", "radsport"], am: spaeter, bisher: a.ereignis });
  assert.equal(b.folge, false);
  assert.deepEqual(ids(b.ereignis.neu), ["radsport"]);
  assert.deepEqual(Object.keys(b.ereignis.davor).sort(), ["abgelegt", "am", "neu"], "der Vorgaenger traegt keine eigene Folge");
});

test("ein Ereignis von vor dem 30.11. (ohne basis) beginnt nie eine laufende Folge", () => {
  const alt = { am: um(0), abgelegt: [{ id: "radsport", name: "Radsport" }], neu: [] };
  const b = sportwechselBuendeln({ vorher: ["laufsport"], nachher: ["laufsport", "radsport"], am: um(1), bisher: alt });
  assert.equal(b.folge, false);
  assert.deepEqual(ids(b.ereignis.neu), ["radsport"]);
});

test("ein Tausch von Haupt- und Zweitsportart aendert die Menge nicht: nichts zu schreiben", () => {
  assert.equal(sportwechselBuendeln({ vorher: ["radsport", "laufsport"], nachher: ["laufsport", "radsport"], am: um(0), bisher: null }), null);
});

test("die Klicks vom 30.11. nachgespielt: am Ende steht kein Wechsel im Auftrag des Neuaufbaus", () => {
  // Die Gruende der verworfenen Anstoesse aus den Logs, als Klicks auf /profil (Hauptsportart oder «Dazu noch»).
  let profil = { sport: "radsport", zweit: ["laufsport"] };
  let ereignis = null;
  const klicks = [
    [0, { neuSport: "laufsport" }],
    [0.01, { neuSport: "radsport" }],
    [0.02, { neuSport: "laufsport" }],
    [0.06, { neuZweit: ["radsport"] }],
    [0.17, { neuSport: "radsport" }],
    [1.1, { neuZweit: ["laufsport"] }],
    [2.15, { neuZweit: [] }],
    [2.3, { neuZweit: ["laufsport"] }],
    [10.9, { neuSport: "laufsport" }],
    [10.95, { neuZweit: ["radsport"] }],
  ];
  for (const [min, klick] of klicks) {
    const vorher = [profil.sport, ...profil.zweit];
    const w = sportartenNachWahl({ altSport: profil.sport, altZweit: profil.zweit, ...klick, tauschen: true });
    profil = { sport: w.sport, zweit: w.secondarySports };
    const f = sportwechselBuendeln({ vorher, nachher: [profil.sport, ...profil.zweit], am: um(min), bisher: ereignis });
    if (f) ereignis = f.ereignis;
    // Mit dem Tausch hat das Profil nie nur eine Sportart.
    assert.ok(profil.zweit.length >= 1 || klick.neuZweit?.length === 0, `nach Klick ${min}: ${JSON.stringify(profil)}`);
  }
  assert.deepEqual(profil, { sport: "laufsport", zweit: ["radsport"] });
  assert.equal(ereignis, null, "netto blieb alles, wie es war");
  assert.equal(sportwechselAuftragFuer({ letzterSportwechsel: ereignis, sport: profil.sport, secondarySports: profil.zweit }, "2026-11-30"), "");
});

test("ein Ereignis ohne Kern (nur der Stand eines geleerten Skeletts) ist kein Wechsel und kein «davor»", () => {
  // Review 30.11.2026: nach einem reinen Tausch traegt ein Ereignis ohne abgelegte und neue Sportart
  // den Stand des Skeletts (skelettFolge). Fuer Kontext, Auftrag, /profil und die Folge zaehlt es nicht.
  const am = "2026-11-30T16:35:00.000Z";
  const kernlos = { am, abgelegt: [], neu: [], skelettFolge: { vorher: { eintraege: [], gesetztAm: am, quelle: "chat" }, basis: ["radsport", "laufsport"], am } };
  assert.equal(sportwechselLaeuft(kernlos, "2026-11-30"), false);
  const f = sportwechselBuendeln({ vorher: ["laufsport", "radsport"], nachher: ["laufsport"], am: "2026-11-30T16:36:00.000Z", bisher: kernlos });
  assert.equal(f.folge, false, "keine laufende Folge");
  assert.equal(f.ereignis.davor, null, "kein leerer Wechsel als «davor»");
  assert.deepEqual(f.ereignis.abgelegt.map((x) => x.id), ["radsport"]);
});
