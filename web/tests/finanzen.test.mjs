// /admin/marketing/finanzen — alle Einnahmen und Kosten an einem Ort.
//
//   1. Die Rechnung (lib/finanzen.ts): Wiederholungen, Zeitraum, je Quelle eine
//      Buchung, Summen, Monate, Fixkosten, Abos, Eingabe, CSV.
//   2. Gegen die lokale Datenbank (lib/finanzenRepo.ts): echte Zeilen in ALLEN
//      Quellen — Stripe-Zahlungen, api_usage (Coach, Agent, WhatsApp),
//      Werbung, eigene Buchungen, Abos — und was die Seite daraus macht, auf
//      den Rappen nachgerechnet. Dazu die Schreibwege und die Ansicht,
//      gerendert mit diesen Zahlen (tests/finanzenRender.mjs).
//   3. Waechter: Rolle zuerst, Namen nie ins Marketing, Migration mit RLS.
//
// Die Testdaten liegen im Mai/Juni 2022 (jetzt = 15.06.2022), weit weg von
// allem, was andere Tests anlegen — und die Konten sind auf 2022 registriert,
// damit sie in keinem Marketing-Fenster als neue Registrierung zaehlen.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const F = await import("../lib/finanzen.ts");

const KURSE = { usdChf: 0.9, eurChf: 0.95 };

// ── 1. Die Rechnung ────────────────────────────────────────────────────────

test("termine: monatlich am selben Tag, am 31. gestartet faellt sie auf das Monatsende", () => {
  const p = { rhythmus: "monatlich", datum: "2022-01-31", bis: null };
  assert.deepEqual(F.termine(p, "2022-01-01", "2022-06-15"), ["2022-01-31", "2022-02-28", "2022-03-31", "2022-04-30", "2022-05-31"]);
  // Schaltjahr: der 29. Februar
  assert.deepEqual(F.termine(p, "2024-02-01", "2024-03-31"), ["2024-02-29", "2024-03-31"]);
  // Das Fenster schneidet vorne ab, ohne die Tage zu verschieben
  assert.deepEqual(F.termine(p, "2022-04-01", "2022-05-30"), ["2022-04-30"]);
});

test("termine: jaehrlich, 29.02. in einem Nicht-Schaltjahr am 28.02.", () => {
  assert.deepEqual(F.termine({ rhythmus: "jaehrlich", datum: "2020-02-29", bis: null }, "2020-01-01", "2023-12-31"), ["2020-02-29", "2021-02-28", "2022-02-28", "2023-02-28"]);
});

test("termine: ein Enddatum beendet die Wiederholung, eine einmalige faellt genau einmal", () => {
  assert.deepEqual(F.termine({ rhythmus: "monatlich", datum: "2022-02-10", bis: "2022-04-10" }, "2022-01-01", "2022-12-31"), ["2022-02-10", "2022-03-10", "2022-04-10"]);
  assert.deepEqual(F.termine({ rhythmus: "monatlich", datum: "2022-02-10", bis: "2022-04-09" }, "2022-01-01", "2022-12-31"), ["2022-02-10", "2022-03-10"]);
  assert.deepEqual(F.termine({ rhythmus: "einmalig", datum: "2022-05-25", bis: null }, "2022-05-01", "2022-05-31"), ["2022-05-25"]);
  assert.deepEqual(F.termine({ rhythmus: "einmalig", datum: "2022-05-25", bis: null }, "2022-06-01", "2022-06-30"), []);
  assert.deepEqual(F.termine({ rhythmus: "monatlich", datum: "2022-07-01", bis: null }, "2022-01-01", "2022-06-30"), [], "beginnt erst nach dem Fenster");
});

test("zeitraumAus: Monat, Jahr, seit Beginn — und nie in der Zukunft", () => {
  const heute = "2022-06-15";
  assert.deepEqual(F.zeitraumAus("2022-05", heute, null), { schluessel: "2022-05", art: "monat", von: "2022-05-01", bis: "2022-05-31", titel: "Mai 2022", laufend: false });
  assert.deepEqual(F.zeitraumAus("2022-06", heute, null), { schluessel: "2022-06", art: "monat", von: "2022-06-01", bis: "2022-06-15", titel: "Juni 2022", laufend: true });
  assert.deepEqual(F.zeitraumAus("2022", heute, null), { schluessel: "2022", art: "jahr", von: "2022-01-01", bis: "2022-06-15", titel: "Jahr 2022", laufend: true });
  assert.deepEqual(F.zeitraumAus("2021", heute, null), { schluessel: "2021", art: "jahr", von: "2021-01-01", bis: "2021-12-31", titel: "Jahr 2021", laufend: false });
  assert.deepEqual(F.zeitraumAus("alles", heute, "2021-05-20"), { schluessel: "alles", art: "alles", von: "2021-05-20", bis: heute, titel: "Seit Beginn", laufend: true });
  for (const unsinn of ["2022-07", "2023", "2022-13", "abc", "", undefined, null, "1999", "2022-5"]) {
    assert.equal(F.zeitraumAus(unsinn, heute, null).schluessel, "2022-06", `"${unsinn}" → laufender Monat`);
  }
});

const zahlung = (z) => ({ id: "in_1", datum: "2022-05-03", name: "Anna", art: "erst", plan: "monat", betragRappen: 3900, waehrung: "chf", kanal: "instagram", ...z });

test("Stripe: jede Zahlung einzeln mit Namen, eine Erstattung mindert die Einnahmen", () => {
  const b = F.buchungenAusZahlungen(
    [
      zahlung({}),
      zahlung({ id: "erstattung:ch_1", art: "erstattung", betragRappen: -3900, datum: "2022-05-20" }),
      zahlung({ id: "in_2", name: null, art: "verlaengerung", kanal: "unbekannt" }),
    ],
    KURSE,
  );
  assert.equal(b.length, 3);
  assert.equal(b[0].name, "Abo · Anna");
  assert.equal(b[0].details, "erstes Abo · Monatsabo · kam über Instagram");
  assert.equal(b[0].kategorie, "abo");
  assert.equal(b[0].rappen, 3900);
  assert.equal(F.wirkung(b[0]), 3900);
  assert.equal(b[1].name, "Erstattung · Anna");
  assert.equal(b[1].kategorie, "erstattung");
  assert.equal(b[1].richtung, "einnahme", "eine Erstattung ist eine negative Einnahme, keine Kosten");
  assert.equal(F.wirkung(b[1]), -3900);
  assert.equal(b[2].name, "Abo · Gelöschtes Konto");
  assert.equal(b[2].details, "Verlängerung · Monatsabo", "ohne „kam über Unbekannt“");
});

