// Lautheit je Abschnitt (LUFS integriert, wahre Spitze) mit ffmpeg loudnorm, ohne Ohren:
//   node ton/lufs.mjs public/ton/selbstversuch.wav name=von-bis name=von-bis ...   (Sekunden)
//   node ton/lufs.mjs public/ton/selbstversuch.wav --selbstversuch                 (Abschnitte aus src/selbstversuch/daten.ts)
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HIER = path.dirname(fileURLToPath(import.meta.url));
const FFMPEG = path.join(HIER, "..", "node_modules", "@remotion", "compositor-win32-x64-msvc", "ffmpeg.exe");
const [datei, ...rest] = process.argv.slice(2);
let teile = rest.filter((a) => a.includes("=")).map((a) => { const [name, r] = a.split("="); const [von, bis] = r.split("-").map(Number); return { name, von, bis }; });
if (rest.includes("--selbstversuch")) {
  const { T, FPS } = await import(new URL("../src/selbstversuch/daten.ts", import.meta.url).href);
  const s = (f) => f / FPS;
  teile = [
    { name: "Haken", von: 0, bis: s(T.tag1) }, { name: "Tag 1 (Chatbot)", von: s(T.tag1), bis: s(T.tag2) }, { name: "Tag 2 Chatbot", von: s(T.tag2), bis: s(T.wechsel2) },
    { name: "Tag 2 Sniixx", von: s(T.wechsel2), bis: s(T.tag3) }, { name: "Tag 3 (Chatbot)", von: s(T.tag3), bis: s(T.fazit) }, { name: "Fazit", von: s(T.fazit), bis: s(T.pointe) },
    { name: "Pointe", von: s(T.pointe), bis: s(T.ende) }, { name: "Ende", von: s(T.ende), bis: s(T.schluss) },
  ];
}
function miss(von, bis) {
  const args = ["-hide_banner", "-nostats", ...(von === undefined ? [] : ["-ss", String(von), "-t", String(bis - von)]), "-i", datei, "-vn", "-af", "loudnorm=print_format=json", "-f", "null", "-"];
  const r = spawnSync(FFMPEG, args, { encoding: "utf8" });
  const m = /\{[\s\S]*\}/.exec(r.stderr);
  if (!m) return null;
  const j = JSON.parse(m[0]);
  return { i: Number(j.input_i), tp: Number(j.input_tp), lra: Number(j.input_lra) };
}
const ganz = miss();
console.log(`${path.basename(datei)}: ${ganz.i.toFixed(1)} LUFS integriert, wahre Spitze ${ganz.tp.toFixed(1)} dBTP, LRA ${ganz.lra.toFixed(1)} LU`);
for (const t of teile) {
  const r = miss(t.von, t.bis);
  console.log(`  ${t.name.padEnd(18)} ${t.von.toFixed(2).padStart(6)}–${t.bis.toFixed(2).padEnd(6)} s  ${r ? `${r.i.toFixed(1)} LUFS  (Spitze ${r.tp.toFixed(1)} dBTP)` : "zu kurz"}`);
}
