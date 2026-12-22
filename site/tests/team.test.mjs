// Die Menschen hinter Sniixx (seit 18.10.2026).
//
// Fynn: "es kommt auf der ganzen Seite kein Mensch vor … Leute brauchen echte
// Menschen". Entschieden: voller Name und Foto, Erich Kohler als Mitgründer.
// Am Abend desselben Tages die Seite „Über uns“ (Entwurf B), die Fotos auch
// im Impressum, und bei Fynn das Rennvelo (von ihm bestätigt).
//
// Der Test hält fest: beide stehen mit Rolle, Text und Steckbrief da; jedes
// Foto liegt in jeder Breite vor und trägt keine Metadaten (kein Aufnahmeort);
// der Inhaber laut team.md ist der Inhaber laut Impressum; im Team-Text steht
// keine Adresse; und im Export zeigen Startseite, /ueber und Impressum die
// Fotos statt Initialen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { abschnitte, trenneKopf } from "../lib/kopf.ts";
import { mitgliedAus, teamAus } from "../lib/team.ts";
import { TEAM_FOTOS } from "../lib/teamFotos.ts";

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const WEB = path.join(SITE, "..", "web");
const lies = (p) => readFileSync(path.join(SITE, p), "utf8");
const TEAM = path.join(SITE, "public", "team");

const { kopf, text } = trenneKopf(lies("content/team.md"));
const ohneFoto = () => false;

/** Dieselbe Regel wie lib/teamFoto.ts (dort mit Laufzeit-Import, hier nachgebaut): jede Breite beider Varianten, beide Formate. */
const dateienVon = (name) =>
  ["quadrat", "gross"].flatMap((v) => TEAM_FOTOS[name][v].breiten.flatMap((b) => ["avif", "webp"].map((x) => `${name}-${v}-${b}.${x}`)));
const fotoDa = (name) => Object.hasOwn(TEAM_FOTOS, name) && dateienVon(name).every((d) => existsSync(path.join(TEAM, d)));

test("Fynn Zumstein und Erich Kohler stehen mit Rolle, Text und Steckbrief im Team", () => {
  assert.ok(kopf.titel, "kein Titel");
  const team = teamAus(abschnitte(text).teile, ohneFoto);
  const nach = Object.fromEntries(team.map((m) => [m.name, m]));
  assert.equal(nach["Fynn Zumstein"]?.rolle, "Gründer");
  assert.equal(nach["Erich Kohler"]?.rolle, "Mitgründer");
  assert.match(nach["Erich Kohler"].text, /über 30 Jahre/i, "die Erfahrung, die Fynn genannt hat");
  assert.match(nach["Fynn Zumstein"].text, /Rennvelo/, "das Rennvelo hat Fynn am 18.10.2026 bestätigt");
  for (const m of team) {
    assert.ok(m.text.length > 30, `${m.name}: kein richtiger Text`);
    assert.ok(m.zeilen.length >= 2, `${m.name}: kein Steckbrief für /ueber`);
  }
});

test("beide Steckbriefe haben dieselben Zeilen in derselben Reihenfolge", () => {
  // Wunsch vom 19.10.2026: „Es kann die selbe Zeile sein“ — nebeneinander vergleichbar.
  const team = teamAus(abschnitte(text).teile, ohneFoto);
  const titel = team.map((m) => m.zeilen.map((z) => z.titel).join(" · "));
  assert.ok(titel[0].length > 0);
  for (const t of titel) assert.equal(t, titel[0], `Steckbrief-Zeilen weichen ab: ${titel.join(" / ")}`);
});

test("Felder: rechtlich, Steckbrief-Zeilen mit Link, und laute Fehler", () => {
  const m = mitgliedAus(
    "Fynn Zumstein",
    "rolle: Gründer\nrechtlich: Inhaber\nfoto: fynn\nzeile: Bei Sniixx | App\nzeile: Erreichbar | [a@b.ch](mailto:a@b.ch)\n\nText über Fynn.",
    ohneFoto,
  );
  assert.equal(m.rechtlich, "Inhaber");
  assert.deepEqual(m.zeilen, [
    { titel: "Bei Sniixx", wert: "App" },
    { titel: "Erreichbar", wert: "[a@b.ch](mailto:a@b.ch)" },
  ]);
  assert.equal(m.text, "Text über Fynn.", "eine Zeile im Text wäre ein verrutschtes Feld");
  assert.equal(mitgliedAus("Erich Kohler", "rolle: Mitgründer\n\nText über Erich.", ohneFoto).rechtlich, null);
  assert.throws(() => mitgliedAus("X Y", "rolle: R\nzeile: ohne Trennstrich\n\nText.", ohneFoto), /Titel \| Wert/);
  assert.throws(() => mitgliedAus("X Y", "rolle: R\nzeile: Titel |\n\nText.", ohneFoto), /Titel \| Wert/);
});

