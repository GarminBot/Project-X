// Die Wettkampfstrecke selbst holen (AUFTRAG-STRECKE-UND-HOEHENMETER.md,
// Phase 2).
//
// ── WAS HIER FESTGEHALTEN WIRD ─────────────────────────────────────────────
//   1. Der sichere Abruf: nur https, nie eine interne Adresse — auch nicht
//      ueber eine Umleitung —, Zeit- und Groessenlimit, robots.txt.
//   2. Nur offizielle Quellen: eine Seite zaehlt nur, wenn sie in den
//      Fundadressen der Suche steht und keine Sammelseite ist.
//   3. Die Belegpflicht: eine Zahl des Modells zaehlt nur, wenn sie woertlich
//      auf der Seite steht.
//   4. Die Pruefung der Datei gegen die Referenz — mit dem echten Fall vom
//      23.09.2026: die K23-Seite verlinkt die K12-Datei.
//   5. Speichern, Reservieren, Melden an der lokalen Datenbank.
//
// Alle Seiten und Dateien sind SYNTHETISCH nachgebaut (gleiche Link-Formen
// wie live gesehen) — keine echten Veranstalter-Dateien im Repo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, races } = await import("../db/schema.ts");
const { eq, and } = await import("drizzle-orm");
const repo = await import("../lib/repo.ts");
const fremd = await import("../lib/fremdAbruf.ts");
const s = await import("../lib/streckenSuche.ts");
const { sucheUndSpeichere, streckenText, stosseOffeneStreckensuchenAn } = await import("../lib/streckenSucheAblauf.ts");
const { nachholenErlaubt } = await import("../lib/streckenSucheFristen.ts");
const { fundadressenAus } = await import("../lib/llm/strukturiert.ts");
const { streckeZeile } = await import("../lib/coach.ts");
const { executeRaceTool } = await import("../lib/raceTool.ts");
const { shiftIsoDate, todayIsoZurich } = await import("../lib/time.ts");

const HEUTE = todayIsoZurich();

// ── Werkzeuge fuer die Faelle ──────────────────────────────────────────────

/** Eine Strecke nach Norden, alle 20 m ein Punkt, mit einem Berg: hoch um hm, dann wieder runter. */
function strecke(km, hm) {
  const schritte = Math.round((km * 1000) / 20);
  const dLat = 20 / 111_195;
  let pkt = "";
  for (let i = 0; i <= schritte; i++) {
    const anteil = i / schritte;
    const ele = 500 + (anteil < 0.5 ? anteil * 2 * hm : (1 - anteil) * 2 * hm);
    pkt += `<trkpt lat="${(46 + i * dLat).toFixed(7)}" lon="8"><ele>${ele.toFixed(1)}</ele></trkpt>`;
  }
  return `<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="test"><trk><name>Nicht lesen</name><trkseg>${pkt}</trkseg></trk></gpx>`;
}

/** Ein kleines Netz: Adresse → Antwort. Unbekanntes ist 404 (auch robots.txt). */
function netz(seiten) {
  const aufrufe = [];
  const anfrage = async (url) => {
    const u = url.toString();
    aufrufe.push(u);
    const e = seiten[u];
    if (!e) return { status: 404, headers: {}, daten: Buffer.from("") };
    if (e.umleitung) return { status: 302, headers: { location: e.umleitung }, daten: Buffer.from("") };
    return { status: e.status ?? 200, headers: { "content-type": e.typ ?? "text/html; charset=utf-8" }, daten: Buffer.from(e.text, "utf8") };
  };
  return { anfrage, aufrufe };
}

const seite = (titel, rumpf) => `<!doctype html><html><head><title>${titel}</title></head><body>${rumpf}</body></html>`;

const K23 = "https://swissalpine.test/trails/k23/";
const K42 = "https://swissalpine.test/trails/k42/";
const K12_DATEI = "https://swissalpine.test/wp-content/uploads/2026/07/t806416151_swissalpine-k12-12.5km.gpx";
const K42_DATEI = "https://swissalpine.test/wp-content/uploads/2026/07/t808748140_swissalpine-k42-42.1-km-1.gpx";

/** Swissalpine, wie am 23.09. live: die K23-Seite verlinkt die K12-Datei. */
function swissalpine() {
  return netz({
    [K23]: {
      text: seite(
        "K23 Trailrunning Route - Swissalpine",
        `<h1>K23</h1><p>Streckenlänge und Höhenmeter 23.2 km | +/-923m</p>
         <a href="/wp-content/uploads/2026/07/t806416151_swissalpine-k12-12.5km.gpx">GPX herunterladen</a>
         <a href="/trails/k42/">K42</a> <a href="https://www.outdooractive.com/de/route/1">Karte</a>
         <img src="data:image/png;base64,QUJDZ3B4REVG" />`,
      ),
    },
    [K42]: {
      text: seite(
        "K42 Trailrunning Route - Swissalpine",
        `<h1>K42</h1><p>Streckenlänge und Höhenmeter 42.1 km | +/- 2&rsquo;609</p><a href="${K42_DATEI}">GPX</a>`,
      ),
    },
    [K12_DATEI]: { typ: "application/gpx+xml", text: strecke(12.7, 304) },
    [K42_DATEI]: { typ: "application/gpx+xml", text: strecke(42.2, 2400) },
  });
}

const rennen = (x = {}) => ({ id: "r1", name: "Swissalpine K23", date: shiftIsoDate(HEUTE, 30), sport: "laufsport", priority: "A", kind: "wettkampf", note: null, ...x });
const fund = (url) => async () => ({ url, fundadressen: [{ url, titel: "Veranstalter" }], grund: "", fehler: false });
const liest = (e) => async () => ({ seite: 1, distanzKm: null, hmAuf: null, hmAb: null, hoechsterPunktM: null, datei: null, ...e });

// ── 1. Der sichere Abruf ────────────────────────────────────────────────────

test("interne Adressen werden erkannt — auch verpackt", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "169.254.169.254", "100.64.0.1", "192.168.1.1", "172.20.0.1", "0.0.0.0", "::1", "fe80::1", "fc00::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "64:ff9b::a9fe:a9fe"]) {
    assert.equal(fremd.istInterneAdresse(ip), true, ip);
  }
  for (const ip of ["8.8.8.8", "185.199.108.153", "2a00:1450:4001::1"]) assert.equal(fremd.istInterneAdresse(ip), false, ip);
});

test("pruefeAdresse: nur https, keine internen Adressen oder Namen, keine Zugangsdaten", () => {
  for (const [roh, erwartet] of [
    ["http://swissalpine.ch/", false],
    ["https://127.0.0.1/", false],
    ["https://[::1]/", false],
    ["https://localhost/", false],
    ["https://metadata.internal/", false],
    ["https://user:pw@swissalpine.ch/", false],
    ["ftp://swissalpine.ch/x.gpx", false],
    ["https://swissalpine.ch/trails/k42/", true],
  ]) {
    assert.equal(fremd.pruefeAdresse(roh).ok, erwartet, roh);
  }
});

