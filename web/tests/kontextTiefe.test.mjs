// Jeder Kontext-Pfad gibt die Tiefe an, und sie haengt am Modell.
//
// Bis Dezember 2026 prueften die Tests hier auch vier Regler auf /admin (wie viele Erinnerungen,
// wie lang): sie wirkten zuerst nur in zwei von sieben Pfaden, spaeter in keinem mehr, denn bei
// voller Tiefe galten eigene Zahlen. Mit R-131 sind sie weg. Was vom Gedaechtnis mitgeht,
// entscheidet lib/engines/gedaechtnisGespraech.ts fuer jeden Pfad gleich (STARTWERTE.gedaechtnis).
//
// (#53): lib/nutritionStore.ts war der einzige von neun compact-Aufrufern
// ohne `tiefe`. Ohne sie greift die Vorgabe "knapp", und die Naehrwertziele
// entstuenden aus 3 Aktivitaeten und 3 Gesundheitstagen — auch dann, wenn ein
// guenstiges Modell den vollen Kontext ohnehin bezahlt bekaeme.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

// Jeder Pfad, der buildAthleteContext mit compact:true aufruft.
const PFADE = [
  "../lib/briefing.ts",
  "../lib/chatbot.ts",
  "../lib/healthAlert.ts",
  "../lib/meal.ts",
  "../lib/nutrition.ts",
  "../lib/nutritionStore.ts",
  "../lib/sync.ts",
  "../app/api/coach/route.ts",
];

test("jeder kompakte Aufrufer reicht die Tiefe durch", async (t) => {
  for (const p of PFADE) {
    const s = lies(p);
    if (!/compact: true/.test(s)) continue;

    await t.test(`${p.replace("../", "")} setzt tiefe`, () => {
      assert.match(s, /tiefe[,:]/, "tiefe wird nicht uebergeben — es greift die Vorgabe 'knapp'");
    });
  }
});

test("ein Regler, der auf nichts wirkt, steht nicht auf /admin: die vier fuers Gedaechtnis sind ganz weg", async () => {
  const { STANDARD_ENGINE_SETTINGS } = await import("../lib/engines/settings.ts");
  assert.deepEqual(Object.keys(STANDARD_ENGINE_SETTINGS).filter((k) => /memory/i.test(k)), []);
  for (const p of [...PFADE, "../lib/coach.ts", "../app/admin/technik/page.tsx", "../db/schema.ts"]) assert.doesNotMatch(lies(p), /memory(?:Basis|Treffer)Anzahl|memory(?:Max|Budget)Zeichen/, p);
});

test("die Tiefe haengt am Modell, nicht am Pfad", async (t) => {
  await t.test("ueberall derselbe Ausdruck", () => {
    for (const p of PFADE) {
      const s = lies(p);
      if (!/compact: true/.test(s)) continue;
      assert.match(
        s,
        /routing\.kontextVoll \? "voll" : "knapp"/,
        `${p}: leitet die Tiefe anders ab als die uebrigen Pfade`,
      );
    }
  });

  await t.test("im Ernaehrungsspeicher steht das Routing VOR dem Kontextbau", () => {
    // Sonst kennt buildContext die Tiefe nicht — das war der Grund, warum sie
    // dort als einzige fehlte.
    const s = lies("../lib/nutritionStore.ts");
    for (const name of ["deriveNutritionTargets", "refreshDailyNutritionTarget"]) {
      const i = s.indexOf(`export async function ${name}`);
      assert.ok(i > 0, `${name} ist weg`);
      const block = s.slice(i, s.indexOf("\n}", i));
      const routing = block.indexOf("routeFuerAthlet(");
      const bau = block.indexOf("buildContext(userId");
      assert.ok(routing > 0, `${name}: kein Routing`);
      assert.ok(bau > routing, `${name}: der Kontext wird vor dem Routing gebaut`);
    }
  });

  await t.test("buildContext verlangt die Tiefe jetzt (kein stiller Default)", () => {
    const s = lies("../lib/nutritionStore.ts");
    assert.match(
      s,
      /async function buildContext\(userId: string, tiefe: Kontexttiefe\)/,
      "die Tiefe ist wieder optional — dann kann ein Aufrufer sie vergessen",
    );
  });
});

