// Garmin als Quelle (lib/garminNennung.ts): der Wortlaut, und dass er aus den
// Zeilen kommt, die wirklich von Garmin sind.
//
// Was hier still schiefgehen kann:
//   1. Ein Geraet steht bei Werten, die es nicht gemessen hat: das Modell einer
//      anderen Quelle, oder eines neben einem unbekannten.
//   2. Garmin fehlt, obwohl seine Werte in der Zeile stecken: fuehrend heisst
//      sie "Strava", der Puls kam von der Uhr.
//   3. Unsere Rechnung liest sich als Garmins Zahl.
//   4. Bild oder Export gehen ohne die Quelle hinaus.
//
// Alle Daten sind erfunden. WO die Angabe stehen muss, prueft
// tests/garminNennungAnsichten.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";

const N = await import("../lib/garminNennung.ts");
const { mergeDuplicateActivities, groupLikelyDuplicateActivities } = await import("../lib/analyticsShaping.ts");
const { fuehreGesundheitsTageZusammen } = await import("../lib/healthMerge.ts");
const { bildDaten } = await import("../lib/einheitBildDaten.ts");
const { einheitAlsBild, BILD_BREITE } = await import("../lib/einheitBild.ts");
const { mitQuellenzeile } = await import("../lib/routeBild.ts");
const { planUntertitel } = await import("../lib/essplanPdf.ts");

const UHR = "Garmin Forerunner 965";
const RAD = "Garmin Edge 1040";
const garmin = (geraet, mehr = {}) => ({ source: "Garmin", garminDetail: geraet === undefined ? null : { geraet }, ...mehr });

test("ein Geraet, ein Name — ohne doppeltes Garmin, ohne erfundenes Modell", () => {
  const faelle = [
    ["Forerunner 965", UHR],
    ["Garmin Forerunner 965", UHR],
    ["GARMIN  Forerunner 965 ", UHR],
    ["Garmin® Forerunner 965", UHR],
    ["fēnix 8 Pro – 51 mm", "Garmin fēnix 8 Pro – 51 mm"],
    ["unknown", "Garmin"],
    ["Unknown Device", "Garmin"],
    ["Garmin unknown", "Garmin"],
    ["Garmin", "Garmin"],
    ["", "Garmin"],
    [null, "Garmin"],
    [undefined, "Garmin"],
    [{ name: "x" }, "Garmin"],
  ];
  for (const [geraet, erwartet] of faelle) assert.equal(N.garminNennung({ source: "Garmin", geraet }), erwartet, JSON.stringify(geraet));
  // Die andere Richtung: keine Garmin-Zeile, keine Nennung — auch mit Geraetefeld.
  for (const source of ["Strava", "Polar", "Manuell", "", null, undefined]) assert.equal(N.garminNennung({ source, geraet: "Forerunner 965" }), null, String(source));
});

test("das Modell zaehlt nur aus Garmins eigenem Detail", () => {
  assert.equal(N.quelleDerEinheit(garmin("Forerunner 965")), UHR);
  // In derselben Spalte liegt auch, was andere geschrieben haben (`quelle`).
  assert.equal(N.quelleDerEinheit({ source: "Garmin", garminDetail: { quelle: "Strava", geraet: "Wahoo ELEMNT" } }), "Garmin");
  assert.equal(N.quelleDerEinheit({ source: "Polar", garminDetail: { quelle: "Polar", geraet: "Vantage V3" } }), "Polar");
  assert.deepEqual(N.garminDerEinheit({ source: "Polar", garminDetail: { quelle: "Polar", geraet: "Vantage V3" } }), []);
});

