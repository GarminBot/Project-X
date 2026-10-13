// Die Wissensartikel (seit 13.10.2026): jeder hat ein Foto, und es liegt
// wirklich unter public/fotos. Die ersten zwei standen live ohne Bild und als
// schmale Spalte am linken Rand — der Inhaber: „das darf nicht passieren“.
//
// Geprueft wird die Regel selbst (lib/wissenBild.ts: genannt, sonst nach dem
// Thema, sonst der Hero), jede Datei unter content/wissen, und — nach dem
// Bauen — der Export: jede Artikelseite und jede Karte der Uebersicht traegt
// ihr Foto, die Seite die genannte App-Ansicht, und der Text steht in der
// Lesespalte in der Mitte.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { trenneKopf } from "../lib/kopf.ts";
import { ARTIKEL_APP_BILDER, ARTIKEL_FOTOS, artikelAppBild, artikelFoto } from "../lib/wissenBild.ts";

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const FOTOS = path.join(SITE, "public", "fotos");
const BILDER = path.join(SITE, "public", "bilder");
const WISSEN = path.join(SITE, "content", "wissen");
const OUT = path.join(SITE, "out");
const ohneBau = existsSync(path.join(OUT, "sitemap.xml")) ? false : "out/ fehlt — erst `npm run build`";

const fotoDa = (name) => readdirSync(FOTOS).some((f) => f.startsWith(`${name}-`) && /^\d+\.webp$/.test(f.slice(name.length + 1)));

function artikelDateien() {
  if (!existsSync(WISSEN)) return [];
  return readdirSync(WISSEN)
    .filter((f) => /^[a-z0-9]+(?:-[a-z0-9]+)*\.md$/.test(f))
    .map((f) => ({ slug: f.slice(0, -3), ...trenneKopf(readFileSync(path.join(WISSEN, f), "utf8")) }));
}

test("jedes Foto der Artikel-Liste liegt unter public/fotos, jede App-Ansicht hell und dunkel unter public/bilder", () => {
  assert.ok(ARTIKEL_FOTOS.length >= 10, "die Liste der Artikel-Fotos ist leer oder unvollstaendig");
  for (const n of ARTIKEL_FOTOS) assert.ok(fotoDa(n), `${n}: kein Foto unter public/fotos`);
  for (const [n, alt] of Object.entries(ARTIKEL_APP_BILDER)) {
    for (const t of ["hell", "dunkel"]) assert.ok(existsSync(path.join(BILDER, `${n}-${t}.webp`)), `${n}-${t}.webp fehlt`);
    assert.ok(alt.length > 20, `${n}: Bildtext zu kurz`);
  }
});

test("die Regel: das genannte Foto, sonst nach dem Thema, sonst der Hero — nie keines", () => {
  assert.equal(artikelFoto({ bild: "panorama", titel: "Marathon" }), "panorama", "ein genanntes Foto gilt");
  assert.equal(artikelFoto({ bild: " geraete " }), "geraete", "Leerzeichen um den Namen stoeren nicht");
  // Unbekannt oder leer: nach dem Thema.
  assert.equal(artikelFoto({ bild: "gibts-nicht", titel: "Halbmarathon-Trainingsplan" }), "sport-laufsport");
  assert.equal(artikelFoto({ bild: "hero-hoch", suchbegriff: "laufen" }), "sport-laufsport", "hero-hoch ist kein Motiv, sondern der Hero im Hochformat");
  assert.equal(artikelFoto({ suchbegriff: "Trainingszonen Laufen" }), "sport-laufsport");
  assert.equal(artikelFoto({ suchbegriff: "langlauf skating technik" }), "sport-langlauf", "Langlauf vor Lauf");
  assert.equal(artikelFoto({ titel: "Triathlon: Wechsel vom Rad zum Laufen" }), "sport-triathlon", "Triathlon vor Rad und Lauf");
  assert.equal(artikelFoto({ titel: "Hyrox Training in der Schweiz" }), "sport-hyrox");
  assert.equal(artikelFoto({ slug: "mtb-intervalle" }), "sport-mountainbike");
  assert.equal(artikelFoto({ titel: "Rennrad: FTP bestimmen" }), "sport-radsport");
  assert.equal(artikelFoto({ titel: "Velo im Winter" }), "sport-radsport");
  assert.equal(artikelFoto({ titel: "Fussball und Ausdauer" }), "sport-fussball");
  assert.equal(artikelFoto({ titel: "Krafttraining für Ausdauersportler" }), "sport-fitness");
  assert.equal(artikelFoto({ titel: "Motocross: Kondition für den Lauf" }), "sport-motocross");
  // „rad“ nur am Wortanfang: Grad und gerade sind kein Velo.
  assert.equal(artikelFoto({ titel: "Ein Grad zu warm, gerade richtig" }), "hero");
  assert.equal(artikelFoto({ titel: "Schlaf und Erholung" }), "hero", "ohne Thema der Hero");
  assert.equal(artikelFoto({}), "hero", "ohne alles der Hero");
  for (const a of [{}, { bild: "x" }, { titel: "Laufen" }, { titel: "Rad" }]) assert.ok(fotoDa(artikelFoto(a)), "jede Wahl der Regel liegt als Datei vor");
});

