// Zwei Stellen, an denen die App den Athleten anlog.
//
// 1) DEMO-MODUS. Beide Chat-Pfade loesen das Routing zuerst auf und pruefen
//    danach `!process.env.ANTHROPIC_API_KEY`. Steht die Modellwahl auf einem
//    OpenRouter-Modell und ist nur OPENROUTER_API_KEY gesetzt, liefe der
//    Aufruf einwandfrei — der Athlet landete trotzdem im Demo-Modus. Und der
//    Text bat IHN, "deinen ANTHROPIC_API_KEY in web/.env.local" einzutragen:
//    eine Serverdatei, die er nie zu Gesicht bekommt. Er wird als
//    assistant-Nachricht persistiert und geht damit in jeden weiteren Kontext
//    ein.
//
// 2) MORGEN-BRIEFING. Das Formular auf /profil war fuer jeden Athleten ohne
//    Telegram/WhatsApp komplett deaktiviert (vier disabled), mit dem Hinweis
//    "Dafuer brauchst du Telegram oder WhatsApp verbunden." Das stimmt seit
//    lib/deliver.ts nicht mehr: ohne Messenger wird ueber den Coach-Chat
//    zugestellt (kanal: "web"). Da die Einstellung per Schema-Vorgabe auf AN
//    steht, BEKAM er die Nachricht — konnte sie aber weder abschalten noch
//    terminieren.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ohneKommentare = (s) =>
  s
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !/^\s*(\/\/|\*)/.test(l))
    .join("\n");

const datei = (p) => ohneKommentare(readFileSync(new URL(p, import.meta.url), "utf8"));

test("Demo-Modus", async (t) => {
  const PFADE = ["../app/api/coach/route.ts", "../lib/chatbot.ts"];

  await t.test("geprueft wird der Schluessel des gewaehlten Modells", () => {
    for (const p of PFADE) {
      const s = datei(p);
      assert.match(s, /if \(!schluesselVorhanden\(routing\.model\)\)/, `${p}: prueft nicht das gewaehlte Modell`);
      assert.ok(
        !/if \(!process\.env\.ANTHROPIC_API_KEY\)/.test(s),
        `${p}: prueft wieder pauschal ANTHROPIC_API_KEY`,
      );
    }
  });

  await t.test("die Pruefung steht NACH der Modellwahl", () => {
    // Sonst kennt sie das Modell gar nicht.
    for (const p of PFADE) {
      const s = datei(p);
      const routing = s.indexOf("routeFuerAthlet(");
      const pruefung = s.indexOf("schluesselVorhanden(routing.model)");
      assert.ok(routing > 0 && pruefung > routing, `${p}: die Pruefung liegt vor der Modellwahl`);
    }
  });

  await t.test("schluesselVorhanden akzeptiert fuer OpenRouter den OpenRouter-Schluessel", () => {
    const a = datei("../lib/llm/aufruf.ts");
    const i = a.indexOf("export function schluesselVorhanden");
    const block = a.slice(i, a.indexOf("\n}", i));
    assert.match(block, /OPENROUTER_API_KEY/, "der OpenRouter-Schluessel wird nicht geprueft");
  });

  await t.test("der Text richtet sich an den Athleten, nicht an den Betreiber", () => {
    const c = datei("../lib/coach.ts");
    const i = c.indexOf("export const mockCoachReply");
    const zeile = c.slice(i, c.indexOf("\n", i + 40));
    assert.ok(!/\.env\.local/.test(zeile), "der Athlet soll wieder eine Serverdatei bearbeiten");
    assert.ok(!/ANTHROPIC_API_KEY/.test(zeile), "der Athlet liest wieder einen Variablennamen");
    assert.match(zeile, /Betreiber/, "es steht nicht dabei, wer das beheben kann");
  });
});

test("Morgen-Briefing laesst sich auch ohne Messenger einstellen", async (t) => {
  // Seit dem 15.09.2026 steht der Schalter im Coach-Chat, nicht mehr auf
  // /profil — die Zusage (kein Feld an einen Messenger gekoppelt, ehrlicher
  // Hinweis) gilt dort unveraendert.
  const s = datei("../components/coach/CoachEinstellungen.tsx");

  await t.test("kein Feld ist mehr an hasMessenger gekoppelt", () => {
    assert.ok(!/disabled=\{!hasMessenger\}/.test(s), "ein Feld ist wieder deaktiviert");
  });

  await t.test("der Hinweistext behauptet keine Voraussetzung mehr", () => {
    assert.ok(!/Dafür brauchst du/.test(s), "der alte Hinweis ist zurueck");
    assert.match(s, /steht sie nur hier im Coach-Chat/, "der ehrliche Hinweis fehlt");
  });

  await t.test("und die Zustellung kann das wirklich (die Begruendung)", () => {
    const d = datei("../lib/deliver.ts");
    assert.match(d, /kanal: "web"/, "deliver stellt gar nicht mehr ueber den Web-Chat zu");
    assert.match(d, /messengerOk \|\| webAktiv/, "ohne Messenger gilt die Zustellung wieder als unmoeglich");
  });

  await t.test("die Einstellung steht per Vorgabe auf AN — deshalb wiegt es schwer", () => {
    const schema = datei("../db/schema.ts");
    const i = schema.indexOf("morning_briefing_enabled");
    const zeile = schema.slice(i, schema.indexOf("\n", i));
    assert.match(zeile, /default\(true\)/, "die Vorgabe ist nicht mehr AN — dann war der Befund milder");
  });
});
