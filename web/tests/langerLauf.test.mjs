// Der lange Lauf je Woche (lib/langerLauf.ts, Entscheid vom 17.11.2026, Koordination im Auftrag
// von Fynn): fuer Laufsport und Triathlon steht in jeder normalen Woche ein langer Lauf — "lang"
// ab dem 1.15-Fachen des Medians seiner Laeufe der letzten acht Wochen, dieselbe Schwelle wie
// "laengste" in der Trainingsrealitaet. Weich wie eine fehlende Qualitaet: Warnung auf /plan,
// Zweitversuch im Neuaufbau, kein Netz.
//
// Anlass: Fynn lief vom 28.09. bis 15.11.2026 keinen Lauf ueber 60 Minuten; kein Code verlangte
// einen langen Lauf (Bericht .local/analyse-longrun-velo-2026-11-15.md).
import { test } from "node:test";
import assert from "node:assert/strict";

const L = await import("../lib/langerLauf.ts");
const { baueWochenKontext } = await import("../lib/planPruefKontext.ts");
const { wochenBilanzen, langerLaufBefund, wochenvertragAuftrag } = await import("../lib/wochenvertrag.ts");
const { pruefePlan } = await import("../lib/planSanity.ts");
const { shiftIsoDate } = await import("../lib/time.ts");

const HEUTE = "2026-11-16"; // ein Montag
const lauf = (date, durationMin) => ({ date, type: "running", title: "Lauf", durationMin, distanceKm: durationMin / 6 });
// Fynns Wirklichkeit im Kleinen: lockere Laeufe um 40 Minuten, der laengste 50.
const LAEUFE = [lauf("2026-10-20", 40), lauf("2026-10-25", 43), lauf("2026-11-01", 45), lauf("2026-11-05", 38), lauf("2026-11-09", 50)];

test("was lang ist, kommt aus seinen Laeufen: ab dem 1.15-Fachen des Medians, keine feste Minutenzahl", () => {
  assert.deepEqual(L.langerLaufSoll("laufsport", LAEUFE, HEUTE), { abMin: 50, laengsteMin: 50, medianMin: 43 });
  assert.deepEqual(L.langerLaufSoll("triathlon", LAEUFE, HEUTE)?.abMin, 50, "Triathlon mit seinem Lauf");
  assert.equal(L.langerLaufSoll("radsport", LAEUFE, HEUTE), null, "nur Laufsport und Triathlon");
  assert.equal(L.langerLaufSoll("laufsport", LAEUFE.slice(0, 2), HEUTE), null, "unter drei Laeufen ist lang nicht zu rechnen");
  assert.equal(L.langerLaufSoll("laufsport", [], HEUTE), null);
});

const SOLL = (o = {}) => () => ({ kraft: null, qualitaet: null, ausnahmen: o.ausnahmen ?? [], langerLauf: { abMin: 50, laengsteMin: 50, medianMin: 43 } });
const woche = (titel = {}, dauer = {}) =>
  ["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29"].map((d) => ({
    date: d,
    title: titel[d] ?? "Lockerer Lauf",
    sessionTyp: "z1z2",
    durationMin: dauer[d] ?? 40,
  }));
const bilanz = (zeilen, o = {}) => wochenBilanzen({ zeilen, heute: HEUTE, soll: SOLL(o) }).find((b) => b.montag === "2026-11-23");

