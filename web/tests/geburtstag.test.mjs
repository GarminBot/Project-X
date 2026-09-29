// Der Geburtstagsgruss — die reinen Regeln aus lib/geburtstag.ts.
//
// Entschieden am 29.09.2026: eine eigene Nachricht rund zwei Stunden nach dem
// Aufstehen, nur Glueckwuensche (kein Alter, keine Zahlen, kein Training).
// Geprueft wird hier ohne Datenbank und ohne Uhr: welcher Tag, welches
// Aufsteh-Signal, ab wann, und welcher Text durchgeht. Der Ablauf gegen die
// Datenbank steht in tests/geburtstagFluss.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";

const G = await import("../lib/geburtstag.ts");

test("welcher Tag", async (t) => {
  await t.test("Monat und Tag zaehlen, das Jahr nicht", () => {
    assert.equal(G.istGeburtstag("2005-10-02", "2026-10-02"), true);
    assert.equal(G.istGeburtstag("2005-10-02", "2026-10-03"), false);
    assert.equal(G.istGeburtstag("2005-10-02", "2026-11-02"), false);
  });

  await t.test("ohne Datum nie — auch nicht mit nur dem Jahrgang", () => {
    assert.equal(G.istGeburtstag(null, "2026-10-02"), false);
    assert.equal(G.istGeburtstag(undefined, "2026-10-02"), false);
    assert.equal(G.istGeburtstag("2005", "2026-10-02"), false);
    assert.equal(G.istGeburtstag("02.10.2005", "2026-10-02"), false);
  });

  await t.test("29. Februar: im Schaltjahr am 29., sonst am 28. — nie am 1. Maerz", () => {
    assert.equal(G.istGeburtstag("2004-02-29", "2028-02-29"), true);
    assert.equal(G.istGeburtstag("2004-02-29", "2028-02-28"), false, "im Schaltjahr nicht doppelt");
    assert.equal(G.istGeburtstag("2004-02-29", "2027-02-28"), true);
    assert.equal(G.istGeburtstag("2004-02-29", "2027-03-01"), false);
    assert.equal(G.istGeburtstag("2004-02-29", "2100-02-28"), true, "2100 ist kein Schaltjahr");
    assert.equal(G.istGeburtstag("2004-02-28", "2027-02-28"), true, "der echte 28. bleibt der 28.");
  });

  await t.test("ein Gruss je Jahr: der Schluessel ist das Jahr", () => {
    assert.equal(G.grussSchluessel("2026-10-02"), "2026");
    assert.notEqual(G.grussSchluessel("2026-10-02"), G.grussSchluessel("2027-10-02"));
  });
});

test("gueltiges Geburtsdatum", async (t) => {
  const heute = "2026-09-29";
  await t.test("echte Tage gehen durch, auch der 29. Februar im Schaltjahr", () => {
    assert.deepEqual(G.pruefeGeburtsdatum("2005-10-02", heute), { ok: true });
    assert.deepEqual(G.pruefeGeburtsdatum("2004-02-29", heute), { ok: true });
  });
  await t.test("ein Tag, den es nicht gibt, kommt nicht bis zur Datenbank", () => {
    for (const falsch of ["2005-02-30", "2005-02-29", "2005-13-01", "2005-00-10", "2005-04-31"]) {
      const r = G.pruefeGeburtsdatum(falsch, heute);
      assert.equal(r.ok, false, falsch);
      assert.match(r.text, /gibt es nicht/);
    }
  });
  await t.test("Form und Alter", () => {
    assert.match(G.pruefeGeburtsdatum("02.10.2005", heute).text, /als Datum/);
    assert.match(G.pruefeGeburtsdatum("1850-01-01", heute).text, /plausibel/);
    assert.match(G.pruefeGeburtsdatum("2020-01-01", heute).text, /plausibel/, "unter 10 Jahren");
    assert.equal(G.pruefeGeburtsdatum("2016-01-01", heute).ok, true, "genau 10 Jahre (Jahrgang)");
  });
  await t.test("nur den Jahrgang korrigieren: der Geburtstag bleibt, wo er war", () => {
    assert.equal(G.datumImJahr("2005-10-02", 2004), "2004-10-02");
    assert.equal(G.datumImJahr("2004-02-29", 2005), "2005-02-28");
    assert.equal(G.datumImJahr("2004-02-29", 2008), "2008-02-29");
    assert.equal(G.datumImJahr("kaputt", 2004), null);
  });
});

