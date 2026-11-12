// Crawl der Live-Website, als Ersatz für Screaming Frog.
// Aufruf: node crawl.mjs https://sniixx.com <ausgabe.json>
// Nur lesend: GET-Anfragen, höchstens 4 gleichzeitig.

import fs from "node:fs";

const START = (process.argv[2] ?? "https://sniixx.com").replace(/\/$/, "");
const AUSGABE = process.argv[3] ?? "crawl.json";
const HOST = new URL(START).host;
const UA = "Mozilla/5.0 (compatible; SeitenPruefung/1.0)";
const MAX_SEITEN = 300;

const seiten = new Map(); // url -> Befund
const warteschlange = [];
const gesehen = new Set();
const assets = new Map(); // url -> {status, von:Set}
const extern = new Map(); // url -> {status, von:Set}

function normal(url) {
  const u = new URL(url);
  u.hash = "";
  return u.toString();
}

function merke(url, von) {
  let n;
  try {
    n = normal(url);
  } catch {
    return;
  }
  const u = new URL(n);
  if (u.protocol !== "http:" && u.protocol !== "https:") return;
  if (u.host !== HOST) {
    const e = extern.get(n) ?? { status: null, von: new Set() };
    e.von.add(von);
    extern.set(n, e);
    return;
  }
  if (!gesehen.has(n)) {
    gesehen.add(n);
    warteschlange.push({ url: n, von });
  }
}

async function hole(url, { methode = "GET", zeit = 20000 } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), zeit);
  const start = Date.now();
  try {
    const r = await fetch(url, {
      method: methode,
      redirect: "manual",
      headers: { "user-agent": UA, accept: "text/html,*/*" },
      signal: ctrl.signal,
    });
    const typ = r.headers.get("content-type") ?? "";
    let text = null;
    let bytes = null;
    if (methode === "GET") {
      const buf = Buffer.from(await r.arrayBuffer());
      bytes = buf.length;
      if (/html|xml|text|json/.test(typ)) text = buf.toString("utf8");
    }
    return {
      status: r.status,
      ort: r.headers.get("location"),
      typ,
      xRobots: r.headers.get("x-robots-tag"),
      cache: r.headers.get("cache-control"),
      text,
      bytes,
      ms: Date.now() - start,
    };
  } catch (e) {
    return { status: 0, fehler: String(e?.cause?.code ?? e?.name ?? e), ms: Date.now() - start };
  } finally {
    clearTimeout(t);
  }
}

function attr(tag, name) {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return m ? (m[2] ?? m[3] ?? m[4] ?? "") : null;
}

function entkodiere(s) {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
}

