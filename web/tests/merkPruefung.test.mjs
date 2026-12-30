// Der Merk-Lauf, gerechneter Teil (lib/engines/merkPruefung.ts): was der Code vom Modell gelten
// laesst. Beide Richtungen — was hinein MUSS, und was nie hinein darf. Die Saetze sind den
// Verlaeufen der Modellprobe vom 22.12.2026 nachgebaut.
import { test } from "node:test";
import assert from "node:assert/strict";
import { aehnlicheEintraege, merkAnfrage, pruefeMerkAntwort, MERK_SCHEMA } from "../lib/engines/merkPruefung.ts";
import { giltBis, pruefeEpisodisch, ersetztVermerk } from "../lib/engines/episodisch.ts";
import { gespraechsGedaechtnis, passendesGedaechtnis } from "../lib/engines/gedaechtnisGespraech.ts";
import { planungsGedaechtnis } from "../lib/engines/memory.ts";
import { regelArt, schonAlsRegel, stehtAlsRegel, stehtImMakroplan } from "../lib/engines/regelErkennung.ts";
import { chatAuftrag, CHAT_AUFTRAG_MAX } from "../lib/chatAuftrag.ts";

const T = (s) => new Date(`2026-12-${s}:00Z`);
let nr = 0;
const eintrag = (content, source = "coach-memo", am = "2026-10-28") => ({ id: `id${++nr}`, content, source, createdAt: new Date(`${am}T10:00:00Z`) });
const kontext = (nachrichten, eintraege = [], extra = {}) => ({
  nachrichten: nachrichten.map(([role, content, am]) => ({ role, content, createdAt: T(am) })),
  seit: T("22T03:30"),
  heuteIso: "2026-12-22",
  eintraege,
  ...extra,
});
const roh = (merksatz, zitat, x = {}) => ({ merksatz, zitat, coach_zitat: null, gilt_bis: null, ueberholt: [], ...x });
const pruefe = (k, eintraege, x = {}) => pruefeMerkAntwort({ durchgang: [], eintraege, nur_ueberholt: [], dokumente: [], ...x }, k);

const AUSFAHREN = "ein ausfahren oder auslaufen von 20' könnte eher passen um den laktat rauszubringen";

test("ein Wunsch des Athleten wird gemerkt, mit Wortlaut und seinem Zeitpunkt", () => {
  const k = kontext([["user", AUSFAHREN, "22T12:48"], ["assistant", "Steht drin: 20 Min locker ausradeln.", "22T12:49"]]);
  const e = pruefe(k, [roh("Nach Motocross 20 Minuten locker ausfahren oder auslaufen statt Kraft", AUSFAHREN)]);
  assert.equal(e.neu.length, 1, JSON.stringify(e.verworfen));
  assert.match(e.neu[0].text, /20 Minuten locker ausfahren/);
  assert.match(e.neu[0].text, /Wörtlich: «ein ausfahren oder auslaufen/);
  assert.equal(e.neu[0].gesagtAm.toISOString(), T("22T12:48").toISOString());
});

test("ohne woertliches Zitat des ATHLETEN in einer NEUEN Nachricht wird nichts gemerkt", () => {
  const k = kontext([
    ["user", "Ich mag keine langen Einheiten am Freitag", "20T09:00"],
    ["assistant", "Ich plane dir ab Januar jeden Montag Schwimmen ein.", "22T08:00"],
    ["user", "ok danke", "22T08:01"],
  ]);
  const e = pruefe(k, [
    roh("Ab Januar jeden Montag Schwimmen", "Ich plane dir ab Januar jeden Montag Schwimmen ein"), // sagte der Coach
    roh("Keine langen Einheiten am Freitag", "Ich mag keine langen Einheiten am Freitag"), // schon gelesen
    roh("Er will am Freitag nur schwimmen", "Freitag nur schwimmen"), // frei erfunden
  ]);
  assert.equal(e.neu.length, 0);
  assert.equal(e.verworfen.filter((v) => /Zitat steht in keiner neuen Nachricht/.test(v.grund)).length, 3);
});

test("ein «Passt» zaehlt nur mit dem Zitat des Coachs direkt davor", () => {
  const nachrichten = [
    ["assistant", "Ich würde die Unterarm-Isolation streichen und den Farmers Hold behalten. Einverstanden?", "22T13:31"],
    ["user", "Passt", "22T13:32"],
    ["assistant", "Danach planen wir jeden Dienstag eine Schwelle.", "22T13:33"],
  ];
  const satz = "Keine Unterarm-Isolation mehr, der Farmers Hold bleibt";
  const ja = pruefe(kontext(nachrichten), [roh(satz, "Passt", { coach_zitat: "die Unterarm-Isolation streichen und den Farmers Hold behalten" })]);
  assert.equal(ja.neu.length, 1, JSON.stringify(ja.verworfen));
  assert.doesNotMatch(ja.neu[0].text, /Wörtlich: «Passt»/, "ein einzelnes Wort belegt nichts");
  const ohne = pruefe(kontext(nachrichten), [roh(satz, "Passt")]);
  assert.equal(ohne.neu.length, 0);
  const danach = pruefe(kontext(nachrichten), [roh("Jeden Dienstag eine Schwelle", "Passt", { coach_zitat: "planen wir jeden Dienstag eine Schwelle" })]);
  assert.equal(danach.neu.length, 0, "was der Coach erst danach sagt, hat er nicht bestaetigt");
});

