// Der 3:1-Zyklus zaehlt in Kalenderwochen (12.11.2026, Entscheid Fynn: "c wenn das korrekt
// bezüglich wissenschaft ist").
//
// Bis dahin begann jede Zykluswoche am Wochentag der Registrierung (bei Erich am Samstag), und
// eine Block-, Test- oder Entlastungswoche fiel quer in zwei Wochenplanungen. Jetzt gilt fuer
// jeden Tag einer Kalenderwoche die Zykluswoche, in der ihr Donnerstag liegt — die mit den
// meisten Tagen (lib/zyklus.ts zyklusStichtag). Die Pruefung gegen die Trainingsgrundlagen
// steht dort. Die bestehenden Zyklus-Tests legen die Anmeldung auf einen Montag und merken den
// Unterschied deshalb nicht: hier steht die Anmeldung an jedem Wochentag.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { zyklusStichtag, zyklusWochenSeit, wochenSeit, zyklusLage, testLage, istBlockwoche, derivedMesocycleWeek } = await import(
  "../lib/zyklus.ts"
);
const { shiftIsoDate, wochenMontag } = await import("../lib/time.ts");

// Anmeldungen an jedem Wochentag, zu verschiedenen Uhrzeiten (der Samstag wie bei Erich).
const ANMELDUNGEN = [
  "2026-08-03T09:15:00Z", // Mo
  "2026-08-04T18:40:00Z", // Di abends
  "2026-08-05T07:00:00Z", // Mi
  "2026-08-06T13:30:00Z", // Do nach 12 Uhr UTC
  "2026-08-07T08:00:00Z", // Fr
  "2026-08-08T10:00:00Z", // Sa
  "2026-08-09T21:00:00Z", // So abends
];
const LEVELS = ["einsteiger", "amateur", "elite"];
// Dreissig Kalenderwochen ab KW 34: ueber die Zeitumstellung und den Jahreswechsel.
const MONTAGE = Array.from({ length: 30 }, (_, i) => shiftIsoDate("2026-08-17", i * 7));

const zustand = (ms, tag, level) =>
  JSON.stringify({
    z: zyklusLage(ms, tag, level),
    t: testLage(level, ms, tag),
    b: istBlockwoche(ms, tag, level),
    m: derivedMesocycleWeek(ms, tag),
  });

test("der Stichtag ist der Donnerstag derselben Kalenderwoche, Montag bis Sonntag", () => {
  assert.equal(zyklusStichtag("2026-11-16"), "2026-11-19");
  assert.equal(zyklusStichtag("2026-11-19"), "2026-11-19");
  assert.equal(zyklusStichtag("2026-11-22"), "2026-11-19", "der Sonntag gehoert zur Woche davor");
  assert.equal(zyklusStichtag("2026-11-23"), "2026-11-26");
  assert.equal(zyklusStichtag("2027-01-03"), "2026-12-31", "ueber den Jahreswechsel");
});

test("eine Kalenderwoche hat genau einen Zyklus-Zustand — fuer jeden Wochentag der Anmeldung und jedes Level", () => {
  for (const a of ANMELDUNGEN) {
    const ms = new Date(a);
    for (const level of LEVELS) {
      for (const mo of MONTAGE) {
        const soll = zustand(ms, mo, level);
        for (let i = 1; i < 7; i++) {
          assert.equal(zustand(ms, shiftIsoDate(mo, i), level), soll, `${a} ${level} ${shiftIsoDate(mo, i)}`);
        }
      }
    }
  }
});

test("es zaehlt die Zykluswoche mit den meisten Tagen der Kalenderwoche", () => {
  // Gegen die Zaehlung ab dem Wochentag der Anmeldung (wochenSeit je Tag, die Regel bis zum 12.11.).
  for (const a of ANMELDUNGEN) {
    const ms = new Date(a);
    for (const mo of MONTAGE) {
      const anzahl = new Map();
      for (let i = 0; i < 7; i++) {
        const w = wochenSeit(ms, shiftIsoDate(mo, i));
        anzahl.set(w, (anzahl.get(w) ?? 0) + 1);
      }
      const [mehrheit, tage] = [...anzahl.entries()].sort((x, y) => y[1] - x[1])[0];
      assert.ok(tage >= 4, `${a} ${mo}: keine Mehrheit`);
      assert.equal(zyklusWochenSeit(ms, mo), mehrheit, `${a} ${mo}`);
    }
  }
});

