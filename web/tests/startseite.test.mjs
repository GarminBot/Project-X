// Die oeffentliche Startseite: was sie oeffnet, was sie NICHT oeffnet, und ob
// ihr Text durch den Renderer kommt, den sie benutzt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { istOeffentlich as isPublic } from "../lib/oeffentlichePfade.ts";
import { trenneKopf } from "../lib/landingDoc.ts";
import { parseMarkdown, nurText, zielErlaubt } from "../lib/markdownLeicht.ts";

// ── Der Riegel ────────────────────────────────────────────────────────────
// Die alte Liste wurde mit "pathname === p || pathname.startsWith(p)"
// geprueft, also JEDER Eintrag als Praefix. Ein "/" darin haette die ganze
// App geoeffnet, ein "/start" auch "/startseite". Dieser Test haelt fest,
// dass beides nicht mehr passieren kann.

test("die App bleibt geschuetzt — kein Athletenpfad ist oeffentlich", () => {
  for (const pfad of [
    "/",
    "/plan",
    "/coach",
    "/profil",
    "/analytics",
    "/ernaehrung",
    "/verbindungen",
    "/tools",
    "/admin",
    "/einrichten",
    "/framework",
    "/api/coach",
    "/api/meal",
    "/api/konto/export",
  ]) {
    assert.equal(isPublic(pfad), false, `${pfad} darf NICHT oeffentlich sein`);
  }
});

test("ein Eintrag oeffnet nicht seine Nachbarn", () => {
  assert.equal(isPublic("/start"), true);
  // Der Kern des Umbaus: unter der alten Praefix-Pruefung waeren diese drei
  // Pfade mit "/start" oeffentlich geworden.
  for (const nachbar of ["/startseite", "/start-intern", "/startx"]) {
    assert.equal(isPublic(nachbar), false, `${nachbar} haette geschuetzt bleiben muessen`);
  }
  assert.equal(isPublic("/loginversuche"), false);
  assert.equal(isPublic("/willkommen-zurueck"), false);
});

test("die vorgesehenen oeffentlichen Pfade bleiben offen, auch mit Schraegstrich", () => {
  for (const pfad of ["/login", "/passwort-neu", "/willkommen", "/start", "/datenschutz"]) {
    assert.equal(isPublic(pfad), true, `${pfad} muss offen sein`);
    // Der Proxy laeuft VOR Nexts Trailing-Slash-Umleitung.
    assert.equal(isPublic(pfad + "/"), true, `${pfad}/ muss offen sein`);
  }
  for (const webhook of ["/api/webhooks/strava", "/api/webhooks/whoop", "/api/webhooks/wahoo", "/api/telegram/webhook", "/api/whatsapp/webhook"]) {
    assert.equal(isPublic(webhook), true, `${webhook} muss offen sein`);
    assert.equal(isPublic(webhook + "/"), true, `${webhook}/ muss offen sein`);
  }
});

test("die Praefix-Familien bleiben Praefixe", () => {
  for (const pfad of [
    "/api/auth/login",
    "/api/cron/activity-check",
    "/api/internal/plan-regenerate",
    "/api/connections/apple-health/ingest",
    "/api/connections/apple-health/sync",
  ]) {
    assert.equal(isPublic(pfad), true, `${pfad} muss offen sein`);
  }
  // Aber nicht die Nachbarschaft daneben.
  assert.equal(isPublic("/api/connections/strava/callback"), false);
});

// ── Der Kopf der Textdatei ────────────────────────────────────────────────

test("Kopf und Fliesstext werden getrennt", () => {
  const { kopf, text } = trenneKopf("---\ntitel: Hallo\nknopf: Los\nknopf_ziel: /login\n---\n\n## Abschnitt\n\nText.");
  assert.equal(kopf.titel, "Hallo");
  assert.equal(kopf.knopf, "Los");
  assert.equal(kopf.knopfZiel, "/login");
  assert.equal(kopf.untertitel, "");
  assert.ok(text.startsWith("## Abschnitt"), text.slice(0, 40));
});

test("ohne Kopf ist alles Fliesstext, und eine Trennlinie mitten im Text bleibt eine", () => {
  const roh = "## Erstes\n\nText.\n\n---\n\n## Zweites";
  const { kopf, text } = trenneKopf(roh);
  assert.equal(kopf.titel, "");
  assert.equal(text, roh.trim());
  // Sonst haette der halbe Artikel als Kopf gegolten.
  assert.ok(parseMarkdown(text).some((b) => b.art === "hr"));
});

test("Anfuehrungszeichen sind erlaubt, unbekannte Felder und Tippfehler leeren die Seite nicht", () => {
  const { kopf, text } = trenneKopf('---\ntitel: "In Anfuehrung"\nfarbe: blau\nkn0pf: x\n---\nText.');
  assert.equal(kopf.titel, "In Anfuehrung");
  assert.equal(kopf.knopf, "");
  assert.equal(text, "Text.");
});

test("Windows-Zeilenenden brechen den Kopf nicht", () => {
  const { kopf } = trenneKopf("---\r\ntitel: Mit CRLF\r\n---\r\nText.");
  assert.equal(kopf.titel, "Mit CRLF");
});

// ── Die echte Datei ───────────────────────────────────────────────────────
// Ein Tippfehler in der Struktur soll hier auffallen und nicht erst auf der
// Live-Seite. Der Betreiber bearbeitet die Datei ohne Programmierkenntnisse.

