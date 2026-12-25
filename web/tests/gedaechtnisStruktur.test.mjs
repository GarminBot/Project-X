// Ein Gedaechtnis-Eintrag mit Feldern (R-131, lib/engines/gedaechtnisStruktur.ts): Art, Urheber,
// Thema, Ende, ersetzt. Neue Eintraege tragen sie, fuer alte leitet der Code sie aus Quelle und
// Wortlaut ab. Die Ableitung darf sich irren, aber nur in eine Richtung: im Zweifel bleibt es im
// Gespraech. Alle Beispiele sind erfunden.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  abgeloestDurchThema,
  artVon,
  artZumSpeichern,
  endeImText,
  etikett,
  giltHeute,
  istErsetzt,
  kern,
  kurzThema,
  ohneEtikett,
  spaeterGeaendert,
  standVon,
  themaSchluessel,
  themaText,
  ueberholtVermerk,
  urheberVon,
} from "../lib/engines/gedaechtnisStruktur.ts";

const TAG = 86_400_000;
const JETZT = Date.parse("2027-03-20T00:00:00Z");
let n = 0;
const e = (content, source = "coach-memo", tag = "2027-03-10", felder = {}) => ({ id: `e${++n}`, content, source, createdAt: new Date(`${tag}T08:00:00Z`), ...felder });
const art = (...x) => artVon(e(...x)).art;

test("die Art: was der Schreiber gesetzt hat, gilt; sonst entscheidet die Herkunft, dann der Wortlaut", () => {
  assert.deepEqual(artVon(e("Hume-Messung: 70 kg, 15 %, 60 kg, 34 kg", "coach-memo", "2027-03-10", { art: "abmachung" })), { art: "abmachung", sicher: true });
  assert.equal(art("Kein Laufen bis zur Kontrolle", "arzt"), "abmachung");
  assert.equal(art("Aus dem Labor: Schwellenpuls 170?", "testwerte-vorschlag"), "pruefpunkt");
  assert.equal(art("plan.pdf:\nWoche 1", "pdf:plan.pdf"), "dokument");
  assert.equal(art("Einstellungsänderung: Freitag nur noch eine Einheit", "chat"), "verlauf");
  // Derselbe Satz ohne die App als Schreiber ist kein Protokoll.
  assert.notEqual(art("Einstellungsänderung: Freitag nur noch eine Einheit", "coach-memo"), "verlauf");
});

test("eine Koerperanalyse ist ein Messwert, ein Ziel oder ein Wunsch darueber nicht", () => {
  assert.equal(art("InBody 14.03.2027: Gewicht 70.2 kg, Körperfett 14.8 %, Muskelmasse 34.1 kg"), "messwert");
  assert.equal(art("Die neue Körperanalyse vom 14.03.2027 wie immer am Sonntag: 70.2 kg, 14.8 %, 34.1 kg"), "messwert");
  assert.notEqual(art("Muskelmasse halten, Gewicht 70 kg bei 14 % Fett, 2 bis 3 Mal Kraft"), "messwert", "nur am Anfang erkannt");
  assert.notEqual(art("InBody jeden Sonntag 14.03., 21.03.2027 und 28.03.2027: er will die Werte erklärt haben"), "messwert");
  assert.notEqual(art("InBody folgt am 14.03."), "messwert", "ohne Werte ist es keine Messung");
  assert.equal(art("InBody 14.03.2027: Gewicht 70.2 kg, Körperfett 14.8 %, Muskelmasse 34.1 kg", "manual"), "angabe", "was er selbst notiert, bleibt im Gespräch");
});

test("ein Tagebucheintrag ist Verlauf, ausser es steht etwas darin, das weiter gilt", () => {
  for (const s of ["2027-03-14 (So): Longrun 90 Min, RPE 5, Beine gut", "Am Sa 13.03.2027: Spiel, 70 Min auf dem Feld", "14.03. Intervalle, Ziel der Woche erreicht"]) assert.equal(art(s), "verlauf", s);
  for (const s of ["2027-03-14: Ab jetzt nur noch zwei Läufe je Woche abgemacht", "14.03.2027: will keine Bergläufe mehr", "14.03.2027: Freitag ist dauerhaft frei"]) assert.equal(art(s), "abmachung", s);
  assert.equal(art("2027-03-14: Longrun 90 Min", "aus-chat"), "angabe", "der Merk-Lauf schreibt kein Tagebuch");
  assert.equal(art("14 Tage Pause nach dem Rennen"), "angabe", "eine Zahl am Anfang ist kein Datum");
});

