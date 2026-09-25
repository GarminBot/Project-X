// Die installierbare Web-App (PWA): Manifest, Icons, Proxy-Ausnahmen,
// Service Worker, Offline-Seite, Plattform-Erkennung.
//
// Was hier geprueft wird, laesst sich im Browser nur muehsam sehen — ein
// schwarzer Eckrand auf dem iPhone faellt erst nach "Zum Home-Bildschirm"
// auf, ein 307 auf /manifest.webmanifest erst daran, dass Chrome die
// Installation nie anbietet. Deshalb hier gegen die Dateien und das
// VERHALTEN des Workers (in einer Attrappe ausgefuehrt), nicht gegen Text.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import vm from "node:vm";
import sharp from "sharp";
import manifest from "../app/manifest.ts";
import { erkenneInstallLage, HINTERGRUND, INSTALL_TEXTE, INSTALLIERBAR_EREIGNIS } from "../lib/pwa.ts";

const wurzel = (p) => new URL("../" + p, import.meta.url);
const lies = (p) => readFileSync(wurzel(p), "utf8");

/** Ein Pixel als [r,g,b,a]. */
async function pixel(pfad, x, y) {
  const { data, info } = await sharp(wurzel(pfad).pathname.replace(/^\/([A-Z]:)/, "$1"))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const xx = x < 0 ? info.width + x : x;
  const yy = y < 0 ? info.height + y : y;
  const i = (yy * info.width + xx) * info.channels;
  return Array.from(data.subarray(i, i + 4));
}

async function masse(pfad) {
  const m = await sharp(wurzel(pfad).pathname.replace(/^\/([A-Z]:)/, "$1")).metadata();
  return { breite: m.width, hoehe: m.height };
}

// ── Manifest ──────────────────────────────────────────────────────────────

test("Manifest: eigenes Fenster, Startadresse an der Wurzel, Icons vorhanden und in der angegebenen Groesse", async () => {
  const m = manifest();
  assert.equal(m.display, "standalone");
  assert.equal(m.start_url, "/");
  assert.equal(m.scope, "/");
  assert.equal(m.short_name, "Sniixx");
  assert.ok(m.icons.length >= 2);
  for (const icon of m.icons) {
    const datei = "public" + icon.src;
    assert.ok(existsSync(wurzel(datei)), `${icon.src} fehlt in public/ — npm run marke`);
    const { breite, hoehe } = await masse(datei);
    assert.equal(`${breite}x${hoehe}`, icon.sizes, `${icon.src}: Groesse im Manifest stimmt nicht mit der Datei`);
  }
  // Chromium verlangt fuer die Installation ein 192er und ein 512er "any".
  const any = m.icons.filter((i) => !i.purpose || i.purpose === "any").map((i) => i.sizes);
  assert.ok(any.includes("192x192") && any.includes("512x512"), "192 und 512 als purpose any noetig");
  for (const s of m.shortcuts ?? []) {
    assert.ok(s.url.startsWith("/"), "Shortcut-Ziel muss im Scope liegen");
    for (const icon of s.icons ?? []) assert.ok(existsSync(wurzel("public" + icon.src)), `Shortcut-Icon ${icon.src} fehlt`);
  }
});

test("Manifest: das maskable-Icon ist bis in die Ecken gefuellt (Android schneidet selbst)", async () => {
  const m = manifest();
  const maskable = m.icons.find((i) => i.purpose === "maskable");
  assert.ok(maskable, "kein maskable-Icon — Android zeigt sonst einen Rand um die Kachel");
  const ecke = await pixel("public" + maskable.src, 0, 0);
  assert.equal(ecke[3], 255, "Ecke des maskable-Icons ist durchsichtig");
  // Die Farbe der Kachel aus dem Zeichen (public/marke/sniixx.svg, seit dem
  // 25.09.2026 das ii auf Signalrot #d92b20, im 100er-Raster).
  const kachel = lies("public/marke/sniixx.svg").match(/<rect width="100" height="100" rx="[\d.]+" fill="#([0-9a-f]{6})"/i);
  assert.ok(kachel, "Kachel in sniixx.svg nicht gefunden");
  const soll = [0, 2, 4].map((i) => parseInt(kachel[1].slice(i, i + 2), 16));
  assert.deepEqual(ecke.slice(0, 3), soll, "Ecke des maskable-Icons hat nicht die Farbe der Kachel");
});

