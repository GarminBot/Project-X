// Phase 1: max_tokens, Zeitbudget und der weggefallene Rueckfall im Chat.
//
// Die drei Sachen haengen zusammen: die Frist war zu knapp kalibriert, deshalb
// fiel jeder vierte Chat-Aufruf auf Haiku zurueck — und weil dabei still das
// Modell wechselte, wirkte der Coach fuer den Athleten schlechter, ohne dass
// irgendwo stand, warum.
import { test } from "node:test";
import assert from "node:assert/strict";
import { maxTokensFuer, NICHT_STREAMING_MAX_TOKENS } from "../lib/llm/modelle.ts";
import { mitSpur, fristMs, ZeitbudgetErschoepft, budgetPruefen, CALL_BUDGET, MESSENGER_BUDGET_MS } from "../lib/llm/kontext.ts";
import { athletenFehlertext, AnbieterNichtErreichbar } from "../lib/llm/rueckfall.ts";
import { OPENROUTER_FRIST_MS } from "../lib/llm/aufruf.ts";
import { readFileSync } from "node:fs";

// AUS DER ECHTEN KONSTANTE, nicht abgeschrieben. Hier stand 35_000 als Kopie —
// beim Anheben der Frist auf 60 s prueft der Test sonst weiter gegen den alten
// Wert und meldet gruen, waehrend die Rechnung darunter nicht mehr aufgeht.
const BASIS = OPENROUTER_FRIST_MS;

test("max_tokens wird geklammert statt abgelehnt", async (t) => {
  await t.test("der Wunschwert 20'000 passt ueberall durch", () => {
    for (const m of ["claude-haiku-4-5", "claude-sonnet-5", "deepseek/deepseek-v4-flash-0731"]) {
      assert.equal(maxTokensFuer(m, 20_000, { streaming: true }), 20_000, m);
    }
  });

  await t.test("ueber der Modell-Obergrenze wird gekappt, nicht durchgereicht", () => {
    // Genau der Fall "sicherheitshalber riesig": ohne Klammer waere das ein 400.
    assert.equal(maxTokensFuer("claude-haiku-4-5", 500_000, { streaming: true }), 64_000);
    assert.equal(maxTokensFuer("claude-sonnet-5", 500_000, { streaming: true }), 128_000);
    assert.equal(maxTokensFuer("deepseek/deepseek-v4-flash-0731", 500_000, { streaming: true }), 393_216);
  });

  await t.test("ohne Streaming gilt zusaetzlich die SDK-Decke", () => {
    assert.equal(maxTokensFuer("claude-sonnet-5", 50_000, { streaming: false }), NICHT_STREAMING_MAX_TOKENS);
    // Gestreamt greift sie nicht.
    assert.equal(maxTokensFuer("claude-sonnet-5", 50_000, { streaming: true }), 50_000);
  });

  await t.test("die SDK-Decke gilt NUR fuer Anthropic — OpenRouter geht ueber fetch", () => {
    assert.equal(maxTokensFuer("deepseek/deepseek-v4-flash-0731", 50_000, { streaming: false }), 50_000);
  });

  await t.test("ein unbekanntes Modell bekommt die kleinste bekannte Grenze", () => {
    assert.equal(maxTokensFuer("gibt-es-nicht", 500_000, { streaming: true }), 64_000);
  });

  await t.test("nie unter 1 — ein Wunschwert von 0 waere ein 400", () => {
    assert.equal(maxTokensFuer("claude-haiku-4-5", 0, { streaming: true }), 1);
  });
});