test("der Lookup verweigert, sobald AUCH NUR EINE Adresse intern ist", async () => {
  const frage = (adressen, optionen) =>
    new Promise((resolve) => fremd.sichererLookup(async () => adressen)("host.test", optionen, (err, a, f) => resolve({ err, a, f })));
  const oeffentlich = await frage([{ address: "185.199.108.153", family: 4 }], {});
  assert.equal(oeffentlich.err, null);
  assert.equal(oeffentlich.a, "185.199.108.153");
  const alle = await frage([{ address: "185.199.108.153", family: 4 }], { all: true });
  assert.deepEqual(alle.a, [{ address: "185.199.108.153", family: 4 }], "mit all: true die Liste");
  const gemischt = await frage([{ address: "185.199.108.153", family: 4 }, { address: "10.0.0.5", family: 4 }], {});
  assert.ok(gemischt.err, "ein Name, der auch intern zeigt, ist kein Versehen");
});

test("holeFremd: Umleitungen werden je Schritt geprueft — nie ins interne Netz", async () => {
  const { anfrage, aufrufe } = netz({
    "https://a.test/": { umleitung: "https://169.254.169.254/latest/meta-data" },
    "https://b.test/": { umleitung: "http://b.test/unsicher" },
    "https://c.test/1": { umleitung: "/2" },
    "https://c.test/2": { umleitung: "/3" },
    "https://c.test/3": { umleitung: "/4" },
    "https://c.test/4": { umleitung: "/5" },
    "https://d.test/": { status: 500, text: "kaputt" },
    "https://e.test/start": { umleitung: "/ziel" },
    "https://e.test/ziel": { text: "angekommen" },
  });
  const a = await fremd.holeFremd("https://a.test/", { maxBytes: 1000, anfrage });
  assert.equal(a.ok, false);
  assert.equal(a.fehler, "adresse");
  assert.ok(!aufrufe.some((u) => u.includes("169.254")), "die interne Adresse wurde nie angefragt");
  assert.equal((await fremd.holeFremd("https://b.test/", { maxBytes: 1000, anfrage })).fehler, "adresse", "Umleitung auf http");
  assert.equal((await fremd.holeFremd("https://c.test/1", { maxBytes: 1000, anfrage })).fehler, "umleitungen");
  assert.equal((await fremd.holeFremd("https://d.test/", { maxBytes: 1000, anfrage })).fehler, "status");
  const e = await fremd.holeFremd("https://e.test/start", { maxBytes: 1000, anfrage });
  assert.equal(e.ok, true);
  assert.equal(e.url, "https://e.test/ziel", "die Endadresse zaehlt, nicht die erste");
});

test("holeFremd: das Zeitlimit greift", async () => {
  const haengt = (_url, { signal }) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("abgebrochen"))));
  const r = await fremd.holeFremd("https://langsam.test/", { maxBytes: 1000, zeitMs: 30, anfrage: haengt });
  assert.equal(r.fehler, "zeit");
});

test("sammleBegrenzt: das Groessenlimit greift beim Lesen, nicht erst danach", async () => {
  const gross = () => Readable.from([Buffer.alloc(600), Buffer.alloc(600), Buffer.alloc(600)]);
  await assert.rejects(fremd.sammleBegrenzt(gross(), 1000), fremd.GroessenFehler);
  await assert.rejects(fremd.sammleBegrenzt(Readable.from([Buffer.alloc(10)]), 1000, 5000), fremd.GroessenFehler, "eine angekuendigte Laenge ueber der Grenze bricht sofort ab");
  const klein = await fremd.sammleBegrenzt(Readable.from([Buffer.from("abc"), Buffer.from("def")]), 1000);
  assert.equal(klein.toString(), "abcdef");
});

test("robots.txt: eigene Gruppe vor *, laengste Regel gewinnt, Allow bei Gleichstand", () => {
  const r = "User-agent: *\nDisallow: /intern/\nAllow: /intern/strecke\n\nUser-agent: SniixxCoach\nDisallow: /gpx/\n";
  assert.equal(fremd.robotsErlaubt(r, "/gpx/k42.gpx"), false, "unsere Gruppe verbietet /gpx/");
  assert.equal(fremd.robotsErlaubt(r, "/intern/x"), true, "wer eine eigene Gruppe hat, liest die *-Gruppe nicht");
  const alle = "User-agent: *\nDisallow: /intern/\nAllow: /intern/strecke\nDisallow: /*.pdf$\nDisallow:\n";
  assert.equal(fremd.robotsErlaubt(alle, "/intern/x"), false);
  assert.equal(fremd.robotsErlaubt(alle, "/intern/strecke.gpx"), true, "die laengere Regel gewinnt");
  assert.equal(fremd.robotsErlaubt(alle, "/plan.pdf"), false, "Stern und Anker");
  assert.equal(fremd.robotsErlaubt(alle, "/plan.pdf?x=1"), true);
  assert.equal(fremd.robotsErlaubt("", "/alles"), true);
});

test("robots.txt nicht erreichbar: 404 erlaubt alles, 503 nichts (RFC 9309)", async () => {
  const a = netz({ "https://ok.test/robots.txt": { status: 404, text: "" } });
  assert.equal(await fremd.darfAbrufen(new URL("https://ok.test/x"), new Map(), { anfrage: a.anfrage }), true);
  const b = netz({ "https://zu.test/robots.txt": { status: 503, text: "" } });
  assert.equal(await fremd.darfAbrufen(new URL("https://zu.test/x"), new Map(), { anfrage: b.anfrage }), false);
});

// ── 2. Nur offizielle Quellen ──────────────────────────────────────────────

test("Domains und Sammelseiten", () => {
  assert.equal(s.registrierbareDomain("eiger.utmb.world"), "utmb.world");
  assert.equal(s.registrierbareDomain("www.swissalpine.ch"), "swissalpine.ch");
  assert.equal(s.registrierbareDomain("www.race.co.uk"), "race.co.uk");
  for (const h of ["tracedetrail.fr", "www.outdooractive.com", "runnerreg.co", "utmb.world", "www.komoot.com"]) assert.equal(s.istSammelseite(h), true, h);
  for (const h of ["eiger.utmb.world", "swissalpine.ch", "www.jungfrau-marathon.ch"]) assert.equal(s.istSammelseite(h), false, h);
});

test("die Seite des Modells zaehlt nur, wenn sie in den Fundadressen steht", () => {
  const fundadressen = [
    { url: "https://swissalpine.ch/trails/k42/", titel: "K42" },
    { url: "https://www.outdooractive.com/de/route/808748140", titel: "Outdooractive" },
  ];
  assert.equal(s.waehleOffizielleSeite("[swissalpine.ch](https://swissalpine.ch/trails/k42/)", fundadressen).url, "https://swissalpine.ch/trails/k42/", "Markdown-Link");
  assert.equal(
    s.waehleOffizielleSeite("https://swissalpine.ch/erfunden/", fundadressen).url,
    "https://swissalpine.ch/trails/k42/",
    "ein erfundener Pfad auf dem richtigen Host: genommen wird die Fundadresse",
  );
  assert.equal(s.waehleOffizielleSeite("https://gpx-sammlung.test/k42.gpx", fundadressen).url, null, "stand nicht in den Suchergebnissen");
  assert.equal(s.waehleOffizielleSeite("https://www.outdooractive.com/de/route/808748140", fundadressen).url, null, "Sammelseite, auch wenn gefunden");
  assert.equal(s.waehleOffizielleSeite(null, fundadressen).url, null);
});

