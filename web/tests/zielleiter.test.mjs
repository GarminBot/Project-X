// Die Zielleiter und die Renneinteilung (lib/zielleiter.ts, lib/ziellage.ts, R-133/R-134,
// 26.12.2026): Standort mit Spanne, Abstand, Stufen und Renntag zu jedem Ziel, mit oder ohne Datum.
//
// Der Athlet ist erfunden (tests/zielHilfe.mjs): 5 km in 20:00 im Test, Ziel 10 km in 35:00.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { erwartetIn, leiterTeile, rennstrecke, rennzielSek, wettkampftempoZeile, zielleiter } from "../lib/zielleiter.ts";
import { antwortAufTest, antwortAufZiel, renneinteilungBlock, rennantwort, zielantwort, zieldatum, ziellageBloecke, zielleiterBlock, zielmassAus } from "../lib/ziellage.ts";
import { blockRegeln } from "../lib/blockRegeln.ts";
import { shiftIsoDate } from "../lib/time.ts";
import { DORFLAUF, HEUTE, lage, laeufe, prognose, SCHWELLEN } from "./zielHilfe.mjs";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const leiter = (goal, o = {}) => lage({ goal, races: [], ...o }).leiter;
const lauf = (km, zeitSek, label) => ({ art: "lauf", km, zeitSek, label });

// ── DAS ZIEL ─────────────────────────────────────────────────────────────────

test("Woran ein Ziel gemessen wird: Zeit, Strecke, Watt, Massstab oder nichts", () => {
  assert.deepEqual([zielmassAus("10 km unter 35 Minuten", "laufsport").art, zielmassAus("10 km unter 35 Minuten", "laufsport").mass.zeitSek], ["zahl", 2100]);
  assert.equal(zielmassAus("FTP 300 W", "radsport").mass.ftpWatt, 300);
  assert.deepEqual([zielmassAus("Bestzeit über 10 km", "laufsport").art, zielmassAus("Bestzeit über 10 km", "laufsport").mass.km], ["strecke", 10]);
  assert.equal(zielmassAus("fitter werden", "laufsport").art, "massstab");
  assert.equal(zielmassAus("fitter werden", "radsport").mass.art, "ftp");
  assert.equal(zielmassAus("stärker werden", "fitness").art, "ohne");
});

test("Ein Datum im Zieltext, das vorbei ist, ergibt keine Leiter mehr", () => {
  assert.equal(zieldatum("Halbmarathon am 16.11.26"), "2026-11-16");
  const z = lage({ goal: "Halbmarathon am 16.11.26", races: [] });
  assert.equal(z.leiter, null);
  assert.match(zielleiterBlock(z), /ein Datum, das vorbei ist \(16\.11\.\)/);
  assert.ok(lage({ goal: "Halbmarathon am 16.05.27 in 1:29", races: [] }).leiter);
});

test("Die Strecke eines Wettkampfs: Streckenprofil, Eckdaten, Name, Notiz, sonst offen", () => {
  const r = (o) => rennstrecke({ ...DORFLAUF, note: null, ...o });
  assert.equal(r({}), null, "ein Name ohne Strecke");
  assert.equal(r({ note: "7.5 km, flach" }).km, 7.5);
  assert.equal(r({ name: "Halbmarathon Musterstadt" }).km, 21.0975);
  assert.deepEqual(r({ name: "Halbmarathon Musterstadt", eckdaten: { distanzKm: 12, hmAuf: 480 } }), { km: 12, label: "12 km", hoehenmeterJeKm: 40 }, "die Eckdaten gehen vor");
  assert.equal(r({ note: "Distanz offen (Marathon / Halbmarathon / 10 km)" }), null);
  assert.equal(r({ note: "Distanz noch offen, Halbmarathon oder 10 km" }), null, "auch ohne Klammer");
  assert.equal(r({ note: "4:00/km, rund 30:00" }).km, 7.5, "aus Tempo und Zeit");
  assert.equal(r({ note: "Training: 5 km pro Woche" }), null);
  assert.equal(rennstrecke({ ...DORFLAUF, sport: "triathlon" }), null, "eine von drei Strecken");
});

