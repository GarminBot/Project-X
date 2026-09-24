// Die gemeinsame Videowahl (24.09.2026) — die reine Regel.
//
// Gemeldet: beim Nordic Hamstring Curl kam ein Rugby-Video. Gewuenscht: ein
// neues waehlen koennen, das dann ALLE sehen; das unpassende nie wieder; und
// was niemand ersetzt, gilt nach einer Weile als geprueft.
import { test } from "node:test";
import assert from "node:assert/strict";

const { waehleVideo, mitVideoWahl, schluesselIm, youtubeIdAus, GEPRUEFT_AB } = await import("../lib/uebungVideoWahl.ts");
const { VIDEOS, uebungsSchluessel, istRahmen, istGueltigerSchluessel, freierSchluessel, kuratiertesVideo } = await import("../lib/uebungVideos.ts");
const { baueAufbau } = await import("../lib/uhr/aufbau.ts");

const LISTE_NORDIC = VIDEOS.nordic_hamstring.id;
const leer = { videos: [], gesehen: [] };
/** Eine Zeile aus uebung_videos: gewaehlt am Tag `tag` (oder nie), gesperrt oder nicht. */
const video = (schluessel, videoId, { tag = null, gesperrt = false, titel = `Video ${videoId}` } = {}) => ({
  schluessel,
  videoId,
  titel,
  kanal: "Kanal",
  gewaehltAm: tag === null ? null : new Date(`2026-09-${String(tag).padStart(2, "0")}T10:00:00Z`),
  gesperrt,
});
const gesperrt = (schluessel, videoId) => video(schluessel, videoId, { gesperrt: true });
const gesehen = (schluessel, videoId, athleten) => ({ schluessel, videoId, athleten });

// ── Die Regel ────────────────────────────────────────────────────────────────

test("ohne Urteile gilt die Liste", () => {
  const v = waehleVideo("nordic_hamstring", leer);
  assert.equal(v.id, LISTE_NORDIC);
  assert.equal(v.herkunft, "kuratiert");
  assert.equal(v.geprueft, false);
  assert.equal(v.gesehenVon, 0);
});

test("gesperrt → niemand sieht es mehr; ohne anderes Video gibt es keins (dann die Suche)", () => {
  const lage = { videos: [gesperrt("nordic_hamstring", LISTE_NORDIC)], gesehen: [] };
  assert.equal(waehleVideo("nordic_hamstring", lage), null);
});

test("die Sperre gilt NUR fuer diese Uebung — dasselbe Video bleibt anderswo", () => {
  const kniebeuge = VIDEOS.kniebeuge.id;
  const lage = { videos: [gesperrt("goblet_squat", kniebeuge)], gesehen: [] };
  assert.equal(waehleVideo("kniebeuge", lage).id, kniebeuge);
});

test("die Wahl eines Athleten gewinnt gegen die Liste, und die juengste gewinnt", () => {
  const lage = {
    videos: [video("nordic_hamstring", "AAAAAAAAAAA", { tag: 20 }), video("nordic_hamstring", "BBBBBBBBBBB", { tag: 23 })],
    gesehen: [],
  };
  const v = waehleVideo("nordic_hamstring", lage);
  assert.equal(v.id, "BBBBBBBBBBB");
  assert.equal(v.herkunft, "athlet");
  // Umgekehrte Reihenfolge in der Eingabe: das Ergebnis haengt am Datum, nicht an der Position.
  assert.equal(waehleVideo("nordic_hamstring", { ...lage, videos: [...lage.videos].reverse() }).id, "BBBBBBBBBBB");
});

test("wird die juengste Wahl abgelehnt, kommt die vorige zurueck — nicht die abgelehnte Liste", () => {
  const lage = {
    videos: [
      video("nordic_hamstring", "AAAAAAAAAAA", { tag: 20 }),
      video("nordic_hamstring", "BBBBBBBBBBB", { tag: 23, gesperrt: true }),
      gesperrt("nordic_hamstring", LISTE_NORDIC),
    ],
    gesehen: [],
  };
  assert.equal(waehleVideo("nordic_hamstring", lage).id, "AAAAAAAAAAA");
});

test(`geprueft ab ${GEPRUEFT_AB} verschiedenen Athleten — darunter nicht`, () => {
  const bei = (n) => waehleVideo("kniebeuge", { videos: [], gesehen: [gesehen("kniebeuge", VIDEOS.kniebeuge.id, n)] });
  assert.equal(bei(GEPRUEFT_AB - 1).geprueft, false);
  assert.equal(bei(GEPRUEFT_AB).geprueft, true);
  assert.equal(bei(GEPRUEFT_AB).gesehenVon, GEPRUEFT_AB);
});

