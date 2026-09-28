// Die Fotos fuer das Video: dieselben Unsplash-Originale wie auf der Website
// (site/public/fotos/QUELLEN.md), aus dem Roh-Ordner des Foto-Werkzeugs.
const sharp = require("C:/Users/fynnz/dev/aicoach/launchvideo/web/node_modules/sharp");
const path = require("path");
const ROH = process.env.FOTOS_ROH || path.join(require("os").tmpdir(), "sniixx-fotos-roh");
const F = {
  bruecke: "uq2E2V4LhCY", zug: "fSJmzixS1Z8", laufen: "XGAT-0KpnkU", rad: "rmYiwuuQ7NY",
  mtb: "Nvvmuwm5hUw", triathlon: "1qHcXlmMdtw", hyrox: "qsYRwpM-S58", fitness: "st6wsr25wOI",
  fussball: "i8XiabUW3mw", motocross: "6XRB4ULpt40", langlauf: "08lyoyhqxnE",
  zuerich: "7mkBkcnrxnc", nebel: "EcHGbi8Lakc", rennen: "f7ewIFSg96Y",
};
(async () => {
  for (const [name, id] of Object.entries(F)) {
    const i = await sharp(path.join(ROH, id + ".jpg")).rotate().resize({ width: 2400, withoutEnlargement: true }).jpeg({ quality: 88, mozjpeg: true }).toFile(path.join(__dirname, "..", "public", "fotos", name + ".jpg"));
    console.log(name, i.width + "x" + i.height, Math.round(i.size / 1024) + " KB");
  }
})();
