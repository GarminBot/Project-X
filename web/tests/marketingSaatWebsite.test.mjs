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
const { baldOhneBald, namenMitStand } = await import("../lib/geraeteStand.ts");

function saat(titel) {
  const e = saatEintraege().find((x) => x.titel === titel);
  assert.ok(e, `Saat-Eintrag „${titel}“ fehlt`);
  return e.text;
}

// Alle top-level awaits stehen VOR dem ersten test() (siehe tests/morgenVonHand).

test("Geräte: was sich verbinden lässt, steht im Wissen vorn, was bald kommt, dahinter — aus derselben Liste wie die Website", () => {
  // Seit dem 29.10.2026 lesen Website (site/lib/zahlen.ts) und Wissen beide
  // lib/geraeteStand.ts. Vorher stand hier die getippte Liste im_einsatz aus
  // site/content/start/geraete.md, und das Wissen sagte „Beta“, „Vorbereitet“
  // und „Beantragt“.
  const text = saat("Geräte");
  const [vorn, hinten = ""] = text.split("Bald:");
  assert.ok(hinten, `das Wissen nennt nicht, was bald kommt: ${text}`);
  for (const g of namenMitStand("verfuegbar")) {
    assert.ok(vorn.includes(g), `„${g}“ lässt sich verbinden, im Wissen steht es nicht vorn: ${text}`);
    assert.ok(!hinten.includes(g), `„${g}“ steht im Wissen hinter „Bald“: ${text}`);
  }
  for (const g of namenMitStand("bald")) {
    assert.ok(hinten.includes(g), `„${g}“ kommt bald, im Wissen fehlt es dort: ${text}`);
    assert.ok(!vorn.includes(g.replace(/\s*\(.*\)$/, "")), `„${g}“ steht im Wissen bei dem, was sich verbinden lässt: ${text}`);
  }
});

test("Geräte: das Wissen besteht die eigene Prüfung — und die sperrt ein Bald-Gerät ohne „bald“", () => {
  // Bis zum 29.10.2026 hielt dieser Test jedes „kein …“ des Wissens an der
  // Verbotsliste („kein Suunto, kein Wahoo“). Seither stehen beide auf der
  // Website unter Bald; gesperrt ist die Aussage (baldOhneBald), nicht das Wort.
  assert.deepEqual(baldOhneBald(saat("Geräte")), []);
  assert.equal(baldOhneBald("Sniixx liest auch deinen Suunto.").length, 1, "die Prüfung lässt ein Bald-Gerät als verfügbar durch");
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