test("ein geprueftes Video, das jemand sperrt, ist trotzdem weg — die Sperre zaehlt", () => {
  const id = VIDEOS.kniebeuge.id;
  const lage = { videos: [gesperrt("kniebeuge", id)], gesehen: [gesehen("kniebeuge", id, 5)] };
  assert.equal(waehleVideo("kniebeuge", lage), null);
});

test("nur gesperrt, nie gewaehlt, ist kein Kandidat — auch wenn es juenger ist als die Liste", () => {
  const lage = { videos: [gesperrt("kniebeuge", "Gesperrt001")], gesehen: [] };
  assert.equal(waehleVideo("kniebeuge", lage).id, VIDEOS.kniebeuge.id);
});

test("freie Uebung ohne Liste: erst die Wahl eines Athleten bringt ein Video", () => {
  assert.equal(waehleVideo("frei:plyometrie stufe", leer), null);
  const v = waehleVideo("frei:plyometrie stufe", { videos: [video("frei:plyometrie stufe", "CCCCCCCCCCC", { tag: 22 })], gesehen: [] });
  assert.equal(v.id, "CCCCCCCCCCC");
});

// ── Der Schluessel kommt NUR aus dem Namen ──────────────────────────────────

test("Rahmen-Zeilen bekommen kein Video und keinen Schluessel", () => {
  for (const name of ["Einwärmen", "Aufwärmen", "Warm-up", "Mobilisation Hüfte", "Ausklang", "Hüftbeuger dehnen", "Übung", "Cool-down"]) {
    assert.equal(istRahmen(name), true, name);
    assert.equal(uebungsSchluessel(name), null, name);
  }
});

test("echte Uebungen bleiben Uebungen — auch mit Rahmen-Woertern im Innern", () => {
  assert.equal(uebungsSchluessel("Kniebeuge"), "kniebeuge");
  assert.equal(uebungsSchluessel("Nordic Hamstring Curl"), "nordic_hamstring");
  assert.equal(uebungsSchluessel("Rumpfübung"), "frei:rumpfuebung", "endet auf 'übung', ist aber eine");
  assert.equal(uebungsSchluessel("Plyometrie Stufe 1"), "frei:plyometrie stufe", "Zahlen fallen weg");
  assert.equal(uebungsSchluessel("Glute-Aktivierung mit Band"), "frei:glute aktivierung mit band");
});

test("Screenshot 24.09.: 'Einwärmen' mit Kniebeugen in der Beschreibung zeigt NICHT das Kniebeuge-Video", () => {
  const plan = {
    sport: "strength",
    steps: [
      {
        kind: "single",
        stepType: "interval",
        durationMinutes: 5,
        uebung: "Einwärmen",
        description: "Einwärmen: seichte Kniebeuge, Hüftöffner, lockeres Seilspringen",
      },
      {
        kind: "single",
        stepType: "interval",
        durationMinutes: 10,
        uebung: "Plyometrie Stufe 1",
        description: "Plyometrie Stufe 1: beidbeinige Landungen von Box/Step (ca. 20 cm) und Sprungseil",
      },
      { kind: "repeat", iterations: 3, steps: [{ kind: "single", stepType: "interval", durationMinutes: 1, uebung: "Nordic Hamstring Curl", reps: 4, description: "Nordic Hamstring Curl 4 Wdh." }] },
    ],
  };
  const z = baueAufbau(plan).bloecke.map((b) => b.zeilen[0]);
  assert.equal(z[0].schluessel, null);
  assert.equal(z[0].video, null, "Einwärmen: kein Video");
  assert.equal(z[0].suche, null, "Einwärmen: auch keine Suche");
  assert.equal(z[1].schluessel, "frei:plyometrie stufe");
  assert.equal(z[1].video, null, "Plyometrie: nicht das Seilspringen-Video aus der Beschreibung");
  assert.match(z[1].suche, /^Plyometrie Stufe 1 richtige Ausführung$/);
  assert.equal(z[2].schluessel, "nordic_hamstring");
  assert.equal(z[2].video.id, LISTE_NORDIC);
});

test("gueltige Schluessel: die bekannten und die freien — sonst nichts", () => {
  assert.equal(istGueltigerSchluessel("kniebeuge"), true);
  assert.equal(istGueltigerSchluessel(freierSchluessel("Plyometrie Stufe 1")), true);
  for (const x of ["", "frei:", "frei:A", "frei:x;drop table", "frei:ab ", "unbekannt", "frei:" + "a".repeat(61), null, 3]) {
    assert.equal(istGueltigerSchluessel(x), false, String(x));
  }
  assert.equal(kuratiertesVideo("frei:plyometrie stufe"), null);
});

