// Das Aufruf-Budget stand auf 2, die Schleife kann sechs Aufrufe anlegen.
//
// Was die Chat-Schleife tatsaechlich macht:
//   COACH_TOOL_RUNDEN (Vorgabe 3)  Werkzeug-Runden
// + 1                              Reserve (frueher die Extrarunde im Kennenlernen)
// + 1                              Nachfassen bei zugesagter Planaenderung
// + 1                              Abschluss ODER Rueckfall
//
// Zwei Folgen. In der ENTWICKLUNG wirft budgetPruefen beim dritten Aufruf —
// jedes Gespraech mit zwei Werkzeug-Runden starb dort. In PRODUKTION lief es
// (notwendig=true), aber `ueberzogen` war im Normalbetrieb dauerhaft ungleich
// null; die Zahl, die laut Kommentar die Messlatte sein sollte, mass sich
// selbst kaputt.
//
// Die Falle beim Anheben ist fristMs: es teilt die Restzeit durch die Zahl der
// noch moeglichen Aufrufe. Ohne Deckel bekaeme der erste Aufruf nur noch
// rest/6 — bei MESSENGER_BUDGET_MS rund 17 s, also UNTER der dokumentierten
// echten Antwortdauer von 17.3-24.9 s. Das Anheben allein haette den ersten
// Aufruf regelmaessig in den Abbruch geschickt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CALL_BUDGET,
  FRIST_MINIMUM_MS,
  FRIST_RESERVE_MS,
  MESSENGER_BUDGET_MS,
  fristMs,
  mitSpur,
  budgetPruefen,
} from "../lib/llm/kontext.ts";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("das Budget deckt ab, was die Schleife anlegen kann", async (t) => {
  await t.test("mindestens Runden + Nachfassen + Abschluss + Reserve", () => {
    const runden = Number(process.env.COACH_TOOL_RUNDEN || "3");
    assert.ok(
      CALL_BUDGET >= runden + 3,
      `Budget ${CALL_BUDGET} deckt ${runden} Runden plus Nachfassen, Abschluss und Reserve nicht`,
    );
  });

  await t.test("und leitet sich aus derselben Quelle ab wie die Schleife", () => {
    // Zwei getrennte Zahlen liefen sonst wieder auseinander.
    const k = lies("../lib/llm/kontext.ts");
    assert.match(k, /CALL_BUDGET = Number\(process\.env\.COACH_TOOL_RUNDEN \|\| "3"\)/, "CALL_BUDGET ist wieder fest");
    for (const p of ["../app/api/coach/route.ts", "../lib/chatbot.ts"]) {
      assert.match(lies(p), /process\.env\.COACH_TOOL_RUNDEN/, `${p} nutzt eine andere Quelle`);
    }
  });

  await t.test("zwei Werkzeug-Runden plus Abschluss laufen durch", async () => {
    // Der Fall, der in der Entwicklung starb.
    await mitSpur({ quelle: "web" }, async () => {
      for (let i = 1; i <= 4; i++) {
        assert.equal(budgetPruefen("chat", true), true, `Aufruf ${i} wurde abgewiesen`);
      }
    });
  });
});

test("die Zeitaufteilung bleibt brauchbar", async (t) => {
  // Die Werte, gegen die gerechnet wird — dieselbe Quelle wie im Betrieb.
  const rechne = async (budget, verbraucht, basis = 35_000) =>
    mitSpur({ quelle: "messenger", budgetMs: MESSENGER_BUDGET_MS, budget }, async () => {
      for (let i = 0; i < verbraucht; i++) budgetPruefen("chat", true);
      return fristMs(basis);
    });

  await t.test("der erste Aufruf bekommt genug fuer eine echte Antwort", async () => {
    // Dokumentiert sind 17.3-24.9 s echter Antwortdauer. Ohne den Deckel im
    // Divisor kaeme hier rest/6 heraus, also rund 17 s — zu knapp.
    const ms = await rechne(CALL_BUDGET, 1);
    assert.ok(ms >= 25_000, `nur ${ms} ms fuer den ersten Aufruf`);
  });

  await t.test("der letzte Aufruf bekommt den ganzen Rest", async () => {
    const ms = await rechne(CALL_BUDGET, CALL_BUDGET, 999_000);
    const rest = MESSENGER_BUDGET_MS - FRIST_RESERVE_MS;
    assert.ok(ms > rest * 0.9, `nur ${ms} ms statt rund ${rest} ms`);
  });

  await t.test("mit dem alten Budget von 2 aendert der Deckel nichts (Regression)", async () => {
    // 2-1+1 = 2 und 2-2+1 = 1 liegen beide unter dem Deckel.
    const erster = await rechne(2, 1, 999_000);
    const zweiter = await rechne(2, 2, 999_000);
    const rest = MESSENGER_BUDGET_MS - FRIST_RESERVE_MS;
    assert.ok(Math.abs(erster - Math.floor(rest / 2)) <= 1, `erster Aufruf ${erster} statt ${Math.floor(rest / 2)}`);
    assert.ok(Math.abs(zweiter - rest) <= 1, `zweiter Aufruf ${zweiter} statt ${rest}`);
  });

  await t.test("die Basis bleibt die Obergrenze", async () => {
    assert.equal(await rechne(CALL_BUDGET, 1, 5_000), 5_000);
  });

  await t.test("ohne Budget bleibt es bei der Basis (Regression)", async () => {
    const ms = await mitSpur({ quelle: "web" }, async () => fristMs(35_000));
    assert.equal(ms, 35_000);
  });

  await t.test("ist die Zeit weg, wird gar nicht erst angefangen", async () => {
    await assert.rejects(
      () => mitSpur({ quelle: "messenger", budgetMs: FRIST_RESERVE_MS + FRIST_MINIMUM_MS - 1 }, async () => fristMs(35_000)),
      /Zeitbudget|erschoepft/i,
    );
  });
});
