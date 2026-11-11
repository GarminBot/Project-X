// Jedes Foto nur einmal (Fynn, 09.11.2026: „Der post von heute hat wieder das
// kletterfoto drin…. Nimm es raus und bau eine sperre ein, dass jedes foto nur
// 1mal verwendet werden darf“). Das Kletterfoto stand am 26.10., 04.11. und
// 06.11. in gepostetem Material und am 09.11. wieder in einem Karussell.
//
// Geprueft wird die Sperre an allen drei Stellen, an denen ein Foto in einen
// Beitrag kommt:
//   - das Register (lib/marketing/fotoVerwendung.json) selbst,
//   - render.mjs und werkzeug/fotos.mjs (Folien und Bilder der Routinen und
//     der Sessions), als eigene Prozesse mit eigenem Register,
//   - der Katalog der App (fotoFehler, Schema der eigenen Folie, bild_vorlagen_lesen).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile, execSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";

const WEB = fileURLToPath(new URL("..", import.meta.url));
const REPO = join(WEB, "..");
const PAKET = join(REPO, "marketing-arbeiter");
const REGISTER = join(WEB, "lib", "marketing", "fotoVerwendung.json");
const FOTOS = join(REPO, "site", "public", "fotos");
const ausfuehren = promisify(execFile);

const { FOTOS: BIBLIOTHEK, vorlagenText } = await import("../lib/marketing/bilder.ts");
const { FOTO_REGISTER, FOTO_FREIGEBENDE_STATUS, fotoFehler, fotosImVorschlag, fotoStandText, keinFotoFreiText } = await import("../lib/marketing/fotoSperre.ts");
const { lesePruefbar } = await import("../lib/marketing/aktionen.ts");

// Dieselben Orte wie tests/marketingArbeiterPaket (dazu die globale Installation, die render.mjs selbst sucht).
const playwrightOrt = [
  process.env.SX_PLAYWRIGHT,
  join(process.env.USERPROFILE ?? process.env.HOME ?? "", ".claude", "skills", "playwright-skill", "node_modules"),
  (() => {
    try {
      return execSync("npm root -g", { encoding: "utf8" }).trim();
    } catch {
      return null;
    }
  })(),
].find((o) => o && existsSync(join(o, "playwright")));
const mitBrowser = { skip: playwrightOrt ? false : "Playwright nicht gefunden (SX_PLAYWRIGHT setzen)" };

// ── Das Register ───────────────────────────────────────────────────────────

test("Register: jedes Foto der Bibliothek steht drin, mit dHash — sonst erkennt die Sperre eine umbenannte Kopie nicht", () => {
  const r = JSON.parse(readFileSync(REGISTER, "utf8"));
  const ids = r.fotos.map((f) => f.id);
  assert.equal(new Set(ids).size, ids.length, "ein Foto doppelt im Register");
  for (const name of Object.keys(BIBLIOTHEK)) {
    const f = r.fotos.find((x) => x.id === name);
    assert.ok(f, `${name} fehlt im Register`);
    assert.equal(f.bibliothek, true, `${name}: nicht als Bibliothek markiert`);
    assert.ok(f.dhash?.length && f.dhash.every((h) => /^[0-9a-f]{16}$/.test(h)), `${name}: ohne dHash`);
  }
  // Bibliothek = die Fotos der Website (site/public/fotos): aus ihr bauen Routinen UND Sessions ihre Folien.
  const aufDerWebsite = new Set(readdirSync(FOTOS).map((d) => /^(.+)-\d{3,4}\.(?:webp|avif)$/.exec(d)?.[1]).filter(Boolean));
  for (const name of aufDerWebsite) assert.ok(r.fotos.some((f) => f.bibliothek && f.id === (r.alias[name] ?? name)), `${name} (site/public/fotos) fehlt im Register`);
  for (const f of r.fotos.filter((x) => x.bibliothek)) assert.ok(aufDerWebsite.has(f.id), `${f.id}: im Register als Bibliothek, aber nicht unter site/public/fotos`);
  for (const [von, nach] of Object.entries(r.alias)) assert.ok(r.fotos.some((f) => f.id === nach && f.bibliothek), `Alias ${von} → ${nach}: Ziel fehlt`);
});

