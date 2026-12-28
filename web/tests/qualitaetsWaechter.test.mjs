// Der Qualitaets-Waechter (Fynns Delta vom 14.11.2026, der Guard seiner Regel zum Sportartwechsel):
// "> 10 Tage ohne Qualitaetsreiz bei unauffaelligen Signalen und ohne Deload/Verletzung ->
// Hinweis an Coach und Athlet." Endet eine Sportart, deren Termine die harten Tage waren,
// verschwindet die Qualitaet still aus der Woche — bei Fynn ab dem 16.11.2026 zwei Wochen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const W = await import("../lib/qualitaetsWaechter.ts");
const { zyklusLage } = await import("../lib/zyklus.ts");
const { shiftIsoDate, wochenMontag } = await import("../lib/time.ts");

const HEUTE = "2026-11-16";
const verlauf = (letzterReiz, extra = {}) => ({
  letzterReiz,
  letzteQuelle: letzterReiz ? "pace" : null,
  tageOhne: null,
  messbar: 14,
  einheiten: 16,
  datenSeit: "2026-08-01",
  darunter: 0,
  aussagekraeftig: true,
  ...extra,
});
const RUHIG = { krank: false, pause: false, beschwerde: false, belastungsWarnung: false, fundament: false, level: "amateur", sport: "laufsport", keineHarte: false };
const waechter = (v, extra = {}) => W.qualitaetsWaechterAus({ verlauf: v, heute: HEUTE, ausnahmen: [], ...RUHIG, ...extra });

test("mehr als zehn Tage ohne Reiz meldet er, zehn nicht", () => {
  const elf = waechter(verlauf("2026-11-05"));
  assert.equal(elf.aktiv, true);
  assert.equal(elf.tageOhne, 11);
  assert.match(elf.text, /QUALITAETSREIZ FEHLT: seit 11 Tagen kein Reiz ab der Schwelle mit Dosis/);
  assert.match(elf.text, /zuletzt am 05\.11\./);
  assert.match(elf.text, /Ein verpasster Reiz wird nicht nachgeholt: einer, nicht zwei/);
  const zehn = waechter(verlauf("2026-11-06"));
  assert.equal(zehn.aktiv, false);
  assert.equal(zehn.tageOhne, 10);
  // Kein Reiz im ganzen Fenster: das ganze Fenster zaehlt.
  const keiner = waechter(verlauf(null));
  assert.equal(keiner.aktiv, true);
  assert.equal(keiner.tageOhne, W.QUALITAETS_WAECHTER_FENSTER);
  assert.match(keiner.text, /in den letzten 28 Tagen/);
});

test("Entlastung, Taper, Lager und Rennserie zaehlen nicht mit", () => {
  const deload = [{ von: "2026-11-09", bis: "2026-11-15", art: "deload" }];
  const w = W.qualitaetsWaechterAus({ verlauf: verlauf("2026-11-01"), heute: HEUTE, ausnahmen: deload, ...RUHIG });
  assert.equal(w.tageOhne, 8, "15 Tage seit dem Reiz, davon 7 Entlastung");
  assert.equal(w.aktiv, false);
});

test("er schweigt, wo die Zeit ohne Reiz erklaert ist — und ohne tragende Messung", () => {
  const v = verlauf("2026-11-01");
  for (const [extra, grund] of [
    [{ fundament: true }, /Fundamentphase/],
    [{ level: "einsteiger" }, /Einsteiger/],
    [{ sport: "fitness" }, /Fitness/],
    [{ keineHarte: true }, /vereinbart: keine harte Einheit/],
    [{ krank: true }, /Krankheitszeichen/],
    [{ pause: true }, /Trainingspause/],
    [{ beschwerde: true }, /gemeldete Beschwerde/],
    [{ belastungsWarnung: true }, /Belastungswarnung/],
  ]) {
    const w = waechter(v, extra);
    assert.equal(w.aktiv, false, JSON.stringify(extra));
    assert.match(w.schweigtWeil, grund);
  }
  const ungemessen = waechter(verlauf("2026-11-01", { aussagekraeftig: false, messbar: 3 }));
  assert.equal(ungemessen.aktiv, false);
  assert.match(ungemessen.text, /Nicht messbar/);
  assert.equal(waechter(null).aktiv, false);
});

