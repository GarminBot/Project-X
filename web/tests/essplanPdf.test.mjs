// Einkaufsliste und Essensplan als PDF (28.09.2026).
//
// Gewuenscht: "dass man sagen kann, dass man den Menuplan als Einkaufsliste
// herunterladen kann" — mit zwei Vorlagen fuer das Aussehen. Entschieden:
// zwei getrennte Dateien in den Farben der App, ohne Rezepte, Mengen fuer
// 1-6 Personen; im Chat auf Wunsch (Telegram: die Datei, Web: ein Link), dazu
// Knoepfe auf /ernaehrung und in Telegram (/essplan, Wochenplan-Nachricht).
//
// Geprueft: die reinen Bausteine (Zeichen, Zeilen, Spalten, Karten), der Text
// in den ECHTEN PDF-Bytes (Inhaltsstroeme entpackt, WinAnsi zurueckgelesen),
// die Marker und Knoepfe, und die Wege ueber die lokale Datenbank — Werkzeug,
// Telegram (Datei und Knopf) und die Chat-Schleife mit einem abgefangenen
// Modell, das pdf aufruft. Jedes Netz ausser Telegram und OpenRouter laesst
// den Test scheitern.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { inflateSync } from "node:zlib";

process.env.APP_URL = "https://sniixx.com";
process.env.TELEGRAM_BOT_TOKEN = "123:pdf";
process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";
process.env.SESSION_SECRET ??= "test-sitzung-geheimnis-pdf";
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}

// Alle schweren Module VOR dem ersten Datenbank-Test laden (siehe
// tests/stripeWebhook.test.mjs: ein spaeter Import blockiert sonst den ersten
// Verbindungsaufbau).
const { PDFDocument, StandardFonts } = await import("pdf-lib");
const { db } = await import("../db/index.ts");
const { users, athleteProfiles, connections, rateLimits, coachMessages } = await import("../db/schema.ts");
const { and, eq, inArray } = await import("drizzle-orm");
const E = await import("../lib/essplan.ts");
const D = await import("../lib/essplanDatei.ts");
const P = await import("../lib/essplanPdf.ts");
const { leseMarker, strippeMarker, ohneCodeMarker, trenneBeilagen, mitBeilagen, pdfMarker } = await import("../lib/chatMarker.ts");
const T = await import("../lib/telegramTasten.ts");
const { speichereEssplan } = await import("../lib/essplanRepo.ts");
const { executeEssplanTool } = await import("../lib/essplanTool.ts");
const { ladeEssplanPdf, pdfBeschriftung } = await import("../lib/essplanPdfLaden.ts");
const { handleTelegramUpdate, sendMessage } = await import("../lib/telegram.ts");
const { askCoach } = await import("../lib/chatbot.ts");
const { PROAKTIV_WERKZEUGE } = await import("../lib/proaktivRunde.ts");
const { getAthleteProfile } = await import("../lib/repo.ts");
const { todayIsoIn } = await import("../lib/time.ts");
const { erstelleEssplan } = await import("../lib/essplanErstellen.ts");

// ── Netz ────────────────────────────────────────────────────────────────────

const echtesFetch = globalThis.fetch;
let telegram = [];
let modellAntworten = [];
let modellAnfragen = [];
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.startsWith("https://api.telegram.org/")) {
    const methode = u.split("/").pop();
    if (init?.body instanceof FormData) {
      const datei = init.body.get("document");
      telegram.push({
        methode,
        form: {
          chat_id: init.body.get("chat_id"),
          caption: init.body.get("caption"),
          name: datei?.name,
          typ: datei?.type,
          bytes: datei ? new Uint8Array(await datei.arrayBuffer()) : null,
        },
      });
    } else {
      telegram.push({ methode, rumpf: init?.body ? JSON.parse(init.body) : {} });
    }
    return json({ ok: true, result: methode === "sendMessage" ? { message_id: 1 } : true });
  }
  if (u.includes("openrouter.ai")) {
    const body = JSON.parse(init?.body ?? "{}");
    modellAnfragen.push(body);
    const naechste = modellAntworten.shift() ?? { content: "Alles klar." };
    return json({
      model: body.model,
      provider: "TestProvider",
      choices: [
        {
          message: { role: "assistant", content: naechste.content ?? null, ...(naechste.tool_calls ? { tool_calls: naechste.tool_calls } : {}) },
          finish_reason: naechste.tool_calls ? "tool_calls" : "stop",
        },
      ],
      usage: { prompt_tokens: 100, completion_tokens: 20 },
    });
  }
  throw new Error(`Netz ist in diesem Test gesperrt: ${u}`);
};

const konten = [];
after(async () => {
  globalThis.fetch = echtesFetch;
  if (konten.length > 0) {
    await db.delete(rateLimits).where(inArray(rateLimits.schluessel, konten));
    for (const id of konten) await db.delete(users).where(eq(users.id, id));
  }
});

// ── Bausteine ───────────────────────────────────────────────────────────────

const START = "2026-09-28";
const zeitraum = E.planZeitraum(START);

