// „Wie Sniixx entstand“ auf /ueber (content/geschichte.md, seit 19.10.2026).
//
// Die Geschichte und das Zitat kommen von Fynn und Erich selbst; Erich hat
// seine Angaben freigegeben. Der Test hält fest:
//   - das Zitat steht so da, wie Erich es freigegeben hat (gekürzt mit „[…]“) —
//     wer es ändern will, braucht zuerst seinen neuen Wortlaut;
//   - es gehört zu einer Person aus content/team.md;
//   - die Seite nennt weder eine Anzahl Regeln noch ein Alter, das jedes Jahr
//     falsch würde (beides bewusst weggelassen, siehe Kopf von geschichte.md).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { abschnitte, trenneKopf } from "../lib/kopf.ts";
import { teamAus } from "../lib/team.ts";

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const lies = (p) => readFileSync(path.join(SITE, p), "utf8");
const { kopf, text } = trenneKopf(lies("content/geschichte.md"));

// Wörtlich aus Erichs Antwort vom 19.10.2026, nur der Halbsatz mit der
// unbelegten Zusage ist durch „[…]“ ersetzt.
const FREIGEGEBEN =
  "Ich war perplex, als ich gesehen habe, wie die neuste Sportwissenschaft in ein Programm integriert werden kann […]. Ich sehe darin nicht nur das effiziente Coaching und das Zusammenspiel zwischen Training, Schlaf und Ernährung, sondern auch die Möglichkeit, wie sich der Athlet auch besser selber kennenlernt.";

test("das Zitat steht so da, wie Erich es freigegeben hat", () => {
  assert.equal(kopf.zitat, FREIGEGEBEN);
  assert.equal(kopf.zitat_von, "Erich Kohler");
});

test("das Zitat gehört zu einer Person aus dem Team", () => {
  const team = teamAus(abschnitte(trenneKopf(lies("content/team.md")).text).teile, () => false);
  assert.ok(team.some((m) => m.name === kopf.zitat_von), `${kopf.zitat_von} steht nicht in content/team.md`);
});

test("die Geschichte nennt keine Anzahl Regeln und kein Alter", () => {
  for (const [name, t] of [["geschichte.md", `${kopf.zitat}\n${text}`], ["team.md", lies("content/team.md").replace(/^#.*$/gm, "")]]) {
    assert.doesNotMatch(t, /\d+\s*Regeln/i, `${name}: eine Anzahl Regeln — die Trainingsgrundlagen sind intern`);
    assert.doesNotMatch(t, /\(\d{2}\)|\d{2}-jährig|\d{2} Jahre alt/i, `${name}: ein Alter — veraltet jedes Jahr`);
  }
});

const OUT = path.join(SITE, "out", "ueber.html");
test("im Export: Geschichte und Zitat mit Erichs Namen auf /ueber", { skip: existsSync(OUT) ? false : "out/ fehlt — erst `npm run build`" }, () => {
  const html = readFileSync(OUT, "utf8");
  assert.ok(html.includes('id="geschichte"'), "der Abschnitt fehlt");
  assert.ok(html.includes("Ich war perplex"), "das Zitat fehlt");
  const figur = /<figure[\s\S]*?<\/figure>/.exec(html)?.[0] ?? "";
  assert.ok(figur.includes("Erich Kohler") && figur.includes("/team/erich-quadrat-"), "das Zitat steht ohne Erichs Namen oder Foto");
});
