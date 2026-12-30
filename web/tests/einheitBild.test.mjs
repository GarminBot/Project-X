// Das Bild nach der Einheit (lib/einheitBild.ts, einheitBildDaten.ts,
// einheitVerlauf.ts, einheitBildAblauf.ts) — Aufbau "C Signalrot-Kopf",
// gewaehlt am 24.10.2026.
//
// Was hier still schiefgehen kann:
//   1. Andere Zahlen als in der Nachricht. Das Bild kommt Sekunden nach der
//      Rueckmeldung des Coachs; stuende dort "Ø 154 bpm" und im Bild "Ø 156",
//      waere eines davon falsch, ohne dass ein Fehler auftritt.
//   2. Ein Verlauf, der falsch gelesen wird: Pace verkehrt herum, eine
//      Ampelpause als Sprint, Garmins Zeitstempel statt der Stoppuhr.
//   3. Fremde Abrufe beim Rendern: Satori holt fuer fehlende Zeichen selbst
//      nach (Emoji von einem CDN, Schriften von Google). Der Name einer Einheit
//      geht niemanden etwas an.
//   4. Ein Bild, das die Nachricht aufhaelt. Jeder Fehler muss beim
//      Streckenbild oder bei null enden.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

const { verlaufAusGarmin, verlaufAusApple, kurvenAusVerlauf, RASTER } = await import("../lib/einheitVerlauf.ts");
const { bildDaten, hatBildInhalt, zeileText, nurSchrift, sportName, MAX_RUNDEN } = await import("../lib/einheitBildDaten.ts");
const { belastungDerEinheit, activityLoad } = await import("../lib/trainingLoad.ts");
const { baueRoute } = await import("../lib/route.ts");
const { bildTyp } = await import("../lib/bildTyp.ts");

// Fynns Lauf vom 21.10.2026, wie Garmin ihn geliefert hat (Produktion, nur
// gelesen) — ohne Spur: die echte zeigt, wo er wohnt.
const LAUF = {
  id: "lauf",
  title: "Künten Laufen",
  date: "2026-10-21",
  startedAt: "2026-10-21 19:39:41",
  type: "running",
  distanceKm: 10.14,
  durationMin: 54,
  avgHr: 156,
  avgPaceMinPerKm: 5.35,
  avgWatts: 319,
  elevationGainM: 46,
  calories: 662,
  rpe: 9,
  source: "Garmin",
  externalId: "garmin-24806497075",
};
const DETAIL = {
  maxHr: 190,
  runden: [
    { puls: 129, distanzM: 1000, sekunden: 340, paceMinProKm: 5.67 },
    { puls: 133, distanzM: 1273, sekunden: 509, paceMinProKm: 6.67 },
    { puls: 171, distanzM: 4967, sekunden: 1201, paceMinProKm: 4.03 },
    { puls: 157, distanzM: 2904, sekunden: 1203, paceMinProKm: 6.9 },
  ],
  zonenMinuten: [
    { zone: 1, minuten: 2 },
    { zone: 2, minuten: 9 },
    { zone: 3, minuten: 19 },
    { zone: 4, minuten: 22 },
    { zone: 5, minuten: 1 },
  ],
};
const EINSTELLUNGEN = { lthrRun: 183, lthrRide: 149 };
// Dieselbe synthetische Runde bei Kuenten wie in kartenHintergrund.test.mjs.
const ROUTE = baueRoute(Array.from({ length: 12 }, (_, i) => ({ lat: 47.42 + i * 0.0009, lon: 8.28 + i * 0.0004 })), "garmin");

