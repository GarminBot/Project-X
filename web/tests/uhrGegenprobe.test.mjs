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
  assert.deepEqual(probe(TEXT, RICHTIG, 52), { fehlt: [], offen: [], unklar: [], erfunden: [], ausgeschrieben: true });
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
    const b = befunde(TEXT, steps, 52).filter((x) => x.schwer);
    assert.equal(b.length, 1, `${was}: ${JSON.stringify(b)}`);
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

test("Eine Belastung, die der Text nicht nennt, ist ein Verdacht, kein sicherer Fehler", () => {
  const b = befunde("12 Min einlaufen, 3×6 Min an der Schwelle, 2 Min Trab, 8 Min auslaufen.", [auf(12), mal(3, last(6), pause(2)), mal(5, last(1.5), pause(0.5)), aus(8)], 52);
  assert.deepEqual(b.map((x) => [x.art, x.schwer]), [["gegenprobe", false]]);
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
  const nichts = { fehlt: [], offen: [], unklar: [], erfunden: [], ausgeschrieben: false };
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
  // Ohne Auslaufen, mit einem offenen Rest, mit einer laengeren Summe im Text oder unter der Haelfte: nicht.
  const schwer = (text, steps, dauer) => befunde(text, steps, dauer).filter((b) => b.schwer).map((b) => b.art);
  assert.deepEqual(schwer("15 Min einlaufen, 5×3 Min hart, 2 Min Trab.", stufen.slice(0, 2), 75), ["dauer"]);
  assert.deepEqual(schwer(`${ganz} Rest gleichmässig locker.`, stufen, 90), ["dauer"]);
  assert.deepEqual(schwer(`${ganz} Gesamt ca. 90 Min.`, stufen, 90), ["dauer"]);
  assert.deepEqual(schwer(ganz, stufen, 110), ["dauer"]);
});
