// Steht auf der Uhr, was im Plan steht? Die Gegenprobe (lib/uhr/gegenprobe.ts, R-135, 29.12.2026).
//
// Der Anlass: eine Intervalleinheit lag als ein einziger Block auf der Uhr, weil die Planzeile eine andere Dauer
// nannte als der Text. Umgekehrt ging eine falsche Schrittfolge durch, solange die Summe ungefaehr stimmte.
// Darum zaehlt hier jede Zahl, nicht die Summe.
//
// ALLE EINHEITEN SIND ERFUNDEN. Rein, ohne Datenbank und ohne Modell.
import { test } from "node:test";
import assert from "node:assert/strict";
import { gegenprobe, mengenImText } from "../lib/uhr/gegenprobe.ts";
import { geschaetzteMinuten, nurDauerWiderspricht, strukturBefunde } from "../lib/uhr/strukturPruefung.ts";

const auf = (min) => ({ kind: "single", stepType: "warmup", durationMinutes: min });
const aus = (min) => ({ kind: "single", stepType: "cooldown", durationMinutes: min });
const last = (min, mehr = {}) => ({ kind: "single", stepType: "interval", durationMinutes: min, ...mehr });
const meter = (m, stepType = "interval") => ({ kind: "single", stepType, distanceMeters: m });
const pause = (min) => ({ kind: "single", stepType: "recovery", durationMinutes: min });
const mal = (iterations, ...steps) => ({ kind: "repeat", iterations, steps });

const probe = (detail, steps, durationMin = null, sport = "running") => gegenprobe(detail, steps, { durationMin, gesamtMin: geschaetzteMinuten({ sport, steps }) });
const befunde = (detail, steps, durationMin, sport = "running") => strukturBefunde({ sport, steps }, { detail, durationMin });

// ── 1. WELCHE ZAHLEN DER TEXT NENNT ─────────────────────────────────────────

const lies = (t) =>
  mengenImText(t).filter((m) => !m.frei).map((m) => {
    const f = m.art === "zeit" ? 60 : 1;
    const w = [...new Set(m.w.map((x) => Math.round(x * f)))].join("-");
    return `${m.serien ? `${m.serien[0]}*` : ""}${m.n ? `${[...new Set(m.n)].join("-")}x` : ""}${w}${m.art === "zeit" ? "s" : "m"}`;
  }).join(" ");

test("Serien, Wiederholungen und Pausen, wie der Coach sie schreibt", () => {
  for (const [text, soll] of [
    ["2 Serien à 10×40/20 s", "2*10x40s 20s"],
    ["3x8x30/30 s", "3*8x30s 30s"],
    ["3 x 8 x 30 s / 30 s", "3*8x30s 30s"],
    ["3×(8×30/30 s)", "3*8x30s 30s"],
    ["2x4x3 Min, 2 Min Trab", "2*4x180s 120s"],
    ["4×5 Min mit 3 Min Trab", "4x300s 180s"],
    ["6 Steigerungen à 15–20 s", "6x15-20s"],
    ["vier Abschnitte von 3 Min", "4x180s"],
    ["6×400 m mit 200 m Trabpause", "6x400m 200m"],
    ["5 km locker, dann 1:30 h rollen", "5000m 5400s"],
    ["1-2-3-2-1 Min zügig", "60s 120s 180s 120s 60s"],
    ["10 Min einlaufen, 2×12 Min, 5 Min auslaufen", "600s 2x720s 300s"],
  ]) assert.equal(lies(text), soll, text);
});

test("Was keinen Schritt braucht, zaehlt nicht: Takt, Vergleich, Essen, Summe, Ausweichplan", () => {
  for (const t of [
    "Alle 20 Min etwas trinken.",
    "Trink 2 h vorher genug.",
    "Mindestens 48 h Abstand, erst 48 h nach dem letzten harten Tag.",
    "8 h Schlaf davor.",
    "Zwischen Kraft und Lauf liegen 10 h.",
    "So hart, wie du 50 Min durchhalten kannst.",
    "Gesamt ca. 60 Min.",
    "Ca. 53 Min.",
    "Falls die Beine schwer sind, nur 3×5 Min.",
    "Bei schweren Beinen nur 3×5 Min.",
    "Wenn die Beine schwer sind: 20 Min gehen.",
    "Plan B: 60 Min auf der Rolle. Davon 3×8 Min zügig.",
    "Diese Woche noch 180 Min pro Woche.",
    "Eine Portion Kohlenhydrate nach 45–60 Min.",
  ]) assert.equal(lies(t), "", t);
  assert.equal(mengenImText("60 Min: 15 Min einlaufen, 35 Min zügig, 10 Min auslaufen.")[0].gesamt, true, "die Zahl vor dem Doppelpunkt ist die ganze Einheit");
});

test("«Ca. 53 Min. Nach Puls steuern» ist ein Satzende, «3 Min. Pause» nicht", () => {
  assert.equal(lies("10 Min einrollen, 4×4 Min hart. Ca. 53 Min. Nach Puls steuern."), "600s 4x240s");
  assert.equal(lies("4×4 Min hart, 3 Min. Pause, 8 Min. auslaufen."), "4x240s 180s 480s");
  assert.equal(lies("30 Min locker, Puls unter 130. Wenn die Beine schwer sind, 20 Min gehen."), "1800s");
  assert.equal(lies("4×5 Min hart. Ab der 3. Wiederholung ruhiger. 10 Min auslaufen."), "4x300s 600s");
});

test("Dieselbe Wiederholung nochmals mit «nur» ist die kürzere Ausweichform, allein ist sie der Hauptteil", () => {
  assert.equal(lies("4×5 Min hart, 2 Min Trab. Über 170 bpm nach der zweiten: dann nur 3×5 Min."), "4x300s 120s");
  assert.equal(lies("Heute nur 3×5 Min hart, 2 Min Trab."), "3x300s 120s");
});

// ── 2. JEDE ZAHL GEGEN JEDEN SCHRITT ────────────────────────────────────────

