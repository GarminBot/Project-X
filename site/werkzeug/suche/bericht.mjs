// Liest crawl.json und druckt die Befunde.
// Aufruf: node bericht.mjs <crawl.json>

import fs from "node:fs";

const d = JSON.parse(fs.readFileSync(process.argv[2] ?? "crawl.json", "utf8"));
const html = d.seiten.filter((s) => s.status === 200 && s.titel !== undefined);
const kurz = (u) => u.replace(d.start, "") || "/";

console.log(`\n=== Übersicht (${d.zeit}) ===`);
const nachStatus = {};
for (const s of d.seiten) nachStatus[s.status] = (nachStatus[s.status] ?? 0) + 1;
console.log("Seiten nach Status:", JSON.stringify(nachStatus));

console.log("\n=== Seiten ===");
for (const s of html) {
  console.log(
    `${kurz(s.url).padEnd(48)} ${String(s.ms).padStart(4)}ms ${String(Math.round(s.htmlBytes / 1024)).padStart(4)}kB  W:${String(s.woerter).padStart(5)}  T:${String(s.titel.length).padStart(3)}  D:${String((s.beschreibung ?? "").length).padStart(3)}  H1:${s.h1.length}  H2:${s.h2.length}  LD:${s.jsonld.map((j) => j.typ).join(",") || "-"}`,
  );
}

console.log("\n=== Titel und Beschreibungen ===");
for (const s of html) {
  console.log(`\n${kurz(s.url)}`);
  console.log(`  T (${s.titel.length}): ${s.titel}`);
  console.log(`  D (${(s.beschreibung ?? "").length}): ${s.beschreibung}`);
  console.log(`  H1: ${JSON.stringify(s.h1)}`);
  console.log(`  canonical: ${s.canonical}   robots: ${s.robots}   x-robots: ${s.xRobots}   lang: ${s.lang}`);
  console.log(`  og:type=${s.og["og:type"]} og:image=${s.og["og:image"]} og:url=${s.og["og:url"]}`);
  if (s.stufenSprung.length) console.log(`  Überschriften-Sprung: ${s.stufenSprung.join(", ")}`);
}

console.log("\n=== Befunde ===");
const befund = (titel, liste) => {
  console.log(`\n-- ${titel}: ${liste.length}`);
  for (const l of liste.slice(0, 40)) console.log(`   ${l}`);
};

befund(
  "Nicht 200 (Seiten)",
  d.seiten.filter((s) => s.status !== 200).map((s) => `${s.status} ${kurz(s.url)} -> ${s.ort ?? ""} (von ${kurz(String(s.von))}) ${s.fehler ?? ""}`),
);
befund("Titel fehlt oder über 60 Zeichen", html.filter((s) => !s.titel || s.titel.length > 60).map((s) => `${s.titel.length} ${kurz(s.url)}: ${s.titel}`));
befund("Titel unter 30 Zeichen", html.filter((s) => s.titel && s.titel.length < 30).map((s) => `${s.titel.length} ${kurz(s.url)}: ${s.titel}`));
befund("Beschreibung fehlt, unter 70 oder über 160 Zeichen", html.filter((s) => !s.beschreibung || s.beschreibung.length < 70 || s.beschreibung.length > 160).map((s) => `${(s.beschreibung ?? "").length} ${kurz(s.url)}`));
const doppelt = (feld) => {
  const m = new Map();
  for (const s of html) {
    const k = s[feld] ?? "";
    m.set(k, [...(m.get(k) ?? []), kurz(s.url)]);
  }
  return [...m.entries()].filter(([, v]) => v.length > 1).map(([k, v]) => `${v.join(", ")}: ${k}`);
};
befund("Doppelte Titel", doppelt("titel"));
befund("Doppelte Beschreibungen", doppelt("beschreibung"));
befund("H1 fehlt oder mehrfach", html.filter((s) => s.h1.length !== 1).map((s) => `${s.h1.length} ${kurz(s.url)}`));
befund(
  "Canonical fehlt oder zeigt woanders hin",
  html
    .filter((s) => {
      if (!s.canonical) return true;
      const a = s.canonical.replace(/\/$/, "");
      const b = s.url.replace(/\/$/, "");
      return a !== b;
    })
    .map((s) => `${kurz(s.url)} -> ${s.canonical}`),
);
befund("noindex", html.filter((s) => /noindex/i.test(s.robots ?? "") || /noindex/i.test(s.xRobots ?? "")).map((s) => kurz(s.url)));
befund("Wenig Text (unter 300 Wörter)", html.filter((s) => s.woerter < 300).map((s) => `${s.woerter} ${kurz(s.url)}`));
befund("Ohne strukturierte Daten", html.filter((s) => s.jsonld.length === 0).map((s) => kurz(s.url)));
befund("JSON-LD nicht lesbar", html.filter((s) => s.jsonld.some((j) => j.typ === "FEHLER")).map((s) => kurz(s.url)));
befund("Links ohne Text", html.filter((s) => s.ankerOhneText > 0).map((s) => `${s.ankerOhneText} ${kurz(s.url)}`));