// Europe/Zurich hat am 02.10.2026 Sommerzeit: UTC+2.
const Z = "Europe/Zurich";
const TAG = "2026-10-02";
const utc = (hhmm, tag = TAG) => `${tag}T${hhmm}:00.000Z`;
const basis = { heuteIso: TAG, zeitzone: Z, schlafTracking: true, morgenzeitMin: null };

test("wann er aufgestanden ist", async (t) => {
  await t.test("das Nachtende der Uhr, in SEINER Ortszeit", () => {
    const a = G.aufgestandenUm({ ...basis, sleepEndAt: utc("07:57"), sleepStatus: "enhanced_confirmed", sleepHours: 8.7 });
    assert.deepEqual(a, { art: "nachtende", minuten: 9 * 60 + 57 });
  });

  await t.test("ein vorlaeufiges Nachtende ist keins — dort schlief am Anfang des Projekts noch jemand", () => {
    // 7.5 h und nicht 3 h: eine kurze vorlaeufige Nacht faellt AUCH unter die
    // Teil-Scan-Regel, und dieser Fall pruefte die Vorlaeufig-Regel dann gar
    // nicht (Gegenprobe vom 29.09.: Regel entfernt, Test blieb gruen).
    const a = G.aufgestandenUm({ ...basis, sleepEndAt: utc("03:04"), sleepStatus: "AUTO_TENTATIVE", sleepHours: 7.5 });
    assert.equal(a, null);
  });

  await t.test("ein Teil-Scan ebenso (kurzer Wert, nicht bestaetigt, weit unter der Norm)", () => {
    const a = G.aufgestandenUm({ ...basis, sleepEndAt: utc("02:30"), sleepStatus: "enhanced_confirmed", sleepHours: 3.4, schlafNormStunden: 8 });
    assert.equal(a, null);
    const bestaetigt = G.aufgestandenUm({ ...basis, sleepEndAt: utc("02:30"), sleepStatus: "enhanced_confirmed_final", sleepHours: 3.4, schlafNormStunden: 8 });
    assert.equal(bestaetigt?.art, "nachtende", "eine bestaetigte kurze Nacht ist eine kurze Nacht");
  });

  await t.test("ein Nachtende von gestern oder vor 04:00 zaehlt nicht", () => {
    assert.equal(G.aufgestandenUm({ ...basis, sleepEndAt: utc("07:57", "2026-10-01"), sleepStatus: "final", sleepHours: 8 }), null);
    assert.equal(G.aufgestandenUm({ ...basis, sleepEndAt: utc("00:40"), sleepStatus: "final", sleepHours: 8 }), null, "02:40 Ortszeit");
  });

  await t.test("die erste eigene Nachricht, und das frueheste Signal gewinnt", () => {
    const nur = G.aufgestandenUm({ ...basis, ersteNachricht: utc("04:52") });
    assert.deepEqual(nur, { art: "nachricht", minuten: 6 * 60 + 52 });
    const beides = G.aufgestandenUm({ ...basis, sleepEndAt: utc("03:15"), sleepStatus: "final", sleepHours: 7, ersteNachricht: utc("04:52") });
    assert.deepEqual(beides, { art: "nachtende", minuten: 5 * 60 + 15 });
  });

  await t.test("ohne Schlaf-Tracking gilt die eingestellte Morgenzeit, sonst 07:00", () => {
    assert.deepEqual(G.aufgestandenUm({ ...basis, schlafTracking: false, morgenzeitMin: 7 * 60 }), { art: "morgenzeit", minuten: 420 });
    assert.deepEqual(G.aufgestandenUm({ ...basis, schlafTracking: false }), { art: "morgenzeit", minuten: G.FRUEHESTENS_MIN });
    const frueher = G.aufgestandenUm({ ...basis, schlafTracking: false, morgenzeitMin: 8 * 60, ersteNachricht: utc("04:30") });
    assert.equal(frueher?.art, "nachricht", "wer um 06:30 schreibt, ist um 06:30 wach");
  });

  await t.test("mit Schlaf-Tracking und ohne Signal: unbekannt — nicht die Morgenzeit", () => {
    assert.equal(G.aufgestandenUm({ ...basis, morgenzeitMin: 7 * 60 }), null);
  });

  await t.test("eine andere Zone: New York", () => {
    const a = G.aufgestandenUm({ ...basis, zeitzone: "America/New_York", ersteNachricht: "2026-10-02T12:10:00.000Z" });
    assert.deepEqual(a, { art: "nachricht", minuten: 8 * 60 + 10 });
  });
});

