// Musik der beiden Reels: Arrangement aus ../ton/clips-*.js, Instrumente aus ../ton/synth.js → WAV in <arbeit>/ton
//   node musik.mjs januar | velo
import { mkdirSync } from "node:fs";
import path from "node:path";
import { ARBEIT, HIER, chromium } from "./browser.mjs";

// bpm = Schritte je Minute im jeweiligen Clip: darauf liegen Musik, Schnitt und Schritte
const SPUREN = {
  januar: [
    { datei: "januar-vorne", name: "neujahr", sekunden: 3.6, bpm: 173.0769, spur: "vorne" },
    { datei: "januar-wald", name: "neujahr", sekunden: 13.4, bpm: 173.0769, spur: "wald" },
  ],
  velo: [{ datei: "velo-musik", name: "velo", sekunden: 9.8, bpm: 166.6667 }],
};
const reel = process.argv[2];
if (!SPUREN[reel]) throw new Error("node musik.mjs januar | velo");
mkdirSync(path.join(ARBEIT, "ton"), { recursive: true });
const TON = path.join(HIER, "../ton");
const b = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
await Promise.all(SPUREN[reel].map(async ({ datei, name, sekunden, bpm, spur }) => {
  const p = await (await b.newContext({ acceptDownloads: true })).newPage();
  p.on("pageerror", (e) => { throw e; });
  await p.setContent("<!doctype html><body></body>");
  await p.addScriptTag({ path: path.join(TON, "synth.js") });
  await p.addScriptTag({ path: path.join(TON, `clips-${reel}.js`) });
  // ducken 0.7: die Bassdrum drückt die Musik nur leicht weg («nicht so krass pochend»)
  const w = await p.evaluate(({ s, o }) => window.baue([], s, o), { s: sekunden, o: { bpm, arrangement: name, ducken: 0.7, pegel: 0.5, spur } });
  const [d] = await Promise.all([p.waitForEvent("download"), p.evaluate(([z, a]) => window.speichere(z, "ton.wav", a), [w.peakDb, 0.012])]);
  await d.saveAs(path.join(ARBEIT, "ton", `${datei}.wav`));
  console.log(datei, `${w.sekunden.toFixed(2)} s, Spitze ${w.peakDb.toFixed(1)} dBFS`);
}));
await b.close();
