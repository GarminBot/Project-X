// TCX und GPX lesen (lib/garminFremddatei.ts).
//
// Geprueft wird durch dieselbe Auswertung hindurch, die auch die FIT-Datei der
// Uhr bekommt (lib/garminFit.ts): was zaehlt, sind Runden, Puls, Zonen und
// Strecke an der Einheit, nicht die Zwischenform. Alle Daten sind erfunden.
import test from "node:test";
import assert from "node:assert/strict";
import { leseFremddatei } from "../lib/garminFremddatei.ts";
import { teileDatei, werteAus } from "../lib/garminFit.ts";

const T0 = Date.UTC(2026, 11, 20, 7);
const zeit = (sek) => new Date(T0 + sek * 1000).toISOString();
const lies = (text, art) => leseFremddatei(new TextEncoder().encode(text), art);
/** Bis an die Einheit: wie viele Sekunden mit Puls, wie viele Minuten in Zonen, welcher Schnitt. */
const gezaehlt = async (m) => {
  const a = await werteAus(teileDatei(m)[0].nachrichten, { type: "running", settings: { lthrRun: 170 }, startZeit: null });
  return { sekunden: a.verlauf.reihen.heartRate.filter((x) => x != null).length, minuten: a.detail.zonenMinuten.reduce((s, z) => s + z.minuten, 0), puls: a.avgHr, verlauf: a.verlauf };
};

// ── TCX ─────────────────────────────────────────────────────────────────────

/** Ein Punkt: Lauf nach Norden, 3 m je Sekunde. */
const punkt = (s, { puls = 140, meter = s * 3, ort = true, kadenz, watt, schritte } = {}) => `
  <Trackpoint><Time>${zeit(s)}</Time>
    ${ort ? `<Position><LatitudeDegrees>${47.37 + (s * 3) / 111_195}</LatitudeDegrees><LongitudeDegrees>8.54</LongitudeDegrees></Position><AltitudeMeters>408.2</AltitudeMeters>` : ""}
    ${meter == null ? "" : `<DistanceMeters>${meter}</DistanceMeters>`}
    ${puls == null ? "" : `<HeartRateBpm><Value>${puls}</Value></HeartRateBpm>`}
    ${kadenz == null ? "" : `<Cadence>${kadenz}</Cadence>`}
    <Extensions><ns3:TPX><ns3:Speed>3.0</ns3:Speed>${watt == null ? "" : `<ns3:Watts>${watt}</ns3:Watts>`}${schritte == null ? "" : `<ns3:RunCadence>${schritte}</ns3:RunCadence>`}</ns3:TPX></Extensions>
  </Trackpoint>`;
const stueck = (von, bis, felder = {}, schritt = 1) => {
  let t = "<Track>";
  for (let s = von; s < bis; s += schritt) t += punkt(s, typeof felder === "function" ? felder(s) : felder);
  return `${t}</Track>`;
};
const runde = (von, sek, inhalt, { meter = sek * 3, puls = null, max = null, kcal = 80 } = {}) => `
  <Lap StartTime="${zeit(von)}"><TotalTimeSeconds>${sek}</TotalTimeSeconds>${meter == null ? "" : `<DistanceMeters>${meter}</DistanceMeters>`}
    <Calories>${kcal}</Calories>
    ${puls ? `<AverageHeartRateBpm><Value>${puls}</Value></AverageHeartRateBpm>` : ""}${max ? `<MaximumHeartRateBpm><Value>${max}</Value></MaximumHeartRateBpm>` : ""}
    <Intensity>Active</Intensity><Cadence>1</Cadence>${inhalt}
    <Extensions><ns3:LX><ns3:AvgSpeed>9.9</ns3:AvgSpeed></ns3:LX></Extensions></Lap>`;