test("im Zweifel ist es eine Angabe, und die bleibt", () => {
  for (const s of ["Kniebeugen über 90 Grad reizen das Knie", "Drei Einheiten je Woche sind realistisch", "Arbeitet Schicht"]) {
    assert.equal(art(s), "angabe", s);
    assert.equal(artVon(e(s)).sicher, false);
    assert.equal(giltHeute(e(s, "coach-memo", "2025-01-10"), JETZT), true, `${s}: gilt auch nach zwei Jahren`);
  }
  assert.equal(art("Hat zu Hause eine Rolle und Kurzhanteln"), "ausruestung");
  assert.equal(art("Will die Rolle nur noch bei Regen benutzen, zu Hause vorhanden"), "abmachung", "ein Wille geht vor");
  assert.equal(art("Offen: wann das nächste Rennen ist"), "pruefpunkt");
});

test("beim Speichern: ein Verlauf, der nach etwas Dauerhaftem klingt, wird eine Abmachung", () => {
  assert.equal(artZumSpeichern("verlauf", "Longrun am Sonntag lief gut"), "verlauf");
  assert.equal(artZumSpeichern("verlauf", "Longrun ab jetzt immer am Samstag"), "abmachung");
  assert.equal(artZumSpeichern("pruefpunkt", "Offen: welches Rennen im Herbst"), "pruefpunkt");
  // Messwerte gehoeren nicht ins Gedaechtnis, und was nicht in der Liste steht, setzt keine Art.
  for (const a of ["messwert", "termin", undefined, 3]) assert.equal(artZumSpeichern(a, "Gewicht 70 kg"), null);
});

test("der Urheber: «von ihm» nur, wenn die Quelle oder der Satz es hergibt", () => {
  assert.equal(urheberVon(e("Mo Ruhetag", "manual")), "athlet");
  assert.equal(urheberVon(e("Mo Ruhetag", "aus-chat")), "athlet");
  assert.equal(urheberVon(e("Er möchte montags Ruhetag")), "athlet");
  assert.equal(urheberVon(e("Mo Ruhetag")), "coach", "der Coach hat es geschrieben, der Satz sagt nicht, von wem es kommt");
  assert.equal(urheberVon(e("Er möchte montags Ruhetag", "chat")), "coach");
  assert.equal(urheberVon(e("Kein Laufen", "arzt")), "arzt");
  assert.equal(urheberVon(e("Er möchte montags Ruhetag", "coach-memo", "2027-03-10", { urheber: "trainer" })), "trainer", "das Feld geht vor");
  assert.equal(urheberVon(e("Mo Ruhetag", "manual", "2027-03-10", { urheber: "erfunden" })), "athlet");
});

test("wann ein Eintrag nicht mehr gilt: das Feld entscheidet, der letzte Tag zaehlt noch dazu", () => {
  const bis = (tag, felder) => standVon(e("Kein Rad", "coach-memo", "2027-03-01", felder), Date.parse(`${tag}T00:00:00Z`)).abgelaufen;
  assert.deepEqual([bis("2027-03-14", { gueltigBis: "2027-03-14" }), bis("2027-03-15", { gueltigBis: "2027-03-14" })], [false, true]);
  assert.match(standVon(e("Kein Rad", "coach-memo", "2027-03-01", { gueltigBis: "2027-03-14" }), JETZT).grund, /galt nur bis 14\.03\.2027/);
  // Unlesbar ist kein Ende.
  assert.equal(bis("2027-03-15", { gueltigBis: "bald" }), false);
  // Das Feld geht vor dem Text, und ein Ende im Text gilt auch ohne Feld.
  assert.equal(standVon(e("Kein Rad. Gilt bis 14.03.2027.", "aus-chat", "2027-03-01", { gueltigBis: "2027-04-30" }), JETZT).abgelaufen, false);
  assert.equal(standVon(e("Kein Rad. Gilt bis 14.03.2027.", "aus-chat", "2027-03-01"), JETZT).abgelaufen, true);
});

test("eine aerztliche Vorgabe endet nie von selbst, auch nicht ueber ein Feld", () => {
  assert.equal(standVon(e("Kein Laufen. Gilt bis 01.02.2027.", "arzt", "2027-01-10", { gueltigBis: "2027-02-01" }), JETZT).abgelaufen, false);
  assert.equal(standVon(e("Kein Laufen bis zur Kontrolle", "coach-memo", "2026-01-10", { urheber: "arzt", art: "verlauf" }), JETZT).abgelaufen, false);
});

