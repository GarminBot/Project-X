// Zwei Darstellungs-Zusagen des Dashboards, beide am 17.09.2026 gemeldet:
//
//   1. Die Belegzeile bricht nie so um, dass eine Zelle allein dasteht.
//   2. Die Detailkarte einer Einheit ist an allen vier Ecken gleich rund,
//      auch wenn sie scrollt.
//
// Die zweite ist eine Quelltext-Pruefung, und die ist hier ausnahmsweise das
// richtige Werkzeug: die Zusage IST die Klassenkombination. Ein Element, das
// zugleich rundet und scrollt, laesst den Browser die Bildlaufleiste
// rechteckig in die Border-Box zeichnen — genau das war der Fehler.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { lgSpalten } from "../lib/belegAuswahl.ts";

test("die zwei Reihen unter xl sind gleich lang — nie eine Zelle als Rest", () => {
  // Die Zahl links ist die Zellenzahl, rechts die Spalten. Entscheidend ist
  // die LETZTE Reihe: sie darf nie nur eine Zelle tragen.
  for (let n = 1; n <= 8; n++) {
    const spalten = lgSpalten(n);
    const letzteReihe = n % spalten === 0 ? spalten : n % spalten;
    assert.ok(spalten >= 1, `${n} Zellen: mindestens eine Spalte`);
    if (n > 1) {
      assert.notEqual(letzteReihe, 1, `${n} Zellen auf ${spalten} Spalten laesst eine Zelle allein`);
    }
  }
});

test("bis vier Zellen bleibt es eine Reihe, ab fuenf werden es zwei", () => {
  assert.equal(lgSpalten(4), 4);
  assert.equal(lgSpalten(5), 3); // 3+2
  assert.equal(lgSpalten(7), 4); // 4+3
  assert.equal(lgSpalten(8), 4); // 4+4
});

test("die Spaltenzahl folgt der Zellenzahl, nicht der Fensterbreite", () => {
  const quelle = fs.readFileSync(new URL("../components/dashboard/Bausteine.tsx", import.meta.url), "utf8");
  const ohneKommentare = quelle.replace(/\{?\/\*[\s\S]*?\*\/\}?/g, "").replace(/^\s*\/\/.*$/gm, "");
  assert.ok(
    /--beleg-spalten"\s*:\s*`repeat\(\$\{spalten\}/.test(ohneKommentare),
    "die Variable muss aus der Zellenzahl kommen",
  );
  assert.ok(
    ohneKommentare.includes("xl:[grid-template-columns:var(--beleg-spalten)]"),
    "ab xl genau so viele Spalten wie Zellen — sonst kann wieder eine allein stehen",
  );
  assert.ok(
    !/lg:grid-cols-\[repeat\(auto-fit/.test(ohneKommentare),
    "auto-fit war die Ursache: die Spaltenzahl hing an der Fensterbreite",
  );
});

test("die Detailkarte rundet und scrollt NICHT auf demselben Element", () => {
  const quelle = fs.readFileSync(new URL("../components/ActivitiesPanel.tsx", import.meta.url), "utf8");
  const start = quelle.indexOf("function ModalShell");
  assert.ok(start >= 0, "ModalShell muss es geben");
  const shell = quelle.slice(start, quelle.indexOf("\nfunction ", start + 10));
  const ohneKommentare = shell.replace(/\{?\/\*[\s\S]*?\*\/\}?/g, "");

  for (const klassen of ohneKommentare.match(/className="[^"]*"/g) ?? []) {
    const rundet = /\brounded-/.test(klassen);
    const scrollt = /\boverflow-(y-|x-)?auto\b|\boverflow-(y-|x-)?scroll\b/.test(klassen);
    assert.ok(
      !(rundet && scrollt),
      `Radius und Scrollen auf einem Element — die Bildlaufleiste schneidet dann die Ecken ab: ${klassen}`,
    );
  }
  // Und die Gegenrichtung: das rundende Element muss auch beschneiden, sonst
  // malt die Leiste weiterhin ueber die Rundung hinaus.
  const rundend = (ohneKommentare.match(/className="[^"]*\brounded-[^"]*"/g) ?? []).filter((k) =>
    /\bmax-h-\[/.test(k),
  );
  assert.ok(rundend.length > 0, "die Karte selbst sollte den Radius und die Hoehengrenze tragen");
  for (const k of rundend) {
    assert.ok(/\boverflow-hidden\b/.test(k), `die gerundete Karte muss beschneiden: ${k}`);
  }
});