const tcx = (...einheiten) => `<?xml version="1.0" encoding="UTF-8"?>
<TrainingCenterDatabase xmlns="http://example.invalid/tcx" xmlns:ns3="http://example.invalid/erweiterung"><Activities>
${einheiten.map(([sport, runden]) => `<Activity Sport="${sport}"><Id>${zeit(0)}</Id>${runden}<Creator><Name>Testuhr</Name></Creator></Activity>`).join("")}
</Activities></TrainingCenterDatabase>`;

test("TCX, Lauf mit zwei Runden: Runden, Puls, Zonen und Strecke wie von der Uhr", async () => {
  const datei = tcx(["Running", runde(0, 300, stueck(0, 300, { puls: 130, schritte: 85 }), { puls: 131, max: 139 }) + runde(300, 300, stueck(300, 600, { puls: 165, schritte: 90 }), { puls: 164, max: 171 })]);
  const m = lies(datei, "TCX");
  const [teil] = teileDatei(m);
  assert.equal(teil.startMs, T0);
  const a = await werteAus(teil.nachrichten, { type: "running", settings: { lthrRun: 170 }, startZeit: "2026-12-20 08:00:00" });
  assert.deepEqual(a.detail.runden, [
    { sekunden: 300, distanzM: 900, paceMinProKm: 5.56, puls: 131 },
    { sekunden: 300, distanzM: 900, paceMinProKm: 5.56, puls: 164 },
  ]);
  assert.equal(a.avgHr, 148, "das Mittel ueber die ganze Einheit");
  assert.equal(a.detail.maxHr, 171);
  assert.equal(a.detail.kalorien, 160);
  assert.equal(a.detail.zonenMinuten.reduce((s, z) => s + z.minuten, 0), 10);
  assert.ok(a.detail.trittfrequenz >= 170 && a.detail.trittfrequenz <= 180, `Schritte je Minute, war ${a.detail.trittfrequenz}`);
  assert.ok(a.route.punkte > 10);
  assert.ok(Math.abs(a.route.minLat - 47.37) < 0.001 && Math.abs(a.route.minLon - 8.54) < 0.001);
  assert.equal(a.verlauf.reihen.heartRate.length, 600);
  assert.equal(a.detail.startZeit, "2026-12-20 08:00:00");
  const s = m.sessionMesgs[0];
  assert.deepEqual([s.sport, s.totalElapsedTime, s.totalTimerTime, s.totalDistance], ["running", 600, 600, 1800]);
  assert.equal(m.recordMesgs[0].enhancedAltitude, 408.2);
  assert.equal(m.recordMesgs[0].enhancedSpeed, 3);
  assert.ok(m.recordMesgs[0].timestamp instanceof Date);
});

test("TCX, Rad: Watt aus der Erweiterung, Trittfrequenz unverdoppelt", async () => {
  // Praefixe waehlt jedes Programm selbst.
  const datei = tcx(["Biking", runde(0, 600, stueck(0, 600, (s) => ({ watt: s < 300 ? 180 : 220, kadenz: 88 })))]).replaceAll("ns3:", "x:");
  const a = await werteAus(teileDatei(lies(datei, "tcx"))[0].nachrichten, { type: "cycling", settings: { ftpWatts: 250 }, startZeit: null });
  assert.deepEqual([a.watt.avg, a.watt.max], [200, 220]);
  assert.equal(a.detail.trittfrequenz, 88);
  assert.equal(a.detail.leistungsZonenMinuten.reduce((s, z) => s + z.minuten, 0), 10);
  assert.equal(lies(datei, "TCX").sessionMesgs[0].sport, "cycling");
});

