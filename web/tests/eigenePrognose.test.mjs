// Eigene Wettkampfprognose (lib/eigenePrognose.ts, lib/eigenePrognoseLaden.ts,
// repo.getLaeufeFuerPrognose, Analyse-Seite, Athletenkontext).
//
// Was hier festgehalten wird, in dieser Reihenfolge:
//  1. Daniels/Gilbert gegen seine eigene Tabelle — die Formel ist die Basis
//     jeder Zahl, ein Tippfehler in einem Koeffizienten verschoebe alles.
//  2. Der Tempo-Anker: Runden statt ganzer Lauf, Duplikate zusammengelegt,
//     Trail und Futsal draussen, der Altersabzug.
//  3. Hart, Puls oder keine Zahl — und nie eine, von der wir wissen, dass sie
//     zu langsam ist.
//  4. Ausdauer-Abschlag, Untergrenze aus Gelaufenem, Deckel.
//  5. Verlauf und Kontexttext aus derselben Rechnung.
//  6. Gegen die lokale Datenbank: die schlanke Abfrage, das Ladefenster (die
//     Zahl darf nicht davon abhaengen, WER sie laedt) und der Block im
//     echten Athletenkontext.
//
// JEDER heikle Fall ist so gebaut, dass die falsche Fassung messbar anders
// rechnen wuerde — und der Test haelt das fest (siehe Gedaechtnis "hohle
// Waechter": ein Fall, in dem Rueckfall und geprueftes Verhalten dasselbe
// ergeben, misst nur, dass irgendein Pfad laeuft).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const M = await import("../lib/eigenePrognose.ts");
const { shiftIsoDate } = await import("../lib/time.ts");
const { formatWert } = await import("../lib/svgChart.ts");
const { ERKLAERUNG } = await import("../lib/erklaerungen.ts");

const HEUTE = "2026-09-23";
const tag = (d) => shiftIsoDate(HEUTE, d);
let zaehler = 0;

/** Eine Einheit in der Form von repo.getLaeufeFuerPrognose. */
function lauf(o) {
  return {
    id: o.id ?? `l${String(++zaehler).padStart(4, "0")}`,
    date: o.date,
    title: o.title ?? "Lauf",
    type: o.type ?? "running",
    source: o.source ?? "Garmin",
    distanceKm: o.km,
    durationMin: Math.round(o.sek / 60),
    avgHr: o.hr ?? null,
    avgPaceMinPerKm: o.sek / 60 / o.km,
    maxHr: o.maxHr ?? null,
    hoehenmeter: o.hm ?? null,
    runden: o.runden ?? null,
  };
}
const runde = (m, sek, puls) => ({ distanzM: m, sekunden: sek, paceMinProKm: sek / 60 / (m / 1000), puls });

/** Lockere Laeufe alle `abstand` Tage ueber `wochen` Wochen — die Grundlast. */
function grundlage({ wochen = 20, abstand = 3, km = 6, sekProKm = 375, hr = 148, maxHr = 170, hm = 40, bisTag = -1, quelle = "Garmin" } = {}) {
  const raus = [];
  for (let d = -wochen * 7; d <= bisTag; d += abstand) raus.push(lauf({ date: tag(d), km, sek: km * sekProKm, hr, maxHr, hm, source: quelle }));
  return raus;
}

/** Der Feldtest wie bei Fynn am 17.08.: Einlaufen, 20 Minuten hart, Auslaufen. */
function feldtest(d, o = {}) {
  return lauf({
    date: tag(d),
    title: "FTP-Test Lauf",
    km: 9.395,
    sek: 452 + 1200 + 1096,
    hr: 170,
    maxHr: o.maxHr ?? 200,
    hm: 38,
    runden: [runde(1439, 452, 142), runde(4790, 1200, 184), runde(3166, 1096, 165)],
  });
}

const rechne = (laeufe, heute = HEUTE, geburtsjahr = 2005) => M.berechneEigenePrognose(M.bereiteLaeufeVor(laeufe, geburtsjahr), heute);
const zeitVon = (lage, key) => lage.prognose.distanzen.find((d) => d.key === key).sekunden;

// --- 1. Daniels/Gilbert -----------------------------------------------------

test("Daniels/Gilbert trifft die eigene VDOT-Tabelle (Daniels' Running Formula) auf 0.3 %", () => {
  // VDOT: 5 km, 10 km, Halbmarathon, Marathon in Sekunden, aus der Tabelle.
  const tabelle = {
    30: [30 * 60 + 40, 63 * 60 + 46, 2 * 3600 + 21 * 60 + 4, 4 * 3600 + 49 * 60 + 17],
    40: [24 * 60 + 8, 50 * 60 + 3, 3600 + 50 * 60 + 59, 3 * 3600 + 49 * 60 + 45],
    50: [19 * 60 + 57, 41 * 60 + 21, 3600 + 31 * 60 + 35, 3 * 3600 + 10 * 60 + 49],
  };
  for (const [vdot, zeiten] of Object.entries(tabelle)) {
    [5, 10, 21.0975, 42.195].forEach((km, i) => {
      const t = M.zeitFuerVdot(Number(vdot), km);
      assert.ok(Math.abs(t / zeiten[i] - 1) < 0.003, `VDOT ${vdot}, ${km} km: ${t.toFixed(0)} s statt ${zeiten[i]} s`);
    });
  }
  // Hin und zurueck: der Leistungswert einer prognostizierten Zeit ist wieder der Leistungswert.
  assert.ok(Math.abs(M.vdotAusLeistung(10, M.zeitFuerVdot(47.2, 10)) - 47.2) < 0.01);
});