test("wer es gesagt hat, und ein Thema nur, solange dazu nichts anderes gilt", () => {
  // Zugestimmt hat er dem Vorschlag des Coachs: «das hast du selbst so festgelegt» waere falsch.
  const vorschlag = kontext([["assistant", "Ich würde die Unterarm-Isolation streichen. Einverstanden?", "22T13:31"], ["user", "Passt", "22T13:32"]]);
  assert.equal(pruefe(vorschlag, [roh("Keine Unterarm-Isolation mehr", "Passt", { coach_zitat: "die Unterarm-Isolation streichen" })]).neu[0].urheber, "coach");

  const satz = "Freitag will ich neu schwimmen";
  const thema = "Ruhetag Freitag";
  const mit = (eintraege, x = {}) => pruefe(kontext([["user", satz, "22T13:00"]], eintraege), [roh("Freitag neu Schwimmen", satz, { thema, ...x })]).neu[0];
  assert.deepEqual([mit([]).urheber, mit([]).thema], ["athlet", thema]);
  // Nennt das Modell keinen Widerspruch, gelten beide, und das Thema bleibt beim aelteren.
  const alt = { ...eintrag("Freitag ist Ruhetag"), thema: "ruhetag freitag" };
  assert.deepEqual([mit([alt]).thema, mit([alt]).ueberholt], [null, []]);
  const abgeloest = mit([alt], { ueberholt: [{ eintrag: "E1", stueck: "Freitag ist Ruhetag", widerspruch: "ja" }] });
  assert.deepEqual([abgeloest.thema, abgeloest.ueberholt], [thema, [alt.id]]);
  // Auch zwei neue aus demselben Lauf tragen es nicht beide.
  const spaeter = "Am Freitag geht nur der Abend";
  const zwei = pruefe(kontext([["user", satz, "22T13:00"], ["user", spaeter, "22T13:05"]]), [roh("Freitag neu Schwimmen", satz, { thema }), roh("Freitag nur am Abend", spaeter, { thema })]);
  assert.deepEqual(zwei.neu.map((n) => n.thema), [thema, null], JSON.stringify(zwei.verworfen));
});

test("eine erfundene Zahl kommt nicht hinein, die Aussage bleibt im Wortlaut", () => {
  const k = kontext([["user", "Ah ich sehe de fehler, 26/27.12 kein mx", "22T13:11"], ["assistant", "Sonntag die Ausfahrt über 90 Min.", "22T13:12"]]);
  const e = pruefe(k, [roh("Am 26. und 27.12.2026 kein Motocross, sonst waren 90 Min geplant", "Ah ich sehe de fehler, 26/27.12 kein mx", { gilt_bis: "2026-12-27" })]);
  assert.equal(e.neu.length, 1);
  assert.doesNotMatch(e.neu[0].text, /90/);
  assert.match(e.neu[0].text, /im Wortlaut: «Ah ich sehe de fehler, 26\/27\.12 kein mx»/);
  // Haengt die Zahl an einem Teilsatz des Coachs, faellt nur der weg.
  const teil = pruefe(k, [roh("Am 26. und 27.12.2026 kein Motocross, am 27.12. Ausfahrt 90 Min", "Ah ich sehe de fehler, 26/27.12 kein mx", { gilt_bis: "2026-12-27" })]);
  assert.match(teil.neu[0].text, /^Am 26\. und 27\.12\.2026 kein Motocross\. Gilt bis 27\.12\.2026\./);
  // Der Rueckfall gilt nicht fuer einen Satz, der nur im Moment stimmte.
  const damals = pruefe(kontext([["user", "ändere noch nichts, zonen so lassen wie sie waren", "22T10:00"]]), [
    roh("Zonen bleiben bei 173 bpm", "ändere noch nichts, zonen so lassen wie sie waren"),
  ]);
  assert.equal(damals.neu.length, 0);
});

