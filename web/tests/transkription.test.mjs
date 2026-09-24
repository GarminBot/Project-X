// Sprachnachrichten (03.09.2026): Formatzuordnung, Register, Request-Bau
// und die Sperren — alles ohne Netz und ohne Datenbank.
//
// Der Kern ist die SPERRE: von den vier Chat-Modellen hoert keines. Ein
// Audio-Teil, der bei DeepSeek, GLM oder Claude landet, endet entweder in
// einem 400 oder — schlimmer — in einer erfundenen Transkription ueber Ton,
// der nie ankam. Dieselbe Fehlerklasse wie die Bild-Sperre
// (tests/multimodalOpenrouter.test.mjs), und dieselbe Bauart: funktional
// geprueft, mit der Zusicherung, dass dabei KEIN Netz laeuft.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

// modellWahl.ts zieht die Datenbank mit — gebraucht wird sie hier nicht
// (pruefeWahl ist rein), aber der Import will die Variablen sehen.
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split("\n")) {
  const i = zeile.indexOf("=");
  if (i < 0) continue;
  const name = zeile.slice(0, i).trim();
  if (!process.env[name]) process.env[name] = zeile.slice(i + 1).trim().replace(/^"|"$/g, "");
}
process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "test-key";
delete process.env.COACH_TRANSKRIPTIONS_MODELL;
// Der Notausgang wuerde die Anbieterliste des Modells ueberstimmen — hier
// soll die LISTE geprueft werden.
delete process.env.OPENROUTER_PROVIDER;

const { audioFormatAus, ohneSprachMarker, SPRACH_MARKER } = await import("../lib/telegramDatei.ts");
const { strukturierterAufruf } = await import("../lib/llm/strukturiert.ts");
const { TRANSKRIPTION, GLM, FLASH, HAIKU, kannAudio, istWaehlbar, MODELLE, modellErlaubt } = await import("../lib/llm/modelle.ts");
const { transkribiere, transkriptionsModell } = await import("../lib/transkription.ts");
const { pruefeWahl } = await import("../lib/llm/modellWahl.ts");
const { PREISE, preisFuer } = await import("../lib/pricing.ts");
const { istSchnellKandidat } = await import("../lib/engines/quickReply.ts");
const { _sicherungZuruecksetzen } = await import("../lib/llm/rueckfall.ts");

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const echtesFetch = globalThis.fetch;
const USER = randomUUID();

const json = (o, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });

/** Eine OpenRouter-Antwort, wie Gemini sie im Live-Test geliefert hat. */
function antwort(text) {
  return json({
    id: "gen-test",
    model: TRANSKRIPTION,
    provider: "Google",
    choices: [{ message: { role: "assistant", content: text }, finish_reason: "stop" }],
    usage: { prompt_tokens: 532, completion_tokens: 42, cost: 0.0001578, prompt_tokens_details: { audio_tokens: 439 } },
  });
}

/**
 * fetch abfangen. `antworten` liefert je Aufruf eine Response (oder eine
 * Funktion, die eine baut); der letzte Eintrag gilt fuer alle weiteren.
 * Zurueck kommen Ergebnis UND die abgeschickten Ruempfe.
 */
async function mitNetz(antworten, arbeit) {
  const aufrufe = [];
  let i = 0;
  globalThis.fetch = async (url, init) => {
    aufrufe.push({ url: String(url), rumpf: init?.body ? JSON.parse(init.body) : null });
    const a = antworten[Math.min(i++, antworten.length - 1)];
    return typeof a === "function" ? a() : a;
  };
  try {
    return { ergebnis: await arbeit(), aufrufe };
  } finally {
    globalThis.fetch = echtesFetch;
  }
}

