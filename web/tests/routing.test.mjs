// Auflösungsreihenfolge und Bild-Sperre — die zwei Regeln, an denen sich
// entscheidet, WELCHES Modell einen Request bedient.
import { test } from "node:test";
import assert from "node:assert/strict";
import { route, ALLE_TASK_TYPEN } from "../lib/modelRouting.ts";

process.env.ENABLE_OPENROUTER = "1";

// Seit dem 25.10.2026 V4.1 Flash (vorher "deepseek/deepseek-v4-flash-0731").
const FLASH = "deepseek/deepseek-v4.1-flash-1017";
const PRO = "deepseek/deepseek-v4-pro-0813";
const HAIKU = "claude-haiku-4-5";
const SONNET = "claude-sonnet-5";
const GLM = "z-ai/glm-5.3-flash";
const MINIMAX = "minimax/minimax-m4";
const MISTRAL = "mistralai/mistral-5-flash";
const PLAN_1214 = "deepseek/deepseek-v4.1-flash-1214";

test("Auflösungsreihenfolge: Athlet vor global vor Code", async (t) => {
  await t.test("ohne Einstellung gilt die Code-Vorgabe", () => {
    const e = route("chat").entscheidung;
    assert.equal(e.herkunft, "code_default");
    assert.equal(e.modelKey, HAIKU);
  });

  await t.test("globale Vorgabe schlägt den Code", () => {
    const e = route("chat", undefined, { wahl: { chat: FLASH }, wahlHerkunft: { chat: "global_default" }, fremdErlaubt: true }).entscheidung;
    assert.equal(e.herkunft, "global_default");
    assert.equal(e.modelKey, FLASH);
  });

  await t.test("Athleten-Wahl schlägt die globale", () => {
    const e = route("chat", undefined, { wahl: { chat: PRO }, wahlHerkunft: { chat: "user_override" }, fremdErlaubt: true }).entscheidung;
    assert.equal(e.herkunft, "user_override");
    assert.equal(e.modelKey, PRO);
  });

  await t.test("der Anbieter wird aus der Kennung abgeleitet, nicht gesetzt", () => {
    assert.equal(route("chat", undefined, { wahl: { chat: PRO }, fremdErlaubt: true }).entscheidung.provider, "openrouter");
    assert.equal(route("chat").entscheidung.provider, "anthropic");
  });
});

test("Bild-Sperre schlägt JEDE Einstellung", async (t) => {
  const r = route("vision", undefined, { wahl: { bild: FLASH }, wahlHerkunft: { bild: "user_override" }, fremdErlaubt: true });

  await t.test("ein Modell ohne Bildverständnis kommt nicht durch", () => {
    assert.notEqual(r.entscheidung.modelKey, FLASH);
  });

  await t.test("und es wird als Sperre protokolliert, nicht als Vorgabe", () => {
    assert.equal(r.entscheidung.herkunft, "capability_lock");
  });

  await t.test("die verworfene Einstellung wird benannt — sonst sieht sie aus wie keine", () => {
    assert.equal(r.entscheidung.verworfen?.modelKey, FLASH);
    assert.match(r.entscheidung.verworfen?.grund ?? "", /Bilder/i);
  });

  await t.test("ein bildfähiges Modell geht durch", () => {
    const ok = route("vision", undefined, { wahl: { bild: HAIKU }, wahlHerkunft: { bild: "user_override" } }).entscheidung;
    assert.equal(ok.modelKey, HAIKU);
    assert.equal(ok.herkunft, "user_override");
  });
});