test("eine Pause zaehlt nicht als Training, eine neue Runde ist keine Pause", async () => {
  // Fuenf Minuten, zehn Minuten Pause mit einem Ortswechsel, fuenf Minuten.
  const mitPause = lies(tcx(["Running", runde(0, 600, stueck(0, 300, { meter: null }) + stueck(900, 1200, { meter: null }), { meter: null })]), "TCX");
  const s = mitPause.sessionMesgs[0];
  assert.deepEqual([s.totalElapsedTime, s.totalTimerTime], [1199, 600]);
  assert.equal((await gezaehlt(mitPause)).sekunden, 600, "waehrend der Pause steht nichts");
  assert.ok(Math.abs(s.totalDistance - 598 * 3) < 3, `ohne den Weg waehrend der Pause, war ${s.totalDistance}`);
  // Zehn Minuten am Stueck mit einer Runde in der Mitte, ein Punkt alle fuenf Sekunden.
  const halb = (von) => runde(von, 300, stueck(von, von + 300, { meter: null }, 5), { meter: null });
  const durch = lies(tcx(["Running", halb(0) + halb(300)]), "TCX");
  assert.equal((await gezaehlt(durch)).sekunden, 596, "auch ueber die Runde hinweg jede Sekunde");
  assert.ok(Math.abs(durch.sessionMesgs[0].totalDistance - 595 * 3) < 1, `war ${durch.sessionMesgs[0].totalDistance}`);
  // Eine Minute an der Ampel ist auch eine Pause.
  const ampel = lies(tcx(["Running", runde(0, 600, stueck(0, 300) + stueck(360, 660))]), "TCX");
  assert.deepEqual([(await gezaehlt(ampel)).sekunden, (await gezaehlt(ampel)).minuten], [600, 10]);
  // Acht Sekunden sind zu kurz, um an der Luecke aufzufallen: die Datei sagt, dass die Uhr stand.
  const kurz = lies(tcx(["Running", runde(0, 592, stueck(0, 300) + stueck(308, 600))]), "TCX");
  assert.equal((await gezaehlt(kurz)).sekunden, 592);
});

test("nur alle paar Sekunden ein Punkt: die Zonenminuten stimmen trotzdem", async () => {
  const datei = tcx(["Running", runde(0, 1200, stueck(0, 1201, { puls: 140, schritte: 85 }, 4))]);
  const m = lies(datei, "TCX");
  assert.equal(m.recordMesgs.length, 301, "ein Ort zwischen zwei Punkten waere erfunden");
  const { sekunden, minuten, verlauf } = await gezaehlt(m);
  assert.deepEqual([sekunden, minuten, verlauf.reihen.heartRate[2], verlauf.reihen.distance[2]], [1201, 20, 140, 3]);
  // Der Schnitt geht nach der Zeit: 100 s mit 120 in 25 Punkten, 100 s mit 160 in 100.
  const ungleich = lies(tcx(["Running", runde(0, 200, stueck(0, 100, { puls: 120 }, 4) + stueck(100, 200, { puls: 160 }))]), "TCX");
  assert.equal((await gezaehlt(ungleich)).puls, 140);
  // Ein Loch von zwei Minuten in einer sekundengenauen Datei bleibt eines.
  const loch = lies(tcx(["Running", runde(0, 420, stueck(0, 420, (s) => ({ puls: s < 200 ? 140 : 150 })).replace(/<Trackpoint><Time>[^<]*T07:0(?:1:|2:)[\s\S]*?<\/Trackpoint>/g, ""))]), "TCX");
  assert.deepEqual([(await gezaehlt(loch)).sekunden, (await gezaehlt(loch)).minuten], [300, 5]);
});

test("Schritte: manche Programme zaehlen beide Beine", async () => {
  const lauf = (schritte) => tcx(["Running", runde(0, 300, stueck(0, 300, { schritte }))]);
  for (const schritte of [86, 172]) {
    const a = await werteAus(teileDatei(lies(lauf(schritte), "TCX"))[0].nachrichten, { type: "running", settings: null, startZeit: null });
    assert.equal(a.detail.trittfrequenz, 172, `aus ${schritte}`);
  }
  // Beim Wandern sind es weniger: 104 sind schon beide Beine.
  const wandern = (kadenz) => gpx(spur(0, 300)).replace("<type>running</type>", "<type>hiking</type>").replaceAll("<gpxtpx:cad>86<", `<gpxtpx:cad>${kadenz}<`);
  for (const kadenz of [52, 104]) {
    const a = await werteAus(teileDatei(lies(wandern(kadenz), "GPX"))[0].nachrichten, { type: "hiking", settings: null, startZeit: null });
    assert.equal(a.detail.trittfrequenz, 104, `aus ${kadenz}`);
  }
});

