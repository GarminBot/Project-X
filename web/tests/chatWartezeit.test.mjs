// Der Web-Chat konnte fuenf Minuten haengen und endete dann mit einer LEEREN
// Blase.
//
// Zwei Luecken, die zusammen den schlechtesten Ausgang im Hauptkanal ergaben:
//
//   - Der Anthropic-Pfad war der EINZIGE Modell-Weg ohne eigene Frist. Der
//     OpenRouter-Zweig hat seine seit jeher (fristMs(OPENROUTER_FRIST_MS));
//     bei Anthropic griff nur der SDK-Standard bzw. Vercels Beil bei
//     maxDuration — auf /api/coach 300 Sekunden.
//   - Der Client hatte kein signal, keinen Wiederholen-Knopf und keinen
//     Umgang mit dem Fall, dass die Function hart abgeschnitten wird. Dann
//     endet der bereits offene Body einfach: reader.read() liefert `done`,
//     der catch greift NICHT, die Blase bleibt leer, busy wird false. Der
//     getippte Text war zu dem Zeitpunkt durch setInput("") laengst verworfen
//     — der Athlet hatte also weder eine Antwort noch eine Fehlermeldung noch
//     seinen Text.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("der Anthropic-Pfad hat eine eigene Frist", async (t) => {
  const s = lies("../lib/llm/chatAufruf.ts");
  const i = s.indexOf("async function ueberAnthropic");
  assert.ok(i > 0, "ueberAnthropic ist weg");
  const block = s.slice(i, s.indexOf("\n}\n", i));

  await t.test("ein AbortController mit Frist", () => {
    assert.match(block, /new AbortController\(\)/, "kein AbortController");
    assert.match(block, /fristMs\(ANTHROPIC_FRIST_MS\)/, "die Frist leitet sich nicht vom Restbudget ab");
  });

  await t.test("das signal geht auch wirklich an das SDK", () => {
    // Der Controller allein waere Zierde. Die SDK-Signatur ist
    // stream(body, options) mit RequestOptions.signal — im .d.ts nachgelesen.
    assert.match(block, /\{ signal: abbruch\.signal \}/, "das signal wird nicht uebergeben");
  });

  await t.test("der Abbruch wird am ZUSTAND erkannt, nicht am Klassennamen", () => {
    // Das SDK wirft APIUserAbortError, dessen `name` aber schlicht "Error"
    // ist — in Session 31 gemessen. Ein Namensvergleich traefe nie.
    assert.match(block, /abbruch\.signal\.aborted/, "der Abbruch wird nicht am Zustand geprueft");
    assert.ok(!/name === "AbortError"/.test(block), "wieder ein Namensvergleich");
  });

  await t.test("der Timer wird immer aufgeraeumt", () => {
    assert.match(block, /finally \{[\s\S]*clearTimeout\(timer\)/, "clearTimeout fehlt im finally");
  });

  await t.test("die Frist ist deutlich groesser als die von OpenRouter", () => {
    // Dieser Pfad faehrt Reasoning (gemessen 32-55 s). Eine Frist in der
    // OpenRouter-Groessenordnung wuerde Aufrufe abschneiden, die durchlaufen —
    // genau der Fehler, den fristMs schon einmal korrigiert hat.
    const a = lies("../lib/llm/aufruf.ts");
    const anthropic = Number(/ANTHROPIC_FRIST_MS = Number\(process\.env\.ANTHROPIC_FRIST_MS \|\| "(\d+)"\)/.exec(a)?.[1]);
    const openrouter = Number(/OPENROUTER_FRIST_MS = Number\(process\.env\.OPENROUTER_FRIST_MS \|\| "(\d+)"\)/.exec(a)?.[1]);
    assert.ok(anthropic > 0 && openrouter > 0, "eine der beiden Fristen ist nicht mehr lesbar");
    // Faktor 1.5 statt 2 (Phase 4): die OpenRouter-Frist stieg auf 120 s
    // (Betreiber-Entscheid "lieber warten als teuer") — die Anthropic-Frist
    // blieb bei 180 s, weil sich ihre gemessene Grundlage (Reasoning 32-55 s)
    // nicht geaendert hat. Sie kuenstlich auf 240 s zu heben, nur um eine
    // alte Ratio zu halten, wuerde den Abstand zu Vercels maxDuration
    // verbrennen, den der Test darunter einfordert.
    assert.ok(anthropic >= openrouter * 1.5, `Anthropic-Frist ${anthropic} ist zu knapp gegenueber ${openrouter}`);
  });

  await t.test("und kleiner als maxDuration der Chat-Route", () => {
    // Sonst gewinnt Vercels Beil und der Athlet bekommt die leere Blase.
    const r = lies("../app/api/coach/route.ts");
    const maxDuration = Number(/export const maxDuration = (\d+)/.exec(r)?.[1]) * 1000;
    const a = lies("../lib/llm/aufruf.ts");
    const anthropic = Number(/ANTHROPIC_FRIST_MS = Number\(process\.env\.ANTHROPIC_FRIST_MS \|\| "(\d+)"\)/.exec(a)?.[1]);
    assert.ok(anthropic < maxDuration, `${anthropic} ms Frist bei ${maxDuration} ms maxDuration`);
  });
});

