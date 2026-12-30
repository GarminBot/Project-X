// Dieselbe Einheit, anders geschrieben, gibt denselben Ablauf auf der Uhr (lib/uhr/schreibweisen.ts, R-135, 30.12.2026).
//
// ── DER ANLASS ───────────────────────────────────────────────────────────────
// «15 Min einlaufen; 5×3 Min hart; 2 Min Trab; 10 Min auslaufen» gab etwas anderes als dieselbe Zeile mit Kommas, und
// keine Kontrolle merkte es. In einer Tabelle steht so etwas erst, wenn es jemand schon gesehen hat. Ein Tausch findet es
// vorher: in jedem bekannten Text ein Wort oder Zeichen durch ein gleichbedeutendes ersetzen und die Ablaeufe vergleichen.
//
// ── WAS GEPRUEFT WIRD ────────────────────────────────────────────────────────
//   - `aufbereitet` schreibt um, was dasselbe heisst, und laesst stehen, was etwas anderes heisst.
//   - Nach dem Tausch baut der Code denselben Ablauf, oder er baut nichts, oder die Kontrolle bemerkt den Unterschied.
//     Was uebrig bleibt, ist gezaehlt («unbemerkt») und darf nur weniger werden.
//   - Der richtige Ablauf bekommt auch zum umgeschriebenen Text keinen Befund («Fehlalarm»).
//
// Rein, ohne Datenbank und ohne Modell.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bauePlan } from "../lib/uhr/bauplan.ts";
import { gegenprobe } from "../lib/uhr/gegenprobe.ts";
import { falscheZiele } from "../lib/uhr/gegenprobeZiele.ts";
import { aufbereitet, zuLang } from "../lib/uhr/schreibweisen.ts";
import { mitStimmigerDauer } from "../lib/planDauer.ts";
import { kurzform, zweiteLesung } from "./uhrBauplanHilfe.mjs";
import { GEBAUT } from "./uhrFormenFaelle.mjs";

const SCHWELLEN = { ftpWatts: 240, lthrRide: 160, lthrRun: 170, strydCpWatts: 300, thresholdPaceMinPerKm: 4.75 };

test("Ein Text, der sich endlos wiederholt, hält keinen Planlauf auf", () => {
  // Vierzig Zahlen ohne Trennung: bis zum 30.12.2026 las die Kontrolle denselben Text für jede Zahl neu, über eine halbe Minute lang.
  const viele = { title: "Lauf", detail: `10 Min einlaufen ${"10 Min ".repeat(40)}`, durationMin: 45, watchSport: "running" };
  const los = performance.now();
  mitStimmigerDauer(viele);
  assert.ok(performance.now() - los < 6000, `${Math.round(performance.now() - los)} ms`);

  for (const detail of ["10 Min locker, ".repeat(400), `10 Min einlaufen, ${"10–".repeat(400)}`, "Locker laufen und dabei reden können. ".repeat(80)]) {
    const endlos = { title: "Lauf", detail, durationMin: 45, watchSport: "running" };
    assert.ok(zuLang(detail));
    assert.equal(mitStimmigerDauer(endlos), endlos);
    assert.deepEqual(bauePlan({ ...endlos, sport: "running" }), { ok: false, grund: "Text zu lang" });
    // Prüfen kann ihn auch niemand: dann steht auf der Uhr der eine Block über die geplante Zeit, keine geratenen Schritte.
    const geraten = [{ kind: "single", stepType: "interval", durationMinutes: 45, description: "Locker", target: { type: "heart_rate", min: 130, max: 140 } }];
    assert.equal(zweiteLesung({ detail, sport: "running", durationMin: 45, steps: geraten, schwellen: SCHWELLEN }).length, 1);
  }
  // So lang wie die längsten echten Texte ist nicht zu lang.
  assert.equal(zuLang(`${"Gleichmässig weiter, ".repeat(100)} ${"1 2 3 4 5 ".repeat(12)}`), false);
});

