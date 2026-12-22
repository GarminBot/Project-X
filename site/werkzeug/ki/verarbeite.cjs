// Die mit KI erzeugten Bilder der Website: Original -> Retusche -> AVIF und
// WebP in den Breiten, die die Seite braucht. Erzeugt dazu lib/kiBilder.ts.
//
// Getrennt von werkzeug/fotos, weil es keine Fotos sind: dort nennt jedes Bild
// Fotograf, Ort und Unsplash-Adresse, und tests/fotos.test.mjs besteht darauf.
// Ein erzeugtes Bild hat nichts davon — es unter die Fotos zu mischen hiesse,
// einen Aufnahmeort zu erfinden.
//
// Regeln (tests/kiBilder.test.mjs): nur erfundene Erwachsene, keine fremden
// Marken. Vor dem Einbau jedes Bild in voller Aufloesung ansehen: die Modelle
// malen gern ein halbes Markenzeichen auf Schuhe, Shorts und Uhren. Was
// auffaellt, steht mit Grund als `retusche` in ki.json.
//
// Die Originale (rund 5 MB je Bild) liegen ausserhalb des Repos, benannt nach
// `name`: KI_ROH oder <temp>/sniixx-ki-roh/<name>.png. `job` ist die Kennung
// bei Higgsfield, dort laesst sich jedes Original wieder laden.
//
// `aus` baut ein Bild aus dem Original eines anderen: fuer den Hero am Handy
// steht die Person oben im Hochformat, darunter laeuft das Bild in den `grund`
// aus (`leinwand`), damit der Titel auf einer ruhigen Flaeche steht. Beide
// Haelften des Heros bekommen dieselben Masse, sonst passen sie am Schnitt
// nicht aufeinander. `guete` senkt die AVIF-Qualitaet, wo Regen teuer ist.
//
// Aufruf: node werkzeug/ki/verarbeite.cjs
const fs = require("fs");
const path = require("path");
const sharp = require(path.join(__dirname, "..", "..", "..", "web", "node_modules", "sharp"));

const SITE = path.join(__dirname, "..", "..");
const ROH = process.env.KI_ROH || path.join(require("os").tmpdir(), "sniixx-ki-roh");
const ZIEL = path.join(SITE, "public", "ki");
const liste = JSON.parse(fs.readFileSync(path.join(__dirname, "ki.json"), "utf8"));

/** Weiche dunkle Flecken, gedreht wie die Stelle, die sie zudecken. */
function flecken(retusche, breite, hoehe) {
  const teile = retusche.map(
    (r) =>
      `<g transform="rotate(${r.winkel || 0} ${r.x} ${r.y})"><ellipse cx="${r.x}" cy="${r.y}" rx="${r.rx}" ry="${r.ry}" fill="rgb(${r.farbe.join(",")})" filter="url(#w)"/></g>`,
  );
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${breite}" height="${hoehe}"><defs><filter id="w" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="2.5"/></filter></defs>${teile.join("")}</svg>`,
  );
}

/** Die Person oben auf einer hohen Leinwand, nach unten in den Grund auslaufend. */
async function aufLeinwand(bild, l) {
  const { width, height } = await sharp(bild).metadata();
  const b = Math.round(width * l.massstab);
  const h = Math.round(height * l.massstab);
  const links = Math.round((b - l.breite) / 2);
  const ausschnitt = await sharp(bild)
    .resize({ width: b, height: h, fit: "fill" })
    .extract({ left: links, top: Math.max(0, -l.oben), width: l.breite, height: h - Math.max(0, -l.oben) })
    .png()
    .toBuffer();
  const unten = h - Math.max(0, -l.oben);
  const auslauf = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${l.breite}" height="${l.hoehe}"><defs><linearGradient id="a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${l.grund}" stop-opacity="0"/><stop offset="1" stop-color="${l.grund}"/></linearGradient></defs><rect y="${unten - l.auslauf}" width="${l.breite}" height="${l.auslauf}" fill="url(#a)"/><rect y="${unten - 1}" width="${l.breite}" height="${l.hoehe - unten + 1}" fill="${l.grund}"/></svg>`,
  );
  return sharp({ create: { width: l.breite, height: l.hoehe, channels: 3, background: l.grund } })
    .composite([{ input: ausschnitt, left: 0, top: Math.max(0, l.oben) }, { input: auslauf, left: 0, top: 0 }])
    .png()
    .toBuffer();
}

(async () => {
  fs.mkdirSync(ZIEL, { recursive: true });
  const zeilen = [];
  for (const eintrag of liste) {
    const quelle = eintrag.aus ? liste.find((e) => e.name === eintrag.aus) : eintrag;
    if (!quelle) throw new Error(`${eintrag.name}: ${eintrag.aus} steht nicht in ki.json`);
    // Bildtext, Job und Retusche gehoeren zum Original.
    const b = { ...eintrag, alt: quelle.alt, job: quelle.job, retusche: quelle.retusche };
    const roh = path.join(ROH, `${quelle.name}.png`);
    if (!fs.existsSync(roh)) throw new Error(`${roh} fehlt — Original des Jobs ${b.job} bei Higgsfield laden`);
    let { width, height } = await sharp(roh).metadata();
    // Erst retuschieren und festschreiben, dann verkleinern: sharp wendet
    // composite sonst nach resize an, und die Flecken saessen daneben.
    let bild = b.retusche ? await sharp(roh).composite([{ input: flecken(b.retusche, width, height) }]).png().toBuffer() : fs.readFileSync(roh);
    if (b.leinwand) {
      bild = await aufLeinwand(bild, b.leinwand);
      ({ breite: width, hoehe: height } = b.leinwand);
    }
    const kb = [];
    for (const w of b.breiten) {
      const klein = sharp(bild).resize({ width: w });
      const avif = path.join(ZIEL, `${b.name}-${w}.avif`);
      await klein.clone().avif({ quality: b.guete ?? 48, effort: 6 }).toFile(avif);
      await klein.clone().webp({ quality: 70 }).toFile(path.join(ZIEL, `${b.name}-${w}.webp`));
      kb.push(`${w}: ${Math.round(fs.statSync(avif).size / 1024)} KB`);
    }
    console.log(b.name, kb.join(", "));
    zeilen.push(`  "${b.name}": { breiten: [${b.breiten.join(", ")}] as const, seiten: ${(width / height).toFixed(4)}, fokus: "${b.fokus}", alt: ${JSON.stringify(b.alt)}, job: "${b.job}" },`);
  }
  fs.writeFileSync(
    path.join(SITE, "lib", "kiBilder.ts"),
    `/**
 * Die mit KI erzeugten Bilder unter public/ki - ERZEUGT von
 * werkzeug/ki/verarbeite.cjs (Liste in ki.json), nicht von Hand gepflegt.
 * Die Menschen darauf gibt es nicht; das sagen auch die Bildnachweise auf
 * /ueber. Kein Fotograf, kein Ort: deshalb nicht in lib/fotos.ts.
 *
 * \`job\` ist die Kennung bei Higgsfield, ueber die sich das Original laden laesst.
 */
export const KI_BILDER = {
${zeilen.join("\n")}
} as const;

export type KiBildName = keyof typeof KI_BILDER;
`,
  );
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
