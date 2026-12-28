// /admin/finanzen — alle Einnahmen und Kosten an einem Ort.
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
// Exakt statt geschaetzt (03.11.2026): Stripes Buchungsliste und OpenRouters
// Monatsverbrauch kommen hier aus Attrappen (tests/finanzenFakes.mjs), die
// antworten wie das Original — nie ein echter Aufruf. Ohne eigene Umgebung
// sind beide nicht eingerichtet, auch wenn die Shell Schluessel traegt.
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
const { PREISE } = await import("../lib/abo.ts");
const ST = await import("../lib/stripe.ts");
const ORK = await import("../lib/llm/openrouterKonto.ts");
const { bt, fakeStripe, fakeOpenRouter, setzeStripeUmgebung } = await import("./finanzenFakes.mjs");

const KURSE = { usdChf: 0.9, eurChf: 0.95 };

// Kein Test fragt aus Versehen echt: ohne eigene Umgebung sind Stripe und OpenRouter hier nicht eingerichtet.
setzeStripeUmgebung(null);
delete process.env.OPENROUTER_API_KEY;

/** Stripe fuer die Dauer von f eingerichtet, mit der Attrappe als Client — danach wieder wie vorher. */
async function mitStripe(key, client, f) {
  const zurueck = setzeStripeUmgebung(key);
  ST.setzeStripeClientFuerTest(client, key);
  try {
    return await f();
  } finally {
    ST.setzeStripeClientFuerTest(null);
    zurueck();
  }
}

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

