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

/** Eine Seite mit den Bändern (wie beim Bau gesetzt) und den Knöpfen in die App. */
function seite({ suche = "", jetzt, baender }) {
  const knoepfe = [
    { children: [], textContent: `${P} Tage kostenlos testen` }, // Hero, Preise, Schluss
    { children: [{}], textContent: `Kostenlos testen${P} Tage kostenlos testen` }, // Kopfzeile: aeussere Spanne mit zwei inneren
    { children: [], textContent: "Kostenlos testen" },
    { children: [], textContent: "Alle Fragen und Antworten" },
  ];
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
  const umgebung = {
    document: {
      referrer: "",
      documentElement: { getAttribute: (n) => (n === "data-app" ? "https://app.sniixx.com" : null), classList: { add() {} } },
      querySelectorAll: (sel) => (sel === ".knopf span" ? knoepfe : []),
      querySelector: (sel) => elemente.find((e) => sel === `[data-aktion="${e.attr["data-aktion"]}"]`) ?? null,
      getElementById: () => null,
    },
    location: { search: suche, pathname: "/", host: "sniixx.com" },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    URL,
    URLSearchParams,
    Date: FesteZeit,
  };
  umgebung.window = umgebung;
  vm.runInNewContext(SKRIPT, umgebung);
  return { baender: elemente, knoepfe };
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
  // Klein geschrieben oder mit Trennzeichen getippt: derselbe Code wie in der App (normalisiereAktionscode).
  assert.equal(seite({ suche: "?einladung=chlaus-lauf", jetzt: AM_LAUF, baender: [CHLAUS] }).baender[0].hidden, false);
});

test("abgelaufener Code: nichts ändert sich, auch wenn die Seite vor dem Ablauf gebaut wurde", () => {
  const s = seite({ suche: "?einladung=CHLAUSLAUF", jetzt: CHLAUS.bis, baender: [CHLAUS] });
  assert.equal(s.baender[0].hidden, true);
  assert.equal(s.knoepfe[0].textContent, `${P} Tage kostenlos testen`);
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
    const m = new RegExp(`<div data-aktion="${a.code}" data-bis="(\\d+)" data-tage="(\\d+)" data-probe="(\\d+)" hidden=""`).exec(html);
    assert.ok(m, `${a.code}: kein verborgenes Band im Export`);
    assert.equal(Number(m[1]), a.bis);
    assert.equal(Number(m[2]), a.tage);
    assert.equal(m[3], P);
  }
  assert.equal((html.match(/data-aktion="/g) ?? []).length, aktiv.length, "ein abgelaufener Code steht noch in der Seite");
});
