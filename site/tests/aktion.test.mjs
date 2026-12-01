// Wer vom Flyer kommt, sieht sein Angebot (01.12.2026). Der Chlauslauf-Flyer
// verspricht „30 Tage gratis“ mit Code CHLAUSLAUF, die Seite sagte überall
// „14 Tage kostenlos testen“. Gespielt wird der Weg mit den echten Teilen:
// die Liste aus web/lib/aktionscodes.ts (über lib/aktion.ts), das Band, wie
// components/Aktionsband.tsx es setzt, und public/bewegung.js in einer
// nachgebauten Seite (vm) — gültiger, abgelaufener, unbekannter und kein Code.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { aktionenAus, aktiveAktionen, endeNach } from "../lib/aktion.ts";
import { ZAHLEN } from "../lib/zahlen.ts";

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const SKRIPT = readFileSync(path.join(SITE, "public", "bewegung.js"), "utf8");
const QUELLE = readFileSync(path.join(SITE, "..", "web", "lib", "aktionscodes.ts"), "utf8");
const BAND = readFileSync(path.join(SITE, "components", "Aktionsband.tsx"), "utf8");
const LAYOUT = readFileSync(path.join(SITE, "app", "layout.tsx"), "utf8");
const OUT = path.join(SITE, "out");
const ohneBau = existsSync(path.join(OUT, "index.html")) ? false : "out/ fehlt — erst `npm run build`";
const P = String(ZAHLEN.probezeit_tage);
const CHLAUS = aktionenAus(QUELLE).find((a) => a.code === "CHLAUSLAUF");

/** Eine Seite mit den Bändern (wie beim Bau gesetzt), den Knöpfen, der Preis-Einleitung und Links. */
function seite({ suche = "", pfad = "/", jetzt, baender, lokal = {}, merk = null }) {
  const knoepfe = [
    { children: [], textContent: `${P} Tage kostenlos testen` }, // Hero, Preise, Schluss
    { children: [{}], textContent: `Kostenlos testen${P} Tage kostenlos testen` }, // Kopfzeile: aeussere Spanne mit zwei inneren
    { children: [], textContent: "Kostenlos testen" },
    { children: [], textContent: "Alle Fragen und Antworten" },
    { children: [], textContent: `${P} Tage kostenlos, ohne Karte. Danach ${ZAHLEN.preis_monat} CHF im Monat.` }, // [data-angebot]
    { children: [{}], textContent: `${P} Tage, ohne Karte. Sie beginnt …` }, // /preise, Abschnitt Probezeit: die Huelle
    { children: [], textContent: `${P} Tage, ohne Karte. Sie beginnt …` }, // und darin die Spanne des Absatzes
  ];
  const link = (href) => {
    const u = new URL(href);
    return { href, host: u.host, pathname: u.pathname, hash: u.hash };
  };
  const links = [link("https://app.sniixx.com/login?neu=1"), link("https://sniixx.com/preise"), link("https://sniixx.com/preise#abo"), link("https://sniixx.com/#fragen"), link("mailto:info@sniixx.com")];
  let klick = null;
  const hinweis = { hidden: true, addEventListener: (art, f) => art === "click" && (klick = f) };
  const elemente = baender.map((a) => ({
    hidden: true,
    attr: { "data-aktion": a.code, "data-bis": String(a.bis), "data-tage": String(a.tage), "data-probe": P },
    getAttribute(n) {
      return this.attr[n] ?? null;
    },
  }));
  class FesteZeit extends Date {
    constructor(...x) {
      super(...(x.length ? x : [jetzt]));
    }
    static now() {
      return jetzt;
    }
  }
  const lokalM = new Map(Object.entries(lokal));
  const sitzung = new Map(merk ? [["sx_herkunft", merk]] : []);
  const umgebung = {
    document: {
      referrer: "",
      documentElement: { getAttribute: (n) => (n === "data-app" ? "https://app.sniixx.com" : null), classList: { add() {} } },
      querySelectorAll: (sel) => (sel === ".knopf span,[data-angebot],[data-angebot] span" ? knoepfe : sel === "a[href]" ? links : []),
      querySelector: (sel) => elemente.find((e) => sel === `[data-aktion="${e.attr["data-aktion"]}"]`) ?? null,
      getElementById: (id) => (id === "hinweis" ? hinweis : null),
    },
    location: { search: suche, pathname: pfad, host: "sniixx.com" },
    localStorage: { getItem: (k) => lokalM.get(k) ?? null, setItem: (k, v) => lokalM.set(k, v), removeItem: (k) => lokalM.delete(k) },
    sessionStorage: { getItem: (k) => sitzung.get(k) ?? null, setItem: (k, v) => sitzung.set(k, v), removeItem: (k) => sitzung.delete(k) },
    URL,
    URLSearchParams,
    Date: FesteZeit,
  };
  umgebung.window = umgebung;
  vm.runInNewContext(SKRIPT, umgebung);
  const nichtMerken = () => klick({ target: { closest: (x) => (x === "[data-hinweis]" ? { getAttribute: () => "nein" } : null) } });
  return { baender: elemente, knoepfe, links, sitzung, nichtMerken };
}