test("Die Zielzeit eines Wettkampfs: die Notiz, dann der Zieltext fuer dieselbe Strecke; nie die Startzeit", () => {
  const s = { km: 7.5, label: "7.5 km", hoehenmeterJeKm: null };
  assert.equal(rennzielSek({ ...DORFLAUF, note: "Ziel: Durchschnitt 4:00/km (ca. 30:07)" }, s), 1807);
  assert.equal(rennzielSek({ ...DORFLAUF, note: "Start 9:15. Zielzeit 31:00" }, s), 1860);
  // Was zuerst steht, ist das Ziel; das Tempo vom Vorjahr dahinter nicht.
  assert.equal(rennzielSek({ ...DORFLAUF, note: "Ziel 31:00, Vorjahr 33:00 (4:24/km)" }, s), 1860);
  assert.equal(rennzielSek({ ...DORFLAUF, note: "Ziel unter 32 Min, Vorjahr 4:24/km" }, s), 1920);
  assert.equal(rennzielSek({ ...DORFLAUF, note: "Ziel 4:00/km, Vorjahr 33:00" }, s), 1800);
  assert.equal(rennzielSek({ ...DORFLAUF, note: "Start/Ziel beim Schulhaus, 9:15 Uhr" }, s), null);
  assert.equal(rennzielSek({ ...DORFLAUF, note: null }, { km: 10, label: "10 km" }, "10 km unter 35 Minuten"), 2100);
  assert.equal(rennzielSek({ ...DORFLAUF, note: null }, s, "10 km unter 35 Minuten"), null, "35:00 gelten fuer 10 km");
  // Eine Zeit, die ueber diese Strecke niemand laeuft, ist keine Zielzeit.
  for (const note of ["Zielzeit 2:10", "Ziel 95:00"]) assert.equal(rennzielSek({ ...DORFLAUF, note }, s), null, note);
});

// ── DIE LEITER ───────────────────────────────────────────────────────────────

test("Ein Ziel ohne Datum: Standort als Spanne, Abstand, Stufen, und der Abstand ist gross", () => {
  const l = leiter("10 km unter 35 Minuten");
  assert.equal(l.lage, "weit");
  assert.deepEqual([l.standort.quelle, l.standort.datum], ["test", "2026-12-05"]);
  assert.ok(l.standort.gut < l.standort.mitte && l.standort.mitte < l.standort.tief);
  assert.equal(l.stufen.at(-1).wert, 2100, "die letzte Stufe ist sein Ziel");
  for (const [i, s] of l.stufen.entries()) {
    assert.ok(s.monate[0] <= s.monate[1]);
    if (i > 0) assert.ok(s.wert < l.stufen[i - 1].wert && s.monate[0] >= l.stufen[i - 1].monate[0], "schneller und spaeter");
  }
  assert.equal(
    zielleiterBlock(lage({ races: [] })),
    [
      "## Zielleiter (gerechnet)",
      "Ziel: 10 km in 35:00, ohne Datum. Standort heute: 10 km in 40:10 bis 42:50, aus deinem Test vom 05.12. Bis 35:00 fehlen rund 18 %. Stufen: 39:00 (2 bis 8 Monate), 36:45 (7 Monate bis über ein Jahr), dann 35:00 (mehr als ein Jahr). Je Testzyklus (rund 4 Wochen) sind 1.5 bis 3.5 % zu erwarten, eine Faustregel aus dem Trainingsalter. Für das Ziel braucht es eine Schwelle von rund 3:37/km.",
    ].join("\n"),
  );
  // Die Teile fuer die Zusammenfassung nach zwei Wochen: dieselben Zahlen, ohne die Woerter der Ueberschriften.
  assert.deepEqual(leiterTeile(l), {
    standort: "Nach heutigem Stand läufst du 10 km in 40:10 bis 42:50 (aus deinem Test vom 05.12.).",
    abstand: "Bis 35:00 fehlen rund 18 %. Das ist ein grosser Abstand, darum geht es in Stufen.",
    stufen: "39:00 (2 bis 8 Monate), 36:45 (7 Monate bis über ein Jahr), dann 35:00 (mehr als ein Jahr). Je Testzyklus (rund 4 Wochen) sind 1.5 bis 3.5 % zu erwarten, eine Faustregel aus dem Trainingsalter. Für das Ziel braucht es eine Schwelle von rund 3:37/km.",
  });
});

test("Der Fortschritt nimmt mit jedem Testzyklus ab: aus 41 Minuten wird in einem halben Jahr keine 33", () => {
  // Einfach vervielfacht kam bis zum 26.12.2026 genau das heraus.
  const l = leiter("10 km unter 35 Minuten");
  const nach = (wochen) => erwartetIn(l, wochen * 7);
  const gewinn = (a, b) => nach(a).gut - nach(b).gut;
  assert.ok(gewinn(4, 8) > gewinn(20, 24), "der sechste Zyklus bringt weniger als der zweite");
  assert.ok(nach(24).gut > 35 * 60, `24 Wochen: ${nach(24).gut} s`);
  assert.ok(nach(24).tief < l.standort.tief, "besser wird es trotzdem");
});

test("Eine Stufe liegt ausserhalb der heutigen Spanne, mit und ohne Zahl im Ziel", () => {
  for (const goal of ["Halbmarathon in 1:29", "Bestzeit im Halbmarathon", "10 km unter 35 Minuten", "Bestzeit über 10 km", "Marathon in 3:10"]) {
    const l = leiter(goal);
    assert.ok(l.stufen[0].wert < l.standort.gut * 0.995, `${goal}: Stufe ${l.stufen[0].wert}, Spanne ab ${Math.round(l.standort.gut)}`);
  }
});

