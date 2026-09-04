// Die reinen Bausteine der Trainingsplan-Seite (lib/planKlartext.ts): das
// Wochenband aus der Plansicht, die Schlagzeile, die Bilanz des Rueckblicks,
// der Saisonstrahl. Nichts davon braucht eine Datenbank.
import test from "node:test";
import assert from "node:assert/strict";
import {
  baueSaisonstrahl,
  baueWochenband,
  dauerKurz,
  strahlKurz,
  istRuhe,
  kurzTitel,
  planSchlagzeile,
  rueckblickBilanz,
  tageText,
  wochentagIndex,
} from "../lib/planKlartext.ts";

const heute = "2026-09-04"; // Freitag

function tag(date, title, extra = {}) {
  return {
    date,
    day: "x",
    title,
    detail: extra.detail ?? "",
    status: date === heute ? "heute" : "geplant",
    id: `id-${date}-${extra.slot ?? "g"}`,
    durationMin: "durationMin" in extra ? extra.durationMin : 60,
    sessionTyp: extra.sessionTyp ?? "z1z2",
    slot: extra.slot ?? "ganztags",
    startTime: extra.startTime ?? null,
    herkunft: extra.herkunft ?? "coach",
    wettkaempfe: extra.wettkaempfe ?? [],
    grob: extra.grob ?? false,
    pinned: extra.pinned ?? false,
    watchEligible: extra.watchEligible ?? false,
    watchStatus: extra.watchStatus ?? "none",
  };
}

test("Wochentag-Index: Montag 0, Sonntag 6 — der 04.09.2026 ist ein Freitag", () => {
  assert.equal(wochentagIndex("2026-09-04"), 4);
  assert.equal(wochentagIndex("2026-09-07"), 0);
  assert.equal(wochentagIndex("2026-09-06"), 6);
});

test("Wochenband: laeuft vom Montag dieser Woche bis zum Sonntag der Woche, in der der Plan endet", () => {
  const tage = [];
  for (let i = 0; i < 14; i++) {
    const d = new Date(Date.UTC(2026, 8, 4 + i)).toISOString().slice(0, 10);
    tage.push(tag(d, i % 3 === 2 ? "Ruhetag" : "Grundlage", { durationMin: i % 3 === 2 ? 0 : 45, sessionTyp: i % 3 === 2 ? "ruhe" : "z1z2", grob: i >= 7 }));
  }
  const band = baueWochenband({ tage, heute, budgetStunden: 6, rueckblick: [] });
  assert.equal(band.wochen.length, 3, "Fr 04.09. bis Do 17.09. beruehrt drei Kalenderwochen");
  assert.equal(band.wochen[0].montag, "2026-08-31");
  assert.equal(band.wochen[0].label, "Diese Woche");
  assert.equal(band.wochen[1].label, "Nächste Woche");
  assert.equal(band.wochen[2].label, "KW 38");
  assert.equal(band.planEnde, "2026-09-17");
  assert.equal(band.budgetMin, 360);
  // Tage nach dem Planende sind NICHT geplant — nichts sieht aus wie null
  const letzteWoche = band.wochen[2];
  assert.equal(letzteWoche.tage[3].date, "2026-09-17");
  assert.equal(letzteWoche.tage[3].geplant, true);
  assert.equal(letzteWoche.tage[4].geplant, false);
  // Vergangene Tage der laufenden Woche zaehlen nicht zum Umfang
  assert.equal(band.wochen[0].tage[0].vergangen, true);
  assert.equal(band.wochen[0].tage[4].heute, true);
});

test("Wochenband: Minuten nur ab heute und ohne Ruhetage; Dauer offen wird gezaehlt, nicht geraten", () => {
  const tage = [
    tag("2026-08-31", "Grundlage", { durationMin: 90 }), // Montag, vergangen
    tag("2026-09-04", "Schwelle", { durationMin: 60, sessionTyp: "schwelle" }),
    tag("2026-09-05", "Ruhetag", { durationMin: 0, sessionTyp: "ruhe" }),
    tag("2026-09-06", "Longrun", { durationMin: null }),
  ];
  const band = baueWochenband({ tage, heute, budgetStunden: null, rueckblick: [] });
  const w = band.wochen[0];
  assert.equal(w.minuten, 60);
  assert.equal(w.einheiten, 2);
  assert.equal(w.ohneDauer, 1);
  assert.equal(w.geplanteTage, 4);
  assert.equal(band.budgetMin, null);
  assert.equal(band.maxMin, 60, "Massstab mindestens 60, sonst die laengste Einheit");
});

