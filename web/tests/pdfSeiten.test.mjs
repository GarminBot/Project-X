// Ein PDF geht seit dem 20.12.2026 als SEITENBILDER an Mistral 5 Flash
// (lib/pdfSeiten.ts, lib/trainingHistory.ts). Der Grund steht an MISTRAL_FLASH
// in lib/llm/modelle.ts: ein Kalender, der die Art der Einheit nur ueber die
// Farbe zeigt, las die Texterkennung in 0 bis 12 von 28 Tagen richtig, die
// Seitenbilder in 28 von 28.
//
// Diese Tests halten fest:
//   - das Zeichnen selbst: Farbe kommt an, und eine NICHT eingebettete
//     Schrift (Helvetica) wird aus den Ersatzschriften von pdf.js gezeichnet.
//     Fehlen sie, muss pdfAlsSeitenbilder ok:false melden: auf Vercel kaeme
//     sonst eine Seite ohne Text beim Modell an. Die dunklen Pixel allein
//     pruefen das NICHT — unter Windows springen die Systemschriften ein
//     (Gegenprobe 20.12.2026: Ersatzschriften-Pfad verbogen, Pixel-Test
//     blieb gruen). Rot wird er erst ueber ok:false aus `missingFile`.
//   - die Grenzen: zu viele Seiten oder ein kaputtes PDF -> ok:false statt Wurf.
//   - der Weg zum Modell: Mistral bekommt Bilder ohne Texterkennung, GLM das
//     PDF mit Texterkennung, und ein PDF, das sich nicht zeichnen laesst,
//     geht trotzdem hinaus (Rueckfall auf die Texterkennung).
//   - der Deploy: die Dateien, die pdf.js zur Laufzeit liest, sind im
//     Tracing, und pdf.js laeuft ungebuendelt.
import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { createCanvas, loadImage } from "@napi-rs/canvas";

process.env.ENABLE_OPENROUTER = "1";
process.env.LLM_BACKOFF_MS = "10";
process.env.OPENROUTER_API_KEY ??= "sk-or-test-nur-fuer-den-mock";

const { pdfAlsSeitenbilder, PDF_BILD_LANGE_KANTE_PX } = await import("../lib/pdfSeiten.ts");
const { lesestoffFuer, extractTrainingHistoryFromDokument } = await import("../lib/trainingHistory.ts");
const { GLM, MISTRAL_FLASH, liestPdfAlsSeitenbilder } = await import("../lib/llm/modelle.ts");
const { _sicherungZuruecksetzen } = await import("../lib/llm/rueckfall.ts");