test("der Client laesst den Athleten nicht mit einer leeren Blase stehen", async (t) => {
  const s = lies("../components/CoachChat.tsx");
  const i = s.indexOf("async function send(");
  const block = s.slice(i, s.indexOf("\n  }\n", i));

  await t.test("der fetch hat ein signal", () => {
    assert.match(block, /signal: abbruch\.signal/, "kein signal am fetch");
    assert.match(block, /setTimeout\(\(\) => abbruch\.abort\(\)/, "keine Frist");
  });

  await t.test("die Frist liegt unter maxDuration der Route", () => {
    const ms = Number(/abbruch\.abort\(\), ([\d_]+)\)/.exec(block)?.[1].replace(/_/g, ""));
    const r = lies("../app/api/coach/route.ts");
    const maxDuration = Number(/export const maxDuration = (\d+)/.exec(r)?.[1]) * 1000;
    assert.ok(ms > 0, "die Client-Frist ist nicht lesbar");
    assert.ok(ms <= maxDuration, `Client-Frist ${ms} liegt ueber maxDuration ${maxDuration}`);
  });

  await t.test("ein leerer Stream wird als Fehlschlag behandelt", () => {
    // DAS ist der Fall, den der catch nicht faengt: done ohne Inhalt.
    assert.match(block, /if \(!acc\.trim\(\)\)/, "ein leerer Stream laeuft wieder stillschweigend durch");
  });

  await t.test("der getippte Text kommt zurueck", () => {
    assert.match(block, /const zurueckgeben = /, "es gibt keinen gemeinsamen Rueckweg");
    assert.match(block, /if \(content\) setInput\(content\)/, "der Text wird nicht zurueckgegeben");
    assert.match(block, /setPendingAttachments\(outgoing\)/, "die Anhaenge werden nicht zurueckgegeben");
  });

  await t.test("alle Fehlerwege benutzen denselben Rueckweg", () => {
    // Vier AUFRUFE: der leere Stream, der Fehlerstatus des Servers, der
    // Netzabbruch (seit 30.10. getrennt, siehe den naechsten Test) und
    // "angekommen, aber nach der ganzen Wartezeit keine Antwort" (dauert).
    // Die Deklaration lautet `const zurueckgeben = (hinweis…` und zaehlt hier
    // bewusst nicht mit.
    const treffer = block.match(/zurueckgeben\(/g) ?? [];
    assert.equal(treffer.length, 4, `${treffer.length} Aufrufe statt 4 — ein Weg gibt den Text nicht zurueck`);
  });

  await t.test("nach einem Abriss wird zuerst die gespeicherte Antwort geholt (Alain, 18.10.)", () => {
    // "Load failed": der Zug lief auf dem Server weiter, die Antwort stand im
    // Verlauf — der Browser legte die Nachricht trotzdem zurueck ins Feld, und
    // Alain schickte sie dreimal.
    assert.match(block, /\/api\/coach\/antwort/, "kein Nachholen der gespeicherten Antwort");
    const nachholen = block.match(/await nachholen\(/g) ?? [];
    assert.equal(nachholen.length, 2, "leerer Stream UND Abriss muessen nachholen");
    // Ein Fehlerstatus des Servers (Sitzung, Drossel) ist kein Abriss: sein
    // Text wird gezeigt, ohne 150 s nachzufragen.
    assert.match(block, /if \(!res\.ok\) \{\s*fehlerVomServer = true;/, "Fehlerstatus und Abriss sind nicht getrennt");
    assert.match(block, /if \(fehlerVomServer\) \{\s*zurueckgeben\(/, "der Fehlerstatus geht nicht direkt zurueck");
    // Angekommen, aber noch ohne Antwort: erst nach der ganzen Wartezeit
    // zurueck ins Feld (dauert), nicht nach zwei leeren Abfragen.
    assert.match(block, /if \(stand === "dauert"\) dauert\(\)/);
    // "Nie angekommen" nicht vor 45 s — die Route speichert eine Nachricht
    // mit PDF erst nach der Auswertung (unabhaengige Pruefung, 30.10.).
    assert.match(block, /Date\.now\(\) - gesendetUm >= 45_000/);
    assert.match(block, /seitMs: Date\.now\(\) - gesendetUm/, "der Server bekommt das Fenster seit dem Senden nicht");
  });

  await t.test("der Timer wird aufgeraeumt", () => {
    assert.match(block, /finally \{[\s\S]*clearTimeout\(timer\)/, "clearTimeout fehlt im finally");
  });
});
