// Was die App aus der Antwort des Servers fuer das Widget baut (src/widgetDaten.ts).
//
// Den Vertrag mit dem Server (Format "w1") prueft web/tests/widgetDaten.test.mjs
// von beiden Seiten: dort laeuft die echte Server-Funktion in diese hier.
import { test } from "node:test";
import assert from "node:assert/strict";

// Die Zeitleiste rechnet in der Ortszeit des iPhones — hier fest Zuerich.
process.env.TZ = "Europe/Zurich";

const {
  widgetAntwortAus,
  zeitleiste,
  symbolFuer,
  standText,
  wannText,
  tageZwischen,
  tagKopf,
  wochentag,
  hinweisProps,
  HINWEIS_NICHT_AKTUELL,
  HINWEIS_NICHT_GEKOPPELT,
  TAGE_VORAUS,
  ausgangText,
} = await import("../src/widgetDaten.ts");
const { widgetUrl } = await import("../src/kopplung.ts");

const TAGE = ["Mi", "Do", "Fr", "Sa", "So", "Mo", "Di", "Mi", "Do", "Fr"];

function antwort(teil = {}) {
  return {
    ok: true,
    format: "w1",
    heute: "2026-12-16",
    erzeugtAm: "2026-12-16T06:14:00.000Z", // 07:14 in Zuerich
    tage: TAGE.map((tag, i) => ({
      datum: `2026-12-${String(16 + i).padStart(2, "0")}`,
      tag,
      einheiten:
        i === 1
          ? []
          : [{ zeit: i === 0 ? "morgens um 06:30" : "", titel: `Einheit ${i}`, kennzahlen: "45 Min, Grundlage", ausgang: null, termine: [], typ: "z1z2", sport: "running" }],
    })),
    rennen: { name: "Silvesterlauf", datum: "2026-12-31", prio: "B", sport: "run" },
    ...teil,
  };
}

test("die Adresse der Widget-Daten haengt am selben Server wie der Sync", () => {
  assert.equal(widgetUrl({ token: "x", url: "https://app.sniixx.com", plattform: "ios" }), "https://app.sniixx.com/api/connections/apple-health/widget");
});

test("eine gueltige Antwort kommt durch, unbekannte Felder stoeren nicht", () => {
  const a = widgetAntwortAus({ ...antwort(), neuesFeld: 1 });
  assert.ok(a);
  assert.equal(a.tage.length, 10);
  assert.equal(a.rennen.name, "Silvesterlauf");
});

test("ein anderes Format, kaputte Tage oder kein ok: null — das Widget behaelt den letzten Stand", () => {
  assert.equal(widgetAntwortAus(null), null);
  assert.equal(widgetAntwortAus({ ...antwort(), format: "w2" }), null);
  assert.equal(widgetAntwortAus({ ...antwort(), ok: false }), null);
  assert.equal(widgetAntwortAus({ ...antwort(), tage: [{ datum: "16.12.2026", tag: "Mi", einheiten: [] }] }), null);
  assert.equal(widgetAntwortAus({ error: "Ungültiges oder fehlendes Token." }), null);
});

test("eine Einheit ohne Titel faellt weg, fehlende Felder bekommen Vorgaben", () => {
  const a = widgetAntwortAus(antwort({ tage: [{ datum: "2026-12-16", tag: "Mi", einheiten: [{ titel: "Lauf" }, { zeit: "abends" }] }] }));
  assert.deepEqual(a.tage[0].einheiten, [{ zeit: "", titel: "Lauf", kennzahlen: "", ausgang: null, termine: [], typ: null, sport: null }]);
});