test("ein offener Punkt verfaellt nach vier Wochen, ein Verlauf nach zwei; alles andere nicht ueber sein Alter", () => {
  const alt = (tage, a) => standVon({ ...e("Frage nach dem Rennen"), createdAt: new Date(JETZT - tage * TAG), art: a }, JETZT).abgelaufen;
  assert.deepEqual([alt(28, "pruefpunkt"), alt(29, "pruefpunkt")], [false, true]);
  assert.deepEqual([alt(14, "verlauf"), alt(15, "verlauf")], [false, true]);
  for (const a of ["abmachung", "angabe", "ausruestung"]) assert.equal(alt(400, a), false, a);
});

test("ein Zeitraum am Anfang des Satzes ist sein Ende, ausser danach geht etwas weiter", () => {
  const ende = (s) => {
    const ms = endeImText(s, new Date("2027-02-01T08:00:00Z"));
    return ms == null ? null : new Date(ms).toISOString().slice(0, 10);
  };
  assert.equal(ende("Hat vom 02.02. bis 13.03.2027 Prüfungen, wenig Zeit"), "2027-03-13");
  assert.equal(ende("Ist ab Sa 07.02. bis Sa 14.02. in den Ferien"), "2027-02-14");
  assert.equal(ende("Vom 02.02. bis 13.03.2027 locker, danach drei harte Einheiten"), null, "es geht weiter");
  assert.equal(ende("Vom 02.02. bis 13.03.2027 Prüfungen, Rennen am 20.03.2027"), null, "ein spaeteres Datum steht noch aus");
  assert.equal(ende("Vom 02.02. bis 13.03.2027 jeden Freitag Ruhetag"), null);
  assert.equal(ende("Will den Longrun am Samstag, weil sonntags die Familie dran ist, erstmals 02.02. bis 13.03.2027"), null, "nur am Anfang");
  const s = (quelle, tag) => standVon(e("Hat vom 02.02. bis 13.03.2027 Prüfungen", quelle, "2027-02-01"), Date.parse(`${tag}T00:00:00Z`)).abgelaufen;
  assert.deepEqual([s("coach-memo", "2027-03-13"), s("coach-memo", "2027-03-14")], [false, true], "bis Dezember 2026 galt so ein Satz des Coachs fuer immer");
  assert.equal(s("pdf:plan.pdf", "2027-03-14"), false, "ein Dokument nennt viele Zeitraeume, der erste ist nicht sein Ende");
});

test("ersetzt: als Feld oder als Vermerk im Text, und beides ist endgueltig", () => {
  for (const x of [e("Mo Ruhetag", "coach-memo", "2027-03-01", { ersetztAm: "2027-03-05" }), e("[ersetzt am 05.03.2027] Mo Ruhetag")]) {
    assert.equal(istErsetzt(x), true);
    const s = standVon(x, JETZT);
    assert.deepEqual([s.ersetzt, s.abgelaufen], [true, true]);
    assert.match(s.grund, /am 05\.03\.2027 durch einen neueren Eintrag ersetzt/);
  }
  assert.equal(istErsetzt(e("Mo Ruhetag")), false);
  // Auch, wenn das Ende noch weit weg waere.
  assert.equal(standVon(e("Mo Ruhetag", "coach-memo", "2027-03-01", { ersetztAm: "2027-03-05", gueltigBis: "2027-12-31" }), JETZT).abgelaufen, true);
});

