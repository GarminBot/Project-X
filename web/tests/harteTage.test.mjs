// Abstand geht vor Anzahl.
//
// Der Wochenvertrag zaehlt, wie viele Qualitaetsreize eine Kalenderwoche traegt.
// Den ABSTAND kannte er nicht. Fehlte gegen Wochenende ein vereinbarter Reiz,
// legte die Planung ihn auf den einzigen freien Tag — den nach einem harten —
// und strich dafuer die lange Einheit. Und der feste Termin einer intensiven
// Nebensportart zaehlte gar nicht als harter Tag: der Reiz am Vortag galt als
// "frei daneben".
//
// Die Regel: zwischen zwei harten Tagen liegen mindestens 48 Stunden (ab 45
// Jahren 72), gezaehlt ueber die Wochengrenze und mit Wettkampf, Fahrtag und dem
// festen Termin einer intensiven Nebensportart. Passt ein Reiz nicht mehr mit
// Abstand in die Woche, verfaellt er.
//
// Alle Daten erfunden. Mo 05.10.2026 bis So 11.10.2026, davor und danach je eine Woche.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// lib/wochenvertragNetz.ts laedt die Datenbank beim Import. Nur gegen die lokale.
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
assert.match(process.env.DATABASE_URL ?? "", /localhost|127\.0\.0\.1/, "nur gegen die lokale Datenbank");

const { ABSTAND_TAGE, harteTage, abstandsVerstoesse, erzwingeAbstand, reizPlaetze, abstandAuftrag } = await import("../lib/harteTage.ts");
const { wochenBilanzen, qualitaetBefund, wendeRegelnAn } = await import("../lib/wochenvertrag.ts");
const { pruefePlan, athletenZeile } = await import("../lib/planSanity.ts");
const { sportFamilie } = await import("../lib/sportFamilie.ts");
const { normalisiereSkelett, wochenregelText } = await import("../lib/skeleton.ts");
const { wochenregelnAusEingabe } = await import("../lib/settingsTool.ts");
const { lockerStattHart } = await import("../lib/wochenvertragNetz.ts");

const MO = "2026-10-05";
const DI = "2026-10-06";
const MI = "2026-10-07";
const DO = "2026-10-08";
const FR = "2026-10-09";
const SA = "2026-10-10";
const SO = "2026-10-11";
const MO2 = "2026-10-12";
const SO0 = "2026-10-04";

const z = (date, sessionTyp, title, extra = {}) => ({ date, sessionTyp, title, detail: "", ...extra });
const hit = (date, extra = {}) => z(date, "hit", "VO2max-Intervalle", { arbeitMin: 16, ...extra });
const schwelle = (date, extra = {}) => z(date, "schwelle", "Schwellenlauf", { arbeitMin: 24, ...extra });
const locker = (date, extra = {}) => z(date, "z1z2", "Lockerer Dauerlauf", extra);
const ruhe = (date) => z(date, "ruhe", "Ruhetag");
const k = (extra = {}) => ({ heute: MO, mindestTage: ABSTAND_TAGE, ...extra });

