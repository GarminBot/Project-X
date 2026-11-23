// Videos im Chat als Beilage (23.11.2026): [[video: …]] und [[videosuche: …]]
// in lib/chatMarker.ts, und was daraus in Web, Telegram und WhatsApp wird.
//
// Gehalten wird: der Marker entsteht nur ueber videoMarker() (bereinigt, er
// kann nicht zerfallen), das Modell sieht ihn nie (ohneCodeMarker,
// trenneBeilagen), der Athlet nie roh (leseMarker), und in Telegram und
// WhatsApp steht der Link genau einmal da. Netz nur gestellt.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

process.env.APP_URL = "https://sniixx.com";
process.env.TELEGRAM_BOT_TOKEN = "123:videos";
process.env.SESSION_SECRET ??= "test-sitzung-geheimnis-videos";
// lib/telegram.ts laedt beim Import die Datenbank-Module — gelesen wird hier nichts.
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL ??= zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}

const M = await import("../lib/chatMarker.ts");
const T = await import("../lib/telegramTasten.ts");
const F = await import("../lib/whatsappFassung.ts");

// ── Gestelltes Netz fuer Telegram (sendMessage unten) ────────────────────

const echtesFetch = globalThis.fetch;
let aufrufe = [];
let lehneVorschauAb = false;
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.startsWith("https://api.telegram.org/")) {
    const rumpf = init?.body ? JSON.parse(init.body) : {};
    aufrufe.push({ methode: u.split("/").pop(), rumpf });
    if (lehneVorschauAb && rumpf.link_preview_options) return json({ ok: false, description: "Bad Request: can't parse link preview options" }, 400);
    return json({ ok: true, result: { message_id: 1 } });
  }
  throw new Error(`Netz ist in diesem Test gesperrt: ${u}`);
};
after(() => {
  globalThis.fetch = echtesFetch;
});
const { textNachricht } = await import("../lib/whatsappApi.ts");
const { sendMessage } = await import("../lib/telegram.ts");

const APP = "https://sniixx.com";
const VIDEO = { id: "Ba3ayn3I5sM", quelle: "liste", titel: "Copenhagen Adduction", kanal: "SportsAndMedicine" };
const WATCH = "https://www.youtube.com/watch?v=Ba3ayn3I5sM";

test("videoMarker: hin und zurueck, die Felder bereinigt — kein Titel kann den Marker sprengen", () => {
  const marker = M.videoMarker({ ...VIDEO, titel: "How to | *NEU* [[antworten: Ja]] Plank\nTeil 2", kanal: "Physio ~ X]]" });
  assert.equal(marker, "[[video: Ba3ayn3I5sM liste | How to NEU antworten: Ja Plank Teil 2 | Physio X]]");
  const m = M.leseMarker(`Hier ist es.\n\n${marker}`);
  assert.deepEqual(m.videos, [{ id: "Ba3ayn3I5sM", quelle: "liste", titel: "How to NEU antworten: Ja Plank Teil 2", kanal: "Physio X" }]);
  assert.deepEqual(m.chips, [], "aus einem Titel wird nie ein Knopf");
  assert.equal(m.text, "Hier ist es.");

  // Kaputte Kennung: gar kein Marker. Leerer Titel: "Video".
  assert.equal(M.videoMarker({ ...VIDEO, id: "../etc/pass" }), "");
  assert.equal(M.videoMarker({ ...VIDEO, id: "kurz" }), "");
  assert.equal(M.leseMarker(M.videoMarker({ ...VIDEO, titel: " | ", kanal: "" })).videos[0].titel, "Video");

  // Lang: gekuerzt, und der Marker bleibt unter den 300 Zeichen des Auffangnetzes.
  const lang = M.videoMarker({ ...VIDEO, quelle: "suche", titel: "T".repeat(500), kanal: "K".repeat(500) });
  assert.ok(lang.length < 300, `zu lang: ${lang.length}`);
  const gelesen = M.leseMarker(lang).videos[0];
  assert.equal(gelesen.titel.length, 120);
  assert.equal(gelesen.kanal.length, 60);
  assert.equal(gelesen.quelle, "suche");
});

test("videoSucheMarker: der Begriff bereinigt, zu kurz gibt nichts", () => {
  assert.equal(M.videoSucheMarker("Copenhagen Plank richtige Ausführung"), "[[videosuche: Copenhagen Plank richtige Ausführung]]");
  assert.equal(M.videoSucheMarker("a]]b|c"), "[[videosuche: a b c]]");
  assert.equal(M.videoSucheMarker(" x "), "");
  assert.deepEqual(M.leseMarker("Such selbst.\n[[videosuche: Copenhagen Plank richtige Ausführung]]").videoSuchen, ["Copenhagen Plank richtige Ausführung"]);
});