test("fundadressenAus: die Adressen kommen aus den annotations, nicht aus dem Text", () => {
  const nachricht = {
    content: "Die Seite ist https://erfunden.test/",
    annotations: [
      { type: "url_citation", url_citation: { url: "https://swissalpine.ch/trails/k42/", title: "K42" } },
      { type: "url_citation", url_citation: { url: "https://swissalpine.ch/trails/k42/", title: "doppelt" } },
      { type: "url_citation", url_citation: { url: "javascript:alert(1)", title: "x" } },
    ],
  };
  assert.deepEqual(fundadressenAus(nachricht), [{ url: "https://swissalpine.ch/trails/k42/", titel: "K42" }]);
  assert.deepEqual(fundadressenAus({ content: "x" }), []);
});

// ── 3. Aus einer Seite lesen, Belegpflicht ─────────────────────────────────

test("gpxLinks: Contao-Parameter, wp-content, JSON-Seitendaten — keine data:-Bilder", () => {
  const html = `
    <a href="de/strecke.html?file=files/content2/Plaene%20Marathon/2024/Originalstrecke_2024.gpx">Strecke</a>
    <a href='https://swissalpine.test/wp-content/uploads/2026/07/k42.gpx'>K42</a>
    <div data-gpx-file="/files/k42.gpx"></div>
    <img src="data:image/png;base64,Z3B4Z3B4.gpx" />
    <a href="de/strecke.html?file=files/content2/Plaene%20Marathon/2024/Originalstrecke_2024.gpx">doppelt</a>
    <script id="__NEXT_DATA__">{"gpxUrl":"https:\\/\\/pdf.utmb.test\\/raw\\/upload\\/v1\\/eiger\\/GPX%202026\\/E101_2026_x.gpx"}</script>`;
  const links = s.gpxLinks(html, "https://www.jungfrau-marathon.test/de/strecke.html");
  assert.deepEqual(
    links.map((l) => l.url),
    [
      "https://www.jungfrau-marathon.test/de/de/strecke.html?file=files/content2/Plaene%20Marathon/2024/Originalstrecke_2024.gpx",
      "https://swissalpine.test/wp-content/uploads/2026/07/k42.gpx",
      "https://www.jungfrau-marathon.test/files/k42.gpx",
      "https://pdf.utmb.test/raw/upload/v1/eiger/GPX%202026/E101_2026_x.gpx",
    ],
  );
  assert.equal(links[0].datei, "Originalstrecke_2024.gpx", "der Dateiname steckt im Parameter");
});

test("seitenStrecken: die maschinenlesbaren Zahlen der UTMB-Seiten", () => {
  const html = `<script id="__NEXT_DATA__">{"x":1,"track":{"distance":100726,"gainElevation":6391,"lossElevation":6390,"polyline":"abc"}}</script>`;
  assert.deepEqual(s.seitenStrecken(html), [{ distanzKm: 100.7, hmAuf: 6391, hmAb: 6390 }]);
});

test("streckenLinks: nur dieselbe Domain, keine Dateien, der Rennname zuerst", () => {
  const html = `<a href="/trails/k12/">K12</a> <a href="/trails/k42/">K42</a> <a href="https://www.komoot.com/route/1">x</a>
    <a href="/bilder/strecke.jpg">Bild</a> <a href="/kontakt/">Kontakt</a> <a href="mailto:a@b.ch">Mail</a>`;
  assert.deepEqual(s.streckenLinks(html, K23, new Set(["swissalpine.test"]), s.namensteile("Swissalpine K42")), [K42, "https://swissalpine.test/trails/k12/"]);
});

test("sichtbarerText: ohne Skripte und Tags, Entitaeten aufgeloest", () => {
  const t = s.sichtbarerText(`<script>var km = "99 km";</script><p>42.1&nbsp;km&#160;| +/- 2&rsquo;609 &amp; mehr</p>`);
  assert.equal(t, "42.1 km | +/- 2’609 & mehr");
});

test("zahlBelegt: woertlich, mit Einheit — und Umlaute sind keine Wortgrenze", () => {
  assert.equal(s.zahlBelegt("Streckenlänge 42.1 km", 42.1, "km"), true);
  assert.equal(s.zahlBelegt("42,195 km", 42.195, "km"), true);
  assert.equal(s.zahlBelegt("der Lauf über 31 km", 31, "km"), true);
  assert.equal(s.zahlBelegt("31 Teilnehmende", 31, "km"), false, "eine nackte Zahl ist kein Beleg");
  // Der Fall aus der Erinnerung vom 23.09.: \b neben einem Umlaut ist in
  // JavaScript eine Grenze — "23 Kämpfer" hielte sonst als 23 km.
  assert.equal(s.zahlBelegt("Über 23 Kämpfer am Start", 23, "km"), false);
  assert.equal(s.zahlBelegt("+/- 2'609", 2609, "m"), true);
  assert.equal(s.zahlBelegt("± 2’609 Hm", 2609, "m"), true);
  assert.equal(s.zahlBelegt("1.953 Höhenmeter", 1953, "m"), true);
  assert.equal(s.zahlBelegt("23.2 km | +/-923m", 923, "m"), true);
  assert.equal(s.zahlBelegt("12609 Hm", 2609, "m"), false, "Teil einer groesseren Zahl");
  assert.equal(s.zahlBelegt("9230", 923, "m"), false);
  assert.equal(s.zahlBelegt("1953.5 m", 1953.5, "m"), false, "gerundete Hoehen gibt es nicht");
});

test("eckdatenAusNotiz: was der Athlet in die Notiz schrieb", () => {
  assert.deepEqual(s.eckdatenAusNotiz("12.5 km, 550 Hm, Portugal. Ziel: gesund ankommen"), { distanzKm: 12.5, hmAuf: 550 });
  assert.deepEqual(s.eckdatenAusNotiz("31 km und 2'200 Höhenmeter"), { distanzKm: 31, hmAuf: 2200 });
  assert.deepEqual(s.eckdatenAusNotiz("Ziel unter 30 Min"), { distanzKm: null, hmAuf: null });
  assert.deepEqual(s.eckdatenAusNotiz(null), { distanzKm: null, hmAuf: null });
});

test("belegteEckdaten: erfundene Zahlen fallen weg, UTMB-Daten gewinnen", () => {
  const seiten = [{ url: K23, titel: "K23", text: "Streckenlänge und Höhenmeter 23.2 km | +/-923m", strecken: [] }];
  const echt = s.belegteEckdaten({ seite: 1, distanzKm: 23.2, hmAuf: 923, hmAb: 923, hoechsterPunktM: 2200, datei: null }, seiten);
  assert.equal(echt.eckdaten.distanzKm, 23.2);
  assert.equal(echt.eckdaten.hmAuf, 923);
  assert.equal(echt.eckdaten.hoechsterPunktM, null, "2200 steht nicht auf der Seite");
  assert.equal(echt.eckdaten.url, K23);
  assert.equal(s.belegteEckdaten({ seite: 1, distanzKm: 25, hmAuf: 1000, hmAb: null, hoechsterPunktM: null, datei: null }, seiten), null);
  const utmb = [{ url: "https://eiger.utmb.test/races/e101", titel: "E101", text: "", strecken: [{ distanzKm: 100.7, hmAuf: 6391, hmAb: 6390 }] }];
  const t = s.belegteEckdaten({ seite: 1, distanzKm: 101, hmAuf: null, hmAb: null, hoechsterPunktM: null, datei: null }, utmb);
  assert.deepEqual([t.eckdaten.distanzKm, t.eckdaten.hmAuf, t.eckdaten.hmAb], [100.7, 6391, 6390]);
});