// ── Die Tiefe haengt nicht mehr am Modellpreis (22.08.2026) ────────────────
//
// Vorher entschied kontextVollFuer() am EINGANGSPREIS: bis 0.35 $/Mio volle
// Tiefe, darueber die Sparfassung. Damit fiel jedes eingesetzte Modell ausser
// DeepSeek Flash durch — und weil `routing.kontextVoll` an neun Stellen
// gelesen wird, lief nicht nur ein Chat auf der Sparfassung, sondern auch
// Morgengruss (Sonnet), Post-Workout und Naehrstoff-Hinweis (Haiku),
// Essensfoto (Sonnet) und der rollende Plantag (Pro).
//
// Der Coach sah dort drei Aktivitaeten statt 28 Tagen und drei Naechte statt
// 21 — also genau die Vergleichswerte nicht, die eine Nacht einzuordnen
// braucht. Das ist die seit Session 33 gemeldete "nie eine gute
// Morgen-Nachricht", und die Ursache lag hier, nicht im Prompt.
test("die Kontexttiefe haengt nicht mehr am Modellpreis", async (t) => {
  const { kontextVollFuer, HAIKU, SONNET, PRO, FLASH } = await import("../lib/llm/modelle.ts");

  await t.test("jedes eingesetzte Modell bekommt die volle Tiefe", () => {
    for (const m of [SONNET, HAIKU, PRO, FLASH].filter(Boolean)) {
      assert.equal(kontextVollFuer(m), true, `${m} bekommt nur die Sparfassung`);
    }
  });

  await t.test("teuer heisst nicht mehr weniger Daten", () => {
    // Der Kern der alten Regel war eine Umkehr: je staerker das Modell, desto
    // weniger sah es. Sonnet (2.00 $/Mio) und Flash (0.08) muessen sich jetzt
    // gleich verhalten.
    assert.equal(kontextVollFuer(SONNET), kontextVollFuer(FLASH ?? "deepseek/deepseek-v4-flash-0731"));
  });

  await t.test("die Vorsicht bei einem unbekannten Modell bleibt", () => {
    // Greift bei einem Tippfehler in der Modellwahl — nicht im Normalbetrieb.
    assert.equal(kontextVollFuer("gibt-es-nicht"), false);
  });

  await t.test("die Preisregel ist wirklich weg, nicht nur verschoben", () => {
    // OHNE KOMMENTARE lesen. Die erste Fassung dieses Tests scheiterte an
    // sich selbst: der Funktionskopf VERWEIST auf die entfernte Regel
    // ("KEINE PREISPRUEFUNG MEHR — siehe VOLLER_KONTEXT_MAX_PREIS"), und der
    // Ausdruck fand diesen Verweis. Genau die Falle, die in diesem Projekt
    // schon viermal zugeschlagen hat: ein Test, der seine eigene Begruendung
    // liest und daran scheitert.
    const ohneKommentare = (t) =>
      t
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .split("\n")
        .filter((l) => !/^\s*(\/\/|\*)/.test(l))
        .join("\n");
    const s = ohneKommentare(lies("../lib/llm/modelle.ts"));
    const i = s.indexOf("export function kontextVollFuer");
    assert.ok(i > 0, "kontextVollFuer ist weg");
    const koerper = s.slice(i, s.indexOf("\n}", i));
    assert.doesNotMatch(koerper, /preisFuer|MAX_PREIS/, "der Preis entscheidet immer noch mit");
    // Die KAPAZITAETS-Leitplanke muss dagegen stehen bleiben: sie beantwortet
    // "passt der Kontext ueberhaupt hinein", keine Kostenfrage.
    assert.match(koerper, /maxOutput\s*>=/, "die Kapazitaetspruefung ist mitentfernt worden");
  });
});
