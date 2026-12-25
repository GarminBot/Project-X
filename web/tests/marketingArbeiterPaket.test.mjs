// Der Werkzeugkasten der Claude-Code-Routinen (marketing-arbeiter/) gegen die
// App: der echte Client (werkzeug/sx.mjs) ueber einen kleinen HTTP-Server an
// die echten Routen, der Renderer, das Veroeffentlichen — und Waechter, die
// anschlagen, sobald Anleitung und App auseinanderlaufen (ein Werkzeugname,
// den es nicht gibt; ein Endpunkt, der fehlt; eine Farbe, die nicht stimmt).
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  const m = zeile.match(/^(DATABASE_URL|ENCRYPTION_KEY)=(.*)$/);
  if (m) process.env[m[1]] = m[2].trim().replace(/^"|"$/g, "");
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) throw new Error("Nur gegen eine lokale Datenbank.");

const WEB = fileURLToPath(new URL("..", import.meta.url));
const PAKET = join(WEB, "..", "marketing-arbeiter");
const SX = join(PAKET, "werkzeug", "sx.mjs");

// Alle Importe VOR dem ersten test().
const { db } = await import("../db/index.ts");
const S = await import("../db/schema.ts");
const { eq, inArray, like } = await import("drizzle-orm");
const A = await import("../lib/marketing/arbeiter.ts");
const E = await import("../lib/marketing/einstellungen.ts");
const { werkzeugeFuer } = await import("../lib/marketing/werkzeuge.ts");
const { ROLLEN_IDS, ROLLE_VON } = await import("../lib/marketing/rollen.ts");
const { FORMATE, vorlagenText } = await import("../lib/marketing/bilder.ts");
const { vergissBetreiber } = await import("../lib/marketing/betreiber.ts");
const { baue, DATEIEN } = await import("../../marketing-arbeiter/veroeffentlichen.mjs");
const { PROBEZEIT_TAGE } = await import("../lib/probezeit.ts");
const routen = {
  "/start": await import("../app/api/marketing/arbeiter/start/route.ts"),
  "/werkzeug": await import("../app/api/marketing/arbeiter/werkzeug/route.ts"),
  "/bild": await import("../app/api/marketing/arbeiter/bild/route.ts"),
  "/ende": await import("../app/api/marketing/arbeiter/ende/route.ts"),
  "/lage": await import("../app/api/marketing/arbeiter/lage/route.ts"),
};
const sharp = (await import("sharp")).default;
const { marketingExklusiv } = await import("./marketingSperre.mjs");
let sperreFrei = null;

const MARKER = `Paket${randomUUID().slice(0, 6)}`;
let server;
let basis = "";
let schluessel = "";
let altEinst = null;
let altArbeiter = null;
const admin = randomUUID();
const ordner = mkdtempSync(join(tmpdir(), "sx-paket-"));

/**
 * Der Client, wie ihn die Routine ruft — als eigener Prozess, im eigenen
 * Ordner. ASYNCHRON: der HTTP-Server laeuft in DIESEM Prozess; ein
 * execFileSync hielte seine Ereignisschleife an, und curl wartete auf einen
 * Server, der nicht antworten kann.
 */
const ausfuehren = promisify(execFile);
const sx = async (...args) => sxMit(schluessel, ...args);
const sxMit = async (mitSchluessel, ...args) => {
  try {
    const r = await ausfuehren(process.execPath, [SX, ...args], { cwd: ordner, encoding: "utf8", timeout: 120_000, env: { ...process.env, SNIIXX_APP: basis, SNIIXX_SCHLUESSEL: mitSchluessel } });
    return { code: 0, aus: r.stdout + r.stderr };
  } catch (err) {
    return { code: err.code ?? 1, aus: `${err.stdout ?? ""}${err.stderr ?? ""}` };
  }
};

after(() => rmSync(ordner, { recursive: true, force: true }));

// ── Der echte Client gegen die echten Routen ───────────────────────────────
//
// Nur diese beiden Tests brauchen die gemeinsamen Zeilen, also halten nur sie die Sperre. Danach rendert die
// Datei minutenlang Bilder. Bis zum 25.12.2026 hielt sie die Sperre dabei weiter, und alle anderen
// Marketing-Dateien standen solange an.

