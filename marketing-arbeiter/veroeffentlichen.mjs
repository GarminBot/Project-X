#!/usr/bin/env node
// Veroeffentlicht marketing-arbeiter/ in ein Routinen-Repo (siehe README.md).
//
//   node marketing-arbeiter/veroeffentlichen.mjs <git-url> <kreativ|cmo>
//   node marketing-arbeiter/veroeffentlichen.mjs --probe <ordner> <kreativ|cmo>
//
// Klont das Ziel, ersetzt seinen Inhalt (ausser .git) durch den Arbeiter,
// schreibt die .claude/settings.json der Variante, committet und pusht auf
// main. --probe schreibt nur in einen Ordner (fuer Tests und zum Ansehen).
//
// Gepusht wird mit dem git-Zugang dieses Rechners (Credential Manager) —
// dasselbe wie jeder andere Push. Das Ziel-Repo legt der Inhaber an.

import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const QUELLE = dirname(fileURLToPath(import.meta.url));

/** Je Variante die Einstellungen der Routine. xhigh ist das Hoechste, was settings.json annimmt (max nicht). */
export const VARIANTEN = {
  kreativ: { effortLevel: "xhigh" },
  cmo: { effortLevel: "xhigh", ultracode: true },
};

/** Was ins Routinen-Repo kommt: [Quelle hier, Ziel dort]. */
export const DATEIEN = [
  ["ANWEISUNG.md", "CLAUDE.md"],
  ["rollen", "rollen"],
  ["werkzeug", "werkzeug"],
  ["design", "design"],
  ["setup.sh", "setup.sh"],
  [".gitignore", ".gitignore"],
  // Hier ohne Punkt-Ordner, sonst laedt jede Entwicklungs-Session sie als eigene Skills (skills/HERKUNFT.md).
  ["skills", ".claude/skills"],
  // Das Foto-Register (jedes Foto nur einmal, werkzeug/fotoSperre.mjs): im App-Repo bei der App, die es auch liest.
  ["../web/lib/marketing/fotoVerwendung.json", "fotos-verwendet.json"],
];

/** Schreibt den Arbeiter in einen Ordner (alles ausser .git wird ersetzt). */
export function baue(ziel, variante, herkunft = "") {
  const einst = VARIANTEN[variante];
  if (!einst) throw new Error(`Variante unbekannt: ${variante} (kreativ | cmo)`);
  mkdirSync(ziel, { recursive: true });
  for (const e of readdirSync(ziel)) if (e !== ".git") rmSync(join(ziel, e), { recursive: true, force: true });
  for (const [von, nach] of DATEIEN) cpSync(join(QUELLE, von), join(ziel, nach), { recursive: true });
  mkdirSync(join(ziel, ".claude"), { recursive: true });
  writeFileSync(join(ziel, ".claude", "settings.json"), `${JSON.stringify(einst, null, 2)}\n`);
  writeFileSync(
    join(ziel, "README.md"),
    [
      `# Sniixx Marketing — Arbeiter (${variante})`,
      "",
      "Werkzeugkasten einer Claude-Code-Routine der Marketing-Zentrale von Sniixx.",
      "**Nicht hier ändern** — die Quelle liegt im App-Repo unter `marketing-arbeiter/`,",
      `und \`veroeffentlichen.mjs\` schreibt sie hierher${herkunft ? ` (Stand ${herkunft})` : ""}.`,
      "",
    ].join("\n"),
  );
}

function git(args, cwd) {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [a, b, c] = process.argv.slice(2);
  if (a === "--probe") {
    baue(b, c);
    console.log(`Geschrieben nach ${b} (${c}).`);
  } else {
    if (!a || !VARIANTEN[b]) {
      console.error("Aufruf: node marketing-arbeiter/veroeffentlichen.mjs <git-url> <kreativ|cmo>");
      process.exit(1);
    }
    const stand = git(["rev-parse", "--short", "HEAD"], QUELLE);
    const tmp = mkdtempSync(join(tmpdir(), "sx-arbeiter-"));
    try {
      execFileSync("git", ["clone", "--depth", "1", a, tmp], { stdio: "inherit" });
      baue(tmp, b, stand);
      git(["add", "-A"], tmp);
      if (!git(["status", "--porcelain"], tmp)) {
        console.log("Unverändert — nichts zu veröffentlichen.");
      } else {
        git(["commit", "-m", `Arbeiter aus dem App-Repo (${stand}, Variante ${b})`], tmp);
        execFileSync("git", ["push", "origin", "HEAD:main"], { cwd: tmp, stdio: "inherit" });
        console.log(`Veröffentlicht: ${a} (${b}, Stand ${stand}).`);
      }
    } finally {
      if (existsSync(tmp)) rmSync(tmp, { recursive: true, force: true });
    }
  }
}