test("die Strecke laeuft weiter, auch wenn das Programm je Runde bei null beginnt", () => {
  const m = lies(tcx(["Running", runde(0, 300, stueck(0, 300)) + runde(300, 300, stueck(300, 600, (s) => ({ meter: (s - 300) * 3 })))]), "TCX");
  assert.equal(m.recordMesgs.at(-1).distance, 299 * 3 * 2);
  // Ein Rueckschritt um ein paar Zentimeter ist kein neuer Anfang.
  const zittern = lies(tcx(["Running", runde(0, 300, stueck(0, 300, (s) => ({ meter: s * 3 - (s % 2) * 3.2 })))]), "TCX");
  assert.ok(zittern.recordMesgs.at(-1).distance < 900);
  // Und eine Null mittendrin auch nicht.
  const aussetzer = lies(tcx(["Running", runde(0, 300, stueck(0, 300, (s) => ({ meter: s % 100 === 50 ? 0 : s * 3 })))]), "TCX");
  assert.equal(aussetzer.recordMesgs.at(-1).distance, 299 * 3);
});

test("mehrere Sportarten in einer Datei bleiben getrennt", async () => {
  const m = lies(tcx(["Biking", runde(0, 600, stueck(0, 600, { watt: 200, puls: 130 }))], ["Running", runde(660, 300, stueck(660, 960, { puls: 160 }))]), "TCX");
  const teile = teileDatei(m);
  assert.deepEqual(teile.map((t) => [t.nachrichten.sessionMesgs[0].sport, (t.startMs - T0) / 1000, t.nachrichten.lapMesgs.length]), [["cycling", 0, 1], ["running", 660, 1]]);
  const lauf = await werteAus(teile[1].nachrichten, { type: "running", settings: null, startZeit: null });
  assert.deepEqual([lauf.avgHr, lauf.watt.avg], [160, null], "der Lauf erbt nichts vom Rad");
});

test("eine Strecke oder ein Trainingsplan in derselben Datei ist keine Einheit", () => {
  const strecke = `<Courses><Course><Name>Hausrunde</Name><Lap><TotalTimeSeconds>600</TotalTimeSeconds></Lap>${stueck(5000, 5060)}</Course></Courses>`;
  const datei = tcx(["Running", runde(0, 60, stueck(0, 60))]);
  const m = lies(datei.replace("</TrainingCenterDatabase>", `${strecke}</TrainingCenterDatabase>`), "TCX");
  assert.deepEqual([m.sessionMesgs.length, m.lapMesgs.length, m.recordMesgs.length], [1, 1, 60]);
  assert.equal(lies(`<TrainingCenterDatabase>${strecke}</TrainingCenterDatabase>`, "TCX"), null);
});

test("ohne Punkte bleiben die Runden: ein Laufband ohne Aufzeichnung", async () => {
  const m = lies(tcx(["Running", runde(0, 600, "", { puls: 140, max: 150 }) + runde(600, 600, "", { puls: 150, max: 160 })]), "TCX");
  const a = await werteAus(teileDatei(m)[0].nachrichten, { type: "running", settings: null, startZeit: null });
  assert.equal(a.detail.runden.length, 2);
  assert.equal(a.detail.maxHr, 160);
  assert.equal(a.route.polyline, "");
});

// ── GPX ─────────────────────────────────────────────────────────────────────

const gpxPunkt = (s, mehr = "") =>
  `<trkpt lat="${47.37 + (s * 3) / 111_195}" lon='8.54'><ele>408.2</ele><time>${zeit(s)}</time><extensions><power>210</power><gpxtpx:TrackPointExtension><gpxtpx:hr>${s < 300 ? 130 : 160}</gpxtpx:hr><gpxtpx:cad>86</gpxtpx:cad></gpxtpx:TrackPointExtension></extensions>${mehr}</trkpt>`;