test("Wochenband: der Rueckblick haengt an vergangenen Tagen, Wettkaempfe am Tag", () => {
  const tage = [
    tag("2026-09-02", "Intervalle", { sessionTyp: "hit" }),
    tag("2026-09-05", "Fussballspiel", { sessionTyp: "fix", wettkaempfe: [{ raceId: "r1", name: "FC Taegerig - FC X", priority: "C", kind: "wettkampf" }] }),
  ];
  const band = baueWochenband({
    tage,
    heute,
    budgetStunden: null,
    rueckblick: [{ date: "2026-09-02", day: "Mi", planned: "Intervalle", actual: "Lauf 8 km", outcome: "gemacht" }],
  });
  const mi = band.wochen[0].tage[2];
  assert.equal(mi.rueckblick, "gemacht");
  assert.equal(mi.rueckblickText, "Lauf 8 km");
  const sa = band.wochen[0].tage[5];
  // Der Wettkampf haengt an der Einheit, die ihn traegt — nicht daneben.
  assert.equal(sa.wettkaempfe.length, 0);
  assert.equal(sa.einheiten[0].wettkampf?.raceId, "r1");
  assert.equal(sa.rueckblick, null, "kuenftige Tage tragen keinen Rueckblick");
});

test("Wochenband: eine Woche nur aus gesaeten Standard-Zeilen heisst so, eine grobe Vorschau auch", () => {
  const tage = [
    tag("2026-09-07", "Grundlage", { herkunft: "standard", grob: true }),
    tag("2026-09-09", "Intervalle", { herkunft: "standard", grob: true, sessionTyp: "hit" }),
  ];
  const band = baueWochenband({ tage, heute, budgetStunden: null, rueckblick: [] });
  assert.equal(band.wochen[1].standard, true);
  assert.equal(band.wochen[1].grob, true);
  assert.equal(band.wochen[0].standard, false, "eine leere Woche ist weder Standard noch grob");
});

test("Schlagzeile: Phase als Kopf, die zwei tragenden Einheiten im Rest — Wettkampf und Intervalle vor der Grundlage", () => {
  const tage = [
    tag("2026-09-04", "Grundlage locker", { durationMin: 45 }),
    tag("2026-09-05", "Fussballspiel (Meisterschaft)", { sessionTyp: "fix", durationMin: 90, wettkaempfe: [{ raceId: "r", name: "FC Taegerig - FC X", priority: "C", kind: "wettkampf" }] }),
    tag("2026-09-06", "Longrun Zone 1-2 (locker)", { durationMin: 95 }),
  ];
  const band = baueWochenband({ tage, heute, budgetStunden: 7, rueckblick: [] });
  const s = planSchlagzeile(band, heute, "Aufbau");
  assert.equal(s.kopf, "Aufbau");
  assert.match(s.rest, /^— diese Woche 3 Std 50 Min: FC Taegerig - FC X am Samstag, Longrun Zone 1-2 am Sonntag\.$/);
});

test("Schlagzeile: ohne Phase traegt der Umfang den Kopf; bleiben weniger als zwei Tage, spricht sie ueber die naechste Woche", () => {
  const sonntag = "2026-09-06";
  const tage = [tag(sonntag, "Ruhetag", { durationMin: 0, sessionTyp: "ruhe" }), tag("2026-09-08", "Intervalle 6x800", { sessionTyp: "hit", durationMin: 60 }), tag("2026-09-10", "Grundlage", { durationMin: 50 })];
  const band = baueWochenband({ tage, heute: sonntag, budgetStunden: null, rueckblick: [] });
  const s = planSchlagzeile(band, sonntag, null);
  assert.equal(s.kopf, "Nächste Woche 1 Std 50 Min");
  assert.equal(s.rest, ": Intervalle 6x800 am Dienstag, Grundlage am Donnerstag.");
});