const TEXT = "12 Min einlaufen, 3 Steigerungen à 20 s, dann 4×5 Min an der Schwelle mit 2 Min Trabpause. 8 Min auslaufen.";
const RICHTIG = [auf(12), mal(3, last(1 / 3), pause(1)), mal(4, last(5), pause(2)), aus(8)];

test("Die richtige Schrittfolge ist sauber, und jeder Schritt steht im Text", () => {
  assert.deepEqual(probe(TEXT, RICHTIG, 52), { fehlt: [], offen: [], unklar: [], erfunden: [], verschoben: [], ausgeschrieben: true, nenntMehr: false });
  assert.deepEqual(befunde(TEXT, RICHTIG, 52), []);
});

test("Jede einzelne falsche Zahl faellt auf, auch wenn die Summe stimmt", () => {
  for (const [was, steps, muster] of [
    ["eine Wiederholung zu wenig", [auf(12), mal(3, last(1 / 3), pause(1)), mal(3, last(5), pause(2)), aus(15)], /4×5 Min/],
    ["eine Wiederholung zu viel", [auf(12), mal(3, last(1 / 3), pause(1)), mal(5, last(5), pause(2)), aus(8)], /4×5 Min/],
    ["zu kurze Belastung", [auf(12), mal(3, last(1 / 3), pause(1)), mal(4, last(4), pause(3)), aus(8)], /4×5 Min/],
    ["falsche Pause", [auf(12), mal(3, last(1 / 3), pause(1)), mal(4, last(5), pause(0.5)), aus(8)], /2 Min/],
    ["fehlende Steigerungen", [auf(16), mal(4, last(5), pause(2)), aus(8)], /3×20 s/],
    ["zu lange Steigerungen", [auf(12), mal(3, meter(400), pause(1)), mal(4, last(5), pause(2)), aus(8)], /3×20 s/],
    ["fehlendes Einlaufen", [auf(5), mal(3, last(1 / 3), pause(1)), mal(4, last(5), pause(2)), aus(8)], /12 Min/],
    ["fehlendes Auslaufen", [auf(12), mal(3, last(1 / 3), pause(1)), mal(4, last(5), pause(2)), aus(3)], /8 Min/],
  ]) {
    // Eine falsche Laenge ist beides: 4×5 Min fehlen, und 4 Min nennt der Plan nicht.
    const b = befunde(TEXT, steps, 52).filter((x) => x.schwer);
    assert.ok(b.length >= 1 && b.length <= 2, `${was}: ${JSON.stringify(b)}`);
    assert.match(b[0].text, /^Aus dem Plan (?:fehlt|fehlen) auf der Uhr: /, was);
    assert.match(b[0].text, muster, was);
  }
});

test("Eine Pause aus dem Text muss auf der Uhr eine Pause sein, kein eigener Laufschritt", () => {
  const richtig = [auf(10), mal(4, last(5), pause(2)), aus(10)];
  const zuviel = [auf(10), mal(4, last(5), pause(1.5)), last(2), aus(10)];
  for (const satz of ["Trabpause 2 Min.", "Dazwischen jeweils 2 Min Trab.", "Pausen: je 2 Min.", "2 Min Trab dazwischen.", "2 Min lockere Pause.", "Zwischen den Wiederholungen ca. 2 Min traben."]) {
    const text = `10 Min einlaufen, 4×5 Min zügig, 10 Min auslaufen. ${satz}`;
    assert.deepEqual([probe(text, richtig, 48).offen, probe(text, zuviel, 48).offen], [[], ["2 Min"]], satz);
  }
  // Die Arbeitszeit ist keine Pause, auch wenn das Wort gleich davor oder im naechsten Satz steht.
  for (const satz of ["2 Min Trab dazwischen (12 Min Arbeitszeit).", "2 Min Trab dazwischen. Arbeitszeit 12 Min. Kurze Pausen halten den Puls oben.", "2 Min Trab dazwischen (netto 12 Min)."])
    assert.deepEqual(probe(`10 Min einlaufen, 3×4 Min hart, ${satz} 10 Min auslaufen.`, [auf(10), mal(3, last(4), pause(2)), aus(10)]).offen, [], satz);
  // Das Pausenwort gehoert nur zur Zahl daneben.
  const serien = [auf(15), mal(8, last(0.5), pause(0.25)), pause(3), mal(8, last(0.5), pause(0.25)), aus(10)];
  const text = "15 Min einrollen, 2 Serien à 8×30/15 s, 3 Min Serienpause — harte Zeit 8 Min. 10 Min ausrollen nach der Pause.";
  assert.deepEqual([probe(text, serien, 40).offen, probe(text, serien, 40).unklar], [[], []]);
});

test("Serien: so viele Bloecke, wie der Text verlangt", () => {
  const text = "10 Min einrollen, 3 Serien à 8×30/30 s, 4 Min zwischen den Serien, 10 Min ausrollen.";
  const serie = mal(8, last(0.5), pause(0.5));
  const drei = [auf(10), serie, pause(4), serie, pause(4), serie, aus(10)];
  assert.deepEqual(befunde(text, drei, 52, "cycling"), []);
  for (const steps of [[auf(10), serie, pause(4), serie, aus(10)], [auf(10), last(24), aus(10)]]) {
    const b = befunde(text, steps, 42, "cycling").filter((x) => x.schwer);
    assert.equal(b.length, 1, JSON.stringify(b));
    assert.match(b[0].text, /3 Serien/);
  }
  assert.deepEqual(probe(text, [auf(10), serie, pause(4), serie, aus(10)], 42, "cycling").fehlt, ["3 Serien à 8×30 s"]);
});

