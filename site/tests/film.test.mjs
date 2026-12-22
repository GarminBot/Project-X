// Der Film auf der Startseite (lib/film.ts, components/Film.tsx), seit dem
// 18.10.2026. Was hier faellt, haette ein Besucher gemerkt: ein Film, der
// erst nach dem ganzen Download anfaengt, Signalrot in Orange, zwei Tonspuren
// nach dem Drehen des Handys, ein Titelbild, das auf Klick nichts tut, eine
// alte Fassung aus dem Cache — oder ein Film, der etwas anderes sagt als die
// Website.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { FILM } from "../lib/film.ts";
import { ZAHLEN } from "../lib/zahlen.ts";

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const PUBLIC = path.join(SITE, "public");
const OUT = path.join(SITE, "out");
const ohneBau = existsSync(path.join(OUT, "index.html")) ? false : "out/ fehlt — erst `npm run build`";
const FORMATE = [FILM.quer, FILM.hoch];
const KOMPONENTE = readFileSync(path.join(SITE, "components", "Film.tsx"), "utf8");
const SKRIPT = readFileSync(path.join(PUBLIC, "bewegung.js"), "utf8");

/** Die Kisten der obersten Ebene einer MP4-Datei, in ihrer Reihenfolge. */
function kisten(b) {
  const namen = [];
  for (let i = 0; i + 8 <= b.length; ) {
    let groesse = b.readUInt32BE(i);
    const name = b.toString("latin1", i + 4, i + 8);
    if (groesse === 1) groesse = Number(b.readBigUInt64BE(i + 8));
    if (groesse < 8) break;
    namen.push(name);
    i += groesse;
  }
  return namen;
}

/**
 * Die Farbangaben aus dem H.264-Datenstrom (SPS, VUI) — die liest der Browser.
 * Nur so weit gelesen wie noetig; was x264 nicht schreibt (Skalierungslisten),
 * wirft, statt still falsch zu lesen.
 */
function farbe(b) {
  const a = b.indexOf("avcC");
  assert.ok(a > 0, "keine avcC-Kiste — ist das H.264?");
  const laenge = b.readUInt16BE(a + 4 + 6);
  const roh = b.subarray(a + 4 + 8, a + 4 + 8 + laenge);
  const rbsp = [];
  for (let i = 1; i < roh.length; i++) {
    if (i >= 3 && roh[i] === 3 && roh[i - 1] === 0 && roh[i - 2] === 0) continue;
    rbsp.push(roh[i]);
  }
  let bit = 0;
  const u = (n) => {
    let v = 0;
    for (let k = 0; k < n; k++, bit++) v = (v << 1) | ((rbsp[bit >> 3] >> (7 - (bit & 7))) & 1);
    return v;
  };
  const ue = () => {
    let nullen = 0;
    while (u(1) === 0) nullen++;
    return (1 << nullen) - 1 + u(nullen);
  };
  const profil = u(8);
  u(16);
  ue();
  if ([100, 110, 122, 244, 44, 83, 86, 118, 128, 138, 139, 134, 135].includes(profil)) {
    if (ue() === 3) u(1);
    ue();
    ue();
    u(1);
    if (u(1)) throw new Error("SPS mit Skalierungslisten — hier nicht gelesen");
  }
  ue();
  const poc = ue();
  if (poc === 0) ue();
  else if (poc === 1) throw new Error("pic_order_cnt_type 1 — hier nicht gelesen");
  ue();
  u(1);
  ue();
  ue();
  if (!u(1)) u(1);
  u(1);
  if (u(1)) [ue(), ue(), ue(), ue()];
  if (!u(1)) return null;
  if (u(1) && u(8) === 255) u(32);
  if (u(1)) u(1);
  if (!u(1)) return null;
  u(3);
  const voll = u(1);
  if (!u(1)) return { voll, primaries: null, transfer: null, matrix: null };
  return { voll, primaries: u(8), transfer: u(8), matrix: u(8) };
}

