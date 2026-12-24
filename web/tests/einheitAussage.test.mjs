// R-153 (Paket 9, 23.12.2026): Zaehlungen und Angaben zu vergangenen Einheiten nur aus dem Datensatz.
// Rein, mit einem erfundenen Verlauf. Gemessen an den echten Nachrichten von 95 Tagen: CLAUDE-HISTORIE.md.
import test from "node:test";
import assert from "node:assert/strict";

const { falscheEinheitAussagen, nenntVergangenes, pruefeEinheitAussagen } = await import("../lib/engines/einheitAussage.ts");
const { ohneAussagen, saetzeMitStelle } = await import("../lib/engines/aussagen.ts");

// Mittwoch, 16.12.2026. Freitag war frei, seither vier Tage in Folge.
const HEUTE = "2026-12-16";
const e = (date, title, durationMin, distanceKm = 0, type = "Lauf") => ({ date, title, type, durationMin, distanceKm });
const EINHEITEN = [
  e("2026-12-06", "Longrun", 93, 16.5),
  e("2026-12-10", "Schwelle", 80, 15.3),
  e("2026-12-12", "Grundlage", 74, 9.9),
  e("2026-12-13", "Longrun", 60, 11.2),
  e("2026-12-14", "Grundlage", 36, 6.9),
  e("2026-12-15", "Intervalle", 57, 11.2),
  e("2026-12-15", "Kraft", 25, 0, "Kraft"),
];
const pruefe = (text, worte = [], einheiten = EINHEITEN, geplant = []) => falscheEinheitAussagen(text, { heute: HEUTE, einheiten, worte, geplant });

test("«12 Tage in Folge» bei vier: die gezählte Zahl steht im Hinweis", () => {
  for (const text of [
    "Dass du jetzt **12 Tage in Folge** drin hast, ist der Punkt: Freitag ist Ruhetag.",
    "Morgen ist frei, nach zwölf Tagen ohne Ruhetag kommt der gut.",
    "Das ist der Lohn für zwölf Trainingstage am Stück.",
    "Du trainierst seit 9 Tagen ohne Pause.",
  ]) {
    const [r, ...rest] = pruefe(text);
    assert.equal(r?.art, "serie", text);
    assert.equal(rest.length, 0);
    assert.match(r.hinweis, /4 Trainingstage in Folge \(Sa 12\.12\. bis Di 15\.12\.\), letzter Tag ohne Einheit davor Fr 11\.12\./);
  }
});

test("eine Serie, die es gab, bleibt stehen, auch wenn sie seit einem Tag vorbei ist", () => {
  assert.deepEqual(pruefe("Vier Trainingstage am Stück, das reicht."), []);
  assert.deepEqual(pruefe("Nach drei Tagen in Folge mit Training tut der Ruhetag gut."), []);
  assert.deepEqual(falscheEinheitAussagen("Du hattest vier Trainingstage am Stück.", { heute: "2026-12-18", einheiten: EINHEITEN, worte: [] }), []);
});

test("Nächte, Schmerz, Plan, Bedingung und Frage sind keine Trainingsserie", () => {
  for (const text of [
    "Der Schlaf lag fünf Nächte in Folge unter deiner Norm.",
    "Das ist der sechste Tag in Folge über deinem Band.",
    "Sechs Tage in Folge ein Signal in der Wade, das ist zu viel Belastung.",
    "Wenn du neun Tage ohne Ruhetag trainierst, wird es zu viel.",
    "Damit hättest du neun Trainingstage am Stück.",
    "Hattest du wirklich neun Tage ohne Ruhetag?",
    "Du hast an acht Tagen hintereinander Kraft gemacht, das ist eine Einheit zu viel.",
    "Geplant waren neun Trainingstage am Stück.",
    "Du hattest fünf Tage am Stück ohne Einheit, der Einstieg ist deshalb locker.",
    "Nach neun Tagen in Folge ohne ein Training fängst du ruhig an.",
    "Du hast jetzt fünf Tage in Folge Training vor dir.",
  ]) assert.deepEqual(pruefe(text), [], text);
});

test("«93 Min Longrun am Sonntag» bei 60: die Zahl gehört zum Sonntag davor", () => {
  for (const text of ["93 Min Longrun am Sonntag, dann die Grundlage.", "Der Longrun am Sonntag mit 93 Min steckt noch drin.", "Dein Longrun vom 13.12. (93 Minuten) sitzt in den Beinen."]) {
    const [r] = pruefe(text);
    assert.equal(r?.art, "einheit", text);
    assert.match(r.hinweis, /fuer So 13\.12\.: «Longrun» 60 Min/);
  }
  assert.match(pruefe("Die 16 km Lauf vorgestern waren viel.")[0].hinweis, /Mo 14\.12\.: «Grundlage» 6\.9 km/);
});

test("ein Teil der Einheit oder ein Vergleich ist nicht ihre ganze Länge", () => {
  for (const text of [
    "Beim Lauf gestern waren 3 km im Tempo.",
    "Die Einheit gestern hatte 20 Minuten an der Schwelle.",
    "Das Training gestern war 10 Min länger als letzte Woche.",
    "Der Lauf gestern, 3 km davon zügig, war sauber.",
  ]) assert.deepEqual(pruefe(text), [], text);
  assert.equal(pruefe("Der Lauf gestern war 90 Min lang.").length, 1, "die ganze Länge schon");
});