test("Zusammengesetzte Belastungen zaehlen als Ganzes: 5 Min mit drei Surges", () => {
  const text = "8 Min einrollen, 4×5 Min mit Grundlast 240–250 W und je drei 30-Sekunden-Surges bei 290–300 W, 3 Min locker. 10 Min ausrollen.";
  const block = mal(4, last(7 / 6), last(0.5), last(7 / 6), last(0.5), last(7 / 6), last(0.5), pause(3));
  assert.deepEqual(befunde(text, [auf(8), block, aus(10)], 50, "cycling"), []);
  // Ohne die Surges fehlen sie, und die 5 Minuten allein reichen nicht.
  assert.match(befunde(text, [auf(8), mal(4, last(5), pause(3)), aus(10)], 50, "cycling")[0].text, /3×30 s/);
});

test("Dieselbe Steigerung darf in Metern oder Sekunden dastehen, ein Intervall nicht", () => {
  const text = "35 Min locker, danach 4 Steigerungen à 20 s, dazwischen 1 Min gehen.";
  assert.deepEqual(probe(text, [last(35), mal(4, meter(80), pause(1))], 41).fehlt, []);
  assert.deepEqual(probe(text, [last(35), mal(4, meter(300), pause(1))], 41).fehlt, ["4×20 s"]);
  // Ohne Laenge im Text ist auch eine laengere Steigerung kein Einfall der Uhr.
  assert.deepEqual(probe("35 Min locker, 2×8 Min zügig, 4 Steigerungen.", [last(35), mal(2, last(8), pause(2)), mal(4, meter(200), pause(1))], 60).erfunden, []);
});

test("Eine Belastung, die der Text nicht nennt, ist ein sicherer Fehler", () => {
  // Bis zum 30.12.2026 ein Verdacht: dann ging der erfundene Block mit einem Hinweis auf die Uhr.
  const b = befunde("12 Min einlaufen, 3×6 Min an der Schwelle, 2 Min Trab, 8 Min auslaufen.", [auf(12), mal(3, last(6), pause(2)), mal(5, last(1.5), pause(0.5)), aus(8)], 52);
  assert.deepEqual(b.map((x) => [x.art, x.schwer]), [["gegenprobe", true]]);
  assert.match(b[0].text, /^Auf der Uhr stünde eine Belastung von 90 s, die der Plan nicht nennt\.$/);
});

test("Auch ein einzelner Schritt ohne Zahl im Text faellt auf, wenn er die Einheit zu lang macht", () => {
  const text = "12 Min einlaufen, 3×6 Min an der Schwelle, 2 Min Trab, 8 Min auslaufen.";
  assert.deepEqual(probe(text, [auf(12), mal(3, last(6), pause(2)), last(25), aus(8)], 44).erfunden, ["25 Min"]);
});

test("Ausgeschrieben ist ein Ablauf nur, wenn jede Pause und jeder einzelne Schritt seine eigene Zahl im Text hat", () => {
  const gilt = (text, steps) => probe(text, steps).ausgeschrieben;
  const intervalle = (p) => [auf(15), mal(4, last(5), pause(p)), aus(10)];
  assert.equal(gilt("15 Min einlaufen, 4×5 Min an der Schwelle, 2 Min Trab, 10 Min auslaufen.", intervalle(2)), true);
  assert.equal(gilt("15 Min einlaufen, 4×5 Min an der Schwelle, Trabpause nach Gefühl. 10 Min auslaufen.", intervalle(2)), false, "die Pause ist geraten");
  assert.equal(gilt("20 Min locker, dann 10 Min zügig.", [last(20), last(10)]), true);
  assert.equal(gilt("20 Min locker, dann 10 Min zügig.", [last(20), last(10), last(20)]), false, "die 20 Minuten stehen nur einmal da");
});

test("Was den Rest auffuellt, ist nicht erfunden", () => {
  const text = "60 Min locker, darin 4×4 Min mit schnellen Schritten, dazwischen 3 Min frei.";
  assert.deepEqual(befunde(text, [last(16), mal(4, last(4), pause(3)), last(16)], 60), []);
});

test("Ohne eine Zahl im Text sagt sie nichts", () => {
  const nichts = { fehlt: [], offen: [], unklar: [], erfunden: [], verschoben: [], ausgeschrieben: false, nenntMehr: false };
  for (const dauer of [35, null]) assert.deepEqual(probe("Locker nach Gefühl, solange es Spass macht.", [auf(10), last(20), aus(5)], dauer), nichts);
});

test("Kraft in einer gekoppelten Einheit schaetzt ihre Zeiten selbst: kein sicherer Fehler", () => {
  const text = "30 Min locker rollen. Danach Kraft: Kniebeuge 3×8, Side Plank 3×30 s je Seite.";
  const steps = [last(30), mal(3, last(0.7, { uebung: "Kniebeuge", reps: 8 }), pause(1.5)), mal(3, last(1, { uebung: "Side Plank" }), pause(1))];
  assert.deepEqual(befunde(text, steps, 42, "cycling"), []);
  const ohnePlank = befunde("30 Min locker rollen. Danach Kraft: Kniebeuge 3×8, Plank 3×90 s.", steps.slice(0, 2), 37, "cycling");
  assert.deepEqual(ohnePlank.map((b) => [b.art, b.schwer]), [["gegenprobe", false]]);
  assert.match(ohnePlank[0].text, /3×90 s/);
});

// ── 3. TEXT UND GEPLANTE DAUER WIDERSPRECHEN SICH ───────────────────────────

const VO2 = "12 Min einrollen, 2 Serien à 10×40/20 s, zwischen den Serien 4 Min locker, 10 Min ausrollen. Ca. 28 Min.";
const serie = mal(10, last(2 / 3), pause(1 / 3));
const ABLAUF = [auf(12), serie, pause(4), serie, aus(10)];

test("Steht jeder Schritt im Text, irrt die geplante Dauer: das ist nie ein Grund fuer den Ersatz", () => {
  const b = befunde(VO2, ABLAUF, 28, "cycling");
  assert.deepEqual(b.map((x) => [x.art, x.schwer, x.textTreu]), [["dauer", false, true]]);
  assert.equal(b[0].text, "Der beschriebene Ablauf dauert 46 Min, geplant sind 28 Min. Auf der Uhr steht der Ablauf.");
  assert.equal(nurDauerWiderspricht({ detail: VO2, durationMin: 28, watchPlan: { sport: "cycling", steps: ABLAUF } }), true);
  assert.equal(nurDauerWiderspricht({ detail: VO2, durationMin: 46, watchPlan: { sport: "cycling", steps: ABLAUF } }), false, "passt die Dauer, gibt es keinen Widerspruch");
});

