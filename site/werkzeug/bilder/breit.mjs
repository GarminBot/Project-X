// Welches Element ragt bei einer Breite ueber den Viewport hinaus?
//   node breit.mjs <url> <breite>
import { chromium } from "playwright";
const [url, breite] = [process.argv[2], Number(process.argv[3] ?? 768)];
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: breite, height: 900 } });
await p.goto(url, { waitUntil: "networkidle" });
const r = await p.evaluate((w) => {
  const aus = [];
  for (const el of document.querySelectorAll("body *")) {
    const r = el.getBoundingClientRect();
    if (r.right > w + 1 && r.width > 0) {
      const cls = (el.getAttribute("class") ?? "").slice(0, 90);
      aus.push(`${el.tagName.toLowerCase()} right=${Math.round(r.right)} w=${Math.round(r.width)} [${cls}] "${(el.textContent ?? "").trim().slice(0, 40)}"`);
    }
  }
  return { scroll: document.documentElement.scrollWidth, aus: aus.slice(0, 25) };
}, breite);
console.log(`scrollWidth ${r.scroll} bei ${breite}px`);
for (const z of r.aus) console.log("  " + z);
await b.close();