test("Runalyzes Marathonform: Ziele wachsen mit dem Leistungswert, der Faktor liegt zwischen 0.6 und 1", () => {
  // Die Zahlen aus BasicEndurance.php (VDOT^1.135, ln(VDOT/4)*12) fuer 47.2.
  assert.ok(Math.abs(Math.pow(47.2, 1.135) - 79.4) < 0.1);
  assert.ok(Math.abs(Math.log(47.2 / 4) * 12 - 29.6) < 0.1);
  // Geforderte Form = Distanz^1.23: 5 km verlangt 7 %, bei 15 % Form kein Abschlag.
  assert.equal(M.ausdauerFaktor(5, 15), 1);
  assert.ok(Math.abs(M.ausdauerFaktor(42.195, 15) - 0.6609) < 0.0005);
  assert.equal(M.ausdauerFaktor(42.195, -50), 0.6, "nie unter 60 %");
  assert.equal(M.ausdauerFaktor(42.195, 150), 1, "nie ueber 100 %");
});

// --- 2. Der Tempo-Anker ------------------------------------------------------

test("der Anker ist die harte Runde im Feldtest, nicht der ganze Lauf mit Ein- und Auslaufen", () => {
  const laeufe = [...grundlage(), feldtest(-37), lauf({ date: tag(-60), km: 5, sek: 1900, hr: 150, maxHr: 201 })];
  const lage = rechne(laeufe);
  assert.ok(lage.ok, lage.grund);
  const a = lage.prognose.anker;
  assert.equal(a.art, "hart");
  assert.equal(a.wo, "Runde 2");
  assert.equal(a.km, 4.79);
  assert.equal(a.sek, 1200);
  assert.deepEqual(lage.prognose.hfMax, { wert: 200, herkunft: "gemessen" }, "der ZWEIThoechste Maximalpuls (201 ist ein Ausreisser-Kandidat)");
  const erwartet5k = Math.round(M.zeitFuerVdot(M.vdotAusLeistung(4.79, 1200), 5));
  assert.equal(zeitVon(lage, "race5kSec"), erwartet5k);
  // Gegenprobe im Test: aus dem GANZEN Lauf waere die Prognose deutlich langsamer.
  const ganzer = Math.round(M.zeitFuerVdot(M.vdotAusLeistung(9.395, 2748), 5));
  assert.ok(ganzer - erwartet5k > 120, `der ganze Lauf ergaebe ${ganzer} s, die Runde ${erwartet5k} s — der Fall muss die beiden unterscheiden`);
});

test("Intervalle ohne Pausenrunden werden nicht zu einem Dauerlauf zusammengezogen", () => {
  // 13.1 km, gespeichert sind nur die sechs Belastungen (so am Testkonto):
  // verbunden waeren das 4.8 km in 3:41/km — ein Dauerlauf, den es nie gab.
  const reps = Array.from({ length: 6 }, (_, i) => runde(800, 173 + i * 2, 168 + i));
  const intervalle = lauf({ date: tag(-13), title: "Intervalle 6x800m", km: 13.1, sek: 68 * 60, hr: 155, maxHr: 190, hm: 30, runden: reps });
  const lage = rechne([...grundlage({ maxHr: 190 }), intervalle, feldtest(-40)]);
  assert.ok(lage.ok);
  assert.equal(lage.prognose.anker.titel, "FTP-Test Lauf");
  // Gegenprobe: dieselben Runden LUECKENLOS (mit den Trabpausen dazwischen,
  // Ein- und Auslaufen) sind ein echter Verlauf und duerfen verbunden werden —
  // und dann waere der verbundene Abschnitt NICHT schneller als der Test.
  const pause = runde(400, 150, 150);
  const komplett = [runde(3700, 1500, 145), ...reps.flatMap((r, i) => (i < 5 ? [r, pause] : [r])), runde(2600, 915, 150)];
  const summeM = komplett.reduce((s, r) => s + r.distanzM, 0);
  const summeSek = komplett.reduce((s, r) => s + r.sekunden, 0);
  const echt = rechne([...grundlage({ maxHr: 190 }), feldtest(-40), lauf({ ...intervalle, date: tag(-13), title: "Intervalle 6x800m", km: summeM / 1000, sek: summeSek, hr: 155, maxHr: 190, hm: 30, runden: komplett })]);
  assert.equal(echt.prognose.anker.titel, "FTP-Test Lauf", "mit Pausen ist der verbundene Abschnitt langsamer als der Test");
  // Und die falsche Fassung (verbinden ohne Pausen) haette den Anker gestellt:
  const verbunden = reps.slice(0, 5).reduce((s, r) => ({ m: s.m + r.distanzM, sek: s.sek + r.sekunden }), { m: 0, sek: 0 });
  assert.ok(M.vdotAusLeistung(verbunden.m / 1000, verbunden.sek) > M.vdotAusLeistung(4.79, 1200) + 4);
});

test("Garmin und Strava liefern denselben Lauf: einmal gezaehlt, Puls aus der Zwillingszeile", () => {
  const garmin = [...grundlage(), feldtest(-37)];
  // Strava: dieselben Laeufe, ohne Puls und ohne Runden (so steht es in Produktion).
  const strava = garmin.map((l) => ({ ...l, id: `s-${l.id}`, source: "Strava", type: "Lauf", avgHr: null, maxHr: null, runden: null, hoehenmeter: null }));
  const nurGarmin = rechne(garmin);
  const beide = rechne([...strava, ...garmin]);
  assert.ok(nurGarmin.ok && beide.ok);
  assert.equal(beide.prognose.ausdauer.wochenKm, nurGarmin.prognose.ausdauer.wochenKm, "die Wochenkilometer duerfen sich nicht verdoppeln");
  assert.deepEqual(beide.prognose.distanzen, nurGarmin.prognose.distanzen);
  assert.equal(beide.prognose.anker.puls, 184, "Puls und Runden kommen aus der Garmin-Zeile, auch wenn Strava zuerst kommt");
  // Gegenprobe: ohne Zusammenlegen waeren es doppelt so viele Kilometer.
  const summe = [...strava, ...garmin].filter((l) => l.date > tag(-130)).reduce((s, l) => s + l.distanceKm, 0);
  assert.ok(summe / 130 * 7 > nurGarmin.prognose.ausdauer.wochenKm * 1.8);
});