test("Stimmt eine Zahl nicht, bleibt die falsche Dauer ein sicherer Fehler", () => {
  const falsch = [auf(12), mal(12, last(2 / 3), pause(1 / 3)), pause(4), serie, aus(10)];
  assert.ok(befunde(VO2, falsch, 28, "cycling").some((b) => b.schwer));
  assert.equal(nurDauerWiderspricht({ detail: VO2, durationMin: 28, watchPlan: { sport: "cycling", steps: falsch } }), false);
});

test("Ist der Ablauf zu kurz, gilt er nur mit Anfang und Ende: sonst fehlt vielleicht ein Satz im Text", () => {
  const ganz = "15 Min einlaufen, 5×3 Min hart, 2 Min Trab, 10 Min auslaufen.";
  const stufen = [auf(15), mal(5, last(3), pause(2)), aus(10)]; // 50 Min, geplant sind 90
  assert.deepEqual(befunde(ganz, stufen, 90).map((b) => [b.art, b.schwer, b.textTreu]), [["dauer", false, true]]);
  // Auch eine laengere Summe im Text aendert daran nichts: «Gesamt ca. 90 Min» ist dann verrechnet.
  for (const satz of ["Gesamt ca. 90 Min.", "Das sind 90 Min.", "Mit Ein- und Auslaufen 90 Min."])
    assert.deepEqual(befunde(`${ganz} ${satz}`, stufen, 90).map((b) => [b.art, b.schwer, b.textTreu]), [["dauer", false, true]], satz);
  // Ohne Auslaufen, mit einem offenen Rest oder unter der Haelfte: nicht.
  const schwer = (text, steps, dauer) => befunde(text, steps, dauer).filter((b) => b.schwer).map((b) => b.art);
  assert.deepEqual(schwer("15 Min einlaufen, 5×3 Min hart, 2 Min Trab.", stufen.slice(0, 2), 75), ["dauer"]);
  assert.deepEqual(schwer(`${ganz} Rest gleichmässig locker.`, stufen, 90), ["dauer"]);
  assert.deepEqual(schwer(ganz, stufen, 110), ["dauer"]);
  // Laenger als geplant, aber ohne Auslaufen, und der Text spricht von noch mehr: da fehlt etwas.
  const offen = "15 Min einlaufen, 5×3 Min hart, 2 Min Trab.";
  assert.deepEqual([schwer(offen, stufen.slice(0, 2), 24), schwer(`${offen} Gesamt 60 Min.`, stufen.slice(0, 2), 24)], [[], ["dauer"]]);
});

test("Nennt der Text die falsche Gesamtdauer, ist sie kein fehlender Schritt, wie auch immer sie dasteht", () => {
  const ablauf = "15 Min einlaufen, 5×4 Min hart, dazwischen 2 Min Trabpause, 10 Min auslaufen.";
  const steps = [auf(15), mal(5, last(4), pause(2)), aus(10)]; // 55 Min, geplant und genannt sind 34
  for (const [davor, danach] of [
    ["Ca. 34 Min. ", ""], ["34 Min: ", ""], ["Dauer 34 Min. ", ""], ["34 Min Lauf. ", ""], ["Laufband 34 Min. ", ""], ["Kurze Einheit von 34 Min: ", ""],
    ["34 Min, davon das meiste im Zielbereich: ", ""], ["34 Min Fahrtspiel: ", ""], ["34 Min inkl. Ein- und Auslaufen: ", ""],
    ["", " Das sind 34 Min."], ["", " Insgesamt 34 Min."], ["", " Zeitbedarf 34 Min."], ["", " Mit Ein- und Auslaufen 34 Min."], ["", " 34 Min inklusive allem."],
  ])
    assert.deepEqual(befunde(`${davor}${ablauf}${danach}`, steps, 34).map((b) => [b.art, b.schwer, b.textTreu]), [["dauer", false, true]], `${davor}…${danach}`);
  // Eine Ueberschrift ueber einem ganzen Ablauf ist kein Schritt, auch wenn ihre Zahl nirgends passt.
  assert.deepEqual(befunde(`60 Min Tempo: ${ablauf}`, steps, 55), []);
  assert.deepEqual(befunde(`70 Min zügiges Fahrtspiel: ${ablauf}`, steps, 55), []);
  // Ohne Auslaufen ist er nicht ganz: dann fehlt vielleicht etwas.
  assert.deepEqual(probe("70 Min zügiges Fahrtspiel: 15 Min einlaufen, 5×4 Min hart, dazwischen 2 Min Trabpause.", steps.slice(0, 2), 45).offen, ["70 Min"]);
});

test("Eine Zahl neben einer Aufgabe bleibt ein Schritt, auch wenn sie der geplanten Dauer gleicht", () => {
  const steps = [auf(15), mal(5, last(4), pause(2)), aus(10)];
  const offen = (text, dauer) => probe(text, steps, dauer).offen;
  assert.deepEqual(offen("15 Min einlaufen, 34 Min zügig, 5×4 Min hart, 2 Min Trab, 10 Min auslaufen.", 34), ["34 Min"]);
  // «12 Min einlaufen: ganz locker» ist keine Ueberschrift, sondern das Einlaufen.
  assert.deepEqual(offen("12 Min einlaufen: ganz locker. 5×4 Min hart, 2 Min Trab, 10 Min auslaufen.", 55), ["12 Min"]);
  // Ohne Aufgabe, aber mit einer anderen Zahl als geplant: vielleicht ein Teil, den der Erbauer verloren hat.
  const wald = "15 Min einlaufen. 25 Min im Wald. 5×4 Min hart, 2 Min Trab, 10 Min auslaufen.";
  assert.deepEqual(probe(wald, steps, 80).unklar, ["25 Min"]);
  // Der Code baut nur, was er ganz versteht. Einem Modell kostet eine Zahl, die vielleicht nur ein Hinweis ist, nicht den Entwurf.
  const befundeVon = (quelle) => strukturBefunde({ sport: "running", steps, quelle }, { detail: wald, durationMin: 55 }).map((b) => b.text);
  assert.deepEqual(befundeVon("code"), ["Unklar ist, ob 25 Min auf die Uhr gehört."]);
  assert.deepEqual(befundeVon("modell"), []);
});

