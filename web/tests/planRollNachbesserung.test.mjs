// Vier Befunde in einer Datei — alle im teuren Roll-Lauf.
//
// 1) "Woche nachgebessert" stand im Protokoll, sobald ein Befund vorlag — auch
//    wenn der zweite Aufruf warf, das JSON unlesbar war oder jeder Tag durch
//    den erlaubt-Filter fiel. Es ist das EINZIGE Signal, dass die
//    Drift-Korrektur lief, und es log genau dann, wenn sie scheiterte. Der
//    Fehlerfall ist Alltag: 4 von 7 rollend geschriebenen Tagen tragen
//    "(nachgebessert)", und am 20.08. lief ein Roll-Aufruf in einen Timeout.
//
// 2) Der Roll-Lauf uebergab pruefePlan KEIN wechselGrund, /plan schon. Die
//    Kontinuitaets-Pruefung schlaegt dadurch in genau den Wochen an, in denen
//    ein Volumensprung BEABSICHTIGT ist: Taper-Mitte -40-50 %, Taper-Ende
//    -50-60 % reissen die 0.6-Grenze, ein Trainingslager mit +30-50 % die
//    1.4-Grenze. Der Zweitaufruf verlangt dann "hoechstens 10 % ueber der
//    Vorwoche" UND "die harte Einheit muss vorkommen" — im Taper das Gegenteil
//    der Absicht, und jeden Tag ein bezahlter Aufruf (0.0825-0.1366 $).
//
// 3) ttl "1h" auf einem Cache-Eintrag, der nie gelesen wird. plan-roll laeuft
//    auf DeepSeek Pro, und der OpenRouter-Pfad wirft cache_control weg; der
//    Anthropic-Block greift nur im Rueckfall, und der naechste Aufruf geht
//    wieder an Pro. Gemessen (20.08., Haiku-Rueckfall): cache_write 55'771,
//    cache_read 0, davon 0.1115 $ allein fuers Schreiben — 82 % des Aufrufs
//    ohne Gegenwert. Dieselbe Rechnung hat lib/phasePlan.ts schon einmal
//    gemacht.
//
// 4) watchSport war unter `strict: true` optional. together und cloudflare
//    nehmen das nachweislich an; fireworks und phala wurden nie beobachtet —
//    und genau dorthin leitet allow_fallbacks, wenn die ersten beiden
//    ausfallen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const roh = readFileSync(new URL("../lib/planRoll.ts", import.meta.url), "utf8");
const ohneKommentare = (s) =>
  s
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !/^\s*(\/\/|\*)/.test(l))
    .join("\n");
const s = ohneKommentare(roh);

