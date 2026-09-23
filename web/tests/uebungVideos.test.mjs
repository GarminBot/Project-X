// Uebungsvideos (lib/uebungVideos.ts): Zuordnung, Form, Adressen.
//
// Die Namen unten stehen so in Trainingstexten der Produktion (Stand
// 23.09.2026). Ob ein Video noch existiert und eingebettet werden darf, prueft
// dieser Test NICHT (kein Netz in der Suite) — dafuer gibt es
// `npm run videos:pruefen`.

import { test } from "node:test";
import assert from "node:assert/strict";
import { VIDEOS, VIDEO_SCHLUESSEL, einbettAdresse, sucheAdresse, videoFuer, videoSchluessel, vorschauAdresse } from "../lib/uebungVideos.ts";

const ZUORDNUNG = [
  ["Kniebeuge (Squat)", "kniebeuge"],
  ["Kniebeuge", "kniebeuge"],
  ["Goblet Squat", "goblet_squat"],
  ["Bulgarian Split Squat", "bulgarian_split_squat"],
  ["Ausfallschritt", "ausfallschritt"],
  ["Ausfallschritte im Gehen", "ausfallschritt"],
  ["Seitlicher Ausfallschritt", "seitlicher_ausfallschritt"],
  ["Rumänisches Kreuzheben", "rumaenisches_kreuzheben"],
  ["Einbeiniges Kreuzheben", "einbeiniges_kreuzheben"],
  ["Kreuzheben", "kreuzheben"],
  ["Hip Thrust", "hip_thrust"],
  ["Glute Bridge", "glute_bridge"],
  ["Nordic Hamstring Curl", "nordic_hamstring"],
  // Spezifisch vor allgemein: beide enthalten "Plank".
  ["Copenhagen Plank", "copenhagen"],
  ["Side Plank", "seitstuetz"],
  ["Seitstütz", "seitstuetz"],
  ["Plank", "plank"],
  ["Unterarmstütz", "plank"],
  ["Dead Bug", "dead_bug"],
  ["Bird Dog", "bird_dog"],
  ["Pallof Press", "pallof_press"],
  ["Wadenheben", "wadenheben"],
  ["Sprungkniebeuge", "sprungkniebeuge"],
  ["Wandsitz", "wandsitz"],
  ["Box Jump", "box_jump"],
  ["Seilspringen locker", "seilspringen"],
  ["Kettlebell Swing", "kettlebell_swing"],
  ["Suitcase Carry", "suitcase_carry"],
  ["Farmer's Carry", "farmers_carry"],
  ["Halter haengen", "dead_hang"],
  ["Liegestütze", "liegestuetz"],
  ["Klimmzüge", "klimmzug"],
  ["Kurzhantel-Rudern", "rudern_kurzhantel"],
  ["Langhantel-Rudern", "rudern_langhantel"],
  ["Schulterdrücken", "schulterdruecken"],
  ["Bankdrücken", "bankdruecken"],
  ["Nacken isometrisch - Flexion", "nacken_isometrisch"],
  ["Burpees", "burpee"],
  ["Mountain Climber", "mountain_climber"],
];

for (const [name, schluessel] of ZUORDNUNG) {
  test(`Zuordnung: "${name}" → ${schluessel}`, () => {
    assert.equal(videoSchluessel(name), schluessel);
  });
}

test("keine Zuordnung, wo es kein passendes Video gibt — lieber die Suche als ein falsches Video", () => {
  // "Rudern Zugapparat" ist Rudern am Kabel: weder Kurz- noch Langhantel.
  for (const name of ["Rudern Zugapparat", "Plyometrie Stufe 1", "Beinstrecke", "Übung", "", null]) {
    assert.equal(videoSchluessel(name), null, `${name} darf kein Video bekommen`);
  }
});

test("jedes Video: 11-stellige ID, Titel und Kanal aus oEmbed, bekannte Sprache, und sein Schluessel wird zugeordnet", () => {
  const eintraege = Object.entries(VIDEOS).filter(([, v]) => v);
  // Mindestzahl, damit ein leer gewordenes Verzeichnis auffaellt (ein .every
  // ueber eine leere Liste waere sonst immer wahr).
  assert.ok(eintraege.length >= 25, `nur ${eintraege.length} Videos eingetragen`);
  const ids = new Set();
  for (const [schluessel, v] of eintraege) {
    assert.match(v.id, /^[A-Za-z0-9_-]{11}$/, `${schluessel}: ID`);
    assert.ok(v.titel.trim().length > 3, `${schluessel}: Titel`);
    assert.ok(v.kanal.trim().length > 1, `${schluessel}: Kanal`);
    assert.ok(["de", "en", "ohne"].includes(v.sprache), `${schluessel}: Sprache`);
    assert.ok(VIDEO_SCHLUESSEL.includes(schluessel), `${schluessel}: kein Muster fuehrt zu diesem Video`);
    assert.ok(!ids.has(v.id), `${schluessel}: dasselbe Video zweimal`);
    ids.add(v.id);
  }
});

test("die haeufigsten Uebungen der Produktion haben ein Video (Stand 23.09.2026)", () => {
  // Kniebeuge 14x, Plank 9x, Ausfallschritt 7x, Kreuzheben 6x, Pallof 6x,
  // Nordic 6x, Bulgarian 5x, Seilspringen 5x, Dead Bug 4x, Seitstuetz 3x.
  for (const name of ["Kniebeuge", "Plank", "Ausfallschritt", "Kreuzheben", "Pallof Press", "Nordic Hamstring Curl", "Bulgarian Split Squat", "Seilspringen", "Dead Bug", "Seitstütz"]) {
    assert.ok(videoFuer(name), `${name} hat kein Video`);
  }
});

test("Adressen: erweiterter Datenschutzmodus, Vorschaubild, Suche — alles kodiert", () => {
  assert.equal(einbettAdresse("abcDEF_-123"), "https://www.youtube-nocookie.com/embed/abcDEF_-123?autoplay=1&rel=0&playsinline=1&modestbranding=1");
  assert.equal(vorschauAdresse("abcDEF_-123"), "https://i.ytimg.com/vi/abcDEF_-123/mqdefault.jpg");
  assert.equal(sucheAdresse("Nacken isometrisch richtige Ausführung"), "https://www.youtube.com/results?search_query=Nacken%20isometrisch%20richtige%20Ausf%C3%BChrung");
  assert.ok(!einbettAdresse("x\"><script>").includes("<"), "eine ID wird nie roh eingesetzt");
});
