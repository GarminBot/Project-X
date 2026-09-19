// Die Quellenangabe im Kartenbild muss LESBAR sein — nicht bloss vorhanden.
//
// Anlass: am 19.09.2026 stand auf dem Dashboard unten links ein dunkler Kasten
// mit elf Ersatzrechtecken statt "© swisstopo". Vercels Node-Container findet
// eine Schrift ohne lateinische Glyphen, und librsvg zeichnet dann je Zeichen
// ein Kaestchen. Die bestehende Lesbarkeitspruefung bestand trotzdem, weil die
// Raender dieser Kaestchen helle Pixel sind — der dritte hohle Waechter in
// derselben Funktion.
//
// Zwei Zusagen werden hier festgehalten:
//   1. Ersatzrechtecke fallen durch, echter Text besteht.
//   2. Die Schrift wird MITGELIEFERT statt vom Container erhofft.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";

const W = 900, H = 560, BAR = 26;

/**
 * Eine helle, strukturierte Flaeche mit abgedunkeltem Balken — wie eine
 * Landeskarte. Der Inhalt des Balkens kommt als SVG-Bruchstueck herein.
 */
async function balken(inhalt) {
  const { default: sharp } = await import("sharp");
  const roh = Buffer.alloc(W * H * 3);
  for (let i = 0; i < roh.length; i += 3) {
    const pix = i / 3, x = pix % W, y = (pix / W) | 0;
    const w = ((x >> 4) + (y >> 4)) % 3 === 0 ? 235 : 150 + ((x * 7 + y * 13) % 60);
    roh[i] = roh[i + 1] = roh[i + 2] = w;
  }
  const karte = await sharp(roh, { raw: { width: W, height: H, channels: 3 } }).jpeg().toBuffer();
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">` +
    `<rect x="0" y="${H - BAR}" width="${W}" height="${BAR}" fill="#000" fill-opacity="0.5"/>` +
    inhalt +
    "</svg>";
  return sharp(karte).composite([{ input: Buffer.from(svg) }]).jpeg({ quality: 88 }).toBuffer();
}

/**
 * Ersatzrechtecke, wie librsvg sie ohne passende Glyphen zeichnet: ein hohler
 * Kasten je Zeichen, alle gleich hoch, alle auf derselben Grundlinie.
 *
 * Nachgebaut statt nachgestellt: eine Testumgebung OHNE Schriften laesst sich
 * nur ueber FONTCONFIG_FILE erzwingen, das prozessweit und nur beim ersten
 * Rastern wirkt — ein Test davon waere von der Reihenfolge der Testdatei
 * abhaengig. Die Geometrie ist das, worauf es ankommt, und die ist hier exakt.
 *
 * Masse aus dem echten Fall gemessen (14 px Schrift, "© swisstopo"):
 * Oberkante 27, Unterkante 38 — elf Kaestchen von 11 x 8 Pixeln.
 */
function ersatzRechtecke(anzahl = 11, x0 = 10, oben = H - BAR + 5, hoch = 11, breit = 8) {
  let s = "";
  for (let i = 0; i < anzahl; i++) {
    s += `<rect x="${x0 + i * (breit + 2)}" y="${oben}" width="${breit}" height="${hoch}" fill="none" stroke="#ffffff" stroke-width="1"/>`;
  }
  return s;
}

function textZeile(text, groesse = 14) {
  return `<text x="10" y="${H - 8}" fill="#ffffff" font-family="Geist, sans-serif" font-size="${groesse}">${text}</text>`;
}

test("Die Quellenangabe muss lesbar gerendert sein", async (t) => {
  const { attributionLesbar } = await import("../lib/routeBild.ts");
  const { schriftBereitstellen } = await import("../lib/schrift.ts");
  schriftBereitstellen();

  await t.test("Ersatzrechtecke fallen durch", async () => {
    // DIE ZUSAGE. Ohne sie liefe eine Lizenzverletzung unbemerkt in Produktion:
    // der Athlet sieht die Karte, swisstopos Bedingung ist nicht erfuellt.
    assert.equal(await attributionLesbar(await balken(ersatzRechtecke()), W, H), false);
  });

  await t.test("die Helligkeit ALLEIN wuerde sie durchlassen", async () => {
    // Der Beleg, warum die Formpruefung noetig ist — analog zum Beleg, warum
    // die Streuung allein den Leerfall nicht erkennt. Gemessen am echten Bild:
    // 396 helle Pixel bei einer Schwelle von 40.
    const { default: sharp } = await import("sharp");
    const bild = await balken(ersatzRechtecke());
    const px = await sharp(bild)
      .extract({ left: 0, top: H - BAR + 4, width: 500, height: BAR - 4 })
      .greyscale().raw().toBuffer();
    let hell = 0;
    for (const v of px) if (v > 200) hell++;
    assert.ok(hell >= 40, `Ersatzrechtecke ergeben ${hell} helle Pixel — die alte Pruefung bestand damit`);
  });

  await t.test("echter Text besteht weiterhin", async () => {
    // Regression: die schaerfere Pruefung darf keine echte Angabe ablehnen.
    // "© IGN" ist die kuerzeste im Projekt und damit der bindende Fall.
    assert.equal(await attributionLesbar(await balken(textZeile("© IGN")), W, H), true);
    assert.equal(await attributionLesbar(await balken(textZeile("© swisstopo")), W, H), true);
    assert.equal(
      await attributionLesbar(await balken(textZeile("© CNES, Spot Image, swisstopo, NPOC")), W, H),
      true,
    );
  });

  await t.test("der Leerfall faellt weiterhin durch", async () => {
    assert.equal(await attributionLesbar(await balken(""), W, H), false);
  });
});

