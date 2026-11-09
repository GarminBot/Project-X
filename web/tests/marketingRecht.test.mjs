// Marke & Recht als Claude-Code-Routine (Entscheidung vom 11.10.2026: keine
// Rolle mehr ueber OpenRouter) — gegen die lokale Datenbank:
//
//   motor.recht app   die zweite Meinung kommt sofort wie bisher
//   motor.recht abo   der Code prueft, dann wartet die Aktion („pruefung“),
//                     ohne Modell und ohne Telegram; die Routine liest sie
//                     (pruefungen_lesen) und urteilt (urteil_abgeben) — nie mit
//                     Selbstfreigabe; zwei Urteile gleichzeitig: einer gewinnt;
//                     kommt sie 3 h nicht, schickt der Takt sie mit Vermerk
//   Tagesgrenze       recht 16 echte Laeufe, die anderen 4
//
// Netz: Telegram abgefangen, alles andere gesperrt.
import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  const m = zeile.match(/^(DATABASE_URL|ENCRYPTION_KEY|MARKETING_BILD_SCHLUESSEL)=(.*)$/);
  if (m) process.env[m[1]] = m[2].trim().replace(/^"|"$/g, "");
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) throw new Error("Nur gegen eine lokale Datenbank.");
process.env.ENCRYPTION_KEY ||= "0".repeat(64);
process.env.APP_URL = "https://app.sniixx.com";
process.env.TELEGRAM_BOT_TOKEN ||= "123456:test-token";

// ── Netz abfangen (vor jedem Import, der fetch festhalten koennte) ─────────
const echtesFetch = globalThis.fetch;
const netz = { telegram: [], fremd: [] };
globalThis.fetch = async (u, init) => {
  const url = String(u);
  if (url.includes("api.telegram.org")) {
    let body = {};
    try {
      body = JSON.parse(init?.body ?? "{}");
    } catch {
      body = {};
    }
    netz.telegram.push({ url, body });
    return new Response(JSON.stringify({ ok: true, result: { message_id: 7 } }), { headers: { "content-type": "application/json" } });
  }
  netz.fremd.push(url);
  return new Response("gesperrt im Test", { status: 599 });
};

// Alle Importe VOR dem ersten test() (CLAUDE.md, Morgennachricht 01.10.).
const { db } = await import("../db/index.ts");
const S = await import("../db/schema.ts");
const { and, eq, inArray, like } = await import("drizzle-orm");
const A = await import("../lib/marketing/arbeiter.ts");
const E = await import("../lib/marketing/einstellungen.ts");
const R = await import("../lib/marketing/aktionenRepo.ts");
const F = await import("../lib/marketing/rechtFenster.ts");
const W = await import("../lib/marketing/werkzeuge.ts");
const L = await import("../lib/marketing/lauf.ts");
const { ROLLEN_IDS } = await import("../lib/marketing/rollen.ts");
const { marketingTakt, TAKT_SETTINGS_ID } = await import("../lib/marketing/takt.ts");
const { meldeWartende } = await import("../lib/marketing/freigabeTelegram.ts");
const { entscheideUndFuehreAus } = await import("../lib/marketing/entscheiden.ts");
const { vergissBetreiber } = await import("../lib/marketing/betreiber.ts");
const { saeeWissen } = await import("../lib/marketing/wissen.ts");
const routeStart = await import("../app/api/marketing/arbeiter/start/route.ts");
const routeLage = await import("../app/api/marketing/arbeiter/lage/route.ts");
const { marketingExklusiv } = await import("./marketingSperre.mjs");
let sperreFrei = null;

const MARKER = `RechtRoutine${randomUUID().slice(0, 6)}`;
const ADRESSE = "https://app.test/api/marketing/arbeiter";
let SCHLUESSEL = "";
let altEinst = null;
let altArbeiter = null;
let altTakt = null;
const angelegt = { users: [], laeufe: [] };

const EINST_APP = { ...E.VORGABEN, aktiv: true };
const EINST_ABO = { ...EINST_APP, motor: { ...EINST_APP.motor, recht: "abo" } };
const GELD = { werbebudgetRappen: 10000, kapazitaet: { ok: true, grund: "" } };
const FREI = { urteil: "freigeben", gruende: [], aenderung: "" };
const freigeben = async () => FREI;

const beitrag = (i) => ({
  folien: [{ vorlage: "titel", titel: `Ein Plan, der nachrechnet ${i}`, text: "Jeden Tag." }],
  beschriftung: `Beitrag ${i} ${MARKER}. Dein Plan kennt deine Nacht und deinen Kalender.`,
  geplantFuer: "2026-12-01T18:00:00+01:00",
});
const beitragMitFolie = (i, bild) => ({
  folien: [{ vorlage: "eigen", fotos: [], titel: "Dein Plan kennt deine Nacht", text: "Schlechte Nacht? Der Plan passt sich an.", bild }],
  beschriftung: `Eigene Folie ${i} ${MARKER}. Schlechte Nacht, und der Plan bleibt gleich? Bei Sniixx nicht.`,
  geplantFuer: "2026-12-02T18:00:00+01:00",
});

