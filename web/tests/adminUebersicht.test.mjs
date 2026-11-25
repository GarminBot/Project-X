// Das Dashboard auf /admin (seit 24.09.2026) und seine Rechnung.
//
// Die Seite selbst braucht fuer einen Render eine Datenbank; was sie als Zahl
// oder Satz zeigt, entsteht in lib/adminUebersicht.ts und wird hier ohne
// Datenbank geprueft. Dazu wenige Quelltext-Waechter: dieselbe Takt-Regel auf
// beiden Seiten, eine Abfrage fuer alle Konten, jede Rueckmeldung sichtbar.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const {
  prognoseMonatsende,
  tageImMonat,
  vormonatsStart,
  monatsName,
  betrag,
  ungefaehr,
  kostenZeilen,
  mitZusatz,
  taktLage,
  warnungen,
  kurzStatus,
  laufText,
  GESAMT_WARNANTEIL,
  kontoGruppe,
  zaehleGruppen,
  startFilter,
  KONTO_FILTER,
  STANDARD_FILTER,
} = await import("../lib/adminUebersicht.ts");

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const SEPT = new Date("2026-09-01T00:00:00Z");

test("Hochrechnung auf den Monatsletzten", async (t) => {
  await t.test("rechnet den bisherigen Verbrauch auf die Tage des Monats hoch", () => {
    // 24 volle Tage, 5.716 $ -> 5.716 / 24 * 30 = 7.145
    const p = prognoseMonatsende(5.716, SEPT, new Date("2026-09-25T00:00:00Z"));
    assert.ok(Math.abs(p - 7.145) < 1e-9, `erwartet 7.145, bekam ${p}`);
  });
  await t.test("vor dem ersten vollen Tag gibt es keine Zahl", () => {
    assert.equal(prognoseMonatsende(0.2, SEPT, new Date("2026-09-01T10:00:00Z")), null);
  });
  await t.test("am Monatsende ist die Prognose der Stand selbst", () => {
    assert.ok(Math.abs(prognoseMonatsende(9, SEPT, new Date("2026-10-01T00:00:00Z")) - 9) < 1e-9);
    // Eine Uhr, die schon im Folgemonat steht, streckt nicht weiter.
    assert.ok(Math.abs(prognoseMonatsende(9, SEPT, new Date("2026-10-03T00:00:00Z")) - 9) < 1e-9);
  });
  await t.test("kennt kurze und lange Monate", () => {
    assert.equal(tageImMonat(SEPT), 30);
    assert.equal(tageImMonat(new Date("2026-02-01T00:00:00Z")), 28);
    assert.equal(tageImMonat(new Date("2028-02-01T00:00:00Z")), 29);
    assert.equal(tageImMonat(new Date("2026-08-01T00:00:00Z")), 31);
  });
  await t.test("Vormonat und Monatsnamen — auch ueber den Jahreswechsel", () => {
    assert.equal(vormonatsStart(SEPT).toISOString(), "2026-08-01T00:00:00.000Z");
    assert.equal(vormonatsStart(new Date("2027-01-01T00:00:00Z")).toISOString(), "2026-12-01T00:00:00.000Z");
    assert.equal(monatsName(SEPT), "September");
    assert.equal(monatsName(vormonatsStart(new Date("2027-01-01T00:00:00Z"))), "Dezember");
  });
});

test("Betraege stehen buendig", () => {
  assert.equal(betrag(5.716), "$5.72");
  assert.equal(betrag(0.086), "$0.09");
  assert.equal(betrag(0), "$0.00");
  assert.equal(betrag(0.004), "< $0.01");
  assert.equal(betrag(Number.NaN), "$0.00");
  assert.equal(ungefaehr(7.145), "≈ $7.1");
  assert.equal(ungefaehr(42.7), "≈ $43");
});

test("jede Zeile ein Konto, die teuersten zuerst", async (t) => {
  const konten = [
    { userId: "a", name: "Glen" },
    { userId: "b", name: "Erich" },
    { userId: "c", name: "Oscar" },
    { userId: "d", name: "Neu" },
  ];
  const kosten = new Map([
    ["a", { usd: 0.086, aufrufe: 13, chatUsd: 0 }],
    ["b", { usd: 1.358, aufrufe: 449, chatUsd: 0.806 }],
    ["c", { usd: 0.18, aufrufe: 56, chatUsd: 0.054 }],
  ]);
  const z = kostenZeilen(konten, kosten);

  await t.test("auch ein Konto ohne Aufruf bekommt eine Zeile", () => {
    assert.deepEqual(
      z.map((x) => x.name),
      ["Erich", "Oscar", "Glen", "Neu"],
    );
    assert.equal(z[3].usd, 0);
    assert.equal(z[3].anteil, 0);
  });
  await t.test("der Balken ist relativ zum teuersten Konto", () => {
    assert.equal(z[0].anteil, 1);
    assert.ok(Math.abs(z[1].anteil - 0.18 / 1.358) < 1e-9);
  });
  await t.test("bei Gleichstand entscheidet der Name — nichts springt", () => {
    const g = kostenZeilen(
      [
        { userId: "x", name: "Zora" },
        { userId: "y", name: "Anna" },
      ],
      new Map(),
    );
    assert.deepEqual(
      g.map((x) => x.name),
      ["Anna", "Zora"],
    );
  });
});

