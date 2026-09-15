// Telegram und die Coach-Einstellungen wohnen im Coach-Chat (15.09.2026).
//
// Vorher lag Telegram auf /verbindungen (bei den Uhren, obwohl es keine Daten
// liefert) und Auftreten/Morgennachricht auf /profil (bei Groesse und
// Geburtsjahr). Alles drei betrifft, wie und wo der Coach spricht — also
// dorthin, wo er spricht. Dazu Entscheidung B: EIN Telegram-Bot fuer alle,
// der Coach stellt sich mit seinem Namen vor.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const panel = lies("components/coach/CoachEinstellungen.tsx");
const coachSeite = lies("app/coach/page.tsx");
const chat = lies("components/CoachChat.tsx");
const verbindungen = lies("app/verbindungen/page.tsx");
const profil = lies("app/profil/page.tsx");
const telegram = lies("lib/telegram.ts");
const whatsapp = lies("lib/whatsapp.ts");
const chatbot = lies("lib/chatbot.ts");

test("das Panel steht dauerhaft neben dem Chat — kein Aufklapper", () => {
  assert.match(coachSeite, /<CoachEinstellungen/, "die Coach-Seite baut das Panel nicht");
  assert.match(chat, /einstellungen\b/, "CoachChat nimmt das Panel nicht entgegen");
  // Die Zusage (Wunsch vom 15.09.2026): die Einstellungen sind IMMER sichtbar,
  // als Spalte neben dem Chat. Ein <details> um das Panel waere genau das
  // Zuklappen, das der Athlet nicht wollte.
  const aside = chat.slice(chat.indexOf("<aside"), chat.indexOf("</aside>"));
  assert.ok(aside.length > 0, "CoachChat rendert das Panel nicht in einem <aside>");
  assert.match(aside, /\{einstellungen\}/, "das <aside> traegt das Panel nicht");
  assert.doesNotMatch(chat, /<details[^>]*>[\s\S]*\{einstellungen\}[\s\S]*<\/details>/, "das Panel liegt wieder hinter einem Aufklapper");
  // Ab lg zwei Spalten (Chat + Einstellungen), darunter untereinander.
  assert.match(chat, /lg:grid-cols-\[minmax\(0,1fr\)_\d+rem\]/, "keine Zwei-Spalten-Anordnung ab lg");
  // Ein frisch erzeugter Code steht in der Spalte — auf dem Handy unterhalb
  // des Bildschirms. Ohne Sprung klickt man "verknuepfen" und sieht nichts.
  assert.match(coachSeite, /code \? <ScrollZuAnbieter id="coach-telegram" \/>/);
  for (const teil of ['id="coach-telegram"', 'id="coach-auftreten"', 'id="coach-morgen"']) {
    assert.ok(panel.includes(teil), `Panel ohne ${teil}`);
  }
});

test("dieselben Felder, dieselbe Server Action — keine zweite Fassung", () => {
  // Die Bausteine von /profil werden wiederverwendet; sie rufen patchProfil.
  assert.match(panel, /from "@\/components\/profil\/Auto"/);
  assert.match(panel, /from "@\/components\/profil\/Schalter"/);
  for (const feld of ["coachStyle", "replyLength", "methodologyPreference"]) {
    assert.match(panel, new RegExp(`feld="${feld}"`), `${feld} fehlt im Panel`);
    assert.doesNotMatch(profil, new RegExp(`feld="${feld}"`), `${feld} steht noch doppelt auf /profil`);
  }
  // Der Trainingsansatz bleibt bewusst auf /profil: er steuert das Training.
  assert.match(profil, /feld="trainingApproach"/);
  assert.doesNotMatch(panel, /feld="trainingApproach"/);
});

test("Telegram ist von /verbindungen weg — samt Code-Block und Verknuepfen-Knopf", () => {
  assert.doesNotMatch(verbindungen, /id: "telegram"/);
  assert.doesNotMatch(verbindungen, /generateLinkCode/);
  // Die Art, nicht das Wort: der Kommentar im Provider-Typ erklaert, warum es
  // die Art hier nicht mehr gibt — und darf sie deshalb nennen.
  assert.doesNotMatch(verbindungen, /kind: "link-code"/);
  assert.doesNotMatch(verbindungen, /MESSENGER VERKNUEPFEN/);
  // Und der Weg dorthin existiert im Panel: Code erzeugen, zurueck in den Chat.
  assert.match(panel, /generateLinkCode\.bind\(null, "telegram", "\/coach"\)/);
  assert.match(panel, /disconnectProviderAction\.bind\(null, "telegram"\)/);
});

test("die Morgennachricht ist von /profil weg, der Zustand steht im Chat", () => {
  assert.doesNotMatch(profil, /MorgenSchalter/);
  assert.doesNotMatch(profil, /id="morgen"/);
  assert.match(panel, /<MorgenSchalter/);
  assert.match(panel, /morgenLage\.text/);
  // Und /profil sagt, wo es hin ist — statt den Athleten suchen zu lassen.
  assert.match(profil, /href="\/coach"/);
});

test("EIN Bot, der Coach stellt sich mit seinem Namen vor (Entscheidung B)", () => {
  // Der Name kommt aus derselben Aufloesung wie im System-Prompt.
  assert.match(chatbot, /export async function coachNameFuer/);
  assert.match(chatbot, /nameFuerStil\(stilFuer\(profile\)\.style\)/);
  assert.match(telegram, /coachNameFuer\(userId\)/);
  assert.match(telegram, /Hey, ich bin \$\{name\} — dein Coach/);
  assert.match(whatsapp, /coachNameFuer\(userId\)/);
  // Ohne Namen (Abruf gescheitert) bleibt die Verknuepfung bestaetigt.
  assert.match(telegram, /\.catch\(\(\) => ""\)/);
});

test("kein Bot-Text zeigt mehr auf die alte Stelle", () => {
  for (const [name, src] of [["telegram", telegram], ["whatsapp", whatsapp]]) {
    assert.doesNotMatch(src, /Dashboard → Verbindungen/, `${name}: zeigt noch auf /verbindungen`);
    assert.doesNotMatch(src, /"Verbindungen" → /, `${name}: zeigt noch auf /verbindungen`);
    assert.doesNotMatch(src, /unter Verbindungen/, `${name}: zeigt noch auf /verbindungen`);
  }
  assert.match(telegram, /Coach-Chat/);
  assert.match(whatsapp, /Coach-Chat/);
});
