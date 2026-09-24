// Was eine Suchmaschine von der App aufnehmen darf, und was ohne Anmeldung
// erreichbar sein muss (robots.txt, security.txt) — seit 24.09.2026.
//
// Gemessen vorher: kein noindex irgendwo, /robots.txt und
// /.well-known/security.txt leiteten auf /login. Die Regel steht in
// lib/indexierung.ts, der Proxy setzt sie an einer Stelle.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { robotsKopf, appIstGesicht, GESICHT } from "../lib/indexierung.ts";

const WEB = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const lies = (rel) => readFileSync(path.join(WEB, rel), "utf8");

test("heute (App auf sniixx.com): nur Startseite und Rechtstexte duerfen in den Index", () => {
  const heute = "https://sniixx.com";
  assert.equal(appIstGesicht(heute), true);
  for (const p of ["/start", "/start/", "/datenschutz", "/impressum", "/agb"]) {
    assert.equal(robotsKopf(p, heute), null, `${p} muss in den Index duerfen`);
  }
  // Alles, was ohne Konto erreichbar ist, aber nicht in den Index gehoert —
  // die Einladungsseite zeigt den Vornamen des Einladenden.
  for (const p of ["/login", "/passwort-neu", "/willkommen", "/freunde/einladung/abc123", "/plan", "/coach", "/api/health", "/"]) {
    assert.equal(robotsKopf(p, heute), "noindex", `${p} darf nicht in den Index`);
  }
  // Kein Praefix: eine aehnlich benannte Seite ist nicht die Startseite.
  for (const p of ["/startseite", "/agb-alt", "/datenschutz/intern"]) {
    assert.equal(robotsKopf(p, heute), "noindex", `${p} rutscht als Praefix durch`);
  }
});

test("nach dem Wechsel (App auf app.sniixx.com): nichts von der App in den Index", () => {
  // Sonst stuenden /start und die Rechtstexte zweimal im Index: von der
  // Website auf sniixx.com und von der App. Genau die Seiten, die heute
  // erlaubt sind, muessen hier also fallen — sonst misst der Test nichts.
  for (const url of ["https://app.sniixx.com", "http://localhost:3000", "https://ai-coach-git-release.vercel.app"]) {
    assert.equal(appIstGesicht(url), false, url);
    for (const p of GESICHT) assert.equal(robotsKopf(p, url), "noindex", `${p} unter ${url}`);
  }
  // Eine Unterdomaene mit "sniixx.com" im Namen ist nicht die Hauptdomain.
  assert.equal(appIstGesicht("https://sniixx.com.example.org"), false);
});

test("der Proxy setzt den Kopf fuer JEDE seiner Antworten, an einer Stelle", () => {
  const quelle = lies("proxy.ts");
  const start = quelle.indexOf("export default async function proxy(");
  assert.ok(start >= 0, "die Proxy-Funktion ist nicht zu finden");
  const ende = quelle.indexOf("\n}\n", start);
  assert.ok(ende > start, "das Ende der Proxy-Funktion ist nicht zu finden");
  const rumpf = quelle.slice(start, ende);
  // Die Rueckgabewege liegen alle in vorabsicht(); die Proxy-Funktion nimmt
  // deren Antwort, setzt den Kopf und gibt GENAU DIESES Objekt zurueck.
  assert.match(rumpf, /const antwort = await vorabsicht\(request\);/);
  assert.match(rumpf, /robotsKopf\(request\.nextUrl\.pathname, publicAppUrl\(\)\)/);
  assert.match(rumpf, /antwort\.headers\.set\("X-Robots-Tag", robots\)/);
  assert.equal((rumpf.match(/return /g) ?? []).length, 1, "die Proxy-Funktion darf nur einen Rueckgabeweg haben");
  assert.match(rumpf, /return antwort;/);
  assert.equal((quelle.match(/export default/g) ?? []).length, 1);
});

function proxyMuster() {
  const zeile = lies("proxy.ts").split("\n").find((z) => z.includes("matcher:"));
  assert.ok(zeile, "matcher-Zeile in proxy.ts nicht gefunden");
  return new RegExp("^" + JSON.parse(zeile.slice(zeile.indexOf("["), zeile.lastIndexOf("]") + 1))[0] + "$");
}

