// Der Hinweis beim ersten Besuch (Entscheid des Inhabers, 18.10.2026: ein
// Banner, „wenn jemand unsere seite öffnet“, Entwurf A „Hinweis“). Was er
// zusagt, muss stimmen:
//   - er behauptet keine Cookies, die es nicht gibt,
//   - er steht verborgen im HTML und erscheint nur mit Skript,
//   - „Nicht merken“ heisst wirklich: nichts gemerkt, nichts weitergegeben —
//     sofort auf dieser Seite und bei jedem spaeteren Besuch,
//   - die Antwort ist das Einzige, was die Website dauerhaft speichert
//     (web/tests/marketingHerkunft.test.mjs prueft den Schluessel).
// Geprueft wird public/bewegung.js selbst, in einer nachgebauten Seite (vm),
// nicht eine Beschreibung davon.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const SKRIPT = readFileSync(path.join(SITE, "public", "bewegung.js"), "utf8");
const KOMPONENTE = readFileSync(path.join(SITE, "components", "Hinweis.tsx"), "utf8");
const LAYOUT = readFileSync(path.join(SITE, "app", "layout.tsx"), "utf8");
const DATENSCHUTZ = readFileSync(path.join(SITE, "..", "web", "content", "datenschutz.md"), "utf8");
const OUT = path.join(SITE, "out");
const ohneBau = existsSync(path.join(OUT, "sitemap.xml")) ? false : "out/ fehlt — erst `npm run build`";
const APP = "https://app.sniixx.com";
const LOGIN = `${APP}/login?neu=1`;

function speicher(start, gesperrt) {
  const m = new Map(Object.entries(start));
  const sperre = () => {
    throw new Error("SecurityError: Speicher gesperrt");
  };
  return {
    m,
    getItem: gesperrt ? sperre : (k) => (m.has(k) ? m.get(k) : null),
    setItem: gesperrt ? sperre : (k, v) => void m.set(k, String(v)),
    removeItem: gesperrt ? sperre : (k) => void m.delete(k),
  };
}

/** Eine Seite mit einem Knopf in die App, einem Link auf der Website und dem Hinweis. */
function seite({ suche = "", verweis = "", lokal = {}, sitzung = {}, gesperrt = false } = {}) {
  let klick = null;
  const hinweis = {
    hidden: true,
    addEventListener: (art, f) => {
      if (art === "click") klick = f;
    },
  };
  const links = [
    { href: LOGIN, host: "app.sniixx.com" },
    { href: "https://sniixx.com/preise", host: "sniixx.com" },
  ];
  const lokalS = speicher(lokal, gesperrt);
  const sitzungS = speicher(sitzung, false);
  const umgebung = {
    document: {
      referrer: verweis,
      documentElement: { getAttribute: (n) => (n === "data-app" ? APP : null), classList: { add() {} } },
      querySelectorAll: (sel) => (sel === "a[href]" ? links : []),
      getElementById: (id) => (id === "hinweis" ? hinweis : null),
    },
    location: { search: suche, pathname: "/", host: "sniixx.com" },
    localStorage: lokalS,
    sessionStorage: sitzungS,
    URL,
    URLSearchParams,
  };
  // Ohne IntersectionObserver steigt das Skript nach Punkt 5 aus — Einblenden
  // und Zaehlen sind hier nicht die Frage.
  umgebung.window = umgebung;
  vm.runInNewContext(SKRIPT, umgebung);
  /** Ein Klick auf einen Knopf des Hinweises (data-hinweis) oder daneben (null). */
  const klicke = (wahl) => {
    assert.ok(klick, "der Hinweis hoert auf keinen Klick");
    const ziel = { closest: (sel) => (wahl !== null && sel === "[data-hinweis]" ? { getAttribute: (n) => (n === "data-hinweis" ? wahl : null) } : null) };
    klick({ target: ziel });
  };
  return { hinweis, links, lokal: lokalS.m, sitzung: sitzungS.m, klicke };
}

test("ohne Antwort: der Hinweis erscheint, die Herkunft wird gemerkt und an den App-Knopf gehaengt", () => {
  const s = seite({ suche: "?utm_source=instagram&fbclid=abc" });
  assert.equal(s.hinweis.hidden, false, "der Hinweis bleibt verborgen");
  assert.match(s.sitzung.get("sx_herkunft") ?? "", /utm_source=instagram&fbclid=abc&h_seite=%2F/);
  assert.equal(s.links[0].href, `${LOGIN}&utm_source=instagram&fbclid=abc&h_seite=%2F`);
  assert.equal(s.links[1].href, "https://sniixx.com/preise", "ein Link innerhalb der Website bekommt nichts");
  assert.equal(s.lokal.size, 0, "vor der Antwort speichert die Website nichts Dauerhaftes");
});