test("keine Entlastungs-, Test- oder Blockwoche verschiebt sich um mehr als drei Tage", () => {
  // Die alte Regel als Referenz: Zykluswochen ab dem Wochentag der Anmeldung. Dieselben
  // Konstanten wie lib/zyklus.ts (Entlastung nach 3 bzw. 2 Zyklen, Test alle 5 bzw. 4 Wochen,
  // Block in Woche 1 der Rotation mit einer Woche Versatz, nie in der Entlastungswoche).
  const ZYKLEN = { einsteiger: 3, amateur: 3, elite: 2 };
  const TEST = { einsteiger: 4, amateur: 5 };
  const altAm = (ms, tag, level) => {
    const w = wochenSeit(ms, tag);
    const periode = ZYKLEN[level] * 4;
    const deload = w % periode === periode - 1;
    const testwoche = level === "elite" ? deload : w % TEST[level] === TEST[level] - 1;
    const block = level !== "einsteiger" && !deload && (w + 1) % 4 === 0;
    return { deload, testwoche, block };
  };
  const neuAm = (ms, tag, level) => ({
    deload: zyklusLage(ms, tag, level).testwoche,
    testwoche: testLage(level, ms, tag).faellig,
    block: istBlockwoche(ms, tag, level),
  });
  let geprueft = 0;
  for (const a of ANMELDUNGEN) {
    const ms = new Date(a);
    for (const level of LEVELS) {
      for (const art of ["deload", "testwoche", "block"]) {
        for (let d = "2026-09-01"; d <= "2027-03-31"; d = shiftIsoDate(d, 1)) {
          if (!altAm(ms, d, level)[art] || altAm(ms, shiftIsoDate(d, -1), level)[art]) continue;
          // Eine alte Sonderwoche beginnt am Tag d und dauert sieben Tage. Die neue ist die
          // Kalenderwoche ihres mittleren Tages.
          const neuStart = wochenMontag(shiftIsoDate(d, 3));
          const abstand = Math.abs(Date.parse(`${neuStart}T12:00:00Z`) - Date.parse(`${d}T12:00:00Z`)) / 86_400_000;
          assert.ok(abstand <= 3, `${a} ${level} ${art}: ${d} -> ${neuStart}`);
          for (let i = 0; i < 7; i++) {
            assert.equal(neuAm(ms, shiftIsoDate(neuStart, i), level)[art], true, `${a} ${level} ${art} ${shiftIsoDate(neuStart, i)}`);
          }
          // Und die Tage davor und danach gehoeren nicht mehr dazu.
          assert.equal(neuAm(ms, shiftIsoDate(neuStart, -1), level)[art], false, `${a} ${level} ${art}: Vortag`);
          assert.equal(neuAm(ms, shiftIsoDate(neuStart, 7), level)[art], false, `${a} ${level} ${art}: Folgetag`);
          geprueft++;
        }
      }
    }
  }
  assert.ok(geprueft > 200, `nur ${geprueft} Sonderwochen geprueft`);
});

test("die Dauer seit dem Start bleibt eine Dauer: wochenSeit zaehlt ab der Anmeldung", () => {
  // "Die ersten Wochen" der Kraftphase (lib/kraftphase.ts) sind Zeit seit dem Start, kein
  // Zyklus. Nur was eine ZYKLUS-Woche ist, zaehlt in Kalenderwochen.
  const ms = new Date("2026-08-08T10:00:00Z"); // Sa
  assert.equal(wochenSeit(ms, "2026-08-14"), 0, "Fr nach der Anmeldung");
  assert.equal(wochenSeit(ms, "2026-08-15"), 1, "Sa eine Woche danach");
  assert.equal(zyklusWochenSeit(ms, "2026-08-15"), 0, "derselbe Samstag zaehlt im Zyklus zur Woche mit dem Donnerstag 13.08.");
  const coach = readFileSync(new URL("../lib/coach.ts", import.meta.url), "utf8");
  assert.match(coach, /wochenSeitStart: wochenSeit\(profile\.memberSince, today\)/);
});