test("doppelte Namen bekommen die Adresse dazu, alle anderen nicht", () => {
  const k = mitZusatz([
    { userId: "1", name: "Fynn", email: "fynn@a.ch" },
    { userId: "2", name: "fynn ", email: "test@b.ch" },
    { userId: "3", name: "Noe", email: "noe@c.ch" },
  ]);
  assert.deepEqual(
    k.map((x) => x.zusatz),
    ["fynn@a.ch", "test@b.ch", null],
  );
});

test("Takt: tot erst ueber der Grenze, das Alter lesbar", () => {
  assert.deepEqual(taktLage(null, 60), { tot: true, text: "Es ist noch nie ein Tick angekommen." });
  assert.deepEqual(taktLage(61, 60), { tot: true, text: "Letzter Tick vor 61 Minuten (erwartet: höchstens 60 Minuten)." });
  assert.deepEqual(taktLage(60, 60), { tot: false, text: "läuft — letzter Tick vor 60 Min." });
  // Gemessen an der lokalen Datenbank: "vor 43155 Minuten" stand in der Warnzeile.
  assert.match(taktLage(300, 60).text, /Letzter Tick vor 5 Stunden/);
  assert.match(taktLage(43155, 60).text, /Letzter Tick vor 30 Tagen/);
});

test("die Warnzeile erscheint nur, wenn etwas Handeln verlangt", async (t) => {
  const ruhig = { takt: taktLage(4, 60), gesamtUsd: 5.7, gesamtGrenzeUsd: 100, notbremseUsd: 50, kontenUeberNotbremse: [] };

  await t.test("im Normalfall ist sie leer — dann steht nur der gruene Punkt", () => {
    assert.deepEqual(warnungen(ruhig), []);
  });
  await t.test("der Takt ist tot", () => {
    const w = warnungen({ ...ruhig, takt: taktLage(95, 60) });
    assert.equal(w.length, 1);
    assert.equal(w[0].art, "gefahr");
    assert.match(w[0].text, /Hintergrund-Takt liefert nicht\. Letzter Tick vor 95 Minuten/);
  });
  await t.test("ab 80 % der Gesamtgrenze eine Warnung, ab 100 % Gefahr", () => {
    assert.equal(warnungen({ ...ruhig, gesamtUsd: 79.9 }).length, 0);
    const knapp = warnungen({ ...ruhig, gesamtUsd: GESAMT_WARNANTEIL * 100 });
    assert.equal(knapp[0].art, "warnung");
    assert.match(knapp[0].text, /80 % der Gesamtgrenze \(\$80\.00 von \$100\)/);
    const voll = warnungen({ ...ruhig, gesamtUsd: 100 });
    assert.equal(voll.length, 1, "bei 100 % nicht zusaetzlich die 80-%-Warnung");
    assert.equal(voll[0].art, "gefahr");
    assert.match(voll[0].text, /kein Modellaufruf mehr/);
  });
  await t.test("die Notbremse einzelner Konten nennt die Namen", () => {
    const w = warnungen({ ...ruhig, kontenUeberNotbremse: ["Erich", "Robin"] });
    assert.equal(w[0].art, "gefahr");
    assert.match(w[0].text, /Notbremse greift bei Erich, Robin \(über \$50 im Monat\)/);
  });
});

test("der naechste Clublauf", () => {
  assert.equal(laufText("2026-09-24", "18:30:00", "2026-09-24"), "heute, 18:30");
  assert.equal(laufText("2026-09-25", "07:00", "2026-09-24"), "morgen, 07:00");
  assert.equal(laufText("2026-09-30", "18:30", "2026-09-24"), "Mi 30.09., 18:30");
  // Ueber den Monatswechsel ist "morgen" trotzdem morgen.
  assert.equal(laufText("2026-10-01", null, "2026-09-30"), "morgen");
});