test("ab wann der Gruss dran ist", async (t) => {
  const auf = (min, art = "nachtende") => ({ art, minuten: min });

  await t.test("rund zwei Stunden nach dem Aufstehen", () => {
    const vorher = G.grussLage({ jetztMin: 11 * 60 + 56, aufgestanden: auf(9 * 60 + 57), morgenzeitMin: null });
    assert.equal(vorher.faellig, false);
    assert.match(vorher.grund, /ab 11:57/);
    assert.equal(G.grussLage({ jetztMin: 11 * 60 + 57, aufgestanden: auf(9 * 60 + 57), morgenzeitMin: null }).faellig, true);
  });

  await t.test("nie vor 07:00, und nie vor der eigenen Morgenzeit", () => {
    const frueh = G.grussLage({ jetztMin: 6 * 60 + 40, aufgestanden: auf(4 * 60 + 30), morgenzeitMin: null });
    assert.equal(frueh.faellig, false);
    assert.match(frueh.grund, /ab 07:00/);
    const morgenzeit = G.grussLage({ jetztMin: 8 * 60 + 20, aufgestanden: auf(6 * 60 + 5), morgenzeitMin: 8 * 60 + 30 });
    assert.equal(morgenzeit.faellig, false);
    assert.match(morgenzeit.grund, /ab 08:30/);
    assert.equal(G.grussLage({ jetztMin: 8 * 60 + 30, aufgestanden: auf(6 * 60 + 5), morgenzeitMin: 8 * 60 + 30 }).faellig, true);
  });

  await t.test("ohne jedes Signal spaetestens um 13:00", () => {
    const vorher = G.grussLage({ jetztMin: 12 * 60 + 59, aufgestanden: null, morgenzeitMin: null });
    assert.equal(vorher.faellig, false);
    assert.match(vorher.grund, /spaetestens um 13:00/);
    assert.equal(G.grussLage({ jetztMin: 13 * 60, aufgestanden: null, morgenzeitMin: null }).faellig, true);
  });

  await t.test("nach 21:00 nicht mehr — und das heisst 'zu', nicht 'wartet'", () => {
    const spaet = G.grussLage({ jetztMin: 21 * 60, aufgestanden: auf(9 * 60), morgenzeitMin: null });
    assert.equal(spaet.faellig, false);
    assert.equal(spaet.zu, true);
    assert.equal(G.grussLage({ jetztMin: 20 * 60 + 59, aufgestanden: auf(9 * 60), morgenzeitMin: null }).faellig, true);
  });

  await t.test("der Grund nennt, woran das Aufstehen erkannt wurde", () => {
    const g = G.grussLage({ jetztMin: 12 * 60, aufgestanden: auf(9 * 60 + 57, "nachricht"), morgenzeitMin: null });
    assert.match(g.grund, /09:57/);
    assert.match(g.grund, /Nachricht/);
  });
});

test("was der Verlauf von heute verraet", async (t) => {
  const n = (role, iso, content = "x") => ({ role, content, createdAt: new Date(iso) });

  await t.test("die erste eigene Nachricht von HEUTE in seiner Zone, nicht die der Nacht", () => {
    const v = G.ausVerlauf(
      [
        n("user", "2026-10-01T21:30:00.000Z"), // 23:30 gestern
        n("user", "2026-10-02T00:10:00.000Z"), // 02:10 heute — noch Nacht
        // 04:30 in Zuerich, aber 02:30 in UTC: nur wer in SEINER Zone rechnet,
        // zaehlt sie. In UTC gerechnet waere die erste die von 06:52.
        n("user", "2026-10-02T02:30:00.000Z"),
        n("assistant", "2026-10-02T04:00:00.000Z", "Guten Morgen"),
        n("user", "2026-10-02T04:52:00.000Z"), // 06:52
        n("user", "2026-10-02T09:00:00.000Z"),
      ],
      TAG,
      Z,
    );
    assert.equal(v.ersteNachricht?.toISOString(), "2026-10-02T02:30:00.000Z");
    assert.equal(v.schonGratuliert, false);
  });

  await t.test("hat der Coach heute schon gratuliert?", () => {
    const heute = "2026-10-02T08:00:00.000Z";
    assert.equal(G.ausVerlauf([n("assistant", heute, "Alles Gute zum Geburtstag, Fynn!")], TAG, Z).schonGratuliert, true);
    assert.equal(G.ausVerlauf([n("assistant", heute, "Happy Birthday!")], TAG, Z).schonGratuliert, true);
    assert.equal(
      G.ausVerlauf([n("assistant", "2026-10-01T08:00:00.000Z", "Alles Gute zum Geburtstag!")], TAG, Z).schonGratuliert,
      false,
      "gestern zaehlt nicht",
    );
    assert.equal(G.ausVerlauf([n("user", heute, "Alles Gute zum Geburtstag an mich")], TAG, Z).schonGratuliert, false, "nur der Coach");
  });

  await t.test("'Geburtstag' allein ist kein Glueckwunsch — sonst verschluckt ein Nebensatz den Gruss", () => {
    assert.equal(G.enthaeltGlueckwunsch("Viel Spass am Geburtstag deiner Freundin."), false);
    assert.equal(G.enthaeltGlueckwunsch("Herzlichen Glückwunsch zum Geburtstag!"), true);
    assert.equal(G.enthaeltGlueckwunsch("Ich gratuliere dir zum Geburtstag."), true);
    assert.equal(G.enthaeltGlueckwunsch("Alles Gute für dein Spiel am Samstag."), false);
  });
});

