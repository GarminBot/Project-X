// Bewertungen von 1 bis 5 — die reinen Regeln (lib/bewertung.ts): wann
// gefragt wird, wie eine Antwort gelesen wird, was der Inhaber sieht und was
// auf die Website darf. Der Ablauf gegen die Datenbank steht in
// tests/bewertungFluss.test.mjs.
//
// Die Faelle sind so gewaehlt, dass der falsche Weg ein anderes Ergebnis gibt:
// „40“ ist keine 4, „4/5 Intervalle“ ist ein Trainingsbericht, „4 von 5
// Sternen“ hat keinen Text „Sternen“, und eine blanke „4“ zaehlt nur direkt
// nach der Frage.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BEWERTUNG_NACH_TAGEN,
  bewertungsSchritt,
  dankTextTeam,
  darfErscheinen,
  ergaenztText,
  frageLage,
  frageText,
  istInsider,
  istOhneText,
  leseBewertung,
  leseZustimmung,
  meldeBereit,
  meldeText,
  profilStatusText,
  sterneText,
  textFrage,
  websiteStand,
  zustimmungsFrage,
} from "../lib/bewertung.ts";
import { leseMarker, ohneCodeMarker } from "../lib/chatMarker.ts";

const wert = (t, direkt = true) => {
  const l = leseBewertung(t, { direkt });
  return l?.art === "wert" ? [l.wert, l.text] : l?.art === "unklar" ? [l.grund, l.zwischen ?? null] : null;
};

test("direkt nach der Frage: Knopf, getippte Zahl, Zahl mit Text, Zahlwort", () => {
  assert.deepEqual(wert("4"), [4, null]);
  assert.deepEqual(wert(" 5! "), [5, null]);
  assert.deepEqual(wert("eine 3"), [3, null]);
  assert.deepEqual(wert("vier"), [4, null]);
  assert.deepEqual(wert("Fünf"), [5, null]);
  assert.deepEqual(wert("4 – der Plan passt, die Morgennachricht ist mir zu lang"), [4, "der Plan passt, die Morgennachricht ist mir zu lang"]);
  assert.deepEqual(wert("5, bin begeistert"), [5, "bin begeistert"]);
  assert.deepEqual(wert("Ganz klar 5, der Plan ist mega"), [5, "der Plan ist mega"]);
  assert.deepEqual(wert("Ehrlich gesagt 3, die Nachrichten sind mir zu viele"), [3, "Ehrlich gesagt 3, die Nachrichten sind mir zu viele"]);
  assert.deepEqual(wert("Der Plan ist gut, 4"), [4, "Der Plan ist gut"]);
  assert.deepEqual(wert("Erst 2 Wochen dabei, aber 4"), [4, "Erst 2 Wochen dabei, aber 4"]);
});

test("eindeutige Formen gelten auch Tage spaeter, wenn anderes dazwischen kam", () => {
  assert.deepEqual(wert("4/5", false), [4, null]);
  assert.deepEqual(wert("5/5 — mega", false), [5, "mega"]);
  assert.deepEqual(wert("4 von 5 Sternen", false), [4, null]);
  assert.deepEqual(wert("vier von fünf", false), [4, null]);
  assert.deepEqual(wert("Super Plan! 5/5", false), [5, "Super Plan!"]);
  assert.deepEqual(wert("4 Sterne", false), [4, null]);
  assert.deepEqual(wert("Note 5", false), [5, null]);
  assert.deepEqual(wert("Bewertung: 3", false), [3, null]);
  assert.deepEqual(wert("Ich gebe dir eine 4, weil die Uhr-Einheiten super sind", false), [4, "weil die Uhr-Einheiten super sind"]);
  assert.deepEqual(wert("⭐⭐⭐⭐", false), [4, null]);
  assert.deepEqual(wert("★★★★☆ toller Coach", false), [4, "toller Coach"]);
});