function inhalt({ personen = 1, sonderzeichen = false, artikelJeKategorie = null } = {}) {
  return {
    tage: zeitraum.map((datum, i) => ({
      datum,
      fokus: i === 0 ? "Longrun: vorher Kohlenhydrate, danach Protein." : "Normaler Tag.",
      mahlzeiten: [
        {
          art: "fruehstueck",
          gericht: sonderzeichen ? "Porridge → mit Beeren 🍓 und Nüssen ↔ Mandeln" : "Haferflocken mit Milch und Banane",
          portion: "80 g Haferflocken, 300 ml Milch, 1 Banane",
          proteinG: 25,
          zeitpunkt: null,
          ...(personen > 1 ? { fuerAlle: "240 g Haferflocken, 900 ml Milch, 3 Bananen" } : {}),
        },
        { art: "mittag", gericht: `Reste Tag ${i + 1}`, portion: "1 Portion", proteinG: 30, zeitpunkt: null },
        { art: "abend", gericht: `Pasta Bolognese ${i + 1}`, portion: "120 g Nudeln, 150 g Hackfleisch", proteinG: 40, zeitpunkt: null },
        { art: "snack", gericht: "Quark mit Apfel", portion: "150 g Quark", proteinG: 18, zeitpunkt: "vor dem Training" },
      ],
    })),
    einkaufsliste: [
      {
        kategorie: "Gemüse & Früchte",
        artikel: (artikelJeKategorie
          ? Array.from({ length: artikelJeKategorie }, (_, i) => ({ name: `Gemüse ${i + 1}`, menge: `${i + 1}00 g` }))
          : [
              { name: "Bananen", menge: personen > 1 ? "18 Stück" : "6 Stück" },
              { name: "Rüebli", menge: "500 g" },
              { name: sonderzeichen ? "Äpfel ≈ 1 kg (Gala) ✓" : "Äpfel", menge: "4 Stück" },
            ]),
      },
      { kategorie: "Milchprodukte & Eier", artikel: [{ name: "Milch", menge: "2.5 l" }, { name: "Magerquark", menge: "600 g" }] },
      { kategorie: "Vorrat", artikel: [{ name: "Olivenöl", menge: "Vorrat prüfen" }, { name: "Linsen", menge: "600 g Dose / 300 g trocken" }] },
    ],
    tipps: ["Sonntag Reis vorkochen.", "Reste abgedeckt in den Kühlschrank."],
  };
}

function grundlage(personen = 1) {
  return {
    proteinZielG: 110,
    proteinHerkunft: "aus deinen Ernährungszielen",
    fehlend: [],
    tage: zeitraum.map((datum, i) => ({
      datum,
      training: i === 0 ? "Longrun 75 Min." : i === 5 ? "Ruhetag" : "Lockerer Lauf 45 Min.",
      kcal: 2800,
      trinkenMinMl: 2500,
      trinkenMaxMl: 3000,
    })),
    ...(personen > 1 ? { personen } : {}),
  };
}

const plan = (o = {}) => ({ start: START, inhalt: inhalt(o), grundlage: grundlage(o.personen ?? 1), erstelltAm: new Date() });

/** Messer fuer die reinen Tests: jedes Zeichen halb so breit wie die Schrift hoch. */
const miss = (text, groesse) => text.length * groesse * 0.5;

// Zurueck von WinAnsi-Bytes zu Zeichen (0x80-0x9F sind die 27 Sonderzeichen).
const WIN_ANSI_80 = [
  0x20ac, null, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039, 0x0152, null, 0x017d, null, null, 0x2018,
  0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x02dc, 0x2122, 0x0161, 0x203a, 0x0153, null, 0x017e, 0x0178,
];

/** Alle gesetzten Texte einer PDF-Datei, in Zeichenreihenfolge. */
function pdfTexte(bytes) {
  const roh = Buffer.from(bytes).toString("latin1");
  const texte = [];
  for (const m of roh.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    let inhalt = m[1];
    try {
      inhalt = inflateSync(Buffer.from(m[1], "latin1")).toString("latin1");
    } catch {
      // unkomprimiert
    }
    for (const t of inhalt.matchAll(/<([0-9A-Fa-f]*)>\s*Tj/g)) {
      let s = "";
      for (let i = 0; i < t[1].length; i += 2) {
        const b = parseInt(t[1].slice(i, i + 2), 16);
        s += String.fromCodePoint(b >= 0x80 && b <= 0x9f ? (WIN_ANSI_80[b - 0x80] ?? 0x3f) : b);
      }
      texte.push(s);
    }
  }
  return texte;
}

// ── Rein: Namen, Zeichen, Zeilen ────────────────────────────────────────────

test("Dateiname, Zeitraum, Pfad: nur ASCII im Namen, ohne Wochentag wie in der Vorlage", () => {
  assert.equal(D.pdfDateiname("einkaufsliste", START), "Einkaufsliste-28.09-04.10.pdf");
  assert.equal(D.pdfDateiname("essensplan", "2026-12-29"), "Essensplan-29.12-04.01.pdf", "ueber den Jahreswechsel");
  assert.equal(D.zeitraumKurz(START), "28.09.–04.10.");
  assert.equal(D.pdfPfad("essensplan", START), "/api/ernaehrung/pdf?art=essensplan&start=2026-09-28");
  assert.equal(D.pdfKnopfText("einkaufsliste"), "Einkaufsliste (PDF)");
  assert.ok(D.istPdfArt("essensplan") && !D.istPdfArt("rezepte") && !D.istPdfArt(undefined));
  assert.ok(D.istIsoTag("2026-09-28") && !D.istIsoTag("2026-9-28") && !D.istIsoTag("2026-13-45x") && !D.istIsoTag(null));
});

test("istWinAnsi deckt sich Zeichen fuer Zeichen mit dem, was Helvetica in pdf-lib setzen kann", async () => {
  const doc = await PDFDocument.create();
  const normal = new Set((await doc.embedFont(StandardFonts.Helvetica)).getCharacterSet());
  const fett = new Set((await doc.embedFont(StandardFonts.HelveticaBold)).getCharacterSet());
  for (let cp = 0; cp < 0x10000; cp++) {
    assert.equal(P.istWinAnsi(cp), normal.has(cp), `U+${cp.toString(16)} (normal)`);
    assert.equal(P.istWinAnsi(cp), fett.has(cp), `U+${cp.toString(16)} (fett)`);
  }
});