// Diese Gruppe fehlte, und genau dort ist der Fehler durchgerutscht: die
// Bild-Sperre wurde nur OHNE Budget geprueft. Der vision-Zweig hing aber an
// `&& sonnetErlaubt` und wurde ab 80 % uebersprungen — die Anfrage landete
// dann im Chat-Zweig, wo es keine Bildpruefung gibt. Ein Foto ging damit an
// ein Modell ohne Bildverstaendnis, und der Athlet bekam keine Fehlermeldung,
// sondern eine erfundene Antwort ueber ein Bild, das nie ankam.
//
// Die Faelle laufen deshalb mit und ohne Budget-Lage. Die Budgetstufen selbst
// gibt es seit dem 07.09.2026 nicht mehr (nur noch harte Notbremsen in
// lib/budget.ts, die VOR dem Routing stoppen) — fuer Bilder muss das Routing die
// Lage deshalb komplett ignorieren, auch eine mit gesetzter Notbremse.
test("Bild-Sperre gilt unabhaengig von der Budget-Lage", async (t) => {
  const stufen = [
    ["ohne Lage", undefined],
    ["Notbremse gesetzt (wird im Routing ignoriert)", { anteil: 12, monatUsd: 60, tagUsd: 2, chatHeute: 3, erschoepft: true }],
  ];
  for (const [name, budget] of stufen) {
    await t.test(`${name}: DeepSeek kommt nicht durch`, () => {
      const e = route("vision", budget, {
        wahl: { bild: FLASH, chat: FLASH },
        wahlHerkunft: { bild: "user_override", chat: "user_override" },
        fremdErlaubt: true,
      }).entscheidung;
      assert.notEqual(e.modelKey, FLASH, `${name}: Foto ging an ein Modell ohne Bildverstaendnis`);
      assert.notEqual(e.modelKey, PRO, `${name}: Foto ging an ein Modell ohne Bildverstaendnis`);
      assert.equal(e.herkunft, "capability_lock", `${name}: nicht als Sperre protokolliert`);
    });

    await t.test(`${name}: die Vorgabe haengt nicht am Budget, der Zweig wird nie verlassen`, () => {
      // Kein Bild-Feld gesetzt — es zaehlt allein die Code-Vorgabe. Seit
      // Phase 3 ist das GLM auf JEDER Budgetstufe (billiger als jede
      // Anthropic-Sparstufe); ohne fremdErlaubt greift weiter der alte
      // Anthropic-Rueckfall Sonnet -> Haiku ab 80 %.
      const r = route("vision", budget, { fremdErlaubt: true });
      assert.equal(r.model, GLM, `${name}: falsches Modell`);
      // Und die Antwort darf nicht auf ein Drossel-Literal fallen: die
      // Foto-Analyse gibt ein JSON-Objekt zurueck, und bei GLM zaehlt das
      // Pflicht-Reasoning gegen dieselbe Grenze — abgeschnitten wirft es.
      assert.ok(r.maxTokens >= 3000, `${name}: nur ${r.maxTokens} Tokens`);
      const alt = route("vision", budget, {});
      assert.equal(alt.model, SONNET, `${name}: Anthropic-Rueckfall verschoben — die Lage darf das Modell nicht aendern`);
    });
  }
});

// Eine Ausnahme ist gebaut und ausgeschaltet, bis Fynn sie freigibt: ab 80 % des Monatsbudgets das
// Ausweichmodell (R-137, tests/kostenAusweich.test.mjs).
test('task_type "chat" behält sein Modell — keine Heuristik hebt es an', async (t) => {
  const faelle = [
    ["kurze Nachricht", {}, undefined],
    ["Budget knapp unter der Schwelle", {}, { anteil: 0.79, monatUsd: 3.95, tagUsd: 2, chatHeute: 90, erschoepft: false }],
    ["Budget weit ueber der Schwelle", {}, { anteil: 1.9, monatUsd: 9.5, tagUsd: 2, chatHeute: 90, erschoepft: false }],
  ];
  for (const [name, opts, budget] of faelle) {
    await t.test(name, () => {
      const e = route("chat", budget, { ...opts, wahl: { chat: FLASH }, wahlHerkunft: { chat: "user_override" }, fremdErlaubt: true }).entscheidung;
      assert.equal(e.modelKey, FLASH, `${name} hat das Modell gewechselt`);
    });
  }
});