test("bis gestern trainiert, ohne alles aufzuzeichnen: gezaehlt wird erst ab dann", () => {
  // Am 28.12.2026 las jemand «Seit 28 Tagen war keine Einheit an der Schwelle dabei», einen Tag nachdem die
  // Person gesagt hatte, dass sie die ganze Zeit trainiert und nur nicht aufgezeichnet hat.
  const offen = waechter(verlauf(null, { lueckeBis: null }));
  assert.equal(offen.aktiv, true, "ohne die Angabe meldet er weiter");
  const luecke = waechter(verlauf(null, { lueckeBis: "2026-11-15", aussagekraeftig: false }));
  assert.deepEqual([luecke.aktiv, luecke.tageOhne, luecke.letzterReiz, luecke.schweigtWeil], [false, 1, null, null]);
  assert.match(luecke.text, /^Bis 15\.11\. hat er nach eigenen Worten trainiert, ohne alles aufzuzeichnen; gezaehlt wird erst ab dann\. Unauffaellig\.$/);
  // Zehn Tage spaeter ist es noch keine Aussage: die Aufzeichnung deckt keine 28 Tage.
  const spaeter = waechter(verlauf(null, { lueckeBis: "2026-11-01", aussagekraeftig: false }));
  assert.deepEqual([spaeter.aktiv, spaeter.tageOhne], [false, 15]);
  assert.match(spaeter.text, /Nicht messbar: die Aufzeichnung deckt noch keine 28 Tage\. "Kein Reiz" ist damit keine Aussage\.$/);
  // Der spaetere Tag gilt: ein Reiz nach der Luecke zaehlt, einer davor nicht mehr.
  assert.equal(waechter(verlauf("2026-11-14", { lueckeBis: "2026-11-10" })).tageOhne, 2);
  assert.equal(waechter(verlauf("2026-11-02", { lueckeBis: "2026-11-10" })).tageOhne, 6);
  assert.match(waechter(verlauf("2026-11-02", { lueckeBis: "2026-11-10" })).text, /^Bis 10\.11\. .* Letzter Qualitaetsreiz: 02\.11\./);
});

test("vergangene Entlastungswochen kommen aus dem Zyklus — auch vor dem Montag dieser Woche", () => {
  const memberSince = new Date("2026-06-01T08:00:00Z");
  // Die letzte Entlastungswoche des 3:1-Zyklus vor dieser Woche.
  let montag = wochenMontag(HEUTE);
  do montag = shiftIsoDate(montag, -7);
  while (!zyklusLage(memberSince, montag, "amateur").testwoche);
  assert.ok(montag >= shiftIsoDate(HEUTE, -28), "in vier Wochen liegt immer eine");
  const ausnahmen = W.ausnahmenFuerWaechter({ memberSince, level: "amateur", races: [], rennserien: [], heute: HEUTE });
  assert.ok(ausnahmen.some((x) => x.art === "deload" && x.von === montag), `Entlastung ab ${montag} fehlt: ${JSON.stringify(ausnahmen)}`);
});

test("nach einem A-Rennen ist die Nachbereitung keine Luecke — nach einem B-Rennen schon", () => {
  // An einem echten Konto gemessen (16.11.2026): erster Marathon am 25.10., danach locker und
  // Kraft. Ohne die Nachbereitung haette der Waechter drei Wochen danach gemeldet.
  const rennen = (priority) => [{ id: "r", name: "Swiss City Marathon", date: "2026-10-25", priority, sport: "laufsport" }];
  const mitA = W.ausnahmenFuerWaechter({ memberSince: null, level: "amateur", races: rennen("A"), rennserien: [], heute: HEUTE });
  assert.ok(mitA.some((x) => x.art === "nachbereitung" && x.von === "2026-10-26" && x.bis === "2026-12-06"), JSON.stringify(mitA));
  const w = W.qualitaetsWaechterAus({ verlauf: verlauf(null), heute: HEUTE, ausnahmen: mitA, ...RUHIG });
  assert.equal(w.aktiv, false);
  const mitB = W.ausnahmenFuerWaechter({ memberSince: null, level: "amateur", races: rennen("B"), rennserien: [], heute: HEUTE });
  assert.equal(mitB.some((x) => x.art === "nachbereitung"), false);
  // Nach 42 Tagen ist sie vorbei.
  assert.equal(W.ausnahmenFuerWaechter({ memberSince: null, level: "amateur", races: rennen("A"), rennserien: [], heute: "2027-01-20" }).length, 0);
});