/** Eine Zahlung wie aus marketing_zahlungen — ohne eigene Zeit um 10 Uhr UTC des Tages. */
const zahlung = (z) => {
  const r = { id: "in_1", datum: "2022-05-03", name: "Anna", art: "erst", plan: "monat", betragRappen: 3900, waehrung: "chf", kanal: "instagram", ...z };
  return { zeit: Date.parse(`${r.datum}T10:00:00Z`), ...r };
};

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
  assert.match(mai.details, /^geschätzt: 2 Zahlungen · je 2\.9 % \+ 0\.30 CHF — Stripe war nicht lesbar$/, "die Schaetzung sagt, dass sie eine ist, und warum");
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
      ["WhatsApp-Vorlagen", 7, 8, "2022-05-17", "Mai 2022 · 2 Vorlagen · geschätzt nach Metas Preisliste"],
    ],
  );
  // Modelle und Agenten: der Betrag, den OpenRouter je Aufruf gemeldet hat. WhatsApp: Metas Preisliste.
  assert.deepEqual(
    b.map((x) => [x.kategorie, x.geschaetzt]),
    [
      ["modelle", false],
      ["agenten", false],
      ["whatsapp", true],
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

test("laufende Abos: nach Listenpreis, gekuendigte, pausierte und Probezeiten zaehlen nicht", () => {
  const a = F.laufendeAbos([
    { status: "active", plan: "monat", kuendigt: false, aktiv: true },
    { status: "active", plan: "jahr", kuendigt: false, aktiv: true },
    { status: "past_due", plan: "monat", kuendigt: false, aktiv: true },
    { status: "active", plan: "monat", kuendigt: true, aktiv: true },
    { status: "trialing", plan: "monat", kuendigt: false, aktiv: true },
    { status: "canceled", plan: "monat", kuendigt: false, aktiv: false },
    // Eine Abo-Pause (lib/aboPause.ts) steht bei Stripe als Testphase — sie
    // zaehlt als pausiert, nicht als laufend und nicht als Probezeit.
    { status: "trialing", plan: "jahr", kuendigt: false, aktiv: true, pausiert: true },
  ]);
  // Nach Listenpreis aus PREISE (lib/abo.ts): zwei Monatsabos und ein Zwoelftel Jahresabo.
  const monat = PREISE.monat.chf * 100;
  assert.deepEqual(a, { anzahl: 3, gekuendigt: 1, pausiert: 1, rappenJeMonat: Math.round(monat + (PREISE.jahr.chf * 100) / 12 + monat) });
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

// ── 1b. Exakt: Stripes Buchungsliste und OpenRouters Monatsverbrauch ──────

/** Eine Zeile aus Stripes Buchungsliste — ohne eigene Zeit um 10 Uhr UTC des Tages, wie die Zahlung oben. */
const saldoZeile = (z) => {
  const r = { id: "txn_1", datum: "2022-05-03", typ: "charge", kategorie: "charge", betrag: 3900, gebuehr: 104, netto: 3796, waehrung: "chf", beschreibung: null, ...z };
  return { zeit: Date.parse(`${r.datum}T10:00:00Z`), ...r };
};

test("Stripe exakt: Gebuehren je Monat aus der Buchungsliste, Dienste einzeln, Auszahlungen zaehlen nicht", () => {
  const b = F.buchungenAusStripe(
    [
      saldoZeile({}),
      // TWINT: Typ payment, Kategorie charge
      saldoZeile({ id: "txn_2", typ: "payment", datum: "2022-05-09", betrag: 39900, gebuehr: 1077, netto: 38823, beschreibung: "Subscription creation" }),
      saldoZeile({ id: "txn_3", typ: "refund", kategorie: "refund", datum: "2022-05-20", betrag: -3900, gebuehr: 0, netto: -3900 }),
      // Die Abo-Verwaltung: der ganze Betrag ist die Gebuehr, fee steht auf 0
      saldoZeile({ id: "txn_4", typ: "stripe_fee", kategorie: "fee", datum: "2022-05-31", betrag: -27, gebuehr: 0, netto: -27, beschreibung: "Billing - Usage Fee (2022-05-01 - 2022-05-31)" }),
      saldoZeile({ id: "txn_5", typ: "tax_fee", kategorie: "tax", datum: "2022-05-31", betrag: -2, gebuehr: 0, netto: -2 }),
      saldoZeile({ id: "txn_6", typ: "payout", kategorie: "payout", datum: "2022-05-25", betrag: -40000, gebuehr: 0, netto: -40000 }),
      // Rueckbuchung: den Betrag bucht die App, wenn sie verloren ist (als Erstattung) — von hier nur die Gebuehr
      saldoZeile({ id: "txn_7", typ: "adjustment", kategorie: "dispute", datum: "2022-05-26", betrag: -3900, gebuehr: 1500, netto: -5400 }),
      // Was keine Menge kennt, steht einzeln da, nach Vorzeichen
      saldoZeile({ id: "txn_8", typ: "contribution", kategorie: "contribution", datum: "2022-05-27", betrag: -50, gebuehr: 0, netto: -50, beschreibung: "Stripe Climate" }),
      saldoZeile({ id: "txn_9", typ: "adjustment", kategorie: "other_adjustment", datum: "2022-05-28", betrag: 500, gebuehr: 0, netto: 500, beschreibung: "Gutschrift" }),
      saldoZeile({ id: "txn_10", datum: "2022-06-01" }),
      saldoZeile({ id: "txn_11", typ: "stripe_fee", kategorie: "fee", datum: "2022-06-02", betrag: -100, gebuehr: 0, netto: -100, waehrung: "usd" }),
      // Eine Sofort-Auszahlung kostet: die Gebuehr zaehlt, der Betrag nicht
      saldoZeile({ id: "txn_12", typ: "payout", kategorie: "payout", datum: "2022-06-03", betrag: -10000, gebuehr: 150, netto: -10150 }),
    ],
    KURSE,
  );
  assert.deepEqual(
    b.map((x) => [x.schluessel, x.datum, x.richtung, x.kategorie, x.name, x.rappen, x.details]).sort(),
    [
      ["stripe-dienst:txn_4", "2022-05-31", "ausgabe", "stripe-gebuehr", "Stripe · Billing - Usage Fee (2022-05-01 - 2022-05-31)", 27, "laut Stripe"],
      ["stripe-dienst:txn_5", "2022-05-31", "ausgabe", "stripe-gebuehr", "Stripe · Steuer auf Stripe-Gebühren", 2, "laut Stripe"],
      ["stripe-sonst:txn_8", "2022-05-27", "ausgabe", "kosten-sonstige", "Stripe · Stripe Climate", 50, "laut Stripe · contribution"],
      ["stripe-sonst:txn_9", "2022-05-28", "einnahme", "einnahme-sonstige", "Stripe · Gutschrift", 500, "laut Stripe · other_adjustment"],
      ["stripe-gebuehr:2022-05", "2022-05-26", "ausgabe", "stripe-gebuehr", "Stripe-Gebühren Mai 2022", 104 + 1077 + 1500, "laut Stripe · 2 Zahlungen"],
      ["stripe-dienst:txn_11", "2022-06-02", "ausgabe", "stripe-gebuehr", "Stripe · Gebühr für einen Stripe-Dienst", 90, "laut Stripe"],
      ["stripe-gebuehr:2022-06", "2022-06-03", "ausgabe", "stripe-gebuehr", "Stripe-Gebühren Juni 2022", 104 + 150, "laut Stripe · 1 Zahlung"],
    ].sort(),
  );
  assert.ok(b.every((x) => x.geschaetzt === false), "alles belegt");
  assert.deepEqual(b.find((x) => x.schluessel === "stripe-dienst:txn_11").original, { betrag: 100, waehrung: "usd" }, "die Dollar bleiben sichtbar");
});

test("Abgleich mit Stripe: jede Zahlung einzeln, gleicher Betrag hoechstens eine Stunde daneben — auch ueber Mitternacht", () => {
  const um = (iso) => Date.parse(iso);
  const saldo = [
    saldoZeile({ id: "a", datum: "2022-05-03" }),
    // Stripe bucht um 23:59:50 Zuercher Zeit, der Webhook meldet die bezahlte Rechnung 40 Sekunden spaeter — am 1. Juni
    saldoZeile({ id: "b", datum: "2022-05-31", zeit: um("2022-05-31T21:59:50Z"), betrag: 39900 }),
    saldoZeile({ id: "c", typ: "refund", kategorie: "refund", datum: "2022-05-20", betrag: -3900, gebuehr: 0 }),
    saldoZeile({ id: "d", typ: "payment", datum: "2022-05-15", beschreibung: "Subscription creation" }), // fehlt in der App
    saldoZeile({ id: "e", typ: "payout", kategorie: "payout", datum: "2022-05-25", betrag: -40000, gebuehr: 0 }),
    saldoZeile({ id: "f", typ: "stripe_fee", kategorie: "fee", datum: "2022-05-31", betrag: -27, gebuehr: 0 }),
    saldoZeile({ id: "g", typ: "adjustment", kategorie: "dispute", datum: "2022-05-10", betrag: -3900, gebuehr: 1500 }),
  ];
  const app = [
    zahlung({}),
    zahlung({ id: "in_b", name: "Bruno", plan: "jahr", betragRappen: 39900, datum: "2022-06-01", zeit: um("2022-05-31T22:00:30Z") }),
    zahlung({ id: "erstattung:ch_1", art: "erstattung", betragRappen: -3900, datum: "2022-05-20" }),
    zahlung({ id: "in_x", name: "Nur App", art: "verlaengerung", datum: "2022-05-28" }),
  ];
  const mai = F.stripeAbgleich(saldo, app, "2022-05-01", "2022-05-31", KURSE);
  assert.deepEqual(mai.nurStripe, [{ datum: "2022-05-15", rappen: 3900, text: "Zahlung · Subscription creation" }]);
  assert.deepEqual(mai.nurApp, [{ datum: "2022-05-28", rappen: 3900, text: "Nur App · Verlängerung" }]);
  assert.deepEqual([mai.stripeRappen, mai.stripeZahlungen, mai.appRappen, mai.appZahlungen], [3900 + 39900 - 3900 + 3900, 3, 3900 - 3900 + 3900, 2], "Auszahlung, Gebuehr und Rueckbuchung zaehlen nicht");
  const juni = F.stripeAbgleich(saldo, app, "2022-06-01", "2022-06-30", KURSE);
  assert.deepEqual([juni.nurStripe, juni.nurApp], [[], []], "Brunos Zahlung findet ihren Partner vom 31. Mai");
  // Der Fall aus der Sichtpruefung: eine fremde Zahlung am 1., eine fehlende am 2. — gleicher Betrag, aber nicht dieselbe Zahlung
  const verwechselt = F.stripeAbgleich([saldoZeile({ id: "fremd", datum: "2022-05-01", zeit: um("2022-05-01T15:00:00Z") })], [zahlung({ datum: "2022-05-02", zeit: um("2022-05-02T07:05:00Z") })], "2022-05-01", "2022-05-31", KURSE);
  assert.deepEqual([verwechselt.nurStripe.map((p) => p.datum), verwechselt.nurApp.map((p) => p.datum)], [["2022-05-01"], ["2022-05-02"]]);
  // Was allein bleibt, steht der Reihe nach da, nicht in der Reihenfolge, in der Stripe es liefert (neueste zuerst)
  const reihe = F.stripeAbgleich([saldoZeile({ id: "spaet", datum: "2022-05-20" }), saldoZeile({ id: "frueh", datum: "2022-05-04" })], [], "2022-05-01", "2022-05-31", KURSE);
  assert.deepEqual(reihe.nurStripe.map((p) => p.datum), ["2022-05-04", "2022-05-20"]);
  // Hoechstens eine Stunde: 59 Minuten sind ein Paar, 61 nicht
  const naeher = (min) => F.stripeAbgleich([saldoZeile({ id: "s", zeit: um("2022-05-03T10:00:00Z") })], [zahlung({ zeit: um("2022-05-03T10:00:00Z") + min * 60_000 })], "2022-05-01", "2022-05-31", KURSE);
  assert.equal(naeher(59).nurStripe.length, 0);
  assert.equal(naeher(61).nurStripe.length, 1);
  // Zweimal derselbe Betrag an einem Tag, die App hat nur die zweite Zahlung: gemeldet wird die erste
  const zwei = F.stripeAbgleich(
    [saldoZeile({ id: "x1", zeit: um("2022-05-03T08:00:00Z") }), saldoZeile({ id: "x2", zeit: um("2022-05-03T08:40:00Z") })],
    [zahlung({ zeit: um("2022-05-03T08:40:05Z") })],
    "2022-05-01",
    "2022-05-31",
    KURSE,
  );
  assert.deepEqual([zwei.nurStripe.length, zwei.nurApp.length], [1, 0]);
  // Ein anderer Betrag zur selben Zeit ist kein Partner
  const anders = F.stripeAbgleich([saldoZeile({ id: "z", betrag: 39900 })], [zahlung({})], "2022-05-01", "2022-05-31", KURSE);
  assert.deepEqual([anders.nurStripe.length, anders.nurApp.length], [1, 1]);
  // Null-Betraege zaehlen auf keiner Seite
  const nichts = F.stripeAbgleich([saldoZeile({ id: "n", betrag: 0, gebuehr: 0 })], [zahlung({ betragRappen: 0 })], "2022-05-01", "2022-05-31", KURSE);
  assert.deepEqual([nichts.nurStripe, nichts.nurApp, nichts.stripeZahlungen, nichts.appZahlungen], [[], [], 0, 0]);
});

test("alleBuchungen: mit Stripes Liste exakt, ohne sie geschaetzt — und die Summen sagen, wie viel geschaetzt ist", () => {
  const roh = { zahlungen: [zahlung({})], verbrauch: [{ monat: "2022-05", art: "whatsapp", wer: "alle", name: "alle Konten", usd: 0.08, aufrufe: 2, letzterTag: "2022-05-17" }], werbung: [], eigene: [] };
  const fenster = ["2022-05-01", "2022-05-31"];
  const geschaetzt = F.alleBuchungen({ ...roh, stripe: null }, KURSE, ...fenster);
  const exakt = F.alleBuchungen({ ...roh, stripe: [saldoZeile({})] }, KURSE, ...fenster);
  const leer = F.alleBuchungen({ ...roh, stripe: [] }, KURSE, ...fenster);
  const gebuehr = (b) => b.filter((x) => x.kategorie === "stripe-gebuehr").map((x) => [x.rappen, x.geschaetzt]);
  assert.deepEqual(gebuehr(geschaetzt), [[143, true]]);
  assert.deepEqual(gebuehr(exakt), [[104, false]]);
  assert.deepEqual(gebuehr(leer), [], "Stripe lesbar und leer heisst: keine Gebuehr — nicht geschaetzt");
  const s = F.summen(geschaetzt);
  assert.equal(s.geschaetztRappen, 143 + 7, "Stripe-Schaetzung und WhatsApp");
  assert.deepEqual(s.kategorien.filter((k) => k.geschaetzt).map((k) => k.kategorie).sort(), ["stripe-gebuehr", "whatsapp"]);
  assert.equal(F.summen(exakt).geschaetztRappen, 7, "nur noch WhatsApp");
  assert.equal(F.KATEGORIEN["stripe-gebuehr"].name, "Stripe-Gebühren", "„geschätzt“ steht am Betrag, nicht mehr in der Kategorie");
});

test("Gegenprobe OpenRouter: auf 2 Cent oder 1 % genau", () => {
  assert.equal(F.deckenSich(10, 10), true);
  assert.equal(F.deckenSich(10, 9.9), true);
  assert.equal(F.deckenSich(10, 9.89), false);
  assert.equal(F.deckenSich(10, 10.1), true);
  assert.equal(F.deckenSich(1, 1.02), true, "1.02 − 1 ist in JavaScript 0.020000000000000018");
  assert.equal(F.deckenSich(1, 1.03), false);
  assert.equal(F.deckenSich(0, 0.02), true);
  assert.equal(F.deckenSich(0.5, 0.47), false);
});

test("leseStripeSaldo: Seite fuer Seite, im Zeitfenster, jede Zeile mit Typ, Kategorie, Gebuehr", async () => {
  const zeilen = [
    bt({ id: "txn_a", created: "2022-05-03T08:00:00Z", amount: 3900, fee: 104 }),
    bt({ id: "txn_b", created: "2022-05-09T08:00:00Z", type: "payment", amount: 39900, fee: 1077, description: "Subscription creation" }),
    bt({ id: "txn_c", created: "2022-05-31T10:00:00Z", type: "stripe_fee", reporting_category: "fee", amount: -27, description: "Billing - Usage Fee" }),
    bt({ id: "txn_alt", created: "2022-04-01T08:00:00Z", amount: 3900, fee: 143 }),
    bt({ id: "txn_neu", created: "2022-06-20T08:00:00Z", amount: 3900, fee: 143 }),
  ];
  const seit = new Date("2022-05-01T00:00:00Z");
  const bis = new Date("2022-06-15T10:00:00Z");
  const f = fakeStripe(zeilen, { seite: 2 });
  const r = await mitStripe("sk_live_fake", f.client, () => ST.leseStripeSaldo({ seit, bis }));
  assert.equal(r.ok, true, r.grund);
  assert.equal(r.testmodus, false);
  assert.deepEqual(r.zeilen.map((z) => z.id), ["txn_c", "txn_b", "txn_a"], "nur das Fenster, neueste zuerst wie bei Stripe");
  assert.equal(f.aufrufe.length, 2, "zwei Seiten zu je zwei");
  assert.equal(f.aufrufe[1].params.starting_after, "txn_b");
  assert.deepEqual(f.aufrufe[0].params.created, { gte: seit.getTime() / 1000, lt: bis.getTime() / 1000 });
  assert.equal(f.aufrufe[0].opts.maxNetworkRetries, 0);
  assert.ok(f.aufrufe[0].opts.timeout <= 8000);
  const c = r.zeilen[0];
  assert.deepEqual(
    { ...c, erstellt: c.erstellt.toISOString() },
    { id: "txn_c", erstellt: "2022-05-31T10:00:00.000Z", typ: "stripe_fee", kategorie: "fee", betrag: -27, gebuehr: 0, netto: -27, waehrung: "chf", beschreibung: "Billing - Usage Fee" },
  );
  // Ohne "seit": alles bis "bis" — und ein Testschluessel liest den Testmodus
  const g = fakeStripe(zeilen);
  const alles = await mitStripe("sk_test_fake", g.client, () => ST.leseStripeSaldo({ seit: null, bis }));
  assert.equal(alles.zeilen.length, 4);
  assert.equal(alles.testmodus, true);
  assert.equal("gte" in g.aufrufe[0].params.created, false);
});

test("leseStripeSaldo: wirft nie — nicht eingerichtet, Fehler, fehlende Rechte, zu viele, zu langsam", async () => {
  const bis = new Date("2022-06-15T10:00:00Z");
  const nicht = await ST.leseStripeSaldo({ seit: null, bis });
  assert.equal(nicht.ok, false);
  assert.match(nicht.grund, /^Stripe ist nicht eingerichtet \(es fehlt STRIPE_SECRET_KEY/);
  const kaputt = fakeStripe([], { fehler: new Error("Invalid API Key provided: sk_live_51HabcdefGHIJ1234") });
  const r1 = await mitStripe("sk_live_fake", kaputt.client, () => ST.leseStripeSaldo({ seit: null, bis }));
  assert.equal(r1.grund, "Stripe hat die Buchungsliste nicht geliefert: Invalid API Key provided: …", "der Schluessel steht nie im Grund");
  const recht = fakeStripe([], {
    fehler: Object.assign(new Error("The provided key 'rk_live_51H*****wxyz' does not have the required permissions for this endpoint"), { type: "StripePermissionError", statusCode: 403 }),
  });
  const r2 = await mitStripe("rk_live_fake", recht.client, () => ST.leseStripeSaldo({ seit: null, bis }));
  assert.match(r2.grund, /darf die Buchungsliste nicht lesen .*Balance transactions: Read/);
  assert.doesNotMatch(r2.grund, /rk_live/);
  const viele = fakeStripe([bt({ id: "1", created: "2022-05-01T08:00:00Z", amount: 1 }), bt({ id: "2", created: "2022-05-02T08:00:00Z", amount: 1 })]);
  const r3 = await mitStripe("sk_live_fake", viele.client, () => ST.leseStripeSaldo({ seit: null, bis, maxZeilen: 1 }));
  assert.match(r3.grund, /mehr als 1 Buchungen/, "eine halbe Liste gibt es nicht");
  const r4 = await mitStripe("sk_live_fake", fakeStripe([]).client, () => ST.leseStripeSaldo({ seit: null, bis, fristMs: 0 }));
  assert.match(r4.grund, /nicht rechtzeitig/);
  assert.equal(ST.ohneStripeSchluessel("whsec_abcd1234, pk_test_xyz9 und risk_reserved_funds"), "…, … und risk_reserved_funds");
});

test("leseOpenRouterVerbrauch: der Monatsverbrauch des Schluessels — und ein Grund statt eines Fehlers", async () => {
  assert.equal((await ORK.leseOpenRouterVerbrauch()).grund, "OpenRouter ist nicht eingerichtet (es fehlt OPENROUTER_API_KEY).");
  process.env.OPENROUTER_API_KEY = "sk-or-test";
  try {
    const versuch = async (antwort, opts) => {
      const f = fakeOpenRouter(antwort);
      try {
        return { r: await ORK.leseOpenRouterVerbrauch(opts), anfragen: f.anfragen };
      } finally {
        f.zurueck();
      }
    };
    const gut = await versuch({ usage_monthly: 12.3456 });
    assert.deepEqual(gut.r, { ok: true, monatUsd: 12.3456 });
    assert.equal(gut.anfragen.length, 1);
    assert.match(gut.anfragen[0].adresse, /\/key$/);
    assert.equal(gut.anfragen[0].init.headers.Authorization, "Bearer sk-or-test");
    assert.match((await versuch({ status: 401 })).r.grund, /mit 401 geantwortet/);
    assert.match((await versuch({ usage_monthly: "viel" })).r.grund, /keinen Monatsverbrauch/);
    assert.match((await versuch({ usage_monthly: -1 })).r.grund, /keinen Monatsverbrauch/);
    assert.match((await versuch({ haengt: true }, { fristMs: 50 })).r.grund, /keine Antwort innert Frist/);
  } finally {
    delete process.env.OPENROUTER_API_KEY;
  }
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

// Was Stripe zu den Zahlungen in der Datenbank meldet — mit den ECHTEN
// Gebuehren (TWINT ist guenstiger als die Schaetzung), der Gebuehr fuer die
// Abo-Verwaltung und einer Auszahlung, die weder Einnahme noch Kosten ist.
const STRIPE_ZEILEN = [
  { id: "txn_anna", created: "2022-05-03T08:00:00Z", amount: 3900, fee: 104 },
  { id: "txn_anna_re", created: "2022-05-20T09:00:00Z", type: "refund", reporting_category: "refund", amount: -3900 },
  { id: "txn_bruno", created: "2022-05-31T22:30:00Z", type: "payment", amount: 39900, fee: 1077 },
  { id: "txn_weg", created: "2022-04-10T09:00:00Z", amount: 3900, fee: 143 },
  { id: "txn_billing", created: "2022-05-28T10:00:00Z", type: "stripe_fee", reporting_category: "fee", amount: -27, description: "Billing - Usage Fee (2022-05-01 - 2022-05-31)" },
  { id: "txn_payout", created: "2022-05-25T06:00:00Z", type: "payout", reporting_category: "payout", amount: -3600 },
];
/** Dieselbe Liste mit einer Zahlung, die die App nicht hat, und ohne Annas Erstattung. */
const STRIPE_ABWEICHEND = [
  ...STRIPE_ZEILEN.filter((z) => z.id !== "txn_anna_re"),
  { id: "txn_fremd", created: "2022-05-15T12:00:00Z", amount: 3900, fee: 104, description: "Subscription creation" },
];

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
  assert.ok(lage.abos.anzahl >= 2 && lage.abos.gekuendigt >= 1 && lage.abos.rappenJeMonat >= Math.round(PREISE.monat.chf * 100 + (PREISE.jahr.chf * 100) / 12), JSON.stringify(lage.abos));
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

test("Datenbank: mit Stripes Buchungsliste exakt, Zahlung fuer Zahlung abgeglichen", DB_TEST, async () => {
  const lade = (zeilen, zeitraum, fehler = null) => mitStripe("sk_live_fake", fakeStripe(zeilen.map(bt), { fehler }).client, () => R.ladeFinanzen({ zeitraum, jetzt: JETZT, gegenprobe: false }));
  const lage = await lade(STRIPE_ZEILEN, "2022-05");
  assert.equal(lage.openrouter, null, "ohne Gegenprobe (CSV) wird OpenRouter nicht gefragt");
  assert.equal(lage.stripe.ok, true, lage.stripe.grund);
  assert.equal(lage.stripe.testmodus, false);
  assert.deepEqual([lage.stripe.abgleich.nurStripe, lage.stripe.abgleich.nurApp], [[], []], "jede Zahlung hat ihren Partner");
  assert.deepEqual(
    lage.buchungen.filter((b) => b.kategorie === "stripe-gebuehr").map((b) => [b.name, b.datum, b.rappen, b.geschaetzt]),
    [
      ["Stripe · Billing - Usage Fee (2022-05-01 - 2022-05-31)", "2022-05-28", 27, false],
      ["Stripe-Gebühren Mai 2022", "2022-05-03", 104, false],
    ],
  );
  assert.ok(!lage.buchungen.some((b) => /Auszahlung|payout/.test(`${b.name} ${b.details}`)), "eine Auszahlung ist weder Einnahme noch Kosten");
  assert.equal(lage.summen.kostenRappen, SUMME_KOSTEN_MAI - KOSTEN_MAI.stripe + 104 + 27);
  assert.equal(lage.summen.geschaetztRappen, KOSTEN_MAI.whatsapp, "geschaetzt ist nur noch WhatsApp");
  assert.equal(lage.summen.einnahmenRappen, 50000, "die Einnahmen kommen weiter aus marketing_zahlungen, nicht doppelt");
  // Juni: Brunos Zahlung (in Zuerich am 1. Juni) mit ihrer echten Gebuehr — und dem Monat davor in der Uebersicht
  const juni = await lade(STRIPE_ZEILEN, "2022-06");
  assert.deepEqual(juni.buchungen.filter((b) => b.kategorie === "stripe-gebuehr").map((b) => [b.name, b.datum, b.rappen]), [["Stripe-Gebühren Juni 2022", "2022-06-01", 1077]]);
  assert.deepEqual([juni.stripe.abgleich.nurStripe, juni.stripe.abgleich.nurApp], [[], []]);
  assert.equal(juni.monate.find((m) => m.monat === "2022-04").kostenRappen, 1800 + 2250 + 143, "April mit der Gebuehr des geloeschten Kontos laut Stripe");
  // Eine Zahlung nur bei Stripe, eine Erstattung nur in der App
  const ab = await lade(STRIPE_ABWEICHEND, "2022-05");
  assert.deepEqual(ab.stripe.abgleich.nurStripe, [{ datum: "2022-05-15", rappen: 3900, text: "Zahlung · Subscription creation" }]);
  assert.deepEqual(ab.stripe.abgleich.nurApp, [{ datum: "2022-05-20", rappen: -3900, text: `${NAMEN.anna} · Erstattung` }]);
  // Am Anfang des geladenen Fensters (Juli 2021, der aelteste Monat der Uebersicht): Stripe bucht kurz vor
  // Mitternacht, der Webhook nach Mitternacht — ohne Vorlauf fehlte Stripes Seite, und die Zahlung stuende „nur hier“.
  await db.insert(S.marketingZahlungen).values({ id: `in_rand_${MARKER}`, zahlerId: ids.cleo, kanal: "instagram", art: "erst", plan: "monat", betragRappen: 3900, bezahltAm: new Date("2021-06-30T22:00:30Z"), registriertAm: new Date("2021-06-01T08:00:00Z") });
  try {
    const rand = await lade([...STRIPE_ZEILEN, { id: "txn_rand", created: "2021-06-30T21:59:50Z", amount: 3900, fee: 104 }], "2021-07");
    assert.equal(rand.zeitraum.von, "2021-07-01");
    assert.deepEqual([rand.stripe.abgleich.nurStripe, rand.stripe.abgleich.nurApp], [[], []], "die Zahlung vom 30. Juni findet ihren Partner vom 1. Juli");
    assert.equal(rand.stripe.abgleich.appZahlungen, 1);
  } finally {
    await db.delete(S.marketingZahlungen).where(dz.eq(S.marketingZahlungen.id, `in_rand_${MARKER}`));
  }
  // Stripe nicht lesbar: die Seite steht, die Gebuehren sind geschaetzt und so markiert
  const weg = await lade([], "2022-05", new Error("Verbindung abgebrochen"));
  assert.deepEqual(weg.stripe, { ok: false, grund: "Stripe hat die Buchungsliste nicht geliefert: Verbindung abgebrochen" });
  assert.deepEqual(weg.buchungen.filter((b) => b.kategorie === "stripe-gebuehr").map((b) => [b.rappen, b.geschaetzt]), [[KOSTEN_MAI.stripe, true]]);
  assert.equal(weg.summen.kostenRappen, SUMME_KOSTEN_MAI);
});

const WEB = fileURLToPath(new URL("..", import.meta.url));
/** Die Ansicht als HTML, gerendert in einem eigenen Prozess (tsx) — mit dem Szenario fuer Stripe und OpenRouter. */
const render = (zeitraum, art = "", szenario = null) =>
  JSON.parse(
    execFileSync(process.execPath, ["--import", "tsx", "tests/finanzenRender.mjs", JETZT.toISOString(), zeitraum, art, ...(szenario ? [JSON.stringify(szenario)] : [])], {
      cwd: WEB,
      encoding: "utf8",
      maxBuffer: 20 * 1024 * 1024,
    }),
  ).html;
// React trennt benachbarte Textstuecke mit <!-- --> — das ist kein Abstand, die anderen Tags schon.
const text = (h) => h.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/\s+/g, " ");

test("Ansicht: gerendert mit den Zahlen aus der Datenbank", DB_TEST, () => {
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

test("Ansicht: wie genau die Zahlen sind — ohne Stripe und OpenRouter steht an jeder Schaetzung ein ≈", DB_TEST, () => {
  const mai = text(render("2022-05"));
  for (const erwartet of [
    "Wie genau die Zahlen sind · Mai 2022",
    "geschätzt: Stripe-Gebühren geschätzt: 2.9 % + 0.30 CHF je Zahlung, ≈ 1.43 CHF in diesem Zeitraum, weil Stripes Buchungsliste gerade nicht lesbar ist. Die Gebühr für die Abo-Verwaltung fehlt darin.",
    "Der Abgleich mit Stripes Buchungsliste ging gerade nicht: Stripe ist nicht eingerichtet (es fehlt STRIPE_SECRET_KEY",
    "nicht nachgeprüft: Einnahmen: kommen einzeln von Stripe",
    "nicht nachgeprüft: KI-Modelle und Marketing-Agenten: der Betrag, den OpenRouter für jeden Aufruf gemeldet hat. Die Gegenprobe mit OpenRouter ging gerade nicht: OpenRouter ist nicht eingerichtet (es fehlt OPENROUTER_API_KEY).",
    "geschätzt: WhatsApp-Vorlagen: ≈ 0.07 CHF, nach Metas Preisliste",
    "belegt: Werbung:",
    "geschätzt: Franken: Dollar und Euro sind in ihrer Währung exakt",
    // Die Zeile im Journal und die Kachel
    "geschätzt: 1 Zahlung · je 2.9 % + 0.30 CHF — Stripe war nicht lesbar ≈ geschätzt −1.43 CHF",
    `davon ≈ ${((KOSTEN_MAI.stripe + KOSTEN_MAI.whatsapp) / 100).toFixed(2)} CHF geschätzt`,
    "Stripe-Gebühren · 1 ≈ geschätzt 1.43 CHF",
  ]) {
    assert.ok(mai.includes(erwartet), `fehlt: „${erwartet}“`);
  }
  assert.ok(!mai.includes("wie bei Stripe"), "ohne Abgleich behauptet die Seite keinen");
});

test("Ansicht: Stripe exakt und abgeglichen, OpenRouter deckt sich — kein ≈ an Stripe", DB_TEST, () => {
  const mai = text(render("2022-05", "", { stripe: { key: "sk_live_fake", zeilen: STRIPE_ZEILEN }, openrouter: { usage_monthly: 0 } }));
  for (const erwartet of [
    "belegt: Einnahmen: wie bei Stripe — jede Zahlung und Erstattung hier steht auch in Stripes Buchungsliste, und dort fehlt keine: 1 Zahlung, 0.00 CHF nach Erstattungen.",
    "belegt: Stripe-Gebühren: auf den Rappen aus Stripes Buchungsliste, auch die Gebühr für die Abo-Verwaltung — 1.31 CHF in diesem Zeitraum.",
    "belegt: KI-Modelle und Marketing-Agenten: der Betrag, den OpenRouter für jeden Aufruf verrechnet hat. Gegenprobe Juni 2022 bis jetzt (UTC, wie OpenRouter zählt): OpenRouter 0.00 USD, hier 0.00 USD.",
    "1 Zahlung · 1 Erstattung · wie bei Stripe",
    "Stripe · Billing - Usage Fee (2022-05-01 - 2022-05-31)",
    "laut Stripe · 1 Zahlung −1.04 CHF",
    `davon ≈ ${(KOSTEN_MAI.whatsapp / 100).toFixed(2)} CHF geschätzt`,
  ]) {
    assert.ok(mai.includes(erwartet), `fehlt: „${erwartet}“`);
  }
  assert.ok(!mai.includes("Testmodus"));
  for (const nie of ["Stripe-Gebühren · 2 ≈", "1 Zahlung ≈", "gerade nicht lesbar", "Stripe-Gebühren geschätzt"]) assert.ok(!mai.includes(nie), `an Stripe steht keine Schaetzung mehr: „${nie}“`);
});

test("Ansicht: was von Stripe und OpenRouter abweicht, steht mit Tag, Betrag und Grund da", DB_TEST, () => {
  const mai = text(render("2022-05", "", { stripe: { key: "sk_test_fake", zeilen: STRIPE_ABWEICHEND }, openrouter: { usage_monthly: 0.75 } }));
  for (const erwartet of [
    "weicht ab: Einnahmen weichen von Stripe ab: Stripe 78.00 CHF (2 Zahlungen), hier 0.00 CHF (1 Zahlung). Stripe läuft hier im Testmodus: das sind Testbuchungen.",
    "Nur bei Stripe 15.05.2022 · Zahlung · Subscription creation +39.00 CHF",
    `Nur hier, bei Stripe nicht 20.05.2022 · ${NAMEN.anna} · Erstattung −39.00 CHF`,
    "Vor dem 09.10.2026 hat die App keine Zahlung erfasst",
    "weicht ab: KI-Modelle: OpenRouter und App weichen ab — Juni 2022 bis jetzt (UTC): OpenRouter 0.75 USD, hier 0.00 USD, Differenz 0.75 USD. OpenRouter hat mehr verrechnet, als hier steht",
  ]) {
    assert.ok(mai.includes(erwartet), `fehlt: „${erwartet}“`);
  }
  assert.ok(!mai.includes("wie bei Stripe"));
  // Fehlt nur auf Stripes Seite etwas (hier Annas Erstattung), ist es genauso eine Abweichung
  const nurHier = text(render("2022-05", "", { stripe: { key: "sk_live_fake", zeilen: STRIPE_ZEILEN.filter((z) => z.id !== "txn_anna_re") } }));
  assert.ok(nurHier.includes(`weicht ab: Einnahmen weichen von Stripe ab: Stripe 39.00 CHF (1 Zahlung), hier 0.00 CHF (1 Zahlung). Nur hier, bei Stripe nicht 20.05.2022 · ${NAMEN.anna} · Erstattung −39.00 CHF`), nurHier.slice(nurHier.indexOf("Wie genau"), nurHier.indexOf("Wie genau") + 600));
  assert.ok(!nurHier.includes("Nur bei Stripe") && !nurHier.includes("wie bei Stripe"));
});

test("Datenbank: Gegenprobe mit OpenRouter — derselbe UTC-Monat, nur was ueber OpenRouter lief", DB_TEST, async () => {
  // Juli 2022: weit weg von den Zahlen oben (jetzt = 15.06.), und nur dieser Test schaut hin.
  const JULI = new Date("2022-07-20T10:00:00Z");
  const nutzung = (userId, label, model, usd, am) => ({ userId, label, model, costUsd: usd, createdAt: new Date(am) });
  await db.insert(S.apiUsage).values([
    nutzung(ids.anna, "chat", "deepseek/test-flash", 0.3, "2022-07-02T10:00:00Z"),
    nutzung(ids.cleo, "marketing:cmo", "z-ai/test-glm", 0.2, "2022-07-03T10:00:00Z"),
    // Direkt bei Anthropic (Not-Schalter) und WhatsApp rechnet OpenRouter nicht ab
    nutzung(ids.anna, "chat", "claude-test", 0.5, "2022-07-04T10:00:00Z"),
    nutzung(ids.bruno, "whatsapp_vorlage", "whatsapp:marketing", 0.04, "2022-07-05T10:00:00Z"), // wie lib/whatsappKosten.ts
    // In Zuerich schon der 1. Juli, fuer OpenRouter (UTC) noch Juni
    nutzung(ids.anna, "chat", "deepseek/test-flash", 1, "2022-06-30T23:30:00Z"),
    // Nach "jetzt"
    nutzung(ids.anna, "chat", "deepseek/test-flash", 2, "2022-07-25T10:00:00Z"),
  ]);
  process.env.OPENROUTER_API_KEY = "sk-or-test";
  const mit = async (antwort) => {
    const f = fakeOpenRouter(antwort);
    try {
      return { lage: await R.ladeFinanzen({ zeitraum: "2022-07", jetzt: JULI }), anfragen: f.anfragen.length };
    } finally {
      f.zurueck();
    }
  };
  try {
    const gut = await mit({ usage_monthly: 0.5 });
    assert.equal(gut.anfragen, 1);
    assert.equal(gut.lage.openrouter.ok, true);
    assert.equal(gut.lage.openrouter.monat, "2022-07");
    assert.equal(gut.lage.openrouter.openrouterUsd, 0.5);
    assert.ok(Math.abs(gut.lage.openrouter.appUsd - 0.5) < 1e-6, `App: ${gut.lage.openrouter.appUsd}`);
    assert.equal(F.deckenSich(gut.lage.openrouter.openrouterUsd, gut.lage.openrouter.appUsd), true);
    const kaputt = await mit({ status: 503 });
    assert.deepEqual({ ...kaputt.lage.openrouter, appUsd: Math.round(kaputt.lage.openrouter.appUsd * 100) }, { ok: false, monat: "2022-07", grund: "OpenRouter hat mit 503 geantwortet.", appUsd: 50 });
    assert.ok(kaputt.lage.buchungen.some((b) => b.kategorie === "modelle"), "die Seite steht trotzdem");
  } finally {
    delete process.env.OPENROUTER_API_KEY;
  }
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
  const seite = lies("app/admin/finanzen/page.tsx");
  assert.match(seite.slice(seite.indexOf("export default async function")), /^[^\n]*\n\s*await requireAdmin\(\);/, "die Seite prueft die Rolle vor dem Laden");
  const route = lies("app/admin/finanzen/export/route.ts");
  assert.match(route.slice(route.indexOf("export async function GET")), /^[^\n]*\n\s*await requireAdmin\(\);/, "der Export prueft die Rolle vor dem Laden");
  // Die Ansicht selbst laedt nichts und prueft nichts — sie darf nie ohne die Seite davor erreichbar sein
  const ansicht = lies("components/finanzen/FinanzenAnsicht.tsx");
  assert.doesNotMatch(ansicht, /from "@\/db"|ladeFinanzen\(|"use client"/);
});

test("Namen zahlender Konten: nur die Finanzen laden sie — keine andere Stelle, die Texte oder Meldungen baut", () => {
  // lib/finanzenRepo.ts traegt Namen und Betraege (Buchfuehrung des Inhabers).
  // Laden duerfen sie nur die Seite, der Export und die eigenen Buchungen.
  const dateien = [];
  const sammle = (dir) => {
    for (const n of readdirSync(new URL(`../${dir}`, import.meta.url))) {
      const rel = `${dir}/${n}`;
      if (statSync(new URL(`../${rel}`, import.meta.url)).isDirectory()) sammle(rel);
      else if (/\.(ts|tsx)$/.test(n)) dateien.push(rel);
    }
  };
  for (const d of ["app", "lib", "components"]) sammle(d);
  assert.ok(dateien.length > 300, `nur ${dateien.length} Dateien gelesen — stimmt der Pfad?`);
  const funde = dateien.filter((rel) => /^import (?!type )[^;]*finanzenRepo"|import\("[^"]*finanzenRepo"\)/m.test(lies(rel)));
  assert.deepEqual(funde.sort(), ["app/admin/finanzen/export/route.ts", "app/admin/finanzen/page.tsx", "lib/finanzenActions.ts"]);
});

test("OpenRouter nur aus lib/llm/, mit EINER Adresse — und der Export fragt nicht nach", () => {
  assert.doesNotMatch(lies("lib/finanzenRepo.ts"), /openrouter\.ai\/api/, "die Adresse steht nur in lib/llm/ (scripts/guard-llm.mjs)");
  const mitAdresse = readdirSync(new URL("../lib/llm", import.meta.url)).filter((n) => /\.ts$/.test(n) && lies(`lib/llm/${n}`).includes("https://openrouter.ai/api/v1"));
  assert.deepEqual(mitAdresse, ["openrouterAdresse.ts"], "Modellaufrufe und Gegenprobe lesen dieselbe Adresse");
  assert.match(lies("lib/llm/openrouterKonto.ts"), /from "\.\/openrouterAdresse"/);
  assert.doesNotMatch(lies("lib/llm/openrouterKonto.ts"), /from "\.\/aufruf"/, "die Gegenprobe laedt nicht den ganzen Aufrufer");
  assert.match(lies("app/admin/finanzen/export/route.ts"), /ladeFinanzen\(\{[^}]*gegenprobe: false/);
});

test("Reiter, Verweis und Migration", () => {
  assert.match(lies("components/finanzen/Teile.tsx"), /\["finanzen", "Finanzen"\]/);
  assert.match(lies("app/admin/page.tsx"), /href="\/admin\/finanzen"/, "/admin verweist auf die Finanzen");
  // Alte Lesezeichen und die Links aus der Zeit unter /admin/marketing.
  assert.match(lies("next.config.ts"), /source: "\/admin\/marketing\/finanzen", destination: "\/admin\/finanzen", permanent: false/);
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
