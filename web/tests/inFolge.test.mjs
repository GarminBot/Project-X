// Gezaehlt, nicht erzaehlt (R-153, 23.12.2026): die Zahlen, die der Coach fuer "in Folge" bekommt.
import test from "node:test";
import assert from "node:assert/strict";

const F = await import("../lib/inFolge.ts");
const tag = (d) => `2026-12-${String(d).padStart(2, "0")}`;
const einheiten = (...tage) => tage.map((d) => ({ date: tag(d), durationMin: 40 }));

test("die Serie reicht bis heute, sonst bis gestern, und kennt den letzten freien Tag", () => {
  const t = F.trainingsTage(einheiten(8, 10, 12, 13, 14, 15));
  assert.deepEqual(F.trainingsserie(t, tag(15)), { tage: 4, von: tag(12), bis: tag(15), letzterFreierTag: tag(11) });
  assert.deepEqual(F.trainingsserie(t, tag(16)), { tage: 4, von: tag(12), bis: tag(15), letzterFreierTag: tag(11) }, "heute noch nicht trainiert");
  assert.deepEqual(F.trainingsserie(t, tag(17)), { tage: 0, von: null, bis: null, letzterFreierTag: tag(16) });
});

test("eine leere Aufzeichnung ist kein Trainingstag, zwei Einheiten am selben Tag sind einer", () => {
  assert.equal(F.trainingsserie(F.trainingsTage([{ date: tag(13), durationMin: 30 }, { date: tag(14), durationMin: 0 }, { date: tag(15), durationMin: 30 }]), tag(15)).tage, 1);
  assert.equal(F.trainingsserie(F.trainingsTage(einheiten(14, 15, 15)), tag(15)).tage, 2);
});

test("die Zeile nennt Serie, freien Tag und die Trainingstage der letzten Wochen", () => {
  assert.equal(
    F.trainingsserieZeile(einheiten(1, 8, 10, 12, 13, 14, 15), tag(16)),
    "Gezaehlt aus den Aufzeichnungen: 4 Trainingstage in Folge (Sa 12.12. bis Di 15.12.), letzter Tag ohne Einheit Fr 11.12.; Trainingstage in den letzten 7 Tagen: 5, in den letzten 14: 6.",
  );
  assert.match(F.trainingsserieZeile(einheiten(1), tag(16)), /keine laufende Serie, letzter Tag ohne Einheit Di 15\.12\./);
  assert.equal(F.trainingsserieZeile([], tag(16)), null);
});

test("Naechte in Folge: auf derselben Seite der Norm, ab zwei, eine Luecke beendet sie", () => {
  const norm = Array.from({ length: 12 }, (_, i) => ({ date: tag(i + 1), sleepHours: 7.5, restingHr: 48, hrv: 80 }));
  const naechte = [
    ...norm,
    { date: tag(13), sleepHours: 6, restingHr: 48, hrv: 95 },
    { date: tag(14), sleepHours: 5.8, restingHr: 53, hrv: 80 },
    { date: tag(15), sleepHours: 6.1, restingHr: 54, hrv: 95 },
  ];
  const z = F.naechteInFolgeZeile(naechte, tag(15));
  assert.match(z, /^Gezaehlt in Folge: Schlaf 3 Naechte unter der Norm 7\.\d h, Ruhepuls 2 Naechte ueber der Norm 4\d\.$/, z);
  // Fehlt die Nacht von heute, zaehlt es bis gestern; fehlt eine dazwischen, endet die Serie dort.
  assert.match(F.naechteInFolgeZeile(naechte, tag(16)), /Schlaf 3 Naechte unter/);
  assert.equal(F.naechteInFolgeZeile(naechte.filter((n) => n.date !== tag(14)), tag(15)), null);
  assert.equal(F.naechteInFolgeZeile(naechte.slice(-4), tag(15)), null, "zu wenig Naechte fuer eine Norm");
  assert.equal(F.naechteInFolgeZeile(norm, tag(12)), null, "wie immer: keine Serie");
  const kaum = [...norm, { date: tag(13), sleepHours: 7.3, restingHr: 48, hrv: 80 }, { date: tag(14), sleepHours: 7.2, restingHr: 48, hrv: 80 }];
  assert.equal(F.naechteInFolgeZeile(kaum, tag(14)), null, "ein paar Minuten weniger sind keine Serie");
});