test("Trail mit vielen Hoehenmetern und Futsal-Zeilen werden nie zum Anker", () => {
  const trail = lauf({ date: tag(-10), title: "Trail", type: "trail_running", km: 10, sek: 2400, hr: 186, maxHr: 199, hm: 400 });
  const futsal = lauf({ date: tag(-5), title: "Futsal", km: 1.22, sek: 65 * 60, hr: 127, maxHr: 164, hm: 26 });
  const lage = rechne([...grundlage(), feldtest(-37), trail, futsal]);
  assert.ok(lage.ok);
  assert.equal(lage.prognose.anker.titel, "FTP-Test Lauf");
  // Gegenprobe: waere der Trail flach, ware ER der Anker — der Filter entscheidet.
  assert.ok(M.vdotAusLeistung(10, 2400) > M.vdotAusLeistung(4.79, 1200));
  const flach = rechne([...grundlage(), feldtest(-37), { ...trail, hoehenmeter: 50 }, futsal]);
  assert.equal(flach.prognose.anker.titel, "Trail");
});

test("eine Leistung jenseits von 6 Wochen zaehlt 0.5 % je Woche weniger", () => {
  const lage = rechne([...grundlage(), feldtest(-70)]);
  assert.ok(lage.ok);
  const a = lage.prognose.anker;
  assert.ok(Math.abs(a.abzug - 0.02) < 1e-9, `Abzug ${a.abzug}`);
  assert.ok(Math.abs(lage.prognose.vdot - a.vdotLeistung * 0.98) < 1e-9);
  // 12 Wochen und ein Tag: faellt aus dem Fenster, der Anker ist dann ein lockerer Lauf.
  const zuAlt = rechne([...grundlage(), feldtest(-84)]);
  assert.notEqual(zuAlt.ok && zuAlt.prognose.anker.titel, "FTP-Test Lauf");
});

// --- 3. Hart, Puls oder keine Zahl -------------------------------------------

test("nur lockere Laeufe: mit Puls der letzten 30 Tage schaetzt der Puls, sonst gibt es keine Zahl", () => {
  // Maximalpuls gemessen 190; alle Laeufe bei 140 (74 %).
  const locker = (bisTag) => grundlage({ hr: 140, maxHr: 190, bisTag, wochen: 12 });
  const mitPuls = rechne(locker(-1));
  assert.ok(mitPuls.ok, mitPuls.grund);
  assert.equal(mitPuls.prognose.anker.art, "puls");
  assert.ok(mitPuls.prognose.anker.pulsSchaetzung.laeufe >= 2);
  // Gegenprobe: die Zeit allein laege deutlich darunter — sonst misst der Fall nichts.
  assert.ok(mitPuls.prognose.vdot > mitPuls.prognose.anker.vdotLeistung + 3);
  assert.match(M.eigenePrognoseGrundlage(mitPuls.prognose)[0], /geschätzt/);
  // Letzter Lauf vor 35 Tagen: kein Puls-Fenster mehr, und die Zeit waere
  // eine Untergrenze, von der wir wissen, dass sie zu langsam ist.
  const alt = rechne(locker(-35));
  assert.equal(alt.ok, false);
  assert.match(alt.grund, /alle locker/);
});

test("ohne jeden Puls ist die schnellste Leistung eine vorsichtige Untergrenze — und das steht dabei", () => {
  const ohne = grundlage({ quelle: "Strava", hr: null, maxHr: null }).map((l) => ({ ...l, avgHr: null, maxHr: null }));
  const lage = rechne(ohne, HEUTE, null);
  assert.ok(lage.ok);
  assert.equal(lage.prognose.anker.art, "schnellster");
  assert.equal(lage.prognose.hfMax, null);
  assert.match(M.eigenePrognoseGrundlage(lage.prognose)[0], /Ohne Puls .* eher zu vorsichtig/);
});

test("weniger als drei Laeufe in 12 Wochen: keine Prognose, mit Zahl im Grund", () => {
  const zwei = [lauf({ date: tag(-3), km: 7, sek: 2400, hr: 170, maxHr: 190 }), lauf({ date: tag(-20), km: 7, sek: 2400, hr: 170, maxHr: 189 })];
  const lage = rechne(zwei);
  assert.equal(lage.ok, false);
  assert.match(lage.grund, new RegExp(`mindestens ${M.MIN_LAEUFE} Läufe .* bisher 2`));
  assert.equal(M.eigenePrognoseKontext(rechne([]), null), "", "wer gar nicht laeuft, bekommt keinen Absatz im Kontext");
  assert.match(M.eigenePrognoseKontext(lage, null), /Keine eigene Prognose: .*bisher 2/);
});

test("Maximalpuls: ein zu niedriger gemessener Wert wird von der Altersformel begrenzt", () => {
  // Gemessen nur 170 (nie ausbelastet), Jahrgang 2005: Tanaka 193, Grenze 183.
  const v = M.bereiteLaeufeVor(grundlage({ maxHr: 170 }), 2005);
  assert.deepEqual(M.maximalpuls(v, HEUTE), { wert: 183, herkunft: "gemessen" });
  assert.deepEqual(M.maximalpuls(M.bereiteLaeufeVor(grundlage({ maxHr: null }), 2005), HEUTE), { wert: 193, herkunft: "alter" });
  assert.equal(M.maximalpuls(M.bereiteLaeufeVor(grundlage({ maxHr: null }), null), HEUTE), null);
});

