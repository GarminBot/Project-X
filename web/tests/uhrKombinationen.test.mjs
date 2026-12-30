// Tausend Schreibweisen, und keine steht falsch auf der Uhr (lib/uhr/bauplan.ts und gegenprobe.ts, R-135, 30.12.2026).
//
// ── DER ANLASS ───────────────────────────────────────────────────────────────
// Bis zum 30.12.2026 pruefte jeder Test eine Schreibweise, die jemand schon gesehen hatte. Fuer sich war jeder Baustein
// geprueft, zusammen nicht: «3 Serien à 5 Min zügig, 3 Min hart, 1 Min Trab» stand als 3×5 Min mit einer angenommenen
// Pause und danach einmal 3 Min und 1 Min auf der Uhr, und die Kontrolle sagte nichts. Von 4000 zufaelligen Kombinationen
// baute die Fassung vom 29.12.2026 505 anders als gemeint, ohne es zu merken. Hier steht der richtige Ablauf darum fest,
// bevor der Text entsteht (tests/uhrKombiErzeuger.mjs).
//
// ── WAS GEPRUEFT WIRD ────────────────────────────────────────────────────────
//   - Der Erbauer liefert den richtigen Ablauf oder lehnt ab. Falsch gebaut wird keiner, abgelehnt fast keiner.
//   - Jeder Zielwert steht bei seinem Teil, und eine Pause ohne eigenen Wert hat keinen.
//   - Die Kontrolle schweigt beim richtigen Ablauf. Ein Fehlalarm verwirft auch die richtige Schrittfolge eines Modells.
//   - Verfaelscht jemand den Ablauf, faellt es auf. Wie oft nicht, ist je Art begrenzt: strenger werden darf die Grenze,
//     lockerer nicht ohne einen Grund, der hier steht.
//
// Rein, ohne Datenbank und ohne Modell. Findet ein anderer Same etwas, gehoert der Satz nach tests/uhrFormenFaelle.mjs.
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { bauePlan } from "../lib/uhr/bauplan.ts";
import { gegenprobe } from "../lib/uhr/gegenprobe.ts";
import { falscheZiele } from "../lib/uhr/gegenprobeZiele.ts";
import { geschaetzteMinuten } from "../lib/uhr/strukturPruefung.ts";
import { ausKurzform, kurzform } from "./uhrBauplanHilfe.mjs";
import { einheiten, FAMILIEN, gleicheSummen, haengtAn, zeitImKopf } from "./uhrKombiErzeuger.mjs";

const SCHWELLEN = { ftpWatts: 240, lthrRide: 160, lthrRun: 170, strydCpWatts: 300, thresholdPaceMinPerKm: 4.75 };
const ANZAHL = 2000;
/** So viele davon werden zusaetzlich verfaelscht. */
const VERFAELSCHT = 400;

const ausgerollt = (steps) => steps.flatMap((x) => (x.kind === "repeat" ? Array.from({ length: x.iterations }, () => x.steps).flat() : [x]));
const istPause = (s) => s.stepType === "recovery" || s.stepType === "rest";
/** Art und Mass jedes Schritts. Von zwei Pausen hintereinander zaehlt die zweite (die Serienpause), die vor dem Auslaufen gar nicht. */
function folge(steps) {
  const f = ausgerollt(steps)
    .filter((s, i, alle) => !(istPause(s) && (!alle[i + 1] || istPause(alle[i + 1]) || alle[i + 1].stepType === "cooldown")))
    .map((s) => `${istPause(s) ? "Pause" : s.stepType} ${s.distanceMeters ? `${s.distanceMeters} m` : `${Math.round(s.durationMinutes * 60)} s`}`);
  return f.join(" | ");
}
function befunde(e, steps) {
  const g = gegenprobe(e.text, steps, { durationMin: e.dauer, gesamtMin: geschaetzteMinuten({ sport: e.sport, steps }), sport: e.sport });
  return ["fehlt", "offen", "erfunden", "verschoben", "unklar"].flatMap((art) => g[art].map((x) => `${art}: ${x}`));
}
const zeige = (faelle) => `${faelle.length} von ${ANZAHL}:\n${faelle.slice(0, 8).join("\n")}`;

const alle = [];
before(() => {
  let i = 0;
  for (const e of einheiten(ANZAHL, 20261230)) {
    // Geplant ist die richtige Dauer, manchmal gerundet, und manchmal steht keine im Plan.
    const min = geschaetzteMinuten({ sport: e.sport, steps: e.steps });
    e.dauer = [Math.round(min), Math.round(min), Math.round(min / 5) * 5, null][i++ % 4];
    e.bau = bauePlan({ title: "Intervalle", detail: e.text, sport: e.sport, durationMin: e.dauer, schwellen: SCHWELLEN });
    e.zeile = `[${e.dauer ?? "ohne Dauer"}] ${e.text.replaceAll("\n", "⏎")}`;
    alle.push(e);
  }
});