test("Farben: Manifest und theme-color sind die Grundflaeche aus globals.css, nicht erfunden", () => {
  const css = lies("app/globals.css");
  const werte = new Set([...css.matchAll(/--background:\s*(#[0-9a-fA-F]{6})/g)].map((m) => m[1].toLowerCase()));
  assert.ok(werte.has(HINTERGRUND.hell), `HINTERGRUND.hell ${HINTERGRUND.hell} steht nicht als --background in globals.css`);
  assert.ok(werte.has(HINTERGRUND.dunkel), `HINTERGRUND.dunkel ${HINTERGRUND.dunkel} steht nicht als --background in globals.css`);
  const m = manifest();
  assert.equal(m.theme_color, HINTERGRUND.hell);
  assert.equal(m.background_color, HINTERGRUND.hell);
});

// ── Icons nach Dateikonvention ────────────────────────────────────────────

test("apple-icon.png: 180 px und OHNE durchsichtige Ecken (iOS legt Transparenz auf schwarz)", async () => {
  const { breite, hoehe } = await masse("app/apple-icon.png");
  assert.equal(`${breite}x${hoehe}`, "180x180");
  for (const [x, y] of [
    [0, 0],
    [-1, 0],
    [0, -1],
    [-1, -1],
  ]) {
    const p = await pixel("app/apple-icon.png", x, y);
    assert.equal(p[3], 255, `Ecke (${x},${y}) ist durchsichtig — auf dem iPhone waere sie schwarz`);
  }
});

test("favicon.ico ist das Sniixx-Zeichen (PNG-in-ICO), nicht mehr das Next-Standarddreieck", () => {
  const b = readFileSync(wurzel("app/favicon.ico"));
  assert.equal(b.readUInt16LE(2), 1, "ICO-Typ");
  const anzahl = b.readUInt16LE(4);
  assert.ok(anzahl >= 2, "mindestens 16 und 32 px");
  for (let i = 0; i < anzahl; i++) {
    const versatz = b.readUInt32LE(6 + 16 * i + 12);
    assert.equal(b.subarray(versatz, versatz + 4).toString("hex"), "89504e47", `Eintrag ${i} ist kein PNG`);
  }
  assert.notEqual(b.length, 25931, "das ist die Groesse des create-next-app-Favicons");
  assert.ok(existsSync(wurzel("app/icon.png")), "app/icon.png fehlt (Tab-Symbol)");
});

// ── Proxy ─────────────────────────────────────────────────────────────────

function proxyMuster() {
  const quelle = lies("proxy.ts");
  const zeile = quelle.split("\n").find((z) => z.includes("matcher:"));
  assert.ok(zeile, "matcher-Zeile in proxy.ts nicht gefunden");
  const roh = zeile.slice(zeile.indexOf("["), zeile.lastIndexOf("]") + 1);
  return new RegExp("^" + JSON.parse(roh)[0] + "$");
}

test("Proxy: Manifest, Service Worker, Offline-Seite und Icons laufen NICHT durch die Anmeldung", () => {
  const laeuftDurch = (p) => proxyMuster().test(p);
  for (const p of ["/manifest.webmanifest", "/sw.js", "/offline.html", "/apple-icon.png", "/icon.png", "/favicon.ico", "/marke/sniixx-maskable-512.png"]) {
    assert.equal(laeuftDurch(p), false, `${p} landet auf /login — damit gibt es keine Installation`);
  }
  // Die Gegenrichtung: eine SEITE mit aehnlichem Namen bleibt geschuetzt.
  for (const p of ["/sw", "/offline", "/manifest", "/plan", "/api/coach"]) {
    assert.equal(laeuftDurch(p), true, `${p} umgeht den Proxy`);
  }
});

// ── Service Worker: Verhalten in einer Attrappe ───────────────────────────

function ladeWorker({ netz }) {
  const quelle = lies("public/sw.js");
  const handler = {};
  const abgelegt = new Map();
  const geloescht = [];
  const cache = {
    add: async (req) => {
      abgelegt.set(req.url, { offlineSeite: true, url: req.url });
    },
    put: async () => {
      throw new Error("der Worker darf nichts ausser der Offline-Seite ablegen");
    },
  };
  const ctx = {
    self: { addEventListener: (n, f) => (handler[n] = f), skipWaiting: async () => {}, clients: { claim: async () => {} } },
    caches: {
      open: async () => cache,
      keys: async () => ["sniixx-uralt", "sniixx-offline-v1"],
      delete: async (k) => (geloescht.push(k), true),
      match: async (url) => abgelegt.get(url),
    },
    fetch: netz,
    Request: class {
      constructor(url, init) {
        this.url = url;
        this.init = init;
      }
    },
    Response: class {
      constructor(body, init) {
        this.body = body;
        this.status = init?.status ?? 200;
      }
    },
  };
  vm.runInNewContext(quelle, ctx);
  return { handler, abgelegt, geloescht };
}

const warte = (fn) => {
  let p;
  fn({ waitUntil: (x) => (p = x) });
  return p;
};

test("Worker: legt beim Installieren genau die Offline-Seite ab, und die Datei existiert", async () => {
  const { handler, abgelegt } = ladeWorker({ netz: async () => ({ ok: true }) });
  await warte(handler.install);
  assert.deepEqual([...abgelegt.keys()], ["/offline.html"]);
  assert.ok(existsSync(wurzel("public/offline.html")));
});

test("Worker: raeumt beim Aktivieren nur fremde Versionen weg", async () => {
  const { handler, geloescht } = ladeWorker({ netz: async () => ({ ok: true }) });
  await warte(handler.activate);
  assert.deepEqual(geloescht, ["sniixx-uralt"]);
});

test("Worker: fasst nur Navigationen an — Skripte, Bilder, API laufen vorbei", async () => {
  const { handler } = ladeWorker({ netz: async () => ({ ok: true }) });
  let beantwortet = false;
  for (const mode of ["cors", "no-cors", "same-origin"]) {
    handler.fetch({ request: { mode, url: "https://sniixx.com/api/coach" }, respondWith: () => (beantwortet = true) });
  }
  assert.equal(beantwortet, false, "eine Nicht-Navigation wurde beantwortet — damit haette der Worker Einfluss auf Daten");
});

test("Worker: Navigation mit Netz geht UNVERAENDERT durch (kein Zwischenspeicher, kein alter Stand)", async () => {
  const antwort = { status: 200, body: "frisch vom Server" };
  const { handler, abgelegt } = ladeWorker({ netz: async () => antwort });
  await warte(handler.install);
  let ergebnis;
  handler.fetch({ request: { mode: "navigate", url: "https://sniixx.com/plan" }, respondWith: (p) => (ergebnis = p) });
  assert.equal(await ergebnis, antwort, "die Antwort muss dasselbe Objekt sein — nichts dazwischen");
  assert.deepEqual([...abgelegt.keys()], ["/offline.html"], "die Seite wurde abgelegt");
});

test("Worker: Navigation ohne Netz liefert die Offline-Seite", async () => {
  const { handler } = ladeWorker({
    netz: async () => {
      throw new TypeError("Failed to fetch");
    },
  });
  await warte(handler.install);
  let ergebnis;
  handler.fetch({ request: { mode: "navigate", url: "https://sniixx.com/coach" }, respondWith: (p) => (ergebnis = p) });
  const r = await ergebnis;
  assert.equal(r.offlineSeite, true);
});

test("Worker: ohne abgelegte Seite gibt es eine ehrliche 503, keinen Absturz", async () => {
  const { handler } = ladeWorker({
    netz: async () => {
      throw new TypeError("Failed to fetch");
    },
  });
  // install bewusst NICHT ausgefuehrt — Cache leer.
  let ergebnis;
  handler.fetch({ request: { mode: "navigate", url: "https://sniixx.com/" }, respondWith: (p) => (ergebnis = p) });
  const r = await ergebnis;
  assert.equal(r.status, 503);
});

// ── Offline-Seite ─────────────────────────────────────────────────────────

test("Offline-Seite laedt nichts von aussen und nutzt nur Farben aus globals.css", () => {
  const html = lies("public/offline.html");
  assert.doesNotMatch(html, /<link[^>]+href=/i, "ein <link> laedt offline nichts");
  assert.doesNotMatch(html, /src=["']https?:/i, "externe Quelle");
  assert.doesNotMatch(html, /@import|url\(/i, "externe Schrift oder Grafik im Stylesheet");
  assert.match(html, /Nochmals versuchen/);
  // Erlaubt: die Tokens aus globals.css und die Farben des Zeichens, das auf
  // der Seite steht (public/marke/sniixx.svg) — sonst nichts Erfundenes.
  const erlaubt = (lies("app/globals.css") + lies("public/marke/sniixx.svg")).toLowerCase();
  const farben = new Set([...html.matchAll(/#[0-9a-fA-F]{6}\b/g)].map((m) => m[0].toLowerCase()));
  assert.ok(farben.size >= 6, "die Offline-Seite hat ihre Farben verloren");
  for (const f of farben) assert.ok(erlaubt.includes(f), `Farbe ${f} in offline.html kommt weder in globals.css noch im Zeichen vor`);
});

// ── Layout-Verdrahtung ────────────────────────────────────────────────────

test("Layout: Apple-Meta, theme-color je Schema, PwaStart und das Kopf-Skript mit der Aufforderung", () => {
  const layout = lies("app/layout.tsx");
  assert.match(layout, /appleWebApp:\s*\{\s*capable:\s*true/, "apple-mobile-web-app-capable fehlt — iOS oeffnet sonst Safari statt ein App-Fenster");
  assert.match(layout, /export const viewport/, "theme-color je Schema fehlt");
  assert.match(layout, /<PwaStart \/>/, "PwaStart nicht eingebunden — kein Service Worker, kein theme-color-Abgleich");
  // Das Kopf-Skript muss VOR der Hydrierung horchen — deshalb im inline-Skript.
  const kopf = layout.slice(layout.indexOf("dangerouslySetInnerHTML"), layout.indexOf("</head>"));
  assert.match(kopf, /beforeinstallprompt/, "die Aufforderung wird nicht im Kopf-Skript festgehalten");
  assert.match(kopf, /__sniixxInstall/, "die Aufforderung landet nicht dort, wo lib/pwa.ts sie liest");
  assert.ok(kopf.includes("INSTALLIERBAR_EREIGNIS") || kopf.includes(INSTALLIERBAR_EREIGNIS), "das gemeldete Ereignis passt nicht zu lib/pwa.ts");
  assert.ok(existsSync(wurzel("app/manifest.ts")), "app/manifest.ts fehlt — Next verlinkt das Manifest nur aus der Dateikonvention");
});

// ── Plattform-Erkennung ───────────────────────────────────────────────────

const UA = {
  chromeWin: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
  edgeWin: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0",
  firefoxWin: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:130.0) Gecko/20100101 Firefox/130.0",
  safariMac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15",
  chromeMac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1",
  chromeIphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/128.0 Mobile/15E148 Safari/604.1",
  ipadOs: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15",
  android: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36",
};
const lage = (userAgent, extra = {}) => erkenneInstallLage({ userAgent, standalone: false, aufforderung: false, maxTouchPoints: 0, ...extra });

test("Erkennung: laeuft es schon als App, zaehlt nichts anderes", () => {
  assert.equal(lage(UA.iphone, { standalone: true, aufforderung: true }), "installiert");
});

test("Erkennung: eine Aufforderung des Browsers schlaegt jede Anleitung", () => {
  assert.equal(lage(UA.chromeWin, { aufforderung: true }), "aufforderung");
  assert.equal(lage(UA.android, { aufforderung: true }), "aufforderung");
});

test("Erkennung: iPhone, Chrome auf dem iPhone und iPadOS (meldet sich als Mac mit Touch) → Teilen-Geste", () => {
  assert.equal(lage(UA.iphone), "ios");
  assert.equal(lage(UA.chromeIphone), "ios");
  assert.equal(lage(UA.ipadOs, { maxTouchPoints: 5 }), "ios");
  // Derselbe UA OHNE Touch ist ein echter Mac mit Safari.
  assert.equal(lage(UA.ipadOs, { maxTouchPoints: 0 }), "mac-safari");
});

test("Erkennung: Safari auf dem Mac → Dock; Chrome auf dem Mac ist Chromium", () => {
  assert.equal(lage(UA.safariMac), "mac-safari");
  assert.equal(lage(UA.chromeMac), "browser-menue");
});

test("Erkennung: Firefox wird ehrlich benannt, Chromium ohne Aufforderung verweist aufs Menue", () => {
  assert.equal(lage(UA.firefoxWin), "firefox");
  assert.equal(lage(UA.chromeWin), "browser-menue");
  assert.equal(lage(UA.edgeWin), "browser-menue");
});

test("Texte: jede Lage hat Titel und Text, die Geste steht bei iOS ausdruecklich drin", () => {
  for (const [k, v] of Object.entries(INSTALL_TEXTE)) {
    assert.ok(v.titel.length > 3 && v.text.length > 20, `Text fuer ${k} fehlt`);
    assert.doesNotMatch(v.text, /ß/, `Schweizer Schreibweise (ss) in ${k}`);
  }
  assert.match(INSTALL_TEXTE.ios.text, /Teilen/);
  assert.match(INSTALL_TEXTE.ios.text, /Zum Home-Bildschirm/);
  assert.match(INSTALL_TEXTE["mac-safari"].text, /Dock/);
});
