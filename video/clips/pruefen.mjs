// Prüft jeden Text im Bild, jeden gesprochenen Satz und jede Beschriftung mit der echten Prüfung der App. Endet mit Exit 1 bei jedem Befund.
//   cd web && node --experimental-strip-types --import ./tests/register.mjs ../video/clips/pruefen.mjs
import { readFileSync } from "node:fs";

const { pruefeText, urteil, INSTAGRAM_HASHTAGS_MAX } = await import(new URL("../../web/lib/marketing/pruefung.ts", import.meta.url).href);
const { reels } = JSON.parse(readFileSync(new URL("./texte.json", import.meta.url), "utf8"));
let schlecht = 0;
for (const [name, r] of Object.entries(reels)) {
  for (const [wo, text] of [...r.imBild.map((t) => ["Bild", t]), ["Stimme", r.gesprochen], ["Instagram", r.instagram], ["TikTok", r.tiktok]]) {
    const b = pruefeText(text, { art: "instagram" });
    const zuViele = (text.match(/#[\p{L}\d_]+/gu) ?? []).length > INSTAGRAM_HASHTAGS_MAX;
    if (urteil(b) === "freigeben" && !zuViele) continue;
    schlecht++;
    console.log(`${name}, ${wo}: ${b.map((x) => `${x.regel} [${x.stelle}]`).join("; ") || "zu viele Hashtags"}`);
  }
}
console.log(schlecht ? `${schlecht} Befunde` : "alle Texte frei");
process.exitCode = schlecht ? 1 : 0;
