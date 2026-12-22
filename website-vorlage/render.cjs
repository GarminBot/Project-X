const { chromium } = require(process.argv[2] + "/playwright");
const path = require("path");
const D = __dirname;
const namen = (process.argv[3] || "monster-erweitert").split(",");
(async () => {
  const browser = await chromium.launch();
  for (const name of namen) {
    const url = "file:///" + path.join(D, name + ".html").replace(/\\/g, "/");
    for (const [art, opt] of [["desktop", { viewport: { width: 1440, height: 900 } }], ["handy", { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }]]) {
      const p = await browser.newPage(opt);
      await p.goto(url, { waitUntil: "networkidle" });
      await p.waitForSelector("body[data-fertig]");
      await p.waitForTimeout(300);
      await p.screenshot({ path: path.join(D, "png", `${name}-${art}-erst.png`) });
      await p.screenshot({ path: path.join(D, "png", `${name}-${art}-ganz.png`), fullPage: true });
      const m = await p.evaluate(() => ({ h: document.documentElement.scrollHeight, w: document.documentElement.scrollWidth, kaputt: [...document.images].filter(i => !i.naturalWidth).map(i => i.src.split("/").pop()) }));
      console.log(name, art, JSON.stringify(m));
      await p.close();
    }
  }
  await browser.close();
})();
