// Der Werkzeugkasten der Claude-Code-Routinen (marketing-arbeiter/) gegen die
// App: der echte Client (werkzeug/sx.mjs) ueber einen kleinen HTTP-Server an
// die echten Routen, der Renderer, das Veroeffentlichen — und Waechter, die
// anschlagen, sobald Anleitung und App auseinanderlaufen (ein Werkzeugname,
// den es nicht gibt; ein Endpunkt, der fehlt; eine Farbe, die nicht stimmt).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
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
const { FORMATE } = await import("../lib/marketing/bilder.ts");
const { vergissBetreiber } = await import("../lib/marketing/betreiber.ts");
const { baue, DATEIEN } = await import("../../marketing-arbeiter/veroeffentlichen.mjs");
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
  rmSync(ordner, { recursive: true, force: true });
  await sperreFrei?.();
});

// ── Der echte Client gegen die echten Routen ───────────────────────────────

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

// ── Renderer ───────────────────────────────────────────────────────────────

const playwrightOrt = [process.env.SX_PLAYWRIGHT, join(process.env.USERPROFILE ?? process.env.HOME ?? "", ".claude", "skills", "playwright-skill", "node_modules")].find(
  (o) => o && existsSync(join(o, "playwright")),
);

test("Renderer: die Beispielfolien in genau den Massen der App, Schrift geladen, Text ausgegeben", { skip: playwrightOrt ? false : "Playwright nicht gefunden (SX_PLAYWRIGHT setzen)" }, async () => {
  for (const [html, format] of [["titel.html", "hoch"], ["zahl-dunkel.html", "quadrat"]]) {
    const ziel = join(ordner, html.replace(".html", ".png"));
    const aus = execFileSync(process.execPath, [join(PAKET, "werkzeug", "render.mjs"), join(PAKET, "design", "beispiele", html), format, ziel], {
      encoding: "utf8",
      env: { ...process.env, SX_PLAYWRIGHT: playwrightOrt },
      timeout: 120_000,
    });
    const m = await sharp(ziel).metadata();
    assert.deepEqual([m.width, m.height], [FORMATE[format].breite, FORMATE[format].hoehe]);
    assert.match(aus, /Schibsted Grotesk geladen/);
    assert.match(aus, /Text im Bild/);
    assert.ok(!/über den Rand/.test(aus), aus);
  }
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
    const genannt = [...new Set([...ROLLE_VON[r].auftrag.matchAll(/\b[a-z]+(?:_[a-z]+)+\b/g)].map((m) => m[0]).filter((n) => !n.startsWith("utm_")))];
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
