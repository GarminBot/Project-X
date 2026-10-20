// Laedt die gewaehlten Fotos in voller Aufloesung (einmalig nach roh/) und
// schreibt sie in den Groessen, die die Seite braucht, als AVIF und WebP nach
// site/public/fotos/. Erzeugt dazu site/lib/fotos.ts (Manifest mit Massen,
// Bildfokus und Quelle) und site/public/fotos/QUELLEN.md (die Fotografinnen
// und Fotografen; die Unsplash-Lizenz verlangt keine Nennung, aber wer ein
// Bild geschenkt bekommt, sagt danke).
//
// Aufruf (in diesem Ordner): node verarbeite.cjs fotos.json [--nur-manifest]
//   --nur-manifest  erzeugt fehlende Dateien und schreibt Manifest und QUELLEN.md,
//                   laesst vorhandene Bilder stehen. Ein Foto, dessen Dateien alle
//                   schon da sind, braucht dann kein Original: wer ein Foto tauscht,
//                   loescht dessen Dateien und laesst nur dieses neu erzeugen.
// Ein eigenes Foto statt eines Stockfotos: die Originaldatei als <unsplash-kennung>.jpg
// in den Roh-Ordner legen (FOTOS_ROH oder das Temp-Verzeichnis) und den Eintrag in
// fotos.json anpassen (fotograf, alt, ort) - die Seite kennt nur den Namen.
//
// Seit Oktober 2026 prueft unsplash.com jeden Aufruf mit Anubis, der
// Download-Endpunkt antwortet aus Node mit 401. Dann das Original von Hand in
// den Roh-Ordner legen: im Browser auf unsplash.com
// fetch("/photos/<kennung>/download?force=true&w=2400") — das zaehlt den
// Download, und `r.url` nennt die Adresse auf images.unsplash.com, die man
// direkt laden kann.
//
// `ort` ist der Aufnahmeort, wie ihn die Fotoseite auf Unsplash nennt
// (location), gekuerzt auf Ort und Kanton. Seit dem 26.09.2026 ist jedes Foto
// mit Menschen in der Schweiz aufgenommen — ausser den Kacheln der Sportarten
// (sport-*): die duerfen seit dem 20.10.2026 aus dem Ausland sein (Entscheid
// Fynn), heissen dann "<Ort>, <Land>", und ohne Ort auf der Fotoseite "ohne
// Ortsangabe". Steht auf Unsplash nur das Land Schweiz, heisst er "Schweiz" —
// nie ein geratener Ort. tests/fotos.test.mjs prueft die Form.
//
// `qualitaet` (AVIF, 1-100, Vorgabe 52) nur fuer Fotos mit viel feinem Muster
// (Laub, Fels, Wasser): dort frisst die Textur das Budget, und unter dem
// Schleier sieht niemand den Unterschied. WebP folgt im selben Abstand.
const fs = require("fs");
const path = require("path");
// sharp aus den Abhaengigkeiten der App: die Website selbst braucht es nicht,
// und ein zweites node_modules nur fuer ein Werkzeug waere Ballast.
const sharp = require(path.join(__dirname, "..", "..", "..", "web", "node_modules", "sharp"));

const HIER = __dirname;
const SITE = path.join(HIER, "..", "..");
// Die Originale liegen ausserhalb des Repos (gross, und nur zum Neu-Erzeugen noetig).
const ROH = process.env.FOTOS_ROH || path.join(require("os").tmpdir(), "sniixx-fotos-roh");
const ZIEL = path.join(SITE, "public", "fotos");
const liste = JSON.parse(fs.readFileSync(process.argv[2] || path.join(HIER, "fotos.json"), "utf8"));
const nurManifest = process.argv.includes("--nur-manifest");

fs.mkdirSync(ROH, { recursive: true });
fs.mkdirSync(ZIEL, { recursive: true });