test("Scheitert die Kontrolle an einem Text, gilt nur diese Einheit als ungeprüft", (t) => {
  // Kein bekannter Text bringt sie dazu, darum ein Schritt, der beim Lesen einen Fehler wirft.
  const gemeldet = t.mock.method(console, "error", () => {});
  const kaputt = { kind: "single", stepType: "interval", target: { type: "heart_rate", min: 130, max: 140 }, get durationMinutes() { throw new Error("kaputt"); } };
  const locker = { kind: "single", stepType: "cooldown", durationMinutes: 5 };
  assert.deepEqual(gegenprobe("40 Min locker bei Puls 130–140, 5 Min auslaufen", [kaputt, locker], { gesamtMin: 45 }).fehlt, ["ein Text, den die Kontrolle nicht lesen kann"]);
  assert.deepEqual([...falscheZiele("40 Min locker bei Puls 130–140, 5 Min auslaufen", [kaputt, locker]).keys()], [kaputt], "ohne Prüfung kein Zielwert");
  assert.equal(gemeldet.mock.callCount(), 2);
});

test("Zusammengewürfelte Sätze bringen niemanden zu Fall", (t) => {
  // «80 Min locker als Negative Split» rief den Zusammenbau bis zum 30.12.2026 endlos selbst auf. Der Fehler fiel nicht auf,
  // denn dann baut das Modell. Gemischte Sätze finden so etwas, ohne dass jemand die Schreibweise kennen muss.
  const gemeldet = t.mock.method(console, "error", () => {});
  const texte = Object.values(GEBAUT).flat().map(([, detail]) => detail);
  const teile = [...new Set(texte.flatMap((d) => d.split(/\s*[,;:.–()]\s+|\s+(?:dann|danach|und)\s+/)))].filter((x) => x.length > 3 && x.length < 90);
  const dazu = ["als Negative Split", "die zweite Hälfte zügiger", "in der ersten Hälfte 10 Min zügig", "bis 60 Min voll sind", "danach Lauf-ABC", "das Ganze zweimal", "Danach 5 Min gehen"];
  const trenner = [", ", ". ", "; ", ": ", " + ", " und ", ", danach ", " → "];
  let same = 20261230;
  const zufall = (n) => Math.floor(((same = (same * 48271) % 2147483647) / 2147483647) * n);
  for (let i = 0; i < 500; i++) {
    let detail = "";
    for (let k = 1 + zufall(5); k > 0; k--) detail += (detail ? trenner[zufall(trenner.length)] : "") + (zufall(5) ? teile[zufall(teile.length)] : dazu[zufall(dazu.length)]);
    const e = { title: "Einheit", detail, sport: zufall(3) ? "running" : "cycling", durationMin: [null, 30, 45, 60, 80][zufall(5)] };
    assert.doesNotThrow(() => bauePlan({ ...e, schwellen: SCHWELLEN }), detail);
    const geraten = [{ kind: "single", stepType: "interval", durationMinutes: 45, target: { type: "heart_rate", min: 130, max: 140 } }];
    zweiteLesung({ ...e, steps: geraten, schwellen: SCHWELLEN });
    // Die Dauerregel liest denselben Text noch einmal, mit der Summe seiner Teile als Dauer.
    mitStimmigerDauer({ ...e, durationMin: 5, watchSport: e.sport });
    assert.equal(gemeldet.mock.callCount(), 0, detail);
  }
});