test("was KEINE Bewertung ist — die Fallen", () => {
  // Eine blanke Zahl ist nur direkt nach der Frage eine Bewertung.
  assert.equal(wert("4", false), null);
  // Zahlen, die laenger sind: „40“ ist keine 4, „45 Minuten“ auch nicht.
  assert.equal(wert("40"), null);
  assert.equal(wert("45 Minuten locker"), null);
  // Messungen
  assert.equal(wert("5 km gelaufen"), null);
  assert.equal(wert("4x 800 m"), null);
  assert.equal(wert("3 Sätze Kniebeugen"), null);
  assert.equal(wert("4/5 Intervalle geschafft", false), null);
  assert.equal(wert("4 von 5 Intervallen geschafft", false), null);
  // Zwei Zahlen ohne Messung — welche? Lieber ans Modell.
  assert.equal(wert("zwischen 3 und 4 Tagen, vielleicht 2"), null);
  // Ein Trainingsbericht mit „8 von 10“ ist keine andere Skala, wenn nicht gefragt wurde.
  assert.equal(wert("8 von 10 Intervallen", false), null);
  // Ohne Zahl
  assert.equal(wert("Gut"), null);
  assert.equal(wert("Was steht morgen an?"), null);
  assert.equal(wert(""), null);
});

test("halbe Noten und eine andere Skala: nachfragen, nichts speichern", () => {
  assert.deepEqual(wert("4.5"), ["halb", [4, 5]]);
  assert.deepEqual(wert("4,5"), ["halb", [4, 5]]);
  assert.deepEqual(wert("3-4"), ["halb", [3, 4]]);
  assert.deepEqual(wert("4 bis 5"), ["halb", [4, 5]]);
  assert.deepEqual(wert("4.5/5", false), ["halb", [4, 5]]);
  assert.deepEqual(wert("10/10"), ["skala", null]);
  assert.deepEqual(wert("8"), ["skala", null]);
  // „1-2 Mal pro Woche“ ist keine halbe Note.
  assert.equal(wert("1-2 Mal pro Woche"), null);
});

test("Zustimmung: Knopf oder getippt, „ja“ heisst ohne Namen", () => {
  assert.equal(leseZustimmung("Mit Vornamen"), "vorname");
  assert.equal(leseZustimmung("ja gerne, mit meinem Namen"), "vorname");
  assert.equal(leseZustimmung("Ohne Namen"), "anonym");
  assert.equal(leseZustimmung("anonym bitte"), "anonym");
  assert.equal(leseZustimmung("ohne vornamen"), "anonym");
  assert.equal(leseZustimmung("Nicht zeigen"), "nein");
  assert.equal(leseZustimmung("nö"), "nein");
  assert.equal(leseZustimmung("Nein danke"), "nein");
  assert.equal(leseZustimmung("Ja"), "anonym");
  assert.equal(leseZustimmung("Was steht morgen an?"), null);
  assert.equal(leseZustimmung("nördlich laufen"), null);
});

test("„Ohne Text“ und andere Neins auf die Frage nach dem Satz", () => {
  assert.equal(istOhneText("Ohne Text"), true);
  assert.equal(istOhneText("nö"), true);
  assert.equal(istOhneText("kein Text."), true);
  assert.equal(istOhneText("Der Plan passt sehr gut"), false);
});

