// Waechter fuer die Bilder der Wissensartikel (seit 13.10.2026): die ersten
// zwei Artikel des SEO-Experten standen live ohne Bild („das darf nicht
// passieren“). Seither waehlt der Vorschlag ein Kopffoto (bild, Pflicht) und
// freiwillig eine App-Ansicht (appBild) aus einer festen Liste
// (lib/marketing/artikelBilder.ts), github.ts schreibt beide in den Kopf, und
// die Website (site/lib/wissenBild.ts) liest sie.
//
// Drei Dinge laufen sonst still auseinander: die Liste der App und die der
// Website, die Listen und die Dateien unter site/public, und der Weg vom
// Vorschlag bis zum Bild auf der Seite. Rein — keine Datenbank, kein Netz.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const WEB = fileURLToPath(new URL("..", import.meta.url));
const SITE = join(WEB, "..", "site");
const FOTOS = join(SITE, "public", "fotos");
const BILDER = join(SITE, "public", "bilder");

const B = await import("../lib/marketing/artikelBilder.ts");
const { eintragVon } = await import("../lib/marketing/aktionen.ts");
const { artikelDatei } = await import("../lib/marketing/plattformen/github.ts");
const { werkzeugeFuer, werkzeugName } = await import("../lib/marketing/werkzeuge.ts");
const W = await import("../../site/lib/wissenBild.ts");
const { trenneKopf } = await import("../../site/lib/kopf.ts");

/** Die Motive unter site/public/fotos (<name>-<breite>.webp), wie sie die Website hat. */
const fotoMotive = [...new Set(readdirSync(FOTOS).map((d) => /^(.*)-(\d+)\.webp$/.exec(d)?.[1]).filter(Boolean))];
/** Die App-Ansichten unter site/public/bilder (<name>-hell|dunkel.webp). */
const ansichten = [...new Set(readdirSync(BILDER).map((d) => /^(.*)-(hell|dunkel)\.webp$/.exec(d)?.[1]).filter(Boolean))];

// Was bewusst NICHT zur Wahl steht — jede Ausnahme mit Grund. Ein neues Foto
// oder eine neue Ansicht der Website muss hier oder in der Liste auftauchen.
const KEIN_ARTIKELFOTO = {
  "hero-hoch": "der Hero im Hochformat fuer schmale Bildschirme, kein eigenes Motiv",
};
const KEINE_ARTIKELANSICHT = {
  "chat-zahl": "Paar mit dashboard-zahlen: dieselbe Zahl im Chat und im Dashboard, nebeneinander auf der Startseite",
  "dashboard-zahlen": "Paar mit chat-zahl",
};

const NUTZLAST = {
  slug: "tapering-marathon",
  titel: "Tapering vor dem Marathon: so viel, so wenig",
  beschreibung: "Wie lange, wie stark und mit welcher Intensität du vor dem Marathon reduzierst — mit Beispielwoche und den Zahlen, die Sniixx rechnet.",
  suchbegriff: "tapering marathon",
  markdown: "Erster Absatz. ".repeat(200),
};

test("die Fotos der Liste liegen alle unter site/public/fotos, und jedes Motiv dort ist gewaehlt oder begruendet ausgenommen", () => {
  assert.ok(fotoMotive.length >= 10, `nur ${fotoMotive.length} Motive gefunden — greift die Suche noch?`);
  const liste = Object.keys(B.ARTIKEL_FOTOS);
  assert.deepEqual(liste.filter((n) => !fotoMotive.includes(n)), [], "in der Liste, aber kein Foto unter site/public/fotos");
  assert.deepEqual(
    fotoMotive.filter((n) => !liste.includes(n) && !(n in KEIN_ARTIKELFOTO)).sort(),
    [],
    "ein Foto der Website, das weder zur Wahl steht noch begruendet ausgenommen ist",
  );
  for (const n of Object.keys(KEIN_ARTIKELFOTO)) assert.ok(!liste.includes(n), `${n} ist ausgenommen und steht trotzdem in der Liste`);
  // Die Adresse zum Ansehen (Vorschau der Freigabe, Anleitung der Routine) zeigt auf eine Datei, die es gibt.
  for (const n of liste) {
    const url = B.artikelFotoUrl(n);
    assert.ok(url, `${n}: keine Adresse`);
    assert.ok(existsSync(join(SITE, "public", url.replace("https://sniixx.com/", ""))), `${url} gibt es in site/public nicht`);
    assert.ok(B.ARTIKEL_FOTOS[n].motiv.length > 20, `${n}: das Motiv ist zu knapp beschrieben, um danach zu waehlen`);
  }
});