async function vorschlag(v = {}) {
  return R.schlageVor({ rolle: "social", typ: "instagram.beitrag", laufId: null, geld: GELD, einst: EINST_ABO, begruendung: `Test ${MARKER}`, nutzlast: beitrag(0), ...v });
}
const zeile = async (id) => (await db.select().from(S.marketingAktionen).where(eq(S.marketingAktionen.id, id)))[0];
const urteil = (laufId, aktionId, u, gruende = [], aenderung = "") => A.rufeWerkzeug({ laufId, name: "urteil_abgeben", eingabe: { aktionId, urteil: u, gruende, aenderung } });
const nachrichtZu = (id) => netz.telegram.find((t) => t.url.endsWith("/sendMessage") && JSON.stringify(t.body.reply_markup ?? {}).includes(id));
async function eigenesBild(format = "hoch") {
  const [b] = await db
    .insert(S.marketingBilder)
    .values({ rolle: `test-${MARKER}`, format, png: Buffer.from("kein echtes png"), bytes: 15, sha256: "x" })
    .returning({ id: S.marketingBilder.id });
  return b.id;
}
const anfrage = (pfad, { methode = "POST", rumpf } = {}) =>
  new Request(`${ADRESSE}${pfad}`, {
    method: methode,
    headers: { authorization: `Bearer ${SCHLUESSEL}`, "x-forwarded-for": "10.7.0.1", "content-type": "application/json" },
    body: methode === "GET" ? undefined : JSON.stringify(rumpf ?? {}),
  });
const antwort = async (r) => ({ status: r.status, daten: await r.json() });

async function rechtLaeufeWeg() {
  await db.delete(S.marketingLaeufe).where(and(eq(S.marketingLaeufe.rolle, "recht"), eq(S.marketingLaeufe.anlass, "abo")));
}

before(async () => {
  sperreFrei = await marketingExklusiv();
  [altEinst] = await db.select().from(S.engineSettings).where(eq(S.engineSettings.id, E.MARKETING_SETTINGS_ID));
  [altArbeiter] = await db.select().from(S.engineSettings).where(eq(S.engineSettings.id, A.ARBEITER_SETTINGS_ID));
  [altTakt] = await db.select().from(S.engineSettings).where(eq(S.engineSettings.id, TAKT_SETTINGS_ID));
  const admin = randomUUID();
  await db.insert(S.users).values({ id: admin, email: `${MARKER.toLowerCase()}@test.local`, name: `Admin ${MARKER}` });
  await db.insert(S.athleteProfiles).values({ userId: admin, role: "admin" });
  await db.insert(S.connections).values({ userId: admin, provider: "telegram", externalId: "987651" }).onConflictDoNothing();
  angelegt.users.push(admin);
  vergissBetreiber();
  await saeeWissen();
  // Reste eines abgebrochenen frueheren Laufs dieser Datei (anderer MARKER).
  await db.delete(S.marketingAktionen).where(like(S.marketingAktionen.begruendung, "Test RechtRoutine%"));
  await E.speichereEinstellungen(EINST_ABO, null);
  SCHLUESSEL = await A.erzeugeSchluessel(null);
});

beforeEach(async () => {
  await db.delete(S.marketingAktionen).where(like(S.marketingAktionen.begruendung, `%${MARKER}%`));
  await rechtLaeufeWeg();
  await E.speichereEinstellungen(EINST_ABO, null);
});

after(async () => {
  await db.delete(S.marketingAktionen).where(like(S.marketingAktionen.begruendung, `%${MARKER}%`));
  await rechtLaeufeWeg();
  if (angelegt.laeufe.length) await db.delete(S.marketingLaeufe).where(inArray(S.marketingLaeufe.id, angelegt.laeufe.filter(Boolean)));
  await db.delete(S.marketingBilder).where(eq(S.marketingBilder.rolle, `test-${MARKER}`));
  await db.delete(S.rateLimits).where(like(S.rateLimits.bucket, "marketing-arbeiter%"));
  for (const [id, alt] of [[E.MARKETING_SETTINGS_ID, altEinst], [A.ARBEITER_SETTINGS_ID, altArbeiter], [TAKT_SETTINGS_ID, altTakt]]) {
    await db.delete(S.engineSettings).where(eq(S.engineSettings.id, id));
    if (alt) await db.insert(S.engineSettings).values(alt);
  }
  if (angelegt.users.length) await db.delete(S.users).where(inArray(S.users.id, angelegt.users));
  vergissBetreiber();
  globalThis.fetch = echtesFetch;
  await sperreFrei?.();
});

// ── Einstellungen und Werkzeuge ────────────────────────────────────────────

test("Alle zehn Rollen koennen ueber das Abo laufen — die Vorgabe bleibt fuer alle die App", () => {
  assert.deepEqual([...E.ABO_ROLLEN].sort(), [...ROLLEN_IDS].sort());
  assert.deepEqual([...E.NUR_APP], []);
  assert.ok(ROLLEN_IDS.every((r) => E.VORGABEN.motor[r] === "app"), "nichts schaltet von selbst um");
  const s = E.saeubere({ motor: { recht: "abo", analyst: "abo", cmo: "quatsch" } });
  assert.equal(s.motor.recht, "abo");
  assert.equal(s.motor.analyst, "abo");
  assert.equal(s.motor.cmo, "app");
});