function nurText(html) {
  return entkodiere(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<template[\s\S]*?<\/template>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim();
}

function untersuche(url, html) {
  const b = {};
  const kopf = html.slice(0, Math.max(0, html.indexOf("</head>")));
  const rumpf = html.slice(html.indexOf("<body"));
  b.lang = attr(html.match(/<html[^>]*>/i)?.[0] ?? "", "lang");
  b.titel = entkodiere((kopf.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").trim());
  const metas = kopf.match(/<meta[^>]*>/gi) ?? [];
  const meta = {};
  for (const m of metas) {
    const k = attr(m, "name") ?? attr(m, "property");
    if (k) meta[k.toLowerCase()] = entkodiere(attr(m, "content") ?? "");
  }
  b.beschreibung = meta["description"] ?? null;
  b.robots = meta["robots"] ?? null;
  b.og = Object.fromEntries(Object.entries(meta).filter(([k]) => k.startsWith("og:")));
  b.twitter = Object.fromEntries(Object.entries(meta).filter(([k]) => k.startsWith("twitter:")));
  const links = kopf.match(/<link[^>]*>/gi) ?? [];
  b.canonical = null;
  b.hreflang = [];
  b.vorladen = [];
  for (const l of links) {
    const rel = (attr(l, "rel") ?? "").toLowerCase();
    if (rel === "canonical") b.canonical = attr(l, "href");
    if (rel === "alternate" && attr(l, "hreflang")) b.hreflang.push([attr(l, "hreflang"), attr(l, "href")]);
    if (rel === "preload") b.vorladen.push([attr(l, "as"), attr(l, "href")]);
  }
  b.h1 = [...rumpf.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => nurText(m[1]));
  b.h2 = [...rumpf.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/gi)].map((m) => nurText(m[1]));
  b.h3 = [...rumpf.matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>/gi)].length;
  // Überschriften-Folge: springt eine Stufe über?
  const stufen = [...rumpf.matchAll(/<h([1-6])[\s>]/gi)].map((m) => Number(m[1]));
  b.stufenSprung = [];
  for (let i = 1; i < stufen.length; i++) if (stufen[i] - stufen[i - 1] > 1) b.stufenSprung.push(`h${stufen[i - 1]}→h${stufen[i]}`);
  const text = nurText(rumpf);
  b.woerter = text ? text.split(" ").length : 0;
  b.jsonld = [];
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const j = JSON.parse(m[1]);
      const liste = Array.isArray(j) ? j : j["@graph"] ?? [j];
      for (const e of liste) b.jsonld.push({ typ: e["@type"], roh: e });
    } catch (e) {
      b.jsonld.push({ typ: "FEHLER", fehler: String(e) });
    }
  }
  b.linksIntern = [];
  b.linksExtern = [];
  b.ankerOhneText = 0;
  for (const m of rumpf.matchAll(/<a\s[^>]*>[\s\S]*?<\/a>/gi)) {
    const tag = m[0].match(/<a\s[^>]*>/i)[0];
    const href = attr(tag, "href");
    if (!href || href.startsWith("#") || /^(mailto|tel|javascript):/i.test(href)) continue;
    let ziel;
    try {
      ziel = normal(new URL(entkodiere(href), url).toString());
    } catch {
      continue;
    }
    const inhalt = nurText(m[0]);
    const aria = attr(tag, "aria-label");
    const bildAlt = m[0].match(/<img[^>]*>/i) ? attr(m[0].match(/<img[^>]*>/i)[0], "alt") : null;
    if (!inhalt && !aria && !bildAlt) b.ankerOhneText++;
    const rel = attr(tag, "rel") ?? "";
    const eintrag = { ziel, text: (inhalt || aria || bildAlt || "").slice(0, 80), rel };
    if (new URL(ziel).host === HOST) b.linksIntern.push(eintrag);
    else b.linksExtern.push(eintrag);
  }
  b.bilder = [];
  for (const m of rumpf.matchAll(/<img[^>]*>/gi)) {
    const tag = m[0];
    b.bilder.push({
      src: attr(tag, "src"),
      srcset: attr(tag, "srcset") ? true : false,
      alt: attr(tag, "alt"),
      breite: attr(tag, "width"),
      hoehe: attr(tag, "height"),
      laden: attr(tag, "loading"),
      prio: attr(tag, "fetchpriority"),
    });
  }
  b.skripte = [...html.matchAll(/<script[^>]*\ssrc\s*=\s*"([^"]+)"[^>]*>/gi)].map((m) => m[1]);
  b.stile = links.filter((l) => (attr(l, "rel") ?? "").toLowerCase() === "stylesheet").map((l) => attr(l, "href"));
  b.htmlBytes = Buffer.byteLength(html);
  return b;
}

async function seite(url, von) {
  const r = await hole(url);
  const eintrag = { url, von, status: r.status, ort: r.ort ?? null, typ: r.typ ?? null, xRobots: r.xRobots ?? null, ms: r.ms, bytes: r.bytes ?? null, fehler: r.fehler ?? null };
  seiten.set(url, eintrag);
  if (r.status >= 300 && r.status < 400 && r.ort) {
    const ziel = new URL(r.ort, url).toString();
    eintrag.ort = ziel;
    merke(ziel, url);
    return;
  }
  if (r.status !== 200 || !r.text || !/html/.test(r.typ ?? "")) return;
  Object.assign(eintrag, untersuche(url, r.text));
  for (const l of eintrag.linksIntern) merke(l.ziel, url);
  for (const l of eintrag.linksExtern) merke(l.ziel, url);
  const dazu = (pfad) => {
    if (!pfad || pfad.startsWith("data:")) return;
    let ziel;
    try {
      ziel = new URL(entkodiere(pfad), url).toString();
    } catch {
      return;
    }
    const a = assets.get(ziel) ?? { status: null, von: new Set() };
    a.von.add(url);
    assets.set(ziel, a);
  };
  for (const b of eintrag.bilder) dazu(b.src);
  for (const s of eintrag.skripte) dazu(s);
  for (const s of eintrag.stile) dazu(s);
  for (const v of eintrag.vorladen) dazu(v[1]);
  if (eintrag.og["og:image"]) dazu(eintrag.og["og:image"]);
}