test("Kurzstatus je Konto", async (t) => {
  const aboLage = (x) => ({ aktiv: true, status: "active", plan: "monat", bis: "2026-10-24", kuendigt: false, verzug: false, verzugBis: null, text: "", ...x });
  await t.test("Einrichtung offen geht vor allem anderen", () => {
    assert.deepEqual(kurzStatus({ status: "freigeschaltet", bis: null, verbleibend: null, hinweis: false }, false), { text: "Einrichtung offen", ton: "warn" });
  });
  await t.test("freigeschaltet, dauerhaft oder befristet", () => {
    assert.deepEqual(kurzStatus({ status: "freigeschaltet", bis: null, verbleibend: null, hinweis: false }, true), { text: "freigeschaltet", ton: "gut" });
    assert.deepEqual(kurzStatus({ status: "freigeschaltet", bis: "2026-11-23", verbleibend: 60, hinweis: false }, true), {
      text: "frei bis 23.11.2026",
      ton: "gut",
    });
    assert.equal(kurzStatus({ status: "freigeschaltet", bis: "2026-09-26", verbleibend: 2, hinweis: true }, true).ton, "warn");
  });
  await t.test("Probezeit laeuft oder ist abgelaufen", () => {
    assert.deepEqual(kurzStatus({ status: "laeuft", tag: 4, verbleibend: 26, endetAm: "2026-10-20", hinweis: false, laenge: 30 }, true), {
      text: "Probezeit · Tag 4/30",
      ton: "neutral",
    });
    assert.deepEqual(kurzStatus({ status: "abgelaufen", tag: 40, seitTagen: 10, endetAm: "x", syncBis: "x", syncLaeuft: true, laenge: 30 }, true), {
      text: "Probezeit abgelaufen",
      ton: "schlecht",
    });
  });
  await t.test("Abo: Plan, Kuendigung, offene Zahlung", () => {
    assert.deepEqual(kurzStatus({ status: "abo", abo: aboLage({}) }, true), { text: "Abo monatlich", ton: "gut" });
    assert.deepEqual(kurzStatus({ status: "abo", abo: aboLage({ plan: "jahr", kuendigt: true }) }, true), { text: "Abo jährlich · gekündigt", ton: "gut" });
    assert.deepEqual(kurzStatus({ status: "abo", abo: aboLage({ verzug: true }) }, true), { text: "Abo · Zahlung offen", ton: "schlecht" });
  });
});

