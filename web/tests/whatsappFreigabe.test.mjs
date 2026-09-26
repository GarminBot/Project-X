// Wer WhatsApp verknuepfen darf — EINE Regel an allen drei Wegen (26.09.2026).
//
// Vom 31.08. bis 26.09.2026 war WhatsApp hart abgeschaltet
// (tests/whatsappAus.test.mjs, jetzt ersetzt). Jetzt entscheidet die
// Einrichtung (lib/messengerKanaele.ts): ohne Zugangsdaten niemand, mit
// Zugangsdaten die Admins (zum Testen), mit WHATSAPP_FREIGEGEBEN=1 alle.
//
// Drei Stellen legen eine Verknuepfung an: die Zeile im Coach-Chat, die
// Verbindungs-Karte im Chat ([[verbinden]]) und die Server Action
// generateLinkCode. Die Action ist der Riegel; die beiden Oberflaechen zeigen
// nur, was der Server ihnen sagt. Und ein BESTEHENDER Zugang bleibt in jedem
// Fall sichtbar und trennbar.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const { kanalVerbindbar, whatsappKonfiguriert, whatsappSendebereit } = await import("../lib/messengerKanaele.ts");

const NAMEN = ["WHATSAPP_TOKEN", "WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_APP_SECRET", "WHATSAPP_FREIGEGEBEN"];
function mitUmgebung(werte, f) {
  const vorher = Object.fromEntries(NAMEN.map((n) => [n, process.env[n]]));
  for (const n of NAMEN) delete process.env[n];
  Object.assign(process.env, werte);
  try {
    return f();
  } finally {
    for (const n of NAMEN) {
      if (vorher[n] === undefined) delete process.env[n];
      else process.env[n] = vorher[n];
    }
  }
}
const EINGERICHTET = { WHATSAPP_TOKEN: "EAAx", WHATSAPP_PHONE_NUMBER_ID: "123", WHATSAPP_APP_SECRET: "a".repeat(32) };

test("die Regel: Telegram immer; WhatsApp nur eingerichtet — erst fuer Admins, mit Freigabe fuer alle", () => {
  mitUmgebung({}, () => {
    assert.equal(kanalVerbindbar("telegram"), true);
    assert.equal(kanalVerbindbar("whatsapp"), false);
    assert.equal(kanalVerbindbar("whatsapp", { admin: true }), false, "ohne Zugangsdaten auch fuer Admins nicht");
  });
  mitUmgebung(EINGERICHTET, () => {
    assert.equal(kanalVerbindbar("whatsapp"), false, "eingerichtet, aber noch nicht freigegeben");
    assert.equal(kanalVerbindbar("whatsapp", { admin: true }), true, "Admins duerfen testen");
  });
  mitUmgebung({ ...EINGERICHTET, WHATSAPP_FREIGEGEBEN: "1" }, () => {
    assert.equal(kanalVerbindbar("whatsapp"), true);
  });
  mitUmgebung({ ...EINGERICHTET, WHATSAPP_FREIGEGEBEN: "ja" }, () => {
    assert.equal(kanalVerbindbar("whatsapp"), false, 'nur "1" schaltet frei');
  });
});

test("ohne App-Geheimcode ist WhatsApp nicht eingerichtet — der Webhook wiese jedes LINK ab", () => {
  mitUmgebung({ WHATSAPP_TOKEN: "EAAx", WHATSAPP_PHONE_NUMBER_ID: "123", WHATSAPP_FREIGEGEBEN: "1" }, () => {
    assert.equal(whatsappSendebereit(), true, "senden ginge");
    assert.equal(whatsappKonfiguriert(), false);
    assert.equal(kanalVerbindbar("whatsapp"), false);
  });
  mitUmgebung({ ...EINGERICHTET, WHATSAPP_TOKEN: "   " }, () => {
    assert.equal(whatsappSendebereit(), false, "ein leerer Wert zaehlt nicht");
  });
});

test("alle drei Wege haengen an derselben Regel", async (t) => {
  await t.test("die Server Action prueft VOR dem Anlegen des Codes — mit der Admin-Rolle", () => {
    const src = lies("lib/actions.ts");
    const funktion = src.slice(src.indexOf("export async function generateLinkCode"));
    const pruefung = funktion.indexOf("kanalVerbindbar(channel, { admin })");
    const insert = funktion.indexOf("db.insert(linkCodes)");
    assert.ok(pruefung >= 0, "generateLinkCode ruft kanalVerbindbar nicht mit der Rolle auf");
    assert.ok(insert >= 0);
    // Ein Code, der schon in der Datenbank steht, laesst sich im Messenger einloesen.
    assert.ok(pruefung < insert, "die Pruefung steht NACH dem Anlegen des Codes");
    assert.match(funktion.slice(0, pruefung), /await istAdmin\(\)/);
  });

  await t.test("die Seite rechnet fuer Panel und Karte mit derselben Regel", () => {
    const seite = lies("app/coach/page.tsx");
    assert.match(seite, /from "@\/lib\/messengerKanaele"/);
    assert.match(seite, /status\.whatsapp = \{ \.\.\.status\.whatsapp, verbindbar: kanalVerbindbar\("whatsapp", \{ admin \}\) \}/);
    assert.match(seite, /verbindbar: id === "telegram" \? true : kanalVerbindbar\("whatsapp", \{ admin \}\)/);
    assert.match(lies("lib/verbindungsStatus.ts"), /verbindbar: kanalVerbindbar\("whatsapp", opts\)/);
  });

  await t.test("die Oberflaechen haben keine eigene Regel — die Karte laeuft im Browser und kennt die Umgebung nicht", () => {
    for (const datei of ["components/ChatVerbindungen.tsx", "components/coach/CoachEinstellungen.tsx"]) {
      const src = lies(datei);
      assert.doesNotMatch(src, /process\.env/, `${datei} liest die Umgebung selbst`);
      assert.doesNotMatch(src, /WHATSAPP_VERBINDEN_AUS|WHATSAPP_FREIGEGEBEN/, `${datei} hat einen eigenen Schalter`);
    }
    assert.match(lies("components/ChatVerbindungen.tsx"), /verbindbar === false/);
    assert.match(lies("components/coach/CoachEinstellungen.tsx"), /whatsapp\.verbindbar/);
    // /verbindungen kennt keine Messenger — sonst gaebe es einen vierten Weg.
    const verbindungen = lies("app/verbindungen/page.tsx");
    assert.doesNotMatch(verbindungen, /generateLinkCode/);
    assert.doesNotMatch(verbindungen, /"whatsapp"/);
  });
});

test("ein BESTEHENDER Zugang bleibt sichtbar und trennbar, auch ohne Freigabe", () => {
  const panel = lies("components/coach/CoachEinstellungen.tsx");
  assert.match(panel, /whatsapp\.seit != null \|\| whatsapp\.verbindbar === true/);
  assert.match(panel, /disconnectProviderAction\.bind\(null, "whatsapp"\)/);
  assert.match(lies("components/ChatVerbindungen.tsx"), /st\(p\.id\)\.verbindbar !== false \|\| st\(p\.id\)\.verbunden/);
  // Und die Zustellung an eine bestehende Nummer haengt NICHT an der Freigabe.
  const deliver = lies("lib/deliver.ts");
  assert.match(deliver, /whatsappSendebereit\(\)/);
  assert.doesNotMatch(deliver, /kanalVerbindbar|whatsappFuerAlle/);
});