test("Steht eine Zahl nur als Pause im Text, ist sie als eigener Laufschritt verlesen", () => {
  const text = "10 Min einlaufen, 4×5 Min zügig, 10 Min auslaufen. 6 Min Serienpause.";
  const steps = [auf(10), mal(4, last(5), pause(6)), last(6), aus(10)];
  assert.deepEqual(probe(text, steps, 40).erfunden, ["6 Min"]);
});

// ── 7. WAS VOR DEM EINLAUFEN UND NACH DEM AUSLAUFEN STEHT ───────────────────
// «Davon 20 Min hart» wurde ein eigener Schritt, und jede Pruefung war zufrieden: die 20 Minuten stehen ja im Text.

const FUENF = "10 Min einlaufen, 5×4 Min hart, dazwischen 2 Min Trab, 10 Min auslaufen.";
const FUENF_STEPS = [auf(10), mal(5, last(4), pause(2)), aus(10)];

test("Eine Zusammenfassung oder ein Rat nach dem Auslaufen fehlt nicht auf der Uhr", () => {
  for (const satz of ["Davon 20 Min hart.", "Das macht 20 Min an der Schwelle.", "Danach 10 Min duschen.", "Danach 30 Min Stretching.", "Plane 65 Min ein.", "Der Anstieg ist 4 Min lang."]) {
    const p = probe(`${FUENF} ${satz}`, FUENF_STEPS, 50);
    assert.deepEqual([p.fehlt, p.offen, p.unklar, p.erfunden], [[], [], [], []], satz);
  }
  assert.deepEqual(probe(`Heute 20 Min Arbeit. ${FUENF}`, FUENF_STEPS, 50).offen, []);
  // Auch wenn der Coach sich verrechnet hat.
  assert.deepEqual(probe(`${FUENF} Das macht 25 Min an der Schwelle.`, FUENF_STEPS, 50).offen, []);
  // Und nur unter einer Bedingung ist es kein Teil von heute.
  assert.deepEqual(probe(`${FUENF.slice(0, -1)}, falls es nicht geht, 20 Min locker laufen.`, FUENF_STEPS, 31).offen, []);
});

test("Was nach dem Auslaufen sagt, was zu tun ist, bleibt ein Teil", () => {
  const text = `${FUENF} Danach nochmals 15 Min zügig.`;
  assert.deepEqual(probe(text, FUENF_STEPS, 50).offen, ["15 Min"]);
  assert.deepEqual(probe(text, [auf(10), mal(5, last(4), pause(2)), last(15), aus(10)], 65).offen, []);
});

test("Liegt sie trotzdem als Schritt auf der Uhr, ist er erfunden, auch wenn die Dauer damit aufgeht", () => {
  for (const [satz, min] of [["Davon 20 Min hart.", 20], ["Das macht 20 Min an der Schwelle.", 20], ["Danach 30 Min Stretching.", 30]]) {
    const steps = [auf(10), mal(5, last(4), pause(2)), last(min), aus(10)];
    assert.deepEqual(probe(`${FUENF} ${satz}`, steps, 50 + min).erfunden, [`${min} Min`], satz);
    assert.ok(befunde(`${FUENF} ${satz}`, steps, 50 + min).length > 0, `${satz} muss auffallen`);
  }
  // Dieselbe Zahl im Ablauf selbst ist ein Schritt.
  const drin = "10 Min einlaufen, 5×4 Min hart, dazwischen 2 Min Trab, 20 Min zügig, 10 Min auslaufen. Davon 20 Min hart.";
  assert.deepEqual(probe(drin, [auf(10), mal(5, last(4), pause(2)), last(20), aus(10)], 70).erfunden, []);
});

test("Lockeres danach ist ein Schritt, ausser die geplante Dauer geht ohne es auf", () => {
  const text = `${FUENF} Danach 15 Min locker weiterlaufen.`;
  const mit = [...FUENF_STEPS, aus(15)];
  assert.deepEqual([probe(text, mit, 65).offen, probe(text, mit, 65).erfunden], [[], []]);
  assert.deepEqual(probe(text, FUENF_STEPS, 65).offen, ["15 Min"]);
  assert.deepEqual(probe(text, FUENF_STEPS, 50).offen, []);
  // Locker oder nicht: als Belastung darf es nicht dastehen.
  assert.deepEqual(probe(`${FUENF} Davon 20 Min hart.`, [...FUENF_STEPS, last(20)], 70).erfunden, ["20 Min"]);
});

test("Eine Pause, die erst nach dem Auslaufen steht, gehoert zu den Bloecken und muss auf die Uhr", () => {
  const ohne = [auf(10), mal(5, last(4), pause(1)), aus(10)];
  for (const satz of ["Dazwischen jeweils 2 Min Trab.", "Zwischen den Wiederholungen 2 Min Trab.", "Trabpause 2 Min.", "Zurück 2 Min locker traben."]) {
    const text = `10 Min einlaufen, 5×4 Min hart, 10 Min auslaufen. ${satz}`;
    assert.deepEqual(probe(text, FUENF_STEPS, 50).offen.concat(probe(text, FUENF_STEPS, 50).fehlt), [], satz);
    const p = probe(text, ohne, 45);
    assert.ok(p.fehlt.length + p.offen.length + p.unklar.length > 0, `${satz}: die falsche Pause muss auffallen`);
  }
});