test("die Texte tragen Knoepfe und den Schritt — und der Schritt erscheint nirgends", () => {
  for (const [text, schritt, knoepfe] of [
    [frageText(14), "wert", ["1", "2", "3", "4", "5"]],
    [textFrage(4), "text", ["Ohne Text"]],
    [zustimmungsFrage(true), "zustimmung", ["Mit Vornamen", "Ohne Namen", "Nicht zeigen"]],
  ]) {
    assert.equal(bewertungsSchritt(text), schritt);
    const m = leseMarker(text);
    assert.deepEqual(m.chips.map((c) => c.text), knoepfe);
    assert.doesNotMatch(m.text, /\[\[|bewertung:/, "der Marker darf nie sichtbar werden");
    // WhatsApp: hoechstens 20 Zeichen je Knopf, sonst wird es eine Liste oder Text.
    for (const k of knoepfe) assert.ok(k.length <= 20, k);
  }
  assert.equal(bewertungsSchritt("Guten Morgen! Wie war die Nacht?"), null);
  // Das Modell sieht den Schritt nie (es soll ihn nicht nachahmen), die Chips schon.
  const fuersModell = ohneCodeMarker(frageText(14));
  assert.doesNotMatch(fuersModell, /bewertung:/);
  assert.match(fuersModell, /\[\[antworten: 1 \| 2 \| 3 \| 4 \| 5\]\]/);
  assert.match(frageText(14), /seit zwei Wochen/);
  assert.match(frageText(70), /seit ein paar Monaten/);
  assert.match(zustimmungsFrage(true), /mit deinem Text/);
  assert.doesNotMatch(zustimmungsFrage(false), /mit deinem Text/);
});

test("wann gefragt wird: 14 Tage nach der Einrichtung, 12–20 Uhr, nie Betreiber oder Familie", () => {
  const jetzt = new Date("2026-10-18T12:00:00Z");
  const vor = (tage) => new Date(jetzt.getTime() - tage * 86_400_000);
  const basis = { setupCompletedAt: vor(15), jetzt, jetztMin: 13 * 60, insider: false, geburtstag: false, schonEineNachricht: false };
  assert.equal(frageLage(basis).faellig, true);
  assert.equal(frageLage({ ...basis, setupCompletedAt: vor(BEWERTUNG_NACH_TAGEN - 0.1) }).faellig, false);
  assert.equal(frageLage({ ...basis, setupCompletedAt: vor(BEWERTUNG_NACH_TAGEN - 0.1) }).still, true);
  assert.equal(frageLage({ ...basis, setupCompletedAt: null }).still, true);
  assert.equal(frageLage({ ...basis, insider: true }).faellig, false);
  assert.equal(frageLage({ ...basis, jetztMin: 11 * 60 + 59 }).faellig, false);
  assert.equal(frageLage({ ...basis, jetztMin: 20 * 60 }).faellig, false);
  assert.equal(frageLage({ ...basis, jetztMin: 19 * 60 + 59 }).faellig, true);
  assert.equal(frageLage({ ...basis, geburtstag: true }).faellig, false);
  assert.equal(frageLage({ ...basis, schonEineNachricht: true }).faellig, false);
  assert.equal(istInsider({ role: "admin", probezeitFreiDauerhaft: false }), true);
  assert.equal(istInsider({ role: "user", probezeitFreiDauerhaft: true }), true);
  assert.equal(istInsider({ role: "user", probezeitFreiDauerhaft: false }), false);
});

// Wunsch des Inhabers (18.10.2026): „erich kannst du auch fragen, und noe
// auch. und sabrina auch. und mich eigentlich auch“ — vorgemerkte Konten
// werden auch vor den 14 Tagen und auch als Team oder Familie gefragt. Was
// weiter gilt: Einrichtung, 12–20 Uhr, Geburtstag, nie neben einer anderen
// Nachricht. Und das Team zaehlt nie.
test("vorgemerkt: auch vor 14 Tagen und auch Team und Familie — die Uhrzeit gilt weiter, gezaehlt wird das Team nie", () => {
  const jetzt = new Date("2026-10-18T12:00:00Z");
  const vor = (tage) => new Date(jetzt.getTime() - tage * 86_400_000);
  const basis = { setupCompletedAt: vor(6), jetzt, jetztMin: 13 * 60, insider: false, geburtstag: false, schonEineNachricht: false };
  assert.equal(frageLage(basis).still, true, "ohne Vormerkung erst nach 14 Tagen");
  assert.equal(frageLage({ ...basis, setupCompletedAt: vor(60), insider: true }).still, true, "ohne Vormerkung nie das Team");
  const jung = frageLage({ ...basis, vorgemerkt: true });
  assert.equal(jung.faellig, true);
  assert.match(jung.grund, /^Vorgemerkt — 6 Tage/);
  assert.equal(frageLage({ ...basis, setupCompletedAt: vor(60), insider: true, vorgemerkt: true }).faellig, true);
  for (const anders of [{ setupCompletedAt: null }, { jetztMin: 11 * 60 + 59 }, { jetztMin: 20 * 60 }, { geburtstag: true }, { schonEineNachricht: true }]) {
    assert.equal(frageLage({ ...basis, vorgemerkt: true, ...anders }).faellig, false, JSON.stringify(anders));
  }
  // Der Satz stimmt auch vor zwei Wochen.
  assert.match(frageText(3), /seit ein paar Tagen/);
  assert.match(frageText(7), /seit einer Woche/);
  assert.match(frageText(13), /seit einer Woche/);
  assert.match(frageText(14), /seit zwei Wochen/);
  // Team: in der Meldung, im Profil, im Dank und nach einer Ergaenzung nie „zaehlt im Schnitt“.
  const meldung = meldeText({ wert: 5, text: "Top", zustimmung: "nein", vorname: "Erich", sportart: "Laufsport", seit: null, kanal: "telegram", schnitt: 4.5, anzahl: 2, team: true });
  assert.match(meldung, /Team- oder Familienkonto — zählt nicht im Schnitt und erscheint nicht\./);
  assert.doesNotMatch(meldung, /zählt nur im Schnitt/);
  assert.match(profilStatusText({ zustimmung: "nein", freigabe: null }, true), /aus Team und Familie erscheinen nicht/);
  assert.match(profilStatusText({ zustimmung: "nein", freigabe: null }, false), /zählt nur im Durchschnitt mit/);
  assert.equal(profilStatusText({ zustimmung: "vorname", freigabe: "frei" }, false), "Erscheint mit deinem Vornamen auf sniixx.com.");
  assert.equal(profilStatusText({ zustimmung: "anonym", freigabe: null }, false), "Erscheint ohne Namen auf sniixx.com, sobald wir sie gelesen haben.");
  assert.equal(profilStatusText({ zustimmung: "vorname", freigabe: "nicht" }, false), "Erscheint nicht einzeln auf sniixx.com — sie zählt im Durchschnitt mit.");
  assert.match(dankTextTeam(), /nicht auf sniixx\.com und zählen nicht im Durchschnitt/);
  assert.doesNotMatch(dankTextTeam(), /\[\[/, "kein Marker: danach ist nichts mehr offen");
  assert.doesNotMatch(ergaenztText("Top", "nein", true), /Durchschnitt/);
  assert.match(ergaenztText("Top", "nein", false), /zählt im Durchschnitt mit/);
});

test("der Inhaber wird gemeldet, wenn der Athlet fertig ist — oder nach einem Tag ohne Antwort", () => {
  const jetzt = new Date("2026-10-18T12:00:00Z");
  const b = { wert: 4, zustimmung: null, bewertetAm: new Date(jetzt.getTime() - 3_600_000), gemeldetAm: null };
  assert.equal(meldeBereit(b, jetzt), false);
  assert.equal(meldeBereit({ ...b, zustimmung: "anonym" }, jetzt), true);
  assert.equal(meldeBereit({ ...b, bewertetAm: new Date(jetzt.getTime() - 25 * 3_600_000) }, jetzt), true);
  assert.equal(meldeBereit({ ...b, zustimmung: "anonym", gemeldetAm: jetzt }, jetzt), false);
  assert.equal(meldeBereit({ ...b, wert: null, zustimmung: "anonym" }, jetzt), false);
  const text = meldeText({ wert: 4, text: "Plan passt", zustimmung: "vorname", vorname: "Mara", sportart: "Laufsport", seit: new Date("2026-09-14T08:00:00Z"), kanal: "telegram", schnitt: 4.6, anzahl: 9 });
  assert.match(text, /★★★★☆ 4 von 5/);
  assert.match(text, /Mara · Laufsport · dabei seit 14\.09\.2026 · über Telegram/);
  assert.match(text, /«Plan passt»/);
  assert.match(text, /mit Vornamen/);
  assert.match(text, /4\.6 aus 9 Bewertungen/);
  assert.equal(sterneText(2), "★★☆☆☆");
});

test("die Website: Schnitt ueber ALLE, einzeln nur mit Zustimmung UND Freigabe, Name nur mit Vornamen", () => {
  const z = (wert, zustimmung, freigabe, tag, extra = {}) => ({ wert, text: null, zustimmung, freigabe, bewertetAm: new Date(`2026-10-${tag}T12:00:00Z`), vorname: "Mara", sportart: "Laufsport", ...extra });
  const stand = websiteStand([
    z(5, "vorname", "frei", 10, { text: " Der Plan passt. " }),
    z(4, "anonym", "frei", 12, { vorname: "Noe", sportart: "Motocross" }),
    // Freigegeben, aber ohne Zustimmung: erscheint nicht einzeln.
    z(5, "nein", "frei", 13),
    // Zugestimmt, aber vom Inhaber nicht gezeigt: zaehlt im Schnitt, erscheint nicht.
    z(2, "vorname", "nicht", 14),
    // Noch nicht entschieden.
    z(3, "vorname", null, 15),
    // Gefragt, nie beantwortet: zaehlt gar nicht.
    z(null, null, null, 16),
  ]);
  assert.equal(stand.anzahl, 5);
  assert.equal(stand.schnitt, 3.8); // (5+4+5+2+3)/5 — die 2 zaehlt, obwohl sie nicht gezeigt wird
  assert.deepEqual(stand.verteilung, { 1: 0, 2: 1, 3: 1, 4: 1, 5: 2 });
  assert.equal(stand.stimmen.length, 2);
  // Neuste zuerst; „ohne Namen“ heisst auch ohne Sportart.
  assert.deepEqual(stand.stimmen[0], { wert: 4, text: null, name: null, sportart: null, monat: "2026-10" });
  assert.deepEqual(stand.stimmen[1], { wert: 5, text: "Der Plan passt.", name: "Mara", sportart: "Laufsport", monat: "2026-10" });
  assert.equal(darfErscheinen("nein"), false);
  assert.deepEqual(websiteStand([]), { anzahl: 0, schnitt: null, verteilung: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }, stimmen: [] });
});

// Ergaenzen nach dem Abschluss (18.10.2026): die erste echte Bewertung endete
// mit diesem Satz — der Coach bestaetigte die Ergaenzung, gespeichert war nichts.
test("Ergaenzen: der echte Satz vom 18.10., die Form aus dem Dank-Text — und was keine Ergaenzung ist", async () => {
  const { leseErgaenzung, ERGAENZEN_HINWEIS, dankText } = await import("../lib/bewertung.ts");
  const robin = "Top Trainer und die Trainings werden jeden Tag nach deiner Leistung und deiner Energie angepasst bitte auch noch zur Bewertung hinzufügen";
  assert.equal(leseErgaenzung(robin), "Top Trainer und die Trainings werden jeden Tag nach deiner Leistung und deiner Energie angepasst");
  // Die Form, die der Dank-Text nennt, muss gelesen werden — sonst fuehrt der Hinweis ins Leere.
  assert.ok(dankText("vorname").includes(ERGAENZEN_HINWEIS), "der Dank nennt die Form zum Ergaenzen nicht");
  assert.equal(leseErgaenzung("Zur Bewertung: Die Morgennachricht ist mein Lieblingsteil."), "Die Morgennachricht ist mein Lieblingsteil.");
  assert.equal(leseErgaenzung("Ergänze meine Bewertung: der Plan passt sich wirklich jeden Tag an"), "der Plan passt sich wirklich jeden Tag an");
  assert.equal(leseErgaenzung("Die Uhr-Übertragung klappt super, das noch zur Bewertung dazuschreiben"), "Die Uhr-Übertragung klappt super");
  for (const nein of [
    "Wie war eigentlich meine Bewertung?",
    "bitte noch zur Bewertung hinzufügen",
    "Ich will morgen 10 km laufen",
    "Zur Bewertung: gut",
    "Der Plan ist gut, die Bewertung kommt später",
  ]) {
    assert.equal(leseErgaenzung(nein), null, nein);
  }
});