const AM_LAUF = Date.parse("2026-12-05T10:00:00Z");

test("die Liste kommt aus web/lib/aktionscodes.ts, mit Tagen und letztem Tag", () => {
  assert.ok(CHLAUS, "CHLAUSLAUF steht nicht in der Liste");
  assert.equal(CHLAUS.tage, Number(/code:\s*"CHLAUSLAUF",\s*gesamtTage:\s*(\d+)/.exec(QUELLE)[1]));
  assert.ok(CHLAUS.tage > ZAHLEN.probezeit_tage, "ein Aktionscode gibt mehr als die Probezeit");
  // Ein anders geformter Eintrag fällt nicht still weg.
  assert.throws(() => aktionenAus("export const AKTIONSCODES: X[] = [\n  {\n    code: \"A\",\n    gueltigBis: \"2027-01-31\",\n  },\n];"), /1 Einträge, aber 0 gelesen/);
});

test("gültig bis und mit dem letzten Tag in Zürich — Winter und Sommer", () => {
  assert.equal(new Date(endeNach("2027-01-31")).toISOString(), "2027-01-31T23:00:00.000Z");
  assert.equal(new Date(endeNach("2026-07-15")).toISOString(), "2026-07-15T22:00:00.000Z");
  assert.equal(new Date(endeNach("2026-10-24")).toISOString(), "2026-10-24T22:00:00.000Z", "Tag vor der Umstellung: noch Sommerzeit");
  assert.equal(aktiveAktionen(endeNach("2027-01-31") - 1, QUELLE).some((a) => a.code === "CHLAUSLAUF"), true);
  assert.equal(aktiveAktionen(endeNach("2027-01-31"), QUELLE).some((a) => a.code === "CHLAUSLAUF"), false, "nach Mitternacht in Zürich kommt der Code nicht mehr in die Seite");
});

test("gültiger Code in der Adresse: das Band erscheint, die Probezeit-Knöpfe nennen seine Tage", () => {
  const s = seite({ suche: "?einladung=CHLAUSLAUF&utm_source=runclub", jetzt: AM_LAUF, baender: [CHLAUS] });
  assert.equal(s.baender[0].hidden, false, "das Band bleibt verborgen");
  assert.equal(s.knoepfe[0].textContent, `${CHLAUS.tage} Tage kostenlos testen`);
  assert.equal(s.knoepfe[1].textContent, `Kostenlos testen${P} Tage kostenlos testen`, "eine Spanne mit Kindern wird nicht überschrieben");
  assert.equal(s.knoepfe[2].textContent, "Kostenlos testen");
  assert.equal(s.knoepfe[3].textContent, "Alle Fragen und Antworten");
  assert.equal(s.knoepfe[4].textContent, `${CHLAUS.tage} Tage kostenlos, ohne Karte. Danach ${ZAHLEN.preis_monat} CHF im Monat.`, "die Preis-Einleitung nennt die Tage des Codes nicht");
  assert.equal(s.knoepfe[5].textContent, `${P} Tage, ohne Karte. Sie beginnt …`, "eine Huelle mit Kindern wird nicht ueberschrieben");
  assert.equal(s.knoepfe[6].textContent, `${CHLAUS.tage} Tage, ohne Karte. Sie beginnt …`, "der Absatz zur Probezeit auf /preise nennt die Tage des Codes nicht");
  // Klein geschrieben oder mit Trennzeichen getippt: derselbe Code wie in der App (normalisiereAktionscode).
  assert.equal(seite({ suche: "?einladung=chlaus-lauf", jetzt: AM_LAUF, baender: [CHLAUS] }).baender[0].hidden, false);
});