const spur = (von, bis) => `<trkseg>${Array.from({ length: bis - von }, (_, i) => gpxPunkt(von + i)).join("\n")}</trkseg>`;
const gpx = (inhalt, davor = "") => `<?xml version="1.0"?><gpx version="1.1" xmlns:gpxtpx="http://example.invalid/tpx">${davor}<trk><name>Morgenlauf</name><type>running</type>${inhalt}</trk></gpx>`;

test("GPX: Puls, Watt und Schritte aus der Erweiterung, Strecke aus den Koordinaten", async () => {
  const m = lies(gpx(spur(0, 600)), "GPX");
  const s = m.sessionMesgs[0];
  assert.equal(s.sport, "running");
  assert.ok(Math.abs(s.totalDistance - 599 * 3) < 3, `war ${s.totalDistance}`);
  assert.deepEqual(m.lapMesgs, [], "GPX kennt keine Runden");
  const a = await werteAus(teileDatei(m)[0].nachrichten, { type: "running", settings: { lthrRun: 170 }, startZeit: null });
  assert.deepEqual([a.avgHr, a.detail.maxHr, a.detail.trittfrequenz, a.watt.avg], [145, 160, 172, 210]);
  assert.equal(a.detail.zonenMinuten.reduce((x, z) => x + z.minuten, 0), 10);
  assert.ok(a.route.punkte > 10);
  assert.ok(a.detail.runden.length >= 1, "die Kilometer kommen aus der Strecke");
});

test("GPX: zwei Stuecke sind eine Einheit mit Pause", () => {
  const m = lies(gpx(spur(0, 300) + spur(900, 1200)), "GPX");
  assert.equal(m.sessionMesgs.length, 1);
  assert.deepEqual([m.sessionMesgs[0].totalElapsedTime, m.sessionMesgs[0].totalTimerTime], [1199, 598]);
  assert.equal(m.recordMesgs.length, 600);
});

test("GPX: die Sportart ist die der Spur, nicht die eines Wegpunkts oder Verweises", () => {
  const davor = `<metadata><link href="x"><type>text/html</type></link><time>2020-01-01T00:00:00Z</time></metadata><wpt lat="1" lon="1"><time>2020-01-01T00:00:00Z</time><type>cycling</type></wpt>`;
  const m = lies(gpx(spur(0, 60), davor), "GPX");
  assert.equal(m.sessionMesgs[0].sport, "running");
  assert.equal(m.sessionMesgs[0].startTime.getTime(), T0);
});

test("GPX ohne Zeiten ist eine geplante Strecke, keine Aufzeichnung", () => {
  assert.equal(lies(gpx(spur(0, 60).replace(/<time>[^<]*<\/time>/g, "")), "GPX"), null);
  assert.equal(lies(`<gpx><rte><rtept lat="47" lon="8"><time>${zeit(0)}</time></rtept><rtept lat="47.1" lon="8"/></rte></gpx>`, "GPX"), null);
});

// ── KAPUTT, FREMD, BOESE ────────────────────────────────────────────────────

test("unlesbar heisst null, und geworfen wird nie", () => {
  const gut = tcx(["Running", runde(0, 60, stueck(0, 60))]);
  assert.ok(lies(gut, "TCX"));
  for (const [text, art] of [["", "TCX"], ["", "GPX"], ["kein XML", "TCX"], ["<<<>>>", "GPX"], ["<Activity", "TCX"], [gut, "GPX"], [gpx(spur(0, 60)), "TCX"], [gut, "FIT"], [gut, ""], [gut, undefined], ["<TrainingCenterDatabase><Activities/></TrainingCenterDatabase>", "TCX"], [tcx(["Running", ""]), "TCX"]]) {
    assert.equal(lies(text, art), null, `${art}: ${text.slice(0, 30)}`);
  }
  assert.equal(leseFremddatei(undefined, "TCX"), null);
  assert.equal(leseFremddatei(Uint8Array.from({ length: 4096 }, (_, i) => (i * 31) % 256), "TCX"), null);
  // Eine abgeschnittene Datei behaelt, was davor steht.
  const halb = lies(gut.slice(0, gut.indexOf(zeit(30))), "TCX");
  assert.equal(halb.recordMesgs.length, 30);
});