// ── 4. Pruefen ─────────────────────────────────────────────────────────────

test("pruefeDatei: Distanz eng, Hoehenmeter asymmetrisch, flache Strecken nach Abstand", () => {
  const profil = (km, hm) => ({ distanzM: km * 1000, hatHoehen: true, hmAuf: hm });
  const k23 = s.pruefeDatei(profil(12.7, 304), { distanzKm: 23.2, hmAuf: 923, herkunft: "veranstalter" });
  assert.equal(k23.passt, false);
  assert.equal(k23.grund, "12.7 km statt 23.2 km");
  assert.equal(s.pruefeDatei(profil(42.27, 2325), { distanzKm: 42.1, hmAuf: 2609, herkunft: "veranstalter" }).passt, true, "0.89 wie live gemessen");
  assert.equal(s.pruefeDatei(profil(42.2, 1500), { distanzKm: 42.1, hmAuf: 2609, herkunft: "veranstalter" }).passt, false, "0.57 ist eine andere Strecke");
  assert.equal(s.pruefeDatei(profil(42.2, 3400), { distanzKm: 42.1, hmAuf: 2609, herkunft: "veranstalter" }).passt, false, "1.30 ist zu viel");
  assert.equal(s.pruefeDatei(profil(42.2, 1500), { distanzKm: 42.1, hmAuf: 2609, herkunft: "veranstalter" }, 2600).passt, true, "der Vergleichsanstieg gewinnt vor dem Profil");
  assert.equal(s.pruefeDatei(profil(42.2, 40), { distanzKm: 42.195, hmAuf: 25, herkunft: "veranstalter" }).passt, true, "flach: der Abstand zaehlt");
});

test("jahrAusPfad und istVariante", () => {
  assert.equal(s.jahrAusPfad("https://x.test/files/Plaene%20Marathon/2024/Originalstrecke_2024.gpx"), 2024);
  assert.equal(s.jahrAusPfad("https://pdf.utmb.test/raw/upload/v1776698038/eiger/GPX%202026/E101_2026_5258b44cf2.gpx"), 2026);
  assert.equal(s.jahrAusPfad("https://x.test/strecke.gpx"), null);
  assert.equal(s.istVariante("Schlechtwetterstrecke_2026.gpx"), "Schlechtwetter");
  assert.equal(s.istVariante("route_bad-weather.gpx"), "Schlechtwetter");
  assert.equal(s.istVariante("Originalstrecke_2024.gpx"), null);
});

test("streckensucheAngebracht: A/B, Strecken-Sportart, kuenftig, ohne Strecke, noch nie gesucht", () => {
  const jetzt = Date.now();
  const r = rennen();
  assert.equal(s.streckensucheAngebracht(r, HEUTE, jetzt), true);
  assert.equal(s.streckensucheAngebracht({ ...r, priority: "C" }, HEUTE, jetzt), false, "C nur auf Zuruf");
  assert.equal(s.streckensucheAngebracht({ ...r, sport: "fussball" }, HEUTE, jetzt), false);
  assert.equal(s.streckensucheAngebracht({ ...r, kind: "trainingslager" }, HEUTE, jetzt), false);
  assert.equal(s.streckensucheAngebracht({ ...r, date: shiftIsoDate(HEUTE, -1) }, HEUTE, jetzt), false);
  assert.equal(s.streckensucheAngebracht({ ...r, course: { distanzM: 1 } }, HEUTE, jetzt), false);
  assert.equal(s.streckensucheAngebracht({ ...r, cancelledAt: new Date() }, HEUTE, jetzt), false);
  const stand = (ergebnis, minuten) => ({ eckdaten: { suche: { ergebnis, am: new Date(jetzt - minuten * 60_000).toISOString(), hinweis: null } } });
  assert.equal(s.streckensucheAngebracht({ ...r, ...stand("unpassend", 5) }, HEUTE, jetzt), false, "einmal gesucht ist gesucht");
  assert.equal(s.streckensucheAngebracht({ ...r, ...stand("laeuft", 5) }, HEUTE, jetzt), false);
  assert.equal(s.streckensucheAngebracht({ ...r, ...stand("laeuft", 20) }, HEUTE, jetzt), true, "ein haengender Lauf darf abgeloest werden");
  assert.equal(s.streckensucheAngebracht({ ...r, ...stand("fehler", 60) }, HEUTE, jetzt), false);
  assert.equal(s.streckensucheAngebracht({ ...r, ...stand("fehler", 7 * 60) }, HEUTE, jetzt), true);
});

// ── 5. Die Suche, durchgespielt ────────────────────────────────────────────

test("K23: die verlinkte Datei ist die der K12 — nicht uebernommen, begruendet", async () => {
  const { anfrage } = swissalpine();
  const e = await s.sucheStrecke("u", rennen(), {}, { anfrage, findeSeite: fund(K23), lies: liest({ distanzKm: 23.2, hmAuf: 923, hmAb: 923, datei: 1 }) });
  assert.equal(e.ergebnis, "unpassend");
  assert.equal(e.profil, null);
  assert.match(e.hinweis, /t806416151_swissalpine-k12-12\.5km\.gpx mit 12\.7 km statt 23\.2 km laut Seite/);
  assert.deepEqual([e.eckdaten.distanzKm, e.eckdaten.hmAuf], [23.2, 923], "die belegten Eckdaten bleiben");
  assert.match(streckenText("Swissalpine K23", e), /passt nicht/);
});

test("K42: Datei passt zu den offiziellen Zahlen — hinterlegt mit Fundort und Jahr", async () => {
  const { anfrage, aufrufe } = swissalpine();
  const e = await s.sucheStrecke("u", rennen({ name: "Swissalpine K42" }), {}, { anfrage, findeSeite: fund(K42), lies: liest({ distanzKm: 42.1, hmAuf: 2609, hmAb: 2609, datei: 1 }) });
  assert.equal(e.ergebnis, "gespeichert");
  assert.equal(Math.round(e.profil.distanzM / 100) / 10, 42.2);
  assert.deepEqual(
    { url: e.profil.fundort.url, seite: e.profil.fundort.seite, jahr: e.profil.fundort.jahr, variante: e.profil.fundort.variante },
    { url: K42_DATEI, seite: K42, jahr: 2026, variante: null },
  );
  assert.equal(e.eckdaten.herkunft, "veranstalter");
  assert.ok(!aufrufe.some((u) => u.includes("outdooractive")), "fremde Domains werden nicht abgerufen");
  assert.match(streckenText("Swissalpine K42", e), /gefunden und hinterlegt/);
});

