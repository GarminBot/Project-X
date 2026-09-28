// Ausschnitt einer Sichtung als kleines JPG zum Ansehen: node zeige.cjs datei.png y0 hoehe [breite]
const sharp = require("C:/Users/fynnz/dev/aicoach/launchvideo/web/node_modules/sharp");
const [datei, y0, h, w] = process.argv.slice(2);
(async () => {
  const m = await sharp(datei).metadata();
  const top = Math.min(Number(y0), m.height - 1), hh = Math.min(Number(h), m.height - top);
  await sharp(datei).extract({ left: 0, top, width: m.width, height: hh }).resize({ width: Number(w || 700) }).jpeg({ quality: 82 }).toFile(process.argv[6] || "C:/Users/fynnz/AppData/Local/Temp/claude/C--Users-fynnz-OneDrive-Dokumente-AI-Coach/be07c04a-df8a-495b-a812-f6581c91a6b8/scratchpad/blick.jpg");
  console.log(m.width + "x" + m.height);
})();
