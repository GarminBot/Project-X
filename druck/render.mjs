// Drucksachen von Sniixx — Flyer A5 als druckfertiges PDF.
//
//   cd druck && npm install            einmal (playwright, qrcode, jsqr, pngjs)
//   node render.mjs                     beide Flyer aus flyer-a5/entwuerfe.json
//   node render.mjs --nur social-run    nur einen (--nur signalrot nimmt auch signalrot-…)
//   node render.mjs --beschnitt 2       Beschnitt je Seite in mm (Standard 3 = Flyerline;
//                                       Onlineprinters verlangt 2)
//   node render.mjs --ort social-run-bern
//                                       eigener QR-Code je Verteilort: die Kampagne
//                                       heisst dann flyer-social-run-bern statt flyer-a5
//
// Schreibt nach ausgabe/ (nicht im Repo):
//   sniixx-flyer-a5-<id>-154x216.pdf    Druckdatei, im Namen das Datenformat (A5 +
//                                       Beschnitt rundum), zwei Seiten, Schrift
//                                       eingebettet, ohne Schnittmarken
//   <id>-vorne.png …                    Vorschau beschnitten auf 148 × 210 mm, 150 dpi
//   vorschau.png                        alle nebeneinander
//
// EINE QUELLE: Probezeit, die Texte der Startseite, die Gründer, Logo und
// Zeichen kommen beim Rendern aus site/ und web/. Preis und Geräteliste stehen
// seit dem 22.10.2026 bewusst nicht mehr auf dem Flyer (rueckseite.html).
// Getippt steht im Flyer nur, was es auf der Website nicht gibt: die
// Social-Run-Schlagzeile, die drei Punkte neben dem Handy und Schlagzeile und
// Satz des Signalrot-Flyers (in flyer-a5/entwuerfe.json, "texte").
//
// PRÜFUNGEN — ein Fehler bricht ab, Warnungen stehen am Schluss:
//   - die Schrift ist geladen, und jedes Zeichen liegt in ihrem Bereich
//     (sonst druckt eine Ersatzschrift, und niemand merkt es am Bildschirm)
//   - nur die Gewichte 400, 600 und 800 (andere würde der Browser künstlich fetten)
//   - im PDF ist die Schrift als TrueType eingebettet, nie als Type 3
//     (eine variable Schrift landet als Type 3, und die Datenprüfung mancher
//     Druckereien lehnt das ab — darum feste Schnitte, siehe flyer.css)
//   - Schrift mindestens 7 pt; Text mindestens 4 mm innerhalb des Schnitts
//   - kein Text überdeckt anderen Text, das grosse ii oder das Handy
//   - kein Text wird von einem Kasten mit overflow: hidden still abgeschnitten
//     (am 18.10.2026 so passiert: die unterste Kachelreihe der Rückseite)
//   - Bilder mindestens 240 dpi (Warnung unter 300)
//   - QR-Code: Code mindestens 20 mm, Ruhezone 4 Module, und aus dem
//     gerenderten Bild gelesen genau die erwartete Adresse
//   - die Wortregeln der Website: Verbotsliste und Grundlagen-Verweise aus
//     site/tests/zusagen.test.mjs, kein „ß“, kein „Begleiter“
//   - jedes PDF hat genau zwei Seiten im Datenformat (A5 + Beschnitt)

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import jsQR from "jsqr";
import { chromium } from "playwright";
import { PNG } from "pngjs";
import QRCode from "qrcode";
import { qrZiel as qrAdresseFuer } from "./qrZiel.mjs";

// Die Module der Website sind TypeScript ohne "type": "module" — Node liest sie
// trotzdem, meldet das aber bei jedem Import. Die Meldung sagt hier nichts.
process.removeAllListeners("warning");

const DRUCK = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.join(DRUCK, "..");
const SITE = path.join(REPO, "site");
const WEB = path.join(REPO, "web");
const FLYER = path.join(DRUCK, "flyer-a5");
const AUSGABE = path.join(DRUCK, "ausgabe");

const args = process.argv.slice(2);
const wert = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

// Endformat A5 und Beschnitt in mm. flyer.css misst alles vom Schnitt aus;
// render.mjs setzt --beschnitt und @page (das keine Variablen kennt).
const ENDFORMAT_MM = { breite: 148, hoehe: 210 };
const BESCHNITT_MM = Number(wert("beschnitt") ?? 3);
if (!Number.isFinite(BESCHNITT_MM) || BESCHNITT_MM < 1 || BESCHNITT_MM > 5) throw new Error("--beschnitt: 1 bis 5 mm (Flyerline 3, Onlineprinters 2)");
const SEITE_MM = { breite: ENDFORMAT_MM.breite + 2 * BESCHNITT_MM, hoehe: ENDFORMAT_MM.hoehe + 2 * BESCHNITT_MM };
const DATENFORMAT = `${SEITE_MM.breite}x${SEITE_MM.hoehe}`;
const SICHERHEIT_MM = 4; // Text mindestens so weit innerhalb des Schnitts
const MIN_PT = 7;
const MIN_DPI = 240;
const GUT_DPI = 300;
const MIN_QR_MM = 20;

const fehler = [];
const warnungen = [];

// ── 1. Zahlen und Texte der Website ──────────────────────────────────────

