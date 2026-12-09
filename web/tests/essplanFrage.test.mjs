// Die einmalige Frage vor dem naechsten Wochen-Ernaehrungsplan (09.12.2026,
// lib/essplanFrage.ts) und der Wunsch fuer den naechsten Plan (lib/essplan.ts).
// Der Ablauf mit Datenbank, Telegram und Modell steht in essplanFluss.test.mjs.
//
// Die Faelle sind so gewaehlt, dass eine naive Fassung scheitert: am Versandtag
// selbst ist es zu spaet (der Plan entsteht um 8 Uhr), wer nach der neuen
// Einrichtung kam, wurde dort schon gefragt, und ein Knopf mit Zusatz («Vorkochen,
// und am Samstag kommen Gaeste») gehoert dem Coach, nicht dem Knopf-Handler.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Alle Importe vor dem ersten test() (REGELN.md, «Top-Level-await in Testdateien»).
const f = await import("../lib/essplanFrage.ts");
const e = await import("../lib/essplan.ts");
const { leseMarker, ohneCodeMarker, strippeMarker } = await import("../lib/chatMarker.ts");

const quelle = (pfad) => readFileSync(new URL(`../${pfad}`, import.meta.url), "utf8");

// Mi 09.12.2026 — der Versandtag ist Donnerstag (morgen).
const heute = "2026-12-09";
const basis = {
  versandtag: "Do",
  coachIntroCompleted: true,
  setupCompletedAt: new Date("2026-11-01T10:00:00Z"),
  heute,
  stunde: 14,
  spur: null,
};

test("Faellig: am Tag vor dem Versandtag zwischen 10 und 20 Uhr, einmal, nur fuer wer vor der neuen Einrichtung kam", () => {
  assert.deepEqual(f.essplanFrageFaellig(basis), { faellig: true, start: "2026-12-10" });
  assert.equal(f.essplanFrageFaellig({ ...basis, stunde: 10 }).faellig, true);
  assert.equal(f.essplanFrageFaellig({ ...basis, stunde: 19 }).faellig, true);
  assert.equal(f.essplanFrageFaellig({ ...basis, stunde: 9 }).faellig, false, "nicht vor 10 Uhr");
  assert.equal(f.essplanFrageFaellig({ ...basis, stunde: 20 }).faellig, false, "nicht ab 20 Uhr");
  // Am Versandtag selbst entsteht der Plan schon um 8 Uhr — zu spaet zum Fragen.
  assert.match(f.essplanFrageFaellig({ ...basis, versandtag: "Mi" }).grund, /Morgen ist nicht der Versandtag/);
  assert.equal(f.essplanFrageFaellig({ ...basis, versandtag: "Fr" }).faellig, false);
  assert.match(f.essplanFrageFaellig({ ...basis, spur: { frageAm: "2026-12-02" } }).grund, /Schon gefragt/);
  assert.equal(f.essplanFrageFaellig({ ...basis, versandtag: null }).faellig, false, "ohne Wochenplan keine Frage");
  assert.equal(f.essplanFrageFaellig({ ...basis, versandtag: "aus" }).faellig, false);
  assert.equal(f.essplanFrageFaellig({ ...basis, coachIntroCompleted: false }).faellig, false);
  // Die Einrichtung fragt seit dem 09.12.2026 selbst nach der Kochweise.
  assert.match(f.essplanFrageFaellig({ ...basis, setupCompletedAt: new Date("2026-12-09T13:00:00Z") }).grund, /Nach dem 09\.12\.2026 eingerichtet/);
  assert.equal(f.essplanFrageFaellig({ ...basis, setupCompletedAt: new Date("2026-12-09T12:59:00Z") }).faellig, true);
  assert.equal(f.essplanFrageFaellig({ ...basis, setupCompletedAt: null }).faellig, true, "alte Konten ohne Zeitpunkt werden gefragt");
  // Andere Spur-Felder (Plan laeuft, Fehler) halten die Frage nicht auf.
  assert.equal(f.essplanFrageFaellig({ ...basis, spur: { status: "ok", start: "2026-12-03" } }).faellig, true);
});