test("Stripe-Gebuehren: je Monat, mit der Regel des Rohertrags, ohne Erstattungen", async () => {
  const { stripeGebuehrRappen } = await import("../lib/marketing/kennzahlen.ts");
  const g = F.stripeGebuehren(
    [
      zahlung({}),
      zahlung({ id: "in_3", betragRappen: 39900, plan: "jahr", datum: "2022-05-09" }),
      zahlung({ id: "erstattung:ch_1", art: "erstattung", betragRappen: -3900, datum: "2022-05-20" }),
      zahlung({ id: "in_4", datum: "2022-06-01" }),
    ],
    KURSE,
  );
  assert.equal(g.length, 2);
  const mai = g.find((x) => x.schluessel === "stripe-gebuehr:2022-05");
  assert.equal(mai.rappen, stripeGebuehrRappen(3900) + stripeGebuehrRappen(39900));
  assert.equal(mai.rappen, 143 + 1187, "2.9 % + 30 Rappen");
  assert.equal(mai.datum, "2022-05-09", "datiert auf die letzte Zahlung des Monats");
  assert.equal(mai.geschaetzt, true);
  assert.equal(mai.richtung, "ausgabe");
  assert.match(mai.details, /^2 Zahlungen · je 2\.9 % \+ 0\.30 CHF$/, "„geschätzt“ steht schon in der Kategorie");
});

test("Verbrauch: Dollar zum Kurs, je Konto bzw. Rolle, Null-Betraege fallen weg", () => {
  const b = F.buchungenAusVerbrauch(
    [
      { monat: "2022-05", art: "modelle", wer: "u1", name: "Anna", usd: 0.8, aufrufe: 2, letzterTag: "2022-05-31" },
      { monat: "2022-05", art: "agenten", wer: "cmo", name: "CMO", usd: 1, aufrufe: 1, letzterTag: "2022-05-15" },
      { monat: "2022-05", art: "whatsapp", wer: "alle", name: "alle Konten", usd: 0.08, aufrufe: 2, letzterTag: "2022-05-17" },
      { monat: "2022-05", art: "modelle", wer: "u2", name: "Bruno", usd: 0.001, aufrufe: 1, letzterTag: "2022-05-02" },
    ],
    KURSE,
  );
  assert.deepEqual(
    b.map((x) => [x.name, x.rappen, x.original?.betrag, x.datum, x.details]),
    [
      ["KI-Modelle · Anna", 72, 80, "2022-05-31", "Mai 2022 · 2 Aufrufe"],
      ["Marketing-Agent · CMO", 90, 100, "2022-05-15", "Mai 2022 · 1 Aufruf"],
      ["WhatsApp-Vorlagen", 7, 8, "2022-05-17", "Mai 2022 · 2 Vorlagen"],
    ],
  );
});

test("Werbung: je Monat und Kampagne zusammengefasst, von Hand bleibt einzeln", () => {
  const b = F.buchungenAusWerbung([
    { datum: "2022-05-02", plattform: "google", kampagneId: "g1", kampagneName: "Frühling", kostenRappen: 1000, klicks: 10 },
    { datum: "2022-05-09", plattform: "google", kampagneId: "g1", kampagneName: "Frühling", kostenRappen: 500, klicks: 5 },
    { datum: "2022-06-01", plattform: "google", kampagneId: "g1", kampagneName: "Frühling", kostenRappen: 300, klicks: 1 },
    { datum: "2022-05-12", plattform: "manuell", kampagneId: "manuell-1", kampagneName: "Creator Lea", kostenRappen: 2000, klicks: 0 },
    { datum: "2022-05-13", plattform: "meta", kampagneId: "m1", kampagneName: null, kostenRappen: 0, klicks: 0 },
  ]);
  assert.deepEqual(
    b.map((x) => [x.name, x.rappen, x.datum]).sort(),
    [
      ["Google Ads · Frühling", 1500, "2022-05-09"],
      ["Google Ads · Frühling", 300, "2022-06-01"],
      ["Werbung von Hand · Creator Lea", 2000, "2022-05-12"],
    ].sort(),
  );
  assert.equal(b.find((x) => x.rappen === 1500).details, "Mai 2022 · 15 Klicks");
});

const posten = (p) => ({ id: "p1", richtung: "ausgabe", name: "Vercel Pro", kategorie: "hosting", betragRappen: 2000, waehrung: "usd", rhythmus: "monatlich", datum: "2022-01-31", bis: null, notiz: null, ...p });

test("eigene Buchungen: ausgerollt, umgerechnet, Originalbetrag bleibt sichtbar", () => {
  const b = F.buchungenAusEigenen(
    [posten({ notiz: "Firmenkarte" }), posten({ id: "p2", name: "Flyer", kategorie: "marketing", betragRappen: 12000, waehrung: "eur", rhythmus: "einmalig", datum: "2022-05-25" })],
    "2022-05-01",
    "2022-05-31",
    KURSE,
  );
  assert.deepEqual(
    b.map((x) => [x.schluessel, x.name, x.datum, x.rappen, x.original, x.details, x.eigeneId]),
    [
      ["eigen:p1:2022-05-31", "Vercel Pro", "2022-05-31", 1800, { betrag: 2000, waehrung: "usd" }, "monatlich · Firmenkarte", "p1"],
      ["eigen:p2:2022-05-25", "Flyer", "2022-05-25", 11400, { betrag: 12000, waehrung: "eur" }, null, "p2"],
    ],
  );
  // Unbekannte Kategorie aus der Datenbank faellt auf "Sonstige …" der Richtung
  const fremd = F.buchungenAusEigenen([posten({ kategorie: "gibts-nicht", richtung: "einnahme", waehrung: "chf", rhythmus: "einmalig", datum: "2022-05-02" })], "2022-05-01", "2022-05-31", KURSE);
  assert.equal(fremd[0].kategorie, "einnahme-sonstige");
});