test("Maximalpuls: die eine echte Spitze im harten Lauf zaehlt, ein Messfehler im lockeren nicht", () => {
  // Nur der Feldtest erreicht 200 (Schnitt der harten Runde 184 = 92 %). Die
  // Regel "zweithoechster Wert" allein ergaebe 170 -> Altersgrenze 183, und
  // dann stuende "184 bpm, 101 % deines Maximalpulses" im Text.
  const mitTest = M.bereiteLaeufeVor([...grundlage({ maxHr: 170 }), feldtest(-37)], 2005);
  assert.deepEqual(M.maximalpuls(mitTest, HEUTE), { wert: 200, herkunft: "gemessen" });
  const lage = M.berechneEigenePrognose(mitTest, HEUTE);
  assert.ok(lage.prognose.anker.pulsAnteil <= 1, `Pulsanteil ${lage.prognose.anker.pulsAnteil}`);
  // Ein Ausreisser von 222 in einem lockeren Lauf (Schnitt 148) setzt nichts.
  const mitFehler = M.bereiteLaeufeVor([...grundlage({ maxHr: 170 }), feldtest(-37), lauf({ date: tag(-9), km: 6, sek: 2250, hr: 148, maxHr: 222, hm: 30 })], 2005);
  assert.equal(M.maximalpuls(mitFehler, HEUTE).wert, 200);
  // Und kein Maximalpuls unter einem gelaufenen 10-Minuten-Schnitt, auch ohne Spitzenwerte.
  const ohneSpitzen = M.bereiteLaeufeVor([...grundlage({ maxHr: null }), { ...feldtest(-37), maxHr: null }], 1960);
  assert.ok(M.maximalpuls(ohneSpitzen, HEUTE).wert >= 184);
});

// --- 4. Ausdauer, Untergrenze, Deckel ----------------------------------------

test("mehr Wochenkilometer und lange Laeufe machen Halbmarathon und Marathon schneller, 5 km nicht", () => {
  const wenig = rechne([...grundlage({ abstand: 4 }), feldtest(-20)]);
  const viel = rechne([...grundlage({ abstand: 1, km: 10 }), feldtest(-20), ...[-7, -21, -35].map((d) => lauf({ date: tag(d), km: 28, sek: 28 * 360, hr: 150, maxHr: 175 }))]);
  assert.ok(wenig.ok && viel.ok);
  assert.ok(viel.prognose.ausdauer.formProzent > wenig.prognose.ausdauer.formProzent + 30);
  assert.equal(zeitVon(viel, "race5kSec"), zeitVon(wenig, "race5kSec"), "5 km haengen am Tempo, nicht am Umfang");
  assert.ok(zeitVon(viel, "raceMarathonSec") < zeitVon(wenig, "raceMarathonSec") - 600);
  assert.equal(viel.prognose.ausdauer.langeLaeufe, 3);
});

test("ein gelaufener Halbmarathon ist die Untergrenze, auch wenn die Marathonform ihn druecken wuerde", () => {
  const hm = lauf({ date: tag(-17), title: "Sarnerseelauf", km: 21.27, sek: 5743, hr: 175, maxHr: 188 });
  const lage = rechne([...grundlage({ abstand: 5 }), hm], HEUTE, 1997);
  assert.ok(lage.ok);
  const d = lage.prognose.distanzen.find((x) => x.key === "raceHalfSec");
  assert.equal(d.boden?.titel, "Sarnerseelauf");
  const ausHm = Math.round(M.zeitFuerVdot(M.vdotAusLeistung(21.27, 5743), 21.0975));
  assert.equal(d.sekunden, ausHm, "die Halbmarathon-Prognose ist, was er gelaufen ist");
  // Gegenprobe: mit dem reinen Abschlag waere es mehr als eine Minute langsamer.
  assert.ok(Math.round(M.zeitFuerVdot(lage.prognose.vdot * d.faktor, 21.0975)) > ausHm + 60);
});

