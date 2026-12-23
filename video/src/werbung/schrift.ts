import { continueRender, delayRender, staticFile } from "remotion";

/** Teko (Titel, Zahlen, Knopf) und Saira (Text) wie auf der Testwebsite. Beide SIL OFL 1.1. */
let geladen = false;
export function ladeWerbeschrift() {
  if (geladen || typeof document === "undefined") return;
  geladen = true;
  const handle = delayRender("Teko und Saira laden");
  const teile = [
    new FontFace("Teko", `url(${staticFile("fonts/teko.woff2")}) format("woff2")`, { weight: "300 700" }),
    new FontFace("Saira", `url(${staticFile("fonts/saira.woff2")}) format("woff2")`, { weight: "100 900" }),
  ];
  Promise.all(teile.map((f) => f.load()))
    .then((fs) => { fs.forEach((f) => (document.fonts as unknown as { add: (x: FontFace) => void }).add(f)); return document.fonts.ready; })
    .then(() => continueRender(handle))
    .catch((e) => { throw new Error(`Schrift nicht geladen: ${e}`); });
}