test("welcher Text durchgeht", async (t) => {
  await t.test("zwei warme Saetze mit dem richtigen Namen", () => {
    assert.deepEqual(G.pruefeGrussText("Alles Gute zum Geburtstag, Fynn! Heute gehört der Tag dir. 🎂", "Fynn"), { ok: true });
  });

  await t.test("kein Alter, keine Zahl — so entschieden", () => {
    const r = G.pruefeGrussText("Alles Gute zum 21., Fynn! Geniess den Tag.", "Fynn");
    assert.equal(r.ok, false);
    assert.match(r.grund, /Zahl/);
  });

  await t.test("keine Frage, kein Steuermarker, nicht zu lang, nicht zu viele Saetze", () => {
    assert.match(G.pruefeGrussText("Alles Gute, Fynn! Was hast du heute vor?", "Fynn").grund, /Frage/);
    assert.match(G.pruefeGrussText("Alles Gute, Fynn! [[morgencheck: x]]", "Fynn").grund, /Steuermarker/);
    assert.match(G.pruefeGrussText(`Alles Gute, Fynn! ${"Sehr schön. ".repeat(30)}`, "Fynn").grund, /lang/);
    assert.match(G.pruefeGrussText("Alles Gute, Fynn! Eins. Zwei. Drei.", "Fynn").grund, /Saetze/);
    assert.match(G.pruefeGrussText("   ", "Fynn").grund, /leer/);
  });

  // Die folgenden vier stammen aus der ersten Probe mit dem echten Modell
  // (29.09.2026, 9 Texte, alle von der ersten Pruefung durchgewinkt).
  await t.test("echte Umlaute — die Umschrift der Anweisung schrieb das Modell nach", () => {
    assert.match(G.pruefeGrussText("Alles Gute, Fynn! Geniess deinen Tag in vollen Zuegen.", "Fynn").grund, /Umschrift/);
    assert.match(G.pruefeGrussText("Alles Gute, Erich! Ich hoffe, du feierst heute schoen.", "Erich").grund, /Umschrift/);
    assert.match(G.pruefeGrussText("Alles Gute, Erich! Einen wunderschoenen Tag.", "Erich").grund, /Umschrift/, "der Stamm mitten im Wort");
    assert.equal(G.pruefeGrussText("Alles Gute, Fynn! Auf ein neues Jahr voller Feuer.", "Fynn").ok, true, "neue und Feuer sind keine Umschrift");
  });

  await t.test("Umschrift wird zurueckgeschrieben, gross wie klein — der Rest bleibt, wie er war", () => {
    assert.equal(
      G.repariereUmschrift("Fynn, ich wuensche dir einen wunderschoenen Tag – geniess ihn in vollen Zuegen!"),
      "Fynn, ich wünsche dir einen wunderschönen Tag – geniess ihn in vollen Zügen!",
    );
    assert.equal(G.repariereUmschrift("Ueberraschung! Alles Gute fuer dein neues Jahr voller Feuer."), "Überraschung! Alles Gute für dein neues Jahr voller Feuer.");
    assert.equal(G.repariereUmschrift("Alles Gute zum Geburtstag, Noé! 🎂"), "Alles Gute zum Geburtstag, Noé! 🎂");
    // Danach besteht der Text die Pruefung — genau der Fall aus der Probe.
    assert.deepEqual(G.pruefeGrussText(G.repariereUmschrift("Fynn, alles Gute zum Geburtstag – ich wuensche dir einen richtig schoenen Tag. 🎂"), "Fynn"), { ok: true });
  });

  await t.test("kein Training, auch nicht als Witz", () => {
    const r = G.pruefeGrussText("Fynn, alles Gute! Ein Tag, so gut, wie du nach einem Ruhetag aussiehst.", "Fynn");
    assert.match(r.grund, /Training/);
    assert.match(G.pruefeGrussText("Alles Gute, Fynn! Heute bleibt der Plan liegen.", "Fynn").grund, /Training/);
  });

  await t.test("keine Anrede, die ein Geschlecht voraussetzt, keine Unterschrift", () => {
    assert.match(G.pruefeGrussText("Fynn, herzlichen Geburtstag, mein Freund! Geniess den Tag.", "Fynn").grund, /Anrede/);
    assert.match(G.pruefeGrussText("Erich, alles Gute zum Geburtstag! Herzliche Grüsse von Ruben", "Erich").grund, /Grussformel/);
  });

  // Aus der zweiten Probe (15 Texte, 14 durchgewinkt, beim Lesen vier davon falsch).
  await t.test("kein Sportvergleich — 'Lauf' als Wort, nicht 'im Laufe' oder 'laeuft'", () => {
    assert.match(G.pruefeGrussText("Fynn, alles Gute! Ich wünsche dir einen Tag wie ein perfekter Lauf.", "Fynn").grund, /Training/);
    assert.equal(G.pruefeGrussText("Fynn, alles Gute! Im Laufe des Tages wirst du sehen, wie gut alles läuft.", "Fynn").ok, true);
  });

  await t.test("keine erfundene gemeinsame Geschichte, kein 'Athlet'", () => {
    assert.match(G.pruefeGrussText("Erich, herzlichen Geburtstag! Schön, wie du Jahr für Jahr dranbleibst.", "Erich").grund, /Geschichte/);
    assert.match(G.pruefeGrussText("Erich, alles Gute! Schön, dich als Athlet und Mensch zu begleiten.", "Erich").grund, /Anrede/);
  });

  await t.test("'anfühlt' gibt es nur mit 'sich'", () => {
    assert.match(G.pruefeGrussText("Fynn, alles Gute! Ich wünsche dir einen Tag, der genau so gut anfühlt wie Sonne.", "Fynn").grund, /Grammatik/);
    assert.equal(G.pruefeGrussText("Fynn, alles Gute! Ich wünsche dir einen Tag, der sich richtig gut anfühlt.", "Fynn").ok, true);
  });

  await t.test("ein Tippfehler mit drei gleichen Buchstaben faellt durch", () => {
    assert.match(G.pruefeGrussText("Erich, alles Gute! Lassst dich heute feiern.", "Erich").grund, /Tippfehler/);
  });

  await t.test("der Vorname genau so, wie er im Profil steht", () => {
    assert.match(G.pruefeGrussText("Alles Gute zum Geburtstag, Finn! Geniess den Tag.", "Fynn").grund, /Vorname/);
    assert.equal(G.pruefeGrussText("Alles Gute zum Geburtstag! Geniess den Tag.", null).ok, true, "ohne bekannten Namen");
  });

  await t.test("der feste Text haelt sich selbst an die Regeln — mit und ohne Namen", () => {
    assert.deepEqual(G.pruefeGrussText(G.grussRueckfall("Fynn"), "Fynn"), { ok: true });
    assert.deepEqual(G.pruefeGrussText(G.grussRueckfall(null), null), { ok: true });
    assert.deepEqual(G.pruefeGrussText(G.grussRueckfall("Anna-Lena"), "Anna-Lena"), { ok: true });
  });

  await t.test("die Anweisung traegt den Namen woertlich — nie ein Beispielname", () => {
    assert.ok(G.grussAnweisung("Noé").includes("»Noé«"));
    const ohne = G.grussAnweisung(null);
    assert.ok(!/»\s*«|»(null|undefined)«/.test(ohne), "ohne Namen kein leeres oder »null«-Zitat");
    assert.match(ohne, /ohne Namen/);
    assert.ok(!G.grussAnweisung("Erich").includes("Fynn"));
  });
});

test("die Zeile im Athletenkontext", async (t) => {
  await t.test("nur am Geburtstag, sonst gar nichts", () => {
    assert.equal(G.geburtstagsZeile("2005-10-01", TAG), "");
    assert.equal(G.geburtstagsZeile(null, TAG), "");
    assert.match(G.geburtstagsZeile("2005-10-02", TAG), /^Heute hat er Geburtstag\./);
  });
  await t.test("sie haelt den Coach vom doppelten Glueckwunsch ab und laesst das Training in Ruhe", () => {
    const z = G.geburtstagsZeile("2005-10-02", TAG);
    assert.match(z, /eigene kurze Nachricht/);
    assert.match(z, /nicht zusätzlich/);
    assert.match(z, /Training ändert der Tag nichts/);
  });
});