test("der Ausdauer-Satz nennt den Zeitraum vor der Zahl — er ist ein Schnitt, nicht der aktuelle Umfang", () => {
  // Modellvergleich 20.12.2026: als "25.3 km pro Woche (letzte 180 Tage; …)"
  // gaben vier von zwoelf Modellen die Zahl als aktuellen Wochenumfang wieder.
  const lage = rechne([...grundlage({ abstand: 4 }), feldtest(-20)]);
  assert.ok(lage.ok);
  const satz = M.eigenePrognoseGrundlage(lage.prognose).find((s) => s.startsWith("Ausdauer:"));
  assert.match(satz, /^Ausdauer: im Schnitt der letzten \d+ Tage \d+\.\d Laufkilometer pro Woche \(/, satz);
});

test("wer erst seit drei Wochen aufzeichnet, liest keinen Wochenschnitt ueber zehn Wochen", () => {
  // Probe mit dem echten Modell, 24.12.2026: drei Wochen zu 32 km, und der Coach sprach von «rund 10 Laufkilometern im Wochenschnitt».
  const kurz = rechne(grundlage({ wochen: 3, abstand: 2, km: 9 }));
  assert.ok(kurz.ok);
  assert.equal(kurz.prognose.ausdauer.erstSeit, tag(-21));
  const saetze = M.eigenePrognoseGrundlage(kurz.prognose).join("\n");
  assert.match(saetze, /^Ausdauer: Läufe sind erst seit dem 02\.09\. aufgezeichnet, längster 9\.0 km/m);
  assert.match(saetze, /bist du vorher schon gelaufen, ist deine Marathonform höher als die gerechneten \d+ %/);
  assert.doesNotMatch(saetze, /Laufkilometer pro Woche|der Umfang fehlt/);
  assert.match(saetze, /ob der Umfang wirklich fehlt, zeigt sich nach 70 Tagen Aufzeichnung/);
  // Ab dem siebzigsten Tag ist es ein Schnitt, und dann steht er da.
  const genug = rechne(grundlage({ wochen: 10, abstand: 3, km: 9, bisTag: 0 }).map((l, i) => (i === 0 ? { ...l, date: tag(-69) } : l)));
  assert.equal(genug.prognose.ausdauer.erstSeit, null);
  assert.match(M.eigenePrognoseGrundlage(genug.prognose).join("\n"), /^Ausdauer: im Schnitt der letzten 70 Tage \d+\.\d Laufkilometer pro Woche/m);
  const knapp = rechne(grundlage({ wochen: 10, abstand: 3, km: 9, bisTag: 0 }).filter((l) => l.date > tag(-69)));
  assert.notEqual(knapp.prognose.ausdauer.erstSeit, null);
});

test("der Deckel: vom Halbmarathon zum Marathon hoechstens Riegel-Exponent 1.2", () => {
  const lage = rechne([...grundlage({ abstand: 4 }), feldtest(-20)]);
  assert.ok(lage.ok);
  const hm = lage.prognose.distanzen.find((x) => x.key === "raceHalfSec");
  const m = lage.prognose.distanzen.find((x) => x.key === "raceMarathonSec");
  assert.equal(m.gedeckeltVon, "raceHalfSec");
  assert.ok(Math.abs(m.sekunden - hm.sekunden * Math.pow(42.195 / 21.0975, M.FADE_MAX)) <= 1);
  // Gegenprobe: Runalyzes Faktor allein ergaebe hier einen Marathon, der mehr als
  // 15 Minuten langsamer ist — ohne den Deckel stuende dieser Fall anders da.
  assert.ok(M.zeitFuerVdot(lage.prognose.vdot * m.faktor, 42.195) > m.sekunden + 900);
  assert.match(M.eigenePrognoseGrundlage(lage.prognose).join(" "), /Marathon: gedeckelt/);
  // Und die Reihenfolge stimmt: jede Distanz langsamer als die kuerzere.
  const z = lage.prognose.distanzen.map((x) => x.sekunden);
  assert.ok(z[0] < z[1] && z[1] < z[2] && z[2] < z[3]);
});

// --- 4b. Befunde der Pruefer vom 23.09.2026 -----------------------------------

test("ein schnellerer Test ergibt nie eine langsamere Prognose — auch nicht an der alten 10-Minuten-Grenze", () => {
  const basis = grundlage({ hr: 140, maxHr: 175 });
  const test = (sek) => lauf({ date: tag(-10), title: "2.4-km-Test", km: 2.4, sek, hr: 178, maxHr: 190, hm: 10 });
  const langsam = rechne([...basis, test(605)], HEUTE, 1995);
  const schnell = rechne([...basis, test(595)], HEUTE, 1995);
  assert.ok(langsam.ok && schnell.ok);
  assert.equal(schnell.prognose.anker.titel, "2.4-km-Test", "unter 10 Minuten bleibt der Test sichtbar (Grenze ist die Distanz)");
  assert.equal(schnell.prognose.anker.art, "hart");
  for (const d of ["race5kSec", "race10kSec", "raceHalfSec", "raceMarathonSec"]) {
    assert.ok(zeitVon(schnell, d) <= zeitVon(langsam, d), `${d}: schneller gelaufen, langsamer prognostiziert`);
  }
  // Gegenprobe: mit der alten Zeitgrenze waere der 9:55-Test weggefallen und
  // die Puls-Schaetzung haette uebernommen — die lag deutlich darueber.
  assert.ok(M.vdotAusLeistung(2.4, 595) > 42);
});

test("die im Chat nachgetragene Einheit verdraengt die gemessene nicht", () => {
  const strava = lauf({ id: "z-strava", date: tag(-5), title: "Lauf am Morgen", type: "Lauf", source: "Strava", km: 10.05, sek: 49 * 60 + 30 });
  // Die manuelle Zeile hat den Puls UND die kleinere id — beides sprach bisher fuer sie.
  const manuell = lauf({ id: "a-manuell", date: tag(-5), title: "Lauf 10 km", type: "Lauf", source: "Manuell", km: 10, sek: 45 * 60, hr: 165 });
  const lage = rechne([...grundlage({ quelle: "Strava", hr: null, maxHr: null }).map((l) => ({ ...l, avgHr: null })), strava, manuell], HEUTE, 1995);
  assert.ok(lage.ok);
  assert.equal(lage.prognose.anker.titel, "Lauf am Morgen");
  assert.equal(lage.prognose.anker.sek, 49 * 60 + 30);
  assert.equal(lage.prognose.anker.puls, 165, "der Puls aus der nachgetragenen Zeile darf die gemessene ergaenzen");
});

test("die Untergrenze nennt das Alter der gelaufenen Zeit, wenn es abzieht", () => {
  const hm = (d) => lauf({ date: tag(d), title: "HM-Rennen", km: 21.0975, sek: 95 * 60, hr: 172, maxHr: 186 });
  const frisch = rechne([...grundlage({ abstand: 5 }), hm(-17)], HEUTE, 1990);
  const alt = rechne([...grundlage({ abstand: 5 }), hm(-83)], HEUTE, 1990);
  const hmFrisch = frisch.prognose.distanzen.find((x) => x.key === "raceHalfSec");
  const hmAlt = alt.prognose.distanzen.find((x) => x.key === "raceHalfSec");
  assert.equal(hmFrisch.sekunden, 95 * 60);
  assert.ok(hmAlt.boden && hmAlt.sekunden > 95 * 60, "mit Altersabzug langsamer als gelaufen");
  const satz = M.eigenePrognoseGrundlage(alt.prognose).find((s) => s.startsWith("Halbmarathon: angehoben"));
  assert.match(satz, /12 Wochen alt und zählt deshalb 2\.9 % weniger/);
  assert.doesNotMatch(M.eigenePrognoseGrundlage(frisch.prognose).find((s) => s.startsWith("Halbmarathon: angehoben")), /Wochen alt/);
});

test("eine einzelne gespeicherte Belastungsrunde bleibt eine Leistung, auch wenn die Runden nicht lueckenlos sind", () => {
  const nurTest = { ...feldtest(-20), runden: [runde(4790, 1200, 184)] };
  const lage = rechne([...grundlage(), nurTest]);
  assert.equal(lage.prognose.anker.wo, "Runde 1");
  assert.equal(lage.prognose.anker.sek, 1200);
});

test("ohne Maximalpuls sagt der Text nicht, der Puls zeige nichts Hartes", () => {
  const ohneHf = grundlage({ quelle: "Strava", maxHr: null });
  const lage = rechne(ohneHf, HEUTE, null);
  assert.equal(lage.prognose.hfMax, null);
  const satz = M.eigenePrognoseGrundlage(lage.prognose)[0];
  assert.match(satz, /Ohne Maximalpuls .* ist nicht zu sehen/);
  assert.doesNotMatch(satz, /zeigt keinen hart gelaufenen/);
});

test("langsame Laeufer: verschiedene 5-km-Zeiten ergeben verschiedene Marathonzeiten (keine Suchgrenze bei 12 min/km)", () => {
  const einsteiger = (sek) => rechne([...grundlage({ abstand: 4, km: 4, sekProKm: 660, hr: 150, maxHr: 185 }), lauf({ date: tag(-6), title: "5 km", km: 5, sek, hr: 175, maxHr: 186 })], HEUTE, 1985);
  const m = [45 * 60, 46 * 60 + 40, 50 * 60].map((s) => zeitVon(einsteiger(s), "raceMarathonSec"));
  assert.equal(new Set(m).size, 3, `Marathon ${m.join(", ")}`);
  assert.ok(m[0] < m[1] && m[1] < m[2]);
  assert.ok(m.every((x) => x !== 42.195 * 12 * 60), "nicht an der alten Suchgrenze");
});

// --- 5. Verlauf und Texte ----------------------------------------------------

test("der Verlauf ist dieselbe Rechnung je Tag: heute gleich, vor dem Test langsamer, vor dem ersten Lauf leer", () => {
  const laeufe = [...grundlage({ wochen: 8 }), feldtest(-20)];
  const v = M.bereiteLaeufeVor(laeufe, 2005);
  const verlauf = M.eigenePrognoseVerlauf(v, HEUTE, 90);
  const heute = M.berechneEigenePrognose(v, HEUTE);
  assert.deepEqual(verlauf[verlauf.length - 1], M.alsPrognoseTag(heute.prognose));
  assert.ok(verlauf[0].date > tag(-89), "vor dem dritten Lauf gibt es keine Prognose");
  const vorher = verlauf.find((t) => t.date === tag(-21));
  const nachher = verlauf.find((t) => t.date === tag(-20));
  assert.ok(vorher && nachher);
  assert.ok(nachher.race5kSec < vorher.race5kSec - 60, "der Test macht die Prognose am selben Tag schneller");
});

test("der Kontexttext nennt die vier Zeiten, den Vergleich und die Grundlage — ohne Gerätemarke", () => {
  const v = M.bereiteLaeufeVor([...grundlage(), feldtest(-37)], 2005);
  const heute = M.berechneEigenePrognose(v, HEUTE);
  const text = M.eigenePrognoseKontext(heute, M.berechneEigenePrognose(v, tag(-28)));
  assert.match(text, /^## Wettkampfprognose \(unsere Rechnung aus den Läufen\)$/m);
  for (const d of heute.prognose.distanzen) assert.ok(text.includes(`${d.label} ${formatWert(d.sekunden, "dauer")}`), d.label);
  assert.match(text, /- Vor 4 Wochen: 5 km /);
  assert.match(text, /Runde 2 von «FTP-Test Lauf» am 17\.08\.: 4\.79 km in 20:00, Ø Puls 184 \(92 % deines Maximalpulses\)/);
  assert.match(text, /Marathonform von \d+ %/);
  assert.doesNotMatch(text, /Garmin|Strava/, "an den Athleten nie eine Geraetemarke");
});

// --- 6. Gegen die lokale Datenbank -------------------------------------------

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) throw new Error("Dieser Test legt ein Konto an — nur gegen eine lokale Datenbank.");
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, activities } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { getLaeufeFuerPrognose, getAthleteProfile, updateAthleteProfile } = await import("../lib/repo.ts");
const L = await import("../lib/eigenePrognoseLaden.ts");
const { buildAthleteContext } = await import("../lib/coach.ts");