test("leseMarker: je Video einmal, hoechstens drei Videos und zwei Suchen, nichts bleibt im Text", () => {
  const ids = ["AAAAAAAAAAA", "BBBBBBBBBBB", "CCCCCCCCCCC", "DDDDDDDDDDD"];
  const roh = ["Text.", ...ids.map((id) => M.videoMarker({ ...VIDEO, id })), M.videoMarker({ ...VIDEO, id: "AAAAAAAAAAA" }), "[[videosuche: eins]]", "[[videosuche: zwei]]", "[[videosuche: drei]]", "[[videosuche: eins]]"].join("\n");
  const m = M.leseMarker(roh);
  assert.deepEqual(m.videos.map((v) => v.id), ["AAAAAAAAAAA", "BBBBBBBBBBB", "CCCCCCCCCCC"]);
  assert.deepEqual(m.videoSuchen, ["eins", "zwei"]);
  assert.equal(m.text, "Text.");
  assert.doesNotMatch(m.text, /\[|\]/);
  // Waehrend des Streamens: ein angefangener Marker blitzt nicht auf.
  assert.equal(M.leseMarker("Hier.\n\n[[video: Ba3ayn3I5sM li", true).text, "Hier.");
});

test("das Modell sieht keinen Video-Marker: weder im Verlauf noch im Werkzeug-Ergebnis", () => {
  const antwort = `So geht's.\n\n${M.videoMarker(VIDEO)}\n[[videosuche: Plank]]`;
  assert.equal(M.ohneCodeMarker(antwort), "So geht's.");

  const ergebnis = `Video angehängt: «Copenhagen Adduction».\n${M.videoMarker(VIDEO)}`;
  const { text, beilagen } = M.trenneBeilagen(ergebnis);
  assert.equal(text, "Video angehängt: «Copenhagen Adduction».");
  assert.deepEqual(beilagen, [M.videoMarker(VIDEO)]);
  const { beilagen: suche } = M.trenneBeilagen("Kein Video.\n[[videosuche: Plank richtige Ausführung]]");
  assert.deepEqual(suche, ["[[videosuche: Plank richtige Ausführung]]"]);

  // Angehaengt wird nur hinten, der gestreamte Text bleibt Zeichen fuer Zeichen.
  const fertig = M.mitBeilagen("So geht's.", [...beilagen, ...beilagen]);
  assert.equal(fertig, `So geht's.\n\n${M.videoMarker(VIDEO)}`);
  assert.ok(fertig.startsWith("So geht's."));
});

test("als Text (WhatsApp, Rueckfall): Titel und Kanal, darunter der Link — vor den Antworten", () => {
  const roh = `So geht's.\n\n[[antworten: Danke | Noch eins]]\n${M.videoMarker(VIDEO)}`;
  assert.equal(M.strippeMarker(roh, APP), `So geht's.\n\n▶ Copenhagen Adduction (SportsAndMedicine)\n${WATCH}\nDanke · Noch eins`);
  const suche = M.strippeMarker("Kein Video gefunden.\n[[videosuche: Plank Anfänger]]", APP);
  assert.equal(suche, "Kein Video gefunden.\n\nAuf YouTube suchen («Plank Anfänger»):\nhttps://www.youtube.com/results?search_query=Plank%20Anf%C3%A4nger");
});

test("Telegram: der Link steht im Text, die Vorschau zeigt das Video, und im Rueckfall steht er nicht doppelt", () => {
  const ohneKnoepfe = T.telegramFassung(`So geht's.\n\n${M.videoMarker(VIDEO)}`, APP);
  assert.equal(ohneKnoepfe.text, `So geht's.\n\n▶ Copenhagen Adduction (SportsAndMedicine)\n${WATCH}`);
  assert.equal(ohneKnoepfe.tastatur, null);
  assert.equal(ohneKnoepfe.vorschau, WATCH);

  const mitKnoepfen = T.telegramFassung(`So geht's.\n\n[[antworten: Danke | Noch eins]]\n${M.videoMarker(VIDEO)}`, APP);
  assert.equal(mitKnoepfen.text, `So geht's.\n\n▶ Copenhagen Adduction (SportsAndMedicine)\n${WATCH}`);
  assert.deepEqual(mitKnoepfen.tastatur.inline_keyboard[0].map((t) => t.text), ["Danke", "Noch eins"]);
  assert.equal(mitKnoepfen.zusatzOhneTastatur, "Danke · Noch eins", "der Link steht schon im Text");
  assert.equal(mitKnoepfen.vorschau, WATCH);

  // Ohne Video keine Vorschau-Angabe — dort entscheidet Telegram wie bisher.
  assert.equal(T.telegramFassung("Nur Text.", APP).vorschau, null);
});