test("zusammengefuehrte Einheiten behalten die Uhr, die etwas beigetragen hat", async (t) => {
  const zeile = (source, mehr) => ({ id: source, date: "2026-12-20", title: "Runde", type: "running", distanceKm: 12, durationMin: 60, avgHr: null, avgPaceMinPerKm: null, source, garminDetail: null, ...mehr });
  const uhr = zeile("Garmin", { avgHr: 151, garminDetail: { geraet: "Forerunner 965" } });
  const strava = zeile("Strava", { durationMin: 61 });
  const polar = zeile("Polar", { durationMin: 61, avgHr: 149 });
  const eine = (zeilen, order) => {
    const raus = mergeDuplicateActivities(zeilen, order);
    assert.equal(raus.length, 1, "nicht als eine Einheit erkannt");
    return raus[0];
  };

  await t.test("Strava fuehrt, der Puls kam von der Uhr: beide stehen da", () => {
    const e = eine([uhr, strava], ["Strava", "Garmin"]);
    assert.equal(e.source, "Strava");
    assert.equal(e.avgHr, 151);
    assert.equal(N.quelleDerEinheit(e), `Strava + ${UHR}`);
    assert.equal(N.ausGarminDaten(N.quellenDerEinheiten([e])), `teilweise aus Daten von ${UHR}`);
  });
  await t.test("die Uhr fuehrt: ihr Name, nicht der des Umwegs", () => {
    const e = eine([uhr, strava], ["Garmin", "Strava"]);
    assert.equal(N.quelleDerEinheit(e), UHR);
    assert.equal("garminDabei" in e, false);
  });
  await t.test("ohne Garmin aendert sich nichts", () => {
    const e = eine([polar, strava], ["Polar", "Strava"]);
    assert.equal("garminDabei" in e, false);
    assert.equal(N.quelleDerEinheit(e), "Polar");
    assert.deepEqual(N.garminDerEinheit(e), []);
  });
  await t.test("Eckwerte der Uhr, Runden von woanders: das eigene Geraet bleibt stehen", () => {
    // reicheresDetail tauscht die blosse Meldung gegen die ausgewertete Aufzeichnung.
    const meldung = zeile("Garmin", { avgHr: 151, garminDetail: { geraet: "Forerunner 965", nurZusammenfassung: true } });
    const mitRunden = zeile("Strava", { durationMin: 61, garminDetail: { quelle: "Strava", runden: [{ distanzM: 1000 }] } });
    const e = eine([meldung, mitRunden], ["Garmin", "Strava"]);
    assert.equal(e.garminDetail.quelle, "Strava", "die Aufzeichnung geht vor");
    assert.equal(N.quelleDerEinheit(e), UHR);
  });
  await t.test("die Einheitenliste der Analyse nennt die ganze Gruppe", () => {
    const [gruppe] = groupLikelyDuplicateActivities([strava, uhr]);
    assert.equal(N.quelleDerGruppe(gruppe.activities).split(" + ").sort().join(), [UHR, "Strava"].sort().join());
    assert.equal(N.quelleDerGruppe([garmin(undefined), garmin("Edge 1040")]), RAD, "dasselbe Garmin zweimal, einmal ohne Modell");
  });
});

test("eine Liste nennt die Quelle nur im Kopf, wenn sie fuer jede Zeile gilt", () => {
  assert.equal(N.gemeinsameNennung([garmin("Forerunner 965"), garmin("Garmin Forerunner 965")]), UHR);
  assert.equal(N.gemeinsameNennung([garmin(undefined), garmin("unknown")]), "Garmin");
  assert.equal(N.gemeinsameNennung([garmin("Forerunner 965"), garmin("Edge 1040")]), null, "zwei Geraete");
  assert.equal(N.gemeinsameNennung([garmin("Forerunner 965"), garmin(undefined)]), null, "ein bekanntes und ein unbekanntes");
  assert.equal(N.gemeinsameNennung([garmin("Forerunner 965"), { source: "Strava" }]), null);
  assert.equal(N.gemeinsameNennung([{ source: "Strava" }, { source: "Strava" }]), null, "nur Garmin wird hochgezogen");
  assert.equal(N.gemeinsameNennung([]), null);
});

