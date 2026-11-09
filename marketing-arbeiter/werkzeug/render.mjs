#!/usr/bin/env node
// HTML → PNG in genau den Massen der App: hoch 1080×1350 (Instagram),
// quadrat 1080×1080 (Meta-Anzeige). Die App nimmt nur diese Masse an.
//
//   node werkzeug/render.mjs <folie.html> <hoch|quadrat> [ausgabe.png] [--beitrag=<name>] [--folie=<n>]
//
// JEDES FOTO NUR EINMAL (Fynn, 09.11.2026): Steht auf der Folie ein Foto,
// braucht es --beitrag (der Beitrag, in den die Folie kommt) und --folie
// (ihre Nummer, sonst der Dateiname). Ist das Foto schon in einem anderen
// Beitrag oder auf einer anderen Folie verwendet, entsteht KEIN PNG
// (Exit-Code 2) und die Ausgabe nennt, wo es steht und was noch frei ist. Ist
// es frei, traegt render.mjs es fuer diesen Beitrag ins Register ein
// (werkzeug/fotoSperre.mjs; werkzeug/fotos.mjs liste | freigeben). Ein Bild
// unter 300 px oder mit data-kein-foto (Symbol, Logo) ist kein Foto, eine
// App-Ansicht auch nicht.
//
// Danach steht hier, was du vor dem Hochladen pruefen musst — jede Zeile
// mit WARNUNG beheben, bevor du hochlaedst:
// - ob Schibsted Grotesk wirklich geladen ist (sonst sieht die Folie anders aus),
// - ob etwas ueber den Rand laeuft (ausser absichtlich randlosen Bildern:
//   .vollbild-bild oder data-randlos — Text ueber dem Rand ist nie Absicht),
// - ob ein Bild die Folie deckt (Vollbild-Stil: das groesste Bild mindestens
//   85 % der Folie; reine Farbflaechen-Folien markieren das mit
//   data-ohne-bild auf .folie). Ein Foto, das oben steht und unten in
//   .verlauf-unten auslaeuft, zaehlt ganz — nachgemessen im Bild: endet es mit
//   einer harten Kante, zaehlt es nicht,
// - wie stark jedes Bild vergroessert ist (ueber 1.5-fach wird es weich;
//   App-Ansichten mit .scharf bis 1.8-fach, Fotos nie),
// - ob eine App-Ansicht gross genug steht (ihr Haupttext etwa 24 px — der
//   Mindestmassstab steht je Ansicht unten in APP_MINDESTMASSSTAB),
// - ob neben einer App-Ansicht „App-Ansicht aus dem Demo-Konto“ steht und
//   ob die Wortmarke auf der Folie ist,
// - ob Text unter 36 px steht (ausser .demo-hinweis und der Wortmarke),
// - welcher Text im Bild steht — genau der gehoert in titel/text des
//   Vorschlags, nur den liest Marke & Recht.
//
// Playwright kommt aus SX_PLAYWRIGHT (Pfad zu einem node_modules-Ordner) oder
// aus der globalen Installation (Setup-Skript der Umgebung: npm install -g).

import { execSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { bibliotheksName, dHashe, gesperrtText, heute, keinFotoFreiText, ladeRegister, leseDatei, MIN_BREITE, pruefeFotos, quelleVon, raeumePlatz, reserviere, sha256, speichereRegister, typVon } from "./fotoSperre.mjs";

const MASSE = { hoch: { width: 1080, height: 1350 }, quadrat: { width: 1080, height: 1080 } };

// Die Grenzen der Pruefungen — die Handbuecher (ANWEISUNG.md, rollen/designer.md)
// nennen dieselben Zahlen.
const GRENZEN = {
  flaeche: 0.85, // so viel der Folie deckt das groesste Bild mindestens
  massstab: 1.5, // so weit darf ein Bild hochgerechnet werden
  massstabScharf: 1.8, // nur App-Ansicht als .ausschnitt.scharf (Oberflaeche, nachgeschaerft) — nie ein Foto
  schrift: 36, // kleinste Schriftgroesse in px (ausser .demo-hinweis und Wortmarke)
  // Auslauf eines Fotos in .verlauf-unten: voll Russ hoechstens so weit unter
  // dem Bildende, und der Verlauf mindestens so lang (sonst ist er eine Kante).
  auslaufNach: 20,
  auslaufLaenge: 150,
  // Mittlere Abweichung (0–255 je Kanal) zweier Pixelzeilen 4 px ueber und
  // unter dem Bildende — darueber ist dort eine harte Kante zu sehen.
  kante: 8,
};

// Mindestmassstab je App-Ansicht (Name ohne -hell/-dunkel, wie unter
// https://sniixx.com/bilder/), damit ihr Haupttext (Kartentitel, Chat-Text)
// auf der Folie etwa 24 px hat: 24 / Haupttext in der Datei. Gemessen am
// 11.10.2026: die Chats und die Handy-Ansicht haben schon in der Datei 26–30 px
// (also nie verkleinern, 1×), die Desktop-Ansichten 15–17 px. Eine neue
// Ansicht gehoert hier hinein (ein Test vergleicht mit site/public/bilder/);
// bis dahin gilt APP_MINDESTMASSSTAB_SONST.
const APP_MINDESTMASSSTAB = {
  "analyse-heute": 1.5,
  "analyse-last": 1.5,
  "chat-planaenderung": 1,
  "chat-zahl": 1,
  "coach-chat": 1,
  "dashboard-handy": 1,
  "dashboard-zahlen": 1.5,
  "einrichten-zeit": 1.5,
  "ernaehrung-heute": 1.5,
  "kalender-freigaben": 1.4,
  "plan-saison": 1.5,
  "plan-woche": 1.6,
  "profil-zyklus": 1.5,
  "verbindungen": 1.5,
};
const APP_MINDESTMASSSTAB_SONST = 1.5;

function stopp(text, code = 1) {
  process.stderr.write(`${text}\n`);
  process.exit(code);
}

function ladePlaywright() {
  const orte = [process.env.SX_PLAYWRIGHT, (() => {
    try {
      return execSync("npm root -g", { encoding: "utf8" }).trim();
    } catch {
      return null;
    }
  })()].filter(Boolean);
  for (const ort of orte) {
    try {
      return createRequire(join(ort, "noop.js"))("playwright");
    } catch {
      // naechster Ort
    }
  }
  stopp("Playwright fehlt. In der Cloud installiert es das Setup-Skript der Umgebung (setup.sh); lokal SX_PLAYWRIGHT=<pfad zu node_modules> setzen.");
}

const argumente = process.argv.slice(2);
const schalter = (n) => argumente.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3)?.trim() || null;
const [html, format = "hoch", ausgabe] = argumente.filter((a) => !a.startsWith("--"));
const beitrag = schalter("beitrag");
if (!html || !existsSync(html)) stopp(`HTML-Datei fehlt: ${html ?? "(keine)"}`);
if (!MASSE[format]) stopp("Format: hoch oder quadrat.");
const ziel = resolve(ausgabe ?? html.replace(/\.html?$/i, "") + ".png");

