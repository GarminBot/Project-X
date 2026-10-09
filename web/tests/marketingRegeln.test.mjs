// Die Rechnung der Marketing-Zentrale — rein, ohne Datenbank:
// Kennzahlen (lib/marketing/kennzahlen.ts), Leitplanken (leitplanken.ts) und
// der Takt-Plan (takt.ts). Jede Regel hier entscheidet ueber Geld.
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.DATABASE_URL ??= "postgresql://x:y@localhost:5432/ungenutzt";

const K = await import("../lib/marketing/kennzahlen.ts");
const L = await import("../lib/marketing/leitplanken.ts");
const T = await import("../lib/marketing/takt.ts");

const TAG = 86_400_000;
const JETZT = new Date("2026-10-09T10:00:00Z");
const vor = (t) => new Date(JETZT.getTime() - t * TAG);
const MODELL = 102; // 1.20 $ × 0.85

test("Rohertrag: Stripe und Modellkosten gehen ab — beim Jahresabo zwoelf Monate Modell", () => {
  assert.equal(K.stripeGebuehrRappen(3900), Math.round(3900 * 0.029) + 30);
  assert.equal(K.rohertragRappen({ betragRappen: 3900, plan: "monat", art: "erst" }, MODELL), 3900 - 143 - 102);
  assert.equal(K.rohertragRappen({ betragRappen: 39900, plan: "jahr", art: "erst" }, MODELL), 39900 - 1187 - 12 * 102);
  assert.equal(K.rohertragRappen({ betragRappen: -3900, plan: null, art: "erstattung" }, MODELL), -3900, "eine Erstattung zaehlt voll negativ");
});

test("Wilson: kleine Zahlen haben eine breite Spanne, keine Grundgesamtheit kein Intervall", () => {
  assert.equal(K.wilson(0, 0), null);
  const w = K.wilson(1, 3);
  assert.ok(w.unten < 0.1 && w.oben > 0.75, `1 von 3: ${w.unten}–${w.oben}`);
  const gross = K.wilson(100, 1000);
  assert.ok(gross.oben - gross.unten < 0.05);
});

test("Sicherheit haengt an zahlenden Kunden, nicht an Klicks", () => {
  assert.equal(K.sicherheit(0, 0), "keine-daten");
  assert.equal(K.sicherheit(500, 4), "zu-wenig");
  assert.equal(K.sicherheit(50, 5), "vorsichtig");
  assert.equal(K.sicherheit(50, 20), "belastbar");
});

const regs = [
  { userId: "a", kanal: "google-ads", kampagne: "1", registriertAm: vor(10), eingerichtetAm: vor(9) },
  { userId: "b", kanal: "google-ads", kampagne: "1", registriertAm: vor(8), eingerichtetAm: null },
  { userId: "c", kanal: "instagram", kampagne: null, registriertAm: vor(5), eingerichtetAm: vor(5) },
  { userId: "alt", kanal: "unbekannt", kampagne: null, registriertAm: vor(400), eingerichtetAm: vor(400) },
];
const zahlungen = [
  { userId: "a", kanal: "google-ads", kampagne: "1", art: "erst", plan: "monat", betragRappen: 3900, bezahltAm: vor(1), registriertAm: vor(10) },
  { userId: null, kanal: "google-ads", kampagne: "1", art: "verlaengerung", plan: "monat", betragRappen: 3900, bezahltAm: vor(2), registriertAm: vor(70) },
];
const kosten = [
  { datum: vor(3).toISOString().slice(0, 10), plattform: "google", kampagneId: "1", kampagneName: "Hyrox", kostenRappen: 5000, klicks: 40, impressionen: 900 },
  { datum: vor(40).toISOString().slice(0, 10), plattform: "google", kampagneId: "1", kampagneName: "Hyrox", kostenRappen: 9999, klicks: 1, impressionen: 1 },
];

test("Kanaltabelle: Zeitraum, Zahlende aus dem Zeitraum, CAC und ROAS nur mit Kosten", () => {
  const t = K.kanalTabelle({ regs, zahlungen, kosten, modellRappenJeMonat: MODELL, von: vor(30), bis: JETZT });
  const g = t.find((z) => z.kanal === "google-ads");
  assert.deepEqual([g.registrierungen, g.einrichtungen, g.zahlende, g.neueAbos], [2, 1, 1, 1]);
  assert.equal(g.kostenRappen, 5000, "die Kosten von vor 40 Tagen liegen ausserhalb");
  assert.equal(g.cacRappen, 5000);
  assert.equal(g.umsatzRappen, 7800, "auch die Verlaengerung eines geloeschten Kontos zaehlt");
  assert.ok(Math.abs(g.roas - g.rohertragRappen / 5000) < 1e-9);
  assert.equal(g.bezahlt, true);
  const i = t.find((z) => z.kanal === "instagram");
  assert.equal(i.roas, null, "ohne Kosten kein ROAS");
  assert.equal(t.some((z) => z.kanal === "unbekannt"), false, "die Registrierung von vor 400 Tagen liegt ausserhalb");
  assert.equal(t[0].kanal, "google-ads", "bezahlte Kanaele zuerst");
});