test("Frage: fester Text mit zwei Knoepfen, der Marker nur fuer den Code, im Messenger ohne Klammern", () => {
  const t = f.essplanFrageText({ start: "2026-12-10", vorlieben: { form: "vegetarisch" } });
  assert.match(t, /^\*\*Morgen \(Do 10\.12\.\) kommt dein nächster Ernährungsplan\*\*/);
  assert.match(t, /Wie willst du nächste Woche kochen\?/);
  assert.match(t, /Gäste, ein paar Tage weg oder Lust auf etwas Bestimmtes\? Schreib es mir/);
  assert.match(t, /Ohne Antwort plane ich mit «Vorkochen»\./);
  assert.doesNotMatch(t, /ß/);
  assert.equal(f.essplanFrageMarkerStart(t), "2026-12-10");
  assert.deepEqual(
    leseMarker(t).chips.map((c) => c.text),
    ["Vorkochen", "Jeden Tag frisch"],
  );
  // Das Modell sieht die Frage, nicht den Marker — aber die Knoepfe.
  const fuersModell = ohneCodeMarker(t);
  assert.doesNotMatch(fuersModell, /essplan-frage/);
  assert.match(fuersModell, /\[\[antworten: Vorkochen\|Jeden Tag frisch\]\]/);
  assert.doesNotMatch(strippeMarker(t), /\[\[|\]\]|essplan-frage/);
  assert.doesNotMatch(leseMarker(t).text, /\[\[|essplan-frage/);

  // Was ohne Antwort gilt, haengt an seiner eigenen Wahl.
  assert.match(f.essplanFrageText({ start: "2026-12-10", vorlieben: { kochweise: "frisch" } }), /Ohne Antwort bleibt es bei «Jeden Tag frisch», wie du es eingestellt hast\./);
  assert.match(f.essplanFrageText({ start: "2026-12-10", vorlieben: { kochweise: "vorkochen" } }), /Ohne Antwort bleibt es bei «Vorkochen», wie du es eingestellt hast\./);
  assert.match(f.essplanFrageText({ start: "2026-12-10", vorlieben: null }), /Ohne Antwort plane ich mit «Vorkochen»\./);

  assert.equal(f.essplanFrageMarkerStart("[[essplan-frage: morgen]]"), null);
  assert.equal(f.essplanFrageMarkerStart(null), null);
});

test("Mail: Knopf auf /ernaehrung, keine Marker, der Wunsch geht ueber den Chat", () => {
  const m = f.essplanFrageMail("Esther", { start: "2026-12-10", vorlieben: null, appUrl: "https://app.sniixx.com" });
  assert.equal(m.betreff, "Dein nächster Ernährungsplan: vorkochen oder jeden Tag frisch?");
  assert.match(m.html, /href="https:\/\/app\.sniixx\.com\/ernaehrung"/);
  assert.match(m.text, /Kochweise wählen/);
  assert.match(m.text, /Schreib es mir im Coach-Chat/);
  assert.match(m.text, /Ohne Antwort plane ich mit «Vorkochen»\./);
  for (const teil of [m.text, m.html, m.betreff]) {
    assert.doesNotMatch(teil, /\[\[|essplan-frage|ß/);
  }
});

test("Knopf-Antwort: nur der Knopf (auch getippt) setzt die Kochweise — mit Zusatz gehoert sie dem Coach", () => {
  for (const s of ["Vorkochen", "vorkochen", " Vorkochen! ", "Meal Prep", "mealprep", "Vorkochen (Meal Prep)", "👍 Vorkochen"]) {
    assert.equal(f.leseKochweiseAntwort(s), "vorkochen", s);
  }
  for (const s of ["Jeden Tag frisch", "jeden tag frisch.", "Frisch", "Jeden Tag frisch kochen", "frisch kochen"]) {
    assert.equal(f.leseKochweiseAntwort(s), "frisch", s);
  }
  for (const s of [
    "Vorkochen, und am Samstag kommen Gäste",
    "lieber nicht vorkochen",
    "Frisch ist mir lieber, aber Mittwoch bin ich weg",
    "Ja",
    "",
    "Gut",
  ]) {
    assert.equal(f.leseKochweiseAntwort(s), null, s);
  }
});

test("Rueckmeldung: sagt, wann der Plan kommt — und ob ein schon erstellter noch anders geplant ist", () => {
  const offen = f.kochweiseAntwortText({ gewaehlt: "frisch", unveraendert: false, start: "2026-12-10", heute, planDa: false });
  assert.equal(offen, "Notiert: «Jeden Tag frisch». Dein nächster Plan kommt am Do 10.12. ab 8 Uhr. Ist nächste Woche etwas anders, schreib es mir einfach.");
  assert.match(f.kochweiseAntwortText({ gewaehlt: "vorkochen", unveraendert: true, start: heute, heute, planDa: false }), /Dein nächster Plan kommt heute\./);
  assert.equal(
    f.kochweiseAntwortText({ gewaehlt: "vorkochen", unveraendert: true, start: "2026-12-10", heute: "2026-12-10", planDa: true }),
    "Notiert: «Vorkochen». Dein Plan ab Do 10.12. ist schon so geplant.",
  );
  assert.match(
    f.kochweiseAntwortText({ gewaehlt: "frisch", unveraendert: false, start: "2026-12-10", heute: "2026-12-10", planDa: true }),
    /ist schon da und noch anders geplant — das gilt ab dem nächsten\. Willst du ihn gleich neu, sag es mir\./,
  );
});

test("Wunsch: gilt 14 Tage, leer zaehlt nicht; im Plan der gemerkte zuerst, derselbe nur einmal", () => {
  assert.deepEqual(e.offenerWunsch({ wunsch: { text: "  Gäste am Samstag ", am: "2026-12-08" } }, heute), { text: "Gäste am Samstag", am: "2026-12-08" });
  assert.equal(e.offenerWunsch({ wunsch: { text: "Gäste", am: "2026-11-25" } }, heute)?.text, "Gäste", "genau 14 Tage gilt noch");
  assert.equal(e.offenerWunsch({ wunsch: { text: "Gäste", am: "2026-11-24" } }, heute), null, "aelter gehoert zu einer anderen Woche");
  assert.equal(e.offenerWunsch({ wunsch: { text: "   ", am: heute } }, heute), null);
  assert.equal(e.offenerWunsch({ wunsch: null }, heute), null);
  assert.equal(e.offenerWunsch(null, heute), null);
  assert.equal(e.offenerWunsch({ wunsch: { text: "x".repeat(500), am: heute } }, heute).text.length, 300);

  assert.equal(e.wunschFuerPlan("Mehr Linsen", "Mittwoch weg"), "Mittwoch weg\nMehr Linsen");
  assert.equal(e.wunschFuerPlan("mehr linsen", "Mehr Linsen"), "Mehr Linsen");
  assert.equal(e.wunschFuerPlan(null, "Mittwoch weg"), "Mittwoch weg");
  assert.equal(e.wunschFuerPlan("Mehr Linsen", null), "Mehr Linsen");
  assert.equal(e.wunschFuerPlan("  ", undefined), null);

  // Zwei volle Wuensche passen beide in die Anfrage — nichts vom zweiten faellt weg.
  const lang = e.wunschFuerPlan(`B${"b".repeat(298)}Z`, `A${"a".repeat(298)}Y`);
  const grundlage = { proteinZielG: 130, proteinHerkunft: "x", tage: [], fehlend: [] };
  const anfrage = e.baueAnfrage({ start: "2026-12-10", grundlage, vorlieben: null, anweisung: lang });
  assert.ok(anfrage.includes(`<wunsch>\nA${"a".repeat(298)}Y\nB${"b".repeat(298)}Z\n</wunsch>`), "beide Wuensche ganz");
});

test("Coach-Kontext: die Frage ist offen, bis der Plan fuer ihren Starttag da ist; der Wunsch steht da, bis ein Plan ihn liest", () => {
  const spur = { frageAm: heute, frageStart: "2026-12-10" };
  const offen = e.kontextBlock({ versandtag: "Do", vorlieben: null, spur, plan: null, heute });
  assert.match(offen, /Du hast ihn am Mi 09\.12\. gefragt, wie er den Plan ab Do 10\.12\. haben will/);
  assert.match(offen, /manage_meal_plan wunsch/);
  assert.match(offen, /Den Plan dafür NICHT jetzt erstellen/);

  const alterPlan = { start: "2026-12-03", inhalt: { tage: [], einkaufsliste: [], tipps: [] }, grundlage: { proteinZielG: null, tage: [], fehlend: [] }, erstelltAm: new Date() };
  assert.match(e.kontextBlock({ versandtag: "Do", vorlieben: null, spur, plan: alterPlan, heute }), /Du hast ihn am/);
  const neuerPlan = { ...alterPlan, start: "2026-12-10" };
  assert.doesNotMatch(e.kontextBlock({ versandtag: "Do", vorlieben: null, spur, plan: neuerPlan, heute: "2026-12-10" }), /Du hast ihn am/, "beantwortet ist sie mit dem Plan");
  assert.doesNotMatch(e.kontextBlock({ versandtag: "Do", vorlieben: null, spur: null, plan: null, heute }), /Du hast ihn am|Sein Wunsch/);

  const mitWunsch = e.kontextBlock({ versandtag: "Do", vorlieben: null, spur: { ...spur, wunsch: { text: "Samstag Gäste", am: heute } }, plan: null, heute });
  assert.match(mitWunsch, /Sein Wunsch für den nächsten Plan \(am Mi 09\.12\. gemerkt\): «Samstag Gäste»\./);
  assert.doesNotMatch(
    e.kontextBlock({ versandtag: "Do", vorlieben: null, spur: { wunsch: { text: "Samstag Gäste", am: "2026-11-01" } }, plan: null, heute }),
    /Sein Wunsch/,
    "ein abgelaufener Wunsch steht nicht mehr da",
  );
});

test("Verdrahtung: der Knopf wird vor dem Modell beantwortet (Messenger und Web), die Runde fragt vor dem Plan, der Plan liest den Wunsch", () => {
  // Messenger (lib/chatbot.ts) und Web-Chat (app/api/coach/route.ts): direkt nach der Fahrtag-Rueckfrage, vor jedem Modellaufruf.
  for (const [pfad, danach] of [
    ["lib/chatbot.ts", "DECISION ENGINE für eingehende Nachrichten"],
    ["app/api/coach/route.ts", "getAthleteProfile(user.sub),"],
  ]) {
    const s = quelle(pfad);
    const fahrtag = s.indexOf("beantworteFahrtagFrage(");
    const kochweise = s.indexOf("beantworteEssplanFrage(");
    const weiter = s.indexOf(danach);
    assert.ok(fahrtag > 0 && kochweise > fahrtag, `${pfad}: beantworteEssplanFrage nach der Fahrtag-Rueckfrage`);
    assert.ok(weiter > kochweise, `${pfad}: der Knopf vor «${danach}» (vor Kontext und Modell)`);
    assert.equal(s.split("beantworteEssplanFrage(").length, 2, `${pfad}: genau ein Aufruf`);
  }
  // Die Runde: die Frage im Takt des Essplans, vor dem Plan selbst und hinter darfProaktiv.
  const runde = quelle("lib/essplanRunde.ts");
  const frage = runde.indexOf("essplanFrageFaellig(");
  assert.ok(frage > 0 && frage < runde.indexOf("essplanFaellig(", frage), "die Frage steht vor dem Plan");
  assert.ok(runde.indexOf("darfProaktiv(", frage) > frage, "auch die Frage nur, wenn er Nachrichten von sich aus will");
  assert.match(runde, /merkeEssplanSpur\(k\.userId, \{ frageAm: heute, frageStart: frage\.start \}\)/);
  assert.match(runde, /dedupKey: ESSPLAN_FRAGE_SCHLUESSEL/);
  // Der Plan: jede Quelle liest den gemerkten Wunsch und leert ihn nur, wenn er gleich blieb.
  const erstellen = quelle("lib/essplanErstellen.ts");
  assert.match(erstellen, /wunschFuerPlan\(opts\.anweisung, gemerkt\?\.text\)/);
  assert.match(erstellen, /leereWunsch\(userId, opts\.gemerkterWunsch\)/);
  const repo = quelle("lib/essplanRepo.ts");
  assert.match(repo, /-> 'wunsch' ->> 'text' = \$\{gelesen\.text\}/, "geleert wird nur der Wunsch, den der Plan gelesen hat");
  // Das Werkzeug kennt die Aktion, der Katalog sagt dem Coach, wann.
  assert.match(quelle("lib/essplanTool.ts"), /"wunsch"/);
  assert.match(quelle("lib/werkzeugKatalog.ts"), /wunsch \(anweisung: was beim nächsten Plan anders sein soll; leer = löschen\)/);
  // Der Marker kommt nie beim Modell an.
  assert.match(quelle("lib/chatMarker.ts"), /\.replace\(RE_ESSPLAN_FRAGE, ""\)/);
});