test("Was ein harter Tag ist", async (t) => {
  await t.test("Schwelle und HIT der Planung — und was davon feststeht", () => {
    const tage = harteTage([hit(DI), schwelle(DO, { pinned: true }), locker(MI), ruhe(FR)], k());
    assert.deepEqual([...tage.keys()].sort(), [DI, DO]);
    assert.equal(tage.get(DI).reize.length, 1);
    assert.equal(tage.get(DI).gegeben, false);
    assert.equal(tage.get(DO).festeReize.length, 1, "vereinbart: steht fest");
    assert.equal(tage.get(DO).reize.length, 0);
  });

  await t.test("Vergangenes steht fest, Ausgefallenes zaehlt nicht", () => {
    const tage = harteTage([hit(SO0), hit(MO, { outcome: "ausgefallen" })], k({ heute: DI }));
    assert.deepEqual([...tage.keys()], [SO0]);
    assert.equal(tage.get(SO0).festeReize.length, 1);
  });

  await t.test("unter der Mindestdosis ist es kein harter Tag (Steigerungen vor dem Rennen, kurz antippen)", () => {
    assert.equal(harteTage([z(FR, "hit", "Aktivierung mit Steigerungen", { arbeitMin: 4 })], k()).size, 0);
    assert.equal(harteTage([z(FR, "schwelle", "Kurz antippen", { arbeitMin: 8 })], k()).size, 0);
    // An der Dosis und ohne Angabe (Altbestand) zaehlt die Einheit.
    assert.equal(harteTage([z(FR, "hit", "Intervalle", { arbeitMin: 12 })], k()).size, 1);
    assert.equal(harteTage([z(FR, "hit", "Intervalle")], k()).size, 1);
  });

  await t.test("der feste Termin einer intensiven Nebensportart zaehlt — ein Lauftreff nicht von selbst", () => {
    assert.equal(sportFamilie("Matchli (freiwillig)"), "fussball");
    const tage = harteTage([z(MI, "fix", "Matchli (freiwillig)"), z(DO, "fix", "Lauftreff"), z(FR, "fix", "Fussballtraining Verein")], k());
    assert.deepEqual([...tage.keys()].sort(), [MI, FR]);
    assert.equal(tage.get(MI).gegeben, true);
    // Sagt das Skelett, der Termin sei hart, zaehlt auch der Lauftreff.
    const mitSkelett = harteTage([z(DO, "fix", "Lauftreff")], k({ harterFixTag: (d) => d === DO }));
    assert.equal(mitSkelett.get(DO)?.gegeben, true);
    // Nur als fester Termin: ein lockerer Lauf mit "Match" im Titel ist kein harter Tag.
    assert.equal(harteTage([z(DO, "z1z2", "Auslaufen nach dem Match")], k()).size, 0);
  });

  await t.test("der harte feste Termin des Skeletts zaehlt, wie auch immer seine Zeile getippt ist", () => {
    const mi = { harterFixTag: (d) => d === MI };
    // Die Zeile des Modells deckt den Termin ab, traegt aber einen anderen Typ.
    const getippt = harteTage([locker(DI), z(MI, "z1z2", "Matchli"), locker(FR)], k(mi));
    assert.equal(getippt.get(MI)?.gegeben, true);
    // Am Tag steht (noch) gar keine Zeile — zwischen dem ersten und dem letzten Tag der Zeilen.
    const fehlt = harteTage([locker(DI), locker(FR)], k({ harterFixTag: (d) => d === MI || d === SO }));
    assert.deepEqual([...fehlt.keys()], [MI], "der Sonntag liegt hinter der letzten Zeile");
    // Steht am Tag nur ein Ruhetag, ist der Termin fuer dieses Datum abgesagt.
    assert.equal(harteTage([locker(DI), ruhe(MI), locker(FR)], k(mi)).size, 0);
    assert.equal(harteTage([locker(DI), z(MI, "fix", "Matchli", { outcome: "ausgefallen" }), locker(FR)], k(mi)).size, 0);
    // Und damit weicht der Reiz am Vortag auch dann, wenn die Zeile des Termins fehlt.
    assert.equal(abstandsVerstoesse([hit(DI), locker(DO)], k(mi))[0]?.ziel, DI);
  });

  await t.test("Fahrtag, Wettkampf, Renntag aus dem Kalender, gestern aufgezeichnet", () => {
    const tage = harteTage(
      [z(SA, "fix", "Motocross Moto-Serie"), z(MI, "z1z2", "Lockerer Lauf (Ersatz für MX)"), z(FR, "wettkampf", "Stadtlauf")],
      k({ heute: DI, renntage: new Set([SO]), aufgezeichnetHart: new Set([MO, DO]) }),
    );
    assert.deepEqual([...tage.keys()].sort(), [MO, FR, SA, SO], "der Ersatz-Lauf ist kein Fahrtag; eine Aufzeichnung zaehlt nur VOR heute");
    for (const d of [MO, FR, SA, SO]) assert.equal(tage.get(d).gegeben, true, d);
  });
});