test("Seltene Wörter und Zeichen werden zu den gewöhnlichen, die dasselbe heissen", () => {
  for (const [vorher, nachher] of [
    ["15 Min einlaufen; 5×3 Min hart; 2 Min Trab; 10 Min auslaufen.", "15 Min einlaufen; 5×3 Min hart, 2 Min Trab, 10 Min auslaufen."],
    ["15 Min einlaufen → 5×3 Min hart → 2 Min Trab → 10 Min auslaufen", "15 Min einlaufen → 5×3 Min hart, 2 Min Trab, 10 Min auslaufen"],
    ["5×3 Min hart, Puls 160–170; dazwischen 2 Min Trab; 10 Min auslaufen", "5×3 Min hart, Puls 160–170, dazwischen 2 Min Trab; 10 Min auslaufen"],
    ["Lauf in drei Teilen: 10 Min locker; danach 10 Min zügig; zum Schluss 5 Min hart.", "Lauf in drei Teilen: 10 Min locker, danach 10 Min zügig, zum Schluss 5 Min hart."],
    ["20 Min einlaufen: 15 Min locker; 5 Min zügiger", "20 Min einlaufen: 15 Min locker, 5 Min zügiger"],
    ["4×5 Min (2 Min hart; 3 Min zügig), je Runde 1 Min bei 250 W; 4 Min bei 220 W", "4×5 Min (2 Min hart, 3 Min zügig), je Runde 1 Min bei 250 W, 4 Min bei 220 W"],
    ["Dann 4; 3; 2; 1 Min hart, danach 4×1 km in 4:40; 4:35; 4:30; 4:25", "Dann 4, 3, 2, 1 Min hart, danach 4×1 km in 4:40, 4:35, 4:30, 4:25"],
    ["5*3 Min hart", "5×3 Min hart"],
    ["10 Min. einlaufen, 5 Wdh. à 3 Min hart", "10 Min einlaufen, 5×3 Min hart"],
    ["6 Wiederholungen à 400 m, 4 Wdh. zu je 1 km", "6×400 m, 4×1 km"],
    ["Danach 10 Min. Grundlage, am Ende 6×8 Sek. Sprints", "Danach 10 Min Grundlage, am Ende 6×8 Sek Sprints"],
    ["5×3 Min hart, dazwischen 2 Min. Trabpause, dann 10 Min. Auslaufen", "5×3 Min hart, dazwischen 2 Min Trabpause, dann 10 Min Auslaufen"],
    ["Nach 15 Min. Einlaufen 10 Min. zügig. 15 Min. Lauf-ABC: Skipping.", "Nach 15 Min Einlaufen 10 Min zügig. 15 Min Lauf-ABC: Skipping."],
    ["20 Min bei ca. 200 W, inkl. Einrollen", "20 Min bei ca 200 W, inkl Einrollen"],
    ["4×8 Min hart, jeweils gefolgt von 3 Min locker", "4×8 Min hart, jeweils 3 Min locker"],
    ["10 Min einpedalen, 10 Min auskühlen", "10 Min einrollen, 10 Min ausklingen"],
    ["15 Min einlaufen, als Nächstes 20 Min zügig. Hinterher 10 Min auslaufen.", "15 Min einlaufen, danach 20 Min zügig. Danach 10 Min auslaufen."],
    ["10 Min einlaufen plus 20 Min zügig", "10 Min einlaufen + 20 Min zügig"],
    ["30 Min locker, unterbrochen von 4×2 Min zügig", "30 Min locker, darin 4×2 Min zügig"],
    ["30 Min zügig plus Ein- und Auslaufen je 10 Min", "30 Min zügig, dazu Ein- und Auslaufen je 10 Min"],
    ["Ein- und Auslaufen und 30 Min zügig", "Ein- und Auslaufen, 30 Min zügig"],
  ])
    assert.equal(aufbereitet(vorher), nachher);
});

