// Screenshot-Werkzeug fuer die Website-Bilder.
//   node shot.mjs <auftraege.json> [nur-Teilstring-von-out]
// Auftrag: { url, out, width, height?, scheme, scale?, warte?, js?,
//            full?                       ganze Seite (ohne clip)
//            selector?, hoch?            Element; hoch = Vorfahr-Tag (z.B. "section")
//            bereich?: { von, bis }      Text-Anker: Union der beiden Elemente
//            pad?, padX?, padY?          Rand um den Ausschnitt (CSS-px)
//            aspekt?                     Breite/Hoehe, am oberen Rand verankert
//            maxBreite?, qualitaet? }    Ausgabe: .webp ueber sharp, sonst .png
import { chromium } from "playwright";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { WEB } from "./pfade.mjs";

const require = createRequire(WEB + "/package.json");
const sharp = require("sharp");

const auftraege = JSON.parse(readFileSync(process.argv[2], "utf8"));
const nur = process.argv[3];
const b = await chromium.launch();
let ok = 0;
const fehler = [];

async function seitenBox(p, loc) {
  await loc.waitFor({ state: "visible", timeout: 30000 });
  await loc.scrollIntoViewIfNeeded();
  await p.waitForTimeout(120);
  const bb = await loc.boundingBox();
  const { sx, sy } = await p.evaluate(() => ({ sx: window.scrollX, sy: window.scrollY }));
  return { x: bb.x + sx, y: bb.y + sy, w: bb.width, h: bb.height };
}

for (const a of auftraege) {
  if (nur && !a.out.includes(nur)) continue;
  const ctx = await b.newContext({
    viewport: { width: a.width, height: a.height ?? Math.round(a.width * 0.75) },
    colorScheme: a.scheme ?? "light",
    deviceScaleFactor: a.scale ?? 2,
    locale: "de-CH",
    timezoneId: "Europe/Zurich",
  });
  // Zeitreise (zeitreise.cjs): die Browseruhr auf denselben Zeitpunkt wie der
  // App-Server — sonst zeigte die Live-Uhr im Bild das echte Datum neben dem
  // Demo-Tag. setFixedTime friert nur Date ein, Zeitgeber laufen weiter.
  const versatz = Number(process.env.ZEITREISE_MS) || 0;
  if (versatz) {
    const schonVerschoben = globalThis.__zeitreise?.versatz === versatz;
    await ctx.clock.setFixedTime(new Date(schonVerschoben ? Date.now() : Date.now() + versatz));
  }
  const p = await ctx.newPage();
  try {
    await p.goto(a.url, { waitUntil: "networkidle", timeout: 120000 });
    await p.evaluate(async () => {
      await document.fonts.ready;
      // Der Dev-Knopf von Next (unten links) gehoert in kein Bild.
      document.querySelectorAll("nextjs-portal").forEach((el) => el.remove());
      // Animationen an ihr ENDE springen, nicht entfernen: .rise startet bei
      // opacity 0. Endlose (Pulsieren) lassen sich nicht beenden — anhalten.
      for (const an of document.getAnimations()) {
        try { an.finish(); } catch { try { an.pause(); } catch {} }
      }
    });
    if (a.js) await p.evaluate(a.js);
    // Ganze Seite: einmal durchrollen, damit faule Bilder (loading="lazy")
    // geladen sind, bevor Playwright die Seite in einem Stueck fotografiert.
    if (a.full) {
      await p.evaluate(async () => {
        for (let y = 0; y < document.documentElement.scrollHeight; y += 600) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 50));
        }
        window.scrollTo(0, 0);
      });
      await p.waitForLoadState("networkidle");
    }
    await p.waitForTimeout(a.warte ?? 400);

    let clip = null;
    if (a.selector) {
      let loc = p.locator(a.selector).first();
      if (a.hoch) loc = loc.locator(`xpath=ancestor::${a.hoch}[1]`);
      clip = await seitenBox(p, loc);
    } else if (a.bereich) {
      const von = await seitenBox(p, p.getByText(a.bereich.von, { exact: false }).first());
      const bis = await seitenBox(p, p.getByText(a.bereich.bis, { exact: false }).first());
      const x0 = Math.min(von.x, bis.x), x1 = Math.max(von.x + von.w, bis.x + bis.w);
      const y0 = Math.min(von.y, bis.y), y1 = Math.max(von.y + von.h, bis.y + bis.h);
      clip = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }
    // spalte: die waagrechte Ausdehnung von einem anderen Element nehmen
    // (z.B. "main"), damit ein Anker-Ausschnitt nicht an der Breite des
    // schmaleren Ankers abschneidet.
    if (clip && a.spalte) {
      const s = await seitenBox(p, p.locator(a.spalte).first());
      clip = { x: s.x, y: clip.y, w: s.w, h: clip.h };
    }

    let buf;
    if (clip) {
      const padX = a.padX ?? a.pad ?? 0, padY = a.padY ?? a.pad ?? 0;
      clip = { x: clip.x - padX, y: clip.y - padY, w: clip.w + 2 * padX, h: clip.h + 2 * padY };
      if (a.aspekt) {
        const soll = clip.w / a.aspekt;
        if (a.anker === "mitte") clip.y -= (soll - clip.h) / 2;
        clip.h = soll;
      }
      const seite = await p.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }));
      clip.x = Math.max(0, clip.x);
      clip.y = Math.max(0, Math.min(clip.y, seite.h - clip.h));
      clip.w = Math.min(clip.w, seite.w - clip.x);
      buf = await p.screenshot({ fullPage: true, clip: { x: clip.x, y: clip.y, width: clip.w, height: clip.h } });
    } else {
      buf = await p.screenshot({ fullPage: !!a.full });
    }

    mkdirSync(path.dirname(a.out), { recursive: true });
    if (a.out.endsWith(".webp")) {
      let s = sharp(buf);
      if (a.maxBreite) s = s.resize({ width: a.maxBreite, withoutEnlargement: true });
      const info = await s.webp({ quality: a.qualitaet ?? 80, effort: 5 }).toFile(a.out);
      console.log(`ok  ${a.out}  ${info.width}x${info.height}  ${Math.round(info.size / 1024)} KB`);
    } else {
      writeFileSync(a.out, buf);
      console.log(`ok  ${a.out}`);
    }
    ok++;
  } catch (e) {
    fehler.push(`${a.out}: ${String(e).split("\n")[0]}`);
    console.log(`FEHLER ${a.out}: ${String(e).split("\n")[0]}`);
  }
  await ctx.close();
}
await b.close();
console.log(`${ok} geschrieben, ${fehler.length} Fehler`);
if (fehler.length) process.exitCode = 1;