// ── Was ein Athlet einfuegt ─────────────────────────────────────────────────

test("Links: alle Formen, die YouTube kennt", () => {
  const id = "kzGXXxDK420";
  for (const eingabe of [
    id,
    `https://youtu.be/${id}`,
    `https://youtu.be/${id}?si=abc123&t=5`,
    `youtu.be/${id}`,
    `https://www.youtube.com/watch?v=${id}`,
    `https://www.youtube.com/watch?feature=share&v=${id}&t=42s`,
    `https://m.youtube.com/watch?v=${id}`,
    `https://youtube.com/shorts/${id}?feature=share`,
    `https://www.youtube.com/embed/${id}?autoplay=1`,
    `https://www.youtube-nocookie.com/embed/${id}`,
    `https://www.youtube.com/live/${id}`,
    `  https://youtu.be/${id}  `,
  ]) {
    assert.equal(youtubeIdAus(eingabe), id, eingabe);
  }
});

test("Links: fremde Seiten und kaputte IDs gehen nie durch", () => {
  for (const eingabe of [
    "https://youtube.com.evil.example/watch?v=kzGXXxDK420",
    "https://evil.example/youtu.be/kzGXXxDK420",
    "https://vimeo.com/123456",
    "https://www.youtube.com/watch?v=kurz",
    "https://www.youtube.com/watch?v=kzGXXxDK420x",
    "https://www.youtube.com/@kanal",
    "javascript:alert(1)",
    "",
    "   ",
    null,
    42,
  ]) {
    assert.equal(youtubeIdAus(eingabe), null, String(eingabe));
  }
});

// ── Auf das Band angewendet ──────────────────────────────────────────────────

function band(zeilen) {
  return {
    wochen: [
      {
        tage: [
          {
            einheiten: [{ aufbau: { kurz: null, uebungen: true, bloecke: [{ buchstabe: "A", titel: "x", runden: null, vorgabe: null, text: null, pause: null, zeilen }] } }, { aufbau: null }],
          },
        ],
      },
    ],
    maxMin: 60,
    planEnde: null,
    budgetMin: null,
  };
}
const zeile = (name, schluessel, video) => ({ name, vorgabe: "3 Wdh.", hinweis: null, schluessel, video, suche: video ? null : `${name} richtige Ausführung` });

test("mitVideoWahl ersetzt das Video der Uebungszeilen und laesst alles andere stehen", () => {
  const b = band([
    zeile("Nordic Hamstring Curl", "nordic_hamstring", kuratiertesVideo("nordic_hamstring")),
    zeile("Einlaufen", null, null),
  ]);
  assert.deepEqual(schluesselIm(b), ["nordic_hamstring"]);
  const lage = { videos: [video("nordic_hamstring", "BBBBBBBBBBB", { tag: 24, titel: "Nordic richtig" }), gesperrt("nordic_hamstring", LISTE_NORDIC)], gesehen: [] };
  const neu = mitVideoWahl(b, lage, true);
  const [n, e] = neu.wochen[0].tage[0].einheiten[0].aufbau.bloecke[0].zeilen;
  assert.equal(n.video.id, "BBBBBBBBBBB");
  assert.equal(n.video.titel, "Nordic richtig");
  assert.equal(n.suche, null);
  assert.deepEqual(e, b.wochen[0].tage[0].einheiten[0].aufbau.bloecke[0].zeilen[1], "Zeilen ohne Schluessel bleiben, wie sie sind");
  assert.equal(neu.videoSucheIntern, true);
  assert.equal(neu.wochen[0].tage[0].einheiten[1].aufbau, null);
  // Das Eingabe-Band bleibt unberuehrt.
  assert.equal(b.wochen[0].tage[0].einheiten[0].aufbau.bloecke[0].zeilen[0].video.id, LISTE_NORDIC);
});

test("mitVideoWahl: alles abgelehnt → kein Video, dafuer der Suchbegriff; ohne Lage gilt die Liste", () => {
  const b = band([zeile("Nordic Hamstring Curl", "nordic_hamstring", kuratiertesVideo("nordic_hamstring"))]);
  const weg = mitVideoWahl(b, { videos: [gesperrt("nordic_hamstring", LISTE_NORDIC)], gesehen: [] }, false);
  const z = weg.wochen[0].tage[0].einheiten[0].aufbau.bloecke[0].zeilen[0];
  assert.equal(z.video, null);
  assert.equal(z.suche, "Nordic Hamstring Curl richtige Ausführung");
  const ohne = mitVideoWahl(b, null, false);
  assert.equal(ohne.wochen[0].tage[0].einheiten[0].aufbau.bloecke[0].zeilen[0].video.id, LISTE_NORDIC);
});