test("Werkzeuge: pruefungen_lesen und urteil_abgeben hat nur Marke & Recht — Bilder laden Designer, Social und Meta hoch", () => {
  for (const r of ROLLEN_IDS) {
    const namen = W.werkzeugeFuer(r, 3, "takt").map((w) => w.definition.name);
    assert.equal(namen.includes("pruefungen_lesen"), r === "recht", r);
    assert.equal(namen.includes("urteil_abgeben"), r === "recht", r);
  }
  assert.ok(W.werkzeugeFuer("recht", 0, "takt").some((w) => w.definition.name === "urteil_abgeben"), "auch auf Stufe 0 — ein Urteil ist kein Vorschlag");
  assert.deepEqual([...A.MIT_BILDERN].sort(), ["designer", "meta", "social"]);
  assert.match(A.aboHinweis("meta", true), /eigene Folie/i);
  const recht = A.aboHinweis("recht", false);
  assert.match(recht, /urteil_abgeben/);
  assert.match(recht, /höchstens 16 Läufe am Tag/);
  assert.doesNotMatch(recht, /Vorschläge, \d+ Aufrufe von regeln_lesen/, "kein Hinweis fuer Vorschlags-Rollen");
});

test("Regel nach der Pruefung: ueber den Abo-Weg nie selbst — auch nicht auf Stufe 3 mit freigeben", () => {
  const n = (zm, extra = {}) => R.statusNachPruefung({ stufe: 3, autonomie: 3, zweiteMeinung: zm, eigeneBilder: 0, ...extra });
  assert.equal(n(FREI), "freigegeben", "die zweite Meinung der App auf Stufe 3: selbst");
  assert.equal(n(FREI, { ueberAbo: true }), "wartet", "dasselbe Urteil ueber die Routine: nie selbst");
  assert.equal(n({ ...FREI, urteil: "aendern" }), "wartet");
  assert.equal(n({ ...FREI, urteil: "sperren" }, { ueberAbo: true }), "blockiert");
  assert.equal(n(FREI, { eigeneBilder: 1 }), "wartet");
});

// ── Der Vorschlag ──────────────────────────────────────────────────────────

test("motor.recht app: die zweite Meinung kommt sofort wie bisher", async () => {
  let gefragt = 0;
  const r = await vorschlag({
    einst: { ...EINST_APP, autonomie: { ...EINST_APP.autonomie, social: 3 } },
    zweiteMeinung: async () => {
      gefragt++;
      return FREI;
    },
  });
  assert.equal(gefragt, 1);
  assert.equal(r.status, "freigegeben");
  assert.equal((await zeile(r.id)).pruefung.zweiteMeinung.urteil, "freigeben");
});

test("motor.recht abo: der Vorschlag wartet auf Marke & Recht — kein Modellaufruf, keine Telegram-Freigabe", async () => {
  let gefragt = 0;
  const spion = async () => {
    gefragt++;
    return FREI;
  };
  const r = await vorschlag({ nutzlast: beitrag(1), zweiteMeinung: spion });
  assert.equal(r.status, "pruefung", r.text);
  assert.equal(gefragt, 0, "die App ruft kein Modell");
  const z = await zeile(r.id);
  assert.equal(z.status, "pruefung");
  assert.equal(z.pruefung.urteil, "freigeben", "der Code hat geprueft");
  assert.equal(z.pruefung.zweiteMeinung, null);
  assert.equal(z.entschiedenVon, null);
  assert.ok(z.faelligBis > new Date(), "die Frist gilt auch hier");
  // Was der Code sperrt, bleibt gesperrt — ohne Routine.
  const gesperrt = await vorschlag({ nutzlast: { ...beitrag(2), beschriftung: `Der beste Plan der Schweiz, 20 % Rabatt ${MARKER}` }, zweiteMeinung: spion });
  assert.equal(gesperrt.status, "blockiert");
  // Was nicht hinausgeht, prueft Marke & Recht nicht — unveraendert.
  const aufgabe = await vorschlag({ rolle: "lebenszyklus", typ: "aufgabe.produkt", nutzlast: { was: `Mail an Tag 25 ${MARKER}`, warum: "Viele sehen das Ende der Probezeit nicht kommen.", entwurf: "" } });
  assert.equal(aufgabe.status, "wartet");
  netz.telegram.length = 0;
  await meldeWartende();
  assert.equal(nachrichtZu(r.id), undefined, "keine Freigabe-Nachricht, solange Marke & Recht prueft");
  assert.ok(nachrichtZu(aufgabe.id), "die Aufgabe kommt wie immer");
  assert.equal(gefragt, 0);
});

// ── Die Routine ────────────────────────────────────────────────────────────

test("Start recht: ohne wartende Aktion nichts zu tun — in der App bleibt recht ohne eigenen Lauf", async () => {
  const lage = await antwort(await routeLage.GET(anfrage("/lage", { methode: "GET" })));
  assert.ok(lage.daten.ueberClaudeCode.includes("recht"), JSON.stringify(lage.daten));
  const r = await antwort(await routeStart.POST(anfrage("/start", { rumpf: { rolle: "recht" } })));
  assert.equal(r.status, 200, JSON.stringify(r.daten));
  assert.equal(r.daten.ok, false);
  assert.equal(r.daten.nichtsZuTun, true);
  assert.match(r.daten.grund, /Nichts zu prüfen/);
  const laeufe = await db.select().from(S.marketingLaeufe).where(and(eq(S.marketingLaeufe.rolle, "recht"), eq(S.marketingLaeufe.anlass, "abo")));
  assert.deepEqual(laeufe.map((l) => l.status), ["uebersprungen"]);
  const app = await L.fuehreRolleAus({ rolle: "recht", anlass: "manuell", chat: async () => assert.fail("kein Modellaufruf") });
  angelegt.laeufe.push(app.laufId);
  assert.equal(app.status, "uebersprungen");
  assert.match(app.text, /nur als Prüfung/);
  await E.speichereEinstellungen(EINST_APP, null);
  await assert.rejects(() => A.starteLauf("recht"), (err) => err.status === 409 && /läuft in der App/.test(err.message));
});

