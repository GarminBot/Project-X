#!/usr/bin/env node
// Der Draht zur Sniixx-App: https://app.sniixx.com/api/marketing/arbeiter/
//
// Ueber curl statt fetch. In der Cloud-Umgebung der Routine laeuft jeder
// Netzaufruf ueber einen Proxy (HTTPS_PROXY), der den Schluessel als „Network
// Secret“ anhaengt — die Routine sieht ihn nie. curl folgt dieser Variable,
// Nodes eingebautes fetch (undici) nicht verlaesslich; dann kaeme der
// Schluessel nicht mit, und jeder Aufruf endete mit 401.
//
// Lokal (zum Ausprobieren): SNIIXX_APP=http://localhost:3000 und
// SNIIXX_SCHLUESSEL=sxm_… setzen. Der Schluessel geht dann ueber eine Datei
// mit Rechten nur fuer dich an curl, nicht ueber die Befehlszeile (die sieht
// jeder Prozess auf dem Rechner).
//
//   node werkzeug/sx.mjs lage
//   node werkzeug/sx.mjs start <rolle>
//   node werkzeug/sx.mjs werkzeug <name> [eingabe.json]
//   node werkzeug/sx.mjs bild <datei.png|.jpg|.webp> <hoch|quadrat>
//   node werkzeug/sx.mjs ende <zusammenfassung.md> [--fehler "kurz"]

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";

const APP = (process.env.SNIIXX_APP ?? "https://app.sniixx.com").replace(/\/+$/, "");
const BASIS = `${APP}/api/marketing/arbeiter`;
const ZUSTAND = join(process.cwd(), ".sx");
const LAUF = join(ZUSTAND, "lauf.json");
const ROLLEN = ["cmo", "analyst", "google", "meta", "seo", "social", "designer", "recht", "community", "lebenszyklus"];

function stopp(text, code = 1) {
  process.stderr.write(`${text}\n`);
  process.exit(code);
}

/** Ein Aufruf der App. Gibt {status, daten} zurueck; daten ist das JSON der Antwort. */
function rufe(pfad, { methode = "POST", json, datei, typ } = {}) {
  mkdirSync(ZUSTAND, { recursive: true });
  const args = ["-sS", "-X", methode, "--max-time", "290", "-w", "\n%{http_code}", "-H", "accept: application/json"];
  let kopf = null;
  if (process.env.SNIIXX_SCHLUESSEL) {
    kopf = join(ZUSTAND, `kopf-${process.pid}`);
    writeFileSync(kopf, `authorization: Bearer ${process.env.SNIIXX_SCHLUESSEL}\n`, { mode: 0o600 });
    args.push("-H", `@${kopf}`);
  }
  let input;
  if (json !== undefined) {
    args.push("-H", "content-type: application/json", "--data-binary", "@-");
    input = JSON.stringify(json);
  }
  if (datei) args.push("-H", `content-type: ${typ}`, "--data-binary", `@${datei}`);
  args.push(`${BASIS}${pfad}`);
  let aus;
  let fehler = null;
  try {
    aus = execFileSync("curl", args, { input, encoding: "utf8", maxBuffer: 20 * 1024 * 1024 });
  } catch (err) {
    fehler = err;
  } finally {
    // Zuerst die Datei mit dem Schluessel weg — stopp() beendet den Prozess
    // sofort, ein finally danach liefe nicht mehr.
    if (kopf) rmSync(kopf, { force: true });
  }
  if (fehler) stopp(`Die App ist nicht erreichbar (${APP}): ${String(fehler.stderr ?? fehler.message).trim().slice(0, 300)}`);
  const i = aus.lastIndexOf("\n");
  const status = Number(aus.slice(i + 1));
  const rumpf = aus.slice(0, i);
  let daten;
  try {
    daten = JSON.parse(rumpf);
  } catch {
    daten = { fehler: rumpf.slice(0, 500) || "(leere Antwort)" };
  }
  return { status, daten };
}

function laufId() {
  if (!existsSync(LAUF)) stopp("Kein laufender Lauf — zuerst: node werkzeug/sx.mjs start <rolle>");
  return JSON.parse(readFileSync(LAUF, "utf8")).laufId;
}

function pruefe(r, was) {
  if (r.status >= 200 && r.status < 300) return;
  stopp(`${was} fehlgeschlagen (HTTP ${r.status}): ${r.daten?.fehler ?? JSON.stringify(r.daten).slice(0, 300)}`);
}

