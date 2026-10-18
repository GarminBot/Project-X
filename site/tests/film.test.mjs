// Der Film auf der Startseite (lib/film.ts, components/Film.tsx), seit dem
// 18.10.2026. Was hier faellt, haette ein Besucher gemerkt: ein Film, der
// erst nach dem ganzen Download anfaengt, Signalrot in Orange, zwei Tonspuren
// nach dem Drehen des Handys, eine alte Fassung aus dem Cache — oder ein Film,
// der etwas anderes sagt als die Website.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { FILM } from "../lib/film.ts";
import { ZAHLEN } from "../lib/zahlen.ts";
import { trenneKopf } from "../lib/kopf.ts";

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
  const geraete = trenneKopf(readFileSync(path.join(SITE, "content", "start", "geraete.md"), "utf8")).kopf.im_einsatz.split(" · ");
  assert.deepEqual([...FILM.eingebrannt.geraete], geraete, "die Geraete im Film sind nicht die, die die Startseite „im Einsatz“ nennt — Film neu rendern (video/src/cues.ts)");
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

test("beide Titelbilder sind klein — der Browser laedt auch das des versteckten Formats", () => {
  // Gemessen in Chromium (18.10.2026): zwei <video poster>, eines davon mit
  // display:none, laden BEIDE Bilder. So entschieden, weil das Titelbild dann
  // auch ohne Skript dasteht; dafuer bleiben beide zusammen unter 80 KB.
  assert.equal((KOMPONENTE.match(/^\s*preload="none"\s*$/gm) ?? []).length, 2, "beide Videos brauchen preload=\"none\" — sonst laedt jeder Besuch den Film an");
  assert.equal((KOMPONENTE.match(/^\s*poster=\{/gm) ?? []).length, 2);
  const summe = FORMATE.reduce((s, f) => s + statSync(path.join(PUBLIC, f.titel)).size, 0);
  assert.ok(summe < 80 * 1024, `die zwei Titelbilder haben zusammen ${Math.round(summe / 1024)} KB`);
});

test("der Knopf ist leise und ohne Skript versteckt; der Film steht auch als Text da", () => {
  // Signalrot bleibt dem einen Weg ins Konto (Knopf.tsx, CLAUDE.md).
  assert.ok(!/knopf-voll|akzent-flaeche|bg-brand/.test(KOMPONENTE), "der Filmknopf ist Signalrot — er fuehrt nicht ins Konto");
  assert.match(KOMPONENTE, /<button type="button"[^>]*\shidden>/, "der Filmknopf steht nicht versteckt im HTML");
  // Alles, was der Film sagt, steht nur als Tafel im Bild — fuer Vorleser als Text.
  assert.match(KOMPONENTE, /<details[\s\S]*Der Film als Text[\s\S]*<Markdown text=\{text\}/);
  const text = trenneKopf(readFileSync(path.join(SITE, "content", "start", "film.md"), "utf8")).text;
  assert.ok((text.match(/^\d+\. /gm) ?? []).length >= 12, "der Film als Text hat weniger als 12 Abschnitte");
  for (const g of FILM.eingebrannt.geraete) assert.ok(text.includes(g), `der Film als Text nennt ${g} nicht`);
});

/** Eine Seite mit dem Film: zwei Video-Attrappen, eine je Format, und der Knopf. */
function filmSeite({ breit }) {
  const lage = { breit };
  let wechsel = null;
  const knopf = { hidden: true, onclick: null };
  const umgebung = {};
  const video = (name, sichtbarBreit) => ({
    name,
    controls: true,
    paused: true,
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
      if (this.onplay) this.onplay();
      return Promise.resolve();
    },
    pause() {
      this.paused = true;
    },
    focus() {
      umgebung.document.activeElement = this;
    },
  });
  // Reihenfolge wie in Film.tsx: erst das Hochformat, dann das Querformat.
  const hoch = video("hoch", false);
  const quer = video("quer", true);
  const box = { querySelector: (s) => (s === "button" ? knopf : null), querySelectorAll: (s) => (s === "video" ? [hoch, quer] : []) };
  const speicher = { getItem: () => null, setItem() {}, removeItem() {} };
  Object.assign(umgebung, {
    document: {
      referrer: "",
      activeElement: null,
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
  });
  umgebung.window = umgebung;
  vm.runInNewContext(SKRIPT, umgebung);
  return {
    knopf,
    hoch,
    quer,
    umgebung,
    drehe(b) {
      lage.breit = b;
      assert.ok(wechsel, "bewegung.js hoert nicht auf den Wechsel bei 768 px");
      wechsel();
    },
  };
}

test("der Knopf startet nur das sichtbare Format und raeumt danach auf", () => {
  for (const breit of [true, false]) {
    const s = filmSeite({ breit });
    assert.equal(s.knopf.hidden, false, "der Knopf erscheint nicht");
    assert.deepEqual([s.hoch.controls, s.quer.controls], [false, false], "bis zum Start gehoert die Leiste ausgeblendet");
    s.knopf.onclick();
    const [an, aus] = breit ? [s.quer, s.hoch] : [s.hoch, s.quer];
    assert.equal(an.gestartet, 1, `${breit ? "breit" : "schmal"}: das sichtbare Format startet nicht`);
    assert.equal(aus.gestartet, 0, `${breit ? "breit" : "schmal"}: das versteckte Format startet mit`);
    assert.equal(an.controls, true, "nach dem Start fehlt die Leiste");
    assert.equal(s.knopf.hidden, true, "der Knopf bleibt nach dem Start stehen");
  }
});

test("ein Klick aufs Titelbild startet den Film, der Fokus geht nicht verloren", () => {
  const s = filmSeite({ breit: true });
  s.quer.onclick();
  assert.equal(s.quer.gestartet, 1, "der Klick aufs Titelbild startet nichts (so war es in Edge)");
  const t = filmSeite({ breit: true });
  t.umgebung.document.activeElement = t.knopf;
  t.knopf.onclick();
  assert.equal(t.umgebung.document.activeElement, t.quer, "nach Enter auf dem Knopf liegt der Fokus nicht auf dem Video");
});

test("es laeuft nie zweimal Ton, und beim Drehen uebernimmt das andere Format die Stelle", () => {
  // Gemessen am 18.10.2026: Handy gedreht, das Hochformat lief versteckt weiter,
  // ein Tipp startete das Querformat dazu — zwei Tonspuren.
  const s = filmSeite({ breit: false });
  s.knopf.onclick();
  s.hoch.currentTime = 12;
  s.drehe(true);
  assert.equal(s.hoch.paused, true, "das versteckte Hochformat laeuft weiter");
  assert.equal(s.quer.paused, false, "das Querformat spielt nach dem Drehen nicht weiter");
  assert.equal(s.quer.currentTime, 12, "das Querformat faengt von vorn an statt bei 12 s");
  assert.equal(s.quer.controls, true);
  s.quer.play();
  s.hoch.play();
  assert.equal(s.quer.paused, true, "zwei Formate spielen gleichzeitig");

  const p = filmSeite({ breit: false });
  p.knopf.onclick();
  p.hoch.currentTime = 20;
  p.hoch.pause();
  p.drehe(true);
  assert.equal(p.quer.paused, true, "ein angehaltener Film startet beim Drehen von selbst");
  assert.equal(p.quer.currentTime, 20);
  assert.equal(p.quer.controls, true, "nach dem Drehen fehlt die Leiste");

  // iPhone: ohne Fingertipp startet Safari ein Video mit Ton nicht (play() wird
  // abgelehnt, kein onplay). Dann muss das versteckte Format trotzdem schweigen.
  const i = filmSeite({ breit: false });
  i.knopf.onclick();
  i.hoch.currentTime = 7;
  i.quer.play = function () {
    this.gestartet++;
    return Promise.reject(new Error("NotAllowedError"));
  };
  i.drehe(true);
  assert.equal(i.hoch.paused, true, "Safari lehnt das Querformat ab, und das versteckte Hochformat spielt weiter");
  assert.equal(i.quer.currentTime, 7);
  assert.equal(i.quer.controls, true, "ohne Leiste kann man nach der Ablehnung nicht von Hand starten");

  const n = filmSeite({ breit: false });
  n.drehe(true);
  assert.equal(n.quer.gestartet + n.hoch.gestartet, 0, "Drehen vor dem Start startet den Film");
  assert.equal(n.knopf.hidden, false);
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
  assert.ok(html.includes("Der Film als Text"), "der Film als Text fehlt im Export");
});