// zahlen.ts liest beim Laden ../web relativ zum Arbeitsordner — wie beim Bau der Website.
const vorher = process.cwd();
process.chdir(SITE);
const { fuelle } = await import(pathToFileURL(path.join(SITE, "lib/zahlen.ts")).href);
process.chdir(vorher);
const { trenneKopf, abschnitte } = await import(pathToFileURL(path.join(SITE, "lib/kopf.ts")).href);
const { uspPunkteAus } = await import(pathToFileURL(path.join(SITE, "lib/usp.ts")).href);

const lies = (datei) => readFileSync(datei, "utf8");
const inhalt = (rel) => trenneKopf(lies(path.join(SITE, "content", rel)));

function feld(kopf, name, datei) {
  const w = kopf[name];
  if (!w) throw new Error(`site/content/${datei}: Feld „${name}“ fehlt — umbenannt?`);
  return w;
}

const hero = inhalt("start/hero.md").kopf;
const schluss = inhalt("start/schluss.md").kopf;
const uspDatei = inhalt("start/usp.md");
const uspPunkte = uspPunkteAus(abschnitte(uspDatei.text).teile);

// Die Gründer in der Reihenfolge der Website (content/team.md, ein Abschnitt je Person).
// Auf dem Flyer seit dem 18.10.2026 (Entscheid Fynn: „Ja, beide Namen“).
const gruender = abschnitte(inhalt("team.md").text).teile.map((t) => t.titel);
if (gruender.length < 2) throw new Error("site/content/team.md: weniger als zwei Personen gefunden");
const GRUENDER = gruender.length === 2 ? gruender.join(" und ") : `${gruender.slice(0, -1).join(", ")} und ${gruender.at(-1)}`;