test("alleBuchungen, summen, monatsUebersicht: dieselben Buchungen, neueste zuerst", () => {
  const roh = {
    zahlungen: [zahlung({}), zahlung({ id: "erstattung:ch_1", art: "erstattung", betragRappen: -3900, datum: "2022-05-20" }), zahlung({ id: "in_5", datum: "2022-04-10" })],
    verbrauch: [{ monat: "2022-05", art: "modelle", wer: "u1", name: "Anna", usd: 0.8, aufrufe: 2, letzterTag: "2022-05-31" }],
    werbung: [],
    eigene: [posten({}), posten({ id: "p3", richtung: "einnahme", name: "Sponsoring", kategorie: "partner", betragRappen: 50000, waehrung: "chf", rhythmus: "einmalig", datum: "2022-05-28" })],
  };
  const b = F.alleBuchungen(roh, KURSE, "2022-05-01", "2022-05-31");
  assert.deepEqual(
    b.map((x) => [x.datum, x.name]),
    [
      ["2022-05-31", "KI-Modelle · Anna"],
      ["2022-05-31", "Vercel Pro"],
      ["2022-05-28", "Sponsoring"],
      ["2022-05-20", "Erstattung · Anna"],
      ["2022-05-03", "Abo · Anna"],
      ["2022-05-03", "Stripe-Gebühren Mai 2022"],
    ],
    "nichts aus dem April, Einnahmen vor Ausgaben am selben Tag",
  );
  const s = F.summen(b);
  assert.equal(s.einnahmenRappen, 50000 + 3900 - 3900);
  assert.equal(s.kostenRappen, 72 + 1800 + 143);
  assert.equal(s.ergebnisRappen, 50000 - 2015);
  assert.equal(s.zahlungen, 1);
  assert.equal(s.erstattungen, 1);
  assert.deepEqual(
    s.kategorien.map((k) => [k.kategorie, k.richtung, k.rappen, k.anzahl]),
    [
      ["partner", "einnahme", 50000, 1],
      ["abo", "einnahme", 3900, 1],
      ["erstattung", "einnahme", -3900, 1],
      ["hosting", "ausgabe", 1800, 1],
      ["stripe-gebuehr", "ausgabe", 143, 1],
      ["modelle", "ausgabe", 72, 1],
    ],
  );
  const alle = F.alleBuchungen(roh, KURSE, "2022-04-01", "2022-06-15");
  const m = F.monatsUebersicht(alle, ["2022-04", "2022-05", "2022-06"], "2022-06-15");
  assert.deepEqual(
    m.map((z) => [z.monat, z.einnahmenRappen, z.kostenRappen, z.ergebnisRappen, z.laufend]),
    [
      ["2022-04", 3900, 143 + 1800, 3900 - 1943, false],
      ["2022-05", 50000, 2015, 50000 - 2015, false],
      ["2022-06", 0, 0, 0, true],
    ],
  );
});

test("laufende Fixkosten: monatlich voll, jaehrlich ein Zwoelftel, nur was heute laeuft", () => {
  const f = F.laufendeFixkosten(
    [
      posten({}),
      posten({ id: "d", name: "Domain", kategorie: "software", betragRappen: 3000, waehrung: "chf", rhythmus: "jaehrlich", datum: "2021-05-20" }),
      posten({ id: "s", name: "Supabase", betragRappen: 2500, datum: "2022-02-10", bis: "2022-04-10" }),
      posten({ id: "z", name: "Zukunft", waehrung: "chf", datum: "2022-07-01" }),
      posten({ id: "e", name: "Flyer", waehrung: "chf", rhythmus: "einmalig", datum: "2022-05-25" }),
      posten({ id: "i", name: "Sponsor", richtung: "einnahme", kategorie: "partner", waehrung: "chf" }),
    ],
    "2022-06-15",
    KURSE,
  );
  assert.deepEqual(f, { rappenJeMonat: 1800 + 250, posten: 2 });
});

test("laufende Abos: nach Listenpreis, gekuendigte und Probezeiten zaehlen nicht", () => {
  const a = F.laufendeAbos([
    { status: "active", plan: "monat", kuendigt: false, aktiv: true },
    { status: "active", plan: "jahr", kuendigt: false, aktiv: true },
    { status: "past_due", plan: "monat", kuendigt: false, aktiv: true },
    { status: "active", plan: "monat", kuendigt: true, aktiv: true },
    { status: "trialing", plan: "monat", kuendigt: false, aktiv: true },
    { status: "canceled", plan: "monat", kuendigt: false, aktiv: false },
  ]);
  assert.deepEqual(a, { anzahl: 3, gekuendigt: 1, rappenJeMonat: 3900 + 3325 + 3900 });
});

test("betragAusText: Schweizer Schreibweisen, nichts Negatives, hoechstens Rappen", () => {
  assert.equal(F.betragAusText("20"), 2000);
  assert.equal(F.betragAusText("19.90"), 1990);
  assert.equal(F.betragAusText("19,9"), 1990);
  assert.equal(F.betragAusText("1'234.50"), 123450);
  assert.equal(F.betragAusText(" 1 234.5 "), 123450);
  for (const falsch of ["", "0", "0.00", "-5", "abc", "1.234", "1e3", "12.345", "."]) assert.equal(F.betragAusText(falsch), null, falsch);
});

