// Was WIRKLICH ueber die Leitung geht.
//
// Der Modul-Test (textFormat.test.mjs) prueft die Uebersetzung. Hier geht es
// um die Stufe darueber: die beiden echten Ausgaenge — lib/telegram.ts
// sendMessage() und lib/whatsapp.ts sendWhatsAppMessage() — mit abgefangenem
// fetch. Geprueft wird der abgeschickte Rumpf, nicht ein Zwischenergebnis.
//
// DER WICHTIGSTE FALL IST DER RUECKFALL. Eine von Telegram abgelehnte
// Nachricht kommt GAR NICHT an; genau diese Fehlerklasse (stiller
// Totalausfall) ist der Grund, warum hier HTML statt MarkdownV2 steht. Der
// Test beweist, dass ein abgelehnter formatierter Versand in einem
// unformatierten endet — und nicht in Schweigen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Die Transport-Module ziehen ueber chatbot.ts die Datenbank mit. Gebraucht
// wird sie hier nicht (fetch ist abgefangen), aber der Import will die
// Variablen sehen.
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split("\n")) {
  const i = zeile.indexOf("=");
  if (i < 0) continue;
  const name = zeile.slice(0, i).trim();
  if (!process.env[name]) process.env[name] = zeile.slice(i + 1).trim().replace(/^"|"$/g, "");
}
process.env.TELEGRAM_BOT_TOKEN = "test-token";
process.env.WHATSAPP_TOKEN = "test-token";
process.env.WHATSAPP_PHONE_NUMBER_ID = "12345";

const { sendMessage } = await import("../lib/telegram.ts");
const { sendWhatsAppMessage } = await import("../lib/whatsapp.ts");

const echtesFetch = globalThis.fetch;

/**
 * Faengt jeden Versand ab und liefert die abgeschickten Rumpf-Objekte.
 * `ablehnen` simuliert Telegrams 400 auf einen formatierten Versand.
 */