test("was nur der Coach sagte, haengt nicht am Satz des Athleten", () => {
  const s = "Nein, heute und morgen mx, dann wieder 28/29.12, 30.12 pausentag, 31.12 und 1.1.27 wieder mx";
  const k = kontext([["assistant", "Heisst das, ich setze Samstag Kraft?", "22T13:05"], ["user", s, "22T13:06"], ["assistant", "Steht so, Kraft am Dienstagabend bleibt.", "22T13:07"]]);
  const daten = "MX am 28.12. und 29.12.2026, Pausentag am 30.12., MX am 31.12. und 1.1.2027";
  for (const anhang of [". Kraft am Dienstagabend 29.12. bleibt stehen", "; Kraft am Dienstagabend bleibt", " (dazu Kraft am Dienstagabend)", ", stattdessen Krafttraining mit Athletik"]) {
    const e = pruefe(k, [roh(daten + anhang, s, { gilt_bis: "2027-01-01" })]);
    assert.equal(e.neu.length, 1, JSON.stringify(e.verworfen));
    assert.doesNotMatch(e.neu[0].text, /kraft/i, anhang);
    assert.match(e.neu[0].text, /Pausentag am 30\.12\., MX am 31\.12\./);
  }
  // Nennt er die Sportart selbst, bleibt der Teilsatz.
  const beides = "am 26.12 kraft, 28.12 mx";
  const b = pruefe(kontext([["user", beides, "22T13:06"]]), [roh("Krafttraining am 26.12., MX am 28.12.2026", beides, { gilt_bis: "2026-12-28" })]);
  assert.match(b.neu[0].text, /Krafttraining am 26\.12\., MX am 28\.12\./);
  // Mitten in einer Aufzaehlung wird nicht geschnitten: lieber seine Worte als ein halber Satz.
  const hart = "Ich will Anstrengung und mehr davon haben";
  const h = pruefe(kontext([["user", hart, "22T13:06"]]), [roh("Wünscht sich anstrengende, abwechslungsreiche Laufeinheiten, äussert Anstrengung", hart)]);
  assert.match(h.neu[0]?.text ?? JSON.stringify(h.verworfen), /im Wortlaut: «Ich will Anstrengung/);
  // Rechnet das Modell daneben, bleibt sein Fahrplan im Wortlaut, trotz "heute und morgen".
  const w = pruefe(k, [roh("MX am 28.12. und 29.12.2026 je 95 Min", s, { gilt_bis: "2027-01-01" })]);
  assert.match(w.neu[0]?.text ?? JSON.stringify(w.verworfen), /im Wortlaut: «Nein, heute und morgen mx/);
});

test("der Pulsgurt ist kein Koerperteil", () => {
  const s = "Pulsgurt geht nicht darum habe ich gestoppt";
  const e = pruefe(kontext([["user", s, "22T10:00"]]), [roh("Der Pulsgurt funktioniert nicht, der Handgelenk-Puls ist auf dem Velo unruhig", s)]);
  assert.equal(e.neu.length, 1, JSON.stringify(e.verworfen));
});

test("Tageskleinigkeiten, Krankheitszeichen, Beschwerden, Diagnosen und Tageswerte bleiben draussen", () => {
  const text = "Morgen lieber Ruhetag, ich habe Husten, die Wade ist ruhig, das Knie tut beim Laufen weh, Training war RPE 4, am 24.12. bin ich weg";
  const k = kontext([["user", text, "22T10:00"]]);
  const e = pruefe(k, [
    roh("Er will morgen einen Ruhetag", "Morgen lieber Ruhetag"),
    roh("Am 24.12.2026 ist er weg und trainiert nicht am Ruhetag", "am 24.12. bin ich weg", { gilt_bis: "2026-12-24" }),
    roh("Er hat Husten und soll kein Training machen", "ich habe Husten"),
    roh("Die Wade ist wieder ruhig, Laufen geht", "die Wade ist ruhig"),
    roh("Laeuferknie beim Laufen, das Knie braucht Pause", "das Knie tut beim Laufen weh"),
    roh("Das Training war RPE 4", "Training war RPE 4"),
  ]);
  assert.deepEqual(e.neu, [], JSON.stringify(e.neu));
  assert.equal(e.verworfen.length, 6);
});

test("eine fruehere Verletzung, die er selbst nennt, wird gemerkt", () => {
  const s = "Hatte letzten Sommer die Schulter gebrochen, darum keine schweren Überkopf-Übungen";
  const e = pruefe(kontext([["user", s, "22T10:00"]]), [roh("Schulter letzten Sommer gebrochen, keine schweren Überkopf-Übungen", s)]);
  assert.equal(e.neu.length, 1, JSON.stringify(e.verworfen));
});

test("ein Zeitplan bekommt sein Ende, eine Dauerregel mit Datum nicht", () => {
  const k = kontext([["user", "dann wieder 28/29.12, 30.12 pausentag, 31.12 und 1.1.27 wieder mx. Ab 05.01. dann Kraft nur noch am Montag", "22T13:06"]]);
  const e = pruefe(k, [
    roh("MX am 28.12., 29.12., 31.12.2026 und 1.1.2027, Pausentag am 30.12.", "dann wieder 28/29.12, 30.12 pausentag, 31.12 und 1.1.27 wieder mx"),
    roh("Ab 05.01.2027 Kraft nur noch am Montag (Absprache vom 22.12.2026)", "Ab 05.01. dann Kraft nur noch am Montag"),
  ]);
  assert.equal(e.neu.length, 2, JSON.stringify(e.verworfen));
  assert.match(e.neu[0].text, /Gilt bis 01\.01\.2027\./);
  assert.equal(giltBis(e.neu[1].text), null);
  assert.doesNotMatch(e.neu[1].text, /Absprache vom/, "das Datum traegt der Eintrag selbst");
});