test("jeder Aufgabentyp liefert eine vollständige, erklärbare Entscheidung", () => {
  for (const typ of ALLE_TASK_TYPEN) {
    const e = route(typ, undefined, { fremdErlaubt: true }).entscheidung;
    assert.equal(e.taskTyp, typ);
    assert.ok(e.modelKey, `${typ}: kein Modell`);
    assert.ok(e.provider, `${typ}: kein Anbieter`);
    assert.ok(e.herkunft, `${typ}: keine Herkunft`);
    assert.ok(e.grund, `${typ}: keine Begründung`);
  }
});

test("Regression: ohne jede Einstellung bleibt alles wie vorher", () => {
  const erwartet = {
    chat: HAIKU,
    vision: SONNET,
    plan: SONNET,
    proaktiv: SONNET,
    "proaktiv-kurz": HAIKU,
    "nach-einheit": HAIKU, // eigene Aufgabe seit 20.12.2026, ohne OpenRouter wie die kurzen
    profile_update: HAIKU,
    dokument: HAIKU, // eigene Aufgabe seit 20.12.2026; ohne OpenRouter Haiku wie vorher unter profile_update
    essplan: HAIKU, // wie die internen Ableitungen: ohne OpenRouter nicht auf DeepSeek
  };
  for (const typ of ALLE_TASK_TYPEN) assert.equal(route(typ).model, erwartet[typ], `${typ} hat sich geändert`);
});

// ── Die Modellwahl vom 22.08.2026 ─────────────────────────────────────────
//
// Ausdrueckliche Entscheidung des Betreibers, hier festgehalten, damit sie
// nicht wieder unbemerkt in der Datenbank landet: bis heute standen die
// Modelle in engine_settings und user_model_settings, wo sie niemand sieht
// und keine Versionsgeschichte haben. Dort stand unter anderem der
// 14-Tage-Plan EINES Athleten auf dem schwaechsten Modell im Feld.
//
// Der Regressionstest darueber prueft denselben Satz OHNE fremdErlaubt und
// deckt damit den Rueckfall ab, wenn OpenRouter aus ist. Hier steht der
// Normalbetrieb.
test("die eingestellte Modellwahl gilt", async (t) => {
  const erwartet = {
    chat: FLASH, // DeepSeek seit dem 22.08., V4.1 seit dem 25.10.2026
    essplan: GLM, // Wochen-Ernaehrungsplan — am 24.09. kurz DeepSeek, nach zwei echten Laeufen zurueck
    proaktiv: FLASH, // Morgengruss — seit dem 25.10.2026 wie der Chat (vorher GLM)
    "proaktiv-kurz": FLASH, // Gesundheitsalarm, Naehrstoff-Hinweis, Willkommen — dito
    "nach-einheit": MINIMAX, // die Nachricht nach dem Training — seit dem 20.12.2026 (Blindprobe 7.1 gegen 5.9)
    plan: PLAN_1214, // Neuaufbau und Wochenplanung — seit dem 20.12.2026 auf 1214 (vorher seit Phase 1 GLM), direkt, ohne Batch
    vision: GLM, // Bilder — seit Phase 3 (GLM versteht Bilder, DeepSeek bleibt gesperrt)
    profile_update: GLM, // interne Umformungen — seit Phase 2
    dokument: MISTRAL, // hochgeladene Dokumente — seit dem 20.12.2026 (Lesetest: Farbkalender 28/28 statt 0–12/28)
  };
  for (const [typ, modell] of Object.entries(erwartet)) {
    await t.test(`${typ} laeuft auf ${modell}`, () => {
      assert.equal(route(typ, undefined, { fremdErlaubt: true }).model, modell);
    });
  }

  await t.test("standardmaessig geht KEIN Task ueber die Batch API — erst eine Anthropic-Plan-Wahl schaltet sie ein", () => {
    // Bis Phase 1 war der Plan der eine Batch-Fall (Sonnet-Vorgabe). Mit der
    // GLM-Vorgabe laeuft er direkt; der Batch-Weg haengt jetzt am GEWAEHLTEN
    // Modell und kommt zurueck, sobald jemand auf /admin Sonnet waehlt.
    for (const typ of ALLE_TASK_TYPEN) {
      const r = route(typ, undefined, { fremdErlaubt: true });
      assert.equal(r.batch, false, `${typ}: batch=${r.batch}`);
    }
    const sonnetWahl = route("plan", undefined, { fremdErlaubt: true, wahl: { plan: SONNET } });
    assert.equal(sonnetWahl.batch, true, "die Sonnet-Wahl muss den Batch-Weg wieder einschalten");
  });

  await t.test("jede Aufgabe bekommt den vollen Kontext", () => {
    // Die Tiefe haing frueher am Modellpreis — damit lief ausgerechnet der
    // Morgengruss auf drei Aktivitaeten statt 28 Tagen.
    for (const typ of ALLE_TASK_TYPEN) {
      assert.equal(route(typ, undefined, { fremdErlaubt: true }).kontextVoll, true, `${typ}: knapp`);
    }
  });
});