test("zu gross, zu viele Punkte, zu viele Einheiten: null statt eines haengenden Laufs", () => {
  const gut = tcx(["Running", runde(0, 60, stueck(0, 60))]);
  assert.ok(lies(gut + " ".repeat(1024 * 1024), "TCX"));
  assert.equal(lies(gut + " ".repeat(25 * 1024 * 1024), "TCX"), null, "lesbar, aber zu gross");
  const p = `<Trackpoint><Time>${zeit(0)}</Time></Trackpoint>`;
  assert.equal(lies(`<Activity Sport="Running"><Lap StartTime="${zeit(0)}">${p.repeat(200_001)}</Lap></Activity>`, "TCX"), null);
  assert.equal(lies(tcx(...Array(51).fill(["Running", runde(0, 60, "")])), "TCX"), null);
  // Nie geschlossene Kommentare: jede Stelle wird einmal angesehen, nicht jede von jeder aus.
  const ab = Date.now();
  assert.equal(lies("<!--".repeat(2_000_000), "GPX"), null);
  assert.ok(Date.now() - ab < 5000);
});

test("Kommentare zaehlen nicht, Entities werden nicht aufgeloest", () => {
  const fremd = punkt(5000, { puls: 200 }) + punkt(5001, { puls: 200 });
  const m = lies(
    tcx(["Running", runde(0, 60, `<!-- ${fremd} -->${stueck(0, 60)}<![CDATA[${fremd}]]>`)])
      .replace("<TrainingCenterDatabase", `<!DOCTYPE x [<!ENTITY boese SYSTEM "file:///etc/passwd">]><TrainingCenterDatabase`)
      .replace("<Value>140</Value>", "<Value>&boese;</Value>"),
    "TCX",
  );
  assert.equal(m.recordMesgs.length, 60);
  assert.equal(m.sessionMesgs[0].maxHeartRate, 140);
  assert.equal(m.recordMesgs[0].heartRate, undefined, "der Verweis ist kein Wert");
});

test("krumme Daten: Zeit ohne Zone, Zeit rueckwaerts, kein Satellit, unmoegliche Werte", () => {
  const p = (t, lat, lon, puls) => `<Trackpoint><Time>${t}</Time><Position><LatitudeDegrees>${lat}</LatitudeDegrees><LongitudeDegrees>${lon}</LongitudeDegrees></Position><HeartRateBpm><Value>${puls}</Value></HeartRateBpm></Trackpoint>`;
  const m = lies(
    tcx(["Other", `<Lap StartTime="2026-12-20T07:00:00"><TotalTimeSeconds>4</TotalTimeSeconds><Track>${[
      p("1989-12-31T00:00:00Z", 47, 8, 120), // die Uhr ging noch falsch
      p("2026-12-20T07:00:00", 0, 0, 0), // ohne Zone heisst UTC; kein Satellit, kein Puls
      p("2026-12-20T08:00:01+01:00", 47, 8, 121),
      p("2026-12-20T07:00:00Z", 47, 8, 199), // rueckwaerts
      p("2026-12-20T07:00:02.000Z", 95, 8, 999),
      p("2026-12-20T07:00:03Z", "47,1", 8, 123),
    ].join("")}</Track></Lap>`]),
    "TCX",
  );
  assert.equal(m.sessionMesgs[0].sport, "generic");
  assert.deepEqual(m.recordMesgs.map((r) => [(r.timestamp.getTime() - T0) / 1000, r.heartRate ?? null, r.positionLat != null]), [[0, null, false], [1, 121, true], [2, null, false], [3, 123, false]]);
});