async function konto() {
  const [u] = await db.insert(users).values({ email: `prognose-${randomUUID()}@example.invalid`, name: "Prognose" }).returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur" });
  await updateAthleteProfile(u.id, { birthYear: 2005 });
  return u.id;
}
const zeile = (userId, l, detail) => ({
  userId,
  date: l.date,
  title: l.title,
  type: l.type,
  source: l.source,
  externalId: `${l.source}-${l.id}-${randomUUID()}`,
  distanceKm: l.distanceKm,
  durationMin: l.durationMin,
  avgHr: l.avgHr,
  avgPaceMinPerKm: l.avgPaceMinPerKm,
  garminDetail: detail === undefined ? (l.maxHr != null || l.runden || l.hoehenmeter != null ? { maxHr: l.maxHr ?? undefined, hoehenmeter: l.hoehenmeter ?? undefined, runden: l.runden ?? undefined } : null) : detail,
});

test("die schlanke Abfrage: nur Laeufe, Detailwerte nur als Zahlen, und eine kaputte Zeile kippt nichts", async () => {
  const userId = await konto();
  try {
    const test20 = feldtest(-20);
    await db.insert(activities).values([
      zeile(userId, test20),
      zeile(userId, lauf({ date: tag(-3), km: 30, sek: 3600, type: "Rad", title: "Ausfahrt" })),
      zeile(userId, lauf({ date: tag(-4), km: 12, sek: 2400, type: "Laufrad", title: "Laufrad" })),
      // Ein Maximalpuls als TEXT im JSON: ein Cast auf float8 wuerde die ganze Abfrage scheitern lassen.
      zeile(userId, lauf({ date: tag(-5), km: 6, sek: 2200, hr: 150, title: "Kaputt" }), { maxHr: "hoch", hoehenmeter: 30, runden: "keine Liste" }),
      zeile(userId, lauf({ date: tag(-400), km: 6, sek: 2200, hr: 150, title: "Zu alt" })),
      // Polar traegt Hoehenmeter in der Spalte, nie im Detail. Strava steht daneben und faellt weg (lib/stravaGrenze.ts).
      { ...zeile(userId, lauf({ date: tag(-6), km: 10, sek: 3000, title: "Polar-Trail", source: "Polar", type: "Lauf" }), null), elevationGainM: 420 },
      zeile(userId, lauf({ date: tag(-4), km: 10, sek: 3000, title: "Nur auf Strava", source: "Strava", type: "Lauf" }), null),
    ]);
    const rows = await getLaeufeFuerPrognose(userId, tag(-365));
    assert.deepEqual(rows.map((r) => r.title).sort(), ["FTP-Test Lauf", "Kaputt", "Laufrad", "Polar-Trail"], "die SQL-Vorauswahl ist eine OBERMENGE — ueber das Laufrad entscheidet classifySport");
    const kaputt = rows.find((r) => r.title === "Kaputt");
    assert.equal(kaputt.maxHr, null);
    assert.equal(kaputt.hoehenmeter, 30);
    assert.equal(kaputt.runden, null);
    assert.equal(rows.find((r) => r.title === "Polar-Trail").hoehenmeter, 420, "die Spalte zaehlt, sonst waere ein Trail ohne Garmin-Detail flach");
    assert.equal(rows.find((r) => r.title === "FTP-Test Lauf").hoehenmeter, 38, "ohne Spalte das Detail");
    const t = rows.find((r) => r.title === "FTP-Test Lauf");
    assert.equal(t.maxHr, 200);
    assert.equal(t.runden.length, 3);
    // Das Laufrad ist Rad — die Rechnung zaehlt es nicht.
    const v = M.bereiteLaeufeVor(rows, 2005);
    assert.ok(!v.laeufe.some((l) => l.title === "Laufrad"));
  } finally {
    await db.delete(users).where(eq(users.id, userId));
  }
});