test("Paare, die zu dicht liegen", async (t) => {
  await t.test("der Fall: Schwelle am Samstag vereinbart, der zweite Reiz am Sonntag dahinter", () => {
    const v = abstandsVerstoesse([schwelle(SA, { pinned: true }), hit(SO)], k({ heute: SA }));
    assert.equal(v.length, 1);
    assert.equal(v[0].vor, SA);
    assert.equal(v[0].nach, SO);
    assert.equal(v[0].abstandTage, 1);
    assert.equal(v[0].ziel, SO, "es weicht die Einheit, die die Planung aendern darf");
    assert.equal(v[0].behebbar, true);
    assert.equal(v[0].athletenText, null);
    assert.match(v[0].text, /mindestens 48 h/);
    assert.match(v[0].text, /VERFAELLT/);
  });

  await t.test("der Reiz am Vortag eines festen Termins: der Reiz weicht, nicht der Termin", () => {
    const v = abstandsVerstoesse([hit(DI), z(MI, "fix", "Matchli (freiwillig)")], k());
    assert.equal(v.length, 1);
    assert.equal(v[0].ziel, DI);
    // Und am Tag danach ebenso.
    const danach = abstandsVerstoesse([z(MI, "fix", "Matchli (freiwillig)"), hit(DO)], k());
    assert.equal(danach[0].ziel, DO);
  });

  await t.test("48 Stunden reichen — ab 45 Jahren nicht", () => {
    const zeilen = [hit(DI), schwelle(DO)];
    assert.deepEqual(abstandsVerstoesse(zeilen, k()), []);
    const masters = abstandsVerstoesse(zeilen, k({ mindestTage: 3 }));
    assert.equal(masters.length, 1);
    assert.match(masters[0].text, /mindestens 72 h/);
    assert.deepEqual(abstandsVerstoesse([hit(DI), schwelle(FR)], k({ mindestTage: 3 })), []);
  });

  await t.test("ueber die Wochengrenze: der Sonntag zaehlt fuer den Montag", () => {
    const v = abstandsVerstoesse([hit(SO), schwelle(MO2)], k());
    assert.equal(v.length, 1);
    assert.equal(v[0].ziel, MO2);
  });

  await t.test("gestern hart (aufgezeichnet oder im Plan gestanden): heute weicht", () => {
    const aufz = abstandsVerstoesse([hit(DI)], k({ heute: DI, aufgezeichnetHart: new Set([MO]) }));
    assert.equal(aufz.length, 1);
    assert.equal(aufz[0].ziel, DI);
    const plan = abstandsVerstoesse([hit(MO), hit(DI)], k({ heute: DI }));
    assert.equal(plan[0].ziel, DI, "der Reiz von gestern ist geschehen");
    // Zwei vergangene Tage sind kein Befund mehr.
    assert.deepEqual(abstandsVerstoesse([hit(MO), hit(DI)], k({ heute: MI })), []);
  });

  await t.test("was der Athlet selbst so hat, ist kein Planungsfehler", () => {
    assert.deepEqual(abstandsVerstoesse([z(SA, "fix", "Motocross Moto-Serie"), z(SO, "fix", "Motocross Moto-Serie")], k()), [], "zwei Fahrtage");
    assert.deepEqual(abstandsVerstoesse([z(DI, "fix", "Fussballtraining"), z(MI, "fix", "Fussballtraining")], k()), [], "zwei Vereinstrainings");
    assert.deepEqual(abstandsVerstoesse([z(SA, "wettkampf", "Rennen 1"), z(SO, "wettkampf", "Rennen 2")], k()), [], "ein Rennwochenende");
  });

  await t.test("Technik unter Ermuedung: dieser Fahrtag folgt mit Absicht auf den harten Tag", () => {
    const mx10 = z(MI, "fix", "Motocross — MX10 (Technik unter Ermüdung)");
    assert.equal(harteTage([mx10], k()).get(MI).nachHartGeplant, true);
    assert.deepEqual(abstandsVerstoesse([hit(DI), mx10], k()), [], "die dosierte Ausnahme der Frische-Hierarchie");
    // Die Bezeichnung darf auch im Text der Einheit stehen.
    assert.deepEqual(abstandsVerstoesse([hit(DI), z(MI, "fix", "Motocross Moto-Serie", { detail: "Baustein MX 10: Fatigue Technique, dosiert." })], k()), []);
    // Ein gewoehnlicher Fahrtag am selben Platz ist ein Verstoss, und es weicht der Reiz davor.
    assert.equal(abstandsVerstoesse([hit(DI), z(MI, "fix", "Motocross Moto-Serie")], k())[0].ziel, DI);
    // Fuer den Tag DANACH zaehlt auch dieser Fahrtag wie jeder andere.
    assert.equal(abstandsVerstoesse([mx10, hit(DO)], k())[0].ziel, DO);
    // Und die Sicherung laesst die harte Einheit davor stehen.
    const r = erzwingeAbstand([hit(DI), mx10, locker(DO)], k(), (zeile) => ({ ...zeile, sessionTyp: "z1z2", arbeitMin: null }));
    assert.deepEqual(r.geaendert, []);
  });

  await t.test("beide Seiten vereinbart: kein zweiter Versuch, aber der Athlet erfaehrt es", () => {
    const v = abstandsVerstoesse([schwelle(SA, { pinned: true }), hit(SO, { pinned: true })], k());
    assert.equal(v.length, 1);
    assert.equal(v[0].ziel, null);
    assert.equal(v[0].behebbar, false);
    assert.match(v[0].athletenText, /nur 24 Stunden nach dem harten Tag vom Sa 10\.10\., und beide stehen fest/);
    assert.match(v[0].athletenText, /mindestens 48 Stunden/);
    assert.doesNotMatch(v[0].athletenText, /R-\d|ae|oe|ue(?!r)|VERFAELLT/);
    // Ist der fruehere Tag schon geschehen, steht nur noch der spaetere zur Wahl.
    const gestern = abstandsVerstoesse([schwelle(SA), hit(SO, { pinned: true })], k({ heute: SO }));
    assert.equal(gestern[0].ziel, null);
    assert.match(gestern[0].athletenText, /und er steht fest/);
    assert.match(gestern[0].athletenText, /wenn du ihn verschieben oder locker machen willst/);
    assert.doesNotMatch(gestern[0].athletenText, /R-\d|ae|oe|ue(?!r)|VERFAELLT/);
  });

  await t.test("weichen kann nur ein Tag, der allein durch veraenderbare Einheiten hart ist", () => {
    // Intervalle am Morgen eines Matchtags: der Tag bliebe ohne sie genauso hart.
    // Es weicht der Reiz am Vortag — nicht der am Matchtag.
    const matchtag = [hit(DI), schwelle(MI, { slot: "am" }), z(MI, "fix", "Matchli (freiwillig)", { slot: "pm" })];
    const v = abstandsVerstoesse(matchtag, k());
    assert.equal(v.length, 1);
    assert.equal(v[0].ziel, DI);
    assert.match(v[0].text, /Mi 07\.10\. \("Matchli \(freiwillig\)"\)/, "genannt wird der Termin, nicht der Reiz daneben");
    // Neben einer vereinbarten harten Einheit am selben Tag ebenso.
    const paar = [hit(DI), hit(MI, { slot: "am", pinned: true }), schwelle(MI, { slot: "pm" })];
    assert.equal(abstandsVerstoesse(paar, k())[0].ziel, DI);
    // Steht der Vortag auch fest, bleibt nichts zu aendern: der Athlet entscheidet.
    const fest = abstandsVerstoesse([hit(DI, { pinned: true }), schwelle(MI, { slot: "am" }), z(MI, "fix", "Matchli", { slot: "pm" })], k());
    assert.equal(fest[0].ziel, null);
    // Zwei Termintage in Folge sind die Struktur des Athleten — auch mit einem Reiz dazu.
    assert.deepEqual(abstandsVerstoesse([z(DI, "fix", "Fussballtraining", { slot: "pm" }), hit(DI, { slot: "am" }), z(MI, "fix", "Fussballtraining")], k()), []);
  });

  await t.test("Blockwoche, Lager und Rennserie haben ihre eigene Struktur", () => {
    const zeilen = [hit(DI), hit(MI), hit(DO)];
    const inBlock = (d) => d >= MO && d <= SO;
    assert.deepEqual(abstandsVerstoesse(zeilen, k({ blockwocheAm: inBlock, blockMindestTage: null })), []);
    // Ein reduzierter Block (Masters) verlangt den verteilten Abstand.
    assert.equal(abstandsVerstoesse(zeilen, k({ mindestTage: 3, blockwocheAm: inBlock, blockMindestTage: 2 })).length, 2);
    // Der Montag NACH der Blockwoche gehoert nicht mehr dazu.
    const nachBlock = abstandsVerstoesse([hit(SO), hit(MO2)], k({ blockwocheAm: inBlock, blockMindestTage: null }));
    assert.equal(nachBlock.length, 1);
    assert.deepEqual(abstandsVerstoesse(zeilen, k({ ausgenommenAm: inBlock })), []);
  });
});