test("der Inhaber laut team.md ist der Inhaber laut Impressum der App", () => {
  // Das Impressum zeigt „Inhaber, Gründer" unter dem Foto (components/TeamImpressum.tsx).
  // Wechselt der Inhaber, darf das Foto darüber nicht den alten nennen.
  const team = teamAus(abschnitte(text).teile, ohneFoto);
  const inhaber = team.filter((m) => m.rechtlich === "Inhaber").map((m) => m.name);
  const impressum = readFileSync(path.join(WEB, "content", "impressum.md"), "utf8");
  const laut = /Inhaber: \*\*([^*]+)\*\*/.exec(impressum)?.[1];
  assert.ok(laut, "im Impressum steht kein „Inhaber: **Name**“ mehr — Muster anpassen");
  assert.deepEqual(inhaber, [laut]);
});

test("im Team-Text steht keine Adresse und kein Wohnort", () => {
  // Dieselbe Grenze wie tests/inhaber.test.mjs: die Anschrift gehört ins Impressum.
  assert.doesNotMatch(text, /Haltenstrasse|5444|Künten|Kuenten|Aargau/i);
});

test("ohne Foto Initialen, mit Foto das Foto — nie ein leerer Rahmen", () => {
  const ohne = mitgliedAus("Fynn Zumstein", "rolle: Gründer\nfoto: fynn\n\nText über Fynn.", ohneFoto);
  assert.equal(ohne.foto, null);
  assert.equal(ohne.initialen, "FZ");
  const mit = mitgliedAus("Erich Kohler", "rolle: Mitgründer\nfoto: erich\n\nText über Erich.", (n) => n === "erich");
  assert.equal(mit.foto, "erich");
  assert.equal(mit.text, "Text über Erich.");
  // Ein Dateiname mit Pfadteilen wird nie zum Bild.
  assert.equal(mitgliedAus("X Y", "rolle: R\nfoto: ../geheim\n\nText.", () => true).foto, null);
  assert.throws(() => mitgliedAus("X Y", "foto: x\n\nText.", ohneFoto), /rolle/);
  assert.throws(() => mitgliedAus("X Y", "rolle: R", ohneFoto), /kein Text/);
});

test("jede Person mit Foto-Feld hat ihr Foto vollständig unter public/team — keine fällt still auf Initialen zurück", () => {
  const team = teamAus(abschnitte(text).teile, fotoDa);
  for (const m of team) assert.ok(m.foto, `${m.name}: Foto fehlt oder ist unvollständig (werkzeug/team/verarbeite.cjs laufen lassen)`);
  for (const [name, e] of Object.entries(TEAM_FOTOS)) {
    assert.ok(e.alt.length > 10, `${name}: Bildtext fehlt`);
    assert.equal(e.quadrat.seiten, 1, `${name}: der quadratische Ausschnitt ist nicht quadratisch`);
    assert.equal(e.gross.seiten, 0.75, `${name}: /ueber zeigt das grosse Foto im Format 3:4 (aspect-[3/4])`);
  }
});

test("unter public/team liegt nichts ausser den Fotos aus dem Manifest", () => {
  const erwartet = new Set(Object.keys(TEAM_FOTOS).flatMap(dateienVon));
  for (const d of readdirSync(TEAM)) assert.ok(erwartet.has(d), `public/team/${d} steht in keinem Manifest — Rest eines alten Zuschnitts?`);
});

test("kein Foto trägt Metadaten — kein EXIF, kein XMP, also auch kein Aufnahmeort", () => {
  // sharp schreibt ohne withMetadata() keine; ein von Hand ersetztes Bild könnte
  // aber den Ort der Aufnahme mitbringen (Handyfotos haben GPS im EXIF).
  for (const d of readdirSync(TEAM)) {
    const roh = readFileSync(path.join(TEAM, d));
    for (const marke of ["Exif", "EXIF", "<x:xmpmeta", "http://ns.adobe.com/xap/"]) {
      assert.equal(roh.indexOf(Buffer.from(marke)), -1, `public/team/${d} enthält ${marke}`);
    }
  }
});