const kontakt = /mail:\s*"([^"@\s]+@[^"\s]+)"/.exec(lies(path.join(WEB, "lib/anbieter.ts")))?.[1];
if (!kontakt) throw new Error("web/lib/anbieter.ts: ANBIETER.mail nicht gefunden");

// ── 2. Logo, Zeichen und Symbole — dieselben Zeichnungen wie die Website ──

const wortmarkeTsx = lies(path.join(SITE, "components/Wortmarke.tsx"));
const pfade = [...wortmarkeTsx.matchAll(/\bd="([^"]+)"/g)].map((m) => m[1]);
const viewBoxen = [...wortmarkeTsx.matchAll(/viewBox="([^"]+)"/g)].map((m) => m[1]);
const versatz = /transform="translate\(([^)]+)\)"/.exec(wortmarkeTsx)?.[1];
const kachelRadius = /rx="([\d.]+)"/.exec(wortmarkeTsx)?.[1];
if (pfade.length !== 5 || viewBoxen.length !== 2 || !versatz || !kachelRadius) {
  throw new Error(`site/components/Wortmarke.tsx: erwartet 5 Pfade, 2 viewBox, translate und rx — gefunden ${pfade.length}/${viewBoxen.length}`);
}
const [STAEMME, PUNKTE, SN, II, XX] = pfade;

const WORTMARKE =
  `<svg class="wortmarke" viewBox="${viewBoxen[1]}" role="img" aria-label="Sniixx">` +
  `<path fill="currentColor" d="${SN}"/><path class="ii" fill-rule="evenodd" d="${II}"/>` +
  `<path fill="currentColor" transform="translate(${versatz})" d="${XX}"/></svg>`;
const zeichenSvg = (kachel, ii) =>
  `<svg class="zeichen" viewBox="${viewBoxen[0]}" aria-hidden="true"><rect width="100" height="100" rx="${kachelRadius}" fill="${kachel}"/>` +
  `<path d="${STAEMME}" fill="${ii}"/><path d="${PUNKTE}" fill="${ii}"/></svg>`;

// Die Symbole der USP-Kacheln (site/components/UspLeiste.tsx), als SVG ohne JSX.
const uspTsx = lies(path.join(SITE, "components/UspLeiste.tsx"));
const SYMBOLE = {};
for (const m of uspTsx.matchAll(/^\s*(\w+):\s*(?:\(\s*<>\s*([\s\S]*?)\s*<\/>\s*\)|(<(?:path|rect|circle)\b[^>]*\/>))\s*,/gm)) {
  SYMBOLE[m[1]] = (m[2] ?? m[3]).replace(/\s*\n\s*/g, "");
}
for (const p of uspPunkte) if (!SYMBOLE[p.zeichen]) throw new Error(`Symbol „${p.zeichen}“ nicht in UspLeiste.tsx gefunden`);
const symbol = (name) => {
  if (!SYMBOLE[name]) throw new Error(`Symbol „${name}“ gibt es nicht — bekannt: ${Object.keys(SYMBOLE).join(", ")}`);
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SYMBOLE[name]}</svg>`;
};

// Ein Gedankenstrich hängt am Wort davor (geschütztes Leerzeichen): eine Zeile,
// die mit „—“ beginnt, sieht im Druck wie ein Fehler aus.
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/ (—|–) /g, "\u00a0$1 ");

const USP_HTML = uspPunkte
  .map((p) => `<li>${symbol(p.zeichen)}<h3>${esc(p.titel)}</h3><p>${esc(p.text)}</p></li>`)
  .join("");

// ── 3. QR-Code mit Kampagnen-Angaben (web/lib/marketing/herkunft.ts) ──────
//
// Die Adresse baut qrZiel.mjs: immer die Website, Quelle „runclub“, damit die
// Anmeldung im Kanal „Runclub/Verein“ landet. Die Kampagne steht in
// marketing_herkunft.kampagne (je Verteilort mit --ort) — nur, wenn die Person
// auf der Website nicht „Nicht merken“ gewählt hat. Einen Aktionscode reicht
// die Website ebenso weiter (site/public/bewegung.js, Punkt 4).

// Der Verteilort kommt aus entwuerfe.json ("ort", z. B. die Chlauslauf-Ausgabe)
// oder für alle aus --ort; ohne beides heisst die Kampagne flyer-a5.
const ORT_ALLE = wert("ort");
// Mit der echten Regel der App nachgerechnet (herkunft.ts ist ohne Importe), nicht nachgebaut.
const { kontaktAus, kanalAusKontakt } = await import(pathToFileURL(path.join(WEB, "lib/marketing/herkunft.ts")).href);
// Aktionscodes aus der App (ebenfalls ohne Importe): Code, Tage, Gültigkeit
// und Kampagne stehen dort, nicht im Flyer — sonst verspricht der Druck etwas,
// das die Registrierung nicht kennt.
const { aktionscodeLage, gueltigBisText } = await import(pathToFileURL(path.join(WEB, "lib/aktionscodes.ts")).href);
const QR_RUHEZONE = 4; // Module, wie die Norm sie verlangt

/**
 * Adresse, Kanal und Zeichnung des QR-Codes für einen Verteilort. Die Adresse
 * kommt aus qrZiel.mjs: immer die Website, mit Aktionscode samt Code, den die
 * Website an die Registrierung weiterreicht.
 */
async function qrFuer(ort, aktion = null) {
  const ziel = qrAdresseFuer(ort, aktion);
  const adresse = ziel.href;
  const kanal = kanalAusKontakt(kontaktAus(ziel.searchParams, new Date()));
  if (kanal !== "runclub") throw new Error(`QR-Adresse landet im Kanal „${kanal}“ statt „runclub“ — web/lib/marketing/herkunft.ts geändert?`);
  const svg = await QRCode.toString(adresse, {
    type: "svg",
    errorCorrectionLevel: "M",
    margin: QR_RUHEZONE,
    color: { dark: "#1c1414ff", light: "#ffffffff" },
  });
  return { adresse, kanal, svg: svg.replace(/^<\?xml[^>]*>\s*/, "") };
}

// ── 4. Die Wortregeln der Website, aus ihrem Wächter gelesen ─────────────

const zusagen = lies(path.join(SITE, "tests/zusagen.test.mjs"));
function liste(name) {
  const m = new RegExp(`const ${name} = \\[([\\s\\S]*?)\\n\\];`).exec(zusagen);
  if (!m) throw new Error(`site/tests/zusagen.test.mjs: ${name} nicht gefunden`);
  // Eigener Quelltext aus dem Repo (Zeichenketten und Regex-Literale).
  return new Function(`return [${m[1]}];`)();
}
const VERBOTEN = liste("VERBOTEN");
const DOKUMENT_VERWEISE = liste("DOKUMENT_VERWEISE");

// ── 5. Zusammensetzen ────────────────────────────────────────────────────

const BAUSTEINE = {
  wortmarke: WORTMARKE,
  zeichen: zeichenSvg("#d92b20", "#ffffff"),
  zeichen_weiss: zeichenSvg("#ffffff", "#d92b20"),
  ii_pfade: `<path d="${STAEMME}"/><path d="${PUNKTE}"/>`,
  usp: USP_HTML,
  usp_titel: esc(feld(uspDatei.kopf, "kicker", "start/usp.md")),
  hero_kicker: esc(feld(hero, "kicker", "start/hero.md")),
  hero_knopf: esc(feld(hero, "knopf", "start/hero.md")),
  schluss_untertitel: esc(feld(schluss, "untertitel", "start/schluss.md")),
  kontakt: esc(kontakt),
  gruender: esc(GRUENDER),
  ...Object.fromEntries(Object.keys(SYMBOLE).map((n) => [`zeichen_${n}`, symbol(n)])),
  // Die Punkte einzeln, nach ihrem Zeichen benannt (chat, uhr, morgen, plan,
  // bremse, person) — das Zeichen bleibt, wenn Fynn in usp.md umstellt.
  ...Object.fromEntries(
    uspPunkte.flatMap((p) => [
      [`usp_${p.zeichen}_titel`, esc(p.titel)],
      [`usp_${p.zeichen}_text`, esc(p.text)],
    ]),
  ),
};

/**
 * Der Aktionscode eines Flyers ("aktionscode" in entwuerfe.json) — aus der
 * Liste der App. Tage und Gültigkeit stehen nur dort; ein abgelaufener oder
 * unbekannter Code bricht den Druck ab, statt ein leeres Versprechen zu drucken.
 */
function aktionFuer(entwurf) {
  const code = entwurf.texte?.aktionscode;
  if (!code) return null;
  for (const k of ["aktion_tage", "aktion_bis"]) {
    if (entwurf.texte[k] !== undefined) throw new Error(`${entwurf.id}: „${k}“ kommt aus web/lib/aktionscodes.ts, nicht aus entwuerfe.json`);
  }
  const lage = aktionscodeLage(code, new Date());
  if (!lage) throw new Error(`${entwurf.id}: Aktionscode „${code}“ gibt es in web/lib/aktionscodes.ts nicht`);
  if (lage.aktion.code !== code) throw new Error(`${entwurf.id}: Aktionscode „${code}“ so schreiben, wie er gilt: ${lage.aktion.code}`);
  if (!lage.gueltig) throw new Error(`${entwurf.id}: Aktionscode ${code} galt nur bis ${lage.aktion.gueltigBis} — so nicht drucken`);
  return lage.aktion;
}

function baue(entwurf, qr, aktion = null) {
  const vorne = lies(path.join(FLYER, entwurf.vorderseite));
  // Eine eigene Rückseite je Flyer ist möglich ("rueckseite" in entwuerfe.json).
  const hinten = lies(path.join(FLYER, entwurf.rueckseite ?? "rueckseite.html"));
  let html =
    `<!doctype html><html lang="de-CH"><head><meta charset="utf-8" /><title>${esc(entwurf.titel)}</title>` +
    `<base href="${pathToFileURL(FLYER).href}/" /><link rel="stylesheet" href="flyer.css" />` +
    `<style>@page { size: ${SEITE_MM.breite}mm ${SEITE_MM.hoehe}mm; margin: 0; } :root { --beschnitt: ${BESCHNITT_MM}mm; }</style></head>` +
    `<body>${vorne}${hinten}</body></html>`;
  html = html.replace(/<!--[\s\S]*?-->/g, "");
  // Texte, die nur dieser Flyer hat (entwuerfe.json, "texte"): Schlagzeile,
  // Satz darunter, Schriftgrösse der Schlagzeile.
  // Ein „|“ ist ein fester Zeilenumbruch, ein „~“ ein geschütztes Leerzeichen
  // (hält „wir~zwei“ auf einer Zeile).
  const texte = Object.fromEntries(
    Object.entries(entwurf.texte ?? {}).map(([k, v]) => [k, esc(String(v)).split("|").join("<br />").split("~").join("&nbsp;")]),
  );
  if (texte.titel_groesse !== undefined && !/^\d{2}(\.\d)?pt$/.test(texte.titel_groesse)) {
    throw new Error(`${entwurf.id}: titel_groesse „${texte.titel_groesse}“ — erwartet z. B. 40pt`);
  }
  // Übertitel und Zeile oben auf der Rückseite sind der Kicker der Startseite,
  // ausser ein Flyer bringt eigene mit ("kicker", "claim" — beim Chlauslauf
  // „Personal Coaching aus dem Aargau“, Fynn 04.11.2026).
  const ausAktion = aktion
    ? { aktion_tage: String(aktion.gesamtTage), aktion_bis: esc(gueltigBisText(aktion)).split(" ").join("&nbsp;") }
    : {};
  const alle = { ...BAUSTEINE, kicker: BAUSTEINE.hero_kicker, claim: BAUSTEINE.hero_kicker, qr: qr.svg, ...texte, ...ausAktion };
  // Zwei Durchgänge: ein Baustein wie hero_knopf trägt selbst {{probezeit_tage}}.
  html = fuelle(fuelle(html, alle), alle);
  const rest = /\{\{[^}]*\}\}/.exec(html);
  if (rest) throw new Error(`${entwurf.id}: Platzhalter nicht gefüllt: ${rest[0]}`);
  return html;
}

// ── 6. Rendern und prüfen ────────────────────────────────────────────────

/** Läuft in der Seite: misst Schrift, Lage, Überdeckung, Bilder und QR-Code. */
function messeSeite({ BESCHNITT_MM, SICHERHEIT_MM }) {
  const MM = 96 / 25.4;
  const aus = { texte: [], zuKlein: [], zuNah: [], abgeschnitten: [], ueberdeckt: [], bilder: [], qr: null, zeichen: "", schrift: [], farben: [] };

  for (const f of document.fonts) aus.schrift.push({ familie: f.family, status: f.status, bereich: f.unicodeRange, gewicht: f.weight });

  const seiten = [...document.querySelectorAll(".seite")];
  for (const seite of seiten) {
    const name = seite.dataset.seite;
    const sb = seite.getBoundingClientRect();
    const zeilen = [];
    const gang = document.createTreeWalker(seite, NodeFilter.SHOW_TEXT);
    for (let n = gang.nextNode(); n; n = gang.nextNode()) {
      const text = n.textContent.replace(/\s+/g, " ").trim();
      if (!text) continue;
      const el = n.parentElement;
      if (el.closest("svg")) continue;
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") continue;
      aus.zeichen += text;
      const pt = parseFloat(cs.fontSize) * 0.75;
      if (pt < 7 - 0.01) aus.zuKlein.push(`${name}: „${text.slice(0, 50)}“ ${pt.toFixed(1)} pt`);
      const r = document.createRange();
      r.selectNodeContents(n);
      // Vorfahren, die abschneiden (overflow ≠ visible): Text dahinter sieht man
      // nicht, gemessen wird er trotzdem — er muss ganz in ihnen liegen.
      const kappen = [];
      for (let a = el; a && a !== seite; a = a.parentElement) {
        const st = getComputedStyle(a);
        if (st.overflowX !== "visible" || st.overflowY !== "visible") kappen.push(a.getBoundingClientRect());
      }
      for (const box of r.getClientRects()) {
        if (box.width < 0.5 || box.height < 0.5) continue;
        const abstand = Math.min(box.left - sb.left, box.top - sb.top, sb.right - box.right, sb.bottom - box.bottom) / MM;
        if (abstand < BESCHNITT_MM + SICHERHEIT_MM - 0.05) {
          aus.zuNah.push(`${name}: „${text.slice(0, 50)}“ ${(abstand - BESCHNITT_MM).toFixed(1)} mm innerhalb des Schnitts`);
        }
        for (const k of kappen) {
          if (box.left < k.left - 0.5 || box.top < k.top - 0.5 || box.right > k.right + 0.5 || box.bottom > k.bottom + 0.5) {
            aus.abgeschnitten.push(`${name}: „${text.slice(0, 50)}“`);
          }
        }
        zeilen.push({ el, text, box });
        aus.farben.push({ seite: name, text, farbe: cs.color, box: { x: box.left, y: box.top, w: box.width, h: box.height } });
      }
      aus.texte.push({ seite: name, text, pt: Math.round(pt * 10) / 10, gewicht: Number(cs.fontWeight) });
    }

    // Text gegen Text (verschiedene Elemente, nicht verschachtelt).
    const schneiden = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
    for (let i = 0; i < zeilen.length; i++) {
      for (let j = i + 1; j < zeilen.length; j++) {
        const a = zeilen[i];
        const b = zeilen[j];
        if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
        // Zeilen im selben gedrehten Kleber: ihre Kästen werden achsenparallel
        // gemessen und überlappen durch die Drehung, ohne dass sich Text berührt.
        const kleber = a.el.closest("[data-eigener-grund]");
        if (kleber && kleber === b.el.closest("[data-eigener-grund]") && getComputedStyle(kleber).transform !== "none") continue;
        if (schneiden(a.box, b.box)) aus.ueberdeckt.push(`${name}: „${a.text.slice(0, 30)}“ überdeckt „${b.text.slice(0, 30)}“`);
      }
    }

    // Text gegen Sperrflächen: das grosse ii (genau, über die Pfade), das Handy
    // und das Foto der Chlauslauf-Vorderseite. Schrift, die bewusst darauf
    // steht, nennt die Fläche in data-auf (die Adresse und der Kleber auf dem
    // Foto) — sonst rutscht ein längerer Slogan unbemerkt aufs Foto.
    const darfAuf = (el, name) => (el.closest("[data-auf]")?.dataset.auf ?? "").split(/\s+/).includes(name);
    for (const sperre of seite.querySelectorAll("[data-sperre]")) {
      const formen = sperre.tagName.toLowerCase() === "svg" ? [...sperre.querySelectorAll("path")] : null;
      for (const { el, text, box } of zeilen) {
        if (darfAuf(el, sperre.dataset.sperre)) continue;
        let trifft = false;
        if (formen) {
          for (const f of formen) {
            const inv = f.getScreenCTM().inverse();
            for (let sx = 0; sx <= 8 && !trifft; sx++) {
              for (let sy = 0; sy <= 2 && !trifft; sy++) {
                const p = new DOMPoint(box.left + (box.width * sx) / 8, box.top + (box.height * sy) / 2).matrixTransform(inv);
                const sp = f.ownerSVGElement.createSVGPoint();
                sp.x = p.x;
                sp.y = p.y;
                if (f.isPointInFill(sp)) trifft = true;
              }
            }
          }
        } else {
          // data-abstand (mm): so weit bleibt Schrift weg. Ohne ihn rutschte
          // das Etikett mit seinem Kasten aufs Foto, während die Zeile darin
          // dank Innenabstand noch knapp daneben lag (Gegenprobe vom 06.11.2026).
          const r = sperre.getBoundingClientRect();
          const ab = Number(sperre.dataset.abstand ?? 0) * MM;
          trifft = schneiden(box, { left: r.left - ab, top: r.top - ab, right: r.right + ab, bottom: r.bottom + ab });
        }
        const naeher = Number(sperre.dataset.abstand ?? 0) > 0 && !formen ? ` oder näher als ${sperre.dataset.abstand} mm` : "";
        if (trifft) aus.ueberdeckt.push(`${name}: „${text.slice(0, 40)}“ liegt auf ${sperre.dataset.sperre}${naeher}`);
      }
    }

    for (const img of seite.querySelectorAll("img")) {
      const b = img.getBoundingClientRect();
      const cs = getComputedStyle(img);
      const sx = b.width / img.naturalWidth;
      const sy = b.height / img.naturalHeight;
      const massstab = cs.objectFit === "cover" ? Math.max(sx, sy) : cs.objectFit === "contain" ? Math.min(sx, sy) : sx;
      aus.bilder.push({ seite: name, name: img.dataset.bild || img.src, dpi: Math.round(96 / massstab), geladen: img.complete && img.naturalWidth > 0 });
    }

    const qr = seite.querySelector("[data-qr] svg");
    if (qr) {
      const b = qr.getBoundingClientRect();
      const module = Number(qr.getAttribute("viewBox").split(/\s+/)[2]);
      aus.qr = { breiteMm: b.width / MM, module, box: { x: b.left, y: b.top, w: b.width, h: b.height } };
    }
  }
  return aus;
}

function imBereich(cp, bereiche) {
  return bereiche.some(([von, bis]) => cp >= von && cp <= bis);
}
function bereicheAus(unicodeRange) {
  return unicodeRange.split(",").map((t) => {
    const m = /U\+([0-9A-F]+)(?:-([0-9A-F]+))?/i.exec(t.trim());
    return [parseInt(m[1], 16), parseInt(m[2] ?? m[1], 16)];
  });
}

/**
 * Text, der sich nicht von seinem Grund abhebt: fast jedes Pixel unter seiner
 * Zeile hat die Farbe der Schrift (weiss auf weiss, rot auf rot). Am 04.11.2026
 * so passiert: ein schräges rotes Band begann unter der ersten Zeile des
 * Angebots, und „30 Tage“ stand weiss auf dem weissen Papier — keine andere
 * Prüfung sah es, denn Lage und Grösse stimmten.
 */
function ohneKontrast(png, zeilen, skala) {
  const treffer = [];
  for (const z of zeilen) {
    const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(z.farbe);
    if (!m) continue;
    const [r, g, b] = m.slice(1, 4).map(Number);
    const x0 = Math.max(0, Math.floor(z.box.x * skala));
    const y0 = Math.max(0, Math.floor(z.box.y * skala));
    const x1 = Math.min(png.width, Math.ceil((z.box.x + z.box.w) * skala));
    const y1 = Math.min(png.height, Math.ceil((z.box.y + z.box.h) * skala));
    let nah = 0;
    let alle = 0;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = (y * png.width + x) * 4;
        alle++;
        if (Math.abs(png.data[i] - r) + Math.abs(png.data[i + 1] - g) + Math.abs(png.data[i + 2] - b) < 60) nah++;
      }
    }
    if (alle > 0 && nah / alle > 0.97) treffer.push(`${z.seite}: „${z.text.slice(0, 40)}“`);
  }
  return treffer;
}

function liesQr(pngPuffer) {
  const png = PNG.sync.read(pngPuffer);
  const lesen = typeof jsQR === "function" ? jsQR : jsQR.default;
  const code = lesen(new Uint8ClampedArray(png.data.buffer, png.data.byteOffset, png.data.length), png.width, png.height);
  return code?.data ?? null;
}

function pdfSeiten(puffer) {
  const text = puffer.toString("latin1");
  const seiten = text.match(/\/Type\s*\/Page(?!s)/g)?.length ?? 0;
  const formate = [...text.matchAll(/\/MediaBox\s*\[\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\]/g)].map((m) => [
    ((Number(m[3]) - Number(m[1])) * 25.4) / 72,
    ((Number(m[4]) - Number(m[2])) * 25.4) / 72,
  ]);
  const type3 = text.match(/\/Subtype\s*\/Type3/g)?.length ?? 0;
  const eingebettet = text.match(/\/FontFile[23]?\b/g)?.length ?? 0;
  return { seiten, formate, type3, eingebettet };
}

const alle = JSON.parse(lies(path.join(FLYER, "entwuerfe.json")));
const nur = wert("nur");
// --nur signalrot nimmt auch alle Varianten signalrot-…
const entwuerfe = nur ? alle.filter((e) => e.id === nur || e.id.startsWith(`${nur}-`)) : alle;
if (entwuerfe.length === 0) throw new Error(`--nur ${nur}: gibt es nicht (${alle.map((e) => e.id).join(", ")})`);

mkdirSync(AUSGABE, { recursive: true });
const browser = await chromium.launch();
const vorschauDpi = 150;
// Hoch genug für beide Seiten untereinander: gemessen wird ohne Scrollen.
const druck = await browser.newContext({ deviceScaleFactor: 300 / 96, viewport: { width: 700, height: 1700 } });
const vorschau = await browser.newContext({ deviceScaleFactor: vorschauDpi / 96, viewport: { width: 700, height: 1700 } });
const beschnittPx = (BESCHNITT_MM * 96) / 25.4;
const vorschauBilder = [];

for (const e of entwuerfe) {
  const aktion = aktionFuer(e);
  const qrZiel = await qrFuer(e.ort ?? ORT_ALLE, aktion);
  e.qrZiel = qrZiel;
  const html = baue(e, qrZiel, aktion);
  const htmlPfad = path.join(AUSGABE, `${e.id}.html`);
  writeFileSync(htmlPfad, html);

  for (const [kontext, zweck] of [
    [druck, "druck"],
    [vorschau, "vorschau"],
  ]) {
    const page = await kontext.newPage();
    const konsole = [];
    page.on("console", (m) => m.type() === "error" && konsole.push(m.text()));
    page.on("requestfailed", (r) => konsole.push(`nicht geladen: ${r.url()}`));
    await page.emulateMedia({ media: "print" });
    await page.goto(pathToFileURL(htmlPfad).href, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => [...document.images].every((i) => i.complete));

    if (zweck === "druck") {
      if (konsole.length) fehler.push(`${e.id}: ${konsole.join(" · ")}`);
      const m = await page.evaluate(messeSeite, { BESCHNITT_MM, SICHERHEIT_MM });

      const schibsted = m.schrift.filter((f) => f.familie.replace(/"/g, "") === "Schibsted Grotesk");
      if (!schibsted.some((f) => f.status === "loaded")) fehler.push(`${e.id}: Schibsted Grotesk nicht geladen`);
      const bereiche = schibsted.flatMap((f) => bereicheAus(f.bereich));
      const fremd = [...new Set([...m.zeichen].filter((c) => !imBereich(c.codePointAt(0), bereiche)))];
      if (fremd.length) fehler.push(`${e.id}: Zeichen ausserhalb der Schrift (Ersatzschrift im Druck): ${fremd.map((c) => `„${c}“ U+${c.codePointAt(0).toString(16).toUpperCase()}`).join(", ")}`);
      const gewichte = new Set(schibsted.map((f) => Number(f.gewicht)));
      for (const t of m.texte) {
        if (!gewichte.has(t.gewicht)) fehler.push(`${e.id}: „${t.text.slice(0, 40)}“ in Gewicht ${t.gewicht} — eingebunden sind nur ${[...gewichte].join(", ")}`);
      }

      const ganz = PNG.sync.read(await page.screenshot({ fullPage: true }));
      for (const t of ohneKontrast(ganz, m.farben, 300 / 96)) fehler.push(`${e.id}: Text hebt sich nicht vom Grund ab (gleiche Farbe) — ${t}`);
      for (const t of m.zuKlein) fehler.push(`${e.id}: Schrift unter ${MIN_PT} pt — ${t}`);
      for (const t of m.zuNah) fehler.push(`${e.id}: zu nah am Schnitt (mind. ${SICHERHEIT_MM} mm) — ${t}`);
      for (const t of new Set(m.abgeschnitten)) fehler.push(`${e.id}: Text abgeschnitten (liegt ausserhalb seines Kastens) — ${t}`);
      for (const t of m.ueberdeckt) fehler.push(`${e.id}: ${t}`);
      for (const b of m.bilder) {
        if (!b.geladen) fehler.push(`${e.id}: Bild nicht geladen — ${b.name}`);
        else if (b.dpi < MIN_DPI) fehler.push(`${e.id}: ${b.name} nur ${b.dpi} dpi (mind. ${MIN_DPI})`);
        else if (b.dpi < GUT_DPI) warnungen.push(`${e.id}: ${b.name} ${b.dpi} dpi — druckbar, ab ${GUT_DPI} dpi schärfer`);
      }

      const text = m.texte.map((t) => t.text).join("\n");
      const klein = text.toLowerCase();
      for (const v of VERBOTEN) if (klein.includes(v)) fehler.push(`${e.id}: unbelegte Zusage „${v}“ (site/tests/zusagen.test.mjs)`);
      for (const re of DOKUMENT_VERWEISE) if (re.test(text)) fehler.push(`${e.id}: Verweis auf die Trainingsgrundlagen ${re}`);
      if (/ß/.test(text)) fehler.push(`${e.id}: „ß“ — Schweizer Schreibweise ist „ss“`);
      if (/begleiter/i.test(text)) fehler.push(`${e.id}: „Begleiter“ — Suchwort ist „Trainingsplan“`);
      // Der QR-Code bringt den Code nur mit, solange die Person auf der Website
      // nicht „Nicht merken“ wählt (site/public/bewegung.js). Dann tippt sie ihn ab.
      if (aktion && !m.texte.some((t) => t.text === aktion.code)) fehler.push(`${e.id}: der Code ${aktion.code} steht nirgends für sich auf dem Flyer — wer auf der Website „Nicht merken“ wählt, muss ihn abtippen`);

      if (!m.qr) fehler.push(`${e.id}: kein QR-Code auf der Rückseite`);
      else {
        const modulMm = m.qr.breiteMm / m.qr.module;
        const codeMm = modulMm * (m.qr.module - 2 * QR_RUHEZONE);
        if (codeMm < MIN_QR_MM) fehler.push(`${e.id}: QR-Code nur ${codeMm.toFixed(1)} mm (mind. ${MIN_QR_MM})`);
        const rand = 4;
        const bild = await page.screenshot({
          clip: { x: m.qr.box.x - rand, y: m.qr.box.y - rand, width: m.qr.box.w + 2 * rand, height: m.qr.box.h + 2 * rand },
        });
        const gelesen = liesQr(bild);
        if (gelesen !== qrZiel.adresse) fehler.push(`${e.id}: QR-Code liest „${gelesen}“ statt „${qrZiel.adresse}“`);
        // Unabhängig von qrFuer nachgerechnet, am gelesenen Link.
        let link = null;
        try {
          link = new URL(gelesen);
        } catch {}
        // Jeder QR-Code führt auf die Website, nicht in die App (Fynn, 06.11.2026).
        if (link?.origin !== "https://sniixx.com") fehler.push(`${e.id}: QR-Code führt auf „${link?.origin ?? gelesen}“ statt auf https://sniixx.com`);
        // Die Kampagne folgt dem Ort dieses Flyers.
        const kampagne = link?.searchParams.get("utm_campaign") ?? null;
        const sollKampagne = `flyer-${e.ort ?? ORT_ALLE ?? "a5"}`;
        if (kampagne !== sollKampagne) fehler.push(`${e.id}: QR-Kampagne „${kampagne}“ statt „${sollKampagne}“ (entwuerfe.json „ort“)`);
        // Mit Aktionscode: der Code im gelesenen Link ist der gedruckte.
        if (aktion) {
          const mitgegeben = link?.searchParams.get("einladung") ?? null;
          if (mitgegeben !== aktion.code) fehler.push(`${e.id}: QR-Code bringt den Code „${mitgegeben}“ mit statt „${aktion.code}“`);
        }
        e.qr = { codeMm: Math.round(codeMm * 10) / 10, modulMm: Math.round(modulMm * 100) / 100, gelesen };
      }
      e.messung = m;

      const pdfPfad = path.join(AUSGABE, `sniixx-flyer-a5-${e.id}-${DATENFORMAT}.pdf`);
      const pdf = await page.pdf({ path: pdfPfad, width: `${SEITE_MM.breite}mm`, height: `${SEITE_MM.hoehe}mm`, printBackground: true, preferCSSPageSize: true });
      const p = pdfSeiten(pdf);
      if (p.seiten !== 2) fehler.push(`${e.id}: PDF hat ${p.seiten} Seiten statt 2`);
      if (p.type3 > 0) fehler.push(`${e.id}: ${p.type3} Type-3-Schrift(en) im PDF — variable Schrift? Nur feste Schnitte einbinden`);
      if (p.eingebettet === 0) fehler.push(`${e.id}: keine eingebettete Schrift im PDF`);
      for (const [b, h] of p.formate) {
        if (Math.abs(b - SEITE_MM.breite) > 0.3 || Math.abs(h - SEITE_MM.hoehe) > 0.3) fehler.push(`${e.id}: PDF-Seite ${b.toFixed(1)} × ${h.toFixed(1)} mm statt ${SEITE_MM.breite} × ${SEITE_MM.hoehe}`);
      }
      e.pdf = { pfad: pdfPfad, kb: Math.round(pdf.length / 1024), seiten: p.seiten };
    } else {
      const seiten = page.locator(".seite");
      for (let i = 0; i < (await seiten.count()); i++) {
        const b = await seiten.nth(i).boundingBox();
        const name = i === 0 ? "vorne" : "hinten";
        const datei = path.join(AUSGABE, `${e.id}-${name}.png`);
        await page.screenshot({
          path: datei,
          clip: { x: b.x + beschnittPx, y: b.y + beschnittPx, width: b.width - 2 * beschnittPx, height: b.height - 2 * beschnittPx },
        });
        vorschauBilder.push({ id: e.id, titel: e.titel, seite: name, datei });
      }
    }
    await page.close();
  }
}