test("eine Woche ohne Lauf ab der Schwelle ist ein Befund — in seinen Worten und als Auftrag", () => {
  const ohne = langerLaufBefund(bilanz(woche()));
  assert.ok(ohne);
  assert.match(ohne.athletenText, /^In der Woche ab Mo 23\.11\. steht kein langer Lauf im Plan \(ab 50 Minuten, gemessen an deinen Läufen der letzten acht Wochen\)/);
  assert.match(ohne.text, /kein langer Lauf geplant — in jeder normalen Woche steht einer, ab 50 Min/);
  assert.equal(langerLaufBefund(bilanz(woche({}, { "2026-11-29": 60 }))), null, "ein Lauf von 60 Minuten am Sonntag");
  assert.equal(langerLaufBefund(bilanz(woche({}, { "2026-11-29": 50 }))), null, "genau die Schwelle zaehlt");
  // Ein Ersatz aufs Rad ist kein Lauf.
  assert.ok(langerLaufBefund(bilanz(woche({ "2026-11-29": "Locker aufs Rad statt Longrun" }, { "2026-11-29": 90 }))));
  // Ausgefallen zaehlt nicht.
  const ausgefallen = woche({}, { "2026-11-29": 70 }).map((z) => (z.date === "2026-11-29" ? { ...z, outcome: "ausgefallen" } : z));
  assert.ok(langerLaufBefund(bilanz(ausgefallen)));
  const auftrag = wochenvertragAuftrag({ soll: SOLL(), heute: "2026-11-23", tage: 7 });
  assert.match(auftrag, /Langer Lauf: einer ab 50 Min \(sein laengster der letzten acht Wochen: 50 Min; von dort hoechstens \+10 %/);
});

test("was ihn ruhen laesst: Entlastung, Taper, Krankheit, Beschwerde — aus Struktur", () => {
  for (const art of ["deload", "taper", "krank", "beschwerde", "lager", "wiedereinstieg"]) {
    const b = bilanz(woche(), { ausnahmen: [{ art, von: "2026-11-23", bis: "2026-11-29", grund: art, gilt: ["qualitaet"] }] });
    assert.equal(langerLaufBefund(b), null, art);
    assert.equal(b.langerLauf.ausgenommen, art);
  }
  // Eine Regel-Ausnahme (vereinbart: keine Kraft) laesst ihn nicht ruhen.
  assert.ok(langerLaufBefund(bilanz(woche(), { ausnahmen: [{ art: "regel", von: "2026-11-23", bis: "2026-11-29", grund: "vereinbart", gilt: ["kraft"] }] })));
});

test("/plan zeigt es als Warnung mit eigener Art, dieselbe Bilanz wie der Zweitversuch", async () => {
  const befunde = pruefePlan(woche(), { einheiten: 0, gruppen: [] }, { wochen: { soll: SOLL(), heute: HEUTE } });
  const ll = befunde.filter((b) => b.wochenregel === "langerLauf");
  assert.equal(ll.length, 1);
  assert.equal(ll[0].stufe, "warnung");
  assert.equal(ll[0].woche, "2026-11-23");
  const { wochenLueckenImVorschlag } = await import("../lib/plan.ts");
  const TAG = { "2026-11-23": "Mo", "2026-11-24": "Di", "2026-11-25": "Mi", "2026-11-26": "Do", "2026-11-27": "Fr", "2026-11-28": "Sa", "2026-11-29": "So" };
  const vorschlag = (zeilen) => zeilen.map((r) => ({ ...r, day: TAG[r.date], watchEligible: false }));
  const kontext = { wochen: { soll: SOLL(), heute: HEUTE } };
  const norm = { von: "2026-11-23", tage: 7 };
  assert.ok(wochenLueckenImVorschlag(vorschlag(woche()), [], null, "amateur", norm, kontext).some((t) => /kein langer Lauf geplant/.test(t)));
  assert.equal(wochenLueckenImVorschlag(vorschlag(woche({}, { "2026-11-29": 65 })), [], null, "amateur", norm, kontext).some((t) => /kein langer Lauf/.test(t)), false);
});

test("im Pruef-Kontext: Laufsport und Triathlon ja, Rad und die Fundamentphase nein", () => {
  const PROFIL = (o = {}) => ({ sport: "laufsport", level: "amateur", memberSince: new Date("2026-01-05T00:00:00Z"), birthYear: 1990, weeklyGoalHours: 6, trainingSkeleton: null, beschwerden: null, ...o });
  const baue = (profile) => baueWochenKontext({ profile, races: [], heute: HEUTE, aktivitaeten: LAEUFE, krank: false, terminTage: [], rennserien: [] });
  const montag = "2026-11-23";
  assert.deepEqual(baue(PROFIL()).soll(montag, shiftIsoDate(montag, 6)).langerLauf, { abMin: 50, laengsteMin: 50, medianMin: 43 });
  assert.equal(baue(PROFIL({ sport: "radsport" })).soll(montag, shiftIsoDate(montag, 6)).langerLauf, undefined);
  const fundament = baue(PROFIL({ fundament: { art: "wiedereinstieg", beginn: "2026-11-10", quelle: "werkzeug", pauseWochen: 14 } }));
  assert.equal(fundament.soll(montag, shiftIsoDate(montag, 6)).langerLauf, undefined, "die Fundamentphase hat ihre eigenen Regeln");
});