test("druckbar: ersetzt, was einen Ersatz hat, nimmt den Grundbuchstaben, streicht den Rest — und schreibt ss", () => {
  assert.equal(P.druckbar("Reis ↔ Kartoffeln"), "Reis – Kartoffeln", "das eine Zeichen aus der Produktion");
  assert.equal(P.druckbar("vorher → nachher"), "vorher -> nachher");
  assert.equal(P.druckbar("Beeren 🍓 und ✓ fertig"), "Beeren und fertig");
  assert.equal(P.druckbar("Soße mit Maßband"), "Sosse mit Massband");
  assert.equal(P.druckbar("Łódź, Dvořák"), "Lódz, Dvorák", "ó und á kann WinAnsi, ź und ř nicht, Ł zerfaellt nicht");
  assert.equal(P.druckbar("200 g\tund\n3 × 180 g"), "200 g und 3 × 180 g", "schmales Leerzeichen wird ein geschuetztes");
  assert.equal(P.druckbar("≈ 1 kg ≤ 2"), "ca. 1 kg <= 2");
  for (const probe of ["«Züri» „Müesli“ – 1½ € · ° ¼", "Crème brûlée, Gruyère, Œuf"]) {
    assert.equal(P.druckbar(probe), probe, "was WinAnsi kann, bleibt unangetastet");
  }
  for (const zeichen of P.druckbar("→↔≈🍓✓ẞ Ω μ ő​")) assert.ok(P.istWinAnsi(zeichen.codePointAt(0)), zeichen);
});

test("umbrechen: Breite eingehalten, geschuetzte Leerzeichen halten zusammen, zu lange Woerter werden geteilt", () => {
  const zeilen = P.umbrechen("Haferflocken mit Milch und Banane", 60, 10, "normal", miss);
  assert.deepEqual(zeilen, ["Haferflocken", "mit Milch", "und Banane"]);
  for (const z of zeilen) assert.ok(miss(z, 10) <= 60, z);
  assert.deepEqual(P.umbrechen("a 200 g", 30, 10, "normal", miss), ["a", "200 g"], "nie zwischen Zahl und Einheit");
  assert.deepEqual(P.umbrechen("Donaudampfschifffahrt", 40, 10, "normal", miss), ["Donaudam", "pfschiff", "fahrt"]);
  assert.deepEqual(P.umbrechen("Menge mit Vorspann", 60, 10, "normal", miss, 30), ["Menge", "mit Vorspann"], "erste Zeile schmaler");
  assert.deepEqual(P.umbrechen("", 60, 10, "normal", miss), []);
});

// ── Rein: Anordnung ─────────────────────────────────────────────────────────

test("verteileSpalten: der Reihe nach, keine Kategorie zerrissen, die letzte Seite ausgeglichen — links voller bei Gleichstand", () => {
  // Wie in der Vorlage: sechs Bloecke, links zwei grosse, rechts vier kleine.
  assert.deepEqual(P.verteileSpalten([300, 200, 150, 100, 100, 50], 700, 14), [[[0, 1], [2, 3, 4, 5]]]);
  assert.deepEqual(P.verteileSpalten([100, 100, 100, 100], 700, 14), [[[0, 1], [2, 3]]]);
  assert.deepEqual(P.verteileSpalten([100, 100, 100], 700, 14), [[[0, 1], [2]]], "bei Gleichstand links voller");
  assert.deepEqual(P.verteileSpalten([100], 700, 14), [[[0]]], "eine leere rechte Spalte faellt weg");
  // Mehr als eine Seite: die erste der Reihe nach, erst die letzte ausgeglichen
  // — und was in eine Spalte noch passt, rutscht nicht auf eine neue Seite.
  assert.deepEqual(P.verteileSpalten([400, 400, 400, 400, 100, 100], 700, 14), [[[0], [1]], [[2], [3, 4, 5]]]);
  assert.deepEqual(P.verteileSpalten([400, 400, 400, 400, 400, 100], 700, 14), [[[0], [1]], [[2], [3]], [[4], [5]]]);
});

test("einkaufslisteBloecke: eine Kategorie, laenger als eine Spalte, wird mit «Forts.» geteilt", () => {
  const b = P.einkaufslisteBloecke(inhalt({ artikelJeKategorie: 60 }), 250, 400, miss);
  const gemuese = b.filter((x) => x.kategorie === "Gemüse & Früchte");
  assert.ok(gemuese.length >= 3, `geteilt in ${gemuese.length}`);
  assert.equal(gemuese[0].fortsetzung, false);
  assert.ok(gemuese.slice(1).every((x) => x.fortsetzung));
  assert.equal(gemuese.reduce((n, x) => n + x.zeilen.length, 0), 60, "kein Artikel verloren");
  for (const x of b) assert.ok(x.hoehe <= 400, `Block ${x.kategorie} passt in die Spalte`);
});

test("ordneKarten: so wenige Seiten wie moeglich, bei Gleichstand die breitere Karte", () => {
  const fest = (h, n = 8) => () => Array.from({ length: n }, () => ({ zeilen: [], hoehe: h }));
  const a = P.ordneKarten(fest(200), 841.89, 501);
  assert.equal(a.k, 4, "sieben Tage und die Tipps: vier nebeneinander, eine Seite");
  assert.equal(a.seiten.length, 1);
  assert.deepEqual(a.seiten[0], [[0, 1, 2, 3], [4, 5, 6, 7]]);
  // Schmalere Karten werden hoeher: alle Varianten brauchen zwei Seiten, also die breiteste.
  const b = P.ordneKarten((breite) => Array.from({ length: 8 }, () => ({ zeilen: [], hoehe: 60000 / breite })), 841.89, 501);
  assert.equal(b.seiten.length, 2);
  assert.equal(b.k, 2);
});