test("Die letzte Sicherung: die harte Einheit wird eine lockere", async (t) => {
  const ersatz = (zeile) => ({ ...zeile, sessionTyp: "z1z2", title: "locker", arbeitMin: null });

  await t.test("von drei harten Tagen in Folge weicht nur der mittlere", () => {
    const r = erzwingeAbstand([hit(DI), hit(MI), hit(DO), locker(FR)], k(), ersatz);
    assert.deepEqual(r.geaendert.map((g) => g.datum), [MI]);
    assert.deepEqual(r.zeilen.map((x) => x.sessionTyp), ["hit", "z1z2", "hit", "z1z2"]);
    assert.deepEqual(abstandsVerstoesse(r.zeilen, k()), []);
    // Die falsche Fassung daneben: jedes gemeldete Paar einzeln beheben haette zwei Reize gekostet.
    assert.equal(abstandsVerstoesse([hit(DI), hit(MI), hit(DO)], k()).length, 2);
  });

  await t.test("Vereinbartes und feste Termine bleiben, die andere Seite weicht", () => {
    const sa = erzwingeAbstand([schwelle(SA, { pinned: true }), hit(SO)], k(), ersatz);
    assert.deepEqual(sa.geaendert.map((g) => g.datum), [SO]);
    assert.equal(sa.zeilen[0].sessionTyp, "schwelle");
    const fest = erzwingeAbstand([hit(DI, { fest: true }), hit(MI)], k(), ersatz);
    assert.deepEqual(fest.geaendert.map((g) => g.datum), [MI]);
    const termin = erzwingeAbstand([hit(DI), z(MI, "fix", "Matchli (freiwillig)"), hit(DO)], k(), ersatz);
    assert.deepEqual(termin.geaendert.map((g) => g.datum).sort(), [DI, DO]);
    assert.equal(termin.zeilen[1].sessionTyp, "fix");
  });

  await t.test("am Matchtag bleiben die Intervalle vom Morgen, der Reiz am Vortag weicht", () => {
    const r = erzwingeAbstand([hit(DI), schwelle(MI, { slot: "am" }), z(MI, "fix", "Matchli (freiwillig)", { slot: "pm" }), locker(DO)], k(), ersatz);
    assert.deepEqual(r.geaendert.map((g) => g.datum), [DI]);
    assert.deepEqual(r.zeilen.map((x) => x.sessionTyp), ["z1z2", "schwelle", "fix", "z1z2"]);
  });

  await t.test("stehen beide Seiten fest, aendert der Code nichts", () => {
    const zeilen = [schwelle(SA, { pinned: true }), hit(SO, { pinned: true })];
    const r = erzwingeAbstand(zeilen, k(), ersatz);
    assert.deepEqual(r.geaendert, []);
    assert.deepEqual(r.zeilen, zeilen);
  });

  await t.test("der harte Tag von gestern zaehlt fuer heute — er kommt als Zeile DAVOR", () => {
    const heute = k({ heute: DI });
    const mit = erzwingeAbstand([hit(DI), locker(MI)], heute, ersatz, [hit(MO)]);
    assert.deepEqual(mit.geaendert.map((g) => g.datum), [DI]);
    // Ohne die Zeilen davor sieht die Sicherung den Montag nicht.
    assert.deepEqual(erzwingeAbstand([hit(DI), locker(MI)], heute, ersatz).geaendert, []);
  });

  await t.test("ein Ersatz, der den Typ nicht aendert, laeuft nicht endlos", () => {
    const r = erzwingeAbstand([hit(DI), hit(MI)], k(), (zeile) => zeile);
    assert.equal(r.geaendert.length, 1);
  });

  await t.test("lockerStattHart: in den Worten des Athleten, die Dauer bleibt", () => {
    const hart = { date: SO, day: "So", title: "Bossi-Variation (VO2max)", detail: "5×5 Min …", watchEligible: true, watchSport: "running", slot: "ganztags", sessionTyp: "hit", durationMin: 65, arbeitMin: 25, startTime: "09:00" };
    const neu = lockerStattHart(hart, { mindestTage: 2 });
    assert.equal(neu.sessionTyp, "z1z2");
    assert.equal(neu.arbeitMin, null);
    assert.equal(neu.durationMin, 65);
    assert.equal(neu.title, "Lockerer Dauerlauf");
    assert.equal(neu.startTime, "09:00");
    assert.equal(neu.watchEligible, true);
    assert.match(neu.detail, /mindestens 48 Stunden/);
    assert.match(neu.detail, /gleichmässig/);
    assert.doesNotMatch(neu.detail, /R-\d|Abschnitt|ß|ae|oe|ue(?!r)/);
    assert.equal(lockerStattHart({ ...hart, title: "Longride — Sub-Schwellen-Blöcke", watchSport: "cycling", durationMin: 160 }, { mindestTage: 3 }).title, "Lockere Ausfahrt");
    assert.match(lockerStattHart(hart, { mindestTage: 3 }).detail, /mindestens 72 Stunden/);
    assert.equal(lockerStattHart({ ...hart, title: "Kurzintervalle", watchSport: undefined }, { mindestTage: 2 }).title, "Lockere Einheit");
    // Der Ersatz ist selbst kein harter Tag mehr.
    assert.equal(harteTage([neu], k()).size, 0);
  });
});