test("ein Thema ist nur, wozu EIN Stand gelten kann", () => {
  for (const zuWeit of ["Kraft", "Ernährung", "Training", "Longrun", "Freitag", "Tag", "Kraft Umfang", "Wochenstruktur", "", null, undefined]) assert.equal(themaSchluessel(zuWeit), null, String(zuWeit));
  for (const [a, b] of [["Ruhetag Freitag", "freitag ruhetage"], ["Ruhetag am Fr", "Ruhetag Freitag"], ["Krafttage", "Krafttag"]]) assert.equal(themaSchluessel(a), themaSchluessel(b), "Reihenfolge und Schreibweise zaehlen nicht");
  // Was hier zusammenfaellt, loescht eine Abmachung: im Zweifel sind es zwei Themen.
  for (const [a, b] of [["Ruhetag Freitag", "Ruhetag Montag"], ["Longrun-Tag", "Lauf-Tage"], ["Trainingszeit", "Trainingstage"], ["Schwellentest", "Schwellentempo"], ["Schwimmen Freitag", "Hallenbad Freitag"]]) {
    assert.ok(themaSchluessel(a) && themaSchluessel(b), `${a}, ${b}`);
    assert.notEqual(themaSchluessel(a), themaSchluessel(b), `${a}, ${b}`);
  }
  assert.equal(themaText("  Ruhetag\n[Freitag] «neu» "), "Ruhetag Freitag neu");
  assert.equal(themaText("x".repeat(200)).length, 60);
  for (const leer of ["", " a ", 7, null]) assert.equal(themaText(leer), null);
});

test("gleiches Thema ersetzt, aber nie einen Eintrag von Hand oder einen dauerhaften durch etwas Befristetes", () => {
  const thema = "Ruhetag Freitag";
  const alt = e("Freitag ist Ruhetag", "coach-memo", "2027-03-01", { thema });
  const befristet = e("Freitag diese Woche frei. Gilt bis 21.03.2027.", "aus-chat", "2027-03-02", { thema });
  const uebrige = [
    e("Freitag ist Ruhetag", "manual", "2027-03-01", { thema }),
    e("Freitag kein Sport", "arzt", "2027-03-01", { thema }),
    e("Montag ist Ruhetag", "coach-memo", "2027-03-01", { thema: "Ruhetag Montag" }),
    e("Freitag ist Ruhetag", "coach-memo", "2027-03-01"),
    e("Freitag war Ruhetag", "coach-memo", "2027-03-01", { thema, gueltigBis: "2027-03-05" }),
  ];
  const ids = (neu) => abgeloestDurchThema({ content: "Freitag neu Longrun", thema, ...neu }, [alt, befristet, ...uebrige], JETZT).map((x) => x.id);
  assert.deepEqual(ids({}), [alt.id, befristet.id]);
  assert.deepEqual(ids({ gueltigBis: "2027-03-26" }), [befristet.id], "«diese Woche» loescht den festen Ruhetag nicht");
  assert.deepEqual(ids({ content: "Freitag Longrun. Gilt bis 26.03.2027." }), [befristet.id], "auch wenn das Ende nur im Satz steht");
  assert.deepEqual(ids({ thema: "Training" }), []);
  assert.deepEqual(ids({ thema: null }), []);
  // Eben erst gemerkt, von einer Uhr, die etwas vorgeht (die der Datenbank): er ist trotzdem der aeltere.
  const eben = { ...alt, id: "eben", createdAt: new Date(JETZT + 8) };
  assert.deepEqual(abgeloestDurchThema({ content: "Freitag neu Longrun", thema }, [eben], JETZT).map((x) => x.id), ["eben"]);
});

test("das Etikett sagt, was es ist und wessen Satz, und nur bei seinem eigenen «von ihm»", () => {
  const k = (x) => etikett(x, standVon(x, JETZT));
  assert.equal(k(e("Mo ist Ruhetag, abgemacht", "aus-chat")), "Abmachung, von ihm");
  assert.equal(k(e("Mo ist Ruhetag, abgemacht")), "Abmachung, von dir notiert");
  assert.equal(k(e("Umfang 8 h", "coach-memo", "2027-03-10", { urheber: "trainer", art: "abmachung" })), "Vorgabe seines Trainers");
  assert.equal(k(e("Kein Laufen", "arzt")), "aerztliche Vorgabe");
  assert.equal(k(e("Arbeitet Schicht")), "Notiz");
  assert.equal(k(e("Arbeite Schicht", "manual")), "von ihm gesagt");
  assert.equal(k(e("Einstellungsänderung: FTP 250", "chat")), "Protokoll");
});

test("der Zusatz an einem alten Eintrag: ein Protokoll ist von damals, nicht ueberholt", () => {
  const v = (x) => ueberholtVermerk(x, standVon(x, JETZT));
  assert.match(v(e("Einstellungsänderung: FTP 250", "chat", "2027-01-10")), /von damals: was heute gilt, steht im Profil/);
  assert.match(v(e("2027-01-14: Longrun 90 Min", "coach-memo", "2027-01-14")), /war der Stand an jenem Tag/);
  assert.match(v(e("labor.pdf:\nStufentest vom 08.01.2027", "pdf:labor.pdf", "2027-01-10")), /Stand von damals: alle Daten darin sind vorbei/);
  assert.match(v(e("Kein Rad", "coach-memo", "2027-01-10", { gueltigBis: "2027-02-01" })), /UEBERHOLT.*galt nur bis 01\.02\.2027/);
});

