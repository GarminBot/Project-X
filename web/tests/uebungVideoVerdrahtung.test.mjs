// Das Video-Werkzeug auf dem echten Weg (23.11.2026): dispatchMitBeilagen wie
// in den Chat-Schleifen, die Betriebs-Umgebung (lib/uebungVideoTool.ts,
// betrieb) mit der LOKALEN Datenbank fuer die gemeinsame Wahl, den Verlauf und
// die Drossel. YouTube ist gestellt — jeder andere Abruf laesst den Test scheitern.
//
// Gehalten wird, was die reinen Tests nicht sehen: die spaet geladenen Module
// (uebungVideoRepo, repo, rateLimit) sind da und heissen so, die Drossel zaehlt
// in rate_limits, und das Modell bekommt den Marker nie zu lesen.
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
const { sql } = await import("drizzle-orm");
const { dispatchMitBeilagen } = await import("../lib/coachTools.ts");
const { leseMarker, mitBeilagen } = await import("../lib/chatMarker.ts");
const { VIDEOS } = await import("../lib/uebungVideos.ts");
const { VIDEO_SUCHE_REGEL } = await import("../lib/rateLimit.ts");

const WANDSITZ = VIDEOS.wandsitz.id;
const ATHLET = randomUUID();

// ── Netz: nur das gestellte YouTube ─────────────────────────────────────────
const echtesFetch = globalThis.fetch;
const abrufe = [];
globalThis.fetch = async (adresse) => {
  const url = new URL(String(adresse));
  abrufe.push(url);
  if (url.hostname === "www.youtube.com" && url.pathname === "/oembed") {
    return new Response(JSON.stringify({ title: "Wandsitzen richtig", author_name: "Gesundheitskanal" }), { status: 200 });
  }
  if (url.hostname === "www.googleapis.com" && url.pathname === "/youtube/v3/search") {
    return new Response(JSON.stringify({ items: [{ id: { videoId: "Mobil000001" }, snippet: { title: "Hüfte mobilisieren", channelTitle: "Physio" } }] }), { status: 200 });
  }
  if (url.hostname === "www.googleapis.com" && url.pathname === "/youtube/v3/videos") {
    return new Response(JSON.stringify({ items: [{ id: "Mobil000001", contentDetails: { duration: "PT5M" }, snippet: { defaultAudioLanguage: "de" } }] }), { status: 200 });
  }
  throw new Error(`Netz ist in diesem Test gesperrt: ${url}`);
};
const schluesselVorher = process.env.YOUTUBE_API_KEY;

after(async () => {
  globalThis.fetch = echtesFetch;
  if (schluesselVorher === undefined) delete process.env.YOUTUBE_API_KEY;
  else process.env.YOUTUBE_API_KEY = schluesselVorher;
  await db.execute(sql`delete from rate_limits where bucket = 'video-suche' and schluessel = ${ATHLET}`);
});

const aufruf = (input) => ({ type: "tool_use", id: `t-${randomUUID()}`, name: "find_exercise_video", input });

test("Video aus dem Plan: das Modell liest Titel und Herkunft, der Marker geht in die Beilagen", async () => {
  delete process.env.YOUTUBE_API_KEY;
  abrufe.length = 0;
  const beilagen = [];
  const text = await dispatchMitBeilagen(ATHLET, aufruf({ uebung: "Wandsitz" }), "Wie geht Wandsitzen?", beilagen);
  assert.match(text, /Video angehängt: «Wandsitzen richtig» von Gesundheitskanal/);
  assert.doesNotMatch(text, /\[\[|youtube\.com|youtu\.be/);
  assert.ok(!text.includes(WANDSITZ), "die Kennung bleibt beim Code");
  assert.equal(beilagen.length, 1);
  assert.deepEqual(leseMarker(beilagen[0]).videos.map((v) => [v.id, v.quelle]), [[WANDSITZ, "liste"]]);
  assert.deepEqual(abrufe.map((u) => u.pathname), ["/oembed"], "ohne Schluessel und mit Video im Plan: nur oEmbed");
  // Die fertige Antwort bekommt den Marker hinten angehaengt.
  const antwort = mitBeilagen("Rücken an die Wand, Knie 90 Grad.", beilagen);
  assert.equal(leseMarker(antwort).text, "Rücken an die Wand, Knie 90 Grad.");
  assert.equal(leseMarker(antwort).videos[0].id, WANDSITZ);
});

test("ohne Schluessel und ohne Video im Plan: der Suchlink, kein einziger Abruf", async () => {
  delete process.env.YOUTUBE_API_KEY;
  abrufe.length = 0;
  const beilagen = [];
  const text = await dispatchMitBeilagen(ATHLET, aufruf({ uebung: "Hüftmobilisation" }), "Und die Hüfte?", beilagen);
  assert.match(text, /Kein Video angehängt: Die Suche auf YouTube ist bei Sniixx nicht eingerichtet/);
  assert.deepEqual(leseMarker(beilagen.join("\n")).videoSuchen, ["Hüftmobilisation richtige Ausführung"]);
  assert.equal(abrufe.length, 0);
});

test("mit Schluessel: die Suche zaehlt in rate_limits — und 'ein anderes' liest den echten Verlauf", async () => {
  process.env.YOUTUBE_API_KEY = "TEST-SCHLUESSEL";
  abrufe.length = 0;
  const beilagen = [];
  const text = await dispatchMitBeilagen(ATHLET, aufruf({ uebung: "Hüftmobilisation", anderes: true }), "Ein anderes bitte", beilagen);
  assert.match(text, /Video angehängt: «Hüfte mobilisieren» von Physio \(5:00 Min, deutsch\)/);
  assert.equal(leseMarker(beilagen[0]).videos[0].quelle, "suche");
  assert.deepEqual(abrufe.map((u) => u.pathname), ["/youtube/v3/search", "/youtube/v3/videos"]);
  assert.equal(abrufe[0].searchParams.get("key"), "TEST-SCHLUESSEL");
  const zeilen = await db.execute(sql`select treffer from rate_limits where bucket = 'video-suche' and schluessel = ${ATHLET}`);
  assert.equal(Number(zeilen.rows[0]?.treffer), 1, "eine Suche, ein Treffer in der Drossel");
  assert.ok(VIDEO_SUCHE_REGEL.maxVersuche >= 10, "die Grenze laesst ein Krafttraining durchfragen");
});

test("die Drossel greift: ueber der Grenze keine Suche mehr, sondern der Suchlink", async () => {
  process.env.YOUTUBE_API_KEY = "TEST-SCHLUESSEL";
  await db.execute(sql`
    insert into rate_limits (bucket, schluessel, fenster_start, treffer)
    values ('video-suche', ${ATHLET}, now(), ${VIDEO_SUCHE_REGEL.maxVersuche})
    on conflict (bucket, schluessel) do update set treffer = ${VIDEO_SUCHE_REGEL.maxVersuche}, fenster_start = now(), gesperrt_bis = null`);
  abrufe.length = 0;
  const beilagen = [];
  const text = await dispatchMitBeilagen(ATHLET, aufruf({ uebung: "Hüftmobilisation" }), "Video?", beilagen);
  assert.match(text, /Die Videosuchen dieses Athleten sind für heute aufgebraucht/);
  assert.equal(leseMarker(beilagen.join("\n")).videos.length, 0);
  assert.equal(abrufe.length, 0, "ueber der Grenze wird YouTube nicht gefragt");
});
