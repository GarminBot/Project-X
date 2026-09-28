// Die Aufnahmen fuer das Video: hochaufgeloest (Handy DPR 3, Desktop DPR 2), dunkel,
// ganze Seite. Das Video schneidet daraus selbst zu (src/szenen).
//   node aufnahme.cjs [filter]
const { chromium } = require("C:/Users/fynnz/.claude/skills/playwright-skill/node_modules/playwright");
const sharp = require("C:/Users/fynnz/dev/aicoach/launchvideo/web/node_modules/sharp");
const fs = require("fs");
const path = require("path");

const APP = "http://localhost:3017";
const VERSATZ = Number(fs.readFileSync(path.join(__dirname, "versatz.txt"), "utf8"));
const OUT = path.join(__dirname, "..", "public", "screens");
fs.mkdirSync(OUT, { recursive: true });

const JOBS = [
  { name: "dash-handy", url: "/", geraet: "handy" },
  { name: "plan-handy", url: "/plan", geraet: "handy" },
  { name: "coach-handy", url: "/coach", geraet: "handy" },
  { name: "ernaehrung-handy", url: "/ernaehrung", geraet: "handy" },
  { name: "verbindungen-handy", url: "/verbindungen", geraet: "handy" },
  { name: "plan-desktop", url: "/plan", geraet: "desktop" },
  { name: "analytics-desktop", url: "/analytics", geraet: "desktop" },
  { name: "dash-desktop", url: "/", geraet: "desktop" },
];
const GERAETE = {
  handy: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, isMobile: false, hasTouch: false },
};
const filter = process.argv[2];

(async () => {
  const b = await chromium.launch();
  for (const j of JOBS) {
    if (filter && !j.name.includes(filter)) continue;
    const ctx = await b.newContext({ ...GERAETE[j.geraet], colorScheme: "dark", locale: "de-CH", timezoneId: "Europe/Zurich" });
    await ctx.clock.setFixedTime(new Date(Date.now() + VERSATZ));
    const p = await ctx.newPage();
    const fehler = [];
    p.on("pageerror", (e) => fehler.push(String(e).split("\n")[0]));
    p.on("console", (m) => { if (m.type() === "error") fehler.push("console: " + m.text().slice(0, 160)); });
    await p.goto(APP + j.url, { waitUntil: "networkidle", timeout: 180000 });
    await p.waitForTimeout(1000);
    await p.evaluate(async () => {
      await document.fonts.ready;
      document.querySelectorAll("nextjs-portal").forEach((el) => el.remove());
      const st = document.createElement("style");
      st.textContent = "::-webkit-scrollbar{display:none} html{scrollbar-width:none} *{caret-color:transparent!important}";
      document.head.appendChild(st);
      for (let y = 0; y < document.documentElement.scrollHeight; y += 700) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); }
      window.scrollTo(0, 0);
      for (const an of document.getAnimations()) { try { an.finish(); } catch { try { an.pause(); } catch {} } }
    });
    await p.waitForTimeout(600);
    const buf = await p.screenshot({ fullPage: true });
    const datei = path.join(OUT, j.name + ".png");
    const info = await sharp(buf).png({ compressionLevel: 9 }).toFile(datei);
    // Die Lage der Anker (in CSS-px), damit die Szenen nicht mit geratenen Pixeln schneiden.
    const anker = await p.evaluate(() => {
      const r = {};
      const nimm = (k, el) => { if (el) { const b = el.getBoundingClientRect(); r[k] = { x: Math.round(b.left + scrollX), y: Math.round(b.top + scrollY), w: Math.round(b.width), h: Math.round(b.height) }; } };
      nimm("h1", document.querySelector("h1"));
      document.querySelectorAll("h2, h3, section[aria-labelledby], section[aria-label]").forEach((el, i) => nimm((el.id || el.getAttribute("aria-label") || el.textContent.trim().slice(0, 40)) + "#" + i, el));
      return r;
    });
    fs.writeFileSync(path.join(OUT, j.name + ".anker.json"), JSON.stringify(anker, null, 1));
    console.log(`ok ${j.name} ${info.width}x${info.height} ${Math.round(info.size / 1024)} KB ${fehler.length ? "FEHLER: " + fehler.join(" | ") : ""}`);
    await ctx.close();
  }
  await b.close();
})();
