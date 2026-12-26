// Alle Ordner und Sitzungen teilen sich EINE lokale Datenbank. Ein Test, der eine ganze Tabelle loescht oder aendert,
// trifft fremde Testkonten und laufende Tests nebenan. Am 26.12.2026 leerte einer so alle Chatnachrichten.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const ORDNER = new URL("./", import.meta.url);

/** Der Rest der Aufrufkette ab `von`: «(tabelle).set({ … }).where(…)», ohne das, was danach kommt. */
function kette(text, von) {
  let tiefe = 0;
  for (let i = von; i < text.length; i++) {
    if (text[i] === "(") tiefe++;
    else if (text[i] === ")") {
      tiefe--;
      if (tiefe < 0) return text.slice(von, i);
      if (tiefe === 0 && !/^\s*\.\s*[a-zA-Z]/.test(text.slice(i + 1, i + 200))) return text.slice(von, i + 1);
    }
  }
  return text.slice(von);
}

function ohneEinschraenkung(text) {
  const ketten = [...text.matchAll(/\b(?:db|tx)\s*\.\s*(?:delete|update)(?=\()/g)].map((m) => m[0] + kette(text, m.index + m[0].length));
  const roh = [...text.matchAll(/`\s*(?:delete\s+from|truncate)\s[^`]*`/gi)].map((m) => m[0]).filter((s) => !/\bwhere\b/i.test(s));
  return [...ketten.filter((s) => !/\.\s*where\(/.test(s)), ...roh];
}

test("erkennt einen Befehl ohne Einschraenkung", () => {
  const db = "db"; // zusammengesetzt, damit die Suche unten nicht diese Beispiele findet
  for (const s of [`await ${db}.delete(t);`, `${db}.update(t).set({ a: f(1) });`, `t.after(() => ${db}.delete(t)); x.where(1)`, `${db}.update(t)\n  .set({ a: 1 })\n  .returning()`]) assert.equal(ohneEinschraenkung(s).length, 1, s);
  for (const s of [`await ${db}.delete(t).where(eq(t.id, id));`, `${db}.update(t)\n  .set({ a: f(1) })\n  .where(eq(t.id, id))`, `t.after(() => ${db}.delete(t).where(x))`]) assert.deepEqual(ohneEinschraenkung(s), [], s);
});

test("kein Test loescht oder aendert eine ganze Tabelle", () => {
  const dateien = readdirSync(ORDNER).filter((d) => d.endsWith(".mjs"));
  assert.ok(dateien.length > 700, `${dateien.length} Dateien`);
  const funde = dateien.flatMap((d) => {
    const text = readFileSync(new URL(d, ORDNER), "utf8");
    // Mit eigener Datenbank (tests/rlsRiegel.test.mjs) trifft er niemanden sonst.
    if (/create database/i.test(text) && d !== "nurEigeneZeilen.test.mjs") return [];
    return ohneEinschraenkung(text).map((s) => `${d}: ${s.replace(/\s+/g, " ").slice(0, 120)}`);
  });
  assert.deepEqual(funde, [], "mit .where(…) auf die eigenen Zeilen einschraenken");
});
