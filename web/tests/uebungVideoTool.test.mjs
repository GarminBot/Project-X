// Das Video zu einer Uebung im Chat (lib/uebungVideoTool.ts, 23.11.2026).
//
// YouTube und Datenbank sind gestellt — nie ein echter Abruf. Gehalten wird:
//   - zuerst das Video aus dem Plan (gemeinsame Wahl), ohne Kontingent;
//   - die Suche nur, wenn es keins gibt, ein anderes oder etwas Bestimmtes
//     gewuenscht ist — mit Drossel, ohne Gesperrtes, hoechstens 15 Minuten;
//   - das Modell liest NIE eine Video-Kennung oder einen Link: der Marker
//     kommt als Beilage (trenneBeilagen), und ohne Video ein Suchlink.
import { test } from "node:test";
import assert from "node:assert/strict";

const W = await import("../lib/uebungVideoTool.ts");
const { trenneBeilagen, leseMarker } = await import("../lib/chatMarker.ts");
const { VIDEOS } = await import("../lib/uebungVideos.ts");
const { coachTools, dispatchCoachTool } = await import("../lib/coachTools.ts");

const COPENHAGEN = VIDEOS.copenhagen.id;

/**
 * Ein gestelltes YouTube: oEmbed, Suche und videos.list je nach Adresse.
 * `oembed`: Status je Video-ID (Vorgabe 200), `suche`: Treffer oder ein
 * Fehlerkoerper, `dauer`: ISO-Dauer je ID; fehlt eine ID dort, liefert
 * videos.list sie nicht (geloescht).
 */
function youtube({ oembed = {}, suche = [], sucheStatus = 200, dauer = {}, sprache = {}, detailsStatus = 200, netz = false } = {}) {
  const aufrufe = [];
  const abrufen = async (adresse) => {
    const url = new URL(String(adresse));
    aufrufe.push(url);
    if (netz) throw new Error("offline");
    if (url.pathname === "/oembed") {
      const id = new URL(url.searchParams.get("url")).searchParams.get("v");
      const status = oembed[id] ?? 200;
      if (status === "netz") throw new Error("offline");
      // Titel und Kanal OHNE die Kennung: sonst schluege die Pruefung "das
      // Modell liest keine Kennung" ueber den Titel an.
      return new Response(JSON.stringify({ title: "Oembed-Titel", author_name: "Oembed-Kanal" }), { status });
    }
    if (url.pathname === "/youtube/v3/search") {
      if (sucheStatus !== 200) return new Response(JSON.stringify(suche), { status: sucheStatus });
      return new Response(
        JSON.stringify({ items: suche.map((id, i) => ({ id: { videoId: id }, snippet: { title: `Treffer ${i + 1}`, channelTitle: `Kanal ${i + 1}` } })) }),
        { status: 200 },
      );
    }
    if (url.pathname === "/youtube/v3/videos") {
      if (detailsStatus !== 200) return new Response("{}", { status: detailsStatus });
      const ids = (url.searchParams.get("id") ?? "").split(",");
      const items = ids
        .filter((id) => id in dauer)
        .map((id) => ({ id, contentDetails: { duration: dauer[id] }, snippet: sprache[id] ? { defaultAudioLanguage: sprache[id] } : {} }));
      return new Response(JSON.stringify({ items }), { status: 200 });
    }
    throw new Error(`unerwarteter Abruf: ${url}`);
  };
  return { abrufen, aufrufe, suchen: () => aufrufe.filter((u) => u.pathname === "/youtube/v3/search") };
}

/** Eine Umgebung ohne Datenbank: Liste statt Lage, nichts geschickt, Suche erlaubt. */
function umgebung(yt, mehr = {}) {
  const gezaehlt = { suche: 0 };
  return {
    gezaehlt,
    u: {
      apiSchluessel: "GEHEIM",
      abrufen: yt.abrufen,
      ladeLage: async () => null,
      zuletztGeschickt: async () => [],
      sucheErlaubt: async () => {
        gezaehlt.suche++;
        return true;
      },
      ...mehr,
    },
  };
}

/** Was das Modell liest und was angehaengt wird — wie in dispatchMitBeilagen. */
function zerlegt(ergebnis) {
  const { text, beilagen } = trenneBeilagen(ergebnis);
  return { text, beilagen, marker: leseMarker(beilagen.join("\n")) };
}