/** Eine Garmin-Detailantwort in der Form, die das Live-Werkzeug liest. */
function garminAntwort(punkte, { mitDauer = true, mitStempel = true } = {}) {
  const schluessel = [
    ...(mitStempel ? ["directTimestamp"] : []),
    ...(mitDauer ? ["sumDuration"] : []),
    "directHeartRate",
    "directSpeed",
    "directPower",
    "directElevation",
  ];
  return {
    metricDescriptors: schluessel.map((key, metricsIndex) => ({ key, metricsIndex, unit: { key: "x" } })),
    activityDetailMetrics: punkte.map((p) => ({
      metrics: [
        ...(mitStempel ? [p.stempel] : []),
        ...(mitDauer ? [p.sek] : []),
        p.puls,
        p.ms,
        p.watt,
        p.hoehe,
      ],
    })),
    geoPolylineDTO: null,
  };
}

/** Ein Lauf ueber 54 Minuten: 10 min locker, 20 min schnell, Rest locker — mit einer Pause. */
function laufPunkte() {
  const punkte = [];
  for (let s = 0; s <= 3253; s += 8) {
    const schnell = s >= 850 && s < 2050;
    const pause = s >= 2400 && s < 2480; // Ampel: steht
    punkte.push({
      stempel: 1792950000000 + s * 1000 + (s > 2400 ? 300_000 : 0), // Uhr laeuft in der Pause weiter
      sek: s,
      puls: schnell ? 170 : 130,
      ms: pause ? 0 : schnell ? 4.1 : 2.6,
      watt: pause ? 0 : schnell ? 380 : 280,
      hoehe: 380 + 20 * Math.sin(s / 600),
    });
  }
  return punkte;
}

// ── 1. Der Verlauf ─────────────────────────────────────────────────────────

test("Garmins Verlauf wird gelesen — die Stoppuhr vor dem Zeitstempel", async (t) => {
  await t.test("sumDuration ist die Zeitachse, Pausen stehen nicht als Luecke darauf", () => {
    const v = verlaufAusGarmin(garminAntwort(laufPunkte()));
    assert.ok(v);
    assert.equal(v.sek[v.sek.length - 1], 3248, "die Zeitachse endet nicht bei der Stoppuhr");
    assert.equal(v.puls.length, v.sek.length);
  });

  await t.test("ohne sumDuration der Zeitstempel, relativ zum Start", () => {
    const v = verlaufAusGarmin(garminAntwort(laufPunkte(), { mitDauer: false }));
    assert.ok(v);
    assert.equal(v.sek[0], 0);
    assert.ok(v.sek[v.sek.length - 1] > 3248 + 200, "die Pause muesste auf der Uhrzeit-Achse stehen");
  });

  await t.test("ohne jede Zeit gleichmaessig ueber die Dauer der Einheit", () => {
    const v = verlaufAusGarmin(garminAntwort(laufPunkte(), { mitDauer: false, mitStempel: false }), 3240);
    assert.ok(v);
    assert.equal(Math.round(v.sek[v.sek.length - 1]), 3240);
    assert.equal(verlaufAusGarmin(garminAntwort(laufPunkte(), { mitDauer: false, mitStempel: false })), null);
  });

  await t.test("Messfehler werden Luecken, keine Spitzen", () => {
    const p = laufPunkte();
    p[3].puls = 0;
    p[4].puls = 312;
    p[5].ms = 99;
    const v = verlaufAusGarmin(garminAntwort(p));
    assert.equal(v.puls[3], null);
    assert.equal(v.puls[4], null);
    assert.equal(v.tempo[5], null);
  });

  await t.test("eine leere oder fremde Antwort ist kein Verlauf", () => {
    assert.equal(verlaufAusGarmin(null), null);
    assert.equal(verlaufAusGarmin({ metricDescriptors: [], activityDetailMetrics: [] }), null);
    assert.equal(verlaufAusGarmin("Fehler"), null);
  });
});

