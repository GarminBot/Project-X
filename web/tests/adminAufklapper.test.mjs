// /admin/technik: jeder Abschnitt ist ein zugeklapptes <details>, und JEDE Rueckmeldung
// einer Aktion (Query-Parameter nach einem redirect) klappt den Abschnitt auf,
// in dem sie steht — sonst kommt der Admin nach "Speichern" auf eine Seite
// zurueck, die aussieht wie vorher, und weiss nicht, ob etwas passiert ist.
//
// Gelesen wird der Quelltext, wie bei den anderen /admin-Waechtern: die Seite
// braucht fuer einen Render eine Datenbank, die Zusage hier braucht sie nicht.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Seit dem 24.09.2026 stehen die Abschnitte auf /admin/technik; /admin ist ein
// Dashboard ohne zugeklappte Abschnitte, und die Gefahrenzone steht dort.
const seite = readFileSync(new URL("../app/admin/technik/page.tsx", import.meta.url), "utf8");
const dashboard = readFileSync(new URL("../app/admin/page.tsx", import.meta.url), "utf8");
const actions = readFileSync(new URL("../lib/adminActions.ts", import.meta.url), "utf8");

test("Karte ist ein <details>, standardmaessig zu, und der Knopf steht auf der Seite", () => {
  const karte = seite.slice(seite.indexOf("function Karte("), seite.indexOf("function Zeile("));
  assert.match(karte, /<details id=\{anker\} data-abschnitt open=\{offen \|\| undefined\}/);
  assert.match(karte, /<summary/);
  assert.ok(!/open=\{true\}|<details[^>]*\sopen\s/.test(karte), "ein Abschnitt darf nicht fest offen sein");
  assert.match(seite, /<AlleAufklappen \/>/);
  // Der Knopf findet die Abschnitte ueber genau dieses Attribut.
  const knopf = readFileSync(new URL("../components/admin/AlleAufklappen.tsx", import.meta.url), "utf8");
  assert.match(knopf, /details\[data-abschnitt\]/);
});

test("jede Rueckmeldung aus searchParams klappt einen Abschnitt auf", () => {
  const m = /searchParams: Promise<\{([^}]*)\}>/.exec(seite);
  assert.ok(m, "searchParams-Typ nicht gefunden");
  const parameter = [...m[1].matchAll(/(\w+)\?: string/g)].map((x) => x[1]);
  // `u` waehlt den Athleten — keine Rueckmeldung.
  const rueckmeldungen = parameter.filter((p) => p !== "u");
  assert.ok(rueckmeldungen.length >= 5, `nur ${rueckmeldungen.length} Parameter gefunden`);
  const offenAusdruecke = [...seite.matchAll(/offen=\{([^}]*)\}/g)].map((x) => x[1]).join(" ");
  for (const p of rueckmeldungen) {
    assert.ok(
      new RegExp(`\\b${p}\\b`).test(offenAusdruecke),
      `"${p}" kommt in keinem offen={...} vor — der Abschnitt mit dieser Rueckmeldung bliebe zu`,
    );
  }
});

test("die Loeschaktion meldet ueber loeschFehler, nicht ueber das geteilte fehler", () => {
  const fn = actions.slice(actions.indexOf("export async function deleteAthleteAction("));
  const block = fn.slice(0, fn.indexOf("\n}\n") + 3);
  assert.ok(!/[?&]fehler=/.test(block), "deleteAthleteAction redirectet noch mit fehler= — dann liest sich ein Loeschfehler wie ein fremder Fehler");
  assert.match(block, /loeschFehler=/);
  // Die Gefahrenzone steht seit dem 24.09.2026 auf dem Dashboard; die Meldung oben.
  assert.match(dashboard, /if \(loeschFehler\) rueckmeldungen\.push/);
});