test("Schlagzeile: leerer Plan sagt das, statt etwas zu erfinden", () => {
  const band = baueWochenband({ tage: [], heute, budgetStunden: null, rueckblick: [] });
  const s = planSchlagzeile(band, heute, null);
  assert.equal(s.kopf, "Diese Woche");
  assert.match(s.rest, /noch nichts geplant/);
});

test("Rueckblick-Bilanz: Quote aus gemacht und halb teilweise, Ruhetage zaehlen nicht zum Nenner", () => {
  const b = rueckblickBilanz([
    { date: "a", day: "", planned: "", actual: null, outcome: "gemacht" },
    { date: "b", day: "", planned: "", actual: null, outcome: "gemacht" },
    { date: "c", day: "", planned: "", actual: null, outcome: "ausgefallen" },
    { date: "d", day: "", planned: "", actual: null, outcome: "teilweise" },
    { date: "e", day: "", planned: "", actual: null, outcome: "ruhetag" },
    { date: "f", day: "", planned: "", actual: null, outcome: "trotzdem trainiert" },
  ]);
  assert.deepEqual(b, { geplant: 4, gemacht: 2, ausgefallen: 1, teilweise: 1, trotzdem: 1, ruhetage: 2, quote: 63 });
  assert.equal(rueckblickBilanz([]).quote, null);
});

test("Saisonstrahl: von vier Wochen zurueck bis eine Woche nach dem letzten Termin, mindestens acht Wochen; Taper nur bei A/B", () => {
  const s = baueSaisonstrahl(
    [
      { id: "a", name: "Marathon", date: "2026-11-15", priority: "A", kind: "wettkampf" },
      { id: "c", name: "Match", date: "2026-09-12", priority: "C", kind: "wettkampf" },
      { id: "l", name: "Lager", date: "2026-10-01", endDate: "2026-10-07", priority: "C", kind: "trainingslager" },
      { id: "alt", name: "Vorbei", date: "2026-08-01", priority: "B", kind: "wettkampf" },
    ],
    heute,
    14,
  );
  assert.equal(s.von, "2026-08-21");
  assert.equal(s.bis, "2026-11-22");
  assert.deepEqual(
    s.marker.map((m) => m.id),
    ["c", "l", "a"],
    "der Termin vom 01.08. liegt vor dem Fenster und faellt weg",
  );
  const a = s.marker.find((m) => m.id === "a");
  assert.ok(a.taperVon != null && a.taperVon < a.x, "A-Wettkampf hat ein Taper-Fenster davor");
  assert.equal(s.marker.find((m) => m.id === "c").taperVon, null);
  assert.equal(s.marker.find((m) => m.id === "l").taperVon, null);
  assert.ok(s.heuteX > 0 && s.heuteX < 1);
  assert.deepEqual(
    s.monate.map((m) => m.label),
    ["Sep", "Okt", "Nov"],
  );
  // ohne Termin: acht Wochen
  const leer = baueSaisonstrahl([], heute, 7);
  assert.equal(leer.bis, "2026-10-30");
  assert.equal(leer.marker.length, 0);
});

test("Kleinkram: istRuhe, kurzTitel, tageText", () => {
  assert.equal(istRuhe({ typ: "ruhe" }), true);
  assert.equal(istRuhe({ dauerMin: 0, titel: "Regeneration" }), true);
  assert.equal(istRuhe({ dauerMin: null, titel: "Ruhetag" }), true);
  assert.equal(istRuhe({ dauerMin: null, titel: "Longrun" }), false);
  assert.equal(istRuhe({ dauerMin: 45, titel: "Ruhetag?" }), false, "eine Dauer schlaegt den Titel");
  assert.equal(kurzTitel("Longrun Zone 1-2 (locker)"), "Longrun Zone 1-2");
  assert.equal(kurzTitel("Intervalle 6x800m"), "Intervalle 6x800m");
  assert.equal(tageText(0), "heute");
  assert.equal(tageText(1), "morgen");
  assert.equal(tageText(5), "in 5 Tagen");
  assert.equal(tageText(21), "in 3 Wochen");
  assert.equal(tageText(-3), "vor 3 Tagen");
});

