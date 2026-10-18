// Die Fotos der Menschen hinter Sniixx (seit 18.10.2026): aus den Originalen
// unter roh/ die Ausschnitte aus team.json, je Breite als AVIF und WebP nach
// public/team/<name>-<variante>-<breite>.(avif|webp), dazu das Manifest
// lib/teamFotos.ts (Breiten und Seitenverhaeltnis je Variante).
//
//   node werkzeug/team/verarbeite.cjs
//
// Nie hochgerechnet: eine Breite ueber der des Ausschnitts bricht ab, statt
// ein weiches Bild zu liefern. Und ohne withMetadata() schreibt sharp keine
// Metadaten mit — kein EXIF, kein Aufnahmeort im ausgelieferten Bild
// (tests/team.test.mjs prueft jede Datei).
const fs = require("node:fs");
const path = require("node:path");
const sharp = require("sharp");

const HIER = __dirname;
const SITE = path.join(HIER, "..", "..");
const ZIEL = path.join(SITE, "public", "team");
const { fotos } = JSON.parse(fs.readFileSync(path.join(HIER, "team.json"), "utf8"));

(async () => {
  fs.rmSync(ZIEL, { recursive: true, force: true });
  fs.mkdirSync(ZIEL, { recursive: true });
  const manifest = {};
  for (const f of fotos) {
    const roh = path.join(HIER, "roh", f.roh);
    const meta = await sharp(roh).metadata();
    manifest[f.name] = { alt: f.alt };
    for (const [art, v] of Object.entries(f.varianten)) {
      const [x, y, b, h] = v.box;
      if (x < 0 || y < 0 || x + b > meta.width || y + h > meta.height) throw new Error(`${f.name} ${art}: Ausschnitt ${v.box} liegt ausserhalb von ${meta.width}x${meta.height}`);
      for (const breite of v.breiten) {
        if (breite > b) throw new Error(`${f.name} ${art}: ${breite} px waere hochgerechnet (Ausschnitt nur ${b} px breit)`);
        const hoehe = Math.round((breite * h) / b);
        const name = `${f.name}-${art}-${breite}`;
        const basis = sharp(roh).rotate().extract({ left: x, top: y, width: b, height: h }).resize(breite, hoehe);
        // Gesichter vertragen weniger Kompression als Landschaft: AVIF 60 statt
        // der 52 der Unsplash-Fotos; Beton im Hintergrund kostet viel, dort 55.
        const q = v.qualitaet || 60;
        await basis.clone().avif({ quality: q, effort: 5, chromaSubsampling: "4:2:0" }).toFile(path.join(ZIEL, `${name}.avif`));
        await basis.clone().webp({ quality: Math.min(90, q + 22) }).toFile(path.join(ZIEL, `${name}.webp`));
        const kb = (e) => Math.round(fs.statSync(path.join(ZIEL, `${name}.${e}`)).size / 1024);
        console.log(`${name}: ${breite}x${hoehe}  avif ${kb("avif")} KB  webp ${kb("webp")} KB`);
      }
      manifest[f.name][art] = { breiten: v.breiten, seiten: Math.round((b / h) * 1000) / 1000 };
    }
  }
  const fmt = (v) => `{ breiten: [${v.breiten.join(", ")}], seiten: ${v.seiten} }`;
  const zeilen = Object.entries(manifest).map(([n, m]) => `  ${n}: { alt: ${JSON.stringify(m.alt)}, quadrat: ${fmt(m.quadrat)}, gross: ${fmt(m.gross)} },`);
  const ts = [
    "// ERZEUGT von werkzeug/team/verarbeite.cjs aus werkzeug/team/team.json — nicht von Hand aendern.",
    "// Je Person die Varianten unter public/team/<name>-<variante>-<breite>.(avif|webp):",
    "// quadrat (Karte, Impressum) und gross (Hochformat auf /ueber). seiten = Breite/Hoehe.",
    "export type TeamVariante = { breiten: number[]; seiten: number };",
    "export type TeamFotoEintrag = { alt: string; quadrat: TeamVariante; gross: TeamVariante };",
    "",
    "export const TEAM_FOTOS: Record<string, TeamFotoEintrag> = {",
    ...zeilen,
    "};",
    "",
  ].join("\n");
  fs.writeFileSync(path.join(SITE, "lib", "teamFotos.ts"), ts);
  console.log("lib/teamFotos.ts geschrieben");
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
