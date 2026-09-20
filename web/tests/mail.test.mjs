// Der Mailversand: Verhalten gegen einen gestubbten Resend-Endpunkt.
//
// Geprueft wird, was der Rest des Projekts von diesem Modul VORAUSSETZT:
// dass es nie wirft, dass es bei einem Eingabefehler nicht sinnlos wiederholt,
// und dass die zwei Links an einer Stelle entstehen.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const WURZEL = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");

process.env.APP_URL = "https://sniixx.example";
const mail = await import("../lib/mail.ts");

const echtesFetch = globalThis.fetch;
let aufrufe = [];

beforeEach(() => {
  aufrufe = [];
  process.env.RESEND_API_KEY = "re_test";
  process.env.MAIL_ABSENDER = "Sniixx <coach@sniixx.example>";
});
afterEach(() => {
  globalThis.fetch = echtesFetch;
});

function antworte(...folge) {
  let i = 0;
  globalThis.fetch = async (url, opt) => {
    aufrufe.push({ url: String(url), body: JSON.parse(opt.body), headers: opt.headers });
    const a = folge[Math.min(i++, folge.length - 1)];
    if (a instanceof Error) throw a;
    return new Response(JSON.stringify(a.body ?? {}), { status: a.status, headers: { "content-type": "application/json" } });
  };
}

test("ohne Schluessel wird gar nicht erst gesendet — und es wirft nicht", async () => {
  delete process.env.RESEND_API_KEY;
  assert.equal(mail.mailVersandKonfiguriert(), false);
  globalThis.fetch = async () => {
    throw new Error("darf nicht aufgerufen werden");
  };
  const r = await mail.sendeMail({ an: "a@b.test", betreff: "x", text: "y" });
  assert.equal(r.ok, false);
  assert.match(r.fehler, /RESEND_API_KEY/);
});

test("Erfolg: ein Aufruf, richtiger Endpunkt, Bearer, from/to/subject/text", async () => {
  antworte({ status: 200, body: { id: "abc-123" } });
  const r = await mail.sendeMail({ an: " Athlet@Example.test ", betreff: "Betreff", text: "Inhalt" });
  assert.equal(r.ok, true);
  assert.equal(r.id, "abc-123");
  assert.equal(aufrufe.length, 1);
  assert.equal(aufrufe[0].url, "https://api.resend.com/emails");
  assert.equal(aufrufe[0].headers.authorization, "Bearer re_test");
  assert.deepEqual(aufrufe[0].body.to, ["Athlet@Example.test"]);
  assert.equal(aufrufe[0].body.from, "Sniixx <coach@sniixx.example>");
  assert.equal(aufrufe[0].body.subject, "Betreff");
  assert.equal(aufrufe[0].body.text, "Inhalt");
});

test("eine Antwort geht an ein Postfach, das jemand liest — nicht an den Absender", async () => {
  antworte({ status: 200, body: { id: "x" } });
  await mail.sendeMail({ an: "a@b.test", betreff: "B", text: "T" });
  assert.equal(aufrufe[0].body.reply_to, "info@sniixx.com", "kein Reply-To: eine Antwort landet beim Versand-Postfach");

  // Umstellbar ohne Deploy — die Adresse kann wechseln.
  process.env.MAIL_ANTWORT_AN = "hallo@sniixx.example";
  antworte({ status: 200, body: { id: "y" } });
  await mail.sendeMail({ an: "a@b.test", betreff: "B", text: "T" });
  assert.equal(aufrufe[1].body.reply_to, "hallo@sniixx.example");
  delete process.env.MAIL_ANTWORT_AN;
});

test("beide Fassungen gehen raus — HTML und Text im selben Request", async () => {
  antworte({ status: 200, body: { id: "x" } });
  await mail.sendeMail({ an: "a@b.test", ...mail.bestaetigungsMail("Lena", "https://x.test/l") });
  assert.ok(aufrufe[0].body.html?.includes("<!doctype html>"), "die HTML-Fassung fehlt im Request");
  assert.ok(aufrufe[0].body.text?.includes("https://x.test/l"), "die Textfassung fehlt im Request");
});