test("derselbe Zeitplan zweimal ist ein Eintrag, der vollstaendigere bleibt", () => {
  const k = kontext([["user", "Und am 28-29 sicher auch noch mx", "22T07:43"], ["user", "mx 28/29.12, 30.12 pausentag, 31.12 und 1.1.27 wieder mx", "22T13:06"]]);
  const kurz = roh("MX am 28.12. und 29.12.2026", "Und am 28-29 sicher auch noch mx", { gilt_bis: "2026-12-29" });
  const voll = roh("MX am 28.12., 29.12., 31.12.2026 und 1.1.2027, Pausentag 30.12.2026", "mx 28/29.12, 30.12 pausentag, 31.12 und 1.1.27 wieder mx", { gilt_bis: "2027-01-01" });
  for (const reihe of [[kurz, voll], [voll, kurz]]) {
    const e = pruefe(k, reihe);
    assert.equal(e.neu.length, 1, JSON.stringify(e));
    assert.match(e.neu[0].text, /Pausentag 30\.12/);
  }
});

test("was schon dasteht, wird nicht doppelt gemerkt", () => {
  const da = eintrag("Dauerhaft: An Tagen mit Motocross kein Krafttraining am selben Tag", "coach-memo", "2026-12-22");
  const e = pruefe(kontext([["user", "Nach mx kein Krafttraining", "22T12:25"]], [da]), [roh("An Tagen mit Motocross kein Krafttraining", "Nach mx kein Krafttraining")]);
  assert.equal(e.neu.length, 0);
  assert.match(e.verworfen[0].grund, /steht schon da/);
});

test("Neues ersetzt Altes nur mit dem falschen Stueck, dem gemeinsamen Thema und einer erlaubten Quelle", () => {
  const alt = eintrag("Kein MX-Training unter der Woche — Motocross findet nur am Wochenende statt.");
  const hand = eintrag("Motocross nur am Wochenende", "manual");
  const arzt = eintrag("Kein Motocross vor Februar", "arzt");
  const umfang = eintrag("Wochenumfang nicht vorkürzen: lockere Rad-Einheiten bleiben in voller Länge.");
  const juenger = { ...eintrag("Motocross nur am Wochenende, neu abgemacht"), createdAt: T("22T18:00") };
  const s = "Motocross geht ab jetzt auch dienstags und mittwochs";
  const k = kontext([["user", s, "22T13:00"]], [alt, hand, arzt, umfang, juenger]);
  const e = pruefe(k, [
    roh("Motocross auch am Dienstag und Mittwoch", s, {
      ueberholt: [
        { eintrag: "E1", stueck: "Motocross findet nur am Wochenende statt" },
        { eintrag: "E2", stueck: "Motocross nur am Wochenende" },
        { eintrag: "E3", stueck: "Kein Motocross vor Februar" },
        { eintrag: "E4", stueck: "Wochenumfang nicht vorkürzen" },
        { eintrag: "E5", stueck: "Motocross nur am Wochenende" },
      ],
    }),
  ]);
  assert.deepEqual(e.neu[0].ueberholt, [alt.id]);
  assert.deepEqual(new Set(e.gemeldet), new Set([hand.id, arzt.id]), "von Hand und vom Arzt nur gemeldet");
  const erfunden = pruefe(k, [roh("Motocross auch am Dienstag und Mittwoch", s, { ueberholt: [{ eintrag: "E1", stueck: "Motocross nie am Dienstag" }] })]);
  assert.deepEqual(erfunden.neu[0].ueberholt, [], "das Stueck steht nicht im alten Eintrag");
});

test("ein befristeter Satz ersetzt keine Dauerregel, ein Widerspruch ohne neuen Eintrag schon", () => {
  const alt = eintrag("Motocross findet nur am Wochenende statt.");
  const s = "heute und morgen mx, dann wieder 28/29.12";
  const k = kontext([["user", s, "22T13:06"]], [alt]);
  const stueck = { eintrag: "E1", stueck: "Motocross findet nur am Wochenende statt" };
  const befristet = pruefe(k, [roh("MX am 28.12. und 29.12.2026", s, { gilt_bis: "2026-12-29", ueberholt: [stueck] })]);
  assert.equal(befristet.neu.length, 1, JSON.stringify(befristet.verworfen));
  assert.deepEqual(befristet.neu[0].ueberholt, []);
  const nur = pruefe(k, [], { nur_ueberholt: [{ ...stueck, zitat: s }] });
  assert.deepEqual(nur.ueberholt, [alt.id]);
  const okay = pruefe(kontext([["user", "ok danke dir", "22T13:06"]], [alt]), [], { nur_ueberholt: [{ ...stueck, zitat: "ok danke dir" }] });
  assert.deepEqual(okay.ueberholt, []);
});