test("die Zahlen und Geraete, die der Film im Bild traegt, sind die der Website", () => {
  // Der Film sagt "30 Tage kostenlos testen", "14 Tage" und "9 Sportarten" und
  // zeigt die Geraete — eingebrannt, kein Platzhalter. Aendert sich etwas davon,
  // ist der Film falsch und muss neu gerendert werden (video/, cues.ts, Schluss).
  for (const name of ["probezeit_tage", "plan_tage", "sportarten_anzahl"]) {
    assert.equal(String(FILM.eingebrannt[name]), String(ZAHLEN[name]), `der Film sagt ${name} = ${FILM.eingebrannt[name]}, die App ${ZAHLEN[name]} — Film neu rendern`);
  }
  // Seit dem 29.10.2026 aus der App (web/lib/geraeteStand.ts, gelesen in
  // lib/zahlen.ts) statt aus der getippten Liste content/start/geraete.md.
  //
  // Der Film zeigt eine AUSWAHL („Verbindet, was du schon trägst“ — keine
  // Zahl, kein „alle“). Falsch wird er erst, wenn einer seiner Namen sich
  // nicht mehr verbinden laesst; kommt ein Geraet dazu, bleibt er richtig. Bis
  // zum 03.11.2026 verlangte der Test die ganze Liste — dann haette jedes neue
  // Geraet (Wahoo, Google Health, Zwift, MyWhoosh) einen neuen Film verlangt.
  const nichtVerbindbar = FILM.eingebrannt.geraete.filter((g) => !ZAHLEN.geraete_verfuegbar.includes(g));
  assert.deepEqual(nichtVerbindbar, [], `der Film zeigt ${nichtVerbindbar.join(", ")}, das laut web/lib/geraeteStand.ts heute nicht verbindbar ist — Film neu rendern (video/src/cues.ts)`);
  assert.ok(FILM.eingebrannt.geraete.length >= 5, "der Film zeigt kaum noch Geraete — ist die Liste in lib/film.ts leer?");
});

test("jede Fassung liegt da, unter 40 MB, mit dem Inhaltsverzeichnis vorn und in den Farben der Marke", () => {
  for (const f of FORMATE) {
    for (const d of [f.video, f.titel]) assert.ok(existsSync(path.join(PUBLIC, d)), `${d} fehlt in public/`);
    const b = readFileSync(path.join(PUBLIC, f.video));
    const mb = b.length / 1024 / 1024;
    // GitHub warnt ab 50 MB je Datei; und jeder Besucher, der abspielt, laedt das.
    assert.ok(mb < 40, `${f.video} hat ${mb.toFixed(1)} MB`);
    // Ohne +faststart steht moov am Ende: der Browser muss erst alles laden.
    const k = kisten(b);
    assert.ok(k.includes("moov") && k.includes("mdat"), `${f.video}: keine MP4-Struktur (${k.join(", ")})`);
    assert.ok(k.indexOf("moov") < k.indexOf("mdat"), `${f.video}: moov steht hinter mdat — mit -movflags +faststart kodieren`);
    // Remotion liefert vollen Bereich mit BT.601-Matrix ohne Primaries; Chrome
    // und Edge zeigten das Signalrot dann als #F93311 (18.10.2026).
    const c = farbe(b);
    assert.deepEqual(c, { voll: 0, primaries: 1, transfer: 1, matrix: 1 }, `${f.video}: Farbangaben ${JSON.stringify(c)} — mit netzfassung.mjs kodieren (BT.709, begrenzter Bereich)`);
  }
  // Eine neue Fassung braucht einen neuen Namen (ein Jahr Cache, vercel.json).
  assert.match(FILM.quer.video, /-\d+\.mp4$/);
  assert.match(FILM.hoch.video, /-\d+\.mp4$/);
});

test("der Film ist so lang, wie der Titel sagt: 67 Sekunden, im Player 1:07", () => {
  // Der Titel nennt die Zahl, der Player zeigt die abgerundete Laenge der Datei.
  for (const f of FORMATE) {
    const b = readFileSync(path.join(PUBLIC, f.video));
    const i = b.indexOf("mvhd") + 4;
    assert.equal(b[i], 0, `${f.video}: mvhd in Fassung 1, hier nicht gelesen`);
    const sekunden = b.readUInt32BE(i + 16) / b.readUInt32BE(i + 12);
    assert.equal(Math.floor(sekunden), FILM.sekunden, `${f.video} dauert ${sekunden.toFixed(2)} s`);
  }
});

// Seit der Film von Rand zu Rand geht (22.12.2026), laegen Lautstaerke und
// Vollbild unter dem Siegel mit den Bewertungen, das unten rechts schwebt.
test("das Siegel mit den Bewertungen gleitet hinter dem Film durch", () => {
  const css = readFileSync(path.join(SITE, "app", "globals.css"), "utf8");
  const siegel = readFileSync(path.join(SITE, "components", "BewertungsHinweis.tsx"), "utf8");
  const film = Number(/\n {2}\.kino \{[^}]*z-index: (\d+);/.exec(css)?.[1]);
  const oben = Number(/\bz-(\d+)\b/.exec(/className="(bewertung-schwebt[^"]*)"/.exec(siegel)?.[1] ?? "")?.[1]);
  const hinweis = Number(/\n {2}\.hinweis \{[^}]*z-index: (\d+);/.exec(css)?.[1]);
  assert.ok(film > oben, `Film auf Ebene ${film}, Siegel auf ${oben}`);
  assert.ok(film < hinweis, "der Hinweis zum ersten Besuch muss ueber dem Film liegen");
});