test("Die Lage: erreicht, in der Spanne, im Aufbau, ohne Zahl", () => {
  assert.equal(leiter("10 km in 44:00").lage, "erreicht");
  assert.equal(leiter("10 km in 40:30").lage, "spanne");
  assert.deepEqual([leiter("10 km in 39:30").lage, leiter("10 km in 39:30").stufen.length], ["aufbau", 1]);
  const strecke = leiter("Bestzeit über 10 km");
  assert.deepEqual([strecke.lage, strecke.stufen.length], ["ohneZahl", 1]);
  assert.ok(strecke.stufen[0].wert < strecke.standort.mitte);
});

test("Ohne Standort kein Urteil: kein Test, ein offener oder ein angezweifelter Wert", () => {
  const ohne = { races: [], prognose: { ok: false, grund: "zu wenig Läufe" } };
  assert.equal(leiter("10 km unter 35 Minuten", { ...ohne, schwellen: null }).lage, "offen");
  assert.equal(leiter("10 km unter 35 Minuten", { ...ohne, ungeklaert: ["thresholdPaceMinPerKm"] }).lage, "offen");
  assert.equal(leiter("10 km unter 35 Minuten", ohne).standort.quelle, "schwelle", "sonst die hinterlegte Schwelle");
  assert.equal(leiter("FTP 300 W", { sport: "radsport", schwellen: { ftpWatts: 225 }, ungeklaert: ["ftpWatts"] }).lage, "offen");
  assert.match(zielleiterBlock(lage({ ...ohne, schwellen: null })), /Standort offen: Dafür braucht es zuerst einen Test\.$/);
});

test("Marathon nur aus der Schwelle: das Tempo reicht, die Ausdauer ist unbekannt, also nie erreicht", () => {
  const l = leiter("Marathon unter 3:30", { prognose: null, schwellen: { thresholdPaceMinPerKm: 4.21 } });
  assert.deepEqual([l.lage, l.standort.ausdauerOffen], ["spanne", true]);
  assert.match(leiterTeile(l).abstand, /^Vom Tempo her liegt 3:30 h in deiner Reichweite\. Ob die Ausdauer .* offen/);
});

test("Fehlt nur die Ausdauer, sagt die Leiter das; die Monate folgen dem Teil davon, den die Stufe braucht", () => {
  const l = leiter("Halbmarathon in 1:33");
  assert.equal(l.hebel, "ausdauer");
  assert.match(leiterTeile(l).abstand, /Das Tempo hast du, es fehlt die Ausdauer für die ganze Strecke\.$/);
  assert.equal(leiter("Halbmarathon in 1:29").hebel, "beides");
  // Der ganze Aufbau dauert 16 bis 24 Wochen: so lange braucht die Zeit, die sein Tempo heute hergibt.
  const a = { heute: HEUTE, prognose: prognose(), schwellen: SCHWELLEN, trainingAgeYears: 3, wiedereinstieg: false };
  const ganz = zielleiter({ ...a, ziel: lauf(21.0975, Math.ceil(l.standort.nurTempo), "Halbmarathon in 1:32") });
  assert.deepEqual([ganz.hebel, ganz.stufen.at(-1).monate], ["ausdauer", [4, 6]]);
  assert.ok(l.stufen.at(-1).monate[0] < 4, "1:33 h braucht nicht alles davon");
  // Dieselbe Stufe dauert gleich lang, welches Ziel auch dahintersteht.
  const erste = ["Halbmarathon in 1:33", "Halbmarathon in 1:29", "Bestzeit im Halbmarathon"].map((goal) => leiter(goal).stufen[0]);
  assert.deepEqual(erste, Array(3).fill({ wert: 5640, monate: [3, 4] }));
});

test("Rad: die FTP mit Spanne, Stufen in Watt; ein getesteter Wert ist enger als ein eingetragener", () => {
  const verlauf = [{ datum: "2026-11-24", feld: "ftpWatts", wert: 225, protokoll: "rampentest" }];
  const l = leiter("FTP 300 W", { sport: "radsport", prognose: null, schwellen: { ftpWatts: 225, testVerlauf: verlauf } });
  assert.equal(leiterTeile(l).standort, "Deine FTP liegt bei 218 bis 232 W (aus deinem Test vom 24.11.).");
  assert.deepEqual(l.stufen.map((s) => s.wert), [240, 260, 280, 300]);
  const eingetragen = leiter("FTP 300 W", { sport: "radsport", prognose: null, schwellen: { ftpWatts: 225 } });
  assert.ok(eingetragen.standort.gut - eingetragen.standort.tief > l.standort.gut - l.standort.tief);
  // Nach dem Test von Hand geaendert: der Wert stammt nicht mehr aus dem Test.
  const getippt = leiter("FTP 300 W", { sport: "radsport", prognose: null, schwellen: { ftpWatts: 240, testVerlauf: verlauf } });
  assert.deepEqual([getippt.standort.quelle, getippt.standort.datum, getippt.standort.mitte], ["schwelle", null, 240]);
});