test("content/landing.md hat einen vollstaendigen Kopf mit erlaubten Zielen", () => {
  const roh = readFileSync(new URL("../content/landing.md", import.meta.url), "utf8");
  const { kopf, text } = trenneKopf(roh);

  assert.ok(kopf.titel.length > 10, "kein Titel");
  assert.ok(kopf.untertitel.length > 20, "kein Untertitel");
  assert.ok(kopf.knopf.length > 2, "keine Knopfbeschriftung");
  assert.ok(zielErlaubt(kopf.knopfZiel), `Knopfziel abgelehnt: ${kopf.knopfZiel}`);
  if (kopf.knopf2) assert.ok(zielErlaubt(kopf.knopf2Ziel), `zweites Knopfziel abgelehnt: ${kopf.knopf2Ziel}`);
  assert.ok(text.length > 500, "der Fliesstext fehlt");
});

test("content/landing.md rendert ohne Rest: keine Raute und keine Linkschreibweise im Fliesstext", () => {
  const { text } = trenneKopf(readFileSync(new URL("../content/landing.md", import.meta.url), "utf8"));
  const bloecke = parseMarkdown(text);

  const absaetze = bloecke.filter((b) => b.art === "p").map((b) => nurText(b.inhalt));
  // Eine Raute oder eine Linkklammer in einem ABSATZ heisst: der Parser hat
  // die Zeile nicht erkannt, und sie steht roh auf der Seite.
  const rest = absaetze.filter((t) => /^#|\[[^\]]+\]\(/.test(t));
  assert.deepEqual(rest, [], `roher Markdown im Text: ${rest.slice(0, 2).join(" // ")}`);

  assert.ok(bloecke.some((b) => b.art === "h2"), "keine Abschnittsueberschrift");
  assert.ok(bloecke.some((b) => b.art === "tabelle"), "keine Tabelle");
  assert.ok(!bloecke.some((b) => b.art === "h1"), "h1 gehoert in den Kopf, nicht in den Text");

  // Jede Tabellenzeile so breit wie ihr Kopf, sonst verrutscht die Spalte.
  for (const b of bloecke) {
    if (b.art !== "tabelle" || b.kopf.length === 0) continue;
    for (const z of b.zeilen) assert.equal(z.length, b.kopf.length, `Zeile "${nurText(z[0])}" hat ${z.length} statt ${b.kopf.length} Zellen`);
  }
});

test("content/landing.md verspricht nichts, was das Projekt nicht deckt", () => {
  // Die Kartierung hat diese Formulierungen einzeln als unbelegt oder falsch
  // ausgewiesen. Sie sollen nicht durch eine spaetere Textaenderung
  // zurueckkommen — der Betreiber bearbeitet die Datei ohne diese Liste im
  // Kopf.
  const roh = readFileSync(new URL("../content/landing.md", import.meta.url), "utf8").toLowerCase();
  const verboten = [
    "dsgvo",
    "datenschutzkonform",
    "kostenlos registrieren",
    "kostenlos starten",
    // "30 tage" stand hier, solange es keine Probezeit gab. Seit der
    // Bezahlschranke (Migration 0094) ist die Zusage gedeckt: lib/probezeit.ts
    // PROBEZEIT_TAGE (seit 05.11.2026: 14), Anker ist setup_completed_at, die AGB nennen
    // dieselbe Frist. Statt des Verbots prueft der Test darunter, dass die
    // Startseite dieselbe Zahl nennt wie der Code — eine Textaenderung soll
    // nicht lautlos eine andere Frist versprechen.
    "powered by",
    "offizielle garmin",
    // "whatsapp" stand hier, solange WhatsApp gebaut, aber nicht eingerichtet
    // war. Seit dem 12.10.2026 laeuft es in Produktion (nachgemessen am 18.10.)
    // und steht neben Telegram — wie auf der Website (site/tests/zusagen).
    "iphone-app",
    // "suunto" und "wahoo" standen hier bis zum 29.10.2026 — seither steht
    // auch hier eine Zeile "Bald dazu: …" aus lib/geraeteStand.ts. Gesperrt
    // ist die Aussage, nicht der Name (tests/geraeteStand.test.mjs).
    "in echtzeit",
    "vergisst nichts",
    "jede uhr",
    "athleten vertrauen",
  ];
  const treffer = verboten.filter((v) => roh.includes(v));
  assert.deepEqual(treffer, [], `unbelegte Zusage auf der Startseite: ${treffer.join(", ")}`);
});

test("die Probezeit auf der Startseite ist so lang wie im Code", async () => {
  // Die Startseite ist Markdown und wird vom Betreiber von Hand bearbeitet —
  // sie kann jede Zahl behaupten. Gilt sie nicht, hat der Athlet eine Zusage
  // gelesen, die die App nicht einloest. Deshalb wird sie gegen die einzige
  // Quelle geprueft, die tatsaechlich rechnet.
  const { PROBEZEIT_TAGE } = await import("../lib/probezeit.ts");
  const roh = readFileSync(new URL("../content/landing.md", import.meta.url), "utf8");
  const genannt = [...roh.matchAll(/(\d+)\s*Tage\s+kostenlos/gi)].map((m) => Number(m[1]));
  assert.ok(genannt.length > 0, "die Startseite nennt die Probezeit gar nicht");
  for (const tage of genannt) {
    assert.equal(tage, PROBEZEIT_TAGE, `die Startseite verspricht ${tage} Tage, der Code gibt ${PROBEZEIT_TAGE}`);
  }
});
