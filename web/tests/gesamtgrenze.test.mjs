// Die Gesamtgrenze der Modellkosten ist auf /admin/technik umstellbar, ohne
// Deploy (Chlauslauf-Audit, 01.12.2026). Erreichen alle Konten zusammen die
// Grenze, ruht der Coach fuer ALLE bis zum Monatswechsel — vorher liess sie
// sich nur ueber Vercel und ein neues Deployment aendern.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { wirksameGesamtgrenze, pruefeGesamtgrenze, GESAMTGRENZE_MIN_USD, GESAMTGRENZE_MAX_USD } = await import("../lib/gesamtgrenze.ts");
const { gesamtbudgetUeberschritten, setzeGesamtkostenQuelle, setzeGesamtgrenzeQuelle } = await import("../lib/budget.ts");

const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("was gilt: die Einstellung vor der Umgebung vor der Vorgabe", () => {
  assert.deepEqual(wirksameGesamtgrenze(400, "100"), { usd: 400, quelle: "einstellung" });
  assert.deepEqual(wirksameGesamtgrenze(null, "150"), { usd: 150, quelle: "umgebung" });
  assert.deepEqual(wirksameGesamtgrenze(null, undefined), { usd: 100, quelle: "vorgabe" });
  assert.deepEqual(wirksameGesamtgrenze(null, ""), { usd: 100, quelle: "vorgabe" });
  assert.deepEqual(wirksameGesamtgrenze(null, "0"), { usd: 0, quelle: "umgebung" }, "0 in Vercel schaltet die Grenze ab — wie bisher");
  // Ein gespeicherter Wert ausserhalb der Spanne (von Hand in die Datenbank) zaehlt nicht.
  assert.deepEqual(wirksameGesamtgrenze(5, "100"), { usd: 100, quelle: "umgebung" });
  assert.deepEqual(wirksameGesamtgrenze("400", "100"), { usd: 100, quelle: "umgebung" });
});

test("die Eingabe auf /admin/technik: nur eine vernuenftige Spanne", () => {
  assert.deepEqual(pruefeGesamtgrenze("300"), { ok: true, usd: 300 });
  assert.deepEqual(pruefeGesamtgrenze(" 1'000 "), { ok: true, usd: 1000 });
  assert.deepEqual(pruefeGesamtgrenze(""), { ok: true, usd: null }, "leer = zurueck zu Vercel");
  for (const falsch of ["0", "49", "2001", "abc", "-100"]) {
    const r = pruefeGesamtgrenze(falsch);
    assert.equal(r.ok, false, `${falsch} ging durch`);
    assert.match(r.text, new RegExp(`${GESAMTGRENZE_MIN_USD} und ${GESAMTGRENZE_MAX_USD}`));
  }
});