test("Wo in der Woche noch ein Reiz Platz hat", async (t) => {
  await t.test("Samstag hart, heute Samstag: kein Platz mehr — der Reiz verfaellt", () => {
    const zeilen = [locker(MO), locker(DI), locker(MI), ruhe(DO), locker(FR), schwelle(SA, { pinned: true }), locker(SO)];
    assert.deepEqual(reizPlaetze(zeilen, k({ heute: SA }), MO, SO), []);
  });

  await t.test("mit einem festen harten Termin am Mittwoch: Montag und ab Freitag", () => {
    const zeilen = [locker(MO), locker(DI), z(MI, "fix", "Matchli (freiwillig)"), ruhe(DO), locker(FR), locker(SA), locker(SO)];
    assert.deepEqual(reizPlaetze(zeilen, k(), MO, SO), [MO, FR, SA, SO]);
    // Ab 45 Jahren liegt der Montag zu nah (48 h statt 72).
    assert.deepEqual(reizPlaetze(zeilen, k({ mindestTage: 3 }), MO, SO), [SA, SO]);
  });

  await t.test("nur Tage ab heute, nichts Vereinbartes, kein fester Termin, nichts Gesperrtes", () => {
    const zeilen = [locker(MO), locker(DI), locker(MI), locker(DO, { pinned: true }), z(FR, "fix", "Lauftreff"), locker(SA), locker(SO)];
    assert.deepEqual(reizPlaetze(zeilen, k({ heute: MI }), MO, SO), [MI, SA, SO]);
    assert.deepEqual(reizPlaetze(zeilen, k({ heute: MI }), MO, SO, (d) => d === SA), [MI, SO]);
  });

  await t.test("in der Blockwoche sperrt ein harter Nachbar den Platz nicht — ausser im reduzierten Block", () => {
    const zeilen = [locker(MO), hit(DI), locker(MI), hit(DO), locker(FR), locker(SA), locker(SO)];
    const inBlock = (d) => d >= MO && d <= SO;
    assert.deepEqual(reizPlaetze(zeilen, k(), MO, SO), [SA, SO], "ohne Blockwoche: nur mit 48 h Abstand");
    assert.deepEqual(reizPlaetze(zeilen, k({ blockwocheAm: inBlock, blockMindestTage: null }), MO, SO), [MO, MI, FR, SA, SO]);
    assert.deepEqual(reizPlaetze(zeilen, k({ mindestTage: 3, blockwocheAm: inBlock, blockMindestTage: 2 }), MO, SO), [SA, SO]);
    // Der harte Sonntag DAVOR gehoert nicht zur Blockwoche: der Montag bleibt gesperrt.
    assert.deepEqual(reizPlaetze([hit(SO0), ...zeilen], k({ blockwocheAm: inBlock, blockMindestTage: null }), MO, SO), [MI, FR, SA, SO]);
  });

  await t.test("der harte Tag der Folgewoche und der von gestern zaehlen mit", () => {
    const zeilen = [locker(SA), locker(SO), hit(MO2)];
    assert.deepEqual(reizPlaetze(zeilen, k({ heute: SA }), MO, SO), [SA]);
    assert.deepEqual(reizPlaetze([locker(DI), locker(MI)], k({ heute: DI, aufgezeichnetHart: new Set([MO]) }), MO, MI), [MI]);
  });
});

test("Der Wochenvertrag: ohne Platz ist die fehlende Zahl kein Befund", async (t) => {
  const soll = () => ({ kraft: null, qualitaet: { min: 2, max: 2, vereinbart: true }, ausnahmen: [] });
  const woche = [locker(MO), locker(DI), locker(MI), ruhe(DO), locker(FR), schwelle(SA), locker(SO)];
  const bilanz = (reizPlaetzeFn) => wochenBilanzen({ zeilen: woche, heute: MO, soll, vergangenesGeliefert: true, reizPlaetze: reizPlaetzeFn })[0];

  await t.test("mit Platz steht der Befund wie bisher", () => {
    const b = bilanz(() => [MO, DI, MI]);
    assert.deepEqual(b.qualitaet.platz, [MO, DI, MI]);
    assert.ok(qualitaetBefund(b));
  });

  await t.test("ohne Platz verfaellt der Reiz", () => {
    const b = bilanz(() => []);
    assert.equal(b.qualitaet.ist, 1);
    assert.deepEqual(b.qualitaet.platz, []);
    assert.equal(qualitaetBefund(b), null);
  });

  await t.test("kennt der Aufrufer den Abstand nicht, gilt die Zahl wie bisher", () => {
    const b = bilanz(undefined);
    assert.equal(b.qualitaet.platz, null);
    assert.ok(qualitaetBefund(b));
  });
});