async function fange(arbeit, { ablehnen = () => false } = {}) {
  const gesendet = [];
  globalThis.fetch = async (url, init) => {
    const rumpf = init?.body ? JSON.parse(init.body) : {};
    gesendet.push({ url: String(url), rumpf });
    if (ablehnen(rumpf)) {
      return new Response(JSON.stringify({ ok: false, description: "can't parse entities" }), {
        status: 400,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ ok: true, result: {} }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
  try {
    await arbeit();
  } finally {
    globalThis.fetch = echtesFetch;
  }
  return gesendet;
}

test("Telegram bekommt HTML mit parse_mode", async (t) => {
  await t.test("die Auszeichnung wird uebersetzt", async () => {
    const gesendet = await fange(() => sendMessage(42, "Stark! **8.4 km** in __45 Min__."));
    assert.equal(gesendet.length, 1);
    assert.equal(gesendet[0].rumpf.parse_mode, "HTML");
    assert.equal(gesendet[0].rumpf.text, "Stark! <b>8.4 km</b> in <i>45 Min</i>.");
    assert.equal(gesendet[0].rumpf.chat_id, 42);
  });

  await t.test("Steuermarker fliegen weiterhin raus — die Antworten werden Knoepfe (25.09.2026)", async () => {
    // Die Marker werden VOR der Uebersetzung aufgeloest — sonst stuende
    // "[[antworten: …]]" woertlich in der Nachricht. Seit Etappe 2 des
    // Telegram-Menues stehen die Antworten nicht mehr als Zeile «Laufen · Rad»
    // im Text, sondern als Knoepfe darunter.
    const gesendet = await fange(() => sendMessage(42, "Welche Sportart?\n[[antworten: Laufen | Rad]]"));
    assert.equal(gesendet.length, 1);
    assert.equal(gesendet[0].rumpf.text, "Welche Sportart?");
    assert.deepEqual(gesendet[0].rumpf.reply_markup, {
      inline_keyboard: [[{ text: "Laufen", callback_data: "a:0" }, { text: "Rad", callback_data: "a:1" }]],
    });
  });

  await t.test("RUECKFALL bei 400 auf die Knoepfe: die Nachricht kommt ohne, die Antworten ausgeschrieben", async () => {
    const gesendet = await fange(() => sendMessage(42, "Welche **Sportart**?\n[[antworten: Laufen | Rad]]"), {
      ablehnen: (r) => Boolean(r.reply_markup),
    });
    assert.equal(gesendet.length, 3, "formatiert mit Knoepfen, unformatiert mit Knoepfen, dann ohne");
    assert.equal(gesendet[2].rumpf.reply_markup, undefined);
    assert.equal(gesendet[2].rumpf.text, "Welche Sportart?\n\nLaufen · Rad");
  });

  await t.test("die Knoepfe haengen am LETZTEN Stueck einer langen Nachricht", async () => {
    const lang = `${"Ein langer Absatz über das Training. ".repeat(120)}\n\nPasst dir das?\n[[antworten: Ja | Nein]]`;
    const gesendet = await fange(() => sendMessage(42, lang));
    assert.ok(gesendet.length >= 2, "die Nachricht wird geteilt");
    assert.ok(gesendet.slice(0, -1).every((g) => g.rumpf.reply_markup === undefined));
    assert.deepEqual(gesendet.at(-1).rumpf.reply_markup.inline_keyboard.flat().map((k) => k.text), ["Ja", "Nein"]);
  });

  await t.test("RUECKFALL bei 400: lehnt Telegram das Markup ab, geht der Text unformatiert raus", async () => {
    const gesendet = await fange(() => sendMessage(42, "Heute **90 Min** locker"), {
      ablehnen: (r) => r.parse_mode === "HTML",
    });
    assert.equal(gesendet.length, 2, "erwartet: ein abgelehnter und ein unformatierter Versuch");
    assert.equal(gesendet[1].rumpf.parse_mode, undefined);
    assert.equal(gesendet[1].rumpf.text, "Heute 90 Min locker");
  });

  await t.test("KEIN Rueckfall bei Zeitueberschreitung — sonst kommt die Nachricht doppelt", async () => {
    // Bei einem Netzabbruch wissen wir NICHT, ob Telegram sie schon zugestellt
    // hat. Ein zweiter Versuch schickt sie dann ein zweites Mal; genau das
    // wurde am echten Code reproduziert (einmal formatiert, einmal nicht).
    const gesendet = [];
    globalThis.fetch = async (url, init) => {
      gesendet.push(JSON.parse(init.body));
      throw new Error("AnbieterTimeoutError: Zeit abgelaufen");
    };
    try {
      await assert.rejects(() => sendMessage(42, "Heute **90 Min** locker"));
    } finally {
      globalThis.fetch = echtesFetch;
    }
    assert.equal(gesendet.length, 1, "es darf GENAU EIN Versand versucht werden");
  });

  await t.test("KEIN Rueckfall bei 429 — das verdoppelt nur die Last gegen eine Sperre", async () => {
    const gesendet = [];
    globalThis.fetch = async (url, init) => {
      gesendet.push(JSON.parse(init.body));
      return new Response(JSON.stringify({ ok: false, description: "Too Many Requests", parameters: { retry_after: 30 } }), {
        status: 429,
        headers: { "content-type": "application/json" },
      });
    };
    try {
      await assert.rejects(() => sendMessage(42, "Heute **90 Min** locker"));
    } finally {
      globalThis.fetch = echtesFetch;
    }
    assert.equal(gesendet.length, 1);
  });

  await t.test("scheitert AUCH der Rueckfall, wirft es weiter — kein stilles Schlucken", async () => {
    // zustellen() in lib/deliver.ts wiederholt daraufhin. Ein verschluckter
    // Fehler waere hier das Schlimmste: die Nachricht gilt als zugestellt.
    await assert.rejects(
      () => fange(() => sendMessage(42, "**egal**"), { ablehnen: () => true }),
      /Telegram sendMessage/,
    );
  });

  await t.test("ohne Auszeichnung genau EIN Request, ohne parse_mode", async () => {
    // Waere hier nichts zu uebersetzen, koennte ein Rueckfall nur dasselbe
    // nochmal schicken — also gleich schlicht senden.
    const gesendet = await fange(() => sendMessage(42, "Kurzer Satz ohne alles."));
    assert.equal(gesendet.length, 1);
    assert.equal(gesendet[0].rumpf.parse_mode, undefined);
  });

  await t.test("ein leerer Text schickt GAR NICHTS", async () => {
    // Frueher lief die Zeichen-Schleife fuer einen leeren Text nicht an. Mit
    // der Stueckelung waere daraus ein sicherer 400 geworden — und mit dem
    // Rueckfall zwei.
    const gesendet = await fange(() => sendMessage(42, "   \n  "));
    assert.equal(gesendet.length, 0);
  });

  await t.test("ein langer Text wird geteilt, und jedes Stueck ist fuer sich gueltiges HTML", async () => {
    const lang = Array.from({ length: 300 }, (_, i) => `Zeile ${i} mit **Zahl ${i}** dahinter`).join("\n");
    const gesendet = await fange(() => sendMessage(42, lang));
    assert.ok(gesendet.length > 1, "erwartet mehrere Nachrichten");
    for (const g of gesendet) {
      assert.equal(g.rumpf.parse_mode, "HTML", "jedes Stueck geht formatiert raus");
      assert.ok(g.rumpf.text.length <= 4096, `Telegram-Grenze verletzt: ${g.rumpf.text.length}`);
      // Der eigentliche Punkt: kein Stueck endet mit einem halben Tag.
      const auf = (g.rumpf.text.match(/<b>/g) ?? []).length;
      const zu = (g.rumpf.text.match(/<\/b>/g) ?? []).length;
      assert.equal(auf, zu, "unbalanciertes Markup wuerde Telegram komplett ablehnen");
    }
    // Und nichts geht verloren.
    const klartext = gesendet.map((g) => g.rumpf.text.replace(/<\/?b>/g, "")).join("");
    assert.equal(klartext, lang.replace(/\*\*/g, ""));
  });
});

test("WhatsApp bekommt je ein Zeichen", async (t) => {
  await t.test("die Auszeichnung wird uebersetzt", async () => {
    const gesendet = await fange(() => sendWhatsAppMessage("41791234567", "Stark! **8.4 km** in __45 Min__."));
    assert.equal(gesendet.length, 1);
    assert.equal(gesendet[0].rumpf.text.body, "Stark! *8.4 km* in _45 Min_.");
    assert.equal(gesendet[0].rumpf.to, "41791234567");
  });

  await t.test("ein langer Text wird geteilt statt abgeschnitten", async () => {
    // Frueher: text.slice(0, 4096) — alles darueber verschwand kommentarlos.
    const lang = Array.from({ length: 400 }, (_, i) => `Zeile ${i} mit etwas Text`).join("\n");
    const gesendet = await fange(() => sendWhatsAppMessage("4179", lang));
    assert.ok(gesendet.length > 1);
    assert.equal(gesendet.map((g) => g.rumpf.text.body).join(""), lang);
  });
});

test("REGRESSION: eine Nachricht ohne Auszeichnung geht unveraendert raus", async (t) => {
  const nachricht = "Guten Morgen! 7.4 h Schlaf, Ruhepuls 45 bpm. Heute Longrun, 90 Min in Zone 2.";
  await t.test("Telegram", async () => {
    const gesendet = await fange(() => sendMessage(42, nachricht));
    assert.equal(gesendet[0].rumpf.text, nachricht);
  });
  await t.test("WhatsApp", async () => {
    const gesendet = await fange(() => sendWhatsAppMessage("4179", nachricht));
    assert.equal(gesendet[0].rumpf.text.body, nachricht);
  });
});