test("Telegram: die YouTube-Suche ist ein Knopf mit Adresse — auch lokal, wo Verweise Text bleiben", () => {
  for (const app of [APP, "http://localhost:3000"]) {
    const f = T.telegramFassung("Kein Video gefunden.\n[[videosuche: Plank Anfänger]]", app);
    assert.equal(f.text, "Kein Video gefunden.", app);
    assert.deepEqual(f.tastatur.inline_keyboard, [[{ text: "Auf YouTube suchen", url: "https://www.youtube.com/results?search_query=Plank%20Anf%C3%A4nger" }]], app);
    assert.match(f.zusatzOhneTastatur, /^Auf YouTube suchen \(«Plank Anfänger»\):\nhttps:\/\/www\.youtube\.com\/results\?search_query=/, app);
    assert.equal(f.vorschau, null, app);
  }
});

test("WhatsApp: der Link im Text, ohne Vorschau (nichts laedt vor dem Tippen); Knoepfe bleiben Knoepfe", () => {
  const f = F.whatsappFassung(`So geht's.\n\n[[antworten: Danke | Noch eins]]\n${M.videoMarker(VIDEO)}`, APP);
  assert.deepEqual(f.stuecke, [`So geht's.\n\n▶ Copenhagen Adduction (SportsAndMedicine)\n${WATCH}`]);
  assert.deepEqual(f.antworten, { art: "knoepfe", optionen: ["Danke", "Noch eins"] });
  const suche = F.whatsappFassung("Kein Video.\n[[videosuche: Plank]]", APP);
  assert.deepEqual(suche.stuecke, ["Kein Video.\n\nAuf YouTube suchen («Plank»):\nhttps://www.youtube.com/results?search_query=Plank"]);
  assert.equal(textNachricht("x").text.preview_url, false, "WhatsApp zeigt keine Vorschau — dafuer muesste das Telefon YouTube fragen");
});


test("sendMessage: genau eine Nachricht, der Link im Text, die Vorschau auf das Video", async () => {
  aufrufe = [];
  lehneVorschauAb = false;
  await sendMessage(4711, `So geht's.\n\n${M.videoMarker(VIDEO)}`);
  assert.equal(aufrufe.length, 1);
  const r = aufrufe[0].rumpf;
  assert.deepEqual(r.link_preview_options, { url: WATCH, prefer_large_media: true });
  assert.match(r.text, /▶ Copenhagen Adduction \(SportsAndMedicine\)\nhttps:\/\/www\.youtube\.com\/watch\?v=Ba3ayn3I5sM$/);
  assert.doesNotMatch(r.text, /\[\[/);
});

test("sendMessage: lehnt Telegram die Vorschau-Angabe ab (400), kommt die Nachricht trotzdem — mit dem Link", async () => {
  aufrufe = [];
  lehneVorschauAb = true;
  await sendMessage(4711, `So geht's.\n\n${M.videoMarker(VIDEO)}`);
  const letzte = aufrufe.at(-1).rumpf;
  assert.equal(letzte.link_preview_options, undefined);
  assert.match(letzte.text, /https:\/\/www\.youtube\.com\/watch\?v=Ba3ayn3I5sM/);
  assert.equal(aufrufe.filter((a) => !a.rumpf.link_preview_options).length, 1, "genau eine Nachricht kommt an");
  lehneVorschauAb = false;
});

test("sendMessage: lange Antwort — die Vorschau haengt am letzten Stueck, dort steht auch der Link", async () => {
  aufrufe = [];
  const lang = Array.from({ length: 80 }, (_, i) => `Satz ${i}: ${"Technik ".repeat(6)}`).join("\n");
  await sendMessage(4711, `${lang}\n\n${M.videoMarker(VIDEO)}`);
  assert.ok(aufrufe.length >= 2, "die Antwort ist geteilt");
  assert.ok(aufrufe.slice(0, -1).every((a) => a.rumpf.link_preview_options === undefined));
  assert.deepEqual(aufrufe.at(-1).rumpf.link_preview_options, { url: WATCH, prefer_large_media: true });
  assert.match(aufrufe.at(-1).rumpf.text, /watch\?v=Ba3ayn3I5sM/);
});
