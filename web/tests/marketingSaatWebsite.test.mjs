// Die Saat des Marketing-Wissens sagt, was die Website sagt
// (lib/marketing/wissen.ts saatEintraege).
//
// Der Fall: am 18.10.2026 standen Polar und WhatsApp auf der Website „im
// Einsatz“, im Wissen der Rollen aber „Vorbereitet: … Polar“ und „kein
// WhatsApp in der Werbung“ — eine Rolle haette genau den Kanal weggelassen,
// den der Inhaber „ganz wichtig“ nennt. Die Datenbank folgt der Saat seither
// in jedem Takt (bereinigeWissen, tests/marketingSaatNachfuehren); dieser
// Test haelt die Saat an der Website.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const site = (p) => readFileSync(new URL(`../../site/content/${p}`, import.meta.url), "utf8");
const feld = (md, name) => md.match(new RegExp(`^${name}:\\s*(.+)$`, "m"))?.[1].trim();

const { saatEintraege } = await import("../lib/marketing/wissen.ts");
const { VERBOTEN } = await import("../lib/marketing/pruefung.ts");

function saat(titel) {
  const e = saatEintraege().find((x) => x.titel === titel);
  assert.ok(e, `Saat-Eintrag „${titel}“ fehlt`);
  return e.text;
}

// Alle top-level awaits stehen VOR dem ersten test() (siehe tests/morgenVonHand).

test("Geräte: was die Startseite „im Einsatz“ nennt, steht im Wissen im Einsatz — nie dahinter", () => {
  const imEinsatz = feld(site("start/geraete.md"), "im_einsatz")
    ?.split("·")
    .map((s) => s.trim())
    .filter(Boolean);
  assert.ok(imEinsatz && imEinsatz.length >= 5, "site/content/start/geraete.md fuehrt die Liste im_einsatz nicht mehr");
  const text = saat("Geräte");
  const [vorn, hinten = ""] = text.split("Vorbereitet");
  for (const g of imEinsatz) {
    assert.ok(vorn.includes(g), `„${g}“ ist auf der Website im Einsatz, im Wissen nicht: ${text}`);
    assert.ok(!hinten.includes(g), `„${g}“ steht im Wissen hinter „Vorbereitet“ oder in einem Verbot: ${text}`);
  }
});

test("Geräte: jedes „kein …“ im Wissen sperrt auch die Prüfung — sonst verbietet das Wissen, was erlaubt ist", () => {
  const text = saat("Geräte");
  const verbote = [...text.matchAll(/kein\s+([\wÄÖÜäöü.]+)/g)].map((m) => m[1].toLowerCase());
  assert.ok(verbote.length > 0, `der Satz „Nichts anderes behaupten (kein …)“ fehlt: ${text}`);
  for (const v of verbote) assert.ok(VERBOTEN.includes(v), `„kein ${v}“ steht im Wissen, die Verbotsliste (lib/marketing/pruefung.ts) sperrt es nicht`);
});

test("Coach-Kanäle: derselbe Satz wie auf der Website", () => {
  const absatz = site("start/funktionen.md")
    .split(/\r?\n/)
    .find((z) => z.startsWith("Im Browser"));
  assert.ok(absatz, "site/content/start/funktionen.md hat keinen Absatz „Im Browser …“ mehr");
  assert.ok(saat("Coach-Kanäle").includes(absatz.trim()), `Wissen: ${saat("Coach-Kanäle")}\nWebsite: ${absatz}`);
});

test("Kernsatz: Titel und Untertitel der Startseite, wortgleich", () => {
  const hero = site("start/hero.md");
  const titel = feld(hero, "titel");
  const untertitel = feld(hero, "untertitel");
  assert.ok(titel && untertitel, "site/content/start/hero.md fuehrt titel/untertitel nicht mehr");
  const text = saat("Kernsatz");
  assert.ok(text.includes(`„${titel}“`), `Kernsatz nennt die Hauptzeile der Startseite nicht: ${text}`);
  assert.ok(text.includes(untertitel), `Kernsatz nennt den Untertitel der Startseite nicht: ${text}`);
});
