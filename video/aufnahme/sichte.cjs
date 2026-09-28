// Sichtung: jede Seite des Testkontos als ganze Seite, Handy und Desktop, dunkel.
//   node sichte.cjs [pfad-filter]
// Die Browseruhr steht auf demselben Zeitpunkt wie der App-Server (versatz.txt).
const { chromium } = require("C:/Users/fynnz/.claude/skills/playwright-skill/node_modules/playwright");
const fs = require("fs");
const path = require("path");

const APP = "http://localhost:3017";
const VERSATZ = Number(fs.readFileSync(path.join(__dirname, "versatz.txt"), "utf8"));
const OUT = path.join(__dirname, "sichtung");
fs.mkdirSync(OUT, { recursive: true });

const SEITEN = ["/", "/plan", "/coach", "/analytics", "/ernaehrung", "/verbindungen", "/profil", "/freunde", "/runclubs"];
const GERAETE = [
  { name: "handy", viewport: { width: 390, height: 844 }, scale: 2, mobile: true },
  { name: "desktop", viewport: { width: 1440, height: 900 }, scale: 1, mobile: false },
];
const filter = process.argv[2];

(async () => {
  const b = await chromium.launch();
  for (const g of GERAETE) {
    const ctx = await b.newContext({
      viewport: g.viewport, deviceScaleFactor: g.scale, isMobile: g.mobile, hasTouch: g.mobile,
      colorScheme: "dark", locale: "de-CH", timezoneId: "Europe/Zurich",
    });
    await ctx.clock.setFixedTime(new Date(Date.now() + VERSATZ));
    const p = await ctx.newPage();
    const fehler = [];
    p.on("pageerror", (e) => fehler.push(String(e).split("\n")[0]));
    for (const s of SEITEN) {
      if (filter && !s.includes(filter)) continue;
      const t0 = Date.now();
      try {
        await p.goto(APP + s, { waitUntil: "networkidle", timeout: 180000 });
        await p.waitForTimeout(800);
        await p.evaluate(async () => {
          await document.fonts.ready;
          document.querySelectorAll("nextjs-portal").forEach((el) => el.remove());
          for (const an of document.getAnimations()) { try { an.finish(); } catch { try { an.pause(); } catch {} } }
        });
        const datei = path.join(OUT, `${g.name}${s === "/" ? "-start" : s.replace(/\//g, "-")}.png`);
        await p.screenshot({ path: datei, fullPage: true });
        const h = await p.evaluate(() => document.documentElement.scrollHeight);
        console.log(`ok ${g.name} ${s} -> ${p.url()} h=${h} ${Date.now() - t0}ms`);
      } catch (e) {
        console.log(`FEHLER ${g.name} ${s}: ${String(e).split("\n")[0]}`);
      }
    }
    if (fehler.length) console.log("Seitenfehler:", fehler);
    await ctx.close();
  }
  await b.close();
})();