const sitemap = new Set(d.sitemap.eintraege.map((e) => new URL(e.loc).toString()));
befund("In der Sitemap, aber nicht 200", [...sitemap].filter((u) => d.seiten.find((s) => s.url === u)?.status !== 200).map(kurz));
befund("Indexierbare Seite fehlt in der Sitemap", html.filter((s) => !sitemap.has(s.url) && !/noindex/i.test(s.robots ?? "")).map((s) => kurz(s.url)));
console.log("\n-- Sitemap lastmod:");
for (const e of d.sitemap.eintraege) console.log(`   ${String(e.lastmod).padEnd(12)} ${kurz(e.loc)}`);

// Eingehende Links
const ein = new Map();
for (const s of html) for (const l of s.linksIntern) ein.set(l.ziel, (ein.get(l.ziel) ?? new Set()).add(s.url));
console.log("\n-- Eingehende interne Links (verschiedene Seiten):");
for (const s of html) console.log(`   ${String(ein.get(s.url)?.size ?? 0).padStart(3)}  ${kurz(s.url)}`);

befund(
  "Bilder ohne alt-Attribut",
  html.flatMap((s) => s.bilder.filter((b) => b.alt === null).map((b) => `${kurz(s.url)}: ${b.src}`)),
);
const leerAlt = html.flatMap((s) => s.bilder.filter((b) => b.alt === "").map((b) => `${kurz(s.url)}: ${b.src}`));
befund("Bilder mit leerem alt (dekorativ?)", leerAlt);
befund(
  "Bilder ohne Breite/Höhe",
  html.flatMap((s) => s.bilder.filter((b) => !b.breite || !b.hoehe).map((b) => `${kurz(s.url)}: ${b.src}`)),
);
console.log("\n-- Bilder je Seite (gesamt / lazy / mit Priorität):");
for (const s of html) console.log(`   ${kurz(s.url).padEnd(48)} ${s.bilder.length} / ${s.bilder.filter((b) => b.laden === "lazy").length} / ${s.bilder.filter((b) => b.prio === "high").length}`);

befund("Assets nicht 200", d.assets.filter((a) => a.status !== 200).map((a) => `${a.status} ${a.url} (von ${a.von.map(kurz).join(", ")})`));
const gross = d.assets.filter((a) => (a.bytes ?? 0) > 200 * 1024).sort((a, b) => b.bytes - a.bytes);
befund("Assets über 200 kB", gross.map((a) => `${Math.round(a.bytes / 1024)} kB ${a.url.replace(d.start, "")}`));
console.log("\n-- Asset-Cache (Beispiele):");
const cacheArten = new Map();
for (const a of d.assets) cacheArten.set(a.cache, (cacheArten.get(a.cache) ?? 0) + 1);
for (const [k, v] of cacheArten) console.log(`   ${v}× ${k}`);

befund(
  "Externe Links mit Auffälligkeit",
  d.extern.filter((e) => e.status !== 200).map((e) => `${e.status} ${e.url} ${e.ort ? "-> " + e.ort : ""} ${e.fehler ?? ""} (von ${e.von.map(kurz).slice(0, 3).join(", ")})`),
);

console.log("\n=== Proben ===");
for (const [p, r] of Object.entries(d.proben)) console.log(`   ${p.padEnd(36)} ${r.status} ${r.ort ?? ""} ${r.typ ?? ""} ${r.bytes ?? ""} canonical=${r.canonical ?? "-"} robots=${r.robots ?? "-"}`);

console.log("\n=== Strukturierte Daten je Seite ===");
for (const s of html) {
  console.log(`\n${kurz(s.url)}`);
  for (const j of s.jsonld) console.log(`   ${JSON.stringify(j.roh ?? j).slice(0, 600)}`);
}