test("die Zahl haengt nicht davon ab, WER laedt: Seite (182 Tage Verlauf) und Coach sehen dasselbe", async () => {
  const userId = await konto();
  try {
    // Der hoechste Maximalpuls liegt 300 Tage zurueck — ein zu kurzes Ladefenster saehe ihn nicht.
    const laeufe = [
      ...grundlage({ wochen: 20 }),
      feldtest(-30, { maxHr: 188 }),
      lauf({ date: tag(-300), km: 5, sek: 1500, hr: 180, maxHr: 204, title: "Alt 1" }),
      lauf({ date: tag(-301), km: 5, sek: 1500, hr: 180, maxHr: 203, title: "Alt 2" }),
    ];
    await db.insert(activities).values(laeufe.map((l) => zeile(userId, l)));
    const seite = await L.ladeEigenePrognose(userId, { heute: HEUTE, geburtsjahr: 2005, verlaufTage: 182 });
    const coach = await L.ladeEigenePrognoseKontext(userId, { heute: HEUTE, geburtsjahr: 2005 });
    assert.deepEqual(coach.lage, seite.lage);
    assert.deepEqual(coach.vorVierWochen, seite.vorVierWochen);
    // 204 ist bestaetigt: derselbe Lauf hatte 180 im Schnitt ueber 25 Minuten (88 %).
    assert.equal(seite.lage.prognose.hfMax.wert, 204);
    assert.deepEqual(seite.verlauf[seite.verlauf.length - 1], M.alsPrognoseTag(seite.lage.prognose));
    // Gegenprobe: mit nur 100 Tagen geladen waere der Maximalpuls ein anderer
    // (188 aus dem Feldtest statt 204 aus dem Vorjahr).
    const kurz = M.berechneEigenePrognose(M.bereiteLaeufeVor(await getLaeufeFuerPrognose(userId, tag(-100)), 2005), HEUTE);
    assert.notEqual(kurz.prognose.hfMax.wert, seite.lage.prognose.hfMax.wert);
    assert.ok(L.ladeFensterStart(HEUTE, 0) <= tag(-M.HFMAX_TAGE));
  } finally {
    await db.delete(users).where(eq(users.id, userId));
  }
});

test("nach langer Pause: Seite und Coach laden verschieden weit zurueck und rechnen trotzdem dasselbe", () => {
  // Laeufe vor 400 bis 450 Tagen, dann Pause, seit 100 Tagen wieder (der Fall der Pruefer).
  const frueher = Array.from({ length: 17 }, (_, i) => lauf({ date: tag(-450 + i * 3), km: 8, sek: 8 * 330, hr: 150, maxHr: 180 }));
  const jetzt = [...grundlage({ wochen: 14, km: 8 }), feldtest(-20)].filter((l) => l.date >= tag(-100));
  const alle = [...frueher, ...jetzt];
  const ab = (start) => M.berechneEigenePrognose(M.bereiteLaeufeVor(alle.filter((l) => l.date >= start), 2005), HEUTE);
  const seite = ab(L.ladeFensterStart(HEUTE, 182));
  const coach = ab(L.ladeFensterStart(HEUTE, 28));
  assert.ok(seite.ok && coach.ok);
  assert.deepEqual(seite.prognose, coach.prognose);
  assert.ok(seite.prognose.ausdauer.tageWochenKm <= 101, "gemittelt ueber die Zeit seit dem Wiedereinstieg");
  // Gegenprobe: das Seiten-Fenster enthaelt die alten Laeufe wirklich — mit
  // "erster = aeltester geladener Lauf" haette es 182 Tage gemittelt.
  assert.ok(alle.some((l) => l.date >= L.ladeFensterStart(HEUTE, 182) && l.date < L.ladeFensterStart(HEUTE, 28)));
});