test("Zeitleiste: jetzt, dann jeder Tag um Mitternacht, am Ende 'nicht aktuell'", () => {
  const jetzt = new Date("2026-12-16T09:00:00+01:00");
  const z = zeitleiste(widgetAntwortAus(antwort()), jetzt);
  assert.equal(z.length, 11);
  assert.equal(z[0].date.getTime(), jetzt.getTime(), "der erste Eintrag gilt sofort");
  assert.equal(z[1].date.toISOString(), "2026-12-16T23:00:00.000Z", "Do 00:00 in Zuerich");
  assert.equal(z[9].date.toISOString(), "2026-12-24T23:00:00.000Z");
  assert.equal(z[10].date.toISOString(), "2026-12-25T23:00:00.000Z", "nach dem letzten Tag");
  assert.equal(z[10].props.hinweis, HINWEIS_NICHT_AKTUELL);
  assert.equal(z[10].props.heute, null);
  // Jeder Eintrag beginnt auf "Heute".
  assert.ok(z.every((e) => e.props.seite === 0));
});

test("Zeitleiste: Heute, die Tage danach und der Countdown je Eintrag", () => {
  const z = zeitleiste(widgetAntwortAus(antwort()), new Date("2026-12-16T09:00:00+01:00"));
  const [mi, do_] = z;
  assert.equal(mi.props.heute.kopf, "Mi 16.12.");
  assert.deepEqual(mi.props.heute.einheiten[0], {
    titel: "Einheit 0",
    zeile: "morgens um 06:30 · 45 Min, Grundlage",
    symbol: "figure.run",
    ausgang: null,
    termin: null,
  });
  assert.equal(mi.props.tage.length, TAGE_VORAUS);
  assert.equal(mi.props.tage[0].kopf, "Do 17.12.");
  assert.deepEqual(mi.props.tage[0].einheiten, [], "ein leerer Tag bleibt drin");
  assert.equal(mi.props.rennen.wann, "in 15 Tagen");
  assert.equal(mi.props.rennen.tageBis, 15);
  assert.equal(mi.props.rennen.datum, "Do 31.12.");
  assert.equal(do_.props.heute.kopf, "Do 17.12.");
  assert.equal(do_.props.rennen.tageBis, 14);
  assert.equal(mi.props.stand, "Stand 07:14");
  // Gegen Ende werden die Tage danach weniger — nie ein Tag, den es nicht gibt.
  assert.equal(z[9].props.tage.length, 0);
});

test("Zeitleiste: ein Wettkampf, der vorbei ist, verschwindet am Tag danach", () => {
  const a = widgetAntwortAus(antwort({ rennen: { name: "Adventslauf", datum: "2026-12-17", prio: "C", sport: null } }));
  const z = zeitleiste(a, new Date("2026-12-16T09:00:00+01:00"));
  assert.equal(z[0].props.rennen.wann, "morgen");
  assert.equal(z[1].props.rennen.wann, "heute");
  assert.equal(z[2].props.rennen, null);
});

test("Zeitleiste: Tage vor dem heutigen des iPhones fallen weg", () => {
  // Die Antwort ist von gestern (App lief seither nicht): der Eintrag "jetzt" ist Donnerstag.
  const z = zeitleiste(widgetAntwortAus(antwort()), new Date("2026-12-17T08:00:00+01:00"));
  assert.equal(z[0].props.heute.kopf, "Do 17.12.");
  assert.equal(z[0].props.stand, "Stand 16.12. 07:14");
  assert.equal(z.length, 10);
});

test("Zeitleiste: alles vorbei heisst sofort 'nicht aktuell'", () => {
  const jetzt = new Date("2027-01-10T08:00:00+01:00");
  const z = zeitleiste(widgetAntwortAus(antwort()), jetzt);
  assert.equal(z.length, 1);
  assert.equal(z[0].date.getTime(), jetzt.getTime());
  assert.equal(z[0].props.hinweis, HINWEIS_NICHT_AKTUELL);
});

test("Hinweis-Props: ohne Plan, Seite Heute", () => {
  assert.deepEqual(hinweisProps(HINWEIS_NICHT_GEKOPPELT), { seite: 0, hinweis: HINWEIS_NICHT_GEKOPPELT, heute: null, tage: [], rennen: null, stand: "" });
});

