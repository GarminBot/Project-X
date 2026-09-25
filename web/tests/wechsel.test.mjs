// Der Wechsel (WECHSEL-CHECKLISTE.md) stellt die App allein ueber APP_URL um
// (lib/wechsel.ts, lib/indexierung.ts). Bis zum 25.09.2026 lagen zwei der
// Unterschiede in einem eigenen Zweig, der am Wechselabend haette nachgezogen
// werden muessen — 111 Commits hinter main.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { rechtstextAbsolut, rechtstextAdresse, wurzelOhneSitzung } from "../lib/wechsel.ts";
import { robotsKopf } from "../lib/indexierung.ts";

const lies = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
const HEUTE = "https://sniixx.com";
const DANACH = "https://app.sniixx.com";

test("heute: Startseite, eigene Rechtstexte, Startseite und Rechtstexte im Index", () => {
  assert.equal(wurzelOhneSitzung(HEUTE), "/start");
  for (const p of ["/impressum", "/agb", "/datenschutz"]) assert.equal(rechtstextAdresse(p, HEUTE), p);
  assert.equal(robotsKopf("/start", HEUTE), null);
});

test("nach dem Wechsel: Anmeldung, Rechtstexte der Website, nichts im Index", () => {
  assert.equal(wurzelOhneSitzung(DANACH), "/login");
  for (const p of ["/impressum", "/agb", "/datenschutz"]) assert.equal(rechtstextAdresse(p, DANACH), `https://sniixx.com${p}`);
  assert.equal(robotsKopf("/start", DANACH), "noindex");
  assert.equal(robotsKopf("/datenschutz", DANACH), "noindex");
});

test("Mails brauchen volle Adressen: heute die eigene Seite, danach die der Website", () => {
  assert.equal(rechtstextAbsolut("/impressum", HEUTE), "https://sniixx.com/impressum");
  assert.equal(rechtstextAbsolut("/datenschutz", DANACH), "https://sniixx.com/datenschutz");
  assert.equal(rechtstextAbsolut("/agb", "http://localhost:3000"), "https://sniixx.com/agb");
  const mail = lies("lib/mailLayout.ts");
  assert.ok(!mail.includes("${basis}/impressum") && !mail.includes("${basis}/datenschutz"), "der Mail-Fuss verlinkt die Rechtstexte wieder fest auf die App");
  assert.equal((mail.match(/rechtstextAbsolut\("\/(impressum|datenschutz)", basis\)/g) ?? []).length, 4, "Text und HTML, je Impressum und Datenschutz");
});

test("keine fest verdrahtete App-Adresse in Texten, die Athleten lesen", () => {
  assert.doesNotMatch(lies("lib/pwa.ts"), /Öffne sniixx\.com/, "nach dem Wechsel ist sniixx.com die Website, dort gibt es nichts zu installieren");
  assert.doesNotMatch(lies("lib/probezeit.ts"), /\(sniixx\.com\/abo\)/);
});

test("verdrahtet: der Proxy und die Fusszeile lesen die Regel, nicht einen festen Pfad", () => {
  const proxy = lies("proxy.ts");
  assert.match(proxy, /import \{ wurzelOhneSitzung \} from "@\/lib\/wechsel";/);
  assert.doesNotMatch(proxy, /new URL\("\/start", request\.url\)/, "ein fester Sprung auf /start umgeht den Wechsel");
  const layout = lies("app/layout.tsx");
  for (const p of ["/impressum", "/agb", "/datenschutz"]) {
    assert.ok(layout.includes(`href={rechtstextAdresse("${p}", publicAppUrl())}`), `Fusszeile: ${p} haengt nicht an APP_URL`);
    assert.ok(!layout.includes(`href="${p}"`), `Fusszeile: ${p} ist wieder fest verlinkt`);
  }
});
