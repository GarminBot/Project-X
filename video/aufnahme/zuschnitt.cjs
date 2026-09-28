// Schneidet aus den ganzen Seiten (aufnahme/roh) die Bereiche, die das Video zeigt.
const sharp = require("C:/Users/fynnz/dev/aicoach/launchvideo/web/node_modules/sharp");
const path = require("path");
const ROH = path.join(__dirname, "roh"), OUT = path.join(__dirname, "..", "public", "screens");
const Z = [
  ["dash-handy", "dash-handy", 0, 4200],
  ["plan-handy", "plan-handy", 0, 4680],
  ["ernaehrung-handy", "ernaehrung-handy", 0, 3060],
  ["coach-handy", "coach-handy", 0, 2400],
  ["verbindungen-handy", "verbindungen-handy", 0, 3300],
  ["plan-desktop", "plan-desktop", 0, 2960],
  ["analytics-desktop", "analytics-top", 0, 1560],
  ["analytics-desktop", "analytics-last", 3160, 1420],
  ["analytics-desktop", "analytics-hrv", 14300, 1180],
  ["dash-desktop", "dash-desktop", 0, 2600],
];
(async () => {
  for (const [von, nach, y, h] of Z) {
    const m = await sharp(path.join(ROH, von + ".png")).metadata();
    const hh = Math.min(h, m.height - y);
    const i = await sharp(path.join(ROH, von + ".png")).extract({ left: 0, top: y, width: m.width, height: hh }).png({ compressionLevel: 9 }).toFile(path.join(OUT, nach + ".png"));
    console.log(nach, i.width + "x" + i.height, Math.round(i.size / 1024) + " KB");
  }
})();