test("robots.txt und security.txt laufen nicht durch die Anmeldung, Nachbarn schon", () => {
  const laeuftDurch = (p) => proxyMuster().test(p);
  for (const p of ["/robots.txt", "/.well-known/security.txt"]) assert.equal(laeuftDurch(p), false, `${p} landet auf /login`);
  for (const p of ["/robots", "/robots.txt.bak", "/.well-known/security.txt.bak", "/.well-known/change-password", "/plan"]) {
    assert.equal(laeuftDurch(p), true, `${p} umgeht den Proxy`);
  }
});

test("robots.txt der App erlaubt das Abrufen — sonst saehe eine Suchmaschine das noindex nie", async () => {
  const { default: robots } = await import("../app/robots.ts");
  const r = robots();
  const regeln = Array.isArray(r.rules) ? r.rules : [r.rules];
  assert.equal(regeln.length, 1);
  assert.equal(regeln[0].userAgent, "*");
  assert.equal(regeln[0].allow, "/");
  assert.equal(regeln[0].disallow, undefined, "ein Disallow liesse bekannte Adressen als blosse URL im Index");
});

test("security.txt: dieselbe Datei fuer App und Website, gueltig und nicht abgelaufen", () => {
  const app = readFileSync(path.join(WEB, "public/.well-known/security.txt"));
  const website = readFileSync(path.join(WEB, "../site/public/.well-known/security.txt"));
  assert.ok(app.equals(website), "App und Website liefern verschiedene security.txt");
  const text = app.toString("utf8");
  assert.ok(!/[^\x09\x0a\x0d\x20-\x7e]/.test(text), "nur ASCII: die Datei wird per curl gelesen, teils ohne Zeichensatz");
  assert.match(text, /^Contact: mailto:info@sniixx\.com$/m);
  const ablauf = /^Expires: (\S+)$/m.exec(text)?.[1];
  assert.ok(ablauf, "Expires fehlt (Pflichtfeld nach RFC 9116)");
  const bis = Date.parse(ablauf);
  assert.ok(Number.isFinite(bis), `Expires ist kein Datum: ${ablauf}`);
  const tage = (bis - Date.now()) / 86_400_000;
  // Die Erinnerung: 30 Tage vor dem Ablauf wird dieser Test rot. Dann das
  // Datum um hoechstens ein Jahr vorruecken — laenger erlaubt die RFC nicht.
  assert.ok(tage > 30, `security.txt laeuft in ${Math.floor(tage)} Tagen ab — Expires vorruecken`);
  assert.ok(tage < 366, "Expires liegt mehr als ein Jahr in der Zukunft (RFC 9116)");
});

test("Linkvorschau der App: ein Bild in 1200x630 mit Alt-Text", () => {
  const png = readFileSync(path.join(WEB, "app/opengraph-image.png"));
  assert.equal(png.toString("ascii", 1, 4), "PNG");
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
  assert.ok(lies("app/opengraph-image.alt.txt").trim().length > 20, "Alt-Text fehlt");
});

test("kein Seitentitel der App nennt die Marke selbst — die Vorlage im Layout haengt sie an", () => {
  // "Zugang · Sniixx" wurde mit der Vorlage "%s — Sniixx" zu
  // "Zugang · Sniixx — Sniixx", im Reiter und in jeder Linkvorschau.
  const seiten = [];
  const sammle = (d) => {
    for (const n of readdirSync(d)) {
      const p = path.join(d, n);
      if (statSync(p).isDirectory()) sammle(p);
      else if (/^(page|layout)\.tsx$/.test(n)) seiten.push(p);
    }
  };
  sammle(path.join(WEB, "app"));
  assert.ok(seiten.length > 20, `nur ${seiten.length} Seiten gefunden`);
  const funde = seiten.flatMap((p) => {
    const q = readFileSync(p, "utf8");
    return [...q.matchAll(/\btitle:\s*["'`]([^"'`]*Sniixx[^"'`]*)["'`]/g)]
      .map((m) => m[1])
      // Der Standardtitel und der Name unter dem Home-Symbol stehen ohne Vorlage.
      .filter((t) => !(p.endsWith(path.join("app", "layout.tsx")) && (t.startsWith("Sniixx —") || t === "Sniixx")))
      .map((t) => `${path.relative(WEB, p)}: ${t}`);
  });
  assert.deepEqual(funde, []);
});