test("eine lange eingefuegte Vorgabe wird im Wortlaut ein Dokument, auch ohne dass das Modell es sagt", () => {
  const plan = Array.from({ length: 16 }, (_, i) => `KW${i + 1}: ${6 + (i % 4)} Stunden, davon zwei Fahrtage, Schwerpunkt Grundlage und Kraft im Wechsel, Regeneration am Montag`).join("\n");
  const k = kontext([["user", plan, "22T12:30"], ["user", "langer Text ohne Zeilen ".repeat(50), "22T12:40"]]);
  const e = pruefe(k, []);
  assert.equal(e.dokumente.length, 1);
  assert.match(e.dokumente[0].text, /^Vorgabe des Athleten aus dem Chat vom 22\.12\.2026, im Wortlaut:\nKW1: 6 Stunden/);
  const nochmal = pruefe({ ...k, eintraege: [eintrag(e.dokumente[0].text, "plan:Chat 22.12.2026", "2026-12-22")] }, []);
  assert.equal(nochmal.dokumente.length, 0, "nicht doppelt");
  const protokoll = Array.from({ length: 30 }, (_, i) => `Übung ${i} am Montag laut Plan der Woche\n-Satz 1: 10 Wdh 12 kg\n-Satz 2: 10 Wdh 12 kg`).join("\n");
  assert.equal(pruefe(kontext([["user", protokoll, "22T12:30"]]), []).dokumente.length, 0, "ein Trainingsprotokoll ist keine Vorgabe");
});

test("Muell statt JSON wirft nicht und speichert nichts", () => {
  const k = kontext([["user", "hallo", "22T10:00"]]);
  for (const x of [null, "x", [], { eintraege: "nein" }, { eintraege: [null, 3, {}], nur_ueberholt: [null], dokumente: [null, "A99"] }]) {
    const e = pruefeMerkAntwort(x, k);
    assert.deepEqual([e.neu, e.ueberholt, e.dokumente], [[], [], []]);
  }
});

test("die Anfrage markiert nur neue Nachrichten des Athleten und nummeriert Ersetztes nicht", () => {
  const k = kontext(
    [["user", "alt", "21T10:00"], ["assistant", "Antwort", "22T09:00"], ["user", "neu gesagt", "22T10:00"]],
    [eintrag(`${ersetztVermerk("2026-12-20")}Alter Satz`), eintrag("Gueltiger Satz")],
  );
  const a = merkAnfrage(k);
  assert.equal(a.match(/, NEU\]/g)?.length, 1);
  assert.match(a, /NEU\] ATHLET: neu gesagt/);
  assert.match(a, /E1 \[coach-memo, 2026-10-28\] Gueltiger Satz/);
  assert.doesNotMatch(a, /Alter Satz/);
  // strict: jede Eigenschaft muss in required stehen, sonst lehnt der Anbieter das Schema ab.
  const alle = (s) => {
    if (s.type === "object") {
      assert.deepEqual([...s.required].sort(), Object.keys(s.properties).sort());
      Object.values(s.properties).forEach(alle);
    }
    if (s.items) alle(s.items);
  };
  alle(MERK_SCHEMA);
});

// ── Verfall, Auswahl, Regeln ────────────────────────────────────────────────

const JETZT = Date.parse("2026-12-22T12:00:00Z");
const chat = (memory) => gespraechsGedaechtnis(memory, JETZT);
const planung = (memory) => planungsGedaechtnis(memory, JETZT);

test("ein ersetzter Eintrag ist ueberholt, auch als Dauerregel, und faellt aus jeder Auswahl", () => {
  const alt = eintrag(`${ersetztVermerk("2026-12-22")}Dauerhaft: Motocross nur am Wochenende`);
  const e = pruefeEpisodisch(alt.content, alt.source, alt.createdAt, JETZT);
  assert.equal(e.abgelaufen, true);
  assert.equal(e.ersetzt, true);
  // Auch nicht auf eine Frage hin (S-24): bis Dezember 2026 kam er dann mit einer Marke zurueck.
  const frage = "Was galt für Motocross am Wochenende?";
  const ohne = eintrag("Dauerhaft: Motocross nur am Wochenende");
  for (const weg of [alt, { ...ohne, ersetztAm: "2026-12-22" }]) {
    assert.equal(chat([weg]).ausgewaehlt, 0);
    assert.equal(planung([weg]).ausgewaehlt, 0, "auch die Planung fuellt nicht damit auf");
    assert.equal(passendesGedaechtnis([weg], frage, JETZT), "");
  }
  assert.equal(chat([ohne]).ausgewaehlt, 1);
  assert.equal(planung([ohne]).ausgewaehlt, 1);
});

test("«Gilt bis» entscheidet in beide Richtungen, der letzte Tag gilt noch", () => {
  const t = (wann) => pruefeEpisodisch("MX am 28.12. und 29.12.2026. Gilt bis 29.12.2026.", "aus-chat", new Date("2026-12-22T10:00:00Z"), Date.parse(wann)).abgelaufen;
  assert.equal(t("2026-12-29T00:00:00Z"), false);
  assert.equal(t("2026-12-29T18:00:00Z"), false, "auch am Abend des letzten Tages");
  assert.equal(t("2026-12-30T00:00:00Z"), true);
  assert.equal(pruefeEpisodisch("Kein Laufen. Gilt bis 01.12.2026.", "arzt", new Date("2026-11-01T10:00:00Z"), JETZT).abgelaufen, false, "eine aerztliche Vorgabe endet nie von selbst");
});