test("Was etwas anderes heisst, bleibt stehen", () => {
  for (const text of [
    "Vorher und nachher je 5 Min Mobilität.",
    "Dem Puls nicht hinterherlaufen.",
    "20 Min locker, 10 Min später noch einmal.",
    "Im Anschluss an das Einlaufen 5×3 Min hart.",
    // Der Block hat seine Pause schon: der Strichpunkt trennt.
    "4×8 Min hart, 3 Min Trab; 10 Min auslaufen",
    "20 Min zügig; bleib dabei entspannt.",
    "Puls unter 150; 10 Min auslaufen; 5 Min dehnen",
    // Der Punkt beendet den Satz.
    "Pause 2 Min. Auslaufen: 10 Min locker.",
    "Pause: 2 Min. Auslaufen (10 Min).",
    "8×400 m zügig, je 2 Min. Auslaufen nach Gefühl.",
    "5×3 Min. Pause nach Gefühl.",
    // Was in der Zeit geschieht, steht schon davor.
    "Auslaufen 10 Min. RPE 7–8 zur Kontrolle.",
    "Pause 2 Min. Laufen nach Gefühl.",
    "Gesamt 30 Min. Aufwärmen 10 Min locker.",
    "Insgesamt 40 Min. Tempo so, dass du reden kannst.",
    "3 Sätze à 8 Wiederholungen",
    // Vor einer einzelnen Zeit ist es die Pause und kein Block im Teil davor.
    "5×3 Min hart, unterbrochen von 2 Min Trab",
    "Mit 10 Min locker einlaufen und Auslaufen nach Gefühl.",
    "30 Min locker plus Stretching",
  ])
    assert.equal(aufbereitet(text), text);
});

// ── Tausch ──────────────────────────────────────────────────────────────────

/** Ohne Namen, Zielwerte und Art: nur, wie lang jeder Schritt ist und wie oft er kommt. */
const nurAblauf = (k) => k.replace(/\s*«[^»]*»|\s*\[[^\]]*\]|(?<![A-Z])P (?=\d)|(?<![a-z])(?:auf|aus) /g, "");
const EINHEITEN = Object.values(GEBAUT)
  .flat()
  .map(([title, detail, sport, durationMin, , mehr = {}]) => ({ title, detail, sport, durationMin, schwellen: SCHWELLEN, ...mehr }))
  .map((e) => ({ e, r: bauePlan(e) }));
const wort = (liste) => new RegExp(`(?<![A-Za-zäöüÄÖÜ-])(?:${liste})(?![A-Za-zäöüÄÖÜ-])`, "gi");
const vorne = /(?<=\d\s*(?:Min|km|m)\s+)/.source;

/** Was, wodurch: [höchstens unbemerkt, höchstens Fehlalarm]. Gemessen am 30.12.2026, die Zahlen dürfen nur kleiner werden. */
const TAUSCH = [
  ["danach", wort("danach|dann|anschliessend"), { "im Anschluss": [0, 0], "als Nächstes": [0, 0], "anschl.": [0, 0] }],
  ["dazwischen", /(?<![a-zäöü-])dazwischen(?=\s+(?:je(?:weils)?\s+)?\d)/gi, { "Pause dazwischen": [0, 0], "zwischen den Wiederholungen": [0, 0] }],
  ["einlaufen", new RegExp(`${vorne}einlaufen(?![a-zäöü-])`, "g"), { aufwärmen: [0, 0], "lockeres Einlaufen": [0, 0], "Warm-up": [0, 0] }],
  ["auslaufen", new RegExp(`${vorne}auslaufen(?![a-zäöü-])`, "g"), { austraben: [0, 0], auskühlen: [0, 0], "Cool-down": [0, 0] }],
  ["einrollen", new RegExp(`${vorne}einrollen(?![a-zäöü-])`, "g"), { einfahren: [0, 0], einpedalen: [0, 0] }],
  ["ausrollen", new RegExp(`${vorne}ausrollen(?![a-zäöü-])`, "g"), { ausfahren: [0, 0], auspedalen: [0, 0] }],
  ["×", /(\d)\s*[×x]\s*(?=\d)/g, { "$1x": [0, 0], "$1* ": [0, 0], "$1 Wiederholungen à ": [0, 0] }],
  ["Min", /(\d)\s*Min(?![a-zäöü.])/g, { $1min: [0, 0], "$1 Min.": [0, 1] }],
  ["s", /(\d)\s*s(?![a-zäöü.])/g, { "$1 Sek": [0, 0], "$1 Sekunden": [0, 0] }],
  ["Komma", /, (?=(?:dann |danach )?(?:\d|je \d|dazwischen ))/g, { "; ": [0, 4], " → ": [0, 5], " und ": [4, 8] }],
  ["Tempo", /(?:bei|in|mit|@)\s*(\d:\d\d(?:[–-]\d:\d\d)?)\/km/g, { "@ $1/km": [0, 0], "bei ca. $1/km": [0, 0] }],
  ["Watt", /(?:bei|mit|@)\s*(\d{2,3}(?:[–-]\d{2,3})?) W(?![a-zäöü])/g, { "@ $1 W": [0, 0], "bei ca. $1 W": [0, 0] }],
  ["mit", /(?<![a-zäöü])mit (?=(?:je(?:weils)? )?\d+[^.,;]{0,12}(?:Trab|locker|Pause|gehen))/g, { "dazwischen ": [0, 1], "je ": [0, 0] }],
];