test("audioFormatAus: die Telegram-Sprachnachricht und die Nebenfaelle", () => {
  // Der Normalfall — exakt so liefert Telegram eine Sprachnachricht.
  assert.deepEqual(audioFormatAus("audio/ogg"), { mime: "audio/ogg", format: "ogg" });
  // Tolerant gegen Parameter und Grossschreibung (wie dokumentArt).
  assert.deepEqual(audioFormatAus("AUDIO/OGG; codecs=opus"), { mime: "audio/ogg", format: "ogg" });
  // Der Dateiname entscheidet, wenn der Mime-Typ fehlt oder nichtssagend ist.
  assert.deepEqual(audioFormatAus(undefined, "memo.opus"), { mime: "audio/ogg", format: "ogg" });
  assert.deepEqual(audioFormatAus("application/octet-stream", "Aufnahme.OGA"), { mime: "audio/ogg", format: "ogg" });
  assert.deepEqual(audioFormatAus("audio/mpeg"), { mime: "audio/mpeg", format: "mp3" });
  assert.deepEqual(audioFormatAus("audio/x-m4a"), { mime: "audio/mp4", format: "m4a" });
  assert.deepEqual(audioFormatAus("audio/mp4", "x.m4a"), { mime: "audio/mp4", format: "m4a" });
  assert.deepEqual(audioFormatAus("audio/aac"), { mime: "audio/aac", format: "aac" });
  assert.deepEqual(audioFormatAus("audio/x-wav"), { mime: "audio/wav", format: "wav" });
  assert.deepEqual(audioFormatAus("audio/flac"), { mime: "audio/flac", format: "flac" });
  assert.deepEqual(audioFormatAus("audio/x-aiff", "a.aif"), { mime: "audio/aiff", format: "aiff" });
  // Kein Audio: MIDI, ein Video, gar nichts.
  assert.equal(audioFormatAus("audio/midi", "song.mid"), null);
  assert.equal(audioFormatAus("video/mp4", "clip.mp4"), null);
  assert.equal(audioFormatAus(undefined), null);
});

test("der Marker: die Schnellantwort sieht durch ihn hindurch", () => {
  assert.equal(ohneSprachMarker(`${SPRACH_MARKER}8`), "8");
  assert.equal(ohneSprachMarker("kein Marker"), "kein Marker");
  // Ein gesprochenes "acht" auf die Empfindens-Frage ist ein RPE-Kandidat.
  assert.equal(istSchnellKandidat(`${SPRACH_MARKER}8`), true);
  assert.equal(istSchnellKandidat(`${SPRACH_MARKER}danke`), true);
  // Eine echte Frage geht weiterhin ans Modell.
  assert.equal(istSchnellKandidat(`${SPRACH_MARKER}wie soll ich morgen laufen?`), false);
});

test("Register: genau ein Modell hoert, und es ist nicht als Chat-Modell waehlbar", () => {
  assert.equal(kannAudio(TRANSKRIPTION), true);
  for (const m of [GLM, FLASH, HAIKU]) assert.equal(kannAudio(m), false, `${m} darf nicht als hoerend gelten`);
  assert.equal(MODELLE.filter((m) => m.audio).length, 1);
  assert.equal(istWaehlbar(TRANSKRIPTION), false);
  assert.equal(istWaehlbar(GLM), true);
  assert.equal(modellErlaubt(TRANSKRIPTION, { fremdErlaubt: true }).ok, true);
  // Die Modellwahl auf /admin lehnt es ab — speicherbar waere sonst eine
  // Einstellung, die weder Werkzeuge noch Preis je fuer den Chat geprueft hat.
  const w = pruefeWahl({ chat: TRANSKRIPTION });
  assert.equal(w.ok, false);
  assert.match(w.fehler, /Transkription/);
  assert.equal(pruefeWahl({ chat: GLM }).ok, true);
  assert.match(lies("../app/admin/technik/page.tsx"), /m\.waehlbar !== false/, "die Auswahl auf /admin muss es ausblenden");
  // Umgebungs-Override: nur ein bekanntes, hoerendes Modell darf greifen.
  assert.equal(transkriptionsModell(), TRANSKRIPTION);
  process.env.COACH_TRANSKRIPTIONS_MODELL = GLM;
  assert.equal(transkriptionsModell(), TRANSKRIPTION, "GLM hoert nicht — Rueckfall auf die Vorgabe");
  process.env.COACH_TRANSKRIPTIONS_MODELL = "irgendwas/erfunden";
  assert.equal(transkriptionsModell(), TRANSKRIPTION);
  delete process.env.COACH_TRANSKRIPTIONS_MODELL;
});

test("Preis: der Eintrag existiert und rechnet mit dem Audio-Satz statt dem Notfallsatz", () => {
  assert.ok(PREISE[TRANSKRIPTION], "ohne Eintrag greift der Opus-Notfallsatz und der Budget-Waechter drosselt");
  const p = preisFuer(TRANSKRIPTION);
  assert.equal(p.ein, 0.3);
  assert.equal(p.aus, 0.4);
});