test("Saisonstrahl: nur was den Jahresaufbau steuert traegt immer einen Namen — der Rest nur mit Abstand", () => {
  // Fuenf Vereinstermine im Wochenabstand plus ein A-Wettkampf: bei zwoelf
  // Terminen lagen die Namen sonst uebereinander und keiner war lesbar.
  const dicht = [];
  for (let i = 0; i < 5; i++) {
    const d = new Date(Date.UTC(2026, 8, 10 + i * 7)).toISOString().slice(0, 10);
    dicht.push({ id: `c${i}`, name: `FC Taegerig 1a (4.) - Gegner ${i} (7.)`, date: d, priority: "C", kind: "wettkampf" });
  }
  dicht.push({ id: "a", name: "Zürich Marathon", date: "2026-11-15", priority: "A", kind: "wettkampf" });
  dicht.push({ id: "l", name: "Trainingslager Tessin", date: "2026-10-01", endDate: "2026-10-07", priority: "C", kind: "trainingslager" });
  const s = baueSaisonstrahl(dicht, heute, 14);
  const a = s.marker.find((m) => m.id === "a");
  const lager = s.marker.find((m) => m.id === "l");
  assert.equal(a.zeigeName, true, "der A-Wettkampf traegt immer einen Namen");
  assert.equal(lager.zeigeName, true, "das Lager auch");
  assert.equal(lager.bisX > lager.x, true, "das Lager hat eine Ausdehnung auf der Achse");
  // Von den fuenf dichten C-Terminen bekommt nicht jeder einen Namen.
  const cMitName = s.marker.filter((m) => m.priority === "C" && m.kind === "wettkampf" && m.zeigeName).length;
  assert.ok(cMitName < 5, `von fuenf dichten Terminen tragen ${cMitName} einen Namen`);
  // Zwei benannte Nachbarn stehen nie auf derselben Seite der Achse.
  const benannt = s.marker.filter((m) => m.zeigeName);
  for (let i = 1; i < benannt.length; i++) {
    if (benannt[i].x - benannt[i - 1].x < 0.115) {
      assert.notEqual(benannt[i].oben, benannt[i - 1].oben, "zwei nahe Namen stehen auf derselben Seite");
    }
  }
});

test("Saisonstrahl: Taper und Vorbereitung kommen fertig gerechnet an und werden durchgereicht", () => {
  const s = baueSaisonstrahl(
    [
      {
        id: "a",
        name: "Marathon",
        date: "2026-09-18",
        priority: "A",
        kind: "wettkampf",
        taperPhase: "beginn",
        taperNote: "A-Wettkampf-Taper hat begonnen.",
        vorbereitungText: "Hitzeblock läuft.",
        notiz: "42.2 km",
        sport: "Laufsport",
        hatStrecke: true,
      },
    ],
    heute,
    14,
  );
  const m = s.marker[0];
  assert.equal(m.taperNote, "A-Wettkampf-Taper hat begonnen.");
  assert.equal(m.vorbereitungText, "Hitzeblock läuft.");
  assert.equal(m.notiz, "42.2 km");
  assert.equal(m.sport, "Laufsport");
  assert.equal(m.hatStrecke, true);
  assert.equal(m.tage, 14);
});

test("Strahl-Kurzname: Klammern weg, Vereinspaare beidseitig gekuerzt statt hinten abgeschnitten", () => {
  assert.equal(strahlKurz("FC Tägerig 1a (4.) - FC Meisterschwanden 1b (4.)"), "FC Täge… – FC Meis…");
  assert.equal(strahlKurz("Zürich Marathon"), "Zürich Marathon");
  assert.equal(strahlKurz("Gippingen Stauseelauf (Halbmarathon)"), "Gippingen Stauseela…");
  assert.equal(strahlKurz("Gippingen Stauseelauf (Halbmarathon)", 26), "Gippingen Stauseelauf", "ein A-Wettkampf steht meist allein und darf laenger sein");
  assert.equal(strahlKurz("Ein sehr langer Einzelname ohne Paar"), "Ein sehr langer Ein…");
});