/** Der neue Text, gross am Satzanfang und wo das alte Wort gross war. */
function getauscht(detail, re, neu) {
  return detail.replace(re, (alt, ...rest) => {
    const [ab] = rest.slice(typeof rest.at(-1) === "object" ? -3 : -2);
    const w = neu.replace(/\$1/, () => rest[0]);
    const gross = /^[A-ZÄÖÜ]/.test(alt) || (/^[a-zäöü]/.test(alt) && (ab === 0 || /[.!?]\s*$/.test(detail.slice(0, ab))));
    return gross ? w[0].toUpperCase() + w.slice(1) : w;
  });
}

/** Der richtige Ablauf. Notizen an den Schritten stammen aus dem Text, also in seiner Schreibweise. */
const mitText = (steps, um) =>
  steps.map((s) => (s.kind === "repeat" ? { ...s, steps: mitText(s.steps, um) } : { ...s, ...(s.description && { description: um(s.description) }), ...(s.hinweis && { hinweis: um(s.hinweis) }) }));

for (const [was, re, worte] of TAUSCH) {
  for (const [neu, [stummGrenze, alarmGrenze]] of Object.entries(worte)) {
    test(`Derselbe Ablauf mit ${JSON.stringify(neu)} statt «${was}»`, () => {
      const unbemerkt = [], fehlalarm = [];
      let [zahl, gleich] = [0, 0];
      for (const { e, r } of EINHEITEN) {
        const detail = getauscht(e.detail, re, neu);
        if (detail === e.detail) continue;
        zahl++;
        const lesen = (steps) => zweiteLesung({ detail, sport: e.sport, durationMin: e.durationMin, steps, schwellen: SCHWELLEN });
        const alarm = lesen(mitText(r.steps, (t) => getauscht(t, re, neu)));
        if (alarm.length) fehlalarm.push(`[${e.durationMin}] ${detail}\n    ${kurzform(r.steps)}\n    ${alarm.join(" · ")}`);
        const p = bauePlan({ ...e, detail });
        if (!p.ok) continue;
        const [ist, soll] = [nurAblauf(kurzform(p.steps)), nurAblauf(kurzform(r.steps))];
        if (ist === soll) gleich++;
        else if (!lesen(p.steps).length) unbemerkt.push(`[${e.durationMin}] ${detail}\n    ist  ${ist}\n    soll ${soll}`);
      }
      const zeig = (l) => l.slice(0, 5).join("\n");
      if (process.env.ZEIG) console.log(`${was} → ${JSON.stringify(neu)}: ${zahl}, gleich ${gleich}, unbemerkt ${unbemerkt.length}, Fehlalarm ${fehlalarm.length}`);
      assert.ok(zahl >= 40, `Nur ${zahl} Texte enthalten «${was}»`);
      assert.ok(unbemerkt.length <= stummGrenze, `${unbemerkt.length} von ${zahl} anders und unbemerkt, erlaubt ${stummGrenze}:\n${zeig(unbemerkt)}`);
      assert.ok(fehlalarm.length <= alarmGrenze, `${fehlalarm.length} von ${zahl} mit Fehlalarm, erlaubt ${alarmGrenze}:\n${zeig(fehlalarm)}`);
      assert.ok(gleich >= zahl * 0.85, `Nur ${gleich} von ${zahl} gleich gebaut`);
    });
  }
}