test("Start recht mit wartender Aktion: Bezugsrahmen genau einmal — pruefungen_lesen listet sie mit Texten und Bild-Adresse", async () => {
  const bild = await eigenesBild();
  const a = await vorschlag({ nutzlast: beitragMitFolie(1, bild) });
  assert.equal(a.status, "pruefung", a.text);
  const s = await A.starteLauf("recht");
  assert.equal(s.ok, true, JSON.stringify(s));
  const namen = s.werkzeuge.map((w) => w.name);
  assert.ok(namen.includes("pruefungen_lesen") && namen.includes("urteil_abgeben"), namen.join(", "));
  assert.ok(!namen.some((n) => n.startsWith("vorschlag_")), "Marke & Recht schlaegt nichts vor");
  assert.equal(s.system.split("## Preisliste").length - 1, 1, "Preisliste genau einmal");
  assert.match(s.system, /Belegte Aussagen, Marke und Vorgaben/);
  assert.match(s.system, /## Heute/);
  assert.match(s.system, /So urteilst du/);
  assert.doesNotMatch(s.system, /Regeln für alle Rollen/, "kein Team-Prompt mit Zahlen und Budget");
  assert.match(s.auftrag, /pruefungen_lesen/);
  assert.match(s.hinweis, /urteil_abgeben/);
  const l = await A.rufeWerkzeug({ laufId: s.laufId, name: "pruefungen_lesen", eingabe: {} });
  assert.equal(l.fehler, false, l.text);
  assert.ok(l.text.includes(`aktionId: ${a.id}`), l.text.slice(0, 400));
  assert.ok(l.text.includes(`Eigene Folie 1 ${MARKER}`), "die Beschriftung, die hinausginge");
  assert.ok(l.text.includes("Schlechte Nacht? Der Plan passt sich an."), "der Text der Folie");
  assert.match(l.text, /https:\/\/app\.sniixx\.com\/api\/marketing\/bild\?[^\s]*v=eigen[^\s]*a=jpg/, "die signierte Bild-Adresse");
  assert.ok(l.text.includes(bild), "mit der Bild-ID");
  assert.ok(!l.text.includes("## Preisliste"), "der Bezugsrahmen steht nicht noch einmal im Werkzeug");
  await A.beendeLauf({ laufId: s.laufId, zusammenfassung: "Test" });
});

test("pruefungen_lesen: je Folie titel und text direkt ueber ihrem Bild — und die Ziel-URL der Anzeige", async () => {
  // Die Texte zaehlen anders als die Folien (bei Instagram ist Text 1 die
  // Beschriftung, bei der Meta-Anzeige gehoert das Bild zu Text 3) — die
  // Routine soll jedes Bild mit dem Text DERSELBEN Folie vergleichen.
  const hoch = await eigenesBild("hoch");
  const quadrat = await eigenesBild("quadrat");
  const karussell = await vorschlag({
    nutzlast: {
      folien: [
        { vorlage: "titel", titel: "Erste Folie aus Vorlage", text: "Text eins." },
        { vorlage: "eigen", fotos: [], titel: "Zweite Folie selbst", text: "Text zwei im Bild.", bild: hoch },
      ],
      beschriftung: `Karussell ${MARKER}. Zwei Folien, eine davon selbst gestaltet.`,
      geplantFuer: "2026-12-03T18:00:00+01:00",
    },
  });
  const werbung = { ...EINST_ABO, werbungFreigegeben: true };
  await E.speichereEinstellungen(werbung, null);
  const anzeige = await vorschlag({
    rolle: "meta",
    typ: "meta.anzeige",
    einst: werbung,
    nutzlast: {
      anzeigengruppeId: "120200000000001",
      name: `Anzeige ${MARKER}`,
      bild: { vorlage: "eigen", fotos: [], titel: "Plan, der mitdenkt", text: "Deine Nacht zählt mit.", bild: quadrat },
      haupttext: "Dein Trainingsplan kennt deine Nacht und deinen Kalender.",
      titel: "Plan, der mitdenkt",
      url: "https://sniixx.com/?utm_source=meta&utm_medium=paid",
    },
  });
  assert.deepEqual([karussell.status, anzeige.status], ["pruefung", "pruefung"], `${karussell.text} | ${anzeige.text}`);
  const s = await A.starteLauf("recht");
  assert.equal(s.ok, true, JSON.stringify(s));
  const l = await A.rufeWerkzeug({ laufId: s.laufId, name: "pruefungen_lesen", eingabe: {} });
  assert.equal(l.fehler, false, l.text);
  assert.match(l.text, /#### Folie 1 — Vorlage titel\ntitel: «Erste Folie aus Vorlage»\ntext: «Text eins\.»\nBild: https:\/\/app\.sniixx\.com\/api\/marketing\/bild\?\S*a=jpg/);
  assert.match(l.text, /#### Folie 2 — selbst gestaltet\ntitel: «Zweite Folie selbst»\ntext: «Text zwei im Bild\.»\nBild: https:\/\/app\.sniixx\.com\/api\/marketing\/bild\?\S*v=eigen\S*a=jpg/);
  assert.match(l.text, /#### Folie 1 \(Anzeigenbild\) — selbst gestaltet\ntitel: «Plan, der mitdenkt»\ntext: «Deine Nacht zählt mit\.»\nBild: \S*a=jpg/);
  assert.ok(l.text.includes("Ziel-URL: https://sniixx.com/?utm_source=meta&utm_medium=paid"), "die Ziel-URL steht dabei");
  assert.ok(l.text.includes("Geplant für: 2026-12-03T18:00:00+01:00"));
  await A.beendeLauf({ laufId: s.laufId, zusammenfassung: "Test" });
});

test("urteil_abgeben: freigeben und aendern gehen an dich (Telegram, Bilder zuerst), sperren haelt an — Fehler sind Werkzeug-Ergebnisse", async () => {
  const bild = await eigenesBild();
  const a1 = await vorschlag({ nutzlast: beitragMitFolie(2, bild) });
  const a2 = await vorschlag({ nutzlast: beitrag(3) });
  const a3 = await vorschlag({ nutzlast: beitrag(4) });
  const a4 = await vorschlag({ nutzlast: beitrag(5) });
  assert.deepEqual([a1, a2, a3, a4].map((a) => a.status), ["pruefung", "pruefung", "pruefung", "pruefung"]);
  const s = await A.starteLauf("recht");
  const vorher = Date.now();

  netz.telegram.length = 0;
  const u1 = await urteil(s.laufId, a1.id, "freigeben");
  assert.equal(u1.fehler, false, u1.text);
  assert.match(u1.text, /an den Inhaber/);
  const z1 = await zeile(a1.id);
  assert.equal(z1.status, "wartet");
  assert.equal(z1.entschiedenVon, null);
  assert.deepEqual([z1.pruefung.zweiteMeinung.urteil, z1.pruefung.zweiteMeinung.ueber, z1.pruefung.zweiteMeinung.laufId], ["freigeben", "abo", s.laufId]);
  assert.equal(z1.pruefung.urteil, "freigeben", "der Befund des Codes bleibt stehen");
  assert.ok(z1.faelligBis.getTime() >= vorher + 47 * 3_600_000, "deine Frist beginnt mit dem Urteil");
  const fotoIndex = netz.telegram.findIndex((t) => t.url.endsWith("/sendPhoto") || t.url.endsWith("/sendMediaGroup"));
  const n1 = nachrichtZu(a1.id);
  assert.ok(fotoIndex >= 0 && n1, "die Bilder und die Nachricht gingen hinaus");
  assert.ok(fotoIndex < netz.telegram.indexOf(n1), "die Bilder vor der Nachricht");
  assert.match(n1.body.text, /Urteil \(Routine\) freigeben/);
  assert.ok(JSON.stringify(n1.body.reply_markup).includes(`mk:j:${a1.id}`));

  const u2 = await urteil(s.laufId, a2.id, "aendern", ["Ton zu laut"], "Ruhiger: Dein Plan kennt deine Nacht.");
  assert.equal(u2.fehler, false, u2.text);
  assert.equal((await zeile(a2.id)).status, "wartet");
  const n2 = nachrichtZu(a2.id);
  assert.ok(n2);
  assert.match(n2.body.text, /aendern \(Ton zu laut\)/);
  assert.match(n2.body.text, /Ruhiger: Dein Plan kennt deine Nacht/);

  const u3 = await urteil(s.laufId, a3.id, "sperren", ["Körperbild"]);
  assert.equal(u3.fehler, false, u3.text);
  assert.match(u3.text, /Gesperrt/);
  const z3 = await zeile(a3.id);
  assert.equal(z3.status, "blockiert");
  assert.equal(z3.entschiedenVon, "code");
  assert.equal(z3.pruefung.zweiteMeinung.urteil, "sperren");
  assert.equal(nachrichtZu(a3.id), undefined, "eine Sperre geht nicht als Freigabe an dich");

  const nochmal = await urteil(s.laufId, a1.id, "sperren", ["zu spaet"]);
  assert.equal(nochmal.fehler, true);
  assert.match(nochmal.text, /wartet nicht auf Marke & Recht/);
  assert.equal((await zeile(a1.id)).status, "wartet", "ein zweites Urteil aendert nichts");
  const unbekannt = await urteil(s.laufId, randomUUID(), "freigeben");
  assert.equal(unbekannt.fehler, true);
  assert.match(unbekannt.text, /gibt es nicht/);
  const kaputt = await urteil(s.laufId, "abc", "freigeben");
  assert.equal(kaputt.fehler, true);
  assert.match(kaputt.text, /gültige ID/);
  const ohneGrund = await urteil(s.laufId, a4.id, "sperren");
  assert.equal(ohneGrund.fehler, true);
  assert.match(ohneGrund.text, /mindestens einen Grund/);
  assert.equal((await zeile(a4.id)).status, "pruefung");
  await A.beendeLauf({ laufId: s.laufId, zusammenfassung: "Test" });
});

test("Stufe 3: ein freigeben ueber den Abo-Weg gibt trotzdem nichts selbst frei — derselbe Vorschlag mit der App schon", async () => {
  const hoch = { ...EINST_ABO, autonomie: { ...EINST_ABO.autonomie, social: 3 } };
  await E.speichereEinstellungen(hoch, null);
  const a = await vorschlag({ einst: hoch, nutzlast: beitrag(6) });
  assert.equal(a.status, "pruefung");
  const s = await A.starteLauf("recht");
  const u = await urteil(s.laufId, a.id, "freigeben");
  assert.equal(u.fehler, false, u.text);
  const z = await zeile(a.id);
  assert.equal(z.status, "wartet", "dein Ja bleibt noetig");
  assert.equal(z.entschiedenVon, null);
  await A.beendeLauf({ laufId: s.laufId, zusammenfassung: "Test" });
  const app = await vorschlag({ einst: { ...hoch, motor: { ...hoch.motor, recht: "app" } }, zweiteMeinung: freigeben, nutzlast: beitrag(7) });
  assert.equal(app.status, "freigegeben", "der Unterschied ist allein der Weg des Urteils");
  await db.delete(S.marketingAktionen).where(eq(S.marketingAktionen.id, app.id));
});

test("Gleichzeitig: zwei Urteile auf dieselbe Aktion — genau eines wirkt", async () => {
  const einst = await E.ladeEinstellungen();
  for (let i = 0; i < 3; i++) {
    const a = await vorschlag({ nutzlast: beitrag(10 + i) });
    const [x, y] = await Promise.all([
      R.beurteileAusRoutine(a.id, FREI, { einst, laufId: null }),
      R.beurteileAusRoutine(a.id, { urteil: "sperren", gruende: ["Test"], aenderung: "" }, { einst, laufId: null }),
    ]);
    const gut = [x, y].filter((r) => r.ok);
    assert.equal(gut.length, 1, JSON.stringify([x, y]));
    const verloren = [x, y].find((r) => !r.ok);
    const z = await zeile(a.id);
    assert.equal(z.status, gut[0].status);
    assert.equal(verloren.status, z.status, "der zweite sieht, was der erste entschieden hat");
  }
});

test("Du entscheidest auf der Seite schon waehrend der Pruefung — ueber Telegram nicht; danach urteilt die Routine nicht mehr", async () => {
  const a = await vorschlag({ nutzlast: beitrag(20) });
  const tg = await entscheideUndFuehreAus(a.id, "nein", undefined, { ueberTelegram: true });
  assert.equal(tg.ok, false);
  assert.match(tg.kurz, /Wartet noch auf Marke & Recht/);
  assert.equal((await zeile(a.id)).status, "pruefung");
  const seite = await entscheideUndFuehreAus(a.id, "nein");
  assert.equal(seite.ok, true, seite.kurz);
  const z = await zeile(a.id);
  assert.equal(z.status, "abgelehnt");
  assert.equal(z.entschiedenVon, "du");
  assert.equal(z.pruefung.inhaberVorRecht, true);
  const spaet = await R.beurteileAusRoutine(a.id, FREI, { einst: EINST_ABO, laufId: null });
  assert.deepEqual([spaet.ok, spaet.status], [false, "abgelehnt"]);
});

// Zuercher Ortszeit im Oktober 2026 (bis zum 25.10. Sommerzeit, +02:00).
const zh = (tag, uhr) => new Date(`2026-10-${tag}T${uhr}:00+02:00`);
const setzeErstellt = (id, am) => db.update(S.marketingAktionen).set({ createdAt: am }).where(eq(S.marketingAktionen.id, id));

test("Ausfall-Zeitpunkt: gezaehlt werden nur Stunden im Fenster der Routine (07:45–21:45), auch an der Zeitumstellung", () => {
  const ab = (seit) => F.rechtAusfallAb(seit).toISOString();
  assert.equal(ab(zh("07", "14:10")), zh("07", "17:10").toISOString(), "tagsueber: drei Stunden");
  assert.equal(ab(zh("07", "22:30")), zh("08", "10:45").toISOString(), "abends eingereicht: erst ab 07:45 gezaehlt");
  assert.equal(ab(zh("07", "06:00")), zh("07", "10:45").toISOString(), "vor dem Fenster");
  assert.equal(ab(zh("07", "20:00")), zh("08", "09:00").toISOString(), "1 h 45 am Abend, der Rest am Morgen");
  // 25.10.2026: Ende der Sommerzeit — 07:45 Ortszeit ist dann 06:45 UTC.
  assert.equal(ab(new Date("2026-10-24T21:00:00+02:00")), "2026-10-25T09:00:00.000Z");
  assert.equal(F.RECHT_AUSFALL_STUNDEN, 3);
});

test("Ausfall: nach 3 h im Fenster ohne Routine schickt der Takt den Vorschlag trotzdem — mit Vermerk; Verfall gilt auch fuer pruefung", async () => {
  const alt = await vorschlag({ nutzlast: beitrag(30) });
  const jung = await vorschlag({ nutzlast: beitrag(31) });
  const abgelaufen = await vorschlag({ nutzlast: beitrag(32) });
  // Ein fester Nachmittag: die Regel zaehlt Stunden im Fenster, also darf der Test nicht von der Uhrzeit des Laufs abhaengen.
  const jetzt = zh("07", "15:05");
  await setzeErstellt(alt.id, zh("07", "11:05"));
  await setzeErstellt(jung.id, zh("07", "13:05"));
  await setzeErstellt(abgelaufen.id, zh("07", "11:05"));
  await db.update(S.marketingAktionen).set({ faelligBis: new Date(jetzt.getTime() - 60_000) }).where(eq(S.marketingAktionen.id, abgelaufen.id));
  netz.telegram.length = 0;
  const t = await marketingTakt({ mitRollen: false, jetzt });
  const za = await zeile(alt.id);
  assert.equal(za.status, "wartet");
  assert.equal(za.pruefung.rechtAusgefallen, true);
  assert.equal(za.pruefung.zweiteMeinung.urteil, "aendern");
  assert.equal(za.entschiedenVon, null, "keine Selbstfreigabe");
  assert.ok(za.faelligBis.getTime() >= jetzt.getTime() + 47 * 3_600_000, "deine Frist beginnt mit dem Ausfall");
  assert.equal((await zeile(jung.id)).status, "pruefung", "zwei Stunden sind noch keine Ausfall");
  assert.equal((await zeile(abgelaufen.id)).status, "verfallen");
  assert.ok(t.schritte.some((s) => s.schritt === "Marke & Recht" && /ohne Prüfung/.test(s.text)), JSON.stringify(t.schritte));
  const n = nachrichtZu(alt.id);
  assert.ok(n, "die Freigabe kam per Telegram");
  assert.match(n.body.text, /Marke & Recht hat nicht geprüft \(Routine lief nicht\)/);
  // Als eigene Zeile oben, nicht nur als „zweite Meinung aendern (…)“ im Kleingedruckten.
  assert.match(n.body.text, /^⚠️ Marke & Recht hat nicht geprüft \(Routine lief nicht\) — nur der Code hat geprüft/m);
  assert.doesNotMatch(n.body.text, /zweite Meinung aendern/);
  const spaet = await R.beurteileAusRoutine(alt.id, FREI, { einst: EINST_ABO, laufId: null });
  assert.deepEqual([spaet.ok, spaet.status], [false, "wartet"], "ein spaetes Urteil aendert nichts mehr");
});

test("Ausfall zaehlt nur im Fenster: ein Abend-Vorschlag geht nachts nicht ungeprueft an dich", async () => {
  // 22:30 eingereicht, die letzte Routine lief um 21:45. Um 02:05 sind 3,5 h
  // vergangen — aber keine im Fenster: die Routine kommt erst um 07:45.
  const a = await vorschlag({ nutzlast: beitrag(33) });
  await setzeErstellt(a.id, zh("06", "22:30"));
  assert.equal(await R.rechtAusfall(EINST_ABO, zh("07", "02:05")), 0, "nachts nicht");
  assert.equal((await zeile(a.id)).status, "pruefung");
  netz.telegram.length = 0;
  await marketingTakt({ mitRollen: false, jetzt: zh("07", "02:05") });
  assert.equal((await zeile(a.id)).status, "pruefung", "auch nicht ueber den ganzen Takt");
  assert.equal(nachrichtZu(a.id), undefined, "keine Freigabe mitten in der Nacht");
  assert.equal(await R.rechtAusfall(EINST_ABO, zh("07", "10:05")), 0, "07:45–10:05 sind erst 2 h 20 im Fenster");
  assert.equal(await R.rechtAusfall(EINST_ABO, zh("07", "10:50")), 1, "drei Laeufe der Routine kamen nicht");
  const z = await zeile(a.id);
  assert.equal(z.status, "wartet");
  assert.equal(z.pruefung.rechtAusgefallen, true);
});

test("Frist: eine Aktion in pruefung verfaellt nicht still vor dem Ausfall — auch mit freigabeStunden 1", async () => {
  const kurz = { ...EINST_ABO, freigabeStunden: 1 };
  await E.speichereEinstellungen(kurz, null);
  const a = await vorschlag({ einst: kurz, nutzlast: beitrag(34), jetzt: zh("07", "21:50") });
  assert.equal(a.status, "pruefung", a.text);
  const z = await zeile(a.id);
  assert.equal(z.createdAt.toISOString(), zh("07", "21:50").toISOString(), "Ausfall und Frist zaehlen ab derselben Uhr");
  assert.equal(z.faelligBis.toISOString(), zh("08", "11:45").toISOString(), "Ausfall um 10:45, dann deine Frist von 1 h");
  // Der Takt raeumt zuerst auf, dann kommt der Ausfall — nichts verfaellt vorher.
  await marketingTakt({ mitRollen: false, jetzt: zh("08", "10:05") });
  assert.equal((await zeile(a.id)).status, "pruefung", "noch nicht ausgefallen, und nicht still verfallen");
  netz.telegram.length = 0;
  await marketingTakt({ mitRollen: false, jetzt: zh("08", "10:50") });
  const nach = await zeile(a.id);
  assert.equal(nach.status, "wartet");
  assert.equal(nach.pruefung.rechtAusgefallen, true);
  assert.ok(nachrichtZu(a.id), "er kam per Telegram an dich");
  // Lief nicht einmal der Takt: dann verfaellt sie eben doch (Frist plus Ausfall).
  const b = await vorschlag({ einst: kurz, nutzlast: beitrag(35), jetzt: zh("07", "21:50") });
  assert.equal(await R.verfalle(zh("08", "11:46")) >= 1, true);
  assert.equal((await zeile(b.id)).status, "verfallen");
});

test("Zurueck auf die App: liegengebliebene Pruefungen holt der Takt mit der zweiten Meinung der App nach — kein Ausfall-Vermerk", async () => {
  // Die Routine hatte nicht geurteilt, dann stellt der Inhaber recht auf „app“.
  const hoch = { ...EINST_ABO, autonomie: { ...EINST_ABO.autonomie, social: 3 } };
  const gut = await vorschlag({ einst: hoch, nutzlast: beitrag(50), ausfuehrenAb: new Date("2026-12-01T17:00:00Z") });
  const schlecht = await vorschlag({ einst: hoch, nutzlast: beitrag(51) });
  assert.deepEqual([gut.status, schlecht.status], ["pruefung", "pruefung"]);
  for (const a of [gut, schlecht]) await setzeErstellt(a.id, zh("07", "09:00"));
  const app = { ...hoch, motor: { ...hoch.motor, recht: "app" } };
  await E.speichereEinstellungen(app, null);
  const gefragt = [];
  const zweiteMeinung = async (p) => {
    gefragt.push(p.titel);
    assert.ok(p.texte.length >= 2, "dieselben Texte wie beim Vorschlag");
    return p.texte.some((t) => t.text.includes("Beitrag 51")) ? { urteil: "sperren", gruende: ["Körperbild"], aenderung: "" } : FREI;
  };
  netz.telegram.length = 0;
  const t = await marketingTakt({ mitRollen: false, jetzt: zh("07", "15:05"), zweiteMeinung });
  assert.equal(gefragt.length, 2, JSON.stringify(t.schritte));
  const zg = await zeile(gut.id);
  assert.equal(zg.status, "freigegeben", "wie in schlageVor: Stufe 3 mit freigeben — selbst");
  assert.equal(zg.entschiedenVon, "rolle:social");
  assert.equal(zg.pruefung.zweiteMeinung.ueber, "app");
  assert.equal(zg.pruefung.rechtAusgefallen, undefined, "kein falscher Vermerk „Routine lief nicht“");
  const zs = await zeile(schlecht.id);
  assert.equal(zs.status, "blockiert");
  assert.equal(zs.pruefung.zweiteMeinung.urteil, "sperren");
  assert.ok(t.schritte.some((s) => s.schritt === "Marke & Recht (App)" && /2 liegengebliebene/.test(s.text)), JSON.stringify(t.schritte));
  assert.ok(!t.schritte.some((s) => s.schritt === "Marke & Recht"), "kein Ausfall, solange die App prueft");
  // Faellt die zweite Meinung aus, wartet die Aktion auf dich — wie in schlageVor.
  await E.speichereEinstellungen(hoch, null);
  const dritte = await vorschlag({ einst: hoch, nutzlast: beitrag(52) });
  await E.speichereEinstellungen(app, null);
  await marketingTakt({ mitRollen: false, jetzt: zh("07", "15:05"), zweiteMeinung: async () => { throw new Error("Modell weg"); } });
  const zd = await zeile(dritte.id);
  assert.equal(zd.status, "wartet");
  assert.match(zd.pruefung.zweiteMeinung.gruende.join(" "), /ausgefallen/);
  assert.ok(nachrichtZu(dritte.id), "er kam per Telegram an dich");
});

test("Tagesgrenze: Marke & Recht darf 16 echte Laeufe am Tag — die anderen bleiben bei 4, uebersprungene zaehlen nicht", async () => {
  await vorschlag({ nutzlast: beitrag(40) });
  const sekunden = (i) => new Date(Date.now() - (i + 1) * 1000);
  await db.insert(S.marketingLaeufe).values(Array.from({ length: 5 }, (_, i) => ({ rolle: "recht", anlass: "abo", status: "fertig", startAm: sekunden(i) })));
  await db.insert(S.marketingLaeufe).values(Array.from({ length: 20 }, (_, i) => ({ rolle: "recht", anlass: "abo", status: "uebersprungen", startAm: sekunden(10 + i) })));
  const s = await A.starteLauf("recht");
  assert.equal(s.ok, true, "der sechste Lauf darf");
  await A.beendeLauf({ laufId: s.laufId, zusammenfassung: "Test" });
  await db.insert(S.marketingLaeufe).values(Array.from({ length: 10 }, (_, i) => ({ rolle: "recht", anlass: "abo", status: "fertig", startAm: sekunden(40 + i) })));
  await assert.rejects(() => A.starteLauf("recht"), (err) => err.status === 429 && /16-mal/.test(err.message) && /höchstens 16/.test(err.message));
  assert.equal(A.maxLaeufeJeTag("social"), 4);
  assert.equal(A.maxLaeufeJeTag("recht"), 16);
});

test("Kein Modellaufruf der App, solange Marke & Recht eine Routine ist", () => {
  assert.equal(netz.fremd.filter((u) => /openrouter|anthropic/.test(u)).length, 0, netz.fremd.join(", "));
});
