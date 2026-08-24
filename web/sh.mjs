import { readFileSync, writeFileSync } from "node:fs";
function ers(pfad, paare) {
  let s = readFileSync(pfad, "utf8");
  for (const [alt, neu] of paare) {
    if (!s.includes(alt)) throw new Error(`${pfad}: Anker fehlt -> ${alt.slice(0,60)}`);
    s = s.replace(alt, neu);
  }
  writeFileSync(pfad, s); console.log("  " + pfad);
}

// planSanity: die abweichende Fassung durch die gemeinsame ersetzen.
ers("lib/planSanity.ts", [
  [`        (t) => t.sessionTyp === "fix" || t.sessionTyp === "wettkampf" || passtZumHinweis(t, e.hinweis),`,
   `        (t) => decktFixenTerminAb(t, e),`],
  [`function passtZumHinweis(tag: PruefbarerTag, hinweis: string | undefined): boolean {
  if (!hinweis) return false;
  const wort = hinweis.toLowerCase().split(/[\s,(]/)[0];
  return wort.length >= 4 && tag.title.toLowerCase().includes(wort);
}

`, ``],
]);

// planNormalize: dieselbe Funktion benutzen statt der eigenen Kopie.
let n = readFileSync("lib/planNormalize.ts", "utf8");
const i = n.indexOf("function passtZumFixen(");
const j = n.indexOf("\n}\n", i);
if (i < 0 || j < 0) throw new Error("passtZumFixen nicht gefunden");
// Den Kommentarblock direkt davor mitnehmen.
let start = n.lastIndexOf("/**", i);
if (start < 0 || i - start > 1200) start = i;
n = n.slice(0, start) + n.slice(j + 3);
n = n.split("passtZumFixen(").join("decktFixenTerminAb(");
writeFileSync("lib/planNormalize.ts", n);
console.log("  lib/planNormalize.ts");