test("aus dem Chat Gemerktes ist Pflicht wie ein Coach-Memo und verfaellt nicht ueber sein Datum", () => {
  const viele = Array.from({ length: 60 }, (_, i) => eintrag(`Einstellungsänderung Nummer ${i}: Umfang ${i} neu gesetzt`, "chat", "2026-12-21"));
  const g = eintrag("Nach Motocross 20 Minuten locker ausfahren. Abgemacht am 01.12.2026", "aus-chat", "2026-12-01");
  for (const waehle of [chat, planung]) assert.match(waehle([...viele, g]).text, /20 Minuten locker ausfahren/);
});

test("die Ausnahme mit Datum verschwindet nicht hinter der Regel, von der sie abweicht", () => {
  const regel = eintrag("Motocross findet am Wochenende statt, kein Motocross unter der Woche", "coach-memo", "2026-12-22");
  const ausnahme = eintrag("Am 26. und 27.12.2026 findet kein Motocross statt. Gilt bis 27.12.2026.", "aus-chat", "2026-12-21");
  for (const waehle of [chat, planung]) assert.match(waehle([regel, ausnahme]).text, /26\. und 27\.12/);
});

test("ein regelartiger Satz verweist im Chat auf die feste Regel, in der Planung nicht", () => {
  const e = eintrag("Nach Motocross kein Krafttraining am selben Tag", "aus-chat", "2026-12-21");
  assert.match(chat([e]).text, /festeRegeln/);
  assert.doesNotMatch(planung([e]).text, /festeRegeln/);
  assert.doesNotMatch(chat([eintrag("Verträgt keine Gels mit Koffein", "aus-chat", "2026-12-21")]).text, /festeRegeln/);
});

test("regelArt erkennt Regeln und Makroplaene und laesst Fakten in Ruhe", () => {
  for (const s of ["Nach mx kein Krafttraining", "Kraft nie am selben Tag wie Motocross", "Face Pulls dauerhaft aus dem Kraftplan streichen", "Keine Unterarm-Isolation mehr", "Kein Lauf am Tag nach dem Match", "Lockere Läufe nur noch nach Puls", "Bei den Radeinheiten keine Wattvorgaben mehr"]) {
    assert.equal(regelArt(s), "festeRegeln", s);
  }
  assert.equal(regelArt("KW52: 8 h, KW53: 6 h, KW1: 9 h"), "makroplan");
  for (const s of ["Verträgt keine Gels mit Koffein", "Arbeitet ab September Schicht", "Hat kein Rad am Arbeitsplatz", "Will kürzere Antworten", "Nach Motocross 20 Minuten locker ausfahren"]) {
    assert.equal(regelArt(s), null, s);
  }
  const nachPuls = { id: "vorgabe-lauf-locker", art: "vorgabe", einheit: "lauf", nur: "locker", fuehrt: "puls" };
  assert.equal(schonAlsRegel("Lockere Läufe nur noch nach Puls", [nachPuls]), true);
  assert.equal(schonAlsRegel("Bei den Radeinheiten keine Wattvorgaben mehr", [nachPuls]), false);
  const regel = { id: "kraft-selberTag-mx", art: "paar", einheit: "kraft", bezug: "mx", lage: "selberTag" };
  assert.equal(schonAlsRegel("Nach mx kein Krafttraining", [regel]), true);
  assert.equal(schonAlsRegel("Kein Lauf am Tag nach dem Match", [regel]), false);
  assert.equal(schonAlsRegel("Keine Unterarm-Isolation", [{ id: "x", art: "ohne", begriffe: ["unterarm"] }]), true);
});

test("aehnliche Eintraege: gleiches Thema ja, fremdes und ueberholtes nein", () => {
  const mx = eintrag("Kein MX-Training unter der Woche, Motocross nur am Samstag und Sonntag");
  const alle = [mx, eintrag("Verträgt keine Gels mit Koffein"), eintrag(`${ersetztVermerk("2026-12-01")}Motocross nur am Samstag`), eintrag("Motocross am Samstag 12.12.2026. Gilt bis 12.12.2026.")];
  assert.deepEqual(aehnlicheEintraege("Fahrtage neu am Dienstag statt Samstag", alle, 4, JETZT).map((e) => e.id), [mx.id]);
});

// ── Das Gespraech in der Planung ────────────────────────────────────────────

