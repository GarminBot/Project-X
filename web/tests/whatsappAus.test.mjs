// WhatsApp laesst sich nicht mehr NEU verbinden — und das muss an allen drei
// Wegen gelten, nicht nur am sichtbarsten.
//
// Es gibt drei Stellen, an denen eine Messenger-Verknuepfung entsteht: die
// Karte auf /verbindungen, die Verbindungs-Karte im Chat (ausgeloest vom
// [[verbinden]]-Marker) und die Server Action generateLinkCode selbst. Ein
// Schalter, der nur an der ersten haengt, laesst die anderen beiden offen.
//
// GENAUSO WICHTIG IST DIE GEGENRICHTUNG: "abgeschaltet" heisst NICHT "kaputt".
// Wer WhatsApp bereits verknuepft hat, muss weiterhin Nachrichten bekommen und
// die Verbindung trennen koennen. Ein Ausbau statt eines Schalters waere genau
// der Unterschied zwischen "vorerst aus" und "Daten verloren".
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const { kanalVerbindbar, WHATSAPP_VERBINDEN_AUS } = await import("../lib/messengerKanaele.ts");

test("der Schalter", async (t) => {
  await t.test("WhatsApp ist aus, Telegram bleibt an", () => {
    assert.equal(WHATSAPP_VERBINDEN_AUS, true);
    assert.equal(kanalVerbindbar("whatsapp"), false);
    assert.equal(kanalVerbindbar("telegram"), true);
  });
});

test("alle drei Wege haengen am selben Schalter", async (t) => {
  await t.test("die Server Action prueft VOR dem Anlegen des Codes", () => {
    const src = lies("lib/actions.ts");
    const funktion = src.slice(src.indexOf("export async function generateLinkCode"));
    const pruefung = funktion.indexOf("kanalVerbindbar");
    const insert = funktion.indexOf("db.insert(linkCodes)");
    assert.ok(pruefung >= 0, "generateLinkCode ruft kanalVerbindbar nicht auf");
    assert.ok(insert >= 0);
    // Der Riegel gehoert VOR den Insert: ein Code, der schon in der Datenbank
    // steht, laesst sich im Messenger einloesen, egal was die Seite anzeigt.
    assert.ok(pruefung < insert, "die Pruefung steht NACH dem Anlegen des Codes");
  });

  await t.test("die Seite /verbindungen nutzt den geteilten Schalter", () => {
    const src = lies("app/verbindungen/page.tsx");
    assert.match(src, /from "@\/lib\/messengerKanaele"/);
    assert.match(src, /kanalVerbindbar/);
    // Kein zweiter, eigener Schalter daneben — sonst laufen sie auseinander.
    assert.doesNotMatch(src, /const WHATSAPP_ABGESCHALTET/);
  });

  await t.test("die Verbindungs-Karte im Chat ebenfalls", () => {
    const src = lies("components/ChatVerbindungen.tsx");
    assert.match(src, /from "@\/lib\/messengerKanaele"/);
    assert.match(src, /kanalVerbindbar/);
  });
});

test("ein BESTEHENDER Zugang bleibt vollstaendig funktionsfaehig", async (t) => {
  await t.test("Versand und Webhook sind unangetastet", () => {
    const src = lies("lib/whatsapp.ts");
    assert.match(src, /export async function sendWhatsAppMessage/);
    assert.match(src, /export async function handleWhatsAppUpdate/);
  });

  await t.test("die Zustellung schickt weiterhin an WhatsApp", () => {
    const src = lies("lib/deliver.ts");
    assert.match(src, /sendWhatsAppMessage/);
    assert.match(src, /whatsappTo/);
  });

  await t.test("die Webhook-Route existiert weiterhin", () => {
    assert.match(lies("app/api/whatsapp/webhook/route.ts"), /handleWhatsAppUpdate/);
  });

  await t.test("und die Karte bleibt sichtbar, solange etwas verbunden ist", () => {
    // Ohne diese Bedingung waere eine verknuepfte Nummer nicht mehr loesbar:
    // die Karte traegt den einzigen "Trennen"-Knopf.
    const src = lies("app/verbindungen/page.tsx");
    const filter = src.slice(src.indexOf("const sichtbareProvider"), src.indexOf("const sichtbareProvider") + 400);
    assert.match(filter, /byProvider\.has\(p\.id\)/);
    const chat = lies("components/ChatVerbindungen.tsx");
    assert.match(chat, /kanalVerbindbar\(p\.id\) \|\| st\(p\.id\)\.verbunden/);
  });
});
