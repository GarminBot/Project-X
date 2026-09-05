// Die sechs Wege zum Modell NEBEN dem Chat sind gedrosselt — und zwar VOR dem
// teuren Schritt (Download, Datei lesen, Modellaufruf).
//
// Befund der Skeptiker-Runde vom 05.09.2026: die Chat-Drossel zaehlte
// Nachrichten, aber Telegram-PDF und -Sprache liefen VOR askCoach und damit
// vor der einzigen Drossel des Messenger-Pfads; /profil nahm beliebig viele
// PDFs je Anfrage ohne jede Grenze; eine Web-Nachricht traegt bis zu drei
// PDFs; die Naehrwert-Ableitung war ein ungezaehlter Knopf; und die
// Schnellantwort schrieb ungezaehlt in die Datenbank. Jeder dieser Wege war
// teurer als eine Chat-Nachricht.
//
// Reine Quelltext-Waechter: sie messen die REIHENFOLGE (Zaehler vor dem
// teuren Schritt) und verlangen Index >= 0 — ein hohler "-1 < x"-Vergleich
// wuerde stumm gruen (siehe athletenTick.test.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const WURZEL = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const quelle = (p) => readFileSync(join(WURZEL, p), "utf8").replace(/\/\/.*$/gm, "");

function vor(src, was, drossel, davor, wo) {
  const d = src.indexOf(drossel);
  const t = src.indexOf(davor);
  assert.ok(d >= 0, `${wo}: ${was} — Drossel fehlt (${drossel})`);
  assert.ok(t >= 0, `${wo}: ${was} — teurer Schritt nicht gefunden (${davor})`);
  assert.ok(d < t, `${wo}: ${was} — die Drossel muss VOR ${davor} stehen`);
}

test("Telegram: PDF und Sprachnachricht sind vor dem Download gedrosselt", () => {
  const tg = quelle("lib/telegram.ts");
  // Der GPX-Zweig laedt mit demselben Aufruf (Zeile davor), ist aber reines
  // Parsen ohne Modell — deshalb zaehlt hier der Download DIREKT VOR der
  // PDF-Auswertung, nicht das erste Vorkommen in der Datei.
  const pdfAuswertung = tg.indexOf("extractTrainingHistoryFromPdf(");
  const pdfDownload = tg.lastIndexOf('downloadTelegramFile(doc.file_id, "application/pdf")', pdfAuswertung);
  const dok = tg.indexOf('pruefeUndZaehle("dokument"');
  assert.ok(pdfAuswertung >= 0 && pdfDownload >= 0 && dok >= 0, "telegram: PDF-Zweig oder Drossel nicht gefunden");
  assert.ok(dok < pdfDownload, "telegram: PDF — die Drossel muss VOR dem Download des PDF-Zweigs stehen");
  vor(tg, "Sprache", 'pruefeUndZaehle("transkription"', "downloadTelegramFile(ton.file_id", "telegram");
  vor(tg, "Sprache", 'pruefeUndZaehle("transkription"', "transkribiere(", "telegram");
});

test("/profil: hoechstens 5 PDFs je Anfrage, 10 MB je Datei, Zaehler vor dem Lesen", () => {
  const ac = quelle("lib/actions.ts");
  assert.match(ac, /const MAX_DOKUMENTE_JE_ANFRAGE = 5;/);
  assert.match(ac, /const MAX_DOKUMENT_BYTES = 10 \* 1024 \* 1024;/);
  const fn = ac.indexOf("export async function submitAthleteKnowledgeAction");
  assert.ok(fn >= 0);
  const drossel = ac.indexOf('pruefeUndZaehle("dokument"', fn);
  const lesen = ac.indexOf("file.arrayBuffer()", fn);
  assert.ok(drossel >= 0 && lesen >= 0 && drossel < lesen, "/profil: Zaehler muss vor file.arrayBuffer() stehen");
  // Auch der Phasenplan-Zweig zaehlt.
  const phasenplan = ac.indexOf("phasePlanFile.arrayBuffer()");
  assert.ok(phasenplan >= 0 && ac.lastIndexOf('pruefeUndZaehle("dokument"', phasenplan) > fn, "Phasenplan-PDF ist ungezaehlt");
});

test("Naehrwert-Ableitung ist gedrosselt", () => {
  const ac = quelle("lib/actions.ts");
  const fn = ac.indexOf("export async function deriveNutritionTargetsAction");
  const drossel = ac.indexOf('pruefeUndZaehle("ernaehrung", user.sub, ERNAEHRUNG_REGEL)', fn);
  const aufruf = ac.indexOf("deriveNutritionTargets(user.sub)", fn);
  assert.ok(fn >= 0 && drossel > fn && aufruf > drossel, "der Modellaufruf steht vor der Drossel");
});

test("Web-Chat: jedes PDF zaehlt, und alle VOR der ersten Auswertung", () => {
  const rt = quelle("app/api/coach/route.ts");
  vor(rt, "PDF-Anhang", 'pruefeUndZaehle("dokument"', "extractTrainingHistoryFromPdf(", "route");
  // Die Chat-Drossel bleibt davor — sie zaehlt die Nachricht, der dokument-Zaehler die PDFs.
  assert.ok(rt.indexOf('pruefeUndZaehle("chat"') < rt.indexOf('pruefeUndZaehle("dokument"'));
});

test("Messenger-Schnellantwort hat einen eigenen, sehr weiten Zaehler", () => {
  const cb = quelle("lib/chatbot.ts");
  const drossel = cb.indexOf('pruefeUndZaehle("schnell"');
  const aufruf = cb.lastIndexOf("beantworteOhneModell(userId");
  assert.ok(drossel >= 0 && drossel < aufruf, "Schnellantwort laeuft vor ihrem Zaehler");
  const rl = quelle("lib/rateLimit.ts");
  const m = /SCHNELL_REGEL: LimitRegel = \{ maxVersuche: (\d+)/.exec(rl);
  assert.ok(m && Number(m[1]) >= 100, "SCHNELL_REGEL muss so weit sein, dass kein echter Athlet hineinlaeuft");
  const d = /DOKUMENT_REGEL: LimitRegel = \{ maxVersuche: (\d+), fensterMinuten: (\d+)/.exec(rl);
  assert.ok(d && Number(d[1]) <= 10 && Number(d[2]) >= 60, "DOKUMENT_REGEL: wenige pro Stunde — das ist der teuerste Aufruf");
});