test("gültiger Code: Links der Website tragen ihn weiter, als Adresse — nichts Neues im Speicher", () => {
  const s = seite({ suche: "?einladung=chlauslauf", jetzt: AM_LAUF, baender: [CHLAUS] });
  assert.equal(s.links[1].href, "https://sniixx.com/preise?aktion=CHLAUSLAUF");
  assert.equal(s.links[2].href, "https://sniixx.com/preise?aktion=CHLAUSLAUF#abo", "der Anker bleibt hinten");
  assert.equal(s.links[3].href, "https://sniixx.com/#fragen", "ein Sprung auf derselben Seite bleibt, sonst laedt sie neu");
  assert.equal(s.links[4].href, "mailto:info@sniixx.com");
  assert.doesNotMatch(s.links[0].href, /aktion=/, "der Knopf in die App bekommt den Code als einladung, nicht als aktion");
  assert.deepEqual([...s.sitzung.keys()], ["sx_herkunft"], "ein neuer Speicher-Schluessel");
});

test("zweite Seite im selben Besuch (?aktion=…): Band und Tage stehen wieder da, die Herkunft bleibt die der ersten Seite", () => {
  const s = seite({ suche: "?aktion=CHLAUSLAUF", pfad: "/preise", jetzt: AM_LAUF, baender: [CHLAUS] });
  assert.equal(s.baender[0].hidden, false);
  assert.equal(s.knoepfe[0].textContent, `${CHLAUS.tage} Tage kostenlos testen`);
  assert.equal(s.knoepfe[4].textContent.startsWith(`${CHLAUS.tage} Tage kostenlos`), true);
  assert.equal(s.sitzung.has("sx_herkunft"), false, "aktion allein ist keine Herkunft — sonst ueberschriebe die zweite Seite die erste");
});

test("nur ?aktion= in der Adresse (geteilter Link, neuer Tab): der Knopf in die App bekommt den Code als einladung", () => {
  const s = seite({ suche: "?aktion=CHLAUSLAUF", pfad: "/preise", jetzt: AM_LAUF, baender: [CHLAUS] });
  assert.equal(s.links[0].href, "https://app.sniixx.com/login?neu=1&einladung=CHLAUSLAUF", "ohne einladung bekaeme er in der App die normale Probezeit");
  assert.equal(s.sitzung.has("sx_herkunft"), false, "nichts Neues gemerkt");
  // Im selben Besuch traegt der Merker der ersten Seite den Code schon: nicht doppelt.
  const besuch = seite({ suche: "?aktion=CHLAUSLAUF", pfad: "/preise", jetzt: AM_LAUF, baender: [CHLAUS], merk: "utm_source=runclub&einladung=CHLAUSLAUF&h_seite=%2F" });
  assert.equal(besuch.links[0].href, "https://app.sniixx.com/login?neu=1&utm_source=runclub&einladung=CHLAUSLAUF&h_seite=%2F");
  // Nach „Nicht merken“ geht er nicht in die App (wie jeder Code, Datenschutzerklaerung).
  assert.equal(seite({ suche: "?aktion=CHLAUSLAUF", pfad: "/preise", jetzt: AM_LAUF, baender: [CHLAUS], lokal: { sx_hinweis: "nein" } }).links[0].href, "https://app.sniixx.com/login?neu=1");
  const spaeter = seite({ suche: "?aktion=CHLAUSLAUF", pfad: "/preise", jetzt: AM_LAUF, baender: [CHLAUS] });
  spaeter.nichtMerken();
  assert.equal(spaeter.links[0].href, "https://app.sniixx.com/login?neu=1", "nach dem Tipp auf „Nicht merken“ traegt der Knopf den Code noch");
  // Abgelaufen: nichts.
  assert.equal(seite({ suche: "?aktion=CHLAUSLAUF", pfad: "/preise", jetzt: CHLAUS.bis, baender: [CHLAUS] }).links[0].href, "https://app.sniixx.com/login?neu=1");
});

test("„Nicht merken“: das Band steht auf der Seite mit dem Code, die Links tragen ihn nicht weiter", () => {
  const vorher = seite({ suche: "?einladung=CHLAUSLAUF", jetzt: AM_LAUF, baender: [CHLAUS], lokal: { sx_hinweis: "nein" } });
  assert.equal(vorher.baender[0].hidden, false);
  assert.equal(vorher.links[1].href, "https://sniixx.com/preise");
  // Erst auf dieser Seite gewaehlt: die Links werden zurueckgesetzt.
  const jetzt = seite({ suche: "?einladung=CHLAUSLAUF", jetzt: AM_LAUF, baender: [CHLAUS] });
  assert.match(jetzt.links[1].href, /aktion=CHLAUSLAUF/);
  jetzt.nichtMerken();
  assert.equal(jetzt.links[1].href, "https://sniixx.com/preise");
  assert.equal(jetzt.links[0].href, "https://app.sniixx.com/login?neu=1");
});