// ── 8. ZAHLEN, DIE NUR ZUFÄLLIG STIMMEN ─────────────────────────────────────

test("Eine Wiederholung zählt als Ganzes: in einer zu langen stecken immer irgendwo die gesuchten Minuten", () => {
  const text = "8 Min einrollen. 4×6 Min: Grundlast 200–210 W, je Intervall 3×30 s Antritte mit 250–260 W. Zwischen den Intervallen 2 Min locker. 5 Min ausrollen. Arbeitszeit ~24 Min.";
  // 3:00 + 0:30 + 2:00 + 0:30 sind 6 Minuten, aber die Wiederholung geht noch 5½ Minuten weiter.
  const zuLang = mal(4, last(3), last(0.5), last(2), last(0.5), last(2), last(0.5), last(3), pause(2));
  assert.deepEqual(probe(text, [auf(8), zuLang, aus(5)], 43, "cycling").fehlt, ["4×6 Min"]);
  assert.ok(befunde(text, [auf(8), zuLang, aus(5)], 43, "cycling").some((b) => b.schwer), "nie nur eine Vermutung");
  const richtig = mal(4, last(1.5), last(0.5), last(1.5), last(0.5), last(1.5), last(0.5), pause(2));
  assert.deepEqual(befunde(text, [auf(8), richtig, aus(5)], 43, "cycling"), []);
});

test("Teile mit derselben Zahl brauchen je einen eigenen Schritt", () => {
  const text = "10 Min einlaufen, 30 Min locker, 10 Min zügig, 10 Min auslaufen.";
  assert.deepEqual(probe(text, [auf(10), last(30), aus(10)], 60).offen, ["10 Min"]);
  assert.deepEqual(probe(text, [auf(10), last(30), last(10), aus(10)], 60).offen, []);
  // Derselbe Teil, zweimal erwaehnt, ist ein Teil.
  assert.deepEqual(probe(`${text} Die 10 Min zügig nach Gefühl.`, [auf(10), last(30), last(10), aus(10)], 60).offen, []);
});

test("Mehrere Schritte zusammen sind nur dort ein Teil, wo er steht", () => {
  // 10 Min Einlaufen und 15 Min zügig sind zusammen 25, aber nicht «25 Min zügig».
  assert.deepEqual(probe("10 Min einlaufen, 25 Min zügig, 10 Min auslaufen.", [auf(10), last(15), aus(10)], 45).offen, ["25 Min"]);
  assert.deepEqual(probe("10 Min einlaufen, 25 Min locker, 10 Min auslaufen.", [auf(10), locker(15), aus(10)], 45).offen, ["25 Min"]);
  assert.deepEqual(probe("15 Min einlaufen, die letzten 5 davon etwas zügiger, 25 Min zügig, 10 Min auslaufen.", [auf(10), last(5), last(25), aus(10)], 50).offen, []);
});

test("Ein Teil in einem anderen liegt darin, nicht daneben", () => {
  for (const satz of ["40 Min locker, darin 10 Min zügig", "40 Min locker mit 10 Min zügig in der Mitte", "40 Min locker, in der Mitte 10 Min zügig"]) {
    const text = `10 Min einlaufen, ${satz}, 10 Min auslaufen.`;
    const p = (steps) => probe(text, steps, 60);
    const drin = p([auf(10), last(15), last(10), last(15), aus(10)]);
    assert.deepEqual([drin.fehlt, drin.offen, drin.erfunden], [[], [], []], satz);
    assert.deepEqual(p([auf(10), last(40), last(10), aus(10)]).erfunden, ["40 Min am Stück"], satz);
    // Oder «3-mal 10 Min»: Einlaufen, Auslaufen und dieser Teil.
    assert.match(p([auf(10), last(40), aus(10)]).offen.join(" | "), /^(?:3-mal )?10 Min$/, satz);
  }
});

test("«Dazwischen 60 s locker ausrollen» ist eine Pause, nicht das Ausrollen", () => {
  const text = "15 Min einfahren, 3 Steigerungen von je 30 s, dazwischen je 60 s locker ausrollen. 3×12 Min bei 225–240 Watt, dazwischen je 3 Min sehr locker. 10 Min ausfahren.";
  const p = probe(text, [auf(15), mal(3, last(0.5), pause(1)), mal(3, last(12), pause(3)), aus(10)], 70);
  assert.deepEqual([p.fehlt, p.offen, p.erfunden, p.ausgeschrieben], [[], [], [], true]);
  // Danach geht der Ablauf weiter: was dort steht, darf nicht fehlen.
  const weiter = "15 Min einfahren, 3 Steigerungen von je 30 s, dazwischen je 60 s locker ausrollen. 25 Min auf dem Radweg am See. 10 Min ausfahren.";
  const q = probe(weiter, [auf(15), mal(3, last(0.5), pause(1)), aus(10)], 30);
  assert.deepEqual([...q.offen, ...q.unklar], ["25 Min"]);
});

// ── 9. NICHT NUR WAS, AUCH WO ───────────────────────────────────────────────

const locker = (min) => last(min, { description: "Locker" });
const zuegig = (min) => last(min, { description: "Zügig" });
const wo = (text, steps, dauer = 60) => probe(text, steps, dauer).verschoben;

test("Ein Teil am falschen Platz ist ein sicherer Fehler, auch wenn jede Zahl und die Summe stimmen", () => {
  const mitte = [locker(35), zuegig(10), locker(15)];
  const ende = [locker(50), zuegig(10)];
  for (const [satz, wort] of [
    ["Am Ende 10 Min zügig", "am Ende"],
    ["Zum Schluss noch 10 Min zügig", "am Ende"],
    ["Zuletzt 10 Min zügig", "am Ende"],
    ["Finish: 10 Min zügig", "am Ende"],
    ["Die letzten 10 Min zügig", "am Ende"],
    ["10 Min zügig zum Abschluss", "am Ende"],
  ]) {
    const text = `60 Min locker. ${satz}.`;
    assert.deepEqual(wo(text, mitte), [`10 Min (${wort})`], satz);
    assert.deepEqual(wo(text, ende), [], satz);
  }
  const b = befunde("60 Min locker. Am Ende 10 Min zügig.", mitte, 60);
  assert.deepEqual(b.map((x) => [x.art, x.schwer]), [["gegenprobe", true]]);
  assert.match(b[0].text, /am falschen Platz: 10 Min \(am Ende\)/);
});