/** Das Modell darf weder eine Kennung noch eine Adresse lesen. */
function ohneKennung(text, ids) {
  assert.doesNotMatch(text, /youtu\.be\/|youtube(?:-nocookie)?\.com|https?:\/\//i, "das Modell liest einen Link");
  assert.doesNotMatch(text, /\[\[/, "ein Marker ist beim Modell angekommen");
  for (const id of ids) assert.ok(!text.includes(id), `das Modell liest die Kennung ${id}`);
}

test("das Werkzeug geht immer mit und braucht nur die Uebung", () => {
  const def = coachTools(new Set()).find((t) => t.name === "find_exercise_video");
  assert.ok(def, "find_exercise_video fehlt ohne verbundene App — das Video aus dem Plan braucht keine");
  assert.deepEqual(def.input_schema.required, ["uebung"]);
  assert.deepEqual(Object.keys(def.input_schema.properties).sort(), ["anderes", "suchbegriff", "uebung"]);
  assert.match(def.description, /nie einen YouTube-Link/);
});

test("bekannte Uebung: das Video aus dem Plan, geprueft per oEmbed, ohne Suche und ohne Drossel", async () => {
  const yt = youtube();
  const { u, gezaehlt } = umgebung(yt);
  const r = zerlegt(await W.executeUebungVideoTool("u1", { uebung: "Copenhagen Plank" }, u));
  assert.equal(r.marker.videos.length, 1);
  assert.deepEqual(r.marker.videos[0], { id: COPENHAGEN, quelle: "liste", titel: "Oembed-Titel", kanal: "Oembed-Kanal" });
  assert.match(r.text, /Video angehängt: «Oembed-Titel» von Oembed-Kanal \(deutsch\)/);
  assert.match(r.text, /im Plan zeigt — ausgesucht nach der Quelle/);
  assert.equal(yt.suchen().length, 0, "fuer das Video aus dem Plan wird nicht gesucht");
  assert.equal(gezaehlt.suche, 0, "das Video aus dem Plan zaehlt nicht gegen die Grenze");
  assert.equal(yt.aufrufe.length, 1, "genau ein oEmbed");
  ohneKennung(r.text, [COPENHAGEN]);
});

test("die gemeinsame Wahl gilt: das Video eines Athleten vor der Liste, mit 'geprueft'", async () => {
  const yt = youtube();
  const lage = {
    videos: [{ schluessel: "copenhagen", videoId: "Gewaehlt123", titel: "Gewählt", kanal: "Physio", gewaehltAm: new Date("2026-11-01"), gesperrt: false }],
    gesehen: [{ schluessel: "copenhagen", videoId: "Gewaehlt123", athleten: 4 }],
  };
  const { u } = umgebung(yt, { ladeLage: async (s) => (assert.deepEqual(s, ["copenhagen"]), lage) });
  const r = zerlegt(await W.executeUebungVideoTool("u1", { uebung: "Kopenhagen Plank" }, u));
  assert.equal(r.marker.videos[0].id, "Gewaehlt123");
  assert.equal(r.marker.videos[0].quelle, "liste");
  assert.match(r.text, /von einem Athleten für alle gewählt, von 4 Athleten angesehen und von niemandem ersetzt/);
});

test("das Video aus dem Plan gibt es nicht mehr: weiter zur Suche; antwortet YouTube nur nicht, bleibt es", async () => {
  const weg = youtube({ oembed: { [COPENHAGEN]: 404 }, suche: ["Treffer0001"], dauer: { Treffer0001: "PT3M5S" } });
  const r = zerlegt(await W.executeUebungVideoTool("u1", { uebung: "Copenhagen Plank" }, umgebung(weg).u));
  assert.equal(r.marker.videos[0].id, "Treffer0001");
  assert.equal(r.marker.videos[0].quelle, "suche");

  const stumm = youtube({ oembed: { [COPENHAGEN]: "netz" } });
  const r2 = zerlegt(await W.executeUebungVideoTool("u1", { uebung: "Copenhagen Plank" }, umgebung(stumm).u));
  assert.equal(r2.marker.videos[0].id, COPENHAGEN, "ein Netzfehler wirft das gepruefte Video nicht weg");
  assert.equal(r2.marker.videos[0].titel, "Leistenschmerzen vorbeugen mit nur einer Übung Copenhagen Adduction", "Titel aus der Liste, ohne '|'");
  assert.equal(stumm.suchen().length, 0);
});

test("ohne Video im Plan: Suche mit dem Begriff von /plan, Dauer und Sprache an das Modell", async () => {
  const yt = youtube({ suche: ["Lang0000001", "Live0000001", "Kurz0000001"], dauer: { Lang0000001: "PT45M", Live0000001: "P0D", Kurz0000001: "PT4M13S" }, sprache: { Kurz0000001: "en-US" } });
  const { u, gezaehlt } = umgebung(yt);
  const r = zerlegt(await W.executeUebungVideoTool("u1", { uebung: "Hüftmobilisation" }, u));
  const suche = yt.suchen()[0];
  assert.equal(suche.searchParams.get("q"), "Hüftmobilisation richtige Ausführung");
  assert.equal(suche.searchParams.get("safeSearch"), "strict");
  assert.equal(suche.searchParams.get("videoEmbeddable"), "true");
  assert.equal(gezaehlt.suche, 1);
  assert.equal(r.marker.videos[0].id, "Kurz0000001", "ueber 15 Minuten und Live fallen weg");
  assert.match(r.text, /«Treffer 3» von Kanal 3 \(4:13 Min, englisch\)/);
  assert.match(r.text, /Treffer der YouTube-Suche nach «Hüftmobilisation richtige Ausführung» — bei Sniixx hat ihn niemand ausgesucht oder angesehen/);
  ohneKennung(r.text, ["Kurz0000001", "Lang0000001"]);
});

test("Details nicht abrufbar: dann entscheidet die Suche allein — das Video fehlt nicht deswegen", async () => {
  const yt = youtube({ suche: ["Erster00001", "Zweiter0001"], detailsStatus: 500 });
  const r = zerlegt(await W.executeUebungVideoTool("u1", { uebung: "Hüftmobilisation" }, umgebung(yt).u));
  assert.equal(r.marker.videos[0].id, "Erster00001");
});

test("gesperrt bleibt gesperrt: was bei dieser Uebung jemand als unpassend markiert hat, kommt auch im Chat nicht", async () => {
  const lage = {
    videos: [
      { schluessel: "copenhagen", videoId: COPENHAGEN, titel: "x", kanal: "y", gewaehltAm: null, gesperrt: true },
      { schluessel: "copenhagen", videoId: "Rugby000001", titel: "Rugby", kanal: "z", gewaehltAm: null, gesperrt: true },
    ],
    gesehen: [],
  };
  const yt = youtube({ suche: ["Rugby000001", "Gut00000001"], dauer: { Rugby000001: "PT2M", Gut00000001: "PT2M" } });
  const r = zerlegt(await W.executeUebungVideoTool("u1", { uebung: "Copenhagen Plank" }, umgebung(yt, { ladeLage: async () => lage }).u));
  assert.equal(r.marker.videos[0].id, "Gut00000001");
  assert.ok(!yt.aufrufe.some((a) => a.pathname === "/oembed"), "das gesperrte Listenvideo wird gar nicht erst geprueft");
});

test("'ein anderes': das zuletzt Geschickte faellt weg — bei der Liste und in der Suche", async () => {
  const yt = youtube({ suche: [COPENHAGEN, "Anderes0001"], dauer: { [COPENHAGEN]: "PT2M", Anderes0001: "PT3M" } });
  const { u } = umgebung(yt, { zuletztGeschickt: async (id) => (assert.equal(id, "u7"), [COPENHAGEN]) });
  const r = zerlegt(await W.executeUebungVideoTool("u7", { uebung: "Copenhagen Plank", anderes: true }, u));
  assert.equal(r.marker.videos[0].id, "Anderes0001");

  // Ohne "anderes" wird gar nicht nachgesehen, was geschickt wurde.
  let gefragt = false;
  const { u: u2 } = umgebung(youtube(), { zuletztGeschickt: async () => ((gefragt = true), [COPENHAGEN]) });
  const r2 = zerlegt(await W.executeUebungVideoTool("u7", { uebung: "Copenhagen Plank" }, u2));
  assert.equal(r2.marker.videos[0].id, COPENHAGEN);
  assert.equal(gefragt, false);
});

test("ein Suchbegriff zaehlt nur, wenn er etwas Bestimmtes will", async () => {
  assert.equal(W.bestimmterWunsch("Copenhagen Plank", "Copenhagen Plank Anleitung"), false);
  assert.equal(W.bestimmterWunsch("Copenhagen Plank", "copenhagen plank richtige Ausführung video"), false);
  assert.equal(W.bestimmterWunsch("Kniebeuge", "Kniebeuge Technik Tutorial"), false);
  assert.equal(W.bestimmterWunsch("Copenhagen Plank", "Copenhagen Plank Anfänger"), true);
  assert.equal(W.bestimmterWunsch("Kniebeuge", "squat proper form"), true, "eine andere Sprache ist ein Wunsch");
  assert.equal(W.bestimmterWunsch("Kniebeuge", "Kniebeuge mit Kurzhanteln"), true);

  // Nur Fuellwoerter: das ausgesuchte Video, nicht der erste Treffer.
  const yt = youtube({ suche: ["Treffer0001"], dauer: { Treffer0001: "PT2M" } });
  const r = zerlegt(await W.executeUebungVideoTool("u1", { uebung: "Copenhagen Plank", suchbegriff: "Copenhagen Plank Anleitung" }, umgebung(yt).u));
  assert.equal(r.marker.videos[0].id, COPENHAGEN);
  assert.equal(yt.suchen().length, 0);

  // Ein Wunsch: gesucht wird mit SEINEM Begriff.
  const yt2 = youtube({ suche: ["Anfaenger01"], dauer: { Anfaenger01: "PT6M" } });
  const r2 = zerlegt(await W.executeUebungVideoTool("u1", { uebung: "Copenhagen Plank", suchbegriff: "Copenhagen Plank Anfänger Variante" }, umgebung(yt2).u));
  assert.equal(yt2.suchen()[0].searchParams.get("q"), "Copenhagen Plank Anfänger Variante");
  assert.equal(r2.marker.videos[0].id, "Anfaenger01");
});

test("kein Video moeglich: ein Link auf die YouTube-Suche, ehrlich beschriftet — und der Grund", async () => {
  const faelle = [
    ["ohne Schluessel", { apiSchluessel: undefined }, youtube(), /nicht eingerichtet/],
    ["Grenze erreicht", { sucheErlaubt: async () => false }, youtube(), /für heute aufgebraucht \(Grenze je Tag/],
    ["Kontingent leer", {}, youtube({ suche: { error: { errors: [{ reason: "quotaExceeded" }] } }, sucheStatus: 403 }), /Tageskontingent/],
    ["YouTube stumm", {}, youtube({ netz: true }), /nicht geantwortet/],
    ["nichts Kurzes", {}, youtube({ suche: ["Lang0000001"], dauer: { Lang0000001: "PT1H" } }), /kein kurzes Video \(höchstens 15 Minuten\)/],
    ["keine Treffer", {}, youtube({ suche: [] }), /kein kurzes Video/],
  ];
  for (const [name, mehr, yt, grund] of faelle) {
    const r = zerlegt(await W.executeUebungVideoTool("u1", { uebung: "Hüftmobilisation" }, umgebung(yt, mehr).u));
    assert.equal(r.marker.videos.length, 0, name);
    assert.deepEqual(r.marker.videoSuchen, ["Hüftmobilisation richtige Ausführung"], name);
    assert.match(r.text, grund, name);
    assert.match(r.text, /Sag ehrlich, dass es eine Suche ist/, name);
    ohneKennung(r.text, []);
  }
});

test("ohne Schluessel und ohne Grenze wird YouTube nicht gefragt", async () => {
  const yt = youtube();
  await W.executeUebungVideoTool("u1", { uebung: "Hüftmobilisation" }, umgebung(yt, { apiSchluessel: undefined }).u);
  await W.executeUebungVideoTool("u1", { uebung: "Hüftmobilisation" }, umgebung(yt, { sucheErlaubt: async () => false }).u);
  assert.equal(yt.aufrufe.length, 0);
});

test("leere oder kaputte Eingaben: eine Bitte um den Namen, kein Marker, kein Abruf", async () => {
  const yt = youtube();
  for (const eingabe of [{}, { uebung: "" }, { uebung: " " }, { uebung: 42 }, { uebung: null }]) {
    const r = await W.executeUebungVideoTool("u1", eingabe, umgebung(yt).u);
    assert.match(r, /Keine Übung angegeben/);
    assert.equal(trenneBeilagen(r).beilagen.length, 0);
  }
  assert.equal(yt.aufrufe.length, 0);
  // "anderes" als Text ("true") verstehen schwache Modelle auch.
  const yt2 = youtube({ suche: ["Anderes0001"], dauer: { Anderes0001: "PT1M" } });
  const r = zerlegt(await W.executeUebungVideoTool("u1", { uebung: "Copenhagen Plank", anderes: "true" }, umgebung(yt2, { zuletztGeschickt: async () => [COPENHAGEN] }).u));
  assert.equal(r.marker.videos[0].id, "Anderes0001");
});

test("zuletzt geschickt: aus den gespeicherten Antworten des Coachs, die letzten sechs", () => {
  const coach = (id) => ({ role: "assistant", content: `Hier.\n\n[[video: ${id} liste | T | K]]` });
  const verlauf = [
    coach("Alt00000001"),
    { role: "user", content: "[[video: Athlet00001 liste | T | K]]" },
    coach("Neu00000001"),
    { role: "assistant", content: "Ohne Video." },
    coach("Neu00000001"),
  ];
  assert.deepEqual(W.zuletztGeschickteVideos(verlauf), ["Alt00000001", "Neu00000001"], "nur der Coach, jedes einmal");
  assert.deepEqual(W.zuletztGeschickteVideos(verlauf, 2), ["Neu00000001"]);
});

test("ueber die Werkzeugliste: der Aufruf kommt an, auch ohne Datenbank und Netz", async () => {
  const r = await dispatchCoachTool("u1", { type: "tool_use", id: "t1", name: "find_exercise_video", input: { uebung: "" } });
  assert.match(r, /Keine Übung angegeben/);
});