test("pruefeEigeneEingabe: die Richtung kommt aus der Kategorie, automatische Kategorien sind gesperrt", () => {
  const gut = { name: "  Vercel   Pro ", kategorie: "hosting", betrag: "20", waehrung: "usd", rhythmus: "monatlich", datum: "2022-01-31", bis: "", notiz: "" };
  const r = F.pruefeEigeneEingabe(gut, "2022-06-15");
  assert.deepEqual(r, {
    ok: true,
    posten: { richtung: "ausgabe", name: "Vercel Pro", kategorie: "hosting", betragRappen: 2000, waehrung: "usd", rhythmus: "monatlich", datum: "2022-01-31", bis: null, notiz: null },
  });
  assert.equal(F.pruefeEigeneEingabe({ ...gut, kategorie: "partner" }, "2022-06-15").posten.richtung, "einnahme");
  assert.equal(F.pruefeEigeneEingabe({ ...gut, rhythmus: "einmalig", bis: "2022-12-31" }, "2022-06-15").posten.bis, null, "einmalig hat kein Ende");
  assert.equal(F.pruefeEigeneEingabe({ ...gut, bis: "2022-12-31" }, "2022-06-15").posten.bis, "2022-12-31");
  const fehler = (aenderung) => {
    const x = F.pruefeEigeneEingabe({ ...gut, ...aenderung }, "2022-06-15");
    assert.equal(x.ok, false, JSON.stringify(aenderung));
    return x.fehler;
  };
  assert.match(fehler({ name: "   " }), /Namen/);
  assert.match(fehler({ name: "x".repeat(121) }), /zu lang/);
  for (const auto of ["abo", "erstattung", "stripe-gebuehr", "modelle", "agenten", "whatsapp", "werbung", "toString", ""]) assert.match(fehler({ kategorie: auto }), /Kategorie/, auto);
  assert.match(fehler({ betrag: "-20" }), /positive Zahl/);
  assert.match(fehler({ betrag: "100000.01" }), /unplausibel/);
  assert.match(fehler({ waehrung: "gbp" }), /Währung/);
  assert.match(fehler({ rhythmus: "woechentlich" }), /Rhythmus/);
  assert.match(fehler({ datum: "2022-02-30" }), /Datum/);
  assert.match(fehler({ datum: "2019-12-31" }), /ausserhalb/);
  assert.match(fehler({ datum: "2023-06-16" }), /ausserhalb/, "mehr als ein Jahr voraus");
  assert.equal(F.pruefeEigeneEingabe({ ...gut, datum: "2023-06-15" }, "2022-06-15").ok, true, "genau ein Jahr voraus geht");
  assert.match(fehler({ bis: "2022-01-30" }), /vor dem ersten Datum/);
  assert.match(fehler({ bis: "2022-13-01" }), /Enddatum/);
  assert.match(fehler({ notiz: "x".repeat(301) }), /Notiz/);
});

test("Darstellung: Vorzeichen nach Wirkung, Tausender mit Apostroph", () => {
  assert.equal(F.chfMitVorzeichen(3900), "+39.00 CHF");
  assert.equal(F.chfMitVorzeichen(-1740), "−17.40 CHF");
  assert.equal(F.chfMitVorzeichen(0), "0.00 CHF");
  assert.equal(F.chfMitVorzeichen(-12345678), "−123'456.78 CHF");
  assert.equal(F.originalText({ betrag: 2000, waehrung: "usd" }), "20.00 USD");
  assert.equal(F.zahlText(123456), "1'234.56");
  assert.equal(F.zahlText(7433, true), "+74.33");
  assert.equal(F.zahlText(-14291, true), "−142.91");
  assert.equal(F.zahlText(-14291), "−142.91", "ein Minus steht immer da");
  assert.equal(F.zahlText(0, true), "0.00");
  assert.equal(F.monatTitel("2022-03"), "März 2022");
  assert.equal(F.monatKurz("2022-03"), "Mär 2022");
  assert.deepEqual(F.letzteMonate("2022-02-15", 3), ["2021-12", "2022-01", "2022-02"]);
  assert.equal(F.datumText("2022-05-03"), "03.05.2022");
});

test("CSV: Semikolon, BOM, aeltestes zuerst, Vorzeichen nach Wirkung — und keine Formeln aus Namen", () => {
  const b = [
    ...F.buchungenAusZahlungen([zahlung({ name: '=HYPERLINK("http://x","klick")' }), zahlung({ id: "erstattung:ch_1", art: "erstattung", betragRappen: -3900, datum: "2022-05-20", name: "Anna" })], KURSE),
    ...F.buchungenAusEigenen([posten({})], "2022-05-01", "2022-05-31", KURSE),
  ];
  const csv = F.alsCsv(b);
  assert.ok(csv.startsWith("\uFEFF"), "BOM, sonst zeigt Excel die Umlaute falsch");
  const zeilen = csv.slice(1).trimEnd().split("\r\n");
  assert.equal(zeilen[0], "Datum;Art;Kategorie;Name;Details;Betrag CHF;Originalbetrag;Währung;Quelle;Geschätzt");
  assert.equal(zeilen.length, 4);
  assert.equal(zeilen[1], `2022-05-03;Einnahme;"Abos (Stripe)";"Abo · =HYPERLINK(""http://x"",""klick"")";"erstes Abo · Monatsabo · kam über Instagram";39.00;;CHF;Stripe;`);
  assert.equal(zeilen[2], `2022-05-20;Einnahme;"Erstattungen";"Erstattung · Anna";"Erstattung · Monatsabo · kam über Instagram";-39.00;;CHF;Stripe;`);
  assert.equal(zeilen[3], `2022-05-31;Ausgabe;"Hosting & Datenbank";"Vercel Pro";"monatlich";-18.00;-20.00;USD;eigene Buchung;`);
  // Steht die Formel am ANFANG der Zelle, bekommt sie ein Hochkomma
  assert.equal(F.csvZelle('=SUMME(A1)'), `"'=SUMME(A1)"`);
  assert.equal(F.csvZelle("+41 79"), `"'+41 79"`);
  assert.equal(F.csvZelle("-x"), `"'-x"`);
  assert.equal(F.csvZelle("@x"), `"'@x"`);
  assert.equal(F.csvZelle("zwei\nZeilen"), `"zwei Zeilen"`);
  assert.equal(F.csvZelle(null), `""`);
});

// ── 2. Gegen die lokale Datenbank ──────────────────────────────────────────

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");
const DB_TEST = { skip: LOKAL ? false : "keine lokale DATABASE_URL" };

const MARKER = `FIN${randomUUID().slice(0, 8)}`;
const JETZT = new Date("2022-06-15T10:00:00Z");
const ids = { anna: randomUUID(), bruno: randomUUID(), cleo: randomUUID() };
const NAMEN = { anna: `Anna ${MARKER}`, bruno: `=HYPERLINK("x") ${MARKER}`, cleo: `Cleo ${MARKER}` };
let db, S, R, dz, sperreFrei, altEinst;