async function hole(f) {
  // Nach der Unsplash-Kennung benannt, nicht nach dem Zielnamen: hero und
  // hero-hoch sind dasselbe Foto in zwei Beschnitten, einmal geladen.
  const roh = path.join(ROH, `${f.unsplash}.jpg`);
  if (fs.existsSync(roh) && fs.statSync(roh).size > 50_000) return roh;
  // Der offizielle Download-Endpunkt: zaehlt den Download fuer die Urheberin
  // und liefert die Originaldatei (ueber eine Weiterleitung auf die CDN).
  const url = `https://unsplash.com/photos/${f.unsplash}/download?force=true&w=2400`;
  const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" }, redirect: "follow" });
  if (r.status === 401) throw new Error(`${f.name}: HTTP 401 von ${url} — Unsplash prueft mit Anubis; Original von Hand nach ${roh} legen (siehe Kopf dieser Datei)`);
  if (!r.ok) throw new Error(`${f.name}: HTTP ${r.status} von ${url}`);
  fs.writeFileSync(roh, Buffer.from(await r.arrayBuffer()));
  return roh;
}

/** Bildfokus "x% y%" -> sharp-Position fuer den Beschnitt. */
function fokusZuPosition(fokus) {
  const [x, y] = (fokus || "50% 50%").split(" ").map((v) => parseFloat(v));
  const h = x < 34 ? "left" : x > 66 ? "right" : "";
  const v = y < 34 ? "top" : y > 66 ? "bottom" : "";
  const p = [v, h].filter(Boolean).join(" ");
  return p || "centre";
}

/**
 * Wann jedes Foto geladen wurde, aus der bisherigen QUELLEN.md: ein Foto, das
 * bleibt (gleicher Name, gleiche Kennung), behaelt sein Datum. Sonst stuende
 * nach jedem Lauf bei allen Fotos das heutige Datum, auch bei denen, die
 * niemand neu geladen hat.
 */
function bisherigeLadedaten() {
  const datei = path.join(ZIEL, "QUELLEN.md");
  if (!fs.existsSync(datei)) return {};
  const daten = {};
  for (const t of fs.readFileSync(datei, "utf8").matchAll(/^- `([a-z0-9-]+)`: .* https:\/\/unsplash\.com\/photos\/(\S+) \(Unsplash-Lizenz, geladen am (\d{4}-\d{2}-\d{2})\)$/gm)) {
    daten[t[1]] = { unsplash: t[2], datum: t[3] };
  }
  return daten;
}