test("beide Titelbilder sind klein — der Browser laedt auch das des versteckten Formats", () => {
  // Gemessen in Chromium (18.10.2026): zwei <video poster>, eines davon mit
  // display:none, laden BEIDE Bilder. So entschieden, weil das Titelbild dann
  // auch ohne Skript dasteht; dafuer bleiben beide zusammen unter 80 KB.
  assert.equal((KOMPONENTE.match(/^\s*preload="none"\s*$/gm) ?? []).length, 2, "beide Videos brauchen preload=\"none\" — sonst laedt jeder Besuch den Film an");
  assert.equal((KOMPONENTE.match(/^\s*poster=\{/gm) ?? []).length, 2);
  const summe = FORMATE.reduce((s, f) => s + statSync(path.join(PUBLIC, f.titel)).size, 0);
  assert.ok(summe < 80 * 1024, `die zwei Titelbilder haben zusammen ${Math.round(summe / 1024)} KB`);
});

test("kein eigener Knopf, die Leiste des Browsers bleibt, der Film steht mittig", () => {
  // Fynn, 19.10.2026: „den button, video ansehen braucht es nicht“. Dann muss
  // die Leiste des Browsers von Anfang an sichtbar sein — sonst gibt es am
  // Laptop nichts zum Abspielen.
  assert.ok(!/<button\b/.test(KOMPONENTE), "Film.tsx hat wieder einen eigenen Knopf");
  assert.equal((KOMPONENTE.match(/^\s*controls\s*$/gm) ?? []).length, 2, "beide Videos brauchen controls");
  // Mittig (Fynn: „auf dem Handy nicht mittig“).
  assert.match(KOMPONENTE, /<figure className=\{\["mx-auto /, "der Film steht nicht mittig");
  // Unter dem Film steht nichts: "Der Film als Text" hat Fynn am 19.10.2026
  // herausgenommen, die Bildunterschrift („68 Sekunden, mit Ton …“) am
  // 20.10.2026 („nimm die ganze zeile raus“).
  assert.ok(!/<figcaption\b/.test(KOMPONENTE), "unter dem Film steht wieder eine Bildunterschrift");
  // Der Name des Videos ist das, was ein Vorleser hoert.
  assert.equal((KOMPONENTE.match(/aria-label=\{`\$\{name\}, (Hoch|Quer)format`\}/g) ?? []).length, 2, "ein Video hat keinen Namen");
});

/** Eine Seite mit dem Film: zwei Video-Attrappen, eine je Format. */
function filmSeite({ breit }) {
  const lage = { breit };
  let wechsel = null;
  const video = (name, sichtbarBreit) => ({
    name,
    controls: true,
    paused: true,
    played: { length: 0 },
    currentTime: 0,
    gestartet: 0,
    onclick: null,
    onplay: null,
    get offsetWidth() {
      return lage.breit === sichtbarBreit ? 600 : 0;
    },
    play() {
      this.gestartet++;
      this.paused = false;
      this.played = { length: 1 };
      if (this.onplay) this.onplay();
      return Promise.resolve();
    },
    pause() {
      this.paused = true;
    },
  });
  // Reihenfolge wie in Film.tsx: erst das Hochformat, dann das Querformat.
  const hoch = video("hoch", false);
  const quer = video("quer", true);
  const box = { querySelector: () => null, querySelectorAll: (s) => (s === "video" ? [hoch, quer] : []) };
  const speicher = { getItem: () => null, setItem() {}, removeItem() {} };
  const umgebung = {
    document: {
      referrer: "",
      documentElement: { getAttribute: () => null, classList: { add() {} } },
      querySelectorAll: (s) => (s === ".film" ? [box] : []),
      getElementById: () => null,
    },
    location: { search: "", pathname: "/", host: "sniixx.com" },
    localStorage: speicher,
    sessionStorage: speicher,
    URL,
    URLSearchParams,
    matchMedia: (q) => ({
      matches: false,
      addEventListener: (art, f) => {
        if (art === "change" && q === "(min-width: 768px)") wechsel = f;
      },
    }),
  };
  umgebung.window = umgebung;
  vm.runInNewContext(SKRIPT, umgebung);
  return {
    hoch,
    quer,
    sichtbar: () => (lage.breit ? quer : hoch),
    drehe(b) {
      lage.breit = b;
      assert.ok(wechsel, "bewegung.js hoert nicht auf den Wechsel bei 768 px");
      wechsel();
    },
  };
}

test("das Skript laesst die Leiste stehen, und ein Klick aufs Titelbild startet den Film — einmal", () => {
  for (const breit of [true, false]) {
    const s = filmSeite({ breit });
    const v = s.sichtbar();
    assert.deepEqual([s.hoch.controls, s.quer.controls], [true, true], "das Skript blendet die Leiste aus — ohne Knopf gibt es dann nichts zum Abspielen");
    v.onclick();
    assert.equal(v.gestartet, 1, `${breit ? "breit" : "schmal"}: der Klick aufs Titelbild startet nichts (so war es in Edge)`);
    // Danach gehoert jeder Klick der Leiste: wer dort anhaelt, darf nicht
    // sofort wieder Ton bekommen (der Klick auf die Leiste kommt auch am Video an).
    v.pause();
    v.onclick();
    assert.equal(v.gestartet, 1, "ein Klick nach dem Start (z. B. auf Pause in der Leiste) startet den Film wieder");
    assert.equal(v.paused, true);
  }
});

test("es laeuft nie zweimal Ton, und beim Drehen uebernimmt das andere Format die Stelle", () => {
  // Gemessen am 18.10.2026: Handy gedreht, das Hochformat lief versteckt weiter,
  // ein Tipp startete das Querformat dazu — zwei Tonspuren.
  const s = filmSeite({ breit: false });
  s.hoch.onclick();
  s.hoch.currentTime = 12;
  s.drehe(true);
  assert.equal(s.hoch.paused, true, "das versteckte Hochformat laeuft weiter");
  assert.equal(s.quer.paused, false, "das Querformat spielt nach dem Drehen nicht weiter");
  assert.equal(s.quer.currentTime, 12, "das Querformat faengt von vorn an statt bei 12 s");
  s.quer.play();
  s.hoch.play();
  assert.equal(s.quer.paused, true, "zwei Formate spielen gleichzeitig");

  const p = filmSeite({ breit: false });
  p.hoch.onclick();
  p.hoch.currentTime = 20;
  p.hoch.pause();
  p.drehe(true);
  assert.equal(p.quer.paused, true, "ein angehaltener Film startet beim Drehen von selbst");
  assert.equal(p.quer.currentTime, 20);

  // iPhone: ohne Fingertipp startet Safari ein Video mit Ton nicht (play() wird
  // abgelehnt, kein onplay). Dann muss das versteckte Format trotzdem schweigen.
  const i = filmSeite({ breit: false });
  i.hoch.onclick();
  i.hoch.currentTime = 7;
  i.quer.play = function () {
    this.gestartet++;
    return Promise.reject(new Error("NotAllowedError"));
  };
  i.drehe(true);
  assert.equal(i.hoch.paused, true, "Safari lehnt das Querformat ab, und das versteckte Hochformat spielt weiter");
  assert.equal(i.quer.currentTime, 7);

  const n = filmSeite({ breit: false });
  n.drehe(true);
  assert.equal(n.quer.gestartet + n.hoch.gestartet, 0, "Drehen vor dem Start startet den Film");
});

test("/film/ wird ein Jahr gecacht", () => {
  const vercel = JSON.parse(readFileSync(path.join(SITE, "vercel.json"), "utf8"));
  const regel = vercel.headers.find((h) => h.source.startsWith("/film/"));
  assert.ok(regel, "vercel.json hat keine Regel fuer /film/");
  const cc = regel.headers.find((h) => h.key === "Cache-Control")?.value ?? "";
  assert.match(cc, /max-age=31536000/);
  assert.match(cc, /immutable/);
});

test("im Export steht der Film genau einmal und wird nicht vorgeladen", { skip: ohneBau }, () => {
  const html = readFileSync(path.join(OUT, "index.html"), "utf8");
  assert.equal((html.match(/class="film /g) ?? []).length, 1, "der Film steht nicht genau einmal auf der Startseite");
  for (const f of FORMATE) assert.equal(html.split(f.video).length - 1, 1, `${f.video} nicht genau einmal im HTML`);
  assert.equal((html.match(/<video[^>]*preload="none"/g) ?? []).length, 2, "im Export laedt ein Video vor");
  assert.ok(!/<link[^>]+\.mp4/.test(html), "der Film wird vorgeladen");
});
