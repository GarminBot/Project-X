// Die gemeinsame Videowahl gegen die LOKALE Datenbank — der echte Kern
// (lib/uebungVideoKern.ts), die echte Regel (lib/uebungVideoWahl.ts), YouTube
// gestellt. Mehrere Athleten, damit "fuer alle" und "geprueft" messbar sind.
//
// Dazu die Befunde der Pruefer-Runde vom 24.09.2026 als Faelle: die Sperre
// ueberlebt die Kontoloeschung dessen, der gesperrt hat; gesperrt werden kann
// nur, was die Uebung gerade zeigt; eine Tagesgrenze je Athlet.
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
const { eq, inArray, sql } = await import("drizzle-orm");
const kern = await import("../lib/uebungVideoKern.ts");
const { ladeVideoLage } = await import("../lib/uebungVideoRepo.ts");
const { waehleVideo, GEPRUEFT_AB } = await import("../lib/uebungVideoWahl.ts");
const { VIDEOS } = await import("../lib/uebungVideos.ts");

// Ein Listen-Schluessel NUR fuer diesen Test — vorher und nachher leer.
const S = "copenhagen";
const LISTE = VIDEOS[S].id;
const NEU = "NeuesVideo1";
const NEU2 = "NeuesVideo2";

async function leeren() {
  await db.delete(uebungVideoUrteile).where(eq(uebungVideoUrteile.schluessel, S));
  await db.delete(uebungVideos).where(eq(uebungVideos.schluessel, S));
}
await leeren();

const angelegt = [];
async function athlet(name) {
  const [u] = await db.insert(users).values({ email: `video-${randomUUID()}@example.invalid`, name }).returning({ id: users.id });
  angelegt.push(u.id);
  return u.id;
}
const A = await athlet("A");
const B = await athlet("B");
const C = await athlet("C");

after(async () => {
  await leeren();
  await db.delete(users).where(inArray(users.id, angelegt));
});

/** oEmbed gestellt: jede ID ist ein Video mit Titel, ausser den gesperrten. */
function oembed({ gesperrt = [] } = {}) {
  const aufrufe = [];
  const abrufen = async (url) => {
    const id = decodeURIComponent(String(url)).match(/watch\?v=([\w-]{11})/)?.[1];
    aufrufe.push(id);
    if (gesperrt.includes(id)) return new Response("", { status: 401 });
    return new Response(JSON.stringify({ title: `Titel ${id}`, author_name: "Physio" }), { status: 200 });
  };
  return { abrufen, aufrufe };
}

const sieht = async () => waehleVideo(S, await ladeVideoLage([S]));
const zeile = async (videoId) =>
  (await db.select().from(uebungVideos).where(sql`${uebungVideos.schluessel} = ${S} and ${uebungVideos.videoId} = ${videoId}`))[0];

test("uebung_videos hat keinen Personenbezug — die Sperre gehoert zur Uebung, nicht zur Person", async () => {
  const spalten = (await db.execute(sql`select column_name from information_schema.columns where table_name = 'uebung_videos'`)).rows.map((r) => r.column_name);
  assert.ok(spalten.includes("gesperrt_am") && spalten.includes("gewaehlt_am"));
  assert.ok(!spalten.some((c) => /user|athlet|von$/.test(c)), `keine Person in uebung_videos: ${spalten.join(", ")}`);
});

test("der Rugby-Fall: A sperrt, danach sieht auch B nichts mehr — bis A ein neues waehlt, das dann B sieht", async () => {
  assert.equal((await sieht()).id, LISTE, "vorher: das Video aus der Liste");

  assert.deepEqual(await kern.lehneVideoAb(A, S, LISTE, "andere_uebung"), { ok: true });
  assert.equal(await sieht(), null, "fuer alle weg — die Seite bietet die Suche an");
  assert.equal((await zeile(LISTE)).sperrGrund, "andere_uebung");

  const o = oembed();
  const r = await kern.waehleVideoFuerAlle(A, S, `https://youtu.be/${NEU}?si=xyz`, null, { abrufen: o.abrufen });
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(o.aufrufe, [NEU], "genau einmal gegen oEmbed geprueft");
  const v = await sieht();
  assert.equal(v.id, NEU, "B (und jeder andere) sieht jetzt As Wahl");
  assert.equal(v.titel, `Titel ${NEU}`);
  assert.equal(v.herkunft, "athlet");
  assert.equal(v.gesehenVon, 1, "wer waehlt, hat es gesehen");
  const urteile = (await db.select({ u: uebungVideoUrteile.urteil }).from(uebungVideoUrteile).where(sql`${uebungVideoUrteile.userId} = ${A} and ${uebungVideoUrteile.videoId} = ${NEU}`)).map((x) => x.u).sort();
  assert.deepEqual(urteile, ["gesehen", "gewaehlt"], "was A getan hat, steht bei A (Export, Loeschung)");
});