test("Der Platz gilt fuer Bloecke wie fuer einzelne Teile, auch wenn er hinter der Pause steht", () => {
  const block = mal(3, last(3), pause(2));
  for (const satz of ["Am Ende 3×3 Min hart mit 2 Min Trab", "3×3 Min hart mit 2 Min Trab am Ende"]) {
    assert.deepEqual(wo(`60 Min locker. ${satz}.`, [locker(23), block, locker(22)]), ["3×3 Min (am Ende)"], satz);
    assert.deepEqual(wo(`60 Min locker. ${satz}.`, [locker(45), block]), [], satz);
  }
  // Hinter dem Komma steht der naechste Teil: sein «am Ende» gilt nicht fuer den Block.
  assert.deepEqual(wo("10 Min einlaufen, 3×3 Min hart, 10 Min locker am Ende.", [auf(10), block, locker(10)], 35), []);
});

test("Frueh, spaet, in der Mitte und nach so vielen Minuten", () => {
  for (const [satz, richtig, falsch] of [
    ["Nach 20 Min 10 Min zügig", [20, 30], [35, 15]],
    ["Ab Minute 30: 10 Min zügig", [30, 20], [20, 30]],
    ["Nach 20–25 Min 10 Min zügig", [24, 26], [35, 15]],
    ["In der zweiten Hälfte 10 Min zügig", [32, 18], [15, 35]],
    ["Im letzten Drittel 10 Min zügig", [42, 8], [30, 20]],
    ["Im letzten Viertel 10 Min zügig", [48, 2], [38, 12]],
    ["In der ersten Hälfte 10 Min zügig", [15, 35], [35, 15]],
    ["Im ersten Drittel 10 Min zügig", [8, 42], [25, 25]],
    ["Zu Beginn 10 Min zügig", [10, 40], [35, 15]],
    ["Zuerst 10 Min zügig", [10, 40], [35, 15]],
    ["Nach dem Einlaufen 10 Min zügig", [10, 40], [35, 15]],
    ["10 Min zügig in der Mitte der Strecke", [25, 25], [48, 2]],
    ["Gegen Ende 10 Min zügig", [45, 5], [20, 30]],
  ]) {
    const text = `60 Min locker. ${satz}.`;
    assert.deepEqual(wo(text, [locker(richtig[0]), zuegig(10), locker(richtig[1])]), [], satz);
    assert.equal(wo(text, [locker(falsch[0]), zuegig(10), locker(falsch[1])]).length, 1, satz);
  }
});

test("Was der Text selbst davor oder dahinter setzt, verschiebt nichts", () => {
  // Das Auslaufen kommt nach dem Schluss, mit oder ohne Zahl.
  assert.deepEqual(wo("50 Min locker, am Ende 10 Min zügig, 10 Min auslaufen.", [locker(50), zuegig(10), aus(10)], 70), []);
  assert.deepEqual(wo("50 Min locker, am Ende 10 Min zügig, danach locker auslaufen.", [locker(50), zuegig(10), aus(8)], 68), []);
  assert.deepEqual(wo("50 Min locker, am Ende 10 Min zügig, danach gemütlich weiter.", [locker(50), zuegig(10), locker(12)], 72), []);
  // «Zuerst» im Hauptteil: das lange Einrollen steht davor im Text.
  assert.deepEqual(wo("30 Min einrollen. Hauptteil: zuerst 4×4 Min hart, dann 2×3 Min hart, je 3 Min locker dazwischen. 10 Min ausrollen.", [auf(30), mal(4, last(4), pause(3)), mal(2, last(3), pause(3)), aus(10)], 80), []);
  // «Nach 5 Min locker» zaehlt ab dem Teil davor, «nach 20 Min» mit oder ohne das Einlaufen.
  assert.deepEqual(wo("10 Min einlaufen, 3×8 Min an der Schwelle mit 3 Min Trab. Nach 5 Min locker 10 Min zügig.", [auf(10), mal(3, last(8), pause(3)), locker(5), zuegig(10)], 58), []);
  assert.deepEqual(wo("10 Min einlaufen. Nach 20 Min 10 Min zügig. Sonst locker.", [auf(10), locker(20), zuegig(10), locker(20)]), []);
  // Das Einlaufen selbst darf lang sein, und was hinter dem Teil genannt ist, gehoert dorthin.
  assert.deepEqual(wo("30 Min einlaufen. Nach dem Einlaufen 10 Min zügig. Rest locker.", [auf(30), zuegig(10), locker(20)]), []);
  assert.deepEqual(wo("Nach dem Einlaufen 10 Min zügig, Rest locker.", [auf(30), zuegig(10), locker(20)]), []);
  assert.deepEqual(wo("60 Min locker. Am Ende 10 Min zügig und 5×20 s Steigerungen mit 1 Min Trab.", [locker(43), zuegig(10), mal(5, last(1 / 3), pause(1))]), []);
  assert.deepEqual(wo("10 Min einlaufen, 10 Min auslaufen. Dazwischen locker, am Ende 10 Min zügig.", [auf(10), locker(30), zuegig(10), aus(10)]), []);
  assert.deepEqual(wo("10 Min einlaufen. Nach 20 Min 10 Min zügig. Sonst locker.", [auf(10), locker(15), last(5, { description: "Locker, etwas zügiger" }), zuegig(10), locker(20)]), []);
});

