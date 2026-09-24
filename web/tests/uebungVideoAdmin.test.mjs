// /admin/videos (24.09.2026): der Betreiber sieht, was die Athleten an den
// Uebungsvideos geaendert haben, hebt Sperren auf oder sperrt selbst — gegen
// die LOKALE Datenbank, mit dem echten Kern. Und: in der Uebersicht steht nie
// eine Person.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Zeilen an — nur gegen eine lokale Datenbank.");
}

const { db } = await import("../db/index.ts");
const { users, uebungVideos, uebungVideoUrteile } = await import("../db/schema.ts");
const { eq, inArray } = await import("drizzle-orm");
const kern = await import("../lib/uebungVideoKern.ts");
const { ladeVideoLage, ladeVideoUebersicht, zaehleVideoAenderungen } = await import("../lib/uebungVideoRepo.ts");
const { waehleVideo } = await import("../lib/uebungVideoWahl.ts");
const { VIDEOS, VIDEO_SCHLUESSEL, uebungsName } = await import("../lib/uebungVideos.ts");

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

// ── Rein ─────────────────────────────────────────────────────────────────────

test("jeder bekannte Schluessel hat einen lesbaren Namen; freie bekommen Grossbuchstaben, keine erfundenen Umlaute", () => {
  const ohne = VIDEO_SCHLUESSEL.filter((s) => uebungsName(s) === s);
  assert.deepEqual(ohne, [], `ohne Namen: ${ohne.join(", ")}`);
  assert.equal(uebungsName("nordic_hamstring"), "Nordic Hamstring Curl");
  assert.equal(uebungsName("rumaenisches_kreuzheben"), "Rumänisches Kreuzheben");
  assert.equal(uebungsName("frei:plyometrie stufe"), "Plyometrie Stufe");
  assert.equal(uebungsName("frei:querstuetz"), "Querstuetz", "aus 'ue' wird KEIN ü — 'Qürstütz' waere falsch");
});

// ── Waechter ─────────────────────────────────────────────────────────────────