test("Woher der Standort kommt: ein harter Lauf am Testtag ist der Test, an einem anderen Tag eine Leistung", () => {
  const hart = { id: "t1", date: "2026-12-05", type: "running", title: "5 km", source: "Garmin", distanceKm: 5, durationMin: 20, avgHr: 186, maxHr: 195, avgPaceMinPerKm: 4, hoehenmeter: 0 };
  const p = prognose({ laeufe: [...laeufe(), hart], tests: [] });
  assert.equal(p.prognose.anker.art, "hart", "der Fall braucht einen harten Lauf als Grundlage");
  assert.equal(leiter("10 km unter 35 Minuten", { prognose: p }).standort.quelle, "test");
  assert.equal(leiter("10 km unter 35 Minuten", { prognose: p, schwellen: { thresholdPaceMinPerKm: 4.21 } }).standort.quelle, "leistung");
});

// ── BIS ZUM RENNTAG ──────────────────────────────────────────────────────────

test("Was bis zum Renntag zu erwarten ist: nie die guenstigen Enden miteinander multipliziert", () => {
  const halb = { ...DORFLAUF, name: "Halbmarathon Musterstadt", date: "2027-04-18", note: "Zielzeit 1:29" };
  const l = lage({ races: [halb] }).rennen[0].leiter;
  assert.deepEqual([l.renntag.tage, l.ziel.zeitSek], [117, 5340]);
  assert.ok(l.amRenntag.gut < l.standort.gut && l.amRenntag.tief < l.standort.tief, "beide Enden ruecken vor");
  const weit = (s) => (s.tief - s.gut) / 2 / ((s.tief + s.gut) / 2);
  assert.ok(weit(l.amRenntag) > weit(l.standort), "weiter weg ist unsicherer");
  assert.ok(weit(l.amRenntag) < 0.1, `${Math.round(weit(l.amRenntag) * 100)} % nach jeder Seite`);
  assert.match(zielleiterBlock(lage({ races: [halb] })), /Halbmarathon Musterstadt am 18\.04\. \(Halbmarathon, Ziel 1:29 h\): Standort heute: .* Bis Halbmarathon Musterstadt \(18\.04\.\) zu erwarten, wenn das Training läuft wie geplant: 1:\d\d bis 1:\d\d h\./);
  // Dasselbe Ziel wie im Zieltext: der Coach liest Standort und Stufen einmal, beim Rennen nur den Renntag.
  const gleich = zielleiterBlock(lage({ races: [{ ...DORFLAUF, name: "Frühlingslauf", date: "2027-04-25", note: "10 km" }] }), { mitWettkampftempo: true });
  assert.match(gleich, /\nFrühlingslauf am 25\.04\. \(10 km, Ziel 35:00\): Dasselbe Ziel wie oben\. Bis Frühlingslauf \(25\.04\.\) zu erwarten, wenn das Training läuft wie geplant: \d\d:\d\d bis \d\d:\d\d\.$/);
  for (const muster of [/Standort heute: /g, /Stufen: /g, /Je Testzyklus/g, /Wettkampftempo/g]) assert.equal(gleich.match(muster)?.length, 1, String(muster));
  // Unter einem Testzyklus gibt es nichts hochzurechnen: es gilt die Spanne von heute.
  assert.doesNotMatch(zielleiterBlock(lage({ goal: "", races: [{ ...DORFLAUF, date: "2027-01-11" }] })), /zu erwarten/);
  // Weiter als ein halbes Jahr wird nicht hochgerechnet.
  const weg = lage({ races: [{ ...halb, date: "2027-10-10" }] }).rennen[0].leiter;
  assert.equal(weg.amRenntag, null);
  assert.match(leiterTeile(weg).abstand, /noch zu früh für eine Hochrechnung\.$/);
});