test("gesperrt werden kann nur, was die Uebung GERADE zeigt — ein Direktaufruf mit einer anderen ID aendert nichts", async () => {
  const r = await kern.lehneVideoAb(B, S, "Vorab000001", "anderes");
  assert.equal(r.ok, false);
  assert.match(r.error, /gerade nicht mehr/);
  assert.equal(await zeile("Vorab000001"), undefined, "keine Sperre angelegt");
  assert.equal((await sieht()).id, NEU);
});

test(`geprueft, sobald ${GEPRUEFT_AB} verschiedene es angesehen haben — doppelt zaehlt nicht`, async () => {
  assert.deepEqual(await kern.merkeVideoGesehen(B, S, NEU), { ok: true });
  assert.deepEqual(await kern.merkeVideoGesehen(B, S, NEU), { ok: true });
  assert.equal((await sieht()).geprueft, false, "A und B — noch zwei");
  await kern.merkeVideoGesehen(C, S, NEU);
  const v = await sieht();
  assert.equal(v.gesehenVon, 3);
  assert.equal(v.geprueft, true);
});

test("'gesehen' nur fuer Videos dieser Uebung — eine beliebige ID laesst sich nicht als geprueft markieren", async () => {
  const r = await kern.merkeVideoGesehen(C, S, "Irgendwas11");
  assert.equal(r.ok, false);
  const [n] = (await db.execute(sql`select count(*)::int n from uebung_video_urteile where video_id = 'Irgendwas11'`)).rows;
  assert.equal(n.n, 0);
});

test("ersetzen: C waehlt ein anderes — das bisherige ist gesperrt ('ersetzt'), das neue gilt fuer alle", async () => {
  const r = await kern.waehleVideoFuerAlle(C, S, `https://www.youtube.com/watch?v=${NEU2}`, NEU, { abrufen: oembed().abrufen });
  assert.equal(r.ok, true, r.error);
  assert.equal((await sieht()).id, NEU2);
  const alt = await zeile(NEU);
  assert.ok(alt.gesperrtAm, "NEU ist gesperrt");
  assert.equal(alt.sperrGrund, "ersetzt");
});

test("ein veraltetes 'ersetzt' sperrt nichts — wer inzwischen gewaehlt hat, behaelt seine Wahl", async () => {
  // B waehlt NEU3 "anstelle von" einem Video, das die Uebung gar nicht zeigt —
  // veraltet (NEU ist schon ersetzt) waere es auch, aber das ist bereits
  // gesperrt und wuerde einen Fehler hier nicht zeigen. Ein nie gezeigtes
  // Video macht ihn sichtbar: es darf danach NICHT als gesperrt dastehen.
  const NEU3 = "NeuesVideo3";
  const r = await kern.waehleVideoFuerAlle(B, S, NEU3, "NieGezeigt1", { abrufen: oembed().abrufen });
  assert.equal(r.ok, true, r.error);
  assert.equal(await zeile("NieGezeigt1"), undefined, "ein nicht gezeigtes 'ersetzt' legt keine Sperre an");
  assert.equal((await zeile(NEU2)).gesperrtAm, null, "Cs Wahl NEU2 ist nicht gesperrt");
  assert.equal((await sieht()).id, NEU3, "die juengste Wahl gilt");
  // Aufraeumen fuer die naechsten Faelle: B nimmt seine Wahl durch ein "passt nicht" zurueck.
  assert.equal((await kern.lehneVideoAb(B, S, NEU3, "anderes")).ok, true);
  assert.equal((await sieht()).id, NEU2);
});

test("wer ein fremd gesperrtes Video waehlen will, bekommt ein Nein — das selbst gesperrte darf er zurueckholen", async () => {
  const fremd = await kern.waehleVideoFuerAlle(B, S, NEU, NEU2, { abrufen: oembed().abrufen });
  assert.equal(fremd.ok, false, "C hat NEU ersetzt");
  assert.match(fremd.error, /schon jemand .* als unpassend markiert/);
  assert.equal((await sieht()).id, NEU2, "nichts hat sich geaendert — NEU2 wurde nicht mitgesperrt");

  const eigen = await kern.waehleVideoFuerAlle(C, S, NEU, NEU2, { abrufen: oembed().abrufen });
  assert.equal(eigen.ok, true, eigen.error);
  assert.equal((await sieht()).id, NEU);
  assert.equal((await zeile(NEU)).gesperrtAm, null, "Cs eigene Sperre ist aufgehoben");
  assert.ok((await zeile(NEU2)).gesperrtAm, "und NEU2 dafuer ersetzt");
});

test("zuruecknehmen: B sperrt und nimmt es zurueck — das Video ist wieder da; fremde Sperren bleiben", async () => {
  assert.equal((await kern.lehneVideoAb(B, S, NEU, "schlecht_erklaert")).ok, true);
  assert.equal(await sieht(), null, "NEU2 ersetzt, die Liste gesperrt, NEU3 gesperrt — es bleibt keins");
  await kern.nimmAblehnungZurueck(B, S, NEU);
  assert.equal((await sieht()).id, NEU);
  // Nur das EIGENE: B kann As Sperre der Liste nicht aufheben.
  await kern.nimmAblehnungZurueck(B, S, LISTE);
  assert.ok((await zeile(LISTE)).gesperrtAm, "As Sperre steht noch");
});