test("die App-Ansicht: nur eine bekannte, mit Bildtext — sonst keine", () => {
  assert.deepEqual(artikelAppBild("plan-saison"), { name: "plan-saison", alt: ARTIKEL_APP_BILDER["plan-saison"] });
  assert.equal(artikelAppBild("plan-woche-hell.webp")?.name, "plan-woche", "mit Thema und Endung genannt");
  assert.equal(artikelAppBild("chat-zahl"), null, "chat-zahl gehoert zum Paar mit derselben Zahl, nicht in einen Artikel");
  assert.equal(artikelAppBild("toString"), null, "kein geerbter Name");
  assert.equal(artikelAppBild(""), null);
  assert.equal(artikelAppBild(undefined), null);
});

test("jeder Artikel unter content/wissen hat ein Foto, das es gibt, und nennt es ausdruecklich", () => {
  const liste = artikelDateien();
  for (const a of liste) {
    // Die Regel faengt einen fehlenden Kopf auf — aber ein Artikel im Repo
    // waehlt sein Bild selbst, damit es nicht vom Zufall eines Wortes abhaengt.
    assert.ok(a.kopf.bild, `${a.slug}: kein bild im Kopf`);
    assert.ok(ARTIKEL_FOTOS.includes(a.kopf.bild), `${a.slug}: bild „${a.kopf.bild}“ ist kein Foto der Liste`);
    const foto = artikelFoto({ bild: a.kopf.bild, suchbegriff: a.kopf.suchbegriff, titel: a.kopf.titel, slug: a.slug });
    assert.ok(fotoDa(foto), `${a.slug}: ${foto} liegt nicht unter public/fotos`);
    // trenneKopf schreibt Feldnamen klein.
    if (a.kopf.appbild) assert.ok(artikelAppBild(a.kopf.appbild), `${a.slug}: appBild „${a.kopf.appbild}“ ist keine App-Ansicht der Liste`);
  }
});

test("der Export: jede Artikelseite mit ihrem Foto im Kopf und der Lesespalte, die Uebersicht mit einem Foto je Karte", { skip: ohneBau }, () => {
  const liste = artikelDateien().filter((a) => a.kopf.titel && /^\d{4}-\d{2}-\d{2}$/.test(a.kopf.datum ?? ""));
  assert.ok(liste.length >= 1, "kein Artikel gefunden — greift die Suche noch?");
  const uebersicht = readFileSync(path.join(OUT, "wissen.html"), "utf8");
  for (const a of liste) {
    const foto = artikelFoto({ bild: a.kopf.bild, suchbegriff: a.kopf.suchbegriff, titel: a.kopf.titel, slug: a.slug });
    const html = readFileSync(path.join(OUT, "wissen", `${a.slug}.html`), "utf8");
    assert.match(html, new RegExp(`src="/fotos/${foto}-\\d+\\.webp"`), `${a.slug}: das Foto ${foto} fehlt im Kopf`);
    assert.match(html, /<h1[^>]*>/, `${a.slug}: kein Titel`);
    // Die Lesespalte in der Mitte — nicht wieder links im Raster.
    assert.ok(html.includes("mx-auto w-full max-w-[47rem]"), `${a.slug}: der Text steht nicht in der Lesespalte`);
    // Jede Regelnummer bleibt ganz — sonst trennt der Browser am Bindestrich („R-“ / „14“).
    for (const r of (a.kopf.regeln ?? "").split(",").map((x) => x.trim()).filter((x) => /^R-\d{1,3}$/.test(x))) {
      assert.ok(html.includes(`<span class="whitespace-nowrap">${r}</span>`), `${a.slug}: ${r} kann umbrechen`);
    }
    const app = artikelAppBild(a.kopf.appbild);
    if (app) {
      assert.ok(html.includes(`/bilder/${app.name}-hell.webp`) && html.includes(`/bilder/${app.name}-dunkel.webp`), `${a.slug}: die App-Ansicht ${app.name} fehlt`);
      assert.ok(html.includes("App-Ansicht aus dem Demo-Konto"), `${a.slug}: die App-Ansicht ohne Hinweis`);
    }
    // Die Karte der Uebersicht zeigt dasselbe Foto und verlinkt den Artikel.
    assert.ok(uebersicht.includes(`href="/wissen/${a.slug}"`), `/wissen: keine Karte fuer ${a.slug}`);
    assert.match(uebersicht, new RegExp(`/fotos/${foto}-\\d+\\.webp`), `/wissen: die Karte von ${a.slug} zeigt ihr Foto ${foto} nicht`);
  }
});
