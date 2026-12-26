// Was vom Gedaechtnis bei jeder Nachricht dabei ist, und was zur Frage dazukommt (R-131,
// lib/engines/gedaechtnisGespraech.ts). Ziel des Auftrags: unter 5'000 Zeichen im Kontext. Der
// Massstab daneben (Fynn, 22.12.2026): «er soll nie mehr etwas einfach so vergessen». Deshalb
// prueft hier fast jeder Test auch, was mit dem passiert, das nicht mehr ganz dasteht. Alle
// Eintraege sind erfunden.
import { test } from "node:test";
import assert from "node:assert/strict";
import { gespraechsGedaechtnis, passendesGedaechtnis } from "../lib/engines/gedaechtnisGespraech.ts";
import { STARTWERTE } from "../lib/startwerte.ts";

const G = STARTWERTE.gedaechtnis;
const TAG = 86_400_000;
const JETZT = Date.parse("2027-03-20T00:00:00Z");
let n = 0;
const e = (content, { vor = 5, source = "coach-memo", ...felder } = {}) => ({ id: `e${++n}`, content, source, createdAt: new Date(JETZT - vor * TAG + 8 * 3_600_000), ...felder });
const fest = (...eintraege) => gespraechsGedaechtnis(eintraege, JETZT);
const frage = (text, ...eintraege) => passendesGedaechtnis(eintraege, text, JETZT);
// Eigene Woerter je Notiz, sonst gilt sie als Wiederholung.
const eigen = (i) => ["a", "b", "c"].map((k) => `merk${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}${k}`).join(" ");
const viele = (anzahl, text = "wurde im Training so beobachtet und besprochen", felder = {}) => Array.from({ length: anzahl }, (_, i) => e(`${eigen(i)} ${text}. ${"Dazu ein weiterer Satz mit Einzelheiten. ".repeat(5)}`, { vor: i + 1, ...felder }));
const verzeichnis = (s) => /Gilt auch, hier nur als Stichwort \((\d+);[^)]*\): (.*)/.exec(s.text);

test("passt alles hinein, steht alles ganz da, mit Art, Urheber, Tag und Thema", () => {
  const s = fest(
    e("Freitag ist Ruhetag.", { art: "abmachung", urheber: "athlet", thema: "Ruhetag Freitag" }),
    e("Montag ist Ruhetag.", { art: "abmachung", urheber: "coach" }),
    e("Hat zu Hause eine Rolle.", { art: "ausruestung" }),
  );
  assert.match(s.text, /- \[Abmachung, von ihm, 2027-03-15, Ruhetag Freitag\] Freitag ist Ruhetag\./);
  assert.match(s.text, /- \[Abmachung, von dir notiert, 2027-03-15\] Montag ist Ruhetag\./);
  assert.match(s.text, /- \[Ausruestung, 2027-03-15\] Hat zu Hause eine Rolle\./);
  assert.equal(verzeichnis(s), null);
  // Der Satz des Audits: «das hast du so festgelegt» ueber etwas, das der Coach geschrieben hat.
  assert.match(s.text, /Bei allem anderen sag nie, er habe es so festgelegt/);
  assert.equal(s.ganz.size, 3);
  assert.equal(fest().text, "Noch nichts hinterlegt.");
});

test("wird es zu viel, bleiben die Saetze mit ihrem Kern, und was nicht mehr passt, steht als Stichwort da", () => {
  const eintraege = viele(40);
  const s = fest(...eintraege);
  assert.ok(s.text.length < 5_000, `${s.text.length} Zeichen`);
  const [, anzahl, worte] = verzeichnis(s);
  assert.equal(s.ausgewaehlt + Number(anzahl), 40, "keiner verschwindet ungezaehlt");
  assert.ok(worte.endsWith(" · …"), "mehr als genannt sind");
  assert.match(s.text, /…\n/, "gekuerzt ist als gekuerzt zu erkennen");
  assert.match(s.text, /manage_memory 'list'/, "und wie er an den Rest kommt");
  assert.ok(s.ganz.size === 0, "von keinem steht der ganze Text da");
  // Reicht der Platz auch fuer die Stichworte nicht, steht das Wichtigere vorn, nicht das Neuere.
  const essen = Array.from({ length: 60 }, (_, i) => e(`Essen ${eigen(i + 100)} vor langen Einheiten. ${"Dazu ein weiterer Satz mit Einzelheiten. ".repeat(5)}`, { vor: 100 + i }));
  assert.match(verzeichnis(fest(...viele(30), ...essen))[2], /^Essen/);
});