test("„Verstanden“: Hinweis weg, Antwort gemerkt, die Herkunft bleibt", () => {
  const s = seite({ suche: "?utm_source=instagram" });
  s.klicke("ok");
  assert.equal(s.hinweis.hidden, true);
  assert.equal(s.lokal.get("sx_hinweis"), "ok");
  assert.ok(s.sitzung.has("sx_herkunft"));
  assert.match(s.links[0].href, /utm_source=instagram/);
});

test("„Nicht merken“: sofort nichts mehr gemerkt und nichts weitergegeben", () => {
  const s = seite({ suche: "?gclid=xyz", verweis: "https://www.google.com/search?q=sniixx" });
  assert.match(s.links[0].href, /gclid=xyz.*h_ref=www\.google\.com/, "vorher: weitergegeben, samt Verweis");
  s.klicke("nein");
  assert.equal(s.hinweis.hidden, true);
  assert.equal(s.lokal.get("sx_hinweis"), "nein");
  assert.equal(s.sitzung.has("sx_herkunft"), false, "die gemerkte Herkunft steht noch im Tab");
  assert.equal(s.links[0].href, LOGIN, "der App-Knopf traegt die Herkunft noch");
});

test("„Nicht merken“ gilt auch beim naechsten Besuch — kein Hinweis, nichts gemerkt, nichts weitergegeben", () => {
  const neu = seite({ suche: "?utm_source=instagram&gclid=xyz", verweis: "https://www.instagram.com/", lokal: { sx_hinweis: "nein" } });
  assert.equal(neu.hinweis.hidden, true, "der Hinweis fragt wieder, obwohl die Antwort bekannt ist");
  assert.equal(neu.sitzung.has("sx_herkunft"), false);
  assert.equal(neu.links[0].href, LOGIN);
  // Auch was ein frueherer Stand im Tab liegen liess, geht nicht mehr hinaus.
  const alt = seite({ lokal: { sx_hinweis: "nein" }, sitzung: { sx_herkunft: "utm_source=alt&h_seite=%2F" } });
  assert.equal(alt.links[0].href, LOGIN);
});

// Der QR-Code eines Flyers fuehrt auf die Website und traegt seinen
// Aktionscode als einladung (druck/qrZiel.mjs). Die Website reicht ihn wie die
// Kampagne an die Knoepfe in die App, /login traegt ihn ins Feld — sonst gaebe
// der Scan nur die normale Probezeit. Den ganzen Weg spielt
// web/tests/aktionscodes.test.mjs nach.
test("der Code eines Flyers (einladung) geht mit an den App-Knopf und bleibt fuer den Tab — nach „Nicht merken“ nicht mehr", () => {
  const s = seite({ suche: "?utm_source=runclub&utm_medium=flyer&utm_campaign=flyer-x&einladung=CHLAUSLAUF" });
  assert.equal(s.links[0].href, `${LOGIN}&utm_source=runclub&utm_medium=flyer&utm_campaign=flyer-x&einladung=CHLAUSLAUF&h_seite=%2F`);
  assert.match(s.sitzung.get("sx_herkunft") ?? "", /einladung=CHLAUSLAUF/, "nach einem Klick auf /preise waere der Code weg");
  assert.equal(s.links[1].href, "https://sniixx.com/preise", "ein Link innerhalb der Website bekommt auch den Code nicht");
  s.klicke("nein");
  assert.equal(s.links[0].href, LOGIN, "„Nicht merken“, und der Code geht trotzdem mit");
  assert.equal(s.sitzung.has("sx_herkunft"), false);
  const spaeter = seite({ suche: "?einladung=CHLAUSLAUF", lokal: { sx_hinweis: "nein" } });
  assert.equal(spaeter.links[0].href, LOGIN, "„Nicht merken“ gilt auch fuer den Code beim naechsten Besuch");
});