test("jede Familie kommt oft genug vor, und kein Satz zweimal", () => {
  for (const f of FAMILIEN) assert.ok(alle.filter((e) => e.familie === f).length > ANZAHL / 16, f);
  assert.ok(new Set(alle.map((e) => e.text)).size > ANZAHL * 0.99);
});

test("gebaut wird der richtige Ablauf oder keiner", () => {
  const falsch = alle.filter((e) => e.bau.ok && folge(e.bau.steps) !== folge(e.steps));
  assert.deepEqual(falsch.map((e) => e.zeile), [], zeige(falsch.map((e) => `${e.zeile}\n   ist  ${kurzform(e.bau.steps)}\n   soll ${e.soll}`)));
});

test("abgelehnt wird hoechstens eine von fuenfzig", () => {
  // «4×400 m zügig, 200 m hart, 2 Min Trab» ohne passende Dauer koennte auch eine Aufzaehlung sein. Da lehnt er mit Absicht ab.
  const nicht = alle.filter((e) => !e.bau.ok && !(e.nackt && e.bau.grund === "Aufzählung oder Wiederholung"));
  assert.ok(nicht.length <= ANZAHL / 50, zeige(nicht.map((e) => `${e.zeile}\n   ${e.bau.grund}`)));
  assert.ok(alle.some((e) => e.nackt && e.bau.ok), "Mit einer passenden Dauer ist auch die nackte Runde klar.");
});

test("jeder Zielwert steht bei seinem Teil", () => {
  const nah = (t, wert) => (wert == null ? !t : !!t && Math.abs((t.min + t.max) / 2 - wert) <= wert * 0.01);
  const falsch = [];
  for (const e of alle.filter((x) => x.bau.ok)) {
    // Die Bloecke der Reihe nach; in einer Serie steht derselbe mehrmals da oder als ausgeschriebene Runde.
    const bloecke = e.bau.steps.filter((s) => s.kind === "repeat");
    const stimmt = bloecke.every((b, k) => {
      const w = e.werte.length === 1 ? e.werte[0] : e.werte[k];
      return !w || b.steps.every((s, i) => nah(s.target, istPause(s) ? w.at(-1) : w[w.length === b.steps.length ? i : 0]));
    });
    // Eine Pyramide hat keine Bloecke: jede Stufe traegt denselben Wert.
    const stufen = e.familie !== "Pyramide" || e.bau.steps.every((s) => s.stepType === "warmup" || s.stepType === "cooldown" || nah(s.target, e.werte[0][istPause(s) ? 1 : 0]));
    if (!stimmt || !stufen) falsch.push(`${e.zeile}\n   ist  ${kurzform(e.bau.steps)}`);
  }
  assert.equal(falsch.length, 0, zeige(falsch));
});

test("die Kontrolle beanstandet am richtigen Ablauf nichts", () => {
  const laut = [];
  for (const e of alle) {
    const imSoll = befunde(e, e.steps);
    const amBau = e.bau.ok ? [...befunde(e, e.bau.steps), ...[...falscheZiele(e.text, e.bau.steps, SCHWELLEN).values()].map((x) => `Ziel: ${x}`)] : [];
    if (imSoll.length || amBau.length) laut.push(`${e.zeile}\n   ${e.soll}\n   ${[...imSoll, ...amBau].join(" | ")}`);
  }
  assert.equal(laut.length, 0, zeige(laut));
});