test("die gesperrten Tage einer Beschwerde zaehlen nicht — auch nicht nach dem Abschluss bis zum Test", () => {
  // Erichs Wade: letzter Reiz 03.11., Pause ab 12.11., nur locker ab 19.11., frei am 26.11.,
  // Test fruehestens am 03.12. Ohne die Ausnahme meldete der Waechter am ersten gesunden Tag.
  const wade = {
    id: "b1", art: "schmerz", ort: "linke Wade", sportarten: ["lauf"], stufe: "locker", seit: "2026-11-12", stufeSeit: "2026-11-19",
    verlauf: [
      { am: "2026-11-12", stufe: "pause" },
      { am: "2026-11-19", stufe: "locker" },
      { am: "2026-11-26", stufe: "frei" },
    ],
    geaendertAm: "2026-11-26T10:00:00Z", ende: "2026-11-26", testAb: "2026-12-03",
  };
  const tage = W.beschwerdeTage([wade], "2026-11-30");
  assert.deepEqual(tage, [
    { von: "2026-11-12", bis: "2026-11-18", art: "beschwerde" },
    { von: "2026-11-19", bis: "2026-11-25", art: "beschwerde" },
    { von: "2026-11-26", bis: "2026-12-02", art: "beschwerde" },
  ]);
  const ausnahmen = W.ausnahmenFuerWaechter({ memberSince: null, level: "amateur", races: [], rennserien: [], heute: "2026-11-30", beschwerden: [wade] });
  const w = W.qualitaetsWaechterAus({ verlauf: verlauf("2026-11-03"), heute: "2026-11-30", ausnahmen, ...RUHIG });
  assert.equal(w.tageOhne, 8, "04.–11.11.: die Tage vor der Verletzung");
  assert.equal(w.aktiv, false);
  // Eine offene Beschwerde zaehlt bis heute; "beobachten" sperrt nichts.
  assert.deepEqual(W.beschwerdeTage([{ ...wade, verlauf: [{ am: "2026-11-12", stufe: "pause" }], ende: undefined, testAb: undefined }], "2026-11-16"), [
    { von: "2026-11-12", bis: "2026-11-16", art: "beschwerde" },
  ]);
  assert.deepEqual(W.beschwerdeTage([{ ...wade, verlauf: [{ am: "2026-11-12", stufe: "beobachten" }], ende: undefined, testAb: undefined }], "2026-11-16"), []);
});

test("ein erledigter Leistungstest zaehlt als Reiz — die Durchschnittswerte sehen ihn nicht", () => {
  // Rampentest am 03.11. (Planzeile "gemacht"); die Aufzeichnung zeigte 0 Min ueber der FTP.
  const plan = [
    { date: "2026-11-03", outcome: "gemacht", title: "Rampentest (FTP-Test, morgens)", sessionTyp: "hit" },
    { date: "2026-11-04", outcome: "ausgefallen", title: "Rampentest (FTP-Test, morgens) — nachgeholt", sessionTyp: "hit" },
    { date: "2026-11-05", outcome: "gemacht", title: "Grundlage 60 Min", sessionTyp: "z1z2" },
  ];
  assert.equal(W.letzterLeistungstest(plan, HEUTE), "2026-11-03");
  assert.equal(W.letzterLeistungstest(plan.slice(1), HEUTE), null, "ausgefallen zaehlt nicht, Grundlage ist kein Test");
  const mitTest = waechter(verlauf("2026-10-20"), { letzterTest: "2026-11-08" });
  assert.equal(mitTest.letzterReiz, "2026-11-08");
  assert.equal(mitTest.tageOhne, 8);
  assert.equal(mitTest.aktiv, false);
  assert.equal(waechter(verlauf("2026-11-10"), { letzterTest: "2026-11-01" }).letzterReiz, "2026-11-10", "der spaetere gilt");
});