// Übersicht: je Entwurf Vorder- und Rückseite nebeneinander.
if (vorschauBilder.length) {
  const gruppen = entwuerfe.map((e) => ({ e, bilder: vorschauBilder.filter((b) => b.id === e.id) }));
  const uebersicht =
    `<!doctype html><html><head><meta charset="utf-8"><style>` +
    [400, 800].map((g) => `@font-face{font-family:S;src:url("${pathToFileURL(path.join(DRUCK, `schriften/schibsted-${g}.ttf`)).href}");font-weight:${g}}`).join("") +
    `body{margin:0;padding:40px;background:#e9e4e2;font-family:S,sans-serif;color:#1c1414;display:flex;gap:56px;align-items:flex-start}` +
    `.e{display:flex;flex-direction:column;gap:14px}.e h2{margin:0;font-size:22px;font-weight:800;letter-spacing:-.01em}` +
    `.p{display:flex;gap:18px}.p img{width:296px;height:420px;display:block;box-shadow:0 2px 3px rgba(26,15,14,.12),0 14px 30px rgba(26,15,14,.14)}` +
    `.p span{display:block;margin-top:8px;font-size:13px;color:#5c5250}</style></head><body>` +
    gruppen
      .map(
        ({ e, bilder }) =>
          `<div class="e"><h2>${esc(e.titel)}</h2><div class="p">${bilder
            .map((b) => `<div><img src="${pathToFileURL(b.datei).href}"><span>${b.seite === "vorne" ? "Vorderseite" : "Rückseite"}</span></div>`)
            .join("")}</div></div>`,
      )
      .join("") +
    `</body></html>`;
  const pfad = path.join(AUSGABE, "vorschau.html");
  writeFileSync(pfad, uebersicht);
  const page = await vorschau.newPage();
  await page.setViewportSize({ width: 80 + gruppen.length * 666 - 56, height: 560 });
  await page.goto(pathToFileURL(pfad).href, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(AUSGABE, "vorschau.png"), fullPage: true });

  // Nur die Vorderseiten nebeneinander — zum Vergleichen von Entwürfen.
  const vorne = vorschauBilder.filter((b) => b.seite === "vorne");
  const vergleich = uebersicht
    .replace(/<body>[\s\S]*<\/body>/, () =>
      `<body>${vorne
        .map((b) => `<div class="e"><h2>${esc(b.titel)}</h2><div class="p"><div><img src="${pathToFileURL(b.datei).href}"></div></div></div>`)
        .join("")}</body>`,
    );
  const vergleichPfad = path.join(AUSGABE, "vorderseiten.html");
  writeFileSync(vergleichPfad, vergleich);
  await page.setViewportSize({ width: 80 + vorne.length * 352 - 56, height: 560 });
  await page.goto(pathToFileURL(vergleichPfad).href, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(AUSGABE, "vorderseiten.png"), fullPage: true });
  await page.close();
}

await browser.close();

// ── 7. Bericht ───────────────────────────────────────────────────────────

for (const e of entwuerfe) {
  if (!e.messung) continue;
  const kleinste = Math.min(...e.messung.texte.map((t) => t.pt));
  const bilder = e.messung.bilder.map((b) => `${b.name} ${b.dpi} dpi`).join(", ");
  console.log(
    `${e.id}: PDF ${e.pdf?.kb ?? "?"} KB, ${e.pdf?.seiten ?? "?"} Seiten · kleinste Schrift ${kleinste} pt · ${bilder || "keine Bilder"}` +
      (e.qr ? ` · QR ${e.qr.codeMm} mm (Modul ${e.qr.modulMm} mm) gelesen ${e.qr.gelesen === e.qrZiel.adresse ? "ok" : "FALSCH"}` : "") +
      `\n    QR → ${e.qrZiel.adresse} (Kanal ${e.qrZiel.kanal})`,
  );
}
for (const w of warnungen) console.log(`Warnung: ${w}`);
if (fehler.length) {
  for (const f of fehler) console.error(`FEHLER: ${f}`);
  process.exit(1);
}
console.log(`ok — ${path.relative(REPO, AUSGABE)}/`);