test("ist das Einlaufen zufällig so lang wie ein paar Stufen zusammen, bleibt beides stehen", () => {
  // «Einlaufen 12 Min – Pyramide: 2 Min, 4 Min, 6 Min, …»: 2 + 4 + 6 sind zwölf. Bis zum 30.12.2026 wurden daraus zwölf Minuten
  // Einlaufen und zwei Stufen, und die Kontrolle schwieg. «Locker» am Anfang darf ein Einlaufen sein oder ein lockerer Teil.
  const ohneName = (steps) => folge(steps).replace(/^(?:warmup|interval)/, "davor");
  const falsch = [];
  let anzahl = 0;
  for (const e of gleicheSummen(71)) {
    e.dauer = anzahl++ % 2 ? null : Math.round(geschaetzteMinuten({ sport: e.sport, steps: e.steps }));
    const bau = bauePlan({ title: "Intervalle", detail: e.text, sport: e.sport, durationMin: e.dauer, schwellen: SCHWELLEN });
    const laut = [...befunde(e, e.steps).filter((x) => !x.startsWith("unklar")), ...(bau.ok ? befunde(e, bau.steps) : [bau.grund])];
    if (!bau.ok || ohneName(bau.steps) !== ohneName(e.steps) || laut.length) falsch.push(`[${e.dauer ?? "ohne Dauer"}] ${e.text.replaceAll("\n", "⏎")}\n   ist  ${bau.ok ? kurzform(bau.steps) : "abgelehnt"}\n   soll ${e.soll}\n   ${laut.join(" | ")}`);
  }
  assert.ok(anzahl > 500, String(anzahl));
  assert.equal(falsch.length, 0, `${falsch.length} von ${anzahl}:\n${falsch.slice(0, 8).join("\n")}`);
});

test("die Zeit im Kopf zählt den Rahmen mit, auch wenn die Zahlen dahinter zufällig gleich viel ergeben", () => {
  // Zwölfmal (40 s + 20 s + 4 Min Satzpause) sind sechzig Minuten. Bis zum 30.12.2026 hielt die Kontrolle das für die Aufteilung
  // und sperrte den richtigen Ablauf.
  const alle = [...zeitImKopf()];
  const falsch = alle.flatMap((e) => {
    const bau = bauePlan({ title: "Intervalle", detail: e.text, sport: e.sport, durationMin: e.dauer, schwellen: SCHWELLEN });
    const ist = bau.ok ? folge(bau.steps) : bau.grund;
    const mitte = folge(ausKurzform(`auf 5 | ${e.mitte} | aus 5`)).split(" | ").slice(1, -1).join(" | ");
    const laut = bau.ok ? befunde(e, bau.steps) : [];
    return bau.ok && ist.includes(mitte) && !laut.length ? [] : [`[${e.dauer}] ${e.text}\n   ${ist}\n   ${laut.join(" | ")}`];
  });
  assert.ok(alle.length >= 60, `nur ${alle.length} Einheiten`);
  assert.equal(falsch.length, 0, `${falsch.length} von ${alle.length}:\n${falsch.slice(0, 8).join("\n")}`);
});

test("eine kürzere Zeit kommt nur dazu, wenn etwas sie von der längeren trennt", () => {
  // «24 Min Fahrtspiel: 2 Min hart, 1 Min locker» stand bis zum 30.12.2026 als 24, 2 und 1 Minute auf der Uhr. Drei Minuten zu
  // viel liess die geplante Dauer durch, und die Kontrolle schwieg.
  const [bauFalsch, kontrolleFalsch] = [[], []];
  const zahl = { gesamt: 0, gebaut: 0, offen: 0, aufgehalten: 0 };
  for (const e of haengtAn()) {
    for (const dauer of [e.dauer, null]) {
      const mit = { ...e, dauer };
      const zeile = `[${dauer ?? "ohne Dauer"}] ${e.text}`;
      const bau = bauePlan({ title: "Lauf", detail: e.text, sport: e.sport, durationMin: dauer, schwellen: SCHWELLEN });
      zahl.gesamt++;
      if (e.soll) {
        if (bau.ok) zahl.gebaut++;
        const laut = befunde(mit, ausKurzform(e.soll)).filter((x) => !x.startsWith("unklar"));
        if (laut.length) kontrolleFalsch.push(`${zeile}\n   Fehlalarm bei ${e.soll}\n   ${laut.join(" | ")}`);
      } else zahl.offen++;
      // «24 Min Tempowechsel mit 6 Min hart» darf ein Schritt mit diesem Hinweis sein. Dazu kommen dürfen die sechs Minuten nicht.
      const alsHinweis = bau.ok && !e.soll && Math.abs(geschaetzteMinuten({ sport: e.sport, steps: bau.steps }) - e.dauer) < 0.5;
      if (bau.ok && !alsHinweis && !(e.soll && folge(bau.steps) === folge(ausKurzform(e.soll)))) {
        if (befunde(mit, bau.steps).length) zahl.aufgehalten++;
        else bauFalsch.push(`${zeile}\n   ist  ${kurzform(bau.steps)}\n   soll ${e.soll ?? "nichts"}`);
      }
      // Hinter «mit» entscheidet die Dauer: ohne sie kann «24 Min zügig mit 6 Min hart» auch dreissig Minuten heissen.
      if (e.verbunden && (dauer || !/ mit \d/.test(e.text)) && e.soll !== e.dazu && !befunde(mit, ausKurzform(e.dazu)).length) kontrolleFalsch.push(`${zeile}\n   unbemerkt: ${e.dazu}`);
    }
  }
  const text = (l) => `${l.length} von ${zahl.gesamt}:\n${l.slice(0, 10).join("\n")}`;
  assert.equal(bauFalsch.length, 0, text(bauFalsch));
  assert.equal(kontrolleFalsch.length, 0, text(kontrolleFalsch));
  // Fast alles baut der Code selbst, und dass erst die Kontrolle etwas aufhält, bleibt die Ausnahme.
  assert.ok(zahl.gebaut >= (zahl.gesamt - zahl.offen) * 0.9 && zahl.aufgehalten <= 2, JSON.stringify(zahl));
});