test("jeder Modellweg liest die umgestellte Grenze", async () => {
  try {
    setzeGesamtkostenQuelle(async () => 150);
    setzeGesamtgrenzeQuelle(async () => 300);
    assert.equal(await gesamtbudgetUeberschritten(), false, "150 von 300: der Coach laeuft");
    setzeGesamtgrenzeQuelle(async () => 120);
    assert.equal(await gesamtbudgetUeberschritten(), true, "150 von 120: der Coach ruht");
    setzeGesamtgrenzeQuelle(async () => 0);
    assert.equal(await gesamtbudgetUeberschritten(), false, "0 heisst ausgeschaltet");
  } finally {
    setzeGesamtkostenQuelle(null);
    setzeGesamtgrenzeQuelle(null);
  }
  const budget = lies("lib/budget.ts");
  assert.match(budget, /leseGesamtgrenze\(\)/, "die Grenze kommt nicht aus der Einstellung");
  assert.doesNotMatch(budget.slice(budget.indexOf("export async function gesamtbudgetUeberschritten")), /^\s*if \(GESAMT_BUDGET_USD/m);
});

test("Verdrahtung: nur mit Admin-Zugang, und die Seite zeigt Verbrauch, Grenze und Quelle", () => {
  const aktion = lies("lib/adminActions.ts");
  const fn = aktion.slice(aktion.indexOf("export async function setzeGesamtgrenzeAction"));
  assert.match(fn, /^export async function setzeGesamtgrenzeAction\(formData: FormData\) \{\n  const user = await requireAdmin\(\);/, "zuerst requireAdmin");
  assert.match(fn, /pruefeGesamtgrenze\(/);
  const seite = lies("app/admin/technik/page.tsx");
  assert.match(seite, /const gesamtlageDaten = await gesamtlageVersprochen;/);
  assert.match(seite, /<GesamtgrenzeKarte\s+lage=\{gesamtlageDaten\}/);
  for (const t of ["Verbraucht in diesem Monat", "Woher die Grenze kommt", "setzeGesamtgrenzeAction"]) assert.ok(seite.includes(t), t);
  const waechter = lies("app/api/cron/watchdog/route.ts");
  assert.doesNotMatch(waechter, /GESAMT_BUDGET_USD/, "der Waechter meldet die alte Grenze");
});

test("Lesefehler: der zuletzt gelesene Wert gilt, und der Rueckfall wird nicht zwischengespeichert", async () => {
  try {
    setzeGesamtkostenQuelle(async () => 150);
    let lage = { usd: 300 };
    let aufrufe = 0;
    setzeGesamtgrenzeQuelle(async () => (aufrufe++, lage));
    assert.equal(await gesamtbudgetUeberschritten(), false, "150 von 300");
    // Die Einstellung wird unlesbar: leseGesamtgrenze faellt auf die Umgebung (100) zurueck.
    lage = { usd: 100, lesefehler: true };
    setzeGesamtkostenQuelle(async () => 150); // leert nur den Zwischenspeicher der Kosten
    const davor = aufrufe;
    assert.equal(await gesamtbudgetUeberschritten(), false, "der zuletzt gelesene Wert (300) gilt, nicht die Umgebung");
    assert.equal(await gesamtbudgetUeberschritten(), false);
    assert.equal(aufrufe - davor, 2, "der Rueckfall wurde zwischengespeichert");
    // Ohne je einen gelesenen Wert gilt der Rueckfall.
    setzeGesamtgrenzeQuelle(async () => ({ usd: 100, lesefehler: true }));
    assert.equal(await gesamtbudgetUeberschritten(), true, "150 von 100: ohne gelesenen Wert gilt die Umgebung");
  } finally {
    setzeGesamtkostenQuelle(null);
    setzeGesamtgrenzeQuelle(null);
  }
});

test("Fehler auf /admin/technik: nur eine Kennung in der Adresse, die Seite zeigt feste Texte", async () => {
  const { gesamtgrenzeFehlerText, GESAMTGRENZE_FEHLER } = await import("../lib/gesamtgrenze.ts");
  const r = pruefeGesamtgrenze("5");
  assert.equal(r.kennung, "spanne");
  assert.equal(gesamtgrenzeFehlerText("spanne"), GESAMTGRENZE_FEHLER.spanne);
  assert.equal(gesamtgrenzeFehlerText("Deine Grenze wurde auf 0 gesetzt, ruf 0800 an"), null, "ein beliebiger Text aus der Adresse");
  assert.equal(gesamtgrenzeFehlerText("toString"), null);
  assert.equal(gesamtgrenzeFehlerText(undefined), null);
  const aktion = readFileSync(new URL("../lib/adminActions.ts", import.meta.url), "utf8");
  assert.match(aktion, /grenzeFehler=\$\{p\.kennung\}/);
  assert.doesNotMatch(aktion, /grenzeFehler=\$\{encodeURIComponent\(p\.text\)\}/);
  const seite = readFileSync(new URL("../app/admin/technik/page.tsx", import.meta.url), "utf8");
  assert.match(seite, /fehler=\{gesamtgrenzeFehlerText\(grenzeFehler\)\}/, "die Seite zeigt den Text aus der Adresse");
});