// ── Chat und Proaktives auf V4.1 Flash (25.10.2026) ───────────────────────
//
// Betreiber-Entscheid nach Messung: Chat und proaktive Nachrichten auf
// V4.1 Flash mit Denken "high"; Planung, Bilder und interne Umformungen
// bleiben bei GLM. Denken "high" braucht Luft — die Denk-Tokens zaehlen gegen
// dieselbe Grenze wie die Nachricht, und eine abgeschnittene Nachricht ist
// leer (Session 37).
test("Chat und Proaktives: V4.1 Flash mit Denken high und Luft dafuer — Bilder und interne Ableitungen bleiben bei GLM", async (t) => {
  delete process.env.COACH_REASONING_EFFORT;
  for (const typ of ["chat", "proaktiv", "proaktiv-kurz"]) {
    await t.test(typ, () => {
      const r = route(typ, undefined, { fremdErlaubt: true });
      assert.equal(r.model, FLASH);
      assert.equal(r.reasoning, "high", `${typ}: Denken`);
      assert.ok(r.maxTokens >= 12_000, `${typ}: nur ${r.maxTokens} Tokens fuer Denken plus Nachricht`);
    });
  }
  await t.test("die Bilder und die internen Ableitungen wandern nicht mit", () => {
    // Die Planung ging am 20.12.2026 eigene Wege (1214, siehe planModellWahl.test.mjs).
    for (const typ of ["essplan", "vision", "profile_update"]) {
      assert.equal(route(typ, undefined, { fremdErlaubt: true }).model, GLM, `${typ} ist mitgewandert`);
    }
  });
  await t.test("eine Anthropic-Wahl fuer Proaktives behaelt ihre alte Grenze", () => {
    const r = route("proaktiv", undefined, { fremdErlaubt: true, wahl: { proaktiv: SONNET } });
    assert.equal(r.model, SONNET);
    assert.equal(r.maxTokens, 4000);
    assert.equal(r.reasoning, undefined, "Anthropic steuert das Denken ueber thinking, nicht ueber reasoning");
  });
});

test("Phase-5-Guard: KEIN Task-Default zeigt bei aktivem OpenRouter auf ein Anthropic-Modell", async () => {
  // Spec Phase 5, Punkt 1: Anthropic ist der manuelle Not-Schalter (Wahl auf
  // /admin bzw. COACH_CHAT_MODEL), nie eine Code-Vorgabe. Der Loop laeuft
  // ueber ALLE_TASK_TYPEN — ein kuenftiger Aufgabentyp, der dort registriert
  // wird, faellt hier automatisch durch, wenn seine Vorgabe Anthropic ist.
  // (Ohne fremdErlaubt/OpenRouter gilt weiter der bewusste Anthropic-
  // Rueckfall — den prueft "Regression: ohne jede Einstellung" oben.)
  const { anbieterVon } = await import("../lib/llm/modelle.ts");
  for (const typ of ALLE_TASK_TYPEN) {
    const r = route(typ, undefined, { fremdErlaubt: true });
    assert.notEqual(
      anbieterVon(r.model),
      "anthropic",
      `${typ}: die Vorgabe zeigt auf ${r.model} — Anthropic darf nur noch bewusste Wahl sein`,
    );
  }
});