test("Gesundheitswerte: die Quelle des gezeigten Felds, nie ein Modell", () => {
  const tag = (source, werte) => ({ date: "2026-12-20", source, sleepHours: null, hrv: null, restingHr: null, weightKg: null, ...werte });
  const [zusammen] = fuehreGesundheitsTageZusammen([tag("Garmin", { hrv: 61, restingHr: 47 }), tag("Oura", { sleepHours: 7.4, hrv: 58 })], ["Oura", "Garmin"], 1);
  assert.equal(zusammen.hrv, 58);
  assert.equal(zusammen.restingHr, 47);
  // Schlaf und HRV vom Ring, der Ruhepuls von der Uhr.
  assert.equal(N.vonGarminGemessen(N.quellenDerTage([zusammen], ["sleepHours", "hrv"])), null, "Garmin steht bei Werten des Rings");
  assert.equal(N.vonGarminGemessen(N.quellenDerTage([zusammen], ["restingHr"])), "Garmin");
  assert.equal(N.vonGarminGemessen(N.quellenDerTage([zusammen], ["hrv", "restingHr"])), "teilweise aus Daten von Garmin-Geräten");
  // Ein leeres Feld ist kein Wert, also keine Quelle.
  assert.deepEqual(N.quellenDerTage([zusammen], ["weightKg"]), N.KEINE_QUELLEN);
  // Den Rueckfall aus der Vergleichsreihe zeigt die Seite nicht — dann zaehlt er auch nicht.
  const [, gestern] = fuehreGesundheitsTageZusammen([tag("Oura", { hrv: 58 }), { ...tag("Garmin", { hrv: 61 }), date: "2026-12-19" }], ["Oura", "Garmin"], 2);
  assert.equal(gestern.hrv, null, "die Voraussetzung dieser Pruefung stimmt nicht mehr");
  assert.equal(N.vonGarminGemessen(N.quellenDerTage([gestern], ["hrv"])), null);
  // Ohne Zusammenfuehrung gilt die Zeile selbst.
  assert.equal(N.vonGarminGemessen(N.quellenDerTage([tag("Garmin", { hrv: 61 })], ["hrv"])), "Garmin");
});

test("gemessen heisst beim Namen, gerechnet heisst «aus Daten von»", () => {
  const q = (namen, andere = false) => ({ garmin: namen, andere });
  assert.equal(N.vonGarminGemessen(q([UHR])), UHR);
  assert.equal(N.ausGarminDaten(q([UHR])), `aus Daten von ${UHR}`);
  assert.equal(N.ausGarminDaten(q([UHR, RAD])), `aus Daten von ${UHR} und ${RAD}`);
  // Mehr als zwei, oder eines davon unbekannt: ohne Modell.
  assert.equal(N.ausGarminDaten(q([UHR, RAD, "Garmin Venu 3"])), "aus Daten von Garmin-Geräten");
  assert.equal(N.ausGarminDaten(q([UHR, "Garmin"])), "aus Daten von Garmin-Geräten");
  assert.equal(N.ausGarminDaten(q([UHR], true)), `teilweise aus Daten von ${UHR}`);
  assert.equal(N.vonGarminGemessen(q([UHR], true)), `teilweise aus Daten von ${UHR}`, "mit einer zweiten Quelle ist es nicht mehr allein die Uhr");
  assert.equal(N.ausGarminDaten(q(["Garmin"], true), "Garmin Connect"), "teilweise aus Daten von Garmin Connect");
  // Eigene Angaben machen aus jeder Rechnung ein "teilweise" — aber nie eine Nennung.
  assert.equal(N.ausGarminDaten(N.vereineQuellen(N.EIGENE_ANGABEN, N.quellenAusNamen(["Garmin"]))), "teilweise aus Daten von Garmin-Geräten");
  assert.equal(N.ausGarminDaten(N.vereineQuellen(N.EIGENE_ANGABEN, N.quellenAusNamen(["Polar", null, undefined, ""]))), null);
  assert.equal(N.vonGarminGemessen(N.quellenDerEinheiten([{ source: "Strava" }, { source: "Polar" }])), null);
  assert.equal(N.ausGarminDaten(N.KEINE_QUELLEN), null);
  assert.equal(N.alsZeile("teilweise aus Daten von Garmin-Geräten"), "Teilweise aus Daten von Garmin-Geräten");
});

// ── Bilder ──────────────────────────────────────────────────────────────────

const EINHEIT = { id: "e", title: "Abendrunde", date: "2026-12-20", startedAt: "2026-12-20 18:10:00", type: "running", distanceKm: 8.2, durationMin: 44, avgHr: 148, avgPaceMinPerKm: 5.37, source: "Garmin" };
const DETAIL = { geraet: "Forerunner 965", runden: [1, 2, 3].map((i) => ({ distanzM: 1000, sekunden: 320 + i, puls: 140 + i, paceMinProKm: 5.4 })) };
const daten = (nennung) => bildDaten({ einheit: EINHEIT, nennung, detail: DETAIL, route: null, kurven: [], dauerSek: null, belastung: 50 });