test("Eine Wochenregel mit Beginn gilt erst ab ihrer Woche", () => {
  const basis = { kraft: null, qualitaet: { min: 1, max: 1 }, ausnahmen: [] };
  const regel = [{ typ: "qualitaet", min: 2, max: 2, ab: MO2 }];
  // Die laufende Woche (bis So 11.10.) behaelt ihren Standardwert.
  assert.deepEqual(wendeRegelnAn(basis, regel, MO, SO).qualitaet, { min: 1, max: 1 });
  // Die Woche ab dem 12.10. traegt die Abmachung.
  assert.deepEqual(wendeRegelnAn(basis, regel, MO2, "2026-10-18").qualitaet, { min: 2, max: 2, vereinbart: true });
  // Ohne Beginn gilt sie sofort (wie bisher).
  assert.equal(wendeRegelnAn(basis, [{ typ: "qualitaet", min: 2, max: 2 }], MO, SO).qualitaet.vereinbart, true);
  // Ein Beginn mitten in der Woche: die Woche zaehlt, sobald ein Tag von ihr im Zeitraum liegt.
  assert.equal(wendeRegelnAn(basis, [{ typ: "qualitaet", min: 2, max: 2, ab: FR }], MO, SO).qualitaet.vereinbart, true);

  // Das Skelett behaelt den Beginn, der Text nennt ihn.
  const s = normalisiereSkelett({ eintraege: [], wochenregeln: [{ typ: "qualitaet", min: 2, max: 2, ab: MO2 }] });
  assert.equal(s.wochenregeln[0].ab, MO2);
  assert.match(wochenregelText(s.wochenregeln[0]), /je Woche ab 2026-10-12, dauerhaft/);
  // Ein Beginn nach dem Ende ergaebe eine Regel, die nie gilt: er faellt weg.
  assert.equal(normalisiereSkelett({ eintraege: [], wochenregeln: [{ typ: "kraft", min: 2, ab: "2026-11-01", bis: "2026-10-20" }] }).wochenregeln[0].ab, undefined);

  // Das Werkzeug: ein Beginn in der Zukunft wird gespeichert, einer von heute oder frueher sagt nichts.
  const zukunft = wochenregelnAusEingabe([{ typ: "qualitaet", min: 2, max: 2, ab: MO2 }], MI);
  assert.deepEqual(zukunft.abgelehnt, []);
  assert.equal(zukunft.regeln[0].ab, MO2);
  assert.equal(wochenregelnAusEingabe([{ typ: "qualitaet", min: 2, ab: MO }], MI).regeln[0].ab, undefined);
  assert.equal(wochenregelnAusEingabe([{ typ: "qualitaet", min: 2, ab: "naechste Woche" }], MI).abgelehnt.length, 1);
  assert.equal(wochenregelnAusEingabe([{ typ: "kraft", min: 2, ab: "2026-11-01", bis: "2026-10-20" }], MI).abgelehnt.length, 1);
});