test("Aerztliches, Gesundheit, Abmachungen und was er nicht will bleiben auch ueber das Ziel hinaus", () => {
  const wichtig = [
    e("Kein Laufen bis zur Kontrolle", { source: "arzt", vor: 200 }),
    e("Knie-Operation 2019, seither empfindlich", { vor: 201 }),
    e("Longrun immer am Samstag, abgemacht", { vor: 202 }),
    e("Verträgt keine Gels mit Koffein", { vor: 203 }),
    e("Hoechstens drei Kraftuebungen je Einheit", { vor: 204 }),
  ];
  const s = fest(...viele(60), ...wichtig);
  for (const w of wichtig) assert.ok(s.text.includes(w.content), w.content);
  assert.ok(s.text.indexOf("Kein Laufen") < s.text.indexOf("Knie-Operation") && s.text.indexOf("Knie-Operation") < s.text.indexOf("Longrun immer"), "das Wichtigste zuerst");
  // Auch dafuer gibt es eine Grenze, und auch dort ist der Rest gezaehlt.
  const nurAbmachungen = viele(120, "ist fest abgemacht", { art: "abmachung" });
  const t = fest(...nurAbmachungen);
  assert.ok(t.text.length > G.garantiertZeichen - 500 && t.text.length < G.garantiertZeichen + G.verzeichnisZeichen + 600, `${t.text.length} Zeichen`);
  assert.equal(t.ausgewaehlt + Number(verzeichnis(t)[1]), 120);
});

test("Koerperanalysen stehen nicht als Text da, sondern zusammen als ein Stichwort, und auf eine Frage hin ganz", () => {
  const messung = (vor, kg) => e(`InBody-Messung: Gewicht ${kg} kg, Körperfett 14.${vor % 10} %, Muskelmasse 34.${vor % 10} kg, Wasser 4${vor % 10} l`, { vor });
  const alle = [messung(3, 70.1), messung(10, 70.4), messung(17, 70.9), messung(24, 71.2), messung(31, 71.5), e("Freitag ist Ruhetag, abgemacht")];
  const s = fest(...alle);
  assert.doesNotMatch(s.text, /70\.1/);
  assert.match(verzeichnis(s)[2], /^5 Messungen, die neuste vom 2027-03-17$/);
  assert.equal(verzeichnis(s)[1], "5");
  // «Muskelmasse» steht in jeder davon. Bei Notizen hiesse das: zu haeufig, um etwas zu bedeuten.
  assert.match(frage("Wie war meine Muskelmasse?", ...alle), /Gewicht 70\.1 kg/);
  // Eine einzige steht mit ihrem eigenen Stichwort da.
  assert.match(verzeichnis(fest(alle[0], alle[5]))[2], /^InBody-Messung/);
});

test("Ueberholtes fehlt im festen Teil, auf eine Frage hin kommt es mit seiner Marke, Ersetztes nie (S-24)", () => {
  const vorbei = e("Kein Schwimmen wegen der Schulter", { vor: 40, gueltigBis: "2027-03-01" });
  const ersetzt = e("Schwimmen am Dienstag im Hallenbad", { vor: 60, ersetztAm: "2027-02-20" });
  const jetzt = e("Schwimmen am Donnerstag im Hallenbad, abgemacht");
  const s = fest(jetzt, vorbei, ersetzt);
  assert.match(s.text, /Schwimmen am Donnerstag/);
  assert.doesNotMatch(s.text, /Schulter|Dienstag/);
  assert.equal(s.abgelaufen, 2);
  const antwort = frage("Wann ist Schwimmen im Hallenbad, und was war mit der Schulter?", jetzt, vorbei, ersetzt);
  assert.match(antwort, /Schulter \[UEBERHOLT, gilt nicht mehr als Stand: galt nur bis 01\.03\.2027\]/);
  assert.doesNotMatch(antwort, /Dienstag/);
  assert.doesNotMatch(antwort, /Donnerstag/, "was oben ganz dasteht, kommt nicht ein zweites Mal");
  assert.equal(fest(vorbei).text, "Nichts, was heute noch gilt (Frueheres mit manage_memory 'list').");
});

test("passen zwei gleich gut zur Frage, kommt zuerst, was noch gilt", () => {
  const halle = (was, felder) => e(`Hallenbad ${was}. ${"Dazu ein weiterer Satz mit Einzelheiten. ".repeat(6)}`, felder);
  const antwort = frage("Wann gehe ich ins Hallenbad?", halle("nur über Mittag", { vor: 3, gueltigBis: "2027-03-18" }), halle("am Abend", { vor: 50 }), ...viele(40));
  assert.ok(antwort.includes("über Mittag") && antwort.indexOf("am Abend") < antwort.indexOf("über Mittag"), antwort);
});