describe("Der echte Client gegen die echten Routen", () => {
  before(async () => {
    sperreFrei = await marketingExklusiv();
    [altEinst] = await db.select().from(S.engineSettings).where(eq(S.engineSettings.id, E.MARKETING_SETTINGS_ID));
    [altArbeiter] = await db.select().from(S.engineSettings).where(eq(S.engineSettings.id, A.ARBEITER_SETTINGS_ID));
    await db.insert(S.users).values({ id: admin, email: `${MARKER.toLowerCase()}@test.local`, name: `Admin ${MARKER}` });
    await db.insert(S.athleteProfiles).values({ userId: admin, role: "admin" });
    vergissBetreiber();
    await E.speichereEinstellungen({ ...E.VORGABEN, motor: { ...E.VORGABEN.motor, social: "abo" } }, null);
    schluessel = await A.erzeugeSchluessel(null);
    // Ein HTTP-Server, der jede Anfrage als Web-Request an die echte Route gibt.
    server = createServer(async (req, res) => {
      const teile = [];
      for await (const t of req) teile.push(t);
      const url = new URL(req.url, "http://127.0.0.1");
      const route = routen[url.pathname.replace("/api/marketing/arbeiter", "")];
      if (!route) return res.writeHead(404).end("{}");
      const r = await route[req.method](
        new Request(url, { method: req.method, headers: { ...req.headers, "x-forwarded-for": "10.9.0.1" }, body: req.method === "GET" ? undefined : Buffer.concat(teile) }),
      );
      res.writeHead(r.status, Object.fromEntries(r.headers));
      res.end(Buffer.from(await r.arrayBuffer()));
    });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    basis = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    server?.close();
    const ids = (await db.select({ id: S.marketingLaeufe.id }).from(S.marketingLaeufe).where(eq(S.marketingLaeufe.anlass, "abo"))).map((r) => r.id);
    if (ids.length) {
      await db.delete(S.marketingAktionen).where(inArray(S.marketingAktionen.laufId, ids));
      await db.delete(S.marketingBilder).where(inArray(S.marketingBilder.laufId, ids));
      await db.delete(S.marketingLaeufe).where(inArray(S.marketingLaeufe.id, ids));
    }
    await db.delete(S.rateLimits).where(like(S.rateLimits.bucket, "marketing-arbeiter%"));
    for (const [id, alt] of [[E.MARKETING_SETTINGS_ID, altEinst], [A.ARBEITER_SETTINGS_ID, altArbeiter]]) {
      await db.delete(S.engineSettings).where(eq(S.engineSettings.id, id));
      if (alt) await db.insert(S.engineSettings).values(alt);
    }
    await db.delete(S.users).where(eq(S.users.id, admin));
    vergissBetreiber();
    await sperreFrei?.();
  });

  test("Client: lage, start, Werkzeug, Bild, ende — ein ganzer Lauf ueber den echten Client", async () => {
    const lage = await sx("lage");
    assert.equal(lage.code, 0, lage.aus);
    assert.match(lage.aus, /Zugang steht.*social/s);
    const start = await sx("start", "social");
    assert.equal(start.code, 0, start.aus);
    assert.match(start.aus, /## Werkzeuge/);
    assert.match(start.aus, /vorschlag_instagram_beitrag/);
    assert.ok(existsSync(join(ordner, ".sx", "lauf.json")), "die laufId liegt fuer die naechsten Befehle bereit");
    const { laufId } = JSON.parse(readFileSync(join(ordner, ".sx", "lauf.json"), "utf8"));
    writeFileSync(join(ordner, "eingabe.json"), "{}");
    const w = await sx("werkzeug", "bild_vorlagen_lesen", "eingabe.json");
    assert.equal(w.code, 0, w.aus);
    assert.match(w.aus, /sniixx\.com\/fotos\/panorama/, "Fotos mit genauer Adresse");
    const datei = join(ordner, "folie.png");
    writeFileSync(datei, await sharp({ create: { width: 1080, height: 1350, channels: 3, background: "#FAF7F6" } }).png().toBuffer());
    const b = await sx("bild", "folie.png", "hoch");
    assert.equal(b.code, 0, b.aus);
    const bildId = /Bild-ID: ([0-9a-f-]{36})/.exec(b.aus)?.[1];
    assert.ok(bildId, b.aus);
    const [gespeichert] = await db.select().from(S.marketingBilder).where(eq(S.marketingBilder.id, bildId));
    assert.equal(gespeichert.laufId, laufId);
    writeFileSync(join(ordner, "zusammenfassung.md"), "Testlauf: Vorlagen gelesen, eine Folie hochgeladen.");
    const e = await sx("ende", "zusammenfassung.md");
    assert.equal(e.code, 0, e.aus);
    assert.match(e.aus, /Lauf abgeschlossen: 0 Vorschläge/);
    assert.equal((await db.select().from(S.marketingLaeufe).where(eq(S.marketingLaeufe.id, laufId)))[0].status, "fertig");
    assert.ok(!existsSync(join(ordner, ".sx", "lauf.json")), "nach dem Ende kein offener Lauf mehr");
    assert.equal(readdirSync(join(ordner, ".sx")).filter((d) => d.startsWith("kopf-")).length, 0, "die Datei mit dem Schluessel ist weg");
  });

  test("Client: Fehler kommen als Klartext und Exit-Code — ohne Schluessel, falsches Format, ohne Lauf", async () => {
    const ohne = await sxMit("", "lage");
    assert.equal(ohne.code, 1);
    assert.match(ohne.aus, /HTTP 401/);
    assert.match((await sx("bild", "folie.png", "breit")).aus, /Format: hoch/);
    assert.match((await sx("werkzeug", "inhalte_lesen")).aus, /Kein laufender Lauf/);
    assert.match((await sx("start", "erfunden")).aus, /unbekannt/);
  });
});

// ── Renderer ───────────────────────────────────────────────────────────────

const playwrightOrt = [process.env.SX_PLAYWRIGHT, join(process.env.USERPROFILE ?? process.env.HOME ?? "", ".claude", "skills", "playwright-skill", "node_modules")].find(
  (o) => o && existsSync(join(o, "playwright")),
);

const ohnePlaywright = { skip: playwrightOrt ? false : "Playwright nicht gefunden (SX_PLAYWRIGHT setzen)" };

/**
 * Jeder Aufruf mit eigenem Foto-Register ohne Verwendungen: die Testbilder (und
 * die Fotos der Vorlagen) kommen hier absichtlich mehrmals vor. Die Sperre
 * selbst — jedes Foto nur einmal — prueft tests/fotoSperre.test.mjs.
 */
let registerNr = 0;
const leeresFotoRegister = () => {
  const r = JSON.parse(readFileSync(join(WEB, "lib", "marketing", "fotoVerwendung.json"), "utf8"));
  for (const f of r.fotos) f.verwendet = [];
  const p = join(ordner, `fotos-${++registerNr}.json`);
  writeFileSync(p, JSON.stringify(r));
  return p;
};
/** render.mjs als eigener Prozess, wie die Routine ihn ruft — asynchron, damit mehrere Folien gleichzeitig rendern. */
const rendere = async (html, format = "hoch", ziel = html.replace(/\.html$/, ".png")) => {
  const r = await ausfuehren(process.execPath, [join(PAKET, "werkzeug", "render.mjs"), html, format, ziel, "--beitrag=test"], {
    encoding: "utf8",
    env: { ...process.env, SX_PLAYWRIGHT: playwrightOrt, SX_FOTO_REGISTER: leeresFotoRegister() },
    timeout: 120_000,
  });
  return r.stdout + r.stderr;
};
/** Rendert {name: html} zu viert gleichzeitig; gibt {name: Ausgabe} zurueck. */
const rendereAlle = async (faelle, format = "hoch") => {
  const namen = Object.keys(faelle);
  const aus = {};
  let naechste = 0;
  await Promise.all(
    Array.from({ length: Math.min(4, namen.length) }, async () => {
      while (naechste < namen.length) {
        const name = namen[naechste++];
        const datei = join(ordner, `fall-${name}.html`);
        writeFileSync(datei, faelle[name]);
        aus[name] = await rendere(datei, format);
      }
    }),
  );
  return aus;
};
const CSS_URL = pathToFileURL(join(PAKET, "design", "signalrot.css")).href;
/** Eine Wortmarke als Platzhalter — render.mjs verlangt sie auf jeder Folie. */
const WORTMARKE = `<svg class="wortmarke" viewBox="0 0 300 100"><rect width="300" height="100" fill="currentColor" /></svg>`;
const folie = (inhalt, { klasse = "folie vollbild", attr = "", marke = true } = {}) =>
  `<!doctype html><html lang="de-CH"><head><meta charset="utf-8" /><link rel="stylesheet" href="${CSS_URL}" /></head><body><div class="${klasse}"${attr ? ` ${attr}` : ""}>${inhalt}${marke ? WORTMARKE : ""}<div class="textblock"><h1 class="schlagzeile-gross">Eine Aussage.</h1><p class="unterzeile">Ein Satz darunter.</p></div></div></body></html>`;
let bilderFuerFaelle = null;
/**
 * Testbilder mit bekannter Groesse: gross (2000×2500), klein (540×675 → 2× auf der Folie), dunkle App-Ansichten
 * (Russ wie die Screenshots): eine ohne hinterlegten Mindestmassstab und zwei mit den Namen echter Ansichten
 * (plan-woche mindestens 1.6×, chat-zahl 1×).
 */
const testbilder = () =>
  (bilderFuerFaelle ??= (async () => {
    const machen = async (name, breite, hoehe, farbe) => {
      await sharp({ create: { width: breite, height: hoehe, channels: 3, background: farbe } }).png().toFile(join(ordner, name));
      return pathToFileURL(join(ordner, name)).href;
    };
    return {
      gross: await machen("foto-2000.png", 2000, 2500, "#5c7a52"),
      klein: await machen("foto-540.png", 540, 675, "#5c7a52"),
      hintergrund: await machen("hintergrund-540.png", 540, 675, "#52667a"),
      app: await machen("app-dunkel.png", 1200, 900, "#1a0f0e"),
      planWoche: await machen("plan-woche-dunkel.png", 1200, 900, "#1a0f0e"),
      chat: await machen("chat-zahl-dunkel.png", 1200, 320, "#1a0f0e"),
    };
  })());
const HINWEIS = `<p class="demo-hinweis">App-Ansicht aus dem Demo-Konto</p>`;
const warnungen = (aus) => aus.split(/\r?\n/).filter((z) => z.startsWith("WARNUNG"));

test("Renderer: die Beispielfolien in genau den Massen der App, Schrift geladen, Text ausgegeben — der abgelehnte Stil wird gemeldet", ohnePlaywright, async () => {
  for (const [html, format] of [["titel.html", "hoch"], ["zahl-dunkel.html", "quadrat"]]) {
    const ziel = join(ordner, html.replace(".html", ".png"));
    const aus = execFileSync(process.execPath, [join(PAKET, "werkzeug", "render.mjs"), join(PAKET, "design", "beispiele", html), format, ziel, "--beitrag=test"], {
      encoding: "utf8",
      env: { ...process.env, SX_PLAYWRIGHT: playwrightOrt, SX_FOTO_REGISTER: leeresFotoRegister() },
      timeout: 120_000,
    });
    const m = await sharp(ziel).metadata();
    assert.deepEqual([m.width, m.height], [FORMATE[format].breite, FORMATE[format].hoehe]);
    assert.match(aus, /Schibsted Grotesk geladen/);
    assert.match(aus, /Text im Bild/);
    assert.ok(!/über den Rand/.test(aus), aus);
    // Textfolie auf leerer Fläche, Fuss in 28 px: genau das hat der Inhaber abgelehnt.
    assert.match(aus, /WARNUNG: Das grösste Bild deckt nur 0 % der Folie/, `${html}: leere Textfolie ohne Meldung\n${aus}`);
    assert.match(aus, /WARNUNG: Schrift unter 36 px.*28 px «sniixx\.com»/, `${html}: 28-px-Fuss ohne Meldung\n${aus}`);
  }
});

test("Renderer: die Vollbild-Vorlagen (Standard seit 11.10.2026) ohne Warnung, App-Ansichten nie kleiner als in der App", ohnePlaywright, async () => {
  // Der Inhaber hat Folien mit winzigen Screenshots und weichen Fotos
  // abgelehnt. Die Vorlagen sind das, was die Routinen kopieren: sie muessen
  // sauber rendern — nichts ueber den Rand, alle Bilder geladen, kein Bild zu
  // stark vergroessert, das Bild deckt die Folie, keine Schrift unter 36 px —,
  // und ein App-Ausschnitt darf nie kleiner sein als in der App selbst (sonst
  // ist .ausschnitt kaputt). Die Bilder kommen aus site/public statt von
  // sniixx.com: derselbe Stand wie die Website, und der Test braucht kein Netz
  // zur Website (die Schrift kommt weiter von fonts.googleapis.com).
  const SITE = join(WEB, "..", "site", "public");
  const vorlagen = ["vollbild-foto.html", "vollbild-app.html", "vollbild-chat.html", "vollbild-schluss.html"];
  const faelle = {};
  for (const html of vorlagen) {
    const quelle = readFileSync(join(PAKET, "design", "beispiele", html), "utf8");
    const pfade = [...new Set([...quelle.matchAll(/src="https:\/\/sniixx\.com\/([^"]+)"/g)].map((m) => m[1]))];
    assert.ok(pfade.length >= 1, `${html}: kein Bild von sniixx.com — greift die Suche noch?`);
    for (const p of pfade) assert.ok(existsSync(join(SITE, p)), `${html}: https://sniixx.com/${p} gibt es in site/public nicht`);
    assert.ok(quelle.includes('href="../signalrot.css"'), `${html}: bindet ../signalrot.css nicht ein`);
    faelle[html.replace(".html", "")] = quelle.replaceAll("https://sniixx.com/", `${pathToFileURL(SITE).href}/`).replace('href="../signalrot.css"', `href="${CSS_URL}"`);
  }
  const ausgaben = await rendereAlle(faelle);
  for (const [name, aus] of Object.entries(ausgaben)) {
    const m = await sharp(join(ordner, `fall-${name}.png`)).metadata();
    assert.deepEqual([m.width, m.height], [FORMATE.hoch.breite, FORMATE.hoch.hoehe], name);
    assert.match(aus, /Schibsted Grotesk geladen/, name);
    assert.deepEqual(warnungen(aus), [], `${name}:\n${aus}`);
    assert.match(aus, /Fläche: das grösste Bild deckt 100 % der Folie/, `${name}:\n${aus}`);
    const zeile = /Bilder \(Massstab gegenüber der Datei\): (.*)/.exec(aus)?.[1] ?? "";
    const bilder = [...zeile.matchAll(/(\S+\.webp) ([\d.]+)×(?: \(App-Ansicht, mindestens ([\d.]+)×\))?/g)].map((t) => ({ name: t[1], m: Number(t[2]), min: t[3] == null ? null : Number(t[3]) }));
    assert.ok(bilder.length >= 1, `${name}: kein Bild vermessen\n${aus}`);
    for (const b of bilder.filter((x) => /-(dunkel|hell)\.webp$/.test(x.name))) {
      assert.ok(b.min != null && b.min >= 1, `${name}: ${b.name} ohne Mindestmassstab erkannt\n${aus}`);
      assert.ok(b.m >= b.min, `${name}: ${b.name} nur ${b.m}× — Haupttext unter etwa 24 px (mindestens ${b.min}×)`);
      assert.match(aus, /App-Ansicht aus dem Demo-Konto/, `${name}: App-Ansicht ohne Hinweis`);
    }
    // Die Anleitung sagt «Unterzeile höchstens ein Satz» — die Vorlagen, die
    // die Routinen kopieren, muessen das vormachen (Pruefung vom 11.10.2026).
    const quelle = readFileSync(join(PAKET, "design", "beispiele", `${name}.html`), "utf8");
    for (const u of quelle.matchAll(/<p class="unterzeile">([^<]*)<\/p>/g)) {
      const saetze = u[1].trim().split(/(?<=[.!?])\s+/).filter(Boolean);
      assert.ok(saetze.length <= 1, `${name}: Unterzeile mit ${saetze.length} Sätzen: «${u[1].trim()}»`);
    }
  }
});

test("Renderer: jede App-Ansicht der Website hat in render.mjs einen Mindestmassstab", () => {
  // Ohne Eintrag gilt 1.5× — fuer die Chats viel zu streng, fuer plan-woche zu
  // lasch. Wer eine Ansicht auf der Website ergaenzt, misst ihren Haupttext.
  const quelle = readFileSync(join(PAKET, "werkzeug", "render.mjs"), "utf8");
  const tabelle = /const APP_MINDESTMASSSTAB = \{([^}]*)\}/.exec(quelle)?.[1] ?? "";
  const eingetragen = new Set([...tabelle.matchAll(/"([a-z-]+)":\s*([\d.]+)/g)].map((t) => t[1]));
  const ansichten = [...new Set(readdirSync(join(WEB, "..", "site", "public", "bilder")).map((d) => /^(.*)-(hell|dunkel)\.webp$/.exec(d)?.[1]).filter(Boolean))];
  assert.ok(ansichten.length >= 10, `nur ${ansichten.length} Ansichten gefunden — greift die Suche noch?`);
  assert.deepEqual(ansichten.filter((a) => !eingetragen.has(a)), [], "Ansicht ohne Mindestmassstab in render.mjs");
  assert.deepEqual([...eingetragen].filter((a) => !ansichten.includes(a)), [], "Mindestmassstab fuer eine Ansicht, die es nicht mehr gibt");
});

test("Renderer, Fläche: warnt bei 2/3-Bild und Streifen, still bei Vollbild, Auslauf in den Verlauf und data-ohne-bild", ohnePlaywright, async () => {
  // «wenn schon dennschon auf die ganze Seite» (Inhaber, 11.10.2026).
  const b = await testbilder();
  const aus = await rendereAlle({
    // wie die abgelehnten Folien: ein Bild mit Rand rundherum
    mitRand: folie(`<img src="${b.gross}" alt="" style="position:absolute;left:84px;top:300px;width:912px;height:900px;object-fit:cover" />`),
    // volle Breite, aber hart abgeschnitten — kein Auslauf
    harteKante: folie(`<img class="vollbild-bild" src="${b.gross}" alt="" style="--bild-hoehe: 900px" />`),
    // schmaler Streifen: auch mit Verlauf kein Vollbild
    streifen: folie(`<img class="vollbild-bild" src="${b.gross}" alt="" style="--bild-hoehe: 400px" /><div class="verlauf-unten" style="--verlauf-von: 200px; --verlauf-bis: 400px"></div>`),
    // ein Verlauf ist kein Bild
    nurVerlauf: folie(`<div style="position:absolute;inset:0;background:linear-gradient(#1a0f0e,#5c5250)"></div>`),
    // dunkle App-Ansicht auf hellem Grund: geht NICHT nahtlos über
    appAufHell: folie(`<img class="ausschnitt" src="${b.app}" alt="" style="--x: 0; --y: 0; --w: 1000; --h: 700; --s: 1; left: 40px; top: 150px" />`, { klasse: "folie" }),
    vollbild: folie(`<img class="vollbild-bild" src="${b.gross}" alt="" />`),
    auslauf: folie(`<img class="vollbild-bild" src="${b.gross}" alt="" style="--bild-hoehe: 900px" /><div class="verlauf-unten" style="--verlauf-von: 520px; --verlauf-bis: 880px"></div>`),
    hintergrund: folie(`<div style="position:absolute;inset:0;background:url('${b.gross}') center / cover no-repeat"></div>`),
    ohneBild: folie("", { attr: "data-ohne-bild" }),
  });
  const flaechenWarnung = (name) => warnungen(aus[name]).find((z) => /Das grösste Bild deckt nur/.test(z));
  for (const [name, prozent] of [["mitRand", 56], ["harteKante", 67], ["streifen", 30], ["nurVerlauf", 0], ["appAufHell", 48]]) {
    assert.ok(flaechenWarnung(name), `${name}: keine Flächen-Warnung\n${aus[name]}`);
    assert.match(flaechenWarnung(name), new RegExp(`deckt nur ${prozent} % der Folie — Vollbild-Stil: Bild oder App-Ansicht randlos über die ganze Folie`), name);
  }
  for (const name of ["vollbild", "auslauf", "hintergrund"]) {
    assert.equal(flaechenWarnung(name), undefined, `${name}: Vollbild, trotzdem gewarnt\n${aus[name]}`);
    assert.match(aus[name], /Fläche: das grösste Bild deckt 100 % der Folie/, name);
  }
  assert.equal(flaechenWarnung("ohneBild"), undefined, aus.ohneBild);
  assert.match(aus.ohneBild, /Fläche: Folie ohne Bild \(data-ohne-bild\)/);
});

test("Renderer, Auslauf: ein Foto zählt nur ganz, wenn es oben steht und am Ende wirklich in Russ ausläuft", ohnePlaywright, async () => {
  // Pruefung vom 11.10.2026: die Ausnahme sah nur, OB ein Verlauf ueber die
  // Bildkante reicht — .verlauf-unten liegt aber immer ueber der ganzen Folie.
  // Mit einer Zeile Verlauf, die nichts zeigt, ging das abgelehnte 2/3-Layout
  // still durch, und ein Foto unten wurde nach oben «verlaengert».
  const b = await testbilder();
  const aus = await rendereAlle({
    // die abgelehnte Folie: Text oben auf Russ, Foto unten (61 %), dazu ein Verlauf, der nichts zeigt
    fotoUnten: folie(`<img src="${b.gross}" alt="" style="position:absolute;left:0;top:520px;width:1080px;height:830px;object-fit:cover" /><div class="verlauf-unten" style="--verlauf-von: 100%; --verlauf-bis: 100%"></div>`),
    // Foto oben, harte Kante bei 690 px, Verlauf erst am Folienende
    unsichtbar: folie(`<img class="vollbild-bild" src="${b.gross}" alt="" style="--bild-hoehe: 690px" /><div class="verlauf-unten" style="--verlauf-von: 100%; --verlauf-bis: 100%"></div>`),
    // Verlauf mit guten Werten, aber VOR dem Foto im HTML — das Foto liegt darueber, die Kante bleibt
    hinter: folie(`<div class="verlauf-unten" style="--verlauf-von: 520px; --verlauf-bis: 880px"></div><img class="vollbild-bild" src="${b.gross}" alt="" style="--bild-hoehe: 900px" />`),
    // Verlauf so kurz, dass er selbst eine Kante ist (10 px), knapp vor dem Bildende
    hart: folie(`<img class="vollbild-bild" src="${b.gross}" alt="" style="--bild-hoehe: 900px" /><div class="verlauf-unten" style="--verlauf-von: 870px; --verlauf-bis: 880px"></div>`),
    // richtig: wie vollbild-foto.html
    gut: folie(`<img class="vollbild-bild" src="${b.gross}" alt="" style="--bild-hoehe: 900px" /><div class="verlauf-unten" style="--verlauf-von: 520px; --verlauf-bis: 880px"></div>`),
  });
  const flaeche = (name) => warnungen(aus[name]).find((z) => /Das grösste Bild deckt nur/.test(z));
  for (const [name, prozent] of [["fotoUnten", 61], ["unsichtbar", 51], ["hinter", 67], ["hart", 67]]) {
    assert.match(flaeche(name) ?? "", new RegExp(`deckt nur ${prozent} % der Folie`), `${name}: still durchgegangen\n${aus[name]}`);
  }
  assert.match(flaeche("unsichtbar"), /endet bei 690 px, \.verlauf-unten ist dort nicht voll Russ/, aus.unsichtbar);
  assert.match(flaeche("hinter"), /harte Kante bei 900 px/, aus.hinter);
  assert.match(flaeche("hart"), /mindestens 150 px vor -bis/, aus.hart);
  assert.equal(flaeche("gut"), undefined, aus.gut);
  assert.match(aus.gut, /Fläche: das grösste Bild deckt 100 % der Folie/);
});

test("Renderer, Schärfe: .scharf erlaubt 1.8× nur einer App-Ansicht — nie einem Foto, nie darüber", ohnePlaywright, async () => {
  const b = await testbilder();
  const aus = await rendereAlle({
    appZuGross: folie(`<img class="vollbild-bild" src="${b.gross}" alt="" /><img class="ausschnitt scharf" src="${b.app}" alt="" style="--x: 100; --y: 100; --w: 400; --h: 300; --s: 2; left: 66px; top: 160px" />${HINWEIS}`),
    fotoScharf: folie(`<img class="vollbild-bild" src="${b.gross}" alt="" /><img class="ausschnitt scharf" src="${b.gross}" alt="" style="--x: 100; --y: 100; --w: 500; --h: 300; --s: 1.8; left: 66px; top: 160px" />`),
    appScharf: folie(`<img class="vollbild-bild" src="${b.gross}" alt="" /><img class="ausschnitt scharf" src="${b.app}" alt="" style="--x: 100; --y: 100; --w: 500; --h: 300; --s: 1.8; left: 66px; top: 160px" />${HINWEIS}`),
  });
  const schaerfe = (name) => warnungen(aus[name]).find((z) => /zu stark vergrössert/.test(z));
  assert.match(schaerfe("appZuGross") ?? "", /app-dunkel\.png 2\.00× \(höchstens 1\.8×\)/, aus.appZuGross);
  assert.match(schaerfe("fotoScharf") ?? "", /foto-2000\.png 1\.80× \(höchstens 1\.5×\)/, aus.fotoScharf);
  assert.equal(schaerfe("appScharf"), undefined, aus.appScharf);
});

test("Renderer, App-Ansicht: zu klein (unter ihrem Mindestmassstab) wird gemeldet — je Ansicht, nicht pauschal", ohnePlaywright, async () => {
  // Pruefung vom 11.10.2026: plan-woche-dunkel in 1× ging als «deckt 100 %»
  // durch — die Kartentitel stehen dann bei 15 px, auf dem Handy rund 5 px.
  // Die Chats haben ihre Schrift schon in der Datei gross: 1× reicht dort.
  const b = await testbilder();
  const aus = await rendereAlle({
    planEinfach: folie(`<img class="ausschnitt" src="${b.planWoche}" alt="" style="--x: 0; --y: 0; --w: 1000; --h: 560; --s: 1; left: 40px; top: 150px" />${HINWEIS}`),
    planKnapp: folie(`<img class="ausschnitt" src="${b.planWoche}" alt="" style="--x: 0; --y: 0; --w: 600; --h: 400; --s: 1.5; left: 40px; top: 150px" />${HINWEIS}`),
    planGut: folie(`<img class="ausschnitt scharf" src="${b.planWoche}" alt="" style="--x: 0; --y: 0; --w: 630; --h: 400; --s: 1.6; left: 40px; top: 150px" />${HINWEIS}`),
    chatEinfach: folie(`<img class="vollbild-bild" src="${b.gross}" alt="" /><img class="ausschnitt" src="${b.chat}" alt="" style="--x: 0; --y: 0; --w: 960; --h: 300; --s: 1; left: 60px; top: 400px" />${HINWEIS}`),
    unbekannt: folie(`<img class="ausschnitt" src="${b.app}" alt="" style="--x: 0; --y: 0; --w: 1000; --h: 700; --s: 1; left: 40px; top: 150px" />${HINWEIS}`),
  });
  const klein = (name) => warnungen(aus[name]).find((z) => /App-Ansicht zu klein/.test(z));
  assert.match(klein("planEinfach") ?? "", /plan-woche-dunkel\.png 1\.00× \(mindestens 1\.6×\)/, aus.planEinfach);
  assert.match(klein("planKnapp") ?? "", /plan-woche-dunkel\.png 1\.50× \(mindestens 1\.6×\)/, aus.planKnapp);
  assert.match(klein("unbekannt") ?? "", /app-dunkel\.png 1\.00× \(mindestens 1\.5×\)/, aus.unbekannt);
  assert.match(aus.unbekannt, /für app ist kein Mindestmassstab hinterlegt/);
  assert.equal(klein("planGut"), undefined, aus.planGut);
  assert.equal(klein("chatEinfach"), undefined, aus.chatEinfach);
  // zu klein heisst auch: kein Vollbild (die Ausnahme fuer dunkle App-Ansichten gilt erst ab dem Mindestmassstab)
  assert.match(aus.planEinfach, /WARNUNG: Das grösste Bild deckt nur/, aus.planEinfach);
});

test("Renderer, Pflichten: App-Ansicht ohne Demo-Hinweis und Folie ohne Wortmarke werden gemeldet", ohnePlaywright, async () => {
  const b = await testbilder();
  const aus = await rendereAlle({
    ohneHinweis: folie(`<img class="ausschnitt scharf" src="${b.planWoche}" alt="" style="--x: 0; --y: 0; --w: 630; --h: 400; --s: 1.6; left: 40px; top: 150px" />`),
    hinweisVersteckt: folie(`<img class="ausschnitt scharf" src="${b.planWoche}" alt="" style="--x: 0; --y: 0; --w: 630; --h: 400; --s: 1.6; left: 40px; top: 150px" /><p class="demo-hinweis" style="opacity: 0">App-Ansicht aus dem Demo-Konto</p>`),
    mitHinweis: folie(`<img class="ausschnitt scharf" src="${b.planWoche}" alt="" style="--x: 0; --y: 0; --w: 630; --h: 400; --s: 1.6; left: 40px; top: 150px" />${HINWEIS}`),
    nurFoto: folie(`<img class="vollbild-bild" src="${b.gross}" alt="" />`),
    ohneMarke: folie(`<img class="vollbild-bild" src="${b.gross}" alt="" />`, { marke: false }),
  });
  const hinweis = (name) => warnungen(aus[name]).find((z) => /ohne den Hinweis „App-Ansicht aus dem Demo-Konto“/.test(z));
  const marke = (name) => warnungen(aus[name]).find((z) => /keine Wortmarke/.test(z));
  assert.ok(hinweis("ohneHinweis"), aus.ohneHinweis);
  assert.ok(hinweis("hinweisVersteckt"), aus.hinweisVersteckt);
  assert.equal(hinweis("mitHinweis"), undefined, aus.mitHinweis);
  assert.equal(hinweis("nurFoto"), undefined, "ein Foto braucht keinen Demo-Hinweis");
  assert.ok(marke("ohneMarke"), aus.ohneMarke);
  for (const name of ["ohneHinweis", "mitHinweis", "nurFoto"]) assert.equal(marke(name), undefined, `${name}:\n${aus[name]}`);
});

test("Über Claude Code sind die fertigen Vorlagen der App abgelehnt — für die App-Rollen bleibt die Liste", () => {
  // Pruefung vom 11.10.2026: social.md erlaubte «fertige Vorlagen» — genau
  // der abgelehnte Stil, und an render.mjs vorbei. Die Rollen mit Motor
  // «app» koennen keine eigene Folie bauen; ihre Liste bleibt.
  const abo = vorlagenText(true);
  const app = vorlagenText(false);
  assert.match(abo, /- eigen: deine selbst gestaltete Folie im Vollbild-Stil/);
  assert.match(abo, /- titel, zahl, liste, zitat, screenshot, foto: die fertigen Vorlagen der App — ABGELEHNT, nicht verwenden/);
  for (const v of ["titel", "zahl", "liste", "zitat", "screenshot", "foto"]) {
    assert.ok(!new RegExp(`^- ${v}: `, "m").test(abo), `${v} steht für Claude Code noch als Vorlage zur Wahl`);
    assert.match(app, new RegExp(`^- ${v}: `, "m"), `${v} fehlt den App-Rollen`);
  }
  assert.ok(!/eigen:/.test(app), "die App-Rollen koennen keine eigene Folie hochladen");
  for (const d of ["ANWEISUNG.md", join("rollen", "social.md"), join("rollen", "meta.md")]) {
    const text = readFileSync(join(PAKET, d), "utf8");
    assert.ok(!/entweder fertige Vorlagen/.test(text), `${d} erlaubt noch fertige Vorlagen`);
    assert.match(text, /`titel`, `zahl`, `liste`, `zitat`, `screenshot`, `foto`/, `${d} nennt die abgelehnten Vorlagen nicht`);
  }
});

test("Renderer, Schärfe: warnt, wenn ein Bild über 1.5× hochgerechnet wird — auch als Hintergrundbild und als Ausschnitt ohne .scharf", ohnePlaywright, async () => {
  const b = await testbilder();
  const aus = await rendereAlle({
    doppelt: folie(`<img class="vollbild-bild" src="${b.klein}" alt="" />`),
    hintergrundDoppelt: folie(`<div style="position:absolute;inset:0;background:url('${b.hintergrund}') center / cover no-repeat"></div>`),
    ausschnittOhneScharf: folie(`<img class="vollbild-bild" src="${b.gross}" alt="" /><img class="ausschnitt" src="${b.app}" alt="" style="--x: 100; --y: 100; --w: 500; --h: 300; --s: 1.6; left: 66px; top: 160px" />`),
    scharfGenug: folie(`<img class="vollbild-bild" src="${b.gross}" alt="" />`),
  });
  const schaerfe = (name) => warnungen(aus[name]).find((z) => /zu stark vergrössert/.test(z));
  assert.match(schaerfe("doppelt") ?? "", /foto-540\.png 2\.00× \(höchstens 1\.5×\)/, aus.doppelt);
  assert.match(schaerfe("hintergrundDoppelt") ?? "", /hintergrund-540\.png 2\.00× \(höchstens 1\.5×\)/, aus.hintergrundDoppelt);
  assert.match(schaerfe("ausschnittOhneScharf") ?? "", /app-dunkel\.png 1\.60× \(höchstens 1\.5×\)/, aus.ausschnittOhneScharf);
  assert.equal(schaerfe("scharfGenug"), undefined, aus.scharfGenug);
  assert.match(aus.scharfGenug, /foto-2000\.png 0\.54×/);
});

test("Renderer, randlos: .vollbild-bild und data-randlos dürfen über den Rand — Text darin nicht, und data-randlos an .folie gilt nicht", ohnePlaywright, async () => {
  const b = await testbilder();
  const aus = await rendereAlle({
    vollbildBild: folie(
      `<img class="vollbild-bild" src="${b.gross}" alt="" style="left:-120px;width:1320px" /><img class="frei" src="${b.gross}" alt="" style="position:absolute;left:600px;top:200px;width:700px;height:400px;object-fit:cover" />`,
    ),
    datenRandlos: folie(
      `<div data-randlos style="position:absolute;left:-200px;top:100px;width:1400px;height:600px"><img src="${b.gross}" alt="" style="display:block;width:100%;height:100%;object-fit:cover" /><h2 style="position:absolute;right:0;top:0;font-size:60px">Abgeschnitten</h2></div><img class="frei2" src="${b.gross}" alt="" style="position:absolute;left:900px;top:760px;width:400px;height:200px;object-fit:cover" />`,
      { attr: "data-randlos" },
    ),
  });
  const rand = (name) => {
    const z = warnungen(aus[name]).find((x) => x.startsWith("WARNUNG: über den Rand: "));
    return z ? z.slice("WARNUNG: über den Rand: ".length).replace(/\. Absichtlich.*$/, "").split(", ") : [];
  };
  assert.deepEqual(rand("vollbildBild"), ["img.frei"], aus.vollbildBild);
  assert.deepEqual(rand("datenRandlos").sort(), ["h2", "img.frei2"], aus.datenRandlos);
});

test("Renderer, Schrift: warnt bei Text unter 36 px mit dem Textanfang — auch skaliert; .demo-hinweis darf kleiner sein", ohnePlaywright, async () => {
  const aus = (
    await rendereAlle({
      schrift: folie(
        `<p style="position:absolute;left:76px;top:300px;font-size:28px">Kleiner Text, den auf dem Handy niemand liest</p><div style="position:absolute;left:76px;top:420px;transform:scale(0.5);transform-origin:0 0"><p style="font-size:48px">Skaliert</p></div><p style="position:absolute;left:76px;top:520px;font-size:40px">Gross genug</p><p class="demo-hinweis">App-Ansicht aus dem Demo-Konto</p>`,
      ),
    })
  ).schrift;
  const z = warnungen(aus).find((x) => /Schrift unter 36 px/.test(x)) ?? "";
  assert.match(z, /28 px «Kleiner Text, den auf dem Handy niemand…»/, aus);
  assert.match(z, /24 px «Skaliert»/, aus);
  assert.ok(!/Demo-Konto|Gross genug|Ein Satz darunter|Eine Aussage/.test(z), z);
});

// ── Waechter: Anleitung und App laufen nicht auseinander ───────────────────

test("Jeder Werkzeugname in der Anleitung gibt es in der App", () => {
  const alle = new Set(ROLLEN_IDS.flatMap((r) => werkzeugeFuer(r, 3, "takt").map((w) => w.definition.name)));
  const texte = [readFileSync(join(PAKET, "ANWEISUNG.md"), "utf8"), ...readdirSync(join(PAKET, "rollen")).map((d) => readFileSync(join(PAKET, "rollen", d), "utf8"))].join("\n");
  const genannt = [...new Set([...texte.matchAll(/`([a-z]+(?:_[a-z]+)+)`/g)].map((m) => m[1]).filter((n) => /_(lesen|vorschlagen|erteilen|schreiben|festhalten|erledigt|ideen|abgeben)$|^vorschlag_/.test(n)))];
  assert.ok(genannt.length >= 10, `nur ${genannt.length} Werkzeugnamen gefunden — greift die Suche noch?`);
  assert.deepEqual(genannt.filter((n) => !alle.has(n)), [], "in der Anleitung genannt, in der App unbekannt");
});

test("Jede Rollen-Anleitung nennt nur Werkzeuge, die genau diese Rolle hat", () => {
  const werkzeugName = /`([a-z]+(?:_[a-z]+)+)`/g;
  const istWerkzeug = (n) => /_(lesen|vorschlagen|erteilen|schreiben|festhalten|erledigt|ideen|abgeben)$|^vorschlag_/.test(n);
  const fremd = [];
  for (const datei of readdirSync(join(PAKET, "rollen"))) {
    const rolle = datei.replace(/\.md$/, "");
    assert.ok(ROLLEN_IDS.includes(rolle), `rollen/${datei} gehoert zu keiner Rolle`);
    const eigene = new Set(werkzeugeFuer(rolle, 3, "takt").map((w) => w.definition.name));
    const text = readFileSync(join(PAKET, "rollen", datei), "utf8");
    for (const m of text.matchAll(werkzeugName)) if (istWerkzeug(m[1]) && !eigene.has(m[1])) fremd.push(`${rolle}: ${m[1]}`);
  }
  assert.deepEqual(fremd, [], "eine Anleitung schickt die Rolle zu einem Werkzeug, das sie nicht hat");
});

test("Der Auftrag jeder Rolle (rollen.ts, Anfang jedes System-Prompts) nennt nur Werkzeuge, die diese Rolle hat", () => {
  // Der Auftrag steht vor allem anderen im System-Prompt — App wie Routine.
  // Ein Name, den es nicht gibt (`kampagnen_lesen` statt
  // `google_kampagnen_lesen`), kostet die Routine einen ihrer 80 Schritte
  // mit „Unbekanntes Werkzeug“ und widerspricht dem Handbuch (Pruefung vom 11.10.2026).
  // Gesucht wird JEDES Wort in snake_case, nicht nur die bekannten Endungen —
  // sonst rutschten genau `beitrag_planen` oder `nachricht_entwerfen` durch.
  const fremd = [];
  let gesamt = 0;
  for (const r of ROLLEN_IDS) {
    const namen = new Set([...werkzeugeFuer(r, 3, "takt"), ...werkzeugeFuer(r, 3, "chat")].map((w) => w.definition.name));
    // Ein Platzhalter der Website ({{probezeit_tage}}, seit 13.10.2026 im
    // Auftrag von SEO und Marke & Recht) ist kein Werkzeug — nur er faellt
    // weg, mit seinen Klammern; ein nacktes probezeit_tage zaehlt weiter.
    const auftrag = ROLLE_VON[r].auftrag.replace(/\{\{[a-z0-9_]+\}\}/g, "");
    const genannt = [...new Set([...auftrag.matchAll(/\b[a-z]+(?:_[a-z]+)+\b/g)].map((m) => m[0]).filter((n) => !n.startsWith("utm_")))];
    gesamt += genannt.length;
    for (const n of genannt) if (!namen.has(n)) fremd.push(`${r}: ${n}`);
  }
  assert.ok(gesamt >= 8, `nur ${gesamt} Werkzeugnamen in den Auftraegen — greift die Suche noch?`);
  assert.deepEqual(fremd, [], "im Auftrag genannt, aber kein Werkzeug dieser Rolle");
});

test("Jede Rolle, die ueber das Abo laufen kann, hat ihre Anleitung in marketing-arbeiter/rollen/", () => {
  // Ohne Anleitung kaeme die Routine ohne Handwerk — und die Rolle stuende
  // still, weil der Takt sie auslaesst (einstellungen.ts ABO_ROLLEN).
  const fehlt = E.ABO_ROLLEN.filter((r) => !existsSync(join(PAKET, "rollen", `${r}.md`)));
  assert.deepEqual(fehlt, [], "in ABO_ROLLEN, aber ohne marketing-arbeiter/rollen/<id>.md");
});

test("Marke & Recht speichert die Bilder als .jpg — die Adressen aus pruefungen_lesen liefern JPEG", () => {
  // bilderZumZeigen/folienMitBild setzen a=jpg, die Bild-Route antwortet mit
  // image/jpeg. Eine Datei „.png“ mit JPEG-Inhalt kann das Read-Werkzeug mit
  // falschem Medientyp schicken — dann gibt es kein Urteil (Pruefung vom 11.10.2026).
  const text = readFileSync(join(PAKET, "rollen", "recht.md"), "utf8");
  const ziele = [...text.matchAll(/curl[^\n]*?-o\s+(\S+)/g)].map((m) => m[1]);
  assert.ok(ziele.length >= 1, "kein curl -o in rollen/recht.md — greift die Suche noch?");
  assert.deepEqual(ziele.filter((z) => !z.endsWith(".jpg")), [], "rollen/recht.md speichert ein JPEG unter einer anderen Endung");
});

test("Marke & Recht: die Anleitung nennt beide Werkzeuge der Routine", () => {
  const datei = join(PAKET, "rollen", "recht.md");
  assert.ok(existsSync(datei), "rollen/recht.md fehlt");
  const text = readFileSync(datei, "utf8");
  for (const name of ["pruefungen_lesen", "urteil_abgeben"]) assert.ok(text.includes(name), `rollen/recht.md nennt ${name} nicht`);
});

test("Jeder Endpunkt, den der Client ruft, gibt es als Route", () => {
  const quelle = readFileSync(SX, "utf8");
  const pfade = [...new Set([...quelle.matchAll(/rufe\(`?"?(\/[a-z]+)/g)].map((m) => m[1]))];
  assert.deepEqual(pfade.sort(), ["/bild", "/ende", "/lage", "/start", "/werkzeug"]);
  for (const p of pfade) assert.ok(existsSync(join(WEB, "app", "api", "marketing", "arbeiter", p.slice(1), "route.ts")), p);
});

test("Masse und Farben wie in der App", () => {
  const render = readFileSync(join(PAKET, "werkzeug", "render.mjs"), "utf8");
  for (const [f, m] of Object.entries(FORMATE)) assert.match(render, new RegExp(`${f}: \\{ width: ${m.breite}, height: ${m.hoehe} \\}`));
  const css = readFileSync(join(PAKET, "design", "signalrot.css"), "utf8").toLowerCase();
  const app = readFileSync(join(WEB, "app", "globals.css"), "utf8").toLowerCase();
  for (const farbe of ["#d92b20", "#ff5a4f", "#1a0f0e", "#1c1414", "#faf7f6"]) {
    assert.ok(css.includes(farbe), `Arbeiter ohne ${farbe}`);
    assert.ok(app.includes(farbe), `${farbe} gibt es in der App nicht mehr — Arbeiter nachziehen`);
  }
});

// ── Probezeit: die Zahl aus lib/probezeit.ts (seit 05.11.2026 14 Tage) ──
// Die Routinen kopieren die Vorlagen fuer eigene Folien, und den Text im Bild
// liest der Code nicht (nur die Routine Marke & Recht). Bis zum 10.11.2026
// stand in vollbild-schluss.html deshalb noch «30 Tage kostenlos».

/** Sichtbarer Text einer Vorlage: ohne Kommentare, Skripte, Styles und Tags, &nbsp; als Leerzeichen. */
const sichtbarerText = (html) =>
  html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;|&#xa0;| /gi, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

/**
 * Jede Angabe, die eine Probezeit nennt: «N Tage kostenlos|gratis», «Probezeit
 * von N Tagen», «N Tage Probezeit», «N-tägige Probezeit». Nicht der Einladungsbonus
 * («30 zusätzliche Probetage», «30 Tage extra», vgl. erlaubteProbezeitTage in
 * lib/marketing/pruefung.ts) und nicht ein Datenfenster («die letzten 30 Tage»).
 */
function probezeitAngaben(text) {
  const t = text.replace(/&nbsp;| /g, " ");
  const muster = [
    /(\d+)\s*Tage\s+(?:kostenlos|gratis)/gi,
    /Probezeit\s*(?:von|:)?\s*(\d+)\s*Tag/gi,
    /(\d+)\s*(?:-\s*)?(?:Tage|tägige)\s+Probezeit/gi,
  ];
  return muster.flatMap((m) => [...t.matchAll(m)].map((x) => ({ n: Number(x[1]), stelle: x[0] })));
}

test("Probezeit: jedes Angebot in den Vorlagen nennt genau PROBEZEIT_TAGE Tage — die Routinen kopieren sie", () => {
  const ordnerVorlagen = join(PAKET, "design", "beispiele");
  let angebote = 0;
  for (const html of readdirSync(ordnerVorlagen).filter((d) => d.endsWith(".html"))) {
    const quelle = readFileSync(join(ordnerVorlagen, html), "utf8").replace(/<!--[\s\S]*?-->/g, " ");
    for (const m of quelle.matchAll(/<p\b[^>]*\bclass="[^"]*\bangebot\b[^"]*"[^>]*>([\s\S]*?)<\/p>/g)) {
      angebote++;
      const text = sichtbarerText(m[1]).trim();
      const tage = [...text.matchAll(/(\d+)\s*(?:-\s*)?(?:Tage|Tagen|tägig)/gi)].map((t) => Number(t[1]));
      assert.ok(tage.length >= 1, `${html}: Angebot ohne Probezeit: «${text}»`);
      assert.deepEqual(tage.filter((n) => n !== PROBEZEIT_TAGE), [], `${html}: «${text}» — die Probezeit ist ${PROBEZEIT_TAGE} Tage (lib/probezeit.ts)`);
    }
  }
  assert.ok(angebote >= 1, 'kein <p class="angebot"> in design/beispiele gefunden — greift die Suche noch?');
});

test("Probezeit: Vorlagen, ANWEISUNG.md und Rollen nennen als Probezeit nur PROBEZEIT_TAGE — Einladungsbonus und Datenfenster zählen nicht", () => {
  // Die Suche selbst, in beide Richtungen: sie findet eine falsche Probezeit …
  const zahlen = (t) => probezeitAngaben(t).map((a) => a.n);
  assert.deepEqual(zahlen("14 Tage kostenlos, ohne Karte"), [14]);
  assert.deepEqual(zahlen("30&nbsp;Tage gratis testen"), [30]);
  assert.deepEqual(zahlen("das Abo kommt erst nach der Probezeit von 21 Tagen"), [21]);
  assert.deepEqual(zahlen("eine 21-tägige Probezeit"), [21]);
  // … und schlaegt beim Bonus, bei Datenfenstern und bei Beispielen ohne Angebot nicht an
  assert.deepEqual(zahlen("Mit Einladung 30 zusätzliche Probetage, dazu 30 Tage extra."), []);
  assert.deepEqual(zahlen("Anzeigen mit Zahlen der letzten 30 Tage; kennzahlen_lesen (30 und 90 Tage)"), []);
  assert.deepEqual(zahlen("nie als Zahl („14 Tage“, „14-tägig“); Mail am Tag 11 der Probezeit"), []);

  const ordnerVorlagen = join(PAKET, "design", "beispiele");
  const quellen = [
    ...readdirSync(ordnerVorlagen).filter((d) => d.endsWith(".html")).map((d) => [`design/beispiele/${d}`, sichtbarerText(readFileSync(join(ordnerVorlagen, d), "utf8"))]),
    ["ANWEISUNG.md", readFileSync(join(PAKET, "ANWEISUNG.md"), "utf8")],
    ...readdirSync(join(PAKET, "rollen")).filter((d) => d.endsWith(".md")).map((d) => [`rollen/${d}`, readFileSync(join(PAKET, "rollen", d), "utf8")]),
  ];
  assert.ok(quellen.length >= 10, `nur ${quellen.length} Dateien gelesen — greift die Suche noch?`);
  const angaben = quellen.flatMap(([datei, text]) => probezeitAngaben(text).map((a) => ({ datei, ...a })));
  assert.ok(angaben.length >= 1, "keine einzige Probezeit-Angabe gefunden — greift die Suche noch?");
  assert.deepEqual(
    angaben.filter((a) => a.n !== PROBEZEIT_TAGE).map((a) => `${a.datei}: «${a.stelle}»`),
    [],
    `Die Probezeit ist ${PROBEZEIT_TAGE} Tage (lib/probezeit.ts). Den Einladungsbonus als «N zusätzliche Probetage» schreiben.`,
  );
});

test("Veroeffentlichen: CLAUDE.md entsteht erst im Ziel — im App-Repo gibt es sie im Arbeiter-Ordner nicht", () => {
  assert.ok(!existsSync(join(PAKET, "CLAUDE.md")), "sonst laedt jede Entwicklungs-Session sie als Anweisung");
  for (const [von] of DATEIEN) assert.ok(existsSync(join(PAKET, von)), von);
  for (const variante of ["kreativ", "cmo"]) {
    const ziel = join(ordner, `ziel-${variante}`);
    baue(ziel, variante);
    assert.ok(readFileSync(join(ziel, "CLAUDE.md"), "utf8").startsWith("# Sniixx Marketing — Arbeiter"));
    const einst = JSON.parse(readFileSync(join(ziel, ".claude", "settings.json"), "utf8"));
    assert.equal(einst.effortLevel, "xhigh");
    assert.equal(einst.ultracode === true, variante === "cmo", "Ultracode nur fuer den CMO");
  }
});

// ── Instagram-Handwerk: fremde Skills (seit 03.11.2026, skills/HERKUNFT.md) ──

const SKILLS = ["ig-audit", "ig-caption", "ig-carousel", "ig-plan", "ig-reel", "ig-repurpose"];
const NICHT_UEBERNOMMEN = ["ig-comment", "ig-dm", "ig-human", "ig-profile", "ig-reply", "ig-story", "ig-viral"];

test("Instagram-Skills: hier unter skills/ (kein Punkt-Ordner), im Routinen-Repo unter .claude/skills/ — genau die sechs, mit Lizenz und Herkunft", () => {
  const quelle = join(PAKET, "skills");
  assert.ok(!existsSync(join(PAKET, ".claude")), "ein .claude-Ordner im Arbeiter luede die Skills in jede Entwicklungs-Session");
  const gefunden = readdirSync(quelle, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
  assert.deepEqual(gefunden, SKILLS, "genau die ausgewaehlten Skills — die uebrigen fehlen mit Grund (HERKUNFT.md)");
  for (const s of SKILLS) {
    const md = readFileSync(join(quelle, s, "SKILL.md"), "utf8");
    assert.match(md, new RegExp(`^---\\r?\\nname: ${s}\\r?\\n`), `${s}: Frontmatter mit dem Namen des Ordners`);
    assert.match(md, /\r?\ndescription: /, `${s}: ohne description findet die Routine den Skill nicht`);
  }
  assert.match(readFileSync(join(quelle, "LIZENZ"), "utf8"), /MIT License[\s\S]*Copyright \(c\) 2026 Jake Schincariol[\s\S]*Permission is hereby granted/, "die MIT-Lizenz verlangt den Hinweis in jeder Kopie");
  const herkunft = readFileSync(join(quelle, "HERKUNFT.md"), "utf8");
  assert.match(herkunft, /github\.com\/Jakeschincariol\/instagram-agent-skill/);
  assert.match(herkunft, /`[0-9a-f]{40}`/, "der uebernommene Stand als Commit");
  for (const s of NICHT_UEBERNOMMEN) assert.match(herkunft, new RegExp("`" + s + "`"), `HERKUNFT.md sagt nicht, warum ${s} fehlt`);

  const ziel = join(ordner, "ziel-skills");
  baue(ziel, "kreativ");
  for (const s of SKILLS) assert.ok(existsSync(join(ziel, ".claude", "skills", s, "SKILL.md")), `${s} fehlt im Routinen-Repo`);
  assert.ok(existsSync(join(ziel, ".claude", "skills", "ig-caption", "caption.py")), "die Helfer kommen mit");
  assert.ok(existsSync(join(ziel, ".claude", "skills", "LIZENZ")), "die Lizenz kommt mit");
  assert.ok(existsSync(join(ziel, ".claude", "settings.json")), "die Einstellungen der Routine stehen weiter daneben");
  assert.ok(!existsSync(join(ziel, "skills")), "nicht zusaetzlich ohne Punkt-Ordner");
});

test("Instagram-Skills: die Python-Helfer nehmen nur die Standardbibliothek — kein Netz, keine Shell, keine Umgebung", () => {
  const ERLAUBT = new Set(["argparse", "json", "re", "statistics", "sys", "textwrap", "unicodedata", "math", "collections", "string"]);
  const VERBOTEN = /\b(socket|urllib|http\.client|requests|subprocess|ctypes|importlib|pickle|marshal|getenv)\b|\bos\.(system|popen|environ|exec\w*|spawn\w*)|__import__|\beval\s*\(|\bexec\s*\(/;
  const dateien = [];
  for (const s of SKILLS) for (const d of readdirSync(join(PAKET, "skills", s))) if (d.endsWith(".py")) dateien.push(join(PAKET, "skills", s, d));
  assert.ok(dateien.length >= 3, `nur ${dateien.length} Python-Dateien gefunden — greift die Suche noch?`);
  for (const f of dateien) {
    const text = readFileSync(f, "utf8");
    const importe = [...text.matchAll(/^\s*(?:import\s+([\w.]+)|from\s+([\w.]+)\s+import)/gm)].map((m) => (m[1] ?? m[2]).split(".")[0]);
    assert.ok(importe.length, `${f}: keine Importe gefunden — greift die Suche noch?`);
    assert.deepEqual(importe.filter((m) => !ERLAUBT.has(m)), [], `${f}: Module ausserhalb der erlaubten Standardbibliothek`);
    assert.doesNotMatch(text, VERBOTEN, `${f}: Netz, Shell oder Umgebung`);
  }
});

test("Instagram-Skills: ANWEISUNG.md stellt unsere Regeln vor die Anleitungen, und die Rollen schicken dorthin", () => {
  const a = readFileSync(join(PAKET, "ANWEISUNG.md"), "utf8");
  const von = a.indexOf("## Instagram-Handwerk");
  const bis = a.indexOf("## Design");
  assert.ok(von > 0 && bis > von, "der Abschnitt „Instagram-Handwerk“ fehlt oder steht nicht vor „Design“");
  const teil = a.slice(von, bis);
  for (const s of SKILLS) assert.match(teil, new RegExp("`" + s + "`"), `${s} nicht genannt`);
  for (const s of NICHT_UEBERNOMMEN) assert.match(teil, new RegExp("`" + s + "`"), `ein Verweis auf ${s} wird nicht abgefangen`);
  for (const muss of [/Unsere Regeln gehen vor/, /Höchstens 5 Hashtags/, /Kommentiere X/, /~\/\.claude\/instagram\//, /Fragen „an den Nutzer“ beantwortet niemand/, /Kein Browser, kein Login bei Instagram/, /`hookscore\.py` bewertet nur englische Sätze/]) {
    assert.match(teil, muss, `Vorrang-Regel fehlt: ${muss}`);
  }
  assert.match(readFileSync(join(PAKET, "rollen", "social.md"), "utf8"), /ig-plan[\s\S]*ig-carousel[\s\S]*ig-caption[\s\S]*ig-reel/, "Social nennt Plan, Karussell, Beschriftung und Video");
  assert.match(readFileSync(join(PAKET, "rollen", "designer.md"), "utf8"), /ig-carousel/);
  assert.match(readFileSync(join(PAKET, "rollen", "analyst.md"), "utf8"), /ig-audit/);
});

// ── Aus der Pruefung vom 10.10.2026 ────────────────────────────────────────

test("Client: ist die App nicht erreichbar, bleibt die Datei mit dem Schluessel trotzdem nicht liegen", async () => {
  const r = await (async () => {
    try {
      await ausfuehren(process.execPath, [SX, "lage"], { cwd: ordner, encoding: "utf8", timeout: 60_000, env: { ...process.env, SNIIXX_APP: "http://127.0.0.1:9", SNIIXX_SCHLUESSEL: schluessel } });
      return { code: 0, aus: "" };
    } catch (err) {
      return { code: err.code ?? 1, aus: `${err.stdout ?? ""}${err.stderr ?? ""}` };
    }
  })();
  assert.equal(r.code, 1);
  assert.match(r.aus, /nicht erreichbar/);
  const sx = join(ordner, ".sx");
  assert.equal(existsSync(sx) ? readdirSync(sx).filter((d) => d.startsWith("kopf-")).length : 0, 0, "keine Datei mit dem Schluessel");
});

test("Renderer: ohne Signalrot-CSS warnt er, dass die Schrift fehlt — statt «geladen» zu melden", { skip: playwrightOrt ? false : "Playwright nicht gefunden (SX_PLAYWRIGHT setzen)" }, async () => {
  const html = join(ordner, "ohne-css.html");
  writeFileSync(html, '<!doctype html><html><head><meta charset="utf-8"></head><body style="width:1080px;height:1350px"><h1 style="font-size:80px">Ohne CSS</h1></body></html>');
  const aus = execFileSync(process.execPath, [join(PAKET, "werkzeug", "render.mjs"), html, "hoch", join(ordner, "ohne-css.png")], {
    encoding: "utf8",
    env: { ...process.env, SX_PLAYWRIGHT: playwrightOrt },
    timeout: 120_000,
  });
  assert.match(aus, /NICHT geladen/);
});