test("Frist: an das Zeitbudget gebunden statt fest", async (t) => {
  await t.test("ohne bekanntes Budget gilt die Obergrenze (Regression)", async () => {
    await mitSpur({ quelle: "hintergrund" }, async () => {
      assert.equal(fristMs(BASIS), BASIS);
    });
  });

  await t.test("ganz ohne Spur ebenfalls (Cron, Skripte)", () => {
    assert.equal(fristMs(BASIS), BASIS);
  });

  await t.test("bei 300 s Budget dominiert die Obergrenze", async () => {
    await mitSpur({ quelle: "web", budgetMs: 300_000 }, async () => {
      budgetPruefen("chat", true);
      assert.equal(fristMs(BASIS), BASIS);
    });
  });

  await t.test("die Arithmetik: bei knappem Budget teilen sich beide Aufrufe den Rest", async () => {
    await mitSpur({ quelle: "messenger", budgetMs: 60_000 }, async () => {
      budgetPruefen("chat", true); // Aufruf 1 von 2
      const erster = fristMs(BASIS);
      // (60'000 - 8'000 Reserve) / 2 offene Aufrufe = 26'000
      assert.ok(erster > 24_000 && erster <= 26_000, `erster=${erster}`);
      assert.ok(erster < BASIS, "der erste Aufruf darf nicht alles nehmen");
    });
  });

  await t.test("der LETZTE erlaubte Aufruf bekommt den ganzen Rest", async () => {
    // Budget RELATIV zur Frist, nicht als feste Zahl: mit 60 s stand hier ein
    // Wert, der zufaellig zur alten 35-s-Frist passte. Nach dem Anheben auf
    // 60 s blieben nach der Reserve nur 52 s, und der Test verlangte trotzdem
    // die vollen 60 — er scheiterte an seiner eigenen Kopie.
    await mitSpur({ quelle: "messenger", budgetMs: BASIS * 2 }, async () => {
      for (let i = 0; i < CALL_BUDGET; i++) budgetPruefen("chat", true);
      const letzter = fristMs(BASIS);
      // Ein offener Aufruf -> min(BASIS, Rest) = BASIS, solange der Rest reicht.
      assert.equal(letzter, BASIS);
    });
  });

// Der Fall, der in Produktion schiefging: die tatsaechliche Frist im
  // Messenger lag bei ~25 s, waehrend erfolgreiche Aufrufe 17.3-24.9 s
  // brauchen — 15 von 25 liefen in den Abbruch. An OPENROUTER_FRIST_MS zu
  // drehen half nicht, weil fristMs das MINIMUM aus beidem nimmt und die 25 s
  // die kleinere Zahl waren. Deshalb prueft dieser Test die ECHTE Konstante.
  await t.test("mit dem echten Messenger-Budget bekommt schon der ERSTE Aufruf die volle Frist", async () => {
    await mitSpur({ quelle: "messenger", budgetMs: MESSENGER_BUDGET_MS }, async () => {
      budgetPruefen("chat", true); // Aufruf 1 von 2
      assert.equal(fristMs(BASIS), BASIS, "die Modellfrist bleibt die Obergrenze, nicht eine Rechenfolge");
    });
  });

  await t.test("das Messenger-Budget bleibt unter maxDuration der Webhooks", () => {
    // DIE GRENZE WIRD GELESEN, NICHT ABGESCHRIEBEN. Vorher stand hier fest
    // 120_000 — dieselbe Zahl ein zweites Mal, und beim Anheben der Routen
    // schlug der Test an, obwohl die Kopplung intakt war. Geprueft gehoert
    // das VERHAELTNIS, nicht der Absolutwert.
    const grenzen = [
      "../app/api/telegram/webhook/route.ts",
      "../app/api/whatsapp/webhook/route.ts",
    ].map((rel) => {
      const t = readFileSync(new URL(rel, import.meta.url), "utf8");
      const m = /export const maxDuration = (\d+)/.exec(t);
      assert.ok(m, `${rel}: keine maxDuration lesbar`);
      return Number(m[1]) * 1000;
    });
    const kleinste = Math.min(...grenzen);

    // Liegt das Budget darueber, wuerde Vercel haerter abbrechen als die
    // eigene Frist — und ein harter Abbruch umgeht jedes catch.
    assert.ok(
      MESSENGER_BUDGET_MS < kleinste,
      `Budget ${MESSENGER_BUDGET_MS} ms gegen maxDuration ${kleinste} ms`,
    );
    // Und weit genug darueber, dass zwei Aufrufe die volle Frist bekommen:
    // (budget - Reserve) / 2 >= BASIS. Genau daran ist es am 19.08. gescheitert:
    // bei 110 s Budget blieben je Aufruf 51 s, und nachdem der Zug 52 s
    // verbraucht hatte, nur noch 24-25 s — unter dem p90 von 24'892 ms.
    assert.ok((MESSENGER_BUDGET_MS - 8_000) / 2 >= BASIS, "zwei volle Aufrufe muessen hineinpassen");
  });

  await t.test("ist keine Zeit mehr, wird gar nicht erst angefangen", async () => {
    await mitSpur({ quelle: "web", budgetMs: 100 }, async () => {
      budgetPruefen("chat", true);
      assert.throws(() => fristMs(BASIS), ZeitbudgetErschoepft);
    });
  });

  await t.test("die Untergrenze wird nie unterschritten", async () => {
    await mitSpur({ quelle: "hintergrund", budgetMs: 14_000, budget: 8 }, async () => {
      budgetPruefen("x", true);
      // (14'000 - 8'000) / 8 = 750 -> auf das Minimum angehoben, nicht 750.
      assert.equal(fristMs(BASIS), 5_000);
    });
  });
});

