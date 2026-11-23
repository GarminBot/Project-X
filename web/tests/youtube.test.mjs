// YouTube von unserem Server aus (lib/youtube.ts): pruefen per oEmbed, suchen
// per Data API — beides mit gestellten Antworten, nie gegen Google.
import { test } from "node:test";
import assert from "node:assert/strict";

const { pruefeYoutubeVideo, sucheYoutube, entitaetenAufloesen, isoDauerSekunden, youtubeDetails } = await import("../lib/youtube.ts");

/** Ein Abruf, der mitschreibt und eine feste Antwort gibt. */
function gestellt(status, koerper) {
  const aufrufe = [];
  const abrufen = async (url) => {
    aufrufe.push(String(url));
    if (koerper instanceof Error) throw koerper;
    return new Response(typeof koerper === "string" ? koerper : JSON.stringify(koerper), { status });
  };
  return { abrufen, aufrufe };
}

test("oEmbed 200: Titel und Kanal, gefragt wird genau dieses Video", async () => {
  const f = gestellt(200, { title: "Nordic Hamstring Curl – richtig ausgeführt", author_name: "Physio X" });
  const r = await pruefeYoutubeVideo("kzGXXxDK420", f.abrufen);
  assert.deepEqual(r, { ok: true, titel: "Nordic Hamstring Curl – richtig ausgeführt", kanal: "Physio X" });
  assert.equal(f.aufrufe.length, 1);
  assert.match(f.aufrufe[0], /^https:\/\/www\.youtube\.com\/oembed\?format=json&url=/);
  assert.match(decodeURIComponent(f.aufrufe[0]), /watch\?v=kzGXXxDK420$/);
});

test("oEmbed: 401/403 = Einbetten gesperrt, 400/404 = gibt es nicht, 500/Netz = spaeter", async () => {
  assert.deepEqual(await pruefeYoutubeVideo("kzGXXxDK420", gestellt(401, "").abrufen), { ok: false, grund: "nicht_einbettbar" });
  assert.deepEqual(await pruefeYoutubeVideo("kzGXXxDK420", gestellt(403, "").abrufen), { ok: false, grund: "nicht_einbettbar" });
  assert.deepEqual(await pruefeYoutubeVideo("kzGXXxDK420", gestellt(404, "").abrufen), { ok: false, grund: "nicht_gefunden" });
  assert.deepEqual(await pruefeYoutubeVideo("kzGXXxDK420", gestellt(400, "").abrufen), { ok: false, grund: "nicht_gefunden" });
  assert.deepEqual(await pruefeYoutubeVideo("kzGXXxDK420", gestellt(500, "").abrufen), { ok: false, grund: "netz" });
  assert.deepEqual(await pruefeYoutubeVideo("kzGXXxDK420", gestellt(0, new Error("offline")).abrufen), { ok: false, grund: "netz" });
  assert.deepEqual(await pruefeYoutubeVideo("kzGXXxDK420", gestellt(200, { author_name: "ohne Titel" }).abrufen), { ok: false, grund: "nicht_gefunden" });
});

test("oEmbed: eine kaputte ID fragt YouTube gar nicht erst", async () => {
  const f = gestellt(200, { title: "x" });
  assert.deepEqual(await pruefeYoutubeVideo("../../etc", f.abrufen), { ok: false, grund: "nicht_gefunden" });
  assert.equal(f.aufrufe.length, 0);
});

test("Suche: Treffer mit aufgeloesten Entitaeten, ungueltige IDs fallen weg, Filter stehen in der Anfrage", async () => {
  const f = gestellt(200, {
    items: [
      { id: { videoId: "AAAAAAAAAAA" }, snippet: { title: "Nordic Curl &amp; Hamstrings: So geht&#39;s", channelTitle: "Physio &quot;X&quot;" } },
      { id: { videoId: "kaputt" }, snippet: { title: "fällt weg", channelTitle: "" } },
      { id: { channelId: "UCxyz" }, snippet: { title: "Kanal statt Video", channelTitle: "" } },
      { id: { videoId: "BBBBBBBBBBB" }, snippet: { title: "", channelTitle: "ohne Titel" } },
      { id: { videoId: "CCCCCCCCCCC" }, snippet: { title: "Zweites", channelTitle: "Y" } },
    ],
  });
  const r = await sucheYoutube("Nordic Hamstring Curl richtige Ausführung", "GEHEIM", f.abrufen);
  assert.equal(r.ok, true);
  assert.deepEqual(r.treffer, [
    { id: "AAAAAAAAAAA", titel: "Nordic Curl & Hamstrings: So geht's", kanal: 'Physio "X"' },
    { id: "CCCCCCCCCCC", titel: "Zweites", kanal: "Y" },
  ]);
  const url = new URL(f.aufrufe[0]);
  assert.equal(url.origin + url.pathname, "https://www.googleapis.com/youtube/v3/search");
  assert.equal(url.searchParams.get("type"), "video");
  assert.equal(url.searchParams.get("videoEmbeddable"), "true", "nur Videos, die sich einbetten lassen");
  assert.equal(url.searchParams.get("safeSearch"), "strict");
  assert.equal(url.searchParams.get("q"), "Nordic Hamstring Curl richtige Ausführung");
  assert.equal(url.searchParams.get("key"), "GEHEIM");
});