before(async () => {
  if (!LOKAL) return;
  ({ db } = await import("../db/index.ts"));
  S = await import("../db/schema.ts");
  R = await import("../lib/finanzenRepo.ts");
  dz = await import("drizzle-orm");
  const E = await import("../lib/marketing/einstellungen.ts");
  const { marketingExklusiv } = await import("./marketingSperre.mjs");
  // Die Kurse stehen in den Marketing-Einstellungen — fuer die Rechnung hier
  // fest 0.90 und 0.95, danach wieder wie vorher (dieselbe Sperre wie die
  // anderen Tests, die diese Zeile umstellen).
  sperreFrei = await marketingExklusiv();
  [altEinst] = await db.select().from(S.engineSettings).where(dz.eq(S.engineSettings.id, E.MARKETING_SETTINGS_ID));
  await E.speichereEinstellungen({ ...(await E.ladeEinstellungen()), ...KURSE }, null);
  await aufraeumen();

  const reg = new Date("2022-01-01T08:00:00Z");
  await db.insert(S.users).values([
    { id: ids.anna, email: `anna-${MARKER.toLowerCase()}@test.local`, name: NAMEN.anna, createdAt: reg },
    { id: ids.bruno, email: `bruno-${MARKER.toLowerCase()}@test.local`, name: NAMEN.bruno, createdAt: reg },
    { id: ids.cleo, email: `cleo-${MARKER.toLowerCase()}@test.local`, name: NAMEN.cleo, createdAt: reg },
  ]);
  await db.insert(S.athleteProfiles).values([
    { userId: ids.anna, aboStatus: "active", aboPlan: "monat", aboBis: new Date("2022-07-01T00:00:00Z") },
    { userId: ids.bruno, aboStatus: "active", aboPlan: "jahr", aboBis: new Date("2023-06-01T00:00:00Z") },
    { userId: ids.cleo, aboStatus: "active", aboPlan: "monat", aboBis: new Date("2022-07-01T00:00:00Z"), aboKuendigt: true },
  ]);
  const zahl = (id, zahlerId, art, plan, betrag, am) => ({ id: `${id}_${MARKER}`, zahlerId, kanal: "instagram", art, plan, betragRappen: betrag, bezahltAm: new Date(am), registriertAm: reg });
  await db.insert(S.marketingZahlungen).values([
    zahl("in_anna", ids.anna, "erst", "monat", 3900, "2022-05-03T08:00:00Z"),
    // 22:30 UTC am 31.05. ist in Zuerich schon der 1. Juni
    zahl("in_bruno", ids.bruno, "erst", "jahr", 39900, "2022-05-31T22:30:00Z"),
    zahl("erstattung:ch_anna", ids.anna, "erstattung", "monat", -3900, "2022-05-20T09:00:00Z"),
    // Konto geloescht: die Zahlung bleibt als Buchfuehrung ohne Person
    zahl("in_weg", null, "verlaengerung", "monat", 3900, "2022-04-10T09:00:00Z"),
  ]);
  const nutzung = (userId, label, usd, am) => ({ userId, label, model: "test", costUsd: usd, createdAt: new Date(am) });
  await db.insert(S.apiUsage).values([
    nutzung(ids.anna, "chat", 0.5, "2022-05-10T12:00:00Z"),
    // 21:30 UTC am 31.05. = 23:30 in Zuerich: noch Mai
    nutzung(ids.anna, "plan", 0.3, "2022-05-31T21:30:00Z"),
    // 22:30 UTC am 31.05. = 00:30 am 1. Juni in Zuerich: schon Juni
    nutzung(ids.anna, "chat", 0.2, "2022-05-31T22:30:00Z"),
    nutzung(ids.cleo, "marketing:cmo", 1, "2022-05-15T09:00:00Z"),
    nutzung(ids.bruno, "whatsapp_vorlage", 0.04, "2022-05-16T09:00:00Z"),
    nutzung(ids.bruno, "whatsapp_vorlage", 0.04, "2022-05-17T09:00:00Z"),
  ]);
  await db.insert(S.marketingKosten).values([
    { datum: "2022-05-02", plattform: "google", kampagneId: `${MARKER}-g`, kampagneName: "Frühling", kostenRappen: 1000, klicks: 10 },
    { datum: "2022-05-09", plattform: "google", kampagneId: `${MARKER}-g`, kampagneName: "Frühling", kostenRappen: 500, klicks: 5 },
    { datum: "2022-05-12", plattform: "manuell", kampagneId: `manuell-${MARKER}`, kampagneName: "Creator Lea", kostenRappen: 2000 },
  ]);
  const eigen = (p) => ({ richtung: "ausgabe", kategorie: "hosting", waehrung: "chf", rhythmus: "monatlich", bis: null, notiz: null, ...p });
  await db.insert(S.finanzBuchungen).values([
    eigen({ name: `Vercel ${MARKER}`, betragRappen: 2000, waehrung: "usd", datum: "2022-01-31" }),
    eigen({ name: `Domain ${MARKER}`, kategorie: "software", betragRappen: 3000, rhythmus: "jaehrlich", datum: "2021-05-20" }),
    eigen({ name: `Flyer ${MARKER}`, kategorie: "marketing", betragRappen: 12000, waehrung: "eur", rhythmus: "einmalig", datum: "2022-05-25" }),
    eigen({ name: `Sponsoring ${MARKER}`, richtung: "einnahme", kategorie: "partner", betragRappen: 50000, rhythmus: "einmalig", datum: "2022-05-28" }),
    eigen({ name: `Supabase ${MARKER}`, betragRappen: 2500, waehrung: "usd", datum: "2022-02-10", bis: "2022-04-10" }),
  ]);
});

async function aufraeumen() {
  await db.delete(S.marketingZahlungen).where(dz.like(S.marketingZahlungen.id, `%_${MARKER}`));
  await db.delete(S.marketingKosten).where(dz.like(S.marketingKosten.kampagneId, `%${MARKER}%`));
  await db.delete(S.finanzBuchungen).where(dz.like(S.finanzBuchungen.name, `%${MARKER}%`));
  // api_usage und athlete_profiles gehen mit den Konten (cascade)
  await db.delete(S.users).where(dz.inArray(S.users.id, Object.values(ids)));
}

after(async () => {
  if (!LOKAL) return;
  try {
    await aufraeumen();
    const E = await import("../lib/marketing/einstellungen.ts");
    await db.delete(S.engineSettings).where(dz.eq(S.engineSettings.id, E.MARKETING_SETTINGS_ID));
    if (altEinst) await db.insert(S.engineSettings).values(altEinst);
  } finally {
    await sperreFrei?.();
  }
});

const KOSTEN_MAI = {
  stripe: 143, // 2.9 % von 39.00 + 0.30
  modelle: 72, // 0.80 $ × 0.90
  agenten: 90, // 1.00 $ × 0.90
  whatsapp: 7, // 0.08 $ × 0.90
  google: 1500,
  vonHand: 2000,
  vercel: 1800, // 20 $ × 0.90
  domain: 3000,
  flyer: 11400, // 120 € × 0.95
};
const SUMME_KOSTEN_MAI = Object.values(KOSTEN_MAI).reduce((a, b) => a + b, 0);