test("In der Plan-Pruefung: der Befund, und was der Athlet davon sieht", async (t) => {
  const LEER = { tage: 0, einheiten: 0, minutenProWoche: 0, laengsteEinheitMin: 0, gruppen: [], hardware: { radPowermeter: false, laufLeistung: false } };
  const soll = () => ({ kraft: null, qualitaet: null, ausnahmen: [] });
  const ctx = (extra = {}) => ({ wochen: { soll, heute: SA, vergangenesGeliefert: true }, abstand: { mindestTage: 2 }, ...extra });
  const tag = (zeile) => ({ ...zeile, durationMin: 60 });

  await t.test("zwei harte Tage in Folge ergeben eine Warnung fuer den Coach, keinen Text fuer den Athleten", () => {
    const befunde = pruefePlan([tag(schwelle(SA, { pinned: true })), tag(hit(SO)), tag(locker(MO2))], LEER, ctx()).filter((b) => b.abstand);
    assert.equal(befunde.length, 1);
    assert.equal(befunde[0].stufe, "warnung");
    assert.deepEqual(befunde[0].abstand, { vor: SA, nach: SO, ziel: SO });
    assert.equal(athletenZeile(befunde[0]), null, "ein Verstoss fuehrt zur Korrektur, nicht zu einem Hinweis auf der Seite");
  });

  await t.test("stehen beide Seiten fest, liest der Athlet es in seinen Worten", () => {
    const befunde = pruefePlan([tag(schwelle(SA, { pinned: true })), tag(hit(SO, { pinned: true }))], LEER, ctx()).filter((b) => b.abstand);
    assert.equal(befunde.length, 1);
    assert.equal(befunde[0].abstand.ziel, null);
    assert.match(athletenZeile(befunde[0]), /beide stehen fest/);
  });

  await t.test("der harte Tag von gestern kommt aus den vergangenen Planzeilen", () => {
    const mitGestern = ctx({ vorwoche: [{ date: FR, title: "VO2max-Intervalle", detail: "", sessionTyp: "hit", arbeitMin: 16 }] });
    const befunde = pruefePlan([tag(schwelle(SA)), tag(locker(SO))], LEER, mitGestern).filter((b) => b.abstand);
    assert.equal(befunde.length, 1);
    assert.deepEqual(befunde[0].abstand, { vor: FR, nach: SA, ziel: SA });
    // Ausgefallen heisst: gestern war nicht hart.
    const ausgefallen = ctx({ vorwoche: [{ date: FR, title: "VO2max-Intervalle", detail: "", sessionTyp: "hit", arbeitMin: 16, outcome: "ausgefallen" }] });
    assert.deepEqual(pruefePlan([tag(schwelle(SA)), tag(locker(SO))], LEER, ausgefallen).filter((b) => b.abstand), []);
  });

  await t.test("ab 45 meldet die Masters-Pruefung das Paar — dann steht es hier nicht ein zweites Mal", async () => {
    const { mastersPruefKontext } = await import("../lib/masters.ts");
    const { istBlockwoche } = await import("../lib/zyklus.ts");
    const seit = new Date("2026-01-12T00:00:00Z");
    assert.equal(istBlockwoche(seit, MO, "amateur"), false, "Voraussetzung: keine Blockwoche");
    const masters = mastersPruefKontext({ alter: 50, sport: "laufsport", level: "amateur", wochenstunden: 10, memberSince: seit, vergangen: [], heute: MO });
    const c = { sport: "laufsport", masters, wochen: { soll, heute: MO, vergangenesGeliefert: true }, abstand: { mindestTage: 3 } };
    // Dienstag und Donnerstag: 48 h, ab 45 zu dicht — innerhalb der ersten sieben Plantage.
    const woche = [locker(MO), hit(DI), locker(MI), schwelle(DO), locker(FR), locker(SA), locker(SO)].map(tag);
    const alle = pruefePlan(woche, LEER, c);
    assert.equal(alle.filter((b) => /72 h zwischen harten Tagen/.test(b.text) && !b.abstand).length, 1, "die Masters-Pruefung meldet es");
    assert.deepEqual(alle.filter((b) => b.abstand), [], "und der Abstand nicht noch einmal");
    // Jenseits der ersten sieben Plantage sieht die Masters-Pruefung nicht hin — dort meldet der Abstand.
    const spaeter = [...woche.map((x) => (x.sessionTyp === "z1z2" ? x : { ...x, sessionTyp: "z1z2", title: "Lockerer Dauerlauf", arbeitMin: null })), tag(hit("2026-10-13")), tag(schwelle("2026-10-15"))];
    const zweite = pruefePlan(spaeter, LEER, c).filter((b) => b.abstand);
    assert.equal(zweite.length, 1);
    assert.deepEqual(zweite[0].abstand, { vor: "2026-10-13", nach: "2026-10-15", ziel: "2026-10-15" });
  });

  await t.test("ohne den Abstands-Kontext laeuft die Pruefung nicht", () => {
    const ohne = { wochen: { soll, heute: SA, vergangenesGeliefert: true } };
    assert.deepEqual(pruefePlan([tag(schwelle(SA)), tag(hit(SO))], LEER, ohne).filter((b) => b.abstand), []);
  });

  await t.test("mit vereinbarter Wochenzahl und ohne Platz: weder der Abstand noch die Zahl ist ein Befund", () => {
    const zwei = () => ({ kraft: null, qualitaet: { min: 2, max: 2, vereinbart: true }, ausnahmen: [] });
    const c = { wochen: { soll: zwei, heute: SA, vergangenesGeliefert: true }, abstand: { mindestTage: 2 }, vorwoche: [MO, DI, MI, DO, FR].map((d) => ({ date: d, title: "Lockerer Dauerlauf", detail: "", sessionTyp: "z1z2" })) };
    const befunde = pruefePlan([tag(schwelle(SA, { pinned: true })), tag(locker(SO))], LEER, c);
    assert.deepEqual(befunde.filter((b) => b.wochenregel === "qualitaet"), [], "der zweite Reiz hat keinen Platz mehr: er verfaellt");
    assert.deepEqual(befunde.filter((b) => /vorgesehen sind/.test(b.text)), [], "auch nicht als Hinweis mit dem Standardwert");
    assert.deepEqual(befunde.filter((b) => b.abstand), []);
    // Die Gegenprobe: ohne den Abstands-Kontext meldete die Zahl weiter "fehlt".
    const ohne = { ...c, abstand: null };
    assert.equal(pruefePlan([tag(schwelle(SA, { pinned: true })), tag(locker(SO))], LEER, ohne).filter((b) => b.wochenregel === "qualitaet").length, 1);
  });
});

test("Auch der Standardwert verlangt keinen Reiz, fuer den kein Platz mehr ist", () => {
  const LEER = { tage: 0, einheiten: 0, minutenProWoche: 0, laengsteEinheitMin: 0, gruppen: [], hardware: { radPowermeter: false, laufLeistung: false } };
  // Nicht vereinbart: der Standardwert "mindestens eine harte Einheit". Heute Samstag, die
  // Woche hat keine; der Samstag ist vereinbart locker, der Sonntag liegt vor dem harten Montag.
  const eins = () => ({ kraft: null, qualitaet: { min: 1, max: 2 }, ausnahmen: [] });
  const vorwoche = [MO, DI, MI, DO, FR].map((d) => ({ date: d, title: "Lockerer Dauerlauf", detail: "", sessionTyp: "z1z2" }));
  const plan = [locker(SA, { pinned: true }), locker(SO), hit(MO2)].map((zeile) => ({ ...zeile, durationMin: 60 }));
  const mit = pruefePlan(plan, LEER, { wochen: { soll: eins, heute: SA, vergangenesGeliefert: true }, abstand: { mindestTage: 2 }, vorwoche });
  assert.deepEqual(mit.filter((b) => /vorgesehen sind/.test(b.text)), [], "kein Platz mit Abstand: der Reiz verfaellt");
  // Die Gegenprobe: ohne den Abstands-Kontext steht der Hinweis da.
  const ohne = pruefePlan(plan, LEER, { wochen: { soll: eins, heute: SA, vergangenesGeliefert: true }, vorwoche });
  assert.equal(ohne.filter((b) => /Woche ab 2026-10-05.*vorgesehen sind/.test(b.text)).length, 1);
});