test("Die Schrift wird mitgeliefert, nicht vom Container erhofft", async (t) => {
  const datei = "assets/schrift/Geist-Regular.ttf";

  await t.test("die Schriftdatei liegt im Repo", () => {
    assert.ok(existsSync(datei), `${datei} fehlt — ohne sie zeichnet Vercel Ersatzrechtecke`);
    const kb = statSync(datei).size / 1024;
    assert.ok(kb > 50 && kb < 400, `unerwartete Groesse: ${kb.toFixed(0)} KB`);
  });

  await t.test("der Lizenztext liegt daneben", () => {
    // Die SIL Open Font License verlangt, dass der Lizenztext mit der Schrift
    // weitergegeben wird. Ohne ihn waere die Weitergabe unzulaessig.
    const lizenz = readFileSync("assets/schrift/LICENSE-Geist.txt", "utf8");
    assert.match(lizenz, /SIL OPEN FONT LICENSE/i);
    assert.match(lizenz, /Copyright \(c\) 2023 Vercel/);
  });

  await t.test("das Deploy nimmt sie mit", () => {
    // Next verfolgt nur IMPORTIERTE Module. Eine Datei, die zur Laufzeit ueber
    // einen Pfad gelesen wird, fehlt ohne diesen Eintrag im Lambda — und
    // lokal faellt das nie auf.
    const cfg = readFileSync("next.config.ts", "utf8");
    assert.match(cfg, /assets\/schrift\/\*\.ttf/, "outputFileTracingIncludes nennt die Schrift nicht");
  });

  await t.test("jede eingebrannte Beschriftung zeigt auf sie", () => {
    const rb = readFileSync("lib/routeBild.ts", "utf8");
    const familien = rb.match(/font-family="[^"]*"/g) ?? [];
    assert.ok(familien.length >= 3, "zu wenige Beschriftungen gefunden — Suchmuster pruefen");
    for (const f of familien) {
      assert.match(f, /\$\{SCHRIFT_FAMILIE\}/, `zeigt nicht auf die mitgelieferte Schrift: ${f}`);
    }
  });

  await t.test("sie wird vor dem Rastern bereitgestellt", async () => {
    // fontconfig liest seine Konfiguration genau EINMAL. Steht der Aufruf
    // hinter dem ersten sharp-Render, ist er wirkungslos.
    const rb = readFileSync("lib/routeBild.ts", "utf8");
    for (const block of rb.split("try {").slice(1)) {
      if (!block.includes('await import("sharp")')) continue;
      if (!block.includes("Buffer.from(svg)")) continue; // liest nur ein fertiges Bild
      const vorher = rb.slice(0, rb.indexOf(block));
      const letzterAufruf = vorher.lastIndexOf("schriftBereitstellen()");
      const letzterSvgBau = Math.max(vorher.lastIndexOf("routeAlsSvg("), vorher.lastIndexOf("kartenAufsatzSvg("));
      assert.ok(
        letzterAufruf > letzterSvgBau && letzterAufruf > 0,
        "vor dieser Renderstelle fehlt schriftBereitstellen()",
      );
    }
  });

  await t.test("schriftBereitstellen findet sie und setzt fontconfig", async () => {
    const { schriftBereitstellen, SCHRIFT_FAMILIE } = await import("../lib/schrift.ts");
    assert.equal(SCHRIFT_FAMILIE, "Geist");
    assert.equal(schriftBereitstellen(), true, "die Schrift wurde nicht gefunden");
    assert.ok(process.env.FONTCONFIG_FILE, "FONTCONFIG_FILE ist nicht gesetzt");
    const conf = readFileSync(process.env.FONTCONFIG_FILE, "utf8");
    assert.match(conf, /<dir>/);
    assert.match(conf, /<cachedir>/);
  });
});