test("Datenbank: der Mai 2022 auf den Rappen — jede Quelle mit Name, Datum und Betrag", DB_TEST, async () => {
  const lage = await R.ladeFinanzen({ zeitraum: "2022-05", jetzt: JETZT });
  assert.equal(lage.heute, "2022-06-15");
  assert.deepEqual(lage.kurse, KURSE);
  assert.equal(lage.eigeneFehlt, false);
  assert.equal(lage.zeitraum.titel, "Mai 2022");
  const zeile = (name) => {
    const b = lage.buchungen.find((x) => x.name === name);
    assert.ok(b, `„${name}“ fehlt im Journal: ${lage.buchungen.map((x) => x.name).join(" | ")}`);
    return [b.datum, F.wirkung(b), b.kategorie];
  };
  assert.deepEqual(zeile(`Abo · ${NAMEN.anna}`), ["2022-05-03", 3900, "abo"]);
  assert.deepEqual(zeile(`Erstattung · ${NAMEN.anna}`), ["2022-05-20", -3900, "erstattung"]);
  assert.deepEqual(zeile("Stripe-Gebühren Mai 2022"), ["2022-05-03", -KOSTEN_MAI.stripe, "stripe-gebuehr"]);
  assert.deepEqual(zeile(`KI-Modelle · ${NAMEN.anna}`), ["2022-05-31", -KOSTEN_MAI.modelle, "modelle"]);
  assert.deepEqual(zeile("Marketing-Agent · CMO"), ["2022-05-15", -KOSTEN_MAI.agenten, "agenten"]);
  assert.deepEqual(zeile("WhatsApp-Vorlagen"), ["2022-05-17", -KOSTEN_MAI.whatsapp, "whatsapp"]);
  assert.deepEqual(zeile("Google Ads · Frühling"), ["2022-05-09", -KOSTEN_MAI.google, "werbung"]);
  assert.deepEqual(zeile("Werbung von Hand · Creator Lea"), ["2022-05-12", -KOSTEN_MAI.vonHand, "werbung"]);
  assert.deepEqual(zeile(`Vercel ${MARKER}`), ["2022-05-31", -KOSTEN_MAI.vercel, "hosting"]);
  assert.deepEqual(zeile(`Domain ${MARKER}`), ["2022-05-20", -KOSTEN_MAI.domain, "software"]);
  assert.deepEqual(zeile(`Flyer ${MARKER}`), ["2022-05-25", -KOSTEN_MAI.flyer, "marketing"]);
  assert.deepEqual(zeile(`Sponsoring ${MARKER}`), ["2022-05-28", 50000, "partner"]);
  assert.equal(lage.buchungen.length, 12, "nichts doppelt, nichts aus April oder Juni (Bruno zahlte nach Zuercher Zeit am 1. Juni)");
  assert.equal(lage.summen.einnahmenRappen, 50000);
  assert.equal(lage.summen.kostenRappen, SUMME_KOSTEN_MAI);
  assert.equal(lage.summen.ergebnisRappen, 50000 - SUMME_KOSTEN_MAI);
});

test("Datenbank: Juni (laufend), April (geloeschtes Konto), Jahr und seit Beginn", DB_TEST, async () => {
  const juni = await R.ladeFinanzen({ zeitraum: "2022-06", jetzt: JETZT });
  assert.equal(juni.zeitraum.laufend, true);
  assert.deepEqual(
    juni.buchungen.map((b) => [b.datum, b.name, F.wirkung(b)]),
    [
      ["2022-06-01", `Abo · ${NAMEN.bruno}`, 39900],
      ["2022-06-01", `KI-Modelle · ${NAMEN.anna}`, -18],
      ["2022-06-01", "Stripe-Gebühren Juni 2022", -1187],
    ],
    "Vercel am 30.06. liegt nach heute und steht noch nicht im Journal",
  );
  const april = await R.ladeFinanzen({ zeitraum: "2022-04", jetzt: JETZT });
  assert.deepEqual(
    april.buchungen.map((b) => [b.datum, b.name, F.wirkung(b)]),
    [
      ["2022-04-30", `Vercel ${MARKER}`, -1800],
      ["2022-04-10", "Abo · Gelöschtes Konto", 3900],
      ["2022-04-10", "Stripe-Gebühren April 2022", -143],
      ["2022-04-10", `Supabase ${MARKER}`, -2250],
    ],
  );
  const jahr = await R.ladeFinanzen({ zeitraum: "2022", jetzt: JETZT });
  const kostenJahr = 1800 + (1800 + 2250) + (1800 + 2250) + (1800 + 2250 + 143) + SUMME_KOSTEN_MAI + (1187 + 18);
  assert.equal(jahr.summen.einnahmenRappen, 3900 + 50000 + 39900);
  assert.equal(jahr.summen.kostenRappen, kostenJahr);
  const alles = await R.ladeFinanzen({ zeitraum: "alles", jetzt: JETZT });
  assert.equal(alles.zeitraum.von, "2021-05-20", "seit der ersten Buchung (Domain)");
  assert.equal(alles.summen.kostenRappen, kostenJahr + 3000, "dazu die Domain im Mai 2021");
  assert.deepEqual(alles.jahre, ["2022", "2021"]);
});

test("Datenbank: zwoelf Monate, Fixkosten und Abos aus denselben Zeilen", DB_TEST, async () => {
  const lage = await R.ladeFinanzen({ zeitraum: "2022-05", jetzt: JETZT });
  assert.equal(lage.monate.length, 12);
  assert.equal(lage.monate[0].monat, "2021-07");
  const m = Object.fromEntries(lage.monate.map((z) => [z.monat, [z.einnahmenRappen, z.kostenRappen]]));
  assert.deepEqual(m["2022-06"], [39900, 1205]);
  assert.deepEqual(m["2022-05"], [50000, SUMME_KOSTEN_MAI]);
  assert.deepEqual(m["2022-04"], [3900, 4193]);
  assert.deepEqual(m["2022-01"], [0, 1800]);
  assert.deepEqual(m["2021-12"], [0, 0]);
  assert.equal(lage.monate.filter((z) => z.laufend).map((z) => z.monat).join(), "2022-06");
  assert.deepEqual(lage.fixkosten, { rappenJeMonat: 1800 + 250, posten: 2 }, "Vercel voll, Domain ein Zwoelftel, Supabase beendet");
  // Abos: andere Tests legen eigene an — hier nur, dass unsere mitzaehlen
  assert.ok(lage.abos.anzahl >= 2 && lage.abos.gekuendigt >= 1 && lage.abos.rappenJeMonat >= 3900 + 3325, JSON.stringify(lage.abos));
});