test("der kommende Freitag: was so im Plan steht, ist keine Behauptung über den letzten", () => {
  // Am letzten Donnerstag standen 80 Min, am Sonntag davor 93: ohne Plan sähe die 93 wie eine Verwechslung aus.
  const text = "Dafür 93 Min Longrun am Donnerstag.";
  assert.equal(pruefe(text).length, 1);
  const plan = (date, mehr) => [{ date, title: "Longrun", detail: "Ruhig und gleichmässig.", ...mehr }];
  assert.deepEqual(pruefe(text, [], EINHEITEN, plan("2026-12-17", { durationMin: 90 })), []);
  assert.deepEqual(pruefe("Dafür 16 km Longrun am Sonntag.", [], EINHEITEN, plan("2026-12-20", { durationMin: null, detail: "16 km ruhig." })), []);
  assert.equal(pruefe(text, [], EINHEITEN, plan("2026-12-24", { durationMin: 90 })).length, 1, "erst übernächste Woche");
  assert.equal(pruefe("Die 93 Min Longrun letzten Donnerstag.", [], EINHEITEN, plan("2026-12-17", { durationMin: 90 })).length, 1, "«letzten» ist nie der kommende");
});

test("was in den Aufzeichnungen steht, bleibt: gerundet, zusammengezählt, mit der Dauer in Stunden", () => {
  for (const text of [
    "60 Min Longrun am Sonntag, sauber.",
    "Der Longrun am Sonntag mit 11 km war gut.",
    "1 h Longrun am Sonntag hat gereicht.",
    "82 Min Training gestern waren genug.",
    "Die 57 Minuten Intervalle gestern sitzen.",
  ]) assert.deepEqual(pruefe(text), [], text);
});

test("im Zweifel kein Befund: Plan, kommender Sonntag, eigene Worte, Tag ohne Aufzeichnung", () => {
  assert.deepEqual(pruefe("Statt 93 Min Longrun am Sonntag waren es weniger."), [], "die Sollzahl");
  assert.deepEqual(pruefe("Geplant sind 80 Min Longrun am Sonntag."), []);
  assert.deepEqual(pruefe("120 Min Longrun am Sonntag, dann Ruhetag."), [], "kann der nächste Sonntag sein");
  assert.deepEqual(pruefe("Nach 70 Min Match gestern ist das normal.", ["Bin 70 Minuten auf dem Platz gestanden"]), [], "er hat es selbst gesagt");
  assert.deepEqual(pruefe("Die 50 Min Lauf am Freitag waren gut."), [], "am Freitag steht nichts, das widerlegt nichts");
  assert.deepEqual(pruefe("Die 60 Min Lauf letzten Freitag waren gut."), [], "auch nicht, wenn die Zahl zu einem anderen Tag passt");
  assert.deepEqual(pruefe("Zwölf Tage ohne Ruhetag sind viel.", [], []), [], "ohne Aufzeichnungen nichts behaupten");
});

test("der Stand wird nur geladen, wenn etwas Nachrechenbares im Text steht", async () => {
  let geladen = 0;
  const lade = async () => (geladen++, { heute: HEUTE, einheiten: EINHEITEN, worte: [] });
  assert.equal(await pruefeEinheitAussagen("Heute 45 Minuten locker, Puls unter 140.", "ok", lade), null);
  assert.equal(geladen, 0);
  assert.equal(nenntVergangenes("Zwei Nächte in Folge über 8 h."), false);
  assert.equal((await pruefeEinheitAussagen("Zwölf Tage ohne Ruhetag sind viel.", "ok", lade))?.length, 1);
  assert.equal(await pruefeEinheitAussagen("Zwölf Tage ohne Ruhetag sind viel.", "Hatte 12 Tage keinen Ruhetag", lade), null, "aus der Nachricht dieses Zugs");
  assert.equal(await pruefeEinheitAussagen("Zwölf Tage ohne Ruhetag sind viel.", "ok", async () => Promise.reject(new Error("weg"))), null);
});

test("bleibt die Behauptung stehen, fällt der Satz weg, sonst steht die gezählte Zahl da", () => {
  const text = "Guten Morgen! Nach zwölf Tagen ohne Ruhetag ist heute frei. Iss normal.";
  assert.equal(ohneAussagen(text, pruefe(text)), "Guten Morgen! Iss normal.");
  const nur = "Zwölf Tage ohne Ruhetag sind viel.";
  assert.equal(ohneAussagen(nur, pruefe(nur)), "In deinen Aufzeichnungen stehen zuletzt 4 Trainingstage in Folge (Sa 12.12. bis Di 15.12.).");
  assert.doesNotMatch(pruefe(nur)[0].hinweis, /\.\./, "kein doppelter Punkt nach dem Datum");
  const am = (heute, ...einheiten) => ohneAussagen(nur, falscheEinheitAussagen(nur, { heute, einheiten, worte: [] }));
  assert.equal(am("2026-12-16", e("2026-12-15", "Lauf", 40)), "In deinen Aufzeichnungen steht zuletzt 1 Trainingstag (Di 15.12.).");
  assert.equal(am("2026-12-16", e("2026-12-01", "Lauf", 40)), "In deinen Aufzeichnungen steht zuletzt keine laufende Serie.");
});

test("ein Punkt nach Datum, Ordnungszahl oder Abkürzung trennt keinen Satz", () => {
  const saetze = (t) => saetzeMitStelle(t).map((s) => s.satz);
  assert.deepEqual(saetze("Der Longrun vom 13.12. war gut. Heute locker."), ["Der Longrun vom 13.12. war gut.", "Heute locker."]);
  assert.deepEqual(saetze("Das war der 2. Lauf mit ca. 16 km. Gut so."), ["Das war der 2. Lauf mit ca. 16 km.", "Gut so."]);
  assert.deepEqual(saetze("Schmerz laut dir 3/10. Heute nur locker!\n- Eins\n- Zwei"), ["Schmerz laut dir 3/10.", "Heute nur locker!", "- Eins", "- Zwei"]);
});