// Abgefangene OpenRouter-Anfragen. Kein Netz: alles andere scheitert laut.
const echterFetch = globalThis.fetch;
let anfragen = [];
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (!u.includes("openrouter.ai")) return new Response("mock: fremder host", { status: 500 });
  const body = JSON.parse(init?.body ?? "{}");
  anfragen.push(body);
  return new Response(
    JSON.stringify({
      model: body.model,
      provider: "TestProvider",
      choices: [{ message: { content: JSON.stringify({ text: "Woche ab 07.12.: Montag Ruhetag, Dienstag 60 Minuten Intervalle.", werte: null }) }, finish_reason: "stop" }],
      usage: { prompt_tokens: 10, completion_tokens: 5 },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
};
after(() => {
  globalThis.fetch = echterFetch;
});
beforeEach(() => {
  anfragen = [];
  _sicherungZuruecksetzen();
});

/** A4 hoch: oben links ein rotes Feld, darunter Text in Helvetica (nicht eingebettet). */
async function testPdf(seiten = 1) {
  const doc = await PDFDocument.create();
  const helvetica = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < seiten; i++) {
    const p = doc.addPage([595.28, 841.89]);
    p.drawRectangle({ x: 50, y: 641.89, width: 200, height: 150, color: rgb(0.9, 0.1, 0.1) });
    p.drawText("Woche ab 07.12.: Montag Ruhetag, Dienstag Intervalle", { x: 50, y: 560, size: 28, font: helvetica, color: rgb(0, 0, 0) });
  }
  return Buffer.from(await doc.save()).toString("base64");
}

async function pixel(seite) {
  const bild = await loadImage(Buffer.from(seite.base64, "base64"));
  const c = createCanvas(bild.width, bild.height);
  const ctx = c.getContext("2d");
  ctx.drawImage(bild, 0, 0);
  return { breite: bild.width, hoehe: bild.height, daten: ctx.getImageData(0, 0, bild.width, bild.height).data };
}

const KAPUTT = Buffer.from("%PDF-1.4 das ist kein PDF").toString("base64");

test("pdfAlsSeitenbilder zeichnet Farbe und eine nicht eingebettete Schrift", async () => {
  const r = await pdfAlsSeitenbilder(await testPdf(1));
  assert.equal(r.ok, true, r.ok ? "" : r.grund);
  assert.equal(r.seitenzahl, 1);
  assert.equal(r.seiten[0].mediaType, "image/png");

  const { breite, hoehe, daten } = await pixel(r.seiten[0]);
  // Die lange Kante bestimmt die Groesse (A4 bei rund 150 dpi).
  assert.ok(Math.abs(Math.max(breite, hoehe) - PDF_BILD_LANGE_KANTE_PX) <= 1, `${breite}x${hoehe}`);
  const f = breite / 595.28;
  const an = (x, y) => {
    const i = (Math.round(y * f) * breite + Math.round(x * f)) * 4;
    return [daten[i], daten[i + 1], daten[i + 2]];
  };
  // Mitte des roten Felds (PDF-Koordinaten von unten, Bild von oben).
  const [r1, g1, b1] = an(150, 841.89 - 716.89);
  assert.ok(r1 > 200 && g1 < 60 && b1 < 60, `das rote Feld kam als ${r1},${g1},${b1} an`);
  // Ausserhalb: weiss, nicht durchsichtig-schwarz.
  const [r2, g2, b2] = an(500, 50);
  assert.ok(r2 > 245 && g2 > 245 && b2 > 245, `der Hintergrund kam als ${r2},${g2},${b2} an`);

  // Die Textzeile: dunkle Pixel im Band der Schrift. Ohne Ersatzschrift
  // bliebe das Band weiss.
  let dunkel = 0;
  const y0 = Math.round((841.89 - 595) * f), y1 = Math.round((841.89 - 555) * f);
  for (let y = y0; y < y1; y++) {
    for (let x = Math.round(50 * f); x < Math.round(545 * f); x++) {
      const i = (y * breite + x) * 4;
      if (daten[i] < 80 && daten[i + 1] < 80 && daten[i + 2] < 80) dunkel++;
    }
  }
  assert.ok(dunkel > 2000, `nur ${dunkel} dunkle Pixel in der Textzeile — die Schrift wurde nicht gezeichnet`);
});

test("zu viele Seiten und ein kaputtes PDF: ok:false statt Wurf", async () => {
  const zuViele = await pdfAlsSeitenbilder(await testPdf(3), { maxSeiten: 2 });
  assert.equal(zuViele.ok, false);
  assert.equal(zuViele.seitenzahl, 3, "die Seitenzahl gehoert in die Meldung");

  const kaputt = await pdfAlsSeitenbilder(KAPUTT);
  assert.equal(kaputt.ok, false);
  assert.ok(kaputt.grund.length > 0);
});

test("lesestoffFuer: wer welches Dokument wie bekommt", async (t) => {
  const pdf = { art: "dokument", mediaType: "application/pdf", base64: await testPdf(2) };

  await t.test("nur Mistral liest ein PDF als Seitenbilder", () => {
    assert.equal(liestPdfAlsSeitenbilder(MISTRAL_FLASH), true);
    assert.equal(liestPdfAlsSeitenbilder(GLM), false, "GLM verlor im Lesetest die Farben — fuer GLM bleibt es beim Text");
  });

  await t.test("Mistral: alle Seiten als Bilder, der Auftrag nennt ihre Zahl und die Grafiken", async () => {
    const l = await lesestoffFuer(pdf, MISTRAL_FLASH);
    assert.equal(l.seitenbilder, 2);
    assert.deepEqual(l.teile.map((x) => x.art), ["bild", "bild"]);
    assert.match(l.auftrag, /alle 2 Seiten/);
    assert.match(l.auftrag, /Legende/);
  });

  await t.test("GLM: das PDF selbst, die Texterkennung liest es", async () => {
    const l = await lesestoffFuer(pdf, GLM);
    assert.deepEqual(l.teile, [pdf]);
    assert.equal(l.seitenbilder, 0);
  });

  await t.test("laesst es sich nicht zeichnen, geht das PDF trotzdem hinaus", async () => {
    const kaputt = { art: "dokument", mediaType: "application/pdf", base64: KAPUTT };
    const l = await lesestoffFuer(kaputt, MISTRAL_FLASH);
    assert.deepEqual(l.teile, [kaputt]);
  });

  await t.test("ein Foto geht, wie es ist", async () => {
    const foto = { art: "bild", mediaType: "image/png", base64: "aGFsbG8=" };
    const l = await lesestoffFuer(foto, MISTRAL_FLASH);
    assert.deepEqual(l.teile, [foto]);
    assert.match(l.auftrag, /Foto/);
  });
});

test("die Anfrage an Mistral: Seitenbilder, keine Texterkennung, 100'000 Tokens", async () => {
  const r = await extractTrainingHistoryFromDokument({ art: "dokument", mediaType: "application/pdf", base64: await testPdf(2) });
  assert.equal(r.ok, true, r.ok ? "" : r.error);
  assert.equal(anfragen.length, 1);
  const a = anfragen[0];
  assert.equal(a.model, MISTRAL_FLASH);
  assert.equal(a.max_tokens, 100_000);
  const teile = a.messages.at(-1).content;
  assert.equal(teile.filter((x) => x.type === "image_url").length, 2, "jede Seite ein Bild");
  assert.match(teile.find((x) => x.type === "image_url").image_url.url, /^data:image\/png;base64,/);
  assert.equal(teile.some((x) => x.type === "file"), false, "das PDF selbst geht nicht mehr mit");
  assert.ok(!("plugins" in a), "ohne PDF keine Texterkennung — sie kostet und liest die Farben nicht");
  // Mistral denkt Pflicht: es muss ein Aufwand hinaus, kein enabled:false.
  assert.notEqual(a.reasoning?.enabled, false);
  assert.equal(a.provider?.only?.[0] ?? a.provider?.order?.[0], "mistral");
});

test("ein PDF, das sich nicht zeichnen laesst, liest die Texterkennung", async () => {
  await extractTrainingHistoryFromDokument({ art: "dokument", mediaType: "application/pdf", base64: KAPUTT });
  assert.ok(anfragen.length >= 1);
  const a = anfragen[0];
  assert.equal(a.model, MISTRAL_FLASH);
  assert.equal(a.messages.at(-1).content.some((x) => x.type === "file"), true);
  assert.deepEqual(a.plugins, [{ id: "file-parser", pdf: { engine: "mistral-ocr" } }]);
});

test("Deploy: was pdf.js zur Laufzeit liest, ist im Tracing, und es laeuft ungebuendelt", async () => {
  // Next.js verfolgt nur importierte Module, keine per Dateipfad gelesenen
  // Dateien. pdf.js liest Ersatzschriften, Decoder (wasm), Zeichentabellen
  // und Farbprofile per Pfad — fehlen sie im Deploy, sieht das Modell eine
  // Seite ohne Text, und niemand merkt es.
  const { default: cfg } = await import("../next.config.ts");
  const alle = Object.values(cfg.outputFileTracingIncludes ?? {}).flat();
  for (const ordner of ["standard_fonts", "wasm", "cmaps", "iccs"]) {
    const muster = `node_modules/pdfjs-dist/${ordner}/*`;
    assert.ok(alle.includes(muster), `${muster} fehlt im Tracing`);
    const pfad = new URL(`../node_modules/pdfjs-dist/${ordner}/`, import.meta.url);
    assert.ok(existsSync(pfad) && readdirSync(pfad).length > 0, `${ordner} gibt es in pdfjs-dist nicht (mehr) — Pfad in lib/pdfSeiten.ts pruefen`);
  }
  for (const paket of ["pdfjs-dist", "@napi-rs/canvas"]) {
    assert.ok(cfg.serverExternalPackages?.includes(paket), `${paket} muss ungebuendelt laufen`);
  }
  // Und der Code liest genau diese Ordner.
  const quelle = readFileSync(new URL("../lib/pdfSeiten.ts", import.meta.url), "utf8");
  for (const ordner of ["standard_fonts", "wasm", "cmaps", "iccs"]) {
    assert.match(quelle, new RegExp(`pdfjsOrdner\\("${ordner}"\\)`), `lib/pdfSeiten.ts liest ${ordner} nicht mehr ueber pdfjsOrdner`);
  }
});