test("die Nachbesserung meldet, was wirklich passiert ist", async (t) => {
  await t.test("gezaehlt wird NACH dem Schreiben", () => {
    // Davor gezaehlt waere ein Tag als erledigt verbucht, den
    // setPlannedWorkout gar nicht geschrieben hat. Seit dem 26.10.2026 schreibt
    // schreibeRollTag den ganzen Tag (Paar oder Einheit); gezaehlt wird, wenn
    // es true zurueckgibt — also nach dem Schreiben.
    const i = s.indexOf("\"Rollend ergaenzt (nachgebessert)\"");
    assert.ok(i > 0, "die Schreibschleife ist weg");
    const danach = s.slice(i, i + 300);
    assert.match(danach, /geschrieben\+\+/, "der Zaehler steht nicht nach dem Schreiben");
    const davor = s.slice(Math.max(0, i - 400), i);
    assert.ok(!/geschrieben\+\+/.test(davor), "der Zaehler steht wieder VOR dem Schreiben");
  });

  await t.test("Erfolg, Teilerfolg, Fehlschlag und Wirkungslosigkeit sind unterscheidbar", () => {
    for (const wort of [
      "Woche nachgebessert",
      "Nachbesserung nur teilweise",
      "Nachbesserung fehlgeschlagen",
      "Nachbesserung ohne Wirkung",
    ]) {
      assert.ok(s.includes(wort), `der Fall "${wort}" wird nicht gemeldet`);
    }
  });

  await t.test("der catch merkt sich den Fehlschlag", () => {
    assert.match(s, /gescheitert = true/, "ein geworfener Zweitaufruf bleibt wieder unsichtbar");
  });

  await t.test("ohne Befund wird gar nichts gemeldet (Regression)", () => {
    assert.match(s, /if \(befund\) \{/, "die Meldung haengt nicht mehr am Befund");
  });
});

test("der Roll-Lauf kennt den Grund fuer einen Volumenwechsel", async (t) => {
  const seite = readFileSync(new URL("../app/plan/page.tsx", import.meta.url), "utf8");
  const kontext = readFileSync(new URL("../lib/planPruefKontext.ts", import.meta.url), "utf8");
  const muster = /deload\|taper\|test\|lager\|regeneration/;

  await t.test("der Nachtlauf und /plan lesen DENSELBEN Pruef-Kontext", () => {
    // Zwei verschiedene Fassungen waeren zwei verschiedene Urteile ueber dieselbe
    // Woche — je nachdem, wer gerade fragt. Der Roll-Lauf uebergab einmal gar kein
    // wechselGrund, /plan schon.
    assert.match(s, /baueWochenKontext\(/, "der Nachtlauf baut sein Kontext-Objekt wieder selbst");
    assert.match(seite, /baueWochenKontext\(/, "/plan baut sein Kontext-Objekt wieder selbst");
    assert.match(s, /pruef\.kontext,/, "der Nachtlauf gibt den gemeinsamen Kontext nicht an pruefePlan");
  });

  await t.test("und der Grund kommt aus STRUKTUR, nicht aus dem Wortlaut des Phasen-Labels", () => {
    // Audit 10.11.2026, P-1: das Label schreibt das Modell frei, und schon "Kraft-Retest"
    // schaltete sechs Pruefungen fuer bis zu 21 Tage ab.
    assert.match(kontext, /wechselGrund: gerade\?\.grund \?\? null/, "wechselGrund wird nicht mehr aus den Ausnahmen gerechnet");
    for (const [name, text] of [["der Nachtlauf", s], ["/plan", seite], ["der Pruef-Kontext", kontext]]) {
      assert.doesNotMatch(text, muster, name + ": schaltet Pruefungen wieder ueber den Wortlaut des Phasen-Labels");
    }
  });

  await t.test("pruefePlan wertet es auch aus (die Begruendung)", () => {
    const sanity = readFileSync(new URL("../lib/planSanity.ts", import.meta.url), "utf8");
    assert.match(sanity, /if \(ctx\.wechselGrund\) return \[\]/, "wechselGrund unterdrueckt die Warnung nicht mehr");
  });
});

test("kein bezahlter Cache-Eintrag, der nie gelesen wird", async (t) => {
  await t.test("plan-roll setzt kein cache_control mehr", () => {
    assert.ok(!/cache_control/.test(s), "der Breakpoint ist zurueck");
  });

  await t.test("der Rahmenblock geht weiterhin mit", () => {
    // Nur der Breakpoint faellt weg, nicht der Inhalt.
    const treffer = s.match(/planSystemRahmen\(\)/g) ?? [];
    assert.ok(treffer.length >= 2, `nur ${treffer.length} Verwendungen — ein Aufruf hat den Rahmen verloren`);
  });

  await t.test("dieselbe Entscheidung steht in phasePlan.ts (der Praezedenzfall)", () => {
    // Kommentare raus: dort steht woertlich "KEIN cache_control mehr" als
    // Begruendung — ohne die Trennung schlaegt der Test auf genau dem Satz an,
    // der belegt, dass alles in Ordnung ist.
    const phase = ohneKommentare(readFileSync(new URL("../lib/phasePlan.ts", import.meta.url), "utf8"));
    const i = phase.indexOf("bauePlanRequest");
    assert.ok(i > 0, "bauePlanRequest ist weg");
    assert.ok(!/cache_control/.test(phase.slice(i)), "phasePlan setzt wieder einen Breakpoint");
  });
});

test("das Roll-Schema ist strict-konform", async (t) => {
  await t.test("watchSport steht in required", () => {
    const i = s.indexOf("const ROLL_SCHEMA");
    const block = s.slice(i, s.indexOf("\n};", i));
    const req = /required: \[([^\]]*)\]/.exec(block)?.[1] ?? "";
    assert.match(req, /"watchSport"/, "watchSport ist wieder optional");
  });

  await t.test("und ist dafuer nullable", () => {
    const i = s.indexOf("const ROLL_SCHEMA");
    const block = s.slice(i, s.indexOf("\n};", i));
    assert.match(block, /watchSport: \{ type: \["string", "null"\]/, "watchSport kann kein null tragen");
    assert.match(block, /enum: \[\.\.\.WATCH_SPORTS, null\]/, "null fehlt im enum");
  });

  await t.test("jede Eigenschaft des Tages steht in required", () => {
    // Die Regel, an der es haengt: unter additionalProperties:false verlangt
    // strict, dass JEDE Eigenschaft in required steht.
    const i = s.indexOf("const ROLL_SCHEMA");
    const block = s.slice(i, s.indexOf("\n};", i));
    const props = block.slice(block.indexOf("properties: {", block.indexOf("items:")));
    const namen = [...props.matchAll(/^\s{10}(\w+):/gm)].map((m) => m[1]);
    const req = /required: \[([^\]]*)\]/.exec(block)?.[1] ?? "";
    assert.ok(namen.length >= 7, `nur ${namen.length} Eigenschaften gefunden — der Ausdruck greift nicht mehr`);
    for (const n of namen) assert.match(req, new RegExp(`"${n}"`), `${n} fehlt in required`);
  });

  await t.test("null wird beim Lesen geraeuschlos verworfen", () => {
    const i = s.indexOf("function watchPlanAus");
    const block = s.slice(i, s.indexOf("\n}", i));
    assert.match(block, /typeof sport !== "string"/, "watchPlanAus prueft den Typ nicht mehr");
  });
});