test("die App-Ansichten der Liste liegen hell und dunkel unter site/public/bilder, und jede dort ist gewaehlt oder begruendet ausgenommen", () => {
  assert.ok(ansichten.length >= 10, `nur ${ansichten.length} Ansichten gefunden — greift die Suche noch?`);
  const liste = Object.keys(B.ARTIKEL_APP_ANSICHTEN);
  for (const n of liste) for (const t of ["hell", "dunkel"]) assert.ok(existsSync(join(BILDER, `${n}-${t}.webp`)), `${n}-${t}.webp fehlt`);
  assert.deepEqual(
    ansichten.filter((n) => !liste.includes(n) && !(n in KEINE_ARTIKELANSICHT)).sort(),
    [],
    "eine App-Ansicht der Website, die weder zur Wahl steht noch begruendet ausgenommen ist",
  );
  for (const n of Object.keys(KEINE_ARTIKELANSICHT)) assert.ok(!liste.includes(n), `${n} ist ausgenommen und steht trotzdem in der Liste`);
  for (const n of liste) assert.ok(existsSync(join(SITE, "public", B.artikelAnsichtUrl(n).replace("https://sniixx.com/", ""))), `${n}: Adresse zeigt ins Leere`);
});

test("App und Website fuehren dieselbe Liste — sonst schlaegt die Rolle ein Foto vor, das die Seite durch ein anderes ersetzt", () => {
  assert.deepEqual([...W.ARTIKEL_FOTOS].sort(), Object.keys(B.ARTIKEL_FOTOS).sort(), "Fotos: web/lib/marketing/artikelBilder.ts und site/lib/wissenBild.ts weichen ab");
  assert.deepEqual(Object.keys(W.ARTIKEL_APP_BILDER).sort(), Object.keys(B.ARTIKEL_APP_ANSICHTEN).sort(), "App-Ansichten: die zwei Listen weichen ab");
});

test("der Katalog: bild ist Pflicht und nur aus der Liste, appBild freiwillig und nur aus der Liste", () => {
  const e = eintragVon("website.artikel");
  assert.ok(e, "website.artikel fehlt im Katalog");
  const ok = e.schema.safeParse({ ...NUTZLAST, bild: "geraete", appBild: "plan-woche" });
  assert.ok(ok.success, JSON.stringify(ok.error?.issues));
  assert.equal(ok.data.bild, "geraete");
  assert.ok(e.schema.safeParse({ ...NUTZLAST, bild: "hero" }).success, "ohne appBild geht es");
  const ohne = e.schema.safeParse(NUTZLAST);
  assert.ok(!ohne.success, "ohne bild darf kein Artikel durch");
  assert.ok(ohne.error.issues.some((i) => i.path[0] === "bild"), "der Fehler nennt bild");
  assert.ok(!e.schema.safeParse({ ...NUTZLAST, bild: "laeufer-am-see" }).success, "ein erfundenes Foto kommt nicht durch");
  assert.ok(!e.schema.safeParse({ ...NUTZLAST, bild: "hero-hoch" }).success, "hero-hoch ist kein Motiv");
  assert.ok(!e.schema.safeParse({ ...NUTZLAST, bild: "hero", appBild: "chat-zahl" }).success, "eine ausgenommene Ansicht kommt nicht durch");
  // Und das Werkzeug der Rolle zeigt die Wahl samt Motiven.
  const w = werkzeugeFuer("seo", 3, "takt").find((x) => x.definition.name === werkzeugName("website.artikel"));
  assert.ok(w, "der SEO-Experte hat kein vorschlag_website_artikel");
  const p = w.definition.input_schema.properties;
  assert.deepEqual([...p.bild.enum].sort(), Object.keys(B.ARTIKEL_FOTOS).sort());
  assert.match(p.bild.description, /Sportuhr/, "die Werkzeugbeschreibung nennt die Motive");
  assert.ok(w.definition.input_schema.required.includes("bild"), "bild ist im Werkzeug Pflicht");
  assert.ok(!w.definition.input_schema.required.includes("appBild"), "appBild ist freiwillig");
});