// Fynn, 25.11.2026: „wenn es mehr werden verlier ich irgend wann den überblick,
// bau mir dort ein filter ein … nur probezeit, nur abo, einrichtung nicht
// abgeschlossen etc, standart soll es auf probezeit sein“.
test("Filter der Kontenliste", async (t) => {
  const aboLage = (x) => ({ aktiv: true, status: "active", plan: "monat", bis: "2026-12-24", kuendigt: false, verzug: false, verzugBis: null, text: "", ...x });
  const LAGEN = {
    laeuft: { status: "laeuft", tag: 4, verbleibend: 10, endetAm: "2026-12-04", hinweis: false, laenge: 14 },
    abo: { status: "abo", abo: aboLage({}) },
    verzug: { status: "abo", abo: aboLage({ verzug: true }) },
    pausiert: { status: "pausiert", abo: aboLage({}), bis: "2027-02-03" },
    keineEinrichtung: { status: "keine-einrichtung" },
    abgelaufen: { status: "abgelaufen", tag: 40, seitTagen: 10, endetAm: "2026-11-15", syncBis: "2026-11-29", syncLaeuft: true, laenge: 30 },
    dauerhaft: { status: "freigeschaltet", bis: null, verbleibend: null, hinweis: false },
    befristet: { status: "freigeschaltet", bis: "2026-11-28", verbleibend: 3, hinweis: true },
  };

  await t.test("jedes Konto in genau einer Gruppe", () => {
    assert.equal(kontoGruppe(LAGEN.laeuft, true), "probezeit");
    assert.equal(kontoGruppe(LAGEN.abo, true), "abo");
    assert.equal(kontoGruppe(LAGEN.verzug, true), "abo", "eine offene Zahlung ist noch ein Abo");
    assert.equal(kontoGruppe(LAGEN.pausiert, true), "abo", "ein pausiertes Abo ist ein Abo");
    assert.equal(kontoGruppe(LAGEN.keineEinrichtung, true), "einrichtung");
    assert.equal(kontoGruppe(LAGEN.abgelaufen, true), "abgelaufen");
    assert.equal(kontoGruppe(LAGEN.dauerhaft, true), "frei");
    assert.equal(kontoGruppe(LAGEN.befristet, true), "frei");
  });
  await t.test("die offene Einrichtung geht vor, wie im Kurzstatus", () => {
    for (const lage of Object.values(LAGEN)) assert.equal(kontoGruppe(lage, false), "einrichtung", lage.status);
  });
  await t.test("unter jedem Knopf trägt die Zeile das Wort des Knopfs", () => {
    // Sonst sucht der Betreiber ein Konto unter dem falschen Knopf.
    const wort = {
      probezeit: /^Probezeit · Tag /,
      abo: /^Abo\b/,
      einrichtung: /^Einrichtung offen$/,
      abgelaufen: /^Probezeit abgelaufen$/,
      frei: /^(freigeschaltet$|frei bis )/,
    };
    for (const eingerichtet of [true, false]) {
      for (const lage of Object.values(LAGEN)) {
        const gruppe = kontoGruppe(lage, eingerichtet);
        assert.match(kurzStatus(lage, eingerichtet).text, wort[gruppe], `${lage.status} steht unter «${gruppe}»`);
      }
    }
  });
  await t.test("je Gruppe ein Knopf, der Standard vorne, „Alle“ am Schluss", () => {
    const werte = KONTO_FILTER.map((f) => f.wert);
    assert.deepEqual([...werte].sort(), ["abgelaufen", "abo", "alle", "einrichtung", "frei", "probezeit"]);
    assert.equal(werte[0], STANDARD_FILTER);
    assert.equal(werte.at(-1), "alle");
    // Eine leere Liste ohne Satz saehe aus wie ein Fehler beim Laden.
    for (const f of KONTO_FILTER) assert.ok(f.label.trim() && f.leer.trim(), `«${f.wert}» ohne Beschriftung oder ohne Satz für die leere Liste`);
  });
  await t.test("die Knöpfe zählen, „Alle“ ist die Summe", () => {
    assert.deepEqual(zaehleGruppen(["probezeit", "abo", "probezeit", "frei"]), { probezeit: 2, abo: 1, einrichtung: 0, abgelaufen: 0, frei: 1, alle: 4 });
    assert.deepEqual(zaehleGruppen([]), { probezeit: 0, abo: 0, einrichtung: 0, abgelaufen: 0, frei: 0, alle: 0 });
  });
  await t.test("die Seite kommt mit der Probezeit, nach einer Änderung mit der Gruppe der offenen Zeile", () => {
    assert.equal(STANDARD_FILTER, "probezeit");
    assert.equal(startFilter(undefined), "probezeit");
    assert.equal(startFilter(null), "probezeit");
    assert.equal(startFilter("frei"), "frei");
    assert.equal(startFilter("abgelaufen"), "abgelaufen");
  });
});

