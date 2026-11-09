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
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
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
const { FOTO_REGISTER, fotoFehler, fotosImVorschlag, freieFotos, keinFotoFreiText } = await import("../lib/marketing/fotoSperre.ts");
const { lesePruefbar } = await import("../lib/marketing/aktionen.ts");

const playwrightOrt = [process.env.SX_PLAYWRIGHT, (() => {
  try {
    return execSync("npm root -g", { encoding: "utf8" }).trim();
  } catch {
    return null;
  }
})()].find((o) => o && existsSync(join(o, "playwright")));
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

test("App: ein schon verwendetes Foto sperrt den Vorschlag — mit Ort, und dass keines mehr frei ist", () => {
  const n = beitrag([{ vorlage: "foto", titel: "T", text: "", bild: "geraete" }]);
  assert.deepEqual(fotosImVorschlag("instagram.beitrag", n), ["geraete"]);
  const f = fotoFehler("instagram.beitrag", n);
  assert.match(f, /geraete ist schon verwendet: postingplan:st-so, Story 8 \(2026-10-26\)/);
  assert.match(f, /postingplan:naechste Folie 3 \(2026-11-06\)/);
  if (!freieFotos().length) assert.match(f, /KEIN Foto mehr frei.*Inhaber/);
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
  }
});

// ── render.mjs und fotos.mjs ───────────────────────────────────────────────

const CSS = pathToFileURL(join(PAKET, "design", "signalrot.css")).href;
const folie = (src) =>
  `<!doctype html><html lang="de-CH"><head><meta charset="utf-8" /><link rel="stylesheet" href="${CSS}" /></head><body><div class="folie vollbild">` +
  (src ? `<img class="vollbild-bild" src="${src}" alt="" />` : "") +
  `<svg class="wortmarke" viewBox="0 0 300 100"><rect width="300" height="100" fill="currentColor" /></svg><div class="textblock"><h1 class="schlagzeile-gross">Eine Aussage.</h1></div></div></body></html>`;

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
  const neu = join(ordner, "neues-foto.png");
  execSync(`"${process.execPath}" -e "require('sharp')({create:{width:1600,height:2000,channels:3,background:'#336699'}}).composite([{input:{create:{width:800,height:600,channels:3,background:'#ffcc00'}},left:200,top:300}]).png().toFile(process.argv[1])" "${neu}"`, { cwd: WEB });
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

test("fotos.mjs: eintragen sperrt wie render.mjs (Titelbild eines Reels), liste sagt, wenn nichts mehr frei ist", mitBrowser, async () => {
  const ordner = mkdtempSync(join(tmpdir(), "foto-sperre-"));
  const register = join(ordner, "register.json");
  copyFileSync(REGISTER, register);
  const a = await lauf("fotos.mjs", ["eintragen", join(FOTOS, "hero-900.webp"), "--beitrag=reel", "--folie=titel"], register);
  assert.equal(a.code, 2, a.aus);
  assert.match(a.aus, /GESPERRT[\s\S]*hero/);
  const l = await lauf("fotos.mjs", ["liste"], register);
  if (!freieFotos().length) assert.match(l.aus, /Frei \(0\):\n- keines\. Dem Inhaber sagen, dass neue Fotos fehlen\./);
  assert.match(l.aus, /- geraete: .*postingplan:st-so/);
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
    assert.equal(registerPfad(), join(ziel, "fotos-verwendet.json"));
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