test("Register: ab dem Stichtag hat jedes Foto genau einen Platz — keine zweite Verwendung, keine nach einer früheren", () => {
  const r = JSON.parse(readFileSync(REGISTER, "utf8"));
  assert.equal(r.stichtag, "2026-11-09");
  for (const f of r.fotos) {
    const v = f.verwendet ?? [];
    const plaetze = v.map((x) => `${x.beitrag}|${x.folie}`);
    assert.equal(new Set(plaetze).size, plaetze.length, `${f.id}: derselbe Platz zweimal`);
    for (const x of v) {
      assert.match(x.datum, /^\d{4}-\d{2}-\d{2}$/, `${f.id}: Datum`);
      assert.ok(["gepostet", "geplant"].includes(x.stand), `${f.id}: Stand ${x.stand}`);
    }
    const neu = v.filter((x) => x.datum >= r.stichtag);
    assert.ok(neu.length <= 1, `${f.id}: ab dem Stichtag ${neu.length}× verwendet (${plaetze.join(", ")})`);
    if (neu.length) assert.equal(v.length, 1, `${f.id}: stand schon vorher in einem Beitrag und jetzt wieder (${plaetze.join(", ")})`);
  }
});

test("Register: das gepostete 30-s-Reel vom 13.10. steht drin — Bahnsteig und MTB-Sprung sind dadurch vergeben", () => {
  const reel = FOTO_REGISTER.fotos.filter((f) => f.verwendet.some((v) => v.beitrag === "instagram:reel-30s")).map((f) => f.id).sort();
  assert.deepEqual(reel, ["funktionen", "hero", "kletterer-fels", "langlauf-loipe", "motocross-ktm", "mtb-sprung-schnee", "problem", "rennvelo-strasse", "schwimmer-kraul", "sport-fussball", "sprung-himmel"]);
  for (const id of ["problem", "mtb-sprung-schnee"]) {
    assert.deepEqual(FOTO_REGISTER.fotos.find((f) => f.id === id).verwendet.map((v) => v.beitrag), ["instagram:reel-30s"], `${id}: noch für einen geplanten Post reserviert`);
  }
});

test("Register: das Kletterfoto steht in keinem Beitrag ab dem 09.11. — und im heutigen Karussell nicht mehr", () => {
  const geraete = FOTO_REGISTER.fotos.find((f) => f.id === "geraete");
  assert.deepEqual(geraete.verwendet.filter((v) => v.datum >= "2026-11-09"), []);
  assert.deepEqual(
    FOTO_REGISTER.fotos.filter((f) => f.verwendet.some((v) => v.beitrag === "postingplan:f3")).map((f) => f.id),
    ["sport-radsport"],
  );
});

// ── Der Katalog der App ────────────────────────────────────────────────────

const beitrag = (folien) => ({ folien, beschriftung: "Ein Beitrag mit genug Text.", geplantFuer: "2026-12-01T18:00:00+01:00" });
const BILD = "0f8fad5b-d9cb-469f-a165-70867728950e";
/** Ein Register mit festem Stand, damit die Tests nicht kippen, wenn Fynn neue Fotos einträgt. */
const TEST_REGISTER = {
  stichtag: "2026-11-09",
  alias: { "see-hoch": "see" },
  fotos: [
    { id: "see", bibliothek: true, motiv: "See am Morgen", verwendet: [] },
    { id: "berg", bibliothek: true, motiv: "Berg", verwendet: [] },
    { id: "bruecke", bibliothek: true, motiv: "Brücke", verwendet: [{ beitrag: "postingplan:a", folie: "1", datum: "2026-10-26", stand: "gepostet" }] },
  ],
};