test("ein Bild nennt das Geraet der Zeile, deren Zahlen es zeigt", () => {
  assert.equal(N.nennungDerEinheit(garmin("Forerunner 965"), [{ source: "Strava", garminDetail: null }]), UHR, "die Kopie auf Strava aendert daran nichts");
  assert.equal(N.nennungDerEinheit({ source: "Strava", garminDetail: null }, [garmin("Edge 1040")]), `teilweise aus Daten von ${RAD}`);
  assert.equal(N.nennungDerEinheit({ source: "Polar", garminDetail: null }, [{ source: "Strava", garminDetail: null }]), null);
  assert.equal(daten("teilweise aus Daten von Garmin Edge 1040").nennung, "Teilweise aus Daten von Garmin Edge 1040");
  assert.equal(daten(null).nennung, null);
});

test("das Bild nach der Einheit: die Quelle steht lesbar in der Zeile unter dem Titel", async () => {
  /** Punkte in vollem Weiss in der Zeile unter dem Titel — Sportart und Datum daneben stehen in gedecktem. */
  const weissInZeile = async (nennung) => {
    const { data, info } = await sharp(await einheitAlsBild(daten(nennung))).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    assert.equal(info.width, BILD_BREITE);
    let n = 0;
    // Gruen trennt am besten: Weiss 255, gedeckt auf Signalrot 225, der Grund 43.
    for (let y = 128; y < 170; y++) for (let x = 0; x < info.width; x++) if (data[(y * info.width + x) * 3 + 1] >= 240) n++;
    return n;
  };
  const ohne = await weissInZeile(null);
  const mit = await weissInZeile(UHR);
  assert.ok(ohne < 60, `ohne Garmin steht dort schon etwas in vollem Weiss (${ohne} Punkte) — die Messung taugt nicht`);
  assert.ok(mit > ohne + 600, `die Quelle ist nicht zu sehen: ${mit} gegen ${ohne} weisse Punkte`);
});

test("das Streckenbild (Rueckfall) bekommt die Quelle als Kopfzeile, das Bild darunter bleibt ganz", async () => {
  const farbe = { r: 20, g: 120, b: 60 };
  const roh = (format) => sharp({ create: { width: 900, height: 600, channels: 3, background: farbe } })[format]().toBuffer();
  for (const format of ["png", "jpeg"]) {
    const mit = await mitQuellenzeile(await roh(format), UHR);
    assert.ok(mit, "kein Bild");
    const { data, info } = await sharp(mit).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    assert.equal((await sharp(mit).metadata()).format, format);
    assert.equal(info.width, 900);
    const kopf = info.height - 600;
    assert.ok(kopf >= 50, `Kopfzeile von ${kopf} px`);
    const px = (x, y) => [...data.subarray((y * 900 + x) * 3, (y * 900 + x) * 3 + 3)];
    const gruen = (p) => p.every((c, i) => Math.abs(c - [20, 120, 60][i]) < 12);
    assert.ok(gruen(px(450, kopf + 6)) && gruen(px(450, info.height - 3)), "das Bild ist beschnitten");
    let hell = 0;
    for (let y = 0; y < kopf; y++) for (let x = 0; x < 900; x++) if (px(x, y).every((c) => c > 200)) hell++;
    assert.ok(hell > 400, `in der Kopfzeile steht nichts Lesbares (${hell} helle Punkte)`);
  }
  // Zwei Geraete passen nicht in eine Zeile: umbrechen, nicht abschneiden.
  const kurz = (await sharp(await mitQuellenzeile(await roh("png"), "Garmin")).metadata()).height;
  const lang = (await sharp(await mitQuellenzeile(await roh("png"), "teilweise aus Daten von Garmin Forerunner 965 und Garmin Edge 1040 Solar")).metadata()).height;
  assert.ok(lang > kurz);
});

// ── Exporte ─────────────────────────────────────────────────────────────────

test("jede Seite des Essensplans nennt Garmin, wenn seine Werte in der Rechnung stecken", () => {
  assert.match(planUntertitel(110, 1, { garmin: ["Garmin"], andere: false }), /Gerechnet teilweise aus Daten von Garmin-Geräten\.$/, "Groesse und Alter gibt er selbst an: immer teilweise");
  assert.match(planUntertitel(110, 2, { garmin: [UHR], andere: true }), /Gerechnet teilweise aus Daten von Garmin Forerunner 965\.$/);
  assert.doesNotMatch(planUntertitel(110, 1, { garmin: [], andere: true }), /Garmin/);
  assert.doesNotMatch(planUntertitel(110, 1), /Garmin/, "ein Plan von vor dieser Angabe behauptet nichts");
});
