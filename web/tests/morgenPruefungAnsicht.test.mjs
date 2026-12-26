// Was der Athlet von R-130 sieht: die Rueckfrage unter der Morgen-Karte, und im Streudiagramm der
// Oekonomie einen offenen Kreis fuer eine Einheit, deren Puls niemand geprueft hat. Dazu die Skalen:
// jede Zahl, die er selbst eingibt, sagt, was sie heisst.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const WEB = new URL("..", import.meta.url);
const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const bild = JSON.parse(execFileSync(process.execPath, ["--import", "tsx", "tests/morgenPruefungRender.mjs"], { cwd: WEB, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }));

test("Morgen-Karte: die Rueckfrage steht da, und die Karte bleibt offen, bis er geantwortet hat", () => {
  assert.match(bild.karteFrage, /role="status"[^>]*>Motivation 1 heisst keine Lust, 5 heisst brennt\. Stimmt die 1\?/);
  assert.equal((bild.karteFrage.match(/<button/g) ?? []).length, 20, "alle Knoepfe bleiben tippbar");
  assert.doesNotMatch(bild.karteFertig, /<button|Stimmt die/);
  assert.match(bild.karteFertig, /✓ Notiert: Müdigkeit 1 · Muskelkater 1 · Stress 1 · Motivation 1</);
  // Hat er nie geantwortet und der Morgen ist vorbei: ehrlich, dass sie offen ist.
  assert.match(bild.karteVorbei, /Motivation 1 \(offen\)/);
  // Der Tipp auf die gefragte Zeile geht als Antwort mit (die Aktion selbst: tests/morgenPruefung.test.mjs).
  assert.match(lies("components/coach/MorgenKarte.tsx"), /setzeMorgenItemAction\(datum, schluessel, n, antwort\)/);
});

test("Streudiagramm: ein ungepruefter Puls ist ein offener Kreis und steht in der Legende", () => {
  const offen = (html) => (html.match(/<circle[^>]*class="text-brand"[^>]*fill="none"/g) ?? []).length;
  assert.deepEqual([offen(bild.streuGeprueft), offen(bild.streuOffen)], [0, 2], "je ein Kreis in der breiten und der schmalen Fassung");
  assert.match(bild.streuOffen, /Puls nicht geprüft: Puls ungeprüft/);
  const legende = /Puls nicht geprüft, zählt nicht mit/;
  assert.match(bild.streuOffen, legende);
  assert.doesNotMatch(bild.streuGeprueft, legende);
  // Der Ausreisser zieht die Gerade nur mit, wenn sein Puls geprueft ist.
  const gerade = (html) => /<line[^>]*stroke-dasharray="4 3"[^>]*>/.exec(html)[0];
  assert.notEqual(gerade(bild.streuOffen), gerade(bild.streuGeprueft));
});

test("Skalen: das Dashboard und der Rueckblick sagen, was die Zahl heisst", () => {
  assert.match(lies("app/page.tsx"), /selbst eingeschätzt, 10 = extrem/);
  const plan = lies("app/plan/page.tsx");
  assert.match(plan, /Anstrengung \$\{x\.rpe\}\/10 \(\$\{rpeWort\(x\.rpe\)\}\)/);
  assert.doesNotMatch(plan, /`RPE \$\{/);
});