test("die Geschwindigkeit wird gegen den Schnitt der Zeile geprueft", async () => {
  const { stimmeTempoAb } = await import("../lib/einheitVerlauf.ts");
  const v = verlaufAusGarmin(garminAntwort(laufPunkte()));
  // 10.14 km in 54 min sind 3.13 m/s; die Reihe liegt im Mittel bei rund 3.2.
  const soll = 10140 / (54 * 60);
  assert.equal(stimmeTempoAb(v, soll), v, "eine passende Reihe bleibt unangetastet");
  const zehnfach = { ...v, tempo: v.tempo.map((w) => (w == null ? null : w * 10)) };
  const geheilt = stimmeTempoAb(zehnfach, soll);
  assert.ok(Math.abs(geheilt.tempo[200] - v.tempo[200]) < 1e-9, "dm/s statt m/s wird umgerechnet");
  const unsinn = { ...v, tempo: v.tempo.map((w) => (w == null ? null : w * 3)) };
  assert.equal(stimmeTempoAb(unsinn, soll).tempo, null, "eine Reihe, die zu keiner Einheit passt, faellt weg");
  assert.equal(stimmeTempoAb(v, null), v, "ohne Distanz nichts zu pruefen");
  assert.match(lies("../lib/einheitBildAblauf.ts"), /stimmeTempoAb\(await holeVerlauf\(/, "der Ablauf prueft den Verlauf nicht mehr");
});

test("Apples gespeicherter Verlauf: Strecke je Scheibe wird zur Geschwindigkeit", () => {
  const v = verlaufAusApple({ schrittSek: 5, startAt: "x", reihen: { heartRate: [120, 121, null, 125], distance: [15, 15, 0, 16], power: [250, 260, 0, 255] } });
  assert.deepEqual(v.sek, [0, 5, 10, 15]);
  assert.equal(v.tempo[0], 3);
  assert.equal(v.puls[2], null);
  assert.equal(v.hoehe, null);
  assert.equal(verlaufAusApple(null), null);
  // Aus der Datei der Uhr (Garmin, COROS) kommt auch die Hoehe — und damit die Kurve im Bild.
  const n = 600;
  const mitHoehe = verlaufAusApple({
    schrittSek: 1,
    startAt: "x",
    reihen: { heartRate: Array(n).fill(140), distance: Array(n).fill(3), altitude: Array.from({ length: n }, (_, i) => 440 + i / 10) },
  });
  assert.equal(mitHoehe.hoehe[599], 499.9);
  assert.deepEqual(kurvenAusVerlauf(mitHoehe, "run").kurven.map((k) => k.art), ["pace", "puls", "hoehe"]);
  assert.equal(verlaufAusApple({ schrittSek: 0, startAt: "x", reihen: { heartRate: [1, 2] } }), null);
});

test("die Kurven: Reihenfolge, Pace aus der Geschwindigkeit, Stehen ist eine Luecke", async (t) => {
  const v = verlaufAusGarmin(garminAntwort(laufPunkte()));

  await t.test("Lauf: Pace, Puls, Leistung, Hoehe — in dieser Reihenfolge", () => {
    const { kurven, dauerSek } = kurvenAusVerlauf(v, "run");
    assert.deepEqual(kurven.map((k) => k.art), ["pace", "puls", "leistung", "hoehe"]);
    assert.equal(dauerSek, 3248);
    for (const k of kurven) assert.equal(k.werte.length, RASTER);
  });

  await t.test("die schnelle Phase ist die KLEINERE Pace (min/km), die Pause eine Luecke", () => {
    const pace = kurvenAusVerlauf(v, "run").kurven[0].werte;
    const beiSek = (s) => pace[Math.floor((s / 3248) * RASTER)];
    assert.ok(beiSek(1400) < 4.3 && beiSek(1400) > 3.8, `schnell sollte ~4:04/km sein, ist ${beiSek(1400)}`);
    assert.ok(beiSek(300) > 6.1 && beiSek(300) < 6.6, `locker sollte ~6:24/km sein, ist ${beiSek(300)}`);
    assert.equal(beiSek(2440), null, "die Ampelpause muss eine Luecke sein, nicht 99:00/km");
  });

  await t.test("Rad: Tempo in km/h statt Pace", () => {
    const { kurven } = kurvenAusVerlauf(v, "ride");
    assert.equal(kurven[0].art, "tempo");
    const z = kurven[0].werte.filter((w) => w != null);
    assert.ok(Math.max(...z) > 14 && Math.max(...z) < 15.5, "4.1 m/s sind 14.8 km/h");
  });

  await t.test("Schwimmen: keine Pace-Kurve aus der Beckengeschwindigkeit", () => {
    assert.ok(!kurvenAusVerlauf(v, "swim").kurven.some((k) => k.art === "pace" || k.art === "tempo"));
  });

  await t.test("flach heisst keine Hoehenkurve, ohne Watt keine Leistung", () => {
    const p = laufPunkte().map((x) => ({ ...x, hoehe: 400 + (x.sek % 2), watt: null }));
    const arten = kurvenAusVerlauf(verlaufAusGarmin(garminAntwort(p)), "run").kurven.map((k) => k.art);
    assert.deepEqual(arten, ["pace", "puls"]);
  });

  await t.test("ohne Verlauf keine Kurven und keine Zeitachse", () => {
    assert.deepEqual(kurvenAusVerlauf(null, "run"), { kurven: [], dauerSek: null });
  });
});

// ── 2. Die Zahlen ──────────────────────────────────────────────────────────

test("die Belastung ist dieselbe Zahl wie in der Rueckmeldung", () => {
  const b = belastungDerEinheit(LAUF, EINSTELLUNGEN);
  assert.equal(b, Math.round(activityLoad({ ...LAUF, rpe: LAUF.rpe }, EINSTELLUNGEN)));
  assert.equal(b, 65);
  const sync = lies("../lib/sync.ts");
  assert.match(sync, /const tss = belastungDerEinheit\(\{ \.\.\.primary, garminDetail: detail \}, profile\.performanceSettings\)/, "die Nachricht rechnet die Belastung wieder selbst");
  // Mit dem Detail auf beiden Seiten: eine stehende letzte Runde zaehlt in keiner der beiden (R-128, lib/messfehler.ts).
  assert.match(lies("../lib/einheitBildAblauf.ts"), /belastung: belastungDerEinheit\(\{ \.\.\.e, garminDetail: detail \}, p\.einstellungen\)/);
});

test("bildDaten: Fynns Lauf vom 21.10. wie im gewaehlten Entwurf", () => {
  const d = bildDaten({ einheit: LAUF, detail: DETAIL, route: ROUTE, kurven: [], dauerSek: null, belastung: 65 });
  assert.equal(d.titel, "Künten Laufen");
  assert.equal(d.zeile, "Lauf · Mi 21. Okt · 19:39");
  assert.deepEqual(d.hauptzahlen, [
    { label: "Distanz", wert: "10.14", einheit: "km" },
    { label: "Zeit", wert: "54:13" },
    { label: "Ø Pace", wert: "5:21", einheit: "/km" },
  ]);
  assert.deepEqual(
    d.kennzahlen.map((k) => `${k.label} ${k.wert}${k.einheit ? " " + k.einheit : ""}`),
    ["Ø Puls 156 bpm", "Aufstieg 46 m", "Belastung 65", "Ø Leistung 319 W"],
  );
  assert.deepEqual(d.runden[2], { zeit: "20:01", distanz: "4.97 km", tempo: "4:02/km", puls: "171" });
  assert.equal(d.rundenGesamt, 4);
  assert.equal(d.tempoKopf, "Pace");
  assert.equal(d.zonen.length, 5);
  assert.ok(hatBildInhalt(d));
});

test("die Ø-Angaben ueber den Kurven kommen aus der Zeile, nicht aus der Kurve", () => {
  const kurven = [
    { art: "pace", werte: [6, 5, 4] },
    { art: "puls", werte: [150, 160, 170] },
    { art: "leistung", werte: [300, 310, 320] },
    { art: "hoehe", werte: [400, 420, 410] },
  ];
  const d = bildDaten({ einheit: LAUF, detail: DETAIL, route: null, kurven, dauerSek: 3253, belastung: 65 });
  assert.deepEqual(
    d.kurven.map((k) => k.mittel),
    ["Ø 5:21/km", "Ø 156 bpm", "Ø 319 W", "+46 m"],
  );
});

test("Zeit: auf die Sekunde nur, wenn die Runden zur Dauer passen", () => {
  const ohne = bildDaten({ einheit: LAUF, detail: null, route: ROUTE, kurven: [], dauerSek: null, belastung: 0 });
  assert.deepEqual(ohne.hauptzahlen[1], { label: "Zeit", wert: "54", einheit: "Min" });
  const fremd = bildDaten({ einheit: LAUF, detail: { runden: [{ sekunden: 600 }, { sekunden: 600 }] }, route: ROUTE, kurven: [], dauerSek: null, belastung: 0 });
  assert.equal(fremd.hauptzahlen[1].wert, "54", "Runden einer Teilaufzeichnung behaupten eine falsche Genauigkeit");
  const lang = bildDaten({ einheit: { ...LAUF, durationMin: 138 }, detail: null, route: ROUTE, kurven: [], dauerSek: null, belastung: 0 });
  assert.deepEqual(lang.hauptzahlen[1], { label: "Zeit", wert: "2:18", einheit: "h" });
  // Der letzte Messpunkt liegt Sekunden vor dem Ende — die Achse endet trotzdem bei "Zeit".
  const achse = bildDaten({ einheit: LAUF, detail: DETAIL, route: ROUTE, kurven: [], dauerSek: 3248, belastung: 0 });
  assert.equal(achse.dauerSek, 3253, "unter 54:13 stuende 54:08");
});

test("Rad, Kraft und eine Einheit von Hand", async (t) => {
  await t.test("Rad: Tempo in km/h im Kopf und in der Tabelle", () => {
    const rad = { ...LAUF, type: "cycling", distanceKm: 42.3, durationMin: 85, avgPaceMinPerKm: 85 / 42.3 };
    const d = bildDaten({ einheit: rad, detail: DETAIL, route: ROUTE, kurven: [], dauerSek: null, belastung: 80 });
    assert.deepEqual(d.hauptzahlen[2], { label: "Ø Tempo", wert: "29.9", einheit: "km/h" });
    assert.equal(d.tempoKopf, "Tempo");
    assert.equal(d.runden[0].tempo, "10.6 km/h");
    assert.equal(d.zeile.split(" · ")[0], "Rad");
  });

  await t.test("Kraft mit Uhr: Zeit, Puls, Belastung im Kopf, keine Runden-Tabelle aus einer Runde", () => {
    const kraft = { ...LAUF, type: "strength_training", title: "Krafttraining", distanceKm: 0, avgPaceMinPerKm: null, elevationGainM: null, avgWatts: null, calories: 149, durationMin: 32, avgHr: 99 };
    const d = bildDaten({ einheit: kraft, detail: { maxHr: 140, runden: [{ puls: 99, sekunden: 1919 }] }, route: null, kurven: [{ art: "puls", werte: [90, 100, 110] }], dauerSek: 1919, belastung: 25 });
    assert.deepEqual(d.hauptzahlen.map((k) => k.label), ["Zeit", "Ø Puls", "Belastung"]);
    assert.deepEqual(d.kennzahlen.map((k) => k.label), ["Kalorien", "Max-Puls"]);
    assert.equal(d.runden.length, 0);
    assert.equal(d.zeile.split(" · ")[0], "Kraft");
    assert.ok(hatBildInhalt(d), "eine Krafteinheit mit Pulskurve bekommt ein Bild (Entscheid 24.10.2026)");
  });

  await t.test("von Hand erfasst, ohne Messwerte: kein Bild", () => {
    const hand = { ...LAUF, type: "Fussball", title: "Fussballtraining", source: "Manuell", distanceKm: 0, avgHr: null, avgPaceMinPerKm: null, avgWatts: null, elevationGainM: null, calories: null, durationMin: 90 };
    const d = bildDaten({ einheit: hand, detail: null, route: null, kurven: [], dauerSek: null, belastung: 40 });
    assert.equal(hatBildInhalt(d), false);
    assert.equal(sportName("Fussball"), "Fussball");
  });
});

test("die Sportart steht als Wort da, nie als Kennung der Uhr", () => {
  const namen = { running: "Lauf", trail_running: "Traillauf", virtual_ride: "Rad", road_biking: "Rad", mountain_biking: "Mountainbike", lap_swimming: "Schwimmen", strength_training: "Kraft", motocross_v2: "Motocross", indoor_rowing: "Rudern", indoor_climbing: "Klettern", stair_climbing: "Training", hiking: "Wandern", walking: "Gehen", soccer: "Fussball", mobility: "Mobility", yoga: "Yoga", backcountry_skiing: "Ski", paddelball: "Training", other: "Training", Rudern: "Rudern", Sonstiges: "Sonstiges" };
  for (const [typ, name] of Object.entries(namen)) assert.equal(sportName(typ), name, typ);
  // Die Einheiten-Karte und jede andere Ansicht: nie der rohe Typ als Text.
  const dateien = ["../app", "../components"].flatMap((o) => readdirSync(new URL(o, import.meta.url), { recursive: true }).filter((d) => d.endsWith(".tsx")).map((d) => `${o}/${d.replaceAll("\\", "/")}`));
  assert.ok(dateien.length > 100);
  for (const d of dateien) assert.doesNotMatch(lies(d), />\s*\{(?:\w+\.)*(?:activity|einheit|aktivitaet)\.type\}/, `${d} zeigt den rohen Typ`);
  assert.match(lies("../components/ActivitiesPanel.tsx"), /<Zeile label="Typ">\{sportName\(activity\.type\)\}<\/Zeile>/);
});

test("mehr als zehn Runden: zehn Zeilen und die Zahl der uebrigen", () => {
  const runden = Array.from({ length: 23 }, (_, i) => ({ sekunden: 90 + i, distanzM: 400, paceMinProKm: 3.8, puls: 160 }));
  const d = bildDaten({ einheit: { ...LAUF, durationMin: 36 }, detail: { runden }, route: ROUTE, kurven: [], dauerSek: null, belastung: 70 });
  assert.equal(d.runden.length, MAX_RUNDEN);
  assert.equal(d.rundenGesamt, 23);
});

test("die Zeile unter dem Titel liest die Uhrzeit aus dem Text, nie ueber Date()", () => {
  assert.equal(zeileText({ type: "Lauf", date: "2026-10-21", startedAt: "2026-10-21T19:39:41Z" }), "Lauf · Mi 21. Okt · 19:39");
  assert.equal(zeileText({ type: "running", date: "2026-10-25", startedAt: null }), "Lauf · So 25. Okt");
  assert.match(lies("../lib/einheitBildDaten.ts"), /startedAt\?\.match\(/);
});

test("nur Zeichen, die die Schrift hat — sonst laedt Satori fremd nach", () => {
  assert.equal(nurSchrift("Morgenlauf 🏃‍♂️ am Zürisee ☀️"), "Morgenlauf am Zürisee");
  assert.equal(nurSchrift("Løb · Straße – 5×1000"), "Løb · Straße – 5×1000");
  assert.equal(nurSchrift("跑步 Run"), "Run");
  const d = bildDaten({ einheit: { ...LAUF, title: "🏃‍♂️" }, detail: DETAIL, route: ROUTE, kurven: [], dauerSek: null, belastung: 65 });
  assert.equal(d.titel, "Lauf", "ein Titel nur aus Emoji wird die Sportart, nicht leer");
});

test("bildTyp erkennt JPEG und PNG an den ersten Bytes", () => {
  assert.equal(bildTyp(Buffer.from([0xff, 0xd8, 0xff, 0xe0])).mime, "image/jpeg");
  assert.equal(bildTyp(Buffer.from([0x89, 0x50, 0x4e, 0x47])).mime, "image/png");
  assert.match(lies("../lib/telegram.ts"), /type: typ\.mime/, "sendPhoto schreibt wieder fest image/png an");
  assert.match(lies("../lib/whatsappVersand.ts"), /ladeBildHoch\(bild, bildTyp\(bild\)\.mime\)/);
});

// ── 3. Das Bild ────────────────────────────────────────────────────────────

test("die Schrift liegt bei und kommt in den Deploy", () => {
  for (const w of [400, 600, 800]) {
    assert.ok(existsSync(new URL(`../assets/schrift/SchibstedGrotesk-${w}.ttf`, import.meta.url)), `Schnitt ${w} fehlt`);
  }
  assert.match(lies("../assets/schrift/LICENSE-SchibstedGrotesk.txt"), /SIL OPEN FONT LICENSE Version 1\.1/);
  assert.match(lies("../next.config.ts"), /"assets\/schrift\/\*\.ttf"/);
  // Keine Schrift aus dem Netz: die Marketing-Route holt sie von Google, das
  // Athletenbild nicht — es haengt sonst an einem fremden Dienst.
  assert.doesNotMatch(lies("../lib/einheitBild.ts"), /fonts\.googleapis|fetch\(/);
});

test("Pace steht kopfueber: die schnellere (kleinere) Zahl liegt oben", async () => {
  const { kurvenBild } = await import("../lib/einheitBild.ts");
  const yWerte = (svg) => [...svg.match(/stroke-width="3\.5"/) ? svg.matchAll(/<path d="(M[^"]+)" fill="none"/g) : []]
    .flatMap((m) => [...m[1].matchAll(/[ML]([\d.]+) ([\d.]+)/g)].map((p) => Number(p[2])));
  // Erst langsam (6:00/km), dann schnell (4:00/km).
  const pace = yWerte(kurvenBild({ art: "pace", werte: [6, 6, 4, 4], mittel: null }, 800, 100).svg);
  assert.ok(pace[3] < pace[0], "4:00/km muss hoeher stehen als 6:00/km — sonst sieht ein Intervall wie ein Einbruch aus");
  // Puls normal: mehr ist oben.
  const puls = yWerte(kurvenBild({ art: "puls", werte: [130, 130, 170, 170], mittel: null }, 800, 100).svg);
  assert.ok(puls[3] < puls[0]);
});

test("das fertige Bild: ohne Kartendienst mit der Spur, ohne einen einzigen fremden Abruf", async () => {
  const { einheitAlsBild, BILD_BREITE } = await import("../lib/einheitBild.ts");
  const { default: sharp } = await import("sharp");
  const v = verlaufAusGarmin(garminAntwort(laufPunkte()));
  const { kurven, dauerSek } = kurvenAusVerlauf(v, "run");
  const d = bildDaten({ einheit: { ...LAUF, title: "Künten Laufen 🏃" }, detail: DETAIL, route: ROUTE, kurven, dauerSek, belastung: 65 });

  const echt = globalThis.fetch;
  const gefragt = [];
  globalThis.fetch = async (u) => {
    gefragt.push(String(u));
    throw new Error("kein Netz im Test");
  };
  let jpeg;
  try {
    jpeg = await einheitAlsBild(d);
  } finally {
    globalThis.fetch = echt;
  }
  assert.ok(jpeg, "kein Bild");
  assert.equal(bildTyp(jpeg).mime, "image/jpeg");
  // data:-Adressen sind keine Abrufe: so laedt @vercel/og sein eigenes wasm.
  const fremd = gefragt.filter((u) => !u.startsWith("data:") && !/tile\.openstreetmap\.org|wms\.geo\.admin\.ch|data\.geopf\.fr/.test(u));
  assert.deepEqual(fremd, [], "das Rendern hat ausser den Kartendiensten etwas abgerufen");

  const m = await sharp(jpeg).metadata();
  assert.equal(m.width, BILD_BREITE);
  assert.ok(m.height > 1500 && m.height < 2600, `unplausible Hoehe ${m.height}`);
  const { data, info } = await sharp(jpeg).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const px = (x, y) => [...data.subarray((y * info.width + x) * 3, (y * info.width + x) * 3 + 3)];
  // Oben der rote Kopf, unten Papier — zugeschnitten unter dem Fuss.
  const rot = px(20, 20);
  assert.ok(rot[0] > 190 && rot[1] < 70 && rot[2] < 60, `kein Signalrot oben: ${rot}`);
  const unten = px(540, info.height - 5);
  assert.ok(unten.every((c, i) => Math.abs(c - [250, 247, 246][i]) < 8), `unten kein Papier: ${unten}`);
  // Zugeschnitten: der Fuss steht knapp ueber dem Rand, nicht ueber einer leeren Flaeche.
  const papier = (x, y) => px(x, y).every((c, i) => Math.abs(c - [250, 247, 246][i]) < 24);
  let letzte = info.height - 1;
  while (letzte > 0 && [...Array(info.width).keys()].every((x) => papier(x, letzte))) letzte--;
  assert.ok(info.height - 1 - letzte <= 70, `${info.height - 1 - letzte} px leerer Grund unter dem Fuss — zuschneiden greift nicht`);
});

test("der Ablauf faellt nie: ohne Inhalt null, Garmin-Verlauf aus der Live-Schnittstelle", async (t) => {
  const { holeVerlauf } = await import("../lib/einheitBildAblauf.ts");

  await t.test("Garmin: ein Abruf der Detail-Antwort mit Verlauf, ohne Spur", async () => {
    const pfade = [];
    globalThis.__garminRohAny = async (_u, pfad, query) => {
      pfade.push({ pfad, query });
      return garminAntwort(laufPunkte());
    };
    try {
      const v = await holeVerlauf("u", LAUF, [LAUF], new Map());
      assert.ok(v?.puls, "kein Verlauf");
      assert.equal(pfade.length, 1);
      assert.equal(pfade[0].pfad, "/activity-service/activity/24806497075/details");
      assert.equal(pfade[0].query.maxPolylineSize, "0", "die Spur liegt schon in der Datenbank");
    } finally {
      delete globalThis.__garminRohAny;
    }
  });

  await t.test("wirft Garmin, kommt der naechste Zwilling dran — und am Ende null statt eines Fehlers", async () => {
    globalThis.__garminRohAny = async () => {
      throw new Error("Garmin gesperrt");
    };
    const apple = { ...LAUF, id: "apple", source: "Apple Health", externalId: null };
    const serie = { schrittSek: 10, startAt: "x", reihen: { heartRate: Array(40).fill(150), distance: Array(40).fill(30) } };
    try {
      const v = await holeVerlauf("u", LAUF, [LAUF, apple], new Map([["apple", serie]]));
      assert.ok(v, "der Apple-Zwilling haette den Verlauf geliefert");
      assert.equal(v.tempo[0], 3);
      assert.equal(await holeVerlauf("u", LAUF, [LAUF], new Map()), null);
    } finally {
      delete globalThis.__garminRohAny;
    }
  });

  await t.test("die Rueckmeldung ruft den Ablauf, und der Rueckfall ist das Streckenbild", () => {
    const sync = lies("../lib/sync.ts");
    const start = sync.indexOf("Das Bild nach der Einheit hinterher");
    const block = sync.slice(start, start + 3000);
    assert.match(block, /bildNachEinheit\(/);
    assert.match(block, /await import\("\.\/einheitBildAblauf"\)/, "statisch geladen zieht jeder Sync next/og mit");
    assert.match(lies("../lib/einheitBildAblauf.ts"), /routeAlsPng\(p\.route\)/, "ohne Rueckfall ginge bei jedem Renderfehler auch das Streckenbild verloren");
  });
});