test("ein Code allein reicht — hinaus gehen nur Buchstaben und Ziffern, hoechstens 40", () => {
  const s = seite({ suche: `?einladung=${encodeURIComponent('chlaus-lauf"><b>')}` });
  assert.equal(s.links[0].href, `${LOGIN}&einladung=chlauslaufb&h_seite=%2F`);
  const lang = seite({ suche: `?einladung=${"A".repeat(60)}` });
  assert.equal(lang.links[0].href, `${LOGIN}&einladung=${"A".repeat(40)}&h_seite=%2F`);
  const leer = seite({ suche: "?einladung=%20-%20" });
  assert.equal(leer.links[0].href, LOGIN, "ein Code ohne ein einziges Zeichen haengt nichts an");
});

test("Antwort „Verstanden“ bekannt: kein Hinweis, die Herkunft geht weiter wie bisher", () => {
  const s = seite({ suche: "?utm_source=newsletter", lokal: { sx_hinweis: "ok" } });
  assert.equal(s.hinweis.hidden, true);
  assert.match(s.links[0].href, /utm_source=newsletter/);
});

test("ein Klick daneben schliesst nichts und speichert nichts", () => {
  const s = seite();
  s.klicke(null);
  assert.equal(s.hinweis.hidden, false);
  assert.equal(s.lokal.size, 0);
});

test("gesperrter Speicher (privates Fenster, blockierte Websitedaten): der Hinweis erscheint und laesst sich schliessen", () => {
  const s = seite({ gesperrt: true });
  assert.equal(s.hinweis.hidden, false);
  assert.doesNotThrow(() => s.klicke("nein"));
  assert.equal(s.hinweis.hidden, true, "ohne Speicher bliebe der Hinweis stehen");
});

test("der Hinweis behauptet keine Cookies, die es nicht gibt, und kennt kein Signalrot", () => {
  const text = KOMPONENTE.replace(/\/\*[\s\S]*?\*\//g, "");
  assert.match(text, /Diese Seite setzt keine Cookies/);
  assert.doesNotMatch(text, /verwende[nt]?\s+(wir\s+)?Cookies|Cookies\s+(akzeptieren|zulassen|erlauben)|alle\s+akzeptieren/i);
  assert.match(text, /data-hinweis="ok"/);
  assert.match(text, /data-hinweis="nein"/);
  assert.doesNotMatch(text, /knopf-voll|akzent-flaeche/, "Signalrot gehoert dem Weg ins Konto, nicht dem Hinweis");
});

test("der Hinweis steht verborgen im HTML, gleich nach dem Sprung zum Inhalt", () => {
  assert.match(KOMPONENTE, /<section id="hinweis"[^>]*\bhidden>/, "ohne `hidden` stuende er auch ohne Skript da — und liesse sich nicht schliessen");
  const sprung = LAYOUT.indexOf('className="sprung"');
  const hinweis = LAYOUT.indexOf("<Hinweis />");
  const kopf = LAYOUT.indexOf("<Kopf />");
  assert.ok(sprung > 0 && hinweis > sprung && kopf > hinweis, "Reihenfolge im Layout: Sprung, Hinweis, Kopfzeile");
});

test("die Datenschutzerklaerung nennt den Hinweis und was „Nicht merken“ bewirkt", () => {
  assert.match(DATENSCHUTZ, /Hinweis unten auf der Website/);
  assert.match(DATENSCHUTZ, /„Nicht merken“, merkt sie sich davon nichts mehr und gibt nichts weiter/);
  assert.match(DATENSCHUTZ, /Antwort auf den Hinweis beim ersten Besuch/);
});

test("jede exportierte Seite traegt den Hinweis genau einmal, verborgen", { skip: ohneBau }, () => {
  const seiten = [];
  const sammle = (dir) => {
    for (const n of readdirSync(dir)) {
      const p = path.join(dir, n);
      if (statSync(p).isDirectory()) sammle(p);
      else if (n.endsWith(".html")) seiten.push(p);
    }
  };
  sammle(OUT);
  assert.ok(seiten.length > 5, "kaum Seiten im Export");
  for (const p of seiten) {
    const html = readFileSync(p, "utf8");
    const treffer = html.match(/<section id="hinweis"[^>]*>/g) ?? [];
    assert.equal(treffer.length, 1, `${path.relative(OUT, p)}: ${treffer.length}x der Hinweis`);
    assert.match(treffer[0], /\shidden(=""|\s|>)/, `${path.relative(OUT, p)}: der Hinweis steht ohne hidden im HTML`);
  }
});