test("UTMB: Datei auf dem Ablage-Host, Eckdaten aus den Seitendaten", async () => {
  const start = "https://eiger.utmb.test/races/e101";
  const datei = "https://pdf.utmb.test/raw/upload/v1/eiger/GPX%202026/E101_2026_x.gpx";
  const { anfrage } = netz({
    [start]: {
      text: seite("E101", `<div>E101</div><script id="__NEXT_DATA__">{"track":{"distance":100726,"gainElevation":6391,"lossElevation":6390},"gpxUrl":"${datei.replaceAll("/", "\\/")}"}</script>`),
    },
    [datei]: { typ: "application/octet-stream", text: strecke(99.1, 6000) },
  });
  const e = await s.sucheStrecke("u", rennen({ name: "Eiger Ultra Trail E101" }), {}, { anfrage, findeSeite: fund(start), lies: liest({ distanzKm: 101 }) });
  assert.equal(e.ergebnis, "gespeichert");
  assert.deepEqual([e.eckdaten.distanzKm, e.eckdaten.hmAuf], [100.7, 6391]);
  assert.equal(e.profil.fundort.url, datei);
});

test("robots.txt verbietet: nichts abgerufen, ehrlich gesagt", async () => {
  const { anfrage, aufrufe } = netz({ "https://streng.test/robots.txt": { text: "User-agent: *\nDisallow: /" }, "https://streng.test/lauf": { text: "x" } });
  const e = await s.sucheStrecke("u", rennen(), {}, { anfrage, findeSeite: fund("https://streng.test/lauf"), lies: liest({}) });
  assert.equal(e.ergebnis, "nichts");
  assert.match(e.hinweis, /erlaubt keinen automatischen Abruf/);
  assert.ok(!aufrufe.includes("https://streng.test/lauf"));
});

test("eine Datei auf einer internen Adresse wird nie geholt", async () => {
  const start = "https://boese.test/lauf";
  const { anfrage, aufrufe } = netz({ [start]: { text: seite("Lauf", `<p>12.5 km, 550 Hm</p><a href="https://10.0.0.5/strecke.gpx">GPX</a>`) } });
  const e = await s.sucheStrecke("u", rennen(), {}, { anfrage, findeSeite: fund(start), lies: liest({ distanzKm: 12.5, hmAuf: 550 }) });
  assert.ok(!aufrufe.some((u) => u.includes("10.0.0.5")));
  assert.equal(e.ergebnis, "nur_eckdaten");
});

test("Schlechtwetter-Variante nur, wenn nichts anderes passt", async () => {
  const start = "https://berg.test/strecke";
  const orig = "https://berg.test/files/Originalstrecke_2026.gpx";
  const sw = "https://berg.test/files/Schlechtwetterstrecke_2026.gpx";
  // Die Variante ist hier die GENAUERE Datei (42.2 gegen 41.8 km): sonst
  // entschiede schon die Abweichung, und der Fall bewiese nichts — so blieb
  // er in der Gegenprobe vom 24.09. gruen, als das Kriterium fehlte.
  const beide = netz({
    [start]: { text: seite("Strecke", `<p>42.2 km, 1800 Hm</p><a href="${sw}">SW</a><a href="${orig}">Original</a>`) },
    [orig]: { text: strecke(41.8, 1700) },
    [sw]: { text: strecke(42.2, 1750) },
  });
  const e1 = await s.sucheStrecke("u", rennen(), {}, { anfrage: beide.anfrage, findeSeite: fund(start), lies: liest({ distanzKm: 42.2, hmAuf: 1800 }) });
  assert.equal(e1.profil.fundort.url, orig);
  const nurSw = netz({
    [start]: { text: seite("Strecke", `<p>42.2 km, 1800 Hm</p><a href="${sw}">SW</a><a href="${orig}">Original</a>`) },
    [orig]: { text: strecke(30, 1200) },
    [sw]: { text: strecke(42.0, 1600) },
  });
  const e2 = await s.sucheStrecke("u", rennen(), {}, { anfrage: nurSw.anfrage, findeSeite: fund(start), lies: liest({ distanzKm: 42.2, hmAuf: 1800 }) });
  assert.equal(e2.profil.fundort.variante, "Schlechtwetter");
  assert.match(e2.hinweis, /Schlechtwetter-Variante/);
});

test("ohne offizielle Zahlen: die Notiz des Athleten als Referenz — sonst ungeprueft", async () => {
  const start = "https://portugal.test/trail";
  const datei = "https://portugal.test/trail.gpx";
  const seiten = { [start]: { text: seite("Trail", `<a href="/trail.gpx">GPX</a>`) }, [datei]: { text: strecke(12.6, 520) } };
  const mitNotiz = await s.sucheStrecke("u", rennen({ note: "12.5 km, 550 Hm, Portugal" }), {}, { anfrage: netz(seiten).anfrage, findeSeite: fund(start), lies: liest({}) });
  assert.equal(mitNotiz.ergebnis, "gespeichert");
  assert.match(mitNotiz.hinweis, /geprüft gegen deine Angabe \(12\.5 km\)/);
  const ohne = await s.sucheStrecke("u", rennen(), {}, { anfrage: netz(seiten).anfrage, findeSeite: fund(start), lies: liest({}) });
  assert.equal(ohne.ergebnis, "ungeprueft");
});

test("keine offizielle Seite gefunden oder die Suche scheitert technisch", async () => {
  const nichts = await s.sucheStrecke("u", rennen(), {}, { findeSeite: async () => ({ url: null, fundadressen: [], grund: "In den Suchergebnissen stand keine offizielle Seite.", fehler: false }) });
  assert.equal(nichts.ergebnis, "nichts");
  const kaputt = await s.sucheStrecke("u", rennen(), {}, { findeSeite: async () => ({ url: null, fundadressen: [], grund: "Die Websuche ist fehlgeschlagen.", fehler: true }) });
  assert.equal(kaputt.ergebnis, "fehler", "ein technischer Fehler darf spaeter erneut versucht werden");
});

// ── 5b. Die Befunde der Live-Messung vom 23.09.2026 ────────────────────────

test("Messung: <base href> — Jungfrau loeste den Contao-Link falsch auf", () => {
  const html = `<html><head><base href="https://www.jungfrau-marathon.test/"></head><body>
    <a href="de/strecke.html?file=files/content2/Plaene%20Marathon/2024/Originalstrecke_2024.gpx">GPX</a>
    <a href="de/strecke.html">Strecke</a></body></html>`;
  const seitenUrl = "https://www.jungfrau-marathon.test/de/strecke.html";
  assert.equal(
    s.gpxLinks(html, seitenUrl)[0].url,
    "https://www.jungfrau-marathon.test/de/strecke.html?file=files/content2/Plaene%20Marathon/2024/Originalstrecke_2024.gpx",
    "gegen die Seitenadresse aufgeloest waere es /de/de/strecke.html — eine HTML-Seite statt der Datei",
  );
  const en = s.gpxLinks(html, "https://www.jungfrau-marathon.test/en/course.html");
  assert.equal(en[0].url, s.gpxLinks(html, seitenUrl)[0].url, "dieselbe Datei von jeder Sprachseite — und damit nur einmal geladen");
});