const [befehl, ...rest] = process.argv.slice(2);

if (befehl === "lage") {
  const r = rufe("/lage", { methode: "GET" });
  pruefe(r, "Lage");
  console.log(`Zugang steht. Zentrale ${r.daten.aktiv ? "an" : "AUS"}. Über Claude Code: ${r.daten.ueberClaudeCode.join(", ") || "keine Rolle"}.`);
} else if (befehl === "start") {
  const rolle = rest[0];
  if (!ROLLEN.includes(rolle)) stopp(`Rolle fehlt oder unbekannt: ${rolle ?? "(keine)"}. Möglich: ${ROLLEN.join(", ")}`);
  const r = rufe("/start", { json: { rolle } });
  pruefe(r, "Start");
  if (!r.daten.ok) {
    console.log(`NICHTS ZU TUN: ${r.daten.grund}`);
    process.exit(0);
  }
  mkdirSync(ZUSTAND, { recursive: true });
  writeFileSync(LAUF, JSON.stringify({ laufId: r.daten.laufId, rolle, gestartet: new Date().toISOString() }));
  writeFileSync(join(ZUSTAND, "start.json"), JSON.stringify(r.daten, null, 2));
  const werkzeuge = r.daten.werkzeuge
    .map((w) => `### ${w.name}\n${w.description ?? ""}\nEingabe (JSON-Schema): ${JSON.stringify(w.input_schema)}`)
    .join("\n\n");
  console.log(
    [
      `# Lauf ${r.daten.laufId} — ${rolle} (Stufe ${r.daten.stufe})`,
      "",
      "## System (deine Rolle, die Lage, die Regeln)",
      r.daten.system,
      "",
      "## Auftrag",
      r.daten.auftrag,
      "",
      r.daten.hinweis,
      "",
      "## Werkzeuge",
      werkzeuge,
    ].join("\n"),
  );
} else if (befehl === "werkzeug") {
  const [name, datei] = rest;
  if (!name) stopp("Werkzeugname fehlt.");
  let eingabe = {};
  if (datei) {
    try {
      eingabe = JSON.parse(readFileSync(datei, "utf8"));
    } catch (err) {
      stopp(`Die Eingabe ${datei} ist kein gültiges JSON: ${err.message}`);
    }
  }
  const r = rufe("/werkzeug", { json: { laufId: laufId(), name, eingabe } });
  pruefe(r, `Werkzeug ${name}`);
  console.log(`${r.daten.fehler ? "FEHLER: " : ""}${r.daten.text}`);
} else if (befehl === "bild") {
  const [datei, format] = rest;
  if (!datei || !existsSync(datei)) stopp(`Bilddatei fehlt: ${datei ?? "(keine)"}`);
  if (format !== "hoch" && format !== "quadrat") stopp("Format: hoch (1080×1350) oder quadrat (1080×1080).");
  const typ = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" }[extname(datei).toLowerCase()];
  if (!typ) stopp("Nur .png, .jpg oder .webp.");
  const r = rufe(`/bild?laufId=${encodeURIComponent(laufId())}&format=${format}`, { datei, typ });
  pruefe(r, "Hochladen");
  console.log(`Bild-ID: ${r.daten.bildId} (${r.daten.format}, ${Math.round(r.daten.bytes / 1024)} KB) — im Vorschlag: {"vorlage": "eigen", "bild": "${r.daten.bildId}", "fotos": [die Fotos, die render.mjs unter «Fotos:» nannte, sonst []], "titel": …, "text": …}`);
} else if (befehl === "ende") {
  const [datei, schalter, fehler] = rest;
  const zusammenfassung = datei && existsSync(datei) ? readFileSync(datei, "utf8") : "";
  if (!zusammenfassung.trim()) stopp("Die Zusammenfassung fehlt (Datei mit Text: was du getan hast und warum).");
  const r = rufe("/ende", { json: { laufId: laufId(), zusammenfassung, ...(schalter === "--fehler" && fehler ? { fehler } : {}) } });
  pruefe(r, "Abschluss");
  rmSync(LAUF, { force: true });
  console.log(`Lauf abgeschlossen: ${r.daten.vorschlaege} Vorschläge, ${r.daten.gemeldet} neu an Telegram gemeldet.`);
} else {
  stopp("Befehle: lage | start <rolle> | werkzeug <name> [eingabe.json] | bild <datei> <hoch|quadrat> | ende <zusammenfassung.md> [--fehler \"…\"]");
}