test("Symbole: Typ vor Sportart vor Titel", () => {
  assert.equal(symbolFuer({ typ: "ruhe", sport: "running", titel: "x" }), "bed.double.fill");
  assert.equal(symbolFuer({ typ: "kraft", sport: null, titel: "Rumpf" }), "dumbbell.fill");
  assert.equal(symbolFuer({ typ: "wettkampf", sport: "running", titel: "10 km" }), "flag.checkered");
  assert.equal(symbolFuer({ typ: "z1z2", sport: "cycling", titel: "Grundlage" }), "figure.outdoor.cycle");
  assert.equal(symbolFuer({ typ: "hit", sport: null, titel: "Intervalle auf der Rolle" }), "figure.outdoor.cycle");
  assert.equal(symbolFuer({ typ: null, sport: null, titel: "Fussball-Match" }), "soccerball");
  assert.equal(symbolFuer({ typ: null, sport: null, titel: "Freies Training" }), "figure.mixed.cardio");
});

test("jedes Symbol, das symbolFuer liefern kann, gibt es ab iOS 16 (SF Symbols 4)", async () => {
  const { readFileSync } = await import("node:fs");
  const quelle = readFileSync(new URL("../src/widgetDaten.ts", import.meta.url), "utf8");
  const anzeige = readFileSync(new URL("../widgets/SniixxWidget.tsx", import.meta.url), "utf8");
  const rumpf = quelle.slice(quelle.indexOf("export function symbolFuer"), quelle.indexOf("\n}\n", quelle.indexOf("export function symbolFuer")));
  const symbole = new Set([...rumpf.matchAll(/return "([a-z0-9.]+)";/g), ...anzeige.matchAll(/"((?:sun|list|flag)\.[a-z.]+)"/g)].map((m) => m[1]));
  assert.ok(symbole.size >= 15, `nur ${symbole.size} Symbole gefunden — prueft dieser Test noch etwas?`);
  const zeilen = readFileSync(new URL("../node_modules/sf-symbols-typescript/dist/index.d.ts", import.meta.url), "utf8").split("\n");
  const bloecke = [];
  zeilen.forEach((l, i) => {
    const m = l.match(/^export type SFSymbols(\d+)_(\d+) =/);
    if (m) bloecke.push({ ab: i, version: Number(m[1]) + Number(m[2]) / 10 });
  });
  for (const s of symbole) {
    const i = zeilen.findIndex((l) => l.trim() === `| '${s}'`);
    assert.ok(i >= 0, `${s} ist kein SF Symbol`);
    const version = bloecke.filter((b) => b.ab <= i).at(-1).version;
    assert.ok(version < 5, `${s} braucht SF Symbols ${version} (iOS 17+)`);
  }
});

test("kleine Helfer: Tage zwischen, Tagkopf, Wochentag, Countdown", () => {
  assert.equal(tageZwischen("2026-12-16", "2026-12-31"), 15);
  assert.equal(tageZwischen("2026-03-28", "2026-03-30"), 2, "ueber die Sommerzeit hinweg");
  assert.equal(tagKopf("2026-12-17", "Do"), "Do 17.12.");
  assert.equal(wochentag("2026-12-31"), "Do");
  assert.deepEqual([0, 1, 2, 30].map(wannText), ["heute", "morgen", "in 2 Tagen", "in 30 Tagen"]);
  assert.equal(standText("kaputt", new Date()), "");
});

test("Rueckmeldung: Haken nur bei erledigt, nie bei ausgefallen", () => {
  assert.deepEqual(
    ["erledigt", "ausgefallen", "teilweise", null, "", "spaeter"].map(ausgangText),
    ["✓ erledigt", "✕ ausgefallen", "◐ teilweise", null, null, "spaeter"],
  );
  const z = zeitleiste(
    widgetAntwortAus({
      ok: true, format: "w1", heute: "2026-12-16", erzeugtAm: "2026-12-16T06:00:00.000Z", rennen: null,
      tage: [{ datum: "2026-12-16", tag: "Mi", einheiten: [
        { zeit: "", titel: "Lauf", kennzahlen: "", ausgang: "ausgefallen", termine: [], typ: null, sport: "running" },
      ] }],
    }),
    new Date(2026, 11, 16, 9, 0),
  );
  assert.equal(z[0].props.heute.einheiten[0].ausgang, "✕ ausgefallen");
});