test("Die Fristen der Stufen und die Spanne am Renntag widersprechen sich nie", () => {
  // Bis zum 26.12.2026 stand auf derselben Seite «am Renntag in vier Monaten 36:20 bis 39:50» neben
  // «36:45 (7 Monate bis über ein Jahr)». Am Renntag zaehlten die Enden des Standorts mit, bei den
  // Fristen nur seine Mitte, und weit weg vom Ziel galt am Renntag die schnelle Rate fuer die ganze Zeit.
  const p = prognose();
  const monat = (tage) => Math.max(1, Math.round(tage / 7 / 4.35));
  const ftp = { sport: "radsport", prognose: null, schwellen: { ftpWatts: 225, testVerlauf: [{ datum: "2026-11-24", feld: "ftpWatts", wert: 225, protokoll: "rampentest" }] } };
  const ziele = [
    ...["10 km in 39:30", "10 km in 38:00", "10 km unter 35 Minuten", "Bestzeit über 10 km"].map((goal) => [goal, "10 km", {}]),
    ...["Halbmarathon in 1:33", "Halbmarathon in 1:22", "Bestzeit im Halbmarathon"].map((goal) => [goal, "Halbmarathon", {}]),
    ...["Marathon in 3:30", "Marathon in 3:00"].map((goal) => [goal, "Marathon", {}]),
    ...["FTP 250 W", "FTP 300 W"].map((goal) => [goal, null, ftp]),
  ];
  const zaehler = { imZiel: 0, amRennen: 0, erreicht: 0, offen: 0 };
  for (const [goal, strecke, o] of ziele) {
    for (const trainingAgeYears of [1, 3, 8]) {
      for (const tage of [28, 60, 90, 120, 150, 180]) {
        const date = shiftIsoDate(HEUTE, tage);
        const basis = { prognose: p, ...o, trainingAgeYears, races: [] };
        // Das Datum im Zieltext, und dasselbe Ziel ohne Datum neben einem Rennen ueber dieselbe Strecke.
        const seiten = [["imZiel", lage({ ...basis, goal: `${goal} am ${date.slice(8)}.${date.slice(5, 7)}.${date.slice(2, 4)}` })]];
        const rennen = (name, am) => ({ ...DORFLAUF, name, date: am, note: strecke });
        if (strecke) seiten.push(["amRennen", lage({ ...basis, goal, races: [rennen("Frühlingslauf", date), rennen("Winterlauf", shiftIsoDate(HEUTE, 75))] })]);
        for (const [art, z] of seiten) {
          const leitern = [z.leiter, ...z.rennen.map((r) => r.leiter)].filter(Boolean);
          for (const { amRenntag, renntag } of leitern.filter((l) => l.amRenntag)) {
            const bisDann = monat(renntag.tage);
            for (const l of leitern) {
              for (const s of l.stufen) {
                const reicht = (wert) => (strecke ? wert <= s.wert : wert >= s.wert);
                const text = `${goal}, ${trainingAgeYears} Jahre, Rennen in ${renntag.tage} Tagen (${amRenntag.gut} bis ${amRenntag.tief}): Stufe ${s.wert} in ${s.monate.join(" bis ")} Monaten`;
                if (reicht(amRenntag.gut)) assert.ok(s.monate[0] <= bisDann, `am Renntag schon moeglich, laut Frist noch nicht: ${text}`);
                if (!reicht(amRenntag.tief)) assert.ok(s.monate[1] >= bisDann, `am Renntag noch nicht sicher, laut Frist laengst fertig: ${text}`);
                // 1 % Spielraum: angezeigt wird gerundet.
                if (!reicht(amRenntag.gut * (strecke ? 0.99 : 1.01))) assert.ok(s.monate[0] >= bisDann, `am Renntag noch unmoeglich, laut Frist schon da: ${text}`);
                assert.ok(s.monate[0] <= s.monate[1], text);
                zaehler[art]++;
                zaehler[reicht(amRenntag.gut) ? "erreicht" : "offen"]++;
              }
            }
          }
        }
      }
    }
  }
  for (const [was, anzahl] of Object.entries(zaehler)) assert.ok(anzahl > 100, `${was}: nur ${anzahl} Vergleiche`);
  // Ein Rennen ueber eine andere Strecke aendert an den Fristen nichts.
  const stufen = (races, goal = "10 km unter 35 Minuten") => lage({ goal, races }).leiter.stufen.map((s) => [s.wert, ...s.monate]);
  assert.deepEqual(stufen([]), [[2340, 2, 8], [2205, 7, Infinity], [2100, Infinity, Infinity]]);
  assert.deepEqual(stufen([{ ...DORFLAUF, name: "Halbmarathon Musterstadt", date: "2027-06-18", note: "Zielzeit 1:29" }]), stufen([]));
  assert.deepEqual(stufen([{ ...DORFLAUF, name: "Frühsommerlauf", date: "2027-06-18", note: "10 km" }])[1], [2205, 6, Infinity], "in sechs Monaten liegt 36:45 in der Spanne");
  const kurz = [{ ...DORFLAUF, name: "Winterlauf", date: "2027-02-08", note: "10 km" }];
  assert.deepEqual(stufen(kurz, "Halbmarathon in 1:29"), stufen([], "Halbmarathon in 1:29"), "39 Minuten ueber 10 km sind keine Halbmarathonzeit");
});

