// Kontaktbogen: node blatt.cjs aus.jpg breite hoehe datei:y0:h ...
const sharp = require("C:/Users/fynnz/dev/aicoach/launchvideo/web/node_modules/sharp");
const [aus, W, H, ...teile] = process.argv.slice(2);
(async () => {
  const w = Number(W), h = Number(H);
  const kacheln = [];
  for (let i = 0; i < teile.length; i++) {
    const [f, y0, hh] = teile[i].split(":");
    const m = await sharp(f).metadata();
    const top = Math.min(Number(y0), m.height - 2);
    const ex = Math.min(Number(hh), m.height - top);
    const buf = await sharp(f).extract({ left: 0, top, width: m.width, height: ex }).resize({ width: w, height: h, fit: "contain", position: "top", background: "#333" }).toBuffer();
    kacheln.push({ input: buf, left: i * (w + 8), top: 0 });
  }
  await sharp({ create: { width: teile.length * (w + 8), height: h, channels: 3, background: "#555" } }).composite(kacheln).jpeg({ quality: 80 }).toFile(aus);
  console.log("ok");
})();