test("Messung: ein Schraegstrich hinter .gpx ist derselbe Link", () => {
  const html = `{"a":"https:\\/\\/pdf.utmb.test\\/E101_2026_x.gpx\\/","b":"https:\\/\\/pdf.utmb.test\\/E101_2026_x.gpx"}`;
  const links = s.gpxLinks(html, "https://eiger.utmb.test/races/e101");
  assert.deepEqual(links.map((l) => [l.url, l.datei]), [["https://pdf.utmb.test/E101_2026_x.gpx", "E101_2026_x.gpx"]]);
});

test("Messung: wellige Strecke — die Hysterese zaehlt kleine Wellen nicht, der Vergleich schon", async () => {
  // 20 km mit einer 8-m-Welle alle 200 m: die 10-m-Hysterese des Profils
  // sieht davon fast nichts, der Veranstalter zaehlt jede Welle mit — der
  // Fall des Swiss Canyon Trail (1738 gegen 2632 Hm), nachgebaut.
  const dLat = 20 / 111_195;
  let pkt = "";
  for (let i = 0; i <= 1000; i++) {
    const ele = 600 + 4 * Math.sin((i * 20 * 2 * Math.PI) / 200);
    pkt += `<trkpt lat="${(46 + i * dLat).toFixed(7)}" lon="8"><ele>${ele.toFixed(2)}</ele></trkpt>`;
  }
  const gpxText = `<gpx><trk><trkseg>${pkt}</trkseg></trk></gpx>`;
  const { parseGpxPunkte, baueStreckenprofil } = await import("../lib/gpx.ts");
  const g = parseGpxPunkte(gpxText);
  const profil = baueStreckenprofil(g.punkte, { dateiname: "wellig.gpx", quelle: g.quelle });
  const vergleich = s.aufstiegRaster(g.punkte);
  assert.ok(profil.hmAuf < 200, `Hysterese ${profil.hmAuf}`);
  assert.ok(vergleich > 600, `Rastersumme ${vergleich}`);
  const ref = { distanzKm: 20, hmAuf: vergleich, herkunft: "veranstalter" };
  assert.equal(s.pruefeDatei(profil, ref).passt, false, "mit der Hysterese fiele die richtige Datei durch");
  assert.equal(s.pruefeDatei(profil, ref, vergleich).passt, true);

  // Und an der Stelle, an der es zaehlt: sucheStrecke muss die Rastersumme
  // weitergeben. Die Gegenprobe vom 24.09. liess das Argument dort weg und
  // blieb gruen — geprueft war nur pruefeDatei, nicht die Aufrufstelle.
  const start = "https://canyon.test/51k";
  const datei = "https://canyon.test/files/Canyon_51K_2026.gpx";
  const offiziell = Math.round(vergleich);
  const { anfrage } = netz({
    [start]: { text: seite("51K", `<p>Distanz 20 km, ${offiziell} Hm</p><a href="${datei}">GPX</a>`) },
    [datei]: { text: gpxText, typ: "application/octet-stream" },
  });
  const e = await s.sucheStrecke("u", rennen({ name: "Canyon 51K" }), {}, { anfrage, findeSeite: fund(start), lies: liest({ distanzKm: 20, hmAuf: offiziell }) });
  assert.equal(e.ergebnis, "gespeichert", e.hinweis);
  assert.equal(e.profil.fundort.url, datei);
});

test("Messung: zwei passende Dateien — die neuere gewinnt, nicht die genauere (Eiger E101)", async () => {
  const start = "https://eiger.utmb.test/races/e101";
  const alt = "https://pdf.utmb.test/GPX%202024/E101_2024_a.gpx";
  const neu = "https://pdf.utmb.test/GPX%202026/E101_2026_b.gpx";
  const { anfrage } = netz({
    [start]: {
      text: seite("E101", `<script>{"track":{"distance":100726,"gainElevation":6391,"lossElevation":6390},"x":"${alt.replaceAll("/", "\\/")}","gpxUrl":"${neu.replaceAll("/", "\\/")}"}</script>`),
    },
    [alt]: { text: strecke(100.7, 6100) },
    [neu]: { text: strecke(99.1, 6000) },
  });
  const e = await s.sucheStrecke("u", rennen({ name: "Eiger Ultra Trail E101", date: "2027-07-17" }), {}, { anfrage, findeSeite: fund(start), lies: liest({}) });
  assert.equal(e.ergebnis, "gespeichert");
  assert.equal(e.profil.fundort.url, neu, "die 100.7 km in den Seitendaten stammten von 2024 — genauer heisst nicht aktueller");
  assert.equal(e.profil.fundort.jahr, 2026);
});

test("Messung: die gefundene Seite gibt es nicht mehr — die Startseite der Domain, und 404 ist kein technischer Fehler", async () => {
  const tot = "https://stausee.test/offenekategorie/";
  const mitWurzel = netz({ "https://stausee.test/": { text: seite("Stauseelauf", "<p>7.5 km, 20 Hm</p>") } });
  const e1 = await s.sucheStrecke("u", rennen(), {}, { anfrage: mitWurzel.anfrage, findeSeite: fund(tot), lies: liest({ distanzKm: 7.5 }) });
  assert.ok(mitWurzel.aufrufe.includes("https://stausee.test/"));
  assert.equal(e1.ergebnis, "nur_eckdaten");
  const ganzTot = netz({});
  const e2 = await s.sucheStrecke("u", rennen(), {}, { anfrage: ganzTot.anfrage, findeSeite: fund(tot), lies: liest({}) });
  assert.equal(e2.ergebnis, "nichts", "sonst liefe die Suche alle sechs Stunden gegen dieselbe tote Adresse");
});

test("Messung: dieselbe Datei hinter zwei Sprachseiten wird einmal geladen", async () => {
  const de = "https://jm.test/de/strecke.html";
  const en = "https://jm.test/en/course.html";
  const datei = (p) => `https://jm.test${p}?file=files/Plaene/2024/Originalstrecke_2024.gpx`;
  const { anfrage, aufrufe } = netz({
    [de]: { text: seite("Strecke", `<p>42.195 km, 1953 Höhenmeter</p><a href="${datei("/de/strecke.html")}">GPX</a><a href="/en/course.html">EN</a>`) },
    [en]: { text: seite("Course", `<a href="${datei("/en/course.html")}">GPX</a>`) },
    [datei("/de/strecke.html")]: { text: strecke(42.3, 1900) },
    [datei("/en/course.html")]: { text: strecke(42.3, 1900) },
  });
  const findeSeite = async () => ({ url: de, fundadressen: [{ url: de, titel: "Strecke" }, { url: en, titel: "Course" }], grund: "", fehler: false });
  const e = await s.sucheStrecke("u", rennen({ name: "Jungfrau-Marathon" }), {}, { anfrage, findeSeite, lies: liest({ distanzKm: 42.195, hmAuf: 1953 }) });
  assert.equal(e.ergebnis, "gespeichert");
  assert.equal(aufrufe.filter((u) => u.includes("Originalstrecke")).length, 1, "live dreimal 5.2 MB");
});

test("Messung: ein Datei-Link ueber eine Seite (?file=…pdf) ist keine Seite", () => {
  const html = `<a href="/de/strecke.html?file=files/Marathon/Panoramakarte.pdf">Karte</a><a href="/de/strecke-details.html">Details</a>`;
  assert.deepEqual(s.streckenLinks(html, "https://jm.test/de/", new Set(["jm.test"]), []), ["https://jm.test/de/strecke-details.html"]);
});