test("vom Vorschlag bis zur Seite: github.ts schreibt bild und appBild in den Kopf, die Website liest genau diese", () => {
  const datei = artikelDatei({ ...NUTZLAST, datum: "2026-10-13", bild: "geraete", appBild: "plan-woche" });
  const { kopf } = trenneKopf(datei);
  assert.equal(kopf.bild, "geraete");
  assert.equal(kopf.appbild, "plan-woche", "trenneKopf schreibt den Feldnamen klein");
  assert.equal(W.artikelFoto({ bild: kopf.bild, suchbegriff: kopf.suchbegriff, titel: kopf.titel }), "geraete");
  assert.equal(W.artikelAppBild(kopf.appbild)?.name, "plan-woche");
  // Eine Aktion von vor dem 13.10. (ohne bild): kein Feld im Kopf — die Website waehlt nach dem Thema, nie keins.
  const alt = trenneKopf(artikelDatei({ ...NUTZLAST, datum: "2026-10-13" })).kopf;
  assert.equal(alt.bild, undefined);
  assert.equal(W.artikelFoto({ bild: alt.bild, suchbegriff: alt.suchbegriff, titel: alt.titel }), "sport-laufsport");
  // Was nicht auf der Liste steht, kommt nicht in den Kopf (auch kein Zeilenumbruch, der ein Feld anhaengt).
  const fremd = trenneKopf(artikelDatei({ ...NUTZLAST, datum: "2026-10-13", bild: 'hero"\nregeln: "R-99', appBild: "chat-zahl" })).kopf;
  assert.equal(fremd.bild, undefined);
  assert.equal(fremd.appbild, undefined);
  // Seit dem 13.10.2026 traegt kein Artikel Regelnummern (web/lib/internesWissen.ts) —
  // ein Feld regeln im Kopf koennte also nur aus dem Zeilenumbruch im bild stammen.
  assert.equal(fremd.regeln, undefined);
});

test("die Anleitung der Routine sagt, wie man waehlt — und wo man die Fotos ansieht", () => {
  const seo = readFileSync(join(WEB, "..", "marketing-arbeiter", "rollen", "seo.md"), "utf8");
  assert.match(seo, /`bild` \(Pflicht\)/);
  assert.match(seo, /`appBild` \(freiwillig\)/);
  assert.match(seo, /https:\/\/sniixx\.com\/fotos\/<name>-1400\.webp/);
  assert.match(seo, /https:\/\/sniixx\.com\/bilder\/<name>-hell\.webp/);
  // Die Breitbilder, die die Anleitung mit -1400 nennt, gibt es in dieser Breite.
  const breit = /Breitbilder \(([^)]+)\)/.exec(seo)?.[1].split(",").map((s) => s.trim()) ?? [];
  assert.ok(breit.length >= 5, "die Anleitung nennt die Breitbilder nicht mehr — greift die Suche noch?");
  for (const n of breit) assert.ok(existsSync(join(FOTOS, `${n}-1400.webp`)), `seo.md nennt ${n}-1400.webp, das es nicht gibt`);
  for (const n of Object.keys(B.ARTIKEL_FOTOS).filter((x) => x.startsWith("sport-"))) assert.ok(existsSync(join(FOTOS, `${n}-800.webp`)), `${n}-800.webp fehlt`);
});