test("Der Zweitversuch zaehlt auf dem Endzustand: der feste Termin, den erst die Normalisierung setzt, zaehlt mit", async () => {
  const { abstandsVerstoesseImVorschlag } = await import("../lib/plan.ts");
  const skelett = normalisiereSkelett({ eintraege: [{ tag: "Mi", rolle: "fix", hinweis: "Matchli (freiwillig)" }] });
  const soll = () => ({ kraft: null, qualitaet: null, ausnahmen: [] });
  const kontext = { wochen: { soll, heute: MO, vergangenesGeliefert: true }, abstand: { mindestTage: 2 } };
  const v = (date, sessionTyp, title, extra = {}) => ({ date, title, detail: "Text", sessionTyp, durationMin: 60, arbeitMin: sessionTyp === "hit" ? 16 : sessionTyp === "schwelle" ? 24 : null, ...extra });
  // Der Mittwoch fehlt im Vorschlag — den Termin setzt die Normalisierung.
  const vorschlag = [v(MO, "z1z2", "Lockerer Dauerlauf"), v(DI, "hit", "VO2max-Intervalle"), v(DO, "z1z2", "Lockerer Dauerlauf"), v(FR, "ruhe", "Ruhetag", { durationMin: 0 }), v(SA, "schwelle", "Schwellenlauf"), v(SO, "z1z2", "Langer Lauf", { durationMin: 100 })];
  const norm = { von: MO, tage: 7 };
  const texte = abstandsVerstoesseImVorschlag(vorschlag, [], skelett, "amateur", norm, kontext);
  assert.equal(texte.length, 1, JSON.stringify(texte));
  assert.match(texte[0], /Mi 07\.10\./);
  assert.match(texte[0], /Mach aus der harten Einheit am Di 06\.10\. eine lockere/);
  // Mit dem Reiz am Montag statt am Dienstag ist der Vorschlag in Ordnung.
  const gut = vorschlag.map((x) => (x.date === DI ? v(DI, "z1z2", "Lockerer Dauerlauf") : x.date === MO ? v(MO, "hit", "VO2max-Intervalle") : x));
  assert.deepEqual(abstandsVerstoesseImVorschlag(gut, [], skelett, "amateur", norm, kontext), []);
  // Stehen beide Seiten fest (vereinbart), kann ein zweiter Versuch nichts aendern: es zaehlt nicht.
  const vereinbart = [
    { id: "a", date: SA, title: "Schwellenlauf", slot: "ganztags", sessionTyp: "schwelle", durationMin: 60, arbeitMin: 24 },
    { id: "b", date: SO, title: "VO2max-Intervalle", slot: "ganztags", sessionTyp: "hit", durationMin: 60, arbeitMin: 16 },
  ];
  assert.deepEqual(abstandsVerstoesseImVorschlag([v(FR, "z1z2", "Lockerer Dauerlauf")], vereinbart, null, "amateur", norm, kontext), []);
  // Und neben EINER vereinbarten harten Einheit weicht die des Vorschlags.
  const neben = abstandsVerstoesseImVorschlag([v(SO, "hit", "VO2max-Intervalle")], [vereinbart[0]], null, "amateur", norm, kontext);
  assert.equal(neben.length, 1);
  assert.match(neben[0], /harten Einheit am So 11\.10\./);
  // Ohne den Abstands-Kontext zaehlt nichts.
  assert.deepEqual(abstandsVerstoesseImVorschlag(vorschlag, [], skelett, "amateur", norm, { wochen: kontext.wochen }), []);
});

test("Der Auftrag ans Planungsmodell nennt die Regel und die harten Tage, die feststehen", () => {
  const text = abstandAuftrag([schwelle(SA, { pinned: true }), hit(SO0)], k({ heute: MO, harterFixTag: (d) => d === MI || d === "2026-10-14", renntage: new Set(["2026-10-18"]) }), MO, "2026-10-18");
  assert.match(text, /## Abstand harter Tage/);
  assert.match(text, /mindestens 48 h/);
  assert.match(text, /VERFAELLT/);
  assert.match(text, /So 04\.10\.: VO2max-Intervalle \(schon geschehen\)/);
  assert.match(text, /Mi 07\.10\.: fester Termin/);
  assert.match(text, /Mi 14\.10\.: fester Termin/, "auch in der zweiten Woche des Fensters");
  assert.match(text, /Sa 10\.10\.: Schwellenlauf/);
  assert.match(text, /So 18\.10\.: Wettkampf/);
  // Ohne feste harte Tage steht nur die Regel da.
  assert.doesNotMatch(abstandAuftrag([], k(), MO, SO), /stehen fest/);
});