test("die Fotos bleiben leicht genug für eine Seite, die man auf dem Handy öffnet", () => {
  // Grösste Fassung je Person; der Browser lädt auf dem Handy die kleinere.
  for (const name of Object.keys(TEAM_FOTOS)) {
    const b = Math.max(...TEAM_FOTOS[name].gross.breiten);
    const kb = readFileSync(path.join(TEAM, `${name}-gross-${b}.avif`)).length / 1024;
    assert.ok(kb < 320, `${name}-gross-${b}.avif hat ${Math.round(kb)} KB`);
    const q = readFileSync(path.join(TEAM, `${name}-quadrat-${TEAM_FOTOS[name].quadrat.breiten[0]}.avif`)).length / 1024;
    assert.ok(q < 40, `${name}: das runde Foto hat ${Math.round(q)} KB`);
  }
});

test("/ueber und Impressum zeigen das Team aus content/team.md", () => {
  const ueber = lies("app/ueber/page.tsx");
  assert.match(ueber, /inhalt\("team\.md"\)/);
  assert.match(ueber, /<TeamPortraet\b/);
  assert.match(lies("app/impressum/page.tsx"), /nachKopf=\{<TeamImpressum \/>\}/, "das Impressum zeigt die Fotos nicht mehr");
});

const OUT = path.join(SITE, "out");
const gebaut = existsSync(path.join(OUT, "index.html")) && existsSync(path.join(OUT, "ueber.html"));

// Auftrag vom 22.12.2026 (website-vorlage/ANLEITUNG.md): „Fynn und Erich nie auf
// der Startseite: kein Name, kein Foto, kein Team-Abschnitt.“ Bis dahin verlangte
// dieser Test das Gegenteil. Geprueft wird der ganze Export samt den Daten fuer
// die Suche, nicht nur der sichtbare Text. Der Link „Über uns“ bleibt.
test("im Export: Fynn und Erich stehen nicht auf der Startseite", { skip: gebaut ? false : "out/ fehlt — erst `npm run build`" }, () => {
  const html = readFileSync(path.join(OUT, "index.html"), "utf8");
  for (const verboten of [/\bFynn\b/i, /\bErich\b/i, /Zumstein/i, /Kohler/i, /\/team\//, /Vater und Sohn/i]) {
    assert.doesNotMatch(html, verboten, `index.html enthaelt ${verboten} — auf der Startseite steht niemand vom Team`);
  }
  assert.match(html, /href="\/ueber"/, "der Weg zu /ueber fehlt");
});

test("im Export: beide mit Foto auf /ueber und im Impressum", { skip: gebaut ? false : "out/ fehlt — erst `npm run build`" }, () => {
  const seiten = { "ueber.html": "gross", "impressum.html": "quadrat" };
  for (const [seite, variante] of Object.entries(seiten)) {
    const html = readFileSync(path.join(OUT, seite), "utf8");
    for (const [name, voll] of [["fynn", "Fynn Zumstein"], ["erich", "Erich Kohler"]]) {
      assert.ok(html.includes(voll), `${seite}: ${voll} fehlt`);
      assert.ok(html.includes(`/team/${name}-${variante}-`), `${seite}: das Foto von ${voll} fehlt (Initialen statt Bild?)`);
    }
  }
  const ueber = readFileSync(path.join(OUT, "ueber.html"), "utf8");
  assert.ok(ueber.includes("Fussball seit über 15 Jahren, Laufen, Rennvelo"), "der Steckbrief fehlt auf /ueber");
  assert.ok(ueber.includes("Ironman-WM auf Hawaii"), "Erichs Erfolge fehlen auf /ueber");
  assert.match(ueber, /Die Fotos von Fynn Zumstein und Erich Kohler stellen die beiden selbst zur Verfügung/, "die Bildnachweise sagen nicht, woher die Porträts kommen");
  const impressum = readFileSync(path.join(OUT, "impressum.html"), "utf8");
  assert.ok(impressum.includes("Inhaber, Gründer"), "im Impressum steht beim Foto nicht, wer der Inhaber ist");
});