test("abgelaufener Code: nichts ändert sich, auch wenn die Seite vor dem Ablauf gebaut wurde", () => {
  const s = seite({ suche: "?einladung=CHLAUSLAUF", jetzt: CHLAUS.bis, baender: [CHLAUS] });
  assert.equal(s.baender[0].hidden, true);
  assert.equal(s.knoepfe[0].textContent, `${P} Tage kostenlos testen`);
  assert.equal(s.links[1].href, "https://sniixx.com/preise", "ein abgelaufener Code reist nicht weiter");
  const zweite = seite({ suche: "?aktion=CHLAUSLAUF", pfad: "/preise", jetzt: CHLAUS.bis, baender: [CHLAUS] });
  assert.equal(zweite.baender[0].hidden, true, "auf der zweiten Seite nach Mitternacht");
  assert.equal(zweite.knoepfe[4].textContent.startsWith(`${P} Tage`), true);
  // Am letzten Tag kurz vor Mitternacht gilt er noch.
  assert.equal(seite({ suche: "?einladung=CHLAUSLAUF", jetzt: CHLAUS.bis - 1, baender: [CHLAUS] }).baender[0].hidden, false);
});

test("unbekannter Code oder keiner: nichts ändert sich", () => {
  for (const suche of ["?einladung=GIBTSNICHT", "", "?utm_source=instagram", '?einladung="]']) {
    const s = seite({ suche, jetzt: AM_LAUF, baender: [CHLAUS] });
    assert.equal(s.baender[0].hidden, true, `${suche}: das Band erscheint`);
    assert.equal(s.knoepfe[0].textContent, `${P} Tage kostenlos testen`, `${suche}: der Knopf ändert sich`);
  }
});

test("das Band steht verborgen im Layout, nennt den Code beim Namen und speichert nichts", () => {
  assert.match(BAND, /hidden className=/, "ohne `hidden` stuende das Band auch ohne Code und ohne Skript da");
  assert.match(BAND, /Mit Code \{a\.code\}:/);
  assert.ok(LAYOUT.indexOf("<Aktionsband />") > LAYOUT.indexOf("<Hinweis />") && LAYOUT.indexOf("<Aktionsband />") < LAYOUT.indexOf("<Kopf />"), "das Band gehoert zwischen Hinweis und Kopfzeile");
  assert.doesNotMatch(BAND, /akzent/, "das Band ist kein Signalrot — die eine rote Aktion bleibt der Knopf");
});

test("im Export: jede Seite trägt das Band verborgen, mit Tagen und Ende aus der Liste", { skip: ohneBau }, () => {
  const html = readFileSync(path.join(OUT, "index.html"), "utf8");
  const aktiv = aktiveAktionen(Date.now(), QUELLE);
  for (const a of aktiv) {
    // data-nosnippet: keine Suchmaschine zeigt «Mit Code …» als Ausschnitt.
    const m = new RegExp(`<div data-nosnippet="[^"]*" data-aktion="${a.code}" data-bis="(\\d+)" data-tage="(\\d+)" data-probe="(\\d+)" hidden=""`).exec(html);
    assert.ok(m, `${a.code}: kein verborgenes Band im Export`);
    assert.equal(Number(m[1]), a.bis);
    assert.equal(Number(m[2]), a.tage);
    assert.equal(m[3], P);
  }
  assert.equal((html.match(/data-aktion="/g) ?? []).length, aktiv.length, "ein abgelaufener Code steht noch in der Seite");
  // Der Abschnitt „Die Probezeit“ auf /preise traegt die Markierung, sein Absatz beginnt mit den Tagen.
  const preise = readFileSync(path.join(OUT, "preise.html"), "utf8").split("<!-- -->").join("");
  assert.ok(new RegExp(`data-angebot="true"><div[^>]*><p[^>]*><span>${P} Tage, ohne Karte`).test(preise), "/preise: der Absatz zur Probezeit ist nicht markiert");
  // Die Preis-Einleitung auf Startseite und /preise traegt die Markierung, ihr Text beginnt mit den Tagen.
  for (const n of ["index.html", "preise.html"]) {
    const t = readFileSync(path.join(OUT, n), "utf8").split("<!-- -->").join("");
    assert.ok(new RegExp(`<p data-angebot="true"[^>]*>${P} Tage kostenlos`).test(t), `${n}: die Preis-Einleitung ist nicht markiert`);
  }
});
