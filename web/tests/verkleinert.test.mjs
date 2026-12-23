// Was der Build aus zusammengesetzten Mustern macht (23.12.2026).
//
// Die Tests laufen auf dem Quelltext, in Produktion laeuft der verkleinerte Code. Der
// Verkleinerer von Next setzt Konstanten in Vorlagen ein: aus `${TEIL}` in String.raw`…` wird
// der Inhalt von TEIL. Stand darin ein Backtick, endete die Vorlage mitten im Muster. Der Build
// brach ab, waehrend alle Tests und tsc gruen waren. Ein Escape, der dabei seine Bedeutung
// wechselt, braeche sogar nichts ab, das Muster traefe nur etwas anderes.
//
//   1. Jede Datei mit String.raw ergibt verkleinert gueltigen Code.
//   2. Die Muster, die sie beim Laden baut, sind dieselben.
//   3. Der Ausgabefilter tut verkleinert dasselbe (Muster, die erst in Funktionen entstehen).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const swc = require("next/dist/build/swc");
await swc.loadBindings();

const WEB = fileURLToPath(new URL("../", import.meta.url));
const lies = (f) => readFileSync(WEB + f, "utf8");

function dateien(ordner) {
  return readdirSync(WEB + ordner, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? dateien(`${ordner}/${e.name}`) : /\.tsx?$/.test(e.name) ? [`${ordner}/${e.name}`] : [],
  );
}

async function gebaut(f, klein) {
  const { code } = await swc.transform(lies(f), {
    filename: f,
    minify: klein,
    module: { type: "commonjs" },
    jsc: {
      target: "es2022",
      parser: { syntax: "typescript", tsx: f.endsWith("x") },
      transform: { react: { runtime: "automatic" } },
      ...(klein ? { minify: { compress: { passes: 2 }, mangle: true } } : {}),
    },
  });
  return code;
}

/** Steht fuer jeden Import: laesst sich lesen, rufen und durchlaufen, tut aber nichts. */
const stumm = () =>
  new Proxy(function () {}, {
    get: (_t, k) => (k === Symbol.toPrimitive ? () => "" : k === Symbol.iterator ? function* () {} : k === "then" ? undefined : stumm()),
    apply: () => stumm(),
    construct: () => stumm(),
  });

/** Laedt ein Modul und haelt fest, welche Muster es dabei ueber RegExp baut. */
function lade(code, f, hole = () => stumm()) {
  const muster = [];
  const merke = (r) => (muster.push(`${r.source}/${r.flags}`), r);
  const R = new Proxy(RegExp, { construct: (T, a) => merke(new T(...a)), apply: (T, _s, a) => merke(T(...a)) });
  const modul = { exports: {} };
  new vm.Script(`(function(require,exports,module,RegExp){${code}\n})`, { filename: f }).runInThisContext()(hole, modul.exports, modul, R);
  return { muster: muster.sort(), exporte: modul.exports };
}

test("verkleinert ergibt jede Datei mit String.raw gueltigen Code mit denselben Mustern", async () => {
  const betroffen = ["lib", "components", "app"].flatMap(dateien).filter((f) => /String\.raw/.test(lies(f)));
  assert.ok(betroffen.length >= 8, `nur ${betroffen.length} Dateien gefunden — sucht der Test noch das Richtige?`);
  let muster = 0;
  for (const f of betroffen) {
    const klein = await gebaut(f, true);
    assert.doesNotThrow(() => new vm.Script(`(function(require,exports,module){${klein}\n})`), `${f}: verkleinert kein gueltiger Code`);
    const quelle = lade(await gebaut(f, false), f).muster;
    assert.deepEqual(lade(klein, f).muster, quelle, `${f}: ein Muster hat verkleinert eine andere Bedeutung`);
    muster += quelle.length;
  }
  assert.ok(muster >= 20, `nur ${muster} Muster verglichen`);
});

/** Ein Modul samt seinen Nachbarn in lib/, alle verkleinert oder keines. */
async function ladeMitNachbarn(f, klein) {
  const code = new Map();
  const sammle = async (d) => {
    if (code.has(d)) return;
    code.set(d, await gebaut(d, klein));
    for (const m of lies(d).matchAll(/from "\.\/([\w/]+)"/g)) if (existsSync(`${WEB}lib/${m[1]}.ts`)) await sammle(`lib/${m[1]}.ts`);
  };
  await sammle(f);
  const geladen = new Map();
  const hole = (d) => {
    if (!geladen.has(d)) {
      geladen.set(d, {});
      geladen.set(d, lade(code.get(d), d, (name) => (code.has(`lib/${name.slice(2)}.ts`) ? hole(`lib/${name.slice(2)}.ts`) : stumm())).exporte);
    }
    return geladen.get(d);
  };
  return hole(f);
}

test("der Ausgabefilter tut verkleinert dasselbe wie im Quelltext", async () => {
  const quelle = await ladeMitNachbarn("lib/ausgabeFilter.ts", false);
  const klein = await ladeMitNachbarn("lib/ausgabeFilter.ts", true);
  const saetze = [
    "Ich habe mit \x60get_weather\x60 nachgeschaut, morgen regnet es.",
    "Das steht so in get_weather() und im Plan (via Werkzeug get_weather).",
    "Laut edit_planned_workouts ist der Lauf verschoben.",
    "Heute \x60durationMin\x60: 45, avg_hr: 142 und watchEligible: true.",
    "Deine avg_hr war tief (interne_id: 5). Morgen locker.",
    "Das Werkzeug hat es gerade bestätigt. Der Kontext zeigt drei Läufe.",
    "Schau auf https://sniixx.com/plan_id oder schreib an max_muster@example.com, #lauf_2026 [[rpe: 5]]",
    "Heute: null Intensität, Puls: null.",
    "Ganz normaler Satz ohne Namen aus dem Code.",
  ];
  let geaendert = 0;
  for (const s of saetze) {
    assert.equal(klein.fuerAthleten(s), quelle.fuerAthleten(s), s);
    if (quelle.fuerAthleten(s) !== s) geaendert++;
  }
  assert.ok(geaendert >= 6, `nur ${geaendert} Saetze wurden bereinigt — der Vergleich prueft sonst nichts`);
  for (const s of ["Morgen 很好 laufen.", 'get_weather({"ort": "Bern"})', "\x60\x60\x60json {}", "Alles gut."]) {
    assert.deepEqual(klein.neuErzeugen(s), quelle.neuErzeugen(s), s);
    assert.equal(klein.notfassung(s), quelle.notfassung(s), s);
  }
});