test("Wochenband: der Wettkampf gehoert der Einheit, die ihn traegt — nicht zusaetzlich daneben", () => {
  // Der gemeldete Fall: am 12.09. stand das Fussballspiel als Wettkampf-Zeile
  // UND als Fix-Einheit im Block darunter. Zweimal dieselbe Verabredung.
  const wk = { raceId: "r1", name: "FC Taegerig - FC Wohlen", priority: "C", kind: null };
  const tage = [tag("2026-09-12", "Fussballspiel", { sessionTyp: "fix", wettkaempfe: [wk] })];
  const band = baueWochenband({ tage, heute, budgetStunden: null, rueckblick: [] });
  const t = band.wochen.flatMap((w) => w.tage).find((x) => x.date === "2026-09-12");
  assert.equal(t.wettkaempfe.length, 0, "keine zweite Zeile daneben");
  assert.equal(t.einheiten[0].wettkampf?.raceId, "r1", "der Block traegt ihn");
});

test("Wochenband: ein Wettkampf OHNE eigene Einheit bleibt am Tag stehen", () => {
  const wk = { raceId: "r2", name: "Stadtlauf", priority: "B", kind: null };
  const tage = [tag("2026-09-12", "Longrun", { sessionTyp: "z1z2", wettkaempfe: [wk] })];
  const band = baueWochenband({ tage, heute, budgetStunden: null, rueckblick: [] });
  const t = band.wochen.flatMap((w) => w.tage).find((x) => x.date === "2026-09-12");
  assert.equal(t.wettkaempfe.length, 1, "ein Longrun traegt keinen Wettkampf");
  assert.equal(t.einheiten[0].wettkampf, null);
});

test("Wochenband: eine abgesagte Einheit traegt ihren Grund mit", () => {
  const tage = [tag("2026-09-04", "Fussballspiel", { sessionTyp: "fix" })];
  tage[0].outcome = "ausgefallen";
  tage[0].outcomeNote = "Spiel abgesagt";
  const band = baueWochenband({ tage, heute, budgetStunden: null, rueckblick: [] });
  const e = band.wochen.flatMap((w) => w.tage).find((x) => x.date === "2026-09-04").einheiten[0];
  assert.equal(e.outcome, "ausgefallen");
  assert.equal(e.outcomeNote, "Spiel abgesagt");
});

test("Dauer: nie als Dezimalstunde — 78 Min sind '1 Std 18 Min', nicht '1,3 h'", () => {
  assert.equal(dauerKurz(45), "45 Min");
  assert.equal(dauerKurz(59), "59 Min");
  assert.equal(dauerKurz(60), "1 Std");
  assert.equal(dauerKurz(78), "1 Std 18 Min");
  assert.equal(dauerKurz(90), "1 Std 30 Min");
  assert.equal(dauerKurz(120), "2 Std");
  assert.equal(dauerKurz(228), "3 Std 48 Min");
  assert.equal(dauerKurz(0), "0 Min");
  // Keine Ausgabe enthaelt ein Komma — das war die eigentliche Beschwerde.
  for (const m of [45, 78, 90, 120, 228, 355]) assert.ok(!dauerKurz(m).includes(","), `${m} ohne Komma`);
});

test("Doppelbelastung: die Reihenfolge ist morgens vor abends, und beide sind unterscheidbar", () => {
  const zeile = (titel, slot, startTime = null) => ({
    date: "2026-09-04",
    day: "Fr",
    title: titel,
    detail: "",
    status: "heute",
    id: `id-${slot}`,
    durationMin: 50,
    sessionTyp: slot === "am" ? "z1z2" : "kraft",
    slot,
    startTime,
    herkunft: "coach",
    wettkaempfe: [],
    grob: false,
    pinned: false,
    watchEligible: false,
    watchStatus: "none",
  });
  // So kommen sie aus der Datenbank (slotSortSql: am=0, ganztags=1, pm=2).
  const band = baueWochenband({
    tage: [zeile("Longrun", "am"), zeile("Rumpf und Beine", "pm", "18:30")],
    heute: "2026-09-04",
    budgetStunden: null,
    rueckblick: [],
  });
  const t = band.wochen.flatMap((w) => w.tage).find((x) => x.date === "2026-09-04");
  assert.deepEqual(
    t.einheiten.map((e) => [e.titel, e.slot, e.startTime]),
    [
      ["Longrun", "am", null],
      ["Rumpf und Beine", "pm", "18:30"],
    ],
    "die Reihenfolge bleibt erhalten, und Slot wie Uhrzeit stehen fuer die Anzeige bereit",
  );
  assert.equal(t.einheiten.length, 2);
});