test("Kohorten: Rueckzahlung am Tag, an dem der Rohertrag die Kosten deckt — nicht vorher", () => {
  const r = [{ userId: "x", kanal: "meta-ads", kampagne: "9", registriertAm: new Date("2026-06-05T10:00:00Z"), eingerichtetAm: null }];
  const k = [{ datum: "2026-06-03", plattform: "meta", kampagneId: "9", kampagneName: "M", kostenRappen: 5000, klicks: 10, impressionen: 100 }];
  const z = [
    { userId: "x", kanal: "meta-ads", kampagne: "9", art: "erst", plan: "monat", betragRappen: 3900, bezahltAm: new Date("2026-07-05T10:00:00Z"), registriertAm: r[0].registriertAm },
    { userId: "x", kanal: "meta-ads", kampagne: "9", art: "verlaengerung", plan: "monat", betragRappen: 3900, bezahltAm: new Date("2026-08-04T10:00:00Z"), registriertAm: r[0].registriertAm },
  ];
  const [kh] = K.kohorten({ regs: r, zahlungen: z, kosten: k, modellRappenJeMonat: MODELL, jetzt: JETZT });
  assert.equal(kh.monat, "2026-06");
  assert.equal(kh.rohertrag30 > 0, true);
  assert.equal(kh.rueckzahlTage, 60, "erst die zweite Zahlung (Tag 60) deckt 50 CHF");
  assert.equal(kh.reif90, true);
  const [zus] = K.kohorten({ regs: r, zahlungen: z, kosten: k, modellRappenJeMonat: MODELL, jetzt: JETZT, zusammen: true });
  assert.equal(zus.kanal, "bezahlt");
});

test("Bilanz: das Ergebnis der Werbung zaehlt nur Rohertrag aus bezahlten Kanaelen", () => {
  const z = [...zahlungen, { userId: "c", kanal: "instagram", kampagne: null, art: "erst", plan: "jahr", betragRappen: 39900, bezahltAm: vor(1), registriertAm: vor(5) }];
  const b = K.bilanz({ regs, zahlungen: z, kosten, modellRappenJeMonat: MODELL, von: vor(30), bis: JETZT, agentenkostenUsd: 10, usdChf: 0.85 });
  assert.equal(b.agentenkostenRappen, 850);
  assert.ok(b.rohertragRappen > b.rohertragBezahltRappen, "Instagram zaehlt zum Gesamten, nicht zur Werbung");
  assert.equal(b.ergebnisBezahltRappen, b.rohertragBezahltRappen - 5000 - 850);
});

test("chf: Apostroph, zwei Stellen, kein Rundungsfehler bei .995", () => {
  assert.equal(K.chf(123456), "1'234.56 CHF");
  assert.equal(K.chf(-50), "−0.50 CHF");
  assert.equal(K.chf(99.5), "1.00 CHF");
  assert.equal(K.chf(0), "0.00 CHF");
});

// ── Selbstfinanzierungs-Regel ──────────────────────────────────────────────

const E = { werbungFreigegeben: true, startbudgetChf: 100, reinvestQuote: 0.7, deckelMonatChf: 500, rueckzahlTage: 90 };
const kohorte = (monat, kosten, rueck) => ({ monat, kanal: "bezahlt", registrierungen: 3, kostenRappen: kosten, rohertrag7: 0, rohertrag30: 0, rohertrag90: 0, rohertragBisher: 0, roas7: null, roas30: null, roas90: null, rueckzahlTage: rueck, reif90: true });

test("Budget: ohne Freigabe 0, ohne reife Kohorte das Startbudget", () => {
  assert.equal(L.werbebudget({ e: { ...E, werbungFreigegeben: false }, kohorten: [], rohertragBezahlt90Rappen: 99999, jetzt: JETZT }).budgetRappen, 0);
  const lernen = L.werbebudget({ e: E, kohorten: [kohorte("2026-09", 10000, 20)], rohertragBezahlt90Rappen: 99999, jetzt: JETZT });
  assert.deepEqual([lernen.budgetRappen, lernen.stufe], [10000, "lernen"], "September ist noch keine 90 Tage vorbei");
});