const { chromium } = ladePlaywright();
const browser = await chromium.launch();
try {
  const seite = await browser.newPage({ viewport: MASSE[format], deviceScaleFactor: 1 });
  // Die Bytes jedes geladenen Bilds — fuer die Foto-Sperre (SHA-256, dHash).
  // Dateien (file:) liest sie selbst von der Platte.
  const geladen = new Map();
  seite.on("response", (a) => {
    if (a.request().resourceType() === "image" && /^https?:/.test(a.url())) geladen.set(a.url(), a.body().catch(() => null));
  });
  await seite.goto(pathToFileURL(resolve(html)).href, { waitUntil: "networkidle", timeout: 60_000 });
  await seite.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; }))));
  });
  const befund = await seite.evaluate(async ({ width: W, height: H, grenzen, appMin, appMinSonst, minBreite }) => {
    // NICHT document.fonts.check(): das meldet true, wenn gar keine passende
    // Schrift im Satz liegt (Spezifikation) — also genau dann, wenn
    // signalrot.css fehlt oder fonts.googleapis.com gesperrt ist.
    // Der Browser laedt nur die Schnitte, die auf der Folie vorkommen — also:
    // mindestens einer geladen, und die Folie benutzt die Schrift auch.
    const geladen = [...document.fonts].filter((f) => f.family.replace(/["']/g, "") === "Schibsted Grotesk" && f.status === "loaded");
    const benutzt = getComputedStyle(document.body).fontFamily.includes("Schibsted Grotesk");
    const schrift = geladen.length > 0 && benutzt;

    const sichtbar = (e) => !e.checkVisibility || e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    const eigenerText = (e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());

    // ── Ueber den Rand ────────────────────────────────────────────────────
    // Absichtlich randlos: .vollbild-bild oder data-randlos (am Element oder
    // einem Vorfahren, nicht an .folie selbst) — ausser es traegt eigenen
    // Text: Text, der ueber den Rand laeuft, ist immer abgeschnitten.
    const randlos = (e) => {
      const a = e.closest(".vollbild-bild, [data-randlos]");
      return !!a && !a.matches(".folie, body, html") && !eigenerText(e);
    };
    const ueber = [...document.querySelectorAll("body *")]
      .filter((e) => {
        if (randlos(e)) return false;
        const r = e.getBoundingClientRect();
        return r.width > 0 && (r.right > W + 1 || r.bottom > H + 1 || r.left < -1 || r.top < -1);
      })
      .map((e) => {
        const klasse = typeof e.className === "string" ? e.className : (e.className?.baseVal ?? "");
        return `${e.tagName.toLowerCase()}${klasse ? "." + klasse.split(" ")[0] : ""}`;
      })
      .slice(0, 6);
    const kaputt = [...document.images].filter((i) => !i.naturalWidth).map((i) => i.src.slice(0, 80));

    // ── Bilder: Massstab und Flaeche ─────────────────────────────────────
    // Massstab = gezeichnete Groesse / Groesse der Datei (beim Ausschnitt:
    // des ausgeschnittenen Rechtecks). Ueber 1 wird hochgerechnet und weich.
    // Beruecksichtigt object-fit, object-view-box (.ausschnitt) und
    // background-size.
    const wert = (s, dim) => {
      let summe = 0;
      let vz = 1;
      for (const t of s.replace(/^calc\((.*)\)$/, "$1").trim().split(/\s+/)) {
        if (t === "+") vz = 1;
        else if (t === "-") vz = -1;
        else {
          const n = parseFloat(t);
          if (!Number.isNaN(n)) summe += vz * (t.endsWith("%") ? (n / 100) * dim : n);
          vz = 1;
        }
      }
      return summe;
    };
    const schnitt = (r) => {
      const l = Math.max(0, r.left);
      const t = Math.max(0, r.top);
      const rr = Math.min(W, r.right);
      const b = Math.min(H, r.bottom);
      return rr > l && b > t ? { left: l, top: t, right: rr, bottom: b } : null;
    };
    const flaeche = (r) => (r ? (r.right - r.left) * (r.bottom - r.top) : 0);
    const dateiname = (url) => decodeURIComponent(url.split("/").pop().split("?")[0].split("#")[0]);
    // App-Ansicht = Screenshot der App (https://sniixx.com/bilder/…-hell|-dunkel).
    // Alles andere ist ein Foto: nie ueber 1.5-fach, auch nicht mit .scharf.
    const appAnsicht = (url) => {
      const name = dateiname(url);
      const m = /^(.*)-(hell|dunkel)\.[a-z0-9]+$/i.exec(name);
      if (!m && !/\/bilder\/[^/]+$/.test(url.split("?")[0].split("#")[0])) return null;
      const basis = m ? m[1] : name.replace(/\.[a-z0-9]+$/i, "");
      return { basis, min: appMin[basis] ?? appMinSonst, bekannt: basis in appMin };
    };

    const bilder = [];
    for (const i of document.images) {
      if (!i.naturalWidth || !sichtbar(i)) continue;
      const r = i.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const cs = getComputedStyle(i);
      let [oben, rechts, unten, links] = [0, 0, 0, 0];
      const ovb = cs.objectViewBox || "none";
      if (ovb.startsWith("inset(")) {
        const t = ovb.slice(6, -1).replace(/\s+round\s.*$/, "").match(/calc\([^)]*\)|\S+/g) ?? [];
        const [a, b = a, c = a, d = b] = t;
        [oben, rechts, unten, links] = [wert(a, i.naturalHeight), wert(b, i.naturalWidth), wert(c, i.naturalHeight), wert(d, i.naturalWidth)];
      }
      const nw = i.naturalWidth - links - rechts;
      const nh = i.naturalHeight - oben - unten;
      const fx = r.width / nw;
      const fy = r.height / nh;
      const fit = cs.objectFit;
      const m = fit === "contain" || fit === "scale-down" ? Math.min(fx, fy) : fit === "none" ? 1 : Math.max(fx, fy);
      // Gezeichnete Flaeche: bei contain/none nur das Bild in der Box (mittig angenommen).
      let rect = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      if (fit === "contain" || fit === "scale-down" || fit === "none") {
        const w = Math.min(r.width, nw * m);
        const h = Math.min(r.height, nh * m);
        rect = { left: r.left + (r.width - w) / 2, top: r.top + (r.height - h) / 2, right: r.left + (r.width + w) / 2, bottom: r.top + (r.height + h) / 2 };
      }
      bilder.push({
        name: dateiname(i.currentSrc || i.src),
        url: i.currentSrc || i.src,
        nw: i.naturalWidth,
        keinFoto: !!i.closest("[data-kein-foto]"),
        m,
        rect: schnitt(rect),
        ausschnitt: i.classList.contains("ausschnitt"),
        scharf: i.classList.contains("scharf"),
        app: appAnsicht(i.currentSrc || i.src),
      });
    }

    // Hintergrundbilder (url(...)); Verlaeufe (…-gradient) sind kein Bild.
    const ebenen = (s) => {
      const teile = [];
      let tiefe = 0;
      let start = 0;
      for (let k = 0; k < s.length; k++) {
        if (s[k] === "(") tiefe++;
        else if (s[k] === ")") tiefe--;
        else if (s[k] === "," && tiefe === 0) {
          teile.push(s.slice(start, k).trim());
          start = k + 1;
        }
      }
      teile.push(s.slice(start).trim());
      return teile;
    };
    const laden = (url) =>
      new Promise((ok) => {
        const b = new Image();
        const fertig = () => ok(b.naturalWidth ? b : null);
        b.onload = fertig;
        b.onerror = fertig;
        setTimeout(fertig, 20_000);
        b.src = url;
      });
    for (const e of [document.documentElement, document.body, ...document.querySelectorAll("body *")]) {
      const cs = getComputedStyle(e);
      if (!cs.backgroundImage || cs.backgroundImage === "none" || !sichtbar(e)) continue;
      const r = e.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const lagen = ebenen(cs.backgroundImage);
      const groessen = ebenen(cs.backgroundSize);
      const wiederholen = ebenen(cs.backgroundRepeat);
      for (let k = 0; k < lagen.length; k++) {
        const lage = lagen[k];
        if (/gradient\(/.test(lage)) continue;
        const url = /url\((['"]?)(.*?)\1\)/.exec(lage)?.[2];
        if (!url) continue;
        const b = await laden(url);
        if (!b) {
          kaputt.push(`Hintergrund ${url.slice(0, 70)}`);
          continue;
        }
        const nw = b.naturalWidth;
        const nh = b.naturalHeight;
        const g = (groessen[k % groessen.length] || "auto").trim();
        let w = nw;
        let h = nh;
        if (g === "cover" || g === "contain") {
          const s = g === "cover" ? Math.max(r.width / nw, r.height / nh) : Math.min(r.width / nw, r.height / nh);
          [w, h] = [nw * s, nh * s];
        } else {
          const [gx = "auto", gy = "auto"] = g.split(/\s+/);
          const px = (v, dim) => (v === "auto" ? null : wert(v, dim));
          const bx = px(gx, r.width);
          const by = px(gy, r.height);
          if (bx != null && by != null) [w, h] = [bx, by];
          else if (bx != null) [w, h] = [bx, (bx / nw) * nh];
          else if (by != null) [w, h] = [(by / nh) * nw, by];
        }
        const m = Math.max(w / nw, h / nh);
        const kachel = !/^no-repeat/.test((wiederholen[k % wiederholen.length] || "repeat").trim());
        const rect = kachel || g === "cover" ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : { left: r.left, top: r.top, right: r.left + Math.min(w, r.width), bottom: r.top + Math.min(h, r.height) };
        // fuer die Messung der Bildkante: dieses Element traegt ein Bild
        e.setAttribute("data-sx-bild", "");
        bilder.push({ name: dateiname(url), url: new URL(url, document.baseURI).href, nw, keinFoto: !!e.closest("[data-kein-foto]"), m, rect: schnitt(rect), ausschnitt: false, scharf: false, app: appAnsicht(new URL(url, document.baseURI).href) });
      }
    }

    // Flaeche: wie viel der Folie deckt das groesste Bild?
    // - Ein Foto ueber die volle Breite AB DEM OBEREN RAND, das selbst
    //   mindestens die halbe Folie deckt und in .verlauf-unten zu Russ
    //   auslaeuft, reicht bis an den unteren Rand: die Schrift steht auf
    //   seinem Auslauf (vollbild-foto, vollbild-schluss). Ausgewertet werden
    //   --verlauf-von/-bis: voll Russ hoechstens auslaufNach px unter dem
    //   Bildende, der Verlauf mindestens auslaufLaenge px lang. Ob das Foto
    //   dort wirklich ohne Kante endet, misst render.mjs danach im Bild
    //   (kanten). Ein Foto unten bekommt nichts dazu: ein Verlauf nach unten
    //   blendet seine obere Kante nicht aus.
    // - Die App-Ausschnitte (.ausschnitt) zaehlen zusammen als EINE
    //   App-Ansicht. Eine dunkle App-Ansicht (…-dunkel) auf dunklem Grund geht
    //   nahtlos in Russ ueber; steht jeder Ausschnitt mindestens in seinem
    //   Mindestmassstab und die Ansicht ueber mindestens 70 % der Breite und
    //   40 % der Hoehe, deckt sie die Folie (vollbild-app).
    const voll = W * H;
    const kandidaten = [];
    const auslaufGruende = [];
    const verlaufUnten = [...document.querySelectorAll(".verlauf-unten")]
      .filter((v) => sichtbar(v))
      .map((v) => {
        const r = v.getBoundingClientRect();
        const cs = getComputedStyle(v);
        const lage = (n) => {
          const s = cs.getPropertyValue(n).trim();
          return s ? r.top + wert(s, r.height) : null;
        };
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, von: lage("--verlauf-von"), bis: lage("--verlauf-bis") };
      });
    for (const b of bilder.filter((x) => !x.ausschnitt && x.rect)) {
      const r = { ...b.rect };
      const ohne = flaeche(r);
      let mit = ohne;
      let kante = null;
      if (r.top <= 2 && r.left <= 2 && r.right >= W - 2 && ohne >= 0.5 * voll && r.bottom < H - 2) {
        const passend = verlaufUnten.filter((v) => v.left <= 2 && v.right >= W - 2 && v.top < r.bottom && v.bottom > r.bottom);
        const gut = passend.find((v) => v.von != null && v.bis != null && v.bis <= r.bottom + grenzen.auslaufNach && v.bis - v.von >= grenzen.auslaufLaenge);
        if (gut) {
          mit = flaeche({ ...r, bottom: Math.min(H, gut.bottom) });
          kante = Math.round(r.bottom);
        } else {
          const v = passend[0];
          auslaufGruende.push(
            !v
              ? `${b.name} endet bei ${Math.round(r.bottom)} px ohne .verlauf-unten`
              : `${b.name} endet bei ${Math.round(r.bottom)} px, .verlauf-unten ist dort nicht voll Russ (--verlauf-bis ${v.bis == null ? "fehlt" : `${Math.round(v.bis)} px`}, höchstens ${Math.round(r.bottom) + grenzen.auslaufNach} px; --verlauf-von ${v.von == null ? "fehlt" : `${Math.round(v.von)} px`}, mindestens ${grenzen.auslaufLaenge} px vor -bis)`,
          );
        }
      }
      kandidaten.push({ name: b.name, ohne, mit, kante });
    }
    const aus = bilder.filter((x) => x.ausschnitt && x.rect);
    if (aus.length) {
      const rahmen = {
        left: Math.min(...aus.map((x) => x.rect.left)),
        top: Math.min(...aus.map((x) => x.rect.top)),
        right: Math.max(...aus.map((x) => x.rect.right)),
        bottom: Math.max(...aus.map((x) => x.rect.bottom)),
      };
      const grund = (() => {
        for (const e of [document.querySelector(".folie"), document.body, document.documentElement]) {
          if (!e) continue;
          const f = getComputedStyle(e).backgroundColor.match(/[\d.]+/g)?.map(Number) ?? [];
          if (f.length >= 3 && (f[3] ?? 1) > 0.5) return (0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]) / 255;
        }
        return 1;
      })();
      const nahtlos = grund < 0.15 && aus.every((x) => /-dunkel\.[a-z0-9]+$/i.test(x.name));
      const gross = aus.every((x) => x.m >= (x.app ? x.app.min : 1) - 0.005) && rahmen.right - rahmen.left >= 0.7 * W && rahmen.bottom - rahmen.top >= 0.4 * H;
      const f = nahtlos && gross ? voll : flaeche(rahmen);
      kandidaten.push({ name: "App-Ansicht", ohne: f, mit: f, kante: null });
    }
    const ohneBild = !!document.querySelector(".folie")?.hasAttribute("data-ohne-bild");

    const gesehen = new Set();
    const massstab = [];
    for (const b of bilder) {
      const k = `${b.name} ${b.m.toFixed(2)}`;
      if (gesehen.has(k)) continue;
      gesehen.add(k);
      // .scharf hilft nur einer Oberflaeche (Kanten, Schrift) — ein Foto wird
      // davon nicht schaerfer, nur kantiger.
      massstab.push({ name: b.name, m: b.m, grenze: b.app && b.ausschnitt && b.scharf ? grenzen.massstabScharf : grenzen.massstab, app: b.app });
    }

    // ── Pflichten: Demo-Hinweis neben jeder App-Ansicht, Wortmarke ───────
    const aufFolie = (e) => {
      if (!sichtbar(e)) return false;
      return [...e.getClientRects()].some((r) => r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < W && r.top < H);
    };
    const appZuSehen = bilder.some((b) => b.app && b.rect);
    let demoHinweis = false;
    const suche = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = suche.nextNode(); n && !demoHinweis; n = suche.nextNode()) {
      if (!/App-Ansicht aus dem Demo-Konto/.test(n.textContent.replace(/\s+/g, " "))) continue;
      const e = n.parentElement;
      // lesbar soll er sein: .demo-hinweis hat 25 px
      if (!e || !sichtbar(e) || parseFloat(getComputedStyle(e).fontSize) < 18) continue;
      const bereich = document.createRange();
      bereich.selectNodeContents(n);
      demoHinweis = [...bereich.getClientRects()].some((r) => r.width > 0 && r.height > 0 && r.left >= -1 && r.top >= -1 && r.right <= W + 1 && r.bottom <= H + 1);
    }
    const wortmarke = [...document.querySelectorAll("svg.wortmarke, .marke")].some(aufFolie);

    // ── Schrift unter 36 px ──────────────────────────────────────────────
    // Gemessen wird die gezeichnete Groesse: font-size mal jede Skalierung
    // der Vorfahren (transform/scale), in SVG die Bildschirm-Matrix.
    const skala = (e) => {
      if (e instanceof SVGElement && e.getScreenCTM) {
        const c = e.getScreenCTM();
        return c ? Math.sqrt(Math.abs(c.a * c.d - c.b * c.c)) : 1;
      }
      let s = 1;
      for (let a = e; a; a = a.parentElement) {
        const cs = getComputedStyle(a);
        const t = cs.transform;
        if (t && t !== "none") {
          const z = t.slice(t.indexOf("(")).match(/-?[\d.]+(?:e-?\d+)?/g)?.map(Number) ?? [];
          if (t.startsWith("matrix3d(") && z.length >= 16) s *= Math.sqrt(Math.abs(z[0] * z[5] - z[1] * z[4]));
          else if (z.length >= 4) s *= Math.sqrt(Math.abs(z[0] * z[3] - z[1] * z[2]));
        }
        if (cs.scale && cs.scale !== "none") {
          const z = cs.scale.split(/\s+/).map(Number);
          s *= Math.sqrt(Math.abs(z[0] * (z[1] ?? z[0])));
        }
        if (cs.zoom && Number(cs.zoom) && Number(cs.zoom) !== 1) s *= Number(cs.zoom);
      }
      return s;
    };
    const klein = new Map();
    const lauf = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = lauf.nextNode(); n; n = lauf.nextNode()) {
      const t = n.textContent.replace(/\s+/g, " ").trim();
      if (!t) continue;
      const e = n.parentElement;
      if (!e || e.closest(".demo-hinweis, .wortmarke, .marke, script, style, noscript, template, title") || !sichtbar(e)) continue;
      const bereich = document.createRange();
      bereich.selectNodeContents(n);
      if (![...bereich.getClientRects()].some((r) => r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < W && r.top < H)) continue;
      const px = parseFloat(getComputedStyle(e).fontSize) * skala(e);
      if (px >= grenzen.schrift - 0.5) continue;
      const alt = klein.get(e);
      klein.set(e, { px, text: alt ? `${alt.text} ${t}` : t });
    }
    const kleineSchrift = [...klein.values()].map((k) => `${Math.round(k.px)} px «${k.text.length > 40 ? `${k.text.slice(0, 40).trimEnd()}…` : k.text}»`);

    // Fotos fuer die Sperre: jedes Rasterbild ab minBreite, das keine App-Ansicht ist.
    // Ausgenommen ist nur eine BEKANNTE App-Ansicht (ihr Name steht in
    // APP_MINDESTMASSSTAB): ein Foto in einem Ordner «bilder/» oder mit
    // «-dunkel» im Namen ist trotzdem ein Foto.
    const fotos = [...new Set(bilder.filter((b) => !(b.app && b.app.bekannt) && !b.keinFoto && b.nw >= minBreite && !/^data:image\/svg|\.svg(?:[?#]|$)/i.test(b.url)).map((b) => b.url))];

    return {
      fotos,
      schrift,
      ueber,
      kaputt,
      massstab,
      kandidaten,
      auslaufGruende,
      ohneBild,
      appZuSehen,
      demoHinweis,
      wortmarke,
      kleineSchrift,
      text: document.body.innerText.replace(/\n{3,}/g, "\n\n").trim(),
    };
  }, { ...MASSE[format], grenzen: GRENZEN, appMin: APP_MINDESTMASSSTAB, appMinSonst: APP_MINDESTMASSSTAB_SONST, minBreite: MIN_BREITE });

  // ── Jedes Foto nur einmal ───────────────────────────────────────────────
  // VOR dem Screenshot: ein gesperrtes Foto ergibt gar kein PNG, das man
  // hochladen koennte.
  let fotoZeile = null;
  const folie = schalter("folie") ?? basename(html).replace(/\.html?$/i, "");
  if (!befund.fotos.length && beitrag) {
    // Die Folie hat kein Foto (mehr): was hier geplant stand, wird frei.
    try {
      const register = ladeRegister();
      const frei = raeumePlatz(register, { beitrag, folie });
      if (frei.length) {
        speichereRegister(register);
        fotoZeile = `Fotos: keines auf dieser Folie — wieder frei: ${frei.join(", ")} (vorher für ${beitrag}, Folie ${folie}).`;
      }
    } catch {
      // ohne Register gibt es nichts freizugeben
    }
  }
  if (befund.fotos.length) {
    let register;
    try {
      register = ladeRegister();
    } catch (err) {
      stopp(err.message);
    }
    const bilder = [];
    for (const url of befund.fotos) {
      let bytes = null;
      try {
        bytes = url.startsWith("file:") ? leseDatei(url) : await geladen.get(url);
      } catch {
        bytes = null;
      }
      bilder.push({ url, bytes, typ: typVon(url) });
    }
    const mitBytes = bilder.filter((b) => b.bytes);
    const hashes = mitBytes.length ? await dHashe(seite, mitBytes) : [];
    const fotos = bilder.map((b) => {
      const k = mitBytes.indexOf(b);
      return { url: b.url, datei: b.url, quelle: quelleVon(b.url), ident: { bibliothek: bibliotheksName(b.url, register), sha256: b.bytes ? sha256(b.bytes) : null, dhash: k >= 0 ? hashes[k] : null } };
    });
    const unerkannt = fotos.filter((f) => !f.ident.bibliothek && !f.ident.sha256);
    if (unerkannt.length) stopp(`Foto nicht lesbar, die Sperre kann es nicht prüfen: ${unerkannt.map((f) => f.url.slice(0, 90)).join(", ")}`);
    const namen = fotos.map((f) => f.ident.bibliothek ?? f.quelle).join(", ");
    if (!beitrag) {
      stopp(
        `Auf dieser Folie steht ein Foto (${namen}). Jedes Foto steht nur in EINEM Beitrag, auf EINER Folie: gib an, wohin die Folie kommt — --beitrag=<name> --folie=<nummer>. render.mjs prüft das Foto und trägt es für diesen Beitrag ein. ${keinFotoFreiText(register)}`,
        2,
      );
    }
    const p = pruefeFotos(register, fotos, { beitrag, folie });
    if (p.gesperrt.length) stopp(gesperrtText(register, p.gesperrt), 2);
    // Was hier vorher geplant stand und nicht mehr auf der Folie ist (Foto getauscht), wird frei.
    const frei = raeumePlatz(register, { beitrag, folie }, new Set(p.schonHier.map((x) => x.eintrag.id)));
    const eingetragen = [...p.neu, ...p.schonHier].map((x) => reserviere(register, x, { beitrag, folie, datum: heute() }).id);
    speichereRegister(register);
    fotoZeile = `Fotos: ${eingetragen.join(", ")} — eingetragen für ${beitrag}, Folie ${folie} (Register ${register.pfad}).${frei.filter((n) => !eingetragen.includes(n)).length ? ` Wieder frei: ${frei.filter((n) => !eingetragen.includes(n)).join(", ")}.` : ""} In einen Vorschlag der App gehören sie als fotos: ${JSON.stringify(eingetragen)}. ${keinFotoFreiText(register)}`;
  }

  await seite.screenshot({ path: ziel, clip: { x: 0, y: 0, ...MASSE[format] } });

  // ── Die Bildkante nachmessen ─────────────────────────────────────────────
  // Ein Foto, das oben steht und in .verlauf-unten auslaufen soll, zaehlt nur
  // ganz, wenn an seinem Ende keine Kante zu sehen ist — egal wie der Verlauf
  // gebaut ist (unsichtbar, hinter dem Foto, ueberschrieben). Gemessen ohne
  // Schrift, Wortmarke und App-Ausschnitte: nur Bilder und Verlaeufe.
  const kanten = [...new Set(befund.kandidaten.filter((k) => k.kante != null).map((k) => k.kante))];
  const hart = new Map();
  if (kanten.length) {
    const versteck = await seite.addStyleTag({
      content:
        "body * { visibility: hidden !important; } .folie, img:not(.ausschnitt), [data-sx-bild], .verlauf-unten, .verlauf-oben { visibility: visible !important; } * { color: transparent !important; text-shadow: none !important; }",
    });
    const puffer = await seite.screenshot({ clip: { x: 0, y: 0, ...MASSE[format] } });
    await versteck.evaluate((e) => e.remove());
    const abweichung = await seite.evaluate(
      async ({ daten, ys, W, H }) => {
        const b = new Image();
        b.src = daten;
        await b.decode();
        const c = document.createElement("canvas");
        c.width = W;
        c.height = H;
        const g = c.getContext("2d");
        g.drawImage(b, 0, 0);
        return ys.map((y) => {
          const o = g.getImageData(0, Math.max(0, y - 4), W, 1).data;
          const u = g.getImageData(0, Math.min(H - 1, y + 4), W, 1).data;
          let s = 0;
          for (let k = 0; k < o.length; k += 4) s += Math.abs(o[k] - u[k]) + Math.abs(o[k + 1] - u[k + 1]) + Math.abs(o[k + 2] - u[k + 2]);
          return s / (W * 3);
        });
      },
      { daten: `data:image/png;base64,${puffer.toString("base64")}`, ys: kanten, W: MASSE[format].width, H: MASSE[format].height },
    );
    kanten.forEach((y, k) => {
      if (abweichung[k] > GRENZEN.kante) hart.set(y, abweichung[k]);
    });
  }
  const deckt = befund.kandidaten.length ? Math.max(...befund.kandidaten.map((k) => (k.kante != null && !hart.has(k.kante) ? k.mit : k.ohne))) / (MASSE[format].width * MASSE[format].height) : 0;

  console.log(`PNG: ${ziel} (${MASSE[format].width}×${MASSE[format].height})`);
  if (fotoZeile) console.log(fotoZeile);
  console.log(befund.schrift ? "Schrift: Schibsted Grotesk geladen." : "WARNUNG: Schibsted Grotesk ist NICHT geladen — die Folie sieht anders aus als gedacht. design/signalrot.css einbinden und Netz zu fonts.googleapis.com prüfen.");
  if (befund.ueber.length) console.log(`WARNUNG: über den Rand: ${befund.ueber.join(", ")}. Absichtlich randlose Bilder mit .vollbild-bild oder data-randlos markieren; Text gehört ganz auf die Folie.`);
  if (befund.kaputt.length) console.log(`WARNUNG: Bild nicht geladen: ${befund.kaputt.join(", ")}`);
  const prozent = Math.round(deckt * 100);
  console.log(befund.ohneBild ? "Fläche: Folie ohne Bild (data-ohne-bild)." : `Fläche: das grösste Bild deckt ${prozent} % der Folie.`);
  if (!befund.ohneBild && deckt < GRENZEN.flaeche) {
    const gruende = [
      ...befund.auslaufGruende,
      ...[...hart].map(([y, a]) => `harte Kante bei ${y} px (Abweichung ${a.toFixed(0)}): dort läuft das Foto nicht in Russ aus — .verlauf-unten liegt hinter dem Foto, ist überschrieben oder durchsichtig`),
    ];
    console.log(
      `WARNUNG: Das grösste Bild deckt nur ${prozent} % der Folie — Vollbild-Stil: Bild oder App-Ansicht randlos über die ganze Folie.${gruende.length ? ` Gefunden: ${gruende.join("; ")}.` : ""} Ein Foto über die volle Breite ab dem OBEREN Rand legen (mindestens die halbe Folie) und in .verlauf-unten (nach dem Foto im HTML) zu Russ auslaufen lassen: --verlauf-bis höchstens ${GRENZEN.auslaufNach} px unter dem Bildende, --verlauf-von mindestens ${GRENZEN.auslaufLaenge} px davor; eine App-Ansicht dunkel auf Russ, in ihrem Mindestmassstab und über 70 % der Breite und 40 % der Höhe (Vorlagen: design/beispiele/vollbild-*.html). Nur eine reine Farbfläche ohne Bild markierst du mit data-ohne-bild auf .folie.`,
    );
  }
  if (befund.massstab.length)
    console.log(`Bilder (Massstab gegenüber der Datei): ${befund.massstab.map((b) => `${b.name} ${b.m.toFixed(2)}×${b.app ? ` (App-Ansicht, mindestens ${b.app.min}×)` : ""}`).join(", ")}`);
  const weich = befund.massstab.filter((b) => Number(b.m.toFixed(2)) > b.grenze);
  if (weich.length)
    console.log(
      `WARNUNG: zu stark vergrössert, wirkt unscharf: ${weich.map((b) => `${b.name} ${b.m.toFixed(2)}× (höchstens ${b.grenze}×)`).join(", ")}. Höchstens ${GRENZEN.massstab}× über die Datei hinaus (nur App-Ansichten als .ausschnitt.scharf bis ${GRENZEN.massstabScharf}×, Fotos nie) — beim Foto die -2000-Fassung nehmen, bei der App-Ansicht einen kleineren Ausschnitt.`,
    );
  const zuKlein = befund.massstab.filter((b) => b.app && b.m < b.app.min - 0.005);
  if (zuKlein.length)
    console.log(
      `WARNUNG: App-Ansicht zu klein (Haupttext unter etwa 24 px, auf dem Handy nicht lesbar): ${zuKlein.map((b) => `${b.name} ${b.m.toFixed(2)}× (mindestens ${b.app.min}×)`).join(", ")}. Weniger zeigen und grösser — lieber drei Tage gross als sieben klein; über ${GRENZEN.massstab}× mit .scharf, höchstens ${GRENZEN.massstabScharf}×.`,
    );
  const unbekannt = [...new Set(befund.massstab.filter((b) => b.app && !b.app.bekannt).map((b) => b.app.basis))];
  if (unbekannt.length) console.log(`Hinweis: für ${unbekannt.join(", ")} ist kein Mindestmassstab hinterlegt — es gilt ${APP_MINDESTMASSSTAB_SONST}×.`);
  if (befund.appZuSehen && !befund.demoHinweis)
    console.log(`WARNUNG: App-Ansicht ohne den Hinweis „App-Ansicht aus dem Demo-Konto“ — als <p class="demo-hinweis">App-Ansicht aus dem Demo-Konto</p> auf die Folie (Pflicht neben jeder App-Ansicht).`);
  if (!befund.wortmarke) console.log(`WARNUNG: keine Wortmarke auf der Folie — das <svg class="wortmarke" …> aus einer Vorlage kopieren (Pflicht auf jeder Folie).`);
  if (befund.kleineSchrift.length)
    console.log(
      `WARNUNG: Schrift unter ${GRENZEN.schrift} px (auf dem Handy kaum lesbar): ${befund.kleineSchrift.slice(0, 6).join(", ")}${befund.kleineSchrift.length > 6 ? ` und ${befund.kleineSchrift.length - 6} weitere` : ""}. Grösser setzen oder streichen — nur .demo-hinweis und die Wortmarke dürfen kleiner sein.`,
    );
  console.log(`Text im Bild (gehört so in titel/text des Vorschlags):\n${befund.text || "(kein Text)"}`);
  console.log("Sieh dir das PNG jetzt an (Read), bevor du es hochlädst.");
} finally {
  await browser.close();
}