test("Quelltext: der Filter über der Kontenliste", async (t) => {
  const dashboard = lies("../app/admin/page.tsx");
  const ohneKommentare = (s) =>
    s
      .split("\n")
      .filter((z) => !/^\s*(\/\/|\*|\/\*)/.test(z))
      .join("\n");
  const filter = ohneKommentare(lies("../components/admin/KontenFilter.tsx"));

  await t.test("Gruppe und Kurzstatus kommen aus derselben Lage", () => {
    assert.match(dashboard, /status: kurzStatus\(pz, z\.eingerichtet\), gruppe: kontoGruppe\(pz, z\.eingerichtet\)/);
  });
  await t.test("nach einer Änderung startet der Filter auf der Gruppe der offenen Zeile", () => {
    assert.match(dashboard, /const offeneGruppe = kontoZeilen\.find\(\(k\) => zeileOffen\(k\.z\.userId\)\)\?\.gruppe;/);
    assert.match(dashboard, /<KontenFilter\s+start=\{startFilter\(offeneGruppe\)\}/);
  });
  await t.test("ein Klick fragt den Server nicht, die Wahl steht in der Adresse", () => {
    // Ein Link oder router.push je Knopf liesse die Seite bei jedem Klick
    // Kosten, Clubs und Einladungen neu laden. In der Adresse bleibt die Wahl
    // beim Neuladen stehen.
    assert.match(filter, /useSearchParams\(\)/);
    assert.match(filter, /window\.history\.replaceState\(/);
    assert.doesNotMatch(filter, /<Link\b|router\.(push|replace)\(/);
  });
});

test("Quelltext: Dashboard und Technik", async (t) => {
  const dashboard = lies("../app/admin/page.tsx");
  const technik = lies("../app/admin/technik/page.tsx");
  const usage = lies("../lib/usage.ts");

  await t.test("die Kosten je Konto kommen aus EINER Abfrage, nicht aus einem Report je Athlet", () => {
    assert.match(dashboard, /leseKostenJeKonto\(\)/);
    assert.ok(!dashboard.includes("leseNutzungsReport"), "das Dashboard laedt den Einzel-Report je Athlet");
    const fn = usage.slice(usage.indexOf("export async function leseKostenJeKonto("));
    assert.match(fn.slice(0, fn.indexOf("\n}\n")), /\.groupBy\(apiUsage\.userId\)/);
    // Derselbe Monatsschnitt wie die Gesamtsumme — sonst summieren sich die Zeilen nicht zur Kachel.
    assert.match(fn.slice(0, fn.indexOf("\n}\n")), /gte\(apiUsage\.createdAt, monatsStart\(\)\)/);
  });
  await t.test("beide Seiten rechnen den Takt mit derselben Funktion", () => {
    assert.match(dashboard, /taktLage\(alterMinuten\(taktPuls\), TAKT_GRENZE_MIN\)/);
    assert.match(technik, /taktLageAus\(alterMinuten\(taktPuls\), TAKT_GRENZE_MIN\)/);
    assert.ok(!/Es ist noch nie ein Tick angekommen/.test(technik), "die Technik-Seite hat wieder eine eigene Kopie");
  });
  await t.test("die Warnzeile kommt aus warnungen(), nicht aus einer Rechnung in der Seite", () => {
    assert.match(dashboard, /const warn = warnungen\(\{/);
    assert.match(dashboard, /warn\.map\(\(w\) =>/);
  });
  await t.test("jede Rueckmeldung einer Aktion erscheint oben auf dem Dashboard", () => {
    const m = /searchParams: Promise<\{([^}]*)\}>/.exec(dashboard);
    assert.ok(m, "searchParams-Typ nicht gefunden");
    const parameter = [...m[1].matchAll(/(\w+)\?: string/g)].map((x) => x[1]).filter((p) => p !== "u");
    assert.ok(parameter.length >= 5, `nur ${parameter.length} Parameter`);
    const von = dashboard.indexOf("const rueckmeldungen");
    const block = dashboard.slice(von, dashboard.indexOf("return (", von));
    assert.ok(block.length > 0, "Block der Rueckmeldungen nicht gefunden");
    for (const p of parameter) assert.match(block, new RegExp(`if \\(${p}\\) rueckmeldungen\\.push`), `"${p}" wird nie angezeigt`);
  });
  await t.test("die Gefahrenzone schuetzt das eigene Konto und verlangt die Adresse", () => {
    // Seit dem 03.11.2026 jedes Konto mit Admin-Zugang, also auch das eigene
    // (lib/rollen.ts, Wächter für Liste und Aktion: tests/adminRollen.test.mjs).
    assert.match(dashboard, /const loeschbar = zeilen\.filter\(\(z\) => !hatAdminZugang\(z\.role\)\)/);
    assert.match(dashboard, /<form action=\{deleteAthleteAction\}/);
    assert.match(dashboard, /name="confirmEmail"/);
  });
  await t.test("die Technik-Seite ist ueber das Dashboard erreichbar und fuehrt zurueck", () => {
    assert.match(dashboard, /href="\/admin\/technik"/);
    assert.match(technik, /href="\/admin"/);
  });
  await t.test("Links und Formulare der Technik-Seite bleiben auf der Technik-Seite", () => {
    // Beim Umzug gefunden: "alle Variablen anzeigen" fuehrte zurueck aufs Dashboard.
    assert.ok(!/pathname: "\/admin"[,\s}]/.test(technik), "ein Link mit pathname /admin fuehrt aufs Dashboard");
    assert.ok(!/[`"]\/admin\?/.test(technik), "ein Link /admin?… fuehrt aufs Dashboard");
    const actions = lies("../lib/adminActions.ts");
    for (const name of ["saveEngineSettingsAction", "resetEngineSettingsAction", "saveModelChoiceAction", "dryRunModelChoiceAction", "saveGlobalModelChoiceAction", "resetAllModelsAction"]) {
      const a = actions.indexOf(`export async function ${name}(`);
      const block = actions.slice(a, actions.indexOf("\n}\n", a));
      assert.ok(!/[`"]\/admin[?`"]/.test(block), `${name} leitet aufs Dashboard statt auf /admin/technik`);
      assert.match(block, /\/admin\/technik/);
    }
  });
  await t.test("was aufs Dashboard gezogen ist, steht auf Technik nicht doppelt", () => {
    for (const weg of ["setzeFreischaltungAction", "deleteAthleteAction", "erzeugeEinladungAction", 'titel="Installation gesamt"', 'titel="Runclubs"']) {
      assert.ok(!technik.includes(weg), `${weg} steht noch auf /admin/technik`);
    }
  });
});