// ── Der Wochen-Ernaehrungsplan (24.09.2026) ────────────────────────────────
//
// Eine eigene Aufgabe, damit sein Modell an EINER Stelle wechselt, ohne dass
// die uebrigen internen Ableitungen (Uhr-Schrittfolge, Naehrwertziele, PDF)
// mitwandern. Am 24.09. auf Wunsch des Betreibers kurz DeepSeek — nach zwei
// echten Laeufen (Proteinziel an fuenf von sieben Tagen verfehlt) zurueck
// auf GLM, ebenfalls auf seinen Wunsch.
test("Wochen-Ernaehrungsplan: GLM zuerst, DeepSeek im zweiten Entwurf — mit eigener Grenze", async () => {
  const { rueckfallModellFuer } = await import("../lib/llm/modelle.ts");
  const r = route("essplan", undefined, { fremdErlaubt: true });
  assert.equal(r.model, GLM);
  assert.equal(r.entscheidung.herkunft, "code_default");
  assert.equal(rueckfallModellFuer(r.model), FLASH, "der zweite Entwurf geht ans Gegenmodell");
  assert.equal(r.maxTokens, 12_000, "sieben Tage, Einkaufsliste und GLMs Pflicht-Reasoning");
  assert.equal(r.reasoning, "low");
  assert.equal(r.batch, false);
});

test("Wochen-Ernaehrungsplan: eine Wahl im Feld 'intern' gilt auch fuer ihn — und jede Aufgabe haengt an genau einem Feld", async () => {
  const { FELD_AUFGABEN, MODELL_FELDER } = await import("../lib/llm/modellWahl.ts");
  const gewaehlt = route("essplan", undefined, { fremdErlaubt: true, wahl: { intern: FLASH }, wahlHerkunft: { intern: "global_default" } });
  assert.equal(gewaehlt.model, FLASH);
  assert.equal(gewaehlt.entscheidung.herkunft, "global_default");
  // Eine Aufgabe ohne Feld stuende auf /admin nirgends, eine mit zwei Feldern
  // haette zwei Wahlen, von denen nur eine wirkt.
  for (const typ of ALLE_TASK_TYPEN) {
    const felder = MODELL_FELDER.filter((f) => FELD_AUFGABEN[f].includes(typ));
    assert.equal(felder.length, 1, `${typ} haengt an ${felder.length} Feldern`);
  }
  // Und umgekehrt: /admin sucht jede Aufgabe eines Feldes im Trockenlauf
  // ueber ALLE_TASK_TYPEN (`find(...)!`) — fehlt sie dort, bricht die Seite.
  for (const f of MODELL_FELDER) {
    for (const typ of FELD_AUFGABEN[f]) assert.ok(ALLE_TASK_TYPEN.includes(typ), `${typ} (Feld ${f}) fehlt in ALLE_TASK_TYPEN`);
  }
});