test("auf eine Frage hin kommt der ganze Text eines gekuerzten Eintrags", () => {
  const lang = e(`Hügelläufe laufen auf der Runde am Waldrand. ${"Dazu ein weiterer Satz mit Einzelheiten zum Untergrund und zum Licht. ".repeat(5)}Treffpunkt ist der Brunnen.`, { vor: 2, art: "abmachung" });
  const alle = [lang, ...viele(40)];
  assert.doesNotMatch(fest(...alle).text, /Treffpunkt ist der Brunnen/);
  assert.match(frage("Wo treffen wir uns für die Hügelläufe?", ...alle), /Treffpunkt ist der Brunnen\./);
  assert.equal(frage("Wie geht es dir?", ...alle), "", "eine Frage ohne Thema bringt nichts");
  assert.equal(frage("", ...alle), "");
});

test("ein Wort, das in vielen Eintraegen steht, genuegt allein nicht", () => {
  const laeufe = Array.from({ length: 12 }, (_, i) => e(`${eigen(i)} beim Dauerlauf notiert. ${"Dazu ein weiterer Satz mit Einzelheiten. ".repeat(12)}`, { vor: i + 1 }));
  assert.equal(frage("Wie war mein Dauerlauf?", ...laeufe), "");
  assert.match(frage("Wie war mein Dauerlauf mit merkcaa?", ...laeufe), /merkcaa/, "zusammen mit einem zweiten schon");
});

test("auch zur Frage kommt nur begrenzt viel", () => {
  const alle = viele(30, "Hallenbad Donnerstag", { art: "messwert" });
  const t = frage("Hallenbad am Donnerstag?", ...alle);
  assert.ok(t.length > 200 && t.length <= G.frageZeichen, `${t.length} Zeichen`);
});

test("an einem Tag bleibt der feste Teil gleich, sonst waere der Zwischenspeicher nutzlos", () => {
  // Beide kippen im Lauf dieses Tages, der Punkt nach vier Wochen, das Dokument nach drei Tagen.
  const alle = [e("Offen: welches Rennen im Herbst", { vor: 28, art: "pruefpunkt" }), e(`labor.pdf: ${"Ein Wert aus dem Bericht. ".repeat(40)}`, { vor: 3, source: "pdf:labor.pdf" }), ...viele(20)];
  const um = (stunde) => gespraechsGedaechtnis(alle, JETZT + stunde * 3_600_000).text;
  assert.equal(um(0.5), um(23.5));
  // Die Frage aendert ihn nicht: sie ist gar kein Parameter.
  assert.equal(gespraechsGedaechtnis.length, 1);
});

test("ein gemerkter Satz, den der Code pruefen koennte, sagt dem Coach, wo er hingehoert", () => {
  const regel = "Nach Motocross kein Krafttraining am selben Tag";
  assert.match(fest(e(regel, { source: "aus-chat" })).text, /setz sie mit update_athlete_settings festeRegeln/);
  // Ein im Chat eingefuegter Makroplan ist ein Dokument: frisch und spaeter mit demselben Hinweis.
  for (const vor of [1, 12]) assert.match(fest(e("KW12: 8 h, KW13: 6 h, KW14: 9 h", { source: "plan:Chat 2027-03-15", vor })).text, /\[Dokument, .*KW12: 8 h.*setz sie mit update_athlete_settings makroplan/s, `vor ${vor} Tagen`);
  assert.doesNotMatch(fest(e(regel)).text, /festeRegeln/, "bei manage_memory hat es ihm schon die Antwort des Werkzeugs gesagt");
  assert.doesNotMatch(fest(e("Verträgt keine Gels", { source: "aus-chat" })).text, /festeRegeln/);
});

test("eine spaetere Umstellung haengt an der Notiz, der sie widerspricht", () => {
  const notiz = e("Dienstag und Donnerstag sind Doppeltage, morgens Lauf, abends Kraft", { vor: 60 });
  const danach = e("Einstellungsänderung: Donnerstag nur noch Lauf am Morgen, Kraft neu am Mittwochabend", { vor: 30, source: "chat" });
  const s = fest(danach, notiz);
  assert.match(s.text, /abends Kraft \[danach geaendert, 2027-02-18: Donnerstag nur noch Lauf am Morgen/);
  assert.equal((s.text.match(/Donnerstag nur noch Lauf/g) ?? []).length, 1, "das Protokoll selbst ist nach zwei Wochen weg");
});
