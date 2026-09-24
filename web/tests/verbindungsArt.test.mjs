// "Welchen Pooler nutzt Produktion?" war nur durch Nachsehen in Vercels
// Umgebungsvariablen zu beantworten — und das fuehrte zur falschen Antwort.
//
// Der lokal hinterlegte Produktions-String muss NICHT derselbe sein wie der in
// Vercel, und Supabase zeigt im Dashboard DREI Varianten nebeneinander. Genau
// das ist passiert: gemeldet wurde `db.<ref>.supabase.co:5432`, also die
// Direktverbindung aus dem Supabase-Dashboard — waehrend die App ueber den
// Pooler laeuft. Nachgewiesen ueber DNS: der direkte Host hat KEINEN A-Record,
// nur AAAA (IPv6-only), der Pooler hat IPv4. Eine App, die produktiv laeuft,
// kann also nicht ueber den direkten Host verbunden sein.
//
// Die Frage ist nicht akademisch: sie entscheidet, wie viele gleichzeitige
// Invocations moeglich sind, und damit ob Fan-out ueberhaupt gebaut werden
// darf.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const QUELLE = readFileSync(new URL("../db/index.ts", import.meta.url), "utf8");

/** Dieselbe Zuordnung wie verbindungsArt() — die Datei selbst laesst sich hier
 *  nicht laden (sie baut beim Import einen echten Verbindungspool auf). */
function art(host, port) {
  if (/(localhost|127\.0\.0\.1)/.test(host)) return "lokal";
  if (host.includes("pooler.supabase.com")) return port === "6543" ? "transaction-pooler" : "session-pooler";
  if (/^db\..*\.supabase\.co$/.test(host)) return "direkt";
  return "unbekannt";
}

test("die drei Supabase-Varianten werden unterschieden", async (t) => {
  await t.test("Transaction-Pooler", () => {
    assert.equal(art("aws-0-eu-central-2.pooler.supabase.com", "6543"), "transaction-pooler");
  });
  await t.test("Session-Pooler — gleicher Host, anderer Port", () => {
    // Der Unterschied ist NUR der Port. Wer auf den Host schaut, sieht ihn nicht.
    assert.equal(art("aws-0-eu-central-2.pooler.supabase.com", "5432"), "session-pooler");
  });
  await t.test("Direktverbindung", () => {
    assert.equal(art("db.poabzozwbovukuqpberh.supabase.co", "5432"), "direkt");
  });
  await t.test("und lokal", () => {
    assert.equal(art("localhost", "5432"), "lokal");
  });
});

test("die Obergrenzen stehen im Code, nicht im Kopf", async (t) => {
  await t.test("Transaction-Pooler erlaubt deutlich mehr als Session", () => {
    const tp = QUELLE.match(/art: "transaction-pooler", maxInvocations: (\d+)/);
    const sp = QUELLE.match(/art: "session-pooler", maxInvocations: (\d+)/);
    assert.ok(tp && sp, "die Obergrenzen fehlen");
    assert.ok(Number(tp[1]) > Number(sp[1]) * 5, `${tp[1]} vs ${sp[1]} — der Unterschied ist der ganze Punkt`);
  });

  await t.test("und der Rechenweg steht daneben", () => {
    // Eine Zahl ohne Herleitung wird beim naechsten Compute-Wechsel falsch,
    // ohne dass es jemand merkt.
    assert.match(QUELLE, /max_connections 60/);
    assert.match(QUELLE, /Pool Size, Vorgabe 15/);
    assert.match(QUELLE, /IPv6-only/);
  });
});

test("Zugangsdaten gehen NICHT in die Anzeige", async (t) => {
  const i = QUELLE.indexOf("export function verbindungsArt");
  const rumpf = QUELLE.slice(i, i + 1400);

  await t.test("nur Host und Port werden gelesen", () => {
    assert.match(rumpf, /u\.hostname/);
    assert.match(rumpf, /u\.port/);
  });

  await t.test("kein Benutzer, kein Passwort", () => {
    // Die Angabe steht auf /admin und landet damit in HTML, Screenshots und
    // Fehlerberichten.
    assert.equal(/u\.password|u\.username|connectionString/.test(rumpf), false);
  });

  await t.test("ein unlesbarer String stuerzt nicht ab", () => {
    // /admin ist die Seite, auf der man nachsieht, wenn etwas kaputt ist —
    // sie darf nicht an der Diagnose selbst scheitern.
    assert.match(rumpf, /catch \{/);
    assert.match(rumpf, /nicht lesbar/);
  });
});

test("/admin zeigt es an", async (t) => {
  const s = readFileSync(new URL("../app/admin/technik/page.tsx", import.meta.url), "utf8");
  await t.test("Host, Port und Art", () => {
    assert.match(s, /verbindungsArt\(\)/);
    assert.match(s, /\{v\.host\}:\{v\.port\} \(\{v\.art\}\)/);
  });
  await t.test("mit der Zahl gleichzeitiger Aufrufe", () => {
    assert.match(s, /gleichzeitige Aufrufe/);
  });
  await t.test("und beim Session-Pooler der Hinweis, was Fan-out braeuchte", () => {
    assert.match(s, /Transaction-Pooler \(Port 6543\)/);
  });
});
