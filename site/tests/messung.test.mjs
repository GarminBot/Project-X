// Besuche zaehlen (Vercel Web Analytics, 22.12.2026). Bis dahin sagte die
// Fusszeile „misst nur, ob jemand kommt“, und auf der Website lief kein
// Zaehlskript: im Vercel-Projekt eingeschaltet seit September, null Aufrufe.
// Entscheid von Fynn: alle zaehlen, „Nicht merken“ schaltet es ab. Dann muss
// stimmen:
//   - gezaehlt wird vor der Antwort und nach „Verstanden“, nie nach „Nicht merken“,
//   - hinaus gehen Pfad und utm_, nie Klick-Kennung oder Einladungscode,
//   - der Hinweis und die Datenschutzerklaerung sagen es.
// Geprueft wird public/bewegung.js selbst, in einer nachgebauten Seite (vm).
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const lies = (...p) => readFileSync(path.join(SITE, ...p), "utf8");
const SKRIPT = lies("public", "bewegung.js");
const OUT = path.join(SITE, "out");
const ohneBau = existsSync(path.join(OUT, "sitemap.xml")) ? false : "out/ fehlt — erst `npm run build`";

/** Laedt bewegung.js auf einer Seite; gibt die geladenen Skripte und window.vaq zurueck. */
function besuch({ pfad = "/preise", suche = "", anker = "", hinweis = null, gesperrt = false } = {}) {
  const geladen = [];
  const speicher = {
    getItem: () => {
      if (gesperrt) throw new Error("SecurityError: Speicher gesperrt");
      return hinweis;
    },
    setItem() {},
    removeItem() {},
  };
  const umgebung = {
    document: {
      referrer: "",
      documentElement: { getAttribute: () => null, classList: { add() {} } },
      head: { appendChild: (el) => void geladen.push(el) },
      createElement: (art) => ({ art }),
      querySelector: () => null,
      querySelectorAll: () => [],
      getElementById: () => null,
    },
    location: { origin: "https://sniixx.com", host: "sniixx.com", pathname: pfad, search: suche, href: `https://sniixx.com${pfad}${suche}${anker}` },
    localStorage: speicher,
    sessionStorage: speicher,
    URL,
    URLSearchParams,
  };
  umgebung.window = umgebung;
  vm.runInNewContext(SKRIPT, umgebung);
  return { geladen, vaq: umgebung.vaq, href: umgebung.location.href };
}

/** Die Adresse, die Vercel bekommt: genau der Weg des Zaehlskripts, vaq → beforeSend. */
function gemeldet(b) {
  const vor = b.vaq.filter(([art]) => art === "beforeSend");
  assert.equal(vor.length, 1, "genau ein beforeSend");
  const e = vor[0][1]({ type: "pageview", url: b.href });
  assert.ok(e, "beforeSend verwirft den Aufruf — dann wuerde nichts gezaehlt");
  assert.equal(e.type, "pageview");
  return e.url;
}

test("gezaehlt wird vor der Antwort, nach „Verstanden“ und bei gesperrtem Speicher — je genau einmal", () => {
  for (const fall of [{}, { hinweis: "ok" }, { gesperrt: true }]) {
    const b = besuch(fall);
    assert.deepEqual(
      b.geladen.map((s) => [s.art, s.src]),
      [["script", "/_vercel/insights/script.js"]],
      JSON.stringify(fall),
    );
  }
});

test("nach „Nicht merken“ laedt das Zaehlskript nicht", () => {
  const b = besuch({ hinweis: "nein", suche: "?utm_source=instagram" });
  assert.deepEqual(b.geladen, []);
  assert.equal(b.vaq, undefined);
});

test("Vercel bekommt Pfad und utm_, keine Klick-Kennung, keinen Code, keinen Anker", () => {
  assert.equal(gemeldet(besuch()), "https://sniixx.com/preise");
  assert.equal(gemeldet(besuch({ pfad: "/" })), "https://sniixx.com/");
  assert.equal(
    gemeldet(besuch({ suche: "?gclid=a1&fbclid=b2&utm_source=run%20club&einladung=ROBIN7&aktion=X&utm_campaign=flyer&mail=a@b.ch", anker: "#oben" })),
    "https://sniixx.com/preise?utm_source=run%20club&utm_campaign=flyer",
  );
  assert.equal(gemeldet(besuch({ suche: "?ttclid=c3&einladung=ROBIN7" })), "https://sniixx.com/preise");
});

test("Hinweis und Datenschutzerklaerung nennen das Zaehlen und wie man es abschaltet", () => {
  const hinweis = lies("components", "Hinweis.tsx").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.match(hinweis, /zählt Besuche/);
  assert.match(hinweis, /„Nicht merken“ schaltet beides ab/);
  const ds = lies("..", "web", "content", "datenschutz.md");
  assert.match(ds, /Auf sniixx\.com gehen von der Adresse nur die aufgerufene Seite und Kampagnen-Angaben \(`utm_…`\) mit, keine Klick-Kennung und kein Code/);
  assert.match(ds, /„Nicht merken“, zählt die Website deine weiteren Aufrufe nicht mehr/);
});

test("kein Zaehlskript als Tag im HTML — es liefe auch nach „Nicht merken“", { skip: ohneBau }, () => {
  assert.doesNotMatch(lies("app", "layout.tsx"), /@vercel\/analytics|<script[^>]*_vercel/);
  const seiten = readdirSync(OUT).filter((n) => n.endsWith(".html"));
  assert.ok(seiten.length > 5, "kaum Seiten im Export");
  for (const n of seiten) assert.ok(!readFileSync(path.join(OUT, n), "utf8").includes("_vercel/insights"), n);
});