test("ein 422 wird NICHT wiederholt — eine Wiederholung aendert an einem Eingabefehler nichts", async () => {
  antworte({ status: 422, body: { message: "Invalid from" } });
  const r = await mail.sendeMail({ an: "a@b.test", betreff: "x", text: "y" });
  assert.equal(r.ok, false);
  assert.equal(aufrufe.length, 1, "genau ein Versuch");
  assert.match(r.fehler, /422/);
});

test("ein 429 wird wiederholt und kann noch gelingen", async () => {
  antworte({ status: 429 }, { status: 200, body: { id: "spaeter" } });
  const r = await mail.sendeMail({ an: "a@b.test", betreff: "x", text: "y" });
  assert.equal(r.ok, true);
  assert.equal(r.id, "spaeter");
  assert.equal(aufrufe.length, 2);
});

test("ein Netzfehler wird wiederholt und endet nach drei Versuchen mit ok:false — nie mit einem Wurf", async () => {
  antworte(new Error("ECONNRESET"));
  const r = await mail.sendeMail({ an: "a@b.test", betreff: "x", text: "y" });
  assert.equal(r.ok, false);
  assert.equal(aufrufe.length, 3);
  assert.match(r.fehler, /ECONNRESET/);
});

test("eine kaputte Empfaengeradresse geht gar nicht erst raus", async () => {
  globalThis.fetch = async () => {
    throw new Error("darf nicht aufgerufen werden");
  };
  const r = await mail.sendeMail({ an: "keine-adresse", betreff: "x", text: "y" });
  assert.equal(r.ok, false);
});

test("die Links entstehen an EINER Stelle und tragen den Token kodiert", () => {
  const t = "ab+cd/ef=";
  assert.equal(mail.bestaetigungsLink(t), "https://sniixx.example/api/auth/bestaetigen?token=ab%2Bcd%2Fef%3D");
  assert.equal(mail.resetLink(t), "https://sniixx.example/passwort-neu?token=ab%2Bcd%2Fef%3D");
});

test("Waechter: den Bestaetigungs-Link baut niemand ein zweites Mal selbst", () => {
  // Zwei Stellen, die Pfad und Parametername kennen, laufen frueher oder
  // spaeter auseinander — und der Fehler faellt erst auf, wenn ein Athlet auf
  // einen toten Link klickt.
  for (const datei of ["app/api/auth/signup/route.ts", "app/api/auth/passwort-vergessen/route.ts"]) {
    const src = readFileSync(join(WURZEL, datei), "utf8");
    assert.doesNotMatch(src, /\/api\/auth\/bestaetigen\?token=/, `${datei}: baut den Link selbst statt bestaetigungsLink() zu nehmen`);
    assert.doesNotMatch(src, /\/passwort-neu\?token=/, `${datei}: baut den Reset-Link selbst statt resetLink() zu nehmen`);
  }
});

test("die drei Mailtexte nennen, was der Empfaenger wissen muss", () => {
  const b = mail.bestaetigungsMail("Fynn", "https://x.test/l");
  assert.match(b.text, /Fynn/);
  assert.match(b.text, /https:\/\/x\.test\/l/);
  // Wer die Mail nicht angefordert hat, muss lesen, dass nichts passiert.
  assert.match(b.text, /nicht registriert/i);

  const r = mail.resetMail("Fynn", "https://x.test/r", 60);
  assert.match(r.text, /60 Minuten/);
  assert.match(r.text, /bisheriges Passwort gilt weiter/i);

  const e = mail.einladungsMail("ABC12345", "Fynn");
  assert.match(e.text, /ABC12345/);
  assert.match(e.text, /https:\/\/sniixx\.example\/login/);
});