test("Kein stiller Modellwechsel mehr — der Athlet bekommt einen Satz", async (t) => {
  await t.test("Zeitueberschreitung sagt, dass ein zweiter Versuch hilft", () => {
    const t = athletenFehlertext(new AnbieterNichtErreichbar("deepseek/x", "timeout"));
    assert.match(t, /nochmal/);
    // Kein Modellname, kein Statuscode.
    assert.doesNotMatch(t, /deepseek|timeout|40\d/i);
  });

  await t.test("Anbieter-Ausfall verweist auf spaeter", () => {
    const t = athletenFehlertext(new AnbieterNichtErreichbar("deepseek/x", "provider_fehler"));
    assert.match(t, /paar Minuten/);
    assert.doesNotMatch(t, /deepseek/i);
  });

  await t.test("ein beliebiger Fehler bekommt trotzdem einen brauchbaren Satz", () => {
    assert.match(athletenFehlertext(new Error("ECONNRESET")), /Versuch es nochmal/);
  });

  await t.test("der Grund bleibt am Fehler haengen — fuer Log und Abrechnung", () => {
    const e = new AnbieterNichtErreichbar("deepseek/x", "timeout", { cause: new Error("abort") });
    assert.equal(e.grund, "timeout");
    assert.equal(e.model, "deepseek/x");
    assert.equal(e.name, "AnbieterNichtErreichbar");
    assert.ok(e.cause instanceof Error);
  });
});

test("Unser eigenes Zeitbudget ist nicht die Schuld des Anbieters", async (t) => {
  const { istZeitueberschreitung, istVoruebergehend } = await import("../lib/llm/rueckfall.ts");
  const budgetFehler = new ZeitbudgetErschoepft(200);

  await t.test("es zaehlt als Zeitueberschreitung, nicht als Anbieter-Ausfall", () => {
    assert.equal(istZeitueberschreitung(budgetFehler), true);
  });

  await t.test("und wird NICHT wiederholt — die Zeit fehlt ja gerade", () => {
    assert.equal(istVoruebergehend(budgetFehler), false);
  });

  await t.test("die bisherige Erkennung bleibt (Regression)", () => {
    assert.equal(istZeitueberschreitung(new Error("The operation was aborted")), true);
    assert.equal(istZeitueberschreitung(new Error("OpenRouter 500: boom")), false);
    assert.equal(istVoruebergehend(new Error("OpenRouter 429: slow down")), true);
    assert.equal(istVoruebergehend(new Error("OpenRouter 401: bad key")), false);
  });
});