test("mitkopierte Etiketten fallen weg, der Satz nie ganz", () => {
  assert.equal(ohneEtikett("[Abmachung, von ihm, 2027-03-10] [deal] Mo Ruhetag"), "Mo Ruhetag");
  assert.equal(ohneEtikett("[ersetzt am 05.03.2027] [regel] Mo Ruhetag"), "Mo Ruhetag");
  assert.equal(ohneEtikett("[Mo] und [Fr] sind frei"), "[Mo] und [Fr] sind frei", "eine Klammer im Satz ist kein Etikett");
  assert.equal(ohneEtikett("[regel]"), "[regel]");
});

test("das Stichwort im Verzeichnis: das Thema, sonst wovon der Satz handelt, ohne Vorspann und Datum", () => {
  assert.equal(kurzThema(e("Longrun immer am Samstag", "coach-memo", "2027-03-10", { thema: "Longrun-Tag" })), "Longrun-Tag");
  assert.equal(kurzThema(e("Aussage des Athleten vom 14.03.2027, im Wortlaut: «Die Rolle ist kaputt»", "aus-chat")), "«Die Rolle ist kaputt»");
  assert.equal(kurzThema(e("Dauerhaft (ab 10.03.2027): Dehnen nach jedem Lauf.")), "Dehnen nach jedem Lauf");
  assert.equal(kurzThema(e("2027-03-14 (So): Longrun 90 Min")), "Longrun 90 Min");
  const lang = kurzThema(e("Steigerungsläufe am Ende jeder lockeren Einheit, sechs bis acht Stück"));
  assert.ok(lang.length <= 43 && lang.endsWith("…"), lang);
});

test("der Kern einer langen Notiz sind ihre ersten Saetze", () => {
  assert.equal(kern("Kurz.", 240), "Kurz.");
  assert.equal(kern("Der Longrun ist fest am Samstag mit dem Verein. Die Begründung steht hier und ist lang.", 60), "Der Longrun ist fest am Samstag mit dem Verein. …");
  const einSatz = kern(`Longrun ${"und noch ein Wort ".repeat(30)}`, 60);
  assert.ok(einSatz.length <= 62 && einSatz.endsWith(" …"));
  // Ein winziger erster Satz ist nicht der Kern.
  assert.match(kern(`Gut. ${"Der Longrun liegt fest am Samstag, weil sonntags die Familie dran ist und der Verein samstags läuft. ".repeat(3)}`, 120), /Longrun liegt fest am Samstag/);
});

test("wurde danach etwas umgestellt, haengt es an der aelteren Notiz: derselbe Wochentag und zwei weitere Worte", () => {
  const notiz = e("Dienstag und Donnerstag sind Doppeltage, morgens Lauf, abends Kraft", "coach-memo", "2027-02-01");
  const danach = e("Einstellungsänderung: Donnerstag nur noch Lauf am Morgen, Kraft neu am Mittwochabend", "chat", "2027-02-20");
  assert.equal(spaeterGeaendert(notiz, [danach, notiz])?.id, danach.id);
  for (const [was, p] of [
    ["ohne gemeinsamen Wochentag", e("Einstellungsänderung: morgens Lauf, abends Kraft gestrichen", "chat", "2027-02-20")],
    ["nur ein weiteres gemeinsames Wort", e("Einstellungsänderung: Donnerstag Kraft nur noch zu Hause", "chat", "2027-02-20")],
    ["frueher geschrieben", e(danach.content, "chat", "2027-01-20")],
    ["in derselben Stunde", { ...danach, createdAt: new Date(notiz.createdAt.getTime() + 30 * 60_000) }],
    ["eine Schwelle, keine Einstellung", e("Anpassung der Leistungsschwellen: Donnerstag Lauf Kraft morgens", "chat", "2027-02-20")],
  ]) {
    assert.equal(spaeterGeaendert(notiz, [p, notiz]), null, was);
  }
  assert.equal(spaeterGeaendert(e("Lauf morgens, Kraft abends", "coach-memo", "2027-02-01"), [danach]), null, "ohne Wochentag in der Notiz");
});