// ── ABSICHTLICH FALSCH ───────────────────────────────────────────────────────

const amBlock = (e, tu) => {
  const k = e.steps.indexOf(e.steps.filter((s) => s.kind === "repeat")[e.haupt]);
  return [...e.steps.slice(0, k), ...tu(e.steps[k]), ...e.steps.slice(k + 1)];
};
const mitPause = (b, neu) => ({ ...b, steps: [...b.steps.slice(0, -1), { ...b.steps.at(-1), ...neu }] });
/** «3×12 Min aus 3×(3 Min, 1 Min)»: die Pause liegt zwischen den grossen Blöcken, jeder für sich ein Schritt. */
const zwischenDenBloecken = (e, tu) => e.steps.flatMap((s) => (s.kind === "single" && istPause(s) ? tu(s) : [s]));
const anDerPause = {
  "die Pause steht nur einmal am Schluss": (e) => {
    const [pause] = e.steps.filter((s) => s.kind === "single" && istPause(s));
    const ohne = zwischenDenBloecken(e, () => []);
    return [...ohne.slice(0, -1), pause, ohne.at(-1)];
  },
  "die Pause ist eine Belastung": (e) => zwischenDenBloecken(e, (s) => [{ ...s, stepType: "interval" }]),
  "die Pause ist doppelt so lang": (e) => zwischenDenBloecken(e, (s) => [{ ...s, durationMinutes: s.durationMinutes * 2 }]),
};
const verfaelsche = (e, art, tu) => (e.familie === "Über und unter der Schwelle" && anDerPause[art] ? anDerPause[art](e) : amBlock(e, tu));
/** Je Art: was mit dem Block geschieht, und wie viele von hundert unbemerkt bleiben duerfen. */
const ARTEN = {
  "eine Wiederholung mehr": [(b) => [{ ...b, iterations: b.iterations + 1 }], 1],
  "eine Wiederholung weniger": [(b) => [{ ...b, iterations: b.iterations - 1 }], 1],
  "der Block fehlt": [() => [], 1],
  "der Block steht doppelt da": [(b) => [b, b], 1],
  "die Pause steht nur einmal am Schluss": [(b) => [{ ...b, steps: b.steps.slice(0, -1) }, b.steps.at(-1)], 2],
  "die Pause ist eine Belastung": [(b) => [mitPause(b, { stepType: "interval" })], 3],
  "die Pause ist doppelt so lang": [(b) => [mitPause(b, b.steps.at(-1).distanceMeters ? { distanceMeters: b.steps.at(-1).distanceMeters * 2 } : { durationMinutes: b.steps.at(-1).durationMinutes * 2 })], 3],
  "alles in einem Block": [(b) => [{ kind: "single", stepType: "interval", durationMinutes: Math.max(5, Math.round(geschaetzteMinuten({ sport: "running", steps: [b] }))) }], 1],
};
test("verfälscht fällt es auf: eine Pyramide mit einer einzigen Pause am Schluss", () => {
  const geprueft = alle.filter((e) => e.familie === "Pyramide");
  const durch = geprueft.filter((e) => befunde(e, anDerPause["die Pause steht nur einmal am Schluss"](e)).length === 0);
  assert.equal(durch.length, 0, zeige(durch.map((e) => e.zeile)));
});
for (const [art, [tu, grenze]] of Object.entries(ARTEN)) {
  test(`verfälscht fällt es auf: ${art}`, () => {
    const geprueft = alle.filter((e) => e.familie !== "Pyramide").slice(0, VERFAELSCHT);
    const durch = geprueft.filter((e) => befunde(e, verfaelsche(e, art, tu)).length === 0);
    assert.ok(durch.length * 100 <= grenze * geprueft.length, `${durch.length} von ${geprueft.length} unbemerkt, erlaubt sind ${grenze} %:\n${durch.slice(0, 8).map((e) => e.zeile).join("\n")}`);
  });
}