test("Datenbank: anlegen, beenden, loeschen — und die fehlende Tabelle als Zustand", DB_TEST, async () => {
  const id = await R.legeEigeneBuchungAn({ richtung: "ausgabe", name: `Resend ${MARKER}`, kategorie: "software", betragRappen: 2000, waehrung: "usd", rhythmus: "monatlich", datum: "2022-03-05", bis: null, notiz: "Test" });
  const vorher = await R.ladeFinanzen({ zeitraum: "2022-06", jetzt: JETZT });
  assert.ok(vorher.buchungen.some((b) => b.eigeneId === id && b.datum === "2022-06-05"), "faellt am 5. Juni");
  assert.equal(await R.beendeEigeneBuchung(id, "2022-05-31"), `Resend ${MARKER}`);
  const nachher = await R.ladeFinanzen({ zeitraum: "2022", jetzt: JETZT });
  assert.deepEqual(
    nachher.buchungen.filter((b) => b.eigeneId === id).map((b) => b.datum),
    ["2022-05-05", "2022-04-05", "2022-03-05"],
    "die Monate davor bleiben, der Juni faellt weg",
  );
  assert.equal(await R.beendeEigeneBuchung(id, "2022-08-31"), null, "ein Ende wird nie nach hinten geschoben");
  assert.equal(await R.beendeEigeneBuchung(id, "2022-04-30"), `Resend ${MARKER}`, "nach vorne schon");
  const gekuerzt = await R.ladeFinanzen({ zeitraum: "2022", jetzt: JETZT });
  assert.deepEqual(gekuerzt.buchungen.filter((b) => b.eigeneId === id).map((b) => b.datum), ["2022-04-05", "2022-03-05"]);
  await assert.rejects(R.beendeEigeneBuchung(id, "2022-03-01"), "vor dem ersten Datum verweigert die Datenbank");
  const einmal = await R.legeEigeneBuchungAn({ richtung: "einnahme", name: `Bar ${MARKER}`, kategorie: "verkauf", betragRappen: 3900, waehrung: "chf", rhythmus: "einmalig", datum: "2022-06-02", bis: null, notiz: null });
  assert.equal(await R.beendeEigeneBuchung(einmal, "2022-06-10"), null, "eine einmalige hat kein Ende");
  assert.equal(await R.loescheEigeneBuchung(id), `Resend ${MARKER}`);
  assert.equal(await R.loescheEigeneBuchung(id), null);
  assert.equal(await R.loescheEigeneBuchung(einmal), `Bar ${MARKER}`);
  // Der Riegel der Datenbank haelt, auch wenn der Code ihn verfehlte
  await assert.rejects(db.insert(S.finanzBuchungen).values({ richtung: "ausgabe", name: `Null ${MARKER}`, kategorie: "software", betragRappen: 0, datum: "2022-06-01" }));
  await assert.rejects(db.insert(S.finanzBuchungen).values({ richtung: "beides", name: `Falsch ${MARKER}`, kategorie: "software", betragRappen: 1, datum: "2022-06-01" }));
  // Fehlt die Tabelle (Migration nicht angewendet), erkennt istFehlendeTabelle das — und nur das
  const fehlt = await db.execute(dz.sql`select 1 from finanz_buchungen_gibt_es_nicht`).catch((e) => e);
  assert.equal(R.istFehlendeTabelle(fehlt), true);
  const anderer = await db.insert(S.finanzBuchungen).values({ richtung: "ausgabe", name: `Null ${MARKER}`, kategorie: "software", betragRappen: 0, datum: "2022-06-01" }).catch((e) => e);
  assert.equal(R.istFehlendeTabelle(anderer), false);
});

test("Datenbank: fehlt die Tabelle (Migration 0118 nicht angewendet), stimmt alles andere trotzdem", DB_TEST, async () => {
  // Die Tabelle gehoert nur diesem Test, und die Marketing-Sperre (before)
  // haelt eine zweite Instanz davon ab — kurz umbenennen ist hier gefahrlos.
  await db.execute(dz.sql`alter table finanz_buchungen rename to finanz_buchungen_test_weg`);
  try {
    const lage = await R.ladeFinanzen({ zeitraum: "2022-05", jetzt: JETZT });
    assert.equal(lage.eigeneFehlt, true);
    assert.deepEqual(lage.eigene, []);
    assert.ok(lage.buchungen.some((b) => b.name === `Abo · ${NAMEN.anna}`), "Stripe steht weiter da");
    assert.equal(lage.summen.kostenRappen, SUMME_KOSTEN_MAI - KOSTEN_MAI.vercel - KOSTEN_MAI.domain - KOSTEN_MAI.flyer, "nur die eigenen fehlen");
  } finally {
    await db.execute(dz.sql`alter table finanz_buchungen_test_weg rename to finanz_buchungen`);
  }
});