test("App: ein schon verwendetes Foto sperrt den Vorschlag — mit Ort, und dass keines mehr frei ist", () => {
  const n = beitrag([{ vorlage: "foto", titel: "T", text: "", bild: "geraete" }]);
  assert.deepEqual(fotosImVorschlag("instagram.beitrag", n), ["geraete"]);
  const f = fotoFehler("instagram.beitrag", n);
  assert.match(f, /geraete ist schon verwendet: postingplan:st-so, Story 8 \(2026-10-26\)/);
  assert.match(f, /postingplan:naechste Folie 3 \(2026-11-06\)/);
  // mit dem echten Register: was frei ist, steht dabei (oder dass keines mehr frei ist)
  assert.ok(f.includes(keinFotoFreiText(new Map([["geraete", "dieser Vorschlag"]]))));
  // hero-hoch ist ein Ausschnitt von hero — dieselbe Aufnahme
  assert.match(fotoFehler("instagram.beitrag", beitrag([{ vorlage: "foto", titel: "T", bild: "hero-hoch" }])), /hero ist schon verwendet/);
});

test("App: eine eigene Folie zählt mit ihren Fotos, auch in der Anzeige; zweimal im selben Vorschlag und in einem anderen Vorschlag ist gesperrt", () => {
  const neu = "neues-foto-im-test";
  assert.equal(fotoFehler("instagram.beitrag", beitrag([{ vorlage: "eigen", bild: BILD, titel: "T", fotos: [neu] }])), null);
  assert.equal(fotoFehler("instagram.beitrag", beitrag([{ vorlage: "eigen", bild: BILD, titel: "T", fotos: [] }])), null);
  assert.match(
    fotoFehler("instagram.beitrag", beitrag([{ vorlage: "eigen", bild: BILD, titel: "A", fotos: [neu] }, { vorlage: "eigen", bild: BILD, titel: "B", fotos: [neu] }])),
    /neues-foto-im-test steht mehrmals in diesem Vorschlag/,
  );
  assert.match(fotoFehler("instagram.beitrag", beitrag([{ vorlage: "eigen", bild: BILD, titel: "T", fotos: [neu] }]), [{ foto: neu, titel: "Instagram: Karussell" }]), /steht schon in einem anderen Vorschlag: „Instagram: Karussell“/);
  assert.match(fotoFehler("meta.anzeige", { bild: { vorlage: "eigen", bild: BILD, titel: "T", fotos: ["panorama"] } }), /panorama ist schon verwendet/);
  // ohne Foto (App-Ansicht, reine Flaeche) kein Fehler
  assert.equal(fotoFehler("instagram.beitrag", beitrag([{ vorlage: "screenshot", titel: "T", bild: "plan-woche-dunkel" }])), null);
});