test("Suche: Kontingent aufgebraucht, Schluessel falsch, Netz weg — drei verschiedene Antworten", async () => {
  const quota = { error: { code: 403, errors: [{ reason: "quotaExceeded" }] } };
  assert.deepEqual(await sucheYoutube("x", "k", gestellt(403, quota).abrufen), { ok: false, grund: "kontingent" });
  const key = { error: { code: 400, errors: [{ reason: "keyInvalid" }] } };
  assert.deepEqual(await sucheYoutube("x", "k", gestellt(400, key).abrufen), { ok: false, grund: "schluessel" });
  assert.deepEqual(await sucheYoutube("x", "k", gestellt(503, "kein json").abrufen), { ok: false, grund: "netz" });
  assert.deepEqual(await sucheYoutube("x", "k", gestellt(0, new Error("offline")).abrufen), { ok: false, grund: "netz" });
});

test("Entitaeten: einmal aufgeloest, nicht doppelt", () => {
  assert.equal(entitaetenAufloesen("Rock &amp; Roll"), "Rock & Roll");
  assert.equal(entitaetenAufloesen("&amp;quot;"), "&quot;", "ein kodiertes &quot; bleibt Text");
  assert.equal(entitaetenAufloesen("&#252;ber &#x1F4AA;"), "über 💪");
  assert.equal(entitaetenAufloesen("&lt;b&gt;"), "<b>");
});

// ── Details (videos.list, seit dem 23.11.2026 fuer die Suche im Chat) ──────

test("ISO-Dauer: Minuten, Stunden, Tage, Live (P0D) und Unlesbares", () => {
  assert.equal(isoDauerSekunden("PT4M13S"), 253);
  assert.equal(isoDauerSekunden("PT1H2M"), 3720);
  assert.equal(isoDauerSekunden("PT45S"), 45);
  assert.equal(isoDauerSekunden("P1DT1S"), 86401);
  assert.equal(isoDauerSekunden("P0D"), 0, "eine Live-Uebertragung hat keine Dauer");
  for (const kaputt of ["", "P", "PT", "PT4M13", "4:13", "P1DT", null, 253]) assert.equal(isoDauerSekunden(kaputt), null, String(kaputt));
});

test("Details: genau die drei Felder, gueltige Kennungen einmal, Sprache als Kuerzel", async () => {
  const f = gestellt(200, {
    items: [
      { id: "AAAAAAAAAAA", contentDetails: { duration: "PT4M13S" }, snippet: { defaultAudioLanguage: "de-CH" } },
      { id: "BBBBBBBBBBB", contentDetails: { duration: "PT1H" }, snippet: { defaultLanguage: "en" } },
      { id: "CCCCCCCCCCC", contentDetails: { duration: "P0D" }, snippet: { defaultAudioLanguage: "zxx" } },
      { id: "kaputt", contentDetails: { duration: "PT1M" } },
    ],
  });
  const d = await youtubeDetails(["AAAAAAAAAAA", "BBBBBBBBBBB", "AAAAAAAAAAA", "CCCCCCCCCCC", "../x"], "GEHEIM", f.abrufen);
  assert.deepEqual(Object.fromEntries(d), {
    AAAAAAAAAAA: { dauerSek: 253, sprache: "de" },
    BBBBBBBBBBB: { dauerSek: 3600, sprache: "en" },
    CCCCCCCCCCC: { dauerSek: 0, sprache: null },
  });
  const url = new URL(f.aufrufe[0]);
  assert.equal(url.origin + url.pathname, "https://www.googleapis.com/youtube/v3/videos");
  assert.equal(url.searchParams.get("id"), "AAAAAAAAAAA,BBBBBBBBBBB,CCCCCCCCCCC", "jede gueltige Kennung einmal");
  assert.equal(url.searchParams.get("part"), "contentDetails,snippet");
  assert.match(url.searchParams.get("fields"), /^items\(id,contentDetails\/duration,snippet\/defaultAudioLanguage,snippet\/defaultLanguage\)$/);
  assert.equal(url.searchParams.get("key"), "GEHEIM");
});

test("Details: ohne Kennung kein Abruf; Fehler, Netz und kaputtes JSON geben null — nie eine Ausnahme", async () => {
  const leer = gestellt(200, { items: [] });
  assert.deepEqual([...(await youtubeDetails(["../x"], "k", leer.abrufen))], []);
  assert.equal(leer.aufrufe.length, 0);
  assert.equal(await youtubeDetails(["AAAAAAAAAAA"], "k", gestellt(403, { error: {} }).abrufen), null);
  assert.equal(await youtubeDetails(["AAAAAAAAAAA"], "k", gestellt(0, new Error("offline")).abrufen), null);
  assert.equal(await youtubeDetails(["AAAAAAAAAAA"], "k", gestellt(200, "kein json").abrufen), null);
});