// ── Nach dem Training auf MiniMax M4 (20.12.2026) ─────────────────────────
//
// Betreiber-Entscheid nach einer Blindprobe an 8 echten Einheiten: MiniMax
// 7.1 gegen 5.9 fuer 1017, und nur MiniMax setzte die Gate-Kuerzung um.
// NUR diese Nachricht — Alarm, Naehrstoff-Hinweis und Willkommen sind nicht
// geprueft und bleiben auf FLASH.
test("nach dem Training: MiniMax mit Denken high, die anderen kurzen Nachrichten bleiben auf FLASH", async (t) => {
  delete process.env.COACH_REASONING_EFFORT;
  await t.test("MiniMax, Denken high, Luft fuer Denken plus Nachricht", () => {
    const r = route("nach-einheit", undefined, { fremdErlaubt: true });
    assert.equal(r.model, MINIMAX);
    assert.equal(r.reasoning, "high");
    assert.ok(r.maxTokens >= 12_000, `nur ${r.maxTokens} Tokens`);
  });
  await t.test("die anderen kurzen Nachrichten wandern nicht mit", () => {
    assert.equal(route("proaktiv-kurz", undefined, { fremdErlaubt: true }).model, FLASH);
    assert.equal(route("proaktiv", undefined, { fremdErlaubt: true }).model, FLASH);
  });
  await t.test("eine Wahl auf /admin im Feld proaktiv gilt auch hier", () => {
    const r = route("nach-einheit", undefined, { fremdErlaubt: true, wahl: { proaktiv: FLASH }, wahlHerkunft: { proaktiv: "user_override" } });
    assert.equal(r.model, FLASH);
  });
  await t.test("die Nachricht nach dem Training fragt diese Aufgabe an", async () => {
    // Der Aufruf selbst laesst sich hier nicht ausfuehren (Datenbank, Zustellung);
    // geprueft wird, dass lib/sync.ts die Aufgabe anfragt und nicht mehr die kurze.
    const fs = await import("node:fs");
    const src = fs.readFileSync(new URL("../lib/sync.ts", import.meta.url), "utf8");
    const rumpf = src.slice(src.indexOf("async function postWorkoutRueckmeldung"));
    assert.match(rumpf, /routeFuerAthlet\(userId, "nach-einheit"/);
    assert.doesNotMatch(rumpf.slice(0, rumpf.indexOf("for (const group of groups)")), /routeFuerAthlet\(userId, "proaktiv-kurz"/);
  });
});

// ── Dokumente auf Mistral 5 Flash (20.12.2026) ────────────────────────────
//
// Betreiber-Entscheid nach einem Lesetest ("Umbau auf mistral, tokengrenze
// auf 100000 tokens, um sicher zu sein"). Nur das Lesen hochgeladener
// Dokumente wandert; die anderen internen Ableitungen bleiben auf GLM.
test("Dokumente: Mistral 5 Flash mit 100'000 Tokens, die anderen internen Ableitungen bleiben auf GLM", async (t) => {
  await t.test("Mistral, 100'000 Tokens, Denken low", () => {
    const r = route("dokument", undefined, { fremdErlaubt: true });
    assert.equal(r.model, MISTRAL);
    assert.equal(r.maxTokens, 100_000);
    assert.equal(r.reasoning, "low", "Mistral denkt Pflicht — ohne Aufwand nimmt es den eigenen");
  });
  await t.test("ohne OpenRouter Haiku mit der alten Grenze", () => {
    const r = route("dokument");
    assert.equal(r.model, HAIKU);
    assert.equal(r.maxTokens, 20_000);
    assert.equal(r.reasoning, undefined);
  });
  await t.test("eine Wahl auf /admin im Feld intern gilt auch hier", () => {
    const r = route("dokument", undefined, { fremdErlaubt: true, wahl: { intern: GLM }, wahlHerkunft: { intern: "user_override" } });
    assert.equal(r.model, GLM);
    assert.equal(r.maxTokens, 100_000);
  });
  await t.test("die anderen internen Ableitungen wandern nicht mit", () => {
    assert.equal(route("profile_update", undefined, { fremdErlaubt: true }).model, GLM);
    assert.equal(route("essplan", undefined, { fremdErlaubt: true }).model, GLM);
  });
  await t.test("das Lesen eines Dokuments fragt diese Aufgabe an", async () => {
    const fs = await import("node:fs");
    const src = fs.readFileSync(new URL("../lib/trainingHistory.ts", import.meta.url), "utf8");
    const rumpf = src.slice(src.indexOf("export async function extractTrainingHistoryFromDokument"));
    assert.match(rumpf, /routeFuerAthlet\(userId, "dokument"/);
    assert.match(rumpf, /route\("dokument"/);
    assert.doesNotMatch(rumpf.slice(0, rumpf.indexOf("lesestoffFuer(")), /route(FuerAthlet)?\([^)]*"profile_update"/);
  });
});