(async () => {
  const manifest = {};
  const quellen = [];
  const geladen = bisherigeLadedaten();
  const heute = new Date().toISOString().slice(0, 10);
  for (const f of liste) {
    const seiten = f.seiten || (f.hoch ? 4 / 5 : 3 / 2); // Seitenverhaeltnis Breite/Hoehe
    if (!f.ort) throw new Error(`${f.name}: kein Aufnahmeort (ort) — steht auf der Fotoseite unter location`);
    const eintrag = { breiten: f.breiten, seiten: Math.round(seiten * 1000) / 1000, fokus: f.fokus || "50% 50%", alt: f.alt, fotograf: f.fotograf, ort: f.ort, unsplash: f.unsplash };
    const datum = geladen[f.name]?.unsplash === f.unsplash ? geladen[f.name].datum : heute;
    const zeile = `- \`${f.name}\`: ${f.fotograf} auf Unsplash, ${f.ort}, https://unsplash.com/photos/${f.unsplash} (Unsplash-Lizenz, geladen am ${datum})`;
    const alleDa = f.breiten.every((b) => ["avif", "webp"].every((typ) => fs.existsSync(path.join(ZIEL, `${f.name}-${b}.${typ}`))));
    if (nurManifest && alleDa) {
      // Nichts neu zu erzeugen — also auch kein Original noetig.
      console.log(`${f.name}: unveraendert`);
      manifest[f.name] = eintrag;
      quellen.push(zeile);
      continue;
    }
    const roh = await hole(f);
    const meta = await sharp(roh).metadata();
    const qAvif = f.qualitaet || 52;
    const qWebp = Math.min(90, qAvif + 22);
    for (const b of f.breiten) {
      const h = Math.round(b / seiten);
      const basis = sharp(roh).rotate().resize(b, h, { fit: "cover", position: fokusZuPosition(f.fokus) });
      const avif = path.join(ZIEL, `${f.name}-${b}.avif`);
      const webp = path.join(ZIEL, `${f.name}-${b}.webp`);
      // 4:2:0 statt der Vorgabe 4:4:4: rund 10 % kleiner, und halbe Farbaufloesung
      // sieht man bei Fotos nicht (bei Screenshots mit roter Schrift schon —
      // die laufen ueber ein anderes Werkzeug).
      if (!nurManifest || !fs.existsSync(avif)) await basis.clone().avif({ quality: qAvif, effort: 5, chromaSubsampling: "4:2:0" }).toFile(avif);
      if (!nurManifest || !fs.existsSync(webp)) await basis.clone().webp({ quality: qWebp }).toFile(webp);
      const kb = (p) => Math.round(fs.statSync(p).size / 1024);
      console.log(`${f.name}-${b}: ${b}x${h}  avif ${kb(avif)} KB  webp ${kb(webp)} KB  (roh ${meta.width}x${meta.height})`);
    }
    manifest[f.name] = eintrag;
    quellen.push(zeile);
  }

  const ts = [
    "/**",
    " * Die Fotos unter public/fotos mit Massen, Bildfokus und Bildtext - ERZEUGT",
    " * vom Foto-Werkzeug (werkzeug/fotos/verarbeite.cjs, Liste in fotos.json),",
    " * nicht von Hand gepflegt. Jedes Foto liegt in den genannten",
    " * Breiten als <name>-<breite>.avif und .webp vor; tests/fotos.test.mjs haelt",
    " * Manifest und Dateien zusammen. Die Quellen stehen in public/fotos/QUELLEN.md.",
    " *",
    " * `seiten` ist Breite geteilt durch Hoehe, `fokus` der Bildpunkt, der beim",
    " * Beschnitt erhalten bleibt (object-position).",
    " */",
    "export const FOTOS = {",
    ...Object.entries(manifest).map(
      ([n, e]) => `  "${n}": { breiten: [${e.breiten.join(", ")}] as const, seiten: ${e.seiten}, fokus: "${e.fokus}", alt: ${JSON.stringify(e.alt)}, fotograf: ${JSON.stringify(e.fotograf)}, ort: ${JSON.stringify(e.ort)}, unsplash: "${e.unsplash}" },`,
    ),
    "} as const;",
    "",
    "export type FotoName = keyof typeof FOTOS;",
    "",
  ].join("\n");
  fs.writeFileSync(path.join(SITE, "lib", "fotos.ts"), ts, "utf8");

  fs.writeFileSync(
    path.join(ZIEL, "QUELLEN.md"),
    [
      "# Woher die Fotos kommen",
      "",
      "Alle Fotos stammen von Unsplash und stehen unter der Unsplash-Lizenz (frei fuer",
      "kommerzielle Nutzung, keine Namensnennung verlangt). Wir nennen die Namen trotzdem.",
      "Der Ort hinter dem Namen steht so auf der Fotoseite (location); steht dort nur das",
      "Land Schweiz, heisst er \"Schweiz\", steht dort keiner, \"ohne Ortsangabe\". Alle Fotos",
      "sind in der Schweiz aufgenommen, ausser einigen Kacheln der Sportarten (sport-*,",
      "seit dem 20.10.2026).",
      "Ein eigenes Foto ersetzt ein Stockfoto, indem man es unter demselben Namen in",
      "das Werkzeug gibt - die Seite kennt nur den Namen.",
      "",
      ...quellen,
      "",
    ].join("\n"),
    "utf8",
  );
  console.log(`\n${Object.keys(manifest).length} Fotos -> ${ZIEL}, Manifest -> lib/fotos.ts`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
