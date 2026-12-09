// Meal Prep auf /ernaehrung (09.12.2026): was vorgekocht wird, steht am Tag;
// was vorgekocht ist oder ohne Kochen geht, beim Gericht. Und im Formular die
// Wahl der Kochweise — ohne Vorwahl, mit dem Hinweis, was ohne Wahl gilt.
//
// Die Bewertung: "Die KI Ernährungshilfe versteht das Prinzip von Meal Prep
// nicht. Ich kann nicht 2 mal am Tag kochen mit 5 Zutaten pro Mahlzeit."
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const WEB = fileURLToPath(new URL("..", import.meta.url));
const lies = (datei) => readFileSync(new URL(`../${datei}`, import.meta.url), "utf8");

const html = JSON.parse(
  execFileSync(process.execPath, ["--import", "tsx", "tests/essplanAnsichtRender.mjs"], {
    cwd: WEB,
    encoding: "utf8",
    maxBuffer: 10 * 1024 * 1024,
    env: { ...process.env, APP_URL: "https://sniixx.com" },
  }),
).wochenplan;
const sichtbar = (h) => h.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/[ \n]+/g, " ").trim();

test("Wochenplan: am Kochtag steht, was für welche Mahlzeit vorgekocht wird — an den anderen nichts", () => {
  const text = sichtbar(html);
  assert.equal((text.match(/Vorkochen:/g) ?? []).length, 1, text);
  assert.match(text, /Banane 1 Portion · 30 g Protein Vorkochen: Linsencurry, 3 Portionen: heute Abend, Di- und Mi-Mittag Trinken/);
});

test("Wochenplan: «vorgekocht» und «ohne Kochen» beim Gericht, «kochen» und alte Pläne ohne Hinweis", () => {
  const text = sichtbar(html);
  assert.match(text, /Mittag Vollkornbrot mit Hüttenkäse · ohne Kochen 1 Portion/);
  assert.match(text, /Mittag Linsencurry mit Reis · vorgekocht 1 Portion/);
  assert.match(text, /Abend Linsencurry mit Reis 1 Portion/, "kochen ist der Normalfall");
  assert.match(text, /Snack Banane 1 Portion/, "ohne Zubereitung (alter Plan) kein Hinweis");
  assert.doesNotMatch(text, /· kochen/);
  // Gedämpft wie die Portion, nicht Signalrot (Rot heisst nie "gut", REGELN.md Design).
  assert.match(html, /<span class="ml-1\.5 text-\[12px\] text-muted">· vorgekocht<\/span>/);
});

test("Formular: die Kochweise ist eine eigene Wahl neben der Kochzeit — nichts vorgewählt, der Hinweis sagt, was ohne Wahl gilt", () => {
  const s = lies("components/ernaehrung/EssplanAngaben.tsx");
  assert.ok(s.includes("const kochweiseQ = useFeld"), "meldet sich beim Rahmen an (Weiter sichert)");
  assert.match(s, /useFeld<string \| null>\(vorlieben\?\.kochweise \?\? null,/, "nie gewaehlt = keine Wahl dargestellt");
  assert.ok(s.indexOf('label="Zeit zum Kochen pro Tag"') < s.indexOf('label="Wie kochst du?"'), "gleich nach der Kochzeit");
  assert.match(s, /optionen=\{KOCHWEISEN\.map/);
  assert.match(s, /"Ohne Wahl gilt Vorkochen: höchstens einmal am Tag kochen, mittags Vorgekochtes oder etwas ohne Kochen\."/);
  // Speichert ueber dieselbe Server-Aktion, die nur kennt, was bereinigeVorlieben kennt.
  assert.match(s, /speichereEssplanAngaben\(\{ kochweise: v \}\)/);
  assert.match(lies("lib/essplanActions.ts"), /kochweise\?: string;/);
});

test("Coach-Werkzeug: kochweise einstellen, Zubereitung beim Tausch — beide nur mit den erlaubten Werten", async () => {
  const { ESSPLAN_TOOL } = await import("../lib/essplanTool.ts");
  const p = ESSPLAN_TOOL.input_schema.properties;
  assert.deepEqual(p.kochweise.enum, ["vorkochen", "frisch"]);
  assert.deepEqual(p.zubereitung.enum, ["kochen", "vorgekocht", "ohne_kochen"]);
  assert.match(lies("lib/essplanTool.ts"), /const VORLIEBEN_FELDER = \[[^\]]*"kochweise"/);
  // Der Katalog sagt dem Coach, wann er die Kochweise einstellt.
  assert.match(lies("lib/werkzeugKatalog.ts"), /Er will nicht zweimal am Tag kochen [^→]*→ einstellen mit kochweise vorkochen/);
});