async function parallel(liste, n, arbeit) {
  let i = 0;
  const laeufer = Array.from({ length: n }, async () => {
    while (i < liste.length) {
      const k = i++;
      await arbeit(liste[k], k);
    }
  });
  await Promise.all(laeufer);
}

// 1. robots.txt und Sitemap
const robots = await hole(`${START}/robots.txt`);
const sitemapUrls = [];
const sitemapRoh = await hole(`${START}/sitemap.xml`);
const sitemapEintraege = [];
if (sitemapRoh.text) {
  for (const m of sitemapRoh.text.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const loc = m[1].match(/<loc>([^<]+)<\/loc>/)?.[1];
    const lastmod = m[1].match(/<lastmod>([^<]+)<\/lastmod>/)?.[1] ?? null;
    if (loc) {
      sitemapUrls.push(normal(loc));
      sitemapEintraege.push({ loc, lastmod });
    }
  }
}

merke(`${START}/`, "start");
for (const u of sitemapUrls) merke(u, "sitemap");

// 2. Seiten crawlen
while (warteschlange.length > 0 && seiten.size < MAX_SEITEN) {
  const stapel = warteschlange.splice(0, warteschlange.length);
  await parallel(stapel, 4, (e) => seite(e.url, e.von));
}

// 3. Assets prüfen (gleiche Herkunft: Status und Grösse)
const assetListe = [...assets.keys()];
await parallel(assetListe, 6, async (u) => {
  const r = await hole(u);
  const a = assets.get(u);
  a.status = r.status;
  a.bytes = r.bytes;
  a.typ = r.typ;
  a.cache = r.cache;
  a.ms = r.ms;
});

// 4. Externe Links prüfen
const externListe = [...extern.keys()];
await parallel(externListe, 4, async (u) => {
  let r = await hole(u, { zeit: 15000 });
  const e = extern.get(u);
  e.status = r.status;
  e.ort = r.ort ?? null;
  e.fehler = r.fehler ?? null;
});

// 5. Proben: unbekannte Adresse, Varianten
const proben = {};
for (const p of ["/gibt-es-nicht-pruefung-7391", "/funktionen/", "/funktionen.html", "/index.html", "/FUNKTIONEN", "/wissen/gibt-es-nicht", "/sitemap.xml", "/robots.txt", "/favicon.ico", "/og.png", "/logo.png", "/.well-known/security.txt", "/llms.txt", "/manifest.webmanifest", "/site.webmanifest"]) {
  const r = await hole(`${START}${p}`);
  proben[p] = { status: r.status, ort: r.ort ?? null, typ: r.typ ?? null, bytes: r.bytes ?? null, canonical: r.text && /html/.test(r.typ ?? "") ? untersuche(`${START}${p}`, r.text).canonical : null, robots: r.text && /html/.test(r.typ ?? "") ? untersuche(`${START}${p}`, r.text).robots : null };
}

const ergebnis = {
  start: START,
  zeit: new Date().toISOString(),
  robots: { status: robots.status, text: robots.text },
  sitemap: { status: sitemapRoh.status, eintraege: sitemapEintraege },
  seiten: [...seiten.values()],
  assets: [...assets.entries()].map(([url, a]) => ({ url, status: a.status, bytes: a.bytes, typ: a.typ, cache: a.cache, ms: a.ms, von: [...a.von] })),
  extern: [...extern.entries()].map(([url, e]) => ({ url, status: e.status, ort: e.ort, fehler: e.fehler, von: [...e.von] })),
  proben,
};
fs.writeFileSync(AUSGABE, JSON.stringify(ergebnis, null, 1));
console.log(`Seiten: ${seiten.size}, Assets: ${assets.size}, externe Links: ${extern.size} -> ${AUSGABE}`);