test("datumBelegt: das Renndatum in den ueblichen Schreibweisen — und nur dieses", () => {
  for (const text of ["Samstag, 2. Oktober 2026", "am 02.10.2026 in Loosdorf", "le 2 octobre", "October 2, 2026", "2026-10-02", "Start 2.10. um 9 Uhr", "02/10/2026", "2 de Outubro · Paredes", "2 de octubre"]) {
    assert.equal(s.datumBelegt(text, "2026-10-02"), true, text);
  }
  for (const text of ["12.10.2026", "2.11.2026", "20. Oktober", "Oktober 21"]) assert.equal(s.datumBelegt(text, "2026-10-02"), false, text);
  assert.equal(s.datumBelegt("Sonntag, 3. März", "2027-03-03"), true, "mit echtem Umlaut, nicht in Umschrift");
});

test("Messung: gleichnamiges Rennen an einem anderen Datum — es wird gesagt (Backyard Ultra)", async () => {
  const start = "https://backyard-woanders.test/loosdorf";
  const loop = "https://backyard-woanders.test/loop.gpx";
  const { anfrage } = netz({
    [start]: { text: seite("Backyard Ultra Loosdorf", `<p>Start 17.10.2026 — Runde 6.7 km, 141 Hm</p><a href="/loop.gpx">GPX</a>`) },
    [loop]: { text: strecke(6.7, 141) },
  });
  const e = await s.sucheStrecke("u", rennen({ name: "Backyard Ultra", date: "2026-10-02" }), {}, { anfrage, findeSeite: fund(start), lies: liest({ distanzKm: 6.7, hmAuf: 141 }) });
  // Die Runde passt zu den Zahlen der fremden Seite — die Pruefung allein
  // kann das nicht unterscheiden. Das Datum schon.
  assert.equal(e.ergebnis, "gespeichert");
  assert.match(e.hinweis, /Das Renndatum \(2\.10\.2026\) steht auf den Seiten des Veranstalters nicht — prüf, ob es dein Rennen ist\./);
  const mitDatum = netz({
    [start]: { text: seite("Backyard Ultra Loosdorf", `<p>Start 2.10.2026 — Runde 6.7 km, 141 Hm</p><a href="/loop.gpx">GPX</a>`) },
    [loop]: { text: strecke(6.7, 141) },
  });
  const e2 = await s.sucheStrecke("u", rennen({ name: "Backyard Ultra", date: "2026-10-02" }), {}, { anfrage: mitDatum.anfrage, findeSeite: fund(start), lies: liest({ distanzKm: 6.7, hmAuf: 141 }) });
  assert.doesNotMatch(e2.hinweis, /Renndatum/);
});

test("Messung: Dateien unter den Fundadressen werden nicht als Seiten geholt", async () => {
  const start = "https://gletscher.test/run/";
  const pdf = "https://gletscher.test/wp-content/uploads/guide.pdf";
  const { anfrage, aufrufe } = netz({ [start]: { text: seite("Run", "<p>26.2 km, 2015 Hm</p>") } });
  const findeSeite = async () => ({ url: start, fundadressen: [{ url: start, titel: "Run" }, { url: pdf, titel: "Guide" }], grund: "", fehler: false });
  await s.sucheStrecke("u", rennen(), {}, { anfrage, findeSeite, lies: liest({ distanzKm: 26.2 }) });
  assert.ok(!aufrufe.includes(pdf));
});

// ── 6. Speichern, reservieren, melden (lokale Datenbank) ───────────────────

async function konto() {
  const [u] = await db.insert(users).values({ email: `strecke-${randomUUID()}@example.invalid`, name: "Strecke" }).returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur" });
  return u.id;
}
const weg = (uid) => db.delete(users).where(eq(users.id, uid));
const zeile = async (uid, id) => (await db.select().from(races).where(and(eq(races.userId, uid), eq(races.id, id))))[0];
const nachrichten = async (uid) => (await repo.getCoachMessages(uid, 1)).filter((m) => m.role === "assistant").map((m) => m.content);