test("der Request traegt den input_audio-Teil in OpenAIs Form, EU-Anbieter zuerst, ohne Denken", async () => {
  const { aufrufe, ergebnis } = await mitNetz([antwort("Ich bin gelaufen.")], () =>
    strukturierterAufruf({
      label: "test-audio",
      model: TRANSKRIPTION,
      maxTokens: 100,
      system: "Transkribiere.",
      inhalt: [
        { art: "audio", format: "ogg", base64: "T2dnUw==" },
        { art: "text", text: "Los." },
      ],
    }),
  );
  assert.equal(ergebnis.text, "Ich bin gelaufen.");
  assert.equal(aufrufe.length, 1);
  assert.match(aufrufe[0].url, /openrouter\.ai/);
  const r = aufrufe[0].rumpf;
  assert.equal(r.model, TRANSKRIPTION);
  const user = r.messages.find((m) => m.role === "user");
  assert.deepEqual(user.content[0], { type: "input_audio", input_audio: { data: "T2dnUw==", format: "ogg" } });
  assert.deepEqual(user.content[1], { type: "text", text: "Los." });
  assert.equal(r.provider.only[0], "google-vertex/eu", "die Sprachaufnahme geht zuerst nach Europa");
  assert.equal(r.provider.data_collection, "deny");
  assert.deepEqual(r.reasoning, { enabled: false });
  assert.ok(!r.plugins || r.plugins.length === 0, "kein file-parser ohne Dokument");
});

test("SPERRE: kein Modell ohne Gehoer bekommt Audio — und es laeuft dabei kein Netz", async () => {
  for (const m of [FLASH, GLM, HAIKU]) {
    const { aufrufe } = await mitNetz([antwort("x")], async () => {
      await assert.rejects(
        strukturierterAufruf({
          label: "test-sperre",
          model: m,
          maxTokens: 50,
          system: "s",
          inhalt: [{ art: "audio", format: "ogg", base64: "AA==" }],
        }),
        /kein Audio/,
      );
    });
    assert.equal(aufrufe.length, 0, `${m}: der Wurf muss VOR dem Netz kommen`);
  }
});

test("transkribiere: saeubert, erkennt Leere, kreuzt nie auf ein taubes Modell", async (t) => {
  const audio = { base64: "T2dnUw==", format: "ogg", dauerSek: 12 };

  await t.test("Anfuehrungszeichen und Rahmen-Whitespace fliegen raus", async () => {
    const { ergebnis } = await mitNetz([antwort('  „Ich bin heute 45 Minuten gelaufen, das heißt locker.“  ')], () =>
      transkribiere(USER, audio),
    );
    assert.equal(ergebnis.ok, true);
    // ß -> ss: das Modell hielt sich im Live-Test nicht an die Schweizer Vorgabe.
    assert.equal(ergebnis.text, "Ich bin heute 45 Minuten gelaufen, das heisst locker.");
  });

  await t.test("[unverstaendlich] und leerer Text heissen 'leer'", async () => {
    for (const roh of ["[unverstaendlich]", "[Unverständlich]", "   ", ""]) {
      const { ergebnis } = await mitNetz([antwort(roh)], () => transkribiere(USER, audio));
      assert.equal(ergebnis.ok, false, JSON.stringify(roh));
      assert.equal(ergebnis.grund, "leer");
    }
  });

  await t.test("Anbieterfehler -> 'fehler', und KEIN Kreuz-Rueckfall auf GLM", async () => {
    _sicherungZuruecksetzen();
    try {
      const { ergebnis, aufrufe } = await mitNetz([() => new Response("kaputt", { status: 500 })], () =>
        transkribiere(USER, audio),
      );
      assert.equal(ergebnis.ok, false);
      assert.equal(ergebnis.grund, "fehler");
      // Der zweite Aufruf waere GLM gewesen — ohne Ton. Das Gegenmodell hoert
      // nicht, also gibt es keinen Gegenversuch: genau EIN Request.
      assert.equal(aufrufe.length, 1);
    } finally {
      _sicherungZuruecksetzen();
    }
  });

  await t.test("OpenRouter nicht scharf -> 'nicht-verfuegbar', ohne Netz", async () => {
    process.env.ENABLE_OPENROUTER = "0";
    try {
      const { ergebnis, aufrufe } = await mitNetz([antwort("x")], () => transkribiere(USER, audio));
      assert.equal(ergebnis.ok, false);
      assert.equal(ergebnis.grund, "nicht-verfuegbar");
      assert.equal(aufrufe.length, 0);
    } finally {
      process.env.ENABLE_OPENROUTER = "1";
    }
  });
});