test("App: «frei» zählt die Fotos in Vorschlägen mit — und die Ablehnung bietet nie das Foto an, das sie eben abgelehnt hat", () => {
  const R = TEST_REGISTER;
  assert.equal(keinFotoFreiText(new Map(), R), "Noch frei: see (See am Morgen), berg (Berg).");
  assert.equal(keinFotoFreiText(new Map([["see", "Instagram: A"]]), R), "Noch frei: berg (Berg).");
  assert.match(keinFotoFreiText(new Map([["see", "A"], ["berg", "B"]]), R), /KEIN Foto mehr frei.*Inhaber/);
  assert.equal(fotoStandText("see", new Map(), R), "frei");
  assert.equal(fotoStandText("see-hoch", new Map([["see", "Instagram: A"]]), R), "SCHON IN EINEM VORSCHLAG („Instagram: A“) — nicht nehmen");
  assert.match(fotoStandText("bruecke", new Map(), R), /^SCHON VERWENDET \(postingplan:a Folie 1/);
  // see hält ein anderer Vorschlag: der Fehler nennt nur noch berg als frei
  const f = fotoFehler("instagram.beitrag", beitrag([{ vorlage: "foto", titel: "T", bild: "see" }]), [{ foto: "see", titel: "Instagram: A" }], R);
  assert.match(f, /see steht schon in einem anderen Vorschlag/);
  assert.match(f, /Noch frei: berg \(Berg\)\.$/);
  // das eigene, zweimal genommene Foto ist danach auch nicht «frei»
  const g = fotoFehler("instagram.beitrag", beitrag([{ vorlage: "foto", titel: "A", bild: "berg" }, { vorlage: "foto", titel: "B", bild: "berg" }]), [], R);
  assert.match(g, /berg steht mehrmals/);
  assert.match(g, /Noch frei: see \(See am Morgen\)\.$/);
});

test("App: nur blockiert, abgelehnt und verfallen geben ein Foto frei — rückgängig und fehlgeschlagen halten es", () => {
  assert.deepEqual([...FOTO_FREIGEBENDE_STATUS].sort(), ["abgelehnt", "blockiert", "verfallen"]);
});

test("App: eine eigene Folie ohne Angabe ihrer Fotos ist ungültig — der Code sieht nicht ins Bild", () => {
  const ohne = lesePruefbar("social", "instagram.beitrag", beitrag([{ vorlage: "eigen", bild: BILD, titel: "Dein Plan" }]), { maxAenderung: 0.2 });
  assert.equal(ohne.ok, false);
  assert.match(ohne.fehler, /nennt ihre Fotos/);
  const mit = lesePruefbar("social", "instagram.beitrag", beitrag([{ vorlage: "eigen", bild: BILD, titel: "Dein Plan", fotos: [] }]), { maxAenderung: 0.2 });
  assert.equal(mit.ok, true, mit.fehler);
});

test("App: bild_vorlagen_lesen sagt je Foto, ob es frei ist, und was zu tun ist, wenn keines mehr frei ist", () => {
  for (const mitEigenen of [false, true]) {
    const t = vorlagenText(mitEigenen);
    assert.match(t, /- geraete: .*SCHON VERWENDET \(postingplan:st-so/);
    assert.match(t, /nur in EINEM Beitrag/);
    assert.ok(t.includes(keinFotoFreiText()));
    // ein Foto, das ein Vorschlag hält, heisst dort nicht «frei»
    const g = vorlagenText(mitEigenen, new Map([["sport-radsport", "Instagram: Test"]]));
    assert.match(g, /- sport-radsport: [^\n]*SCHON VERWENDET|- sport-radsport: [^\n]*SCHON IN EINEM VORSCHLAG/);
  }
});

// ── render.mjs und fotos.mjs ───────────────────────────────────────────────

const CSS = pathToFileURL(join(PAKET, "design", "signalrot.css")).href;
const folie = (src) =>
  `<!doctype html><html lang="de-CH"><head><meta charset="utf-8" /><link rel="stylesheet" href="${CSS}" /></head><body><div class="folie vollbild">` +
  (src ? `<img class="vollbild-bild" src="${src}" alt="" />` : "") +
  `<svg class="wortmarke" viewBox="0 0 300 100"><rect width="300" height="100" fill="currentColor" /></svg><div class="textblock"><h1 class="schlagzeile-gross">Eine Aussage.</h1></div></div></body></html>`;

const sharp = (await import("sharp")).default;
/** Ein Testbild mit Struktur (einfarbig hätte es keinen dHash): Fläche mit einem Rechteck darin. */
const testfoto = (pfad, grund, fleck, links = 200) =>
  sharp({ create: { width: 1600, height: 2000, channels: 3, background: grund } })
    .composite([{ input: { create: { width: 800, height: 600, channels: 3, background: fleck } }, left: links, top: 300 }])
    .png()
    .toFile(pfad);

async function lauf(skript, args, register) {
  try {
    const r = await ausfuehren(process.execPath, [join(PAKET, "werkzeug", skript), ...args], {
      encoding: "utf8",
      env: { ...process.env, SX_PLAYWRIGHT: playwrightOrt, SX_FOTO_REGISTER: register },
      timeout: 120_000,
    });
    return { code: 0, aus: r.stdout + r.stderr };
  } catch (err) {
    return { code: err.code ?? 1, aus: `${err.stdout ?? ""}${err.stderr ?? ""}` };
  }
}

test("render.mjs: ein verwendetes Foto ergibt kein PNG, auch umbenannt; ein neues wird eingetragen und ist danach für jede andere Folie gesperrt", mitBrowser, async () => {
  const ordner = mkdtempSync(join(tmpdir(), "foto-sperre-"));
  const register = join(ordner, "register.json");
  copyFileSync(REGISTER, register);
  const html = (name, src) => {
    const p = join(ordner, `${name}.html`);
    writeFileSync(p, folie(src));
    return p;
  };

  // 1. Das Kletterfoto aus der Bibliothek
  const a = await lauf("render.mjs", [html("klettern", pathToFileURL(join(FOTOS, "geraete-1400.webp")).href), "hoch", join(ordner, "a.png"), "--beitrag=probe", "--folie=1"], register);
  assert.equal(a.code, 2, a.aus);
  assert.match(a.aus, /GESPERRT[\s\S]*geraete[\s\S]*postingplan:st-so/);
  assert.equal(existsSync(join(ordner, "a.png")), false, "trotz Sperre ein PNG");

  // 2. Dieselbe Aufnahme als umbenannte Kopie in anderer Groesse: erkannt am dHash
  copyFileSync(join(FOTOS, "geraete-900.webp"), join(ordner, "meine-hand.webp"));
  const b = await lauf("render.mjs", [html("kopie", "meine-hand.webp"), "hoch", join(ordner, "b.png"), "--beitrag=probe", "--folie=1"], register);
  assert.equal(b.code, 2, b.aus);
  assert.match(b.aus, /GESPERRT[\s\S]*geraete/);

  // 3. Ohne Beitrag rendert keine Folie mit Foto
  await testfoto(join(ordner, "neues-foto.png"), "#336699", "#ffcc00");
  const c = await lauf("render.mjs", [html("neu", "neues-foto.png"), "hoch", join(ordner, "c.png")], register);
  assert.equal(c.code, 2, c.aus);
  assert.match(c.aus, /--beitrag=<name> --folie=<nummer>/);

  // 4. Mit Beitrag: eingetragen als geplant; dieselbe Folie darf neu rendern
  for (const k of [1, 2]) {
    const d = await lauf("render.mjs", [html("neu", "neues-foto.png"), "hoch", join(ordner, `d${k}.png`), "--beitrag=postingplan:test", "--folie=2"], register);
    assert.equal(d.code, 0, d.aus);
    assert.match(d.aus, /Fotos: neues-foto — eingetragen für postingplan:test, Folie 2/);
    assert.ok(existsSync(join(ordner, `d${k}.png`)));
  }
  const r = JSON.parse(readFileSync(register, "utf8"));
  const eintrag = r.fotos.find((f) => f.id === "neues-foto");
  assert.deepEqual(eintrag.verwendet.map((v) => [v.beitrag, v.folie, v.stand]), [["postingplan:test", "2", "geplant"]]);
  assert.ok(eintrag.sha256?.length === 1 && eintrag.dhash?.length === 1);

  // 5. Andere Folie desselben Beitrags und ein anderer Beitrag: gesperrt
  for (const [b2, f2] of [["postingplan:test", "3"], ["postingplan:anderer", "2"]]) {
    const e = await lauf("render.mjs", [html("neu", "neues-foto.png"), "hoch", join(ordner, "e.png"), `--beitrag=${b2}`, `--folie=${f2}`], register);
    assert.equal(e.code, 2, `${b2} ${f2}: ${e.aus}`);
    assert.match(e.aus, /neues-foto[\s\S]*postingplan:test Folie 2/);
  }

  // 6. Eine Folie ohne Foto braucht nichts
  const f = await lauf("render.mjs", [html("ohne", null), "hoch", join(ordner, "f.png")], register);
  assert.equal(f.code, 0, f.aus);

  // 7. fotos.mjs: der Entwurf wird nie gepostet — freigeben gibt das Foto zurueck
  const g = await lauf("fotos.mjs", ["freigeben", "postingplan:test"], register);
  assert.match(g.aus, /Wieder frei: neues-foto/);
  assert.equal(JSON.parse(readFileSync(register, "utf8")).fotos.some((x) => x.id === "neues-foto"), false);
  const h = await lauf("render.mjs", [html("neu", "neues-foto.png"), "hoch", join(ordner, "h.png"), "--beitrag=postingplan:anderer", "--folie=2"], register);
  assert.equal(h.code, 0, h.aus);
  // gepostet bleibt verwendet, auch nach «freigeben»
  await lauf("fotos.mjs", ["gepostet", "postingplan:anderer"], register);
  await lauf("fotos.mjs", ["freigeben", "postingplan:anderer"], register);
  assert.deepEqual(JSON.parse(readFileSync(register, "utf8")).fotos.find((x) => x.id === "neues-foto").verwendet.map((v) => v.stand), ["gepostet"]);
});

test("render.mjs: getauschtes oder entferntes Foto gibt seinen Platz frei, gepostet bleibt gepostet, «-dunkel» im Namen macht kein Foto zur App-Ansicht", mitBrowser, async () => {
  const ordner = mkdtempSync(join(tmpdir(), "foto-sperre-"));
  const register = join(ordner, "register.json");
  copyFileSync(REGISTER, register);
  const html = (name, src) => {
    const p = join(ordner, `${name}.html`);
    writeFileSync(p, folie(src));
    return p;
  };
  const stand = () => JSON.parse(readFileSync(register, "utf8")).fotos;
  await testfoto(join(ordner, "foto-a.png"), "#2f6b3a", "#e0c040", 100);
  await testfoto(join(ordner, "foto-b.png"), "#5a2f6b", "#40c0e0", 600);

  // Foto A auf ig-x/1, dann dieselbe Folie mit Foto B: A ist wieder frei
  assert.equal((await lauf("render.mjs", [html("x1", "foto-a.png"), "hoch", join(ordner, "x1.png"), "--beitrag=ig-x", "--folie=1"], register)).code, 0);
  const b = await lauf("render.mjs", [html("x1", "foto-b.png"), "hoch", join(ordner, "x1.png"), "--beitrag=ig-x", "--folie=1"], register);
  assert.equal(b.code, 0, b.aus);
  assert.match(b.aus, /Wieder frei: foto-a/);
  assert.equal(stand().some((f) => f.id === "foto-a"), false, "foto-a blieb für ig-x/1 eingetragen");
  assert.equal((await lauf("render.mjs", [html("y1", "foto-a.png"), "hoch", join(ordner, "y1.png"), "--beitrag=ig-y", "--folie=1"], register)).code, 0, "foto-a für einen anderen Beitrag gesperrt");

  // Dieselbe Folie ohne Foto neu gebaut: auch B wird frei
  const leer = await lauf("render.mjs", [html("x1", null), "hoch", join(ordner, "x1.png"), "--beitrag=ig-x", "--folie=1"], register);
  assert.equal(leer.code, 0, leer.aus);
  assert.match(leer.aus, /wieder frei: foto-b/);
  assert.equal(stand().some((f) => f.id === "foto-b"), false);

  // gepostet: Neu rendern lässt den Stand stehen, «freigeben» gibt nichts frei
  await lauf("fotos.mjs", ["gepostet", "ig-y"], register);
  assert.equal((await lauf("render.mjs", [html("y1", "foto-a.png"), "hoch", join(ordner, "y1.png"), "--beitrag=ig-y", "--folie=1"], register)).code, 0);
  assert.deepEqual(stand().find((f) => f.id === "foto-a").verwendet.map((v) => v.stand), ["gepostet"]);
  await lauf("fotos.mjs", ["freigeben", "ig-y"], register);
  assert.deepEqual(stand().find((f) => f.id === "foto-a").verwendet.map((v) => v.stand), ["gepostet"]);
  // ... und auch eine leer neu gebaute Folie gibt ein gepostetes Foto nicht frei
  await lauf("render.mjs", [html("y1", null), "hoch", join(ordner, "y1.png"), "--beitrag=ig-y", "--folie=1"], register);
  assert.deepEqual(stand().find((f) => f.id === "foto-a").verwendet.map((v) => v.stand), ["gepostet"]);

  // Ein Bibliotheksfoto, umbenannt auf «-dunkel» in einem Ordner «bilder/», ist trotzdem ein Foto
  const bilder = join(ordner, "bilder");
  (await import("node:fs")).mkdirSync(bilder);
  copyFileSync(join(FOTOS, "geraete-900.webp"), join(bilder, "plan-dunkel.webp"));
  const d = await lauf("render.mjs", [html("tarn", "bilder/plan-dunkel.webp"), "hoch", join(ordner, "tarn.png"), "--beitrag=ig-z", "--folie=1"], register);
  assert.equal(d.code, 2, d.aus);
  assert.match(d.aus, /GESPERRT[\s\S]*geraete/);
});

test("Register: jede Fotodatei im Repo, die in einen Beitrag kommen kann, erkennt die Sperre — auch ohne ihren Namen", mitBrowser, async () => {
  const ordner = mkdtempSync(join(tmpdir(), "foto-sperre-"));
  const register = join(ordner, "register.json");
  copyFileSync(REGISTER, register);
  // die grösste Fassung jedes Website-Fotos, alle Videofotos, Fynns Teamfoto
  const groesste = new Map();
  for (const d of readdirSync(FOTOS)) {
    const m = /^(.+)-(\d{3,4})\.webp$/.exec(d);
    if (m && Number(m[2]) > (groesste.get(m[1])?.[0] ?? 0)) groesste.set(m[1], [Number(m[2]), join(FOTOS, d)]);
  }
  const VIDEO = join(REPO, "video", "public", "fotos");
  const TEAM = join(REPO, "site", "public", "team");
  const dateien = [
    ...[...groesste].map(([name, [, pfad]]) => ({ pfad, soll: FOTO_REGISTER.alias[name] ?? name })),
    ...readdirSync(VIDEO).filter((d) => /\.jpe?g$/.test(d)).map((d) => ({ pfad: join(VIDEO, d), soll: null })),
    ...readdirSync(TEAM).filter((d) => /^fynn-.*\.webp$/.test(d)).map((d) => ({ pfad: join(TEAM, d), soll: "team-fynn" })),
  ];
  assert.ok(dateien.length >= 30, `nur ${dateien.length} Dateien gefunden`);
  const h = await lauf("fotos.mjs", ["hash", ...dateien.map((d) => d.pfad)], register);
  assert.equal(h.code, 0, h.aus);
  const zeilen = h.aus.trim().split("\n").map((z) => JSON.parse(z));
  assert.equal(zeilen.length, dateien.length);
  const { ladeRegister, findeFoto } = await import(pathToFileURL(join(PAKET, "werkzeug", "fotoSperre.mjs")).href);
  const r = ladeRegister(register);
  const unbekannt = [];
  zeilen.forEach((z, k) => {
    // ohne den Namen der Bibliothek: nur Bytes und dHash zählen
    const f = findeFoto(r, { bibliothek: null, sha256: z.sha256, dhash: z.dhash });
    if (!f || (dateien[k].soll && f.id !== dateien[k].soll)) unbekannt.push(`${z.quelle} → ${f?.id ?? "nichts"}`);
  });
  assert.deepEqual(unbekannt, [], "diese Dateien erkennt die Sperre nicht (sha256 und dHash ins Register: fotos.mjs hash)");
});

test("fotos.mjs: eintragen sperrt wie render.mjs (Titelbild eines Reels), liste sagt, wenn nichts mehr frei ist", mitBrowser, async () => {
  const ordner = mkdtempSync(join(tmpdir(), "foto-sperre-"));
  const register = join(ordner, "register.json");
  copyFileSync(REGISTER, register);
  const a = await lauf("fotos.mjs", ["eintragen", join(FOTOS, "hero-900.webp"), "--beitrag=reel", "--folie=titel"], register);
  assert.equal(a.code, 2, a.aus);
  assert.match(a.aus, /GESPERRT[\s\S]*hero/);
  const l = await lauf("fotos.mjs", ["liste"], register);
  const frei = JSON.parse(readFileSync(register, "utf8")).fotos.filter((f) => f.bibliothek && !f.verwendet.length);
  assert.match(l.aus, new RegExp(`Frei \\(${frei.length}\\):`));
  if (!frei.length) assert.match(l.aus, /Frei \(0\):\n- keines\. Dem Inhaber sagen, dass neue Fotos fehlen\./);
  assert.match(l.aus, /- geraete: .*postingplan:st-so/);
});

test("freigeben und neu rendern: ein freies Foto bleibt im Register, wenn seine Datei im Repo liegt — sonst erkennt die Sperre sie nicht mehr", async () => {
  // Am 11.11.2026 gab «fotos.mjs freigeben postingplan:dazwischen» das Foto video/public/fotos/rennen.jpg frei
  // und loeschte dabei seinen Eintrag samt SHA-256 und dHash: der Waechter «jede Fotodatei im Repo …» wurde rot.
  const ordner = mkdtempSync(join(tmpdir(), "foto-sperre-"));
  const register = join(ordner, "register.json");
  const r = JSON.parse(readFileSync(REGISTER, "utf8"));
  const imRepo = r.fotos.find((f) => !f.bibliothek && /^video\/public\/fotos\//.test(f.quelle));
  assert.ok(imRepo, "im Register steht kein Foto aus video/public/fotos mehr");
  const geplant = (folie) => [{ beitrag: "probe", folie, datum: "2026-12-01", stand: "geplant" }];
  imRepo.verwendet = geplant("1");
  r.fotos.push({ id: "fremd-probe", bibliothek: false, motiv: "Probe", quelle: "Original nicht im Repo", verwendet: geplant("2"), sha256: ["0".repeat(64)], dhash: ["0".repeat(16)] });
  writeFileSync(register, JSON.stringify(r, null, 2));
  const a = await lauf("fotos.mjs", ["freigeben", "probe"], register);
  assert.equal(a.code, 0, a.aus);
  assert.match(a.aus, new RegExp(`Wieder frei: .*${imRepo.id}`));
  const danach = JSON.parse(readFileSync(register, "utf8"));
  const eintrag = danach.fotos.find((f) => f.id === imRepo.id);
  assert.ok(eintrag, `${imRepo.id} ist aus dem Register verschwunden: ${imRepo.quelle} erkennt die Sperre dann nicht mehr`);
  assert.deepEqual(eintrag.verwendet, [], "freigegeben heisst: keine Verwendung mehr");
  assert.ok(eintrag.sha256.length && eintrag.dhash.length, "SHA-256 und dHash bleiben");
  assert.equal(danach.fotos.some((f) => f.id === "fremd-probe"), false, "ein Foto ohne Datei im Repo braucht ohne Verwendung keinen Eintrag");
  // Derselbe Weg in render.mjs (raeumePlatz): eine Folie wird ohne ihr Foto neu gebaut
  const { raeumePlatz } = await import(pathToFileURL(join(PAKET, "werkzeug", "fotoSperre.mjs")).href);
  const r2 = JSON.parse(readFileSync(REGISTER, "utf8"));
  r2.fotos.find((f) => f.id === imRepo.id).verwendet = geplant("1");
  assert.deepEqual(raeumePlatz(r2, { beitrag: "probe", folie: "1" }), [imRepo.id]);
  assert.ok(r2.fotos.some((f) => f.id === imRepo.id), "raeumePlatz hat den Eintrag einer Repo-Datei geloescht");
});

test("Paket: das Register geht mit ins Routinen-Repo, und render.mjs findet es dort", async () => {
  const { baue } = await import("../../marketing-arbeiter/veroeffentlichen.mjs");
  const ziel = mkdtempSync(join(tmpdir(), "foto-paket-"));
  baue(ziel, "kreativ");
  assert.equal(readFileSync(join(ziel, "fotos-verwendet.json"), "utf8"), readFileSync(REGISTER, "utf8"));
  const { registerPfad } = await import(pathToFileURL(join(ziel, "werkzeug", "fotoSperre.mjs")).href);
  const alt = process.env.SX_FOTO_REGISTER;
  delete process.env.SX_FOTO_REGISTER;
  try {
    // realpath: unter macOS ist tmpdir ein Verweis (/var → /private/var)
    assert.equal(realpathSync(registerPfad()), realpathSync(join(ziel, "fotos-verwendet.json")));
  } finally {
    if (alt !== undefined) process.env.SX_FOTO_REGISTER = alt;
  }
});

test("Anleitungen: Routinen und Sessions kennen die Regel und die Schalter", () => {
  const anweisung = readFileSync(join(PAKET, "ANWEISUNG.md"), "utf8");
  assert.match(anweisung, /Jedes Foto nur einmal/);
  assert.match(anweisung, /--beitrag=/);
  assert.match(anweisung, /fotos\.mjs liste/);
  assert.match(anweisung, /dem Inhaber/);
  const claude = readFileSync(join(REPO, "CLAUDE.md"), "utf8");
  assert.match(claude, /Jedes Foto nur einmal/);
  assert.match(claude, /fotoVerwendung\.json/);
});