test("jede Betreiber-Aktion prueft zuerst die Rolle", () => {
  const src = lies("../lib/uebungVideoAdminActions.ts");
  const namen = [...src.matchAll(/export async function (\w+)\(/g)].map((m) => m[1]);
  assert.deepEqual(namen.sort(), ["videoEntsperrenAdminAction", "videoSperrenAdminAction"]);
  for (const n of namen) {
    const i = src.indexOf(`export async function ${n}(`);
    const koerper = src.slice(i, src.indexOf("\n}\n", i));
    const rolle = koerper.indexOf("await requireAdmin()");
    const kernAufruf = koerper.search(/entsperreAlsBetreiber|sperreAlsBetreiber/);
    assert.ok(rolle >= 0 && kernAufruf > rolle, `${n}: erst die Rolle, dann handeln`);
  }
  const seite = lies("../app/admin/videos/page.tsx");
  assert.match(seite, /await requireAdmin\(\);/, "die Seite selbst verlangt die Rolle");
});

test("die Uebersicht nennt niemanden — keine user_id in der Abfrage, keine Konten auf der Seite", () => {
  const repo = lies("../lib/uebungVideoRepo.ts");
  const i = repo.indexOf("export async function ladeVideoUebersicht(");
  assert.ok(i >= 0);
  const koerper = repo.slice(i, repo.indexOf("\n}\n", i));
  const abfrage = koerper.slice(koerper.indexOf("sql`"), koerper.indexOf("`);"));
  assert.match(abfrage, /from uebung_videos v/, "die Abfrage ist da — sonst prueft der Waechter ins Leere");
  // user_id darf nur GEZAEHLT werden, nie ausgegeben.
  const ohneZaehlung = abfrage.replace(/count\(distinct u\.user_id\)/g, "");
  assert.doesNotMatch(ohneZaehlung, /user_id|email|\bname\b/, "je Video nur Zahlen, keine Person");
  const rueckgabe = koerper.slice(koerper.indexOf("return r.rows.map"));
  assert.doesNotMatch(rueckgabe, /userId|user_id|email/);
  const seite = lies("../app/admin/videos/page.tsx");
  assert.doesNotMatch(seite, /listAthletes|\.email|userId|getUser/, "die Seite laedt keine Konten");
});

// ── Gegen die lokale Datenbank ───────────────────────────────────────────────

const S = "suitcase_carry";
const LISTE = VIDEOS[S].id;
const NEU = "AdminTest01";

async function leeren() {
  await db.delete(uebungVideoUrteile).where(eq(uebungVideoUrteile.schluessel, S));
  await db.delete(uebungVideos).where(eq(uebungVideos.schluessel, S));
}
await leeren();
const angelegt = [];
const [a] = await db.insert(users).values({ email: `video-admin-${randomUUID()}@example.invalid`, name: "A" }).returning({ id: users.id });
angelegt.push(a.id);
const A = a.id;

after(async () => {
  await leeren();
  await db.delete(users).where(inArray(users.id, angelegt));
});

const sieht = async () => waehleVideo(S, await ladeVideoLage([S]));
const oembed = async (url) => {
  const id = decodeURIComponent(String(url)).match(/watch\?v=([\w-]{11})/)?.[1];
  return new Response(JSON.stringify({ title: `Titel ${id}`, author_name: "Kanal" }), { status: 200 });
};
const eintrag = async (videoId) => (await ladeVideoUebersicht()).find((z) => z.schluessel === S && z.videoId === videoId);

test("ein Athlet sperrt — die Uebersicht zeigt es mit Grund und Anzahl, ohne die Person", async () => {
  // Eine Ablehnung bei einer ANDEREN Uebung darf hier nicht mitzaehlen. Ohne
  // sie traf die erste Fassung (Spalte mit sich selbst verglichen, zaehlte
  // jede Ablehnung) die 1 zufaellig — der Test konnte den Fehler nicht sehen.
  const [b] = await db.insert(users).values({ email: `video-admin-${randomUUID()}@example.invalid`, name: "B" }).returning({ id: users.id });
  angelegt.push(b.id);
  await db.insert(uebungVideoUrteile).values({ userId: b.id, schluessel: "frei:fremde uebung", videoId: "Fremd000001", urteil: "abgelehnt" });

  assert.equal((await kern.lehneVideoAb(A, S, LISTE, "andere_uebung")).ok, true);
  const z = await eintrag(LISTE);
  assert.ok(z.gesperrtAm);
  assert.equal(z.sperrGrund, "andere_uebung");
  assert.equal(z.abgelehntVon, 1, "nur As Ablehnung — Bs gilt einer anderen Uebung");
  assert.equal(z.gesehenVon, 0);
  await db.delete(uebungVideoUrteile).where(eq(uebungVideoUrteile.userId, b.id));
  assert.ok(!Object.keys(z).some((k) => /user|email|name/i.test(k)), `keine Person im Eintrag: ${Object.keys(z).join(", ")}`);
  assert.ok((await zaehleVideoAenderungen()).gesperrt >= 1);
});

test("'Nur entsperren' macht es wieder zum Kandidaten; ohne andere Wahl zeigt die Uebung es wieder", async () => {
  assert.deepEqual(await kern.entsperreAlsBetreiber(S, LISTE, false), { ok: true });
  assert.equal((await sieht()).id, LISTE);
  const nochmal = await kern.entsperreAlsBetreiber(S, LISTE, false);
  assert.equal(nochmal.ok, false, "was nicht gesperrt ist, laesst sich nicht entsperren");
});

test("'Entsperren und zeigen' schlaegt eine neuere Wahl — nur entsperren taete das nicht", async () => {
  // A ersetzt das Listen-Video durch NEU.
  const r = await kern.waehleVideoFuerAlle(A, S, NEU, LISTE, { abrufen: oembed });
  assert.equal(r.ok, true, r.error);
  assert.equal((await sieht()).id, NEU);
  assert.equal((await eintrag(LISTE)).sperrGrund, "ersetzt");

  assert.deepEqual(await kern.entsperreAlsBetreiber(S, LISTE, true), { ok: true });
  assert.equal((await sieht()).id, LISTE, "das entsperrte Video ist wieder das gezeigte");
  const neu = await eintrag(NEU);
  assert.equal(neu.gesperrtAm, null, "NEU bleibt ungesperrt — nur nicht mehr gezeigt");
});

test("der Betreiber sperrt eine schlechte Wahl — ohne Person, ohne Tagesgrenze; fremde IDs gehen nicht", async () => {
  assert.deepEqual(await kern.sperreAlsBetreiber(S, NEU), { ok: true });
  const z = await eintrag(NEU);
  assert.ok(z.gesperrtAm);
  assert.equal(z.sperrGrund, "betreiber");
  assert.equal((await sieht()).id, LISTE);

  const fremd = await kern.sperreAlsBetreiber(S, "GarNichts01");
  assert.equal(fremd.ok, false);
  assert.equal(await eintrag("GarNichts01"), undefined, "keine Zeile fuer ein Video, das nicht zur Uebung gehoert");
  assert.equal((await kern.sperreAlsBetreiber("frei:x;drop", NEU)).ok, false);
});

test("eine Sperre, deren Athlet sein Konto geloescht hat, hebt nur der Betreiber auf", async () => {
  assert.equal((await kern.lehneVideoAb(A, S, LISTE, "schlecht_erklaert")).ok, true);
  await db.delete(users).where(eq(users.id, A));
  const z = await eintrag(LISTE);
  assert.ok(z.gesperrtAm, "die Sperre bleibt");
  assert.equal(z.abgelehntVon, 0, "die Seite sagt: wer es war, hat sein Konto geloescht");
  assert.equal(await sieht(), null);
  assert.deepEqual(await kern.entsperreAlsBetreiber(S, LISTE, true), { ok: true });
  assert.equal((await sieht()).id, LISTE);
});