test("Budget: zurueckgezahlt in der Frist → Start + 70 % des Rohertrags, nie ueber dem Deckel", () => {
  const w = L.werbebudget({ e: E, kohorten: [kohorte("2026-06", 10000, 45)], rohertragBezahlt90Rappen: 20000, jetzt: JETZT });
  assert.deepEqual([w.budgetRappen, w.stufe], [10000 + 14000, "wachsen"]);
  const d = L.werbebudget({ e: E, kohorten: [kohorte("2026-06", 10000, 45)], rohertragBezahlt90Rappen: 900000, jetzt: JETZT });
  assert.equal(d.budgetRappen, 50000, "der Deckel gilt immer");
  assert.match(d.grund, /Deckel/);
});

test("Budget: nicht zurueckgezahlt → halten; 30 Tage ueber der Frist → halbes Startbudget", () => {
  const halten = L.werbebudget({ e: E, kohorten: [kohorte("2026-06", 10000, null)], rohertragBezahlt90Rappen: 99999, jetzt: JETZT });
  assert.deepEqual([halten.budgetRappen, halten.stufe], [10000, "halten"]);
  const senken = L.werbebudget({ e: E, kohorten: [kohorte("2026-05", 10000, 140)], rohertragBezahlt90Rappen: 99999, jetzt: JETZT });
  assert.deepEqual([senken.budgetRappen, senken.stufe], [5000, "senken"]);
});

test("Budget: eine Kohorte ist erst reif, wenn ihre Frist nach Monatsende vorbei ist", () => {
  const juli = L.werbebudget({ e: E, kohorten: [kohorte("2026-07", 10000, null)], rohertragBezahlt90Rappen: 0, jetzt: JETZT });
  assert.equal(juli.stufe, "lernen", "Juli endet am 1.8. — reif erst am 30.10.");
});

test("Budget: es zaehlt die JUENGSTE reife Kohorte", () => {
  const r = L.werbebudget({ e: E, kohorten: [kohorte("2026-04", 10000, 30), kohorte("2026-06", 10000, null)], rohertragBezahlt90Rappen: 5000, jetzt: JETZT });
  assert.equal(r.stufe, "halten");
});

test("Tempo: hoechstens ±20 % an einem Tag", () => {
  assert.equal(L.tempoErlaubt({ altRappen: 1000, neuRappen: 1200, maxAenderung: 0.2 }).ok, true);
  assert.equal(L.tempoErlaubt({ altRappen: 1000, neuRappen: 1201, maxAenderung: 0.2 }).ok, false);
  assert.equal(L.tempoErlaubt({ altRappen: 1000, neuRappen: 790, maxAenderung: 0.2 }).ok, false);
  assert.equal(L.tempoErlaubt({ altRappen: 1000, neuRappen: -1, maxAenderung: 0.2 }).ok, false);
});

test("Notbremse: gestern ueber 150 % des Tagesplans → alles; ohne Budget jeder Franken", () => {
  const gestern = vor(1).toISOString().slice(0, 10);
  const k = [{ datum: gestern, plattform: "google", kampagneId: "1", kampagneName: "", kostenRappen: 600, klicks: 0, impressionen: 0 }];
  assert.equal(L.notbremsen({ kosten: k, regs: [], e: { zielCacChf: 100, notbremseFaktor: 3 }, budgetRappen: 10000, jetzt: JETZT }).some((n) => n.art === "alles"), true, "6 CHF > 1.5 × 3.33 CHF");
  assert.equal(L.notbremsen({ kosten: k, regs: [], e: { zielCacChf: 100, notbremseFaktor: 3 }, budgetRappen: 20000, jetzt: JETZT }).some((n) => n.art === "alles"), false);
  assert.equal(L.notbremsen({ kosten: k, regs: [], e: { zielCacChf: 100, notbremseFaktor: 3 }, budgetRappen: 0, jetzt: JETZT }).some((n) => n.art === "alles"), true);
});