test("vereinbart keine harte Einheit: nur solange die Abmachung gilt", () => {
  const s = (r) => ({ eintraege: [], wochenregeln: [r] });
  assert.equal(W.keineHarteVereinbart(s({ typ: "qualitaet", max: 0 }), HEUTE), true);
  assert.equal(W.keineHarteVereinbart(s({ typ: "qualitaet", max: 0, bis: "2026-11-15" }), HEUTE), false);
  assert.equal(W.keineHarteVereinbart(s({ typ: "qualitaet", max: 0, ab: "2026-11-23" }), HEUTE), false);
  assert.equal(W.keineHarteVereinbart(s({ typ: "qualitaet", max: 1 }), HEUTE), false);
  assert.equal(W.keineHarteVereinbart(null, HEUTE), false);
});

test("die Meldung an den Athleten: fester Text, mit dem naechsten Qualitaetstag im Plan", () => {
  const plan = [
    { date: "2026-11-17", title: "Locker 45 Min", sessionTyp: "z1z2" },
    { date: "2026-11-19", title: "Schwelle 3x10 Min", sessionTyp: "schwelle" },
    { date: "2026-11-25", title: "VO2max 5x3 Min", sessionTyp: "hit" },
  ];
  assert.deepEqual(W.naechsterQualitaetstag(plan, HEUTE), plan[1]);
  assert.equal(W.naechsterQualitaetstag([plan[0], plan[2]], HEUTE), null, "nur die naechsten sieben Tage");
  const w = waechter(verlauf("2026-11-03"));
  const lang = (iso) => `[${iso}]`;
  const mit = W.qualitaetsMeldungText(w, plan[1], lang);
  assert.equal(
    mit,
    "Seit 13 Tagen war keine Einheit an oder über deiner Schwelle dabei (zuletzt am [2026-11-03]). Deine Werte der letzten Tage sind unauffällig, also gehört wieder eine harte Einheit in die Woche. Im Plan steht die nächste am [2026-11-19]: «Schwelle 3x10 Min».",
  );
  assert.match(W.qualitaetsMeldungText(w, null, lang), /In den nächsten sieben Tagen steht im Plan keine\. Sag mir, wann es dir passt, dann plane ich sie ein\.$/);
  assert.doesNotMatch(mit, /R-\d|Reiz/, "keine Regelnummer, kein Fachwort");
});

test("verdrahtet: Planlauf vor der Planung, Coach-Kontext mit derselben Rechnung", () => {
  const route = readFileSync(new URL("../app/api/cron/plan-review/route.ts", import.meta.url), "utf8");
  const pflege = route.indexOf("await pflegeQualitaetsWaechter(");
  assert.ok(pflege > 0 && pflege < route.indexOf("const need = planRefreshNeed("), "vor planRefreshNeed");
  const coach = readFileSync(new URL("../lib/coach.ts", import.meta.url), "utf8");
  assert.match(coach, /const qualitaetsWaechter = qualitaetsWaechterAus\(\{/);
  assert.match(coach, /\$\{qualitaetsWaechter\.aktiv \? `\$\{qualitaetsWaechter\.text\}\\n` : ""\}/);
  const p = readFileSync(new URL("../lib/qualitaetsWaechterPflege.ts", import.meta.url), "utf8");
  assert.match(p, /minute < 8 \* 60 \|\| minute >= 20 \* 60/, "nur tagsueber");
  assert.match(p, /letzterTest: letzterLeistungstest\(einhaltung, heute\),/, "der erledigte Test zaehlt auch in der Pflege");
  assert.match(coach, /letzterTest: letzterLeistungstest\(params\.fundamentEinhaltung, today\),/, "und im Kontext");
  for (const [name, text] of [["Pflege", p], ["Kontext", coach]]) {
    assert.match(text, /beschwerden: normalisiereBeschwerden\(profile\.beschwerden\),\n\s*\}\),/, `${name}: die Beschwerden gehen in die Ausnahmen`);
  }
  assert.match(p, /darfProaktiv\(userId, "qualitaet-waechter"\)/, "Probezeit und Abo-Pause: ausgesetzt");
  assert.match(p, /releaseNotification\(userId, QUALITAETS_MELDUNG\.kind, QUALITAETS_MELDUNG\.dedupKey\)/, "Freigabe beim naechsten Reiz");
});