test("der Block steht im echten Athletenkontext — und fehlt, wenn ein Pfad ihn bewusst weglaesst", async () => {
  const userId = await konto();
  try {
    await db.insert(activities).values([...grundlage(), feldtest(-37)].map((l) => zeile(userId, l)));
    const profile = await getAthleteProfile(userId);
    const eigenePrognose = await L.ladeEigenePrognoseKontext(userId, { heute: HEUTE, geburtsjahr: profile.birthYear });
    const basis = { profile, memory: [], activities: [], healthDays: [], zyklusTage: [], races: [], plan: [], compact: true, mahlzeitenFenster: [] };
    const mit = buildAthleteContext({ ...basis, eigenePrognose });
    const ohne = buildAthleteContext({ ...basis, eigenePrognose: null });
    assert.ok(mit.includes("## Wettkampfprognose (unsere Rechnung aus den Läufen)"), "der Block fehlt im Kontext");
    assert.ok(mit.includes(M.prognoseZeile(M.alsPrognoseTag(eigenePrognose.lage.prognose))), "die Zeiten im Kontext sind die der Rechnung");
    assert.ok(!ohne.includes("## Wettkampfprognose"));
  } finally {
    await db.delete(users).where(eq(users.id, userId));
  }
});

// --- Verdrahtung (Quelltext) --------------------------------------------------

test("Seite und Coach lesen ueber den einen Lader; der Parameter ist Pflicht; der Prompt kennt die Regel", () => {
  const seite = readFileSync(new URL("../app/analytics/page.tsx", import.meta.url), "utf8");
  // Mit der Sichtgrenze der Seite (lib/sichtgrenze.ts, seit 16.11.2026); der Coach gibt keine mit.
  assert.match(seite, /ladeEigenePrognose\(user\.sub, \{ heute: todayIso, geburtsjahr: profile\.birthYear \?\? null, verlaufTage: PROGNOSE_MAX_TAGE, sicht: bisSicht \}\)/);
  assert.match(seite, /\{ name: "Unsere Rechnung", inhalt: unsere \}/);
  assert.match(seite, /\{ name: "Garmin", inhalt: garminAnsicht \}/);
  // Die Verzweigung selbst: ohne Garmin-Werte nur unsere Rechnung, kein Reiter.
  // (Die beiden Reiter-Literale allein blieben auch bei umgedrehter Bedingung stehen.)
  assert.match(seite, /if \(!prognose\.hatWerte\) return unsere;/);
  // Unsere ZEITEN werden angezeigt, nicht nur die Grundlage — und die Kennzahlen
  // nur, wenn es heute eine Prognose gibt (sonst sagte die Seite etwas anderes als der Coach).
  assert.match(seite, /\{eigene\.lage\.ok \? <Kennzahlen zellen=\{eigeneZellen\} \/> : null\}/);
  assert.match(seite, /<PrognoseVerlauf tage=\{eigeneVerlauf\.tage\} reihen=\{eigeneVerlauf\.reihen\} detail=\{eigeneVerlauf\.detail\} wer="Unsere Prognose" \/>/);
  // Angezeigt, nicht nur berechnet. Die Saetze stehen seit dem 06.11.2026
  // hinter dem "i" neben „Worauf die Rechnung beruht“ (vorher eine Liste mit
  // vier langen Punkten): die Seite gibt sie dem i, und jeder Satz steht in
  // dessen Text. Der Grund ohne Prognose bleibt offen im JSX.
  assert.match(seite, /<Erklaerung zu="Worauf die Rechnung beruht" \{\.\.\.ERKLAERUNG\.prognoseGrundlage\(\{ saetze: eigeneGrundlage \}\)\} \/>/);
  const iText = ERKLAERUNG.prognoseGrundlage({ saetze: ["Tempo: «Lauftreff» am 04.08.", "Ausdauer: 40.5 km pro Woche."] }).text;
  assert.ok(iText.includes("Tempo: «Lauftreff» am 04.08.") && iText.includes("Ausdauer: 40.5 km pro Woche."), "jeder Satz steht im i");
  assert.match(seite, /\{eigene\.lage\.grund\}/);
  const coach = readFileSync(new URL("../lib/coach.ts", import.meta.url), "utf8");
  assert.match(coach, /\n  eigenePrognose: EigenePrognoseKontextDaten \| null;\n/, "Pflicht, nicht optional — ein optionales Feld vergessen die Aufrufer still");
  assert.match(readFileSync(new URL("../lib/blockRegeln.ts", import.meta.url), "utf8"), /Das sind ZWEI Rechnungen: nenn sie getrennt/, "beim Block (lib/blockRegeln.ts)");
  // Wer ihn bewusst weglaesst, sagt warum.
  for (const datei of ["lib/meal.ts", "lib/nutrition.ts", "lib/nutritionStore.ts", "lib/healthAlert.ts"]) {
    assert.match(readFileSync(new URL(`../${datei}`, import.meta.url), "utf8"), /eigenePrognose: null \/\* bewusst weggelassen: /, datei);
  }
});