test("sucheUndSpeichere: ablegen, melden, nicht zweimal", async (t) => {
  const uid = await konto();
  t.after(() => weg(uid));
  const datum = shiftIsoDate(HEUTE, 40);

  await t.test("gefunden: Profil mit Fundort, Eckdaten, Suchvermerk, Meldung im Chat", async () => {
    const id = await repo.addRace(uid, { name: "Swissalpine K42", date: datum, priority: "A", sport: "laufsport", kind: "wettkampf" });
    const { anfrage } = swissalpine();
    const a = await sucheUndSpeichere(uid, id, {}, { anfrage, findeSeite: fund(K42), lies: liest({ distanzKm: 42.1, hmAuf: 2609, hmAb: 2609, datei: 1 }) });
    assert.equal(a.ergebnis, "gespeichert");
    const z = await zeile(uid, id);
    assert.equal(z.course.fundort.url, K42_DATEI);
    assert.equal(z.eckdaten.distanzKm, 42.1);
    assert.equal(z.eckdaten.suche.ergebnis, "gespeichert");
    assert.ok((await nachrichten(uid)).some((m) => /gefunden und hinterlegt/.test(m)), "ohne Telegram und ohne Mail steht die Meldung im Chat");
    const nochmal = await sucheUndSpeichere(uid, id, {}, { anfrage, findeSeite: fund(K42), lies: liest({}) });
    assert.equal(nochmal.ergebnis, "schon_da", "eine hinterlegte Strecke wird nicht ersetzt");
  });

  await t.test("unpassend: nichts hinterlegt, Eckdaten und Grund schon", async () => {
    const id = await repo.addRace(uid, { name: "Swissalpine K23", date: datum, priority: "B", sport: "laufsport", kind: "wettkampf" });
    const a = await sucheUndSpeichere(uid, id, {}, { anfrage: swissalpine().anfrage, findeSeite: fund(K23), lies: liest({ distanzKm: 23.2, hmAuf: 923, hmAb: 923, datei: 1 }) });
    assert.equal(a.ergebnis, "unpassend");
    const z = await zeile(uid, id);
    assert.equal(z.course, null);
    assert.deepEqual([z.eckdaten.distanzKm, z.eckdaten.hmAuf, z.eckdaten.suche.ergebnis], [23.2, 923, "unpassend"]);
    assert.match(z.eckdaten.suche.hinweis, /12\.7 km statt 23\.2 km/);
    // Automatisch nicht noch einmal — auf Zuruf schon.
    assert.equal((await sucheUndSpeichere(uid, id, {}, { findeSeite: fund(K23) })).ergebnis, "nicht_angebracht");
    const zuruf = await sucheUndSpeichere(uid, id, { zuruf: true }, { anfrage: swissalpine().anfrage, findeSeite: fund(K23), lies: liest({ distanzKm: 23.2, hmAuf: 923, datei: 1 }) });
    assert.equal(zuruf.ergebnis, "unpassend");
  });

  await t.test("zwei Anstoesse gleichzeitig: nur einer sucht", async () => {
    const id = await repo.addRace(uid, { name: "Doppelt K42", date: datum, priority: "A", sport: "laufsport", kind: "wettkampf" });
    const langsam = async () => {
      await new Promise((r) => setTimeout(r, 150));
      return { url: null, fundadressen: [], grund: "In den Suchergebnissen stand keine offizielle Seite.", fehler: false };
    };
    const [a, b] = await Promise.all([sucheUndSpeichere(uid, id, {}, { findeSeite: langsam }), sucheUndSpeichere(uid, id, {}, { findeSeite: langsam })]);
    assert.deepEqual([a.ergebnis, b.ergebnis].sort(), ["laeuft_schon", "nichts"]);
  });

  await t.test("eine waehrend der Suche hochgeladene Strecke gewinnt", async () => {
    const id = await repo.addRace(uid, { name: "Upload K42", date: datum, priority: "A", sport: "laufsport", kind: "wettkampf" });
    const eigene = { version: 1, dateiname: "eigene.gpx", distanzM: 42000, hatHoehen: false, segmente: [], essFenster: [], kurve: [], hinweise: [] };
    const findeUndLadeHoch = async () => {
      await repo.setRaceCourse(uid, id, eigene);
      return { url: K42, fundadressen: [{ url: K42, titel: "K42" }], grund: "", fehler: false };
    };
    await sucheUndSpeichere(uid, id, {}, { anfrage: swissalpine().anfrage, findeSeite: findeUndLadeHoch, lies: liest({ distanzKm: 42.1, hmAuf: 2609, datei: 1 }) });
    assert.equal((await zeile(uid, id)).course.dateiname, "eigene.gpx");
  });

  await t.test("C-Rennen und Fussball: kein automatischer Lauf, kein Vermerk", async () => {
    for (const r of [
      { name: "Kleiner Lauf", priority: "C", sport: "laufsport" },
      { name: "FC Muri - FC Tägerig", priority: "A", sport: "fussball" },
    ]) {
      const id = await repo.addRace(uid, { ...r, date: datum, kind: "wettkampf" });
      assert.equal((await sucheUndSpeichere(uid, id, {}, { findeSeite: fund(K42) })).ergebnis, "nicht_angebracht");
      assert.equal((await zeile(uid, id)).eckdaten, null);
    }
  });

  await t.test("die Reservierung: ein haengender Lauf wird nach 15 Minuten abgeloest", async () => {
    const id = await repo.addRace(uid, { name: "Haenger K42", date: datum, priority: "A", sport: "laufsport", kind: "wettkampf" });
    const setze = (minuten) =>
      db.update(races).set({ eckdaten: { suche: { ergebnis: "laeuft", am: new Date(Date.now() - minuten * 60_000).toISOString(), hinweis: null } } }).where(eq(races.id, id));
    await setze(5);
    assert.equal(await repo.beansprucheStreckensuche(uid, id), false);
    assert.equal(await repo.beansprucheStreckensuche(uid, id, true), false, "auch auf Zuruf nicht, solange einer frisch laeuft");
    await setze(20);
    assert.equal(await repo.beansprucheStreckensuche(uid, id), true);
  });
});

test("Nachholen nur tagsueber: nachts stoesst der Takt nichts an, tagsueber schon", async (t) => {
  // Der erste Takt nach dem Deploy haette den Bestand um ein Uhr nachts
  // abgearbeitet — und jedes Ergebnis geht per Telegram aufs Telefon.
  assert.deepEqual([0, 3, 7, 8, 12, 21, 22, 23].map(nachholenErlaubt), [false, false, false, true, true, true, false, false]);
  const uid = await konto();
  t.after(() => weg(uid));
  await repo.addRace(uid, { name: "Nachts K42", date: shiftIsoDate(HEUTE, 40), priority: "A", sport: "laufsport", kind: "wettkampf" });
  assert.equal(await stosseOffeneStreckensuchenAn(uid, { stunde: 1 }), 0, "um ein Uhr nachts wird nichts angestossen");
  assert.equal(await stosseOffeneStreckensuchenAn(uid, { stunde: 10 }), 1, "um zehn Uhr schon");
});

test("streckeZeile: was der Coach in der Wettkampfliste liest", () => {
  assert.equal(streckeZeile({}), "");
  assert.equal(
    streckeZeile({ eckdaten: { distanzKm: 42.1, hmAuf: 2609, hmAb: 2609, herkunft: "veranstalter" }, course: { distanzM: 42270, hatHoehen: true, hmAuf: 2325, hmAb: 2324 } }),
    " · Strecke: 42.1 km, +2609/-2609 Hm laut Veranstalter, Streckendatei hinterlegt",
  );
  assert.equal(
    streckeZeile({ eckdaten: { distanzKm: 23.2, hmAuf: 923, herkunft: "veranstalter", suche: { ergebnis: "unpassend", am: "x", hinweis: "Auf swissalpine.ch liegt nur die K12-Datei." } } }),
    " · Strecke: 23.2 km, +923 Hm laut Veranstalter, keine Streckendatei; Streckensuche ohne passende Datei: Auf swissalpine.ch liegt nur die K12-Datei.",
  );
  assert.equal(streckeZeile({ eckdaten: { distanzKm: 12.5, herkunft: "athlet" } }), " · Strecke: 12.5 km laut Athlet, keine Streckendatei");
});

test("manage_races: strecke_suchen und Eckdaten des Athleten", async (t) => {
  const uid = await konto();
  t.after(() => weg(uid));
  const id = await repo.addRace(uid, { name: "Trail do Aqueduto", date: shiftIsoDate(HEUTE, 18), priority: "B", sport: "laufsport", kind: "wettkampf" });

  await t.test("ohne id und mit einer unbrauchbaren Adresse: klare Absage", async () => {
    assert.match(await executeRaceTool(uid, { action: "strecke_suchen" }), /brauche ich die id/);
    assert.match(await executeRaceTool(uid, { action: "strecke_suchen", id, url: "http://trail.test/" }), /nur https/);
    assert.match(await executeRaceTool(uid, { action: "strecke_suchen", id, url: "https://127.0.0.1/" }), /interne Adresse/);
  });

  await t.test("update mit eckdaten: als Feld, Herkunft Athlet", async () => {
    const text = await executeRaceTool(uid, { action: "update", id, eckdaten: { distanzKm: 12.5, hmAuf: 550 } });
    assert.match(text, /Eckdaten hinterlegt/);
    const z = await zeile(uid, id);
    assert.deepEqual([z.eckdaten.distanzKm, z.eckdaten.hmAuf, z.eckdaten.herkunft], [12.5, 550, "athlet"]);
  });

  await t.test("add: bei A/B mit Strecken-Sportart sagt der Coach, dass er sucht — sonst nicht", async () => {
    assert.match(await executeRaceTool(uid, { action: "add", name: "Zermatt Marathon", date: shiftIsoDate(HEUTE, 60), priority: "A", sport: "laufsport" }), /suche ich im Hintergrund/);
    assert.doesNotMatch(await executeRaceTool(uid, { action: "add", name: "Dorflauf", date: shiftIsoDate(HEUTE, 61), priority: "C", sport: "laufsport" }), /suche ich/);
  });
});