test("Nicht jedes Ortswort meint einen Platz im Ablauf", () => {
  const sechser = mal(4, last(5.5), last(0.5, { description: "Hart" }), pause(2));
  for (const [text, steps] of [
    ["60 Min Lauf. 10 Min einlaufen, 4×6 Min an der Schwelle mit 2 Min Trab, am Ende jeder Wiederholung 30 s hart. Rest locker.", [auf(10), sechser, locker(18)]],
    ["60 Min Lauf. 10 Min einlaufen, 4×6 Min an der Schwelle mit 2 Min Trab, davon die letzten 30 s hart. Rest locker.", [auf(10), sechser, locker(18)]],
    ["60 Min Rad. 15 Min einrollen. Antritte am Ende: 4×5 Min zügig mit 2 Min locker. Rest locker.", [auf(15), mal(4, last(5), pause(2)), locker(17)]],
    // Der Ort gehoert zu den 10 Minuten, nicht zu den Wiederholungen davor.
    ["60 Min Lauf. 15 Min einlaufen, 3×3 Min hart und 10 Min zügig am Ende. Rest locker.", [auf(15), mal(3, last(3), pause(2)), locker(20), zuegig(10)]],
    ["60 Min Lauf. 15 Min einlaufen, 3×3 Min hart, 10 Min locker am Ende.", [auf(15), mal(3, last(3), pause(2)), locker(20), locker(10)]],
    // «Nach 3 Min», «nach 5 Min Pause»: das zaehlt ab dem Block davor.
    ["10 Min einlaufen, 3×8 Min an der Schwelle. Nach 3 Min 2×4 Min hart. 10 Min auslaufen.", [auf(10), mal(3, last(8), pause(3)), mal(2, last(4), pause(2)), aus(10)]],
    ["10 Min einlaufen, 3×8 Min an der Schwelle. Nach 5 Min Pause 2×4 Min hart. 10 Min auslaufen.", [auf(10), mal(3, last(8), pause(5)), mal(2, last(4), pause(2)), aus(10)]],
    // Eine Strecke dazwischen ist geschaetzt: dann sagt die Pruefung nichts.
    ["60 Min locker. 4×100 m schnell. In der zweiten Hälfte 10 Min zügig.", [locker(30), mal(4, { kind: "single", stepType: "interval", distanceMeters: 100 }, pause(1)), locker(5), zuegig(10), locker(8)]],
  ]) assert.deepEqual(wo(text, steps), [], text);
  // «Zuletzt … gelaufen» ist die letzte Einheit, nicht das Ende von dieser.
  assert.deepEqual(probe("60 Min locker. Zuletzt 10 Min zügig gelaufen, das war gut.", [locker(60)], 60).offen, []);
});

test("Steht ein Teil am falschen Platz, gilt die Schrittfolge nie als der Ablauf aus dem Text", () => {
  const text = "20 Min locker, 30 Min ruhig, am Ende 10 Min zügig.";
  assert.equal(probe(text, [last(20), last(30), zuegig(10)], 60).ausgeschrieben, true);
  assert.equal(probe(text, [last(20), zuegig(10), last(30)], 60).ausgeschrieben, false);
});

test("Ein lockerer Teil gleicher Laenge ist nicht der gesuchte", () => {
  // 15 Minuten Schwelle in der Mitte, 15 Minuten locker am Ende: die Zahl steht am Ende, die Schwelle nicht.
  assert.deepEqual(wo("60 Min locker. Am Ende 15 Min an der Schwelle.", [locker(30), last(15, { description: "An der Schwelle" }), locker(15)]), ["15 Min (am Ende)"]);
});

test("Ein harter Teil steht nie als Auslaufen oder als «Locker» auf der Uhr", () => {
  for (const [text, steps] of [
    // Zwei lockere Teile sind zusammen nicht «25 Min zügig».
    ["10 Min einlaufen, 25 Min zügig, 10 Min auslaufen.", [auf(10), locker(10), locker(15), aus(10)]],
    ["50 Min locker, zum Abschluss 10 Min zügig.", [locker(50), aus(10)]],
    ["50 Min locker, danach 10 Min an der Schwelle.", [locker(50), locker(10)]],
    ["10 Min einlaufen, 15 Min Tempo bei 4:50–5:00/km, 10 Min auslaufen.", [auf(10), locker(15), aus(10)]],
  ]) {
    const dauer = steps.reduce((a, s) => a + s.durationMinutes, 0);
    assert.equal(probe(text, steps, dauer).offen.length, 1, text);
    assert.ok(befunde(text, steps, dauer).some((b) => b.schwer), text);
  }
  // «30 s hart / 15 s locker»: die Pause steht im selben Satzteil wie das Harte und ist trotzdem eine.
  const serie = mal(9, last(0.75), pause(0.25));
  assert.deepEqual(befunde("12 Min einrollen, 2 Serien à 9× 45 s hart / 15 s locker, zwischen den Serien 4 Min locker. 10 Min ausrollen.", [auf(12), serie, pause(4), serie, aus(10)], 44, "cycling"), []);
  // Ohne ein hartes Wort bleibt es offen, was daneben steht: «Tempo 6:10/km» ist nur das Tempo.
  assert.deepEqual(probe("10 Min einlaufen, 30 Min Tempo 6:10/km, 10 Min auslaufen.", [auf(10), locker(30), aus(10)], 50).offen, []);
  assert.deepEqual(probe("10 Min einlaufen, 30 Min nicht zu hart, 10 Min auslaufen.", [auf(10), locker(30), aus(10)], 50).offen, []);
});

test("«Mit Ein- und Auslaufen: 30 Min zügig» ist nicht das Ganze", () => {
  assert.deepEqual(probe("Mit Ein- und Auslaufen: 30 Min zügig, 50 Min inkl. Ein- und Auslaufen.", [zuegig(50)], 50).offen, ["30 Min"]);
  assert.deepEqual(probe("4×5 Min zügig, 2 Min Trabpause. Mit Ein- und Auslaufen 48 Min.", [auf(12), mal(4, last(5), pause(2)), aus(8)], 48).offen, []);
});