test("Tageskarte: Menge des Athleten, bei mehreren die fuer alle — und ehrlich «pro Person», wo sie fehlt", () => {
  const tag = inhalt({ personen: 3 }).tage[0];
  const grund = grundlage(3).tage[0];
  const text = (k) => k.zeilen.map((z) => `${z.vorspann ? `${z.vorspann} ` : ""}${z.text}`).join(" | ");
  const drei = text(P.tagesKarte(tag, grund, 3, 400, miss));
  assert.match(drei, /^Mo 28\.09\. – Longrun 75 Min\./);
  assert.match(drei, /Menge: 240 g Haferflocken, 900 ml Milch, 3 Bananen/);
  assert.match(drei, /Menge pro Person: 1 Portion/, "Mittag hat keine Menge fuer alle");
  assert.match(drei, /~2'800 kcal · trinken 2\.5–3\.0 l \(für dich\)$/);
  const einer = text(P.tagesKarte(inhalt().tage[0], grundlage().tage[0], 1, 400, miss));
  assert.match(einer, /Menge: 80 g Haferflocken, 300 ml Milch, 1 Banane/);
  assert.doesNotMatch(einer, /pro Person|für dich|für alle/);
  assert.match(einer, /Snack \(vor dem Training\) – Quark mit Apfel/);
});

test("Tageskarte Meal Prep (09.12.2026): was vorgekocht wird, steht am Ende — vorgekocht und ohne Kochen beim Gericht", () => {
  const text = (k) => k.zeilen.map((z) => `${z.vorspann ? `${z.vorspann} ` : ""}${z.text}`).join(" | ");
  const tag = structuredClone(inhalt().tage[0]);
  tag.mahlzeiten[0].zubereitung = "ohne_kochen";
  tag.mahlzeiten[1].zubereitung = "vorgekocht";
  tag.mahlzeiten[2].zubereitung = "kochen";
  tag.vorkochen = "Linsencurry, 3 Portionen: heute Abend, Di- und Mi-Mittag";
  const karte = P.tagesKarte(tag, grundlage().tage[0], 1, 400, miss);
  const t = text(karte);
  assert.match(t, new RegExp(`Frühstück – ${tag.mahlzeiten[0].gericht} \\(ohne Kochen\\)`));
  assert.match(t, new RegExp(`Mittag – ${tag.mahlzeiten[1].gericht} \\(vorgekocht\\)`));
  assert.doesNotMatch(t, /\(kochen\)/, "kochen ist der Normalfall");
  assert.match(t, /\| Vorkochen: Linsencurry, 3 Portionen: heute Abend, Di- und Mi-Mittag \| ~/, "nach den Mahlzeiten, vor der Fusszeile");
  assert.ok(karte.hoehe > P.tagesKarte(inhalt().tage[0], grundlage().tage[0], 1, 400, miss).hoehe, "die Zeile zaehlt in der Hoehe mit");
  // Ein alter Plan ohne Angaben sieht aus wie vorher.
  assert.doesNotMatch(text(P.tagesKarte(inhalt().tage[0], grundlage().tage[0], 1, 400, miss)), /Vorkochen|vorgekocht|ohne Kochen/);
});

test("Titel und Hinweise: eine Person, mehrere, Vorrat", () => {
  assert.equal(P.listenTitel(1), "Einkaufsliste");
  assert.equal(P.listenTitel(3), "Einkaufsliste für 3 Personen");
  assert.equal(P.listenHinweis(inhalt(), 1), "Hinweis: Mengen für eine Person. Vorratsartikel nur kaufen, wenn sie fehlen.");
  assert.equal(P.listenHinweis({ einkaufsliste: [{ kategorie: "Gemüse", artikel: [] }] }, 4), "Hinweis: Mengen für 4 Personen hochgerechnet.");
  assert.equal(P.planTitel(START, 1), "Essensplan 28.09.–04.10.");
  assert.equal(P.planTitel(START, 3), "Essensplan für 3 Personen · 28.09.–04.10.");
  assert.equal(P.planUntertitel(110, 3), "Abgestimmt auf dein Training. Mengen für 3 Personen. Proteinziel 110 g pro Tag (für dich).");
  assert.equal(P.planUntertitel(null, 1), "Abgestimmt auf dein Training.");
});

// ── Die echten Dateien ──────────────────────────────────────────────────────

test("Einkaufsliste als PDF: A4 hoch, eine Seite, jeder Artikel mit Menge, Kopf und Hinweis", async () => {
  const bytes = await P.baueEssplanPdf("einkaufsliste", plan());
  assert.equal(Buffer.from(bytes.slice(0, 5)).toString(), "%PDF-");
  const doc = await PDFDocument.load(bytes);
  assert.equal(doc.getPageCount(), 1);
  const { width, height } = doc.getPage(0).getSize();
  assert.ok(height > width, "hoch");
  assert.equal(doc.getTitle(), "Einkaufsliste 28.09.–04.10.");
  const texte = pdfTexte(bytes);
  for (const t of ["Einkaufsliste", "Wochenplan 28.09.–04.10.", "Gemüse & Früchte", "Bananen", "6 Stück", "Rüebli", "Olivenöl", "Vorrat prüfen"]) {
    assert.ok(texte.includes(t), `«${t}» fehlt in ${JSON.stringify(texte)}`);
  }
  assert.ok(texte.includes("Hinweis: Mengen für eine Person. Vorratsartikel nur kaufen, wenn sie fehlen."));
  assert.ok(bytes.byteLength < 20_000, `klein: ${bytes.byteLength} Bytes`);
});

test("Essensplan als PDF: A4 quer, die ganze Woche und die Tipps auf einer Seite", async () => {
  const bytes = await P.baueEssplanPdf("essensplan", plan());
  const doc = await PDFDocument.load(bytes);
  assert.equal(doc.getPageCount(), 1);
  const { width, height } = doc.getPage(0).getSize();
  assert.ok(width > height, "quer");
  const texte = pdfTexte(bytes).join("\n");
  assert.match(texte, /^Essensplan 28\.09\.–04\.10\.$/m);
  for (const datum of zeitraum) assert.match(texte, new RegExp(E.datumKurz(datum).replace(/\./g, "\\.")), datum);
  for (let i = 1; i <= 7; i++) assert.match(texte, new RegExp(`Pasta Bolognese ${i}`));
  assert.match(texte, /Tipps/);
  assert.match(texte, /Sonntag Reis vorkochen\./);
  assert.match(texte, /Proteinziel 110 g pro Tag\./);
});

test("fuer drei Personen: Titel und Mengen fuer alle — in beiden Dateien", async () => {
  const liste = pdfTexte(await P.baueEssplanPdf("einkaufsliste", plan({ personen: 3 })));
  assert.ok(liste.includes("Einkaufsliste für 3 Personen"));
  assert.ok(liste.includes("18 Stück"));
  assert.ok(liste.includes("Hinweis: Mengen für 3 Personen hochgerechnet. Vorratsartikel nur kaufen, wenn sie fehlen."));
  const essen = pdfTexte(await P.baueEssplanPdf("essensplan", plan({ personen: 3 }))).join("\n");
  assert.match(essen, /Essensplan für 3 Personen · 28\.09\.–04\.10\./);
  assert.match(essen, /240 g Haferflocken, 900 ml Milch, 3/);
});

test("Zeichen, die Helvetica nicht kann, lassen die Datei nicht scheitern", async () => {
  for (const art of D.PDF_ARTEN) {
    const bytes = await P.baueEssplanPdf(art, plan({ sonderzeichen: true }));
    const texte = pdfTexte(bytes).join(" ");
    assert.doesNotMatch(texte, /[→↔≈✓🍓]/u);
    if (art === "essensplan") assert.match(texte, /Porridge -> mit Beeren und/);
    else assert.match(texte, /Äpfel ca\. 1 kg \(Gala\)/);
  }
});

test("eine lange Liste geht auf mehrere Seiten, jede mit Kopf und Seitenzahl", async () => {
  const bytes = await P.baueEssplanPdf("einkaufsliste", plan({ artikelJeKategorie: 150 }));
  const doc = await PDFDocument.load(bytes);
  // Rund 41 Zeilen je Spalte, zwei Spalten je Seite: 154 Artikel sind zwei Seiten.
  assert.equal(doc.getPageCount(), 2);
  const texte = pdfTexte(bytes);
  assert.equal(texte.filter((t) => t === "Einkaufsliste").length, doc.getPageCount());
  assert.ok(texte.includes(`Seite 1 von ${doc.getPageCount()}`));
  assert.ok(texte.includes("Gemüse & Früchte (Forts.)"));
  for (let i = 1; i <= 150; i++) assert.ok(texte.includes(`Gemüse ${i}`), `Gemüse ${i}`);
});

// ── Marker, Beilagen, Knoepfe ───────────────────────────────────────────────

test("Marker: Beilage und Knopf gelesen, je Datei einmal — die Beilage gewinnt, Unbekanntes faellt nur aus dem Text", () => {
  const m = leseMarker(
    "Hier ist sie.\n\n[[pdfknopf: einkaufsliste 2026-09-28]]\n[[pdf: einkaufsliste 2026-09-28]]\n[[pdfknopf: essensplan 2026-09-28]]\n[[pdf: rezepte 2026-09-28]]",
  );
  assert.equal(m.text, "Hier ist sie.");
  assert.deepEqual(m.pdfs, [
    { art: "einkaufsliste", start: "2026-09-28", knopf: false },
    { art: "essensplan", start: "2026-09-28", knopf: true },
  ]);
  assert.equal(pdfMarker("essensplan", START, true), "[[pdfknopf: essensplan 2026-09-28]]");
  assert.equal(ohneCodeMarker("Text\n[[pdf: einkaufsliste 2026-09-28]]\n[[pdfknopf: essensplan 2026-09-28]]"), "Text");
  // WhatsApp und Rueckfall: die Seite mit den Knoepfen, kein direkter Dateilink.
  assert.equal(
    strippeMarker("Hier.\n[[pdf: einkaufsliste 2026-09-28]]", "https://sniixx.com"),
    "Hier.\n\nEinkaufsliste als PDF: https://sniixx.com/ernaehrung#wochenplan",
  );
});

test("Beilagen: aus dem Werkzeug-Ergebnis genommen, an die Antwort gehaengt — der Text davor bleibt Zeichen fuer Zeichen", () => {
  const { text, beilagen } = trenneBeilagen("Einkaufsliste hängt als PDF an.\n[[pdf: einkaufsliste 2026-09-28]]");
  assert.equal(text, "Einkaufsliste hängt als PDF an.");
  assert.deepEqual(beilagen, ["[[pdf: einkaufsliste 2026-09-28]]"]);
  assert.deepEqual(trenneBeilagen("Nichts dabei."), { text: "Nichts dabei.", beilagen: [] });
  const antwort = "Hier ist deine Liste. ";
  const mit = mitBeilagen(antwort, [...beilagen, ...beilagen]);
  assert.ok(mit.startsWith(antwort), "nur angehaengt — der Web-Chat hat den Anfang schon gestreamt");
  assert.equal(mit, "Hier ist deine Liste. \n\n[[pdf: einkaufsliste 2026-09-28]]", "einmal, auch wenn zweimal geliefert");
  assert.equal(mitBeilagen(mit, beilagen), mit, "was schon dasteht, kommt nicht nochmal");
  assert.equal(mitBeilagen(antwort, []), antwort);
});

test("Telegram-Tastatur: angebotene PDFs als Rueckruf-Knoepfe nebeneinander, die verlangten folgen als Datei", () => {
  const roh = `Dein Plan steht.\n\n[[link: Ganzer Essplan | /ernaehrung#wochenplan]]\n${E.pdfKnoepfe(START)}`;
  const f = T.telegramFassung(roh, "https://sniixx.com");
  assert.equal(f.text, "Dein Plan steht.");
  assert.deepEqual(f.tastatur.inline_keyboard, [
    [{ text: "Ganzer Essplan", url: "https://sniixx.com/ernaehrung#wochenplan" }],
    [
      { text: "Einkaufsliste (PDF)", callback_data: "pdf:einkaufsliste:2026-09-28" },
      { text: "Essensplan (PDF)", callback_data: "pdf:essensplan:2026-09-28" },
    ],
  ]);
  for (const zeile of f.tastatur.inline_keyboard) for (const t of zeile) if (t.callback_data) assert.ok(Buffer.byteLength(t.callback_data) <= 64);
  assert.deepEqual(f.pdfSofort, []);
  assert.match(f.zusatzOhneTastatur, /Einkaufsliste als PDF: https:\/\/sniixx\.com\/ernaehrung#wochenplan/, "Rueckfall ohne Knoepfe");

  const sofort = T.telegramFassung("Hier ist sie.\n\n[[pdf: einkaufsliste 2026-09-28]]", "https://sniixx.com");
  assert.equal(sofort.text, "Hier ist sie.", "kein Verweis auf eine Datei, die ohnehin kommt");
  assert.equal(sofort.tastatur, null);
  assert.deepEqual(sofort.pdfSofort, [{ art: "einkaufsliste", start: "2026-09-28" }]);
  // Callback-Knoepfe brauchen kein https — lokal (Polling-Bot) gibt es sie auch.
  assert.equal(T.telegramFassung(E.pdfKnoepfe(START), "http://localhost:3000").tastatur.inline_keyboard[0].length, 2);
});

test("Knopfdaten: pdf:<art>:<datum> — nur bekannte Dateien und echte Daten", () => {
  assert.deepEqual(T.leseTastenDaten("pdf:essensplan:2026-09-28"), { art: "pdf", datei: "essensplan", start: "2026-09-28" });
  for (const falsch of ["pdf:rezepte:2026-09-28", "pdf:einkaufsliste:2026-13-99", "pdf:einkaufsliste", "pdf:einkaufsliste:2026-09-28:x"]) {
    assert.equal(T.leseTastenDaten(falsch), null, falsch);
  }
});

test("Personen: 1-6, auch aus einem Formular — alte Plaene gelten fuer eine", () => {
  assert.equal(E.lesePersonen(3), 3);
  assert.equal(E.lesePersonen("4"), 4);
  for (const falsch of [0, 7, 2.5, "zwei", null, undefined, -1]) assert.equal(E.lesePersonen(falsch), null, String(falsch));
  assert.equal(E.planPersonen({}), 1);
  assert.equal(E.planPersonen({ personen: 5 }), 5);
  assert.deepEqual(E.bereinigeVorlieben({ personen: 3, form: "vegan" }), { form: "vegan", personen: 3 });
  assert.deepEqual(E.bereinigeVorlieben({ personen: 9 }), {});
  assert.equal(E.hatVorlieben({ personen: 3 }), false, "die Personenzahl ist keine Vorliebe — die Rueckfrage nach dem Essen bleibt");
  assert.equal(E.vorliebenZeile({ personen: 3 }), "keine Angaben zum Essen · Einkauf für 3 Personen");
  assert.equal(E.vorliebenZeile({ form: "vegetarisch", personen: 2 }), "vegetarisch · Einkauf für 2 Personen");
  assert.equal(E.vorliebenZeile({ form: "vegetarisch", personen: 1 }), "vegetarisch");
});

test("Plan fuer mehrere: die Anfrage nennt den Haushalt, fuerAlle wird gelesen — bei einer Person verworfen", () => {
  const g = grundlage(3);
  const anfrage = E.baueAnfrage({ start: START, grundlage: g, vorlieben: { personen: 3 } });
  assert.match(anfrage, /<haushalt>\nEs essen 3 Personen mit: der Athlet und 2 weitere\./);
  assert.doesNotMatch(E.baueAnfrage({ start: START, grundlage: grundlage(1), vorlieben: null }), /<haushalt>/);
  const roh = inhalt({ personen: 3 });
  const gelesen3 = E.leseEntwurf(roh, zeitraum, 3);
  assert.equal(gelesen3.inhalt.tage[0].mahlzeiten[0].fuerAlle, "240 g Haferflocken, 900 ml Milch, 3 Bananen");
  const gelesen1 = E.leseEntwurf(roh, zeitraum, 1);
  assert.equal(gelesen1.inhalt.tage[0].mahlzeiten[0].fuerAlle, undefined, "ein Plan fuer einen hat keine Mengen fuer alle");
  // Die Pruefung auf Allergien liest die Mengen fuer alle mit.
  const mitNuss = E.leseEntwurf(
    { ...roh, tage: roh.tage.map((t) => ({ ...t, mahlzeiten: t.mahlzeiten.map((x) => (x.fuerAlle ? { ...x, fuerAlle: "240 g Haferflocken, 60 g Haselnüsse" } : x)) })) },
    zeitraum,
    3,
  ).inhalt;
  assert.ok(E.verstoesse(mitNuss, { allergien: ["nuesse"] }).some((v) => v.art === "hart"));
  assert.match(E.tagZeilen(gelesen3.inhalt.tage[0])[0], / · für alle: 240 g Haferflocken/);
});

test("Waechter: die Chat-Schleifen haengen Beilagen an, die proaktive Runde kennt das Werkzeug nicht, der Browser kein pdf-lib", () => {
  const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  for (const datei of ["lib/chatbot.ts", "app/api/coach/route.ts"]) {
    const q = lies(datei);
    assert.match(q, /dispatchMitBeilagen\(/, `${datei}: Werkzeuge ueber dispatchMitBeilagen`);
    assert.match(q, /mitBeilagen\(/, `${datei}: Beilagen an die Antwort`);
    assert.doesNotMatch(q, /dispatchCoachTool\(/, `${datei}: kein direkter Aufruf, der Marker ans Modell liesse`);
  }
  assert.ok(!PROAKTIV_WERKZEUGE.some((t) => t.name === "manage_meal_plan"), "sonst braucht auch proaktivRunde dispatchMitBeilagen");
  for (const datei of ["lib/chatMarker.ts", "lib/essplanDatei.ts", "components/CoachChat.tsx", "components/ernaehrung/Wochenplan.tsx"]) {
    assert.doesNotMatch(lies(datei), /essplanPdf"|essplanPdfLaden"|from "pdf-lib"/, `${datei} laedt pdf-lib nicht`);
  }
  const route = lies("app/api/ernaehrung/pdf/route.ts");
  assert.match(route, /requireExistingUser\(\)/);
  assert.match(route, /ladeEssplanPdf\(user\.sub,/, "der Plan wird nach dem angemeldeten Athleten geladen");
  assert.match(route, /PDF_REGEL/);
});

// ── Gegen die lokale Datenbank ──────────────────────────────────────────────

async function athlet({ chatId = null, personen = null } = {}) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `pdf-${id}@test.invalid`, name: "PDF" });
  await db.insert(athleteProfiles).values({
    userId: id,
    sport: "laufsport",
    level: "amateur",
    coachIntroCompleted: true,
    timezone: "Europe/Zurich",
    essplanVersandtag: "Mo",
    ...(personen ? { ernaehrungVorlieben: { personen } } : {}),
  });
  if (chatId) await db.insert(connections).values({ userId: id, provider: "telegram", externalId: String(chatId) });
  return id;
}
const heute = () => todayIsoIn("Europe/Zurich");
async function mitPlan(userId, personen = 1) {
  const start = heute();
  const tage = E.planZeitraum(start);
  const i = inhalt({ personen });
  await speichereEssplan(userId, {
    start,
    inhalt: { ...i, tage: i.tage.map((t, k) => ({ ...t, datum: tage[k] })) },
    grundlage: { ...grundlage(personen), tage: grundlage(personen).tage.map((t, k) => ({ ...t, datum: tage[k] })) },
    quelle: "coach",
  });
  return start;
}

test("Werkzeug pdf: Satz fuers Modell plus Marker fuer die Schleife — ohne Plan keine Datei, «beide» sind zwei", async () => {
  const uid = await athlet();
  assert.match(await executeEssplanTool(uid, { action: "pdf" }), /keinen gültigen Wochenplan — also auch keine Datei/);
  const start = await mitPlan(uid);
  const eine = await executeEssplanTool(uid, { action: "pdf" });
  assert.match(eine, /^Einkaufsliste für .+ hängt als PDF an deiner Antwort/);
  assert.match(eine, new RegExp(`\\[\\[pdf: einkaufsliste ${start}\\]\\]$`));
  const beide = await executeEssplanTool(uid, { action: "pdf", datei: "beide" });
  assert.match(beide, /^Einkaufsliste und Essensplan für /);
  assert.deepEqual(trenneBeilagen(beide).beilagen, [`[[pdf: einkaufsliste ${start}]]`, `[[pdf: essensplan ${start}]]`]);
  assert.match(await executeEssplanTool(uid, { action: "einkaufsliste" }), /\(Als Datei: action pdf\.\)$/);
});

test("Werkzeug einstellen: Personen gespeichert, ungueltige gemeldet — und der Hinweis, dass der aktuelle Plan fuer einen gilt", async () => {
  const uid = await athlet();
  await mitPlan(uid, 1);
  const r = await executeEssplanTool(uid, { action: "einstellen", personen: 3 });
  assert.match(r, /Was er isst: keine Angaben zum Essen · Einkauf für 3 Personen\./);
  assert.match(r, /Der aktuelle Plan ist für 1 Person gerechnet — Einkaufsliste und Mengen für 3 Personen gibt es mit einem neuen Plan/);
  assert.equal((await getAthleteProfile(uid)).ernaehrungVorlieben.personen, 3);
  assert.match(await executeEssplanTool(uid, { action: "einstellen", personen: 9 }), /NICHT gespeichert \(ungültiger Wert\): personen/);
  assert.equal((await getAthleteProfile(uid)).ernaehrungVorlieben.personen, 3, "der gueltige Wert bleibt");
});

test("Werkzeug tauschen: bei drei Personen mit Mengen fuer alle, bei einer ohne", async () => {
  const drei = await athlet({ personen: 3 });
  await mitPlan(drei, 3);
  await executeEssplanTool(drei, { action: "tauschen", mahlzeit: "abend", gericht: "Risotto", portion: "90 g Reis", fuerAlle: "270 g Reis" });
  const p3 = await ladeEssplanPdf(drei, "essensplan");
  assert.match(pdfTexte(p3.bytes).join(" "), /270 g Reis/);
  const einer = await athlet();
  await mitPlan(einer, 1);
  await executeEssplanTool(einer, { action: "tauschen", mahlzeit: "abend", gericht: "Risotto", portion: "90 g Reis", fuerAlle: "270 g Reis" });
  assert.doesNotMatch(pdfTexte((await ladeEssplanPdf(einer, "essensplan")).bytes).join(" "), /270 g Reis/);
});

test("ladeEssplanPdf: nur der eigene Plan — ein fremder Starttag ergibt nichts", async () => {
  const a = await athlet();
  const start = await mitPlan(a);
  const b = await athlet();
  assert.equal(await ladeEssplanPdf(b, "einkaufsliste", start), null);
  const eigen = await ladeEssplanPdf(a, "einkaufsliste", start);
  assert.equal(eigen.dateiname, D.pdfDateiname("einkaufsliste", start));
  assert.equal(eigen.beschriftung, `Einkaufsliste ${D.zeitraumKurz(start)} · 7 Artikel`);
  assert.equal((await ladeEssplanPdf(a, "essensplan")).start, start, "ohne Starttag der Plan, der heute gilt");
  assert.equal(pdfBeschriftung("essensplan", { ...eigen, start, inhalt: inhalt(), grundlage: grundlage(2) }), `Essensplan ${D.zeitraumKurz(start)} · für 2 Personen`);
});

test("Plan erstellen fuer drei: die Anfrage nennt den Haushalt, gespeichert werden Personenzahl und Mengen fuer alle", async () => {
  const uid = await athlet({ personen: 3 });
  const start = heute();
  const tage = E.planZeitraum(start);
  const roh = inhalt({ personen: 3 });
  modellAnfragen = [];
  modellAntworten = [{ content: JSON.stringify({ ...roh, tage: roh.tage.map((t, k) => ({ ...t, datum: tage[k] })) }) }];
  const r = await erstelleEssplan(uid, { start, quelle: "coach" });
  assert.ok(r.ok, r.grund);
  assert.match(JSON.stringify(modellAnfragen[0].messages), /<haushalt>\\nEs essen 3 Personen mit/);
  assert.equal(r.plan.grundlage.personen, 3, "der Plan merkt sich, fuer wie viele er gerechnet ist");
  assert.equal(r.plan.inhalt.tage[0].mahlzeiten[0].fuerAlle, "240 g Haferflocken, 900 ml Milch, 3 Bananen");
  const datei = await ladeEssplanPdf(uid, "einkaufsliste");
  assert.ok(pdfTexte(datei.bytes).includes("Einkaufsliste für 3 Personen"));
});

let updateId = 7_700_000;
function tipp(chatId, daten) {
  updateId++;
  return {
    update_id: updateId,
    callback_query: {
      id: `cb${updateId}`,
      from: { id: chatId },
      data: daten,
      message: { message_id: 55, date: Math.floor(Date.now() / 1000) - 30, chat: { id: chatId, type: "private" } },
    },
  };
}

test("Telegram: eine Antwort mit Beilage — erst der Text, dann die Datei mit Namen, Typ und Bildunterschrift", async () => {
  telegram = [];
  const chat = 770101;
  const uid = await athlet({ chatId: chat });
  const start = await mitPlan(uid);
  await sendMessage(chat, `Hier ist deine Einkaufsliste.\n\n${pdfMarker("einkaufsliste", start, false)}`);
  assert.deepEqual(telegram.map((x) => x.methode), ["sendMessage", "sendDocument"]);
  assert.equal(telegram[0].rumpf.text, "Hier ist deine Einkaufsliste.");
  assert.equal(telegram[0].rumpf.reply_markup, undefined);
  const d = telegram[1].form;
  assert.equal(d.chat_id, String(chat));
  assert.equal(d.name, D.pdfDateiname("einkaufsliste", start));
  assert.equal(d.typ, "application/pdf");
  assert.equal(d.caption, `Einkaufsliste ${D.zeitraumKurz(start)} · 7 Artikel`);
  assert.ok(pdfTexte(d.bytes).includes("Bananen"));
});

test("Telegram: der Knopf schickt die Datei — auch ein zweites Mal; ein verschwundener Plan bekommt einen Satz", async () => {
  telegram = [];
  const chat = 770102;
  const uid = await athlet({ chatId: chat });
  const start = await mitPlan(uid);
  await handleTelegramUpdate(tipp(chat, `pdf:essensplan:${start}`));
  assert.deepEqual(telegram.map((x) => x.methode), ["answerCallbackQuery", "sendDocument"]);
  assert.equal(telegram[0].rumpf.text, "Essensplan kommt …");
  assert.equal(telegram[1].form.name, D.pdfDateiname("essensplan", start));
  telegram = [];
  await handleTelegramUpdate(tipp(chat, `pdf:essensplan:${start}`));
  assert.deepEqual(telegram.map((x) => x.methode), ["answerCallbackQuery", "sendDocument"], "der Knopf bleibt benutzbar");
  telegram = [];
  await handleTelegramUpdate(tipp(chat, "pdf:einkaufsliste:2025-01-06"));
  assert.deepEqual(telegram.map((x) => x.methode), ["answerCallbackQuery", "sendMessage"]);
  assert.match(telegram[1].rumpf.text, /Diesen Essplan gibt es nicht mehr/);
});

test("Telegram: ein fremder Chat bekommt keine Datei — und nach zwanzig in zehn Minuten ist Schluss", async () => {
  telegram = [];
  const a = await athlet({ chatId: 770103 });
  const start = await mitPlan(a);
  await handleTelegramUpdate(tipp(770104, `pdf:einkaufsliste:${start}`));
  assert.deepEqual(telegram.map((x) => [x.methode, x.rumpf?.text]), [["answerCallbackQuery", "Dieser Chat ist mit keinem Konto mehr verknüpft."]]);
  const b = await athlet({ chatId: 770105 });
  // Der Plan von a, getippt im Chat von b: b hat an diesem Tag keinen.
  telegram = [];
  await handleTelegramUpdate(tipp(770105, `pdf:einkaufsliste:${start}`));
  assert.ok(!telegram.some((x) => x.methode === "sendDocument"), "nie die Datei eines anderen");
  await mitPlan(b);
  for (let i = 0; i < 20; i++) await handleTelegramUpdate(tipp(770105, `pdf:einkaufsliste:${start}`));
  telegram = [];
  await handleTelegramUpdate(tipp(770105, `pdf:einkaufsliste:${start}`));
  assert.deepEqual(telegram.map((x) => x.methode), ["answerCallbackQuery", "sendMessage"]);
  assert.match(telegram[1].rumpf.text, /Minuten/);
});

test("Chat-Schleife: der Coach ruft pdf — die Datei haengt an der Antwort, das Modell sieht den Marker nie", async () => {
  const chat = 770106;
  const uid = await athlet({ chatId: chat });
  const start = await mitPlan(uid);
  modellAnfragen = [];
  modellAntworten = [
    {
      tool_calls: [
        { id: "call_pdf_1", type: "function", function: { name: "manage_meal_plan", arguments: JSON.stringify({ action: "pdf", datei: "einkaufsliste" }) } },
      ],
    },
    { content: "Hier ist deine Einkaufsliste als PDF." },
  ];
  const antwort = await askCoach(uid, "Kannst du mir die Einkaufsliste als PDF schicken?");
  assert.equal(antwort, `Hier ist deine Einkaufsliste als PDF.\n\n[[pdf: einkaufsliste ${start}]]`);
  assert.equal(modellAnfragen.length, 2);
  const werkzeugErgebnis = modellAnfragen[1].messages.find((x) => x.role === "tool");
  assert.match(werkzeugErgebnis.content, /hängt als PDF an deiner Antwort/);
  assert.doesNotMatch(JSON.stringify(modellAnfragen[1].messages), /\[\[pdf/, "der Marker geht nie ans Modell");
  const [gespeichert] = await db
    .select({ content: coachMessages.content })
    .from(coachMessages)
    .where(and(eq(coachMessages.userId, uid), eq(coachMessages.role, "assistant")));
  assert.equal(gespeichert.content, antwort, "im Verlauf mit Marker — der Web-Chat baut daraus den Link");
  // Im naechsten Zug liest das Modell den Verlauf ohne den Marker.
  assert.equal(ohneCodeMarker(gespeichert.content), "Hier ist deine Einkaufsliste als PDF.");
  // Und in Telegram kommt die Datei.
  telegram = [];
  await sendMessage(chat, antwort);
  assert.deepEqual(telegram.map((x) => x.methode), ["sendMessage", "sendDocument"]);
});