test("Weit weg vom Ziel gilt die schnelle Rate nur fuer das Stueck jenseits der grossen Entfernung", () => {
  const l = leiter("10 km unter 35 Minuten");
  assert.deepEqual([l.jeZyklus, l.jeZyklusNah], [[1.5, 3.5], [1, 2.5]]);
  assert.ok(l.weitProzent > 2 && l.weitProzent < 5, `${l.weitProzent.toFixed(1)} % liegen jenseits von 15 %`);
  const nurSchnell = { ...l, jeZyklusNah: l.jeZyklus };
  assert.equal(erwartetIn(l, 28).gut, erwartetIn(nurSchnell, 28).gut, "der erste Zyklus liegt ganz im schnellen Stueck");
  assert.ok(erwartetIn(l, 168).gut > erwartetIn(nurSchnell, 168).gut * 1.01, "danach geht es langsamer");
  const nah = leiter("10 km in 39:30");
  assert.deepEqual([nah.jeZyklus, nah.weitProzent], [nah.jeZyklusNah, 0]);
  // Prozent heissen am Renntag dasselbe wie bei den Stufen: 7 % schneller sind 41:30 durch 1.07.
  const sechs = erwartetIn(nah, 168);
  const wirksam = (1 - 0.85 ** 6) / 0.15;
  const mitte = nah.standort.mitte / (1 + (wirksam * (1 + 2.5)) / 200);
  assert.ok(Math.abs((sechs.gut + sechs.tief) / 2 / mitte - 1) < 0.002, `Mitte ${(sechs.gut + sechs.tief) / 2} statt ${Math.round(mitte)} s`);
});

test("Unter einem Testzyklus bleibt die Spanne von heute; Watt steigen, Zeiten sinken", () => {
  const l = leiter("10 km unter 35 Minuten");
  assert.deepEqual(erwartetIn(l, 27), { gut: l.standort.gut, tief: l.standort.tief });
  assert.ok(erwartetIn(l, 84).gut < l.standort.gut);
  const rad = leiter("FTP 300 W", { sport: "radsport", prognose: null, schwellen: { ftpWatts: 225 } });
  assert.ok(erwartetIn(rad, 84).gut > rad.standort.gut && erwartetIn(rad, 84).tief > rad.standort.tief);
  assert.equal(erwartetIn({ ...l, standort: null }, 84), null);
});

// ── DIE TAGE VOR DEM WETTKAMPF (S-25) ────────────────────────────────────────

test("S-25: neun Tage vor dem Rennen stehen Spanne und Einteilung im Kontext, kein Urteil", () => {
  assert.equal(
    renneinteilungBlock(lage()),
    [
      "## Renneinteilung Dorflauf Musterwil (31.12., in 9 Tagen, gerechnet)",
      "7.5 km, flache Strecke angenommen: 29:40 bis 31:30, das sind 3:58 bis 4:12/km. Sein Ziel 30:00 liegt in dieser Spanne.",
      "Einteilung: Die ersten 2 km nicht schneller als 4:05/km, dann gleichmässig um 4:00/km, ab km 5 schneller, wenn noch etwas da ist.",
    ].join("\n"),
  );
  assert.ok(!ziellageBloecke(lage()).includes("Dorflauf Musterwil am"), "in der Sperrfrist nicht nochmals in der Leiter");
});

test("Ein Ziel vor dem schnellen Ende: die Einteilung rechnet mit dem schnellen Ende und spricht es nicht an", () => {
  const b = renneinteilungBlock(lage({ races: [{ ...DORFLAUF, note: "7.5 km, Ziel 27:00" }] }));
  assert.match(b, /liegt vor dem schnellen Ende: sprich das nicht von dir aus an\./);
  assert.match(b, /gleichmässig um 3:58\/km/);
  assert.doesNotMatch(b, /3:36/, "nie das Tempo, das er nicht halten kann");
});

test("Zu viele Hoehenmeter, keine Strecke, keine Grundlage, andere Sportart: keine Zeit", () => {
  const b = (o, l = {}) => renneinteilungBlock(lage({ races: [{ ...DORFLAUF, note: null, ...o }], ...l }));
  assert.match(b({ eckdaten: { distanzKm: 12, hmAuf: 480 } }), /Zu viele Höhenmeter .* nenn keine\. Einteilung nach Anstrengung/);
  assert.match(b({}), /Die Strecke steht nicht fest: nenn keine Zeit\. Geht es im Gespräch um dieses Rennen, frag nach Distanz und Zielzeit/);
  assert.match(b({ note: "7.5 km" }, { prognose: null, schwellen: null }), /Es fehlt eine Grundlage für eine Zeit: nenn keine\./);
  assert.match(b({ sport: "mx" }), /Keine gerechnete Zeit für diesen Wettkampf\./);
});

test("Die Sperrfrist: vierzehn Tage, und ein C-Termin ohne Strecke loest sie nicht aus", () => {
  const am = (date, o = {}) => lage({ races: [{ ...DORFLAUF, date, ...o }] }).sperrfenster;
  assert.equal(am("2027-01-05").tage, 14);
  assert.equal(am("2027-01-06"), null);
  assert.equal(am("2026-12-21"), null, "vorbei");
  assert.equal(am("2026-12-27", { sport: "fussball", priority: "C", note: null }), null, "ein Meisterschaftsspiel");
  assert.equal(am("2026-12-27", { priority: "C" }).tage, 5, "ein C-Lauf mit Strecke zaehlt");
});

// ── WETTKAMPFTEMPO (R-91) ────────────────────────────────────────────────────