test("beides steht im Kontext des Coachs, und jede Einheit und jede Nacht mit ihrem Wochentag", async () => {
  const { buildAthleteContext } = await import("../lib/coach.ts");
  const { todayIsoZurich, shiftIsoDate, weekdayShortZurich } = await import("../lib/time.ts");
  const heute = todayIsoZurich();
  const vor = (n) => shiftIsoDate(heute, -n);
  const text = buildAthleteContext({
    profile: { sport: "laufsport", level: "amateur", memberSince: new Date("2026-01-05T00:00:00Z"), performanceSettings: null, timezone: "Europe/Zurich", secondarySports: [] },
    memory: [],
    activities: [1, 2, 3, 5].map((n) => ({ id: `e${n}`, date: vor(n), type: "Lauf", title: "Grundlage", source: "Garmin", durationMin: 40, distanceKm: 7, avgHr: 135 })),
    healthDays: Array.from({ length: 14 }, (_, n) => ({ date: vor(n), sleepHours: n < 3 ? 5.8 : 7.6, restingHr: 48, hrv: 80, bodyBattery: null, stressScore: null })),
    races: [], plan: [], compact: true,
  });
  assert.match(text, /Gezaehlt aus den Aufzeichnungen: 3 Trainingstage in Folge/);
  assert.match(text, /Gezaehlt in Folge: Schlaf 3 Naechte unter der Norm/);
  assert.ok(text.includes(`- ${weekdayShortZurich(vor(1))} ${vor(1)}: Grundlage`), "Wochentag an der Einheit");
  assert.ok(text.includes(`- ${weekdayShortZurich(heute)} ${heute}: Schlaf`), "Wochentag an der Nacht");
});

test("gezählt wird bis zu seinem Tag, nicht bis zu dem in Zürich", async () => {
  const { buildAthleteContext } = await import("../lib/coach.ts");
  const { todayIsoIn, todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");
  // Eine der beiden Zonen hat gerade einen anderen Kalendertag. Voraus zählt heute schon mit, zurück ist heute noch offen.
  const zone = ["Pacific/Kiritimati", "Pacific/Pago_Pago"].find((z) => todayIsoIn(z) !== todayIsoZurich());
  assert.ok(zone, "eine Zone mit anderem Tag");
  const heute = todayIsoIn(zone);
  const ab = heute > todayIsoZurich() ? 0 : 1;
  const vor = (n) => shiftIsoDate(heute, -n - ab);
  const text = buildAthleteContext({
    profile: { sport: "laufsport", level: "amateur", memberSince: new Date("2026-01-05T00:00:00Z"), performanceSettings: null, timezone: zone, secondarySports: [] },
    memory: [],
    activities: [0, 1, 2, 5].map((n) => ({ id: `e${n}`, date: vor(n), type: "Lauf", title: "Grundlage", source: "Garmin", durationMin: 40, distanceKm: 7, avgHr: 135 })),
    healthDays: Array.from({ length: 14 }, (_, n) => ({ date: vor(n), sleepHours: n < 3 ? 5.8 : 7.6, restingHr: 48, hrv: 80, bodyBattery: null, stressScore: null })),
    races: [], plan: [], compact: true,
  });
  assert.match(text, /Gezaehlt aus den Aufzeichnungen: 3 Trainingstage in Folge/);
  assert.match(text, /Gezaehlt in Folge: Schlaf 3 Naechte unter der Norm/);
});