test("Konto geloescht: seine Urteile gehen mit, seine Sperre und seine Wahl bleiben fuer die anderen", async () => {
  await db.delete(users).where(eq(users.id, A));
  const [n] = (await db.execute(sql`select count(*)::int n from uebung_video_urteile where user_id = ${A}`)).rows;
  assert.equal(n.n, 0, "As Urteile sind weg");
  assert.ok((await zeile(LISTE)).gesperrtAm, "das Rugby-Video bleibt gesperrt, obwohl A weg ist");
  // Und niemand kann es jetzt als "eigene Sperre" zurueckholen: die Person dahinter gibt es nicht mehr.
  const zurueck = await kern.waehleVideoFuerAlle(B, S, LISTE, NEU, { abrufen: oembed().abrufen });
  assert.equal(zurueck.ok, false);
  assert.equal((await sieht()).id, NEU);
});

test("YouTube sperrt das Einbetten → Nein, nichts gespeichert; kein Link → YouTube wird gar nicht gefragt", async () => {
  const o = oembed({ gesperrt: ["Gesperrt123"] });
  const r = await kern.waehleVideoFuerAlle(B, S, "https://youtu.be/Gesperrt123", null, { abrufen: o.abrufen });
  assert.equal(r.ok, false);
  assert.match(r.error, /nicht in anderen Seiten/);
  const kaputt = await kern.waehleVideoFuerAlle(B, S, "https://vimeo.com/123", null, { abrufen: o.abrufen });
  assert.equal(kaputt.ok, false);
  assert.deepEqual(o.aufrufe, ["Gesperrt123"]);
  assert.equal(await zeile("Gesperrt123"), undefined);
});

test("Suche: ohne Schluessel ein ehrliches Nein, mit Schluessel ohne die gesperrten Treffer", async () => {
  const ohne = await kern.sucheVideos(S, "Copenhagen Plank", { apiSchluessel: undefined });
  assert.equal(ohne.ok, false);
  assert.match(ohne.error, /nicht eingerichtet/);

  const antwort = {
    items: [
      { id: { videoId: LISTE }, snippet: { title: "gesperrt", channelTitle: "x" } },
      { id: { videoId: "Kandidat001" }, snippet: { title: "Copenhagen Plank richtig", channelTitle: "Physio" } },
    ],
  };
  const abrufen = async () => new Response(JSON.stringify(antwort), { status: 200 });
  const r = await kern.sucheVideos(S, "Copenhagen Plank", { apiSchluessel: "k", abrufen });
  assert.equal(r.ok, true);
  assert.deepEqual(r.treffer.map((t) => t.id), ["Kandidat001"], "das gesperrte Listen-Video faellt weg");

  const quota = async () => new Response(JSON.stringify({ error: { errors: [{ reason: "quotaExceeded" }] } }), { status: 403 });
  const leer = await kern.sucheVideos(S, "Copenhagen Plank", { apiSchluessel: "k", abrufen: quota });
  assert.equal(leer.ok, false);
  assert.match(leer.error, /ausgeschöpft/);
});

test(`Tagesgrenze: nach ${kern.TAGESGRENZE} Eingriffen in 24 Stunden sperrt und waehlt ein Athlet nichts mehr`, async () => {
  const D = await athlet("D");
  await db.insert(uebungVideoUrteile).values(
    Array.from({ length: kern.TAGESGRENZE }, (_, i) => ({ userId: D, schluessel: "frei:grenze test", videoId: `Grenze${String(i).padStart(5, "0")}`, urteil: "abgelehnt" })),
  );
  const r = await kern.lehneVideoAb(D, S, NEU, "anderes");
  assert.equal(r.ok, false);
  assert.match(r.error, /genug Videos geändert/);
  const w = await kern.waehleVideoFuerAlle(D, S, "NeuesVideo9", NEU, { abrufen: oembed().abrufen });
  assert.equal(w.ok, false);
  assert.equal((await sieht()).id, NEU, "nichts gesperrt, nichts gewaehlt");
  await db.delete(uebungVideoUrteile).where(eq(uebungVideoUrteile.userId, D));
  // Gesehen zaehlt nicht dazu — abspielen darf man, so oft man will.
  assert.equal((await kern.merkeVideoGesehen(D, S, NEU)).ok, true);
});

test("ungueltige Eingaben aendern nichts", async () => {
  assert.equal((await kern.lehneVideoAb(B, "frei:x;drop", NEU, "anderes")).ok, false);
  assert.equal((await kern.lehneVideoAb(B, S, "kurz", "anderes")).ok, false);
  assert.equal((await kern.lehneVideoAb(B, S, NEU, "ersetzt")).ok, false, "'ersetzt' setzt nur die Wahl selbst");
  assert.equal((await kern.sucheVideos("unbekannt", "x", { apiSchluessel: "k" })).ok, false);
  assert.equal((await kern.waehleVideoFuerAlle(B, S, NEU, NEU, { abrufen: oembed().abrufen })).ok, false, "dasselbe Video ersetzt sich nicht selbst");
  assert.equal((await sieht()).id, NEU);
});