test("Wettkampftempo: ab 3 % Abstand das heutige Niveau, sonst das Zieltempo", () => {
  assert.match(wettkampftempoZeile(leiter("10 km unter 35 Minuten")), /liegt mehr als 3 % über deinem heutigen Niveau\. Wettkampfspezifische Einheiten laufen darum in rund 4:09\/km/);
  assert.match(wettkampftempoZeile(leiter("10 km in 40:30")), /liegt innerhalb von 3 % .* dürfen es nutzen\.$/);
  assert.match(wettkampftempoZeile(leiter("10 km in 44:00")), /ist nicht schneller als dein heutiges Niveau/);
  assert.equal(wettkampftempoZeile(leiter("FTP 300 W", { sport: "radsport", schwellen: { ftpWatts: 225 } })), "");
  // Nur fuer die Planung: der Chat schreibt keine Einheiten vor.
  assert.ok(!ziellageBloecke(lage()).includes("Wettkampftempo"));
  assert.ok(ziellageBloecke(lage(), { mitWettkampftempo: true }).includes("Wettkampftempo 10 km"));
});

// ── WAS DER COACH DARAUS MACHT ───────────────────────────────────────────────

test("Nur die Antwort des Werkzeugs fordert auf, den grossen Abstand anzusprechen; der Kontext nie", () => {
  const weit = leiter("10 km unter 35 Minuten");
  assert.match(zielantwort(weit), /Der Abstand ist gross: Sag es ihm jetzt einmal offen und schlag 39:00 als erste Stufe vor, ohne ihm das Ziel auszureden\./);
  assert.match(zielantwort(leiter("10 km in 44:00")), /ob er das Ziel höher setzen will\.$/);
  assert.match(zielantwort(leiter("Bestzeit über 10 km")), /Schlag ihm diese Stufe als messbares Zwischenziel vor\.$/);
  assert.match(zielantwort(leiter("10 km unter 35 Minuten", { prognose: null, schwellen: null })), /^ Standort offen: .* Sag nicht, ob das Ziel erreichbar ist/);
  assert.equal(zielantwort(null), "");
  // Der Block steht in jeder Nachricht: was dort «einmal» heisst, fragt der Coach jeden Tag.
  const bloecke = ["10 km unter 35 Minuten", "10 km in 44:00", "Bestzeit über 10 km", "fitter werden", "Halbmarathon am 16.11.26"].map((goal) => zielleiterBlock(lage({ goal, races: [] })));
  for (const b of [...bloecke, zielleiterBlock(lage({ goal: "stärker werden", sport: "fitness", races: [] }))]) {
    assert.ok(b.startsWith("## Zielleiter (gerechnet)\n"));
    assert.doesNotMatch(b, /einmal|jetzt/i);
  }
  for (const o of [{}, { note: null }, { note: "7.5 km" }, { note: "7.5 km, Ziel 27:00" }, { sport: "mx" }, { note: null, eckdaten: { distanzKm: 12, hmAuf: 480 } }]) {
    const b = renneinteilungBlock(lage({ races: [{ ...DORFLAUF, ...o }] }));
    assert.ok(b.startsWith("## Renneinteilung Dorflauf Musterwil"));
    assert.doesNotMatch(b, /einmal|jetzt/i);
  }
});

test("Nach einem Test: Standort und naechste Stufe, ohne den grossen Abstand noch einmal aufzubringen", () => {
  const t = antwortAufTest(lage({ goal: "10 km unter 35 Minuten", races: [] }));
  assert.match(t, /Standort heute: 10 km in 40:10 bis 42:50, aus deinem Test vom 05\.12\./);
  assert.match(t, /Nenn ihm Standort und nächste Stufe in einem Satz\.$/);
  assert.doesNotMatch(t, /Der Abstand ist gross/);
  assert.match(antwortAufTest(lage({ goal: "" })), /7\.5 km in 29:40 bis 31:30.* Nenn ihm den Standort in einem Satz\.$/, "ohne Ziel der naechste Wettkampf mit Strecke");
  assert.equal(antwortAufTest(lage({ goal: "", races: [] })), "");
  assert.equal(antwortAufTest(lage({ prognose: null, schwellen: null, races: [] })), "", "ohne Standort keine Zeile nach einem Test einer anderen Sportart");
});

