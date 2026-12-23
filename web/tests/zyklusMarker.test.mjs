// Zyklus-Kategorien aus Apple Health (lib/zyklusMarker.ts) und ihre Wirkung
// auf das RED-S-Zyklussignal (lib/reds.ts).
//
// Vorher lagen die Eintraege — nur mit Einwilligung — im Tresor, und niemand
// las sie. Folge: einer Schwangeren haette das Signal "Menstruation bleibt
// aus" gemeldet, und seltene Perioden (das Warnzeichen aus RF-08 selbst) waren
// unsichtbar, obwohl die Athletin sie eingetragen hatte.
import { test } from "node:test";
import assert from "node:assert/strict";

const { zyklusMarkerAus, renderZyklusMarker, ZYKLUS_MARKER_TYPEN } = await import("../lib/zyklusMarker.ts");
const { screenEnergieverfuegbarkeit } = await import("../lib/reds.ts");

const C = "HKCategoryTypeIdentifier";
const H = "2026-09-08";
const s = (type, start, end, categoryValue = null) => ({ type, startAt: new Date(start), endAt: new Date(end), categoryValue });

test("laufende Zustaende (Schwangerschaft, Verhuetung) gelten, beendete nicht; Marker im Fenster zaehlen", () => {
  const m = zyklusMarkerAus(
    [
      s(C + "Pregnancy", "2026-06-01T00:00:00Z", "2027-03-01T00:00:00Z"),
      s(C + "Contraceptive", "2026-01-01T00:00:00Z", "2026-05-01T00:00:00Z", 6), // beendet
      s(C + "IrregularMenstrualCycles", "2026-08-20T00:00:00Z", "2026-08-20T00:00:00Z"),
    ],
    H,
  );
  assert.equal(m.schwanger, true);
  assert.equal(m.verhuetung, null);
  assert.equal(m.hormonell, false);
  assert.equal(m.unregelmaessig, true);
  assert.equal(m.stand, "2026-08-20");
  assert.match(renderZyklusMarker(m), /\(Apple Health, Stand 2026-08-20\): Schwangerschaft eingetragen, unregelmaessige Zyklen/);
});

test("Verhuetung mit Klartext; alte Eintraege ausserhalb von 180 Tagen ergeben null", () => {
  const m = zyklusMarkerAus([s(C + "Contraceptive", "2026-08-01T00:00:00Z", "2099-01-01T00:00:00Z", 6)], H);
  assert.equal(m.verhuetung, "Pille");
  assert.equal(m.hormonell, true);
  assert.equal(zyklusMarkerAus([s(C + "InfrequentMenstrualPeriods", "2025-12-01T00:00:00Z", "2025-12-01T00:00:00Z")], H), null);
  assert.equal(zyklusMarkerAus([], H), null);
  assert.equal(renderZyklusMarker(null), "");
  assert.equal(ZYKLUS_MARKER_TYPEN.length, 8);
});

const eingabe = (zyklusMarker, zyklusTage) => ({
  tsbSeries: Array.from({ length: 30 }, () => -5),
  belastungProTag: new Map(),
  today: H,
  schlafTage: [],
  tage: [],
  oekonomie: null,
  efDetailAnteil: 0,
  adhaerenz: null,
  bewerteteTage: 0,
  geplanteReduktion: { aktiv: false, grund: "" },
  bedarfFehlt: [],
  zyklusTage,
  zyklusMarker,
});
const signal = (v) => v.signals.find((x) => x.key === "zyklus-ausbleibend");
// Genug Blutungstage, die letzte vor 120 Tagen — ohne Marker waere das "ausbleibend".
const alteBlutungen = Array.from({ length: 6 }, (_, i) => ({ date: `2026-05-${String(10 + i).padStart(2, "0")}`, fluss: "mittel" }));

test("RED-S: Schwangerschaft, Stillzeit und hormonelle Verhuetung machen das Zyklussignal unbeurteilbar", () => {
  const ohne = signal(screenEnergieverfuegbarkeit(eingabe(null, alteBlutungen)));
  assert.equal(ohne.active, true, "Kontrolle: ohne Marker feuert das Signal");
  for (const m of [{ schwanger: true }, { stillend: true }, { hormonell: true, verhuetung: "Pille" }]) {
    const sig = signal(screenEnergieverfuegbarkeit(eingabe(m, alteBlutungen)));
    assert.equal(sig.beurteilbar, false, JSON.stringify(m));
    assert.equal(sig.active, false);
  }
  assert.match(signal(screenEnergieverfuegbarkeit(eingabe({ schwanger: true }, alteBlutungen))).detail, /Schwangerschaft/);
});

test("RED-S: seltene Perioden als Eintrag der Athletin sind das Signal selbst — auch mit frischen Blutungstagen", () => {
  const frisch = [{ date: "2026-09-01", fluss: "mittel" }, { date: "2026-09-02", fluss: "leicht" }, { date: "2026-08-05", fluss: "mittel" }];
  const ohne = signal(screenEnergieverfuegbarkeit(eingabe(null, frisch)));
  assert.equal(ohne.active, false, "Kontrolle: ohne Marker unauffaellig");
  const mit = signal(screenEnergieverfuegbarkeit(eingabe({ selten: true, unregelmaessig: false }, frisch)));
  assert.equal(mit.beurteilbar, true);
  assert.equal(mit.active, true);
  assert.match(mit.detail, /Oligomenorrhoe/);
});

test("nach einer Schwangerschaft, auch einer frueh beendeten, ist das Ausbleiben kein Warnzeichen", () => {
  const vorbei = zyklusMarkerAus([{ ...s(C + "Pregnancy", "2026-05-20T00:00:00Z", "2026-08-10T00:00:00Z"), quelle: "Garmin" }], H);
  assert.deepEqual([vorbei.schwanger, vorbei.schwangerBis, vorbei.quellen], [false, "2026-08-10", ["Garmin"]]);
  assert.equal(renderZyklusMarker(vorbei), "", "im Kontext steht sie nicht mehr");
  assert.equal(signal(screenEnergieverfuegbarkeit(eingabe(vorbei, alteBlutungen))).beurteilbar, false);
  // Danach wieder eine Blutung erfasst: ab da gilt das Signal wie immer.
  const wieder = [{ date: "2026-08-25", fluss: "unbekannt" }, ...alteBlutungen];
  assert.deepEqual([signal(screenEnergieverfuegbarkeit(eingabe(vorbei, wieder))).beurteilbar, signal(screenEnergieverfuegbarkeit(eingabe(vorbei, wieder))).active], [true, false]);
});