test("der Chat-Block: woertlich, in Reihenfolge, ohne unbeantworteten Morgengruss und Fotohinweis", () => {
  const b = chatAuftrag([
    { role: "assistant", content: "Guten Morgen, schlaf war gut.", createdAt: T("21T06:00") },
    { role: "assistant", content: "Wie geht es dir? [[antworten: gut | schlecht]]", createdAt: T("21T08:00") },
    { role: "user", content: "26/27.12 kein mx (Hinweis für dich: Es ist kein Referenzmass hinterlegt.)", createdAt: T("22T13:11") },
    { role: "assistant", content: `Dann ist der Samstag frei. ${"x".repeat(600)} Ende.`, createdAt: T("22T13:12") },
  ]);
  assert.match(b, /ATHLET: 26\/27\.12 kein mx\n/);
  assert.doesNotMatch(b, /Guten Morgen|Hinweis für dich|\[\[/);
  assert.match(b, /Coach: Wie geht es dir\?/);
  assert.match(b, /Coach: Dann ist der Samstag frei\. x+ \[…\] x+ Ende\./);
  assert.ok(b.indexOf("Wie geht es dir") < b.indexOf("26/27.12"));
  assert.match(b, /gilt die spätere/);
  assert.equal(chatAuftrag([]), "");
  assert.equal(chatAuftrag([{ role: "assistant", content: "Morgen!", createdAt: T("22T06:00") }]), "");
});

test("der Chat-Block bleibt unter seiner Grenze und behaelt das Neueste", () => {
  const viele = Array.from({ length: 40 }, (_, i) => ({ role: "user", content: `Nachricht ${i} ${"wort ".repeat(100)}`, createdAt: new Date(T("20T06:00").getTime() + i * 60_000) }));
  const b = chatAuftrag(viele);
  assert.ok(b.length < CHAT_AUFTRAG_MAX + 1000, String(b.length));
  assert.match(b, /Nachricht 39 /);
  assert.doesNotMatch(b, /Nachricht 0 /);
});

// ── WAS SCHON ANDERSWO STEHT (22.12.2026) ────────────────────────────────────

const KRAFT_MX = { id: "kraft-selberTag-mx", art: "paar", einheit: "kraft", bezug: "mx", lage: "selberTag" };
const OHNE_UNTERARM = { id: "ohne-unterarm", art: "ohne", begriffe: ["unterarm", "griffkraft"] };
const MAKRO = {
  am: "2026-12-21",
  wochen: [
    { montag: "2026-12-28", stunden: 8, fahrtage: 2, schwerpunkt: "Grundlage" },
    { montag: "2027-01-04", stunden: 5, schwerpunkt: "Entlastung" },
  ],
};

test("der Wunsch nach kuerzeren Antworten ist eine Einstellung, kein Eintrag", () => {
  const sagt = (satz, zitat) => pruefe(kontext([["user", zitat, "22T12:00"]]), [roh(satz, zitat)]);
  for (const [satz, zitat] of [
    ["Wünscht kürzere Antworten", "fass dich bitte kürzer"],
    ["Der Coach soll sich künftig kürzer fassen", "fass dich bitte kürzer"],
    ["Nachrichten sollen kurz und knapp sein", "schreib mir kürzere Nachrichten, kurz und knapp"],
    ["Möchte ausführlichere Antworten", "du darfst ausführlichere Antworten geben"],
  ]) {
    const e = sagt(satz, zitat);
    assert.equal(e.neu.length, 0, satz);
    assert.match(e.verworfen[0].grund, /Einstellung/, satz);
  }
  // Was mehr sagt, bleibt — und eine kuerzere Einheit ist keine kuerzere Antwort.
  for (const [satz, zitat] of [
    ["Wünscht kürzere Antworten und keine Emojis", "bitte kürzere Antworten und keine Emojis"],
    ["Wünscht jeweils um 7 Uhr eine kurze Nachricht", "schick mir jeweils um 7 Uhr eine kurze Nachricht"],
    ["Läufe unter der Woche kürzer planen", "die Läufe unter der Woche bitte kürzer"],
  ]) {
    assert.equal(sagt(satz, zitat).neu.length, 1, satz);
  }
});

test("was schon als feste Regel gilt, kommt nicht noch einmal ins Gedaechtnis — was sie nicht traegt, schon", () => {
  const sagt = (satz, zitat, x = {}, eintraege = [], mehr = {}) => pruefe(kontext([["user", zitat, "22T12:00"]], eintraege, { regeln: [KRAFT_MX, OHNE_UNTERARM], ...mehr }), [roh(satz, zitat, x)]);
  const doppelt = sagt("Nach Motocross kein Krafttraining", "Nach mx kein Krafttraining");
  assert.equal(doppelt.neu.length, 0);
  assert.match(doppelt.verworfen[0].grund, /feste Regel/);
  // Ohne die Regel im Skelett wird derselbe Satz gemerkt.
  assert.equal(sagt("Nach Motocross kein Krafttraining", "Nach mx kein Krafttraining", {}, [], { regeln: null }).neu.length, 1);
  // Ein Zusatz, den die Regel nicht kennt.
  assert.equal(sagt("Nach Motocross kein Krafttraining, dafür locker ausfahren", "Nach mx kein Krafttraining, dafür locker ausfahren").neu.length, 1);
  // Der alte Widerspruch ist trotzdem ueberholt.
  const alt = eintrag("Nach Motocross leichte Kraft ist ok");
  const e = sagt("Nach Motocross kein Krafttraining", "Nach mx kein Krafttraining", { ueberholt: [{ eintrag: "E1", stueck: "leichte Kraft ist ok", widerspruch: "nein" }] }, [alt]);
  assert.equal(e.neu.length, 0);
  assert.deepEqual(e.ueberholt, [alt.id]);
});

test("stehtAlsRegel: Lage, Richtung, Ende und Aufhebung zaehlen", () => {
  const h = "2026-12-22";
  const ja = (s, r, bis) => assert.equal(stehtAlsRegel(s, r, h, bis), true, s);
  const nein = (s, r, bis) => assert.equal(stehtAlsRegel(s, r, h, bis), false, s);
  ja("Kraft nie am selben Tag wie Motocross", [KRAFT_MX]);
  ja("Keine Unterarm-Isolation mehr", [OHNE_UNTERARM]);
  nein("Keine Unterarm-Isolation und keine Klimmzüge mehr", [OHNE_UNTERARM]);
  nein("Kraft nie am Tag nach Motocross", [KRAFT_MX]);
  nein("Kraft am selben Tag wie Motocross geht wieder", [KRAFT_MX]);
  nein("Nach Motocross kein Lauf", [KRAFT_MX]);
  const danach = { ...KRAFT_MX, lage: "tagDanach" };
  ja("Kein Krafttraining am Tag nach Motocross", [danach]);
  nein("Kein Motocross am Tag nach dem Krafttraining", [danach]);
  // Eine Regel bis Ende Jahr traegt keinen Satz, der dauerhaft gilt.
  nein("Kraft nie am selben Tag wie Motocross", [{ ...KRAFT_MX, bis: "2026-12-31" }]);
  ja("Kraft nie am selben Tag wie Motocross", [{ ...KRAFT_MX, bis: "2026-12-31" }], "2026-12-31");
  nein("Kraft nie am selben Tag wie Motocross", [{ ...KRAFT_MX, bis: "2026-12-01" }]);
  nein("Kraft nie am selben Tag wie Motocross", null);
});

test("was im Makroplan genau so steht, wird nicht doppelt gemerkt — eine andere Zahl schon", () => {
  const zitat = "KW53: 8 h mit 2 Fahrtagen, KW1: 5 h Entlastung";
  const sagt = (satz, z = zitat, makroplan = MAKRO) => pruefe(kontext([["user", z, "22T12:00"]], [], { makroplan }), [roh(satz, z)]);
  const doppelt = sagt("Makroplan: KW 53 8 h, 2 Fahrtage, KW 1 5 h Entlastung");
  assert.equal(doppelt.neu.length, 0);
  assert.match(doppelt.verworfen[0].grund, /Makroplan/);
  assert.equal(sagt("Makroplan: KW 53 8 h, 2 Fahrtage, KW 1 5 h Entlastung", zitat, null).neu.length, 1);
  for (const s of ["KW 53: 6 h", "KW 1: 8 h", "KW 53: 8 h, 3 Fahrtage", "KW 2: 8 h", "KW 53: 8 h, kein Schwimmen", "Kraft nur montags, KW 53: 8 h", "Wochenumfang nicht vorkürzen"]) {
    assert.equal(stehtImMakroplan(s, MAKRO), false, s);
  }
  assert.equal(stehtImMakroplan("KW 53: 8 h", MAKRO), true);
  assert.equal(stehtImMakroplan("KW1: 5 Stunden", MAKRO), true);
});

test("ein beim Abschreiben verbesserter Tippfehler verwirft die Regel nicht, eine andere Aussage schon", () => {
  const gesagt = "passt das? kürzungen: nur wenn du den athlet fragst, ob er mit dem Trainer rücksprache genommen hat oder bei massiven veränderungen von ruhepuls und hfv";
  const satz = "Kürzungen nur nach Rücksprache mit dem Trainer oder bei massiven Veränderungen von Ruhepuls und HRV";
  const sagt = (zitat) => pruefe(kontext([["user", gesagt, "22T12:00"]]), [roh(satz, zitat)]);
  const e = sagt("kürzungen: nur wenn du den athleten fragst, ob er mit dem Trainer rücksprache genommen hat");
  assert.equal(e.neu.length, 1, JSON.stringify(e.verworfen));
  assert.match(e.neu[0].text, /Wörtlich: «kürzungen: nur wenn du den athlet fragst, ob er mit dem Trainer rücksprache genommen hat»/, "seine Worte, nicht die des Modells");
  assert.equal(sagt("kürzungen: nur wenn du den doktor fragst, ob er mit dem Trainer rücksprache genommen hat").neu.length, 0, "ein anderes Wort");
  assert.equal(sagt("nur wenn du den athleten fragst").neu.length, 0, "kurze Zitate bleiben woertlich");
  const zahl = pruefe(kontext([["user", "am dienstag möchte ich jeweils höchstens 45 minuten krafttraining machen", "22T12:00"]]), [
    roh("Dienstags höchstens 46 Minuten Krafttraining", "am dienstag möchte ich jeweils höchstens 46 minuten krafttraining machen"),
  ]);
  assert.equal(zahl.neu.length, 0, "eine andere Zahl ist kein Tippfehler");
});