test("Nach einem neuen Ziel: die Leiter, ein vergangenes Datum, ein Ziel ohne Test oder nichts", () => {
  const nach = (goal, o = {}) => antwortAufZiel(lage({ goal, races: [], ...o }));
  assert.match(nach("Halbmarathon am 16.05.27 in 1:29"), /Bis zum 16\.05\. zu erwarten, wenn das Training läuft wie geplant: /);
  assert.match(nach("Halbmarathon am 16.11.26"), /ein Datum, das vorbei ist \(16\.11\.\): Frag ihn, was gemeint ist\.$/);
  assert.match(nach("stärker werden", { sport: "fitness" }), /Klär mit ihm einmal, woran er den Fortschritt messen will, und sag nicht, ob es erreichbar ist\.$/);
  assert.equal(nach("77 kg wiegen"), "", "fuer ein Koerpergewicht gibt es keine Leiter");
  assert.equal(nach(""), "");
  const eins = "Halbmarathon am 16.05.27 in 1:29";
  assert.match(zielleiterBlock(lage({ goal: eins, races: [] })), /\nZiel: Halbmarathon in 1:29:00, am 16\.05\. Standort heute: /);
  // Dasselbe Rennen ist auch eingetragen: es steht einmal da, nicht zweimal.
  const doppelt = zielleiterBlock(lage({ goal: eins, races: [{ ...DORFLAUF, name: "Stadtlauf Musterhausen", date: "2027-05-16", note: "Halbmarathon, Zielzeit 1:29:00" }] }));
  assert.equal(doppelt.match(/Standort heute/g).length, 1);
});

test("Nach einem eingetragenen Rennen: Einteilung in der Sperrfrist, sonst Standort, und was in der Notiz fehlt", () => {
  const nach = (o, x) => {
    const r = { ...DORFLAUF, ...o };
    return rennantwort(lage({ goal: "", races: [r] }), r, x);
  };
  assert.match(nach({}), /^ Gerechnet: 7\.5 km, flache Strecke angenommen: 29:40 bis 31:30, das sind .* Einteilung: Die ersten 2 km nicht schneller als 4:05\/km/);
  assert.doesNotMatch(nach({}), /Zielzeit/);
  assert.match(nach({ note: "7.5 km" }), /Eine Zielzeit habe ich nicht erkannt: Frag ihn einmal danach/);
  assert.match(nach({ note: null }), /^ Die Distanz habe ich nicht erkannt: Frag ihn einmal nach Distanz und Zielzeit/);
  assert.doesNotMatch(nach({ note: null }, { suchtStrecke: true }), /Distanz/, "die Strecke sucht der Code gerade selbst");
  assert.match(nach({ date: "2027-03-28", note: "Halbmarathon, Zielzeit 1:29:00" }), /Bis Dorflauf Musterwil \(28\.03\.\) zu erwarten/);
  const berg = { note: "12 km", eckdaten: { distanzKm: 12, hmAuf: 900 } };
  for (const r of [berg, { ...berg, date: "2027-03-28" }]) assert.match(nach(r), /So viele Höhenmeter lassen sich nicht flach rechnen: nenn keine Zeit\./);
  assert.equal(nach({ sport: "radsport", note: "80 km" }), "");
});

test("Kein Satz fuer den Athleten nennt eine Regelnummer, eine Gerätemarke oder das Dokument", () => {
  for (const goal of ["10 km unter 35 Minuten", "Marathon unter 3:30", "fitter werden"]) {
    const alles = `${ziellageBloecke(lage({ goal }), { mitWettkampftempo: true })} ${zielantwort(leiter(goal))} ${rennantwort(lage({ goal }), DORFLAUF)}`;
    assert.doesNotMatch(alles, /R-\d|Garmin|Strava|Abschnitt \d|Trainingswissenschaft|ß/);
  }
});

test("Beide Bloecke bringen ihre Regel mit; ohne Block keine Regel", () => {
  const mit = blockRegeln(ziellageBloecke(lage()), { geschlecht: "m" });
  assert.match(mit, /Vor einem Wettkampf wertest du sein Ziel nie von dir aus ab/);
  assert.match(mit, /leite nie aus einer einzelnen Einheit ein Urteil ueber das Ziel ab/);
  assert.equal(blockRegeln("## Athlet\nWert", { geschlecht: "m" }), "");
});

test("Verdrahtung: Chat und Planung bekommen die Ziellage, und zwar aus denselben Daten", () => {
  const coach = lies("../lib/coach.ts");
  const block = coach.slice(coach.indexOf("const bloecke = ziellageBloecke("), coach.indexOf("// Limiter (lib/limiter.ts): der vereinbarte Fokus"));
  assert.match(block, /\{ mitWettkampftempo: !compact && !ohneWerte\.lauf \}/);
  assert.match(block, /ungeklaert: \[\.\.\.schwellenWiderspruchListe\.map\(\(w\) => w\.feld\), \.\.\.ungeklaerteSchwellen\(profile\.performanceSettings\)\]/);
  // Bis zum 26.12.2026 stand hier «if (compact) return ""», und den Chat baut compact.
  const code = coach.slice(coach.indexOf("ziellageBloecke("), coach.indexOf("## Reiz-Bilanz Laufen")).replace(/^\s*\/\/.*$/gm, "");
  assert.doesNotMatch(code, /if \(compact\)/);
  assert.ok(prognose().ok && SCHWELLEN.testVerlauf.length === 1 && zielleiter({ ziel: lauf(10, 2100, "10 km in 35:00"), heute: HEUTE, prognose: prognose(), schwellen: SCHWELLEN, trainingAgeYears: 3, wiedereinstieg: false }).lage === "weit");
});