test("Masters: der Deckel harter Tage gilt je Kalenderwoche, nicht je Woche ab der Anmeldung", async () => {
  // Anmeldung an einem Donnerstag. Mo 07.01.2030 lag nach der alten Zaehlung in einer anderen
  // Zykluswoche (einer Blockwoche) als Do und So: drei harte Tage in derselben Kalenderwoche
  // blieben ohne Befund. Jetzt ist es eine LIT-Woche mit drei harten Tagen (R-83: hoechstens 2).
  // Hyrox: der Zyklus mit Blockwoche gilt nur noch fuer Sportarten ohne Ausdauerkern (lib/grundmodell.ts).
  const { pruefePlan } = await import("../lib/planSanity.ts");
  const { mastersPruefKontext } = await import("../lib/masters.ts");
  const ms = new Date("2029-12-13T09:00:00Z");
  for (const d of ["2030-01-07", "2030-01-10", "2030-01-13"]) assert.equal(istBlockwoche(ms, d, "amateur", "hyrox"), false, `${d} LIT`);
  const tage = ["2030-01-07", "2030-01-08", "2030-01-09", "2030-01-10", "2030-01-11", "2030-01-12", "2030-01-13"];
  const hart = new Set(["2030-01-07", "2030-01-10", "2030-01-13"]);
  const plan = tage.map((date) => ({
    date,
    title: hart.has(date) ? "Intervalle" : "Grundlage",
    detail: "",
    durationMin: 60,
    sessionTyp: hart.has(date) ? "hit" : "z1z2",
  }));
  const ctx = {
    sport: "hyrox",
    masters: mastersPruefKontext({ alter: 48, sport: "hyrox", level: "amateur", wochenstunden: 10, memberSince: ms, vergangen: [], heute: "2030-01-07" }),
  };
  const historie = { tage: 0, einheiten: 0, minutenProWoche: 0, laengsteEinheitMin: 0, gruppen: [], hardware: { radPowermeter: false, laufLeistung: false } };
  const befunde = pruefePlan(plan, historie, ctx).filter((b) => /R-83/.test(b.text));
  assert.equal(befunde.length, 1, JSON.stringify(befunde.map((b) => b.text)));
  assert.match(befunde[0].text, /Woche ab 2030-01-07: 3 harte Tage — ab 45 ausserhalb der Blockwoche hoechstens 2/);
});

test("Eisen-Hinweis: dieselbe Testwoche, derselbe Schluessel — an jedem Tag der Kalenderwoche", async () => {
  // Der Schluessel haengt an der Testwoche (lib/screeningAngebote.ts). Zaehlte er ab dem
  // Wochentag der Anmeldung, koennte er mitten in einer Testwoche wechseln, und das Angebot
  // ginge zweimal hinaus.
  const { pruefeScreeningAngebote } = await import("../lib/screeningAngebote.ts");
  let testwochen = 0;
  for (const a of ANMELDUNGEN) {
    const ms = new Date(a);
    for (let k = 0; k < 120; k++) {
      const mo = shiftIsoDate("2026-08-17", k * 7);
      const schluessel = new Set();
      for (let i = 0; i < 7; i++) {
        const tag = shiftIsoDate(mo, i);
        const eisen = pruefeScreeningAngebote({
          geschlecht: "w",
          introAbgeschlossen: true,
          memberSince: ms,
          heute: tag,
          level: "amateur",
          sport: "laufsport",
          zweitsportarten: [],
          zyklusEinwilligung: true,
        }).find((x) => x.art === "eisen");
        schluessel.add(eisen ? eisen.dedupKey : "kein Angebot");
      }
      assert.equal(schluessel.size, 1, `${a} Woche ab ${mo}: ${[...schluessel].join(", ")}`);
      if (![...schluessel][0].startsWith("kein")) testwochen++;
    }
  }
  assert.ok(testwochen > 100, `nur ${testwochen} Testwochen geprueft`);
});