test("Notbremse: eine Kampagne ueber 3× Ziel je Einrichtung in 3 Tagen wird pausiert — Einrichtungen heben die Grenze", () => {
  const k = [1, 2, 3].map((t) => ({ datum: vor(t).toISOString().slice(0, 10), plattform: "meta", kampagneId: "77", kampagneName: "", kostenRappen: 1600, klicks: 0, impressionen: 0 }));
  const ohne = L.notbremsen({ kosten: k, regs: [], e: { zielCacChf: 100, notbremseFaktor: 3 }, budgetRappen: 1_000_000, jetzt: JETZT });
  assert.deepEqual(ohne.map((n) => [n.art, n.kampagneId]), [["kampagne", "77"]], "48 CHF > 3 × 15 CHF bei 0 Einrichtungen");
  const mit = L.notbremsen({
    kosten: k,
    regs: [{ userId: "a", kanal: "meta-ads", kampagne: "77", registriertAm: vor(2), eingerichtetAm: vor(2) }],
    e: { zielCacChf: 100, notbremseFaktor: 3 },
    budgetRappen: 1_000_000,
    jetzt: JETZT,
  });
  assert.equal(mit.length, 1, "1 Einrichtung: Grenze 45 CHF, 48 CHF reissen sie noch");
  const zwei = L.notbremsen({
    kosten: k,
    regs: ["a", "b"].map((u) => ({ userId: u, kanal: "meta-ads", kampagne: "77", registriertAm: vor(2), eingerichtetAm: vor(2) })),
    e: { zielCacChf: 100, notbremseFaktor: 3 },
    budgetRappen: 1_000_000,
    jetzt: JETZT,
  });
  assert.equal(zwei.length, 0);
});

test("Kapazitaet: Modellbudget ab 80 % oder weniger als 3 Strava-Plaetze stoppen Wachstum", () => {
  assert.equal(L.kapazitaetErlaubtWachstum({ stravaFrei: null, modellAnteil: 0.79 }).ok, true);
  assert.equal(L.kapazitaetErlaubtWachstum({ stravaFrei: null, modellAnteil: 0.8 }).ok, false);
  assert.equal(L.kapazitaetErlaubtWachstum({ stravaFrei: 2, modellAnteil: 0.1 }).ok, false);
  assert.equal(L.kapazitaetErlaubtWachstum({ stravaFrei: 3, modellAnteil: 0.1 }).ok, true);
});

// ── Takt ───────────────────────────────────────────────────────────────────

test("Takt: Zuercher Zeit, auch ueber die Zeitumstellung", () => {
  assert.equal(T.stundeZuerich(new Date("2026-10-09T04:30:00Z")), 6, "Sommerzeit UTC+2");
  assert.equal(T.stundeZuerich(new Date("2026-11-09T05:30:00Z")), 6, "Winterzeit UTC+1");
  assert.equal(T.tagesbeginnZuerich(new Date("2026-10-09T10:00:00Z")).toISOString(), "2026-10-08T22:00:00.000Z");
  assert.equal(T.tagesbeginnZuerich(new Date("2026-11-09T10:00:00Z")).toISOString(), "2026-11-08T23:00:00.000Z");
});

test("Takt: wer wann laeuft — Analyst vor dem CMO, keiner zweimal am Tag, Auftraege ausserhalb des Plans", () => {
  const freitag8 = new Date("2026-10-09T06:00:00Z"); // Fr 08:00 Zuerich
  const f = (o) => T.faelligeRollen({ jetzt: freitag8, heuteGelaufen: new Set(), mitAuftrag: new Set(), analystHeuteFertig: false, ...o }).map((x) => `${x.rolle}:${x.anlass}`);
  assert.deepEqual(f({}), ["analyst:takt", "google:takt", "meta:takt", "social:takt"], "Freitag: Social ja, SEO nein, CMO wartet auf den Analysten");
  assert.ok(f({ analystHeuteFertig: true }).includes("cmo:takt"));
  assert.ok(!f({ heuteGelaufen: new Set(["analyst"]) }).includes("analyst:takt"));
  assert.ok(f({ mitAuftrag: new Set(["designer"]) }).includes("designer:auftrag"));
  const frueh = T.faelligeRollen({ jetzt: new Date("2026-10-09T03:00:00Z"), heuteGelaufen: new Set(), mitAuftrag: new Set(), analystHeuteFertig: false });
  assert.deepEqual(frueh, [], "vor 6 Uhr laeuft niemand");
  const spaet = T.faelligeRollen({ jetzt: new Date("2026-10-09T20:30:00Z"), heuteGelaufen: new Set(), mitAuftrag: new Set(), analystHeuteFertig: false });
  assert.deepEqual(spaet, [], "ab 22 Uhr laeuft niemand mehr");
  const zehn = T.faelligeRollen({ jetzt: new Date("2026-10-09T08:00:00Z"), heuteGelaufen: new Set(), mitAuftrag: new Set(), analystHeuteFertig: false });
  assert.ok(zehn.some((x) => x.rolle === "cmo"), "ab 10 Uhr laeuft der CMO auch ohne Analysten");
  assert.ok(!f({}).some((x) => x.startsWith("recht")), "Marke & Recht laeuft nie im Takt");
});