test("Ansicht: gerendert mit den Zahlen aus der Datenbank", DB_TEST, () => {
  const web = fileURLToPath(new URL("..", import.meta.url));
  const render = (zeitraum, art = "") =>
    JSON.parse(execFileSync(process.execPath, ["--import", "tsx", "tests/finanzenRender.mjs", JETZT.toISOString(), zeitraum, art], { cwd: web, encoding: "utf8", maxBuffer: 20 * 1024 * 1024 })).html;
  const text = (h) => h.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/\s+/g, " ");
  const mai = text(render("2022-05"));
  for (const erwartet of [
    `Abo · ${NAMEN.anna}`,
    `Erstattung · ${NAMEN.anna}`,
    "+39.00 CHF",
    "−39.00 CHF",
    `KI-Modelle · ${NAMEN.anna}`,
    "Google Ads · Frühling",
    "Werbung von Hand · Creator Lea",
    `Vercel ${MARKER}`,
    "20.00 USD",
    `Flyer ${MARKER}`,
    "120.00 EUR",
    "+500.00 CHF",
    "Laufende Abos",
    "Monat für Monat",
    "laufend ≈ 20.50 CHF im Monat · 2 Posten",
    "1 USD = 0.90 CHF, 1 EUR = 0.95 CHF",
  ]) {
    assert.ok(mai.includes(erwartet), `fehlt: „${erwartet}“`);
  }
  assert.ok(mai.includes(`Einnahmen · Mai 2022 500.00 CHF`), "Kachel Einnahmen");
  assert.ok(mai.includes(`Kosten · Mai 2022 ${(SUMME_KOSTEN_MAI / 100).toFixed(2)} CHF`), "Kachel Kosten");
  assert.ok(mai.includes(`Ergebnis +${((50000 - SUMME_KOSTEN_MAI) / 100).toFixed(2)} CHF`), "Kachel Ergebnis");
  assert.doesNotMatch(mai, /NaN|undefined|\[object Object\]/);
  // Monat fuer Monat: Betraege ohne Waehrung (die Spalte sagt CHF), und erst
  // ab dem ersten Monat mit einer Buchung — Juli bis Dezember 2021 sind leer.
  assert.ok(mai.includes(`500.00 ${(SUMME_KOSTEN_MAI / 100).toFixed(2)} +${((50000 - SUMME_KOSTEN_MAI) / 100).toFixed(2)}`), "Mai-Zeile der Monatsliste");
  assert.ok(mai.includes("Januar 2022") && mai.includes("Juni 2022"), "Januar bis Juni stehen da");
  for (const leer of ["Juli 2021", "Dezember 2021"]) assert.ok(!mai.includes(leer), `${leer} ist leer und steht nicht da`);
  // Der Filter „Einnahmen“ zeigt keine Kosten — und die Knoepfe zaehlen richtig
  const journal = (t) => t.slice(0, t.indexOf("Fixkosten und eigene Buchungen"));
  assert.ok(journal(mai).includes(`Vercel ${MARKER}`), "ungefiltert steht Vercel im Journal");
  const nurEinnahmen = text(render("2022-05", "einnahmen"));
  assert.ok(journal(nurEinnahmen).includes(`Abo · ${NAMEN.anna}`));
  assert.ok(!journal(nurEinnahmen).includes(`Vercel ${MARKER}`), "gefiltert auf Einnahmen: Vercel nur noch in der Verwaltung der eigenen Buchungen");
  assert.ok(nurEinnahmen.includes("Alle 12") && nurEinnahmen.includes("Einnahmen 3") && nurEinnahmen.includes("Kosten 9"), "Knoepfe mit Anzahl");
  // Ein Name, der wie eine Formel aussieht, landet als Text im HTML (React maskiert), nicht als Markup
  const juni = render("2022-06");
  assert.ok(juni.includes("=HYPERLINK(&quot;x&quot;)"), "der Name steht maskiert im HTML");
});

// ── 3. Waechter ────────────────────────────────────────────────────────────

const lies = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");

test("jede Aktion und jede Route verlangt zuerst die Admin-Rolle", () => {
  const aktionen = lies("lib/finanzenActions.ts");
  assert.match(aktionen, /^"use server";/);
  const namen = [...aktionen.matchAll(/export async function (\w+)\(/g)].map((m) => m[1]);
  assert.deepEqual(namen.sort(), ["eigeneBuchungAnlegenAction", "eigeneBuchungBeendenAction", "eigeneBuchungLoeschenAction"]);
  for (const n of namen) {
    const koerper = aktionen.slice(aktionen.indexOf(`export async function ${n}(`));
    const erste = koerper.slice(koerper.indexOf("{") + 1).trim().split("\n")[0].trim();
    assert.equal(erste, "await requireAdmin();", `${n}: die erste Zeile prueft die Rolle`);
  }
  const seite = lies("app/admin/marketing/finanzen/page.tsx");
  assert.match(seite.slice(seite.indexOf("export default async function")), /^[^\n]*\n\s*await requireAdmin\(\);/, "die Seite prueft die Rolle vor dem Laden");
  const route = lies("app/admin/marketing/finanzen/export/route.ts");
  assert.match(route.slice(route.indexOf("export async function GET")), /^[^\n]*\n\s*await requireAdmin\(\);/, "der Export prueft die Rolle vor dem Laden");
  // Die Ansicht selbst laedt nichts und prueft nichts — sie darf nie ohne die Seite davor erreichbar sein
  const ansicht = lies("components/marketing/FinanzenAnsicht.tsx");
  assert.doesNotMatch(ansicht, /from "@\/db"|ladeFinanzen\(|"use client"/);
});

test("Namen zahlender Konten erreichen nie eine Marketing-Rolle", () => {
  // lib/finanzenRepo.ts traegt Namen (Buchfuehrung des Inhabers). Die Rollen
  // bekommen ihre Zahlen aus lib/marketing/kennzahlenLaden.ts — nur Summen.
  const dateien = [];
  const sammle = (dir) => {
    for (const n of readdirSync(new URL(`../${dir}`, import.meta.url))) {
      const rel = `${dir}/${n}`;
      if (statSync(new URL(`../${rel}`, import.meta.url)).isDirectory()) sammle(rel);
      else if (/\.(ts|tsx)$/.test(n)) dateien.push(rel);
    }
  };
  sammle("lib/marketing");
  sammle("app/api/marketing");
  assert.ok(dateien.length > 20, "die Suche findet die Dateien");
  const funde = dateien.filter((rel) => /finanzenRepo|lib\/finanzen["']|\.\.\/finanzen["']|finanzenActions/.test(lies(rel)));
  assert.deepEqual(funde, []);
});

test("Reiter, Verweis und Migration", () => {
  assert.match(lies("components/marketing/Teile.tsx"), /\["finanzen", "Finanzen"\]/);
  assert.match(lies("app/admin/marketing/page.tsx"), /href="\/admin\/marketing\/finanzen"/, "die kleine Bilanz der Uebersicht verweist auf die ganze");
  const sql = lies("db/migrations/0118_finanz_buchungen.sql");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS "finanz_buchungen"/);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /REVOKE ALL ON TABLE "finanz_buchungen"/);
  assert.doesNotMatch(sql, /REFERENCES "public"\."users"/, "keine Person an der Buchung — sonst gehoerte sie in den Konto-Export");
  const journal = JSON.parse(lies("db/migrations/meta/_journal.json")).entries;
  const i = journal.findIndex((e) => e.tag === "0118_finanz_buchungen");
  assert.ok(i > 0, "im Journal");
  assert.ok(journal[i].when > Math.max(...journal.slice(0, i).map((e) => e.when)), "juenger als jede Migration davor — sonst ueberspringt der Migrator sie");
});
